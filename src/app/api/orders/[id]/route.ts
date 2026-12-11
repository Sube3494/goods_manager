import { resolveOrderOperatorScope } from "@/lib/orderOperatorScope";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { resolveRememberedCustomerTypes } from "@/lib/customerMemoryStore";
import { getAuthorizedUser, getAuthorizedUserAny } from "@/lib/auth";
import { Prisma } from "../../../../../prisma/generated-client";
import { returnOutboundOrderById } from "@/lib/outboundReturns";
import { cancelAutoCompleteJob } from "@/lib/autoPickAutoComplete";
import { hasOrderRefundState } from "@/lib/orderFinancials";
import { repairBrushInventoryReturnNote } from "@/lib/outboundReturnMeta";
import { isAutoPickOrderCancelledStatus, isAutoPickOrderDeletedStatus, readMainSystemSelfDeliveryFlag } from "@/lib/autoPickOrderStatus";
import { mayReadMemberData } from "@/lib/memberDataVisibilityServer";
import { getMemberOrderReadScope } from "@/lib/memberOrderReadScope";
import {
  getAutoPickIntegrationConfigByUserId,
  normalizeAutoPickOrderPayload,
  readCustomerMaskedPhoneFromRawPayload,
  readCustomerNameFromRawPayload,
  readCustomerPhoneFromRawPayload,
  readCustomerPhoneExtensionFromRawPayload,
  readCustomerRemarkFromRawPayload,
  readAdminRemarkFromRawPayload,
  readCustomerTypeFromRawPayload,
  readCancelReasonFromRawPayload,
  readRiderPhoneFromDelivery,
  readRiderPhoneFromRawPayload,
  readAutoPickSystemMeta,
  readOrderExtraExpensesFromRawPayload,
  calculateOrderTotalExtraExpense,
  resolveAutoPickMatchedShopName,
  createOutboundFromAutoPickOrder,
  updateAutoPickOrderAutoOutboundState,
  syncAutoOutboundFromCompletedAutoPickOrder,
  syncBrushOrderFromCompletedAutoPickOrder,
} from "@/lib/autoPickOrders";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const memberScope = await getMemberOrderReadScope(request.nextUrl.searchParams);
    if (memberScope instanceof NextResponse) return memberScope;
    const user = memberScope ? null : await getAuthorizedUserAny("order:manage", "members:orders");
    if (!memberScope && !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const order = await prisma.autoPickOrder.findFirst({
      where: {
        id,
        ...(memberScope ?? (user?.role === "SUPER_ADMIN" ? {} : { userId: user?.id })),
      },
      select: {
        id: true,
        sourceId: true,
        userId: true,
        platform: true,
        longitude: true,
        latitude: true,
        delivery: true,
        rawPayload: true,
        customerRemark: true,
        customerPhoneTail: true,
      },
    });

    if (!order) {
      return NextResponse.json({ error: "订单不存在" }, { status: 404 });
    }
    if (user && !await mayReadMemberData(user, order.userId)) {
      return NextResponse.json({ error: "该成员数据已隐藏" }, { status: 403 });
    }
    const autoOutboundMeta = readAutoPickSystemMeta(order.rawPayload)?.autoOutbound;
    const outboundOrderId = String(autoOutboundMeta?.outboundOrderId || "").trim() || null;
    const activeOutbound = outboundOrderId
      ? await prisma.outboundOrder.findFirst({
          where: {
            id: outboundOrderId,
            status: { not: "Returned" },
          },
          select: { id: true },
        })
      : null;
    const normalized = normalizeAutoPickOrderPayload(order.rawPayload);
    const rememberedCustomerTypes = await resolveRememberedCustomerTypes(order.userId, [order]);
    const customerType = rememberedCustomerTypes.has(order.id)
      ? rememberedCustomerTypes.get(order.id) ?? null
      : readCustomerTypeFromRawPayload(order.rawPayload)
      || normalized?.customerType
      || null;

    return NextResponse.json({
      order: {
        id: order.id,
        sourceId: order.sourceId,
        longitude: order.longitude,
        latitude: order.latitude,
        delivery: order.delivery && typeof order.delivery === "object"
          ? {
              ...(order.delivery as Record<string, unknown>),
              riderPhone: readRiderPhoneFromDelivery(order.delivery) || readRiderPhoneFromRawPayload(order.rawPayload) || undefined,
            }
          : order.delivery,
        customerName: readCustomerNameFromRawPayload(order.rawPayload),
        customerPhone: readCustomerPhoneFromRawPayload(order.rawPayload),
        customerMaskedPhone: readCustomerMaskedPhoneFromRawPayload(order.rawPayload),
        customerPhoneExtension: readCustomerPhoneExtensionFromRawPayload(order.rawPayload),
        customerType,
        customerPhoneTail: order.customerPhoneTail,
        customerRemark: order.customerRemark || readCustomerRemarkFromRawPayload(order.rawPayload),
        adminRemark: readAdminRemarkFromRawPayload(order.rawPayload),
        cancelReason: readCancelReasonFromRawPayload(order.rawPayload),
        extraExpenses: readOrderExtraExpensesFromRawPayload(order.rawPayload),
        totalExtraExpense: calculateOrderTotalExtraExpense(readOrderExtraExpensesFromRawPayload(order.rawPayload)),
        autoOutboundStatus: autoOutboundMeta?.status || null,
        autoOutboundError: autoOutboundMeta?.error || null,
        autoOutboundAttemptedAt: autoOutboundMeta?.attemptedAt || null,
        autoOutboundResolvedAt: autoOutboundMeta?.resolvedAt || null,
        hasOutbound: Boolean(activeOutbound),
        outboundOrderId: activeOutbound?.id || null,
        detailLoaded: true,
        detailLoading: false,
      },
    });
  } catch (error) {
    console.error("Failed to get order detail:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "读取订单详情失败",
    }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const operator = await getAuthorizedUser("order:manage");
    if (!operator) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const user = await resolveOrderOperatorScope(operator, id);
    if (!user) return NextResponse.json({ error: "订单不存在" }, { status: 404 });
    const body = await request.json().catch(() => ({}));

    const hasBrushToggle = body.isMainSystemSelfDelivery !== undefined;
    const repairBrushReturn = body.repairBrushReturn === true;
    if (repairBrushReturn && body.isMainSystemSelfDelivery !== true) {
      return NextResponse.json({ error: "修复退库时必须保留刷单标记" }, { status: 400 });
    }
    const nextExpectedIncome = Number(body.expectedIncome);
    const hasExpectedIncome = Number.isFinite(nextExpectedIncome);
    const hasOfflineEdit = body.offlineEdit && typeof body.offlineEdit === "object";
    const hasAmountEdit = hasExpectedIncome;
    const hasShopEdit = body.shopId !== undefined;
    const hasAdminRemarkEdit = body.adminRemark !== undefined;
    const hasDeliveryFeeEdit = typeof body.deliveryFee === "number" || typeof body.sendFee === "number";
    const nextDeliveryFee = typeof body.deliveryFee === "number" ? body.deliveryFee : Number(body.sendFee);
    const hasExtraExpensesEdit = Array.isArray(body.extraExpenses);

    if (!hasBrushToggle && !hasAmountEdit && !hasOfflineEdit && !hasShopEdit && !hasAdminRemarkEdit && !hasDeliveryFeeEdit && !hasExtraExpensesEdit) {
      return NextResponse.json({ error: "参数错误" }, { status: 400 });
    }

    if (hasDeliveryFeeEdit) {
      if (!Number.isFinite(nextDeliveryFee) || nextDeliveryFee < 0) {
        return NextResponse.json({ error: "配送费不能小于 0" }, { status: 400 });
      }
    }

    if (hasAmountEdit) {
      if (nextExpectedIncome < 0) {
        return NextResponse.json({ error: "金额不能小于 0" }, { status: 400 });
      }
    }

    const offlineEdit = hasOfflineEdit ? body.offlineEdit as Record<string, unknown> : null;
    const offlineActualPaid = offlineEdit ? Number(offlineEdit.actualPaid) : NaN;
    const offlineDeliveryFee = offlineEdit ? Number(offlineEdit.deliveryFee) : NaN;
    const offlineUserAddress = offlineEdit ? String(offlineEdit.userAddress || "").trim() : "";
    const offlineCustomerRemark = offlineEdit ? String(offlineEdit.customerRemark || "").trim() : "";

    if (offlineEdit) {
      if (!Number.isFinite(offlineActualPaid) || offlineActualPaid < 0) {
        return NextResponse.json({ error: "商品金额不能小于 0" }, { status: 400 });
      }
      if (!Number.isFinite(offlineDeliveryFee) || offlineDeliveryFee < 0) {
        return NextResponse.json({ error: "配送支出不能小于 0" }, { status: 400 });
      }
    }

    const order = await prisma.autoPickOrder.findFirst({
      where: {
        id,
        userId: user.id,
      },
      select: {
        id: true,
        orderNo: true,
        platform: true,
        status: true,
        actualPaid: true,
        expectedIncome: true,
        platformCommission: true,
        delivery: true,
        rawPayload: true,
        shopId: true,
        shopAddress: true,
        items: {
          select: {
            id: true,
            productName: true,
            productNo: true,
            platformSkuId: true,
            quantity: true,
            thumb: true,
            rawPayload: true,
          },
        },
      },
    });

    if (!order) {
      return NextResponse.json({ error: "订单不存在" }, { status: 404 });
    }

    const isOfflineOrder = order.platform === "线下交易" || String(order.platform || "").toLowerCase() === "other";
    if (offlineEdit && !isOfflineOrder) {
      return NextResponse.json({ error: "当前只支持修改线下订单" }, { status: 400 });
    }

    if (hasAmountEdit && (order.platform === "京东" || String(order.platform || "").includes("京东"))) {
      return NextResponse.json({ error: "京东订单已支持自动抓取到手金额，不支持手动修改" }, { status: 400 });
    }

    let targetShopId: string | null = null;
    let targetShopName: string | null = null;
    let targetShopAddress: string | null = null;

    if (hasShopEdit) {
      const inputMaiyatianShopName = String(body.maiyatianShopName || body.shopName || "").trim();
      const inputShopId = body.shopId ? String(body.shopId).trim() : null;
      const inputShopAddress = String(body.shopAddress || "").trim();

      if (inputMaiyatianShopName || inputShopId) {
        // 尝试从用户的麦芽田映射配置中反查绑定的系统本地门店
        const userConfig = await getAutoPickIntegrationConfigByUserId(user.id);

        const mappings = Array.isArray(userConfig?.maiyatianShopMappings)
          ? (userConfig.maiyatianShopMappings as Array<{ maiyatianShopId?: string; maiyatianShopName?: string; localShopName?: string }>)
          : [];

        const matchedMapping = mappings.find(
          (m) =>
            (inputShopId && String(m.maiyatianShopId || "").trim() === inputShopId) ||
            (inputMaiyatianShopName && String(m.maiyatianShopName || "").trim() === inputMaiyatianShopName)
        );

        const localShopNameToMatch = matchedMapping?.localShopName || inputMaiyatianShopName;

        if (localShopNameToMatch || inputShopId) {
          const matchedDbShop = await prisma.shop.findFirst({
            where: {
              userId: user.id,
              OR: [
                ...(inputShopId ? [{ id: inputShopId }] : []),
                ...(localShopNameToMatch ? [{ name: localShopNameToMatch }] : []),
              ],
            },
            select: { id: true, name: true, address: true },
          });

          if (matchedDbShop) {
            targetShopId = matchedDbShop.id;
            targetShopName = matchedDbShop.name;
            targetShopAddress = inputShopAddress || matchedDbShop.address || null;
          }
        }
      }
    }

    const rawPayload = order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)
      ? order.rawPayload as Record<string, any>
      : {};

    const systemMeta = rawPayload.systemMeta && typeof rawPayload.systemMeta === "object" && !Array.isArray(rawPayload.systemMeta)
      ? rawPayload.systemMeta as Record<string, any>
      : {};

    const mainSystemSelfDelivery = systemMeta.mainSystemSelfDelivery && typeof systemMeta.mainSystemSelfDelivery === "object" && !Array.isArray(systemMeta.mainSystemSelfDelivery)
      ? systemMeta.mainSystemSelfDelivery as Record<string, any>
      : {};
    if (repairBrushReturn && (
      !readMainSystemSelfDeliveryFlag(order.rawPayload, order.delivery)
      || isAutoPickOrderCancelledStatus(order.status)
      || isAutoPickOrderDeletedStatus(order.status)
      || hasOrderRefundState(order)
    )) {
      return NextResponse.json({ error: "仅可修复刷单退库造成的本地误退款；平台真实取消或退款的订单不能恢复" }, { status: 409 });
    }

    const manualAmountOverride = systemMeta.manualAmountOverride && typeof systemMeta.manualAmountOverride === "object" && !Array.isArray(systemMeta.manualAmountOverride)
      ? systemMeta.manualAmountOverride as Record<string, any>
      : {};
    const isManualDeliveryPlaceholderOrder =
      order.platform === "线下交易"
      && order.items.some((item) => {
        const itemRawPayload = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
          ? item.rawPayload as Record<string, unknown>
          : {};
        return String(item.productNo || "").trim() === "__manual_delivery_placeholder__"
          || itemRawPayload.isManualDeliveryPlaceholder === true
          || String(item.productName || "").trim() === "手工配送占位商品";
      });

    if (hasAmountEdit && hasOrderRefundState(order)
      && !isOfflineOrder && !/抖店|抖音|doudian|douyin/i.test(String(order.platform || ""))) {
      return NextResponse.json({ error: "退款订单到手金额由系统自动计算，不支持手动修改" }, { status: 400 });
    }
    const actualPaid = offlineEdit
      ? Math.round(offlineActualPaid)
      : (hasAmountEdit && isOfflineOrder
        ? Math.round(nextExpectedIncome)
        : order.actualPaid);
    const expectedIncome = offlineEdit
      ? Math.round(offlineActualPaid)
      : (hasExpectedIncome
        ? Math.round(nextExpectedIncome)
        : (isOfflineOrder && Number(order.actualPaid || 0) > 0 ? order.actualPaid : order.expectedIncome));
    const platformCommission = hasAmountEdit
      ? (isOfflineOrder || isManualDeliveryPlaceholderOrder ? 0 : Math.max(0, Math.round(Number(actualPaid || 0) - Number(expectedIncome || 0))))
      : offlineEdit || isOfflineOrder
        ? 0
        : order.platformCommission;
    const existingDelivery = order.delivery && typeof order.delivery === "object" && !Array.isArray(order.delivery)
      ? order.delivery as Record<string, unknown>
      : {};
    const nextDelivery = offlineEdit
      ? {
          ...existingDelivery,
          sendFee: Math.round(offlineDeliveryFee),
          isOffline: true,
        }
      : null;
    const hasOfflineItems = offlineEdit && Array.isArray(offlineEdit.items);
    const offlineItems = hasOfflineItems ? (offlineEdit.items as Array<any>) : null;

    const extractOrderItemKey = (item: {
      productId?: string | null;
      shopProductId?: string | null;
      sourceProductId?: string | null;
      rawPayload?: unknown;
    }) => {
      const rawRecord = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
        ? (item.rawPayload as Record<string, any>)
        : {};
      const manual = rawRecord.manualMatchedProduct && typeof rawRecord.manualMatchedProduct === "object"
        ? (rawRecord.manualMatchedProduct as Record<string, any>)
        : null;
      const auto = rawRecord.autoMatchedProduct && typeof rawRecord.autoMatchedProduct === "object"
        ? (rawRecord.autoMatchedProduct as Record<string, any>)
        : null;

      const resolvedProductId = String(
        item.productId || item.sourceProductId || manual?.id || auto?.id || ""
      ).trim();
      const resolvedShopProductId = String(
        item.shopProductId || manual?.shopProductId || auto?.shopProductId || ""
      ).trim();

      return `${resolvedShopProductId}::${resolvedProductId}`;
    };

    let isOfflineItemsChanged = false;
    const returnedOutboundIds: string[] = [];

    if (offlineItems !== null) {
      const existingItemMap = new Map<string, number>();
      for (const item of order.items) {
        const key = extractOrderItemKey(item);
        if (key !== "::") {
          existingItemMap.set(key, (existingItemMap.get(key) || 0) + Math.max(1, Number(item.quantity) || 1));
        }
      }
      const incomingItemMap = new Map<string, number>();
      for (const item of offlineItems) {
        const key = extractOrderItemKey(item);
        if (key !== "::") {
          incomingItemMap.set(key, (incomingItemMap.get(key) || 0) + Math.max(1, Number(item.quantity) || 1));
        }
      }

      isOfflineItemsChanged = existingItemMap.size !== incomingItemMap.size ||
        Array.from(existingItemMap.entries()).some(([key, qty]) => incomingItemMap.get(key) !== qty);

      // 如果商品或数量发生了变动，必须先通过退库回滚原有关联出库单，将扣减的库存如实归还
      if (isOfflineItemsChanged) {
        const existingOutbounds = await prisma.outboundOrder.findMany({
          where: {
            userId: user.id,
            status: { not: "Returned" },
            note: {
              contains: `平台单号: ${order.orderNo}`,
              mode: "insensitive",
            },
          },
          select: { id: true, note: true },
        });

        const filteredOutbounds = existingOutbounds.filter((outbound: any) => {
          const match = outbound.note?.match(/平台单号:\s*([^\s|]+)/);
          if (!match) return false;
          return match[1].toLowerCase() === order.orderNo.toLowerCase();
        });

        for (const outbound of filteredOutbounds) {
          await returnOutboundOrderById(user.id, outbound.id, "修改线下订单商品明细，自动回滚旧出库");
          returnedOutboundIds.push(outbound.id);
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      if (hasBrushToggle && Boolean(body.isMainSystemSelfDelivery)) {
        // Keep inventory restoration and the brush marker in one transaction.
        await tx.$queryRaw`SELECT "id" FROM "AutoPickOrder" WHERE "id" = ${order.id} AND "userId" = ${user.id} FOR UPDATE`;
        const linkedOutboundId = String(systemMeta.autoOutbound?.outboundOrderId || "").trim();
        const outbounds = await tx.outboundOrder.findMany({
          where: {
            userId: user.id,
            OR: [
              ...(linkedOutboundId ? [{ id: linkedOutboundId }] : []),
              { note: { contains: `平台单号: ${order.orderNo}`, mode: "insensitive" } },
            ],
          },
          select: { id: true, note: true, status: true },
          orderBy: { id: "asc" },
        });
        for (const outbound of outbounds) {
          const linkedOrderNo = outbound.note?.match(/平台单号:\s*([^\s|]+)/)?.[1];
          if (outbound.id !== linkedOutboundId && (!linkedOrderNo || linkedOrderNo.toLowerCase() !== order.orderNo.toLowerCase())) continue;
          if (repairBrushReturn && (outbound.status === "Returned" || outbound.status === "PartialReturned")) {
            await tx.outboundOrder.update({
              where: { id: outbound.id },
              data: { note: repairBrushInventoryReturnNote(outbound.note, outbound.status) },
            });
          }
          if (outbound.status === "Returned") continue;
          await returnOutboundOrderById(user.id, outbound.id, {
            reason: "手动标记刷单，自动回滚旧出库",
            skipAlreadyReturned: true,
          }, tx);
          returnedOutboundIds.push(outbound.id);
        }
      }
      if (offlineItems !== null) {
        // 同步 items：删除已移除的 item，更新已有的，创建新加的
        const incomingItemIds = new Set(
          offlineItems.map((item) => String(item.id || "").trim()).filter(Boolean)
        );

        await tx.autoPickOrderItem.deleteMany({
          where: {
            orderId: order.id,
            id: { notIn: Array.from(incomingItemIds) },
          },
        });

        const resolvedShopName = (rawPayload?.systemMeta?.resolvedShop?.name as string) || "";
        for (const item of offlineItems) {
          const rawId = String(item.id || "").trim();
          const pName = String(item.productName || "").trim();
          if (!pName) continue;
          const pNo = item.productNo ? String(item.productNo).trim() : null;
          const pQty = Math.max(1, Number(item.quantity) || 1);
          const pThumb = item.thumb ? String(item.thumb).trim() : null;
          const resolvedProductId = String(item.productId || item.sourceProductId || "").trim();
          const resolvedShopProductId = item.shopProductId ? String(item.shopProductId).trim() : null;

          const itemRawPayload: Record<string, any> = {
            ...(resolvedProductId || resolvedShopProductId ? {
              manualMatchedProduct: {
                id: resolvedProductId || resolvedShopProductId || rawId,
                name: pName,
                sku: pNo,
                image: pThumb,
                sourceType: item.sourceType === "shopProduct" ? "shopProduct" : "product",
                shopProductId: resolvedShopProductId || undefined,
                shopName: resolvedShopName || null,
                isManual: true,
              },
            } : {}),
          };

          if (rawId && order.items.some((existing) => existing.id === rawId)) {
            const existingItem = order.items.find((existing) => existing.id === rawId);
            const existingPayload = existingItem?.rawPayload && typeof existingItem.rawPayload === "object" && !Array.isArray(existingItem.rawPayload)
              ? existingItem.rawPayload as Record<string, any>
              : {};
            await tx.autoPickOrderItem.update({
              where: { id: rawId },
              data: {
                productName: pName,
                productNo: pNo,
                platformSkuId: existingItem?.platformSkuId || null,
                quantity: pQty,
                thumb: pThumb,
                rawPayload: {
                  ...existingPayload,
                  ...itemRawPayload,
                } as Prisma.InputJsonValue,
              },
            });
          } else {
            await tx.autoPickOrderItem.create({
              data: {
                orderId: order.id,
                productName: pName,
                productNo: pNo,
                platformSkuId: null,
                quantity: pQty,
                thumb: pThumb,
                rawPayload: itemRawPayload as Prisma.InputJsonValue,
              },
            });
          }
        }
      }

      await tx.autoPickOrder.update({
        where: { id: order.id },
        data: {
          ...(hasAmountEdit
            ? {
                actualPaid,
                expectedIncome,
                platformCommission,
              }
            : {}),
          ...(hasShopEdit
            ? {
                shopId: targetShopId,
                shopAddress: targetShopAddress,
                customerIdentityVersion: 0,
                customerIdentityKey: null,
              }
            : {}),
          ...(offlineEdit
            ? {
                actualPaid,
                expectedIncome,
                platformCommission,
                userAddress: offlineUserAddress || (Math.round(offlineDeliveryFee) > 0 ? "线下送货上门" : "线下柜台交易"),
                customerRemark: offlineCustomerRemark || null,
                delivery: nextDelivery as Prisma.InputJsonValue,
              }
            : hasDeliveryFeeEdit
            ? {
                delivery: {
                  ...existingDelivery,
                  sendFee: Math.round(nextDeliveryFee),
                  manualDeliveryFee: Math.round(nextDeliveryFee),
                } as Prisma.InputJsonValue,
              }
            : {}),
          ...(hasBrushToggle && !Boolean(body.isMainSystemSelfDelivery)
            ? { autoCompleteAt: null }
            : {}),
          rawPayload: {
            ...rawPayload,
            ...(offlineEdit
              ? {
                  note: offlineCustomerRemark,
                  customerRemark: offlineCustomerRemark,
                }
              : {}),
            systemMeta: {
              ...systemMeta,
              ...(hasBrushToggle
                ? {
                    mainSystemSelfDelivery: {
                      ...mainSystemSelfDelivery,
                      triggered: Boolean(body.isMainSystemSelfDelivery),
                      manuallyMarked: Boolean(body.isMainSystemSelfDelivery),
                    },
                    ...(Boolean(body.isMainSystemSelfDelivery)
                      ? {
                          autoOutbound: {
                            ...systemMeta.autoOutbound,
                            status: "skipped",
                            error: "brush-order-no-auto-outbound",
                            resolvedAt: new Date().toISOString(),
                          },
                        }
                      : {}),
                  }
                : {}),
              ...(hasDeliveryFeeEdit
                ? {
                    manualDeliveryFee: {
                      deliveryFee: Math.round(nextDeliveryFee),
                      updatedAt: new Date().toISOString(),
                      updatedBy: String(user.name || user.email || user.id),
                    },
                  }
                : {}),
              ...(hasExtraExpensesEdit
                ? {
                    extraExpenses: (body.extraExpenses as any[])
                      .filter((item) => Boolean(item && typeof item === "object"))
                      .map((item) => ({
                        id: String(item.id || "").trim() || `exp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                        name: String(item.name || "").trim() || "意外花费",
                        amount: Math.round(Number(item.amount || 0)),
                        createdAt: typeof item.createdAt === "string" ? item.createdAt : new Date().toISOString(),
                      }))
                      .filter((item) => item.amount > 0),
                  }
                : {}),
              ...(hasAmountEdit
                ? {
                    manualAmountOverride: {
                      ...manualAmountOverride,
                      actualPaid: isOfflineOrder ? actualPaid : manualAmountOverride.actualPaid,
                      expectedIncome,
                      platformCommission,
                      onlyExpectedIncome: isOfflineOrder || isManualDeliveryPlaceholderOrder || manualAmountOverride.onlyExpectedIncome === true,
                      updatedAt: new Date().toISOString(),
                      updatedBy: String(operator.name || operator.email || operator.id),
                    },
                  }
                : {}),
              ...(hasShopEdit
                ? {
                    resolvedShop: {
                      id: targetShopId,
                      name: targetShopName,
                    },
                    manualShopOverride: {
                      shopId: targetShopId,
                      shopName: targetShopName,
                      updatedAt: new Date().toISOString(),
                      updatedBy: String(user.name || user.email || user.id),
                    },
                  }
                : {}),
              ...(offlineEdit
                ? {
                    manualOfflineEdit: {
                      actualPaid,
                      expectedIncome,
                      deliveryFee: Math.round(offlineDeliveryFee),
                      userAddress: offlineUserAddress,
                      customerRemark: offlineCustomerRemark,
                      updatedAt: new Date().toISOString(),
                      updatedBy: String(user.name || user.email || user.id),
                    },
                  }
                : {}),
              ...(hasAdminRemarkEdit
                ? {
                    adminRemark: String(body.adminRemark || "").trim() || null,
                  }
                : {}),
            },
          } as Prisma.InputJsonValue,
        },
      });
    });

    if (offlineEdit) {
      // 仅在商品明细（商品种类或数量）确实变动时才重新生成出库单；
      // 若未改动商品，原出库单完好保留，无需重新出库，也不扣减或改变库存。
      if (isOfflineItemsChanged) {
        const attemptedAt = new Date().toISOString();
        const preferredShop = targetShopName || (rawPayload?.systemMeta?.resolvedShop?.name as string) || undefined;
        const outboundResult = await createOutboundFromAutoPickOrder(user.id, order.id, {
          requireCompleted: false,
          preferredMappedShopName: preferredShop,
        }).catch((err) => {
          console.error("Failed to auto-create outbound after offline order edit:", err);
          return { ok: false, reason: "error", error: err instanceof Error ? err.message : "自动出库失败" } as const;
        });

        if (outboundResult.ok) {
          await updateAutoPickOrderAutoOutboundState(user.id, order.id, {
            status: "success",
            attemptedAt,
            resolvedAt: new Date().toISOString(),
            outboundOrderId: outboundResult.outboundOrderId,
          }).catch(() => null);

          // 重新出库成功，清理已回滚的旧出库单，保持出库列表干净
          if (returnedOutboundIds.length > 0) {
            await prisma.outboundOrderItem.deleteMany({
              where: { outboundOrderId: { in: returnedOutboundIds } },
            }).catch(() => null);
            await prisma.outboundOrder.deleteMany({
              where: { id: { in: returnedOutboundIds } },
            }).catch(() => null);
          }
        } else if (outboundResult.reason === "no-items" || outboundResult.reason === "delivery-fee-only") {
          await updateAutoPickOrderAutoOutboundState(user.id, order.id, {
            status: "success",
            attemptedAt,
            resolvedAt: new Date().toISOString(),
          }).catch(() => null);

          if (returnedOutboundIds.length > 0) {
            await prisma.outboundOrderItem.deleteMany({
              where: { outboundOrderId: { in: returnedOutboundIds } },
            }).catch(() => null);
            await prisma.outboundOrder.deleteMany({
              where: { id: { in: returnedOutboundIds } },
            }).catch(() => null);
          }
        } else if (outboundResult.reason === "insufficient-stock") {
          const summary = Array.isArray(outboundResult.insufficientItems)
            ? outboundResult.insufficientItems
                .map((item) => `${item.name} 缺 ${item.missingQuantity} 件`)
                .join("；")
            : "";
          await updateAutoPickOrderAutoOutboundState(user.id, order.id, {
            status: "failed",
            attemptedAt,
            error: summary ? `库存不足，请先创建采购单：${summary}` : "库存不足，请先创建采购单",
          }).catch(() => null);
        } else {
          await updateAutoPickOrderAutoOutboundState(user.id, order.id, {
            status: "failed",
            attemptedAt,
            error: (outboundResult as any).error || `自动生成出库单失败（${outboundResult.reason}）`,
          }).catch(() => null);
        }
      }
    } else if (hasAmountEdit) {
      await syncAutoOutboundFromCompletedAutoPickOrder(user.id, order.id).catch((error) => {
        console.error("Failed to auto-create outbound after order edit:", error);
      });
    }

    let brushSyncResult: Awaited<ReturnType<typeof syncBrushOrderFromCompletedAutoPickOrder>> | null = null;
    let removedBrushOrderCount = 0;

    if (hasBrushToggle) {
      if (Boolean(body.isMainSystemSelfDelivery)) {
        brushSyncResult = await syncBrushOrderFromCompletedAutoPickOrder(user.id, order.id, {
          allowSelfDeliveryFallback: true,
          forceInclude: true,
          overwriteExisting: true,
          preferredMappedShopName: targetShopName || resolveAutoPickMatchedShopName(order, user.permissions),
        });
      } else {
        const deleteResult = await prisma.brushOrder.deleteMany({
          where: {
            userId: user.id,
            platformOrderId: order.orderNo,
          },
        });
        removedBrushOrderCount = deleteResult.count;

        await cancelAutoCompleteJob(order.id, "manual-unmark-brush").catch((error) => {
          console.error("Failed to cancel auto complete job after unmarking brush:", error);
        });
      }
    }

    return NextResponse.json({
      ok: true,
      isMainSystemSelfDelivery: hasBrushToggle ? Boolean(body.isMainSystemSelfDelivery) : undefined,
      autoCompleteAt: hasBrushToggle && !Boolean(body.isMainSystemSelfDelivery) ? null : undefined,
      brushSync: brushSyncResult,
      removedBrushOrderCount: hasBrushToggle && !Boolean(body.isMainSystemSelfDelivery) ? removedBrushOrderCount : undefined,
      ...(hasBrushToggle && Boolean(body.isMainSystemSelfDelivery) ? { returnedOutboundIds } : {}),
      actualPaid,
      expectedIncome,
      platformCommission,
      ...(hasAdminRemarkEdit ? { adminRemark: String(body.adminRemark || "").trim() || null } : {}),
      ...(hasShopEdit ? { shopId: targetShopId, matchedShopName: targetShopName } : {}),
    });
  } catch (error) {
    console.error("Failed to patch order:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "更新订单失败",
    }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const operator = await getAuthorizedUserAny("order:manage", "outbound:manage");
    if (!operator) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const user = await resolveOrderOperatorScope(operator, id);
    if (!user) return NextResponse.json({ error: "订单不存在" }, { status: 404 });
    const body = await request.json().catch(() => ({}));
    const reason = String(body?.reason || "").trim() || "线下订单录入有误，已作废";

    const order = await prisma.autoPickOrder.findFirst({
      where: {
        id,
        userId: user.id,
      },
      select: {
        id: true,
        orderNo: true,
        platform: true,
        status: true,
        rawPayload: true,
      },
    });

    if (!order) {
      return NextResponse.json({ error: "订单不存在" }, { status: 404 });
    }

    if (order.platform !== "线下交易") {
      return NextResponse.json({ error: "当前只支持作废线下订单" }, { status: 400 });
    }

    if (String(order.status || "").includes("删除")) {
      return NextResponse.json({ ok: true, alreadyDeleted: true, returnedOutboundCount: 0 });
    }

    const relatedOutboundOrders = await prisma.outboundOrder.findMany({
      where: {
        userId: user.id,
        status: {
          not: "Returned",
        },
        note: {
          contains: `平台单号: ${order.orderNo}`,
          mode: "insensitive",
        },
      },
      select: {
        id: true,
        note: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const filteredOutboundOrders = relatedOutboundOrders.filter((outbound) => {
      const match = outbound.note?.match(/平台单号:\s*([^\s|]+)/);
      if (!match) return false;
      return match[1].toLowerCase() === order.orderNo.toLowerCase();
    });

    for (const outbound of filteredOutboundOrders) {
      await returnOutboundOrderById(user.id, outbound.id, `线下订单作废：${reason}`);
    }

    const rawPayload = order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)
      ? order.rawPayload as Record<string, unknown>
      : {};
    const systemMeta = rawPayload.systemMeta && typeof rawPayload.systemMeta === "object" && !Array.isArray(rawPayload.systemMeta)
      ? rawPayload.systemMeta as Record<string, unknown>
      : {};

    await prisma.autoPickOrder.update({
      where: { id: order.id },
      data: {
        status: "已删除",
        lastSyncedAt: new Date(),
        rawPayload: {
          ...rawPayload,
          systemMeta: {
            ...systemMeta,
            manualOfflineVoided: {
              reason,
              voidedAt: new Date().toISOString(),
              voidedBy: String(user.name || user.email || user.id),
              returnedOutboundCount: relatedOutboundOrders.length,
            },
          },
        } as Prisma.InputJsonValue,
      },
    });

    return NextResponse.json({
      ok: true,
      returnedOutboundCount: relatedOutboundOrders.length,
    });
  } catch (error) {
    console.error("Failed to delete offline order:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "作废线下订单失败",
    }, { status: 500 });
  }
}
