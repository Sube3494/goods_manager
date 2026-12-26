"use client";
import { readQueuedSelfDelivery } from "@/lib/queuedSelfDeliveryRules";


import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, ChevronDown, Loader2, Package2, Search, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { AutoPickOrder, AutoPickOrderItem } from "@/lib/types";
import { updateOrderProductImage } from "@/lib/orderProductImage";
import { formatLocalDate } from "@/lib/dateUtils";
import { createOrderShortagePurchaseDraft, OrderPurchaseDraft, OrderShortageItem } from "@/lib/orderShortagePurchase";
import type { OpenOrderItemPurchase } from "./OrderCard";
import {
  AUTO_PICK_EXTRA_STATUS_FILTERS,
  getAutoPickStatusFilterLabel,
  isAutoPickOrderCancelledStatus,
  isAutoPickOrderCompletedStatus,
  isAutoPickOrderDeletedStatus,
} from "@/lib/autoPickOrderStatus";
import {
  OrderCard,
  OrderCardErrorBoundary,
  isBrushSyncEligibleOrder,
  getOrderActionErrorMessage,
  getFilterDateValue,
} from "./OrderCard";
import { motion, AnimatePresence } from "framer-motion";
import { DeliveryDispatchModal } from "@/components/Orders/DeliveryDispatchModal";
import { OrderListContext } from "@/components/Orders/OrderListContext";

function OrderListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid gap-4 animate-pulse">
      {Array.from({ length: count }).map((_, index) => (
        <div 
          key={index} 
          className="rounded-[28px] border border-black/8 bg-white/70 dark:border-white/10 dark:bg-white/4 p-5 sm:p-6 space-y-4 shadow-sm"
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

type OrderAction = "self-delivery" | "queue-self-delivery" | "dispatch-delivery" | "complete-delivery" | "pickup-complete" | "sync" | "outbound" | "sync-brush";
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

export interface AllOrdersViewProps {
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
  memberView?: "today" | "all";
  mode?: "all" | "appointments";
  customerHistoryOrderId?: string;
}

const ALL_ORDERS_BATCH_SIZE = 30;

export function AllOrdersView({
  refreshTrigger,
  targetRefreshOrder,
  onClearProfitUpdating,
  onOpenCostBackfill,
  onOpenMatchEditor,
  onRemoveBundleComponent,
  onDataLoad,
  localShops,
  userId,
  onOpenPurchaseDraft,
  onOpenItemPurchase,
  profitUpdatingOrderIds = [],
  shopFilterSignal,
  onShopChange,
  readOnly = false,
  canExpandDetails = true,
  canViewProductCosts = true,
  mode = "all",
  customerHistoryOrderId,
  memberView,
}: AllOrdersViewProps) {
  const orderListContext = useMemo(() => ({
    refreshTrigger, targetRefreshOrder, onClearProfitUpdating, onOpenCostBackfill,
    onOpenMatchEditor, onRemoveBundleComponent, onOpenPurchaseDraft, profitUpdatingOrderIds,
    localShops, userId, readOnly, canExpandDetails, canViewProductCosts, memberView,
  }), [refreshTrigger, targetRefreshOrder, onClearProfitUpdating, onOpenCostBackfill,
    onOpenMatchEditor, onRemoveBundleComponent, onOpenPurchaseDraft, profitUpdatingOrderIds,
    localShops, userId, readOnly, canExpandDetails, canViewProductCosts, memberView]);
  const { showToast } = useToast();
  const [orders, setOrders] = useState<AutoPickOrder[]>([]);
  const [meta, setMeta] = useState({
    total: 0,
    page: 1,
    pageSize: ALL_ORDERS_BATCH_SIZE,
    totalPages: 1,
  });
  const [summary, setSummary] = useState<{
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
  }>({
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
  });
  const [overview, setOverview] = useState<{
    totalCount: number;
    trueOrderCount: number;
    brushCount: number;
    cancelledCount: number;
    platformBreakdown?: {
      truePlatformCounts: Record<string, number>;
      brushPlatformCounts: Record<string, number>;
      cancelledPlatformCounts: Record<string, number>;
    };
  }>({
    totalCount: 0,
    trueOrderCount: 0,
    brushCount: 0,
    cancelledCount: 0,
    platformBreakdown: {
      truePlatformCounts: {},
      brushPlatformCounts: {},
      cancelledPlatformCounts: {},
    },
  });

  const [platforms, setPlatforms] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [matchedShopOptions, setMatchedShopOptions] = useState<Array<{ value: string; label: string }>>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // 筛选状态
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [platform, setPlatform] = useState("all");
  const [shop, setShop] = useState("all");
  const [orderType, setOrderType] = useState<"all" | "real" | "brush">("all");
  const [status, setStatus] = useState("all");

  useEffect(() => {
    onShopChange?.(shop);
  }, [shop, onShopChange]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const [actingId, setActingId] = useState("");
  const [dispatchTarget, setDispatchTarget] = useState<AutoPickOrder | null>(null);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const isFetchingRef = useRef(false);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const fetchSequenceRef = useRef(0);
  const loadMoreTriggerRef = useRef<HTMLDivElement | null>(null);

  // 搜索输入 300ms 防抖
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!shopFilterSignal?.value) return;
    setShop(shopFilterSignal.value);
    setCurrentPage(1);
  }, [shopFilterSignal?.nonce, shopFilterSignal?.value]);

  const todayDate = useMemo(() => formatLocalDate(new Date()), []);
  const hasMore = meta.page < meta.totalPages;

  // 获取全部订单列表
  const fetchOrders = useCallback(async (options?: { silent?: boolean; append?: boolean; targetPage?: number; force?: boolean; refreshMetrics?: boolean }) => {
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
    const append = Boolean(options?.append);
    if (append) {
      setIsLoadingMore(true);
    } else if (!silent) {
      setIsLoading(true);
    }

    try {
      const effectivePage = options?.targetPage || 1;
      const params = new URLSearchParams({
        page: String(effectivePage),
        pageSize: String(ALL_ORDERS_BATCH_SIZE),
      });

      if (debouncedQuery.trim()) params.set("query", debouncedQuery.trim());
      if (platform !== "all") params.set("platform", platform);
      if (orderType === "brush") {
        params.set("mainSystemSelfDelivery", "true");
      } else if (orderType === "real") {
        params.set("mainSystemSelfDelivery", "false");
      }
      if (status !== "all") {
        params.set("status", status);
      }
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (shop !== "all") params.set("shop", shop);
      if (userId) params.set("userId", userId);
      if (userId && memberView) params.set("memberView", memberView);
      if (customerHistoryOrderId) params.set("customerHistoryOrderId", customerHistoryOrderId);
      if (mode === "appointments") params.set("subscription", "pending");
      if (!silent || options?.refreshMetrics) {
        params.set("_metrics", "1");
      }
      if (silent && !options?.refreshMetrics) params.set("_lite", "1");

      const response = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store", signal: abortController.signal });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "加载订单失败");
      }

      if (fetchSequenceRef.current !== requestSequence) return;

      const nextItems = Array.isArray(data.items) ? data.items : [];
      setOrders((current) => {
        if (!append) {
          return nextItems;
        }
        const seen = new Set(current.map((item) => item.id));
        const merged = [...current];
        for (const item of nextItems) {
          if (!seen.has(item.id)) {
            merged.push(item);
          }
        }
        return merged;
      });

      setMeta(data.meta || { total: 0, page: 1, pageSize: ALL_ORDERS_BATCH_SIZE, totalPages: 1 });
      setCurrentPage(effectivePage);

      if (Array.isArray(data.filters?.platforms)) {
        setPlatforms(Array.from(new Set(data.filters.platforms.map(normalizeDisplayPlatform))));
      }
      if (Array.isArray(data.filters?.statuses)) setStatuses(data.filters.statuses);
      if (Array.isArray(data.filters?.shops)) {
        setMatchedShopOptions(
          data.filters.shops
            .map((item: { value?: unknown; label?: unknown }) => ({
              value: String(item.value || "").trim(),
              label: String(item.label || item.value || "").trim(),
            }))
            .filter((item: { value: string; label: string }) => item.value && item.label)
        );
      }

      if (data.summary) setSummary(data.summary);
      if (data.overview) setOverview(data.overview);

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
        setIsLoadingMore(false);
      }
    }
  }, [platform, debouncedQuery, startDate, endDate, orderType, status, shop, showToast, userId, mode, customerHistoryOrderId, memberView]);

  // 外部刷新信号监听
  useEffect(() => {
    void fetchOrders();
  }, [refreshTrigger, fetchOrders]);

  // 筛选项联动加载 (重置为第一页)
  useEffect(() => {
    setCurrentPage(1);
    void fetchOrders({ force: true });
  }, [platform, debouncedQuery, startDate, endDate, orderType, status, shop, fetchOrders]);

  // 日期范围自适应
  useEffect(() => {
    if (startDate && startDate > todayDate) {
      setStartDate(todayDate);
      return;
    }
    if (endDate && endDate > todayDate) {
      setEndDate(todayDate);
      return;
    }
    if (startDate && endDate && endDate < startDate) {
      setEndDate(startDate);
    }
  }, [endDate, startDate, todayDate]);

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

  // 滚动自动触底加载
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (!hasMore || isLoading || isLoadingMore) {
      return;
    }
    const target = loadMoreTriggerRef.current;
    if (!target) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting || isFetchingRef.current) {
          return;
        }
        void fetchOrders({ append: true, targetPage: currentPage + 1 });
      },
      {
        root: null,
        rootMargin: "240px 0px",
        threshold: 0.01,
      }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [currentPage, fetchOrders, hasMore, isLoading, isLoadingMore]);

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
      const detailParams = new URLSearchParams();
      if (userId) {
        detailParams.set("userId", userId);
        if (memberView) detailParams.set("memberView", memberView);
      }
      const query = detailParams.size ? `?${detailParams.toString()}` : "";
      const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}${query}`, { cache: "no-store" });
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
  }, [memberView, orders, patchOrder, showToast, userId]);

  const refreshSingleOrder = useCallback(async (orderId: string) => {
    try {
      const params = new URLSearchParams({
        ids: orderId,
        page: "1",
        pageSize: "1",
      });
      if (userId) params.set("userId", userId);
      if (userId && memberView) params.set("memberView", memberView);
      if (customerHistoryOrderId) params.set("customerHistoryOrderId", customerHistoryOrderId);
      const response = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      const refreshedOrder = Array.isArray(data?.items) ? data.items[0] : null;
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
      console.error("Failed to refresh single order in AllOrdersView:", error);
    } finally {
      onClearProfitUpdating?.(orderId);
    }

    // 后台静默刷新 summary 与 overview 指标，不替换 orders 列表 DOM
    try {
      const params = new URLSearchParams({
        page: "1",
        pageSize: "1",
        _metrics: "1",
      });
      if (debouncedQuery.trim()) params.set("query", debouncedQuery.trim());
      if (platform !== "all") params.set("platform", platform);
      if (status !== "all") params.set("status", status);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (shop !== "all") params.set("shop", shop);
      if (userId) params.set("userId", userId);
      if (userId && memberView) params.set("memberView", memberView);
      if (customerHistoryOrderId) params.set("customerHistoryOrderId", customerHistoryOrderId);
      if (mode === "appointments") params.set("subscription", "pending");

      const metricsRes = await fetch(`/api/orders?${params.toString()}`, { cache: "no-store" });
      const metricsData = await metricsRes.json().catch(() => ({}));
      if (metricsRes.ok) {
        if (metricsData.summary) setSummary(metricsData.summary);
        if (metricsData.overview) setOverview(metricsData.overview);
      }
    } catch {
      // 忽略指标静默更新失败
    }
  }, [debouncedQuery, endDate, mode, onClearProfitUpdating, patchOrder, platform, shop, startDate, status, userId, customerHistoryOrderId, memberView]);

  const lastHandledRefreshRef = useRef<number>(0);
  useEffect(() => {
    if (targetRefreshOrder && targetRefreshOrder.timestamp > lastHandledRefreshRef.current) {
      lastHandledRefreshRef.current = targetRefreshOrder.timestamp;
      void refreshSingleOrder(targetRefreshOrder.id);
    }
  }, [targetRefreshOrder, refreshSingleOrder]);

  useEffect(() => {
    if (userId || typeof EventSource === "undefined") return;

    const events = new EventSource("/api/orders/events");
    const changedOrders = new Set<string>();
    let refreshTimer: number | undefined;

    const refreshChangedOrders = () => {
      if (isFetchingRef.current) {
        refreshTimer = window.setTimeout(refreshChangedOrders, 350);
        return;
      }

      refreshTimer = undefined;
      if (currentPage === 1) {
        void fetchOrders({ silent: true });
      } else {
        for (const id of changedOrders) void refreshSingleOrder(id);
      }
      changedOrders.clear();
    };

    const handleOrderUpdate = (message: MessageEvent<string>) => {
      try {
        const event = JSON.parse(message.data);
        if (typeof event?.orderId !== "string" || typeof event.platform !== "string") return;
        if (!/京东|jingdong|jddj|daojia|^jd$/i.test(event.platform)) return;

        changedOrders.add(event.orderId);
        refreshTimer ??= window.setTimeout(refreshChangedOrders, 350);
      } catch {
        // 忽略无效的事件，不中断之后的更新。
      }
    };

    events.addEventListener("order-update", handleOrderUpdate);
    return () => {
      if (refreshTimer !== undefined) window.clearTimeout(refreshTimer);
      events.close();
    };
  }, [currentPage, fetchOrders, refreshSingleOrder, userId]);

  // 卡片操作与事件回调
  const toggleExpanded = useCallback((orderId: string) => {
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
  }, [canExpandDetails, ensureOrderDetail]);

  const handleRefreshOrder = useCallback(() => {
    void fetchOrders({ silent: true, force: true, refreshMetrics: true });
  }, [fetchOrders]);

  const handleProductImageUpdated = useCallback((shopProductId: string, image: string) => {
    setOrders((current) => updateOrderProductImage(current, shopProductId, image));
  }, []);

  const runAction = useCallback(async (orderId: string, action: OrderAction) => {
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
          await fetchOrders({ silent: true, force: true, refreshMetrics: true });
        }
      }
      if (mode === "appointments" && (action === "complete-delivery" || action === "pickup-complete")) {
        await fetchOrders({ silent: true, force: true, refreshMetrics: true });
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "操作失败", "error");
    } finally {
      setActingId("");
    }
  }, [fetchOrders, localShops, mode, onOpenMatchEditor, onOpenPurchaseDraft, orders, patchOrder, showToast]);

  // 数据统计与过滤处理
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

  const statusOptions = useMemo(() => {
    const baseStatusOptions = Array.from(
      new Map(
        statuses
          .map((item) => {
            const label = getAutoPickStatusFilterLabel(item);
            return [label, { value: label, label: label === "待处理" ? "处理中" : label }] as const;
          })
          .filter(([label]) => label !== "待处理" && label !== "处理中")
      ).values()
    );
    return [
      { value: "all", label: "全部状态" },
      ...AUTO_PICK_EXTRA_STATUS_FILTERS,
      ...baseStatusOptions,
    ];
  }, [statuses]);

  const orderTypeOptions = useMemo(() => ([
    { value: "all", label: "全部类型" },
    { value: "real", label: "真实订单" },
    { value: "brush", label: "刷单" },
  ]), []);

  useEffect(() => {
    if (status === "all") return;
    if (statusOptions.some((option) => option.value === status)) return;
    setStatus("all");
  }, [status, statusOptions]);

  // 筛选和统计都交给后端；前端只展示当前页。
  const filteredOrders = useMemo(() => {
    if (mode !== "appointments") return orders;
    return orders.filter((order) => (
      !isAutoPickOrderCompletedStatus(order.status)
      && !isAutoPickOrderCancelledStatus(order.status)
      && !isAutoPickOrderDeletedStatus(order.status)
    ));
  }, [mode, orders]);

  const appointmentGroups = useMemo(() => {
    if (mode !== "appointments") return [];
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowDate = formatLocalDate(tomorrow);
    const groups = [
      { key: "overdue", label: "已逾期", orders: [] as AutoPickOrder[] },
      { key: "today", label: "今日预约", orders: [] as AutoPickOrder[] },
      { key: "tomorrow", label: "明日预约", orders: [] as AutoPickOrder[] },
      { key: "later", label: "更晚预约", orders: [] as AutoPickOrder[] },
      { key: "unknown", label: "预约时间待同步", orders: [] as AutoPickOrder[] },
    ];

    for (const order of filteredOrders) {
      const appointmentDate = getFilterDateValue(
        order.deliveryDeadline || order.deliveryTimeRange,
        order.orderTime || order.createdAt,
      );
      const group = !appointmentDate
        ? groups[4]
        : appointmentDate < todayDate
          ? groups[0]
          : appointmentDate === todayDate
            ? groups[1]
            : appointmentDate === tomorrowDate
              ? groups[2]
              : groups[3];
      group.orders.push(order);
    }

    return groups.filter((group) => group.orders.length > 0);
  }, [filteredOrders, mode, todayDate]);

  const orderOverviewCounts = useMemo(() => {
    return {
      totalCount: meta.total,
      trueOrderCount: overview.trueOrderCount,
      brushCount: overview.brushCount,
      cancelledCount: overview.cancelledCount,
      platformBreakdown: overview.platformBreakdown || { truePlatformCounts: {}, brushPlatformCounts: {}, cancelledPlatformCounts: {} },
    };
  }, [overview, meta.total]);

  const displayedSummary = useMemo(() => {
    return summary;
  }, [summary]);

  const eligibleBrushSyncOrders = useMemo(() => {
    return filteredOrders.filter(isBrushSyncEligibleOrder);
  }, [filteredOrders]);

  const remainingOrderCount = Math.max(0, meta.total - filteredOrders.length);

  // 数据同步给父组件
  useEffect(() => {
    onDataLoad({
      summary: displayedSummary,
      overview: orderOverviewCounts,
      total: meta.total,
      eligibleBrushSyncOrders,
      isLoading,
      promotionDate: startDate || todayDate,
    });
  }, [displayedSummary, orderOverviewCounts, meta.total, eligibleBrushSyncOrders, isLoading, onDataLoad, startDate, todayDate]);

  const hasActiveFilters = Boolean(query.trim() || platform !== "all" || shop !== "all" || orderType !== "all" || status !== "all" || (mode === "all" && (startDate || endDate)));

  const resetFilters = () => {
    setQuery("");
    setPlatform("all");
    setShop("all");
    setOrderType("all");
    setStatus("all");
    setStartDate("");
    setEndDate("");
  };

  return (
    <OrderListContext.Provider value={orderListContext}>
    <div className="space-y-6">
      {/* 筛选栏 */}
      <section className="rounded-[28px] border border-black/8 bg-white/80 p-3 shadow-xs dark:border-white/10 dark:bg-white/[0.035] sm:px-4 sm:py-3.5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            {/* 第一组：搜索框 + 全部店铺（移动端同行，桌面端自适应） */}
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full border border-black/8 bg-white px-3.5 focus-within:border-foreground/30 dark:border-white/10 dark:bg-white/[0.04] dark:focus-within:border-white/25 sm:px-4">
                <Search size={15} className="shrink-0 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索订单号、地址、商品或尾号"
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
              <CustomSelect
                value={shop}
                onChange={setShop}
                options={shopOptions}
                align="center"
                className="h-10 w-28 shrink-0 sm:w-32 lg:w-[136px]"
                triggerClassName="h-full rounded-full border border-black/8 bg-white px-3 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
              />
            </div>

            {/* 第二组：平台、类型、状态、日期范围（移动端网格排列，中大屏自适应单行） */}
            <div className={mode === "appointments" ? "grid shrink-0 grid-cols-3 gap-1.5 sm:gap-2 lg:flex lg:items-center" : "grid shrink-0 grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-2"}>
              <CustomSelect
                value={platform}
                onChange={setPlatform}
                options={platformOptions}
                align="center"
                matchTriggerWidth
                className="h-9 sm:h-10 w-full lg:w-[116px]"
                triggerClassName="h-full rounded-full border border-black/8 bg-white px-2 sm:px-3.5 text-[11px] sm:text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
              />
              <CustomSelect
                value={orderType}
                onChange={(val) => setOrderType(val as "all" | "real" | "brush")}
                options={orderTypeOptions}
                align="center"
                matchTriggerWidth
                className="h-9 sm:h-10 w-full lg:w-[116px]"
                triggerClassName="h-full rounded-full border border-black/8 bg-white px-2 sm:px-3.5 text-[11px] sm:text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
              />
              <CustomSelect
                value={status}
                onChange={setStatus}
                options={statusOptions}
                align="center"
                matchTriggerWidth
                className="h-9 sm:h-10 w-full lg:w-[116px]"
                triggerClassName="h-full rounded-full border border-black/8 bg-white px-2 sm:px-3.5 text-[11px] sm:text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
              />
              {mode === "all" ? (
                <DateRangePicker
                  startDate={startDate}
                  endDate={endDate}
                  onChange={({ startDate: nextStart, endDate: nextEnd }) => {
                    setStartDate(nextStart);
                    setEndDate(nextEnd);
                    setCurrentPage(1);
                  }}
                  placeholder="选择日期范围"
                  maxDate={todayDate}
                  className="col-span-3 h-9 sm:h-10 w-full sm:w-auto"
                  triggerClassName="h-full rounded-full border border-black/8 bg-white px-3.5 text-[11px] sm:text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
                />
              ) : null}
            </div>
          </div>
        </div>
      </section>

      {/* 订单列表 */}
      <main className="space-y-4 pb-8">
        <AnimatePresence mode="wait">
          {isLoading ? (
            <motion.div
              key="all-orders-skeleton"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <OrderListSkeleton count={4} />
            </motion.div>
          ) : filteredOrders.length === 0 ? (
            <motion.div
              key="all-orders-empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="rounded-[28px] border border-black/8 bg-white/76 py-8 dark:border-white/10 dark:bg-white/4"
            >
              <EmptyState
                icon={<Package2 size={56} strokeWidth={1.5} className="text-muted-foreground/25" />}
                title={mode === "appointments" ? "当前没有待处理预约单" : "当前没有匹配订单"}
                description={mode === "appointments" ? "新的预约单会集中显示在这里。" : "可以换个筛选条件试试。"}
              />
            </motion.div>
          ) : (
            <motion.div
              key="all-orders-content"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="space-y-4"
            >
              <div className="grid gap-4">
                {(mode === "appointments" ? appointmentGroups : [{ key: "all", label: "", orders: filteredOrders }]).map((group) => (
                  <section key={group.key} className="grid gap-2.5">
                    {group.label ? (
                      <div className="flex items-center gap-2.5 px-0.5" role="heading" aria-level={2}>
                        <div className={group.key === "overdue"
                          ? "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-rose-500/15 bg-rose-500/8 px-2.5 text-xs font-semibold text-rose-600 dark:text-rose-300"
                          : "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-black/7 bg-black/3 px-2.5 text-xs font-semibold text-foreground/75 dark:border-white/8 dark:bg-white/5 dark:text-white/75"
                        }>
                          <span>{group.label}</span>
                          <span className={group.key === "overdue"
                            ? "flex min-w-4.5 items-center justify-center rounded-full bg-rose-500/12 px-1 text-[10px] tabular-nums text-rose-600 dark:text-rose-200"
                            : "flex min-w-4.5 items-center justify-center rounded-full bg-black/5 px-1 text-[10px] tabular-nums text-muted-foreground dark:bg-white/8"
                          }>
                            {group.orders.length}
                          </span>
                        </div>
                        <div className={group.key === "overdue" ? "h-px flex-1 bg-rose-500/12" : "h-px flex-1 bg-black/6 dark:bg-white/8"} />
                      </div>
                    ) : null}
                    <div className="grid gap-4">
                      {group.orders.map((order) => (
                        <OrderCardErrorBoundary key={order.id} orderNo={order.orderNo || order.id}>
                          {order.id === customerHistoryOrderId ? (
                            <div className="mb-2 text-xs font-semibold text-primary">当前查看的订单</div>
                          ) : null}
                          <OrderCard
                            order={order}
                            allowCustomerHistory={!customerHistoryOrderId}
                            expanded={expandedIds.includes(order.id)}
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
                        </OrderCardErrorBoundary>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {!isLoading && filteredOrders.length > 0 ? (
          <div className="flex justify-center pt-2">
            {meta.page < meta.totalPages ? (
              <div className="flex w-full flex-col items-center gap-2">
                <div ref={loadMoreTriggerRef} className="h-4 w-full" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => void fetchOrders({ append: true, targetPage: currentPage + 1 })}
                  disabled={isLoadingMore}
                  className="inline-flex items-center gap-2 rounded-full border border-black/8 bg-white/85 px-5 py-2.5 text-sm font-black text-foreground transition-all hover:bg-white disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/8"
                >
                  {isLoadingMore ? <Loader2 size={15} className="animate-spin" /> : <ChevronDown size={15} />}
                  {isLoadingMore ? "正在自动加载..." : `继续加载 ${remainingOrderCount} 单`}
                </button>
                <div className="text-xs text-muted-foreground">
                  滑动到底部会自动继续加载，按钮可手动补触发
                </div>
              </div>
            ) : (
              <div className="text-sm text-muted-foreground">{mode === "appointments" ? "预约单已全部加载" : "全部订单已加载完成"}</div>
            )}
          </div>
        ) : null}
      </main>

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
    </div>
    </OrderListContext.Provider>
  );
}
