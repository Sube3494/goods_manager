import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getStorageStrategy } from "@/lib/storage";
import { PurchaseOrderItem, TrackingInfo } from "@/lib/types";
import { Prisma } from "../../../../prisma/generated-client";
import { getFreshSession } from "@/lib/auth";
import { hasPermission, SessionUser } from "@/lib/permissions";
import { FinanceMath } from "@/lib/math";
import { AUTO_INBOUND_NOTE_KEYWORD, AUTO_INBOUND_TYPE, ORDER_SHORTAGE_PURCHASE_NOTE_KEYWORD } from "@/lib/purchaseOrderTypes";
import { PurchaseProductNotFoundError, sanitizePurchaseOrderItems } from "@/lib/purchaseOrderItems";
import { InventoryService } from "@/services/inventoryService";
import { allocateShippingToPurchaseItems, calculatePurchaseOrderTotalAmount } from "@/lib/purchaseCosting";
import { parseAsShanghaiTime } from "@/lib/dateUtils";
import { isAddressDisabled } from "@/lib/addressBook";
import { buildShopProductPurchaseHistoryWhere } from "@/lib/purchaseHistory";

export async function resolvePurchaseOrderResponse<T extends {
  status?: string;
  paymentVouchers?: unknown;
  trackingData?: unknown;
  items: Array<{
    shopProduct?: {
      productImage?: string | null;
      productName?: string | null;
    } | null;
    product?: {
      image?: string | null;
    } | null;
  }>;
}>(purchase: T, storageStrategy?: Awaited<ReturnType<typeof getStorageStrategy>>) {
  const storage = storageStrategy ?? await getStorageStrategy();
  const normalizedStatus = purchase.status === "Draft" ? "Confirmed" : purchase.status;

  return {
    ...purchase,
    status: normalizedStatus,
    paymentVouchers: Array.isArray(purchase.paymentVouchers)
      ? purchase.paymentVouchers.map((voucher) => typeof voucher === "string" ? storage.resolveUrl(voucher) : voucher)
      : purchase.paymentVouchers,
    trackingData: Array.isArray(purchase.trackingData)
      ? (purchase.trackingData as (TrackingInfo & { url?: string })[])
        .filter((tracking) => tracking && typeof tracking === "object" && !Array.isArray(tracking))
        .map((tracking) => ({
            ...tracking,
            url: typeof tracking.url === "string" ? storage.resolveUrl(tracking.url) : tracking.url,
            waybillImage: typeof tracking.waybillImage === "string" ? storage.resolveUrl(tracking.waybillImage) : tracking.waybillImage,
            waybillImages: Array.isArray(tracking.waybillImages)
              ? tracking.waybillImages.filter((image) => typeof image === "string").map((image) => storage.resolveUrl(image))
              : tracking.waybillImages,
          }))
      : purchase.trackingData,
    items: purchase.items.map((item) => ({
      ...item,
      shopProduct: item.shopProduct
        ? {
            ...item.shopProduct,
            name: item.shopProduct.productName || "未命名商品",
            image: item.shopProduct.productImage
              ? storage.resolveUrl(item.shopProduct.productImage)
              : item.product?.image
              ? storage.resolveUrl(item.product.image)
              : null,
          }
        : null,
      product: item.product
        ? {
            ...item.product,
            image: item.product.image ? storage.resolveUrl(item.product.image) : null,
          }
        : null,
    })),
  };
}

