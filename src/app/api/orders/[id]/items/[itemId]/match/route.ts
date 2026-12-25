import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/catalogPrisma";
import { getAuthorizedUser } from "@/lib/auth";
import { getStorageStrategy } from "@/lib/storage";
import { Prisma } from "../../../../../../../../prisma/generated-client";
import {
  createOutboundFromAutoPickOrder,
  doesShopProductMatchAutoPickStableKey,
  readAutoPickPlatformProductIdForMatch,
  readPreferredMaiyatianShopAddress,
  readPreferredMaiyatianShopName,
  readResolvedAutoPickShop,
  resolveAutoPickInternalShop,
  syncAutoOutboundFromCompletedAutoPickOrder,
  syncDoudianSkuIdForShopProduct,
  syncJdSkuIdForShopProduct,
  syncMeituanSkuIdForShopProduct,
  syncTaobaoSkuIdForShopProduct,
  unbindDoudianSkuIdForShopProduct,
  unbindJdSkuIdForShopProduct,
  unbindMeituanSkuIdForShopProduct,
  unbindTaobaoSkuIdForShopProduct,
} from "@/lib/autoPickOrders";
import { returnOutboundOrderById } from "@/lib/outboundReturns";
import { readShopIdFromRawPayload } from "@/lib/shopCommission";
import { normalizeOrderBundleItems } from "@/lib/orderBundleItems";
import { isAutoPickOrderCancelledStatus, isAutoPickOrderDeletedStatus } from "@/lib/autoPickOrderStatus";
import { hasOrderRefundState } from "@/lib/orderFinancials";
import { isRematchReturnReason, parseOutboundReturnMeta } from "@/lib/outboundReturnMeta";

class OrderReplacementError extends Error {}

function readRawPayloadRecord(rawPayload: unknown) {
  return rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
    ? (rawPayload as Record<string, unknown>)
    : {};
}

function extractShopProductIdsFromCandidate(candidate: unknown): string[] {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return [];
  const record = candidate as Record<string, unknown>;
  const ids: string[] = [];
  const rawId = String(record.id || "").trim();
  const rawShopProductId = String(record.shopProductId || "").trim();
  if (rawShopProductId && rawShopProductId !== "__ignored__") ids.push(rawShopProductId);
  if (rawId && rawId !== "__ignored__") ids.push(rawId);

  if (Array.isArray(record.bundleItems)) {
    for (const item of record.bundleItems) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const b = item as Record<string, unknown>;
        if (b.shopProductId) ids.push(String(b.shopProductId).trim());
        if (b.id) ids.push(String(b.id).trim());
      }
    }
  }
  if (Array.isArray(record.compositeItems)) {
    for (const item of record.compositeItems) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const compositeItem = item as Record<string, unknown>;
        if (compositeItem.shopProductId) ids.push(String(compositeItem.shopProductId).trim());
        if (compositeItem.id) ids.push(String(compositeItem.id).trim());
      }
    }
  }

  return Array.from(new Set(ids.flatMap((id) => id.split(/[+＋]/)).map((s) => s.trim()).filter(Boolean)));
}

function normalizeMatchedProductCandidate(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return null;
  }

  const record = input as Record<string, unknown>;
  if (record.matchMethod === "sku" && record.isManual !== true) return null;
  const id = String(record.id || "").trim();
  const name = String(record.name || "").trim();
  const sourceType = record.sourceType === "shopProduct" ? ("shopProduct" as const) : ("product" as const);
  const shopProductId = String(record.shopProductId || "").trim() || null;
  if (!id || !name || sourceType !== "shopProduct" || !shopProductId) {
    return null;
  }

  return {
    id,
    name,
    sku: String(record.sku || "").trim() || null,
    image: String(record.image || "").trim() || null,
    sourceType,
    shopProductId,
    shopName: String(record.shopName || "").trim() || null,
    quantity: Number(record.quantity || 0) > 0 ? Math.max(1, Number(record.quantity || 1) || 1) : undefined,
    isCompositeMatch: record.isCompositeMatch === true,
    compositeItems: Array.isArray(record.compositeItems) ? record.compositeItems : undefined,
    bundleItems: Array.isArray(record.bundleItems) ? record.bundleItems : undefined,
  };
}

function readAutoMatchedProductSnapshot(rawPayload: unknown) {
  const record = readRawPayloadRecord(rawPayload);
  const manualMatchedProduct = record.manualMatchedProduct;
  if (!manualMatchedProduct || typeof manualMatchedProduct !== "object" || Array.isArray(manualMatchedProduct)) {
    return null;
  }

  return normalizeMatchedProductCandidate(
    (manualMatchedProduct as Record<string, unknown>).autoMatchedProduct
  );
}

function isMeituanPlatform(platform: string | null | undefined) {
  const normalized = String(platform || "").trim().toLowerCase();
  return (
    normalized.includes("meituan") ||
    normalized.includes("美团") ||
    normalized.includes("闪购") ||
    normalized.includes("shangou")
  );
}

function isJDPlatform(platform: string | null | undefined) {
  const normalized = String(platform || "").trim().toLowerCase();
  return normalized.includes("jd") || normalized.includes("jingdong") || normalized.includes("京东");
}

function isTaobaoPlatform(platform: string | null | undefined) {
  const normalized = String(platform || "").trim().toLowerCase();
  return normalized.includes("taobao") || normalized.includes("淘宝") || normalized.includes("天猫");
}

function isDoudianPlatform(platform: string | null | undefined) {
  const normalized = String(platform || "").trim().toLowerCase();
  return normalized.includes("抖店") || normalized.includes("抖音") || normalized === "doudian" || normalized === "douyin";
}

