import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthorizedUser } from "@/lib/auth";
import { parseAsShanghaiTime } from "@/lib/dateUtils";
import { isAddressDisabled, getAddressDetail } from "@/lib/addressBook";
import { Prisma, type AutoPickOrderItem } from "@prisma/client";
import { isManualDeliveryPlaceholderOrderItem, isOrderItemIgnoredOutbound, readManualMatchedProduct } from "@/lib/orderItemMatch";
import { getStorageStrategy } from "@/lib/storage";
import {
  readShopNameFromRawPayload,
  readShopAddressFromRawPayload,
  readShopIdFromRawPayload,
} from "@/lib/shopCommission";
import {
  normalizeExternalId,
  normalizeShopNameKey,
} from "@/lib/shopIdentity";
import { normalizeAutoPickIntegrationConfig } from "@/lib/autoPickOrders";

export const dynamic = "force-dynamic";

function normalizeDisplayPlatform(platform?: string | null) {
  const raw = String(platform || "").trim();
  const lower = raw.toLowerCase();
  if (lower === "other" || !raw) return "线下交易";
  if (lower === "ebai" || lower === "taobao" || raw.includes("淘宝")) return "淘宝";
  if (lower === "doudian" || lower === "douyin" || raw.includes("抖店") || raw.includes("抖音")) return "抖店";
  return raw;
}

function readMainSystemSelfDeliveryFlag(rawPayload: unknown): boolean {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return false;
  }
  const systemMeta = (rawPayload as Record<string, unknown>).systemMeta;
  if (!systemMeta || typeof systemMeta !== "object" || Array.isArray(systemMeta)) {
    return false;
  }
  const marker = (systemMeta as Record<string, unknown>).mainSystemSelfDelivery;
  if (!marker || typeof marker !== "object" || Array.isArray(marker)) {
    return false;
  }
  return Boolean((marker as Record<string, unknown>).triggered);
}

function getDistributionItems(
  item: Pick<AutoPickOrderItem, "productName" | "quantity" | "thumb" | "productNo" | "rawPayload">,
  platform: string,
) {
  if (isOrderItemIgnoredOutbound(item)) return [];

  const matched = readManualMatchedProduct(item.rawPayload);
  const isPlaceholder = isManualDeliveryPlaceholderOrderItem(item);
  if (!matched && isPlaceholder) return [];

  if (matched?.compositeItems?.length) {
    return matched.compositeItems.map((component) => ({
      name: component.name || "未命名商品",
      quantity: Math.max(1, Number(component.quantity) || 1),
      thumb: component.image || null,
      productNo: component.sku || null,
    }));
  }

  const prefersMatchedImage = platform === "线下交易" || isPlaceholder;
  return [{
    name: matched?.name || item.productName,
    quantity: matched?.quantity ?? item.quantity,
    thumb: (prefersMatchedImage ? matched?.image || item.thumb : item.thumb || matched?.image) || null,
    productNo: matched?.sku || (item.productNo === "__manual_delivery_placeholder__" ? null : item.productNo) || null,
  }];
}

