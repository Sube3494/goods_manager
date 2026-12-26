"use client";
import { RiderDistance } from "@/components/Orders/RiderDistance";
import { readQueuedSelfDelivery, isOrderReadyForQueuedSelfDelivery } from "@/lib/queuedSelfDeliveryRules";


import { Component, memo, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import {
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  Coins,
  FileText,
  ImageUp,
  Link,
  Loader2,
  MapPin,
  Megaphone,
  Minus,
  Navigation,
  NotebookPen,
  Package2,
  Pencil,
  Plus,
  RefreshCw,
  Repeat2,
  ShoppingBag,
  ShoppingCart,
  Store,
  Trash2,
  TriangleAlert,
  TimerReset,
  Truck,
  Unlink,
  UserRoundCheck,
  UserRoundPlus,
  Wallet,
  X,
} from "lucide-react";
import { HoverCard, HoverCardTrigger, HoverCardContent, HoverCardArrow } from "@/components/ui/hover-card";
import { Dialog, Popover } from "radix-ui";
import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import type { OrderPurchaseTarget } from "@/lib/orderShortagePurchase";
import { ProductSelectionModal } from "@/components/Purchases/ProductSelectionModal";
import { OrderExtraExpenseModal } from "@/components/Orders/OrderExtraExpenseModal";
import { createPortal } from "react-dom";
import { AutoPickOrder, AutoPickOrderItem, AutoPickIntegrationConfig, MaiyatianCookieAccount } from "@/lib/types";
type OrderAction = "self-delivery" | "queue-self-delivery" | "dispatch-delivery" | "complete-delivery" | "pickup-complete" | "sync" | "outbound" | "sync-brush";
import {
  getBaseAutoPickStatusDisplay,
  isAutoPickOrderAbnormalStatus,
  isAutoPickOrderCancelledStatus,
  isAutoPickOrderCompletedStatus,
  isAutoPickOrderDeliveringStatus,
  isAutoPickOrderRiderAssigned,
  isAutoPickOrderSelfDeliveryActive,
  isAutoPickOrderTerminalStatus,
  isDeliveryCancelledOrEmpty,
  isLockedSubscribeOrder,
  isOrderFullyRefunded,
  isSelfDeliveryForFee,
  readDeliveryFeeFromValue,
} from "@/lib/autoPickOrderStatus";
import { formatLocalDate, formatLocalDateTime, parseAsShanghaiTime, parseDeliveryRangeSegments } from "@/lib/dateUtils";
import { isRematchReturnReason } from "@/lib/outboundReturnMeta";
import { readOrderCustomerRemark } from "@/lib/customerRemark";
import { readPushedOrderItemImage } from "@/lib/orderProductImage";
import { getOrderCostStatusText } from "@/lib/outboundCostSnapshot";
import { hasOrderRefundState, resolveCancelledJDDeliveredCommissionLoss } from "@/lib/orderFinancials";
import { readMaiyatianItemRefundDetails, readMaiyatianItemRefundQuantity } from "@/lib/maiyatianRefund";

const OrderRouteModal = dynamic(() => import("@/components/Orders/OrderRouteModal").then((module) => module.OrderRouteModal), { ssr: false });
const CustomerHistoryModal = dynamic(() => import("@/components/Orders/CustomerHistoryModal").then((module) => module.CustomerHistoryModal), { ssr: false });
import { extractCustomerPhoneTail } from "@/lib/customerPhoneTail";
import { getCustomerMemoryPlatform } from "@/lib/customerMemory";
import { CourierPhotosViewer } from "@/components/Orders/CourierPhotosViewer";
import { OrderReturnPhotosButton } from "@/components/Orders/OrderReturnPhotosButton";
import { OrderActionButton as ActionButton } from "@/components/Orders/OrderActionButton";
import { hasRecordedOrderReturnPhotos, isMeituanReturnPhotoPlatform } from "@/lib/orderReturnPhotos";

export function createDefaultSelfDeliveryTiming() {
  return {
    pickupMinutes: 8,
    minutesPerKm: 3,
    riderUpstairsMinutes: 5,
    deadlineLeadMinutes: 5,
  };
}

export function normalizeSelfDeliveryTiming(input: unknown) {
  const payload = input && typeof input === "object" ? input as Record<string, unknown> : {};
  const defaults = createDefaultSelfDeliveryTiming();
  const readNumber = (value: unknown, fallback: number) => {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
  };

  return {
    pickupMinutes: readNumber(payload.pickupMinutes, defaults.pickupMinutes),
    minutesPerKm: readNumber(payload.minutesPerKm, defaults.minutesPerKm),
    riderUpstairsMinutes: readNumber(payload.riderUpstairsMinutes, defaults.riderUpstairsMinutes),
    deadlineLeadMinutes: readNumber(payload.deadlineLeadMinutes, defaults.deadlineLeadMinutes),
  };
}

export function normalizeOptionalSelfDeliveryTiming(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  return normalizeSelfDeliveryTiming(input);
}

export function readIntegrationConfigResponse(data: unknown): AutoPickIntegrationConfig {
  const payload = data && typeof data === "object" ? data as Record<string, unknown> : {};
  const legacyCookie = String(payload.maiyatianCookie || "");
  const maiyatianCookies: MaiyatianCookieAccount[] = Array.isArray(payload.maiyatianCookies)
    ? payload.maiyatianCookies.map((item, index) => {
        const record = item && typeof item === "object" ? item as Record<string, unknown> : {};
        return {
          id: String(record.id || `account-${index + 1}`),
          name: String(record.name || `账号${String.fromCharCode(65 + (index % 26))}`),
          cookie: String(record.cookie || ""),
          enabled: record.enabled !== false,
          lastTestedAt: record.lastTestedAt ? String(record.lastTestedAt) : undefined,
          lastTestStatus: record.lastTestStatus === "success" || record.lastTestStatus === "error" ? record.lastTestStatus : undefined,
          lastTestMessage: record.lastTestMessage ? String(record.lastTestMessage) : undefined,
          shopCount: typeof record.shopCount === "number" ? record.shopCount : undefined,
        };
      })
    : legacyCookie
      ? [{ id: "account-default", name: "账号A", cookie: legacyCookie, enabled: true }]
      : [];

  return {
    pluginBaseUrl: String(payload.pluginBaseUrl || ""),
    inboundApiKey: String(payload.inboundApiKey || ""),
    maiyatianCookie: legacyCookie,
    maiyatianCookies,
    maiyatianShopMappings: Array.isArray(payload.maiyatianShopMappings) ? payload.maiyatianShopMappings.map((item) => {
      const record = item && typeof item === "object" && !Array.isArray(item) ? item as Record<string, unknown> : {};
      return {
        maiyatianShopId: String(record.maiyatianShopId || ""),
        maiyatianShopName: String(record.maiyatianShopName || ""),
        maiyatianShopAddress: String(record.maiyatianShopAddress || ""),
        localShopName: String(record.localShopName || ""),
        cityCode: record.cityCode ? String(record.cityCode) : undefined,
        cityName: record.cityName ? String(record.cityName) : undefined,
        libraryId: record.libraryId ? String(record.libraryId) : undefined,
        libraryName: record.libraryName ? String(record.libraryName) : undefined,
        brushCommission: typeof record.brushCommission === "number" ? record.brushCommission : null,
        selfDeliveryTiming: normalizeOptionalSelfDeliveryTiming(record.selfDeliveryTiming),
        accountId: record.accountId ? String(record.accountId) : undefined,
        accountName: record.accountName ? String(record.accountName) : undefined,
      };
    }) : [],
    selfDeliveryTiming: normalizeSelfDeliveryTiming(payload.selfDeliveryTiming),
    defaultBrushCommission: typeof payload.defaultBrushCommission === "number" ? payload.defaultBrushCommission : 0,
  };
}

export function serializeIntegrationConfig(config: Pick<AutoPickIntegrationConfig, "pluginBaseUrl" | "inboundApiKey" | "maiyatianCookie" | "maiyatianCookies" | "maiyatianShopMappings" | "selfDeliveryTiming" | "defaultBrushCommission">) {
  return JSON.stringify({
    pluginBaseUrl: String(config.pluginBaseUrl || ""),
    inboundApiKey: String(config.inboundApiKey || ""),
    maiyatianCookie: String(config.maiyatianCookie || ""),
    maiyatianCookies: Array.isArray(config.maiyatianCookies) ? config.maiyatianCookies : [],
    maiyatianShopMappings: Array.isArray(config.maiyatianShopMappings) ? config.maiyatianShopMappings.map((item) => ({
      ...item,
      selfDeliveryTiming: normalizeOptionalSelfDeliveryTiming(item.selfDeliveryTiming),
    })) : [],
    selfDeliveryTiming: normalizeSelfDeliveryTiming(config.selfDeliveryTiming),
    defaultBrushCommission: typeof config.defaultBrushCommission === "number" ? config.defaultBrushCommission : 0,
  });
}

export function serializeMaiyatianMappings(config: Pick<AutoPickIntegrationConfig, "maiyatianShopMappings">) {
  return JSON.stringify(Array.isArray(config.maiyatianShopMappings) ? config.maiyatianShopMappings : []);
}

export function getSyncErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "");
  const normalized = message.trim();

  if (!normalized) {
    return "批量同步失败";
  }

  if (normalized.includes("Provided Date object is invalid") || normalized.includes("orderTime")) {
    return "批量同步失败：部分订单时间格式异常，请重试；如果持续出现，我已经保留了详细日志可继续排查。";
  }

  if (normalized.length > 180) {
    return "批量同步失败：服务端返回了过长的底层错误，详细原因已写入控制台日志。";
  }

  return normalized;
}

export function formatTimingNumber(value: number) {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1);
}

export function formatSelfDeliveryTimingLabel(timing: ReturnType<typeof createDefaultSelfDeliveryTiming>) {
  return `${formatTimingNumber(timing.pickupMinutes)} + 距离 × ${formatTimingNumber(timing.minutesPerKm)} + ${formatTimingNumber(timing.riderUpstairsMinutes)}`;
}

export function CustomerTypeBadge({
  type,
  title,
  onOpenHistory,
  className,
  iconOnly = false,
}: {
  type: NonNullable<AutoPickOrder["customerType"]>;
  title?: string;
  onOpenHistory?: () => void;
  className?: string;
  iconOnly?: boolean;
}) {
  const isNew = type === "new";
  const Icon = isNew ? UserRoundPlus : UserRoundCheck;
  const badgeClassName = cn(
    "inline-flex h-[22px] shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold leading-none max-sm:w-[22px] max-sm:justify-center max-sm:px-0",
    isNew
      ? "bg-amber-500/15 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"
      : "bg-teal-500/12 text-teal-800 dark:bg-teal-400/15 dark:text-teal-300",
    iconOnly && "w-[22px] justify-center px-0",
    className,
  );
  const label = <><Icon size={12} aria-hidden="true" /><span className={iconOnly ? "sr-only" : "max-sm:sr-only"}>{isNew ? "新客" : "老客"}</span></>;
  if (!onOpenHistory) return <span className={badgeClassName} title={title}>{label}</span>;

  return (
    <button
      type="button"
      className={cn(badgeClassName, "cursor-pointer transition-colors hover:bg-teal-500/22 focus-visible:outline-2 focus-visible:outline-teal-500 dark:hover:bg-teal-400/25")}
      title={title}
      aria-label="查看老客历史订单"
      onClick={(event) => {
        event.stopPropagation();
        onOpenHistory();
      }}
    >
      {label}
      <ChevronRight size={11} className="max-sm:hidden" aria-hidden="true" />
    </button>
  );
}

export function removeYear(timeStr?: string | null) {
  if (!timeStr) return "-";
  const trimmed = timeStr.trim();
  if (/^\d{4}[-/]/.test(trimmed)) {
    return trimmed.substring(5).replace("T", " ").replace(/\.\d+Z$/, "").replace(/Z$/, "");
  }
  return trimmed;
}

export function toCurrency(value: number | null | undefined) {
  const amount = Number(value || 0) / 100;
  return `¥${amount.toFixed(2)}`;
}

export function OrderTimingBadge({ label, time, tone = "neutral", title, actualDeliveryTime, compact = false, icon, className }: {
  label: ReactNode;
  time?: string | null;
  tone?: "neutral" | "complete" | "late" | "pending";
  title?: string;
  actualDeliveryTime?: string | null;
  compact?: boolean;
  icon?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const badgeClassName = cn(
      "inline-flex min-h-6 min-w-0 max-w-full rounded-full px-2 py-1 text-[11px] leading-4",
      (!compact || icon) && "gap-1.5",
      icon ? "items-center" : "items-baseline",
      tone === "late"
        ? "bg-rose-500/10 text-rose-700 dark:text-rose-300"
        : tone === "complete"
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : tone === "pending"
            ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
            : "bg-foreground/5 text-muted-foreground",
      className,
  );
  const content = (
    <>
      {icon ? <span className="shrink-0" aria-hidden="true">{icon}</span> : null}
      <span className={cn("shrink-0", tone !== "neutral" && "font-semibold")}>{label}</span>
      {time ? <span className="font-medium tabular-nums">{time}</span> : null}
    </>
  );

  if (!actualDeliveryTime) {
    return <span title={title} className={badgeClassName}>{content}</span>;
  }

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={cn(
            badgeClassName,
            "cursor-pointer motion-safe:transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
            tone === "late"
              ? "hover:bg-rose-500/20 focus-visible:outline-rose-500"
              : "hover:bg-emerald-500/20 focus-visible:outline-emerald-500",
          )}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setOpen(true);
          }}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse") setOpen(false);
          }}
          onClick={(event) => {
            event.stopPropagation();
            if (event.detail > 0 && event.nativeEvent instanceof PointerEvent && event.nativeEvent.pointerType === "mouse") {
              event.preventDefault();
            }
          }}
        >
          {content}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="实际送达时间"
          side="top"
          sideOffset={6}
          collisionPadding={12}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => event.preventDefault()}
          className="pointer-events-none z-[100002] flex flex-wrap items-baseline gap-x-2 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs text-foreground shadow-lg dark:border-white/10 dark:bg-[#171d2a]"
        >
          <span className="text-muted-foreground">实际送达</span>
          <span className="font-mono font-semibold tabular-nums">{actualDeliveryTime}</span>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function getProductCostComposition(item: NonNullable<AutoPickOrder["productCostBreakdown"]>[number]) {
  if (item.costComposition) return item.costComposition;

  const batches = Array.isArray(item.batches) ? item.batches : [];
  const availableBatches = Array.isArray(item.availableBatches) ? item.availableBatches : [];
  if (batches.length === 0 || availableBatches.length === 0) return null;

  const baseCostByBatchId = new Map(
    availableBatches.map((batch) => [batch.purchaseOrderItemId, Number(batch.costPrice || 0)] as const)
  );
  let quantity = 0;
  let baseTotal = 0;
  const feeLabels = new Set<string>();
  for (const batch of batches) {
    const baseUnitCost = baseCostByBatchId.get(batch.purchaseOrderItemId);
    const availableBatch = availableBatches.find((candidate) => candidate.purchaseOrderItemId === batch.purchaseOrderItemId);
    const batchQuantity = Math.max(0, Number(batch.quantity || 0));
    if (baseUnitCost === undefined || batchQuantity <= 0) return null;
    if (availableBatch?.feeLabel) feeLabels.add(availableBatch.feeLabel);
    quantity += batchQuantity;
    baseTotal += baseUnitCost * batchQuantity;
  }
  if (quantity <= 0) return null;

  const baseUnitCost = Math.round((baseTotal / quantity) * 100);
  const additionalFee = Math.round(Number(item.unitCost || 0) - baseUnitCost);
  if (additionalFee <= 0) return null;
  const feeLabel = feeLabels.size === 1 ? Array.from(feeLabels)[0] : "费用分摊";
  return { baseUnitCost, additionalFee, feeLabel };
}

function getDisplayText(value: string | null | undefined) {
  const text = String(value || "").trim();
  return text || "-";
}

export function formatPercent(value: number | null | undefined) {
  const rate = Number(value || 0);
  return `${(rate * 100).toFixed(1)}%`;
}

export function getCommissionDisplay(value: number | null | undefined) {
  const amount = Number(value || 0);
  return {
    label: "佣金",
    value: toCurrency(amount),
  };
}

export function getExpectedIncome(
  expectedIncome: number | null | undefined,
  actualPaid: number | null | undefined,
  platformCommission: number | null | undefined,
  platform?: string | null
) {
  const directIncome = Number(expectedIncome);
  const paid = Number(actualPaid || 0);
  const isOffline = platform === "线下交易" || String(platform || "").toLowerCase() === "other";

  if (isOffline) {
    if (Number.isFinite(directIncome) && directIncome > 0) {
      return directIncome;
    }
    return Math.max(0, paid);
  }

  if (Number.isFinite(directIncome)) {
    return directIncome;
  }
  const commission = Number(platformCommission || 0);
  return paid - commission;
}

export function getDeliveryFee(delivery: unknown, order?: { isMainSystemSelfDelivery?: boolean; rawPayload?: unknown } | null) {
  return readDeliveryFeeFromValue(delivery, order?.rawPayload ?? order?.isMainSystemSelfDelivery);
}

export function summarizeOrders(orders: AutoPickOrder[]) {
  const normalizeProfitPlatform = (value?: string | null) => {
    const raw = String(value || "").trim();
    const lower = raw.toLowerCase();
    if (raw.includes("美团") || lower.includes("meituan") || lower === "shangou") return "美团";
    if (raw.includes("京东") || lower.includes("jd") || lower === "daojia") return "京东";
    if (raw.includes("淘宝") || raw.includes("天猫") || lower === "taobao" || lower === "ebai") return "淘宝";
    if (raw.includes("抖店") || raw.includes("抖音") || lower === "doudian" || lower === "douyin") return "抖店";
    return "线下交易";
  };
  return orders.reduce((acc, order) => {
    const isFullyRefunded = isOrderFullyRefunded(order);
    if (!isCancelledStatus(order.status) && !isDeletedStatus(order.status) && !isFullyRefunded) {
      const isOffline = order.platform === "线下交易" || String(order.platform || "").toLowerCase() === "other";
      const expectedIncome = Math.max(0, getExpectedIncome(order.expectedIncome, order.actualPaid, order.platformCommission, order.platform));
      const actualPaid = isOffline && (!order.actualPaid || Number(order.actualPaid) <= 0) && expectedIncome > 0
        ? expectedIncome
        : Math.max(0, Number(order.actualPaid || 0));
      acc.receivedAmount += expectedIncome;
      if (order.isMainSystemSelfDelivery) {
        acc.brushReceivedAmount += expectedIncome;
        acc.brushPaidAmount += actualPaid;
      } else {
        acc.realReceivedAmount += expectedIncome;
        acc.realPaidAmount += actualPaid;
      }
      acc.platformCommission += Number(order.platformCommission || 0);
      acc.validOrderCount += 1;
      const deliveryFee = getDeliveryFee(order.delivery, order);
      acc.totalDeliveryFee += deliveryFee;

      const platform = order.platform || "其他";
      if (!acc.platformReceived[platform]) {
        acc.platformReceived[platform] = { amount: 0, count: 0 };
      }
      acc.platformReceived[platform].amount += expectedIncome;
      acc.platformReceived[platform].count += 1;

      const orderPureProfit = typeof order.pureProfit === "number" && Number.isFinite(order.pureProfit) ? order.pureProfit : 0;
      acc.pureProfit += orderPureProfit;
      if (!acc.platformProfit[platform]) {
        acc.platformProfit[platform] = { amount: 0, count: 0 };
      }
      acc.platformProfit[platform].amount += orderPureProfit;
      acc.platformProfit[platform].count += 1;

      const shopName = String(order.matchedShopName || "未绑定店铺").trim() || "未绑定店铺";
      const shopKey = order.matchedShopName ? shopName : "unmatched";
      if (!acc.shopProfit[shopKey]) {
        acc.shopProfit[shopKey] = {
          id: null,
          name: shopName,
          amount: 0,
          count: 0,
          deliveryFee: 0,
          productCost: 0,
          platformCommission: 0,
          platformProfit: {},
        };
      }
      acc.shopProfit[shopKey].amount += orderPureProfit;
      acc.shopProfit[shopKey].count += 1;
      acc.shopProfit[shopKey].deliveryFee += deliveryFee;
      acc.shopProfit[shopKey].productCost += Math.max(0, Number(order.productCost || 0));
      acc.shopProfit[shopKey].platformCommission += Number(order.platformCommission || 0);
      const profitPlatform = normalizeProfitPlatform(order.platform);
      acc.shopProfit[shopKey].platformProfit[profitPlatform] = (acc.shopProfit[shopKey].platformProfit[profitPlatform] || 0) + orderPureProfit;

      if (deliveryFee > 0) {
        acc.platformDelivery[platform] = (acc.platformDelivery[platform] || 0) + deliveryFee;
      }
    } else {
      const platformStr = String(order.platform || "").trim().toLowerCase();
      const deliveryObj = order.delivery && typeof order.delivery === "object" && !Array.isArray(order.delivery)
        ? order.delivery as Record<string, unknown>
        : {};
      const logisticNameStr = String(deliveryObj.logisticName || deliveryObj.logistic_name || "").trim().toLowerCase();
      const isMeituanRelated = platformStr.includes("美团") || platformStr.includes("meituan") ||
                               logisticNameStr.includes("美团") || logisticNameStr.includes("meituan");
      if (order.hasOutbound && !isMeituanRelated) {
        acc.totalDeliveryFee += getDeliveryFee(order.delivery, order);
      }
    }
    acc.itemCount += getItemCount(getVisibleOrderItems(order.items));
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
    shopProfit: {} as Record<string, { id: string | null; name: string; amount: number; count: number; deliveryFee: number; productCost: number; platformCommission: number; platformProfit: Record<string, number> }>,
  });
}

export function getOrderActionErrorMessage(raw: unknown) {
  const reason = String(raw || "").trim();

  switch (reason) {
    case "target-order-card-not-found":
    case "target-order-container-not-found":
      return "当前没有找到这张订单，请先确认订单仍在可操作列表中。";
    case "target-order-not-in-detail":
      return "当前读取到的订单详情和目标订单不一致，请刷新后重试。";
    case "maiyatian-confirm-page-not-found":
    case "not-confirm-page":
      return "当前不在可操作状态，请先确认麦芽田订单页状态。";
    case "self-delivery-option-not-found":
      return "当前订单没有找到自配送入口。";
    case "complete-delivery-button-not-found":
      return "当前订单没有找到完成配送按钮。";
    case "command-already-running":
      return "当前有其他命令正在执行，请稍后再试。";
    case "complete-delivery-api-not-implemented":
      return "完成配送接口还没完全迁进主系统，这一步我还在补。";
    case "picking-not-completed":
      return "当前订单还没完成拣货，暂时不能执行这个操作。";
    case "Order already completed":
      return "订单已完成，不需要重复操作。";
    case "Order already cancelled":
      return "订单已取消，不需要继续处理。";
    case "Order already deleted":
      return "订单已删除，不需要继续处理。";
    case "Pickup order does not require self delivery":
      return "到店自取订单不需要发起自配送。";
    case "该订单已生成出库单":
      return "这张订单已经生成过出库单了。";
    case "已删除订单不能生成出库":
      return "已删除订单不能生成出库。";
    case "已取消订单不能生成出库":
      return "已取消订单不能生成出库。";
    case "Non-pickup order does not require pickup complete":
      return "这不是到店自取订单，不需要完成自提。";
    case "订单未完成，暂时不能同步刷单":
      return "订单还没完成，暂时不能同步刷单。";
    case "订单商品还没匹配到系统商品，暂时不能同步刷单":
      return "订单商品还没匹配到系统商品，暂时不能同步刷单。";
    case "这不是自配送订单，不能同步刷单":
      return "这不是自配送订单，不能同步刷单。";
    case "当前订单不符合刷单同步条件":
      return "当前订单不符合刷单同步条件。";
    default:
      return reason || "操作失败";
  }
}

export function getBrushSyncSkippedReasonText(raw: unknown) {
  const reason = String(raw || "").trim();

  switch (reason) {
    case "not-self-delivery":
      return "非自配送";
    case "not-main-system-self-delivery":
      return "未标记刷单";
    case "order-not-completed":
      return "订单未完成";
    case "missing-matched-products":
      return "商品未匹配";
    case "order-not-found":
      return "订单不存在";
    default:
      return reason || "";
  }
}

export function getAutoPickSyncSkippedReasonText(raw: unknown) {
  const reason = String(raw || "").trim();

  if (!reason) {
    return "";
  }

  if (reason.startsWith("missing or invalid fields:")) {
    const rawFields = reason.slice("missing or invalid fields:".length).trim();
    const fields = rawFields
      .split(",")
      .map((field) => field.trim())
      .filter(Boolean)
      .map((field) => {
        switch (field) {
          case "platform":
            return "平台";
          case "orderNo":
            return "订单号";
          case "orderTime":
            return "下单时间";
          case "userAddress":
            return "收货地址";
          case "id":
            return "订单 ID";
          case "items":
            return "商品项";
          default:
            return field;
        }
      });

    return fields.length > 0 ? `缺少或无效字段：${fields.join("、")}` : "订单字段不完整";
  }

  switch (reason) {
    case "payload is not an object":
      return "订单数据格式不正确";
    case "payload shape is invalid":
      return "订单数据结构不正确";
    default:
      return reason;
  }
}


export function getDisplayStatus(order: Pick<AutoPickOrder, "isPickup" | "status" | "platform" | "isPickCompleted"> & Partial<Pick<AutoPickOrder, "outboundMeta" | "refundAmount" | "actualPaid" | "expectedIncome" | "outboundReturnDetails" | "items">>) {
  if (isOrderFullyRefunded(order as any)) {
    return "已取消";
  }
  const normalizedStatus = getBaseAutoPickStatusDisplay(order.status);
  const baseStatus = normalizedStatus === "待处理" ? "处理中" : normalizedStatus;
  if (order.platform === "线下交易") {
    return baseStatus;
  }
  if (!order.isPickup) {
    return baseStatus;
  }

  if (baseStatus === "已取消") return "已取消";
  if (baseStatus === "已删除") return "已删除";
  if (baseStatus === "已完成") return "已取货";
  return "待取货";
}

export function isCompletedStatus(status?: string | null) {
  return isAutoPickOrderCompletedStatus(status);
}

export function isCancelledStatus(status?: string | null) {
  return isAutoPickOrderCancelledStatus(status);
}

export function isDeletedStatus(status?: string | null) {
  return getBaseAutoPickStatusDisplay(status) === "已删除";
}

export function isTerminalStatus(status?: string | null) {
  return isAutoPickOrderTerminalStatus(status);
}

export function isDeliveringStatus(status?: string | null) {
  return isAutoPickOrderDeliveringStatus(status);
}

export function isAbnormalStatus(status?: string | null) {
  return isAutoPickOrderAbnormalStatus(status);
}

export function isBrushSyncEligibleOrder(order: Pick<AutoPickOrder, "status" | "isPickup" | "isMainSystemSelfDelivery">) {
  return isCompletedStatus(order.status) && !order.isPickup && !order.isMainSystemSelfDelivery;
}

export function getStatusTone(display: string) {
  if (display === "异常") {
    return {
      badge: "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-400",
      dot: "bg-rose-500",
      soft: "bg-rose-500/8 text-rose-700 dark:text-rose-300",
    };
  }

  if (display === "已取消") {
    return {
      badge: "border-slate-500/15 bg-slate-500/10 text-slate-600 dark:text-slate-400",
      dot: "bg-slate-500",
      soft: "bg-slate-500/8 text-slate-600 dark:text-slate-300",
    };
  }

  if (display === "已删除") {
    return {
      badge: "border-zinc-500/15 bg-zinc-500/10 text-zinc-700 dark:text-zinc-400",
      dot: "bg-zinc-500",
      soft: "bg-zinc-500/8 text-zinc-700 dark:text-zinc-300",
    };
  }

  if (display === "已完成" || display === "已取货") {
    return {
      badge: "border-sky-500/15 bg-sky-500/10 text-sky-700 dark:text-sky-400",
      dot: "bg-sky-500",
      soft: "bg-sky-500/8 text-sky-700 dark:text-sky-300",
    };
  }

  if (display === "配送中") {
    return {
      badge: "border-sky-500/15 bg-sky-500/10 text-sky-700 dark:text-sky-400",
      dot: "bg-sky-500",
      soft: "bg-sky-500/8 text-sky-700 dark:text-sky-300",
    };
  }

  return {
    badge: "border-amber-500/15 bg-amber-500/10 text-amber-700 dark:text-amber-400",
    dot: "bg-amber-500",
    soft: "bg-amber-500/8 text-amber-700 dark:text-amber-300",
  };
}

export function hasAutoCompleteFailure(order: Pick<AutoPickOrder, "autoCompleteJobStatus">) {
  return String(order.autoCompleteJobStatus || "").trim().toLowerCase() === "failed"
    || String(order.autoCompleteJobStatus || "").trim().toUpperCase() === "FAILED";
}

export function hasAutoOutboundFailure(order: Pick<AutoPickOrder, "autoOutboundStatus" | "hasOutbound" | "actualPaid" | "expectedIncome" | "delivery">) {
  if (order.hasOutbound) {
    return false;
  }
  const deliveryFee = getDeliveryFee(order.delivery);
  const isPureDeliveryFeeOrder = Number(order.actualPaid || 0) <= 0 && Number(order.expectedIncome || 0) <= 0 && deliveryFee > 0;
  if (isPureDeliveryFeeOrder) {
    return false;
  }
  return String(order.autoOutboundStatus || "").trim().toLowerCase() === "failed";
}

export function shouldShowAutoOutboundRecovery(order: Pick<AutoPickOrder, "autoOutboundStatus" | "hasOutbound" | "actualPaid" | "expectedIncome" | "delivery" | "status">) {
  return hasAutoOutboundFailure(order)
    && getBaseAutoPickStatusDisplay(order.status) !== "已删除"
    && !isCancelledStatus(order.status);
}

export function getAutoOutboundRecoveryTargetItem(order: Pick<AutoPickOrder, "items" | "autoOutboundError">) {
  const errorText = order.autoOutboundError || "";
  const unmatchedItems = (order.items || []).filter((item) => {
    const rawPayload = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
      ? item.rawPayload as Record<string, unknown>
      : {};
    const isIgnored = rawPayload.ignoreOutbound === true
      || rawPayload.isManualIgnored === true
      || (item.matchedProduct as (AutoPickOrderItem["matchedProduct"] & { ignoreOutbound?: boolean }))?.ignoreOutbound === true;
    const isUnmatched = !item.matchedProduct
      || (item.matchedProduct as any).isUnmatched === true
      || (!item.matchedProduct.productId && (!item.matchedProduct.shopProductId || item.matchedProduct.shopProductId === item.id));
    return !isIgnored && isUnmatched;
  });

  return unmatchedItems.find((item) => (
    Boolean(item.productNo && errorText.includes(item.productNo))
    || Boolean(item.platformSkuId && errorText.includes(item.platformSkuId))
    || Boolean(item.productName && errorText.includes(item.productName))
  )) || unmatchedItems[0] || null;
}

