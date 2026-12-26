import { mayReadMemberData } from "@/lib/memberDataVisibilityServer";
import { NextRequest, NextResponse } from "next/server";
import { parseOutboundCostSnapshot, readRecordedCost, resolvePurchaseBatchSnapshotCost } from "@/lib/outboundCostSnapshot";
import prisma from "@/lib/prisma";
import { getOrderBundleItemQuantity, normalizeOrderBundleItems } from "@/lib/orderBundleItems";
import { isManualDeliveryPlaceholderOrderItem, isOrderItemIgnoredOutbound, readManualMatchedProduct, type MatchedCatalogProduct } from "@/lib/orderItemMatch";
import { resolveRememberedCustomerTypes } from "@/lib/customerMemoryStore";
import { resolveCustomerHistoryScope } from "@/lib/customerHistory";
import { getAuthorizedUser, getAuthorizedUserAny } from "@/lib/auth";
import { canAccessMemberOrderTab, canViewProfitLeaderboard } from "@/lib/permissions";
import { checkMaiyatianCookieStatus } from "@/lib/maiyatianCookieStatus";
import {
  doesShopProductMatchAutoPickStableKey,
  readAutoPickPlatformProductIdForMatch,
  normalizeAutoPickOrderPayload,
  normalizeAutoPickIntegrationConfig,
  getAutoPickIntegrationConfigByUserId,
  testMaiyatianCookieConnection,
  readCustomerMaskedPhoneFromRawPayload,
  readCustomerNameFromRawPayload,
  readCustomerPhoneFromRawPayload,
  readCustomerPhoneExtensionFromRawPayload,
  readCustomerRemarkFromRawPayload,
  readAdminRemarkFromRawPayload,
  readCustomerTypeFromRawPayload,
  readDeliveryFeeFromValue,
  readOrderExtraExpensesFromRawPayload,
  calculateOrderTotalExtraExpense,
  readRiderPhoneFromDelivery,
  readRiderPhoneFromRawPayload,
} from "@/lib/autoPickOrders";
import {
  resolveShopBrushCommission,
} from "@/lib/shopCommission";
import { processDueAutoCompleteJobs } from "@/lib/autoPickAutoComplete";
import { formatLocalDate, parseAsShanghaiTime } from "@/lib/dateUtils";
import { doesAutoPickOrderRequirePickConfirmation, isAutoPickOrderCancelledStatus, isAutoPickOrderDeletedStatus, isAutoPickOtherPickupOrder, isAutoPickPickCompleted, isAutoPickPickupOrder, readMainSystemSelfDeliveryFlag, resolveAutoPickBusinessStatus } from "@/lib/autoPickOrderStatus";
import { createRequestPerfTracker } from "@/lib/perf";
import { getStorageStrategy } from "@/lib/storage";
import { getMeituanOriginalImageUrl } from "@/lib/meituanImage";
import { readPushedOrderItemImage } from "@/lib/orderProductImage";
import { Prisma } from "../../../../prisma/generated-client";
import { buildShopDedupeKey, normalizeExternalId, normalizeShopNameKey, isShopNameMatch } from "@/lib/shopIdentity";
import { isPrismaMissingColumnError } from "@/lib/prismaSchemaCompat";
import {
  filterCustomerReturns,
  getOutboundReturnTotals,
  getOutboundReturnedQuantityMap,
  isRematchReturnReason,
  parseOutboundReturnMeta,
} from "@/lib/outboundReturnMeta";
import { isAddressDisabled } from "@/lib/addressBook";
import { InventoryService } from "@/services/inventoryService";
import {
  hasRealizedCancelledDeliveryCost,
  resolveCancelledJDDeliveredCommissionLoss,
  resolveCancelledOrderPureProfit,
  resolveOrderRefundAmount,
  resolveRefundAdjustedIncomeMetrics,
  resolveOfflineReturnRetainedIncome,
} from "@/lib/orderFinancials";

export const dynamic = "force-dynamic";

const UNMATCHED_SHOP_FILTER = "__unmatched__";

function getPurchaseFeeLabel(purchaseOrderId: string, purchaseOrder?: { shippingFees: number; extraFees: number } | null) {
  if (purchaseOrderId.startsWith("PO-TR-")) return "调拨运费";
  if (Number(purchaseOrder?.extraFees || 0) <= 0) return "采购运费";
  return Number(purchaseOrder?.shippingFees || 0) > 0 ? "采购运费及额外费用" : "采购额外费用";
}

type OutboundLookupRow = {
  id: string;
  note: string | null;
  status?: string | null;
  items: Array<{
    id: string;
    productId: string | null;
    shopProductId: string | null;
    quantity: number;
    costSnapshot?: unknown;
    shopProduct: {
      productName: string | null;
      costPrice: number;
      productImage: string | null;
    } | null;
    product: {
      name: string;
      costPrice: number;
      image: string | null;
    } | null;
  }>;
};

function toBooleanFilter(value: string | null) {
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

function buildStatusWhere(status: string): Prisma.AutoPickOrderWhereInput | undefined {
  const value = String(status || "").trim();
  if (!value) return undefined;

  switch (value) {
    case "已取消":
      return {
        OR: [
          { status: { contains: "取消", mode: "insensitive" } },
          { status: { contains: "退款", mode: "insensitive" } },
          { status: { contains: "关闭", mode: "insensitive" } },
          { status: { equals: "cancel", mode: "insensitive" } },
          { status: { equals: "cancelled", mode: "insensitive" } },
          { status: { equals: "canceled", mode: "insensitive" } },
          { status: { equals: "closed", mode: "insensitive" } },
          { status: { equals: "refund", mode: "insensitive" } },
        ],
      };
    case "已删除":
      return {
        OR: [
          { status: { contains: "删除", mode: "insensitive" } },
          { status: { equals: "delete", mode: "insensitive" } },
          { status: { equals: "deleted", mode: "insensitive" } },
        ],
      };
    case "已完成":
      return {
        OR: [
          { status: { contains: "已完成", mode: "insensitive" } },
          { status: { equals: "done", mode: "insensitive" } },
          { status: { equals: "completed", mode: "insensitive" } },
          { status: { equals: "complete", mode: "insensitive" } },
          { status: { equals: "finished", mode: "insensitive" } },
          { status: { equals: "finish", mode: "insensitive" } },
        ],
      };
    case "配送中":
      return {
        OR: [
          { status: { contains: "配送中", mode: "insensitive" } },
          { status: { equals: "delivering", mode: "insensitive" } },
        ],
      };
    case "待配送":
      return {
        OR: [
          { status: { contains: "待配送", mode: "insensitive" } },
          { status: { contains: "待发货", mode: "insensitive" } },
          { status: { contains: "待送达", mode: "insensitive" } },
          { status: { contains: "待骑手", mode: "insensitive" } },
          { status: { contains: "立即送达", mode: "insensitive" } },
          { status: { contains: "尽快送达", mode: "insensitive" } },
          { status: { contains: "立即配送", mode: "insensitive" } },
          { status: { contains: "商家自配", mode: "insensitive" } },
          { status: { equals: "pending_delivery", mode: "insensitive" } },
          { status: { equals: "pendingdelivery", mode: "insensitive" } },
        ],
      };
    case "已拣货":
      return {
        OR: [
          { status: { contains: "已拣货", mode: "insensitive" } },
          { status: { contains: "拣货中", mode: "insensitive" } },
        ],
      };
    case "待处理":
      return {
        OR: [
          { status: { contains: "待处理", mode: "insensitive" } },
          { status: { contains: "新订单", mode: "insensitive" } },
          { status: { contains: "待接单", mode: "insensitive" } },
          { status: { contains: "商家处理中", mode: "insensitive" } },
          { status: { equals: "pending", mode: "insensitive" } },
          { status: { equals: "processing", mode: "insensitive" } },
        ],
      };
    case "同步中":
      return {
        OR: [
          { status: null },
          { status: "" },
        ],
      };
    default:
      return { status: value };
  }
}

type UserPermissionsPayload = {
  autoPickIntegration?: unknown;
};

type AutoPickSystemMeta = {
  resolvedShop?: {
    id?: string;
    name?: string;
  };
  manualAmountOverride?: {
    expectedIncome?: number | null;
    platformCommission?: number | null;
    onlyExpectedIncome?: boolean;
    updatedAt?: string;
    updatedBy?: string;
  };
  manualBrushCommission?: number | null;
};

function toAutoPickBaseProductName(value: string | null | undefined) {
  return String(value || "")
    .split(/[|｜]/, 1)[0]
    .trim();
}

function toNormalizedText(value: string | null | undefined) {
  return toAutoPickBaseProductName(value)
    .trim()
    .replace(/[（(].*?[)）]/g, " ")
    .replace(/\s+/g, "")
    .toLowerCase();
}

function readExpectedIncomeFromRawPayload(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }
  const value = Number((rawPayload as Record<string, unknown>).expectedIncome);
  return Number.isFinite(value) ? value : null;
}

function readAutoPickSystemMeta(rawPayload: unknown): AutoPickSystemMeta | null {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }

  const record = rawPayload as Record<string, unknown>;
  const candidate = record.systemMeta;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }

  return candidate as AutoPickSystemMeta;
}

function readManualAmountOverride(rawPayload: unknown) {
  const systemMeta = readAutoPickSystemMeta(rawPayload);
  const candidate = systemMeta?.manualAmountOverride;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }

  const expectedIncome = Number(candidate.expectedIncome);
  const platformCommission = Number(candidate.platformCommission);
  const updatedAt = String(candidate.updatedAt || "").trim() || null;
  const updatedBy = String(candidate.updatedBy || "").trim() || null;

  if (!Number.isFinite(expectedIncome)) {
    return null;
  }

  return {
    expectedIncome: Math.round(expectedIncome),
    platformCommission: Number.isFinite(platformCommission) ? Math.round(platformCommission) : null,
    onlyExpectedIncome: candidate.onlyExpectedIncome === true,
    updatedAt,
    updatedBy,
  };
}

function readResolvedAutoPickShop(rawPayload: unknown) {
  const systemMeta = readAutoPickSystemMeta(rawPayload);
  const resolvedShop = systemMeta?.resolvedShop;
  if (!resolvedShop || typeof resolvedShop !== "object") {
    return null;
  }

  const id = String(resolvedShop.id || "").trim();
  const name = String(resolvedShop.name || "").trim();
  if (!id && !name) {
    return null;
  }

  return {
    id: id || null,
    name: name || null,
  };
}

function isJDPlatform(platform: string | null | undefined) {
  const normalized = String(platform || "").trim().toLowerCase();
  return normalized === "jd" || normalized.includes("jingdong") || normalized.includes("jddj") || normalized.includes("京东");
}

function isMeituanPlatform(platform: string | null | undefined) {
  const normalized = String(platform || "").trim().toLowerCase();
  return normalized.includes("meituan") || normalized.includes("美团") || normalized.includes("闪购") || normalized.includes("shangou");
}

function isTaobaoPlatform(platform: string | null | undefined) {
  const normalized = String(platform || "").trim().toLowerCase();
  return normalized.includes("淘宝") || normalized.includes("天猫") || normalized === "taobao" || normalized === "ebai";
}

function isDoudianPlatform(platform: string | null | undefined) {
  const normalized = String(platform || "").trim().toLowerCase();
  return normalized.includes("抖店") || normalized.includes("抖音") || normalized === "doudian" || normalized === "douyin";
}

function findMappedShopNameFromIntegrationConfig(
  maiyatianShopId: string | null,
  rawShopName: string | null,
  rawShopAddress: string | null,
  permissions: unknown
) {
  const record = permissions && typeof permissions === "object" && !Array.isArray(permissions)
    ? permissions as UserPermissionsPayload
    : {};
  const config = normalizeAutoPickIntegrationConfig(record.autoPickIntegration);

  if (config.maiyatianShopMappings.length === 0) {
    return null;
  }

  const normalizedShopId = normalizeExternalId(maiyatianShopId);
  if (normalizedShopId) {
    const matchedById = config.maiyatianShopMappings.find((item) => String(item.maiyatianShopId || "").trim() === normalizedShopId);
    if (matchedById?.localShopName) {
      return matchedById.localShopName;
    }
  }

  const matchedByIdentity = config.maiyatianShopMappings.find((item) => {
    const mappingKey = buildShopDedupeKey({
      name: item.maiyatianShopName,
      address: item.maiyatianShopAddress,
    });
    const targetKey = buildShopDedupeKey({
      name: rawShopName,
      address: rawShopAddress,
    });
    if (mappingKey && mappingKey === targetKey) {
      return true;
    }
    return normalizeShopNameKey(item.maiyatianShopName) === normalizeShopNameKey(rawShopName);
  });
  return matchedByIdentity?.localShopName || null;
}

function resolveMappedShopDebug(
  maiyatianShopId: string | null,
  rawShopName: string | null,
  rawShopAddress: string | null,
  permissions: unknown
) {
  const record = permissions && typeof permissions === "object" && !Array.isArray(permissions)
    ? permissions as UserPermissionsPayload
    : {};
  const config = normalizeAutoPickIntegrationConfig(record.autoPickIntegration);
  const normalizedShopId = normalizeExternalId(maiyatianShopId);
  const targetKey = buildShopDedupeKey({
    name: rawShopName,
    address: rawShopAddress,
  });

  const matchedById = normalizedShopId
    ? config.maiyatianShopMappings.find((item) => String(item.maiyatianShopId || "").trim() === normalizedShopId)
    : null;
  if (matchedById?.localShopName) {
    return {
      localShopName: matchedById.localShopName,
      matchedBy: "shopId" as const,
      mappingCount: config.maiyatianShopMappings.length,
      mappingPreview: config.maiyatianShopMappings.slice(0, 10).map((item) => ({
        maiyatianShopId: item.maiyatianShopId,
        maiyatianShopName: item.maiyatianShopName,
        localShopName: item.localShopName,
      })),
    };
  }

  const matchedByIdentity = config.maiyatianShopMappings.find((item) => {
    const mappingKey = buildShopDedupeKey({
      name: item.maiyatianShopName,
      address: item.maiyatianShopAddress,
    });
    if (mappingKey && mappingKey === targetKey) {
      return true;
    }
    return normalizeShopNameKey(item.maiyatianShopName) === normalizeShopNameKey(rawShopName);
  });

  return {
    localShopName: matchedByIdentity?.localShopName || null,
    matchedBy: matchedByIdentity?.localShopName
      ? (buildShopDedupeKey({
          name: matchedByIdentity.maiyatianShopName,
          address: matchedByIdentity.maiyatianShopAddress,
        }) === targetKey ? "shopDedupeKey" as const : "shopName" as const)
      : null,
    mappingCount: config.maiyatianShopMappings.length,
    mappingPreview: config.maiyatianShopMappings.slice(0, 10).map((item) => ({
      maiyatianShopId: item.maiyatianShopId,
      maiyatianShopName: item.maiyatianShopName,
      localShopName: item.localShopName,
    })),
  };
}

function resolveIncomeMetrics(
  platform: string | null | undefined,
  expectedIncome: number | null,
  actualPaid: number,
  fallbackCommission: number,
  options?: { preferExplicitExpectedIncome?: boolean }
) {
  const isOffline = platform === "线下交易" || platform === "other";
  if (isOffline) {
    const income = Number.isFinite(Number(expectedIncome)) && Number(expectedIncome) > 0
      ? Math.round(Number(expectedIncome))
      : (Number.isFinite(Number(actualPaid)) && Number(actualPaid) > 0 ? Math.round(Number(actualPaid)) : (Number.isFinite(Number(expectedIncome)) ? Math.round(Number(expectedIncome)) : 0));
    return {
      expectedIncome: income,
      platformCommission: 0,
    };
  }

  if (Number.isFinite(Number(expectedIncome))) {
    const resolvedExpectedIncome = Math.round(Number(expectedIncome));
    const derivedCommission = Math.round(Number(actualPaid || 0) - resolvedExpectedIncome);
    return {
      expectedIncome: resolvedExpectedIncome,
      platformCommission: isJDPlatform(platform) && derivedCommission >= 0
        ? Math.max(derivedCommission, Math.max(0, Math.round(Number(fallbackCommission || 0))))
        : derivedCommission,
    };
  }

  if (isJDPlatform(platform)) {
    const settledBase = Math.max(0, Math.round(Number(actualPaid || 0) - 100));
    const platformCommission = Math.max(0, Math.round(settledBase * 0.06));
    const resolvedExpectedIncome = Math.max(0, settledBase - platformCommission);
    return {
      expectedIncome: resolvedExpectedIncome,
      platformCommission,
    };
  }

  return {
    expectedIncome: null,
    platformCommission: Math.max(0, Math.round(Number(fallbackCommission || 0))),
  };
}