// 获取所有采购订单
export async function GET(request: Request) {
  const session = await getFreshSession() as SessionUser | null;
  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const orderId = String(searchParams.get("orderId") || searchParams.get("id") || "").trim();
  const productId = searchParams.get("productId");
  const search = String(searchParams.get("search") || "").trim();
  const statusFilter = String(searchParams.get("status") || "").trim();
  const shopFilter = String(searchParams.get("shop") || "").trim();
  const page = Math.max(1, parseInt(searchParams.get("page") || "1"));
  const rawPageSize = parseInt(searchParams.get("pageSize") || "50", 10);
  const pageSize = Math.min(5000, Math.max(1, Number.isFinite(rawPageSize) ? rawPageSize : 50));
  const skip = (page - 1) * pageSize;

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // 权限检查
  const permission = type === "Inbound" ? "inbound:manage" : "purchase:manage";
  if (!hasPermission(session, permission)) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  try {
    const andWhere: Prisma.PurchaseOrderWhereInput[] = [];
    if (orderId) {
      andWhere.push({ id: orderId });
    }
    if (type === "Inbound") {
      andWhere.push({
        OR: [
          { type: "Inbound" },
          { type: AUTO_INBOUND_TYPE },
          { type: "Return" },
          { type: "InternalReturn" },
          { status: "Received" },
        ],
      });
    } else if (type) {
      andWhere.push({ type });
    } else {
      andWhere.push({
        AND: [
          {
            NOT: {
              OR: [
                { type: "Inbound" },
                { type: AUTO_INBOUND_TYPE },
                { type: "Return" },
                { type: "InternalReturn" },
              ],
            },
          },
          { NOT: { id: { startsWith: "PO-AUTO-" } } },
          {
            OR: [
              { note: null },
              { NOT: { note: { contains: AUTO_INBOUND_NOTE_KEYWORD, mode: "insensitive" } } },
            ],
          },
          {
            OR: [
              { note: null },
              { NOT: { note: { contains: ORDER_SHORTAGE_PURCHASE_NOTE_KEYWORD, mode: "insensitive" } } },
            ],
          },
        ],
      });
    }
    if (statusFilter && statusFilter !== "All") {
      if (statusFilter === "Confirmed") {
        andWhere.push({ status: { in: ["Confirmed", "Ordered", "Shipped", "Draft"] } });
      } else {
        andWhere.push({ status: statusFilter });
      }
    }
    if (shopFilter && shopFilter !== "All") {
      andWhere.push({ shopName: shopFilter });
    }
    if (search) {
      andWhere.push({
        OR: [
          { id: { contains: search, mode: "insensitive" } },
          { shopName: { contains: search, mode: "insensitive" } },
          {
            items: {
              some: {
                OR: [
                  { supplier: { name: { contains: search, mode: "insensitive" } } },
                  { product: { name: { contains: search, mode: "insensitive" } } },
                  { shopProduct: { productName: { contains: search, mode: "insensitive" } } },
                  { shopProduct: { sku: { contains: search, mode: "insensitive" } } },
                ],
              },
            },
          },
        ],
      });
    }
    if (productId) {
      // Resolve shop products first: a shared template does not identify a shop.
      const relatedProductIds = new Set<string>([productId]);
      const relatedShopProductIds = new Set<string>([productId]);

      const targetShopProduct = await prisma.shopProduct.findUnique({
        where: { id: productId },
        select: { id: true, productId: true, sourceProductId: true, shop: { select: { name: true } } },
      });
      if (targetShopProduct) {
        andWhere.push(buildShopProductPurchaseHistoryWhere(targetShopProduct));
      } else {
        const linkedShopProducts = await prisma.shopProduct.findMany({
          where: {
            OR: [
              { productId },
              { sourceProductId: productId, productId: { not: null } },
            ],
          },
          select: { id: true, productId: true },
        });
        linkedShopProducts.forEach((sp) => {
          relatedShopProductIds.add(sp.id);
          if (sp.productId) relatedProductIds.add(sp.productId);
        });

        andWhere.push({
          items: {
            some: {
              OR: [
                { productId: { in: Array.from(relatedProductIds) } },
                { shopProductId: { in: Array.from(relatedShopProductIds) } },
              ],
            },
          },
        });
      }
    }
    const where: Prisma.PurchaseOrderWhereInput = andWhere.length > 0 ? { AND: andWhere } : {};

    // 采购单是用户级业务数据。即使商品曾被共享、迁移或重复关联，也不能据此
    // 推断采购单的访问权；超级管理员在日常采购页也只查看自己的数据。
    const requestedUserId = searchParams.get("userId");
    if (requestedUserId && requestedUserId !== session.id && session.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }
    const userScopeWhere: Prisma.PurchaseOrderWhereInput = {
      userId: session.role === "SUPER_ADMIN" && requestedUserId ? requestedUserId : session.id,
    };

    const statsAndWhere = andWhere.filter((clause) => !("status" in clause));
    const unscopedStatusWhere: Prisma.PurchaseOrderWhereInput = statsAndWhere.length > 0
      ? { AND: [...statsAndWhere, userScopeWhere] }
      : userScopeWhere;

    const receivedStatsWhere: Prisma.PurchaseOrderWhereInput = {
      AND: [unscopedStatusWhere, { status: "Received" }],
    };
    const pendingStatsWhere: Prisma.PurchaseOrderWhereInput = {
      AND: [unscopedStatusWhere, { NOT: { status: "Received" } }],
    };

    const [purchases, total, totalStats, receivedStats, pendingStats, shopRows, shopProfile] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where: {
          ...where,
          ...userScopeWhere,
        },
        include: {
          items: {
            include: {
              product: true,
              shopProduct: true,
              supplier: true,
              batches: {
                select: {
                  id: true,
                  batchNo: true,
                  productionDate: true,
                  expirationDate: true,
                  remainingStock: true,
                  quantity: true,
                  remark: true,
                },
                orderBy: {
                  createdAt: 'desc',
                },
              },
            }
          }
        },
        orderBy: {
          date: 'desc'
        },
        skip,
        take: pageSize,
      }),
      prisma.purchaseOrder.count({
        where: {
          ...where,
          ...userScopeWhere,
        }
      }),
      prisma.purchaseOrder.aggregate({
        where: unscopedStatusWhere,
        _count: {
          _all: true,
        },
        _sum: {
          totalAmount: true,
        },
      }),
      prisma.purchaseOrder.aggregate({
        where: receivedStatsWhere,
        _count: {
          _all: true,
        },
        _sum: {
          totalAmount: true,
        },
      }),
      prisma.purchaseOrder.aggregate({
        where: pendingStatsWhere,
        _count: {
          _all: true,
        },
        _sum: {
          totalAmount: true,
        },
      }),
      prisma.purchaseOrder.findMany({
        where: unscopedStatusWhere,
        select: { shopName: true },
        distinct: ["shopName"],
        orderBy: {
          shopName: "asc",
        },
      }),
      prisma.user.findUnique({
        where: { id: session.id },
        select: { shippingAddresses: true },
      }),
    ]);
    // 采购店铺来自用户收货地址，不能混入智能调货的网点表。
    const availableShopNames = (Array.isArray(shopProfile?.shippingAddresses)
      ? shopProfile.shippingAddresses
      : [])
      .filter((address): address is Prisma.JsonObject => Boolean(address) && typeof address === "object" && !Array.isArray(address))
      .filter((address) => !isAddressDisabled(address))
      .map((address) => String(address.label || "").trim())
      .filter(Boolean);
    const resolvedPurchases = await Promise.all(purchases.map((purchase) => resolvePurchaseOrderResponse(purchase)));
    const stats = {
      totalCount: totalStats._count._all,
      totalAmount: Number(totalStats._sum.totalAmount || 0),
      receivedCount: receivedStats._count._all,
      receivedAmount: Number(receivedStats._sum.totalAmount || 0),
      pendingCount: pendingStats._count._all,
      pendingAmount: Number(pendingStats._sum.totalAmount || 0),
      shopCount: shopRows.filter((row) => row.shopName).length,
    };

    return NextResponse.json({
      items: resolvedPurchases,
      total,
      page,
      pageSize,
      stats,
      shops: Array.from(new Set([
        ...availableShopNames,
        ...shopRows.map((row) => row.shopName).filter((name): name is string => Boolean(name)),
      ])),
      hasMore: (skip + purchases.length) < total
    });
  } catch (error) {
    console.error("Failed to fetch purchases:", error);
    return NextResponse.json({ error: "Failed to fetch purchases" }, { status: 500 });
  }
}