export function getAutoOutboundRecoveryMessage(error?: string | null, hasPurchaseShortcut = false) {
  if (/库存不足|insufficient-stock/i.test(error || "")) {
    return hasPurchaseShortcut
      ? "库存不足。请点击商品名前的采购图标创建采购单，确认入库后再重试出库。"
      : "库存不足。请通过系统采购流程完成入库后，再重试出库。";
  }
  if (/成本缺失|缺少成本/.test(error || "")) {
    return "商品成本缺失。请补录采购成本后，再重试出库。";
  }
  if (/匹配冲突|无法唯一关联/.test(error || "")) {
    return "店铺商品匹配冲突。请核对并重新匹配后，再重试出库。";
  }
  if (/匹配失败|未匹配|无法关联|商品.*已不可用/.test(error || "")) {
    return "店铺商品匹配失败。请重新匹配正确的店铺商品后，再重试出库。";
  }
  return "自动出库异常。请点击「出库待处理」重试。";
}

export function isPureManualOfflineOrder(order: { platform?: string | null; orderNo?: string | null; sourceId?: string | null; rawPayload?: unknown }) {
  const rawPayload = order.rawPayload && typeof order.rawPayload === "object" && !Array.isArray(order.rawPayload)
    ? order.rawPayload as Record<string, unknown>
    : {};
  const systemMeta = rawPayload.systemMeta && typeof rawPayload.systemMeta === "object" && !Array.isArray(rawPayload.systemMeta)
    ? rawPayload.systemMeta as Record<string, unknown>
    : {};
  if (rawPayload.isManualOffline === true || systemMeta.isManualOffline === true) {
    return true;
  }
  const orderNo = String(order.orderNo || "").trim();
  const sourceId = String(order.sourceId || "").trim();
  if (orderNo.startsWith("OFFLINE-") || sourceId.startsWith("OFFLINE-")) {
    return true;
  }
  return false;
}

export function getPlatformBadgeMeta(platform?: string | null, rawPayload?: unknown) {
  const text = String(platform || "").trim();
  const normalized = text.toLowerCase();

  const raw = rawPayload && typeof rawPayload === "object" && !Array.isArray(rawPayload)
    ? rawPayload as Record<string, unknown>
    : {};
  const isManualOffline = raw.isManualOffline === true || (raw.systemMeta as any)?.isManualOffline === true;

  if (isManualOffline || normalized === "线下交易") {
    return {
      iconSrc: "/platform/wechat.svg",
      iconAlt: "线下交易",
    };
  }

  if (normalized.includes("美团") || normalized.includes("meituan") || normalized === "shangou") {
    return {
      iconSrc: "/platform/美团.svg",
      iconAlt: "美团",
    };
  }

  if (normalized.includes("京东") || normalized.includes("jd") || normalized === "daojia") {
    return {
      iconSrc: "/platform/京东.svg",
      iconAlt: "京东",
    };
  }

  if (normalized.includes("淘宝") || normalized.includes("taobao") || normalized === "ebai") {
    return {
      iconSrc: "/platform/淘宝.svg",
      iconAlt: "淘宝",
    };
  }

  if (normalized.includes("抖店") || normalized.includes("抖音") || normalized === "doudian" || normalized === "douyin") {
    return {
      iconSrc: "/platform/doudian.svg",
      iconAlt: "抖店",
    };
  }

  return {
    iconSrc: "/platform/其他.svg",
    iconAlt: text === "other" ? "其他平台" : (text || "其他平台"),
  };
}

export function isJdOrder(platform?: string | null, channelTag?: string | null) {
  const p = String(platform || "").trim().toLowerCase();
  const c = String(channelTag || "").trim().toLowerCase();
  return p === "jd" || p.includes("jingdong") || p.includes("jddj") || p.includes("京东") || c === "daojia";
}

export function isMeituanOrder(platform?: string | null, channelTag?: string | null) {
  const p = String(platform || "").trim().toLowerCase();
  const c = String(channelTag || "").trim().toLowerCase();
  return p.includes("美团") || p.includes("meituan") || p === "shangou" || c === "shangou";
}

export function isTaobaoOrder(platform?: string | null, channelTag?: string | null) {
  const p = String(platform || "").trim().toLowerCase();
  const c = String(channelTag || "").trim().toLowerCase();
  return p.includes("淘宝") || p.includes("天猫") || p === "taobao" || p === "ebai" || c === "taobao" || c === "ebai";
}

export function isDoudianOrder(platform?: string | null, channelTag?: string | null) {
  const p = String(platform || "").trim().toLowerCase();
  const c = String(channelTag || "").trim().toLowerCase();
  return p.includes("抖店") || p.includes("抖音") || p === "doudian" || p === "douyin" || c === "doudian" || c === "douyin";
}

function readGoodsExtraRecord(rawPayload: Record<string, unknown>) {
  const goodsExtra = rawPayload.goods_extra || rawPayload.goodsExtra;
  if (typeof goodsExtra === "string") {
    try {
      const parsed = JSON.parse(goodsExtra);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {};
    } catch {
      return {};
    }
  }
  return goodsExtra && typeof goodsExtra === "object" && !Array.isArray(goodsExtra)
    ? goodsExtra as Record<string, unknown>
    : {};
}

function readDisplaySourceId(item: AutoPickOrderItem, platform?: string | null, channelTag?: string | null) {
  const platformSkuId = String(item.platformSkuId || "").trim();
  if (platformSkuId) {
    return platformSkuId;
  }

  const rawPayload = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
    ? item.rawPayload as Record<string, unknown>
    : {};
  if (isMeituanOrder(platform, channelTag)) {
    const goodsExtra = readGoodsExtraRecord(rawPayload);
    return String(goodsExtra.original_sku_id || "").trim();
  }
  if (isTaobaoOrder(platform, channelTag)) {
    return String(rawPayload.sku_id || rawPayload.skuId || "").trim();
  }
  if (isDoudianOrder(platform, channelTag)) {
    return String(
      rawPayload.sku_id
      || rawPayload.skuId
      || rawPayload.source_id
      || rawPayload.sourceId
      || ""
    ).trim();
  }
  return String(
    item.productNo
    || rawPayload.source_id
    || rawPayload.sourceId
    || ""
  ).trim();
}

function getPushedOrderItemName(raw: Record<string, unknown>) {
  return String(raw.goods_name || raw.product_name || raw.productName || raw.title || raw.name
    || raw.food_name || raw.item_name || raw.sku_name || raw.skuName || raw.wareName
    || raw.item_title || raw.auction_title || "").trim();
}

function getPlatformOrderItemDisplay(item: AutoPickOrderItem, platform: string) {
  if (isManualDeliveryPlaceholderItem(item)) return undefined;
  const raw = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
    ? item.rawPayload as Record<string, unknown>
    : {};
  const isPlatformOrder = item.platformImage || isMeituanOrder(platform) || isJdOrder(platform)
    || isTaobaoOrder(platform) || isDoudianOrder(platform);
  if (!isPlatformOrder) return undefined;

  const originalThumb = item.thumb && item.thumb !== item.matchedProduct?.image ? item.thumb : null;
  const thumbnail = item.platformImage
    ? (item.thumb || item.platformImage)
    : item.platformImage === null ? null : (originalThumb || readPushedOrderItemImage(raw));
  return {
    name: getPushedOrderItemName(raw) || item.productName || "未命名商品",
    sku: String(raw.sku_code || raw.skuCode || item.productNo || "").trim(),
    quantity: Math.max(1, Number(item.quantity) || 1),
    image: thumbnail,
    originalImage: item.platformImage || thumbnail,
  };
}

export function getOrderItemDisplay(item: AutoPickOrderItem, platform?: string | null, channelTag?: string | null) {
  const matchedProduct = item.matchedProduct;
  const platformThumbnail = isMeituanOrder(platform, channelTag) ? item.thumb : null;
  const rawPayload = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
    ? item.rawPayload as Record<string, unknown>
    : {};
  const isManualDeliveryPlaceholder =
    String(item.productNo || "").trim() === MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NO
    || rawPayload.isManualDeliveryPlaceholder === true
    || String(item.productName || "").trim() === MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NAME;
  const sourceId = readDisplaySourceId(item, platform, channelTag);
  const rawNameCandidate = getPushedOrderItemName(rawPayload);
  const rawThumbCandidate = readPushedOrderItemImage(rawPayload);

  const realResolvedName = (matchedProduct?.name && matchedProduct.name !== MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NAME ? matchedProduct.name : "")
    || (item.productName && item.productName !== MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NAME ? item.productName : "")
    || (rawNameCandidate && rawNameCandidate !== MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NAME ? rawNameCandidate : "");

  return {
    name: realResolvedName || (isManualDeliveryPlaceholder ? "可添加发货货品" : item.productName) || "未命名商品",
    productId: matchedProduct?.productId,
    shopProductId: matchedProduct?.shopProductId,
    shopName: matchedProduct?.shopName,
    sku: matchedProduct?.sku || (isManualDeliveryPlaceholder && !realResolvedName ? "不加则只记配送费" : item.productNo) || "-",
    shopProductSku: matchedProduct?.sku,
    image: matchedProduct?.image || platformThumbnail || item.thumb || rawThumbCandidate,
    quantity: Math.max(1, Number((matchedProduct as any)?.quantity || item.quantity || 1) || 1),
    costPrice: matchedProduct?.costPrice ?? null,
    estimatedPurchaseCost: matchedProduct?.estimatedPurchaseCost,
    costSource: matchedProduct?.costSource,
    stock: matchedProduct?.stock,
    stockShopName: matchedProduct?.stockShopName,
    sourceId: isManualDeliveryPlaceholder && !realResolvedName ? undefined : sourceId || undefined,
    optionalMatch: isManualDeliveryPlaceholder && !realResolvedName,
    displayType: undefined as "composite" | "accessory" | undefined,
  };
}

export function getExpandedOrderItemDisplays(item: AutoPickOrderItem, platform?: string | null, channelTag?: string | null) {
  const matchedProduct = item.matchedProduct;
  const sourceId = readDisplaySourceId(item, platform, channelTag);
  const platformThumbnail = isMeituanOrder(platform, channelTag) ? item.thumb : null;
  const isPlatformOrder = isMeituanOrder(platform, channelTag)
    || isJdOrder(platform)
    || isTaobaoOrder(platform)
    || isDoudianOrder(platform);

  if (Array.isArray(item.displayItems) && item.displayItems.length > 0) {
    const displayItems = item.displayItems;
    const isCompositeOrMulti = displayItems.length > 1
      || item.matchedProduct?.isCompositeMatch === true
      || displayItems.some((d) => d.displayType === "composite" || d.displayType === "accessory");

    return displayItems.map((displayItem, index) => ({
      name: displayItem.name || (item.productName !== MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NAME ? item.productName : "") || "未命名商品",
      productId: displayItem.productId,
      shopProductId: displayItem.shopProductId,
      shopName: displayItem.shopName,
      sku: displayItem.sku || matchedProduct?.sku || (isPlatformOrder ? "-" : item.productNo) || "-",
      shopProductSku: displayItem.shopProductSku,
      image: isCompositeOrMulti
        ? (displayItem.image || null)
        : (displayItem.image || (index === 0 ? platformThumbnail : null) || null),
      quantity: displayItem.quantity,
      costPrice: displayItem.costPrice ?? null,
      estimatedPurchaseCost: displayItem.estimatedPurchaseCost,
      costSource: displayItem.costSource,
      stock: displayItem.stock,
      stockShopName: displayItem.stockShopName,
      sourceId: (displayItem as any).sourceId || undefined,
      displayType: displayItem.displayType,
    }));
  }

  return [getOrderItemDisplay(item, platform, channelTag)];
}

const MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NO = "__manual_delivery_placeholder__";
const MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NAME = "手工配送占位商品";

function isManualDeliveryPlaceholderItem(item: AutoPickOrderItem) {
  const rawPayload = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
    ? item.rawPayload as Record<string, unknown>
    : {};

  return String(item.productNo || "").trim() === MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NO
    || rawPayload.isManualDeliveryPlaceholder === true
    || String(item.productName || "").trim() === MANUAL_DELIVERY_PLACEHOLDER_PRODUCT_NAME;
}

function isUnmatchedOrIgnoredItem(item: AutoPickOrderItem) {
  const rawPayload = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
    ? item.rawPayload as Record<string, unknown>
    : {};
  const isIgnored = rawPayload.ignoreOutbound === true
    || rawPayload.isManualIgnored === true
    || (item.matchedProduct as any)?.ignoreOutbound === true;
  if (isIgnored) {
    return true;
  }
  const hasDisplayItems = Array.isArray(item.displayItems) && item.displayItems.length > 0;
  return isManualDeliveryPlaceholderItem(item) && !item.matchedProduct && !hasDisplayItems;
}

function getVisibleOrderItems(items: AutoPickOrderItem[]) {
  return (items || []).filter((item) => !isUnmatchedOrIgnoredItem(item));
}

function resolveCancelReasonFromDetails(cancelDetails: unknown) {
  if (!Array.isArray(cancelDetails) || cancelDetails.length === 0) return "";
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
    .join("：");
}

export function getCancelReason(order: Pick<AutoPickOrder, "cancelReason" | "rawPayload"> & { cancelDetails?: unknown }) {
  const direct = String(order.cancelReason || "").trim();
  if (direct) return direct;
  if (order.cancelDetails) {
    const fromDetails = resolveCancelReasonFromDetails(order.cancelDetails);
    if (fromDetails) return fromDetails;
  }
  const rawPayload = readRecord(order.rawPayload);
  if (!rawPayload) return "";
  return String(rawPayload.cancelReason || rawPayload.cancel_reason || rawPayload.cancel_note || rawPayload.cancelNote || rawPayload.reject_reason || rawPayload.rejectReason || "").trim()
    || resolveCancelReasonFromDetails(rawPayload.cancelDetails || rawPayload.cancel_details);
}

function readRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

function isUnsupportedCustomerTypePayload(rawPayload: unknown): boolean {
  if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
    return false;
  }

  const root = readRecord(rawPayload);
  if (!root) return false;

  const checkRecord = (record: Record<string, unknown>): boolean => {
    const channelTag = String(
      record.channel_tag ||
      record.channelTag ||
      record.source_tag ||
      record.sourceTag ||
      record.goods_channel_tag ||
      record.goodsChannelTag ||
      ""
    ).trim().toLowerCase();
    const platform = String(record.platform || "").trim().toLowerCase();
    const orderCopy = String(record.order_copy || record.orderCopy || "");
    const isTaobao = (
      channelTag === "ebai" ||
      channelTag === "taobao" ||
      platform === "淘宝" ||
      platform.includes("淘宝") ||
      orderCopy.includes("淘宝闪购") ||
      orderCopy.includes("淘宝")
    );
    const isJD = (
      channelTag === "daojia" ||
      platform === "京东" ||
      platform.includes("京东") ||
      platform.includes("jd") ||
      orderCopy.includes("京东")
    );
    return isTaobao || isJD;
  };

  if (checkRecord(root)) return true;
  for (const candidate of [
    root.data,
    root.order,
    root.orderInfo,
    root.order_info,
    root.payload,
    root.rawPayload,
    root.raw_payload,
    root.detail,
    root.detailData,
    root.detail_data,
  ]) {
    const nested = readRecord(candidate);
    if (nested && checkRecord(nested)) return true;
  }
  return false;
}

function readCustomerTypeFromOrderPayload(rawPayload: unknown): "new" | "returning" | null {
  if (isUnsupportedCustomerTypePayload(rawPayload)) {
    return null;
  }
  const readTypeFromRecord = (record: Record<string, unknown>): "new" | "returning" | null => {
    const fee = readRecord(record.fee);
    const candidates = [
      record.customerType,
      record.customer_type,
      record.userType,
      record.user_type,
      record.buyerType,
      record.buyer_type,
      record.isFirst,
      record.is_first,
      fee?.isFirst,
      fee?.is_first,
    ];

    for (const candidate of candidates) {
      const value = String(candidate ?? "").trim().toLowerCase();
      if (!value) continue;
      if (["1", "true", "yes", "new", "first", "first_order", "new_customer"].includes(value) || value.includes("新客")) {
        return "new";
      }
      if (["0", "false", "no", "old", "returning", "repeat", "regular"].includes(value) || value.includes("老客")) {
        return "returning";
      }
    }

    const extras = fee?.extras ?? record.extras;
    const extrasText = typeof extras === "string" ? extras : JSON.stringify(extras || "");
    if (/新客|首单|首次/.test(extrasText)) return "new";
    if (/老客|复购/.test(extrasText)) return "returning";
    return null;
  };

  const root = readRecord(rawPayload);
  if (!root) return null;
  const directValue = readTypeFromRecord(root);
  if (directValue) return directValue;

  for (const candidate of [
    root.data,
    root.order,
    root.orderInfo,
    root.order_info,
    root.payload,
    root.rawPayload,
    root.raw_payload,
    root.raw,
    root.original,
    root.originalPayload,
    root.original_payload,
    root.detail,
    root.detailData,
    root.detail_data,
  ]) {
    const nested = readRecord(candidate);
    if (!nested) continue;
    const nestedValue = readTypeFromRecord(nested);
    if (nestedValue) return nestedValue;
  }

  return null;
}

export function canEditOrderExpectedIncome(order: Pick<AutoPickOrder, "platform" | "status">, readOnly: boolean) {
  const isOffline = order.platform === "线下交易" || String(order.platform || "").toLowerCase() === "other";
  return !readOnly && getBaseAutoPickStatusDisplay(order.status) !== "已删除"
    && !isJdOrder(order.platform) && (isOffline || isDoudianOrder(order.platform));
}

function getMatchedProductIds(item: AutoPickOrderItem) {
  const matched = item.matchedProduct;
  if (!matched) {
    return { productId: "", shopProductId: "" };
  }

  const id = String(matched.id || "").trim();
  const productId = String(matched.productId || (matched.sourceType === "product" ? id : "")).trim();
  const shopProductId = String(matched.shopProductId || (matched.sourceType === "shopProduct" ? id : "")).trim();

  return { productId, shopProductId };
}

function getReturnedProductKey(item: AutoPickOrderItem) {
  const { productId, shopProductId } = getMatchedProductIds(item);
  if (shopProductId) return `shop:${shopProductId}`;
  if (productId) return `product:${productId}`;
  return "";
}

export function getOrderSourceLabel(order: AutoPickOrder) {
  return order.matchedShopName || "";
}

export function getFulfillmentLabel(order: Pick<AutoPickOrder, "isPickup">) {
  if (order.isPickup) return "到店自取";
  return "配送上门";
}

export function getOrderTypeLabel(order: Pick<AutoPickOrder, "isSubscribe">) {
  if (order.isSubscribe) return "预约单";
  return "";
}

export function getItemCount(items: AutoPickOrderItem[]) {
  return items.reduce(
    (sum, item) => sum + getExpandedOrderItemDisplays(item).reduce((innerSum, displayItem) => innerSum + displayItem.quantity, 0),
    0
  );
}