export async function GET(request: NextRequest) {
  const session = await getAuthorizedUser("order:manage");
  if (!session) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const requestedUserId = String(searchParams.get("userId") || "").trim();
    if (requestedUserId && requestedUserId !== session.id && session.role !== "SUPER_ADMIN") {
      return NextResponse.json({ error: "仅超级管理员可查看其他成员的订单分布" }, { status: 403 });
    }
    const targetUserId = requestedUserId || session.id;

    // 1. 读取麦芽田映射配置 + 个人资料地址库（门店来源）
    const user = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { permissions: true, shippingAddresses: true },
    });
    if (!user) {
      return NextResponse.json({ error: "成员不存在" }, { status: 404 });
    }
    const permissions = (user.permissions && typeof user.permissions === "object") ? (user.permissions as Record<string, unknown>) : {};
    const integrationConfig = normalizeAutoPickIntegrationConfig(permissions.autoPickIntegration);
    const mappings = integrationConfig.maiyatianShopMappings || [];

    // 2. 查询当前用户的所有有效订单基础信息（轻量级，排除已删除订单），用于动态提取实际产生过订单的门店列表
    const orderRecords = await prisma.autoPickOrder.findMany({
      where: {
        userId: targetUserId,
        NOT: [
          { status: { contains: "删除", mode: "insensitive" } },
          { status: { equals: "delete", mode: "insensitive" } },
          { status: { equals: "deleted", mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        orderNo: true,
        shopId: true,
        shopAddress: true,
        rawPayload: true,
        longitude: true,
        latitude: true,
      },
      orderBy: { orderTime: "desc" },
    });

    // 辅助函数：根据订单本身解析其关联的门店名称与地址
    const resolveStoreForOrder = (order: {
      shopId?: string | null;
      shopAddress?: string | null;
      rawPayload?: unknown;
    }) => {
      const payloadObj = (order.rawPayload && typeof order.rawPayload === "object") ? (order.rawPayload as Record<string, unknown>) : null;
      const systemMeta = (payloadObj?.systemMeta && typeof payloadObj.systemMeta === "object") ? (payloadObj.systemMeta as Record<string, unknown>) : null;
      const resolvedShop = (systemMeta?.resolvedShop && typeof systemMeta.resolvedShop === "object") ? (systemMeta.resolvedShop as { name?: string; id?: string }) : null;

      // 优先：系统自动/手动匹配识别好的本地门店
      if (resolvedShop?.name && String(resolvedShop.name).trim()) {
        return {
          name: String(resolvedShop.name).trim(),
          id: resolvedShop.id ? String(resolvedShop.id).trim() : String(resolvedShop.name).trim(),
          address: String(order.shopAddress || readShopAddressFromRawPayload(order.rawPayload) || "").trim(),
        };
      }

      // 次优：通过麦芽田映射规则匹配
      const orderShopId = normalizeExternalId(order.shopId || readShopIdFromRawPayload(order.rawPayload));
      const orderShopName = readShopNameFromRawPayload(order.rawPayload);
      const normOrderShopName = orderShopName ? normalizeShopNameKey(orderShopName) : "";

      if (orderShopId || normOrderShopName) {
        for (const m of mappings) {
          const mShopId = normalizeExternalId(m.maiyatianShopId);
          const mShopName = m.maiyatianShopName ? normalizeShopNameKey(m.maiyatianShopName) : "";
          if ((orderShopId && mShopId && orderShopId === mShopId) || (normOrderShopName && mShopName && (normOrderShopName === mShopName || normOrderShopName.includes(mShopName)))) {
            return {
              name: String(m.localShopName || orderShopName || orderShopId).trim(),
              id: m.maiyatianShopId ? String(m.maiyatianShopId).trim() : String(m.localShopName).trim(),
              address: String(m.maiyatianShopAddress || order.shopAddress || readShopAddressFromRawPayload(order.rawPayload) || "").trim(),
            };
          }
        }
      }

      // 兜底：使用原始外卖店铺名或原始 shopId
      const fallbackName = String(orderShopName || order.shopId || "").trim();
      return {
        name: fallbackName || "其他门店",
        id: String(order.shopId || fallbackName || "other").trim(),
        address: String(order.shopAddress || readShopAddressFromRawPayload(order.rawPayload) || "").trim(),
      };
    };

    // 3. 用个人资料地址库初始化 shopMap（只录入麦芽田有映射的门店）
    const shopMap = new Map<string, {
      id: string;
      name: string;
      address: string;
      isDefault: boolean;
      orderCount: number;
      locatedOrderCount: number;
      longitude: number | null;
      latitude: number | null;
    }>();

    const mappedShopNames = new Set(
      mappings.map((m: { localShopName?: string }) => normalizeShopNameKey(String(m.localShopName || "").trim()))
        .filter(Boolean)
    );
    const hasMaiyatianFilter = mappedShopNames.size > 0;

    const rawAddresses = Array.isArray(user.shippingAddresses) ? user.shippingAddresses : [];
    for (const rawAddr of rawAddresses) {
      const addr = (rawAddr && typeof rawAddr === "object") ? (rawAddr as Record<string, unknown>) : null;
      if (!addr) continue;
      const label = String(addr.label || "").trim();
      if (!label || isAddressDisabled(addr)) continue;
      // 有麦芽田映射时只录入白名单门店；无映射时全量录入（兜底）
      if (hasMaiyatianFilter && !mappedShopNames.has(normalizeShopNameKey(label))) continue;
      shopMap.set(label, {
        id: String(addr?.id || label),
        name: label,
        address: getAddressDetail(addr),
        isDefault: Boolean(addr.isDefault),
        orderCount: 0,
        locatedOrderCount: 0,
        longitude: typeof addr?.longitude === "number" ? addr.longitude : null,
        latitude: typeof addr?.latitude === "number" ? addr.latitude : null,
      });
    }


    // 统计各门店在真实订单中的单量与定位单量
    for (const ord of orderRecords) {
      const storeInfo = resolveStoreForOrder(ord);
      if (!storeInfo.name) continue;

      const hasLocation = typeof ord.longitude === "number" && ord.longitude > 0 && typeof ord.latitude === "number" && ord.latitude > 0;
      let matchedShop = shopMap.get(storeInfo.name);
      if (!matchedShop) {
        matchedShop = Array.from(shopMap.values()).find((v) => normalizeShopNameKey(v.name) === normalizeShopNameKey(storeInfo.name));
      }

      if (!matchedShop) {
        shopMap.set(storeInfo.name, {
          id: storeInfo.id,
          name: storeInfo.name,
          address: storeInfo.address,
          isDefault: false,
          orderCount: 1,
          locatedOrderCount: hasLocation ? 1 : 0,
          longitude: null,
          latitude: null,
        });
      } else {
        matchedShop.orderCount += 1;
        if (hasLocation) matchedShop.locatedOrderCount += 1;
        if (!matchedShop.address && storeInfo.address) {
          matchedShop.address = storeInfo.address;
        }
      }
    }

    // 按订单总量倒序排列，主力门店自动排在最前
    const availableShops = Array.from(shopMap.values()).sort((a, b) => b.orderCount - a.orderCount);

    if (availableShops.length === 0) {
      return NextResponse.json({
        currentShop: null,
        availableShops: [],
        orders: [],
        summary: {
          totalOrders: 0,
          totalPaid: 0,
          avgDistanceKm: 0,
          platformStats: {},
        },
      });
    }

    const requestedShopName = String(searchParams.get("shop") || "").trim();
    const platformFilter = String(searchParams.get("platform") || "").trim();
    const orderTypeFilter = String(searchParams.get("orderType") || "all").trim(); // "all" | "real" | "brush"
    const startDate = String(searchParams.get("startDate") || "").trim();
    const endDate = String(searchParams.get("endDate") || "").trim();

    // 优先锁定系统地址库中的默认门店（isDefault 为 true），若无标记则默认锁定单量第一的门店
    const defaultShop = availableShops.find((s) => s.isDefault) || availableShops[0];
    const currentShop = (requestedShopName && requestedShopName !== "all" && requestedShopName !== "全部店铺")
      ? (availableShops.find((s) => s.name === requestedShopName)
          || availableShops.find((s) => normalizeShopNameKey(s.name) === normalizeShopNameKey(requestedShopName))
          || defaultShop)
      : defaultShop;

    if (!currentShop) {
      return NextResponse.json({
        currentShop: null,
        availableShops: [],
        orders: [],
        summary: {
          totalOrders: 0,
          totalPaid: 0,
          avgDistanceKm: 0,
          platformStats: {},
        },
      });
    }

    // 4. 构建当前单店的订单匹配逻辑
    const doesOrderMatchCurrentShop = (order: {
      shopId?: string | null;
      shopAddress?: string | null;
      rawPayload?: unknown;
    }) => {
      const storeInfo = resolveStoreForOrder(order);
      if (storeInfo.name === currentShop.name) return true;
      if (normalizeShopNameKey(storeInfo.name) === normalizeShopNameKey(currentShop.name)) return true;
      if (currentShop.id && storeInfo.id === currentShop.id) return true;
      return false;
    };

    // 4. 数据库层过滤构建
    let platformClause: Prisma.AutoPickOrderWhereInput | undefined = undefined;
    if (platformFilter && platformFilter !== "all") {
      if (platformFilter === "线下交易") {
        platformClause = {
          OR: [
            { platform: "线下交易" },
            { platform: "other" },
            { platform: "" },
          ],
        };
      } else {
        platformClause = {
          platform: { equals: platformFilter, mode: "insensitive" },
        };
      }
    }

    const where: Prisma.AutoPickOrderWhereInput = {
      userId: targetUserId,
      ...(platformClause ? platformClause : {}),
      ...(startDate || endDate ? {
        orderTime: {
          ...(startDate ? { gte: parseAsShanghaiTime(startDate) } : {}),
          ...(endDate ? { lte: parseAsShanghaiTime(`${endDate} 23:59:59`) } : {}),
        },
      } : {}),
      NOT: [
        { status: { contains: "删除", mode: "insensitive" } },
        { status: { equals: "delete", mode: "insensitive" } },
        { status: { equals: "deleted", mode: "insensitive" } },
      ],
      longitude: { not: null, gt: 0 },
      latitude: { not: null, gt: 0 },
    };

    const rawOrders = await prisma.autoPickOrder.findMany({
      where,
      select: {
        id: true,
        orderNo: true,
        dailyPlatformSequence: true,
        platform: true,
        orderTime: true,
        userAddress: true,
        shopId: true,
        shopAddress: true,
        rawPayload: true,
        longitude: true,
        latitude: true,
        actualPaid: true,
        expectedIncome: true,
        status: true,
        distanceKm: true,
        delivery: true,
        items: {
          select: {
            productName: true,
            quantity: true,
            thumb: true,
            productNo: true,
            rawPayload: true,
          },
          take: 12,
        },
      },
      orderBy: { orderTime: "desc" },
      take: 3000,
    });

    const matchedOrders = rawOrders.filter(doesOrderMatchCurrentShop);
    const annotatedOrders = matchedOrders.map((ord) => ({
      ...ord,
      isBrush: readMainSystemSelfDeliveryFlag(ord.rawPayload),
    }));

    const totalRealOrders = annotatedOrders.filter((o) => !o.isBrush).length;
    const totalBrushOrders = annotatedOrders.filter((o) => o.isBrush).length;

    const orders = annotatedOrders.filter((ord) => {
      if (orderTypeFilter === "real") return !ord.isBrush;
      if (orderTypeFilter === "brush") return ord.isBrush;
      return true;
    });

    const platformStats: Record<string, { count: number; amount: number }> = {};
    let totalPaidCents = 0;
    let distanceSum = 0;
    let distanceCount = 0;

    let detectedShopAddress = currentShop.address || "";
    for (const ord of orders) {
      if (!detectedShopAddress && ord.shopAddress) {
        detectedShopAddress = ord.shopAddress;
      }
      const platformName = normalizeDisplayPlatform(ord.platform);
      if (!platformStats[platformName]) {
        platformStats[platformName] = { count: 0, amount: 0 };
      }
      platformStats[platformName].count += 1;
      platformStats[platformName].amount += (ord.actualPaid || 0);
      totalPaidCents += (ord.actualPaid || 0);

      if (typeof ord.distanceKm === "number" && ord.distanceKm > 0) {
        distanceSum += ord.distanceKm;
        distanceCount += 1;
      }
    }

    const avgDistanceKm = distanceCount > 0 ? Number((distanceSum / distanceCount).toFixed(2)) : 0;

    // 尝试在 Shop 表中查找该门店是否有保存的真实经纬度
    const dbShopMatch = await prisma.shop.findFirst({
      where: {
        userId: targetUserId,
        OR: [
          { id: currentShop.id },
          { name: currentShop.name },
        ],
      },
      select: {
        longitude: true,
        latitude: true,
      },
    });

    const MAX_MAP_ORDERS = 800;
    const isCapped = orders.length > MAX_MAP_ORDERS;
    const renderableOrders = isCapped ? orders.slice(0, MAX_MAP_ORDERS) : orders;
    const storage = renderableOrders.length ? await getStorageStrategy() : null;

    return NextResponse.json({
      currentShop: {
        id: currentShop.id,
        name: currentShop.name,
        address: detectedShopAddress,
        longitude: dbShopMatch?.longitude || null,
        latitude: dbShopMatch?.latitude || null,
      },
      availableShops: availableShops.map((s) => ({
        id: s.id,
        name: s.name,
        address: s.address,
        isDefault: s.isDefault,
        orderCount: s.orderCount,
        locatedOrderCount: s.locatedOrderCount,
        longitude: s.longitude,
        latitude: s.latitude,
      })),
      orders: renderableOrders.map((o) => {
        const platform = normalizeDisplayPlatform(o.platform);
        return {
          id: o.id,
          orderNo: o.orderNo,
          seq: o.dailyPlatformSequence,
          platform,
          orderTime: o.orderTime,
          userAddress: o.userAddress,
          lng: o.longitude,
          lat: o.latitude,
          actualPaid: o.actualPaid,
          status: o.status,
          distanceKm: o.distanceKm,
          isBrush: o.isBrush,
          items: o.items.flatMap((item) => getDistributionItems(item, platform)).map((item) => ({
            ...item,
            thumb: item.thumb && storage ? storage.resolveUrl(item.thumb) : item.thumb,
          })),
        };
      }),
      summary: {
        totalOrders: orders.length,
        renderedCount: renderableOrders.length,
        isCapped,
        totalPaid: totalPaidCents,
        avgDistanceKm,
        platformStats,
        totalRealOrders,
        totalBrushOrders,
        orderType: orderTypeFilter,
      },
    });
  } catch (error) {
    console.error("Failed to fetch order distribution data:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "获取订单分布数据失败",
    }, { status: 500 });
  }
}