async function syncPlatformIdForMatchedShopProduct(
  tx: Prisma.TransactionClient,
  userId: string,
  shopProductId: string,
  platform: string | null | undefined,
  sourceId: string
) {
  if (!sourceId || !shopProductId) return;
  if (isMeituanPlatform(platform)) {
    const result = await syncMeituanSkuIdForShopProduct(tx, userId, shopProductId, sourceId);
    if (!result.ok) {
      throw new Error(`美团商品 ID 绑定失败：${result.shopFieldError || result.reason || "未知错误"}`);
    }
  } else if (isJDPlatform(platform)) {
    await syncJdSkuIdForShopProduct(tx, userId, shopProductId, sourceId);
  } else if (isTaobaoPlatform(platform)) {
    const result = await syncTaobaoSkuIdForShopProduct(tx, userId, shopProductId, sourceId);
    if (!result.ok) {
      throw new Error(`淘宝商品 ID 绑定失败：${result.shopFieldError || result.reason || "未知错误"}`);
    }
  } else if (isDoudianPlatform(platform)) {
    const result = await syncDoudianSkuIdForShopProduct(tx, userId, shopProductId, sourceId);
    if (!result.ok) {
      throw new Error(`抖音商品 ID 绑定失败：${result.shopFieldError || result.reason || "未知错误"}`);
    }
  }
}

