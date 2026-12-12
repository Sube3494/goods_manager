import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthorizedUser } from "@/lib/auth";
import { getStorageStrategy } from "@/lib/storage";
import { normalizeJdSkuIds, replaceProductJdSkuMappings } from "@/lib/productJdSku";
import { normalizeMeituanSkuIds, replaceProductMeituanSkuMappings } from "@/lib/productMeituanSku";
import { Prisma } from "../../../../../../../prisma/generated-client";
import { pinyin } from "pinyin-pro";

async function getOwnedShop(shopId: string, userId: string, isAdmin: boolean) {
  return prisma.shop.findFirst({
    where: isAdmin ? { id: shopId } : { id: shopId, userId },
    select: { userId: true, libraryId: true },
  });
}

function normalizeText(value: unknown) {
  return String(value || "").trim();
}

function extractRowValue(row: Record<string, unknown>, keys: string[]) {
  const rowKeys = Object.keys(row);
  for (const key of keys) {
    const target = key.toLowerCase();
    const matchedKey = rowKeys.find(rk => {
      const normalizedRowKey = rk.trim().replace(/^\*/, '').toLowerCase();
      return normalizedRowKey === target;
    });
    if (matchedKey) {
      const value = row[matchedKey];
      if (normalizeText(value) !== "") {
        return value;
      }
    }
  }
  return "";
}

function generatePinyinSearchText(name: string) {
  if (!name) return "";
  const fullPinyin = pinyin(name, { toneType: "none", type: "string", v: true }).replace(/\s+/g, "");
  const firstLetters = pinyin(name, { pattern: "first", toneType: "none", type: "string" }).replace(/\s+/g, "");
  return `${fullPinyin} ${firstLetters}`.toLowerCase();
}

async function ensureCategory(tx: Prisma.TransactionClient, userId: string, categoryName: string) {
  const name = normalizeText(categoryName) || "未分类";
  return tx.category.upsert({
    where: { name_userId: { name, userId } },
    create: { userId, name },
    update: { name },
    select: { id: true, name: true },
  });
}

async function ensureSupplier(tx: Prisma.TransactionClient, userId: string | null, supplierName: string) {
  if (!userId) return null;
  const name = normalizeText(supplierName);
  if (!name) return null;
  const existing = await tx.supplier.findFirst({
    where: { userId, name },
    select: { id: true, name: true },
  });
  if (existing) return existing;
  return tx.supplier.create({
    data: {
      userId,
      name,
      contact: "",
      phone: "",
      email: "",
      address: "",
    },
    select: { id: true, name: true },
  });
}