export function formatDistanceKm(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(2)} km` : "-";
}

export function formatCompactDateTime(value: string | null | undefined, includeSeconds = false) {
  const text = String(value || "").trim();
  if (!text) return "-";

  const datedRangeMatch = text.match(/((?:\d{4}[-/])?\d{2}[-/]\d{2}\s+\d{1,2}:\d{2}(?::\d{2})?)\s*[-~至]\s*((?:\d{4}[-/])?\d{2}[-/]\d{2}\s+\d{1,2}:\d{2}(?::\d{2})?|\d{1,2}:\d{2}(?::\d{2})?)/);
  if (datedRangeMatch) {
    return `${datedRangeMatch[1]}-${datedRangeMatch[2]}`;
  }

  // 如果包含时间区间，比如 08-24 18:45-19:15 或 18:45-19:15
  const rangeMatch = text.match(/(\d{4}[-/])?(\d{2}[-/]\d{2}\s+)?(\d{1,2}:\d{2}(?::\d{2})?\s*[-~至]\s*\d{1,2}:\d{2}(?::\d{2})?)/);
  if (rangeMatch) {
    const datePart = rangeMatch[2] || "";
    const rangePart = rangeMatch[3];
    return `${datePart}${rangePart}`.trim();
  }

  if (includeSeconds) {
    const clock = text.match(/^(?:\d{4}[-/])?((?:\d{2}[-/]\d{2}\s+)?\d{1,2}:\d{2}(?::\d{2})?)$/);
    if (clock) return clock[1];
    const timestamp = readOrderTimestamp(text);
    if (timestamp) return formatLocalDateTime(timestamp, true).slice(5);
  }

  const date = new Date(text);
  if (!Number.isNaN(date.getTime())) {
    const month = `${date.getMonth() + 1}`.padStart(2, "0");
    const day = `${date.getDate()}`.padStart(2, "0");
    const hours = `${date.getHours()}`.padStart(2, "0");
    const minutes = `${date.getMinutes()}`.padStart(2, "0");
    return `${month}-${day} ${hours}:${minutes}`;
  }

  const match = text.match(/(\d{2}-\d{2}\s+\d{2}:\d{2}|\d{2}:\d{2})/);
  return match?.[1] || text;
}

export function getFilterDateValue(value: string | null | undefined, referenceDate?: string | Date | null) {
  const text = String(value || "").trim();
  if (!text) return "";

  // 麦芽田预约时间常见格式为 MM-DD HH:mm。直接交给 Date 解析会被部分
  // 浏览器当作 2001 年，预约单因此会被错误归入“已逾期”。
  const shortDateMatch = text.match(/^(\d{2})[-/](\d{2})(?:\s|$)/);
  if (shortDateMatch) {
    const reference = referenceDate ? new Date(referenceDate) : new Date();
    const safeReference = Number.isNaN(reference.getTime()) ? new Date() : reference;
    const referenceDateText = formatLocalDate(safeReference);
    let year = Number(referenceDateText.slice(0, 4));
    const month = shortDateMatch[1];
    const day = shortDateMatch[2];
    let candidate = new Date(`${year}-${month}-${day}T00:00:00+08:00`);
    const halfYearMs = 183 * 24 * 60 * 60 * 1000;

    // 预约通常与下单时间相邻；用最近年份兼容 12 月下单、次年 1 月送达。
    if (candidate.getTime() < safeReference.getTime() - halfYearMs) {
      year += 1;
      candidate = new Date(`${year}-${month}-${day}T00:00:00+08:00`);
    } else if (candidate.getTime() > safeReference.getTime() + halfYearMs) {
      year -= 1;
      candidate = new Date(`${year}-${month}-${day}T00:00:00+08:00`);
    }

    return Number.isNaN(candidate.getTime()) ? "" : `${year}-${month}-${day}`;
  }

  const date = new Date(text);
  if (!Number.isNaN(date.getTime())) {
    return formatLocalDate(date);
  }

  const match = text.match(/\d{4}-\d{2}-\d{2}/);
  return match?.[0] || "";
}

export function getProductCostStatusText(order: Pick<AutoPickOrder, "productCostStatus" | "missingCostItemCount">) {
  return getOrderCostStatusText(order);
}

export function shiftTimeMinutes(timeStr: string, deltaMinutes: number): string {
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return timeStr;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  let totalMinutes = hours * 60 + minutes + deltaMinutes;
  totalMinutes = (totalMinutes % 1440 + 1440) % 1440;
  const newHours = Math.floor(totalMinutes / 60);
  const newMinutes = totalMinutes % 60;
  const seconds = match[3] ? `:${match[3]}` : "";
  return `${String(newHours).padStart(2, "0")}:${String(newMinutes).padStart(2, "0")}${seconds}`;
}

function hasDatePrefix(text: string) {
  return /^\d{2}[-/]\d{2}\s+\d{1,2}:\d{2}/.test(text)
    || /^\d{4}[-/]\d{2}[-/]\d{2}\s+\d{1,2}:\d{2}/.test(text);
}

type DeliveryTimingOrder = Pick<AutoPickOrder, "isPickup" | "isSubscribe" | "deliveryDeadline" | "deliveryTimeRange" | "orderTime" | "createdAt" | "rawPayload" | "delivery">
  & { platform?: string | null; channelTag?: string | null };

function readOrderTimestamp(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== "number" && typeof value !== "string") continue;
    const text = String(value).trim();
    if (!/^(?:\d{10}|\d{13}|\d{4}[-/]\d{2}[-/]\d{2}[T ]\d{2}:\d{2}.*)$/.test(text)) continue;
    const date = parseAsShanghaiTime(text);
    if (Number.isFinite(date.getTime()) && date.getTime() > 0) return date;
  }
  return null;
}

function formatDeliveryWindow(start: string, end: string) {
  return `${start}-${start.slice(0, 5) === end.slice(0, 5) ? end.slice(6) : end}`;
}

export function getDeadlineDisplay(order: DeliveryTimingOrder) {
  const deadlineText = String(order.deliveryDeadline || "").trim();
  const rangeText = String(order.deliveryTimeRange || "").trim();
  const isTaobao = isTaobaoOrder(order.platform, order.channelTag);
  const useRangeEnd = isTaobao || isJdOrder(order.platform, order.channelTag);
  const raw = order.rawPayload;
  const rawStart = readOrderTimestamp(raw?.delivery_time, raw?.deliveryTime);
  const rawEnd = readOrderTimestamp(raw?.delivery_end, raw?.deliveryEnd);
  const isMeituan = isMeituanOrder(order.platform, order.channelTag);
  const isSubscribe = Boolean(order.isSubscribe);
  if (!order.isPickup && !order.isSubscribe) {
    const deadline = useRangeEnd ? rawEnd : rawStart;
    if (deadline) return formatLocalDateTime(deadline, true).slice(5);
  }
  if (!order.isPickup && isSubscribe && isMeituan && rawStart) {
    // 美团预约单的送达窗口以麦芽田基准时间向前 10 分钟、向后 20 分钟计算。
    const start = formatLocalDateTime(new Date(rawStart.getTime() - 10 * 60_000), true).slice(5);
    const end = formatLocalDateTime(new Date(rawStart.getTime() + 20 * 60_000), true).slice(5);
    return formatDeliveryWindow(start, end);
  }
  if (!order.isPickup && isSubscribe && rawStart && rawEnd) {
    return formatDeliveryWindow(
      formatLocalDateTime(rawStart, true).slice(5),
      formatLocalDateTime(rawEnd, true).slice(5),
    );
  }
  const text = rangeText || deadlineText;
  if (!/\d{1,2}:\d{2}/.test(text) && !order.isPickup) {
    const timestamp = rawEnd || rawStart;
    if (timestamp && !(isSubscribe && isMeituan)) {
      return formatLocalDateTime(timestamp, true).slice(5);
    }
  }
  if (!text) {
    return "-";
  }

  if (!/\d{1,2}:\d{2}/.test(text)) {
    return "-";
  }

  if (order.isPickup) {
    return text;
  }

  // 尝试提取规范的年-月-日日期前缀
  let datePrefix = "";
  const dateSource = [deadlineText, String(order.orderTime || ""), String(order.createdAt || "")]
    .find((value) => /^\d{2,4}[-/]\d{2}/.test(value)) || "";
  const dateMatch = dateSource.match(/^(\d{4}[-/]\d{2}[-/]\d{2}|\d{2}[-/]\d{2})/);
  if (dateMatch) {
    datePrefix = dateMatch[0] + " ";
  }

  // 美团预约单：美团真实最晚送达时间 = 麦芽田基准时间 + 20分钟，真实时间区间为 30 分钟窗口
  if (isMeituan && isSubscribe) {
    const baseMatch = text.match(/\d{1,2}:\d{2}(?::\d{2})?/);
    if (baseMatch) {
      const baseTime = baseMatch[0];
      const realStart = shiftTimeMinutes(baseTime, -10);
      const realEnd = shiftTimeMinutes(baseTime, 20);
      return `${datePrefix}${realStart}-${realEnd}`;
    }
  }

  // 优先匹配标准时间段，支持跨天的 08-28 23:05-08-29 00:05。
  const rangeMatch = parseDeliveryRangeSegments(text)
    || (isTaobao ? parseDeliveryRangeSegments(deadlineText) : null);
  if (rangeMatch) {
    if (isSubscribe) {
      return hasDatePrefix(rangeMatch.start)
        ? `${rangeMatch.start}-${rangeMatch.end}`
        : `${datePrefix}${rangeMatch.start}-${rangeMatch.end}`;
    }
    const targetTime = useRangeEnd ? rangeMatch.end : rangeMatch.start;
    const rangeDate = rangeMatch.start.match(/^\S+\s+(?=\d{1,2}:\d{2})/)?.[0];
    return hasDatePrefix(targetTime)
      ? targetTime
      : `${rangeDate || datePrefix}${targetTime}`;
  }

  // 如果包含范围分隔符但不是日期短横线，再按普通文本兜底拆分。
  const parts = text.split(/\s*[~至]\s*/);
  if (parts.length > 1) {
    if (isSubscribe) {
      return text;
    }
    const targetSegment = useRangeEnd ? parts[parts.length - 1].trim() : parts[0].trim();
    const timeMatch = targetSegment.match(/\d{1,2}:\d{2}(:\d{2})?/);
    if (timeMatch) {
      return `${datePrefix}${timeMatch[0]}`;
    }
    return `${datePrefix}${targetSegment}`;
  }

  // 兜底：如果只是单一时间
  const timeMatch = (isTaobao && !isSubscribe ? deadlineText : "").match(/\d{1,2}:\d{2}(:\d{2})?/)
    || text.match(/\d{1,2}:\d{2}(:\d{2})?/);
  if (timeMatch) {
    return `${datePrefix}${timeMatch[0]}`;
  }

  const firstTimeMatch = text.match(/^(.*?\d{1,2}:\d{2})/);
  return firstTimeMatch?.[1] ? `${datePrefix}${firstTimeMatch[1].trim()}` : "-";
}

function parseDeliveryClock(text: string, reference: Date, rollToNextDay = false) {
  const match = text.match(/^(?:(?:(\d{4})[-/])?(\d{2})[-/](\d{2})\s+)?(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const [, year, month, day, hour, minute, second] = match;
  const referenceDate = formatLocalDate(reference);
  const referenceYear = Number(referenceDate.slice(0, 4));
  const date = month ? `${year || referenceYear}-${month}-${day}` : referenceDate;
  const clock = `${hour.padStart(2, "0")}:${minute}:${second || "00"}`;
  let result = parseAsShanghaiTime(`${date} ${clock}`);
  if (!Number.isFinite(result.getTime())) return null;

  const dayMs = 86_400_000;
  const difference = result.getTime() - reference.getTime();
  if (month && !year && Math.abs(difference) > 183 * dayMs) {
    const nearestYear = referenceYear + (difference < 0 ? 1 : -1);
    result = parseAsShanghaiTime(`${nearestYear}${date.slice(4)} ${clock}`);
  } else if (!month && rollToNextDay && difference < 0) {
    result = new Date(result.getTime() + dayMs);
  }
  return { date: result, hasSeconds: Boolean(second) };
}

export function getDeliveryCompletion(order: DeliveryTimingOrder, deadlineDisplay: string) {
  const raw = order.rawPayload;
  const completedAt = readOrderTimestamp(
    raw?.delivery?.finished_time, raw?.delivery?.finishedTime, order.delivery?.completedTime,
    raw?.finished_time, raw?.finishedTime,
  );
  if (!completedAt || order.isPickup) return { completedAt, label: null, duration: null, isLate: false };

  const reference = readOrderTimestamp(order.orderTime, order.createdAt) || completedAt;
  const range = parseDeliveryRangeSegments(deadlineDisplay);
  const start = range && parseDeliveryClock(range.start, reference);
  const deadline = range
    ? parseDeliveryClock(range.end, start?.date || reference, true)
    : parseDeliveryClock(deadlineDisplay, reference, true);
  if (!deadline) return { completedAt, label: null, duration: null, isLate: false };

  const completedMs = completedAt.getTime();
  const compareTo = (boundary: NonNullable<ReturnType<typeof parseDeliveryClock>>) => {
    const precisionMs = boundary.hasSeconds ? 1_000 : 60_000;
    return Math.floor(completedMs / precisionMs) - Math.floor(boundary.date.getTime() / precisionMs);
  };

  const deadlineDifference = compareTo(deadline);
  const windowStart = start || deadline;
  const beforeWindow = Boolean(order.isSubscribe) && compareTo(windowStart) < 0;
  const isLate = deadlineDifference > 0 || beforeWindow;
  if (!isLate && (order.isSubscribe || deadlineDifference === 0)) {
    return { completedAt, label: "准时", duration: null, isLate: false };
  }

  const boundary = beforeWindow ? windowStart : deadline;
  const totalSeconds = Math.floor(Math.abs(completedMs - boundary.date.getTime()) / 1_000);
  const totalMinutes = Math.floor(totalSeconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const duration = hours > 0
    ? hours + "小时" + minutes + "分钟"
    : totalMinutes > 0 ? minutes + "分钟" : Math.max(1, totalSeconds) + "秒";
  return { completedAt, label: isLate ? "超时" : "提前", duration, isLate };
}

export function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint: string;
}) {
  return (
    <div className="rounded-[20px] border border-black/8 bg-white/76 px-4 py-3.5 shadow-xs dark:border-white/10 dark:bg-white/5">
      <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
      <div className="mt-2 text-[22px] sm:text-[30px] font-black leading-none tracking-tight text-foreground">{value}</div>
      <p className="mt-2 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

type PromotionPlatformAmounts = {
  amountMeituan: number;
  amountJingdong: number;
  amountTaobao: number;
  amountOther: number;
};

const PROMOTION_PLATFORM_ROWS: { key: keyof PromotionPlatformAmounts; label: string; icon: string }[] = [
  { key: "amountMeituan", label: "美团", icon: "/platform/美团.svg" },
  { key: "amountJingdong", label: "京东", icon: "/platform/京东.svg" },
  { key: "amountTaobao", label: "淘宝", icon: "/platform/淘宝.svg" },
  { key: "amountOther", label: "抖店", icon: "/platform/doudian.svg" },
];

export function PromotionEditModal({
  platforms,
  date,
  onSave,
  onClose,
}: {
  platforms: PromotionPlatformAmounts;
  date: string;
  onSave: (vals: PromotionPlatformAmounts) => Promise<boolean>;
  onClose: () => void;
}) {
  const [vals, setVals] = useState<PromotionPlatformAmounts>({ ...platforms });
  const [isSaving, setIsSaving] = useState(false);
  const total = vals.amountMeituan + vals.amountJingdong + vals.amountTaobao + vals.amountOther;

  const setField = (key: keyof PromotionPlatformAmounts, raw: string) => {
    const v = parseFloat(raw);
    setVals((prev) => ({ ...prev, [key]: isNaN(v) ? 0 : Math.max(0, v) }));
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, onClose]);

  const handleSave = async () => {
    setIsSaving(true);
    const ok = await onSave(vals);
    setIsSaving(false);
    if (ok) onClose();
  };

  return createPortal(
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={() => { if (!isSaving) onClose(); }} />
      <div className="relative w-full max-w-sm overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <Megaphone size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold tracking-tight text-foreground">推广费录入</h2>
              <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">{date}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* 平台输入 */}
        <div className="flex flex-col gap-2.5 px-5 py-5 sm:px-6">
          {PROMOTION_PLATFORM_ROWS.map((row, i) => (
            <label key={row.key} className="flex items-center gap-3 rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 transition-colors focus-within:border-sky-500/45 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-[#0e131e]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={row.icon}
                alt={row.label}
                className="h-5 w-5 shrink-0 rounded-md object-contain"
                onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
              />
              <span className="w-10 shrink-0 text-sm font-semibold text-foreground">{row.label}</span>
              <span className="font-mono text-sm font-bold text-muted-foreground">¥</span>
              <input
                autoFocus={i === 0}
                type="number"
                step="0.01"
                min="0"
                value={vals[row.key] === 0 ? "" : String(vals[row.key])}
                onChange={(e) => setField(row.key, e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void handleSave(); else if (e.key === "Escape" && !isSaving) onClose(); }}
                disabled={isSaving}
                placeholder="0.00"
                className="h-11 flex-1 bg-transparent font-mono text-[15px] font-bold tabular-nums text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/45"
              />
            </label>
          ))}
        </div>

        {/* 底栏：合计 + 按钮 */}
        <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted-foreground">当日推广合计</div>
            <div className="font-mono text-lg font-black leading-tight tabular-nums text-rose-600 dark:text-rose-400">
              ¥{total.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="inline-flex h-10 items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
            >
              {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              保存
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function PromotionMetricCard({
  amount,
  platforms,
  date,
  onSave,
}: {
  amount: number;
  platforms: PromotionPlatformAmounts;
  date: string;
  onSave: (vals: PromotionPlatformAmounts) => Promise<boolean>;
}) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      <div className="group relative rounded-[20px] border border-black/8 bg-white/76 px-4 py-3.5 shadow-xs dark:border-white/10 dark:bg-white/5 transition-all duration-300">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">推广费</div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="opacity-0 group-hover:opacity-100 transition-opacity text-[10px] font-black text-primary hover:underline cursor-pointer"
          >
            录入/编辑
          </button>
        </div>
        <div
          onClick={() => setIsModalOpen(true)}
          className="mt-2 text-[22px] sm:text-[30px] font-black leading-none tracking-tight text-foreground cursor-pointer hover:opacity-85 transition-opacity duration-200"
        >
          ¥{amount.toFixed(2)}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{date} 推广费录入</p>
      </div>

      {isMounted && isModalOpen && (
        <PromotionEditModal
          platforms={platforms}
          date={date}
          onSave={onSave}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </>
  );
}


export function shouldShowOrderProfitBadge(order: AutoPickOrder, canViewProductCosts = true, isProfitUpdating = false) {
  const hasProfit = typeof order.pureProfit === "number" && Number.isFinite(order.pureProfit);
  return !isProfitUpdating && (hasProfit || (canViewProductCosts && Boolean(getProductCostStatusText(order))));
}

export function getOrderProfitPreviewItems(order: AutoPickOrder) {
  // 展示保留原购买数量，利润预估只计入退款后仍需履约的商品成本。
  return order.items.flatMap((item) => {
    const originalQuantity = Math.max(0, Number(item.quantity || 0));
    const refundedQuantity = readMaiyatianItemRefundQuantity({
      ...((item.rawPayload && typeof item.rawPayload === "object") ? item.rawPayload : {}),
      number: originalQuantity,
      quantity: originalQuantity,
    }, order.rawPayload);
    const remainingRatio = originalQuantity > 0 ? Math.max(0, originalQuantity - refundedQuantity) / originalQuantity : 0;
    return getExpandedOrderItemDisplays(item, order.platform)
      .map((display) => {
        const purchaseCost = display.estimatedPurchaseCost;
        const baseUnitCost = Math.round(Number(display.costPrice) * 100);
        const additionalFee = purchaseCost ? Math.round(purchaseCost.unitCost * 100) - baseUnitCost : 0;
        return {
          ...display,
          quantity: display.quantity * remainingRatio,
          costPrice: purchaseCost?.unitCost ?? display.costPrice,
          costComposition: purchaseCost && additionalFee > 0
            ? { baseUnitCost, additionalFee, feeLabel: purchaseCost.feeLabel }
            : undefined,
        };
      })
      .filter((display) => display.quantity > 0);
  });
}

export function OrderStatusProfitPreview({ order, isProfitUpdating = false, canViewProductCosts = true, profitBadgeVisible = false, cancelReason, children }: {
  order: AutoPickOrder;
  isProfitUpdating?: boolean;
  canViewProductCosts?: boolean;
  profitBadgeVisible?: boolean;
  cancelReason?: string;
  children: ReactNode;
}) {
  const [cancelReasonOpen, setCancelReasonOpen] = useState(false);
  if (cancelReason) {
    return (
      <HoverCard open={cancelReasonOpen} onOpenChange={setCancelReasonOpen} openDelay={200}>
        <HoverCardTrigger asChild>
          <button
            type="button"
            className="inline-flex cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="查看取消原因"
            aria-expanded={cancelReasonOpen}
            onClick={(event) => {
              event.stopPropagation();
              setCancelReasonOpen((current) => !current);
            }}
          >{children}</button>
        </HoverCardTrigger>
        <HoverCardContent align="center" sideOffset={8} className="w-auto max-w-72" onClick={(event) => event.stopPropagation()}>
          <div className="text-xs font-semibold">取消原因</div>
          <div className="mt-1 whitespace-normal break-words text-xs leading-5 text-muted-foreground">{cancelReason}</div>
          <HoverCardArrow />
        </HoverCardContent>
      </HoverCard>
    );
  }

  // 已有独立利润胶囊时，状态仅负责展示状态，避免同单出现两个利润浮窗。
  if (profitBadgeVisible) return <>{children}</>;

  const hasRecordedCost = order.productCostStatus === "ready"
    && typeof order.productCost === "number"
    && Number.isFinite(order.productCost);
  const currentItems = getOrderProfitPreviewItems(order);
  const canEstimate = canViewProductCosts
    && !order.hasOutbound
    && order.productCostStatus !== "pending-backfill"
    && !isCancelledStatus(order.status)
    && getBaseAutoPickStatusDisplay(order.status) !== "已删除"
    && !isOrderFullyRefunded(order)
    && currentItems.length > 0
    && currentItems.every((item) => typeof item.costPrice === "number" && Number.isFinite(item.costPrice) && item.costPrice >= 0 && Number.isFinite(item.quantity) && item.quantity > 0);
  if (!hasRecordedCost && !canEstimate) return <>{children}</>;

  const estimatedCost = Math.round(currentItems.reduce((sum, item) => sum + Number(item.costPrice || 0) * item.quantity, 0) * 100);
  const extraExpense = typeof order.totalExtraExpense === "number" ? order.totalExtraExpense : (order.extraExpenses || []).reduce((sum, expense) => sum + (expense.type === "income" ? -expense.amount : expense.amount), 0);
  const estimatedProfit = Math.round(getExpectedIncome(order.expectedIncome, order.actualPaid, order.platformCommission, order.platform) * (1 - Number(order.serviceFeeRate || 0)))
    - getDeliveryFee(order.delivery, order) - estimatedCost - Number(order.returnExtraExpense || 0) - extraExpense;
  const profit = hasRecordedCost || typeof order.pureProfit === "number" ? order.pureProfit : estimatedProfit;
  const isEstimate = !hasRecordedCost && typeof order.pureProfit !== "number";
  const previewOrder: AutoPickOrder = isEstimate ? {
    ...order,
    pureProfit: profit,
    productCost: estimatedCost,
    productCostStatus: "ready",
    productCostBreakdown: currentItems.map((item) => ({
      name: item.name,
      quantity: item.quantity,
      unitCost: Math.round(Number(item.costPrice) * 100),
      totalCost: Math.round(Number(item.costPrice) * item.quantity * 100),
      costComposition: item.costComposition,
    })),
  } : order;
  if (isProfitUpdating) return <>{children}</>;
  return (
    <OrderProfitBadge order={previewOrder} readOnly canViewProductCosts={canViewProductCosts} trigger={children} estimated={isEstimate} cancelReason={cancelReason} />
  );
}

export function QueuedSelfDeliveryNotice({ order }: { order: AutoPickOrder }) {
  if (isAutoPickOrderCompletedStatus(order.status) || isAutoPickOrderSelfDeliveryActive(order)) return null;
  const job = readQueuedSelfDelivery(order.queuedSelfDelivery);
  if (!job?.error || (job.status !== "failed" && job.status !== "cancelled")) return null;
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" title={job.error} onClick={(event) => event.stopPropagation()} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-500/20 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-700 dark:text-rose-300">
          <TriangleAlert size={12} />{job.status === "failed" ? "自动自配失败" : "自动自配已停止"}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="自动自配详情"
          sideOffset={6}
          collisionPadding={12}
          onClick={(event) => event.stopPropagation()}
          className="z-[100] w-64 max-w-[calc(100vw-24px)] rounded-lg bg-popover p-2.5 text-xs leading-5 text-popover-foreground shadow-md ring-1 ring-foreground/10"
        >
          <p className="font-semibold">自动自配详情</p>
          <p className="mt-1 whitespace-pre-wrap wrap-break-word">{job.error}</p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const orderHeaderBadgeClassName = "inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold leading-none sm:h-8 sm:px-2.5 sm:text-xs";

export function ScheduledOrderBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span className={cn(
      compact
        ? "inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold leading-none"
        : orderHeaderBadgeClassName,
      "bg-teal-500/12 text-teal-700 dark:text-teal-300",
    )}>
      <CalendarClock aria-hidden="true" className={cn("shrink-0", compact ? "size-2.5" : "size-3 sm:size-3.5")} />
      预约单
    </span>
  );
}

export function BrushOrderBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span className={cn(
      compact ? "inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[10px] font-semibold leading-none" : orderHeaderBadgeClassName,
      "bg-rose-500/12 text-rose-700 dark:text-rose-300",
    )}>
      刷单
    </span>
  );
}

function OrderAmountPill({ label, value, onEdit }: { label: string; value: string; onEdit?: () => void }) {
  const className = cn(orderHeaderBadgeClassName, "bg-foreground/5 text-foreground");
  const content = (
    <>
      <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
      <span className="font-bold tabular-nums">{value}</span>
    </>
  );
  return onEdit ? (
    <button
      type="button"
      aria-label={`修改${label}，当前 ${value}`}
      onClick={onEdit}
      className={cn(className, "cursor-pointer transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-primary")}
    >
      {content}
      <Pencil size={11} className="text-muted-foreground" aria-hidden="true" />
    </button>
  ) : <span className={className}>{content}</span>;
}

export function StatusBadge({ order, isProfitUpdating = false, canViewProductCosts = true, showCompleted = false }: { order: AutoPickOrder; isProfitUpdating?: boolean; canViewProductCosts?: boolean; showCompleted?: boolean }) {
  const display = getDisplayStatus(order);
  if (display === "已完成" && !showCompleted) return null;
  const tone = getStatusTone(display);
  const fullyRefunded = isOrderFullyRefunded(order);
  const isCancelled = display === "已取消" || isCancelledStatus(order.status) || fullyRefunded;
  const cancelReason = isCancelled ? (getCancelReason(order) || (order.retainedRefundIncome ? "已退货，部分退款" : fullyRefunded ? "全单退款" : "")) : "";
  return (
    <OrderStatusProfitPreview order={order} isProfitUpdating={isProfitUpdating} canViewProductCosts={canViewProductCosts} profitBadgeVisible={shouldShowOrderProfitBadge(order, canViewProductCosts, isProfitUpdating)} cancelReason={cancelReason}>
      <span className={cn(orderHeaderBadgeClassName, tone.soft)}>
        {display === "已取货" ? (
          <Check size={13} className="shrink-0" aria-hidden="true" />
        ) : display !== "已完成" ? (
          <span className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} aria-hidden="true" />
        ) : null}
        {display}
      </span>
    </OrderStatusProfitPreview>
  );
}

function formatCurrencyInputFromCents(value: number | null | undefined) {
  return (Number(value || 0) / 100).toFixed(2);
}

function parseCurrencyInputToCents(value: string) {
  const normalized = value.trim().replace(/,/g, "");
  if (!normalized) {
    return null;
  }

  if (!/^\d+(\.\d{0,2})?$/.test(normalized)) {
    return null;
  }

  const numeric = Number(normalized);
  if (!Number.isFinite(numeric) || numeric < 0) {
    return null;
  }

  return Math.round(numeric * 100);
}


function DeliveryFeeEditModal({
  order,
  onClose,
  onSave,
}: {
  order: AutoPickOrder;
  onClose: () => void;
  onSave: (values: { deliveryFee: number }) => Promise<boolean>;
}) {
  const { showToast } = useToast();
  const currentFee = readDeliveryFeeFromValue(order.delivery, order.rawPayload) ?? getDeliveryFee(order.delivery, order);
  const [deliveryFee, setDeliveryFee] = useState(() => formatCurrencyInputFromCents(currentFee > 0 ? currentFee : 0));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, onClose]);

  const handleSave = async () => {
    const nextDeliveryFee = parseCurrencyInputToCents(deliveryFee);
    if (nextDeliveryFee == null || nextDeliveryFee < 0) {
      showToast("请输入有效的配送费金额", "error");
      return;
    }
    setIsSaving(true);
    const ok = await onSave({ deliveryFee: nextDeliveryFee });
    setIsSaving(false);
    if (ok) {
      onClose();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={() => { if (!isSaving) onClose(); }} />
      <div className="relative w-full max-w-sm overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Truck size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[16px] font-bold tracking-tight text-foreground">修改配送费</h3>
              <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-muted-foreground">
                #{order.dailyPlatformSequence || 0} · {order.matchedShopName || order.platform}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3.5 px-5 py-5 sm:px-6">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">实际配送支出（元）</span>
            <div className="mt-2 flex items-center gap-2 rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 transition-colors focus-within:border-sky-500/45 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-[#0e131e]">
              <span className="font-mono text-base font-bold text-muted-foreground">¥</span>
              <input
                type="text"
                autoFocus
                inputMode="decimal"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleSave();
                  }
                }}
                placeholder="0.00"
                className="h-11 w-full bg-transparent font-mono text-base font-bold tabular-nums text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/45"
              />
            </div>
          </label>

          <p className="rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5 text-xs leading-5 text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03]">
            为已取消或退款订单记录实际发生的配送费支出，系统会自动计入该单真实损失与纯利润。
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            保存配送费
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function OrderAmountEditModal({
  order,
  onClose,
  onSaved,
}: {
  order: AutoPickOrder;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const { showToast } = useToast();
  const isOffline = order.platform === "线下交易" || String(order.platform || "").toLowerCase() === "other";
  const [expectedIncome, setExpectedIncome] = useState(() => formatCurrencyInputFromCents(getExpectedIncome(order.expectedIncome, order.actualPaid, order.platformCommission, order.platform)));
  const [isSaving, setIsSaving] = useState(false);
  const isDoudian = isDoudianOrder(order.platform);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, onClose]);

  const handleSave = async () => {
    const nextExpectedIncome = parseCurrencyInputToCents(expectedIncome);

    if (nextExpectedIncome == null) {
      showToast("请输入有效的到手金额", "error");
      return;
    }

    setIsSaving(true);
    try {
      const response = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedIncome: nextExpectedIncome }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        showToast(data.error || "修改失败", "error");
        return;
      }
      showToast("到手金额修改成功", "success");
      onSaved?.();
      onClose();
    } catch (error) {
      console.error("更新订单到手金额失败", error);
      showToast("网络请求失败，请稍后重试", "error");
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={() => { if (!isSaving) onClose(); }} />
      <div className="relative w-full max-w-sm overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Wallet size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[16px] font-bold tracking-tight text-foreground">修改商家到手</h3>
              <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-muted-foreground">
                #{order.dailyPlatformSequence || 0} · {order.matchedShopName || order.platform}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3.5 px-5 py-5 sm:px-6">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">商家到手金额（元）</span>
            <div className="mt-2 flex items-center gap-2 rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 transition-colors focus-within:border-emerald-500/45 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-[#0e131e]">
              <span className="font-mono text-base font-bold text-muted-foreground">¥</span>
              <input
                autoFocus
                value={expectedIncome}
                onChange={(event) => setExpectedIncome(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleSave();
                  }
                }}
                inputMode="decimal"
                placeholder="0.00"
                className="h-11 w-full bg-transparent font-mono text-base font-bold tabular-nums text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/45"
              />
            </div>
          </label>

          <p className="rounded-2xl border border-amber-500/18 bg-amber-500/[0.07] px-3.5 py-2.5 text-xs leading-5 text-amber-800 dark:text-amber-300">
            {isDoudian ? "仅覆盖订单到手金额，实付保持原值不变；保存后统计将按该到手金额计算。" : isOffline ? "同步更新线下订单金额（实付与到手保持一致），统计将按新金额核算。" : "手动记录该单商家到手金额，实付保持原值不变；保存后统计按新金额核算。"}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            保存到手
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function OrderAdminRemarkModal({
  order,
  initialRemark,
  onClose,
  onSave,
}: {
  order: AutoPickOrder;
  initialRemark?: string | null;
  onClose: () => void;
  onSave: (remark: string) => Promise<boolean>;
}) {
  const [remark, setRemark] = useState(() => String(initialRemark ?? order.adminRemark ?? ""));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, onClose]);

  const handleSave = async () => {
    setIsSaving(true);
    const ok = await onSave(remark.trim());
    setIsSaving(false);
    if (ok) {
      onClose();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={() => { if (!isSaving) onClose(); }} />
      <div className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <NotebookPen size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[16px] font-bold tracking-tight text-foreground">订单内部备注</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">仅管理员内部可见，顾客端不会展示</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-5 py-5 sm:px-6">
          <label className="block">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span>备注内容</span>
              <span className="font-mono text-[11px] tabular-nums text-muted-foreground/80">{remark.length}/300</span>
            </div>
            <textarea
              autoFocus
              value={remark}
              onChange={(e) => setRemark(e.target.value.slice(0, 300))}
              placeholder="请输入管理员备忘、处理记录或特殊沟通事项..."
              rows={4}
              className="mt-2 w-full resize-none rounded-2xl border border-black/10 bg-black/[0.02] p-3.5 text-sm leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-amber-500/45 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
            />
          </label>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            保存备注
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

interface EditableOfflineOrderItem {
  id?: string;
  productId?: string;
  shopProductId?: string | null;
  productName: string;
  productNo?: string | null;
  thumb?: string | null;
  quantity: number;
  sourceType?: "product" | "shopProduct";
}

function OfflineOrderEditModal({
  order,
  onClose,
  onSave,
}: {
  order: AutoPickOrder;
  onClose: () => void;
  onSave: (values: {
    actualPaid: number;
    deliveryFee: number;
    userAddress: string;
    customerRemark: string;
    items?: EditableOfflineOrderItem[];
  }) => Promise<boolean>;
}) {
  const { showToast } = useToast();
  const [actualPaid, setActualPaid] = useState(() => formatCurrencyInputFromCents(order.actualPaid));
  const [deliveryFee, setDeliveryFee] = useState(() => formatCurrencyInputFromCents(getDeliveryFee(order.delivery)));
  const [userAddress, setUserAddress] = useState(() => String(order.userAddress || ""));
  const [customerRemark, setCustomerRemark] = useState(() => String(order.customerRemark || ""));
  const [items, setItems] = useState<EditableOfflineOrderItem[]>(() => {
    if (!Array.isArray(order.items)) return [];
    return order.items.map((item) => {
      const rawRecord = item.rawPayload && typeof item.rawPayload === "object" && !Array.isArray(item.rawPayload)
        ? (item.rawPayload as Record<string, any>)
        : {};
      const manualMatched = rawRecord.manualMatchedProduct && typeof rawRecord.manualMatchedProduct === "object"
        ? (rawRecord.manualMatchedProduct as Record<string, any>)
        : null;
      return {
        id: item.id,
        productId: manualMatched?.id || item.matchedProduct?.id || "",
        shopProductId: manualMatched?.shopProductId || item.matchedProduct?.shopProductId || null,
        productName: manualMatched?.name || item.matchedProduct?.name || (item.productName !== "手工配送占位商品" ? item.productName : "") || "未命名商品",
        productNo: manualMatched?.sku || item.matchedProduct?.sku || (item.productNo !== "__manual_delivery_placeholder__" ? item.productNo : null) || null,
        thumb: manualMatched?.image || item.matchedProduct?.image || item.thumb || null,
        quantity: Math.max(1, Number(item.quantity) || 1),
        sourceType: (manualMatched?.sourceType as "product" | "shopProduct") || "shopProduct",
      };
    });
  });
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleUpdateQuantity = (index: number, delta: number) => {
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, quantity: Math.max(1, item.quantity + delta) } : item))
    );
  };

  const handleQuantityInputChange = (index: number, val: string) => {
    const parsed = parseInt(val, 10);
    const validQty = isNaN(parsed) || parsed <= 0 ? 1 : parsed;
    setItems((prev) =>
      prev.map((item, i) => (i === index ? { ...item, quantity: validQty } : item))
    );
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleClearAllItems = () => {
    setItems([]);
  };

  const handleSelectProducts = (selectedProducts: any[]) => {
    if (!selectedProducts || selectedProducts.length === 0) return;

    setItems((prevItems) => {
      const nextItems = [...prevItems];
      selectedProducts.forEach((prod) => {
        const resolvedProductId = String(prod.productId || prod.sourceProductId || prod.id || "").trim();
        const resolvedShopProductId = prod.sourceType === "shopProduct" ? prod.id : (prod.shopProductId || null);
        if (!resolvedProductId && !resolvedShopProductId) return;

        const existingIndex = nextItems.findIndex(
          (item) => (resolvedProductId && item.productId === resolvedProductId) || (resolvedShopProductId && item.shopProductId === resolvedShopProductId)
        );

        if (existingIndex > -1) {
          nextItems[existingIndex].quantity += 1;
        } else {
          nextItems.push({
            productId: resolvedProductId,
            shopProductId: resolvedShopProductId,
            productName: prod.productName || prod.name || "未命名商品",
            productNo: prod.sku || prod.productNo || null,
            thumb: prod.productImage || prod.image || prod.thumb || null,
            quantity: 1,
            sourceType: prod.sourceType === "shopProduct" ? "shopProduct" : "product",
          });
        }
      });
      return nextItems;
    });

    setIsProductPickerOpen(false);
    showToast(`成功添加 ${selectedProducts.length} 个商品`, "success");
  };

  const handleSave = async () => {
    const nextActualPaid = parseCurrencyInputToCents(actualPaid);
    const nextDeliveryFee = parseCurrencyInputToCents(deliveryFee);
    if (nextActualPaid == null) {
      showToast("请输入有效的商品金额", "error");
      return;
    }
    if (nextDeliveryFee == null) {
      showToast("请输入有效的配送支出", "error");
      return;
    }

    if (items.length === 0 && nextActualPaid <= 0 && nextDeliveryFee <= 0) {
      showToast("请至少添加一个商品或填写商品金额/配送支出", "error");
      return;
    }

    setIsSaving(true);
    const ok = await onSave({
      actualPaid: nextActualPaid,
      deliveryFee: nextDeliveryFee,
      userAddress,
      customerRemark,
      items,
    });
    setIsSaving(false);
    if (ok) {
      onClose();
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving && !isProductPickerOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, isProductPickerOpen, onClose]);

  const parsedActualPaidCents = parseCurrencyInputToCents(actualPaid) ?? 0;
  const parsedDeliveryFeeCents = parseCurrencyInputToCents(deliveryFee) ?? 0;
  const netAfterDeliveryCents = parsedActualPaidCents - parsedDeliveryFeeCents;
  const totalQuantity = items.reduce((sum, item) => sum + Math.max(1, item.quantity), 0);

  const inputClass = "h-11 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-sky-500/45 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]";

  return createPortal(
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={() => { if (!isSaving && !isProductPickerOpen) onClose(); }} />
      <div className="relative flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <ShoppingBag size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[16px] font-bold tracking-tight text-foreground">修改线下订单</h3>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">调整收款、配送支出、地址备注及商品明细（清空即纯跑腿单）</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 custom-scrollbar sm:px-6">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">商品收款（元）</span>
              <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 transition-colors focus-within:border-emerald-500/45 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-[#0e131e]">
                <span className="font-mono text-sm font-bold text-muted-foreground">¥</span>
                <input value={actualPaid} onChange={(event) => setActualPaid(event.target.value)} inputMode="decimal" placeholder="0.00" className="h-11 w-full bg-transparent font-mono text-[15px] font-bold tabular-nums text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/45" />
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-muted-foreground">配送支出（元）</span>
              <div className="mt-1.5 flex items-center gap-2 rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 transition-colors focus-within:border-rose-500/45 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-[#0e131e]">
                <span className="font-mono text-sm font-bold text-muted-foreground">¥</span>
                <input value={deliveryFee} onChange={(event) => setDeliveryFee(event.target.value)} inputMode="decimal" placeholder="0.00" className="h-11 w-full bg-transparent font-mono text-[15px] font-bold tabular-nums text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/45" />
              </div>
            </label>
          </div>

          <div className="grid grid-cols-3 divide-x divide-black/[0.06] rounded-2xl border border-black/[0.07] bg-black/[0.02] py-2.5 dark:divide-white/[0.07] dark:border-white/[0.08] dark:bg-white/[0.03]">
            <div className="px-3 text-center">
              <div className="text-[11px] font-medium text-muted-foreground">商品收款</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-foreground">
                ¥{(parsedActualPaidCents / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
            <div className="px-3 text-center">
              <div className="text-[11px] font-medium text-muted-foreground">配送支出</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-rose-600 dark:text-rose-400">
                -¥{(parsedDeliveryFeeCents / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
            <div className="px-3 text-center">
              <div className="text-[11px] font-medium text-muted-foreground">扣运费净入</div>
              <div className={cn(
                "mt-0.5 font-mono text-sm font-bold tabular-nums",
                netAfterDeliveryCents >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
              )}>
                {netAfterDeliveryCents < 0 ? "-" : ""}¥{(Math.abs(netAfterDeliveryCents) / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
            </div>
          </div>

          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">配送地址</span>
            <input value={userAddress} onChange={(event) => setUserAddress(event.target.value)} className={cn("mt-1.5", inputClass)} placeholder="线下送货上门 / 线下柜台交易" />
          </label>

          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">订单备注</span>
            <textarea value={customerRemark} onChange={(event) => setCustomerRemark(event.target.value)} rows={2} className={cn("mt-1.5 h-auto min-h-18 py-2.5 resize-none", inputClass)} placeholder="填写交易说明或客户备注" />
          </label>

          {/* 商品明细编辑 */}
          <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-black/[0.015] dark:border-white/[0.08] dark:bg-white/[0.02]">
            <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.07]">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <span>商品明细</span>
                <span className="rounded-full border border-black/8 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-muted-foreground dark:border-white/10 dark:bg-white/[0.06]">
                  {items.length} 款 · {totalQuantity} 件
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllItems}
                    className="inline-flex h-7.5 items-center gap-1 rounded-full border border-rose-500/20 bg-rose-500/8 px-2.5 text-[11px] font-semibold text-rose-600 transition-colors hover:bg-rose-500/15 dark:text-rose-400 cursor-pointer"
                  >
                    <Trash2 size={12} />
                    清空
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsProductPickerOpen(true)}
                  className="inline-flex h-7.5 items-center gap-1 rounded-full bg-foreground px-3 text-[11px] font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black cursor-pointer"
                >
                  <Plus size={12} />
                  添加商品
                </button>
              </div>
            </div>

            {items.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                暂无关联商品明细（将作为纯跑腿 / 配送费订单保存，不扣减库存）
              </div>
            ) : (
              <div className="max-h-56 divide-y divide-black/[0.06] overflow-y-auto bg-white dark:divide-white/[0.06] dark:bg-[#151b28] custom-scrollbar">
                {items.map((item, index) => (
                  <div
                    key={`${item.id || item.productId || item.productName}-${index}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {item.thumb ? (
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.07] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                          <Image src={item.thumb} alt={item.productName} fill unoptimized className="object-cover" />
                        </div>
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-black/[0.06] bg-black/[0.03] text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.04]">
                          <Package2 size={16} />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-foreground leading-tight" title={item.productName}>
                          {item.productName}
                        </div>
                        {item.productNo ? (
                          <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">
                            货号 {item.productNo}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center rounded-full border border-black/10 bg-black/[0.03] p-0.5 dark:border-white/12 dark:bg-white/[0.05]">
                        <button
                          type="button"
                          onClick={() => handleUpdateQuantity(index, -1)}
                          aria-label="减少数量"
                          className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-white hover:text-foreground dark:hover:bg-white/12 cursor-pointer"
                        >
                          <Minus size={11} />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={item.quantity}
                          onChange={(e) => handleQuantityInputChange(index, e.target.value)}
                          className="h-6 w-9 bg-transparent text-center font-mono text-xs font-bold tabular-nums text-foreground outline-none border-none p-0"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateQuantity(index, 1)}
                          aria-label="增加数量"
                          className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-white hover:text-foreground dark:hover:bg-white/12 cursor-pointer"
                        >
                          <Plus size={11} />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveItem(index)}
                        title="删除该商品"
                        aria-label="删除该商品"
                        className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="text-xs text-muted-foreground">
            共 <span className="font-mono font-bold tabular-nums text-foreground">{totalQuantity}</span> 件商品
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="inline-flex h-10 items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
            >
              {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              保存修改
            </button>
          </div>
        </div>
      </div>

      {isProductPickerOpen ? (
        <ProductSelectionModal
          isOpen={isProductPickerOpen}
          onClose={() => setIsProductPickerOpen(false)}
          onSelect={handleSelectProducts}
          selectedIds={items.map((it) => it.shopProductId || it.productId || "").filter(Boolean)}
          title="选择线下订单商品"
          fetchPath="/api/shop-products"
          showPlatformSelector={false}
          allowLibrarySwitch={false}
          showCategoryFilter={true}
          showPrice={false}
          query={{
            all: "true",
            ...(order.shopId ? { shopId: order.shopId } : {}),
            ...(order.matchedShopName ? { shopName: order.matchedShopName } : {}),
          }}
          loadAllOnOpen={true}
          singleSelect={false}
          confirmLabel="添加至订单"
        />
      ) : null}
    </div>,
    document.body
  );
}