async function unbindPlatformIdForShopProduct(
  tx: Prisma.TransactionClient,
  userId: string,
  shopProductId: string,
  platform: string | null | undefined,
  sourceId: string
) {
  if (!sourceId || !shopProductId) return;
  if (isMeituanPlatform(platform)) {
    const result = await unbindMeituanSkuIdForShopProduct(tx, userId, shopProductId, sourceId);
    if (!result.ok) {
      throw new Error(`美团商品 ID 清理失败：${result.reason || "未知错误"}`);
    }
  } else if (isJDPlatform(platform)) {
    await unbindJdSkuIdForShopProduct(tx, userId, shopProductId, sourceId);
  } else if (isTaobaoPlatform(platform)) {
    await unbindTaobaoSkuIdForShopProduct(tx, userId, shopProductId, sourceId);
  } else if (isDoudianPlatform(platform)) {
    const result = await unbindDoudianSkuIdForShopProduct(tx, userId, shopProductId, sourceId);
    if (!result.ok) {
      throw new Error(`抖音商品 ID 清理失败：${result.reason || "未知错误"}`);
    }
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const user = await getAuthorizedUser("order:manage");
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, itemId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const shouldClear = Boolean(body?.clear);
    const productId = String(body?.productId || "").trim();
    const isOrderOnlyReplacement = body?.orderOnlyReplacement === true;

    const removeComponentIndex = typeof body?.removeComponentIndex === "number" && body.removeComponentIndex >= 0
      ? body.removeComponentIndex
      : undefined;
    const replaceComponentIndex = typeof body?.componentIndex === "number" && body.componentIndex >= 0
      ? body.componentIndex
      : undefined;
    const isAddingComponent = Boolean(body?.isAddingComponent);

    if (isOrderOnlyReplacement && (!productId || shouldClear
      || isAddingComponent || removeComponentIndex !== undefined || body?.componentIndex !== undefined)) {
      return NextResponse.json({ error: "请选择本单的替代商品" }, { status: 400 });
    }

    if (!shouldClear && removeComponentIndex === undefined && !productId) {
      return NextResponse.json({ error: "请选择要匹配的商品" }, { status: 400 });
    }

    const isAdmin = Boolean(
      user.role === "SUPER_ADMIN" ||
        (user.role && String(user.role).includes("管理")) ||
        (Array.isArray(user.permissions) &&
          (user.permissions.includes("*") ||
            user.permissions.includes("members:manage") ||
            user.permissions.includes("admin")))
    );
    const canManageOtherOrders = isOrderOnlyReplacement ? user.role === "SUPER_ADMIN" : isAdmin;

    const orderItem = await prisma.autoPickOrderItem.findFirst({
      where: {
        id: itemId,
        orderId: id,
        ...(canManageOtherOrders ? {} : { order: { userId: user.id } }),
      },
      select: {
        id: true,
        productNo: true,
        productName: true,
        quantity: true,
        thumb: true,
        platformSkuId: true,
        rawPayload: true,
        order: {
          select: {
            orderNo: true,
            platform: true,
            status: true,
            rawPayload: true,
            userId: true,
            shopId: true,
          },
        },
      },
    });

    if (!orderItem) {
      return NextResponse.json({ error: "订单商品不存在" }, { status: 404 });
    }

    const targetUserId = orderItem.order.userId || user.id;
    const orderRawPayloadRecord = readRawPayloadRecord(orderItem.order.rawPayload);
    const lockedResolvedShop = readResolvedAutoPickShop(orderItem.order.rawPayload);
    const rawShopName = readPreferredMaiyatianShopName(orderRawPayloadRecord) || null;
    const rawShopAddress = readPreferredMaiyatianShopAddress(orderRawPayloadRecord) || null;

    let orderMatchedShopId: string | undefined = lockedResolvedShop?.id || undefined;
    if (!orderMatchedShopId) {
      const orderExternalShopId = orderItem.order.shopId || readShopIdFromRawPayload(orderItem.order.rawPayload);
      if (orderExternalShopId) {
        const localShop = await prisma.shop.findFirst({
          where: {
            userId: targetUserId,
            OR: [
              { id: orderExternalShopId },
              { externalId: orderExternalShopId },
            ],
          },
          select: { id: true },
        });
        if (localShop) {
          orderMatchedShopId = localShop.id;
        }
      }
    }
    let hasReplacementOutbound = false;
    if (isOrderOnlyReplacement) {
      if (!orderMatchedShopId) {
        return NextResponse.json({ error: "请先确认订单所属店铺" }, { status: 400 });
      }
      if (isAutoPickOrderDeletedStatus(orderItem.order.status) || isAutoPickOrderCancelledStatus(orderItem.order.status)
        || hasOrderRefundState(orderItem.order)) {
        return NextResponse.json({ error: "已取消、作废或退款的订单不能换货" }, { status: 409 });
      }
      const orderNo = orderItem.order.orderNo.trim().toLowerCase();
      const outbounds = await prisma.outboundOrder.findMany({
        where: { userId: targetUserId, status: { not: "Returned" }, note: { contains: orderNo, mode: "insensitive" } },
        select: { note: true },
      });
      hasReplacementOutbound = outbounds.some((outbound) => outbound.note?.match(/平台单号:\s*([^\s|]+)/)?.[1].toLowerCase() === orderNo);
    }
    if (!orderMatchedShopId) {
      const resolvedInternal = await resolveAutoPickInternalShop(prisma, targetUserId, {
        shopId: orderItem.order.shopId || undefined,
        rawShopName: rawShopName || undefined,
        rawShopAddress: rawShopAddress || undefined,
      });
      if (resolvedInternal?.id) {
        orderMatchedShopId = resolvedInternal.id;
      }
    }
    let needsOutboundRebuild = false;
    const rebuildOutbound = async () => {
      if (!needsOutboundRebuild) {
        await syncAutoOutboundFromCompletedAutoPickOrder(targetUserId, id);
        return;
      }
      const result = await createOutboundFromAutoPickOrder(targetUserId, id);
      if (!result.ok && result.reason !== "no-items" && result.reason !== "delivery-fee-only") {
        throw new Error(`匹配已保存，但出库重建失败（${result.reason}），请检查库存后重新出库`);
      }
    };

    const returnLegacyOutbound = async (orderNo: string) => {
      const existingOutbounds = await prisma.outboundOrder.findMany({
        where: {
          userId: targetUserId,
          note: {
            contains: `平台单号: ${orderNo}`,
            mode: "insensitive",
          },
        },
        select: { id: true, note: true, status: true },
      });

      const filteredOutbounds = existingOutbounds.filter((outbound: any) => {
        const match = outbound.note?.match(/平台单号:\s*([^\s|]+)/);
        if (!match) return false;
        return match[1].toLowerCase() === orderNo.toLowerCase();
      });

      for (const outbound of filteredOutbounds) {
        if (outbound.status === "Returned") {
          if (outbound.note?.includes("订单商品重匹配自动回滚旧出库")) needsOutboundRebuild = true;
          continue;
        }
        needsOutboundRebuild = true;
        await returnOutboundOrderById(targetUserId, outbound.id, "订单商品重匹配自动回滚旧出库");
      }
    };
    const basePayload = readRawPayloadRecord(orderItem.rawPayload);
    const storedMatch = readRawPayloadRecord(basePayload.manualMatchedProduct);
    const hasOrderReplacement = storedMatch.orderOnlyReplacement === true;
    const bundleShopId = hasOrderReplacement ? orderMatchedShopId : body?.shopId || orderMatchedShopId;
    const bundleMainQuantity = hasOrderReplacement ? Number(storedMatch.quantity) || orderItem.quantity : orderItem.quantity;
    if (hasOrderReplacement && (isAddingComponent || replaceComponentIndex !== undefined || removeComponentIndex !== undefined)) {
      const replacementIds = String(storedMatch.shopProductId || "").split(/[+＋]/).map((id) => id.trim()).filter(Boolean);
      const replacements = bundleShopId && replacementIds.length ? await prisma.shopProduct.findMany({
        where: { id: { in: replacementIds }, shopId: bundleShopId, shop: { userId: targetUserId }, deletedAt: null, isDiscontinued: false },
        select: { id: true },
      }) : [];
      if (!replacementIds.length || replacements.length !== replacementIds.length) {
        return NextResponse.json({ error: "本单替代商品在当前店铺已不可用，请重新选择" }, { status: 409 });
      }
    }
    const {
      manualMatchedProduct: _removedManualMatchedProduct,
      ignoreOutbound: _removedIgnoreOutbound,
      isManualIgnored: _removedIsManualIgnored,
      pauseAutoOutbound: _removedPauseAutoOutbound,
      manualBundleItemsOverride: _removedManualBundleItemsOverride,
      ...restPayload
    } = basePayload;
    const previousAutoMatchedProduct = readAutoMatchedProductSnapshot(orderItem.rawPayload);
    const requestedAutoMatchedProduct = normalizeMatchedProductCandidate(body?.autoMatchedProduct);
    const autoMatchedProduct = previousAutoMatchedProduct || requestedAutoMatchedProduct;

    const saveOrderReplacement = async (matchedProduct: Record<string, unknown>) => {
      const outboundUpdated = await prisma.$transaction(async (tx) => {
        // Keep the item edit, old batch restoration and new FIFO deduction atomic.
        await tx.$queryRaw`SELECT "id" FROM "AutoPickOrder" WHERE "id" = ${id} AND "userId" = ${targetUserId} FOR UPDATE`;
        const currentOrder = await tx.autoPickOrder.findFirst({
          where: { id, userId: targetUserId },
          include: { items: true },
        });
        const currentItem = currentOrder?.items.find((item) => item.id === itemId);
        if (!currentOrder || !currentItem
          || JSON.stringify(currentItem.rawPayload) !== JSON.stringify(orderItem.rawPayload)) {
          throw new OrderReplacementError("订单商品已变更，请刷新后重新换货");
        }
        if (isAutoPickOrderDeletedStatus(currentOrder.status) || isAutoPickOrderCancelledStatus(currentOrder.status)
          || hasOrderRefundState(currentOrder)) {
          throw new OrderReplacementError("已取消、作废或退款的订单不能换货");
        }
        const outboundPattern = `%平台单号: ${currentOrder.orderNo}%`;
        await tx.$queryRaw`SELECT "id" FROM "OutboundOrder" WHERE "userId" = ${targetUserId} AND "note" ILIKE ${outboundPattern} ORDER BY "id" FOR UPDATE`;
        const candidates = await tx.outboundOrder.findMany({
          where: { userId: targetUserId, note: { contains: `平台单号: ${currentOrder.orderNo}`, mode: "insensitive" } },
          select: { id: true, note: true, status: true },
        });
        const linkedOutbounds = candidates.filter((outbound) =>
          outbound.note?.match(/平台单号:\s*([^\s|]+)/)?.[1].toLowerCase() === currentOrder.orderNo.trim().toLowerCase());
        if (linkedOutbounds.some((outbound) => {
          const returns = parseOutboundReturnMeta(outbound.note).returns;
          return outbound.status === "PartialReturned" || returns.some((entry) => !isRematchReturnReason(entry.reason))
            || (outbound.status === "Returned" && !returns.length && !isRematchReturnReason(outbound.note));
        })) {
          throw new OrderReplacementError("订单已有退货记录，请先核对售后，不能直接更正出库商品");
        }
        const activeOutbounds = linkedOutbounds.filter((outbound) => outbound.status !== "Returned");
        await tx.autoPickOrderItem.update({
          where: { id: itemId },
          data: {
            rawPayload: {
              ...restPayload,
              manualMatchedProduct: { ...matchedProduct, ...(autoMatchedProduct ? { autoMatchedProduct } : {}) },
              orderReplacementHistory: [
                ...(Array.isArray(basePayload.orderReplacementHistory) ? basePayload.orderReplacementHistory : []),
                { replacedAt: new Date().toISOString(), operatorId: user.id,
                  originalProductName: orderItem.productName, previousMatch: basePayload.manualMatchedProduct || null,
                  replacement: matchedProduct, correctedOutbound: activeOutbounds.length > 0 },
              ],
            } as Prisma.InputJsonValue,
          },
        });
        if (!activeOutbounds.length) return false;
        for (const outbound of activeOutbounds) {
          await returnOutboundOrderById(targetUserId, outbound.id, "订单商品重匹配自动回滚旧出库", tx);
        }
        const result = await createOutboundFromAutoPickOrder(targetUserId, id, { transaction: tx });
        if (!result.ok || !result.outboundOrderId) {
          throw new OrderReplacementError(result.reason === "insufficient-stock"
            ? "替代商品或订单其他商品的可出库库存不足，换货未保存"
            : "换货出库失败，请核对商品和库存后重试");
        }
        const raw = readRawPayloadRecord(currentOrder.rawPayload);
        const meta = readRawPayloadRecord(raw.systemMeta);
        await tx.autoPickOrder.update({
          where: { id },
          data: { rawPayload: { ...raw, systemMeta: { ...meta,
            autoOutbound: { status: "success", resolvedAt: new Date().toISOString(), outboundOrderId: result.outboundOrderId },
          } } as Prisma.InputJsonValue },
        });
        return true;
      }, { timeout: 30000 });
      if (!outboundUpdated) await rebuildOutbound();
      return NextResponse.json({ ok: true, matchedProduct, outboundUpdated });
    };

    const previousShopProductIds = Array.from(new Set([
      ...extractShopProductIdsFromCandidate(basePayload.manualMatchedProduct),
      ...extractShopProductIdsFromCandidate(autoMatchedProduct),
    ]));

    const currentPlatformSkuId = readAutoPickPlatformProductIdForMatch(orderItem.order.platform, basePayload, orderItem.platformSkuId);

    if (shouldClear) {
      const nextPayload = {
        ...restPayload,
        ignoreOutbound: true,
        isManualIgnored: true,
      };

      await prisma.$transaction(async (tx) => {
        await tx.autoPickOrderItem.update({
          where: { id: orderItem.id },
          data: {
            rawPayload: (Object.keys(nextPayload).length > 0 ? nextPayload : Prisma.JsonNull) as Prisma.InputJsonValue,
          },
        });
      });

      await returnLegacyOutbound(orderItem.order.orderNo);

      if (currentPlatformSkuId && previousShopProductIds.length > 0) {
        for (const oldShopProductId of previousShopProductIds) {
          await unbindPlatformIdForShopProduct(prisma, targetUserId, oldShopProductId, orderItem.order.platform, currentPlatformSkuId);
        }
      }

      await rebuildOutbound();

      return NextResponse.json({
        ok: true,
        matchedProduct: {
          id: "__ignored__",
          name: "无需出库（纯取货/跑腿）",
          sku: "-",
          image: null,
          sourceType: "product",
          shopProductId: "",
          isManual: true,
          ignoreOutbound: true,
        },
      });
    }

    const storage = await getStorageStrategy();
    const productIds = productId.split(/[+＋]/).map((item) => item.trim()).filter(Boolean);

    const rawItems: Array<{ id: string; quantity?: number }> = Array.isArray(body?.items) ? body.items : [];
    if (isOrderOnlyReplacement && (!productIds.length || new Set(productIds).size !== productIds.length
      || rawItems.some((item) => item?.quantity != null && (!Number.isSafeInteger(Number(item.quantity)) || Number(item.quantity) < 1)))) {
      return NextResponse.json({ error: "请为每款替代商品填写正整数数量" }, { status: 400 });
    }
    const itemsQtyMap = new Map<string, number>();
    for (const item of rawItems) {
      if (item && item.id) {
        itemsQtyMap.set(String(item.id).trim(), Math.max(1, Number(item.quantity || 1) || 1));
      }
    }

    const resolveMainProductAndBundleItems = async () => {
      let mainProduct: any = null;
      let existingBundleItems: any[] = [];

      // 1. 如果请求体直接提供了前端当前实际展示的配件列表，最高优先级采信（避免后端二次猜测产生偏差）
      if (Array.isArray(body?.currentBundleItems) && body.currentBundleItems.length > 0) {
        existingBundleItems = normalizeOrderBundleItems(body.currentBundleItems, bundleMainQuantity).map((c: any) => ({
          id: c.shopProductId || c.id,
          productId: c.productId || null,
          name: c.name,
          sku: c.sku,
          image: c.image,
          sourceType: "shopProduct",
          shopProductId: c.shopProductId || c.id,
          quantity: c.quantity || 1,
          quantityMode: c.quantityMode,
          ...(c.catalogAccessory === true ? { catalogAccessory: true } : {}),
        }));
      }

      let hasManualBundleConfig = false;
      const currentManual = basePayload.manualMatchedProduct as Record<string, any> | null;
      if (currentManual && typeof currentManual === "object") {
        const currentCompositeIds = String(currentManual.shopProductId || currentManual.id || "")
          .split(/[+＋]/)
          .map((value) => value.trim())
          .filter(Boolean);
        const currentCompositeIdSet = new Set(currentCompositeIds);
        const currentStoredBundleItems = Array.isArray(currentManual.bundleItems) ? currentManual.bundleItems : [];
        const isLegacyCompositeBundle = currentManual.compositeAccessoriesOverride !== true
          && currentCompositeIds.length > 1
          && currentStoredBundleItems.length === currentCompositeIds.length
          && currentStoredBundleItems.every((bundleItem: any) => {
            const bundleId = String(bundleItem?.shopProductId || bundleItem?.id || "").trim();
            return Boolean(bundleId && currentCompositeIdSet.has(bundleId));
          });
        mainProduct = {
          id: currentManual.id,
          productId: currentManual.productId || null,
          name: currentManual.name,
          sku: currentManual.sku,
          image: currentManual.image,
          sourceType: currentManual.sourceType || "shopProduct",
          shopProductId: currentManual.shopProductId || currentManual.id,
          shopName: currentManual.shopName,
          isManual: typeof currentManual.isManual === "boolean" ? currentManual.isManual : true,
          ...(currentManual.orderOnlyReplacement === true ? { orderOnlyReplacement: true } : {}),
          matchMethod: currentManual.matchMethod || (currentManual.isManual === false ? "id" : "manual"),
          isCompositeMatch: currentManual.isCompositeMatch === true || currentCompositeIds.length > 1,
          compositeAccessoriesOverride: currentManual.compositeAccessoriesOverride === true
            || ((currentManual.isCompositeMatch === true || currentCompositeIds.length > 1)
              && Array.isArray(body?.currentBundleItems) && body.currentBundleItems.length > 0),
          compositeItems: Array.isArray(currentManual.compositeItems)
            ? currentManual.compositeItems
            : (isLegacyCompositeBundle ? currentStoredBundleItems : undefined),
          ...(currentManual.quantity ? { quantity: currentManual.quantity } : {}),
        };
        if (existingBundleItems.length === 0) {
          if (Array.isArray(currentManual.bundleItems)) {
            existingBundleItems = isLegacyCompositeBundle ? [] : normalizeOrderBundleItems(currentManual.bundleItems, bundleMainQuantity);
            hasManualBundleConfig = true;
          } else if (currentManual.isBundle === false) {
            hasManualBundleConfig = true;
          }
        } else {
          hasManualBundleConfig = true;
        }
      }

      // 优先采信前端传来的当前有效主商品（添加配件时保留已匹配的主商品）
      if (!mainProduct && autoMatchedProduct && autoMatchedProduct.id !== orderItem.id && !(autoMatchedProduct as any).isUnmatched) {
        mainProduct = {
          id: autoMatchedProduct.id,
          productId: (autoMatchedProduct as any).productId || null,
          name: autoMatchedProduct.name || orderItem.productName || "未命名商品",
          sku: autoMatchedProduct.sku || orderItem.productNo || null,
          image: autoMatchedProduct.image || null,
          sourceType: autoMatchedProduct.sourceType || "shopProduct",
          shopProductId: (autoMatchedProduct as any).shopProductId || autoMatchedProduct.id,
          shopName: (autoMatchedProduct as any).shopName || null,
          matchMethod: (autoMatchedProduct as any).matchMethod || "id",
          isManual: (autoMatchedProduct as any).isManual === true,
        };
      }

      let needReResolveMainProduct = !mainProduct || (!hasOrderReplacement && !hasManualBundleConfig && existingBundleItems.length === 0);
      if (!hasOrderReplacement && bundleShopId && mainProduct?.shopProductId) {
        const currentShopOfMain = await prisma.shopProduct.findUnique({
          where: { id: mainProduct.shopProductId },
          select: { shopId: true },
        });
        if (currentShopOfMain && currentShopOfMain.shopId !== bundleShopId) {
          needReResolveMainProduct = true;
        }
      }

      if (needReResolveMainProduct) {
        const targetShopProductId = mainProduct?.shopProductId || mainProduct?.id;
        const candidates = await prisma.shopProduct.findMany({
          where: {
            deletedAt: null,
            ...(bundleShopId ? { shopId: bundleShopId } : {}),
            shop: { userId: targetUserId },
            OR: [
              ...(targetShopProductId ? [{ id: targetShopProductId }] : []),
              ...(currentPlatformSkuId ? [
                { meituanSkuId: { contains: currentPlatformSkuId } },
                { jdSkuId: { contains: currentPlatformSkuId } },
                { taobaoSkuId: currentPlatformSkuId },
                { doudianSkuId: currentPlatformSkuId },
              ] : []),
            ],
          },
          include: { product: true, shop: true },
        });
        const platformMatches = currentPlatformSkuId ? candidates.filter((candidate) =>
          doesShopProductMatchAutoPickStableKey(orderItem.order.platform, candidate, currentPlatformSkuId)
        ) : [];
        const matchedCandidate = candidates.find((candidate) => candidate.id === targetShopProductId)
          || (platformMatches.length === 1 ? platformMatches[0] : null);

        if (matchedCandidate) {
          const rawMainImg = matchedCandidate.productImage || matchedCandidate.product?.image || null;
          const isPlatformMatched = platformMatches.some((candidate) => candidate.id === matchedCandidate.id);
          mainProduct = {
            id: matchedCandidate.id,
            productId: matchedCandidate.productId || matchedCandidate.sourceProductId || null,
            name: matchedCandidate.productName || orderItem.productName || "未命名商品",
            sku: matchedCandidate.sku || orderItem.productNo || null,
            image: rawMainImg ? storage.resolveUrl(rawMainImg) : null,
            sourceType: "shopProduct",
            shopProductId: matchedCandidate.id,
            shopName: matchedCandidate.shop?.name || null,
            matchMethod: isPlatformMatched ? "id" : mainProduct?.matchMethod,
            isManual: mainProduct?.isManual ?? false,
          };
          if (existingBundleItems.length === 0) {
            const rawBundle = matchedCandidate.bundleItems || matchedCandidate.product?.bundleItems;
            if (Array.isArray(rawBundle) && rawBundle.length > 0) {
              existingBundleItems = [...rawBundle];
            }
          }
        }
      }

      if (!mainProduct) {
        mainProduct = {
          id: orderItem.id,
          productId: null,
          name: orderItem.productName || "未命名商品",
          sku: orderItem.productNo || null,
          image: orderItem.thumb ? storage.resolveUrl(orderItem.thumb) : null,
          sourceType: "shopProduct",
          shopProductId: "",
          shopName: null,
          isManual: false,
          isUnmatched: true,
          matchMethod: undefined,
        };
      }

      return { mainProduct, existingBundleItems };
    };

    // 兼容旧页面回传的无 ID 展示配件，在退回旧出库之前解析并校验关联。
    const resolveBundleItemLinks = async (components: any[]) => {
      for (const component of components) {
        if (component.id || component.shopProductId || component.productId) continue;
        const sku = String(component.sku || "").trim();
        const candidates = sku && sku !== "-" ? await prisma.shopProduct.findMany({
          where: {
            ...(orderMatchedShopId ? { shopId: orderMatchedShopId } : { shop: { userId: targetUserId } }),
            OR: [{ sku }, { jdSkuId: sku }],
          },
          select: { id: true, productId: true, sourceProductId: true },
          take: 2,
        }) : [];
        if (candidates.length !== 1) {
          throw new Error(`配件【${component.name || sku}】无法唯一关联店铺商品，请重新匹配该配件`);
        }
        component.id = candidates[0].id;
        component.shopProductId = candidates[0].id;
        component.productId = candidates[0].productId || candidates[0].sourceProductId || null;
      }
    };

    if (removeComponentIndex !== undefined) {
      const { mainProduct, existingBundleItems } = await resolveMainProductAndBundleItems();
      const nextBundleItems = [...existingBundleItems];
      if (removeComponentIndex >= 0 && removeComponentIndex < nextBundleItems.length) {
        nextBundleItems.splice(removeComponentIndex, 1);
      }
      await resolveBundleItemLinks(nextBundleItems);

      const isMainProductUnmatched = Boolean(
        mainProduct?.isUnmatched
        || (!mainProduct?.productId && (!mainProduct?.shopProductId || mainProduct?.shopProductId === orderItem.id))
      );
      const nextIsManual = isMainProductUnmatched
        ? false
        : (typeof mainProduct.isManual === "boolean" ? mainProduct.isManual : true);
      const nextMatchMethod = isMainProductUnmatched
        ? undefined
        : (mainProduct.matchMethod || (nextIsManual ? "manual" : "id"));
      const updatedMatchedProduct = {
        ...mainProduct,
        isUnmatched: isMainProductUnmatched,
        isManual: nextIsManual,
        matchMethod: nextMatchMethod,
        isBundle: nextBundleItems.length > 0,
        bundleItems: nextBundleItems,
      };

      await prisma.$transaction(async (tx) => {
        await tx.autoPickOrderItem.update({
          where: { id: orderItem.id },
          data: {
            rawPayload: {
              ...restPayload,
              manualBundleItemsOverride: true,
              manualMatchedProduct: updatedMatchedProduct,
            },
          },
        });
      });

      console.info("[orders/match] bundle component removed", {
        orderId: id,
        itemId: orderItem.id,
        removeComponentIndex,
        previousCount: existingBundleItems.length,
        nextCount: nextBundleItems.length,
      });

      await returnLegacyOutbound(orderItem.order.orderNo);
      await rebuildOutbound();

      return NextResponse.json({
        ok: true,
        matchedProduct: updatedMatchedProduct,
      });
    }

    if (isAddingComponent || replaceComponentIndex !== undefined) {
      const targetShopProduct = await prisma.shopProduct.findFirst({
        where: {
          id: productId,
          shop: { userId: targetUserId },
        },
        select: {
          id: true,
          shopId: true,
          productId: true,
          sourceProductId: true,
          productName: true,
          sku: true,
          productImage: true,
          costPrice: true,
          product: {
            select: { image: true },
          },
          shop: {
            select: { name: true },
          },
        },
      });

      if (!targetShopProduct) {
        return NextResponse.json({ error: "选择的配件商品不存在或无权访问" }, { status: 404 });
      }

      let resolvedShopProductForBundle = targetShopProduct;
      if (bundleShopId && targetShopProduct.shopId !== bundleShopId) {
        const sameInCurrentShop = await prisma.shopProduct.findFirst({
          where: {
            shopId: bundleShopId,
            ...(hasOrderReplacement ? { shop: { userId: targetUserId }, deletedAt: null, isDiscontinued: false } : {}),
            OR: [
              ...(targetShopProduct.productId ? [{ productId: targetShopProduct.productId }, { sourceProductId: targetShopProduct.productId }] : []),
              ...(targetShopProduct.sourceProductId ? [{ productId: targetShopProduct.sourceProductId }, { sourceProductId: targetShopProduct.sourceProductId }] : []),
              ...(targetShopProduct.sku ? [{ sku: targetShopProduct.sku }] : []),
            ],
          },
          select: {
            id: true,
            shopId: true,
            productId: true,
            sourceProductId: true,
            productName: true,
            sku: true,
            productImage: true,
            costPrice: true,
            product: {
              select: { image: true },
            },
            shop: {
              select: { name: true },
            },
          },
        });
        if (sameInCurrentShop) {
          resolvedShopProductForBundle = sameInCurrentShop;
        } else if (hasOrderReplacement) {
          return NextResponse.json({ error: "请选择订单所属店铺的配件" }, { status: 409 });
        }
      }

      const { mainProduct, existingBundleItems } = await resolveMainProductAndBundleItems();

      const rawNewImg = resolvedShopProductForBundle.productImage || resolvedShopProductForBundle.product?.image || null;
      const newQty = itemsQtyMap.get(targetShopProduct.id) || itemsQtyMap.get(resolvedShopProductForBundle.id) || (body?.quantity ? Number(body.quantity) : 1);
      const newComponent = {
        id: resolvedShopProductForBundle.id,
        productId: resolvedShopProductForBundle.productId || resolvedShopProductForBundle.sourceProductId || null,
        name: resolvedShopProductForBundle.productName || "未命名配件",
        sku: resolvedShopProductForBundle.sku || null,
        image: rawNewImg ? storage.resolveUrl(rawNewImg) : null,
        sourceType: "shopProduct",
        shopProductId: resolvedShopProductForBundle.id,
        shopName: resolvedShopProductForBundle.shop?.name || null,
        quantity: Math.max(1, Number(newQty || 1)),
        quantityMode: "total",
      };

      const nextBundleItems = [...existingBundleItems];
      if (!isAddingComponent && replaceComponentIndex !== undefined && replaceComponentIndex >= 0 && replaceComponentIndex < nextBundleItems.length) {
        nextBundleItems[replaceComponentIndex] = newComponent;
      } else {
        nextBundleItems.push(newComponent);
      }
      await resolveBundleItemLinks(nextBundleItems);

      const isMainProductUnmatched = Boolean(
        mainProduct?.isUnmatched
        || (!mainProduct?.productId && (!mainProduct?.shopProductId || mainProduct?.shopProductId === orderItem.id))
      );
      const nextIsManual = isMainProductUnmatched
        ? false
        : (typeof mainProduct.isManual === "boolean" ? mainProduct.isManual : true);
      const nextMatchMethod = isMainProductUnmatched
        ? undefined
        : (mainProduct.matchMethod || (nextIsManual ? "manual" : "id"));

      const updatedMatchedProduct = {
        ...mainProduct,
        isUnmatched: isMainProductUnmatched,
        isManual: nextIsManual,
        matchMethod: nextMatchMethod,
        isBundle: true,
        bundleItems: nextBundleItems,
      };

      await prisma.$transaction(async (tx) => {
        await tx.autoPickOrderItem.update({
          where: { id: orderItem.id },
          data: {
            rawPayload: {
              ...restPayload,
              manualBundleItemsOverride: true,
              manualMatchedProduct: updatedMatchedProduct,
            },
          },
        });
      });

      await returnLegacyOutbound(orderItem.order.orderNo);
      await rebuildOutbound();

      return NextResponse.json({
        ok: true,
        matchedProduct: updatedMatchedProduct,
      });
    }

    if (productIds.length > 1) {
      const foundProducts = await prisma.shopProduct.findMany({
        where: {
          id: { in: productIds },
          shop: { userId: targetUserId },
          ...(isOrderOnlyReplacement ? { shopId: orderMatchedShopId, deletedAt: null, isDiscontinued: false } : {}),
        },
        select: {
          id: true,
          productId: true,
          sourceProductId: true,
          productName: true,
          sku: true,
          productImage: true,
          isBundle: true,
          product: {
            select: {
              image: true,
              isBundle: true,
            },
          },
          shop: {
            select: {
              name: true,
            },
          },
        },
      });

      if (foundProducts.length !== new Set(productIds).size) {
        return NextResponse.json({ error: "部分店铺商品已不存在或无权访问，请重新选择完整组合" }, { status: 400 });
      }
      const productsById = new Map(foundProducts.map((product) => [product.id, product]));
      const shopProducts = [...new Set(productIds)].flatMap((id) => {
        const product = productsById.get(id);
        return product ? [product] : [];
      });
      if (isOrderOnlyReplacement && !hasReplacementOutbound) {
        const shortages = await Promise.all(shopProducts
          .filter((product) => !product.isBundle && !product.product?.isBundle)
          .map(async (product) => {
            const { _sum } = await prisma.purchaseOrderItem.aggregate({
              where: { shopProductId: product.id, remainingQuantity: { gt: 0 }, purchaseOrder: { userId: targetUserId, status: "Received" } },
              _sum: { remainingQuantity: true },
            });
            return (_sum.remainingQuantity || 0) < (itemsQtyMap.get(product.id) || 1);
          }));
        if (shortages.some(Boolean)) {
          return NextResponse.json({ error: "部分替代商品可出库库存不足，请调整数量或重新选择" }, { status: 409 });
        }
      }

      const firstImage = shopProducts[0]?.productImage || shopProducts[0]?.product?.image || null;
      const matchedProduct = {
        id: shopProducts.map((p) => p.id).join("+"),
        name: shopProducts
          .map((p) => {
            const qty = itemsQtyMap.get(p.id);
            return qty && qty > 1 ? `${p.productName || "未命名商品"} x${qty}` : (p.productName || "未命名商品");
          })
          .join(" + "),
        sku: shopProducts.map((p) => p.sku || "").join(" + "),
        image: firstImage ? storage.resolveUrl(firstImage) : null,
        sourceType: "shopProduct" as const,
        shopProductId: shopProducts.map((p) => p.id).join("+"),
        shopName: shopProducts[0]?.shop?.name || null,
        isManual: true,
        matchMethod: "manual" as const,
        ...(isOrderOnlyReplacement ? { orderOnlyReplacement: true, ...(autoMatchedProduct ? { autoMatchedProduct } : {}) } : {}),
        isCompositeMatch: true,
        compositeItems: shopProducts.map((p) => {
          const rawItemImg = p.productImage || p.product?.image || null;
          return {
            id: p.id,
            productId: p.productId || p.sourceProductId || null,
            name: p.productName || "未命名商品",
            sku: p.sku || null,
            image: rawItemImg ? storage.resolveUrl(rawItemImg) : null,
            sourceType: "shopProduct" as const,
            shopProductId: p.id,
            shopName: p.shop?.name || null,
            quantity: itemsQtyMap.get(p.id) || 1,
          };
        }),
        isBundle: false,
        bundleItems: [],
      };

      const isPlaceholderItem =
        String(orderItem.productNo || "").trim() === "__manual_delivery_placeholder__" ||
        String(orderItem.productName || "").trim() === "手工配送占位商品" ||
        (basePayload && typeof basePayload === "object" && (basePayload as any).isManualDeliveryPlaceholder === true);

      if (isOrderOnlyReplacement) return await saveOrderReplacement(matchedProduct);

      await prisma.$transaction(async (tx) => {
        const bundleNames = shopProducts.map((p) => p.productName).filter(Boolean).join(" + ");
        const bundleSkus = shopProducts.map((p) => p.sku).filter(Boolean).join(" + ");
        const firstImg = shopProducts[0]?.productImage || shopProducts[0]?.product?.image || null;

        await tx.autoPickOrderItem.update({
          where: { id: orderItem.id },
          data: {
            ...(!isOrderOnlyReplacement && isPlaceholderItem && bundleNames ? {
              productName: bundleNames,
              productNo: bundleSkus || orderItem.productNo,
              ...(!isMeituanPlatform(orderItem.order.platform) ? {
                thumb: firstImg ? storage.resolveUrl(firstImg) : orderItem.thumb,
              } : {}),
            } : {}),
            rawPayload: {
              ...restPayload,
              manualMatchedProduct: matchedProduct,
            } as Prisma.InputJsonValue,
          },
        });
      });

      await returnLegacyOutbound(orderItem.order.orderNo);

      const newShopProductIds = new Set(shopProducts.map((p) => p.id));
      if (currentPlatformSkuId && previousShopProductIds.length > 0) {
        const unbindOldIds = previousShopProductIds.filter((oldId) => !newShopProductIds.has(oldId));
        for (const oldShopProductId of unbindOldIds) {
          await unbindPlatformIdForShopProduct(prisma, targetUserId, oldShopProductId, orderItem.order.platform, currentPlatformSkuId);
        }
      }

      // 组合匹配只是把一个平台订单项拆成多个本地出库商品。
      // 平台 SKU 仍然只代表原始订单项，不能写到组合里的每个商品上，否则会把无关商品标成“已占用”。

      await rebuildOutbound();

      return NextResponse.json({ ok: true, matchedProduct });
    }

    const shopProduct = await prisma.shopProduct.findFirst({
      where: {
        id: productId,
        shop: { userId: targetUserId },
        ...(isOrderOnlyReplacement ? { shopId: orderMatchedShopId, deletedAt: null, isDiscontinued: false } : {}),
      },
      select: {
        id: true,
        productId: true,
        sourceProductId: true,
        jdSkuId: true,
        productName: true,
        sku: true,
        productImage: true,
        categoryId: true,
        categoryName: true,
        supplierId: true,
        costPrice: true,
        isBundle: true,
        product: {
          select: {
            image: true,
            isBundle: true,
          },
        },
        shop: {
          select: {
            name: true,
          },
        },
      },
    });

    if (!shopProduct) {
      return NextResponse.json({ error: "只能匹配当前店铺商品，模板库商品不参与订单匹配" }, { status: 404 });
    }

    const rawSingleQty = itemsQtyMap.get(shopProduct.id) || (body?.quantity ? Number(body.quantity) : undefined);
    const singleQty = isOrderOnlyReplacement
      ? Number(rawItems.find((item) => item?.id === shopProduct.id)?.quantity ?? body.quantity ?? orderItem.quantity)
      : rawSingleQty && rawSingleQty > 0 ? rawSingleQty : undefined;
    if (isOrderOnlyReplacement) {
      if (!Number.isSafeInteger(singleQty) || Number(singleQty) < 1) {
        return NextResponse.json({ error: "换货数量必须为正整数" }, { status: 400 });
      }
      if (!hasReplacementOutbound && !shopProduct.isBundle && !shopProduct.product?.isBundle) {
        const { _sum } = await prisma.purchaseOrderItem.aggregate({
          where: { shopProductId: shopProduct.id, remainingQuantity: { gt: 0 }, purchaseOrder: { userId: targetUserId, status: "Received" } },
          _sum: { remainingQuantity: true },
        });
        if ((_sum.remainingQuantity || 0) < Number(singleQty)) {
          return NextResponse.json({ error: "替代商品的可出库库存不足，请重新选择" }, { status: 409 });
        }
      }
    }
    const rawSingleImage = shopProduct.productImage || shopProduct.product?.image || null;
    const hasPlatformSkuBinding = !isOrderOnlyReplacement && Boolean(currentPlatformSkuId);
    const matchedProduct = {
      id: shopProduct.id,
      productId: shopProduct.productId || shopProduct.sourceProductId || null,
      name: shopProduct.productName || "未命名商品",
      sku: shopProduct.sku || null,
      image: rawSingleImage ? storage.resolveUrl(rawSingleImage) : null,
      sourceType: "shopProduct" as const,
      shopProductId: shopProduct.id,
      shopName: shopProduct.shop?.name || null,
      isManual: !hasPlatformSkuBinding,
      matchMethod: isOrderOnlyReplacement ? "manual" as const : hasPlatformSkuBinding ? "id" as const : undefined,
      ...(isOrderOnlyReplacement ? { orderOnlyReplacement: true } : {}),
      ...(singleQty && singleQty > 0 ? { quantity: singleQty } : {}),
    };

    if (isOrderOnlyReplacement) return await saveOrderReplacement(matchedProduct);

    await prisma.$transaction(async (tx) => {
      const isPlaceholderItem =
        String(orderItem.productNo || "").trim() === "__manual_delivery_placeholder__" ||
        String(orderItem.productName || "").trim() === "手工配送占位商品" ||
        (basePayload && typeof basePayload === "object" && (basePayload as any).isManualDeliveryPlaceholder === true);

      await tx.autoPickOrderItem.update({
        where: { id: orderItem.id },
        data: {
          ...(!isOrderOnlyReplacement && isPlaceholderItem && matchedProduct.name ? {
            productName: matchedProduct.name,
            productNo: matchedProduct.sku || orderItem.productNo,
            ...(!isMeituanPlatform(orderItem.order.platform) ? {
              thumb: matchedProduct.image || orderItem.thumb,
            } : {}),
          } : {}),
          rawPayload: {
            ...restPayload,
            manualMatchedProduct: {
              id: matchedProduct.id,
              name: matchedProduct.name,
              sku: matchedProduct.sku,
              image: matchedProduct.image,
              sourceType: matchedProduct.sourceType,
              shopProductId: matchedProduct.shopProductId,
              shopName: matchedProduct.shopName,
              isManual: matchedProduct.isManual,
              matchMethod: matchedProduct.matchMethod,
              ...(isOrderOnlyReplacement ? { orderOnlyReplacement: true } : {}),
              ...(singleQty && singleQty > 0 ? { quantity: singleQty } : {}),
              ...(autoMatchedProduct ? { autoMatchedProduct } : {}),
            },
          } as Prisma.InputJsonValue,
        },
      });
    });

    await returnLegacyOutbound(orderItem.order.orderNo);

    if (currentPlatformSkuId && previousShopProductIds.length > 0) {
      const unbindOldIds = previousShopProductIds.filter((oldId) => oldId !== shopProduct.id);
      for (const oldShopProductId of unbindOldIds) {
        await unbindPlatformIdForShopProduct(prisma, targetUserId, oldShopProductId, orderItem.order.platform, currentPlatformSkuId);
      }
    }

    if (hasPlatformSkuBinding) {
      await syncPlatformIdForMatchedShopProduct(
        prisma,
        targetUserId,
        shopProduct.id,
        orderItem.order.platform,
        currentPlatformSkuId
      );
    }

    await rebuildOutbound();

    return NextResponse.json({
      ok: true,
      matchedProduct,
    });
  } catch (error) {
    if (error instanceof OrderReplacementError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("Failed to patch auto-pick order item match:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "更新商品匹配失败",
      },
      { status: 500 }
    );
  }
}