function readRefundAmountFromRawPayload(
  rawPayload: unknown,
  actualPaid: unknown,
  outboundMeta?: {
    refundAmount?: unknown;
    returnDetails?: Array<{ items?: Array<{ quantity?: number }> }>;
  } | null,
) {
  const hasReturnedGoods = Boolean(outboundMeta?.returnDetails?.some((entry) => (
    entry.items?.some((item) => Number(item.quantity || 0) > 0)
  )));

  return resolveOrderRefundAmount({
    rawPayload,
    actualPaid,
    recordedRefundAmount: outboundMeta?.refundAmount,
    hasReturnedGoods,
  });
}

function isFullyRefundedOrder(actualPaid: unknown, refundAmount: unknown) {
  const paid = Math.max(0, Number(actualPaid || 0));
  const refunded = Math.max(0, Number(refundAmount || 0));
  return paid > 0 && refunded >= paid;
}

function resolveCancelReasonFromDetails(cancelDetails: unknown) {
  if (!Array.isArray(cancelDetails) || cancelDetails.length === 0) return null;
  const records = cancelDetails.filter((item): item is Record<string, unknown> => (
    item != null && typeof item === "object" && !Array.isArray(item)
  ));
  const effectiveCancel = [...records]
    .sort((left, right) => {
      const leftConfirmed = String(left.status || "").trim() === "1" ? 1 : 0;
      const rightConfirmed = String(right.status || "").trim() === "1" ? 1 : 0;
      if (leftConfirmed !== rightConfirmed) return rightConfirmed - leftConfirmed;
      return String(right.reason || "").trim().length - String(left.reason || "").trim().length;
    })[0];
  const title = String(effectiveCancel?.title || "").trim();
  const reason = String(effectiveCancel?.reason || "").trim();
  return [title, reason]
    .filter(Boolean)
    .filter((part, index, arr) => arr.indexOf(part) === index)
    .join("：") || null;
}

function readCancelReasonFromRawPayload(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) return null;
  const record = rawPayload as Record<string, unknown>;
  const direct = String(record.cancelReason || record.cancel_reason || "").trim();
  return direct || resolveCancelReasonFromDetails(record.cancelDetails || record.cancel_details);
}

function readShopNameFromRawPayload(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }
  const record = rawPayload as Record<string, unknown>;
  const extend = record.extend && typeof record.extend === "object" && !Array.isArray(record.extend)
    ? record.extend as Record<string, unknown>
    : null;
  const candidates = [
    record.rawShopName,
    extend?.channel_name,
    record.channel_name,
    record.shop_name,
    record.shopName,
    record.storeName,
    record.merchantName,
    record.merchant_name,
  ];
  for (const item of candidates) {
    const value = String(item || "").trim();
    if (value) {
      return value;
    }
  }
  return null;
}

function readShopAddressFromRawPayload(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }
  const record = rawPayload as Record<string, unknown>;
  const candidates = [
    record.rawShopAddress,
    record.shopAddress,
    record.storeAddress,
    record.merchantAddress,
    record.channelAddress,
    record.store_address,
    record.merchant_address,
    record.channel_address,
  ];
  for (const item of candidates) {
    const value = String(item || "").trim();
    if (value) {
      return value;
    }
  }
  return null;
}

function readShopIdFromRawPayload(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }
  const record = rawPayload as Record<string, unknown>;
  const delivery = record.delivery && typeof record.delivery === "object" && !Array.isArray(record.delivery)
    ? record.delivery as Record<string, unknown>
    : null;
  const candidates = [
    record.shop_id,
    delivery?.shop_id,
  ];
  for (const item of candidates) {
    const value = String(item || "").trim();
    if (value) {
      return value;
    }
  }
  return null;
}

function readDeliveryTimeRangeFromRawPayload(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }
  const record = rawPayload as Record<string, unknown>;
  const value = String(
    record.deliveryTimeRange
    || record.delivery_time_range
    || record.delivery_time_format
    || record.deliveryTimeFormat
    || ""
  ).trim();
  return value || null;
}

function readIsSubscribeFromRawPayload(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return false;
  }
  const record = rawPayload as Record<string, unknown>;
  const rawValue = record.is_subscribe ?? record.isSubscribe;
  if (rawValue === true || rawValue === 1 || rawValue === "1") {
    return true;
  }
  return false;
}

function readCompletedAtFromRawPayload(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return null;
  }

  const record = rawPayload as Record<string, unknown>;
  const delivery = record.delivery && typeof record.delivery === "object" && !Array.isArray(record.delivery)
    ? record.delivery as Record<string, unknown>
    : null;

  const directTimestamp = Number(
    delivery?.finished_time
    ?? record.finished_time
    ?? record.finishedTime
    ?? record.completedAt
    ?? 0
  );

  if (Number.isFinite(directTimestamp) && directTimestamp > 0) {
    return new Date(directTimestamp * 1000).toISOString();
  }

  const directText = String(record.completedAt || record.finished_time || record.finishedTime || "").trim();
  if (directText && /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(directText)) {
    return directText.replace(" ", "T");
  }

  return null;
}

function readAutoOutboundMeta(rawPayload: unknown) {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return {
      status: null,
      error: null,
      attemptedAt: null,
      resolvedAt: null,
    };
  }

  const systemMeta = (rawPayload as Record<string, unknown>).systemMeta;
  if (!systemMeta || typeof systemMeta !== "object" || Array.isArray(systemMeta)) {
    return {
      status: null,
      error: null,
      attemptedAt: null,
      resolvedAt: null,
    };
  }

  const autoOutbound = (systemMeta as Record<string, unknown>).autoOutbound;
  if (!autoOutbound || typeof autoOutbound !== "object" || Array.isArray(autoOutbound)) {
    return {
      status: null,
      error: null,
      attemptedAt: null,
      resolvedAt: null,
    };
  }

  return {
    status: String((autoOutbound as Record<string, unknown>).status || "").trim() || null,
    error: String((autoOutbound as Record<string, unknown>).error || "").trim() || null,
    attemptedAt: String((autoOutbound as Record<string, unknown>).attemptedAt || "").trim() || null,
    resolvedAt: String((autoOutbound as Record<string, unknown>).resolvedAt || "").trim() || null,
  };
}

function readDeliveryFee(delivery: unknown, rawPayloadOrFlag?: unknown) {
  return readDeliveryFeeFromValue(delivery, rawPayloadOrFlag);
}

function isOfflineManualDeliveryLossOrder(input: {
  platform?: string | null;
  actualPaid?: number | null;
  expectedIncome?: number | null;
  deliveryFee?: number | null;
}) {
  const platformStr = String(input.platform || "").trim().toLowerCase();
  const isOffline = !platformStr || platformStr === "线下交易" || platformStr === "other";
  return isOffline
    && Number(input.deliveryFee || 0) > 0
    && Number(input.actualPaid || 0) <= 0
    && Number(input.expectedIncome || 0) <= 0;
}

function hasAutoPickFulfillmentItems(items?: Array<{
  productName?: string | null;
  productNo?: string | null;
  rawPayload?: unknown;
}> | null) {
  if (!items || !Array.isArray(items)) return false;
  return items.some((item) => {
    if (isOrderItemIgnoredOutbound(item)) {
      return false;
    }
    if (!isManualDeliveryPlaceholderOrderItem(item)) {
      return true;
    }
    const manual = readManualMatchedProduct(item.rawPayload);
    return Boolean(manual && !(manual as any).ignoreOutbound);
  });
}

function normalizeOrderPlatformForSummary(platform?: string | null) {
  const raw = String(platform || "").trim();
  const lower = raw.toLowerCase();
  if (!raw || lower === "other") return "线下交易";
  if (raw.includes("美团") || lower.includes("meituan") || lower === "shangou") return "美团";
  if (raw.includes("京东") || lower.includes("jd") || lower === "daojia") return "京东";
  if (raw.includes("淘宝") || raw.includes("天猫") || lower === "taobao" || lower === "ebai") return "淘宝";
  if (raw.includes("抖店") || raw.includes("抖音") || lower === "doudian" || lower === "douyin") return "抖店";
  return raw;
}

function roundCurrency(value: number) {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(value * 100) / 100;
}