const orderDetailSectionClassName = "min-w-0 rounded-2xl border border-foreground/8 bg-background/50 p-3 sm:p-3.5 dark:border-white/10 dark:bg-white/[0.035] dark:bg-linear-to-br dark:from-white/[0.055] dark:to-white/[0.01] dark:backdrop-blur-sm dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.04)]";
const orderDetailLabelClassName = "text-[10px] font-medium leading-4 text-muted-foreground";

export function DetailStat({
  label,
  labelAccessory,
  value,
  valueClassName,
  className,
}: {
  label: string;
  labelAccessory?: ReactNode;
  value: ReactNode;
  valueClassName?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5", className)}>
      <div className="inline-flex max-w-full items-center gap-1.5">
        <span className={orderDetailLabelClassName}>{label}</span>
        {labelAccessory}
      </div>
      <div className={cn("min-w-0 max-w-full wrap-anywhere text-xs font-medium leading-[18px] text-foreground tabular-nums", valueClassName)}>{value}</div>
    </div>
  );
}

export function DetailBlock({
  label,
  valueAccessory,
  value,
  className,
}: {
  label: string;
  valueAccessory?: ReactNode;
  value: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5", className)}>
      <div className="inline-flex max-w-full items-center gap-1.5">
        <span className={orderDetailLabelClassName}>{label}</span>
      </div>
      <div className="min-w-0 max-w-full wrap-anywhere text-xs font-medium leading-[18px] text-foreground tabular-nums">
        {value}
        {valueAccessory}
      </div>
    </div>
  );
}

type MatchedProductDetail = {
  name: string;
  sku: string;
  image: string | null;
  quantity: number;
  costPrice?: number | null;
  costSource?: "outbound" | "current";
  stock?: number | null;
  onPurchase?: () => void;
};

