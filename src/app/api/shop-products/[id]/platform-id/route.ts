import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/catalogPrisma";
import { getAuthorizedUser } from "@/lib/auth";
import { isMeituanFileSkuId, normalizeMeituanSkuIds, replaceProductMeituanSkuMappings } from "@/lib/productMeituanSku";

const PLATFORM_FIELD = {
  jd: "jdSkuId",
  meituan: "meituanSkuId",
  taobao: "taobaoSkuId",
  doudian: "doudianSkuId",
} as const;

type PlatformKey = keyof typeof PLATFORM_FIELD;

function normalizePlatformId(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthorizedUser("product:update");
    if (!user) {
      return NextResponse.json({ error: "Unauthorized or insufficient permissions" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const platform = String(body?.platform || "").trim() as PlatformKey;
    const field = PLATFORM_FIELD[platform];

    if (!field) {
      return NextResponse.json({ error: "不支持的平台类型" }, { status: 400 });
    }

    const existing = await prisma.shopProduct.findFirst({
      where: {
        id,
        ...(user.role === "SUPER_ADMIN" ? {} : { shop: { userId: user.id } }),
      },
      select: {
        id: true,
        shopId: true,
        productId: true,
        productName: true,
        shop: { select: { userId: true } },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "店铺商品不存在或无权限" }, { status: 404 });
    }

    const requestedValue = normalizePlatformId(body?.value);
    const operation = body?.operation ?? "replace";
    if (!["replace", "append", "remove"].includes(operation) || (platform !== "meituan" && operation !== "replace")) {
      return NextResponse.json({ error: "不支持的配对操作" }, { status: 400 });
    }
    const ownerId = existing.shop.userId;
    const requestedIds = normalizeMeituanSkuIds(requestedValue);
    const isMeituanBinding = platform === "meituan" && operation !== "remove" && requestedIds.length > 0;
    const batchId = isMeituanBinding ? normalizePlatformId(body?.batchId) : null;
    if (isMeituanBinding && (!batchId || batchId === "ALL")) {
      return NextResponse.json({ error: "请选择一份美团导入文件" }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (batchId) {
        const candidates = await tx.meituanImportItem.findMany({
          where: { batchId, userId: ownerId, platform: "meituan", meituanSkuId: { in: requestedIds }, status: { not: "IGNORED" } },
          select: { meituanSkuId: true, meituanSpuId: true },
        });
        const ids = new Set(candidates.filter(isMeituanFileSkuId).map((item) => item.meituanSkuId));
        if (!requestedIds.every((skuId) => ids.has(skuId))) return null;
      }

      const current = await tx.shopProduct.findUniqueOrThrow({ where: { id: existing.id }, select: { meituanSkuId: true } });
      const currentIds = normalizeMeituanSkuIds(current.meituanSkuId);
      const nextIds = operation === "append" ? Array.from(new Set([...currentIds, ...requestedIds]))
        : operation === "remove" ? currentIds.filter((skuId) => !requestedIds.includes(skuId))
        : requestedIds;
      const value = platform === "meituan" ? nextIds.join(",") || null : requestedValue;
      if (value && operation !== "remove") {
        const conflictingItems = await tx.shopProduct.findMany({
          where: {
            shopId: existing.shopId,
            id: { not: existing.id },
            [field]: { not: null },
          },
          select: {
            id: true,
            jdSkuId: true,
            meituanSkuId: true,
            taobaoSkuId: true,
            doudianSkuId: true,
            productId: true,
          },
        });

        for (const other of conflictingItems) {
          const otherId = String(other.id);
          if (platform === "meituan") {
            const otherIds = normalizeMeituanSkuIds(other.meituanSkuId);
            const remainingIds = otherIds.filter((id) => !requestedIds.includes(id));
            if (remainingIds.length !== otherIds.length) {
              await tx.shopProduct.update({
                where: { id: otherId },
                data: {
                  meituanSkuId: remainingIds.length > 0 ? remainingIds.join(",") : null,
                },
              });
              if (other.productId && other.productId !== existing.productId) {
                const otherProductSkus = await tx.productMeituanSku.findMany({
                  where: { productId: other.productId },
                  select: { meituanSkuId: true },
                });
                const remainingOtherProductMeituanSkuIds = otherProductSkus
                  .map((i) => i.meituanSkuId)
                  .filter((id) => !requestedIds.includes(id));
                await replaceProductMeituanSkuMappings(tx, other.productId, ownerId, remainingOtherProductMeituanSkuIds, batchId ?? undefined);
              }
            }
          } else if (platform === "jd" && other.jdSkuId === value) {
            await tx.shopProduct.update({
              where: { id: otherId },
              data: { jdSkuId: null },
            });
          } else if (platform === "taobao" && other.taobaoSkuId === value) {
            await tx.shopProduct.update({
              where: { id: otherId },
              data: { taobaoSkuId: null },
            });
          } else if (platform === "doudian" && other.doudianSkuId === value) {
            await tx.shopProduct.update({
              where: { id: otherId },
              data: { doudianSkuId: null },
            });
          }
        }
      }

      const item = await tx.shopProduct.update({
        where: { id: existing.id },
        data: { [field]: value },
        select: {
          id: true,
          jdSkuId: true,
          meituanSkuId: true,
          taobaoSkuId: true,
          doudianSkuId: true,
        },
      });

      if (platform === "meituan" && existing.productId) {
        const otherShopProducts = await tx.shopProduct.findMany({
          where: {
            productId: existing.productId,
            id: { not: existing.id },
            shop: { userId: ownerId },
          },
          select: { meituanSkuId: true },
        });
        const allMeituanSkuIds = Array.from(new Set([
          ...nextIds,
          ...otherShopProducts.flatMap((p) => normalizeMeituanSkuIds(p.meituanSkuId)),
        ]));
        await replaceProductMeituanSkuMappings(tx, existing.productId, ownerId, allMeituanSkuIds, batchId ?? undefined);
      }

      if (value && operation !== "remove") {
        await tx.meituanImportItem.updateMany({
          where: {
            userId: ownerId,
            platform,
            ...(batchId ? { batchId, status: { not: "IGNORED" } } : {}),
            meituanSkuId: { in: platform === "meituan" ? requestedIds : [value] },
          },
          data: {
            bindProductId: existing.productId || null,
            status: "BOUND",
          },
        });
      }

      return item;
    }, platform === "meituan" ? { isolationLevel: "Serializable" } : undefined);

    if (!updated) {
      return NextResponse.json({ error: "只能配对当前导入文件中的美团商品 ID，请重新选择" }, { status: 400 });
    }
    return NextResponse.json({ ok: true, item: updated });
  } catch (error) {
    console.error("PATCH /api/shop-products/[id]/platform-id 失败:", error);
    return NextResponse.json({ error: "保存平台商品 ID 失败" }, { status: 500 });
  }
}
