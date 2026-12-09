import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthorizedUser } from "@/lib/auth";
import { formatLocalDate, parseAsShanghaiTime } from "@/lib/dateUtils";

type DailyAggregate = {
  dateKey: string;
  label: string;
  payment: number;
  received: number;
  commission: number;
  expense: number;
  count: number;
};

type DailyShopAggregate = DailyAggregate & {
  shopName: string;
};

type DailyPlatformAggregate = DailyAggregate & {
  platform: string;
};

type DailyShopPlatformAggregate = DailyAggregate & {
  shopName: string;
  platform: string;
};

type TodayShopProgress = {
  shopName: string;
  planned: number;
  done: number;
  recorded: number;
  payment: number;
  received: number;
  commission: number;
  expense: number;
};

type BrushProductShopAggregate = {
  shopName: string;
  count: number;
};

type ProductCatalogItem = {
  id: string;
  name: string;
  sku: string;
  image: string | null;
};

type ProductBucket = {
  productId: string;
  shopName: string;
  platform: string;
  dateKey: string;
  quantity: number;
  orderCount: number;
};

type RecentBrushOrderItem = {
  id: string;
  dateKey: string;
  createdAt: string;
  shopName: string;
  platform: string;
  status: string;
  payment: number;
  received: number;
  commission: number;
  expense: number;
  note: string | null;
  itemSummary: string;
  itemCount: number;
  totalQuantity: number;
  primaryImage: string | null;
};

const PLATFORM_ORDER = ["美团", "京东", "淘宝", "抖店", "线下交易", "其他"] as const;

function normalizePlatformName(raw: string | null | undefined): string {
  const text = String(raw || "").trim();
  if (!text) return "其他";
  if (text.includes("美团")) return "美团";
  if (text.includes("京东")) return "京东";
  if (text.includes("淘宝") || text.includes("天猫")) return "淘宝";
  if (text.includes("抖")) return "抖店";
  if (text.includes("线下")) return "线下交易";
  return text;
}

function comparePlatform(a: string, b: string): number {
  const ia = PLATFORM_ORDER.indexOf(a as (typeof PLATFORM_ORDER)[number]);
  const ib = PLATFORM_ORDER.indexOf(b as (typeof PLATFORM_ORDER)[number]);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, "zh-CN");
}

function cleanSku(raw: string | null | undefined): string {
  return String(raw || "").replace(/\(自编\)|（自编）/gi, "").trim();
}