function getRowFailure(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    const target = error.meta?.target;
    if (Array.isArray(target) && target.includes("shopId")) {
      if (target.includes("jdSkuId")) return "京东 SKU ID 已被店内其他商品使用";
      if (target.includes("sku")) return "店内码已被占用（可能是已删除的商品）";
    }
    return "商品与已有记录冲突，请核对店内码及平台商品 ID";
  }
  return null;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthorizedUser("product:update");
    if (!user) {
      return NextResponse.json({ error: "请登录并确认账号有店铺商品导入权限" }, { status: 401 });
    }

    const { id: shopId } = await params;
    const shop = await getOwnedShop(shopId, user.id, user.role === "SUPER_ADMIN");
    if (!shop) {
      return NextResponse.json({ error: "店铺不存在或无权访问" }, { status: 404 });
    }

    const body = await request.json().catch(() => null);
    const rows = Array.isArray(body)
      ? body
      : Array.isArray(body?.rows)
      ? body.rows
      : null;

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: "没有可导入的数据" }, { status: 400 });
    }

    const storage = await getStorageStrategy();
    const results = {
      success: 0,
      skipped: 0,
      failed: 0,
      errors: [] as string[],
    };

    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index] as Record<string, unknown> | null;
      const rowNumber = index + 1;
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        results.failed += 1;
        results.errors.push(`第 ${rowNumber} 条数据：商品数据格式无效`);
        continue;
      }
      const rawSku = normalizeText(extractRowValue(row, ["SKU/店内码", "SKU", "sku", "店内码", "店内编码", "货号"]));
      const jdSkuText = normalizeText(extractRowValue(row, ["JD SKU ID", "JD SKU", "JDSKU", "jdSkuId", "jdSkuIds", "京东编码", "京东SKU", "京东商品ID", "京东ID"]));
      let meituanSkuText = normalizeText(extractRowValue(row, [
        "美团商品 ID", "美团商品ID", "美团商品Id", "美团商品id", 
        "美团ID", "美团Id", "美团id", "美团编码", "美团sku", "美团SKU", 
        "商品编码", "编码", "商品ID", "商品Id", "商品id", "平台商品ID", "平台商品id",
        "meituanSkuId", "meituanSkuIds", "meituanId",
        "id", "ID", "Id"
      ]));

      // 严禁将平台 ID / 表格 ID 写入商品编码 (SKU)
      let sku = rawSku;
      const isPlatformId = (val: string): boolean => {
        if (!val) return false;
        const clean = val.trim();
        if (/^\d{7,}$/.test(clean)) return true;
        if (/^c[a-z0-9]{24}$/i.test(clean) || /^[0-9a-f]{8}-[0-9a-f]{4}/i.test(clean)) return true;
        if (/^(mt|jd|wm)[-_]?\d{6,}$/i.test(clean)) return true;
        if (clean === jdSkuText || clean === meituanSkuText) return true;
        return false;
      };

      if (isPlatformId(sku)) {
        if (!meituanSkuText && !jdSkuText) {
          meituanSkuText = sku;
        }
        sku = "";
      }
      const name = normalizeText(extractRowValue(row, ["商品名称", "name", "名称"]));
      const categoryName = normalizeText(extractRowValue(row, ["分类", "categoryName", "类目"])) || "未分类";
      const supplierName = normalizeText(extractRowValue(row, ["供应商", "supplierName"]));
      const image = normalizeText(extractRowValue(row, ["主图", "商品主图", "商品图片", "image"]));
      const costPrice = Number(extractRowValue(row, ["进货单价", "costPrice", "成本价"]) || 0);
      // stock 字段禁止通过导入覆盖，库存只能通过采购入库批次生成
      const remark = normalizeText(extractRowValue(row, ["备注", "remark"]));

      if (!sku && !name) {
        results.failed += 1;
        results.errors.push(`第 ${rowNumber} 条数据：缺少商品名称或 SKU`);
        continue;
      }

      try {
        const outcome = await prisma.$transaction(async (tx) => {
          const existing = await tx.shopProduct.findFirst({
            where: {
              shopId,
              OR: [
                ...(sku ? [{ sku }] : []),
                ...(name ? [{ productName: name, deletedAt: null }] : []),
              ],
            },
            select: { id: true },
          });
          if (existing) return "skipped";

          const publicProducts = { deletedAt: null, isPublic: true };
          const sourceSelect = {
            id: true, sku: true, name: true, isPublic: true, isDiscontinued: true,
            category: { select: { name: true } }, supplier: { select: { name: true } },
            costPrice: true, remark: true, specs: true, isShelfLife: true, shelfLifeDays: true,
          };
          const sourceBySku = sku ? await tx.product.findFirst({
            where: { ...publicProducts, sku },
            select: sourceSelect,
          }) : null;
          const sourceProduct = sourceBySku ?? (name ? await tx.product.findFirst({
            where: { ...publicProducts, name },
            select: sourceSelect,
          }) : null);

          const ownerId = shop.userId || user.id;
          if (sourceProduct) {
            const sourceSku = sourceProduct.sku || "";
            const shopSku = (!isPlatformId(sourceSku) && sourceSku) || sku || null;
            const existingSource = await tx.shopProduct.findFirst({
              where: {
                shopId,
                OR: [
                  // 同一主库商品的历史记录也占用店铺关联。
                  { productId: sourceProduct.id },
                  { sourceProductId: sourceProduct.id, deletedAt: null },
                  ...(shopSku ? [{ sku: shopSku }] : []),
                ],
              },
              select: { id: true },
            });
            if (existingSource) return "skipped";

            const category = shop.userId ? await ensureCategory(tx, shop.userId, sourceProduct.category.name) : null;
            const supplier = await ensureSupplier(tx, shop.userId, sourceProduct.supplier?.name || "");
            await tx.shopProduct.create({
              data: {
                shopId,
                productId: sourceProduct.id,
                sourceProductId: sourceProduct.id,
                sku: shopSku,
                productName: sourceProduct.name,
                pinyin: generatePinyinSearchText(sourceProduct.name),
                categoryId: category?.id || null,
                categoryName: category?.name || sourceProduct.category.name,
                supplierId: supplier?.id || null,
                costPrice: sourceProduct.costPrice,
                stock: 0,
                isPublic: sourceProduct.isPublic,
                isDiscontinued: sourceProduct.isDiscontinued,
                isShelfLife: sourceProduct.isShelfLife,
                shelfLifeDays: sourceProduct.shelfLifeDays,
                remark: sourceProduct.remark,
                specs: sourceProduct.specs ?? Prisma.JsonNull,
              },
            });
            return "success";
          }

          const category = shop.userId ? await ensureCategory(tx, shop.userId, categoryName) : null;
          const supplier = await ensureSupplier(tx, shop.userId, supplierName);
          const sourceCategory = category ?? await ensureCategory(tx, ownerId, "未分类");
          const normalizedImage = image ? storage.stripUrl(image) || image : null;
          const price = Number.isFinite(costPrice) ? costPrice : 0;
          const pinyinText = generatePinyinSearchText(name);
          // 主库编码全局唯一，检查范围包含已删除的历史商品。
          const skuTaken = sku && await tx.product.findUnique({ where: { sku }, select: { id: true } });
          const newSku = !sku
            ? `AUTO-${Date.now()}-${Math.floor(Math.random() * 10000)}`
            : skuTaken ? `${sku}-${Date.now()}-${Math.floor(Math.random() * 1000)}` : sku;

          const newProduct = await tx.product.create({
            data: {
              sku: newSku,
              jdSkuId: jdSkuText || null,
              name,
              pinyin: pinyinText,
              categoryId: sourceCategory.id,
              supplierId: supplier?.id || null,
              image: normalizedImage,
              costPrice: price,
              isPublic: true,
              isDiscontinued: false,
              userId: ownerId,
              libraryId: shop.libraryId,
            },
            select: { id: true },
          });

          await tx.shopProduct.create({
            data: {
              shopId,
              productId: newProduct.id,
              sourceProductId: newProduct.id,
              sku: sku || null,
              jdSkuId: jdSkuText || null,
              productName: name,
              pinyin: pinyinText,
              categoryId: category?.id || null,
              categoryName: category?.name || "未分类",
              supplierId: supplier?.id || null,
              costPrice: price,
              stock: 0,
              remark: remark || null,
              specs: Prisma.JsonNull,
            },
          });
          if (jdSkuText) {
            await replaceProductJdSkuMappings(tx, newProduct.id, ownerId, normalizeJdSkuIds(jdSkuText));
          }
          if (meituanSkuText) {
            await replaceProductMeituanSkuMappings(tx, newProduct.id, ownerId, normalizeMeituanSkuIds(meituanSkuText));
          }

          return "success";
        });
        results[outcome] += 1;
      } catch (error) {
        const reason = getRowFailure(error);
        if (!reason) console.error("Failed to import shop product row:", { shopId, rowNumber, error });
        results.failed += 1;
        results.errors.push(`第 ${rowNumber} 条数据：${reason || "保存失败，请联系管理员查看日志"}`);
      }
    }

    return NextResponse.json(results);
  } catch (error) {
    console.error("Failed to import shop products:", error);
    return NextResponse.json({ error: "店铺商品导入失败，请联系管理员查看日志" }, { status: 500 });
  }
}
