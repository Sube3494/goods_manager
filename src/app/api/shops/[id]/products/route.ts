import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/catalogPrisma";
import basePrisma from "@/lib/prisma";
import { resolveShopProductOrigins } from "@/lib/shopProductOrigin";
import { getAuthorizedUser } from "@/lib/auth";
import { getStorageStrategy } from "@/lib/storage";
import { normalizeJdSkuIds } from "@/lib/productJdSku";
import { normalizeMeituanSkuIds, replaceProductMeituanSkuMappings } from "@/lib/productMeituanSku";
import { Prisma } from "../../../../../../prisma/generated-client";
import { pinyin } from "pinyin-pro";

function generatePinyinSearchText(name: string): string {
  if (!name) return "";
  const fullPinyin = pinyin(name, { toneType: "none", type: "string", v: true }).replace(/\s+/g, "");
  const firstLetters = pinyin(name, { pattern: "first", toneType: "none", type: "string" }).replace(/\s+/g, "");
  return `${fullPinyin} ${firstLetters}`.toLowerCase();
}

function normalizeSku(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function findConflictingShopProductBySku(shopId: string, sku: string, excludeId?: string) {
  return prisma.shopProduct.findFirst({
    where: {
      shopId,
      sku,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: {
      id: true,
      productName: true,
    },
  });
}

async function findConflictingShopProductByJdSkuId(shopId: string, jdSkuId: string, excludeId?: string) {
  return prisma.shopProduct.findFirst({
    where: {
      shopId,
      jdSkuId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: {
      id: true,
      productName: true,
    },
  });
}

async function findConflictingShopProductByTaobaoSkuId(shopId: string, taobaoSkuId: string, excludeId?: string) {
  return prisma.shopProduct.findFirst({
    where: {
      shopId,
      taobaoSkuId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, productName: true },
  });
}

async function findConflictingShopProductByMeituanSkuId(shopId: string, meituanSkuId: string, excludeId?: string) {
  const targetIds = normalizeMeituanSkuIds(meituanSkuId);
  if (targetIds.length === 0) return null;
  const items = await prisma.shopProduct.findMany({
    where: {
      shopId,
      meituanSkuId: { not: null },
      ...(excludeId ? { id: { not: excludeId } } : {}),
    },
    select: { id: true, productName: true, meituanSkuId: true },
  });
  for (const item of items) {
    const itemIds = normalizeMeituanSkuIds(item.meituanSkuId);
    for (const tid of targetIds) {
      if (itemIds.includes(tid)) {
        return item;
      }
    }
  }
  return null;
}

async function getOwnedShop(shopId: string, userId: string, isAdmin: boolean) {
  return prisma.shop.findFirst({
    where: isAdmin ? { id: shopId } : { id: shopId, userId },
    select: { id: true, name: true, userId: true, libraryId: true },
  });
}

async function ensureUserCategories(userId: string | null | undefined, names: string[]) {
  if (!userId || names.length === 0) {
    return {
      categoryMap: new Map<string, string>(),
      createdNames: [] as string[],
    };
  }

  const normalizedNames = Array.from(new Set(names.map((name) => name.trim()).filter(Boolean)));
  if (normalizedNames.length === 0) {
    return {
      categoryMap: new Map<string, string>(),
      createdNames: [] as string[],
    };
  }

  const existing = await prisma.category.findMany({
    where: {
      userId,
      name: { in: normalizedNames },
    },
    select: { id: true, name: true },
  });

  const categoryMap = new Map(existing.map((category) => [category.name.trim(), category.id]));
  const missingNames = normalizedNames.filter((name) => !categoryMap.has(name));
  const createdNames: string[] = [];

  if (missingNames.length > 0) {
    for (const name of missingNames) {
      try {
        const created = await prisma.category.upsert({
          where: {
            name_userId: {
              name,
              userId,
            },
          },
          update: {},
          create: {
            name,
            userId,
          },
          select: { id: true, name: true },
        });
        categoryMap.set(created.name.trim(), created.id);
        createdNames.push(created.name.trim());
      } catch {
        const found = await prisma.category.findFirst({
          where: { userId, name },
          select: { id: true, name: true },
        });
        if (found) {
          categoryMap.set(found.name.trim(), found.id);
        }
      }
    }
  }

  return { categoryMap, createdNames };
}

async function ensureUserSuppliers(userId: string | null | undefined, names: string[]) {
  if (!userId || names.length === 0) {
    return new Map<string, string>();
  }

  const normalizedNames = Array.from(new Set(names.map((name) => name.trim()).filter(Boolean)));
  if (normalizedNames.length === 0) {
    return new Map<string, string>();
  }

  const existing = await prisma.supplier.findMany({
    where: {
      userId,
      name: { in: normalizedNames },
    },
    select: { id: true, name: true },
  });

  const supplierMap = new Map(existing.map((supplier) => [supplier.name, supplier.id]));
  const missingNames = normalizedNames.filter((name) => !supplierMap.has(name));

  if (missingNames.length > 0) {
    await prisma.supplier.createMany({
      data: missingNames.map((name) => ({ userId, name })),
      skipDuplicates: true,
    });

    const refreshed = await prisma.supplier.findMany({
      where: {
        userId,
        name: { in: normalizedNames },
      },
      select: { id: true, name: true },
    });

    return new Map(refreshed.map((supplier) => [supplier.name, supplier.id]));
  }

  return supplierMap;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthorizedUser("product:read");
    if (!user) {
      return NextResponse.json({ error: "Unauthorized or insufficient permissions" }, { status: 401 });
    }

    const { id: shopId } = await params;
    const shop = await getOwnedShop(shopId, user.id, user.role === "SUPER_ADMIN");
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    const search = request.nextUrl.searchParams.get("search") || "";
    const categoryName = request.nextUrl.searchParams.get("categoryName") || "all";
    const supplierId = request.nextUrl.searchParams.get("supplierId") || "all";
    const sortBy = request.nextUrl.searchParams.get("sortBy") || "sku-desc";
    const page = Math.max(1, parseInt(request.nextUrl.searchParams.get("page") || "1", 10));
    const allMode = request.nextUrl.searchParams.get("all") === "true";
    const idsOnly = request.nextUrl.searchParams.get("idsOnly") === "true";
    const templateIdsOnly = request.nextUrl.searchParams.get("templateIdsOnly") === "true";
    const pageSize = allMode ? 999999 : Math.min(parseInt(request.nextUrl.searchParams.get("pageSize") || "20", 10), 2000);
    const skip = (page - 1) * pageSize;

    if (templateIdsOnly) {
      const templateItems = await prisma.shopProduct.findMany({
        where: { shopId },
        select: { id: true, productId: true, sourceProductId: true },
      });
      const origins = await resolveShopProductOrigins(basePrisma, shopId, shop.userId || user.id, templateItems);
      const ids = Array.from(
        new Set(
          templateItems
            .flatMap((i) => [i.productId, i.sourceProductId, origins.get(i.id)])
            .filter((id): id is string => Boolean(id && typeof id === "string" && id.trim().length > 0))
        )
      );
      return NextResponse.json({ ids, total: ids.length });
    }

    const where = {
      shopId,
      ...(categoryName !== "all" ? { categoryName } : {}),
      ...(supplierId === "unknown" ? { supplierId: null } : supplierId !== "all" ? { supplierId } : {}),
      ...(search
        ? {
            OR: [
              { sku: { contains: search, mode: "insensitive" as const } },
              { jdSkuId: { contains: search, mode: "insensitive" as const } },
              { productName: { contains: search, mode: "insensitive" as const } },
              { pinyin: { contains: search.toLowerCase(), mode: "insensitive" as const } },
              { categoryName: { contains: search, mode: "insensitive" as const } },
              { product: { name: { contains: search, mode: "insensitive" as const } } },
              { product: { pinyin: { contains: search.toLowerCase(), mode: "insensitive" as const } } },
              { product: { category: { name: { contains: search, mode: "insensitive" as const } } } },
            ],
          }
        : {}),
    };

    const naturalSortBySku = async () => {
      const allItems = await prisma.shopProduct.findMany({
        where,
        select: {
          id: true,
          sku: true,
        },
      });

      allItems.sort((a, b) => {
        const aVal = a.sku || "";
        const bVal = b.sku || "";
        return sortBy === "sku-desc"
          ? bVal.localeCompare(aVal, "zh-CN", { numeric: true, sensitivity: "base" })
          : aVal.localeCompare(bVal, "zh-CN", { numeric: true, sensitivity: "base" });
      });

      return allItems;
    };

    if (sortBy === "sku-asc" || sortBy === "sku-desc") {
      const sortedItems = await naturalSortBySku();

      if (idsOnly) {
        return NextResponse.json({ ids: sortedItems.map((item) => item.id), total: sortedItems.length });
      }

      const pageIds = sortedItems.slice(skip, skip + pageSize).map((item) => item.id);
      const pagedItems = await prisma.shopProduct.findMany({
        where: {
          id: { in: pageIds },
        },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              image: true,
              categoryId: true,
              supplierId: true,
              category: { select: { name: true } },
              jdSkuMappings: { select: { jdSkuId: true } },
              isBundle: true,
              bundleItems: true,
            },
          },
        },
      });

      const orderedItems = pageIds
        .map((id) => pagedItems.find((item) => item.id === id))
        .filter((item): item is NonNullable<typeof item> => Boolean(item));

      const storage = await getStorageStrategy();
      const resolved = orderedItems.map((item) => {
        const aggregatedJdSkuIds = Array.from(new Set([
          ...normalizeJdSkuIds(item.jdSkuId),
          ...(item.product?.jdSkuMappings?.map((mapping: any) => mapping.jdSkuId) || []),
        ]));
        return {
          id: item.id,
          sourceProductId: item.sourceProductId || item.productId || item.id,
          productId: item.productId || null,
          sku: item.sku || null,
          jdSkuId: aggregatedJdSkuIds.join(",") || item.jdSkuId || null,
          jdSkuIds: aggregatedJdSkuIds,
          taobaoSkuId: item.taobaoSkuId || null,
          name: item.productName || item.product?.name || "未命名商品",
          image: item.productImage
            ? storage.resolveUrl(item.productImage)
            : item.product?.image
            ? storage.resolveUrl(item.product.image)
            : null,
          categoryId: item.categoryId || item.product?.categoryId || null,
          categoryName: item.categoryName || item.product?.category?.name || "未分类",
          supplierId: item.supplierId || item.product?.supplierId || null,
          costPrice: item.costPrice ?? 0,
          stock: item.stock ?? 0,
          isPublic: item.isPublic ?? true,
          isDiscontinued: item.isDiscontinued ?? false,
          isShelfLife: item.isShelfLife ?? false,
          shelfLifeDays: item.shelfLifeDays ?? null,
          isBundle: item.isBundle ?? item.product?.isBundle ?? false,
          bundleItems: item.bundleItems ?? item.product?.bundleItems ?? null,
          sourceType: "shopProduct" as const,
          shopProductId: item.id,
          isStandaloneShopProduct: !item.productId,
          remark: item.remark || null,
          specs: item.specs ?? null,
          createdAt: item.createdAt,
          updatedAt: item.updatedAt,
        };
      });

      return NextResponse.json({
        items: resolved,
        total: sortedItems.length,
        page,
        pageSize,
        hasMore: page * pageSize < sortedItems.length,
      });
    }

    if (idsOnly) {
      const ids = await prisma.shopProduct.findMany({
        where,
        select: { id: true },
        orderBy:
          sortBy === "sku-desc" ? { sku: "desc" } :
          sortBy === "createdAt-desc" ? { createdAt: "desc" } :
          sortBy === "createdAt-asc" ? { createdAt: "asc" } :
          sortBy === "stock-desc" ? { stock: "desc" } :
          sortBy === "stock-asc" ? { stock: "asc" } :
          sortBy === "name-asc" ? { productName: "asc" } :
          { sku: "desc" },
      });
      return NextResponse.json({ ids: ids.map((item) => item.id), total: ids.length });
    }

    const [items, total] = await Promise.all([
      prisma.shopProduct.findMany({
        where,
        include: {
          product: {
            select: {
              id: true,
              name: true,
              image: true,
              categoryId: true,
              supplierId: true,
              category: { select: { name: true } },
              jdSkuMappings: { select: { jdSkuId: true } },
              meituanSkuMappings: { select: { meituanSkuId: true } },
              isBundle: true,
              bundleItems: true,
            },
          },
        },
        orderBy:
          sortBy === "sku-desc" ? { sku: "desc" } :
          sortBy === "createdAt-desc" ? { createdAt: "desc" } :
          sortBy === "createdAt-asc" ? { createdAt: "asc" } :
          sortBy === "stock-desc" ? { stock: "desc" } :
          sortBy === "stock-asc" ? { stock: "asc" } :
          sortBy === "name-asc" ? { productName: "asc" } :
          { sku: "desc" },
        skip,
        take: pageSize,
      }),
      prisma.shopProduct.count({ where }),
    ]);

    const storage = await getStorageStrategy();
    const resolved = items.map((item) => {
      const aggregatedJdSkuIds = Array.from(new Set([
        ...normalizeJdSkuIds(item.jdSkuId),
        ...(item.product?.jdSkuMappings?.map((mapping: any) => mapping.jdSkuId) || []),
      ]));
      const aggregatedMeituanSkuIds = Array.from(new Set(
        [
          item.meituanSkuId,
          ...(item.product?.meituanSkuMappings?.map((mapping: any) => mapping.meituanSkuId) || []),
        ].filter(Boolean)
      ));
      return {
        id: item.id,
        sourceProductId: item.sourceProductId || item.productId || item.id,
        productId: item.productId || null,
        sku: item.sku || null,
        jdSkuId: aggregatedJdSkuIds.join(",") || item.jdSkuId || null,
        jdSkuIds: aggregatedJdSkuIds,
        meituanSkuId: item.meituanSkuId || aggregatedMeituanSkuIds.join(",") || null,
        meituanSkuIds: aggregatedMeituanSkuIds,
        taobaoSkuId: item.taobaoSkuId || null,
        name: item.productName || item.product?.name || "未命名商品",
        image: item.productImage
          ? storage.resolveUrl(item.productImage)
          : item.product?.image
          ? storage.resolveUrl(item.product.image)
          : null,
        categoryId: item.categoryId || item.product?.categoryId || null,
        categoryName: item.categoryName || item.product?.category?.name || "未分类",
        supplierId: item.supplierId || item.product?.supplierId || null,
        costPrice: item.costPrice ?? 0,
        stock: item.stock ?? 0,
        isPublic: item.isPublic ?? true,
        isDiscontinued: item.isDiscontinued ?? false,
        isShelfLife: item.isShelfLife ?? false,
        shelfLifeDays: item.shelfLifeDays ?? null,
        isBundle: item.isBundle ?? item.product?.isBundle ?? false,
        bundleItems: item.bundleItems ?? item.product?.bundleItems ?? null,
        sourceType: "shopProduct" as const,
        shopProductId: item.id,
        isStandaloneShopProduct: !item.productId,
        remark: item.remark || null,
        specs: item.specs ?? null,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    });

    return NextResponse.json({
      items: resolved,
      total,
      page,
      pageSize,
      hasMore: page * pageSize < total,
    });
  } catch (error) {
    console.error("Failed to fetch shop products:", error);
    return NextResponse.json({ error: "Failed to fetch shop products" }, { status: 500 });
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthorizedUser("product:update");
    if (!user) {
      return NextResponse.json({ error: "Unauthorized or insufficient permissions" }, { status: 401 });
    }

    const { id: shopId } = await params;
    const shop = await getOwnedShop(shopId, user.id, user.role === "SUPER_ADMIN");
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    const body = await request.json();
    const itemId = String(body?.id || "").trim();

    if (!itemId) {
      return NextResponse.json({ error: "Missing shop product ID" }, { status: 400 });
    }

    const existing = await prisma.shopProduct.findFirst({
      where: {
        id: itemId,
        shopId,
      },
      select: {
        id: true,
        productId: true,
        sourceProductId: true,
        productImage: true,
        sortNumber: true,
        sortGroupName: true,
        sortCategoryName: true,
        shopId: true,
        shop: {
          select: {
            userId: true,
          },
        },
        product: {
          select: {
            id: true,
            isShopOnly: true,
            userId: true,
            image: true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Shop product not found" }, { status: 404 });
    }

    // 查询可能关联的来源商品图片
    let sourceProductImage: string | null = null;
    if (existing.sourceProductId) {
      const sourceProd = await prisma.product.findUnique({
        where: { id: existing.sourceProductId },
        select: { image: true },
      });
      sourceProductImage = sourceProd?.image || null;
    }

    const productName = String(body?.name || "").trim();
    const normalizedSku = normalizeSku(body?.sku);
    const normalizedJdSkuId = normalizeSku(body?.jdSkuId);
    const normalizedMeituanSkuIds = normalizeMeituanSkuIds(body?.meituanSkuIds ?? body?.meituanSkuId);
    const normalizedMeituanSkuId = normalizedMeituanSkuIds.length > 0 ? normalizedMeituanSkuIds.join(",") : null;
    const normalizedTaobaoSkuId = normalizeSku(body?.taobaoSkuId);
    const categoryId = typeof body?.categoryId === "string" ? body.categoryId.trim() : "";
    const categoryName = String(body?.categoryName || "").trim();
    const productImage = typeof body?.image === "string" ? body.image.trim() : "";
    const supplierId = typeof body?.supplierId === "string" ? body.supplierId.trim() : "";
    const costPrice = Number(body?.costPrice ?? 0);
    const isPublic = Boolean(body?.isPublic ?? true);
    const isDiscontinued = Boolean(body?.isDiscontinued ?? false);
    const remark = typeof body?.remark === "string" ? body.remark.trim() : "";
    const isShelfLife = Boolean(body?.isShelfLife ?? false);
    const shelfLifeDays = body?.shelfLifeDays !== undefined && body.shelfLifeDays !== null ? Number(body.shelfLifeDays) : null;
    const sortNumber = body?.sortNumber !== undefined && body.sortNumber !== null && body.sortNumber !== "" ? Number(body.sortNumber) : null;
    const sortGroupName = typeof body?.sortGroupName === "string" ? body.sortGroupName.trim() : "";
    const sortCategoryName = typeof body?.sortCategoryName === "string" ? body.sortCategoryName.trim() : "";
    if (!productName) {
      return NextResponse.json({ error: "商品名称不能为空" }, { status: 400 });
    }

    if (normalizedSku) {
      const conflictingShopProduct = await findConflictingShopProductBySku(shopId, normalizedSku, existing.id);
      if (conflictingShopProduct) {
        return NextResponse.json({
          error: `当前店铺内商品编码 (SKU) "${normalizedSku}" 已存在，请使用其他编码`,
        }, { status: 409 });
      }
    }

    if (normalizedJdSkuId) {
      const conflictingShopProduct = await findConflictingShopProductByJdSkuId(shopId, normalizedJdSkuId, existing.id);
      if (conflictingShopProduct) {
        return NextResponse.json({
          error: `当前店铺内 JD SKU ID "${normalizedJdSkuId}" 已存在，请检查映射商品`,
        }, { status: 409 });
      }
    }

    if (normalizedTaobaoSkuId) {
      const conflictingShopProduct = await findConflictingShopProductByTaobaoSkuId(shopId, normalizedTaobaoSkuId, existing.id);
      if (conflictingShopProduct) {
        return NextResponse.json({
          error: `当前店铺内淘宝 SKU ID "${normalizedTaobaoSkuId}" 已存在，请检查映射商品`,
        }, { status: 409 });
      }
    }

    const storage = await getStorageStrategy();
    const normalizedProductImage = storage.stripUrl(productImage) || null;

    // 智能继承判定：如果提交图片与关联主图/来源图一致，保持 null 继承模式；否则保存独立图片
    const inheritedRawImage = existing.product?.image || sourceProductImage;
    const inheritedStrippedImage = inheritedRawImage ? storage.stripUrl(inheritedRawImage) : null;

    let finalProductImage: string | null = null;
    if (normalizedProductImage) {
      if (inheritedStrippedImage && (normalizedProductImage === inheritedStrippedImage || storage.resolveUrl(normalizedProductImage) === storage.resolveUrl(inheritedStrippedImage))) {
        // 与继承主图一致，保持 null 以防破坏继承关系
        finalProductImage = null;
      } else {
        // 用户手动更改了独立图片
        finalProductImage = normalizedProductImage;
      }
    } else if (existing.productImage) {
      finalProductImage = existing.productImage;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const targetOwnerId = existing.shop?.userId || user.id;

      // 1. 如果有美团 ID，自动解绑并清理当前店铺内其他商品上已占用的美团 ID，防止唯一索引冲突
      if (normalizedMeituanSkuIds.length > 0) {
        const conflictingItems = await tx.shopProduct.findMany({
          where: {
            shopId: existing.shopId,
            id: { not: existing.id },
            meituanSkuId: { not: null },
          },
          select: { id: true, meituanSkuId: true, productId: true },
        });

        for (const other of conflictingItems) {
          const otherIds = normalizeMeituanSkuIds(other.meituanSkuId);
          const remainingIds = otherIds.filter((id) => !normalizedMeituanSkuIds.includes(id));
          if (remainingIds.length !== otherIds.length) {
            await tx.shopProduct.update({
              where: { id: other.id },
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
                .filter((id) => !normalizedMeituanSkuIds.includes(id));
              await replaceProductMeituanSkuMappings(tx, other.productId, targetOwnerId, remainingOtherProductMeituanSkuIds);
            }
          }
        }
      }

      // 2. 更新当前店铺商品
      const item = await tx.shopProduct.update({
        where: { id: existing.id },
        data: {
          productId: existing.productId || null,
          sourceProductId: existing.sourceProductId || null,
          productName,
          pinyin: generatePinyinSearchText(productName),
          sku: normalizedSku,
          jdSkuId: normalizedJdSkuId,
          meituanSkuId: normalizedMeituanSkuId,
          taobaoSkuId: normalizedTaobaoSkuId,
          categoryId: categoryId || null,
          categoryName: categoryName || "未分类",
          productImage: finalProductImage,
          supplierId: supplierId || null,
          costPrice: Number.isFinite(costPrice) ? costPrice : 0,
          isPublic,
          isDiscontinued,
          remark: remark || null,
          specs: Prisma.JsonNull,
          isShelfLife,
          shelfLifeDays: Number.isFinite(shelfLifeDays) ? shelfLifeDays : null,
          isBundle: "isBundle" in body ? Boolean(body.isBundle) : undefined,
          bundleItems: "bundleItems" in body ? (Array.isArray(body.bundleItems) ? body.bundleItems : (body.isBundle ? [] : Prisma.JsonNull)) : undefined,
          sortNumber: "sortNumber" in body ? (sortNumber !== null && Number.isFinite(sortNumber) ? Math.trunc(sortNumber) : null) : existing.sortNumber,
          sortGroupName: "sortGroupName" in body ? sortGroupName || null : existing.sortGroupName,
          sortCategoryName: "sortCategoryName" in body ? sortCategoryName || null : existing.sortCategoryName,
        },
        select: {
          id: true,
          productId: true,
          sourceProductId: true,
          sku: true,
          jdSkuId: true,
          meituanSkuId: true,
          taobaoSkuId: true,
          productName: true,
          productImage: true,
          categoryId: true,
          categoryName: true,
          supplierId: true,
          costPrice: true,
          stock: true,
          isPublic: true,
          isDiscontinued: true,
          isShelfLife: true,
          shelfLifeDays: true,
          isBundle: true,
          bundleItems: true,
          sortNumber: true,
          sortGroupName: true,
          sortCategoryName: true,
          remark: true,
          specs: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      // 3. 同步主库映射
      if (existing.productId) {
        const otherShopProducts = await tx.shopProduct.findMany({
          where: {
            productId: existing.productId,
            id: { not: existing.id },
            shop: { userId: targetOwnerId },
          },
          select: { meituanSkuId: true },
        });
        const allMeituanSkuIds = Array.from(new Set([
          ...normalizedMeituanSkuIds,
          ...otherShopProducts.flatMap((p) => normalizeMeituanSkuIds(p.meituanSkuId)),
        ]));
        await replaceProductMeituanSkuMappings(tx, existing.productId, targetOwnerId, allMeituanSkuIds);
      }

      return item;
    });

    const resolvedImage = updated.productImage
      ? storage.resolveUrl(updated.productImage)
      : existing.product?.image
      ? storage.resolveUrl(existing.product.image)
      : sourceProductImage
      ? storage.resolveUrl(sourceProductImage)
      : null;

    return NextResponse.json({
      id: updated.id,
      productId: updated.productId || null,
      sourceProductId: updated.sourceProductId,
      sku: updated.sku || null,
      jdSkuId: updated.jdSkuId || null,
      meituanSkuId: updated.meituanSkuId || null,
      meituanSkuIds: normalizeMeituanSkuIds(updated.meituanSkuId),
      taobaoSkuId: updated.taobaoSkuId || null,
      name: updated.productName || "未命名商品",
      image: resolvedImage,
      categoryId: updated.categoryId || null,
      categoryName: updated.categoryName || "未分类",
      supplierId: updated.supplierId || null,
      costPrice: updated.costPrice ?? 0,
      stock: updated.stock ?? 0,
      isPublic: updated.isPublic ?? true,
      isDiscontinued: updated.isDiscontinued ?? false,
      isShelfLife: updated.isShelfLife ?? false,
      shelfLifeDays: updated.shelfLifeDays ?? null,
      isBundle: updated.isBundle ?? false,
      bundleItems: updated.bundleItems ?? null,
      sortNumber: updated.sortNumber ?? null,
      sortGroupName: updated.sortGroupName || null,
      sortCategoryName: updated.sortCategoryName || null,
      remark: updated.remark || null,
      specs: null,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    });
  } catch (error) {
    console.error("Failed to update shop product:", error);
    return NextResponse.json({ error: "Failed to update shop product" }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthorizedUser("product:update");
    if (!user) {
      return NextResponse.json({ error: "Unauthorized or insufficient permissions" }, { status: 401 });
    }

    const { id: shopId } = await params;
    const shop = await getOwnedShop(shopId, user.id, user.role === "SUPER_ADMIN");
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    const body = await request.json();
    const productIds = Array.isArray(body?.productIds)
      ? body.productIds.map((item: unknown) => String(item)).filter(Boolean)
      : [];

    if (productIds.length === 0) {
      return NextResponse.json({ error: "Missing product IDs" }, { status: 400 });
    }

    const products = await prisma.product.findMany({
      where: {
        id: { in: productIds },
        isPublic: true,
        isShopOnly: false,
      },
      select: {
        id: true,
        sku: true,
        name: true,
        image: true,
        categoryId: true,
        supplierId: true,
        costPrice: true,
        stock: true,
        isPublic: true,
        isDiscontinued: true,
        isShelfLife: true,
        shelfLifeDays: true,
        isBundle: true,
        bundleItems: true,
        remark: true,
        specs: true,
        libraryId: true,
        category: { select: { name: true } },
        supplier: { select: { name: true } },
      },
    });

    if (products.length === 0) {
      return NextResponse.json({ error: "没有可加入店铺的公开商品" }, { status: 404 });
    }

    const productSkus = Array.from(
      new Set(
        products
          .map((product) => normalizeSku(product.sku))
          .filter((sku): sku is string => Boolean(sku))
      )
    );

    const [existingAssignments, existingSkuAssignments] = await Promise.all([
      prisma.shopProduct.findMany({
        where: {
          shopId,
        },
        select: {
          id: true,
          productId: true,
          sourceProductId: true,
        },
      }),
      productSkus.length > 0
        ? prisma.shopProduct.findMany({
            where: {
              shopId,
              sku: { in: productSkus },
            },
            select: {
              sku: true,
            },
          })
        : Promise.resolve([]),
    ]);
    const origins = await resolveShopProductOrigins(basePrisma, shopId, shop.userId || user.id, existingAssignments);
    const existingAssignmentSet = new Set(
      existingAssignments.flatMap((item) => [item.productId, item.sourceProductId, origins.get(item.id)]).filter((value): value is string => Boolean(value))
    );

    const targetUserId = shop.userId || user.id;

    // 收集商品分类名称，若 category 对象为空但 categoryId 存在，做一次兜底查询
    const missingCatIds = products
      .filter((p) => !p.category?.name && p.categoryId)
      .map((p) => p.categoryId);
    let fallbackCategoryMap = new Map<string, string>();
    if (missingCatIds.length > 0) {
      const fallbackList = await prisma.category.findMany({
        where: { id: { in: missingCatIds } },
        select: { id: true, name: true },
      });
      fallbackCategoryMap = new Map(fallbackList.map((c) => [c.id, c.name.trim()]));
    }

    const categoryNamesToEnsure = Array.from(
      new Set(
        products
          .map((product) => (product.category?.name || (product.categoryId ? fallbackCategoryMap.get(product.categoryId) : "") || "").trim())
          .filter(Boolean)
      )
    );

    const { categoryMap, createdNames } = await ensureUserCategories(
      targetUserId,
      categoryNamesToEnsure
    );

    // 如果当前操作用户与店铺所有者不同，也同步为当前用户确保这些分类存在，防止前端分类筛选查不到
    if (user.id && user.id !== targetUserId && categoryNamesToEnsure.length > 0) {
      await ensureUserCategories(user.id, categoryNamesToEnsure);
    }

    const supplierMap = await ensureUserSuppliers(
      targetUserId,
      products.map((product) => product.supplier?.name || "").filter(Boolean)
    );

    const existingSkuSet = new Set(
      existingSkuAssignments
        .map((item) => normalizeSku(item.sku))
        .filter((sku): sku is string => Boolean(sku))
    );

    let skippedAssignmentCount = 0;
    let copiedWithoutSkuCount = 0;
    const productsToCreate = products.flatMap((product) => {
      if (existingAssignmentSet.has(product.id)) {
        skippedAssignmentCount += 1;
        return [];
      }

      // 判定是否是跨库复制：当主商品的库 ID 不等于店铺所属的库 ID 时，判定为跨库复制
      const isCrossLibrary = product.libraryId !== shop.libraryId;

      let nextSku = null;
      if (!isCrossLibrary) {
        const normalizedProductSku = normalizeSku(product.sku);
        if (normalizedProductSku && existingSkuSet.has(normalizedProductSku)) {
          nextSku = null;
          copiedWithoutSkuCount += 1;
        } else {
          nextSku = normalizedProductSku;
        }
      } else {
        // 跨库复制时，直接抹除 SKU 编号（强制为 null），并在此记录一下抹除编号的数量以做提醒
        if (normalizeSku(product.sku)) {
          copiedWithoutSkuCount += 1;
        }
      }

      if (nextSku) {
        existingSkuSet.add(nextSku);
      }
      return [{
        ...product,
        sku: nextSku,
      }];
    });
    const skippedCount = skippedAssignmentCount;

    const result = await prisma.shopProduct.createMany({
      data: productsToCreate.map((product) => {
        const rawCategoryName = (product.category?.name || (product.categoryId ? fallbackCategoryMap.get(product.categoryId) : "") || "").trim();
        const targetCategoryId = rawCategoryName ? (categoryMap.get(rawCategoryName) || null) : null;
        const targetCategoryName = rawCategoryName || null;

        return {
          shopId,
          productId: product.id,
          sourceProductId: product.id,
          sku: product.sku,
          jdSkuId: null,
          meituanSkuId: null,
          taobaoSkuId: null,
          doudianSkuId: null,
          productName: product.name,
          pinyin: generatePinyinSearchText(product.name),
          productImage: null,
          categoryId: targetCategoryId,
          categoryName: targetCategoryName,
          supplierId: product.supplier?.name ? (supplierMap.get(product.supplier.name.trim()) || null) : null,
          costPrice: typeof product.costPrice === "number" && Number.isFinite(product.costPrice) ? product.costPrice : 0,
          stock: 0,
          isPublic: product.isPublic,
          isDiscontinued: product.isDiscontinued,
          isShelfLife: product.isShelfLife ?? false,
          shelfLifeDays: product.shelfLifeDays ?? null,
          remark: product.remark,
          specs: product.specs ?? Prisma.JsonNull,
        };
      }),
      skipDuplicates: true,
    });

    const createdCatMessage = createdNames.length > 0 ? `，并自动为店铺创建分类「${createdNames.join("、")}」` : "";

    return NextResponse.json({
      success: true,
      count: result.count,
      skipped: skippedCount,
      createdCategories: createdNames,
      message:
        `成功加入 ${shop.name} ${result.count} 条${createdCatMessage}${skippedCount > 0 ? `，跳过 ${skippedCount} 条已复制商品` : ""}${copiedWithoutSkuCount > 0 ? `，其中 ${copiedWithoutSkuCount} 条因 SKU 冲突未带编号复制` : ""}`,
    });
  } catch (error) {
    console.error("Failed to assign products to shop:", error);
    return NextResponse.json({ error: "Failed to assign products to shop" }, { status: 500 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthorizedUser("product:update");
    if (!user) {
      return NextResponse.json({ error: "Unauthorized or insufficient permissions" }, { status: 401 });
    }

    const { id: shopId } = await params;
    const shop = await getOwnedShop(shopId, user.id, user.role === "SUPER_ADMIN");
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    const body = await request.json();
    const ids = Array.isArray(body?.ids)
      ? body.ids.map((item: unknown) => String(item)).filter(Boolean)
      : [];

    if (ids.length === 0) {
      return NextResponse.json({ error: "Missing shop product IDs" }, { status: 400 });
    }

    const updateData: Record<string, unknown> = {};

    if (typeof body?.categoryId === "string") {
      updateData.categoryId = body.categoryId.trim() || null;
      updateData.categoryName = typeof body?.categoryName === "string" && body.categoryName.trim()
        ? body.categoryName.trim()
        : "未分类";
    }

    if (typeof body?.supplierId === "string") {
      updateData.supplierId = body.supplierId.trim() || null;
    }

    if (typeof body?.isPublic === "boolean") {
      updateData.isPublic = body.isPublic;
    }

    if (body?.costPrice !== undefined) {
      const costPrice = Number(body.costPrice);
      updateData.costPrice = Number.isFinite(costPrice) ? costPrice : 0;
    }

    // stock 字段禁止通过此接口手动修改，库存只能通过采购入库生成批次

    if (body?.isShelfLife !== undefined) {
      updateData.isShelfLife = Boolean(body.isShelfLife);
      if (body.isShelfLife === false) {
        updateData.shelfLifeDays = null;
      } else if (body?.shelfLifeDays !== undefined) {
        const shelfLifeDays = Number(body.shelfLifeDays);
        updateData.shelfLifeDays = Number.isFinite(shelfLifeDays) ? Math.max(1, Math.trunc(shelfLifeDays)) : null;
      }
    }

    if (typeof body?.isBundle === "boolean") {
      updateData.isBundle = body.isBundle;
      if (!body.isBundle && body.bundleItems === undefined) {
        updateData.bundleItems = Prisma.JsonNull;
      }
    }
    if (typeof body?.bundleItems !== "undefined") {
      updateData.bundleItems = Array.isArray(body.bundleItems) && body.bundleItems.length > 0 ? body.bundleItems : (body.isBundle ? [] : Prisma.JsonNull);
      if (Array.isArray(body.bundleItems) && body.bundleItems.length > 0 && typeof body?.isBundle === "undefined") {
        updateData.isBundle = true;
      }
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    const result = await prisma.shopProduct.updateMany({
      where: {
        shopId,
        id: { in: ids },
      },
      data: updateData,
    });

    return NextResponse.json({
      success: true,
      count: result.count,
    });
  } catch (error) {
    console.error("Failed to batch update shop products:", error);
    return NextResponse.json({ error: "Failed to batch update shop products" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getAuthorizedUser("product:update");
    if (!user) {
      return NextResponse.json({ error: "Unauthorized or insufficient permissions" }, { status: 401 });
    }

    const { id: shopId } = await params;
    const shop = await getOwnedShop(shopId, user.id, user.role === "SUPER_ADMIN");
    if (!shop) {
      return NextResponse.json({ error: "Shop not found" }, { status: 404 });
    }

    const body = await request.json();
    const shopProductIds = Array.isArray(body?.productIds)
      ? body.productIds.map((item: unknown) => String(item)).filter(Boolean)
      : [];

    if (shopProductIds.length === 0) {
      return NextResponse.json({ error: "Missing product IDs" }, { status: 400 });
    }

    const result = await prisma.shopProduct.deleteMany({
      where: {
        shopId,
        id: { in: shopProductIds },
      },
    });

    return NextResponse.json({
      success: true,
      count: result.count,
      message: `已从 ${shop.name} 移出 ${result.count} 个商品`,
    });
  } catch (error) {
    console.error("Failed to remove products from shop:", error);
    return NextResponse.json({ error: "Failed to remove products from shop" }, { status: 500 });
  }
}