export async function GET() {
  const session = await getAuthorizedUser("brush:manage");
  if (!session) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  try {
    const today = formatLocalDate(new Date());
    const todayStart = parseAsShanghaiTime(today);
    const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    const yesterdayStart = new Date(todayStart.getTime() - 24 * 60 * 60 * 1000);
    const dateFormatter = new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const yesterday = dateFormatter.format(yesterdayStart).replace(/\//g, "-");
    const currentMonthPrefix = today.slice(0, 7);

    const [brushProducts, plans, orders, recentOrderRows, orderItemRows] = await Promise.all([
      prisma.brushProduct.findMany({
        where: {
          userId: session.id,
          isActive: true,
        },
        select: {
          id: true,
          shopId: true,
          productId: true,
          shopProductId: true,
          product: {
            select: {
              sku: true,
            },
          },
          shop: {
            select: {
              id: true,
              name: true,
            },
          },
          shopProduct: {
            select: {
              id: true,
              shopId: true,
              productId: true,
              sourceProductId: true,
              sku: true,
              shop: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          },
        },
      }),
      prisma.brushOrderPlan.findMany({
        where: { userId: session.id, date: { gte: todayStart, lt: tomorrowStart } },
        select: {
          date: true,
          shopName: true,
          items: {
            select: {
              quantity: true,
              done: true,
            },
          },
        },
      }),
      prisma.brushOrder.findMany({
        where: { userId: session.id },
        select: {
          date: true,
          type: true,
          shopName: true,
          paymentAmount: true,
          receivedAmount: true,
          commission: true,
        },
      }),
      prisma.brushOrder.findMany({
        where: { userId: session.id },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 30,
        select: {
          id: true,
          date: true,
          createdAt: true,
          type: true,
          status: true,
          shopName: true,
          paymentAmount: true,
          receivedAmount: true,
          commission: true,
          note: true,
          items: {
            select: {
              quantity: true,
              product: {
                select: {
                  name: true,
                  image: true,
                },
              },
            },
          },
        },
      }),
      prisma.brushOrderItem.findMany({
        where: {
          brushOrder: {
            userId: session.id,
          },
        },
        select: {
          quantity: true,
          productId: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              image: true,
            },
          },
          brushOrder: {
            select: {
              date: true,
              shopName: true,
              type: true,
            },
          },
        },
      }),
    ]);

    const resolveBrushProductKey = (item: (typeof brushProducts)[number]) => {
      const resolvedShopId = String(item.shopProduct?.shopId || item.shop?.id || item.shopId || "").trim();
      const resolvedSku = String(
        item.shopProductId || item.shopProduct?.id
          ? (item.shopProduct?.sku || "")
          : (item.product?.sku || "")
      )
        .trim()
        .toLowerCase();
      const resolvedProductId = String(
        item.shopProduct?.sourceProductId ||
          item.shopProduct?.productId ||
          item.productId ||
          item.shopProduct?.id ||
          item.shopProductId ||
          item.id
      ).trim();

      if (resolvedShopId && resolvedSku) {
        return `${resolvedShopId}:sku:${resolvedSku}`;
      }

      return `${resolvedShopId || "unknown"}:product:${resolvedProductId || "unknown"}`;
    };

    const brushProductCount = new Set(brushProducts.map(resolveBrushProductKey)).size;
    const brushProductShopMap = new Map<string, Set<string>>();
    brushProducts.forEach((item) => {
      const shopName = String(item.shopProduct?.shop?.name || item.shop?.name || "").trim();
      if (!shopName) return;
      const uniqueKey = resolveBrushProductKey(item);
      const bucket = brushProductShopMap.get(shopName) || new Set<string>();
      bucket.add(uniqueKey);
      brushProductShopMap.set(shopName, bucket);
    });
    const brushProductCountByShop: BrushProductShopAggregate[] = Array.from(brushProductShopMap.entries())
      .map(([shopName, items]) => ({
        shopName,
        count: items.size,
      }))
      .sort((a, b) => b.count - a.count || a.shopName.localeCompare(b.shopName, "zh-CN"));

    let todayPlanItemCount = 0;
    let todayPlanDoneCount = 0;
    const todayShops = new Set<string>();
    const todayShopProgressMap = new Map<string, TodayShopProgress>();

    const getOrCreateTodayShop = (shopName: string): TodayShopProgress => {
      const existing = todayShopProgressMap.get(shopName);
      if (existing) return existing;
      const created: TodayShopProgress = {
        shopName,
        planned: 0,
        done: 0,
        recorded: 0,
        payment: 0,
        received: 0,
        commission: 0,
        expense: 0,
      };
      todayShopProgressMap.set(shopName, created);
      return created;
    };

    plans.forEach((plan) => {
      const planDateKey = dateFormatter.format(plan.date).replace(/\//g, "-");
      if (planDateKey !== today && formatLocalDate(plan.date) !== today) return;

      const itemCount = plan.items.reduce((sum, item) => sum + (item.quantity || 1), 0);
      const doneCount = plan.items.reduce((sum, item) => sum + (item.done ? (item.quantity || 1) : 0), 0);
      todayPlanItemCount += itemCount;
      todayPlanDoneCount += doneCount;

      const rawShopName = plan.shopName?.trim();
      if (rawShopName) todayShops.add(rawShopName);
      if (itemCount > 0) {
        const bucket = getOrCreateTodayShop(rawShopName || "未分店铺");
        bucket.planned += itemCount;
        bucket.done += doneCount;
      }
    });

    const dailyMap = new Map<string, DailyAggregate>();
    const dailyShopMap = new Map<string, DailyShopAggregate>();
    const dailyPlatformMap = new Map<string, DailyPlatformAggregate>();
    const dailyShopPlatformMap = new Map<string, DailyShopPlatformAggregate>();
    const platformSet = new Set<string>();

    let totalPayment = 0;
    let totalReceived = 0;
    let totalCommission = 0;
    let totalExpense = 0;

    let todayOrderCount = 0;
    let todayPayment = 0;
    let todayReceived = 0;
    let todayCommission = 0;
    let todayExpense = 0;

    let yesterdayOrderCount = 0;
    let yesterdayExpense = 0;

    let monthOrderCount = 0;
    let monthPayment = 0;
    let monthExpense = 0;

    orders.forEach((order) => {
      const dateKey = dateFormatter.format(order.date).replace(/\//g, "-");
      const label = dateKey;
      const shopName = order.shopName?.trim() || "未分店铺";
      const platform = normalizePlatformName(order.type);
      const expense = order.paymentAmount - order.receivedAmount + order.commission;

      platformSet.add(platform);
      totalPayment += order.paymentAmount;
      totalReceived += order.receivedAmount;
      totalCommission += order.commission;
      totalExpense += expense;

      if (dateKey === today) {
        todayOrderCount += 1;
        todayPayment += order.paymentAmount;
        todayReceived += order.receivedAmount;
        todayCommission += order.commission;
        todayExpense += expense;

        const progress = getOrCreateTodayShop(shopName);
        progress.recorded += 1;
        progress.payment += order.paymentAmount;
        progress.received += order.receivedAmount;
        progress.commission += order.commission;
        progress.expense += expense;
      } else if (dateKey === yesterday) {
        yesterdayOrderCount += 1;
        yesterdayExpense += expense;
      }

      if (dateKey.startsWith(currentMonthPrefix)) {
        monthOrderCount += 1;
        monthPayment += order.paymentAmount;
        monthExpense += expense;
      }

      const dailyCurrent = dailyMap.get(dateKey) || {
        dateKey,
        label,
        payment: 0,
        received: 0,
        commission: 0,
        expense: 0,
        count: 0,
      };
      dailyCurrent.payment += order.paymentAmount;
      dailyCurrent.received += order.receivedAmount;
      dailyCurrent.commission += order.commission;
      dailyCurrent.expense += expense;
      dailyCurrent.count += 1;
      dailyMap.set(dateKey, dailyCurrent);

      const shopMapKey = `${dateKey}__${shopName}`;
      const dailyShopCurrent = dailyShopMap.get(shopMapKey) || {
        dateKey,
        label,
        shopName,
        payment: 0,
        received: 0,
        commission: 0,
        expense: 0,
        count: 0,
      };
      dailyShopCurrent.payment += order.paymentAmount;
      dailyShopCurrent.received += order.receivedAmount;
      dailyShopCurrent.commission += order.commission;
      dailyShopCurrent.expense += expense;
      dailyShopCurrent.count += 1;
      dailyShopMap.set(shopMapKey, dailyShopCurrent);

      const platformMapKey = `${dateKey}__${platform}`;
      const dailyPlatformCurrent = dailyPlatformMap.get(platformMapKey) || {
        dateKey,
        label,
        platform,
        payment: 0,
        received: 0,
        commission: 0,
        expense: 0,
        count: 0,
      };
      dailyPlatformCurrent.payment += order.paymentAmount;
      dailyPlatformCurrent.received += order.receivedAmount;
      dailyPlatformCurrent.commission += order.commission;
      dailyPlatformCurrent.expense += expense;
      dailyPlatformCurrent.count += 1;
      dailyPlatformMap.set(platformMapKey, dailyPlatformCurrent);

      const shopPlatformKey = `${dateKey}__${shopName}__${platform}`;
      const dailyShopPlatformCurrent = dailyShopPlatformMap.get(shopPlatformKey) || {
        dateKey,
        label,
        shopName,
        platform,
        payment: 0,
        received: 0,
        commission: 0,
        expense: 0,
        count: 0,
      };
      dailyShopPlatformCurrent.payment += order.paymentAmount;
      dailyShopPlatformCurrent.received += order.receivedAmount;
      dailyShopPlatformCurrent.commission += order.commission;
      dailyShopPlatformCurrent.expense += expense;
      dailyShopPlatformCurrent.count += 1;
      dailyShopPlatformMap.set(shopPlatformKey, dailyShopPlatformCurrent);
    });

    const todayShopProgress = Array.from(todayShopProgressMap.values()).sort((a, b) => {
      if (b.planned !== a.planned) return b.planned - a.planned;
      if (b.recorded !== a.recorded) return b.recorded - a.recorded;
      return a.shopName.localeCompare(b.shopName, "zh-CN");
    });

    const recentOrders: RecentBrushOrderItem[] = recentOrderRows.map((order) => {
      const dateKey = dateFormatter.format(order.date).replace(/\//g, "-");
      const shopName = order.shopName?.trim() || "未分店铺";
      const platform = normalizePlatformName(order.type);
      const expense = order.paymentAmount - order.receivedAmount + order.commission;
      const totalQuantity = order.items.reduce((sum, item) => sum + Math.max(1, item.quantity || 1), 0);
      const firstItem = order.items[0];
      const itemSummary = firstItem
        ? order.items.length === 1
          ? `${firstItem.product.name}${firstItem.quantity > 1 ? ` ×${firstItem.quantity}` : ""}`
          : `${firstItem.product.name} 等 ${order.items.length} 款`
        : order.note?.trim() || "未关联商品";

      return {
        id: order.id,
        dateKey,
        createdAt: order.createdAt.toISOString(),
        shopName,
        platform,
        status: order.status,
        payment: order.paymentAmount,
        received: order.receivedAmount,
        commission: order.commission,
        expense,
        note: order.note?.trim() || null,
        itemSummary,
        itemCount: order.items.length,
        totalQuantity,
        primaryImage: firstItem?.product?.image || null,
      };
    });

    const productCatalogMap = new Map<string, ProductCatalogItem>();
    const productBucketMap = new Map<string, ProductBucket>();
    orderItemRows.forEach((item) => {
      const product = item.product;
      if (!product) return;
      if (!productCatalogMap.has(product.id)) {
        productCatalogMap.set(product.id, {
          id: product.id,
          name: product.name,
          sku: cleanSku(product.sku),
          image: product.image || null,
        });
      }
      const dateKey = dateFormatter.format(item.brushOrder.date).replace(/\//g, "-");
      const shopName = item.brushOrder.shopName?.trim() || "未分店铺";
      const platform = normalizePlatformName(item.brushOrder.type);
      const qty = Math.max(1, item.quantity || 1);
      const bucketKey = `${dateKey}__${shopName}__${platform}__${product.id}`;
      const existing = productBucketMap.get(bucketKey);
      if (existing) {
        existing.quantity += qty;
        existing.orderCount += 1;
      } else {
        productBucketMap.set(bucketKey, {
          productId: product.id,
          shopName,
          platform,
          dateKey,
          quantity: qty,
          orderCount: 1,
        });
      }
    });

    const productBuckets = Array.from(productBucketMap.values())
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, 2500);
    const referencedProductIds = new Set(productBuckets.map((b) => b.productId));
    const productCatalog = Array.from(productCatalogMap.values()).filter((p) =>
      referencedProductIds.has(p.id)
    );

    return NextResponse.json({
      todayDate: today,
      stats: {
        brushProductCount,
        todayPlanItemCount,
        todayPlanDoneCount,
        todayShopCount: todayShops.size,
        averageItemsPerShop: todayShops.size > 0 ? todayPlanItemCount / todayShops.size : 0,
        todayOrderCount,
        todayPayment,
        todayReceived,
        todayCommission,
        todayExpense,
        yesterdayOrderCount,
        yesterdayExpense,
        monthOrderCount,
        monthPayment,
        monthExpense,
        orderCount: orders.length,
        payment: totalPayment,
        received: totalReceived,
        commission: totalCommission,
        expense: totalExpense,
      },
      brushProductCountByShop,
      todayShopProgress,
      shops: Array.from(
        new Set(
          orders
            .map((order) => order.shopName?.trim())
            .filter((shopName): shopName is string => Boolean(shopName))
        )
      ).sort((a, b) => a.localeCompare(b, "zh-CN")),
      platforms: Array.from(platformSet).sort(comparePlatform),
      orderDaily: Array.from(dailyMap.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey)),
      orderDailyByShop: Array.from(dailyShopMap.values()).sort((a, b) => {
        if (a.dateKey === b.dateKey) return a.shopName.localeCompare(b.shopName, "zh-CN");
        return a.dateKey.localeCompare(b.dateKey);
      }),
      orderDailyByPlatform: Array.from(dailyPlatformMap.values()).sort((a, b) => {
        if (a.dateKey === b.dateKey) return comparePlatform(a.platform, b.platform);
        return a.dateKey.localeCompare(b.dateKey);
      }),
      orderDailyByShopPlatform: Array.from(dailyShopPlatformMap.values()).sort((a, b) => {
        if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
        if (a.shopName !== b.shopName) return a.shopName.localeCompare(b.shopName, "zh-CN");
        return comparePlatform(a.platform, b.platform);
      }),
      recentOrders,
      productCatalog,
      productBuckets,
    });
  } catch (error) {
    console.error("Failed to build brush dashboard:", error);
    return NextResponse.json({ error: "Failed to build brush dashboard" }, { status: 500 });
  }
}