function MatchedProductDetails({ products = [], ignored = false, onEditMatch }: {
  products?: MatchedProductDetail[];
  ignored?: boolean;
  onEditMatch?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const openedOnHover = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  const hasMatch = products.length > 0;
  const editUnmatchedDirectly = Boolean(onEditMatch && !hasMatch && !ignored);
  const MatchIcon = hasMatch ? Link : Unlink;
  const statusLabel = hasMatch ? "已匹配" : ignored ? "无需出库" : "未匹配";
  const statusClassName = hasMatch
    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
    : ignored
      ? "bg-foreground/6 text-muted-foreground"
      : "bg-amber-500/12 text-amber-800 dark:text-amber-300";
  const closeAfterHover = (pointerType: string) => {
    if (pointerType !== "mouse" || !openedOnHover.current) return;
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 180);
  };

  const details = hasMatch ? (
    <ul className="divide-y divide-foreground/8">
      {products.map((product, index) => (
        <li key={index} className="flex min-w-0 items-start gap-3 px-3 py-3">
          <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted/60 text-muted-foreground ring-1 ring-black/8 dark:ring-white/10">
            {product.image ? (
              <button
                type="button"
                className="h-full w-full cursor-zoom-in"
                aria-label={`查看商品图片：${product.name}`}
                onClick={(event) => { event.stopPropagation(); setPreviewImage(product.image); }}
              >
                <Image src={product.image} alt={product.name} width={48} height={48} unoptimized className="h-full w-full object-cover" />
              </button>
            ) : <Package2 size={16} aria-hidden="true" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="wrap-break-word text-xs font-medium leading-5">
              {product.name}&nbsp;
              <span aria-label={`数量 ${product.quantity}`} className="whitespace-nowrap rounded-md bg-violet-500/10 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-violet-700 dark:text-violet-300">×{product.quantity}</span>
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {product.sku.trim() && !/^[-—]+$/.test(product.sku.trim()) ? (
                <span className="max-w-full wrap-anywhere rounded-md bg-sky-500/10 px-1.5 py-0.5 font-mono text-[11px] font-medium leading-4 text-sky-700 dark:bg-sky-400/12 dark:text-sky-300">{product.sku}</span>
              ) : null}
              {typeof product.costPrice === "number" && Number.isFinite(product.costPrice) && product.costPrice >= 0 ? (
                <span className="whitespace-nowrap rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium leading-4 text-emerald-700 dark:text-emerald-400">
                  {product.costSource === "outbound" ? "出库成本" : "成本"} ¥{product.costPrice.toFixed(2)}
                </span>
              ) : null}
              {typeof product.stock === "number" && Number.isFinite(product.stock) ? (
                <span className={cn(
                  "whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4",
                  product.stock === 0
                    ? "bg-red-500/10 text-red-700 dark:bg-red-400/12 dark:text-red-300"
                    : "bg-sky-500/10 text-sky-700 dark:text-sky-300",
                )}>库存 {product.stock}</span>
              ) : null}
            </div>
          </div>
          {product.onPurchase ? (
            <button
              type="button"
              aria-label={`新建采购单：${product.name}`}
              title="新建采购单"
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-sky-700 hover:bg-sky-500/10 dark:text-sky-300"
              onClick={() => {
                setOpen(false);
                setMobileOpen(false);
                product.onPurchase?.();
              }}
            >
              <ShoppingCart size={14} aria-hidden="true" />
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  ) : (
    <div className="px-3 py-3">
      <p className="text-xs font-medium leading-5">
        {ignored ? "该商品已标记为无需出库。" : "该平台商品尚未关联店铺商品。"}
      </p>
    </div>
  );

  const triggerLabel = editUnmatchedDirectly
    ? "未匹配，去匹配"
    : `${statusLabel}，查看系统匹配商品${onEditMatch ? "或改匹配" : ""}`;
  const triggerClassName = cn(
    "size-[1lh] shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-current",
    hasMatch ? "bg-green-500/12 text-green-700 hover:bg-green-500/22 dark:text-green-400"
      : ignored ? "text-muted-foreground hover:bg-muted"
      : "bg-yellow-500/10 text-amber-700 hover:bg-yellow-500/20 dark:text-yellow-300",
  );
  const matchAction = onEditMatch ? (
    <button
      type="button"
      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full bg-sky-500/10 px-2.5 text-xs font-semibold text-sky-700 hover:bg-sky-500/20 focus-visible:outline-2 focus-visible:outline-current dark:text-sky-300"
      onClick={() => {
        setOpen(false);
        setMobileOpen(false);
        onEditMatch();
      }}
    >
      <Pencil size={13} aria-hidden="true" />
      改匹配
    </button>
  ) : (
    <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", statusClassName)}>{statusLabel}</span>
  );

  return (
    <>
    <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label={triggerLabel}
          className={cn(triggerClassName, "inline-flex sm:hidden")}
          onClick={(event) => {
            event.stopPropagation();
            if (!editUnmatchedDirectly) return;
            event.preventDefault();
            onEditMatch?.();
          }}
        >
          <MatchIcon viewBox="1 1 22 22" size={11} aria-hidden="true" />
        </button>
      </Dialog.Trigger>
      <DialogContent
        aria-describedby={undefined}
        showCloseButton={false}
        overlayClassName="z-[96000] bg-black/55"
        className="z-[96001] max-w-[min(22rem,calc(100%-2rem))] gap-0 overflow-hidden rounded-2xl p-0 shadow-xl dark:bg-[#171d2a]"
        onClick={(event) => event.stopPropagation()}
        onInteractOutside={(event) => { if (previewImage) event.preventDefault(); }}
        onEscapeKeyDown={(event) => {
          if (!previewImage) return;
          event.preventDefault();
          setPreviewImage(null);
        }}
      >
        <div className="flex items-center gap-2 border-b border-foreground/8 px-3 py-2.5">
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", statusClassName)}>
            <MatchIcon size={15} aria-hidden="true" />
          </span>
          <DialogTitle className="min-w-0 flex-1 text-sm">系统匹配商品</DialogTitle>
          {matchAction}
          <Dialog.Close asChild>
            <button type="button" aria-label="关闭" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/8 focus-visible:outline-2 focus-visible:outline-current">
              <X size={16} aria-hidden="true" />
            </button>
          </Dialog.Close>
        </div>
        <div className="max-h-[min(60dvh,24rem)] overflow-y-auto overscroll-contain">{details}</div>
      </DialogContent>
    </Dialog.Root>
    <Popover.Root open={open} onOpenChange={(next) => {
      clearTimeout(closeTimer.current);
      openedOnHover.current = false;
      setOpen(next);
    }}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title={editUnmatchedDirectly ? "未匹配，点击去匹配" : statusLabel}
          aria-label={triggerLabel}
          className={cn(triggerClassName, "hidden sm:inline-flex")}
          onClick={(event) => {
            event.stopPropagation();
            const pointerType = "pointerType" in event.nativeEvent ? event.nativeEvent.pointerType : "mouse";
            const isDesktopMouseClick = event.detail > 0 && pointerType === "mouse"
              && window.matchMedia("(min-width: 640px) and (hover: hover)").matches;
            if (onEditMatch && (editUnmatchedDirectly || isDesktopMouseClick)) {
              event.preventDefault();
              clearTimeout(closeTimer.current);
              setOpen(false);
              onEditMatch();
              return;
            }
            if (open && openedOnHover.current) {
              event.preventDefault();
              clearTimeout(closeTimer.current);
              openedOnHover.current = false;
            }
          }}
          onPointerEnter={(event) => {
            if (editUnmatchedDirectly || event.pointerType !== "mouse"
              || !window.matchMedia("(min-width: 640px) and (hover: hover)").matches) return;
            clearTimeout(closeTimer.current);
            if (!open) {
              openedOnHover.current = true;
              setOpen(true);
            }
          }}
          onPointerLeave={(event) => closeAfterHover(event.pointerType)}
        >
          <MatchIcon viewBox="1 1 22 22" size={11} aria-hidden="true" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="系统匹配商品"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          onOpenAutoFocus={(event) => { if (openedOnHover.current) event.preventDefault(); }}
          onCloseAutoFocus={(event) => { if (openedOnHover.current) event.preventDefault(); }}
          onPointerEnter={(event) => { if (event.pointerType === "mouse") clearTimeout(closeTimer.current); }}
          onPointerLeave={(event) => closeAfterHover(event.pointerType)}
          onClick={(event) => event.stopPropagation()}
          className={cn(
            "z-[96000] w-[18.5rem] max-w-[calc(100vw-24px)] rounded-2xl border border-foreground/10 bg-white text-popover-foreground shadow-xl shadow-black/15 dark:bg-[#171d2a] dark:shadow-black/45",
            hasMatch ? "sm:w-[28rem]" : "sm:w-80",
          )}
        >
          <div className="flex items-center gap-2.5 border-b border-foreground/8 px-3 py-2.5">
            <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", statusClassName)}>
              <MatchIcon size={15} aria-hidden="true" />
            </span>
            <p className="min-w-0 flex-1 text-xs font-semibold">系统匹配商品</p>
            {matchAction}
          </div>
          <div className="max-h-[clamp(3rem,calc(var(--radix-popover-content-available-height)-3.375rem),16rem)] overflow-y-auto overscroll-contain">{details}</div>
          <Popover.Arrow width={12} height={6} className="fill-white dark:fill-[#171d2a]" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
    {previewImage && typeof document !== "undefined" ? createPortal(
      <div
        className="pointer-events-auto fixed inset-0 z-[200000] flex items-center justify-center bg-black/82 p-4"
        onClick={() => setPreviewImage(null)}
      >
        <button
          type="button"
          onClick={() => setPreviewImage(null)}
          className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/20"
          aria-label="关闭大图"
        >
          <X size={20} />
        </button>
        <Image
          src={previewImage}
          alt="商品大图"
          width={1200}
          height={1200}
          unoptimized
          className="max-h-[86dvh] w-full max-w-4xl rounded-2xl object-contain shadow-2xl"
          onClick={(event) => event.stopPropagation()}
          onError={() => setPreviewImage(null)}
        />
      </div>,
      document.body
    ) : null}
    </>
  );
}

export function ProductStripItem({
  display,
  platformProduct,
  matchedDetails,
  compositeCost,
  onEditMatch,
  onReplaceForOrder,
  originalOrderedName,
  showEditMatch = false,
  compact = false,
  canViewProductCosts = false,
  matchedProduct,
  showMatchStatus = false,
  returnedQuantity = 0,
  returnedDetails = [],
  isRefunded = false,
  isJdOrder = false,
  isMeituanOrder = false,
  isTaobaoOrder = false,
  isDoudianOrder = false,
  isBundleMain = false,
  isBundleComponent = false,
  bundleComponentCount,
  isBundleExpanded,
  onToggleBundleExpand,
  onAddBundleItem,
  onRemoveComponent,
  onAdoptPlatformImage,
  onPurchase,
}: {
  display: { name: string; sku: string; image: string | null; quantity: number; costPrice?: number | null; estimatedPurchaseCost?: { unitCost: number; feeLabel: string }; costSource?: "outbound" | "current"; stock?: number | null; stockShopName?: string | null; sourceId?: string; optionalMatch?: boolean };
  platformProduct?: ReturnType<typeof getPlatformOrderItemDisplay>;
  matchedDetails?: MatchedProductDetail[];
  compositeCost?: { amount: number; source: "outbound" | "current" } | null;
  onEditMatch?: () => void;
  onReplaceForOrder?: () => void;
  originalOrderedName?: string;
  onAddBundleItem?: () => void;
  onRemoveComponent?: () => void;
  onAdoptPlatformImage?: () => void;
  onPurchase?: () => void;
  showEditMatch?: boolean;
  compact?: boolean;
  canViewProductCosts?: boolean;
  matchedProduct?: AutoPickOrderItem['matchedProduct'];
  showMatchStatus?: boolean;
  returnedQuantity?: number;
  returnedDetails?: Array<{
    createdAt: string;
    reason: string;
    quantity: number;
    refundAmount?: number;
    extraExpense?: number;
  }>;
  isRefunded?: boolean;
  isJdOrder?: boolean;
  isMeituanOrder?: boolean;
  isTaobaoOrder?: boolean;
  isDoudianOrder?: boolean;
  isBundleMain?: boolean;
  isBundleComponent?: boolean;
  bundleComponentCount?: number;
  isBundleExpanded?: boolean;
  onToggleBundleExpand?: () => void;
}) {
  const [refundDetailsOpen, setRefundDetailsOpen] = useState(false);
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const row = platformProduct || display;
  const thumbnail = row.image;
  const expandedImage = (platformProduct ? platformProduct.originalImage : display.image) || thumbnail;
  const imageDescription = platformProduct ? `平台订单图 · ${row.name}` : row.name;

  const matchMeta = (() => {
    if ((matchedProduct as any)?.ignoreOutbound) {
      return {
        text: "无需出库",
        className: "bg-slate-500/10 text-slate-700 dark:text-slate-400",
      };
    }
    const isUnmatched = !matchedProduct
      || (matchedProduct as any).isUnmatched === true
      || (!matchedProduct.productId && !matchedProduct.shopProductId);

    if (isUnmatched) {
      return {
        text: display.optionalMatch ? "可选" : "未匹配",
        className: "bg-rose-500/10 text-rose-700 dark:text-rose-400",
      };
    }
    return null;
  })();

  const isPlatformPureId = Boolean(row.sku && /^\d{7,}$/.test(String(row.sku).trim()));
  const shouldShowItemSku = Boolean(row.sku && row.sku !== "-" && !isPlatformPureId);
  const costSource = compositeCost === undefined ? display.costSource : compositeCost?.source;
  const isOutboundCost = costSource === "outbound";
  const estimatedCost = !isOutboundCost && compositeCost === undefined ? display.estimatedPurchaseCost : undefined;
  const unitCost = compositeCost === undefined ? estimatedCost?.unitCost ?? display.costPrice : compositeCost?.amount;
  const batchCost = canViewProductCosts && (isOutboundCost || costSource === "current")
    && typeof unitCost === "number" && Number.isFinite(unitCost) && unitCost >= 0
    ? unitCost.toFixed(2)
    : null;
  const baseUnitCost = display.costPrice;
  const showBaseUnitCost = compositeCost === undefined && !isOutboundCost && typeof baseUnitCost === "number" && Number.isFinite(baseUnitCost);
  const allocatedFee = batchCost !== null && estimatedCost && showBaseUnitCost
    ? Math.round(Number(batchCost) * 100) - Math.round(baseUnitCost * 100)
    : 0;
  const batchCostTitle = compositeCost ? "匹配商品合计成本" : isOutboundCost ? "本单出库成本" : "待出库批次成本";
  const itemBadgeClassName = "inline-flex h-4 items-center rounded-full px-1.5 font-semibold leading-none max-sm:text-[10px] sm:h-6 sm:px-2";
  const batchCostBadgeClassName = cn(itemBadgeClassName, "shrink-0 whitespace-nowrap bg-emerald-500/10 tabular-nums text-emerald-700 focus-visible:outline-2 focus-visible:outline-current dark:text-emerald-400");
  const batchCostDetails = batchCost !== null ? (
    <dl className="space-y-2 tabular-nums">
      {showBaseUnitCost ? (
        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-muted-foreground">单件进价</dt>
          <dd className="shrink-0 font-medium">¥{baseUnitCost.toFixed(2)}</dd>
        </div>
      ) : null}
      {allocatedFee > 0 && estimatedCost ? (
        <div className="flex items-baseline justify-between gap-2">
          <dt className="text-muted-foreground">{estimatedCost.feeLabel}分摊</dt>
          <dd className="shrink-0 font-medium">{toCurrency(allocatedFee)}</dd>
        </div>
      ) : null}
      <div className={cn("flex items-baseline justify-between gap-2", showBaseUnitCost && "border-t border-foreground/10 pt-2")}>
        <dt className="font-medium text-foreground">{compositeCost ? (isOutboundCost ? "实际出库成本" : "预计出库成本") : isOutboundCost ? "实际单件成本" : "预计单件成本"}</dt>
        <dd className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">¥{batchCost}</dd>
      </div>
    </dl>
  ) : null;
  const addAccessory = !isBundleComponent ? onAddBundleItem : undefined;
  const accessoryButtonColors = "bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 focus-visible:outline-amber-500/70 max-sm:focus-visible:-outline-offset-1 max-sm:focus-visible:outline-1 dark:bg-amber-400/12 dark:text-amber-300 dark:hover:bg-amber-400/20 dark:focus-visible:outline-amber-300/60";
  const bundleToggle = bundleComponentCount !== undefined && bundleComponentCount > 0 && onToggleBundleExpand ? (
    <button
      type="button"
      onClick={onToggleBundleExpand}
      aria-expanded={Boolean(isBundleExpanded)}
      aria-label={`${isBundleExpanded ? "收起" : "展开"} ${bundleComponentCount} 件配件`}
      title={isBundleExpanded ? "收起配件" : "展开配件"}
      className={cn(
        "inline-flex shrink-0 cursor-pointer items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold leading-none tabular-nums text-muted-foreground transition-colors hover:bg-foreground/12 hover:text-foreground focus-visible:outline-1 focus-visible:outline-current",
        compact ? "h-4" : "h-5 sm:px-2 sm:text-[11px]",
        isBundleExpanded ? "bg-foreground/12 text-foreground" : "bg-foreground/6",
      )}
    >
      <span>{bundleComponentCount}件<span className="hidden sm:inline">配件</span></span>
      {isBundleExpanded ? <ChevronUp size={10} aria-hidden="true" /> : <ChevronDown size={10} aria-hidden="true" />}
    </button>
  ) : null;
  const showMatchEditorButton = (!platformProduct || isBundleComponent) && showEditMatch && onEditMatch;

  return (
    <>
      <div className={cn(
        "flex min-w-0 max-w-full items-center transition-colors",
        isBundleComponent
          ? "rounded-xl sm:bg-black/[0.02] dark:sm:bg-white/[0.025]"
          : "rounded-xl hover:bg-black/[0.025] dark:hover:bg-white/[0.03]",
        compact
          ? "gap-2 px-2 py-1.5"
          : "gap-2 px-2 py-2 sm:gap-3 sm:px-2.5 sm:py-2.5"
      )}>
        <div className={cn(
          "group/product-image relative shrink-0",
          compact ? "size-9" : "size-10 sm:size-11"
        )}>
          {thumbnail && thumbnail !== failedThumbnail ? (
            <button
              type="button"
              onClick={() => setIsPreviewOpen(true)}
              className={cn("group block size-full cursor-zoom-in overflow-hidden rounded-lg bg-transparent outline-none transition-transform focus-visible:outline-2 focus-visible:outline-sky-500 active:scale-95", !compact && "sm:rounded-xl")}
              title={platformProduct ? "查看平台订单商品图" : "查看大图"}
            >
              <Image
                src={thumbnail}
                alt={imageDescription}
                width={44}
                height={44}
                className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                unoptimized
                onError={() => setFailedThumbnail(thumbnail)}
              />
            </button>
          ) : (
            <div className={cn("flex size-full items-center justify-center rounded-lg bg-foreground/4 text-muted-foreground/30", !compact && "sm:rounded-xl")}>
              <Package2 size={16} />
            </div>
          )}
          {onPurchase ? (
            <button
              type="button"
              aria-label={`新建采购单：${display.name}`}
              title="新建采购单"
              className={cn(
                "absolute -right-1 -bottom-1 size-4.5 cursor-pointer items-center justify-center rounded-md border border-white/40 bg-white/60 text-stone-800 shadow-sm shadow-black/15 backdrop-blur-sm transition-opacity hover:bg-white/80 focus-visible:outline-2 focus-visible:outline-sky-500 dark:bg-white/65",
                expandedImage && thumbnail !== failedThumbnail ? "hidden" : "inline-flex",
                "pointer-fine:pointer-events-none pointer-fine:inline-flex pointer-fine:opacity-0 pointer-fine:group-hover/product-image:pointer-events-auto pointer-fine:group-hover/product-image:opacity-100 pointer-fine:group-focus-within/product-image:pointer-events-auto pointer-fine:group-focus-within/product-image:opacity-100",
              )}
              onClick={(event) => {
                event.stopPropagation();
                onPurchase();
              }}
            >
              <ShoppingCart size={11} aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <div
            className={cn(
              "flex min-w-0 items-center gap-1 font-medium text-foreground",
              compact ? "text-xs leading-4" : "text-[13px] leading-5 sm:text-sm"
            )}
          >
            {platformProduct && !isBundleComponent ? (
              <MatchedProductDetails
                products={matchedDetails}
                ignored={matchMeta?.text === "无需出库"}
                onEditMatch={showEditMatch ? onEditMatch : undefined}
              />
            ) : null}
            {bundleToggle}
            <span className="min-w-0 flex-1 truncate" title={row.name}>{row.name}</span>
          </div>
          {originalOrderedName && !platformProduct ? <p className="truncate text-[10px] text-muted-foreground" title={originalOrderedName}>本单换货 · 原下单 {originalOrderedName}</p> : null}
          <div className={cn(
            "mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 font-medium text-muted-foreground sm:gap-x-1.5",
            compact ? "text-[10px]" : "text-[11px] sm:mt-1"
          )}>
            {shouldShowItemSku ? (
              <span className={cn(itemBadgeClassName, "min-w-0 max-w-full bg-sky-500/10 font-mono text-sky-700 dark:bg-sky-400/12 dark:text-sky-300")} title={row.sku}><span className="truncate">{row.sku}</span></span>
            ) : null}
            <span className={cn(itemBadgeClassName, "shrink-0 bg-violet-500/10 tabular-nums text-violet-700 max-sm:px-1 max-sm:text-[9px] max-sm:font-medium dark:bg-violet-400/15 dark:text-violet-300")}>x{row.quantity}</span>
            {batchCost !== null ? (
              <>
                <HoverCard openDelay={180} closeDelay={120}>
                  <HoverCardTrigger asChild>
                    <span tabIndex={0} className={cn(batchCostBadgeClassName, "hidden cursor-help sm:inline-flex")}>
                      <span className="sr-only">{batchCostTitle} </span>¥{batchCost}
                    </span>
                  </HoverCardTrigger>
                  <HoverCardContent
                    side="top"
                    align="start"
                    sideOffset={8}
                    collisionPadding={12}
                    className="z-[96000] w-56 max-w-[calc(100vw-24px)] rounded-xl p-3 text-xs shadow-lg dark:bg-[#171d2a]"
                  >
                    <p className="font-semibold text-foreground">{batchCostTitle}</p>
                    <div className="mt-2.5">{batchCostDetails}</div>
                  </HoverCardContent>
                </HoverCard>
                <Dialog.Root>
                  <Dialog.Trigger asChild>
                    <button
                      type="button"
                      onClick={(event) => event.stopPropagation()}
                      className={cn(batchCostBadgeClassName, "cursor-pointer sm:hidden")}
                      aria-label={`查看${batchCostTitle} ¥${batchCost}`}
                    >
                      ¥{batchCost}
                    </button>
                  </Dialog.Trigger>
                  <DialogContent
                    showCloseButton={false}
                    aria-describedby={undefined}
                    overlayClassName="z-[96000] bg-black/55"
                    className="z-[96001] max-w-[min(20rem,calc(100%-2rem))] rounded-2xl p-4 shadow-xl dark:bg-[#171d2a]"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <DialogTitle className="text-sm">{batchCostTitle}</DialogTitle>
                      <Dialog.Close asChild>
                        <button type="button" aria-label="关闭" className="inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-foreground/8 focus-visible:outline-2 focus-visible:outline-current">
                          <X size={16} aria-hidden="true" />
                        </button>
                      </Dialog.Close>
                    </div>
                    {batchCostDetails}
                  </DialogContent>
                </Dialog.Root>
              </>
            ) : null}
            {originalOrderedName && platformProduct ? <span className="shrink-0 text-sky-700 dark:text-sky-300">本单换货</span> : null}
            {onReplaceForOrder ? (
              <button
                type="button"
                onClick={onReplaceForOrder}
                title="仅本单换货"
                aria-label="仅本单换货"
                className={cn(itemBadgeClassName, "shrink-0 cursor-pointer gap-0.5 bg-sky-500/12 text-sky-700 transition-colors hover:bg-sky-500/22 focus-visible:outline-2 focus-visible:outline-sky-500 sm:gap-1 dark:text-sky-300")}
              >
                <Repeat2 viewBox="1 1 22 22" className="size-[1.15em] -translate-y-px" aria-hidden="true" />
                <span>换货</span>
              </button>
            ) : null}
            {showMatchStatus && matchMeta && !(platformProduct && matchMeta.text === "未匹配") ? (
              <span className={cn(
                "inline-flex shrink-0 items-center rounded-full py-0.5 text-[10px] font-medium leading-none whitespace-nowrap",
                compact ? "px-1.5" : "px-1.5 sm:px-2 sm:text-[11px]",
                matchMeta.className
              )}>
                {matchMeta.text}
              </span>
            ) : null}
          {(returnedQuantity > 0 || isRefunded) ? (
            <HoverCard open={refundDetailsOpen} onOpenChange={setRefundDetailsOpen} openDelay={150}>
            <HoverCardTrigger asChild>
            <button
              type="button"
              onClick={(event) => { event.stopPropagation(); setRefundDetailsOpen(true); }}
              aria-label="查看退款详情"
              aria-expanded={refundDetailsOpen}
              title={returnedDetails?.map((detail) => `${detail.reason} · 退款 ¥${(Number(detail.refundAmount || 0) / 100).toFixed(2)}`).join("\n") || "平台已退款"}
              className="relative group inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border border-rose-500/20 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-rose-700 dark:text-rose-400 sm:px-2 sm:text-[11px]"
            >
              已退款{returnedQuantity > 0 ? ` ${returnedQuantity}/${row.quantity} 件` : ""}
            </button>
            </HoverCardTrigger>
              {returnedDetails && returnedDetails.length > 0 && (
                <HoverCardContent side="top" sideOffset={6} collisionPadding={12} className="relative w-56 max-w-[calc(100vw-24px)] overflow-hidden rounded-xl border border-rose-500/15 bg-white p-0 shadow-lg shadow-black/10 ring-0 dark:bg-[#151923] dark:shadow-black/30">
                  <button type="button" aria-label="关闭退款详情" onClick={(event) => { event.stopPropagation(); setRefundDetailsOpen(false); }} className="absolute right-1 top-1 z-10 inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-black/5 dark:hover:bg-white/5 sm:hidden"><X size={12} /></button>
                  <div className="max-h-48 overflow-y-auto px-3">
                  {returnedDetails.map((detail, detailIndex) => (
                    <div 
                      key={detailIndex} 
                      className={cn(
                        "space-y-1.5 py-2.5 text-left",
                        detailIndex > 0 && "border-t border-black/[0.06] dark:border-white/[0.06]"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3 pr-4 sm:pr-0">
                        <span className="min-w-0 break-words text-xs font-semibold text-foreground">{detail.reason || "退货退款"}</span>
                        {Number(detail.refundAmount) > 0 ? <span title="该次退款金额" className="shrink-0 text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400">¥{(Number(detail.refundAmount) / 100).toFixed(2)}</span> : null}
                      </div>
                      <div className="flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
                        <span>{Number(detail.quantity) > 0 ? `退 ${detail.quantity} 件` : "已退款"}</span>
                        {detail.createdAt ? <span className="inline-flex items-center gap-1 tabular-nums"><Clock3 size={11} />{removeYear(detail.createdAt)}</span> : null}
                      </div>
                      {Number(detail.extraExpense) > 0 ? <div className="flex items-center justify-between text-[11px] text-amber-600 dark:text-amber-400"><span>额外支出</span><span className="font-medium tabular-nums">¥{(Number(detail.extraExpense) / 100).toFixed(2)}</span></div> : null}
                    </div>
                  ))}
                  </div>
                </HoverCardContent>
              )}
            </HoverCard>
          ) : null}
        </div>
      </div>
      <div className="flex flex-col sm:flex-row shrink-0 items-center self-center justify-end gap-1 empty:hidden sm:gap-1.5">
        {showMatchEditorButton ? (
          <button
            type="button"
            onClick={showMatchEditorButton}
            title={isBundleComponent ? "改配件" : "改匹配"}
            aria-label={isBundleComponent ? "改配件" : "改匹配"}
            className={cn(
              "order-2 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full font-semibold leading-none transition-colors focus-visible:outline-2 focus-visible:outline-primary",
              isBundleComponent
                ? "order-1 size-6 bg-amber-500/12 p-0 text-amber-800 hover:bg-amber-500/22 dark:text-amber-300 sm:h-7 sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-xs"
                : compact
                  ? "size-6 bg-foreground/6 p-0 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                  : "size-6.5 bg-sky-500/10 p-0 text-sky-800 hover:bg-sky-500/20 dark:text-sky-300 sm:h-8 sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-xs"
            )}
          >
            {isBundleComponent ? (
              <>
                <Pencil size={11} className="shrink-0 sm:w-2.5 sm:h-2.5" />
                <span className="hidden sm:inline">改配件</span>
              </>
            ) : compact ? (
              <Pencil size={11} />
            ) : (
              <>
                <Pencil size={11} className="shrink-0 sm:w-3 sm:h-3" />
                <span className="hidden sm:inline">改匹配</span>
              </>
            )}
          </button>
        ) : null}

        {addAccessory ? (
          <button
            type="button"
            onClick={addAccessory}
            title="添加配件（如按需配发礼袋、赠品等）"
            aria-label="配件"
            className={cn(
              "order-1 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full p-0 font-semibold leading-none transition-colors focus-visible:z-10 focus-visible:outline-2",
              accessoryButtonColors,
              compact ? "size-7" : "size-7 sm:h-8 sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-xs"
            )}
          >
            <ShoppingBag size={compact ? 13 : 14} className="shrink-0" aria-hidden="true" />
            {!compact ? <span className="hidden sm:inline">配件</span> : null}
          </button>
        ) : null}

        {isBundleComponent && onRemoveComponent ? (
          <button
            type="button"
            onClick={onRemoveComponent}
            title="移除该配件"
            aria-label="移除该配件"
            className="order-2 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full font-medium transition-all h-6 w-6 sm:h-7 sm:w-auto p-0 sm:px-2 sm:gap-1 text-[10.5px] sm:text-xs border border-rose-500/20 bg-rose-500/8 text-rose-600 hover:bg-rose-500/18 hover:text-rose-700 dark:border-rose-400/20 dark:text-rose-400 dark:hover:bg-rose-500/20"
          >
            <Trash2 size={11} className="shrink-0 sm:w-2.5 sm:h-2.5" />
            <span className="hidden sm:inline">移除</span>
          </button>
        ) : null}
      </div>
      </div>
      {isPreviewOpen && expandedImage && typeof document !== "undefined" ? createPortal(
        <div
          className="fixed inset-0 z-[200000] flex items-center justify-center bg-black/82 p-4"
          onClick={() => setIsPreviewOpen(false)}
        >
          <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
            {onPurchase ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setIsPreviewOpen(false);
                  onPurchase();
                }}
                className="inline-flex size-10 cursor-pointer items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/20 pointer-fine:hidden"
                aria-label={`新建采购单：${display.name}`}
              >
                <ShoppingCart size={16} aria-hidden="true" />
              </button>
            ) : null}
            {onAdoptPlatformImage && platformProduct ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  setIsPreviewOpen(false);
                  onAdoptPlatformImage();
                }}
                className="flex size-10 cursor-pointer items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/20"
                title="使用美团图片更新主图"
                aria-label="使用美团图片更新主图"
              >
                <ImageUp size={18} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setIsPreviewOpen(false)}
              className="flex size-10 cursor-pointer items-center justify-center rounded-full bg-white/12 text-white transition-colors hover:bg-white/20"
              aria-label="关闭大图"
            >
              <X size={20} />
            </button>
          </div>
          <div
            className="relative max-h-[86dvh] w-full max-w-4xl flex flex-col items-center justify-center"
            onClick={(event) => event.stopPropagation()}
          >
            <Image
              src={expandedImage}
              alt={imageDescription}
              width={1200}
              height={1200}
              className="max-h-[86dvh] w-full rounded-2xl object-contain shadow-2xl"
              unoptimized
              onError={() => setIsPreviewOpen(false)}
            />
            <div className="mt-3 truncate text-center text-sm font-medium text-white/90">{imageDescription}</div>
          </div>
        </div>,
        document.body
      ) : null}
    </>
  );
}

export type OpenOrderItemPurchase = (order: AutoPickOrder, target: OrderPurchaseTarget) => void;

export function OrderItemBundleGroup({
  item,
  index,
  order,
  deleted,
  readOnly,
  canViewProductCosts,
  onOpenMatchEditor,
  onRemoveBundleComponent,
  returnedItemQuantityMap,
  returnedItemDetailsMap,
  isJdPlatformOrder,
  isMeituanPlatformOrder,
  onAdoptMeituanImage,
  onOpenItemPurchase,
  compact = false,
}: {
  item: AutoPickOrderItem;
  index: number;
  order: AutoPickOrder;
  deleted: boolean;
  readOnly: boolean;
  canViewProductCosts: boolean;
  onOpenMatchEditor: (order: AutoPickOrder, item: AutoPickOrderItem, options?: {
    autoOutbound?: boolean;
    componentIndex?: number;
    componentDisplay?: any;
    currentBundleItems?: any[];
    isAddingBundleItem?: boolean;
    orderOnlyReplacement?: boolean;
  }) => void;
  onRemoveBundleComponent?: (order: AutoPickOrder, item: AutoPickOrderItem, componentIndex: number, componentName?: string, currentBundleItems?: any[]) => void;
  returnedItemQuantityMap?: Map<string, number>;
  returnedItemDetailsMap?: Map<string, any[]>;
  isJdPlatformOrder?: boolean;
  isMeituanPlatformOrder?: boolean;
  onAdoptMeituanImage?: (order: AutoPickOrder, item: AutoPickOrderItem, display: { name: string; image: string | null }) => void;
  onOpenItemPurchase?: OpenOrderItemPurchase;
  compact?: boolean;
}) {
  const displays = getExpandedOrderItemDisplays(item, order.platform);
  const isCompositeMatch = item.matchedProduct?.isCompositeMatch === true;
  const isBundle = displays.length > 1 && (!isCompositeMatch || item.matchedProduct?.isBundle === true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [componentToRemove, setComponentToRemove] = useState<{ cIdx: number; name: string } | null>(null);

  const purchaseAction = (display: OrderPurchaseTarget, useMainMatch = false) => {
    if (!onOpenItemPurchase || deleted || readOnly || isUnmatchedOrIgnoredItem(item)) return undefined;
    const match = useMainMatch ? item.matchedProduct : undefined;
    const shopProductId = display.shopProductId || match?.shopProductId;
    const productId = display.productId || match?.productId || (match?.sourceType === "product" ? match.id : undefined);
    if ((!shopProductId && !productId) || /[+＋]/.test(shopProductId || "")) return undefined;
    const target = { ...display, shopProductId, productId, shopName: display.shopName || match?.shopName || order.matchedShopName };
    return () => onOpenItemPurchase(order, target);
  };

  const outboundReturnDetails = Array.isArray(order.outboundReturnDetails) ? order.outboundReturnDetails : [];
  const isOrderFullyReturned = Boolean(
    order.outboundMeta?.isFullyReturned
    || (order.status && /已退款|退款成功|全额退款/.test(order.status))
  );
  const isSingleItemOrder = (order.items?.length || 0) <= 1;
  const hasOutboundReturn = outboundReturnDetails.length > 0 || (order.outboundMeta?.totalRefundAmount || 0) > 0;

  const rawReturnedQuantity = returnedItemQuantityMap?.get(getReturnedProductKey(item)) || 0;
  const platformRefundQuantity = readMaiyatianItemRefundQuantity(item.rawPayload, order.rawPayload);
  const isItemReturned = platformRefundQuantity > 0 || rawReturnedQuantity > 0 || isOrderFullyReturned || (isSingleItemOrder && (hasOutboundReturn || Number(order.refundAmount || 0) > 0));
  const canReplaceForOrder = !readOnly && !deleted && !isCancelledStatus(order.status)
    && !hasOrderRefundState(order) && !isItemReturned && !hasOutboundReturn && Boolean(order.matchedShopId)
    && Boolean(item.matchedProduct?.shopProductId && item.matchedProduct.sourceType === "shopProduct")
    && (!isCompositeMatch || item.matchedProduct?.orderOnlyReplacement === true);
  const onReplaceForOrder = canReplaceForOrder ? () => onOpenMatchEditor(order, item, { orderOnlyReplacement: true }) : undefined;
  const originalOrderedName = item.matchedProduct?.orderOnlyReplacement ? item.productName : undefined;
  const returnedQuantity = platformRefundQuantity > 0
    ? platformRefundQuantity
    : rawReturnedQuantity > 0
    ? rawReturnedQuantity 
    : (isItemReturned ? (item.quantity || 1) : 0);

  const rawReturnedDetails = returnedItemDetailsMap?.get(getReturnedProductKey(item)) || [];
  const platformReturnedDetails = readMaiyatianItemRefundDetails(item.rawPayload, order.rawPayload);
  const returnedDetails = platformReturnedDetails.length > 0
    ? platformReturnedDetails
    : rawReturnedDetails.length > 0
    ? rawReturnedDetails
    : (isItemReturned && outboundReturnDetails.length > 0
        ? outboundReturnDetails.filter((e) => !isRematchReturnReason(e?.reason)).map((entry) => ({
            createdAt: String(entry.createdAt || ""),
            reason: String(entry.reason || "").trim() || "退货退款",
            quantity: returnedQuantity,
            refundAmount: Number(entry.refundAmount || 0),
            extraExpense: Number(entry.extraExpense || 0),
          }))
        : []);
  const isJd = isJdPlatformOrder ?? isJdOrder(order.platform);
  const isMeituan = isMeituanPlatformOrder ?? isMeituanOrder(order.platform);
  const platformProduct = getPlatformOrderItemDisplay(item, order.platform);
  const match = item.matchedProduct;
  const primaryMatchDetails = (display: typeof displays[number]): MatchedProductDetail[] | undefined => {
    if (!platformProduct || !match || ("isUnmatched" in match && match.isUnmatched) || ("ignoreOutbound" in match && match.ignoreOutbound)
      || (!match.shopProductId && !match.productId)) return undefined;
    return [{
      name: match.name,
      sku: match.sku || "",
      image: match.image || null,
      quantity: display.quantity,
      costPrice: display.costPrice,
      costSource: display.costSource,
      stock: display.stock,
    }];
  };
  const singleMatchedShopProductId = String(item.matchedProduct?.shopProductId || item.matchedProduct?.id || "").trim();
  const canAdoptMeituanImage = Boolean(
    isMeituan
    && item.id
    && item.platformImage
    && item.matchedProduct?.orderOnlyReplacement !== true
    && item.matchedProduct?.sourceType === "shopProduct"
    && singleMatchedShopProductId
    && !/[+＋]/.test(singleMatchedShopProductId)
    && !isCompositeMatch
    && onAdoptMeituanImage
  );

  if (isCompositeMatch && displays.length > 0) {
    const storedCompositeCount = Array.isArray(item.matchedProduct?.compositeItems)
      ? item.matchedProduct.compositeItems.length
      : 0;
    const explicitlyTypedCompositeDisplays = displays.filter((display) => display.displayType === "composite");
    const compositeDisplays = explicitlyTypedCompositeDisplays.length > 0
      ? explicitlyTypedCompositeDisplays
      : displays.slice(0, Math.max(1, storedCompositeCount || displays.length));
    const explicitlyTypedAccessoryDisplays = displays.filter((display) => display.displayType === "accessory");
    const accessoryDisplays = explicitlyTypedAccessoryDisplays.length > 0
      ? explicitlyTypedAccessoryDisplays
      : displays.slice(compositeDisplays.length);
    const shownDisplays = platformProduct ? compositeDisplays.slice(0, 1) : compositeDisplays;
    const groupCostSource = compositeDisplays[0]?.costSource;
    const costs = compositeDisplays.map((entry) => {
      const cost = entry.costSource === "current" ? entry.estimatedPurchaseCost?.unitCost ?? entry.costPrice : entry.costPrice;
      return entry.costSource === groupCostSource && typeof cost === "number" && Number.isFinite(cost) && cost >= 0
        ? Math.round(cost * 100) * entry.quantity
        : null;
    });
    const groupCost = groupCostSource && costs.every((cost) => cost !== null)
      ? { amount: costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0) / 100, source: groupCostSource }
      : null;
    const compositeDetails = platformProduct ? compositeDisplays.map((display) => ({
      name: display.name,
      sku: display.shopProductSku || "",
      image: display.image,
      quantity: display.quantity,
      costPrice: display.costPrice,
      costSource: display.costSource,
      stock: display.stock,
      onPurchase: purchaseAction(display),
    })) : undefined;

    return (
      <div className="space-y-1.5">
        {shownDisplays.map((display, compositeIndex) => (
          <ProductStripItem
            canViewProductCosts={canViewProductCosts}
            key={`${item.productNo || item.productName}-${index}-${display.sku}-${compositeIndex}`}
            display={display}
            onPurchase={platformProduct ? undefined : purchaseAction(display)}
            platformProduct={platformProduct}
            matchedDetails={compositeDetails}
            compositeCost={platformProduct ? groupCost : undefined}
            bundleComponentCount={compositeIndex === 0 ? accessoryDisplays.length : undefined}
            isBundleExpanded={isExpanded}
            onToggleBundleExpand={compositeIndex === 0 ? () => setIsExpanded((expanded) => !expanded) : undefined}
            onReplaceForOrder={compositeIndex === 0 ? onReplaceForOrder : undefined}
            originalOrderedName={compositeIndex === 0 ? originalOrderedName : undefined}
            compact={compact}
            showEditMatch={!deleted && !readOnly}
            onEditMatch={() => onOpenMatchEditor(order, item)}
            onAddBundleItem={!deleted && !readOnly
              ? () => onOpenMatchEditor(order, item, {
                  isAddingBundleItem: true,
                  currentBundleItems: accessoryDisplays,
                })
              : undefined}
            matchedProduct={item.matchedProduct}
            showMatchStatus={true}
            returnedQuantity={returnedQuantity}
            returnedDetails={returnedDetails}
            isRefunded={isItemReturned}
            isJdOrder={isJd}
            isMeituanOrder={isMeituan}
            isTaobaoOrder={isTaobaoOrder(order.platform)}
            isDoudianOrder={isDoudianOrder(order.platform)}
          />
        ))}

        {isExpanded && accessoryDisplays.length > 0 ? (
          <div className={cn(
            compact
              ? "ml-1.5 pl-1.5 border-l-2 border-black/10 dark:border-white/10 space-y-1 pt-0.5"
              : "ml-2 sm:ml-4 pl-2 sm:pl-3 border-l-2 border-black/10 dark:border-white/10 space-y-1.5 pt-0.5"
          )}>
            {accessoryDisplays.map((display, accessoryIndex) => (
              <ProductStripItem
                canViewProductCosts={canViewProductCosts}
                key={`${item.productNo || item.productName}-${index}-accessory-${display.sku}-${accessoryIndex}`}
                display={display}
                onPurchase={purchaseAction(display)}
                compact={true}
                isBundleComponent={true}
                showEditMatch={!deleted && !readOnly}
                onEditMatch={() => onOpenMatchEditor(order, item, {
                  componentIndex: accessoryIndex,
                  componentDisplay: display,
                  currentBundleItems: accessoryDisplays,
                })}
                onRemoveComponent={!deleted && !readOnly && onRemoveBundleComponent ? () => {
                  setComponentToRemove({ cIdx: accessoryIndex, name: display.name });
                } : undefined}
                matchedProduct={undefined}
                showMatchStatus={false}
                returnedQuantity={0}
                returnedDetails={[]}
                isJdOrder={isJd}
                isMeituanOrder={isMeituan}
                isTaobaoOrder={isTaobaoOrder(order.platform)}
                isDoudianOrder={isDoudianOrder(order.platform)}
              />
            ))}
          </div>
        ) : null}

        <ConfirmModal
          isOpen={!!componentToRemove}
          onClose={() => setComponentToRemove(null)}
          onConfirm={() => {
            if (componentToRemove && onRemoveBundleComponent) {
              onRemoveBundleComponent(order, item, componentToRemove.cIdx, componentToRemove.name, accessoryDisplays);
            }
            setComponentToRemove(null);
          }}
          title="移除配件"
          message={`确定要为该组合移除配件【${componentToRemove?.name || ""}】吗？移除后将自动回滚对应出库并更新成本。`}
          confirmLabel="确认移除"
          cancelLabel="取消"
          variant="danger"
        />
      </div>
    );
  }

  if (!isBundle) {
    const display = isCompositeMatch
      ? getOrderItemDisplay(item, order.platform)
      : (displays[0] || getOrderItemDisplay(item, order.platform));
    return (
      <ProductStripItem
        canViewProductCosts={canViewProductCosts}
        key={`${item.productNo || item.productName}-${index}-${display.sku}-0`}
        display={display}
        onPurchase={purchaseAction(display, !isCompositeMatch)}
        platformProduct={platformProduct}
        matchedDetails={primaryMatchDetails(display)}
        onReplaceForOrder={onReplaceForOrder}
        originalOrderedName={originalOrderedName}
        compact={compact}
        showEditMatch={!deleted && !readOnly}
        onEditMatch={() => onOpenMatchEditor(order, item)}
        onAddBundleItem={!deleted && !readOnly ? () => onOpenMatchEditor(order, item, { isAddingBundleItem: true }) : undefined}
        onAdoptPlatformImage={!deleted && !readOnly && canAdoptMeituanImage
          ? () => onAdoptMeituanImage?.(order, item, display)
          : undefined}
        matchedProduct={item.matchedProduct}
        showMatchStatus={true}
        returnedQuantity={returnedQuantity}
        returnedDetails={returnedDetails}
        isRefunded={isItemReturned}
        isJdOrder={isJd}
        isMeituanOrder={isMeituan}
        isTaobaoOrder={isTaobaoOrder(order.platform)}
        isDoudianOrder={isDoudianOrder(order.platform)}
      />
    );
  }

  const mainDisplay = displays[0];
  const componentDisplays = displays.slice(1);

  return (
    <div className="space-y-1.5">
      {/* 主商品（本体） */}
      <ProductStripItem
        canViewProductCosts={canViewProductCosts}
        display={mainDisplay}
        onPurchase={purchaseAction(mainDisplay, true)}
        platformProduct={platformProduct}
        matchedDetails={primaryMatchDetails(mainDisplay)}
        onReplaceForOrder={onReplaceForOrder}
        originalOrderedName={originalOrderedName}
        compact={compact}
        isBundleMain={true}
        bundleComponentCount={componentDisplays.length}
        isBundleExpanded={isExpanded}
        onToggleBundleExpand={() => setIsExpanded((expanded) => !expanded)}
        showEditMatch={!deleted && !readOnly}
        onEditMatch={() => onOpenMatchEditor(order, item)}
        onAddBundleItem={!deleted && !readOnly ? () => onOpenMatchEditor(order, item, {
          isAddingBundleItem: true,
          currentBundleItems: componentDisplays,
        }) : undefined}
        onAdoptPlatformImage={!deleted && !readOnly && canAdoptMeituanImage
          ? () => onAdoptMeituanImage?.(order, item, mainDisplay)
          : undefined}
        matchedProduct={item.matchedProduct}
        showMatchStatus={true}
        returnedQuantity={returnedQuantity}
        returnedDetails={returnedDetails}
        isRefunded={isItemReturned}
        isJdOrder={isJd}
        isMeituanOrder={isMeituan}
        isTaobaoOrder={isTaobaoOrder(order.platform)}
        isDoudianOrder={isDoudianOrder(order.platform)}
      />

      {isExpanded ? (
          <div className="ml-2 space-y-1.5 border-l-2 border-black/10 pl-2 pt-0.5 dark:border-white/10 sm:ml-4 sm:pl-3">
            {componentDisplays.map((display, cIdx) => (
              <ProductStripItem
                canViewProductCosts={canViewProductCosts}
                key={`${item.productNo || item.productName}-${index}-${display.sku}-${cIdx + 1}`}
                display={display}
                onPurchase={purchaseAction(display)}
                compact={true}
                isBundleComponent={true}
                showEditMatch={!deleted && !readOnly}
                onEditMatch={() => onOpenMatchEditor(order, item, {
                  componentIndex: cIdx,
                  componentDisplay: display,
                  currentBundleItems: componentDisplays,
                })}
                onRemoveComponent={!deleted && !readOnly && onRemoveBundleComponent ? () => {
                  setComponentToRemove({ cIdx, name: display.name });
                } : undefined}
                matchedProduct={undefined}
                showMatchStatus={false}
                returnedQuantity={0}
                returnedDetails={[]}
                isJdOrder={isJd}
                isMeituanOrder={isMeituan}
                isTaobaoOrder={isTaobaoOrder(order.platform)}
                isDoudianOrder={isDoudianOrder(order.platform)}
              />
            ))}
          </div>
      ) : null}

      <ConfirmModal
        isOpen={!!componentToRemove}
        onClose={() => setComponentToRemove(null)}
        onConfirm={() => {
          if (componentToRemove && onRemoveBundleComponent) {
            onRemoveBundleComponent(order, item, componentToRemove.cIdx, componentToRemove.name, componentDisplays);
          }
          setComponentToRemove(null);
        }}
        title="移除配件"
        message={`确定要为该商品移除配件【${componentToRemove?.name || ""}】吗？移除后将自动回滚对应出库并更新成本。`}
        confirmLabel="确认移除"
        cancelLabel="取消"
        variant="danger"
      />
    </div>
  );
}



export function AutoCompleteStatusBadge({
  order,
  pickup,
  compact = false,
  className,
}: {
  order: Pick<AutoPickOrder, "status" | "isMainSystemSelfDelivery" | "autoCompleteAt" | "autoCompleteJobStatus">;
  pickup: boolean;
  compact?: boolean;
  className?: string;
}) {
  const terminal = isTerminalStatus(order.status);
  const abnormal = isAbnormalStatus(order.status);
  const autoCompleteFailed = hasAutoCompleteFailure(order);

  if (!pickup && !terminal && !abnormal && Boolean(order.isMainSystemSelfDelivery) && order.autoCompleteAt) {
    return (
      <OrderTimingBadge
        tone="pending"
        icon={<TimerReset size={12} />}
        label={compact ? "自动完成" : <>
          <span className="sm:hidden">自动完成</span>
          <span className="hidden sm:inline">预计自动完成</span>
        </>}
        time={formatCompactDateTime(order.autoCompleteAt)}
        title={`预计自动完成 ${formatLocalDateTime(order.autoCompleteAt)}`}
        className={className}
      />
    );
  }

  if (autoCompleteFailed && Boolean(order.isMainSystemSelfDelivery)) {
    return (
      <OrderTimingBadge tone="late" icon={<X size={12} />} label="自动完成失败" className={className} />
    );
  }

  return null;
}

export class OrderCardErrorBoundary extends Component<{ children: React.ReactNode; orderNo: string }, { hasError: boolean; error: Error | null }> {
  constructor(props: { children: React.ReactNode; orderNo: string }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: unknown) {
    console.error("OrderCard render failed for order:", this.props.orderNo, error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <article className="overflow-visible rounded-[26px] border border-rose-500/15 bg-rose-500/5 p-4 text-xs text-rose-700 dark:border-rose-500/20 dark:bg-rose-500/8 sm:rounded-[30px]">
          <div className="flex items-start gap-3">
            <span className="text-base shrink-0">⚠️</span>
            <div className="min-w-0 flex-1">
              <h4 className="font-bold text-[13px] text-rose-800 dark:text-rose-400">该订单在当前视图下渲染失败</h4>
              <p className="mt-1 font-mono text-[11px] leading-4 text-rose-600 dark:text-rose-300">单号：{this.props.orderNo}</p>
              <p className="mt-1 font-mono text-[11px] leading-4 break-all opacity-85 text-rose-600 dark:text-rose-300">{this.state.error?.stack || this.state.error?.message}</p>
            </div>
          </div>
        </article>
      );
    }
    return this.props.children;
  }
}

export interface OrderProfitBadgeProps {
  trigger?: ReactNode;
  estimated?: boolean;
  cancelReason?: string;
  order: AutoPickOrder;
  readOnly?: boolean;
  canViewProductCosts?: boolean;
  isProfitUpdating?: boolean;
  compact?: boolean;
  align?: "center" | "right";
  onOpenCostBackfill?: (order: AutoPickOrder) => void;
  onEditCommission?: () => void;
  onEditExtraExpenses?: () => void;
}

export const OrderProfitBadge = memo(function OrderProfitBadge({
  order,
  readOnly = false,
  canViewProductCosts = true,
  isProfitUpdating = false,
  compact = false,
  align = "center",
  onOpenCostBackfill,
  onEditCommission,
  onEditExtraExpenses,
  trigger,
  estimated = false,
  cancelReason,
}: OrderProfitBadgeProps) {
  const [isProfitTooltipOpen, setIsProfitTooltipOpen] = useState(false);
  const [isProfitTooltipHovering, setIsProfitTooltipHovering] = useState(false);
  const profitTooltipRef = useRef<HTMLDivElement>(null);
  const profitTooltipContentRef = useRef<HTMLDivElement>(null);
  const [profitPlacement, setProfitPlacement] = useState({ above: false, maxHeight: 0 });
  const profitTooltipHoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearProfitTooltipHoverTimeout = useCallback(() => {
    if (profitTooltipHoverTimeoutRef.current) {
      clearTimeout(profitTooltipHoverTimeoutRef.current);
      profitTooltipHoverTimeoutRef.current = null;
    }
  }, []);

  const openProfitTooltipHover = useCallback(() => {
    clearProfitTooltipHoverTimeout();
    setIsProfitTooltipHovering(true);
  }, [clearProfitTooltipHoverTimeout]);

  const closeProfitTooltipHover = useCallback(() => {
    clearProfitTooltipHoverTimeout();
    profitTooltipHoverTimeoutRef.current = setTimeout(() => {
      setIsProfitTooltipHovering(false);
      profitTooltipHoverTimeoutRef.current = null;
    }, 180);
  }, [clearProfitTooltipHoverTimeout]);

  const closeProfitTooltip = useCallback(() => {
    clearProfitTooltipHoverTimeout();
    setIsProfitTooltipHovering(false);
    setIsProfitTooltipOpen(false);
  }, [clearProfitTooltipHoverTimeout]);

  const handleProfitTooltipTriggerClick = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();
    clearProfitTooltipHoverTimeout();
    setIsProfitTooltipOpen((current) => {
      if (current) {
        setIsProfitTooltipHovering(false);
      }
      return !current;
    });
  }, [clearProfitTooltipHoverTimeout]);

  useEffect(() => {
    if (!isProfitTooltipOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!profitTooltipRef.current?.contains(event.target as Node)) {
        closeProfitTooltip();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [closeProfitTooltip, isProfitTooltipOpen]);

  useEffect(() => {
    return () => {
      clearProfitTooltipHoverTimeout();
    };
  }, [clearProfitTooltipHoverTimeout]);

  const isProfitTooltipVisible = isProfitTooltipOpen || isProfitTooltipHovering;

  useLayoutEffect(() => {
    if (!isProfitTooltipVisible) return;
    const updatePlacement = () => {
      const anchor = profitTooltipRef.current;
      const content = profitTooltipContentRef.current;
      if (!anchor || !content) return;
      if (window.innerWidth < 640) {
        setProfitPlacement({ above: false, maxHeight: 0 });
        return;
      }
      const rect = anchor.getBoundingClientRect();
      const below = Math.max(0, window.innerHeight - rect.bottom - 24);
      const aboveSpace = Math.max(0, rect.top - 24);
      const above = content.scrollHeight > below && aboveSpace > below;
      const maxHeight = above ? aboveSpace : below;
      setProfitPlacement((current) => current.above === above && current.maxHeight === maxHeight ? current : { above, maxHeight });
    };
    updatePlacement();
    const observer = new ResizeObserver(updatePlacement);
    if (profitTooltipContentRef.current) observer.observe(profitTooltipContentRef.current);
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [isProfitTooltipVisible]);

  const isPureOffline = isPureManualOfflineOrder(order);
  const displayAsOfflineOrder = isPureOffline;
  const deliveryFee = getDeliveryFee(order.delivery, order);
  const hasDeliveryAddress = Boolean(String(order.userAddress || "").trim());
  const pickup = Boolean(order.isPickup) || (displayAsOfflineOrder && deliveryFee <= 0 && !hasDeliveryAddress);
  const showManualDeliveryMarker = displayAsOfflineOrder && !pickup;

  const effectiveRawExpectedIncome = order.expectedIncome;
  const expectedIncome = getExpectedIncome(effectiveRawExpectedIncome, order.actualPaid, order.platformCommission, order.platform);
  const serviceFeeRate = Number(order.serviceFeeRate || 0);
  const productCost = Number(order.productCost || 0);
  const productCostBreakdown = Array.isArray(order.productCostBreakdown) ? order.productCostBreakdown : [];
  const canEditProductCost = !readOnly && canViewProductCosts && productCostBreakdown.length > 0 && Boolean(onOpenCostBackfill);
  const refundAmount = Math.max(0, Number(order.refundAmount || 0));
  const hasRefundAmount = refundAmount > 0;
  const isFullyRefunded = isOrderFullyRefunded(order);
  const cancelled = isCancelledStatus(order.status) || isFullyRefunded;
  const settlementIncome = Math.max(0, expectedIncome);
  const settlementAfterRate = Math.round(settlementIncome * (1 - serviceFeeRate));
  const hasPureProfit = typeof order.pureProfit === "number" && Number.isFinite(order.pureProfit);
  const pureProfit = hasPureProfit ? Number(order.pureProfit) : 0;
  const productCostStatusText = getProductCostStatusText(order);
  const returnExtraExpense = Math.max(0, Number(order.returnExtraExpense || 0));
  const hasReturnExtraExpense = returnExtraExpense > 0;
  const extraExpenses = Array.isArray(order.extraExpenses) ? order.extraExpenses : [];
  const extraExpensesRows = extraExpenses.map((expense) => {
    const isIncome = expense.type === "income";
    return {
      label: expense.name || (isIncome ? "额外收入" : "意外花费"),
      value: isIncome ? `+${toCurrency(expense.amount)}` : `-${toCurrency(expense.amount)}`,
      editable: !readOnly && Boolean(onEditExtraExpenses),
      onEdit: readOnly || !onEditExtraExpenses ? undefined : () => {
        closeProfitTooltip();
        onEditExtraExpenses();
      },
    };
  });

  if (!shouldShowOrderProfitBadge(order, canViewProductCosts, isProfitUpdating)) {
    return null;
  }

  const cancelledCommissionLoss = typeof order.cancelledCommissionLoss === "number" && order.cancelledCommissionLoss > 0
    ? order.cancelledCommissionLoss
    : (cancelled
        ? resolveCancelledJDDeliveredCommissionLoss({
            platform: order.platform,
            delivery: order.delivery,
            rawPayload: order.rawPayload,
            completedAt: order.completedAt,
            platformCommission: order.platformCommission,
            actualPaid: order.actualPaid,
            expectedIncome: order.expectedIncome,
          })
        : 0);

  const pureProfitTooltipRows: Array<{ label: string; value: string; editable?: boolean; onEdit?: () => void }> = hasPureProfit
    ? (cancelled
      ? [
          { label: "订单状态", value: order.retainedRefundIncome ? "已退货，部分退款" : isFullyRefunded ? "全单已退款" : "订单已取消" },
          ...(order.retainedRefundIncome ? [{ label: "退款后保留收入", value: toCurrency(order.retainedRefundIncome) }] : []),
          ...(deliveryFee > 0 ? [{ label: "配送费损失", value: toCurrency(-deliveryFee) }] : []),
          ...(cancelledCommissionLoss > 0 ? [{ label: "平台佣金损失（送达不退）", value: toCurrency(-cancelledCommissionLoss) }] : []),
          ...(hasReturnExtraExpense ? [{ label: "退货支出", value: toCurrency(-returnExtraExpense) }] : []),
          ...extraExpensesRows,
        ]
      : showManualDeliveryMarker
      ? [
          { label: "订单收入", value: toCurrency(expectedIncome) },
          { label: "扣配送费", value: toCurrency(-deliveryFee) },
          ...extraExpensesRows,
        ]
      : order.isMainSystemSelfDelivery
      ? [
          { label: "扣平台佣金", value: toCurrency(order.platformCommission) },
          ...(deliveryFee > 0 ? [{ label: "扣配送费", value: toCurrency(-deliveryFee) }] : []),
          {
            label: "扣刷单佣金",
            value: toCurrency(- (typeof order.brushCommission === "number" ? Math.round(order.brushCommission * 100) : -pureProfit - Number(order.platformCommission || 0) - deliveryFee)),
            editable: !readOnly && Boolean(onEditCommission),
            onEdit: readOnly || !onEditCommission ? undefined : () => {
              closeProfitTooltip();
              onEditCommission();
            },
          },
          ...extraExpensesRows,
        ]
      : [
          { label: "预计到手", value: toCurrency(expectedIncome) },
          { label: `扣抽出 ${formatPercent(serviceFeeRate)} 后`, value: toCurrency(settlementAfterRate) },
          { label: "减配送费", value: toCurrency(deliveryFee) },
          ...(canViewProductCosts ? [{ label: "减货品成本", value: toCurrency(productCost), editable: canEditProductCost }] : []),
          ...(hasReturnExtraExpense ? [{ label: "减退货支出", value: toCurrency(returnExtraExpense) }] : []),
          ...extraExpensesRows,
        ])
    : productCostStatusText
      ? [
          { label: "预计到手", value: toCurrency(expectedIncome) },
          { label: "抽出率", value: formatPercent(serviceFeeRate) },
          { label: "配送费", value: toCurrency(deliveryFee) },
          ...(canViewProductCosts ? [{ label: "货品成本", value: productCostStatusText, editable: canEditProductCost }] : []),
          ...(hasReturnExtraExpense ? [{ label: "退货支出", value: toCurrency(returnExtraExpense) }] : []),
          ...extraExpensesRows,
        ]
      : [];

  return (
    <div
      ref={profitTooltipRef}
      className="group/profit relative inline-flex"
      onMouseEnter={openProfitTooltipHover}
      onMouseLeave={closeProfitTooltipHover}
    >
      {trigger ? (
        <button type="button" onClick={handleProfitTooltipTriggerClick} aria-expanded={isProfitTooltipVisible} aria-label="查看当前订单利润" className="inline-flex cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {trigger}
        </button>
      ) : hasPureProfit && !(canViewProductCosts && productCostStatusText) ? (
        <button
          type="button"
          onClick={handleProfitTooltipTriggerClick}
          aria-expanded={isProfitTooltipVisible}
          className={cn(
            orderHeaderBadgeClassName,
            "cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-current",
            compact && "h-6 gap-1 sm:h-6",
            pureProfit >= 0
              ? "bg-emerald-500/12 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
              : "bg-rose-500/12 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300",
          )}
        >
          <span>{compact ? "利润" : "纯利润"}</span>
          <span className="font-bold tabular-nums">{toCurrency(pureProfit)}</span>
        </button>
      ) : readOnly || !onOpenCostBackfill ? (
        <span
          className={cn(
            "inline-flex min-w-0 items-center gap-1 rounded-full border border-orange-500/20 bg-orange-500/10 px-2 text-[11px] font-medium leading-none text-orange-700 dark:text-orange-300",
            compact ? "px-2.5 py-1 text-xs" : "h-7 sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[13px]"
          )}
        >
          <span className="shrink-0">成本</span>
          <span className="truncate">{productCostStatusText}</span>
        </span>
      ) : (
        <button
          type="button"
          onClick={() => onOpenCostBackfill(order)}
          className={cn(
            "inline-flex min-w-0 items-center gap-1 rounded-full border border-orange-500/20 bg-orange-500/10 px-2 text-[11px] font-medium leading-none text-orange-700 transition-all hover:border-orange-500/35 hover:bg-orange-500/14 dark:text-orange-300 cursor-pointer",
            compact ? "px-2.5 py-1 text-xs" : "h-7 sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[13px]"
          )}
        >
          <span className="shrink-0">成本</span>
          <span className="truncate">{productCostStatusText}</span>
        </button>
      )}

      {pureProfitTooltipRows.length > 0 ? (
        <>
          <div
            className={cn(
              "pointer-events-none absolute hidden h-4 w-70 sm:block",
              profitPlacement.above ? "bottom-full" : "top-full",
              align === "right" ? "right-0" : "left-1/2 -translate-x-1/2"
            )}
          />
          {isProfitTooltipOpen ? (
            <div
              className="fixed inset-0 z-40 bg-slate-950/42 sm:hidden"
              onPointerDown={(event) => {
                event.preventDefault();
                closeProfitTooltip();
              }}
              onClick={closeProfitTooltip}
            />
          ) : null}
          {isProfitTooltipVisible ? (
            <div
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute z-40 hidden h-3 w-3 rotate-45 border-slate-200/90 bg-white/98 dark:border-white/12 dark:bg-[#171b22]/96 sm:block",
                profitPlacement.above ? "bottom-full mb-1.5 border-r border-b" : "top-full mt-1.5 border-l border-t",
                align === "right" ? "right-6" : "left-1/2 -translate-x-1/2"
              )}
            />
          ) : null}
          {isProfitTooltipVisible ? (
            <div
              ref={profitTooltipContentRef}
              style={profitPlacement.maxHeight ? { maxHeight: profitPlacement.maxHeight } : undefined}
              className={cn(
                "fixed left-1/2 top-1/2 z-50 w-[min(328px,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-black/10 bg-white p-3.5 text-left shadow-[0_24px_64px_rgba(15,23,42,0.28)] dark:border-white/12 dark:bg-[#111622] dark:shadow-[0_28px_72px_rgba(0,0,0,0.7)] sm:absolute sm:z-30 sm:w-[296px] sm:translate-y-0",
                profitPlacement.above ? "sm:top-auto sm:bottom-full sm:mb-3" : "sm:top-full sm:mt-3",
                align === "right"
                  ? "sm:right-0 sm:left-auto sm:translate-x-0"
                  : "sm:left-1/2 sm:right-auto sm:-translate-x-1/2"
              )}
            >
              <button
                type="button"
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  closeProfitTooltip();
                }}
                onClick={(event) => {
                  event.stopPropagation();
                  closeProfitTooltip();
                }}
                className="absolute right-3 top-3 inline-flex h-7 w-7 items-center justify-center rounded-full border border-black/10 bg-black/[0.03] text-muted-foreground transition-colors hover:text-foreground dark:border-white/10 dark:bg-white/[0.06] sm:hidden"
                aria-label="关闭利润计算"
              >
                <X size={13} />
              </button>

              <div className="flex items-center gap-2.5 border-b border-black/[0.06] pb-2.5 pr-8 dark:border-white/[0.07] sm:pr-0">
                <span className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
                  hasPureProfit
                    ? (pureProfit >= 0
                      ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400")
                    : "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                )}>
                  <Wallet size={13} />
                </span>
                <div className="min-w-0">
                  <div className="text-[10.5px] font-semibold tracking-wider text-muted-foreground">
                    利润拆解
                  </div>
                  <div className="text-[13px] font-bold leading-tight text-foreground">
                    {estimated ? "预计利润计算" : hasPureProfit ? "纯利润计算" : "成本状态"}
                  </div>
                </div>
              </div>

              {cancelReason ? (
                <div className="mt-2.5 rounded-xl border border-rose-500/15 bg-rose-500/[0.06] px-2.5 py-1.5 text-[11.5px] text-rose-600 dark:text-rose-300">
                  取消原因：{cancelReason}
                </div>
              ) : null}

              <div className="mt-2.5 divide-y divide-black/[0.05] rounded-xl border border-black/[0.06] bg-black/[0.015] dark:divide-white/[0.05] dark:border-white/[0.07] dark:bg-white/[0.025]">
                {pureProfitTooltipRows.map((row) => {
                  const labelText = row.label || "";
                  const iconMeta = /到手|实收|收入|实付/.test(labelText)
                    ? { Icon: Wallet, tone: "bg-sky-500/12 text-sky-600 dark:text-sky-400" }
                    : /抽出|佣金|服务费|扣点/.test(labelText)
                      ? { Icon: Coins, tone: "bg-violet-500/12 text-violet-600 dark:text-violet-400" }
                      : /配送|运费/.test(labelText)
                        ? { Icon: Truck, tone: "bg-amber-500/12 text-amber-600 dark:text-amber-400" }
                        : /货品|成本/.test(labelText)
                          ? { Icon: Package2, tone: "bg-cyan-500/12 text-cyan-600 dark:text-cyan-400" }
                          : /意外|额外|花费/.test(labelText)
                            ? { Icon: NotebookPen, tone: "bg-orange-500/12 text-orange-600 dark:text-orange-400" }
                            : { Icon: Minus, tone: "bg-black/[0.06] text-muted-foreground dark:bg-white/[0.08]" };
                  const RowIcon = iconMeta.Icon;

                  return (
                    <div
                      key={row.label}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-[12px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className={cn("flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-lg", iconMeta.tone)}>
                          <RowIcon size={12} />
                        </span>
                        <span className="truncate text-foreground/80 dark:text-white/75">
                          {row.label}
                        </span>
                      </div>
                      <span className="flex shrink-0 items-center gap-1.5 font-mono text-[12.5px] font-bold tabular-nums text-foreground">
                        <span>{row.value}</span>
                        {row.editable ? (
                          <button
                            type="button"
                            aria-label={row.onEdit ? "修改明细" : "修改货品成本"}
                            title={row.onEdit ? "修改明细" : "修改货品成本"}
                            onClick={() => {
                              closeProfitTooltip();
                              if (row.onEdit) {
                                row.onEdit();
                              } else if (onOpenCostBackfill) {
                                onOpenCostBackfill(order);
                              }
                            }}
                            className="inline-flex h-5.5 w-5.5 cursor-pointer items-center justify-center rounded-md border border-sky-500/20 bg-sky-500/10 text-sky-600 transition-colors hover:bg-sky-500/20 dark:text-sky-400"
                          >
                            <Pencil size={10.5} className="shrink-0" />
                          </button>
                        ) : null}
                      </span>
                    </div>
                  );
                })}
              </div>

              {!readOnly && onEditExtraExpenses ? (
                <button
                  type="button"
                  onClick={() => {
                    closeProfitTooltip();
                    onEditExtraExpenses();
                  }}
                  className="mt-2 inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-500/30 bg-amber-500/[0.06] text-[11px] font-semibold text-amber-700 transition-colors hover:border-amber-500/50 hover:bg-amber-500/12 dark:border-amber-400/25 dark:bg-amber-400/[0.06] dark:text-amber-300"
                >
                  <Plus size={12} />
                  <span>{extraExpenses.length > 0 ? "管理意外花费明细" : "添加意外花费"}</span>
                </button>
              ) : null}

              {canViewProductCosts && hasPureProfit && productCostBreakdown.length > 0 ? (
                <div className="mt-2.5 rounded-xl border border-black/[0.06] bg-black/[0.015] p-2.5 dark:border-white/[0.07] dark:bg-white/[0.025]">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-muted-foreground">
                    <ShoppingBag size={11} className="opacity-70" />
                    <span>货品成本明细</span>
                  </div>
                  <div className="mt-2 divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                    {productCostBreakdown.map((item, index) => {
                      const costComposition = getProductCostComposition(item);
                      return (
                        <div key={`${item.name}-${index}`} className="flex items-start justify-between gap-2.5 py-1.5 first:pt-0 last:pb-0 text-[11.5px]">
                          <div className="min-w-0">
                            <div className="truncate font-medium text-foreground">
                              {item.name}
                            </div>
                            <div className="mt-0.5 flex flex-wrap gap-x-1 font-mono text-[10.5px] tabular-nums text-muted-foreground">
                              <span>×{item.quantity} · {toCurrency(item.unitCost)}/件</span>
                              {costComposition ? (
                                <span>({toCurrency(costComposition.baseUnitCost)}+{toCurrency(costComposition.additionalFee)}{costComposition.feeLabel})</span>
                              ) : null}
                            </div>
                          </div>
                          <div className="shrink-0 font-mono text-[11.5px] font-bold tabular-nums text-foreground">
                            {toCurrency(item.totalCost)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className={cn(
                "mt-2.5 flex items-center justify-between gap-4 rounded-xl border px-3 py-2.5",
                hasPureProfit
                  ? (pureProfit >= 0
                    ? "border-emerald-500/25 bg-emerald-500/10"
                    : "border-rose-500/25 bg-rose-500/10")
                  : "border-amber-500/25 bg-amber-500/10"
              )}>
                <span className="whitespace-nowrap text-[12.5px] font-bold text-foreground">
                  {estimated ? "预计纯利润" : hasPureProfit ? "最终纯利润" : "当前状态"}
                </span>
                <span className={cn(
                  "whitespace-nowrap font-mono text-[15px] font-black tabular-nums",
                  hasPureProfit
                    ? (pureProfit >= 0 ? "text-emerald-600 dark:text-emerald-300" : "text-rose-600 dark:text-rose-300")
                    : "text-amber-600 dark:text-amber-300"
                )}>
                  {hasPureProfit ? toCurrency(pureProfit) : productCostStatusText}
                </span>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
});

export const OrderCard = memo(function OrderCard({
  order,
  expanded,
  actingId,
  readOnly = false,
  canExpandDetails = true,
  canViewProductCosts = true,
  showFullOrderNo = false,
  allowCustomerHistory = true,
  isProfitUpdating = false,
  onToggleExpanded,
  onRunAction,
  onOpenCostBackfill,
  onOpenMatchEditor,
  onRemoveBundleComponent,
  onRefresh,
  onProductImageUpdated,
  onOpenItemPurchase,
}: {
  order: AutoPickOrder;
  expanded: boolean;
  actingId: string;
  readOnly?: boolean;
  canExpandDetails?: boolean;
  canViewProductCosts?: boolean;
  showFullOrderNo?: boolean;
  allowCustomerHistory?: boolean;
  isProfitUpdating?: boolean;
  onToggleExpanded: (id: string) => void;
  onRunAction: (orderId: string, action: OrderAction) => void;
  onOpenCostBackfill: (order: AutoPickOrder) => void;
  onOpenMatchEditor: (order: AutoPickOrder, item: AutoPickOrderItem, options?: {
    autoOutbound?: boolean;
    componentIndex?: number;
    componentDisplay?: any;
    currentBundleItems?: any[];
    isAddingBundleItem?: boolean;
    orderOnlyReplacement?: boolean;
  }) => void;
  onRemoveBundleComponent?: (order: AutoPickOrder, item: AutoPickOrderItem, componentIndex: number, componentName?: string, currentBundleItems?: any[]) => void;
  onRefresh?: () => void;
  onProductImageUpdated?: (shopProductId: string, image: string) => void;
  onOpenItemPurchase?: OpenOrderItemPurchase;
}) {
  const { showToast } = useToast();
  const [isUpdatingBrush, setIsUpdatingBrush] = useState(false);
  const [isAmountEditorOpen, setIsAmountEditorOpen] = useState(false);
  const [isDeliveryFeeEditorOpen, setIsDeliveryFeeEditorOpen] = useState(false);
  const [isSavingDeliveryFee, setIsSavingDeliveryFee] = useState(false);
  const [isOfflineEditorOpen, setIsOfflineEditorOpen] = useState(false);
  const [isSavingOfflineEdit, setIsSavingOfflineEdit] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isDeletingOffline, setIsDeletingOffline] = useState(false);
  const [isCommissionEditorOpen, setIsCommissionEditorOpen] = useState(false);
  const [editCommissionValue, setEditCommissionValue] = useState("");
  const [isSavingCommission, setIsSavingCommission] = useState(false);
  const [isExtraExpensesModalOpen, setIsExtraExpensesModalOpen] = useState(false);
  const [isShopEditorOpen, setIsShopEditorOpen] = useState(false);
  const [meituanImageUpdateTarget, setMeituanImageUpdateTarget] = useState<{
    itemId: string;
    shopProductId: string;
    productName: string;
    currentImage: string | null;
    platformImage: string;
  } | null>(null);
  const [isUpdatingMeituanImage, setIsUpdatingMeituanImage] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [isAdminRemarkModalOpen, setIsAdminRemarkModalOpen] = useState(false);
  const [localAdminRemark, setLocalAdminRemark] = useState<string | null>(() => order.adminRemark ?? null);

  useEffect(() => {
    setLocalAdminRemark(order.adminRemark ?? null);
  }, [order.adminRemark]);

  const handleSaveAdminRemark = useCallback(async (nextRemark: string) => {
    try {
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminRemark: nextRemark,
        }),
      });
      if (res.ok) {
        showToast(nextRemark ? "订单备注已保存" : "订单备注已清除", "success");
        setLocalAdminRemark(nextRemark || null);
        onRefresh?.();
        return true;
      }
      const data = await res.json().catch(() => ({}));
      showToast(data.error || "保存订单备注失败", "error");
      return false;
    } catch (err) {
      console.error("保存订单备注失败", err);
      showToast("网络请求失败，请稍后重试", "error");
      return false;
    }
  }, [order.id, showToast, onRefresh]);

  const handleAdoptMeituanImage = useCallback(async () => {
    const target = meituanImageUpdateTarget;
    if (!target) return;
    try {
      setIsUpdatingMeituanImage(true);
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/items/${encodeURIComponent(target.itemId)}/adopt-image`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopProductId: target.shopProductId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "更新店铺商品主图失败");
      }
      showToast("美团商品图已下载并更新为店铺商品主图", "success");
      if (onProductImageUpdated && typeof data.image === "string") {
        onProductImageUpdated(target.shopProductId, data.image);
      } else {
        onRefresh?.();
      }
      setMeituanImageUpdateTarget(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "更新店铺商品主图失败", "error");
    } finally {
      setIsUpdatingMeituanImage(false);
    }
  }, [meituanImageUpdateTarget, onProductImageUpdated, onRefresh, order.id, showToast]);

  const handleUpdateBrush = useCallback(async (val: boolean, repairBrushReturn = false) => {
    if (val === order.isMainSystemSelfDelivery && !repairBrushReturn) return;
    try {
      setIsUpdatingBrush(true);
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isMainSystemSelfDelivery: val, ...(repairBrushReturn ? { repairBrushReturn: true } : {}) }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        const returnedOutboundCount = Array.isArray(data.returnedOutboundIds) ? data.returnedOutboundIds.length : 0;
        const returnedStockMessage = returnedOutboundCount > 0 ? `，已退回 ${returnedOutboundCount} 笔关联出库` : "";
        if (repairBrushReturn) {
          showToast("刷单退库记录已修复，已退回的库存不会重复入库", "success");
        } else if (val && data?.brushSync?.ok === false) {
          showToast(`刷单标记已更新${returnedStockMessage}，但暂未同步到刷单列表：${getBrushSyncSkippedReasonText(data.brushSync.reason) || "当前订单不符合刷单同步条件"}`, "error");
        } else {
          showToast(val ? `刷单标记修改成功${returnedStockMessage}，已同步刷单列表` : "刷单标记已取消，刷单列表已同步清理", "success");
        }
        onRefresh?.();
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || "修改失败", "error");
      }
    } catch (err) {
      console.error("更新刷单状态失败", err);
      showToast("网络请求失败，请稍后重试", "error");
    } finally {
      setIsUpdatingBrush(false);
    }
  }, [order.id, order.isMainSystemSelfDelivery, showToast, onRefresh]);

  const handleSaveDeliveryFee = useCallback(async ({ deliveryFee: nextDeliveryFee }: { deliveryFee: number }) => {
    try {
      setIsSavingDeliveryFee(true);
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deliveryFee: nextDeliveryFee,
        }),
      });
      if (res.ok) {
        showToast("配送费修改成功，已计入取消订单损失", "success");
        onRefresh?.();
        return true;
      }
      const data = await res.json().catch(() => ({}));
      showToast(data.error || "修改配送费失败", "error");
      return false;
    } catch (err) {
      console.error("修改配送费失败", err);
      showToast("网络请求失败，请稍后重试", "error");
      return false;
    } finally {
      setIsSavingDeliveryFee(false);
    }
  }, [order.id, onRefresh, showToast]);

  const handleSaveOfflineOrder = useCallback(async (values: {
    actualPaid: number;
    deliveryFee: number;
    userAddress: string;
    customerRemark: string;
    items?: EditableOfflineOrderItem[];
  }) => {
    try {
      setIsSavingOfflineEdit(true);
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          offlineEdit: values,
        }),
      });
      if (res.ok) {
        showToast("线下订单修改成功", "success");
        onRefresh?.();
        return true;
      }
      const data = await res.json().catch(() => ({}));
      showToast(data.error || "修改失败", "error");
      return false;
    } catch (err) {
      console.error("修改线下订单失败", err);
      showToast("网络请求失败，请稍后重试", "error");
      return false;
    } finally {
      setIsSavingOfflineEdit(false);
    }
  }, [order.id, showToast, onRefresh]);

  const handleDeleteOfflineOrder = useCallback(async () => {
    try {
      setIsDeletingOffline(true);
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: "线下订单录入有误，作废并回滚出库",
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "作废失败", "error");
        return;
      }

      const returnedOutboundCount = Number(data.returnedOutboundCount || 0);
      showToast(
        returnedOutboundCount > 0
          ? `线下订单已作废，并回滚 ${returnedOutboundCount} 张出库单`
          : "线下订单已作废",
        "success"
      );
      onRefresh?.();
    } catch (err) {
      console.error("作废线下订单失败", err);
      showToast("网络请求失败，请稍后重试", "error");
    } finally {
      setIsDeletingOffline(false);
    }
  }, [order.id, showToast, onRefresh]);

  const visibleItems = getVisibleOrderItems(order.items);
  const unmatchedPlaceholderItem = (order.items || []).find(isUnmatchedOrIgnoredItem);
  const itemCount = getItemCount(visibleItems);
  const usefulCustomerRemark = readOrderCustomerRemark(order.rawPayload, order.customerRemark);
  const isFullyRefunded = isOrderFullyRefunded(order);
  const completed = !isFullyRefunded && isCompletedStatus(order.status);
  const cancelled = isCancelledStatus(order.status) || isFullyRefunded;
  const cancelReason = cancelled ? (getCancelReason(order) || (isFullyRefunded ? "全单退款" : "")) : "";
  const deleted = getBaseAutoPickStatusDisplay(order.status) === "已删除";
  const terminal = isTerminalStatus(order.status) || isFullyRefunded;
  const abnormal = isAbnormalStatus(order.status);
  const deliveryFee = getDeliveryFee(order.delivery, order);
  const isSelfDeliveryFeeExempt = isSelfDeliveryForFee(order.delivery, order.rawPayload ?? order.isMainSystemSelfDelivery);
  const effectiveSendFee = isSelfDeliveryFeeExempt
    ? 0
    : (() => {
        const fee = readDeliveryFeeFromValue(order.delivery, order.rawPayload);
        if (fee > 0) return fee;
        const fallbackFee = Number((order.delivery as Record<string, unknown> | undefined)?.sendFee);
        if (Number.isFinite(fallbackFee) && fallbackFee > 0) return fallbackFee;
        return null;
      })();
  const hasDeliveryAddress = Boolean(String(order.userAddress || "").trim());
  const isPureOffline = isPureManualOfflineOrder(order);
  const [routeOpen, setRouteOpen] = useState(false);
  const displayAsOfflineOrder = isPureOffline;
  const pickup = Boolean(order.isPickup) || (displayAsOfflineOrder && deliveryFee <= 0 && !hasDeliveryAddress);
  const showManualDeliveryMarker = displayAsOfflineOrder && !pickup;
  const showPlatformActions = !displayAsOfflineOrder;
  const hideDeletedOfflineIncome = deleted && displayAsOfflineOrder;
  const deliveryCancelled = isDeliveryCancelledOrEmpty(order);
  const delivering = !pickup && !deliveryCancelled && isDeliveringStatus(order.status);
  const riderAssigned = !deliveryCancelled && isAutoPickOrderRiderAssigned(order);
  const isLockedSubscribe = isLockedSubscribeOrder(order);
  const selfDeliveryActive = isAutoPickOrderSelfDeliveryActive(order);
  const cannotSelfDeliver = Boolean(actingId) || terminal || delivering || selfDeliveryActive || pickup || riderAssigned || isLockedSubscribe;
  const selfDeliveryQueue = readQueuedSelfDelivery(order.queuedSelfDelivery);
  const selfDeliveryQueued = selfDeliveryQueue?.status === "waiting";
  const selfDeliveryRunning = selfDeliveryQueue?.status === "running";
  const readyForSelfDelivery = isOrderReadyForQueuedSelfDelivery(order);
  const selfDeliveryAction: OrderAction = selfDeliveryQueued || !readyForSelfDelivery ? "queue-self-delivery" : "self-delivery";
  const selfDeliveryLabel = selfDeliveryRunning ? "正在自配…" : selfDeliveryQueued ? "取消自动自配" : readyForSelfDelivery ? "自配" : "拣货后自配";
  const selfDeliveryDisabled = Boolean(order.isSubscribe) || selfDeliveryRunning || (selfDeliveryQueued ? Boolean(actingId) : cannotSelfDeliver);
  const queuedSelfDeliveryTitle = selfDeliveryQueue?.error || (selfDeliveryQueued ? "已标记拣货后自动自配，点击取消" : "先标记，平台完成拣货后自动发起自配");

  const selfDeliveryTitle = pickup
    ? "到店自取订单不需要发起自配送"
    : isLockedSubscribe
    ? "预约单尚未到达配送时间，不能发起自配"
    : terminal
    ? (cancelled ? "订单已取消，不能发起自配" : "订单已完成，不能再次发起自配")
    : riderAssigned
      ? "骑手已接单，不能发起自配"
      : delivering || selfDeliveryActive
        ? "订单已在配送中，不能重复发起自配"
        : "发起商家自配送";
  const hasOutbound = Boolean(order.hasOutbound);
  const showBrushMarker = !pickup && !showManualDeliveryMarker && order.isMainSystemSelfDelivery;
  const canRepairBrushReturn = Boolean(order.isMainSystemSelfDelivery) && isFullyRefunded
    && !isCancelledStatus(order.status) && !deleted
    && !hasOrderRefundState({ status: order.status, rawPayload: order.rawPayload });
  const orderTypeLabel = getOrderTypeLabel(order);
  const platformMeta = getPlatformBadgeMeta(order.platform, order.rawPayload);
  const effectiveRawExpectedIncome = order.expectedIncome;
  const expectedIncome = getExpectedIncome(effectiveRawExpectedIncome, order.actualPaid, order.platformCommission, order.platform);
  const effectiveActualPaid = (displayAsOfflineOrder || String(order.platform || "").toLowerCase() === "other")
    && (!order.actualPaid || Number(order.actualPaid) <= 0)
    && expectedIncome > 0
      ? expectedIncome
      : Math.max(0, Number(order.actualPaid || 0));
  const displayedPlatformCommission = !hasOrderRefundState(order) && !isJdOrder(order.platform)
    && Number.isFinite(Number(expectedIncome))
    && Number.isFinite(Number(effectiveActualPaid))
    ? Math.round(Number(effectiveActualPaid || 0) - Number(expectedIncome || 0))
    : order.platformCommission;
  const commissionDisplay = getCommissionDisplay(displayedPlatformCommission);
  const rawDeliveryFeeInOrder = Number((order.delivery as Record<string, unknown> | undefined)?.sendFee || 0);
  const hasPureProfit = typeof order.pureProfit === "number" && Number.isFinite(order.pureProfit);
  const pureProfit = hasPureProfit ? Number(order.pureProfit) : 0;
  const productCostStatusText = getProductCostStatusText(order);
  const refundAmount = Math.max(0, Number(order.refundAmount || 0));
  const hasRefundAmount = refundAmount > 0;
  const returnExtraExpense = Math.max(0, Number(order.returnExtraExpense || 0));
  const hasReturnExtraExpense = returnExtraExpense > 0;
  const customerName = getDisplayText(order.customerName);
  const customerPhone = getDisplayText(order.customerPhone);
  const customerMaskedPhone = getDisplayText(order.customerMaskedPhone);
  const customerPhoneExtension = getDisplayText(order.customerPhoneExtension);
  const customerPrivacyPhone = (() => {
    if (customerPhone === "-") return "-";
    if (customerPhoneExtension === "-") return customerPhone;
    const ext = customerPhoneExtension.trim();
    if (!ext) return customerPhone;
    if (customerPhone.endsWith(`_${ext}`) || customerPhone.endsWith(`-${ext}`) || customerPhone.endsWith(`#${ext}`)) {
      return customerPhone;
    }
    const match = customerPhone.match(/^(.+?)[_#-]([0-9]+)$/);
    if (match) {
      const existingExt = match[2];
      if (existingExt === ext) {
        return customerPhone;
      }
      return `${match[1]}_${ext}`;
    }
    return `${customerPhone}_${ext}`;
  })();
  const isUnsupportedPlatform = order.platform === "淘宝"
    || order.platform === "京东"
    || order.platform === "线下交易"
    || String(order.platform || "").includes("线下")
    || String(order.platform || "").toLowerCase() === "other"
    || displayAsOfflineOrder
    || isPureOffline
    || isUnsupportedCustomerTypePayload(order.rawPayload);
  const usesCustomerMemory = Boolean(getCustomerMemoryPlatform(order.platform));
  const resolvedCustomerType = usesCustomerMemory
    ? order.customerType || "new"
    : isUnsupportedPlatform ? null
    : (order.customerType || readCustomerTypeFromOrderPayload(order.rawPayload));
  const customerPhoneTail = extractCustomerPhoneTail(order);
  const renderCustomerTypeBadge = (extraClassName?: string) => {
    if (!resolvedCustomerType) return null;
    const canOpenHistory = allowCustomerHistory && resolvedCustomerType === "returning" && Boolean(customerPhoneTail);
    const title = canOpenHistory
      ? `查看老客历史订单（尾号 ${customerPhoneTail}）`
      : usesCustomerMemory && resolvedCustomerType === "new"
        ? "本店本平台暂无匹配的顾客历史记录，标记为新客（含刷单、取消及退款订单）"
        : undefined;
    return (
      <CustomerTypeBadge
        type={resolvedCustomerType}
        title={title}
        className={extraClassName}
        onOpenHistory={canOpenHistory ? () => setHistoryModalOpen(true) : undefined}
      />
    );
  };
  const logisticPlatform = getDisplayText(order.delivery?.logisticName || "第三方平台");
  const deliveryFeeLabel = pickup ? "自提" : isSelfDeliveryFeeExempt ? "自配" : (String(order.delivery?.logisticName || "").trim() || "配送");
  const riderName = getDisplayText(order.delivery?.riderName);
  const deliveryRiderLabel = riderName === "-" ? deliveryFeeLabel : `${deliveryFeeLabel} · ${riderName}`;
  const riderPhone = getDisplayText(order.delivery?.riderPhone);
  const expectedIncomeDisplay = hideDeletedOfflineIncome ? "-" : toCurrency(expectedIncome);
  const actualPaidDisplay = hideDeletedOfflineIncome ? "-" : toCurrency(effectiveActualPaid);
  const pureProfitDisplay = hideDeletedOfflineIncome
    ? "-"
    : (hasPureProfit ? toCurrency(pureProfit) : (productCostStatusText || "-"));
  const serviceFeeRate = Number(order.serviceFeeRate || 0);
  const productCost = Number(order.productCost || 0);
  const productCostBreakdown = Array.isArray(order.productCostBreakdown) ? order.productCostBreakdown : [];
  const outboundReturnDetails = Array.isArray(order.outboundReturnDetails) ? order.outboundReturnDetails : [];
  const productKeyByOutboundItemId = productCostBreakdown.reduce((acc, item) => {
    const outboundOrderItemId = String(item.outboundOrderItemId || "").trim();
    if (!outboundOrderItemId) return acc;
    const shopProductId = String(item.shopProductId || "").trim();
    const productId = String(item.productId || "").trim();
    acc.set(
      outboundOrderItemId,
      shopProductId ? `shop:${shopProductId}` : productId ? `product:${productId}` : ""
    );
    return acc;
  }, new Map<string, string>());
  const returnedItemQuantityMap = outboundReturnDetails.reduce((acc, entry) => {
    if (isRematchReturnReason(entry?.reason)) return acc;
    for (const item of entry.items || []) {
      const outboundOrderItemId = String(item.outboundOrderItemId || "").trim();
      const key = productKeyByOutboundItemId.get(outboundOrderItemId) || "";
      if (!key) continue;
      acc.set(key, (acc.get(key) || 0) + Math.max(0, Number(item.quantity || 0)));
    }
    return acc;
  }, new Map<string, number>());
  const returnedItemDetailsMap = outboundReturnDetails.reduce((acc, entry) => {
    if (isRematchReturnReason(entry?.reason)) return acc;
    for (const item of entry.items || []) {
      const outboundOrderItemId = String(item.outboundOrderItemId || "").trim();
      const key = productKeyByOutboundItemId.get(outboundOrderItemId) || "";
      if (!key) continue;
      const list = acc.get(key) || [];
      list.push({
        createdAt: String(entry.createdAt || ""),
        reason: String(entry.reason || "").trim() || "退货",
        quantity: Math.max(0, Number(item.quantity || 0)),
        refundAmount: Number(entry.refundAmount || 0),
        extraExpense: Number(entry.extraExpense || 0),
      });
      acc.set(key, list);
    }
    return acc;
  }, new Map<string, Array<{ createdAt: string; reason: string; quantity: number; refundAmount?: number; extraExpense?: number }>>());
  const isJdPlatformOrder = isJdOrder(order.platform);
  const isDoudianPlatformOrder = isDoudianOrder(order.platform);
  const isMeituanPlatformOrder = isMeituanOrder(order.platform);
  const canEditExpectedIncome = canEditOrderExpectedIncome(order, readOnly);
  const isCancelledOrRefunded = cancelled || deleted || abnormal || Boolean(order.refundAmount && order.refundAmount > 0) || Boolean(order.status && /退|消|cancel|refund/i.test(order.status)) || Boolean(order.delivery?.track && /取消|退单/.test(String(order.delivery.track)));
  const canEditDeliveryFee = !readOnly && isCancelledOrRefunded;
  const displayDeliveryFee = effectiveSendFee != null
    ? effectiveSendFee
    : (typeof (order.delivery as any)?.manualDeliveryFee === "number"
      ? (order.delivery as any).manualDeliveryFee
      : (deliveryFee > 0 ? deliveryFee : 0));
  const sourceLabel = getOrderSourceLabel(order);
  const deadlineDisplay = getDeadlineDisplay(order);
  const deliveryCompletion = completed && !pickup ? getDeliveryCompletion(order, deadlineDisplay) : null;
  const completedAt = deliveryCompletion?.completedAt || readOrderTimestamp(order.completedAt);
  const completedAtDisplay = completedAt ? formatLocalDateTime(completedAt, true) : null;
  const completionLabel = pickup && !displayAsOfflineOrder ? "已取货" : deliveryCompletion?.label || "已完成";
  const autoCompleteFailed = hasAutoCompleteFailure(order);
  const autoOutboundFailed = hasAutoOutboundFailure(order);
  const autoOutboundRecoveryMessage = getAutoOutboundRecoveryMessage(order.autoOutboundError, !readOnly && Boolean(onOpenItemPurchase));
  const footerDeadlineDisplay = deadlineDisplay.replace(/(?<!\d)\d{4}[-/](?=\d{2}[-/]\d{2}\s)/g, "");
  const footerCompletedAt = completedAtDisplay ? removeYear(completedAtDisplay) : null;
  const footerDeadlineLabel = pickup ? "取货时间" : order.isSubscribe ? "预约时间" : "最晚送达";
  const footerDeadlineTime = formatCompactDateTime(footerDeadlineDisplay, true);

  return (
    <>
      {routeOpen && <OrderRouteModal order={order} onClose={() => setRouteOpen(false)} />}
      {historyModalOpen && customerPhoneTail ? (
        <CustomerHistoryModal
          isOpen={historyModalOpen}
          onClose={() => setHistoryModalOpen(false)}
          phoneTail={customerPhoneTail}
          currentOrderId={order.id}
          currentOrderNo={order.orderNo}
          shopId={order.shopId || undefined}
          shopName={order.matchedShopName || undefined}
          maskedPhone={customerMaskedPhone !== "-" ? customerMaskedPhone : undefined}
        />
      ) : null}
      <article className="min-w-0 overflow-visible rounded-[26px] border border-black/8 bg-white/78 shadow-xs transition-all hover:border-black/12 dark:border-white/10 dark:bg-white/4 sm:rounded-[30px]">
        <div className="border-b border-black/6 px-3.5 py-3.5 dark:border-white/6 sm:px-5 sm:py-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between sm:gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-col gap-2.5 sm:gap-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                  <span className={cn(orderHeaderBadgeClassName, "max-w-full bg-foreground/8 pl-1 text-foreground sm:pl-1.5")}>
                    <span className="inline-flex size-5 shrink-0 items-center justify-center sm:size-6">
                      <Image
                        src={platformMeta.iconSrc}
                        alt={platformMeta.iconAlt}
                        width={16}
                        height={16}
                        className="size-3.5 object-contain sm:size-4"
                        unoptimized
                      />
                    </span>
                    <span
                      className={cn(
                        "min-w-0 font-extrabold tabular-nums tracking-tight sm:text-sm",
                        showFullOrderNo && "max-w-52 truncate font-mono sm:text-xs"
                      )}
                      title={showFullOrderNo ? `平台订单号：${order.orderNo}` : `当日流水号：${order.dailyPlatformSequence || 0}`}
                    >
                      {showFullOrderNo ? `单号 ${order.orderNo || order.id}` : `#${order.dailyPlatformSequence || 0}`}
                    </span>
                  </span>
                  {readOnly ? (
                    <span
                      className={cn(orderHeaderBadgeClassName, "min-w-0 max-w-[calc(100vw-10rem)] bg-foreground/5 text-muted-foreground sm:max-w-55")}
                    >
                      <Store size={13} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{sourceLabel || "未绑定门店"}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsShopEditorOpen(true);
                      }}
                      title="点击修改订单归属门店"
                      aria-haspopup="dialog"
                      className={cn(orderHeaderBadgeClassName, "min-w-0 max-w-[calc(100vw-10rem)] cursor-pointer bg-foreground/5 text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary sm:max-w-55")}
                    >
                      <Store size={13} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{sourceLabel || "+ 绑定门店"}</span>
                    </button>
                  )}
                  {order.isSubscribe ? <ScheduledOrderBadge /> : null}
                  {pickup && !displayAsOfflineOrder ? (
                    <span className="inline-flex h-7 items-center rounded-full border border-sky-500/15 bg-sky-500/10 px-2 text-[11px] font-medium leading-none text-sky-700 dark:text-sky-400 sm:h-8 sm:px-2.5 sm:text-[13px]">
                      到店自取
                    </span>
                  ) : null}
                  {showBrushMarker ? <BrushOrderBadge /> : null}
                  {shouldShowAutoOutboundRecovery(order) ? (
                    readOnly ? (
                      <span
                        title={autoOutboundRecoveryMessage}
                        className={cn(orderHeaderBadgeClassName, "bg-rose-500/12 text-rose-700 dark:text-rose-300")}
                      >
                        <span>出库待处理</span>
                      </span>
                    ) : (
                      <span className="group/outbound relative inline-flex">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            // 清除当前焦点，避免悬浮层在弹窗打开时产生残留闪烁
                            (e.currentTarget as HTMLElement)?.blur();

                            const targetItem = getAutoOutboundRecoveryTargetItem(order);
                            if (targetItem) {
                              onOpenMatchEditor(order, targetItem, { autoOutbound: true });
                              return;
                            }

                            // 已经全部配对好，直接执行出库操作，进入出库环节
                            void onRunAction(order.id, "outbound");
                          }}
                          disabled={actingId === `${order.id}:outbound`}
                          className={cn(
                            orderHeaderBadgeClassName,
                            "cursor-pointer bg-rose-500/12 text-rose-700 transition-colors hover:bg-rose-500/22 focus-visible:outline-2 focus-visible:outline-rose-500 disabled:cursor-not-allowed disabled:opacity-60 dark:text-rose-300"
                          )}
                        >
                          {actingId === `${order.id}:outbound` ? (
                            <Loader2 size={13} className="shrink-0 animate-spin" aria-hidden="true" />
                          ) : null}
                          <span>{actingId === `${order.id}:outbound` ? "处理中..." : "出库待处理"}</span>
                        </button>
                        
                        {/* Tooltip 浮层 */}
                        <div className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-2 w-72 -translate-x-1/2 scale-95 opacity-0 transition-all duration-200 ease-out group-hover/outbound:pointer-events-auto group-hover/outbound:scale-100 group-hover/outbound:opacity-100">
                          <div className="relative rounded-xl border border-slate-200/90 bg-white/98 px-3.5 py-2.5 text-xs shadow-xl dark:border-white/12 dark:bg-[#171b22]/96">
                            {/* 小三角 */}
                            <div className="absolute top-full left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1 rotate-45 border-r border-b border-slate-200/90 bg-white dark:border-white/12 dark:bg-[#171b22]" />
                            <div className="mb-1 flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                              <TriangleAlert size={12} className="shrink-0" />
                              <span>自动出库失败原因</span>
                            </div>
                            <div className="text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300 wrap-break-word font-normal text-left">
                              {autoOutboundRecoveryMessage}
                            </div>
                          </div>
                        </div>
                      </span>
                    )
                  ) : null}
                  <QueuedSelfDeliveryNotice order={order} />
                  <StatusBadge order={order} isProfitUpdating={isProfitUpdating} canViewProductCosts={canViewProductCosts} showCompleted={showBrushMarker} />
                  <OrderProfitBadge
                    order={order}
                    readOnly={readOnly}
                    canViewProductCosts={canViewProductCosts}
                    isProfitUpdating={isProfitUpdating}
                    onOpenCostBackfill={onOpenCostBackfill}
                    onEditCommission={readOnly ? undefined : () => {
                      const currentVal = typeof order.brushCommission === "number"
                        ? order.brushCommission
                        : (-pureProfit - Number(order.platformCommission || 0)) / 100;
                      setEditCommissionValue(String(currentVal > 0 ? currentVal : ""));
                      setIsCommissionEditorOpen(true);
                    }}
                    onEditExtraExpenses={readOnly ? undefined : () => {
                      setIsExtraExpensesModalOpen(true);
                    }}
                  />
                  {isProfitUpdating ? (
                    <span
                      role="status"
                      aria-live="polite"
                      className="animate-in fade-in motion-reduce:animate-none inline-flex h-7 min-w-[7.25rem] items-center justify-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2 text-[11px] font-medium leading-none text-sky-700 duration-200 dark:text-sky-300 sm:h-8 sm:gap-1.5 sm:px-2.5 sm:text-[13px]"
                    >
                      <Loader2 size={11} className="animate-spin sm:h-3 sm:w-3" />
                      <span className="truncate">正在计算利润...</span>
                    </span>
                  ) : null}
                </div>

                <div className="w-full rounded-[18px] border border-black/8 bg-black/2 px-3 py-2.5 dark:border-white/10 dark:bg-white/3 sm:hidden">
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">实付</div>
                      <div className="mt-0.5 truncate text-sm font-semibold text-foreground">{actualPaidDisplay}</div>
                    </div>
                    {canEditExpectedIncome ? (
                      <div className="min-w-0 text-right">
                        <button
                          type="button"
                          onClick={() => setIsAmountEditorOpen(true)}
                          aria-label="修改商家到手"
                          className="flex w-full flex-col items-end rounded-xl p-1 -mr-1 -my-0.5 text-right transition hover:opacity-85 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                              到手
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-sm font-semibold text-foreground">
                            {expectedIncomeDisplay}
                          </div>
                        </button>
                      </div>
                    ) : (
                      <div className="min-w-0 text-right">
                        <div className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">到手</div>
                        <div className="mt-0.5 truncate text-sm font-semibold text-foreground">{expectedIncomeDisplay}</div>
                      </div>
                    )}
                    <div className="col-span-2 flex min-w-0 items-center justify-between border-t border-black/6 pt-2 dark:border-white/8">
                      <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{commissionDisplay.label}</span>
                      <span className="truncate text-sm font-semibold text-foreground">{commissionDisplay.value}</span>
                    </div>
                  </div>
                </div>

                <div className="hidden sm:flex sm:flex-wrap sm:justify-end sm:gap-2">
                  <OrderAmountPill label="实付" value={actualPaidDisplay} />
                  <OrderAmountPill label="到手" value={expectedIncomeDisplay} onEdit={canEditExpectedIncome ? () => setIsAmountEditorOpen(true) : undefined} />
                  <OrderAmountPill label={commissionDisplay.label} value={commissionDisplay.value} />
                  {effectiveSendFee != null || canEditDeliveryFee ? (
                    <OrderAmountPill label={deliveryFeeLabel} value={toCurrency(displayDeliveryFee)} onEdit={canEditDeliveryFee ? () => setIsDeliveryFeeEditorOpen(true) : undefined} />
                  ) : null}
                </div>
              </div>

              <div className="min-w-0 flex-1">
                {/* PC 端：展示单行时间、距离以及接在后面的配送地址 */}
                <div className="hidden sm:flex sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2 text-xs font-medium text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 size={13} />
                    {formatLocalDateTime(order.orderTime, true)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 max-w-[280px] md:max-w-[420px] lg:max-w-[560px] min-w-0 leading-[18px]">
                    <button type="button" disabled={pickup} onClick={() => setRouteOpen(true)} title="查看配送地图" aria-label="查看配送地图" className="relative inline-flex shrink-0 items-center gap-1.5 rounded-full transition-colors enabled:cursor-pointer enabled:bg-foreground/5 enabled:px-2 enabled:py-0.5 enabled:hover:bg-foreground/10 enabled:hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                      <MapPin size={13} className="shrink-0 text-slate-400 dark:text-zinc-500" />
                      <span className="truncate shrink-0">{pickup ? "-" : (order.distanceKm != null ? formatDistanceKm(order.distanceKm) : "距离待同步")}</span>
                      {!pickup && <RiderDistance order={order} />}
                    </button>
                    {renderCustomerTypeBadge()}
                    {!pickup && order.userAddress ? (
                      <>
                        <span className="mx-1 text-slate-300 dark:text-zinc-700 font-normal shrink-0">·</span>
                        <span className="truncate text-foreground/80 font-normal leading-[18px]" title={order.userAddress}>
                          {order.userAddress}
                        </span>
                      </>
                    ) : null}
                  </span>
                </div>

                {/* 移动端：展示精致小卡片面板，包含地址与配送费（优化后） */}
                {pickup ? (
                  <div className="mt-2.5 rounded-2xl border border-black/5 bg-black/2 p-2.5 dark:border-white/5 dark:bg-white/3 flex items-center justify-between text-xs font-medium sm:hidden">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Clock3 size={12} className="shrink-0 text-slate-400 dark:text-zinc-500" />
                      <span>{formatLocalDateTime(order.orderTime, true)}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                      自提单
                    </span>
                  </div>
                ) : (
                  <div className="mt-2.5 rounded-2xl border border-black/5 bg-black/2 p-2.5 dark:border-white/5 dark:bg-white/3 space-y-2 text-xs font-medium sm:hidden">
                    <div className="flex min-w-0 items-center justify-between gap-1 text-muted-foreground">
                      <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                        <Clock3 size={12} className="shrink-0 text-slate-400 dark:text-zinc-500" />
                        <span>{formatLocalDateTime(order.orderTime, true)}</span>
                      </span>
                      <div className="flex shrink-0 items-center gap-x-1.5 whitespace-nowrap">
                        <button type="button" onClick={() => setRouteOpen(true)} title="查看配送地图" aria-label="查看配送地图" className="relative inline-flex shrink-0 cursor-pointer items-center gap-x-1 whitespace-nowrap rounded-full bg-foreground/5 px-1.5 py-0.5 text-[10px] transition-colors hover:bg-foreground/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
                          <MapPin size={10} className="shrink-0 text-slate-400 dark:text-zinc-500" />
                          <span className="whitespace-nowrap">{order.distanceKm != null ? formatDistanceKm(order.distanceKm) : "距离待同步"}</span>
                          <RiderDistance order={order} />
                        </button>
                        {renderCustomerTypeBadge("h-[18px] gap-0.5 px-1.5 text-[10px] [&_svg]:size-2.5")}
                      </div>
                    </div>
                    
                    <div className="flex items-center justify-between gap-2 border-t border-black/6 pt-2 dark:border-white/8">
                      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                        <Truck size={12} className="shrink-0 text-slate-400 dark:text-zinc-500" />
                        <span className="truncate" title={deliveryRiderLabel}>{deliveryRiderLabel}</span>
                      </span>
                      {canEditDeliveryFee ? (
                        <button
                          type="button"
                          onClick={() => setIsDeliveryFeeEditorOpen(true)}
                          className="shrink-0 cursor-pointer font-semibold text-foreground hover:underline"
                          title="点击修改配送费"
                        >
                          {toCurrency(displayDeliveryFee)}
                        </button>
                      ) : (
                        <span className="shrink-0 font-semibold text-foreground">
                          {effectiveSendFee != null ? toCurrency(effectiveSendFee) : "-"}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-foreground/90 border-t border-black/6 pt-2 dark:border-white/8">
                      <Navigation size={12} className="shrink-0 text-slate-400 dark:text-zinc-500" />
                      <div className="flex-1 min-w-0">
                        <span className="line-clamp-2 break-all text-left leading-normal" title={order.userAddress}>
                          {order.userAddress || "地址待同步"}
                        </span>
                      </div>
                      {showPlatformActions && !displayAsOfflineOrder && !deleted && !completed && !readOnly && !order.isSubscribe && !isLockedSubscribe ? (
                        <ActionButton
                          label={selfDeliveryLabel}
                          variant="accent"
                          icon={actingId === `${order.id}:${selfDeliveryAction}` || selfDeliveryRunning ? <Loader2 size={12} className="animate-spin" /> : selfDeliveryQueued ? <X size={12} /> : <Truck size={12} />}
                          onClick={(event) => { event.stopPropagation(); onRunAction(order.id, selfDeliveryAction); }}
                          disabled={selfDeliveryDisabled}
                          title={selfDeliveryQueued || !readyForSelfDelivery ? queuedSelfDeliveryTitle : selfDeliveryTitle}
                          className="ml-auto sm:hidden"
                        />
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="min-w-0 px-3.5 py-3 sm:px-5 sm:py-4">
        <div className="grid min-w-0 grid-cols-1 gap-3">
          {usefulCustomerRemark ? (
            <div
              className="flex items-start gap-2.5 rounded-[18px] border border-amber-500/20 bg-amber-500/10 px-3 py-2.5 text-amber-950 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100 sm:rounded-2xl sm:px-3.5 sm:py-3"
              role="note"
              aria-label="顾客备注"
            >
              <FileText size={15} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-700/80 dark:text-amber-300/80">
                  顾客备注
                </div>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-xs font-semibold leading-5 sm:text-[13px]">
                  {usefulCustomerRemark}
                </p>
              </div>
            </div>
          ) : null}
          {visibleItems.length > 0 ? (
            <div className="min-w-0 rounded-[18px] border border-black/6 bg-black/[0.02] px-2.5 py-2 dark:border-white/8 dark:bg-white/[0.025] sm:rounded-2xl sm:px-4 sm:py-3">
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-black/6 dark:border-white/6">
                <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
                  {visibleItems.length > 1 ? "商品列表" : "商品"}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <div className="text-xs font-medium text-muted-foreground">共 {itemCount} 件商品</div>
                </div>
              </div>

            <div className="mt-1 divide-y divide-black/6 dark:divide-white/6">
              {visibleItems.map((item, index) => (
                <div key={`${item.productNo || item.productName}-${index}`} className="py-1 first:pt-0.5 last:pb-0.5">
                <OrderItemBundleGroup
                  canViewProductCosts={canViewProductCosts}
                  item={item}
                  index={index}
                  order={order}
                  deleted={deleted}
                  readOnly={readOnly}
                  onOpenMatchEditor={onOpenMatchEditor}
                  onOpenItemPurchase={onOpenItemPurchase}
                  onRemoveBundleComponent={onRemoveBundleComponent}
                  returnedItemQuantityMap={returnedItemQuantityMap}
                  returnedItemDetailsMap={returnedItemDetailsMap}
                  isJdPlatformOrder={isJdPlatformOrder}
                  isMeituanPlatformOrder={isMeituanPlatformOrder}
                  onAdoptMeituanImage={(_targetOrder, targetItem, display) => {
                    const itemId = String(targetItem.id || "").trim();
                    const shopProductId = String(targetItem.matchedProduct?.shopProductId || targetItem.matchedProduct?.id || "").trim();
                    const platformImage = String(targetItem.platformImage || "").trim();
                    if (!itemId || !shopProductId || !platformImage) return;
                    setMeituanImageUpdateTarget({
                      itemId,
                      shopProductId,
                      productName: display.name,
                      currentImage: targetItem.matchedProduct?.image || null,
                      platformImage,
                    });
                  }}
                />
                </div>
              ))}
            </div>
          </div>
          ) : (
            <div className="flex items-center justify-between rounded-2xl border border-dashed border-black/10 bg-black/[0.015] px-4 py-2.5 text-xs text-muted-foreground dark:border-white/10 dark:bg-white/[0.015]">
              <span>纯配送 / 跑腿订单（无关联商品）</span>
              {order.items && order.items.length > 0 && !deleted && !readOnly ? (
                <button
                  type="button"
                  onClick={() => onOpenMatchEditor(order, order.items[0])}
                  className="text-xs text-sky-600 hover:text-sky-500 dark:text-sky-400 font-medium hover:underline cursor-pointer"
                >
                  + 重新匹配商品
                </button>
              ) : null}
            </div>
          )}
        </div>

        <div className="mt-2.5 flex flex-col gap-2 border-t border-black/6 pt-2.5 dark:border-white/6 lg:flex-row lg:items-center lg:justify-between lg:pt-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 sm:gap-x-3">
            {completed || deadlineDisplay !== "-" ? (
              <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
                {completed ? (
                  <OrderTimingBadge
                    label={completionLabel}
                    compact={Boolean(deliveryCompletion?.duration)}
                    time={deliveryCompletion?.duration ?? footerCompletedAt}
                    tone={deliveryCompletion?.isLate ? "late" : "complete"}
                    actualDeliveryTime={deliveryCompletion?.duration ? footerCompletedAt : undefined}
                  />
                ) : null}
                {deadlineDisplay !== "-" ? (
                  <OrderTimingBadge label={footerDeadlineLabel} time={footerDeadlineTime} title={`${footerDeadlineLabel} ${deadlineDisplay}`} />
                ) : null}
              </div>
            ) : null}
            {cancelled ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-400 sm:text-xs">
                <X size={13} className="shrink-0" />
                订单已取消
              </span>
            ) : null}
            {deleted ? (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-600 dark:text-zinc-400 sm:text-xs">
                <X size={13} className="shrink-0" />
                订单已删除
              </span>
            ) : null}
            <AutoCompleteStatusBadge order={order} pickup={pickup} />
            {showPlatformActions && !displayAsOfflineOrder && !deleted && !completed && !readOnly && !order.isSubscribe && !isLockedSubscribe ? (
              <ActionButton
                label={selfDeliveryLabel}
                variant="accent"
                icon={actingId === `${order.id}:${selfDeliveryAction}` || selfDeliveryRunning ? <Loader2 size={12} className="animate-spin" /> : selfDeliveryQueued ? <X size={12} /> : <Truck size={12} />}
                onClick={() => onRunAction(order.id, selfDeliveryAction)}
                disabled={selfDeliveryDisabled}
                title={selfDeliveryQueued || !readyForSelfDelivery ? queuedSelfDeliveryTitle : selfDeliveryTitle}
                className="hidden sm:inline-flex sm:h-8"
              />
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 shrink-0 ml-auto">
            {canExpandDetails ? <ActionButton
              label={expanded ? "收起详情" : "展开详情"}
              icon={expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              onClick={() => onToggleExpanded(order.id)}
              aria-expanded={expanded}
              mobileIconOnly={!displayAsOfflineOrder}
              title={expanded ? "收起详情" : "展开详情"}
            /> : null}
            {displayAsOfflineOrder && !deleted && !readOnly ? (
              <ActionButton
                label={isSavingOfflineEdit ? "保存中" : "修改"}
                icon={isSavingOfflineEdit ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={14} />}
                onClick={() => setIsOfflineEditorOpen(true)}
                disabled={isSavingOfflineEdit || Boolean(actingId)}
                title="修改这张线下订单的金额、配送支出、地址和备注"
              />
            ) : null}
            {displayAsOfflineOrder && !deleted && !readOnly ? (
              <ActionButton
                label={isDeletingOffline ? "作废中" : "作废"}
                icon={isDeletingOffline ? <Loader2 size={14} className="animate-spin" /> : <X size={14} />}
                onClick={() => setIsDeleteConfirmOpen(true)}
                disabled={isDeletingOffline || Boolean(actingId)}
                title="作废这张录错的线下订单，并自动回滚关联出库库存"
              />
            ) : null}
            {showPlatformActions && !readOnly && (
              <>
                <div className="relative flex shrink-0 items-center gap-1.5 empty:hidden sm:gap-2">
                  {!deleted && !completed && (
                    <ActionButton
                      label="叫配送"
                      title={isLockedSubscribe ? "预约单尚未到达配送时间，不能发起配送" : delivering || selfDeliveryActive ? "订单已有配送任务，不能重复呼叫配送" : "选择第三方运力并呼叫配送"}
                      icon={<Navigation size={14} />}
                      onClick={() => onRunAction(order.id, "dispatch-delivery")}
                      disabled={cannotSelfDeliver || selfDeliveryQueued || selfDeliveryRunning}
                      mobileIconOnly
                    />
                  )}
                  {order.sourceId && isMeituanReturnPhotoPlatform(order.platform) && (
                    <OrderReturnPhotosButton orderId={order.id} orderVersion={`${order.status}:${order.lastSyncedAt ?? ""}`} />
                  )}
                </div>
                <ActionButton
                  label="同步"
                  variant="accent"
                  title={deleted ? "订单已删除，不能同步" : "从平台重新同步最新订单状态"}
                  icon={actingId === `${order.id}:sync` ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                  onClick={() => onRunAction(order.id, "sync")}
                  disabled={Boolean(actingId) || deleted}
                  mobileIconOnly
                />
                <ActionButton
                  label={pickup ? "完成取货" : "完成配送"}
                  variant="primary"
                  icon={actingId === `${order.id}:${pickup ? "pickup-complete" : "complete-delivery"}` ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  onClick={() => onRunAction(order.id, pickup ? "pickup-complete" : "complete-delivery")}
                  disabled={Boolean(actingId) || terminal || (!pickup && (!delivering || !selfDeliveryActive))}
                  mobileIconOnly
                  title={
                    pickup
                      ? (terminal ? (cancelled ? "订单已取消，不能完成取货" : "订单已取货，不能重复完成取货") : undefined)
                      : terminal
                        ? (cancelled ? "订单已取消，不能完成配送" : "订单已完成，不能重复完成配送")
                        : !selfDeliveryActive
                          ? "当前没有生效的自配送任务，不能手动完成配送"
                        : !delivering
                          ? "订单还未进入配送中，不能直接完成配送"
                          : undefined
                  }
                />
              </>
            )}
          </div>
        </div>
      </div>

      {canExpandDetails && expanded ? (
        <div className="border-t border-black/6 bg-zinc-50/60 px-3 py-3 dark:border-white/6 dark:bg-white/2.5 sm:px-5 sm:py-4">
          {order.detailLoading && !order.detailLoaded ? (
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-black/8 bg-white/85 px-3 py-1.5 text-xs font-medium text-muted-foreground dark:border-white/10 dark:bg-white/5">
              <Loader2 size={13} className="animate-spin" />
              正在加载订单详情...
            </div>
          ) : null}
          {unmatchedPlaceholderItem && !readOnly ? (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-dashed border-black/15 bg-white/80 p-3 dark:border-white/15 dark:bg-white/4 sm:px-4 sm:py-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground">发货货品（可选）</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">当前未关联发货商品，仅记录配送费</div>
              </div>
              <button
                type="button"
                onClick={() => onOpenMatchEditor(order, unmatchedPlaceholderItem)}
                className="inline-flex h-8 shrink-0 items-center justify-center rounded-xl border border-black/8 bg-white/85 px-3 text-xs font-bold text-foreground transition-all hover:border-black/12 hover:bg-zinc-100 dark:border-white/10 dark:bg-white/6 dark:text-white dark:hover:border-white/20 dark:hover:bg-white/14 cursor-pointer"
              >
                + 选择发货货品
              </button>
            </div>
          ) : null}
          <div className="grid items-start gap-2.5 sm:gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="min-w-0 space-y-2.5 sm:space-y-3 dark:divide-y dark:divide-white/8">
              <section className={orderDetailSectionClassName}>
                <h3 className="mb-1 text-xs font-semibold text-foreground">订单信息</h3>
                <div className="grid grid-cols-2 gap-x-4">
                  <DetailStat label="订单状态" value={getDisplayStatus(order)} />
                  <DetailStat label="订单类型" value={orderTypeLabel || "普通单"} />
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5">
                    <div className="inline-flex items-center gap-1">
                      <span className={orderDetailLabelClassName}>刷单标记</span>
                      {isUpdatingBrush && (
                        <Loader2 size={10} className="animate-spin text-primary" />
                      )}
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <div className="inline-flex h-5 w-12 items-center rounded-full border border-black/8 bg-black/4 p-px dark:border-white/10 dark:bg-white/[0.05]">
                        <button
                          type="button"
                          disabled={readOnly || isUpdatingBrush || cancelled || deleted}
                          onClick={() => void handleUpdateBrush(true)}
                          className={cn(
                            "flex h-full flex-1 items-center justify-center rounded-full text-[10px] font-medium transition-colors",
                            readOnly ? "cursor-not-allowed opacity-80" : "cursor-pointer disabled:cursor-not-allowed",
                            order.isMainSystemSelfDelivery
                              ? "bg-white dark:bg-white/15 shadow-xs text-black dark:text-white"
                              : "bg-transparent text-zinc-400 dark:text-zinc-500 hover:text-foreground/80"
                          )}
                        >
                          是
                        </button>
                        <button
                          type="button"
                          disabled={readOnly || isUpdatingBrush || cancelled || deleted}
                          onClick={() => void handleUpdateBrush(false)}
                          className={cn(
                            "flex h-full flex-1 items-center justify-center rounded-full text-[10px] font-medium transition-colors",
                            readOnly ? "cursor-not-allowed opacity-80" : "cursor-pointer disabled:cursor-not-allowed",
                            !order.isMainSystemSelfDelivery
                              ? "bg-white dark:bg-white/15 shadow-xs text-black dark:text-white"
                              : "bg-transparent text-zinc-400 dark:text-zinc-500 hover:text-foreground/80"
                          )}
                        >
                          否
                        </button>
                      </div>
                      {canRepairBrushReturn && !readOnly && (
                        <button type="button" disabled={isUpdatingBrush} onClick={() => void handleUpdateBrush(true, true)} title="仅用于刷单退库误记为退款：修正本地退货记录，保留已退库存，不改变平台真实状态" className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 transition-colors hover:bg-amber-500/20 disabled:opacity-50 dark:text-amber-300 cursor-pointer">
                          {isUpdatingBrush ? "正在修复…" : "修复刷单退库"}
                        </button>
                      )}
                    </div>
                  </div>
                  <DetailStat label="出库状态" value={hasOutbound ? (productCostStatusText ? `已出库 · ${productCostStatusText}` : "已出库") : (autoOutboundFailed ? "自动出库失败" : "未出库")} />
                  <DetailStat label="履约方式" value={getFulfillmentLabel(order)} />
                  <DetailStat label="配送距离" value={pickup ? "-" : formatDistanceKm(order.distanceKm)} />
                  <DetailStat label={pickup ? "取货时间" : order.isSubscribe ? "预约时间" : "最晚送达"} value={deadlineDisplay} />
                  <DetailStat
                    label="订单坐标"
                    value={order.longitude != null && order.latitude != null ? `${order.longitude}, ${order.latitude}` : "-"}
                  />
                </div>
                <div className="mt-1.5 space-y-2">
                  <div className="grid grid-cols-2 gap-x-4">
                    <DetailBlock
                      label="门店地址"
                      valueAccessory={
                        readOnly ? (
                          <span className="ml-2 inline-flex max-w-36 items-center rounded-full border border-sky-400/20 bg-sky-500/12 px-2 py-0.5 align-middle text-[10px] font-medium leading-none text-sky-300">
                            <span className="truncate">{order.matchedShopName || "未绑定门店"}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsShopEditorOpen(true);
                            }}
                            className="ml-2 inline-flex max-w-36 items-center rounded-full border border-sky-400/20 bg-sky-500/12 px-2 py-0.5 align-middle text-[10px] font-medium leading-none text-sky-300 hover:bg-sky-500/20 transition-colors cursor-pointer"
                            title="点击修改归属门店"
                          >
                            <span className="truncate">{order.matchedShopName || "未绑定门店"}</span>
                          </button>
                        )
                      }
                      value={(() => {
                        const rawShopName = String(order.rawShopName || "").trim();
                        const matchedShopName = String(order.matchedShopName || "").trim();
                        const isAddressLike = (addr: string | null | undefined) => {
                          if (!addr) return false;
                          const trimmed = addr.trim();
                          if (!trimmed) return false;
                          if (rawShopName && (trimmed === rawShopName || rawShopName.includes(trimmed))) return false;
                          if (matchedShopName && (trimmed === matchedShopName || matchedShopName.includes(trimmed))) return false;
                          return true;
                        };
                        if (isAddressLike(order.shopAddress)) return String(order.shopAddress);
                        if (isAddressLike(order.rawShopAddress)) return String(order.rawShopAddress);
                        return "-";
                      })()}
                      className="col-span-2"
                    />
                    <DetailBlock
                      label="配送地址"
                      value={pickup ? "-" : order.userAddress}
                      className="col-span-2"
                    />
                    <DetailBlock
                      label="顾客备注"
                      value={usefulCustomerRemark || "-"}
                      className="col-span-2"
                    />
                    <DetailStat
                      label="顾客昵称"
                      value={customerName}
                      valueClassName="break-all"
                    />
                    <DetailStat
                      label="顾客电话"
                      value={customerMaskedPhone}
                      labelAccessory={renderCustomerTypeBadge("h-4 gap-0.5 px-1 text-[10px] [&_svg]:size-2.5")}
                      valueClassName="break-all"
                    />
                    <DetailStat
                      label="隐私号"
                      value={customerPrivacyPhone}
                      valueClassName="break-all"
                    />
                    <DetailStat
                      label="订单编号"
                      value={order.orderNo}
                      valueClassName="break-all"
                    />
                  </div>
                  {autoCompleteFailed ? (
                    <div className="rounded-2xl border border-rose-500/15 bg-rose-500/8 px-3 py-3 dark:bg-rose-500/8">
                      <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                        <DetailStat label="自动完成任务" value="失败" />
                        <DetailStat label="失败次数" value={String(order.autoCompleteJobAttempts || 0)} />
                      </div>
                      <div className="mt-2 sm:mt-2.5">
                        <DetailBlock label="失败原因" value={order.autoCompleteJobError || "-"} />
                      </div>
                    </div>
                  ) : null}

                </div>
              </section>
              <section className={orderDetailSectionClassName}>
                <h3 className="mb-1 text-xs font-semibold text-foreground">金额信息</h3>
                <div className="grid grid-cols-2 gap-x-4">
                  <DetailStat
                    label={isJdPlatformOrder ? "京东到手" : isDoudianPlatformOrder ? "抖店到手" : "预计到手"}
                    value={expectedIncomeDisplay}
                  />
                  <DetailStat label="货品成本" value={order.productCostStatus === "ready" ? toCurrency(order.productCost) : (productCostStatusText || "-")} />
                  <DetailStat label="纯利润" value={pureProfitDisplay} />
                  <DetailStat label={commissionDisplay.label} value={commissionDisplay.value} />
                  {hasRefundAmount ? (
                    <DetailStat
                      label="实付退款"
                      value={toCurrency(refundAmount)}
                      className={!hasReturnExtraExpense ? "col-span-2 sm:col-span-1" : ""}
                    />
                  ) : null}
                  {hasReturnExtraExpense ? (
                    <DetailStat
                      label="退货支出"
                      value={toCurrency(returnExtraExpense)}
                      className={!hasRefundAmount ? "col-span-2 sm:col-span-1" : ""}
                    />
                  ) : null}
                  {Number(order.totalExtraExpense || 0) > 0 ? (
                    <DetailStat
                      label="意外花费"
                      value={`-${toCurrency(order.totalExtraExpense)}`}
                      valueClassName="text-rose-600 dark:text-rose-400 font-semibold"
                    />
                  ) : null}
                </div>
              </section>
              <section className={orderDetailSectionClassName}>
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <FileText size={13} className="text-muted-foreground" />
                    <h3 className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">订单备注</h3>
                  </div>
                  {!readOnly ? (
                    <button
                      type="button"
                      onClick={() => setIsAdminRemarkModalOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300 transition-colors cursor-pointer"
                      title="编辑管理员内部备忘"
                    >
                      <Pencil size={11} />
                      <span>{localAdminRemark ? "修改" : "添加备注"}</span>
                    </button>
                  ) : null}
                </div>
                {localAdminRemark ? (
                  <div
                    onClick={() => !readOnly && setIsAdminRemarkModalOpen(true)}
                    className={cn(
                      "rounded-2xl border border-black/6 bg-black/2 p-3 text-xs leading-relaxed text-foreground dark:border-white/8 dark:bg-white/3 break-all whitespace-pre-wrap transition-colors",
                      !readOnly ? "cursor-pointer hover:border-black/12 hover:bg-black/4 dark:hover:border-white/14 dark:hover:bg-white/5" : ""
                    )}
                    title={!readOnly ? "点击快速修改备注" : undefined}
                  >
                    {localAdminRemark}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">暂无管理员备注</p>
                )}
              </section>
            </div>
            <div className="min-w-0 space-y-2.5 sm:space-y-3 dark:divide-y dark:divide-white/8">
              <section className={orderDetailSectionClassName}>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <h3 className="shrink-0 text-xs font-semibold text-foreground">物流信息</h3>
                  <span className="min-w-0 max-w-[70%] wrap-anywhere rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-0.5 text-right text-[11px] font-medium leading-4 text-emerald-700 dark:text-emerald-300">
                    {logisticPlatform}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-4">
                  <DetailStat label="配送人" value={riderName} />
                  <DetailStat label="骑手电话" value={riderPhone} valueClassName="break-all" />
                  <DetailStat label="取餐时间" value={removeYear(order.delivery?.pickupTime)} />
                  <DetailStat
                    label={
                      isAutoPickOrderCompletedStatus(order.status)
                        ? "送达时间"
                        : order.isSubscribe
                          ? "预约送达"
                          : "最晚送达"
                    }
                    value={
                      isAutoPickOrderCompletedStatus(order.status)
                        ? removeYear(completedAtDisplay)
                        : removeYear(deadlineDisplay)
                    }
                  />
                  <DetailStat
                    label="配送费"
                    value={
                      canEditDeliveryFee ? (
                        <button
                          type="button"
                          onClick={() => setIsDeliveryFeeEditorOpen(true)}
                          className="text-foreground hover:underline cursor-pointer"
                          title="点击修改配送费"
                        >
                          {toCurrency(displayDeliveryFee)}
                        </button>
                      ) : (
                        effectiveSendFee != null ? toCurrency(effectiveSendFee) : (isSelfDeliveryFeeExempt ? "¥0.00" : (riderName !== "-" ? "待同步" : "-"))
                      )
                    }
                    className="col-span-2"
                  />
                </div>
                <div>
                  <DetailBlock label="轨迹" value={order.delivery?.track || "暂无轨迹"} />
                </div>
                {!pickup ? (
                  <div className="mt-2.5 pt-2.5 border-t border-black/6 dark:border-white/6">
                    <CourierPhotosViewer
                      orderId={order.id}
                      isSelfDelivery={isSelfDeliveryFeeExempt}
                      autoLoad={Boolean(order.delivery?.track || order.delivery?.completedTime || order.delivery?.pickupTime)}
                    />
                  </div>
                ) : null}
              </section>

              {order.sourceId && isMeituanReturnPhotoPlatform(order.platform) && (
                <section className={cn(orderDetailSectionClassName, "flex items-center justify-between gap-2")}>
                  <h3 className="text-xs font-medium text-muted-foreground">实拍返图</h3>
                  <OrderReturnPhotosButton orderId={order.id} readOnly recorded={hasRecordedOrderReturnPhotos(order.rawPayload)} />
                </section>
              )}
            </div>
          </div>
        </div>
      ) : null}
      </article>
      {isAmountEditorOpen && canEditExpectedIncome ? (
        <OrderAmountEditModal
          order={order}
          onClose={() => setIsAmountEditorOpen(false)}
          onSaved={onRefresh}
        />
      ) : null}
      {isDeliveryFeeEditorOpen && canEditDeliveryFee ? (
        <DeliveryFeeEditModal
          order={order}
          onClose={() => {
            if (!isSavingDeliveryFee) {
              setIsDeliveryFeeEditorOpen(false);
            }
          }}
          onSave={handleSaveDeliveryFee}
        />
      ) : null}
      {isOfflineEditorOpen ? (
        <OfflineOrderEditModal
          order={order}
          onClose={() => {
            if (!isSavingOfflineEdit) {
              setIsOfflineEditorOpen(false);
            }
          }}
          onSave={handleSaveOfflineOrder}
        />
      ) : null}
      {isAdminRemarkModalOpen ? (
        <OrderAdminRemarkModal
          order={order}
          initialRemark={localAdminRemark}
          onClose={() => setIsAdminRemarkModalOpen(false)}
          onSave={handleSaveAdminRemark}
        />
      ) : null}
      <ConfirmModal
        isOpen={Boolean(meituanImageUpdateTarget)}
        onClose={() => {
          if (!isUpdatingMeituanImage) setMeituanImageUpdateTarget(null);
        }}
        onConfirm={() => {
          void handleAdoptMeituanImage();
        }}
        title="更新店铺商品主图"
        message={meituanImageUpdateTarget ? (
          <div className="mt-2 w-full">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-muted-foreground">当前主图</div>
                <div className="aspect-square overflow-hidden rounded-2xl border border-black/8 bg-black/3 dark:border-white/10 dark:bg-white/4">
                  {meituanImageUpdateTarget.currentImage ? (
                    <Image
                      src={meituanImageUpdateTarget.currentImage}
                      alt="当前主图"
                      width={240}
                      height={240}
                      className="h-full w-full object-cover"
                      unoptimized
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-muted-foreground">暂无主图</div>
                  )}
                </div>
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-sky-600 dark:text-sky-300">美团新图</div>
                <div className="aspect-square overflow-hidden rounded-2xl border border-sky-500/25 bg-sky-500/5">
                  <Image
                    src={meituanImageUpdateTarget.platformImage}
                    alt="美团新图"
                    width={240}
                    height={240}
                    className="h-full w-full object-cover"
                    unoptimized
                  />
                </div>
              </div>
            </div>
            <p className="mt-3 text-left text-xs leading-5 text-muted-foreground">
              确认后会下载美团订单图、重新上传到当前存储，并仅替换【{meituanImageUpdateTarget.productName}】在当前店铺的主图。
            </p>
          </div>
        ) : ""}
        confirmLabel={isUpdatingMeituanImage ? "更新中..." : "确认更新"}
        closeOnConfirm={false}
        cancelLabel="取消"
        variant="info"
        confirmDisabled={isUpdatingMeituanImage}
      />

      <ConfirmModal
        isOpen={isDeleteConfirmOpen}
        onClose={() => {
          if (!isDeletingOffline) {
            setIsDeleteConfirmOpen(false);
          }
        }}
        onConfirm={() => {
          void handleDeleteOfflineOrder();
        }}
        title="作废线下订单"
        message="这会把这张线下订单标记为已删除；如果已经生成出库单，系统会同步回滚库存。这个操作用于处理录错订单。"
        confirmLabel="确认作废"
        cancelLabel="取消"
        variant="danger"
      />

      {isCommissionEditorOpen ? (
        <OrderBrushCommissionModal
          order={order}
          value={editCommissionValue}
          onChange={setEditCommissionValue}
          isSaving={isSavingCommission}
          onClose={() => {
            if (!isSavingCommission) setIsCommissionEditorOpen(false);
          }}
          onSave={async () => {
            const parsed = parseFloat(editCommissionValue);
            if (isNaN(parsed) || parsed < 0) {
              showToast("请输入有效的佣金金额", "error");
              return;
            }
            setIsSavingCommission(true);
            try {
              const res = await fetch(`/api/orders/${order.id}/sync-brush`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ commission: parsed }),
              });
              const data = await res.json();
              if (!res.ok) {
                throw new Error(data.error || "修改失败");
              }
              showToast("刷单佣金已成功修改", "success");
              setIsCommissionEditorOpen(false);
              onRefresh?.();
            } catch (err) {
              showToast(err instanceof Error ? err.message : "修改失败", "error");
            } finally {
              setIsSavingCommission(false);
            }
          }}
        />
      ) : null}
      {isShopEditorOpen && !readOnly ? (
        <OrderShopEditModal
          order={order}
          onClose={() => setIsShopEditorOpen(false)}
          onSaveSuccess={() => {
            onRefresh?.();
          }}
        />
      ) : null}
      {isExtraExpensesModalOpen && !readOnly ? (
        <OrderExtraExpenseModal
          isOpen={isExtraExpensesModalOpen}
          onClose={() => setIsExtraExpensesModalOpen(false)}
          orderId={order.id}
          orderNo={order.orderNo}
          initialExpenses={order.extraExpenses || []}
          onSaved={() => {
            onRefresh?.();
          }}
        />
      ) : null}
    </>
  );
});

function OrderBrushCommissionModal({
  order,
  value,
  onChange,
  isSaving,
  onClose,
  onSave,
}: {
  order: AutoPickOrder;
  value: string;
  onChange: (next: string) => void;
  isSaving: boolean;
  onClose: () => void;
  onSave: () => Promise<void>;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSaving, onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={() => { if (!isSaving) onClose(); }} />
      <div className="relative w-full max-w-sm overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Coins size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[16px] font-bold tracking-tight text-foreground">修改刷单佣金</h3>
              <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-muted-foreground">
                #{order.dailyPlatformSequence || 0} · {order.matchedShopName || order.platform}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3.5 px-5 py-5 sm:px-6">
          <label className="block">
            <span className="text-xs font-semibold text-muted-foreground">当前订单刷单佣金（元/单）</span>
            <div className="mt-2 flex items-center gap-2 rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 transition-colors focus-within:border-amber-500/45 focus-within:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:bg-[#0e131e]">
              <span className="font-mono text-base font-bold text-muted-foreground">¥</span>
              <input
                type="number"
                step="0.1"
                min="0"
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void onSave();
                  }
                }}
                placeholder="例如 6.5"
                className="h-11 w-full bg-transparent font-mono text-base font-bold tabular-nums text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground/45"
                autoFocus
              />
              <span className="shrink-0 text-xs font-medium text-muted-foreground">元</span>
            </div>
          </label>
          <p className="rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5 text-xs leading-5 text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03]">
            修改后将按新佣金重新核算本单纯利润，并同步更新后台刷单费用统计。
          </p>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="inline-flex h-10 items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void onSave()}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            保存修改
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function OrderShopEditModal({
  order,
  onClose,
  onSaveSuccess,
}: {
  order: AutoPickOrder;
  onClose: () => void;
  onSaveSuccess: () => void;
}) {
  const [shops, setShops] = useState<Array<{ id: string; name: string; address?: string | null; cityName?: string | null }>>([]);
  const [mappings, setMappings] = useState<Array<{ maiyatianShopId?: string; maiyatianShopName?: string; localShopName?: string }>>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedShopName, setSelectedShopName] = useState<string>(order.matchedShopName || "");
  const [selectedShopId, setSelectedShopId] = useState<string>(order.shopId || "");
  const [isSaving, setIsSaving] = useState(false);
  const { showToast } = useToast();
  const optionClassName = "flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-sky-500 disabled:cursor-default";
  const selectedClassName = "border-sky-500/35 bg-sky-500/10";
  const unselectedClassName = "border-foreground/8 bg-foreground/3 hover:bg-foreground/6";
  const isUnassigned = !selectedShopName && !selectedShopId;

  useEffect(() => {
    let isMounted = true;
    async function loadMaiyatianShops() {
      try {
        const res = await fetch(`/api/orders/integration/maiyatian-shops?orderId=${encodeURIComponent(order.id)}`);
        const data = await res.json();
        if (isMounted) {
          if (res.ok) {
            if (Array.isArray(data.shops)) setShops(data.shops);
            if (Array.isArray(data.maiyatianShopMappings)) setMappings(data.maiyatianShopMappings);

            const matched = data.shops?.find(
              (s: { id: string; name: string }) =>
                s.name === order.matchedShopName || (order.shopId && s.id === order.shopId)
            );
            if (matched) {
              setSelectedShopName(matched.name);
              setSelectedShopId(matched.id);
            }
          }
        }
      } catch (err) {
        console.error("加载麦芽田门店列表失败", err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    void loadMaiyatianShops();
    return () => {
      isMounted = false;
    };
  }, [order.id, order.shopId, order.matchedShopName]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const targetShop = isUnassigned ? undefined : shops.find((s) => s.name === selectedShopName || s.id === selectedShopId);
      const res = await fetch(`/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopId: targetShop?.id || selectedShopId || null,
          maiyatianShopName: targetShop?.name || selectedShopName || null,
          shopAddress: targetShop?.address || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "修改归属门店失败");
      }
      showToast("已成功更新订单归属门店", "success");
      onSaveSuccess();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "修改失败", "error");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        overlayClassName="z-100000 bg-black/55"
        className="z-100001 flex max-h-[86dvh] flex-col gap-0 overflow-hidden rounded-[20px] bg-white p-0 shadow-2xl dark:bg-[#111622] sm:max-w-lg sm:rounded-[28px]"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-foreground/8 px-3 py-3 sm:gap-3 sm:px-6 sm:py-5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-700 dark:text-sky-300 sm:size-11 sm:rounded-2xl">
              <Store size={20} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <DialogTitle className="text-base font-bold tracking-tight text-foreground sm:text-lg">修改归属门店</DialogTitle>
                <span className="rounded-full border border-black/8 bg-black/[0.03] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:border-white/10 dark:bg-white/[0.06]">
                  #{order.dailyPlatformSequence || 0}
                </span>
              </div>
              <DialogDescription className="mt-1 text-xs text-muted-foreground">从麦芽田门店中选择，再保存修改。</DialogDescription>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 custom-scrollbar sm:px-6 sm:py-4">
          {isLoading ? (
            <div className="flex h-36 items-center justify-center gap-2 text-muted-foreground">
              <Loader2 size={18} className="animate-spin text-sky-500" />
              <span className="text-xs font-medium">正在读取麦芽田门店列表...</span>
            </div>
          ) : (
            <div className={cn("grid gap-2", shops.length > 1 && "sm:grid-cols-2")}>
              {shops.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-dashed border-foreground/10 px-4 py-6 text-center text-xs leading-relaxed text-muted-foreground">
                  暂未读取到麦芽田门店，请先在对接配置中检查麦芽田连接状态。
                </div>
              ) : (
                shops.map((shop) => {
                  const matchedMapping = mappings.find(
                    (m) =>
                      (shop.id && String(m.maiyatianShopId || "").trim() === shop.id) ||
                      String(m.maiyatianShopName || "").trim() === shop.name
                  );
                  const displayLocalName = matchedMapping?.localShopName || shop.name;
                  const shopDetails = [displayLocalName !== shop.name ? shop.name : "", shop.cityName].filter(Boolean).join(" · ");
                  const isSelected = Boolean(selectedShopName === shop.name || (selectedShopId && selectedShopId === shop.id));

                  return (
                    <button
                      type="button"
                      key={shop.id || shop.name}
                      aria-pressed={isSelected}
                      disabled={isSaving}
                      onClick={() => {
                        setSelectedShopName(shop.name);
                        setSelectedShopId(shop.id);
                      }}
                      className={cn(optionClassName, isSelected ? selectedClassName : unselectedClassName)}
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-foreground/6 text-muted-foreground"><Store size={15} aria-hidden="true" /></span>
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-semibold" title={displayLocalName}>{displayLocalName}</span>
                        {shopDetails ? <span className="mt-0.5 truncate text-[11px] text-muted-foreground" title={shopDetails}>{shopDetails}</span> : null}
                      </div>
                      {isSelected ? <Check size={16} className="shrink-0 text-sky-600 dark:text-sky-300" aria-hidden="true" /> : null}
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 border-t border-black/[0.06] bg-black/[0.015] px-3 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:gap-2.5 sm:px-6 sm:py-3.5">
          <button
            type="button"
            aria-pressed={isUnassigned}
            disabled={isSaving || isLoading}
            onClick={() => {
              setSelectedShopName("");
              setSelectedShopId("");
            }}
            className={cn(
              "mr-auto inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:px-3 sm:text-sm",
              isUnassigned ? selectedClassName : unselectedClassName,
            )}
          >
            <Unlink size={14} className="hidden sm:block" aria-hidden="true" />
            不绑定门店
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full border border-black/10 bg-transparent px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer sm:h-10 sm:px-4 sm:text-sm"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isSaving || isLoading}
            onClick={() => void handleSave()}
            className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-foreground px-3 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer sm:h-10 sm:px-5 sm:text-sm"
          >
            {isSaving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} className="hidden sm:block" />}
            {isSaving ? "保存中…" : "保存修改"}
          </button>
        </div>
      </DialogContent>
    </Dialog.Root>
  );
}
