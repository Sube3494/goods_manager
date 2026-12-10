"use client";
import { RiderDistance } from "@/components/Orders/RiderDistance";
import { readQueuedSelfDelivery, isOrderReadyForQueuedSelfDelivery } from "@/lib/queuedSelfDeliveryRules";


import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { ArrowUp, Package2, Search, X, Loader2, LayoutGrid, List, RefreshCw, Clock3, MapPin, Truck, CheckCheck, TriangleAlert, Eye, FileText, Navigation } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { EmptyState } from "@/components/ui/EmptyState";
import { AutoPickOrder, AutoPickOrderItem } from "@/lib/types";
import { updateOrderProductImage } from "@/lib/orderProductImage";
import { formatLocalDate, formatLocalDateTime } from "@/lib/dateUtils";
import { extractCustomerPhoneTail } from "@/lib/customerPhoneTail";
import { getCustomerMemoryPlatform } from "@/lib/customerMemory";
import { OrderListContext } from "@/components/Orders/OrderListContext";
import { cleanCustomerRemark } from "@/lib/customerRemark";
import {
  AUTO_PICK_EXTRA_STATUS_FILTERS,
  getBaseAutoPickStatusDisplay,
  getAutoPickStatusFilterLabel,
  isAutoPickOrderDeliveringStatus,
  isAutoPickOrderDeletedStatus,
  isAutoPickOrderRiderAssigned,
  isAutoPickOrderSelfDeliveryActive,
  isAutoPickPickupOrder,
  isDeliveryCancelledOrEmpty,
  isLockedSubscribeOrder,
  isOrderFullyRefunded,
} from "@/lib/autoPickOrderStatus";
import {
  OrderCard,
  OrderCardErrorBoundary,
  OrderItemBundleGroup,
  AutoCompleteStatusBadge,
  ProductStripItem,
  isCompletedStatus,
  isCancelledStatus,
  getCancelReason,
  isBrushSyncEligibleOrder,
  getOrderActionErrorMessage,
  getExpandedOrderItemDisplays,
  getDeliveryFee,
  getDeadlineDisplay,
  getDeliveryCompletion,
  getOrderTypeLabel,
  getPlatformBadgeMeta,
  getProductCostStatusText,
  getStatusTone,
  getAutoOutboundRecoveryTargetItem,
  shouldShowAutoOutboundRecovery,
  toCurrency,
  OrderProfitBadge,
  OrderStatusProfitPreview,
  OrderAmountEditModal,
  canEditOrderExpectedIncome,
  QueuedSelfDeliveryNotice,
} from "./OrderCard";
import { ORDER_GROUPS, getOrderGroup } from "@/lib/orderGroups";
import { isRematchReturnReason } from "@/lib/outboundReturnMeta";
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from "framer-motion";
import { DeliveryDispatchModal } from "@/components/Orders/DeliveryDispatchModal";
import { OrderExtraExpenseModal } from "@/components/Orders/OrderExtraExpenseModal";
import { OrderReturnPhotosButton } from "@/components/Orders/OrderReturnPhotosButton";
import { OrderActionButton as ActionButton } from "@/components/Orders/OrderActionButton";
import { isMeituanReturnPhotoPlatform } from "@/lib/orderReturnPhotos";
import { createOrderShortagePurchaseDraft, OrderPurchaseDraft, OrderShortageItem } from "@/lib/orderShortagePurchase";
import type { OpenOrderItemPurchase } from "./OrderCard";

const CompactOrderRouteModal = dynamic(() => import("@/components/Orders/OrderRouteModal").then((module) => module.OrderRouteModal), { ssr: false });
const CompactCustomerHistoryModal = dynamic(() => import("@/components/Orders/CustomerHistoryModal").then((module) => module.CustomerHistoryModal), { ssr: false });

const ORDER_WORKFLOW_TIPS = [
  "想减少手动补录？请先通过采购入库，增加库存并记录采购成本。",
  "采购入库时，请核对店铺、商品、数量和单价，方便后续出库核算成本。",
  "订单商品未匹配时，请先关联正确商品，方便系统处理库存和成本。",
  "遇到库存不足或成本缺失，请先检查采购入库记录，再处理出库或补录成本。",
];

function OrderWorkflowTips() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (paused || reducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((index) => (index + 1) % ORDER_WORKFLOW_TIPS.length);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [paused, reducedMotion]);

  return (
    <button
      type="button"
      aria-label={`操作提示：${ORDER_WORKFLOW_TIPS[activeIndex]}。点击查看下一条`}
      title={`${ORDER_WORKFLOW_TIPS[activeIndex]}（点击切换，悬停暂停）`}
      onClick={() => setActiveIndex((index) => (index + 1) % ORDER_WORKFLOW_TIPS.length)}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setPaused(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setPaused(false);
      }}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible")) setPaused(true);
      }}
      onBlur={() => setPaused(false)}
      className="flex min-h-11 w-full min-w-0 flex-1 items-start gap-2.5 rounded-lg px-0 py-1 text-left text-xs text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:min-h-0 sm:w-auto sm:items-center sm:px-2"
    >
      <FileText size={13} className="mt-[3px] shrink-0 text-primary/70 sm:mt-0" aria-hidden="true" />
      <span className="relative block h-10 min-w-0 flex-1 overflow-hidden sm:h-5">
        <AnimatePresence initial={false} mode="wait">
          <motion.span
            key={activeIndex}
            initial={{ opacity: 0, y: reducedMotion ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reducedMotion ? 0 : -12 }}
            transition={{ duration: reducedMotion ? 0 : 0.25 }}
            className="block line-clamp-2 break-words leading-5 sm:line-clamp-none sm:truncate"
          >
            {ORDER_WORKFLOW_TIPS[activeIndex]}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  );
}