// 辅助函数：生成业务友好的单号 (PO-YYYYMMDD-XXXX)
function generateOrderId() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `PO-${date}-${random}`;
}

// 创建新采购订单
export async function POST(request: Request) {
  let orderId: string | undefined;
  let isReceiving = false;
  try {
    const session = await getFreshSession() as SessionUser | null;
    if (!session || !session.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { 
      type,
      status, 
      date, 
      items, 
      shippingFees, 
      extraFees,
      discountAmount,
      trackingData,
      paymentVouchers,
      shippingAddress,
      shopName,
      note,
    } = body;


    // 权限检查
    const permission = type === "Inbound" ? "inbound:manage" : "purchase:manage";
    if (!hasPermission(session, permission)) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 });
    }

    const newOrderId = generateOrderId();
    orderId = newOrderId;

    const normalizedStatus = status === "Draft" ? "Confirmed" : (status || "Confirmed");
    isReceiving = normalizedStatus === "Received";

    // 在写入前读取响应所需的存储配置，避免入库成功后查询配置失败。
    const storage = await getStorageStrategy();

    const purchase = await prisma.$transaction(async (tx) => {
      const sanitizedItems = await sanitizePurchaseOrderItems(tx, Array.isArray(items) ? items : []);
      const normalizedShippingFees = FinanceMath.add(Number(shippingFees) || 0, 0);
      const normalizedExtraFees = FinanceMath.add(Number(extraFees) || 0, 0);
      const normalizedDiscountAmount = FinanceMath.add(Number(discountAmount) || 0, 0);
      const costAllocatedItems = allocateShippingToPurchaseItems(
        sanitizedItems,
        normalizedShippingFees,
        normalizedExtraFees
      );
      const normalizedTotalAmount = calculatePurchaseOrderTotalAmount({
        items: sanitizedItems,
        shippingFees: normalizedShippingFees,
        extraFees: normalizedExtraFees,
        discountAmount: normalizedDiscountAmount,
      });

      const p = await tx.purchaseOrder.create({
        data: {
          id: newOrderId,
          type: type || undefined,
          status: normalizedStatus,
          date: date ? parseAsShanghaiTime(date) : new Date(),
          totalAmount: normalizedTotalAmount,
          shippingFees: normalizedShippingFees,
          extraFees: normalizedExtraFees,
          discountAmount: normalizedDiscountAmount,

          paymentVouchers: paymentVouchers || [],
          trackingData: trackingData || [],
          shippingAddress: shippingAddress || "",
          shopName: shopName || "",
          note: String(note || "").trim() || null,
          userId: session.id,
          items: {
            create: sanitizedItems.map((item: PurchaseOrderItem) => ({
              productId: item.productId || null,
              shopProductId: item.shopProductId || null,
              supplierId: item.supplierId,
              quantity: Number(item.quantity) || 0,
              remainingQuantity: normalizedStatus === "Received" ? (Number(item.quantity) || 0) : undefined,
              costPrice: FinanceMath.roundPrice(Number(item.costPrice) || 0, 4) // 保存用户填写的原始采购价，支持4位高精度杜绝小计反算误差
            }))
          }
        },
        include: {
          items: {
            include: {
              product: true,
              shopProduct: true,
              supplier: true
            }
          }
        }
      });

      // 如果状态是 Received，更新店铺商品成本价，并调用同步物理库存 (原子事务)
      if (normalizedStatus === "Received") {
        for (const item of costAllocatedItems) {
          if (item.shopProductId) {
            const incomingCost = FinanceMath.roundPrice(Number(item.costPrice) || 0, 4);
            if (incomingCost > 0) {
              await tx.shopProduct.update({
                where: { id: item.shopProductId },
                data: { costPrice: incomingCost }
              });
            }
            await InventoryService.syncStockFromBatches(tx, item.productId || null, item.shopProductId);
          } else if (item.productId) {
            await InventoryService.syncStockFromBatches(tx, item.productId, null);
          }
        }
      }

      return resolvePurchaseOrderResponse(p, storage);
    }, isReceiving ? { timeout: 30_000 } : undefined);

    return NextResponse.json(purchase);
  } catch (error) {
    console.error("Failed to create purchase order:", { orderId, isReceiving }, error);
    if (error instanceof PurchaseProductNotFoundError) {
      return NextResponse.json({ error: "采购商品已失效，请重新匹配或重新选择商品后再提交。" }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2028") {
      return NextResponse.json({ error: isReceiving ? "入库处理超时，请重试。" : "保存采购单超时，请重试。" }, { status: 503 });
    }
    return NextResponse.json({ error: isReceiving ? "确认入库失败，请稍后重试。" : "创建采购单失败，请稍后重试。" }, { status: 500 });
  }
}