export async function GET(request: NextRequest) {
  const perf = createRequestPerfTracker(request);
  const searchParams = request.nextUrl.searchParams;
  const isMarketingLookup = searchParams.get("_marketing") === "1";
  const isLeaderboard = searchParams.get("_leaderboard") === "1";
  const memberView = searchParams.get("memberView");
  if (memberView !== null && memberView !== "today" && memberView !== "all") {
    return NextResponse.json({ error: "无效的麦芽田订单页面" }, { status: 400 });
  }
  const session = isLeaderboard || memberView
    ? await getAuthorizedUser()
    : isMarketingLookup
    ? await getAuthorizedUserAny("order:manage", "marketing:read")
    : await getAuthorizedUser("order:manage");
  if (!session) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 });
  }
  if (isLeaderboard && !canViewProfitLeaderboard(session)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (memberView && !canAccessMemberOrderTab(session, memberView)) {
    return NextResponse.json({ error: "无权查看该麦芽田页面" }, { status: 403 });
  }

  const requestedOrderIds = Array.from(new Set(
    String(searchParams.get("ids") || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  )).slice(0, 100);
  if (isMarketingLookup && (
    searchParams.get("_lite") !== "1"
    || requestedOrderIds.length === 0
  )) {
    return NextResponse.json({ error: "Marketing order lookup must be read-only and ID-scoped" }, { status: 403 });
  }

  try {
    // 隐式触发已到期的订单自动送达/自动完成状态变更
    if (!isLeaderboard) void processDueAutoCompleteJobs(5).catch(() => {});

    const storage = await getStorageStrategy();
    const liteMode = !isLeaderboard && searchParams.get("_lite") === "1";
    const includeMetrics = isLeaderboard || (!liteMode && searchParams.get("_metrics") === "1");
    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const pageSize = Math.min(10000, Math.max(1, Number(searchParams.get("pageSize") || 20)));
    const query = String(searchParams.get("query") || "").trim();
    const platform = String(searchParams.get("platform") || "").trim();
    const status = String(searchParams.get("status") || "").trim();
    const subscriptionScope = String(searchParams.get("subscription") || "").trim();
    const productCostStatusFilter = status === "pending-outbound" || status === "pending-backfill"
      ? status
      : "";
    const today = memberView === "today" || (isLeaderboard && !canAccessMemberOrderTab(session, "all"))
      ? formatLocalDate(new Date())
      : null;
    const startDate = today ?? (searchParams.get("startDate")?.trim() || "");
    const endDate = today ?? (searchParams.get("endDate")?.trim() || "");
    const hasDelivery = toBooleanFilter(searchParams.get("hasDelivery"));
    const mainSystemSelfDelivery = toBooleanFilter(searchParams.get("mainSystemSelfDelivery"));

    const requestedUserId = String(searchParams.get("userId") || "").trim();
    const canManageMembers = isLeaderboard || memberView !== null || canAccessMemberOrderTab(session, "all");
    const targetUserId = (canManageMembers && requestedUserId) ? requestedUserId : session.id;

    if (!await mayReadMemberData(session, targetUserId)) {
      return NextResponse.json({ error: "该成员数据已隐藏" }, { status: 403 });
    }
    if (isLeaderboard) {
      const config = await getAutoPickIntegrationConfigByUserId(targetUserId);
      const cookieStatus = await checkMaiyatianCookieStatus(config, testMaiyatianCookieConnection);
      if (cookieStatus !== "valid") {
        return NextResponse.json({ eligible: false, status: cookieStatus }, { headers: { "Cache-Control": "private, no-store" } });
      }
    }
    const canViewProductCosts = targetUserId === session.id || session.role === "SUPER_ADMIN";
    const customerHistoryOrderId = String(searchParams.get("customerHistoryOrderId") || "").trim();
    const customerHistoryScope = customerHistoryOrderId
      ? await resolveCustomerHistoryScope(targetUserId, customerHistoryOrderId, session.permissions)
      : null;
    if (customerHistoryOrderId && !customerHistoryScope) {
      return NextResponse.json({ error: "当前订单不存在或无权查看顾客历史" }, { status: 404 });
    }

    const shopFilter = String(searchParams.get("shop") || "").trim();
    let shopWhereFilter: Prisma.AutoPickOrderWhereInput | undefined = undefined;
    if (shopFilter === UNMATCHED_SHOP_FILTER) {
      shopWhereFilter = {
        AND: [
          { OR: [{ shopId: null }, { shopId: "" }] },
          { OR: [{ shopAddress: null }, { shopAddress: "" }] },
        ],
      };
    } else if (shopFilter && shopFilter !== "all") {
      const targetShop = await prisma.shop.findFirst({
        where: {
          userId: targetUserId,
          name: shopFilter,
        },
        select: { id: true },
      });
      const shopClauses: Prisma.AutoPickOrderWhereInput[] = [
        { rawPayload: { path: ["systemMeta", "resolvedShop", "name"], equals: shopFilter } },
      ];
      if (targetShop?.id) {
        shopClauses.unshift({ shopId: targetShop.id });
        shopClauses.push({ rawPayload: { path: ["systemMeta", "resolvedShop", "id"], equals: targetShop.id } });
      }
      shopWhereFilter = { OR: shopClauses };
    }

    const subscriptionWhere: Prisma.AutoPickOrderWhereInput | undefined = subscriptionScope === "pending"
      ? {
          AND: [
            {
              OR: [
                { rawPayload: { path: ["is_subscribe"], equals: true } },
                { rawPayload: { path: ["is_subscribe"], equals: 1 } },
                { rawPayload: { path: ["is_subscribe"], equals: "1" } },
                { rawPayload: { path: ["isSubscribe"], equals: true } },
                { rawPayload: { path: ["isSubscribe"], equals: 1 } },
                { rawPayload: { path: ["isSubscribe"], equals: "1" } },
              ],
            },
            {
              NOT: {
                OR: [
                  buildStatusWhere("已完成"),
                  buildStatusWhere("已取消"),
                  buildStatusWhere("已删除"),
                ].filter((item): item is Prisma.AutoPickOrderWhereInput => Boolean(item)),
              },
            },
          ],
        }
      : undefined;

    const baseWhereWithoutShop: Prisma.AutoPickOrderWhereInput = {
      userId: targetUserId,
      AND: [
        ...(customerHistoryScope ? [customerHistoryScope.where] : []),
        { NOT: buildStatusWhere("已删除")! },
      ],
      ...(requestedOrderIds.length > 0
        ? {
            OR: [
              { id: { in: requestedOrderIds } },
              { orderNo: { in: requestedOrderIds } },
            ],
          }
        : {}),
      ...(startDate || endDate ? {
        orderTime: {
          ...(startDate ? { gte: parseAsShanghaiTime(startDate) } : {}),
          ...(endDate ? { lte: parseAsShanghaiTime(`${endDate} 23:59:59.999`) } : {}),
        },
      } : {}),
      ...(query ? (
        /^\d{4}$/.test(query)
          ? {
              // 输入恰好 4 位纯数字时按手机尾号精准匹配，避免模糊命中长订单号或 sourceId
              OR: [
                { customerPhoneTail: query },
                { rawPayload: { path: ["customerMaskedPhone"], string_ends_with: query } },
                { rawPayload: { path: ["secret_phone"], string_ends_with: query } },
                { rawPayload: { path: ["userInfo", "secret_phone"], string_ends_with: query } },
                {
                  items: {
                    some: {
                      productNo: { equals: query, mode: "insensitive" as const },
                    },
                  },
                },
              ],
            }
          : {
              OR: [
                { orderNo: { contains: query, mode: "insensitive" as const } },
                { userAddress: { contains: query, mode: "insensitive" as const } },
                { platform: { contains: query, mode: "insensitive" as const } },
                { sourceId: { contains: query, mode: "insensitive" as const } },
                { customerRemark: { contains: query, mode: "insensitive" as const } },
                { customerPhoneTail: query },
                { rawPayload: { path: ["customerMaskedPhone"], string_contains: query } },
                { rawPayload: { path: ["secret_phone"], string_contains: query } },
                { rawPayload: { path: ["userInfo", "secret_phone"], string_contains: query } },
                {
                  items: {
                    some: {
                      OR: [
                        { productName: { contains: query, mode: "insensitive" as const } },
                        { productNo: { contains: query, mode: "insensitive" as const } },
                      ],
                    },
                  },
                },
              ],
            }
      ) : {}),
      ...(hasDelivery === true ? { delivery: { not: Prisma.AnyNull } } : {}),
      ...(hasDelivery === false ? { delivery: { equals: Prisma.DbNull } } : {}),
    };
    const baseWhere: Prisma.AutoPickOrderWhereInput = shopWhereFilter
      ? { AND: [baseWhereWithoutShop, shopWhereFilter, ...(subscriptionWhere ? [subscriptionWhere] : [])] }
      : subscriptionWhere
        ? { AND: [baseWhereWithoutShop, subscriptionWhere] }
        : baseWhereWithoutShop;

    const platformWhere: Prisma.AutoPickOrderWhereInput | undefined = platform
      ? platform === "线下交易" || platform.toLowerCase() === "other"
        ? { platform: { in: ["线下交易", "other"] } }
        : { platform }
      : undefined;

    const statusWhere = productCostStatusFilter ? undefined : buildStatusWhere(status);

    const whereConditions: Prisma.AutoPickOrderWhereInput[] = [baseWhere];
    if (platformWhere) whereConditions.push(platformWhere);
    if (statusWhere) whereConditions.push(statusWhere);
    let where: Prisma.AutoPickOrderWhereInput = whereConditions.length === 1 ? whereConditions[0] : { AND: whereConditions };

    // 统一使用业务函数 readMainSystemSelfDeliveryFlag(rawPayload, delivery) 界定刷单与真实订单：
    // 1. 避免 PostgreSQL JSONB NOT(NULL) 漏掉缺少 systemMeta.mainSystemSelfDelivery 路径的真实订单；
    // 2. 确保“曾点自配后改叫第三方骑手”的订单与卡片显示口径 100% 一致。
    if (mainSystemSelfDelivery !== null) {
      const candidates = await prisma.autoPickOrder.findMany({
        where,
        select: {
          id: true,
          rawPayload: true,
          delivery: true,
        },
      });
      const matchedIds = candidates
        .filter((candidate) => readMainSystemSelfDeliveryFlag(candidate.rawPayload, candidate.delivery) === mainSystemSelfDelivery)
        .map((candidate) => candidate.id);
      where = {
        AND: [
          where,
          { id: { in: matchedIds.length > 0 ? matchedIds : ["__impossible__"] } },
        ],
      };
    }

    const platformFilterConditions: Prisma.AutoPickOrderWhereInput[] = [baseWhere];
    if (statusWhere) platformFilterConditions.push(statusWhere);
    const platformFilterWhere: Prisma.AutoPickOrderWhereInput = platformFilterConditions.length === 1 ? platformFilterConditions[0] : { AND: platformFilterConditions };

    const statusFilterConditions: Prisma.AutoPickOrderWhereInput[] = [baseWhere];
    if (platformWhere) statusFilterConditions.push(platformWhere);
    const statusFilterWhere: Prisma.AutoPickOrderWhereInput = statusFilterConditions.length === 1 ? statusFilterConditions[0] : { AND: statusFilterConditions };

    const cancelledWhere = buildStatusWhere("已取消");
    const deletedWhere = buildStatusWhere("已删除");

    const shopOptionsConditions: Prisma.AutoPickOrderWhereInput[] = [
      baseWhereWithoutShop,
      ...(subscriptionWhere ? [subscriptionWhere] : []),
    ];
    if (platformWhere) shopOptionsConditions.push(platformWhere);
    if (statusWhere) shopOptionsConditions.push(statusWhere);
    const shopOptionsWhere: Prisma.AutoPickOrderWhereInput = shopOptionsConditions.length === 1 ? shopOptionsConditions[0] : { AND: shopOptionsConditions };

    const cancelledOrDeletedList: Prisma.AutoPickOrderWhereInput[] = [
      ...(cancelledWhere ? [cancelledWhere] : []),
      ...(deletedWhere ? [deletedWhere] : []),
    ];

    const cancelledQueryWhere: Prisma.AutoPickOrderWhereInput = cancelledWhere
      ? { AND: [where, cancelledWhere] }
      : { AND: [where, { id: "__impossible__" }] };

    const brushQueryWhere: Prisma.AutoPickOrderWhereInput = {
      AND: [
        where,
        { rawPayload: { path: ["systemMeta", "mainSystemSelfDelivery", "triggered"], equals: true } },
        ...(cancelledOrDeletedList.length > 0 ? [{ NOT: { OR: cancelledOrDeletedList } }] : []),
      ],
    };

    const [orders, total, platformRows, statusRows, userProfile, localShops, shopFilterRows, cancelledTotal, brushTotal, summaryOrders] = await Promise.all([
      prisma.autoPickOrder.findMany({
        where,
        select: {
          id: true,
          userId: true,
          sourceId: true,
          shopId: true,
          deliveryId: true,
          city: true,
          platform: true,
          dailyPlatformSequence: true,
          orderNo: true,
          orderTime: true,
          userAddress: true,
          shopAddress: true,
          longitude: true,
          latitude: true,
          status: true,
          deliveryDeadline: true,
          deliveryTimeRange: true,
          distanceKm: true,
          distanceIsLinear: true,
          actualPaid: true,
          expectedIncome: true,
          platformCommission: true,
          delivery: true,
          rawPayload: true,
          customerRemark: true,
          customerPhoneTail: true,
          lastSyncedAt: true,
          autoCompleteAt: true,
          queuedSelfDelivery: true,
          createdAt: true,
          updatedAt: true,
          items: {
            orderBy: { createdAt: "asc" },
          },
          autoCompleteJob: {
            select: {
              status: true,
              lastError: true,
              attempts: true,
              completedAt: true,
            },
          },
        },
        orderBy: subscriptionScope === "pending"
          ? [
              { deliveryDeadline: "asc" },
              { orderTime: "asc" },
            ]
          : [
              { orderTime: "desc" },
              { createdAt: "desc" },
            ],
        skip: productCostStatusFilter ? 0 : (page - 1) * pageSize,
        take: productCostStatusFilter ? 10000 : pageSize,
      }),
      prisma.autoPickOrder.count({ where }),
      liteMode
        ? Promise.resolve([])
        : prisma.autoPickOrder.findMany({
            where: platformFilterWhere,
            distinct: ["platform"],
            select: { platform: true },
            orderBy: { platform: "asc" },
          }),
      liteMode
        ? Promise.resolve([])
        : prisma.autoPickOrder.findMany({
            where: {
              ...statusFilterWhere,
              NOT: { status: null },
            },
            distinct: ["status"],
            select: { status: true },
            orderBy: { status: "asc" },
          }),
      prisma.user.findUnique({
        where: { id: targetUserId },
        select: {
          permissions: true,
          shippingAddresses: true,
        },
      }),
      prisma.shop.findMany({
        where: { userId: targetUserId },
        select: { id: true, name: true, address: true },
      }),
      liteMode
        ? Promise.resolve([])
        : prisma.autoPickOrder.findMany({
            where: shopOptionsWhere,
            select: {
              shopId: true,
              shopAddress: true,
              rawPayload: true,
            },
          }),
      !includeMetrics
        ? Promise.resolve(0)
        : prisma.autoPickOrder.count({
            where: cancelledQueryWhere,
          }),
      !includeMetrics
        ? Promise.resolve(0)
        : prisma.autoPickOrder.count({
            where: brushQueryWhere,
          }),
      !includeMetrics
        ? Promise.resolve([])
        : prisma.autoPickOrder.findMany({
            where,
            select: {
              platform: true,
              status: true,
              orderNo: true,
              orderTime: true,
              actualPaid: true,
              expectedIncome: true,
              platformCommission: true,
              delivery: true,
              rawPayload: true,
              shopId: true,
              shopAddress: true,
              items: {
                select: {
                  productName: true,
                  productNo: true,
                  platformSkuId: true,
                  quantity: true,
                  rawPayload: true,
                },
              },
            },
          }),
    ]);
    perf.lap("core-queries");

    const localShopById = new Map(localShops.map((shop) => [shop.id, shop]));
    const localShopByNameKey = new Map(localShops.map((shop) => [normalizeShopNameKey(shop.name), shop]));
    const resolveExistingLocalShop = (candidate: { id?: string | null; name?: string | null } | null | undefined) => {
      const id = String(candidate?.id || "").trim();
      if (id && localShopById.has(id)) {
        return localShopById.get(id) || null;
      }
      const nameKey = normalizeShopNameKey(candidate?.name);
      if (nameKey && localShopByNameKey.has(nameKey)) {
        return localShopByNameKey.get(nameKey) || null;
      }
      return null;
    };
    const resolveOrderLocalShop = (order: { shopId?: string | null; shopAddress?: string | null; rawPayload?: unknown }) => {
      const lockedResolvedShop = readResolvedAutoPickShop(order.rawPayload);
      const mappingDebug = resolveMappedShopDebug(
        order.shopId || null,
        readShopNameFromRawPayload(order.rawPayload) || null,
        readShopAddressFromRawPayload(order.rawPayload) || order.shopAddress || null,
        userProfile?.permissions
      );
      return resolveExistingLocalShop(lockedResolvedShop) || resolveExistingLocalShop({ name: mappingDebug.localShopName });
    };
    const shopFilterOptions = Array.from(
      new Map(
        shopFilterRows
          .map((order) => resolveOrderLocalShop(order))
          .filter((shop): shop is NonNullable<ReturnType<typeof resolveOrderLocalShop>> => Boolean(shop))
          .map((shop) => [shop.id, { value: shop.name, label: shop.name }] as const)
      ).values()
    ).sort((a, b) => a.label.localeCompare(b.label, "zh-Hans-CN"));

    const allOrdersForCost = [...orders, ...(summaryOrders || [])];
    const orderTimes = allOrdersForCost.map((o) => o.orderTime).filter(Boolean);
    let minDate: Date | null = null;
    let maxDate: Date | null = null;
    if (orderTimes.length > 0) {
      const times = orderTimes.map((t) => new Date(t).getTime());
      minDate = new Date(Math.min(...times));
      maxDate = new Date(Math.max(...times));
    }

    const orderNos = new Set(allOrdersForCost.map((o) => String(o.orderNo || "").trim()).filter(Boolean));
    const outboundRows: OutboundLookupRow[] = [];

    if (orderNos.size > 0) {
      const outboundWhere: Prisma.OutboundOrderWhereInput = {
        userId: targetUserId,
        ...(minDate && maxDate ? {
          date: {
            gte: new Date(minDate.getTime() - 24 * 60 * 60 * 1000),
            lte: new Date(maxDate.getTime() + 24 * 60 * 60 * 1000),
          }
        } : {}),
      };

      const fetchAllOutboundOrders = async (includeCostSnapshot: boolean) => {
        return prisma.outboundOrder.findMany({
          where: outboundWhere,
          select: {
            id: true,
            note: true,
            status: true,
            items: {
              select: {
                id: true,
                productId: true,
                shopProductId: true,
                quantity: true,
                ...(includeCostSnapshot ? { costSnapshot: true } : {}),
                shopProduct: {
                  select: {
                    productName: true,
                    productImage: true,
                  },
                },
                product: {
                  select: {
                    name: true,
                    image: true,
                  },
                },
              },
            },
          },
          orderBy: {
            createdAt: "desc",
          },
        });
      };

      let rawOutboundOrders = [];
      try {
        rawOutboundOrders = await fetchAllOutboundOrders(true);
      } catch (error) {
        if (!isPrismaMissingColumnError(error, "OutboundOrderItem.costSnapshot")) {
          throw error;
        }
        rawOutboundOrders = await fetchAllOutboundOrders(false);
      }

      const filtered = rawOutboundOrders.filter((outbound) => {
        const note = String(outbound.note || "");
        const match = note.match(/平台单号:\s*([^\s|]+)/);
        const orderNo = String(match?.[1] || "").trim();
        return orderNo && orderNos.has(orderNo);
      });

      outboundRows.push(...(filtered as OutboundLookupRow[]));
    }
    perf.lap("outbound-lookup");

    const userAddresses = userProfile && Array.isArray(userProfile.shippingAddresses)
      ? (userProfile.shippingAddresses as Array<Record<string, unknown>>).filter((address) => !isAddressDisabled(address))
      : [];
    const shopRateMap = new Map<string, number>();
    userAddresses.forEach((addr) => {
      const label = String(addr.label || "").trim();
      if (label && typeof addr.serviceFeeRate === "number") {
        shopRateMap.set(label, addr.serviceFeeRate);
      }
    });

    const outboundByOrderNo = new Map<string, {
      id: string;
      isFullyReturned: boolean;
      itemCount: number;
      productCost: number;
      refundAmount: number;
      extraExpense: number;
      returnedCost: number;
      returnDetails: Array<{
        id: string;
        createdAt: string;
        reason: string;
        refundAmount: number;
        extraExpense: number;
        returnedCost: number;
        items: Array<{
          outboundOrderItemId: string;
          quantity: number;
          name?: string | null;
        }>;
      }>;
      missingCostItemCount: number;
      firstMissingCostShopProductId: string | null;
      firstMissingCostPurchaseOrderId: string | null;
      firstMissingCostPurchaseOrderItemId: string | null;
      breakdown: Array<{
        name: string;
        quantity: number;
        unitCost: number;
        totalCost: number;
        hasBackfilled: boolean;
        shopProductId: string | null;
        productId: string | null;
        image?: string | null;
      }>;
    }>();
    const purchaseOrderItemIds = Array.from(new Set(
      outboundRows.flatMap((outbound) => outbound.items.flatMap((item) => {
        const snapshot = parseOutboundCostSnapshot(item.costSnapshot);
        return snapshot?.batches.map((batch) => String(batch.purchaseOrderItemId || "").trim()).filter(Boolean) || [];
      }))
    ));
    const purchaseOrderItems = purchaseOrderItemIds.length > 0
      ? await prisma.purchaseOrderItem.findMany({
          where: {
            id: { in: purchaseOrderItemIds },
          },
          select: {
            id: true,
            purchaseOrderId: true,
            costPrice: true,
          },
        })
      : [];
    const purchaseOrderIdByItemId = new Map(
      purchaseOrderItems.map((item) => [item.id, item.purchaseOrderId] as const)
    );
    const purchaseCostPriceByItemId = new Map(
      purchaseOrderItems.map((item) => [item.id, item.costPrice] as const)
    );

    // 查询所有相关出库商品的可用采购批次列表，供后续回填补录参考
    const allOutboundProductIds = Array.from(new Set(
      outboundRows.flatMap((outbound) => outbound.items.map((item) => String(item.productId || "").trim()).filter(Boolean))
    ));
    const allOutboundShopProductIds = Array.from(new Set(
      outboundRows.flatMap((outbound) => outbound.items.map((item) => String(item.shopProductId || "").trim()).filter(Boolean))
    ));

    const availablePurchaseItems = (allOutboundProductIds.length > 0 || allOutboundShopProductIds.length > 0)
      ? await prisma.purchaseOrderItem.findMany({
          where: {
            purchaseOrder: {
              userId: targetUserId,
              status: "Received",
            },
            remainingQuantity: { gt: 0 },
            OR: [
              ...(allOutboundProductIds.length > 0 ? [{ productId: { in: allOutboundProductIds } }] : []),
              ...(allOutboundShopProductIds.length > 0 ? [{ shopProductId: { in: allOutboundShopProductIds } }] : []),
            ],
          },
          select: {
            id: true,
            purchaseOrderId: true,
            productId: true,
            shopProductId: true,
            quantity: true,
            remainingQuantity: true,
            costPrice: true,
            purchaseOrder: {
              select: {
                date: true,
                shippingFees: true,
                extraFees: true,
              },
            },
          },
          orderBy: {
            purchaseOrder: {
              date: "asc",
            },
          },
        })
      : [];

    const availableBatchesByProduct = new Map<string, Array<{
      purchaseOrderItemId: string;
      purchaseOrderId: string | null;
      quantity: number;
      remainingQuantity: number;
      costPrice: number;
      date: string | null;
      feeLabel?: string;
    }>>();

    const availableBatchesByShopProduct = new Map<string, Array<{
      purchaseOrderItemId: string;
      purchaseOrderId: string | null;
      quantity: number;
      remainingQuantity: number;
      costPrice: number;
      date: string | null;
      feeLabel?: string;
    }>>();

    availablePurchaseItems.forEach((poi) => {
      const item = {
        purchaseOrderItemId: poi.id,
        purchaseOrderId: poi.purchaseOrderId,
        quantity: poi.quantity,
        remainingQuantity: poi.remainingQuantity || 0,
        costPrice: poi.costPrice,
        date: poi.purchaseOrder?.date ? poi.purchaseOrder.date.toISOString() : null,
        feeLabel: getPurchaseFeeLabel(poi.purchaseOrderId, poi.purchaseOrder),
      };

      if (poi.shopProductId) {
        const list = availableBatchesByShopProduct.get(poi.shopProductId) || [];
        list.push(item);
        availableBatchesByShopProduct.set(poi.shopProductId, list);
      }
      if (poi.productId) {
        const list = availableBatchesByProduct.get(poi.productId) || [];
        list.push(item);
        availableBatchesByProduct.set(poi.productId, list);
      }
    });

    for (const outbound of outboundRows) {
      const note = String(outbound.note || "");
      const match = note.match(/平台单号:\s*([^\s|]+)/);
      const orderNo = String(match?.[1] || "").trim();
      if (!orderNo) continue;

      const isCurrentReturned = outbound.status === "Returned" || outbound.status === "PartialReturned";
      const returnMeta = parseOutboundReturnMeta(outbound.note);
      const customerReturns = filterCustomerReturns(returnMeta.returns);
      const isPureRematchRollback = isCurrentReturned && (
        note.includes("订单商品重匹配自动回滚旧出库") ||
        note.includes("自动回滚旧出库") ||
        note.includes("自动重建出库单") ||
        (returnMeta.returns.length > 0 && customerReturns.length === 0)
      );

      // 改匹配或数量重匹配导致的系统自动出库回滚属于历史废弃出库单，严禁作为订单出库单展示或污染退货状态
      if (isPureRematchRollback) continue;

      const existing = outboundByOrderNo.get(orderNo);
      const shouldSet = !existing || (!isCurrentReturned && existing.productCost === 0);
      if (shouldSet) {
        const returnTotals = getOutboundReturnTotals(customerReturns);
        const returnedQuantityMap = getOutboundReturnedQuantityMap(customerReturns);
        const returnDetails = customerReturns.map((entry) => ({
          id: entry.id,
          createdAt: entry.createdAt,
          reason: entry.reason,
          refundAmount: Math.round(Number(entry.refundAmount || 0) * 100),
          extraExpense: Math.round(Number(entry.extraExpense || 0) * 100),
          returnedCost: Math.round(Number(entry.returnedCost || 0) * 100),
          items: (entry.items || []).map((item) => ({
            outboundOrderItemId: item.outboundOrderItemId,
            quantity: item.quantity,
            name: item.name || null,
          })),
        }));
        let missingCostItemCount = 0;
        let firstMissingCostShopProductId: string | null = null;
        let firstMissingCostPurchaseOrderId: string | null = null;
        let firstMissingCostPurchaseOrderItemId: string | null = null;
        const rawBreakdown = outbound.items.map((item) => {
          const snapshot = parseOutboundCostSnapshot(item.costSnapshot);
          const quantity = Math.max(0, Number(item.quantity || 0));
          const purchaseBatchCost = resolvePurchaseBatchSnapshotCost(snapshot, quantity);
          const unitCost = purchaseBatchCost?.averageUnitCost || 0;
          const totalCost = purchaseBatchCost?.totalCost || 0;
          const shopProductId = String(item.shopProductId || "").trim() || null;
          const productId = String(item.productId || "").trim() || null;
          const rawImage = item.shopProduct?.productImage || item.product?.image || null;
          const image = rawImage ? storage.resolveUrl(rawImage) : null;

          const batches = (snapshot?.batches || []).map((batch) => {
            const purchaseOrderItemId = batch.purchaseOrderItemId;
            const purchaseOrderId = purchaseOrderIdByItemId.get(purchaseOrderItemId) || null;
            return {
              ...batch,
              purchaseOrderId,
              purchaseCostPrice: purchaseCostPriceByItemId.get(purchaseOrderItemId),
            };
          });

          const availableBatches = (shopProductId ? availableBatchesByShopProduct.get(shopProductId) : null)
            || (productId ? availableBatchesByProduct.get(productId) : null)
            || [];

          const isMissing = purchaseBatchCost === null;
          if (isMissing) {
            missingCostItemCount += 1;
            if (!firstMissingCostShopProductId) {
              firstMissingCostShopProductId = shopProductId;
            }
            if (!firstMissingCostPurchaseOrderItemId) {
              const purchaseOrderItemId = String(
                snapshot?.batches.find((batch) => String(batch.purchaseOrderItemId || "").trim())?.purchaseOrderItemId || ""
              ).trim();
              if (purchaseOrderItemId) {
                firstMissingCostPurchaseOrderItemId = purchaseOrderItemId;
                firstMissingCostPurchaseOrderId = purchaseOrderIdByItemId.get(purchaseOrderItemId) || null;
              }
            }
          }
          return {
            outboundOrderItemId: item.id,
            name: String(item.shopProduct?.productName || item.product?.name || "未命名商品").trim() || "未命名商品",
            quantity: Math.max(0, quantity - (returnedQuantityMap.get(item.id) || 0)),
            unitCost: roundCurrency(unitCost),
            totalCost: roundCurrency(totalCost),
            shopProductId,
            productId,
            batches,
            availableBatches,
            hasBackfilled: purchaseBatchCost !== null,
            image,
          };
        });
        const productCost = outbound.items.reduce((sum, item) => {
          const snapshot = parseOutboundCostSnapshot(item.costSnapshot);
          const quantity = Math.max(0, Number(item.quantity || 0));
          const purchaseBatchCost = resolvePurchaseBatchSnapshotCost(snapshot, quantity);
          return sum + Math.round((purchaseBatchCost?.totalCost || 0) * 100);
        }, 0);
        const rawBreakdownTotal = roundCurrency(
          rawBreakdown.reduce((sum, item) => sum + (Number(item.totalCost || 0) || 0), 0)
        );
        const shouldScaleBreakdown = rawBreakdownTotal > 0
          && Math.abs(productCost - rawBreakdownTotal * 100) < 0.01;
        const breakdown = shouldScaleBreakdown
          ? rawBreakdown.map((item) => {
              const scaledUnitCost = roundCurrency(item.unitCost * 100);
              return {
                ...item,
                unitCost: scaledUnitCost,
                totalCost: scaledUnitCost * item.quantity,
              };
            })
          : rawBreakdown.map((item) => ({
              ...item,
              totalCost: item.unitCost * item.quantity,
            }));
        const existingOutboundMeta = outboundByOrderNo.get(orderNo);
        if (existingOutboundMeta && existingOutboundMeta.itemCount > 0 && outbound.items.length === 0) {
          continue;
        }
        outboundByOrderNo.set(orderNo, {
          id: outbound.id,
          isFullyReturned: outbound.status === "Returned",
          itemCount: outbound.items.length,
          productCost: Math.max(0, productCost - Math.round(returnTotals.returnedCost * 100)),
          refundAmount: Math.round(returnTotals.refundAmount * 100),
          extraExpense: Math.round(returnTotals.extraExpense * 100),
          returnedCost: Math.round(returnTotals.returnedCost * 100),
          returnDetails,
          missingCostItemCount,
          firstMissingCostShopProductId,
          firstMissingCostPurchaseOrderId,
          firstMissingCostPurchaseOrderItemId,
          breakdown,
        });
      }
    }

    const permissionsObj = userProfile?.permissions && typeof userProfile.permissions === "object" && !Array.isArray(userProfile.permissions)
      ? userProfile.permissions as Record<string, unknown>
      : {};
    const integrationConfig = normalizeAutoPickIntegrationConfig(permissionsObj.autoPickIntegration);

    const resolveProductCostStatusForOrder = (order: {
      platform: string | null;
      status: string | null;
      actualPaid: number;
      expectedIncome: number | null;
      delivery: unknown;
      rawPayload: unknown;
      orderNo: string;
      items: Array<{ productName?: string | null; productNo?: string | null; rawPayload?: unknown }>;
    }) => {
      const outboundMeta = outboundByOrderNo.get(order.orderNo) || null;
      const deliveryFee = readDeliveryFee(order.delivery);
      const hasOutbound = Boolean(outboundMeta);
      const cancelledDeliveryLoss = (isAutoPickOrderCancelledStatus(order.status) || isAutoPickOrderDeletedStatus(order.status))
        && hasRealizedCancelledDeliveryCost({
          deliveryFee,
          completedAt: (order as Record<string, unknown>).completedAt,
          platform: order.platform,
          delivery: order.delivery,
          rawPayload: order.rawPayload,
        });
      const manualDeliveryLoss = isOfflineManualDeliveryLossOrder({
        platform: order.platform,
        actualPaid: order.actualPaid,
        expectedIncome: order.expectedIncome,
        deliveryFee,
      }) && !hasAutoPickFulfillmentItems(order.items);
      const hasOrderFulfillment = hasAutoPickFulfillmentItems(order.items);
      const isOutboundEmpty = Boolean(outboundMeta && (outboundMeta.itemCount === 0 || (outboundMeta.breakdown?.length || 0) === 0));
      const effectiveHasOutbound = hasOutbound
        && (!hasOrderFulfillment || !isOutboundEmpty);
      if (cancelledDeliveryLoss || manualDeliveryLoss || !hasOrderFulfillment || outboundMeta?.isFullyReturned === true) {
        return "ready";
      }
      if (!effectiveHasOutbound) {
        return "pending-outbound";
      }
      return (outboundMeta?.missingCostItemCount || 0) > 0 ? "pending-backfill" : "ready";
    };

    const metricOrders = productCostStatusFilter
      ? orders.filter((order) => resolveProductCostStatusForOrder(order) === productCostStatusFilter)
      : summaryOrders;
    const responseTotal = productCostStatusFilter ? metricOrders.length : total;
    const responseOrders = (productCostStatusFilter
      ? metricOrders.slice((page - 1) * pageSize, page * pageSize)
      : orders) as typeof orders;

    const allOrderNos = Array.from(new Set([...metricOrders.map((o) => o.orderNo), ...responseOrders.map((o) => o.orderNo)])).filter(Boolean);
    const customBrushOrders = allOrderNos.length > 0
      ? await prisma.brushOrder.findMany({
          where: { userId: targetUserId, platformOrderId: { in: allOrderNos } },
          select: { platformOrderId: true, commission: true },
        })
      : [];
    const customBrushCommissionMap = new Map<string, number>(
      customBrushOrders
        .filter((b): b is { platformOrderId: string; commission: number } => Boolean(b.platformOrderId))
        .map((b) => [b.platformOrderId, b.commission])
    );

    const summary = !includeMetrics
      ? null
      : metricOrders.reduce((acc, order) => {
          const manualAmountOverride = readManualAmountOverride(order.rawPayload);
          const isOffline = order.platform === "线下交易" || String(order.platform || "").toLowerCase() === "other";
          let actualPaid = order.actualPaid;
          let expectedIncome = manualAmountOverride && Number.isFinite(Number(manualAmountOverride.expectedIncome))
            ? Number(manualAmountOverride.expectedIncome)
            : (typeof order.expectedIncome === "number"
              ? order.expectedIncome
              : readExpectedIncomeFromRawPayload(order.rawPayload));
          if (isOffline) {
            if ((!Number.isFinite(actualPaid) || actualPaid <= 0) && Number.isFinite(Number(expectedIncome)) && Number(expectedIncome) > 0) {
              actualPaid = Math.round(Number(expectedIncome));
            } else if ((!Number.isFinite(Number(expectedIncome)) || Number(expectedIncome) <= 0) && Number.isFinite(actualPaid) && actualPaid > 0) {
              expectedIncome = actualPaid;
            }
          }
          const metrics = resolveIncomeMetrics(
            order.platform,
            expectedIncome,
            actualPaid,
            manualAmountOverride && Number.isFinite(Number(manualAmountOverride.platformCommission))
              ? Number(manualAmountOverride.platformCommission)
              : manualAmountOverride?.onlyExpectedIncome
                ? 0
                : manualAmountOverride
              ? Math.round(Number(expectedIncome || 0) - Number(actualPaid || 0))
              : order.platformCommission,
            { preferExplicitExpectedIncome: Boolean(manualAmountOverride) }
          );
          const rawCancelled = isAutoPickOrderCancelledStatus(order.status);
          const deleted = isAutoPickOrderDeletedStatus(order.status);
          const platform = normalizeOrderPlatformForSummary(order.platform);
          const deliveryFee = readDeliveryFee(order.delivery, order.rawPayload);
          const outboundMeta = outboundByOrderNo.get(order.orderNo) || null;
          const refundAmount = readRefundAmountFromRawPayload(order.rawPayload, actualPaid, outboundMeta);
          const fullyRefunded = isFullyRefundedOrder(actualPaid, refundAmount) || outboundMeta?.isFullyReturned === true;
          const cancelled = rawCancelled || fullyRefunded;
          const retainedRefundIncome = deleted ? 0 : resolveOfflineReturnRetainedIncome({
            platform: order.platform, actualPaid, refundAmount, fullyReturned: outboundMeta?.isFullyReturned === true,
          });
          const lockedResolvedShop = readResolvedAutoPickShop(order.rawPayload);
          const mappingDebug = resolveMappedShopDebug(
            order.shopId,
            readShopNameFromRawPayload(order.rawPayload) || null,
            readShopAddressFromRawPayload(order.rawPayload) || order.shopAddress || null,
            userProfile?.permissions
          );
          const existingLockedShop = resolveExistingLocalShop(lockedResolvedShop);
          const existingMappedShop = resolveExistingLocalShop({ name: mappingDebug.localShopName });
          const matchedShopId = existingLockedShop?.id || existingMappedShop?.id || null;
          const matchedShopName = String(existingLockedShop?.name || existingMappedShop?.name || "").trim();
          const shopProfitKey = matchedShopId || matchedShopName || "未匹配店铺";
          const shopProfitName = matchedShopName || "未匹配店铺";
          const ensureShopProfit = () => {
            if (!acc.shopProfit[shopProfitKey]) {
              acc.shopProfit[shopProfitKey] = {
                id: matchedShopId || null,
                name: shopProfitName,
                amount: 0,
                receivedAmount: 0,
                realReceivedAmount: 0,
                brushReceivedAmount: 0,
                brushPaidAmount: 0,
                realOrderCount: 0,
                brushOrderCount: 0,
                count: 0,
                deliveryFee: 0,
                productCost: 0,
                platformCommission: 0,
                platformProfit: {} as Record<string, number>,
                platformCount: {} as Record<string, number>,
                platformBrushCount: {} as Record<string, number>,
              };
            }
            return acc.shopProfit[shopProfitKey];
          };
          if ((cancelled || deleted) && (retainedRefundIncome > 0 || hasRealizedCancelledDeliveryCost({
            deliveryFee,
            completedAt: (order as Record<string, unknown>).completedAt,
            platform: order.platform,
            delivery: order.delivery,
            rawPayload: order.rawPayload,
          }))) {
            acc.totalDeliveryFee += deliveryFee;
            acc.platformDelivery[platform] = (acc.platformDelivery[platform] || 0) + deliveryFee;
            acc.pureProfit -= deliveryFee;
            if (!acc.platformProfit[platform]) {
              acc.platformProfit[platform] = { amount: 0, count: 0 };
            }
            acc.platformProfit[platform].amount -= deliveryFee;
            const shopProfit = ensureShopProfit();
            shopProfit.amount -= deliveryFee;
            shopProfit.deliveryFee += deliveryFee;
            shopProfit.platformProfit[platform] = (shopProfit.platformProfit[platform] || 0) - deliveryFee;
          }
          if (cancelled || deleted) {
            if (retainedRefundIncome > 0) {
              const shopProfit = ensureShopProfit();
              const retainedAfterReturn = retainedRefundIncome - (outboundMeta?.extraExpense || 0);
              acc.pureProfit += retainedAfterReturn;
              acc.receivedAmount += retainedRefundIncome;
              acc.realReceivedAmount += retainedRefundIncome;
              shopProfit.amount += retainedAfterReturn;
              shopProfit.receivedAmount += retainedRefundIncome;
              shopProfit.realReceivedAmount += retainedRefundIncome;
              acc.platformProfit[platform] ??= { amount: 0, count: 0 };
              acc.platformProfit[platform].amount += retainedAfterReturn;
              shopProfit.platformProfit[platform] = (shopProfit.platformProfit[platform] || 0) + retainedAfterReturn;
              acc.platformReceived[platform] ??= { amount: 0, count: 0 };
              acc.platformReceived[platform].amount += retainedRefundIncome;
            }
            const cancelledCommissionLoss = resolveCancelledJDDeliveredCommissionLoss({
              platform,
              delivery: order.delivery,
              rawPayload: order.rawPayload,
              completedAt: (order as Record<string, unknown>).completedAt,
              platformCommission: metrics.platformCommission,
              actualPaid,
              expectedIncome: metrics.expectedIncome,
            });
            if (cancelledCommissionLoss > 0) {
              acc.pureProfit -= cancelledCommissionLoss;
              if (!acc.platformProfit[platform]) {
                acc.platformProfit[platform] = { amount: 0, count: 0 };
              }
              acc.platformProfit[platform].amount -= cancelledCommissionLoss;
              acc.platformCommission += cancelledCommissionLoss;
              const shopProfit = ensureShopProfit();
              shopProfit.amount -= cancelledCommissionLoss;
              shopProfit.platformProfit[platform] = (shopProfit.platformProfit[platform] || 0) - cancelledCommissionLoss;
              shopProfit.platformCommission += cancelledCommissionLoss;
            }

            const cancelledExtraExpenses = readOrderExtraExpensesFromRawPayload(order.rawPayload);
            const cancelledTotalExtraExpense = calculateOrderTotalExtraExpense(cancelledExtraExpenses);
            if (cancelledTotalExtraExpense > 0 || (retainedRefundIncome > 0 && cancelledTotalExtraExpense < 0)) {
              acc.pureProfit -= cancelledTotalExtraExpense;
              if (!acc.platformProfit[platform]) {
                acc.platformProfit[platform] = { amount: 0, count: 0 };
              }
              acc.platformProfit[platform].amount -= cancelledTotalExtraExpense;
              const shopProfit = ensureShopProfit();
              shopProfit.amount -= cancelledTotalExtraExpense;
              shopProfit.platformProfit[platform] = (shopProfit.platformProfit[platform] || 0) - cancelledTotalExtraExpense;
            }
          }
          if (!cancelled && !deleted) {
            const isBrush = readMainSystemSelfDeliveryFlag(order.rawPayload, order.delivery);
            const adjustedMetrics = resolveRefundAdjustedIncomeMetrics({
              platform: order.platform,
              expectedIncome: metrics.expectedIncome,
              platformCommission: metrics.platformCommission,
              actualPaid,
              refundAmount,
            });
            const expected = Math.max(0, Number(adjustedMetrics.expectedIncome || 0));
            acc.receivedAmount += expected;
            const shopProfitForReceived = ensureShopProfit();
            shopProfitForReceived.receivedAmount = (shopProfitForReceived.receivedAmount || 0) + expected;
            if (isBrush) {
              acc.brushReceivedAmount += expected;
              acc.brushPaidAmount += Number(actualPaid || 0);
              shopProfitForReceived.brushReceivedAmount = (shopProfitForReceived.brushReceivedAmount || 0) + expected;
              shopProfitForReceived.brushPaidAmount = (shopProfitForReceived.brushPaidAmount || 0) + Number(actualPaid || 0);
              if (!fullyRefunded) {
                shopProfitForReceived.brushOrderCount = (shopProfitForReceived.brushOrderCount || 0) + 1;
              }
            } else {
              acc.realReceivedAmount += expected;
              acc.realPaidAmount += Number(actualPaid || 0);
              if (!fullyRefunded) {
                acc.validOrderCount += 1;
              }
              shopProfitForReceived.realReceivedAmount = (shopProfitForReceived.realReceivedAmount || 0) + expected;
              if (!fullyRefunded) {
                shopProfitForReceived.realOrderCount = (shopProfitForReceived.realOrderCount || 0) + 1;
              }
            }
            acc.platformCommission += adjustedMetrics.platformCommission;

            if (!acc.platformReceived[platform]) {
              acc.platformReceived[platform] = { amount: 0, count: 0 };
            }
            acc.platformReceived[platform].amount += expected;
            if (!isBrush) {
              acc.platformReceived[platform].count += 1;
            }

            acc.totalDeliveryFee += deliveryFee;
            if (deliveryFee > 0) {
              acc.platformDelivery[platform] = (acc.platformDelivery[platform] || 0) + deliveryFee;
            }

            // 计算该 order 的 pureProfit
            const hiddenDeletedOfflineIncome = deleted && isOffline;
            const safeExpectedIncome = hiddenDeletedOfflineIncome
              ? null
              : (typeof adjustedMetrics.expectedIncome === "number" ? adjustedMetrics.expectedIncome : null);
            const serviceFeeRate = isOffline
              ? 0
              : (shopRateMap.get(matchedShopName) ?? 0.06);
            const productCost = outboundMeta?.productCost || 0;
            const returnExtraExpense = outboundMeta?.extraExpense || 0;
            const missingCostItemCount = outboundMeta?.missingCostItemCount || 0;
            const hasOutbound = Boolean(outboundMeta);
            const hasFulfillmentItems = hasAutoPickFulfillmentItems(order.items);
            const isManualDeliveryLoss = isOfflineManualDeliveryLossOrder({
              platform: order.platform,
              actualPaid,
              expectedIncome: adjustedMetrics.expectedIncome,
              deliveryFee,
            }) && !hasFulfillmentItems;
            const productCostStatus = isManualDeliveryLoss || !hasFulfillmentItems
              ? "ready" as const
              : !hasOutbound
              ? "pending-outbound" as const
              : missingCostItemCount > 0
                ? "pending-backfill" as const
                : "ready" as const;
            const orderSystemMeta = readAutoPickSystemMeta(order.rawPayload);
            const manualBrushCommission = typeof orderSystemMeta?.manualBrushCommission === "number" && orderSystemMeta.manualBrushCommission >= 0
              ? Number(orderSystemMeta.manualBrushCommission)
              : undefined;
            const customCommission = manualBrushCommission ?? (order.orderNo ? customBrushCommissionMap.get(order.orderNo) : undefined);
            const orderBrushCommissionYuan = typeof customCommission === "number" && customCommission >= 0
              ? customCommission
              : resolveShopBrushCommission(integrationConfig, {
                  maiyatianShopId: readShopIdFromRawPayload(order.rawPayload),
                  shopName: readShopNameFromRawPayload(order.rawPayload) || order.shopId,
                  shopAddress: readShopAddressFromRawPayload(order.rawPayload) || order.shopAddress,
                  localShopName: matchedShopName || null,
                  rawPayload: order.rawPayload,
                });
            const orderBrushCommission = Math.round(orderBrushCommissionYuan * 100);
            const extraExpenses = readOrderExtraExpensesFromRawPayload(order.rawPayload);
            const totalExtraExpense = calculateOrderTotalExtraExpense(extraExpenses);
            const orderPureProfit = hiddenDeletedOfflineIncome
              ? null
              : isManualDeliveryLoss
              ? -deliveryFee - totalExtraExpense
              : isBrush
              ? -Number(adjustedMetrics.platformCommission || 0) - deliveryFee - orderBrushCommission - returnExtraExpense - totalExtraExpense
              : (productCostStatus === "ready"
                ? Math.round(Number(safeExpectedIncome || 0) * (1 - serviceFeeRate)) - deliveryFee - productCost - returnExtraExpense - totalExtraExpense
                : null);

            const profitValue = typeof orderPureProfit === "number" && Number.isFinite(orderPureProfit) ? orderPureProfit : 0;
            acc.pureProfit += profitValue;
            if (!acc.platformProfit[platform]) {
              acc.platformProfit[platform] = { amount: 0, count: 0 };
            }
            acc.platformProfit[platform].amount += profitValue;
            if (!isBrush) {
              acc.platformProfit[platform].count += 1;
            }
            const shopProfit = ensureShopProfit();
            shopProfit.amount += profitValue;
            if (!isBrush) {
              shopProfit.count += 1;
            }
            shopProfit.deliveryFee += deliveryFee;
            shopProfit.productCost += productCost;
            shopProfit.platformCommission += adjustedMetrics.platformCommission;
            shopProfit.platformProfit[platform] = (shopProfit.platformProfit[platform] || 0) + profitValue;
            if (!isBrush) {
              shopProfit.platformCount[platform] = (shopProfit.platformCount[platform] || 0) + 1;
            } else {
              shopProfit.platformBrushCount[platform] = (shopProfit.platformBrushCount[platform] || 0) + 1;
            }
          }
          acc.itemCount += order.items.reduce((sum: number, item) => sum + item.quantity, 0);
          return acc;
        }, {
          receivedAmount: 0,
          realReceivedAmount: 0,
          brushReceivedAmount: 0,
          realPaidAmount: 0,
          brushPaidAmount: 0,
          platformCommission: 0,
          validOrderCount: 0,
          itemCount: 0,
          totalDeliveryFee: 0,
          platformReceived: {} as Record<string, { amount: number; count: number }>,
          platformDelivery: {} as Record<string, number>,
          pureProfit: 0,
          platformProfit: {} as Record<string, { amount: number; count: number }>,
          shopProfit: {} as Record<string, {
            id: string | null;
            name: string;
            amount: number;
            receivedAmount: number;
            realReceivedAmount: number;
            brushReceivedAmount: number;
            brushPaidAmount: number;
            realOrderCount: number;
            brushOrderCount: number;
            count: number;
            deliveryFee: number;
            productCost: number;
            platformCommission: number;
            platformProfit: Record<string, number>;
            platformCount: Record<string, number>;
            platformBrushCount: Record<string, number>;
          }>,
        });

    // Reuse the exact dashboard summary above (stored in cents), including refunds,
    // cancelled delivery losses, brush commissions and missing-cost exclusions.
    if (isLeaderboard) {
      if (!summary) throw new Error("Leaderboard order summary is unavailable");
      return NextResponse.json({ eligible: true, pureProfit: summary.pureProfit / 100 }, {
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const truePlatformCounts: Record<string, number> = {};
    const brushPlatformCounts: Record<string, number> = {};
    const cancelledPlatformCounts: Record<string, number> = {};

    if (includeMetrics) {
      for (const order of metricOrders) {
        if (isAutoPickOrderDeletedStatus(order.status)) continue;
        const platform = normalizeOrderPlatformForSummary(order.platform);
        const outboundMeta = outboundByOrderNo.get(order.orderNo) || null;
        const refundAmount = readRefundAmountFromRawPayload(order.rawPayload, order.actualPaid, outboundMeta);
        const cancelled = isAutoPickOrderCancelledStatus(order.status)
          || isFullyRefundedOrder(order.actualPaid, refundAmount)
          || outboundMeta?.isFullyReturned === true;
        if (cancelled) {
          cancelledPlatformCounts[platform] = (cancelledPlatformCounts[platform] || 0) + 1;
        } else {
          const isBrush = readMainSystemSelfDeliveryFlag(order.rawPayload, order.delivery);
          if (isBrush) {
            brushPlatformCounts[platform] = (brushPlatformCounts[platform] || 0) + 1;
          } else {
            truePlatformCounts[platform] = (truePlatformCounts[platform] || 0) + 1;
          }
        }
      }
    }

    const calculatedCancelledCount = Object.values(cancelledPlatformCounts).reduce((sum, count) => sum + count, 0);
    const calculatedBrushCount = Object.values(brushPlatformCounts).reduce((sum, count) => sum + count, 0);
    const calculatedTrueOrderCount = Object.values(truePlatformCounts).reduce((sum, count) => sum + count, 0);

    const overview = !includeMetrics
      ? null
      : {
          totalCount: responseTotal,
          cancelledCount: calculatedCancelledCount,
          brushCount: calculatedBrushCount,
          trueOrderCount: calculatedTrueOrderCount,
          platformBreakdown: {
            truePlatformCounts,
            brushPlatformCounts,
            cancelledPlatformCounts,
          },
        };
    // 已禁用异步后台静默回填平台 SKU，以商品库配置为唯一权威准则，防止历史订单的手动记录反向覆盖用户填写的真实商品 ID


    const platformProductIds = Array.from(new Set(
      responseOrders.flatMap((order) => order.items.map((item) =>
        readAutoPickPlatformProductIdForMatch(order.platform, item.rawPayload, item.platformSkuId)
      )).filter(Boolean)
    ));

    const manualMatchedProductIds = Array.from(new Set(
      responseOrders.flatMap((order) => order.items.flatMap((item) => {
        const manual = readManualMatchedProduct(item.rawPayload);
        if (!manual) return [];
        const ids = [manual.id, manual.shopProductId, manual.productId].filter(Boolean) as string[];
        if (Array.isArray(manual.bundleItems)) {
          for (const b of manual.bundleItems) {
            if (b.id) ids.push(b.id);
            if (b.shopProductId) ids.push(b.shopProductId);
          }
        }
        if (Array.isArray(manual.compositeItems)) {
          for (const product of manual.compositeItems) {
            if (product.id) ids.push(product.id);
            if (product.shopProductId) ids.push(product.shopProductId);
            if (product.productId) ids.push(product.productId);
          }
        }
        return ids.flatMap((id) => id.split(/[+＋]/)).map((s) => s.trim()).filter(Boolean);
      }))
    ));
    const outboundMatchedShopProductIds = Array.from(new Set(
      responseOrders.flatMap((order) => (
        outboundByOrderNo.get(order.orderNo)?.breakdown
          .map((item) => String(item.shopProductId || "").trim())
          .filter(Boolean) || []
      ))
    ));

    let shopProducts = (platformProductIds.length > 0 || manualMatchedProductIds.length > 0 || outboundMatchedShopProductIds.length > 0)
      ? await prisma.shopProduct.findMany({
            where: {
              shop: { userId: targetUserId },
              OR: [
                ...(platformProductIds.length > 0 ? [
                  { jdSkuId: { in: platformProductIds } },
                  { meituanSkuId: { in: platformProductIds } },
                  { taobaoSkuId: { in: platformProductIds } },
                  { doudianSkuId: { in: platformProductIds } },
                  ...platformProductIds.map((candidate) => ({
                    OR: [
                      { meituanSkuId: { contains: candidate } },
                      { jdSkuId: { contains: candidate } },
                    ],
                  })),
                  { product: { jdSkuMappings: { some: { jdSkuId: { in: platformProductIds } } } } },
                ] : []),
                ...(manualMatchedProductIds.length > 0 ? [
                  { id: { in: manualMatchedProductIds } },
                  { productId: { in: manualMatchedProductIds } },
                ] : []),
                ...(outboundMatchedShopProductIds.length > 0 ? [
                  { id: { in: outboundMatchedShopProductIds } },
                ] : []),
              ],
            },
            select: {
              id: true,
              deletedAt: true,
              sku: true,
              jdSkuId: true,
              meituanSkuId: true,
              taobaoSkuId: true,
              doudianSkuId: true,
              productId: true,
              sourceProductId: true,
              productName: true,
              stock: true,
              productImage: true,
              isBundle: true,
              bundleItems: true,
              product: {
                select: {
                  image: true,
                  isBundle: true,
                  bundleItems: true,
                },
              },
              shop: {
                select: {
                  id: true,
                  name: true,
                },
              },
            },
          })
      : [];

    // 自动补查组合商品的子配件到 shopProducts，确保计算成本时能精准匹配到各配件
    if (shopProducts.length > 0) {
      const missingSubItemIds = new Set<string>();
      for (const sp of shopProducts) {
        const rawBundle = sp.bundleItems || sp.product?.bundleItems;
        if (Array.isArray(rawBundle)) {
          for (const b of rawBundle as any[]) {
            const id = String(b.shopProductId || b.id || b.productId || "").trim();
            if (id && !shopProducts.some((p) => p.id === id || p.productId === id || p.sourceProductId === id)) {
              missingSubItemIds.add(id);
            }
          }
        }
      }
      if (missingSubItemIds.size > 0) {
        const subShopProducts = await prisma.shopProduct.findMany({
          where: {
            shop: { userId: targetUserId },
            OR: [
              { id: { in: Array.from(missingSubItemIds) } },
              { productId: { in: Array.from(missingSubItemIds) } },
              { sourceProductId: { in: Array.from(missingSubItemIds) } },
            ],
          },
          select: {
            id: true,
            deletedAt: true,
            sku: true,
            jdSkuId: true,
            meituanSkuId: true,
            taobaoSkuId: true,
            doudianSkuId: true,
            productId: true,
            sourceProductId: true,
            productName: true,
            stock: true,
            productImage: true,
            isBundle: true,
            bundleItems: true,
            product: {
              select: {
                image: true,
                isBundle: true,
                bundleItems: true,
              },
            },
            shop: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        });
        shopProducts = [...shopProducts, ...subShopProducts];
      }
    }
    const sourceImageProductIds = [...new Set(shopProducts.flatMap((item) =>
      !item.productImage && !item.product?.image && item.sourceProductId ? [item.sourceProductId] : []
    ))];
    const sourceImages = new Map<string, string | null>();
    if (sourceImageProductIds.length > 0) {
      const sourceProducts = await prisma.product.findMany({
        where: { id: { in: sourceImageProductIds } },
        select: { id: true, image: true },
      });
      for (const product of sourceProducts) {
        sourceImages.set(product.id, product.image);
      }
    }
    perf.lap("shop-product-lookup");

    const mappedShopProducts = shopProducts.map((item) => {
      const rawImage = item.productImage || item.product?.image
        || (item.sourceProductId ? sourceImages.get(item.sourceProductId) : null);
      return {
        id: item.id,
        name: item.productName || "未命名商品",
        deletedAt: item.deletedAt,
        sku: item.sku || null,
        jdSkuId: item.jdSkuId,
        meituanSkuId: item.meituanSkuId,
        taobaoSkuId: item.taobaoSkuId,
        doudianSkuId: item.doudianSkuId,
        image: rawImage ? storage.resolveUrl(rawImage) : null,
        stock: item.stock,
        costPrice: null,
        sourceType: "shopProduct" as const,
        productId: item.productId || item.sourceProductId || null,
        shopProductId: item.id,
        shopId: item.shop?.id || null,
        shopName: item.shop?.name || null,
        isBundle: item.isBundle ?? item.product?.isBundle ?? false,
        bundleItems: item.bundleItems ?? item.product?.bundleItems ?? null,
      };
    });

    const displayPurchaseItems = mappedShopProducts.length > 0
      ? await prisma.purchaseOrderItem.findMany({
          where: {
            purchaseOrder: {
              userId: targetUserId,
              status: "Received",
            },
            remainingQuantity: { gt: 0 },
            OR: [
              { shopProductId: { in: mappedShopProducts.map((item) => item.shopProductId) } },
              {
                productId: {
                  in: mappedShopProducts.flatMap((item) => item.productId
                    ? [item.shopProductId, item.productId]
                    : [item.shopProductId]),
                },
              },
            ],
          },
          select: {
            purchaseOrderId: true,
            productId: true,
            shopProductId: true,
            quantity: true,
            costPrice: true,
            shopProduct: {
              select: { shopId: true },
            },
            purchaseOrder: {
              select: {
                shippingFees: true,
                extraFees: true,
                items: { select: { id: true, quantity: true, costPrice: true } },
              },
            },
          },
          orderBy: [{ purchaseOrder: { date: "asc" } }, { id: "asc" }],
        })
      : [];

    type DisplayPurchaseCost = (typeof displayPurchaseItems)[number];
    const displayPurchaseCostsByShopProduct = new Map<string, DisplayPurchaseCost[]>();
    const displayPurchaseCostsByProduct = new Map<string, DisplayPurchaseCost[]>();
    displayPurchaseItems.forEach((item) => {
      const shopBatchKey = item.shopProductId || item.productId;
      if (shopBatchKey) {
        const entries = displayPurchaseCostsByShopProduct.get(shopBatchKey) || [];
        entries.push(item);
        displayPurchaseCostsByShopProduct.set(shopBatchKey, entries);
      }
      if (item.productId) {
        const entries = displayPurchaseCostsByProduct.get(item.productId) || [];
        entries.push(item);
        displayPurchaseCostsByProduct.set(item.productId, entries);
      }
    });

    const resolvePurchaseDisplayCost = (
      shopProductId?: string | null,
      productId?: string | null,
      targetShopId?: string | null
    ) => {
      if (shopProductId) {
        const shopCandidates = displayPurchaseCostsByShopProduct.get(shopProductId) || [];
        return shopCandidates.find((item) =>
          !targetShopId || !item.shopProductId || item.shopProduct?.shopId === targetShopId
        ) ?? null;
      }

      if (productId) {
        const productCandidates = displayPurchaseCostsByProduct.get(productId) || [];
        return productCandidates.find((item) =>
          !item.shopProductId || Boolean(targetShopId && item.shopProduct?.shopId === targetShopId)
        ) ?? null;
      }

      return null;
    };




    const rememberedCustomerTypes = await resolveRememberedCustomerTypes(targetUserId, responseOrders);
    const enrichedOrders = responseOrders.map((order) => {
      const manualAmountOverride = readManualAmountOverride(order.rawPayload);
      const isOffline = order.platform === "线下交易" || String(order.platform || "").toLowerCase() === "other";
      let actualPaid = order.actualPaid;
      let expectedIncome = manualAmountOverride && Number.isFinite(Number(manualAmountOverride.expectedIncome))
        ? Number(manualAmountOverride.expectedIncome)
        : (typeof order.expectedIncome === "number"
          ? order.expectedIncome
          : readExpectedIncomeFromRawPayload(order.rawPayload));
      if (isOffline) {
        if ((!Number.isFinite(actualPaid) || actualPaid <= 0) && Number.isFinite(Number(expectedIncome)) && Number(expectedIncome) > 0) {
          actualPaid = Math.round(Number(expectedIncome));
        } else if ((!Number.isFinite(Number(expectedIncome)) || Number(expectedIncome) <= 0) && Number.isFinite(actualPaid) && actualPaid > 0) {
          expectedIncome = actualPaid;
        }
      }
      const metrics = resolveIncomeMetrics(
        order.platform,
        expectedIncome,
        actualPaid,
        manualAmountOverride && Number.isFinite(Number(manualAmountOverride.platformCommission))
          ? Number(manualAmountOverride.platformCommission)
          : manualAmountOverride?.onlyExpectedIncome
            ? 0
            : manualAmountOverride
          ? Math.round(Number(expectedIncome || 0) - Number(actualPaid || 0))
          : order.platformCommission,
        { preferExplicitExpectedIncome: Boolean(manualAmountOverride) }
      );
      const deleted = isAutoPickOrderDeletedStatus(order.status);
      const pickup = isAutoPickPickupOrder(order);
      const otherPickup = isAutoPickOtherPickupOrder(order.rawPayload);
      const businessStatus = resolveAutoPickBusinessStatus(order);
      const normalized = normalizeAutoPickOrderPayload(order.rawPayload);
      const customerType = rememberedCustomerTypes.has(order.id)
        ? rememberedCustomerTypes.get(order.id) ?? null
        : readCustomerTypeFromRawPayload(order.rawPayload)
        || normalized?.customerType
        || null;
      return {
        ...order,
        shopId: order.shopId || readShopIdFromRawPayload(order.rawPayload),
        shopAddress: order.shopAddress,
        rawShopName: readShopNameFromRawPayload(order.rawPayload) || null,
        rawShopAddress: readShopAddressFromRawPayload(order.rawPayload) || order.shopAddress || null,
        deliveryTimeRange: order.deliveryTimeRange || readDeliveryTimeRangeFromRawPayload(order.rawPayload),
        isMainSystemSelfDelivery: readMainSystemSelfDeliveryFlag(order.rawPayload, order.delivery),
        isPickCompleted: doesAutoPickOrderRequirePickConfirmation(order.platform)
          ? isAutoPickPickCompleted(order.rawPayload)
          : true,
        isPickup: pickup,
        isOtherPickup: otherPickup,
        isDeleted: deleted,
        isSubscribe: readIsSubscribeFromRawPayload(order.rawPayload),
        status: businessStatus || order.status,
        actualPaid,
        expectedIncome: metrics.expectedIncome,
        platformCommission: metrics.platformCommission,
        completedAt: order.autoCompleteJob?.completedAt?.toISOString() || readCompletedAtFromRawPayload(order.rawPayload),
        autoCompleteJobStatus: order.autoCompleteJob?.status || null,
        autoCompleteJobError: order.autoCompleteJob?.lastError || null,
        autoCompleteJobAttempts: order.autoCompleteJob?.attempts ?? null,
        customerName: readCustomerNameFromRawPayload(order.rawPayload),
        customerPhone: readCustomerPhoneFromRawPayload(order.rawPayload),
        customerMaskedPhone: readCustomerMaskedPhoneFromRawPayload(order.rawPayload),
        customerPhoneExtension: readCustomerPhoneExtensionFromRawPayload(order.rawPayload),
        customerType,
        customerRemark: readCustomerRemarkFromRawPayload(order.rawPayload, order.customerRemark),
        adminRemark: readAdminRemarkFromRawPayload(order.rawPayload),
        delivery: order.delivery && typeof order.delivery === "object"
          ? {
              ...(order.delivery as Record<string, unknown>),
              riderPhone: readRiderPhoneFromDelivery(order.delivery) || readRiderPhoneFromRawPayload(order.rawPayload) || undefined,
            }
          : order.delivery,
      };
    }).map((order) => {
      const lockedResolvedShop = readResolvedAutoPickShop(order.rawPayload);
      const mappingDebug = resolveMappedShopDebug(
        order.shopId,
        order.rawShopName,
        order.rawShopAddress,
        userProfile?.permissions
      );
      const existingLockedShop = resolveExistingLocalShop(lockedResolvedShop);
      const existingMappedShop = resolveExistingLocalShop({ name: mappingDebug.localShopName });
      const matchedShopId = existingLockedShop?.id || existingMappedShop?.id || null;
      const matchedShopName = String(existingLockedShop?.name || existingMappedShop?.name || "").trim();
      const rawShopName = String(order.rawShopName || "").trim();
      const isAddressLike = (addr: string | null | undefined) => {
        if (!addr) return false;
        const trimmed = addr.trim();
        if (!trimmed) return false;
        if (rawShopName && (trimmed === rawShopName || rawShopName.includes(trimmed))) return false;
        if (matchedShopName && (trimmed === matchedShopName || matchedShopName.includes(trimmed))) return false;
        return true;
      };
      const effectiveShopAddress = isAddressLike(order.shopAddress)
        ? order.shopAddress
        : (isAddressLike(order.rawShopAddress)
          ? order.rawShopAddress
          : (existingLockedShop?.address || existingMappedShop?.address || null));
      const autoOutboundMeta = readAutoOutboundMeta(order.rawPayload);
      const outboundMeta = outboundByOrderNo.get(order.orderNo) || null;
      const hiddenDeletedOfflineIncome = order.isDeleted && order.platform === "线下交易";
      const rawCancelled = isAutoPickOrderCancelledStatus(order.status);
      const deleted = isAutoPickOrderDeletedStatus(order.status);
      // 退款金额只采用平台确认生效或退货记录中明确登记的值；取消不等于已退款。
      const refundAmount = readRefundAmountFromRawPayload(order.rawPayload, order.actualPaid, outboundMeta);
      const isFullyRefunded = isFullyRefundedOrder(order.actualPaid, refundAmount) || outboundMeta?.isFullyReturned === true;
      const cancelled = rawCancelled || isFullyRefunded;
      const retainedRefundIncome = deleted ? 0 : resolveOfflineReturnRetainedIncome({
        platform: order.platform, actualPaid: order.actualPaid, refundAmount, fullyReturned: outboundMeta?.isFullyReturned === true,
      });
      const returnExtraExpense = outboundMeta?.extraExpense || 0;
      const adjustedMetrics = resolveRefundAdjustedIncomeMetrics({
        platform: order.platform,
        expectedIncome: order.expectedIncome,
        platformCommission: order.platformCommission,
        actualPaid: order.actualPaid,
        refundAmount,
      });
      const safeExpectedIncome = hiddenDeletedOfflineIncome
        ? null
        : (typeof order.expectedIncome === "number" ? adjustedMetrics.expectedIncome : null);
      const serviceFeeRate = order.platform === "线下交易"
        ? 0
        : (shopRateMap.get(matchedShopName) ?? 0.06);
      const productCost = outboundMeta?.productCost || 0;
      const deliveryFee = readDeliveryFee(order.delivery, order.rawPayload ?? order.isMainSystemSelfDelivery);
      const hasOutbound = Boolean(outboundMeta);
      const hasFulfillmentItems = hasAutoPickFulfillmentItems(order.items);
      const cancelledDeliveryLoss = (cancelled || deleted)
        && (retainedRefundIncome > 0 || hasRealizedCancelledDeliveryCost({
          deliveryFee,
          completedAt: (order as Record<string, unknown>).completedAt,
          platform: order.platform,
          delivery: order.delivery,
          rawPayload: order.rawPayload,
        }));
      const manualDeliveryLoss = isOfflineManualDeliveryLossOrder({
        platform: order.platform,
        actualPaid: order.actualPaid,
        expectedIncome: adjustedMetrics.expectedIncome,
        deliveryFee,
      }) && !hasFulfillmentItems;
      const isOutboundEmpty = Boolean(outboundMeta && (outboundMeta.itemCount === 0 || (outboundMeta.breakdown?.length || 0) === 0));
      const effectiveHasOutbound = hasOutbound
        && (!hasFulfillmentItems || !isOutboundEmpty);
      const missingCostItemCount = outboundMeta?.missingCostItemCount || 0;
      const productCostStatus = cancelledDeliveryLoss || manualDeliveryLoss || !hasFulfillmentItems || outboundMeta?.isFullyReturned === true
        ? "ready" as const
        : !effectiveHasOutbound
        ? "pending-outbound" as const
        : missingCostItemCount > 0
          ? "pending-backfill" as const
          : "ready" as const;
      const orderSystemMeta = readAutoPickSystemMeta(order.rawPayload);
      const manualBrushCommission = typeof orderSystemMeta?.manualBrushCommission === "number" && orderSystemMeta.manualBrushCommission >= 0
        ? Number(orderSystemMeta.manualBrushCommission)
        : undefined;
      const customCommission = manualBrushCommission ?? (order.orderNo ? customBrushCommissionMap.get(order.orderNo) : undefined);
      const orderBrushCommissionYuan = typeof customCommission === "number" && customCommission >= 0
        ? customCommission
        : resolveShopBrushCommission(integrationConfig, {
            maiyatianShopId: readShopIdFromRawPayload(order.rawPayload),
            shopName: readShopNameFromRawPayload(order.rawPayload) || order.shopId,
            shopAddress: readShopAddressFromRawPayload(order.rawPayload) || order.shopAddress,
            localShopName: matchedShopName || null,
            rawPayload: order.rawPayload,
          });
      const orderBrushCommission = Math.round(orderBrushCommissionYuan * 100);
      const extraExpenses = readOrderExtraExpensesFromRawPayload(order.rawPayload);
      const totalExtraExpense = calculateOrderTotalExtraExpense(extraExpenses);
      const cancelledCommissionLoss = (cancelled || deleted)
        ? resolveCancelledJDDeliveredCommissionLoss({
            platform: order.platform,
            delivery: order.delivery,
            rawPayload: order.rawPayload,
            completedAt: (order as Record<string, unknown>).completedAt,
            platformCommission: order.platformCommission,
            actualPaid: order.actualPaid,
            expectedIncome: order.expectedIncome,
          })
        : 0;
      const cancelledPureProfit = resolveCancelledOrderPureProfit(
        cancelledDeliveryLoss ? deliveryFee : 0,
        returnExtraExpense + totalExtraExpense,
        cancelledCommissionLoss,
        retainedRefundIncome,
      );

      const pureProfit = hiddenDeletedOfflineIncome
        ? null
        : (cancelled || deleted)
        ? cancelledPureProfit
        : manualDeliveryLoss
        ? -deliveryFee - totalExtraExpense
        : order.isMainSystemSelfDelivery
        ? -Number(order.platformCommission || 0) - deliveryFee - orderBrushCommission - returnExtraExpense - totalExtraExpense
        : (productCostStatus === "ready"
          ? Math.round(Number(adjustedMetrics.expectedIncome || 0) * (1 - serviceFeeRate)) - deliveryFee - productCost - returnExtraExpense - totalExtraExpense
          : null);

      const normalizedDelivery = order.delivery && typeof order.delivery === "object" && !Array.isArray(order.delivery)
        ? {
            ...(order.delivery as Record<string, unknown>),
            sendFee: hiddenDeletedOfflineIncome
              ? 0
              : (deliveryFee > 0 ? deliveryFee : undefined),
          }
        : order.delivery;

      return {
        ...order,
        shopAddress: effectiveShopAddress,
        delivery: normalizedDelivery,
        actualPaid: order.actualPaid,
        expectedIncome: safeExpectedIncome,
        refundAmount,
        retainedRefundIncome,
        cancelReason: readCancelReasonFromRawPayload(order.rawPayload),
        returnExtraExpense,
        cancelledCommissionLoss: cancelledCommissionLoss > 0 ? cancelledCommissionLoss : null,
        extraExpenses,
        totalExtraExpense,
        platformCommission: adjustedMetrics.platformCommission,
        brushCommission: orderBrushCommissionYuan,
        matchedShopId,
        matchedShopName,
        autoOutboundStatus: autoOutboundMeta.status,
        autoOutboundError: autoOutboundMeta.error,
        autoOutboundAttemptedAt: autoOutboundMeta.attemptedAt,
        autoOutboundResolvedAt: autoOutboundMeta.resolvedAt,
        hasOutbound: effectiveHasOutbound,
        outboundOrderId: effectiveHasOutbound ? (outboundMeta?.id || null) : null,
        serviceFeeRate,
        productCost: effectiveHasOutbound ? productCost : null,
        outboundReturnDetails: effectiveHasOutbound ? (outboundMeta?.returnDetails || []) : [],
        productCostBreakdown: effectiveHasOutbound ? (outboundMeta?.breakdown || []) : [],
        pureProfit,
        productCostStatus,
        missingCostItemCount,
        firstMissingCostShopProductId: outboundMeta?.firstMissingCostShopProductId || null,
        firstMissingCostPurchaseOrderId: outboundMeta?.firstMissingCostPurchaseOrderId || null,
        firstMissingCostPurchaseOrderItemId: outboundMeta?.firstMissingCostPurchaseOrderItemId || null,
        items: order.items.map((item, itemIndex) => {
          const manualMatchedProduct = readManualMatchedProduct(item.rawPayload);
          const platformProductId = readAutoPickPlatformProductIdForMatch(order.platform, item.rawPayload, item.platformSkuId);
          const isOrderOnlyReplacement = manualMatchedProduct?.orderOnlyReplacement === true;
          const platformCandidates = platformProductId && !isOrderOnlyReplacement
            ? mappedShopProducts.filter((product) =>
                !product.deletedAt
                && (matchedShopId ? product.shopId === matchedShopId : isShopNameMatch(product.shopName, matchedShopName))
                && doesShopProductMatchAutoPickStableKey(order.platform, product, platformProductId)
              )
            : [];
          const platformStrictMatch = platformCandidates.length === 1 ? platformCandidates[0] : null;
          const outboundBreakdown = outboundMeta?.breakdown || [];
          const resolveDisplayCost = (
            shopProductId?: string | null,
            productId?: string | null,
            fallbackOutboundCostItem?: (typeof outboundBreakdown)[number] | null,
          ) => {
            const stockProduct = mappedShopProducts.find((product) =>
              (matchedShopId ? product.shopId === matchedShopId : Boolean(shopProductId))
              && (shopProductId ? product.id === shopProductId : Boolean(productId && product.productId === productId))
            );
            const inventory = { stock: stockProduct?.stock ?? null, stockShopName: stockProduct?.shopName ?? null };
            const outboundCostItem = outboundBreakdown.find((entry) => (
              (shopProductId && entry.shopProductId === shopProductId)
              || (productId && entry.productId === productId)
            )) || fallbackOutboundCostItem;
            if (outboundCostItem?.hasBackfilled) {
              return { ...inventory, costPrice: roundCurrency(outboundCostItem.unitCost / 100), costSource: "outbound" as const };
            }
            if (hasOutbound || outboundBreakdown.length > 0) {
              return { ...inventory, costPrice: null, costSource: undefined };
            }
            const batch = resolvePurchaseDisplayCost(shopProductId, productId, matchedShopId);
            const costPrice = readRecordedCost(batch?.costPrice);
            if (!batch || costPrice === null) {
              return { ...inventory, costPrice: null, costSource: undefined };
            }
            const unitCost = InventoryService.resolveBatchUnitCost(batch);
            return {
              ...inventory,
              costPrice,
              costSource: "current" as const,
              estimatedPurchaseCost: unitCost > costPrice
                ? { unitCost, feeLabel: getPurchaseFeeLabel(batch.purchaseOrderId, batch.purchaseOrder) }
                : undefined,
            };
          };
          const isSingleOrderItem = order.items.length === 1;
          let outboundItem = outboundBreakdown.length === order.items.length
            ? outboundBreakdown[itemIndex]
            : (isSingleOrderItem && outboundBreakdown.length > 0 ? outboundBreakdown[0] : null);

          if (!outboundItem && outboundBreakdown.length > 0) {
            const candidateIds = [
              manualMatchedProduct?.id,
              manualMatchedProduct?.shopProductId,
              platformStrictMatch?.id,
              platformStrictMatch?.shopProductId,
            ].filter(Boolean);
            if (candidateIds.length > 0) {
              outboundItem = outboundBreakdown.find((entry) =>
                (entry.shopProductId && candidateIds.includes(entry.shopProductId))
                || (entry.productId && candidateIds.includes(entry.productId))
              ) || null;
            }
          }
          const outboundMatchedProduct = outboundItem?.shopProductId
            ? mappedShopProducts.find((product) => product.id === outboundItem.shopProductId) || null
            : null;

          const isManualUnmatched = Boolean(
            manualMatchedProduct && (
              (manualMatchedProduct as any).isUnmatched === true
              || (!manualMatchedProduct.productId && (!manualMatchedProduct.shopProductId || manualMatchedProduct.shopProductId === item.id))
            )
          );

          const savedMatch = manualMatchedProduct
            && !isManualUnmatched
            && (manualMatchedProduct.isManual !== false || manualMatchedProduct.matchMethod !== "sku")
            ? manualMatchedProduct
            : null;
          const effectiveAutoMainProduct = outboundMatchedProduct
            ? { ...outboundMatchedProduct, isUnmatched: false, isManual: false, matchMethod: "outbound" as const }
            : null;

          const matchedProduct = (platformStrictMatch && !isManualUnmatched)
            ? {
                ...platformStrictMatch,
                isUnmatched: false,
                isManual: false,
                matchMethod: "id" as const,
                ...(manualMatchedProduct?.bundleItems ? {
                  isBundle: true,
                  bundleItems: manualMatchedProduct.bundleItems,
                } : {}),
              }
            : savedMatch
            ? {
                ...savedMatch,
                isUnmatched: false,
              }
            : effectiveAutoMainProduct
            ? {
                ...effectiveAutoMainProduct,
                ...(manualMatchedProduct?.bundleItems ? {
                  isBundle: true,
                  bundleItems: manualMatchedProduct.bundleItems,
                } : {}),
              }
            : manualMatchedProduct
            ? {
                ...manualMatchedProduct,
                isUnmatched: true,
                isManual: false,
                matchMethod: undefined,
              }
            : null;
          if (matchedProduct && !matchedProduct.isUnmatched) {
            const foundShopProduct = (matchedShopId
              ? mappedShopProducts.find((p) =>
                  p.shopId === matchedShopId && (
                    (matchedProduct.shopProductId && p.id === matchedProduct.shopProductId)
                    || (matchedProduct.id && p.id === matchedProduct.id)
                    || (matchedProduct.productId && p.productId === matchedProduct.productId)
                  )
                )
              : null) || mappedShopProducts.find((p) =>
                (matchedProduct.shopProductId && p.id === matchedProduct.shopProductId)
                || (matchedProduct.id && p.id === matchedProduct.id)
                || (matchedProduct.productId && p.productId === matchedProduct.productId)
            ) || outboundMatchedProduct;
            const skuShopProduct = matchedProduct.shopProductId
              ? mappedShopProducts.find((product) => product.id === matchedProduct.shopProductId)
              : foundShopProduct;
            matchedProduct.sku = skuShopProduct?.sku || null;
            const fallbackImg = foundShopProduct?.image || null;
            matchedProduct.image = matchedProduct.image ? storage.resolveUrl(matchedProduct.image) : fallbackImg;
            Object.assign(matchedProduct, resolveDisplayCost(
              foundShopProduct?.shopProductId,
              foundShopProduct?.productId,
              outboundItem,
            ));
          }

          const parentPlatformSkuId = platformProductId;
          const getProductSourceIdByPlatform = (product: any, platform?: string | null, excludedId?: string | null) => {
            if (!product) return undefined;
            let val: string | undefined = undefined;
            if (isMeituanPlatform(platform)) {
              const raw = String(product.meituanSkuId || "").trim();
              val = raw ? raw.split(",")[0].trim() : undefined;
            } else if (isJDPlatform(platform)) {
              const raw = String(product.jdSkuId || "").trim();
              val = raw ? raw.split(",")[0].trim() : undefined;
            } else if (isTaobaoPlatform(platform)) {
              const raw = String(product.taobaoSkuId || "").trim();
              val = raw ? raw.split(",")[0].trim() : undefined;
            }
            if (val && excludedId && String(val).trim().toLowerCase() === String(excludedId).trim().toLowerCase()) {
              return undefined;
            }
            return val;
          };

          const activeMatched = matchedProduct?.isUnmatched ? null : matchedProduct;
          const rawItemPayload = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
            ? item.rawPayload as Record<string, unknown>
            : {};
          const targetShopProduct = activeMatched
            ? ((matchedShopId
                ? mappedShopProducts.find((p) =>
                    p.shopId === matchedShopId && (
                      (activeMatched.shopProductId && p.id === activeMatched.shopProductId)
                      || (activeMatched.id && p.id === activeMatched.id)
                      || (activeMatched.productId && p.productId === activeMatched.productId)
                    )
                  )
                : null) || mappedShopProducts.find((p) =>
                    (activeMatched.shopProductId && p.id === activeMatched.shopProductId)
                    || (activeMatched.id && p.id === activeMatched.id)
                    || (activeMatched.productId && p.productId === activeMatched.productId)
                  ) || null)
            : null;
          const compositeMatchIds = String(manualMatchedProduct?.shopProductId || manualMatchedProduct?.id || "")
            .split(/[+＋]/)
            .map((value) => value.trim())
            .filter(Boolean);
          const isCompositeMatch = Boolean(
            manualMatchedProduct?.isCompositeMatch === true || compositeMatchIds.length > 1
          );
          const bundleMainQuantity = (isOrderOnlyReplacement ? manualMatchedProduct?.quantity : item.quantity) || item.quantity || 1;
          const storedManualBundleItems = Array.isArray(manualMatchedProduct?.bundleItems)
            ? normalizeOrderBundleItems(manualMatchedProduct.bundleItems, bundleMainQuantity)
            : [];
          const compositeIdSet = new Set(compositeMatchIds);
          const isLegacyCompositeBundle = isCompositeMatch
            && !manualMatchedProduct?.compositeAccessoriesOverride
            && compositeMatchIds.length > 1
            && storedManualBundleItems.length === compositeMatchIds.length
            && storedManualBundleItems.every((bundleItem: any) => {
              const bundleId = String(bundleItem?.shopProductId || bundleItem?.id || "").trim();
              return Boolean(bundleId && compositeIdSet.has(bundleId));
            });
          const rawCompositeItems = Array.isArray(manualMatchedProduct?.compositeItems) && manualMatchedProduct.compositeItems.length > 0
            ? manualMatchedProduct.compositeItems
            : (isLegacyCompositeBundle ? storedManualBundleItems : []);
          const hasExplicitManualBundleConfig = Boolean(
            rawItemPayload.manualBundleItemsOverride === true
            || (manualMatchedProduct && (
                Array.isArray(manualMatchedProduct.bundleItems)
                || (manualMatchedProduct as any).isBundle === false
              ))
          );
          const inheritedAccessories = isCompositeMatch && !manualMatchedProduct?.compositeAccessoriesOverride
            ? rawCompositeItems.flatMap((entry) => {
                const id = String(entry.shopProductId || entry.id || "").trim();
                const component = mappedShopProducts.find((product) => product.id === id);
                const accessories = component?.bundleItems;
                if (!Array.isArray(accessories)) return [];
                return accessories.flatMap((accessory) => {
                  if (!accessory || typeof accessory !== "object" || Array.isArray(accessory)) return [];
                  return [{
                    ...accessory,
                    quantity: getOrderBundleItemQuantity(accessory, Number(entry.quantity) || 1),
                    quantityMode: "total",
                    catalogAccessory: true,
                  }];
                });
              })
            : [];
          const rawBundleItems = isCompositeMatch
            ? [...inheritedAccessories, ...(isLegacyCompositeBundle ? [] : storedManualBundleItems)]
            : hasExplicitManualBundleConfig
            ? (isLegacyCompositeBundle ? [] : storedManualBundleItems)
            : (manualMatchedProduct?.bundleItems
                || (activeMatched as any)?.bundleItems
                || (targetShopProduct as any)?.bundleItems);
          const isBundleProduct = isCompositeMatch
            ? Array.isArray(rawBundleItems) && rawBundleItems.length > 0
            : hasExplicitManualBundleConfig
            ? Boolean((manualMatchedProduct as any)?.isBundle || (Array.isArray(rawBundleItems) && rawBundleItems.length > 0))
            : Boolean(
                (activeMatched as any)?.isBundle
                || (targetShopProduct as any)?.isBundle
                || (Array.isArray(rawBundleItems) && rawBundleItems.length > 0)
              );
          const bundleItems = isBundleProduct && Array.isArray(rawBundleItems) && rawBundleItems.length > 0
            ? rawBundleItems
            : null;
          if (matchedProduct && bundleItems) {
            (matchedProduct as any).isBundle = true;
            (matchedProduct as any).bundleItems = bundleItems;
          }
          if (matchedProduct && isCompositeMatch) {
            (matchedProduct as MatchedCatalogProduct).isCompositeMatch = true;
            if (!bundleItems) {
              (matchedProduct as MatchedCatalogProduct).isBundle = false;
              (matchedProduct as MatchedCatalogProduct).bundleItems = [];
            }
          }
          const bundleDisplayItems = bundleItems
            ? bundleItems.map((bItem: any) => {
                const bQty = getOrderBundleItemQuantity(bItem, bundleMainQuantity);
                const foundBShopProduct = (matchedShopId
                  ? mappedShopProducts.find((p) =>
                      p.shopId === matchedShopId && (
                        (bItem.shopProductId && p.id === bItem.shopProductId)
                        || (bItem.id && (p.id === bItem.id || p.productId === bItem.id))
                        || (bItem.productId && (p.productId === bItem.productId || p.id === bItem.productId))
                        || (bItem.sku && p.sku === bItem.sku)
                      )
                    )
                  : null) || mappedShopProducts.find((p) =>
                    (bItem.shopProductId && p.id === bItem.shopProductId)
                    || (bItem.id && (p.id === bItem.id || p.productId === bItem.id))
                    || (bItem.productId && (p.productId === bItem.productId || p.id === bItem.productId))
                    || (bItem.sku && p.sku === bItem.sku)
                  );
                const bFallbackImg = foundBShopProduct?.image || null;
                const bResolvedImg = bItem.image ? storage.resolveUrl(bItem.image) : bFallbackImg;
                const bSourceId = getProductSourceIdByPlatform(foundBShopProduct, order.platform, parentPlatformSkuId)
                  || getProductSourceIdByPlatform(bItem, order.platform, parentPlatformSkuId);
                const displayCost = resolveDisplayCost(
                  foundBShopProduct?.shopProductId,
                  foundBShopProduct?.productId,
                );
                return {
                  name: bItem.name || foundBShopProduct?.name || "未命名配件",
                  productId: foundBShopProduct?.productId || bItem.productId,
                  shopProductId: foundBShopProduct?.shopProductId || bItem.shopProductId,
                  shopName: foundBShopProduct?.shopName,
                  sku: (
                    isJDPlatform(order.platform)
                      ? (bItem.jdSkuId || bItem.sku)
                      : (bItem.sku || bItem.jdSkuId)
                  ) || "-",
                  image: bResolvedImg,
                  quantity: bQty,
                  ...displayCost,
                  sourceId: bSourceId || undefined,
                  displayType: "accessory" as const,
                };
              })
            : null;
          const compositeDisplayItems = isCompositeMatch && rawCompositeItems.length > 0
            ? rawCompositeItems.map((compositeItem: any) => {
                const foundCompositeProduct = (matchedShopId
                  ? mappedShopProducts.find((product) =>
                      product.shopId === matchedShopId && (
                        (compositeItem.shopProductId && product.id === compositeItem.shopProductId)
                        || (compositeItem.id && (product.id === compositeItem.id || product.productId === compositeItem.id))
                        || (compositeItem.productId && (product.productId === compositeItem.productId || product.id === compositeItem.productId))
                        || (compositeItem.sku && product.sku === compositeItem.sku)
                      )
                    )
                  : null) || mappedShopProducts.find((product) =>
                    (compositeItem.shopProductId && product.id === compositeItem.shopProductId)
                    || (compositeItem.id && (product.id === compositeItem.id || product.productId === compositeItem.id))
                    || (compositeItem.productId && (product.productId === compositeItem.productId || product.id === compositeItem.productId))
                    || (compositeItem.sku && product.sku === compositeItem.sku)
                  );
                const perOrderQuantity = Math.max(1, Number(compositeItem.quantity || 1) || 1);
                const skuShopProduct = compositeItem.shopProductId
                  ? mappedShopProducts.find((product) => product.id === compositeItem.shopProductId)
                  : foundCompositeProduct;
                const compositeSourceId = getProductSourceIdByPlatform(foundCompositeProduct, order.platform, parentPlatformSkuId)
                  || getProductSourceIdByPlatform(compositeItem, order.platform, parentPlatformSkuId);
                return {
                  name: compositeItem.name || foundCompositeProduct?.name || "未命名商品",
                  productId: foundCompositeProduct?.productId,
                  shopProductId: foundCompositeProduct?.shopProductId,
                  shopName: foundCompositeProduct?.shopName,
                  shopProductSku: skuShopProduct?.sku ?? null,
                  sku: (
                    isJDPlatform(order.platform)
                      ? (compositeItem.jdSkuId || foundCompositeProduct?.jdSkuId || compositeItem.sku)
                      : (compositeItem.sku || foundCompositeProduct?.sku || compositeItem.jdSkuId)
                  ) || "-",
                  image: compositeItem.image
                    ? storage.resolveUrl(compositeItem.image)
                    : (foundCompositeProduct?.image || null),
                  // 组合匹配弹窗中的数量是该订单项最终要匹配的实际数量，
                  // 不能再乘原订单项数量，否则订单 x2、组合各选 1 会显示成各 x2。
                  quantity: perOrderQuantity,
                  ...resolveDisplayCost(foundCompositeProduct?.shopProductId, foundCompositeProduct?.productId),
                  sourceId: compositeSourceId || undefined,
                  displayType: "composite" as const,
                };
              })
            : null;

          // 只有没有手动配置时，才允许旧出库明细作为配件展示兜底。
          // 手动清空最后一个配件会保存 bundleItems: [] / isBundle: false；此时若继续
          // 回退到历史出库明细，页面会表现为“删除成功后配件仍然存在”。
          const outboundFallbackBundleItems = (!hasExplicitManualBundleConfig && !bundleItems && isSingleOrderItem && outboundBreakdown.length > 1)
            ? outboundBreakdown.slice(1).map((bOutbound) => {
                const foundBShopProduct = (matchedShopId
                  ? mappedShopProducts.find((p) =>
                      p.shopId === matchedShopId && (
                        (bOutbound.shopProductId && p.id === bOutbound.shopProductId)
                        || (bOutbound.productId && (p.productId === bOutbound.productId || p.id === bOutbound.productId))
                      )
                    )
                  : null) || mappedShopProducts.find((p) =>
                    (bOutbound.shopProductId && p.id === bOutbound.shopProductId)
                    || (bOutbound.productId && (p.productId === bOutbound.productId || p.id === bOutbound.productId))
                  );
                const bFallbackImg = foundBShopProduct?.image || null;
                const bResolvedImg = bOutbound.image ? storage.resolveUrl(bOutbound.image) : bFallbackImg;
                const bSourceId = getProductSourceIdByPlatform(foundBShopProduct, order.platform, parentPlatformSkuId);
                const displayCost = bOutbound.hasBackfilled
                  ? { ...resolveDisplayCost(bOutbound.shopProductId, bOutbound.productId, bOutbound), costPrice: roundCurrency(bOutbound.unitCost / 100), costSource: "outbound" as const }
                  : resolveDisplayCost(bOutbound.shopProductId, bOutbound.productId, bOutbound);
                return {
                  name: bOutbound.name || foundBShopProduct?.name || "未命名配件",
                  productId: foundBShopProduct?.productId,
                  shopProductId: foundBShopProduct?.shopProductId,
                  shopName: foundBShopProduct?.shopName,
                  sku: (
                    isJDPlatform(order.platform)
                      ? (foundBShopProduct?.jdSkuId || foundBShopProduct?.sku)
                      : (foundBShopProduct?.sku || foundBShopProduct?.jdSkuId)
                  ) || "-",
                  image: bResolvedImg,
                  quantity: bOutbound.quantity || 1,
                  ...displayCost,
                  sourceId: bSourceId || undefined,
                  displayType: "accessory" as const,
                };
              })
            : null;

          const effectiveBundleDisplayItems = bundleDisplayItems || outboundFallbackBundleItems;
          const hasEffectiveBundle = Boolean(effectiveBundleDisplayItems && effectiveBundleDisplayItems.length > 0);

          const mainDisplayItem = hasEffectiveBundle ? {
            name: matchedProduct?.name || targetShopProduct?.name || outboundItem?.name || item.productName || "未命名商品",
            sku: (
              isJDPlatform(order.platform)
                ? (targetShopProduct?.jdSkuId || matchedProduct?.sku)
                : (matchedProduct?.sku || targetShopProduct?.sku)
            ) || item.productNo || "-",
            image: matchedProduct?.image
              ? storage.resolveUrl(matchedProduct.image)
              : (targetShopProduct?.image
                ? storage.resolveUrl(targetShopProduct.image)
                : (outboundItem?.image ? storage.resolveUrl(outboundItem.image) : (item.thumb ? storage.resolveUrl(item.thumb) : null))),
            quantity: isOrderOnlyReplacement ? (manualMatchedProduct?.quantity || item.quantity || 1) : Math.max(1, Number(item.quantity || 1) || 1),
            ...resolveDisplayCost(
              targetShopProduct?.shopProductId || (matchedProduct as any)?.shopProductId || outboundItem?.shopProductId,
              targetShopProduct?.productId || (matchedProduct as any)?.productId || outboundItem?.productId,
              outboundItem,
            ),
            sourceId: getProductSourceIdByPlatform(targetShopProduct, order.platform, parentPlatformSkuId),
          } : null;

          const displayItems = compositeDisplayItems && compositeDisplayItems.length > 0
            ? [...compositeDisplayItems, ...(effectiveBundleDisplayItems || [])]
            : effectiveBundleDisplayItems && mainDisplayItem
            ? [mainDisplayItem, ...effectiveBundleDisplayItems]
            : undefined;
          const rawItemRecord = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
            ? item.rawPayload as Record<string, unknown>
            : null;
          const rawNameCandidate = String(
            rawItemRecord?.goods_name
            || rawItemRecord?.product_name
            || rawItemRecord?.title
            || rawItemRecord?.name
            || rawItemRecord?.food_name
            || rawItemRecord?.item_name
            || rawItemRecord?.sku_name
            || rawItemRecord?.skuName
            || rawItemRecord?.wareName
            || rawItemRecord?.item_title
            || ""
          ).trim();
          const isPlaceholderName = !item.productName || String(item.productName).trim() === "手工配送占位商品";
          const fallbackResolvedName = isPlaceholderName
            ? (
                (matchedProduct?.name && matchedProduct.name !== "手工配送占位商品" ? matchedProduct.name : "")
                || (displayItems && displayItems.length > 0 ? displayItems.map((d: any) => d.name).filter(Boolean).join(" + ") : "")
                || (rawNameCandidate && rawNameCandidate !== "手工配送占位商品" ? rawNameCandidate : "")
                || item.productName
              )
            : item.productName;

          const rawThumbCandidate = readPushedOrderItemImage(rawItemRecord);
          const fallbackResolvedThumb = item.thumb
            ? storage.resolveUrl(item.thumb)
            : (
                matchedProduct?.image
                  ? storage.resolveUrl(matchedProduct.image)
                  : (
                      displayItems && displayItems[0]?.image
                        ? storage.resolveUrl(displayItems[0].image)
                        : (rawThumbCandidate ? storage.resolveUrl(rawThumbCandidate) : null)
                    )
              );
          const isMeituan = isMeituanPlatform(order.platform);
          const hasPlatformOrderItems = isMeituan || isJDPlatform(order.platform)
            || isTaobaoPlatform(order.platform) || isDoudianPlatform(order.platform);
          const platformThumbnail = hasPlatformOrderItems && !isManualDeliveryPlaceholderOrderItem(item)
            ? (isMeituan ? rawThumbCandidate || item.thumb : item.thumb || rawThumbCandidate)
            : null;
          const resolvedPlatformThumbnail = platformThumbnail ? storage.resolveUrl(platformThumbnail) : null;
          const platformImage = isMeituan && resolvedPlatformThumbnail
            ? getMeituanOriginalImageUrl(resolvedPlatformThumbnail)
            : resolvedPlatformThumbnail;

          return {
            ...item,
            productName: fallbackResolvedName,
            thumb: resolvedPlatformThumbnail || fallbackResolvedThumb,
            platformImage,
            displayItems,
            matchedProduct,
          };
        }),
      };
    });
    // 已禁用展示层自动回填商品平台 SKU 逻辑，避免只读查询意外污染商品库
    perf.lap("response-build");
    perf.log("GET /api/orders", { page, pageSize, count: responseOrders.length, total: responseTotal });

    const sensitiveFinancialKeys = new Set([
      "costPrice",
      "unitCost",
      "totalCost",
      "productCost",
      "productCostBreakdown",
      "estimatedPurchaseCost",
      "costSnapshot",
    ]);
    const redactSensitiveFinancialFields = (value: unknown): unknown => {
      if (Array.isArray(value)) {
        return value.map(redactSensitiveFinancialFields);
      }
      if (!value || typeof value !== "object") {
        return value;
      }
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .filter(([key]) => !sensitiveFinancialKeys.has(key))
          .map(([key, nestedValue]) => [key, redactSensitiveFinancialFields(nestedValue)])
      );
    };

    const responseItems = canViewProductCosts
      ? enrichedOrders
      : enrichedOrders.map((order) => ({
          ...order,
          rawPayload: redactSensitiveFinancialFields(order.rawPayload),
          productCost: null,
          productCostBreakdown: [],
          outboundReturnDetails: [],
          missingCostItemCount: 0,
          firstMissingCostShopProductId: null,
          firstMissingCostPurchaseOrderId: null,
          firstMissingCostPurchaseOrderItemId: null,
          items: order.items.map((item) => ({
            ...item,
            rawPayload: redactSensitiveFinancialFields(item.rawPayload),
            matchedProduct: item.matchedProduct
              ? redactSensitiveFinancialFields(item.matchedProduct)
              : item.matchedProduct,
            displayItems: item.displayItems?.map((displayItem) => ({
              ...displayItem,
              costPrice: null,
              costSource: undefined,
              estimatedPurchaseCost: undefined,
            })),
          })),
        }));

    const responseSummary = !summary || canViewProductCosts
      ? summary
      : {
          ...summary,
          shopProfit: Object.fromEntries(Object.entries(summary.shopProfit).map(([key, shop]) => [
            key,
            { ...shop, productCost: 0 },
          ])),
        };

    return NextResponse.json({
      items: responseItems,
      meta: {
        total: responseTotal,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(responseTotal / pageSize)),
      },
      ...(liteMode ? {} : {
        filters: {
          platforms: platformRows.map((item) => item.platform).filter(Boolean),
          statuses: statusRows.map((item) => item.status).filter((item): item is string => Boolean(item)),
          shops: shopFilterOptions,
        },
        ...(includeMetrics ? {
          summary: responseSummary,
          overview,
        } : {}),
      }),
    }, {
      headers: perf.headers(),
    });
  } catch (error) {
    console.error("Failed to fetch auto-pick orders:", error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Failed to fetch orders",
    }, { status: 500 });
  }
}