function OrderListSkeleton({ count = 3, cardMode = false }: { count?: number; cardMode?: boolean }) {
  return (
    <div className={cardMode ? "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 items-start animate-pulse" : "grid gap-4 animate-pulse"}>
      {Array.from({ length: count }).map((_, index) => (
        <div 
          key={index} 
          className="space-y-4 rounded-[28px] border border-black/8 bg-white/70 p-5 shadow-sm dark:border-white/10 dark:bg-white/4 sm:p-6 min-w-0"
        >
          {/* Header row */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="h-7 w-20 rounded-full bg-black/6 dark:bg-white/8" />
              <div className="h-7 w-24 rounded-full bg-black/6 dark:bg-white/8" />
              <div className="h-6 w-16 rounded-md bg-black/4 dark:bg-white/5" />
            </div>
            <div className="h-6 w-20 rounded-lg bg-black/6 dark:bg-white/8" />
          </div>

          {/* Delivery Bar Skeleton */}
          <div className="h-2 w-full rounded-full bg-black/4 dark:bg-white/5" />

          {/* Items Preview */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-black/6 dark:bg-white/8 shrink-0" />
              <div className="space-y-2 flex-1">
                <div className="h-4 w-2/3 rounded bg-black/6 dark:bg-white/8" />
                <div className="h-3 w-1/3 rounded bg-black/4 dark:bg-white/5" />
              </div>
              <div className="h-5 w-14 rounded bg-black/6 dark:bg-white/8 shrink-0" />
            </div>
          </div>

          {/* Footer action row */}
          <div className="flex items-center justify-between pt-3 border-t border-black/5 dark:border-white/5">
            <div className="h-4 w-32 rounded bg-black/4 dark:bg-white/5" />
            <div className="flex items-center gap-2">
              <div className="h-8 w-20 rounded-xl bg-black/6 dark:bg-white/8" />
              <div className="h-8 w-24 rounded-xl bg-black/8 dark:bg-white/10" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function isTodayBrushOrder(order: AutoPickOrder): boolean {
  const pickup = order.isPickup ?? isAutoPickPickupOrder(order);
  const displayAsOfflineOrder = order.platform === "线下交易" || String(order.platform || "").toLowerCase() === "other";
  return !pickup && !displayAsOfflineOrder && Boolean(order.isMainSystemSelfDelivery);
}

function formatCompactTime(value?: Date | string | null) {
  if (!value) return "-";
  const formatted = formatLocalDateTime(value, true);
  if (!formatted || formatted === "无效日期") return "-";
  const parts = formatted.split(" ");
  return parts[1] || formatted.slice(-8);
}

function CompactTodayOrderCard({
  order,
  actingId,
  readOnly,
  canExpandDetails,
  canViewProductCosts = true,
  isProfitUpdating = false,
  onExpand,
  onRefresh,
  onRunAction,
  onOpenMatchEditor,
  onRemoveBundleComponent,
  onOpenCostBackfill,
  onEditExtraExpenses,
  onOpenItemPurchase,
}: {
  order: AutoPickOrder;
  actingId: string;
  readOnly: boolean;
  canExpandDetails: boolean;
  canViewProductCosts?: boolean;
  isProfitUpdating?: boolean;
  onExpand: () => void;
  onRefresh: () => void;
  onRunAction: (action: OrderAction) => void;
  onOpenMatchEditor: (item: AutoPickOrderItem, options?: { autoOutbound?: boolean; componentIndex?: number; componentDisplay?: any; currentBundleItems?: any[]; isAddingBundleItem?: boolean; orderOnlyReplacement?: boolean }) => void;
  onRemoveBundleComponent?: (order: AutoPickOrder, item: AutoPickOrderItem, componentIndex: number, componentName?: string, currentBundleItems?: any[]) => void;
  onOpenCostBackfill?: (order: AutoPickOrder) => void;
  onEditExtraExpenses?: (order: AutoPickOrder) => void;
  onOpenItemPurchase?: OpenOrderItemPurchase;
}) {
  const [routeOpen, setRouteOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [isAmountEditorOpen, setIsAmountEditorOpen] = useState(false);
  const canEditExpectedIncome = canEditOrderExpectedIncome(order, readOnly);
  const platformBadge = getPlatformBadgeMeta(order.platform, order.rawPayload);
  const isFullyRefunded = isOrderFullyRefunded(order);
  const returned = Boolean(order.outboundReturnDetails?.some((entry) => !isRematchReturnReason(entry?.reason) && entry.items?.some((item) => Number(item.quantity || 0) > 0)));
  const baseStatus = getBaseAutoPickStatusDisplay(order.status);
  const baseStatusLabel = baseStatus === "待处理" ? "处理中" : baseStatus;
  const statusLabel = isFullyRefunded ? "已取消" : (returned ? "已退" : baseStatusLabel);
  const cancelled = isCancelledStatus(order.status) || statusLabel === "已删除" || isFullyRefunded;
  const cancelReason = cancelled ? (getCancelReason(order) || (isFullyRefunded ? "全单退款" : "")) : "";
  const completed = !isFullyRefunded && isCompletedStatus(order.status);
  const deleted = statusLabel === "已删除";
  const terminal = cancelled || completed || deleted;
  const pickup = order.isPickup ?? isAutoPickPickupOrder(order);
  const deliveryCancelled = isDeliveryCancelledOrEmpty(order);
  const delivering = !deliveryCancelled && isAutoPickOrderDeliveringStatus(order.status);
  const riderAssigned = !deliveryCancelled && isAutoPickOrderRiderAssigned(order);
  const displayAsOfflineOrder = order.platform === "线下交易" || String(order.platform || "").toLowerCase() === "other";
  const showPlatformActions = !displayAsOfflineOrder && !readOnly;
  const checkReturnPhotos = showPlatformActions && Boolean(order.sourceId) && isMeituanReturnPhotoPlatform(order.platform);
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

  const showAutoOutboundRecovery = shouldShowAutoOutboundRecovery(order);
  const syncing = actingId === `${order.id}:sync`;
  const shopName = order.matchedShopName || order.rawShopName || order.shopId || "未匹配店铺";
  const deadlineDisplay = getDeadlineDisplay(order);
  const deliveryCompletion = completed && !pickup ? getDeliveryCompletion(order, deadlineDisplay) : null;
  const deliveryFee = getDeliveryFee(order.delivery, order);
  const customerPhoneTail = extractCustomerPhoneTail(order);
  const customerType = order.customerType || (getCustomerMemoryPlatform(order.platform) ? "new" : null);
  const usefulCustomerRemark = cleanCustomerRemark(order.customerRemark);
  const orderTypeLabel = getOrderTypeLabel(order);
  const showBrushMarker = isTodayBrushOrder(order);
  const hasPureProfit = typeof order.pureProfit === "number" && Number.isFinite(order.pureProfit);
  const canShowPureProfit = hasPureProfit && (
    Boolean(order.hasOutbound) || (showBrushMarker && completed)
  );
  const pureProfitDisplay = hasPureProfit ? toCurrency(Number(order.pureProfit)) : (getProductCostStatusText(order) || "-");

  const statusClassName = getStatusTone(statusLabel).badge;

  const handleAutoOutboundRecovery = () => {
    const targetItem = getAutoOutboundRecoveryTargetItem(order);
    if (targetItem) {
      onOpenMatchEditor(targetItem, { autoOutbound: true });
      return;
    }
    onRunAction("outbound");
  };

  return (
    <>
      {routeOpen ? <CompactOrderRouteModal order={order} onClose={() => setRouteOpen(false)} /> : null}
      {historyOpen && customerPhoneTail ? (
        <CompactCustomerHistoryModal
          isOpen={historyOpen}
          onClose={() => setHistoryOpen(false)}
          phoneTail={customerPhoneTail}
          currentOrderId={order.id}
          currentOrderNo={order.orderNo}
        />
      ) : null}
      <article className="group relative flex min-h-[268px] flex-col rounded-[24px] border border-black/8 bg-white/82 shadow-sm transition-all duration-200 hover:border-black/16 hover:shadow-md hover:bg-white/95 dark:border-white/10 dark:bg-white/4 dark:hover:border-white/20 dark:hover:bg-white/6">
        <div className="flex flex-1 flex-col p-4 text-left">
        <div className="space-y-2">
          {/* 第一行：平台图标 + 序号 + 店铺 + 业务标签  ===  右侧：出库/状态/利润胶囊 */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/8 bg-white dark:border-white/10 dark:bg-white/8">
                <Image src={platformBadge.iconSrc} alt={platformBadge.iconAlt} width={18} height={18} className="h-4.5 w-4.5 object-contain" />
              </span>
              <span className="shrink-0 text-base font-black text-foreground">#{order.dailyPlatformSequence || "-"}</span>
              <span title={shopName} className="inline-flex h-5 min-w-0 max-w-24 items-center rounded-full border border-black/8 bg-black/3 px-1.5 text-[10px] font-semibold text-muted-foreground dark:border-white/10 dark:bg-white/5">
                <span className="truncate">{shopName}</span>
              </span>
              {orderTypeLabel ? <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-teal-500/20 bg-teal-500/10 px-1.5 text-[10px] font-semibold leading-none text-teal-700 dark:text-teal-300">{orderTypeLabel}</span> : null}
              {showBrushMarker ? <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-rose-500/20 bg-rose-500/10 px-1.5 text-[10px] font-semibold leading-none text-rose-700 dark:text-rose-300">刷单</span> : null}
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
              <QueuedSelfDeliveryNotice order={order} />
              {showAutoOutboundRecovery ? (
                readOnly ? (
                  <span title={order.autoOutboundError || "自动出库失败"} className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    <TriangleAlert size={12} />出库
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={handleAutoOutboundRecovery}
                    disabled={actingId === `${order.id}:outbound`}
                    title={order.autoOutboundError || "自动出库失败，点击处理"}
                    className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:border-rose-500/40 hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:text-rose-300 cursor-pointer"
                  >
                    {actingId === `${order.id}:outbound` ? <Loader2 size={12} className="animate-spin" /> : <TriangleAlert size={12} />}
                    {actingId === `${order.id}:outbound` ? "处理中" : "出库"}
                  </button>
                )
              ) : canShowPureProfit || (canViewProductCosts && Boolean(getProductCostStatusText(order))) ? (
                <OrderProfitBadge
                  order={order}
                  compact
                  align="right"
                  readOnly={readOnly}
                  canViewProductCosts={canViewProductCosts}
                  isProfitUpdating={isProfitUpdating}
                  onOpenCostBackfill={onOpenCostBackfill}
                  onEditExtraExpenses={readOnly || !onEditExtraExpenses ? undefined : () => onEditExtraExpenses(order)}
                />
              ) : (
                <OrderStatusProfitPreview order={order} isProfitUpdating={isProfitUpdating} canViewProductCosts={canViewProductCosts} cancelReason={cancelReason}>
                  <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${statusClassName}`}>
                    {statusLabel}
                  </span>
                </OrderStatusProfitPreview>
              )}
            </div>
          </div>

          {/* 第二行（独立排布，占满整行宽度）：时间 · 距离 · 客人类型 · 取货方式 */}
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-muted-foreground">
            <span className="shrink-0 whitespace-nowrap">{formatCompactTime(order.orderTime)}</span>
            <span className="h-2 w-px shrink-0 bg-black/10 dark:bg-white/10" />
            <button
              type="button"
              disabled={pickup}
              onClick={() => setRouteOpen(true)}
              title="查看配送地图"
              aria-label="查看配送地图"
              className="relative inline-flex max-w-full shrink-0 flex-wrap items-center gap-x-1 gap-y-0.5 rounded transition enabled:cursor-pointer enabled:hover:text-primary disabled:cursor-default focus-visible:outline-2 focus-visible:outline-primary"
            >
              <MapPin size={11} className="shrink-0" />
              <span className="whitespace-nowrap">{pickup ? "-" : (order.distanceKm != null ? `${order.distanceKm.toFixed(2)} km` : "距离待同步")}</span>
              {!pickup && <RiderDistance order={order} />}
            </button>
            {customerType === "new" ? (
              <span title={getCustomerMemoryPlatform(order.platform) ? "本店本平台暂无匹配的顾客历史记录，标记为新客（含刷单、取消及退款订单）" : "门店新客"} className="shrink-0 whitespace-nowrap rounded-full border border-orange-500/25 bg-orange-500/10 px-1.5 py-0.5 text-[9.5px] font-medium leading-none text-orange-600 dark:text-orange-400">新客</span>
            ) : customerType === "returning" ? (
              <button
                type="button"
                onClick={() => customerPhoneTail && setHistoryOpen(true)}
                disabled={!customerPhoneTail}
                title={customerPhoneTail ? `查看此老客历史订单（尾号 ${customerPhoneTail}）` : "老客"}
                className="shrink-0 whitespace-nowrap rounded-full border border-slate-400/20 bg-slate-500/8 px-1.5 py-0.5 text-[9.5px] font-medium leading-none text-slate-500 transition hover:bg-slate-500/15 disabled:cursor-default dark:text-slate-300"
              >老客</button>
            ) : null}
            {pickup && !displayAsOfflineOrder ? <span className="shrink-0 whitespace-nowrap rounded-full border border-sky-500/20 bg-sky-500/10 px-1.5 py-0.5 text-[9.5px] font-medium leading-none text-sky-700 dark:text-sky-300">到店自取</span> : null}
          </div>
        </div>

        <div className="mt-2.5 space-y-1.5">
          {order.items.length > 0 ? order.items.map((item, itemIndex) => (
            <OrderItemBundleGroup
              key={`${item.id || item.productNo || itemIndex}`}
              item={item}
              index={itemIndex}
              order={order}
              compact={true}
              deleted={deleted}
              readOnly={readOnly}
              onOpenMatchEditor={(_order, targetItem, options) => onOpenMatchEditor(targetItem, options)}
              onOpenItemPurchase={onOpenItemPurchase}
              onRemoveBundleComponent={onRemoveBundleComponent}
            />
          )) : (
            <div className="flex min-w-0 items-center gap-2 rounded-xl border border-black/6 bg-black/[0.025] px-2 py-1.5 dark:border-white/8 dark:bg-white/[0.035]">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-black/6 bg-white text-muted-foreground/35 dark:border-white/8 dark:bg-white/6"><Package2 size={16} /></div>
              <div className="text-xs font-semibold text-foreground">纯配送订单</div>
            </div>
          )}
        </div>

        {usefulCustomerRemark ? (
          <div
            className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-2.5 py-2 text-amber-950 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-100"
            role="note"
            aria-label="顾客备注"
            title={usefulCustomerRemark}
          >
            <FileText size={13} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
            <p className="line-clamp-2 whitespace-pre-wrap break-words text-[11px] font-semibold leading-4">
              {usefulCustomerRemark}
            </p>
          </div>
        ) : null}

        <div className={`mt-3 grid items-center divide-x divide-black/6 rounded-xl border border-black/6 bg-black/[0.018] px-1 py-2.5 text-[11px] dark:divide-white/8 dark:border-white/8 dark:bg-white/[0.025] ${Number(order.refundAmount || 0) > 0 ? "grid-cols-4" : "grid-cols-3"}`}>
          <div className="flex min-w-0 items-center gap-1.5 px-2"><span className="shrink-0 text-muted-foreground">实付</span><span className="truncate font-bold tabular-nums text-foreground">{toCurrency(order.actualPaid)}</span></div>
          {canEditExpectedIncome ? (
            <button type="button" aria-label="修改商家到手" onClick={() => setIsAmountEditorOpen(true)} className="flex min-w-0 items-center justify-center gap-1.5 px-2 hover:text-primary">
              <span className="shrink-0 text-muted-foreground">到手</span>
              <span className="truncate font-bold tabular-nums">{toCurrency(order.expectedIncome)}</span>
            </button>
          ) : (
            <div className="flex min-w-0 items-center justify-center gap-1.5 px-2"><span className="shrink-0 text-muted-foreground">到手</span><span className="truncate font-bold tabular-nums text-foreground">{toCurrency(order.expectedIncome)}</span></div>
          )}
          {Number(order.refundAmount || 0) > 0 ? (
            <div className="flex min-w-0 items-center justify-center gap-1.5 px-2"><span className="shrink-0 text-muted-foreground">退款</span><span className="truncate font-bold tabular-nums text-rose-600 dark:text-rose-400">{toCurrency(order.refundAmount)}</span></div>
          ) : null}
          <div className="flex min-w-0 items-center justify-end gap-1.5 px-2"><span className="shrink-0 text-muted-foreground">配送费</span><span className="truncate font-bold tabular-nums text-foreground">{Number.isFinite(deliveryFee) ? toCurrency(deliveryFee) : "-"}</span></div>
        </div>

        <div className="mt-auto flex min-w-0 items-center gap-3 pt-3 text-[11px] font-medium text-muted-foreground">
          <span className={`flex items-center gap-1.5 ${order.isSubscribe ? "shrink-0" : "min-w-0"}`} title={deadlineDisplay !== "-" ? deadlineDisplay : undefined}>
            <Clock3 size={12} className="shrink-0" />
            <span className={order.isSubscribe ? "whitespace-nowrap" : "truncate"}>
              {deadlineDisplay !== "-" ? `${pickup ? "取货" : order.isSubscribe ? "预约" : "最晚"} ${deadlineDisplay}` : "时效待同步"}
            </span>
          </span>
          <span className="ml-auto min-w-0 max-w-32 truncate text-right" title={order.userAddress || "地址待同步"}>{order.userAddress || "地址待同步"}</span>
        </div>
        {deliveryCompletion?.label ? (
          <div className={`flex items-center gap-1.5 pt-1 text-[11px] font-medium ${deliveryCompletion.label === "超时送达" ? "text-rose-700 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            <CheckCheck size={12} className="shrink-0" />
            {formatCompactTime(deliveryCompletion.completedAt)} {deliveryCompletion.label}
          </div>
        ) : null}
        </div>

        {!readOnly || canExpandDetails ? (
          <div className="rounded-b-[24px] border-t border-black/6 bg-black/[0.012] px-4 py-2 dark:border-white/8 dark:bg-white/[0.018]">
            <div className={`flex items-center justify-end gap-1.5 ${checkReturnPhotos ? "flex-wrap" : "flex-nowrap"}`}>
            <AutoCompleteStatusBadge
              order={order}
              pickup={pickup}
              compact
              className="mr-auto h-6 max-w-[calc(100%_-_8.75rem)] gap-1 px-2 text-[10px] sm:h-6 sm:px-2 sm:text-[10px]"
            />
            {(showPlatformActions && !deleted && !completed) || checkReturnPhotos ? (
              <div className="relative flex shrink-0 items-center gap-1.5 empty:hidden">
                {showPlatformActions && !deleted && !completed && (
                <ActionButton
                  label="叫配送"
                  icon={<Navigation size={12} />}
                  onClick={() => onRunAction("dispatch-delivery")}
                  disabled={cannotSelfDeliver || selfDeliveryQueued || selfDeliveryRunning}
                  title={isLockedSubscribe ? "预约单尚未到达配送时间，不能发起配送" : delivering || selfDeliveryActive ? "订单已有配送任务，不能重复呼叫配送" : "选择第三方运力并呼叫配送"}
                  iconOnly
                />
                )}
                {checkReturnPhotos && (
                  <OrderReturnPhotosButton orderId={order.id} orderVersion={`${order.status}:${order.lastSyncedAt ?? ""}`} compact />
                )}
              </div>
            ) : null}
            {showPlatformActions && !deleted && !completed && !order.isSubscribe && !isLockedSubscribe ? (
              <ActionButton
                label={selfDeliveryLabel}
                variant={selfDeliveryQueued ? "primary" : "default"}
                icon={actingId === `${order.id}:${selfDeliveryAction}` ? <Loader2 size={12} className="animate-spin" /> : <Truck size={12} />}
                onClick={() => onRunAction(selfDeliveryAction)}
                disabled={selfDeliveryDisabled}
                title={selfDeliveryQueued || !readyForSelfDelivery ? queuedSelfDeliveryTitle : isLockedSubscribe ? "预约单尚未到达配送时间，不能发起自配" : terminal ? "订单已结束，不能发起自配" : delivering || selfDeliveryActive ? "订单已有配送任务，不能重复发起自配" : riderAssigned ? "骑手已接单，不能发起自配" : undefined}
                iconOnly={!selfDeliveryQueued && readyForSelfDelivery}
              />
            ) : null}
            {showPlatformActions ? (
              <ActionButton
                label={pickup ? "完成取货" : "完成配送"}
                variant="primary"
                icon={actingId === `${order.id}:${pickup ? "pickup-complete" : "complete-delivery"}` ? <Loader2 size={12} className="animate-spin" /> : <CheckCheck size={12} />}
                onClick={() => onRunAction(pickup ? "pickup-complete" : "complete-delivery")}
                disabled={Boolean(actingId) || terminal || (!pickup && (!delivering || !selfDeliveryActive))}
                title={terminal ? "订单已结束，不能重复完成" : !pickup && !selfDeliveryActive ? "当前没有生效的自配送任务，不能手动完成配送" : !pickup && !delivering ? "订单还未进入配送中，不能直接完成配送" : undefined}
                iconOnly
              />
            ) : null}
            {!readOnly ? (
              <ActionButton
                label={syncing ? "同步中" : "同步"}
                icon={<RefreshCw size={12} className={syncing ? "animate-spin" : ""} />}
                onClick={() => onRunAction("sync")}
                disabled={syncing || deleted}
                title={deleted ? "订单已删除，不能同步" : "从平台重新同步最新订单状态"}
                iconOnly
              />
            ) : null}
            {canExpandDetails ? <button type="button" onClick={onExpand} title="查看详情" aria-label="查看详情" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-transparent bg-black/[0.025] text-muted-foreground transition hover:bg-black/[0.06] hover:text-foreground dark:bg-white/[0.035] dark:hover:bg-white/[0.08]"><Eye size={12} /></button> : null}
            </div>
          </div>
        ) : null}
      </article>
      {isAmountEditorOpen && canEditExpectedIncome ? (
        <OrderAmountEditModal order={order} onClose={() => setIsAmountEditorOpen(false)} onSaved={onRefresh} />
      ) : null}
    </>
  );
}

type OrderAction = "self-delivery" | "queue-self-delivery" | "dispatch-delivery" | "complete-delivery" | "pickup-complete" | "sync" | "outbound" | "sync-brush";
type TodayOrderLayout = "cards" | "list";
type PurchaseDraftPayload = OrderPurchaseDraft;
type ShopProfitInfo = {
  id: string | null;
  name: string;
  amount: number;
  count: number;
  receivedAmount?: number;
  realReceivedAmount?: number;
  brushReceivedAmount?: number;
  brushPaidAmount?: number;
  realOrderCount?: number;
  brushOrderCount?: number;
  deliveryFee: number;
  productCost: number;
  platformCommission: number;
  platformProfit?: Record<string, number>;
  platformCount?: Record<string, number>;
};
const UNMATCHED_SHOP_FILTER = "__unmatched__";

function normalizeDisplayPlatform(platform?: string | null) {
  const raw = String(platform || "").trim();
  const lower = raw.toLowerCase();
  if (lower === "other" || !raw) return "线下交易";
  if (lower === "ebai" || lower === "taobao" || raw.includes("淘宝")) return "淘宝";
  if (lower === "doudian" || lower === "douyin" || raw.includes("抖店") || raw.includes("抖音")) return "抖店";
  return raw;
}

interface TodayOrdersViewProps {
  refreshTrigger: number;
  targetRefreshOrder?: { id: string; timestamp: number } | null;
  onClearProfitUpdating?: (orderId: string) => void;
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
  onOpenPurchaseDraft?: (draft: PurchaseDraftPayload) => void;
  onOpenItemPurchase?: OpenOrderItemPurchase;
  profitUpdatingOrderIds?: string[];
    onDataLoad: (data: {
      summary: { receivedAmount: number; platformCommission: number; validOrderCount: number; itemCount: number; totalDeliveryFee: number; platformReceived?: Record<string, { amount: number; count: number }>; platformDelivery?: Record<string, number>; pureProfit: number; platformProfit?: Record<string, { amount: number; count: number }>; shopProfit?: Record<string, ShopProfitInfo> };
    overview: { totalCount: number; trueOrderCount: number; brushCount: number; cancelledCount: number; platformBreakdown?: { truePlatformCounts: Record<string, number>; brushPlatformCounts: Record<string, number>; cancelledPlatformCounts: Record<string, number> } };
    total: number;
    eligibleBrushSyncOrders: AutoPickOrder[];
    isLoading: boolean;
    promotionDate?: string;
  }) => void;
  localShops: Array<{ id: string; name: string; address: string }>;
  userId?: string | null;
  shopFilterSignal?: { value: string; nonce: number } | null;
  onShopChange?: (shop: string) => void;
  readOnly?: boolean;
  canExpandDetails?: boolean;
  canViewProductCosts?: boolean;
}

const TODAY_TAB_PAGE_SIZE = 10000;

type TodayCacheEntry = {
  orders: AutoPickOrder[];
  summary: {
    receivedAmount: number;
    platformCommission: number;
    validOrderCount: number;
    itemCount: number;
    totalDeliveryFee: number;
    platformReceived?: Record<string, { amount: number; count: number }>;
    platformDelivery?: Record<string, number>;
    pureProfit: number;
    platformProfit?: Record<string, { amount: number; count: number }>;
    shopProfit?: Record<string, ShopProfitInfo>;
  };
  overview: {
    totalCount: number;
    trueOrderCount: number;
    brushCount: number;
    cancelledCount: number;
    platformBreakdown?: {
      truePlatformCounts: Record<string, number>;
      brushPlatformCounts: Record<string, number>;
      cancelledPlatformCounts: Record<string, number>;
    };
  };
  platforms: string[];
  statuses: string[];
  matchedShopOptions: Array<{ value: string; label: string }>;
  timestamp: number;
};

const todayOrdersMemoryCache = new Map<string, TodayCacheEntry>();
const CACHE_STALE_TIME = 5 * 60 * 1000; // 5分钟瞬时缓存有效期

const defaultTodaySummary = {
  receivedAmount: 0,
  platformCommission: 0,
  validOrderCount: 0,
  itemCount: 0,
  totalDeliveryFee: 0,
  platformReceived: {},
  platformDelivery: {},
  pureProfit: 0,
  platformProfit: {},
  shopProfit: {},
};

const defaultTodayOverview = {
  totalCount: 0,
  trueOrderCount: 0,
  brushCount: 0,
  cancelledCount: 0,
  platformBreakdown: {
    truePlatformCounts: {},
    brushPlatformCounts: {},
    cancelledPlatformCounts: {},
  },
};

export function TodayOrdersView({
  refreshTrigger,
  targetRefreshOrder,
  onClearProfitUpdating,
  onOpenCostBackfill,
  onOpenMatchEditor,
  onRemoveBundleComponent,
  onDataLoad,
  localShops,
  onOpenPurchaseDraft,
  onOpenItemPurchase,
  profitUpdatingOrderIds = [],
  userId,
  shopFilterSignal,
  onShopChange,
  readOnly = false,
  canExpandDetails = true,
  canViewProductCosts = true,
}: TodayOrdersViewProps) {
  const orderListContext = useMemo(() => ({
    refreshTrigger, targetRefreshOrder, onClearProfitUpdating, onOpenCostBackfill,
    onOpenMatchEditor, onRemoveBundleComponent, onOpenPurchaseDraft, profitUpdatingOrderIds,
    localShops, userId, readOnly, canExpandDetails, canViewProductCosts,
  }), [refreshTrigger, targetRefreshOrder, onClearProfitUpdating, onOpenCostBackfill,
    onOpenMatchEditor, onRemoveBundleComponent, onOpenPurchaseDraft, profitUpdatingOrderIds,
    localShops, userId, readOnly, canExpandDetails, canViewProductCosts]);
  const { showToast } = useToast();
  const todayDate = useMemo(() => formatLocalDate(new Date()), []);
  const cacheKey = `${userId || "self"}_${todayDate}`;
  const initialCache = todayOrdersMemoryCache.get(cacheKey);
  const hasValidCache = Boolean(initialCache && Date.now() - initialCache.timestamp < CACHE_STALE_TIME);

  const [orders, setOrders] = useState<AutoPickOrder[]>(() => (hasValidCache && initialCache ? initialCache.orders : []));
  const [summary, setSummary] = useState(() => (hasValidCache && initialCache ? initialCache.summary : defaultTodaySummary));
  const [overview, setOverview] = useState(() => (hasValidCache && initialCache ? initialCache.overview : defaultTodayOverview));
  const [platforms, setPlatforms] = useState<string[]>(() => (hasValidCache && initialCache ? initialCache.platforms : []));
  const [statuses, setStatuses] = useState<string[]>(() => (hasValidCache && initialCache ? initialCache.statuses : []));
  const [matchedShopOptions, setMatchedShopOptions] = useState<Array<{ value: string; label: string }>>(() => (hasValidCache && initialCache ? initialCache.matchedShopOptions : []));
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [isLoading, setIsLoading] = useState(() => !hasValidCache);
  
  // 筛选状态
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [platform, setPlatform] = useState("all");
  const [shop, setShop] = useState("all");
  const [layoutMode, setLayoutMode] = useState<TodayOrderLayout>("list");
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    const savedLayout = window.localStorage.getItem("today-orders-layout");
    if (savedLayout === "cards" || savedLayout === "list") {
      setLayoutMode(savedLayout);
    }
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 639px)");
    const updateViewport = () => setIsMobileViewport(mediaQuery.matches);
    updateViewport();
    mediaQuery.addEventListener("change", updateViewport);
    return () => mediaQuery.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => {
    onShopChange?.(shop);
  }, [shop, onShopChange]);
  
  const [actingId, setActingId] = useState("");
  const [dispatchTarget, setDispatchTarget] = useState<AutoPickOrder | null>(null);
  const [extraExpensesTarget, setExtraExpensesTarget] = useState<AutoPickOrder | null>(null);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [activeOrderGroup, setActiveOrderGroup] = useState("pending");
  const orderGroupLayoutId = useId();
  const reduceMotion = useReducedMotion();
  const orderGroupTouchRef = useRef<{ x: number; y: number } | null>(null);
  
  const isFetchingRef = useRef(false);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSequenceRef = useRef(0);
  const realtimeRefreshTimerRef = useRef<number | null>(null);
  const realtimePollingTimerRef = useRef<number | null>(null);
  const sseHealthyRef = useRef(false);
  const onDataLoadRef = useRef(onDataLoad);

  useEffect(() => {
    onDataLoadRef.current = onDataLoad;
  }, [onDataLoad]);

  useEffect(() => {
    if (!shopFilterSignal?.value) return;
    setShop(shopFilterSignal.value);
  }, [shopFilterSignal?.nonce, shopFilterSignal?.value]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  // 1. 获取订单列表
  const fetchOrders = useCallback(async (options?: { silent?: boolean; force?: boolean }) => {
    if (isFetchingRef.current && !options?.force) return;
    if (options?.force) {
      fetchAbortRef.current?.abort();
    }
    isFetchingRef.current = true;
    const requestSequence = fetchSequenceRef.current + 1;
    fetchSequenceRef.current = requestSequence;
    const abortController = new AbortController();
    fetchAbortRef.current = abortController;
    
    const silent = Boolean(options?.silent);
    if (!silent) {
      setIsLoading(true);
    }

    try {
      const params = new URLSearchParams({
        page: "1",
        pageSize: String(TODAY_TAB_PAGE_SIZE),
        startDate: todayDate,
        endDate: todayDate,
      });

      if (debouncedQuery.trim()) params.set("query", debouncedQuery.trim());
      if (platform !== "all") params.set("platform", platform);
      if (shop !== "all") params.set("shop", shop);
      if (userId) params.set("userId", userId);
      params.set("_metrics", "1");

      const response = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store", signal: abortController.signal });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "加载今日订单失败");
      }

      if (fetchSequenceRef.current !== requestSequence) return;

      const nextItems: AutoPickOrder[] = Array.isArray(data.items) ? [...data.items] : [];
      const totalCount = typeof data.total === "number" ? data.total : (data.meta?.total || nextItems.length);
      // Fetch any remaining pages before publishing groups and counts.
      for (let page = 2; (page - 1) * TODAY_TAB_PAGE_SIZE < totalCount; page += 1) {
        params.set("page", String(page));
        params.delete("_metrics");
        params.set("_lite", "1");
        const pageResponse = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store", signal: abortController.signal });
        const pageData = await pageResponse.json().catch(() => ({}));
        if (!pageResponse.ok || !Array.isArray(pageData.items) || pageData.items.length === 0) {
          throw new Error(pageData.error || "加载今日全部订单失败，请刷新重试");
        }
        nextItems.push(...pageData.items);
      }
      if (fetchSequenceRef.current !== requestSequence) return;
      setOrders(nextItems);

      const nextPlatforms: string[] = Array.isArray(data.filters?.platforms)
        ? Array.from(new Set(data.filters.platforms.map((p: unknown) => normalizeDisplayPlatform(String(p || "")))))
        : [];
      if (nextPlatforms.length > 0) setPlatforms(nextPlatforms);

      const nextStatuses = Array.isArray(data.filters?.statuses) ? data.filters.statuses : [];
      if (nextStatuses.length > 0) setStatuses(nextStatuses);

      const nextShops = Array.isArray(data.filters?.shops)
        ? data.filters.shops
            .map((item: { value?: unknown; label?: unknown }) => ({
              value: String(item.value || "").trim(),
              label: String(item.label || item.value || "").trim(),
            }))
            .filter((item: { value: string; label: string }) => item.value && item.label)
        : [];
      if (nextShops.length > 0) setMatchedShopOptions(nextShops);

      if (data.summary) setSummary(data.summary);
      if (data.overview) setOverview(data.overview);

      // 在默认无特定过滤时缓存当天完整订单
      if (!debouncedQuery.trim() && platform === "all" && shop === "all") {
        todayOrdersMemoryCache.set(cacheKey, {
          orders: nextItems,
          summary: data.summary || defaultTodaySummary,
          overview: data.overview || defaultTodayOverview,
          platforms: nextPlatforms,
          statuses: nextStatuses,
          matchedShopOptions: nextShops,
          timestamp: Date.now(),
        });
      }

      if (onDataLoadRef.current) {
        onDataLoadRef.current({
          summary: data.summary || defaultTodaySummary,
          overview: data.overview || defaultTodayOverview,
          total: totalCount,
          eligibleBrushSyncOrders: [],
          isLoading: false,
        });
      }

    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      console.error("Failed to fetch orders:", error);
      showToast(error instanceof Error ? error.message : "加载订单失败", "error");
    } finally {
      if (fetchSequenceRef.current === requestSequence) {
        isFetchingRef.current = false;
        fetchAbortRef.current = null;
        setIsLoading(false);
      }
    }
  }, [platform, debouncedQuery, shop, todayDate, showToast, userId, cacheKey]);

  const handleRefreshOrder = useCallback(() => {
    void fetchOrders({ silent: true, force: true });
  }, [fetchOrders]);

  const handleProductImageUpdated = useCallback((shopProductId: string, image: string) => {
    setOrders((current) => updateOrderProductImage(current, shopProductId, image));
    for (const [key, cached] of todayOrdersMemoryCache) {
      todayOrdersMemoryCache.set(key, {
        ...cached,
        orders: updateOrderProductImage(cached.orders, shopProductId, image),
      });
    }
  }, []);

  // 组件挂载时先将缓存指标直出给父组件，实现 0ms 骨架屏秒开
  useEffect(() => {
    if (hasValidCache && initialCache && onDataLoadRef.current) {
      onDataLoadRef.current({
        summary: initialCache.summary,
        overview: initialCache.overview,
        total: initialCache.orders.length,
        eligibleBrushSyncOrders: [],
        isLoading: false,
      });
    }
  }, []); // 仅在挂载时直出一次

  const isInitialMountRef = useRef(true);

  // 外部刷新信号监听
  useEffect(() => {
    if (refreshTrigger > 0) {
      void fetchOrders({ force: true });
    }
  }, [refreshTrigger, fetchOrders]);

  // 筛选项变动或首次加载（初次有缓存时 silent 静默对齐）
  useEffect(() => {
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      void fetchOrders({ silent: hasValidCache });
      return;
    }
    void fetchOrders({ force: true });
  }, [platform, debouncedQuery, shop, fetchOrders]);

  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
      setShowScrollTop(scrollTop > 240);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, true);
    return () => window.removeEventListener("scroll", handleScroll, true);
  }, []);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.documentElement.scrollTo({ top: 0, behavior: "smooth" });
    document.body.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // 2. SSE 与轮询监听逻辑
  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") {
      sseHealthyRef.current = false;
      return;
    }

    let source: EventSource;
    try {
      source = new EventSource("/api/orders/events");
    } catch (error) {
      console.warn("EventSource is unavailable, falling back to polling.", error);
      sseHealthyRef.current = false;
      return;
    }

    const queueRefresh = () => {
      if (document.visibilityState !== "visible") return;
      if (realtimeRefreshTimerRef.current) {
        window.clearTimeout(realtimeRefreshTimerRef.current);
      }
      realtimeRefreshTimerRef.current = window.setTimeout(() => {
        realtimeRefreshTimerRef.current = null;
        void fetchOrders({ silent: true });
      }, 250);
    };

    source.addEventListener("order-update", queueRefresh);
    source.addEventListener("ready", () => {
      sseHealthyRef.current = true;
    });
    source.onerror = () => {
      sseHealthyRef.current = false;
    };

    return () => {
      sseHealthyRef.current = false;
      if (realtimeRefreshTimerRef.current) {
        window.clearTimeout(realtimeRefreshTimerRef.current);
        realtimeRefreshTimerRef.current = null;
      }
      source.close();
    };
  }, [fetchOrders]);

  useEffect(() => {
    const runSilentRefresh = () => {
      if (document.visibilityState !== "visible" || isFetchingRef.current) return;
      void fetchOrders({ silent: true });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") runSilentRefresh();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    realtimePollingTimerRef.current = window.setInterval(() => {
      runSilentRefresh();
    }, sseHealthyRef.current ? 20000 : 10000);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (realtimePollingTimerRef.current) {
        window.clearInterval(realtimePollingTimerRef.current);
        realtimePollingTimerRef.current = null;
      }
    };
  }, [fetchOrders]);

  const patchOrder = useCallback((orderId: string, updater: (order: AutoPickOrder) => AutoPickOrder) => {
    setOrders((current) => current.map((order) => (order.id === orderId ? updater(order) : order)));
  }, []);

  const ensureOrderDetail = useCallback(async (orderId: string) => {
    const target = orders.find((item) => item.id === orderId);
    if (!target || target.detailLoaded || target.detailLoading) {
      return;
    }

    patchOrder(orderId, (order) => ({ ...order, detailLoading: true }));
    try {
      const response = await fetch(`/api/orders/${orderId}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.order) {
        throw new Error(data?.error || "读取订单详情失败");
      }
      patchOrder(orderId, (order) => ({
        ...order,
        ...data.order,
        delivery: data.order.delivery ?? order.delivery,
        detailLoaded: true,
        detailLoading: false,
      }));
    } catch (error) {
      patchOrder(orderId, (order) => ({ ...order, detailLoading: false }));
      showToast(error instanceof Error ? error.message : "读取订单详情失败", "error");
    }
  }, [orders, patchOrder, showToast]);

  const refreshSingleOrder = useCallback(async (orderId: string) => {
    try {
      const params = new URLSearchParams({
        ids: orderId,
        page: "1",
        pageSize: "1",
      });
      if (userId) params.set("userId", userId);
      const response = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      const refreshedOrder = Array.isArray(data?.items) ? data.items[0] : null;
      if (response.ok && !refreshedOrder) {
        setOrders((current) => current.filter((order) => order.id !== orderId));
      }
      if (response.ok && refreshedOrder) {
        patchOrder(orderId, (order) => ({
          ...order,
          ...refreshedOrder,
          delivery: refreshedOrder.delivery ?? order.delivery,
          detailLoaded: true,
          detailLoading: false,
        }));
      }
    } catch (error) {
      console.error("Failed to refresh single order in TodayOrdersView:", error);
    } finally {
      onClearProfitUpdating?.(orderId);
    }

    // 后台静默刷新 summary 与 overview 指标，不替换 orders 列表 DOM
    try {
      const params = new URLSearchParams({
        page: "1",
        pageSize: "1",
        startDate: todayDate,
        endDate: todayDate,
        _metrics: "1",
      });
      if (debouncedQuery.trim()) params.set("query", debouncedQuery.trim());
      if (platform !== "all") params.set("platform", platform);
      if (shop !== "all") params.set("shop", shop);
      if (userId) params.set("userId", userId);

      const metricsRes = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store" });
      const metricsData = await metricsRes.json().catch(() => ({}));
      if (metricsRes.ok) {
        if (metricsData.summary) setSummary(metricsData.summary);
        if (metricsData.overview) setOverview(metricsData.overview);
        if (onDataLoadRef.current) {
          onDataLoadRef.current({
            summary: metricsData.summary || defaultTodaySummary,
            overview: metricsData.overview || defaultTodayOverview,
            total: typeof metricsData.total === "number" ? metricsData.total : (metricsData.meta?.total || 0),
            eligibleBrushSyncOrders: [],
            isLoading: false,
          });
        }
      }
    } catch {
      // 忽略指标静默更新失败
    }
  }, [debouncedQuery, onClearProfitUpdating, patchOrder, platform, shop, todayDate, userId]);

  const lastHandledRefreshRef = useRef<number>(0);
  useEffect(() => {
    if (targetRefreshOrder && targetRefreshOrder.timestamp > lastHandledRefreshRef.current) {
      lastHandledRefreshRef.current = targetRefreshOrder.timestamp;
      void refreshSingleOrder(targetRefreshOrder.id);
    }
  }, [targetRefreshOrder, refreshSingleOrder]);

  // 3. 卡片操作与事件回调
  const toggleExpanded = (orderId: string) => {
    if (!canExpandDetails) return;
    let shouldLoadDetail = false;
    setExpandedIds((current) => {
      if (current.includes(orderId)) {
        return current.filter((id) => id !== orderId);
      }
      shouldLoadDetail = true;
      return [...current, orderId];
    });
    if (shouldLoadDetail) {
      void ensureOrderDetail(orderId);
    }
  };

  const runAction = async (orderId: string, action: OrderAction) => {
    if (action === "dispatch-delivery") {
      setDispatchTarget(orders.find((order) => order.id === orderId) || null);
      return;
    }
    setActingId(`${orderId}:${action}`);
    try {
      let requestInit: RequestInit = { method: "POST" };
      if (action === "sync" || action === "sync-brush") {
        requestInit = {
          ...requestInit,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: [orderId] }),
        };
      }
      if (action === "queue-self-delivery") {
        const current = orders.find((order) => order.id === orderId);
        requestInit = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: readQueuedSelfDelivery(current?.queuedSelfDelivery)?.status !== "waiting" }) };
      }
      const response = await fetch(`/api/orders/${orderId}/${action}`, requestInit);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 409 && data.reason === "insufficient-stock" && Array.isArray(data.insufficientItems)) {
          if (onOpenPurchaseDraft) {
            const uncoveredItems = data.insufficientItems.filter((item: { missingQuantity: number; uncoveredMissingQuantity?: number }) => (
              Number(item.uncoveredMissingQuantity ?? item.missingQuantity) > 0
            ));
            if (uncoveredItems.length === 0) {
              const newPurchaseDraft = createOrderShortagePurchaseDraft(
                data.insufficientItems as OrderShortageItem[],
                orderId,
                localShops,
                "missing",
              );
              const pendingPurchaseOrderId = data.insufficientItems
                .flatMap((item: { pendingPurchaseOrderIds?: string[] }) => item.pendingPurchaseOrderIds || [])
                .find(Boolean);
              if (pendingPurchaseOrderId) {
                const purchaseResponse = await fetch(`/api/purchases?orderId=${encodeURIComponent(pendingPurchaseOrderId)}&pageSize=1`);
                const purchasePayload = await purchaseResponse.json().catch(() => ({}));
                const pendingPurchase = Array.isArray(purchasePayload?.items) ? purchasePayload.items[0] : null;
                if (purchaseResponse.ok && pendingPurchase) {
                  onOpenPurchaseDraft({
                    ...pendingPurchase,
                    sourceOrderId: orderId,
                    isExistingPurchase: true,
                    newPurchaseDraft,
                  });
                  showToast("已打开覆盖本次缺口的待入库采购单", "warning");
                  return;
                }
              }
              showToast("已有待入库采购覆盖本次缺口，但采购单读取失败，请前往采购管理确认入库", "warning");
              return;
            }
            const draft = createOrderShortagePurchaseDraft(
              uncoveredItems as OrderShortageItem[],
              orderId,
              localShops,
            );
            onOpenPurchaseDraft(draft);
            showToast("库存不足，已扣除在途采购并按剩余缺口生成采购草稿", "warning");
            return;
          }
        }

        if (
          (response.status === 409 && data.reason === "unmatched-item") ||
          String(data.error || data.message || "").includes("店铺商品匹配失败")
        ) {
          const targetOrder = orders.find((o) => o.id === orderId);
          const errorText = String(data.error || data.message || targetOrder?.autoOutboundError || "");
          const itemMatchedByError = (targetOrder?.items || []).find((it) => {
            if (it.productNo && errorText.includes(it.productNo)) return true;
            if (it.platformSkuId && errorText.includes(it.platformSkuId)) return true;
            if (it.productName && errorText.includes(it.productName)) return true;
            return false;
          });

          const unmatchedItem = itemMatchedByError || targetOrder?.items?.find((it) => {
            const rawPayload = it.rawPayload && typeof it.rawPayload === "object" && !Array.isArray(it.rawPayload)
              ? it.rawPayload as Record<string, unknown>
              : {};
            const isIgnored = rawPayload.ignoreOutbound === true
              || rawPayload.isManualIgnored === true
              || (it.matchedProduct as any)?.ignoreOutbound === true;
            if (isIgnored) return false;
            return !it.matchedProduct;
          }) || targetOrder?.items?.[0];

          if (targetOrder && unmatchedItem && onOpenMatchEditor) {
            onOpenMatchEditor(targetOrder, unmatchedItem, { autoOutbound: true });
            return;
          }
        }

        throw new Error(getOrderActionErrorMessage(data.error || data.message || "操作失败"));
      }

      if (action === "sync-brush") {
        showToast("同步刷单成功！已更新标记", "success");
        patchOrder(orderId, (order) => {
          return {
            ...order,
            isMainSystemSelfDelivery: true,
          } as AutoPickOrder;
        });
      } else if (action === "self-delivery") {
        showToast("发起自配成功", "success");
        patchOrder(orderId, (order) => {
          return {
            ...order,
            status: "delivering",
            isMainSystemSelfDelivery: true,
            delivery: {
              ...(data.order?.delivery ?? order.delivery ?? {}),
              sendFee: 0,
              logisticName: "自配送",
              riderName: "自配送",
            },
            deliveryDeadline: data.order?.deliveryDeadline ?? order.deliveryDeadline,
            autoCompleteAt: data.order?.autoCompleteAt || order.autoCompleteAt,
            // 关键：保留原有的 items 及其 matchedProduct 关联信息，彻底防止商品匹配状态闪烁
            items: order.items,
          } as AutoPickOrder;
        });
      } else {
        showToast(action === "queue-self-delivery" ? (data.message || "自动自配设置已更新") : "操作成功", "success");
        if (data.order) {
          patchOrder(orderId, (order) => {
            const rawShopName = String(data.order.rawShopName || order.rawShopName || "").trim();
            const matchedShopName = String(data.order.matchedShopName || order.matchedShopName || "").trim();
            const isAddressLike = (addr: string | null | undefined) => {
              if (!addr) return false;
              const trimmed = addr.trim();
              if (!trimmed) return false;
              if (rawShopName && (trimmed === rawShopName || rawShopName.includes(trimmed))) return false;
              if (matchedShopName && (trimmed === matchedShopName || matchedShopName.includes(trimmed))) return false;
              return true;
            };

            const safeShopAddress = isAddressLike(data.order.shopAddress)
              ? data.order.shopAddress
              : (isAddressLike(order.shopAddress) ? order.shopAddress : (data.order.shopAddress || order.shopAddress));

            return {
              ...order,
              ...data.order,
              matchedShopName: data.order.matchedShopName || order.matchedShopName,
              matchedShopId: data.order.matchedShopId || order.matchedShopId,
              shopAddress: safeShopAddress,
              items: data.order.items && data.order.items.some((i: any) => i.matchedProduct)
                ? data.order.items
                : order.items,
              delivery: data.order.delivery ?? order.delivery,
            };
          });
        } else {
          void fetchOrders({ silent: true });
        }

        if (action === "sync") {
          await fetchOrders({ silent: true, force: true });
        }
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "操作失败", "error");
    } finally {
      setActingId("");
    }
  };


  // 4. 数据统计与过滤处理
  const shopOptions = useMemo(() => {
    const options = [...matchedShopOptions];
    if (shop !== "all" && !options.some((item) => item.value === shop)) {
      options.unshift({ value: shop, label: shop });
    }
    return [{ value: "all", label: "全部店铺" }, ...options];
  }, [matchedShopOptions, shop]);

  const platformOptions = useMemo(
    () => [{ value: "all", label: "全部平台" }, ...platforms.map((item) => ({ value: item, label: item }))],
    [platforms]
  );

  // 筛选和统计都交给后端；前端只对当前页做展示分组。
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => !order.isDeleted && !isAutoPickOrderDeletedStatus(order.status));
  }, [orders]);

  const orderGroups = useMemo(() => {
    const groups = ORDER_GROUPS.map((group) => ({ ...group, orders: [] as AutoPickOrder[] }));
    for (const order of filteredOrders) {
      const key = getOrderGroup(order, isTodayBrushOrder(order));
      groups.find((group) => group.key === key)!.orders.push(order);
    }
    return groups;
  }, [filteredOrders]);
  const activeGroupIndex = Math.max(0, orderGroups.findIndex((group) => group.key === activeOrderGroup));
  const activeGroup = orderGroups[activeGroupIndex];

  const displayedSummary = useMemo(() => {
    return summary;
  }, [summary]);

  const orderOverviewCounts = useMemo(() => {
    return {
      totalCount: overview.totalCount,
      trueOrderCount: overview.trueOrderCount,
      brushCount: overview.brushCount,
      cancelledCount: overview.cancelledCount,
      platformBreakdown: overview.platformBreakdown || { truePlatformCounts: {}, brushPlatformCounts: {}, cancelledPlatformCounts: {} },
    };
  }, [overview]);

  const eligibleBrushSyncOrders = useMemo(() => {
    return filteredOrders.filter(isBrushSyncEligibleOrder);
  }, [filteredOrders]);

  // 数据上报机制

  useEffect(() => {
    onDataLoad({
      summary: displayedSummary,
      overview: orderOverviewCounts,
      total: overview.totalCount,
      eligibleBrushSyncOrders,
      isLoading,
      promotionDate: todayDate,
    });
  }, [displayedSummary, orderOverviewCounts, overview.totalCount, eligibleBrushSyncOrders, isLoading, onDataLoad, todayDate]);

  const hasActiveFilters = Boolean(query.trim() || platform !== "all" || shop !== "all");

  const resetFilters = () => {
    setQuery("");
    setPlatform("all");
    setShop("all");
  };

  const changeLayoutMode = (nextLayout: TodayOrderLayout) => {
    setLayoutMode(nextLayout);
    setDetailOrderId(null);
    window.localStorage.setItem("today-orders-layout", nextLayout);
  };

  const detailOrder = useMemo(
    () => orders.find((order) => order.id === detailOrderId) || null,
    [detailOrderId, orders]
  );

  useEffect(() => {
    if (!detailOrderId) return;
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setDetailOrderId(null);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [detailOrderId]);

  useEffect(() => {
    if (isMobileViewport) setDetailOrderId(null);
  }, [isMobileViewport]);

  const effectiveLayoutMode: TodayOrderLayout = isMobileViewport ? "list" : layoutMode;

  const renderOrderCollection = (groupOrders: AutoPickOrder[]) => (
    <div className={effectiveLayoutMode === "cards" ? "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 items-start" : "grid gap-4"}>
      {groupOrders.map((order) => {
        const expanded = expandedIds.includes(order.id);
        const showCompactCard = effectiveLayoutMode === "cards";
        return (
          <div key={order.id} className="min-w-0">
            <OrderCardErrorBoundary orderNo={order.orderNo || order.id}>
              {showCompactCard ? (
                <CompactTodayOrderCard
                  order={order}
                  actingId={actingId}
                  readOnly={readOnly}
                  canExpandDetails={canExpandDetails}
                  canViewProductCosts={canViewProductCosts}
                  isProfitUpdating={profitUpdatingOrderIds.includes(order.id)}
                  onExpand={() => setDetailOrderId(order.id)}
                  onRefresh={handleRefreshOrder}
                  onRunAction={(action) => runAction(order.id, action)}
                  onOpenMatchEditor={(item, options) => onOpenMatchEditor(order, item, options)}
                  onRemoveBundleComponent={onRemoveBundleComponent}
                  onOpenCostBackfill={onOpenCostBackfill}
                  onEditExtraExpenses={setExtraExpensesTarget}
                  onOpenItemPurchase={onOpenItemPurchase}
                />
              ) : (
                <OrderCard
                  order={order}
                  expanded={expanded}
                  actingId={actingId}
                  onToggleExpanded={toggleExpanded}
                  onRunAction={runAction}
                  onOpenCostBackfill={onOpenCostBackfill}
                  onOpenMatchEditor={onOpenMatchEditor}
                  onRemoveBundleComponent={onRemoveBundleComponent}
                  onRefresh={handleRefreshOrder}
                  onProductImageUpdated={handleProductImageUpdated}
                  onOpenItemPurchase={onOpenItemPurchase}
                  isProfitUpdating={profitUpdatingOrderIds.includes(order.id)}
                  readOnly={readOnly}
                  canExpandDetails={canExpandDetails}
                  canViewProductCosts={canViewProductCosts}
                />
              )}
            </OrderCardErrorBoundary>
          </div>
        );
      })}
    </div>
  );

  return (
    <OrderListContext.Provider value={orderListContext}>
    <div className="space-y-4">
      {/* 筛选栏 */}
      <section className="rounded-[28px] border border-black/8 bg-white/80 p-3 shadow-xs dark:border-white/10 dark:bg-white/[0.035] sm:px-4 sm:py-3.5">
        <div className="flex flex-col gap-3">

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            {/* 搜索框 */}
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-black/8 bg-white px-3.5 focus-within:border-foreground/30 dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:border-white/25 sm:px-4">
                <Search size={15} className="shrink-0 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索订单号、地址、商品名、SKU"
                  className="w-full bg-transparent text-xs font-medium outline-none sm:text-[13px]"
                />
              </label>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="清空所有筛选条件"
                  aria-label="清空所有筛选条件"
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                >
                  <X size={15} />
                </button>
              ) : null}
            </div>

            {/* 全部店铺、全部平台（移动端同行2列对称，桌面端单行紧凑排列） */}
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
              <CustomSelect
                value={shop}
                onChange={setShop}
                options={shopOptions}
                align="center"
                className="h-10 w-full sm:w-32 lg:w-[136px]"
                triggerClassName="h-full rounded-full border border-black/8 bg-white px-3 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
              />
              <CustomSelect
                value={platform}
                onChange={setPlatform}
                options={platformOptions}
                align="center"
                matchTriggerWidth
                className="h-10 w-full sm:w-[124px]"
                triggerClassName="h-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.07]">
            <span className="hidden shrink-0 font-mono text-xs font-semibold tabular-nums text-muted-foreground sm:inline">{filteredOrders.length} 张订单</span>
            <OrderWorkflowTips />
            <div className="hidden shrink-0 rounded-full border border-black/8 bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/[0.04] sm:inline-flex" role="group" aria-label="订单布局">
              <button
                type="button"
                onClick={() => changeLayoutMode("cards")}
                aria-pressed={layoutMode === "cards"}
                className={`inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors ${layoutMode === "cards" ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black" : "text-muted-foreground hover:text-foreground"}`}
              >
                <LayoutGrid size={13} />卡片
              </button>
              <button
                type="button"
                onClick={() => changeLayoutMode("list")}
                aria-pressed={layoutMode === "list"}
                className={`inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors ${layoutMode === "list" ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black" : "text-muted-foreground hover:text-foreground"}`}
              >
                <List size={13} />列表
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 订单列表 */}
      <main className="space-y-4 pb-8">
        <AnimatePresence mode="wait">
          {isLoading ? (
            <motion.div
              key="today-orders-skeleton"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <OrderListSkeleton count={4} cardMode={effectiveLayoutMode === "cards"} />
            </motion.div>
          ) : filteredOrders.length === 0 ? (
            <motion.div
              key="today-orders-empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="rounded-[28px] border border-black/8 bg-white/76 py-8 dark:border-white/10 dark:bg-white/4"
            >
              <EmptyState
                icon={<Package2 size={56} strokeWidth={1.5} className="text-muted-foreground/25" />}
                title="今天还没有订单推送"
                description="可以手动拉取。"
              />
            </motion.div>
          ) : (
            <motion.div
              key="today-orders-content"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="space-y-4"
            >
              <LayoutGroup id={orderGroupLayoutId}>
              <div role="tablist" aria-label="今日订单分组" className="inline-flex w-full sm:w-auto h-11 items-center gap-1 overflow-x-auto rounded-full border border-black/8 bg-white/76 p-1 dark:border-white/10 dark:bg-white/4 no-scrollbar">
                {orderGroups.map((group, index) => (
                  <button
                    key={group.key}
                    id={`today-group-tab-${group.key}`}
                    type="button"
                    role="tab"
                    aria-selected={activeOrderGroup === group.key}
                    aria-controls={`today-group-panel-${group.key}`}
                    tabIndex={activeOrderGroup === group.key ? 0 : -1}
                    onClick={() => setActiveOrderGroup(group.key)}
                    onKeyDown={(event) => {
                      let nextIndex = index;
                      if (event.key === "ArrowRight") nextIndex = (index + 1) % orderGroups.length;
                      else if (event.key === "ArrowLeft") nextIndex = (index - 1 + orderGroups.length) % orderGroups.length;
                      else if (event.key === "Home") nextIndex = 0;
                      else if (event.key === "End") nextIndex = orderGroups.length - 1;
                      else return;
                      event.preventDefault();
                      setActiveOrderGroup(orderGroups[nextIndex].key);
                      document.getElementById(`today-group-tab-${orderGroups[nextIndex].key}`)?.focus();
                    }}
                    className={`relative isolate inline-flex h-9 flex-1 sm:flex-none shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${activeOrderGroup === group.key ? "text-background" : "text-muted-foreground hover:bg-black/4 dark:hover:bg-white/5"}`}
                  >
                    {activeOrderGroup === group.key ? (
                      <motion.span
                        layoutId="order-group-pill"
                        layout="position"
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-foreground shadow-sm"
                        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }}
                      />
                    ) : null}
                    <span className="relative">{group.label}</span>
                    <span className="relative inline-flex items-center justify-center h-5 rounded-full bg-current/10 px-1.5 text-[11px] font-medium leading-none tabular-nums" title="当前筛选条件下的今日订单数">{group.orders.length}</span>
                  </button>
                ))}
              </div>
              </LayoutGroup>
              <div
                id={`today-group-panel-${activeGroup.key}`}
                role="tabpanel"
                aria-labelledby={`today-group-tab-${activeGroup.key}`}
                tabIndex={0}
                className="min-h-40"
                onTouchStart={(event) => {
                  const touch = event.touches[0];
                  orderGroupTouchRef.current = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
                }}
                onTouchCancel={() => { orderGroupTouchRef.current = null; }}
                onTouchEnd={(event) => {
                  const start = orderGroupTouchRef.current;
                  orderGroupTouchRef.current = null;
                  const touch = event.changedTouches[0];
                  if (!start || !touch) return;
                  const dx = touch.clientX - start.x;
                  const dy = touch.clientY - start.y;
                  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
                  const nextIndex = Math.max(0, Math.min(orderGroups.length - 1, activeGroupIndex + (dx < 0 ? 1 : -1)));
                  setActiveOrderGroup(orderGroups[nextIndex].key);
                  document.getElementById(`today-group-tab-${orderGroups[nextIndex].key}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
                }}
              >
                {activeGroup.orders.length > 0 ? renderOrderCollection(activeGroup.orders) : (
                  <div className="rounded-2xl border border-black/8 bg-white/76 px-5 py-10 text-center text-sm text-muted-foreground dark:border-white/10 dark:bg-white/4">
                    当前筛选条件下暂无{activeGroup.label}订单
                  </div>
                )}
              </div>

            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {effectiveLayoutMode === "cards" && detailOrder && typeof document !== "undefined" ? createPortal(
        <div
          className="fixed inset-0 z-[90000] flex items-center justify-center bg-black/55 p-3 sm:p-6 animate-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={`订单 #${detailOrder.dailyPlatformSequence || detailOrder.orderNo} 详情`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailOrderId(null);
          }}
        >
          <div className="flex max-h-[86dvh] w-full max-w-[1040px] flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
            <div className="flex shrink-0 items-center justify-between border-b border-black/[0.06] px-5 py-3.5 dark:border-white/[0.07] sm:px-6">
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-muted-foreground">订单详情</div>
                <div className="mt-0.5 truncate text-sm font-black text-foreground">#{detailOrder.dailyPlatformSequence || "-"} · {detailOrder.matchedShopName || detailOrder.rawShopName || detailOrder.shopId || "未匹配店铺"}</div>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrderId(null)}
                className="ml-3 inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
                aria-label="关闭订单详情"
              >
                <X size={16} />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
              <OrderCardErrorBoundary orderNo={detailOrder.orderNo || detailOrder.id}>
                <OrderCard
                  order={detailOrder}
                  expanded
                  actingId={actingId}
                  onToggleExpanded={() => setDetailOrderId(null)}
                  onRunAction={runAction}
                  onOpenCostBackfill={onOpenCostBackfill}
                  onOpenMatchEditor={onOpenMatchEditor}
                  onRemoveBundleComponent={onRemoveBundleComponent}
                  onRefresh={handleRefreshOrder}
                  onProductImageUpdated={handleProductImageUpdated}
                  onOpenItemPurchase={onOpenItemPurchase}
                  isProfitUpdating={profitUpdatingOrderIds.includes(detailOrder.id)}
                  readOnly={readOnly}
                  canExpandDetails={canExpandDetails}
                  canViewProductCosts={canViewProductCosts}
                />
              </OrderCardErrorBoundary>
            </div>
          </div>
        </div>,
        document.body
      ) : null}

      {showScrollTop ? (
        <button
          type="button"
          onClick={scrollToTop}
          className="fixed bottom-24 right-4 z-9999 flex h-10.5 w-10.5 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-foreground shadow-xl transition-colors hover:bg-zinc-50 dark:border-white/12 dark:bg-[#171d2b] dark:hover:bg-[#1f273a] sm:bottom-10 sm:right-10 sm:h-11 sm:w-11"
          aria-label="返回顶部"
          title="返回顶部"
        >
          <ArrowUp size={18} />
        </button>
      ) : null}
      {dispatchTarget ? (
        <DeliveryDispatchModal
          open
          orderId={dispatchTarget.id}
          orderNo={dispatchTarget.orderNo}
          onOpenChange={(open) => { if (!open) setDispatchTarget(null); }}
          onDispatched={(_order, result) => {
            const dispatchedCount = Math.max(1, Number(result?.dispatchedCount || 1));
            const failedCount = Math.max(0, Number(result?.failedCount || 0));
            showToast(
              failedCount > 0
                ? `已呼叫 ${dispatchedCount} 家配送，另有 ${failedCount} 家呼叫失败`
                : dispatchedCount > 1
                  ? `已同时呼叫 ${dispatchedCount} 家配送，正在等待骑手抢单`
                  : "配送单已发出，正在等待骑手接单",
              failedCount > 0 ? "warning" : "success",
            );
            void refreshSingleOrder(dispatchTarget.id);
          }}
        />
      ) : null}
      {extraExpensesTarget ? (
        <OrderExtraExpenseModal
          isOpen={Boolean(extraExpensesTarget)}
          onClose={() => setExtraExpensesTarget(null)}
          orderId={extraExpensesTarget.id}
          orderNo={extraExpensesTarget.orderNo}
          initialExpenses={extraExpensesTarget.extraExpenses || []}
          onSaved={() => {
            void refreshSingleOrder(extraExpensesTarget.id);
          }}
        />
      ) : null}
    </div>
    </OrderListContext.Provider>
  );
}
