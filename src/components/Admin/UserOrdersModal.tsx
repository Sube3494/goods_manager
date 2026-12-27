"use client";

import { useState, useEffect, useCallback, useId, useMemo, useRef } from "react";
import Image from "next/image";
import md5 from "blueimp-md5";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  X,
  ShoppingBag,
  RotateCcw,
  Maximize,
  Minimize,
  Shield,
  Store,
  TrendingUp,
  Calendar,
  Loader2,
  Layers,
  ArrowUpRight,
} from "lucide-react";
import { formatLocalDate } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";
import { BusinessOverviewPanel, BusinessTrendPanel, OrderScopeToggle } from "@/components/Dashboard/DataOverview";
import { PlatformProfitOverview } from "@/components/Dashboard/DashboardProfitPanels";
import { dashboardRangeDayCount } from "@/lib/dashboardDateRange";
import { simplifyShopName } from "@/lib/shopIdentity";
import { toCurrency, getPlatformBadgeMeta } from "@/app/orders/OrderCard";
import { TodayOrdersView } from "@/app/orders/TodayOrdersView";
import { AllOrdersView } from "@/app/orders/AllOrdersView";
import { PromotionCalendarModal } from "@/app/orders/PromotionCalendarModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { StatsData } from "@/lib/types";
import type { AutoPickOrder, Product } from "@/lib/types";
import type { ComponentProps } from "react";
import CostBackfillModal from "@/components/Orders/CostBackfillModal";
import { ProductSelectionModal } from "@/components/Purchases/ProductSelectionModal";
import { useToast } from "@/components/ui/Toast";

interface UserOrdersModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string | null;
  userName?: string | null;
  userEmail?: string | null;
  roleName?: string | null;
  canViewProductCosts?: boolean;
  canManageOrders?: boolean;
  canViewTodayOrders: boolean;
  canViewAllOrders: boolean;
  canViewProfitTrend: boolean;
}

const USER_ORDER_TABS = [
  { value: "today-orders", label: "今日看板", icon: ShoppingBag },
  { value: "all-orders", label: "全部订单", icon: Layers },
  { value: "profit-trend", label: "利润曲线", icon: TrendingUp },
] as const;

const SHOP_PROFIT_PLATFORMS = ["美团", "京东", "淘宝", "抖店", "线下交易"] as const;

const SHOP_PROFIT_PLATFORM_ICONS: Record<(typeof SHOP_PROFIT_PLATFORMS)[number], string> = {
  美团: "/platform/美团.svg",
  京东: "/platform/京东.svg",
  淘宝: "/platform/淘宝.svg",
  抖店: "/platform/doudian.svg",
  线下交易: "/platform/wechat.svg",
};

function UserProfitTrendView({
  userId,
  userName,
  localShops,
  refreshTrigger = 0,
}: {
  userId: string;
  userName?: string | null;
  localShops: Array<{ id: string; name: string; address: string }>;
  refreshTrigger?: number;
}) {
  const [defaultToday] = useState(() => formatLocalDate(new Date()));
  const [startDate, setStartDate] = useState(() => `${defaultToday.slice(0, 7)}-01`);
  const [endDate, setEndDate] = useState(defaultToday);
  const [selectedShopName, setSelectedShopName] = useState("");
  const [selectedPlatform, setSelectedPlatform] = useState("all");
  const [orderScope, setOrderScope] = useState<"all" | "true">("all");

  const [statsData, setStatsData] = useState<StatsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchStats = useCallback(async (signal: AbortSignal) => {
    if (!userId) return;
    setIsLoading(true);
    try {
      const query = new URLSearchParams();
      query.set("userId", userId);
      if (!startDate && !endDate) {
        query.set("range", "all");
      } else {
        if (startDate) query.set("startDate", startDate);
        if (endDate) query.set("endDate", endDate);
      }
      if (selectedShopName) query.set("shopName", selectedShopName);
      if (selectedPlatform !== "all") query.set("platform", selectedPlatform);

      query.set("memberView", "trend");
      const res = await fetch(`/api/stats?${query.toString()}`, { cache: "no-store", signal });
      if (res.ok) {
        const data = await res.json();
        if (!signal.aborted) setStatsData(data);
      }
    } catch (err) {
      if (!signal.aborted) console.error("Failed to load user profit trend:", err);
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }, [userId, startDate, endDate, selectedShopName, selectedPlatform]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchStats(controller.signal);
    return () => controller.abort();
  }, [refreshTrigger, fetchStats]);

  const businessTrend = selectedPlatform === "all"
    ? statsData?.businessTrend || []
    : statsData?.platformBusinessTrend?.[selectedPlatform] || [];
  const platformBrushByDate = useMemo(() => {
    const byDate = new Map<string, Record<string, number>>();
    for (const [platform, points] of Object.entries(statsData?.platformBusinessTrend || {})) {
      if (selectedPlatform !== "all" && platform !== selectedPlatform) continue;
      for (const { date, brushOrderCount } of points) {
        if (!date || !brushOrderCount) continue;
        const breakdown = byDate.get(date) || {};
        breakdown[platform] = (breakdown[platform] || 0) + brushOrderCount;
        byDate.set(date, breakdown);
      }
    }
    return byDate;
  }, [selectedPlatform, statsData?.platformBusinessTrend]);

  const platformOptions = [
    { value: "all", label: "全部平台" },
    { value: "美团", label: "美团" },
    { value: "京东", label: "京东" },
    { value: "淘宝", label: "淘宝" },
    { value: "抖店", label: "抖店" },
    { value: "线下交易", label: "线下交易" },
  ];

  const shopSelectOptions = useMemo(() => [
    { value: "", label: "全部店铺" },
    ...localShops.map((s) => ({ value: s.name, label: s.name })),
  ], [localShops]);

  const rangeDays = dashboardRangeDayCount(
    { rangePreset: !startDate && !endDate ? "all" : "custom", startDate, endDate },
    statsData?.rangeDays,
    isLoading,
  );

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* 顶部控制栏与筛选器：店铺、平台、以及与订单页面完全一致的 DateRangePicker 组件 */}
      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
        {/* 店铺与平台筛选 */}
        <div className="grid grid-cols-2 gap-1.5 sm:gap-2 sm:flex sm:items-center shrink-0 flex-1">
          <CustomSelect
            value={selectedShopName}
            onChange={setSelectedShopName}
            options={shopSelectOptions}
            className="h-8.5 sm:h-9 w-full sm:w-[130px]"
            triggerClassName="h-full rounded-full text-xs sm:text-sm border border-black/8 bg-white px-2 sm:px-3 text-center justify-center dark:border-white/10 dark:bg-white/5 font-medium whitespace-nowrap"
          />

          <CustomSelect
            value={selectedPlatform}
            onChange={setSelectedPlatform}
            options={platformOptions}
            className="h-8.5 sm:h-9 w-full sm:w-[110px]"
            triggerClassName="h-full rounded-full text-xs sm:text-sm border border-black/8 bg-white px-2 sm:px-3 text-center justify-center dark:border-white/10 dark:bg-white/5 font-medium whitespace-nowrap"
          />
        </div>

        {/* 统一日期范围选择组件：预设与日历选区一体化 */}
        <div className="w-full sm:w-auto shrink-0">
          <DateRangePicker
            startDate={startDate}
            endDate={endDate}
            onChange={({ startDate: nextStart, endDate: nextEnd }) => {
              setStartDate(nextStart);
              setEndDate(nextEnd);
            }}
            hasAllPreset={true}
            placeholder="选择日期范围"
            className="h-8.5 sm:h-9 w-full sm:w-auto"
            triggerClassName="h-full rounded-full text-xs sm:text-sm border border-black/8 bg-white px-2.5 sm:px-3 text-center justify-center dark:border-white/10 dark:bg-white/5 font-medium whitespace-nowrap shadow-none"
          />
          </div>
      </div>

      {isLoading && !statsData ? (
        <div className="flex flex-col items-center justify-center py-24 text-muted-foreground">
          <Loader2 className="h-8 w-8 animate-spin text-primary mb-3" />
          <p className="text-sm font-medium">正在计算 {userName || "成员"} 的麦芽田利润曲线...</p>
        </div>
      ) : (
        <>
          <BusinessOverviewPanel
            data={statsData}
            rangeDays={rangeDays}
            shopName={selectedShopName}
            platform={selectedPlatform === "all" ? null : selectedPlatform}
          />

          <PlatformProfitOverview data={statsData} />

          <BusinessTrendPanel
            trend={businessTrend}
            orderScope={orderScope}
            platformBrushByDate={platformBrushByDate}
            loading={isLoading}
            header={(
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
                <div className="min-w-0">
                  <h3 className="text-base font-black tracking-tight text-foreground sm:text-lg">盈亏与单量趋势</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground sm:mt-1 sm:text-sm">
                    {orderScope === "true" ? "每日净利润与真单量对比" : "每日净利润与订单量对比"}
                  </p>
                </div>
                <OrderScopeToggle value={orderScope} onChange={setOrderScope} />
              </div>
            )}
          />
        </>
      )}
    </div>
  );
}

export function UserOrdersModal({
  isOpen,
  onClose,
  userId,
  userName,
  userEmail,
  roleName,
  canViewProductCosts = false,
  canManageOrders = false,
  canViewTodayOrders,
  canViewAllOrders,
  canViewProfitTrend,
}: UserOrdersModalProps) {
  const { showToast } = useToast();
  const [failedAvatarSrc, setFailedAvatarSrc] = useState<string>();
  const normalizedEmail = userEmail?.trim().toLowerCase();
  const avatarSrc = normalizedEmail ? `https://cravatar.cn/avatar/${md5(normalizedEmail)}?d=404&s=88` : undefined;
  const [backfillTarget, setBackfillTarget] = useState<AutoPickOrder | null>(null);
  type OpenMatchEditor = ComponentProps<typeof TodayOrdersView>["onOpenMatchEditor"];
  const [matchTarget, setMatchTarget] = useState<Parameters<OpenMatchEditor> | null>(null);
  const [savingMatch, setSavingMatch] = useState(false);
  const openMatchEditor: OpenMatchEditor = (...args) => {
    if (canManageOrders) setMatchTarget(args);
  };
  const removeBundleComponent: NonNullable<ComponentProps<typeof TodayOrdersView>["onRemoveBundleComponent"]> = async (order, item, componentIndex, componentName, currentBundleItems) => {
    if (!canManageOrders) return;
    try {
      const response = await fetch(`/api/orders/${order.id}/items/${item.id}/match`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ removeComponentIndex: componentIndex,
          autoMatchedProduct: item.matchedProduct,
          currentBundleItems: item.matchedProduct?.bundleItems || currentBundleItems }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "移除配件失败");
      setRefreshTrigger((value) => value + 1);
      showToast(`已移除配件${componentName || ""}`, "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "移除配件失败", "error");
    }
  };
  const saveMatch = async (products: Product[], clear = false) => {
    if (!canManageOrders || !userId || !matchTarget || savingMatch) return;
    const [order, item, options] = matchTarget;
    setSavingMatch(true);
    try {
      const items = products.map((product) => ({
        id: product.shopProductId || product.id,
        quantity: Math.max(1, Number((product as Product & { matchQuantity?: number }).matchQuantity) || 1),
      }));
      const response = await fetch(`/api/orders/${order.id}/items/${item.id}/match`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(clear ? { clear: true } : {
          productId: items.map((entry) => entry.id).join("+"), items,
          shopId: matchShopId,
          componentIndex: options?.componentIndex,
          currentBundleItems: item.matchedProduct?.bundleItems || options?.currentBundleItems,
          isAddingComponent: options?.isAddingBundleItem,
          autoMatchedProduct: item.matchedProduct,
          orderOnlyReplacement: options?.orderOnlyReplacement,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "更新商品匹配失败");
      if (options?.autoOutbound && !clear) {
        const outbound = await fetch(`/api/orders/${order.id}/outbound`, { method: "POST" });
        const result = await outbound.json();
        if (!outbound.ok) throw new Error(result.error || "匹配已保存，但出库失败");
      }
      setMatchTarget(null);
      showToast(options?.orderOnlyReplacement
        ? (data.outboundUpdated ? "本单换货成功，已更正出库并重新计算成本" : "已保存本单换货")
        : "商品匹配已更新", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "更新失败", "error");
    } finally {
      setSavingMatch(false);
      setRefreshTrigger((value) => value + 1);
    }
  };
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [isSpinning, setIsSpinning] = useState(false);
  const [selectedTab, setSelectedTab] = useState<(typeof USER_ORDER_TABS)[number]["value"]>("today-orders");
  const availableTabs = useMemo(
    () => USER_ORDER_TABS.filter(({ value }) => (
      value === "today-orders" ? canViewTodayOrders : value === "all-orders" ? canViewAllOrders : canViewProfitTrend
    )),
    [canViewTodayOrders, canViewAllOrders, canViewProfitTrend],
  );
  const activeTab = availableTabs.find((tab) => tab.value === selectedTab)?.value ?? availableTabs[0]?.value;
  const memberView = activeTab === "profit-trend" ? "trend" : activeTab === "all-orders" ? "all" : "today";
  const activeTabPillId = useId();
  const reduceMotion = useReducedMotion();
  const [allOrdersMounted, setAllOrdersMounted] = useState(false);

  const todayDate = useMemo(() => formatLocalDate(new Date()), []);
  const [promotionAmount, setPromotionAmount] = useState(0);
  const [isPromotionModalOpen, setIsPromotionModalOpen] = useState(false);

  const fetchPromotionExpense = useCallback(async () => {
    if (!userId || !activeTab || memberView === "trend") return;
    try {
      const res = await fetch(`/api/promotion?date=${todayDate}&userId=${encodeURIComponent(userId)}&memberView=${memberView}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setPromotionAmount(Number(data.amount) || 0);
      }
    } catch (err) {
      console.warn("Failed to fetch user promotion expense:", err);
    }
  }, [userId, todayDate, activeTab, memberView]);

  useEffect(() => {
    if (isOpen && userId) {
      void fetchPromotionExpense();
    }
  }, [isOpen, userId, fetchPromotionExpense]);

  const handleHeaderRefresh = useCallback(() => {
    setRefreshTrigger((prev) => prev + 1);
    void fetchPromotionExpense();
    setIsSpinning(true);
    setTimeout(() => setIsSpinning(false), 700);
  }, [fetchPromotionExpense]);

  useEffect(() => {
    if (activeTab === "all-orders" && !allOrdersMounted) {
      setAllOrdersMounted(true);
    }
  }, [activeTab, allOrdersMounted]);

  // 顶部看板数据状态（直接由 TodayOrdersView / AllOrdersView 回调供给，与订单主页面完全对齐）
  const [todaySummary, setTodaySummary] = useState<{
    receivedAmount: number;
    platformCommission: number;
    validOrderCount: number;
    itemCount: number;
    totalDeliveryFee: number;
    realReceivedAmount?: number;
    brushReceivedAmount?: number;
    realPaidAmount?: number;
    brushPaidAmount?: number;
    platformReceived?: Record<string, { amount: number; count: number }>;
    platformDelivery?: Record<string, number>;
    pureProfit: number;
    platformProfit?: Record<string, { amount: number; count: number }>;
    shopProfit?: Record<string, {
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
      platformBrushCount?: Record<string, number>;
    }>;
  }>({
    receivedAmount: 0,
    platformCommission: 0,
    validOrderCount: 0,
    itemCount: 0,
    totalDeliveryFee: 0,
    pureProfit: 0,
  });

  const [todayOverview, setTodayOverview] = useState<{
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

  const [allSummary, setAllSummary] = useState<typeof todaySummary>({
    receivedAmount: 0,
    platformCommission: 0,
    validOrderCount: 0,
    itemCount: 0,
    totalDeliveryFee: 0,
    pureProfit: 0,
  });

  const [allOverview, setAllOverview] = useState<typeof todayOverview>({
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

  const activeSummary = activeTab === "all-orders" ? allSummary : todaySummary;
  const activeOverview = activeTab === "all-orders" ? allOverview : todayOverview;

  const [isIncomeDetailsOpen, setIsIncomeDetailsOpen] = useState(false);
  const incomeContainerRef = useRef<HTMLDivElement>(null);
  const incomeModalRef = useRef<HTMLDivElement>(null);
  const [isProfitDetailsOpen, setIsProfitDetailsOpen] = useState(false);
  const profitContainerRef = useRef<HTMLDivElement>(null);
  const profitModalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isIncomeDetailsOpen && !isProfitDetailsOpen) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (incomeContainerRef.current && incomeContainerRef.current.contains(target)) {
        return;
      }
      if (incomeModalRef.current && incomeModalRef.current.contains(target)) {
        return;
      }
      if (profitContainerRef.current && profitContainerRef.current.contains(target)) {
        return;
      }
      if (profitModalRef.current && profitModalRef.current.contains(target)) {
        return;
      }
      setIsIncomeDetailsOpen(false);
      setIsProfitDetailsOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [isIncomeDetailsOpen, isProfitDetailsOpen]);

  const shopReceivedEntries = useMemo(() => {
    return Object.entries(activeSummary.shopProfit || {})
      .map(([key, info]) => ({ key, ...info }))
      .filter((info) => (info.receivedAmount || 0) > 0 || (info.realReceivedAmount || 0) > 0 || (info.brushReceivedAmount || 0) > 0 || info.count > 0 || (info.realOrderCount || 0) > 0 || (info.brushOrderCount || 0) > 0 || info.amount !== 0)
      .sort((a, b) => {
        const aReceived = a.receivedAmount ?? a.amount ?? 0;
        const bReceived = b.receivedAmount ?? b.amount ?? 0;
        return bReceived - aReceived;
      });
  }, [activeSummary.shopProfit]);

  const shopProfitEntries = useMemo(() => {
    return Object.entries(activeSummary.shopProfit || {})
      .map(([key, info]) => ({ key, ...info }))
      .filter((info) => info.amount !== 0 || info.count > 0 || (info.realOrderCount || 0) > 0 || (info.brushOrderCount || 0) > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [activeSummary.shopProfit]);

  const platformProfitEntries = useMemo(() => {
    return Object.entries(activeSummary.platformProfit || {})
      .filter(([, info]) => info.amount !== 0 || info.count > 0)
      .sort(([, a], [, b]) => b.amount - a.amount);
  }, [activeSummary.platformProfit]);

  const [localShops, setLocalShops] = useState<Array<{ id: string; name: string; address: string }>>([]);
  const matchShopName = matchTarget?.[0].matchedShopName;
  const matchShopId = matchTarget?.[0].matchedShopId || localShops.find((shop) => shop.name === matchShopName)?.id;
  const isOrderOnlyReplacement = matchTarget?.[2]?.orderOnlyReplacement === true;
  const accessoryMain = matchTarget?.[2]?.isAddingBundleItem && matchTarget[1].matchedProduct?.orderOnlyReplacement
    ? matchTarget[1].matchedProduct
    : null;

  const handleTodayDataLoad = useCallback((data: {
    summary: typeof todaySummary;
    overview: typeof todayOverview;
  }) => {
    if (data.summary) setTodaySummary(data.summary);
    if (data.overview) setTodayOverview(data.overview);
  }, []);

  const handleAllDataLoad = useCallback((data: {
    summary: typeof todaySummary;
    overview: typeof todayOverview;
  }) => {
    if (data.summary) setAllSummary(data.summary);
    if (data.overview) setAllOverview(data.overview);
  }, []);

  useEffect(() => {
    if (!isOpen || !userId || !activeTab) return;
    const fetchShops = async () => {
      try {
        const res = await fetch(`/api/orders/integration/local-shops?userId=${encodeURIComponent(userId)}&memberView=${memberView}`);
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data?.shops)) {
          setLocalShops(data.shops);
        }
      } catch (err) {
        console.warn("Failed to load user shops:", err);
      }
    };
    void fetchShops();
  }, [isOpen, userId, activeTab, memberView]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && activeTab && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-85000 bg-black/65 backdrop-blur-sm"
            onClick={onClose}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8 }}
            transition={{ type: "spring", stiffness: 450, damping: 35 }}
            className={`fixed left-1/2 top-1/2 z-85001 -translate-x-1/2 -translate-y-1/2 bg-background border border-border/80 shadow-2xl overflow-hidden flex flex-col ${
              isFullscreen
                ? "w-screen h-dynamic-screen max-w-none max-h-none rounded-none border-none"
                : "w-full h-full sm:w-[calc(100%-40px)] max-w-6xl sm:h-[90vh] max-h-safe-modal rounded-none sm:rounded-3xl"
            }`}
          >
            {/* 顶部标题栏 */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between px-3.5 sm:px-7 py-2.5 sm:py-4 border-b border-border/60 shrink-0 bg-muted/25 gap-2.5 sm:gap-4">
              {/* 顶部第一行：用户信息与移动端操作按钮 */}
              <div className="flex items-center justify-between gap-3 min-w-0 w-full sm:w-auto">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <div className="relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary sm:size-11">
                    {activeTab === "profit-trend" ? (
                      <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5" />
                    ) : activeTab === "all-orders" ? (
                      <Layers className="h-4 w-4 sm:h-5 sm:w-5" />
                    ) : (
                      <ShoppingBag className="h-4 w-4 sm:h-5 sm:w-5" />
                    )}
                    {avatarSrc && failedAvatarSrc !== avatarSrc ? (
                      <Image
                        src={avatarSrc}
                        alt=""
                        fill
                        unoptimized
                        sizes="(min-width: 640px) 44px, 32px"
                        className="bg-muted object-cover"
                        onError={() => setFailedAvatarSrc(avatarSrc)}
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                      <h2 className="text-sm sm:text-lg font-bold text-foreground truncate">
                        {userName || "成员"}
                        <span className="hidden sm:inline">
                          {" "}的
                          {activeTab === "profit-trend"
                            ? "麦芽田利润走势"
                            : activeTab === "all-orders"
                            ? "全部订单看板"
                            : "今日订单看板"}
                        </span>
                      </h2>
                      {roleName && (
                        <span className="inline-flex items-center gap-0.5 sm:gap-1 rounded-full border border-primary/15 bg-primary/5 px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-bold text-primary shrink-0">
                          <Shield size={9} />
                          {roleName}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        麦芽田已接入
                      </span>
                    </div>
                    <p className="text-[10px] sm:text-xs text-muted-foreground font-mono mt-0.5 truncate">
                      {userEmail || userId}
                    </p>
                  </div>
                </div>

                {/* 移动端右侧快捷操作（刷新 + 关闭） */}
                <div className="flex items-center gap-1.5 sm:hidden shrink-0">
                  <button
                    onClick={handleHeaderRefresh}
                    className="h-8 w-8 rounded-full border border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors flex items-center justify-center active:scale-95"
                    title="刷新数据"
                  >
                    <RotateCcw size={14} className={cn(isSpinning && "animate-spin text-primary")} />
                  </button>
                  <button
                    onClick={onClose}
                    className="h-8 w-8 rounded-full bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center justify-center active:scale-95"
                    title="关闭"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* 核心 Tab 切换与桌面端操作按钮组 */}
              <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-between sm:justify-end">
                {/* 移动端等分可见标签，桌面端按内容排列 */}
                <div className="flex w-full sm:w-auto sm:items-center rounded-full border border-black/8 bg-black/3 p-1 dark:border-white/10 dark:bg-white/4 gap-1">
                  {availableTabs.map(({ value, label, icon: Icon }) => {
                    const active = activeTab === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setSelectedTab(value)}
                        aria-pressed={active}
                        className={cn(
                          "relative isolate flex flex-1 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-full px-2 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:flex-initial sm:gap-1.5 sm:px-3",
                          active ? "text-background dark:text-black" : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {active ? (
                          <motion.span
                            aria-hidden="true"
                            layoutId={reduceMotion ? undefined : activeTabPillId}
                            transition={{ layout: { type: "spring", stiffness: 500, damping: 40 } }}
                            className="pointer-events-none absolute inset-0 -z-10 rounded-full bg-foreground shadow-xs dark:bg-white"
                          />
                        ) : null}
                        <Icon size={13} className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* 桌面端独立操作按钮（刷新 + 全屏 + 关闭） */}
                <div className="hidden sm:flex items-center gap-2 shrink-0">
                  <button
                    onClick={handleHeaderRefresh}
                    className="h-8 w-8 sm:h-9 sm:w-9 rounded-full border border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors flex items-center justify-center active:scale-95"
                    title="刷新数据"
                  >
                    <RotateCcw size={14} className={cn(isSpinning && "animate-spin text-primary")} />
                  </button>

                  <button
                    onClick={() => setIsFullscreen((prev) => !prev)}
                    className="h-9 w-9 rounded-full border border-border/70 text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors flex items-center justify-center active:scale-95"
                    title={isFullscreen ? "退出全屏" : "全屏查看"}
                  >
                    {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
                  </button>

                  <button
                    onClick={onClose}
                    className="h-8 w-8 sm:h-9 sm:w-9 rounded-full bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors flex items-center justify-center active:scale-95"
                    title="关闭"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>
            </div>

            {/* 弹窗内容区 */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-3 sm:space-y-6 overscroll-contain">
              {activeTab === "profit-trend" ? (
                userId ? (
                  <UserProfitTrendView
                    key={userId}
                    userId={userId}
                    userName={userName}
                    localShops={localShops}
                    refreshTrigger={refreshTrigger}
                  />
                ) : (
                  <div className="py-20 text-center text-sm text-muted-foreground">
                    缺少有效的用户 ID
                  </div>
                )
              ) : (
                <>
                  {/* 今日/全部 指标看板：与订单页面顶部 1:1 完全对齐 */}
                  <div className="grid items-stretch gap-2.5 sm:gap-3 md:grid-cols-2 lg:grid-cols-4">
                    {/* 1. 总订单 / 商家实收 合并卡片 */}
                    <div className="min-w-0 rounded-[20px] border border-black/8 bg-white/76 px-4 py-3.5 shadow-xs dark:border-white/10 dark:bg-white/5 md:col-span-2 lg:col-span-2">
                      <div className="flex flex-col gap-2.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <div className="shrink-0">
                            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground whitespace-nowrap">总订单</div>
                            <div className="mt-2 text-2xl sm:text-[30px] font-black leading-none tracking-tight text-foreground">{activeOverview.totalCount}</div>
                          </div>
                          <div
                            ref={incomeContainerRef}
                            onClick={() => setIsIncomeDetailsOpen((prev) => !prev)}
                            className="relative group/income min-w-0 text-right cursor-pointer select-none"
                          >
                            <div className="flex items-center justify-end gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
                              <span className="leading-none">商家实收</span>
                              <span className="relative flex h-1.5 w-1.5 shrink-0 items-center justify-center -translate-y-[1px]">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60 duration-1000" />
                                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.7)] transition-transform duration-200 group-hover/income:scale-125" />
                              </span>
                            </div>
                            <div className="mt-2 text-2xl sm:text-[30px] font-black leading-none tracking-tight text-emerald-600 dark:text-emerald-400 decoration-dotted underline-offset-4 group-hover/income:underline">
                              {toCurrency(activeSummary.receivedAmount || 0)}
                            </div>

                            {/* 桌面端：收入明细气泡浮窗（仅 sm: 显示，支持悬停与点击） */}
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className={cn(
                                "hidden sm:block absolute right-0 top-full z-50 mt-2 w-[360px] transition-all duration-200 ease-out",
                                isIncomeDetailsOpen
                                  ? "pointer-events-auto opacity-100 translate-y-0 scale-100"
                                  : "pointer-events-none opacity-0 translate-y-1 scale-95 group-hover/income:pointer-events-auto group-hover/income:opacity-100 group-hover/income:translate-y-0 group-hover/income:scale-100"
                              )}
                            >
                              <div className="flex flex-col gap-2.5 rounded-2xl border border-black/8 bg-white/94 p-3 text-left shadow-[0_16px_40px_rgba(0,0,0,0.18)] backdrop-blur-xl dark:border-white/12 dark:bg-[#0b111e]/95 dark:shadow-[0_20px_48px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.06)]">
                                <div className="flex items-center justify-between border-b border-black/6 pb-2 text-xs text-muted-foreground dark:border-white/8">
                                  <span className="flex items-center gap-1.5 font-medium text-foreground dark:text-white">
                                    <Store size={14} className="text-emerald-500 shrink-0" />
                                    <span>各店铺实收明细</span>
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    共 {shopReceivedEntries.length} 店
                                  </span>
                                </div>

                                <div className="flex flex-col gap-1.5 max-h-[230px] overflow-y-auto pr-1">
                                  {shopReceivedEntries.length > 0 ? (
                                    shopReceivedEntries.map((shop, idx) => {
                                      const displayShopName = shop.name === "未匹配店铺" ? shop.name : simplifyShopName(shop.name) || shop.name;
                                      const shopReceived = shop.receivedAmount ?? shop.amount ?? 0;
                                      const totalShopOrders = (shop.realOrderCount || 0) + (shop.brushOrderCount || 0) || shop.count;
                                      const hasBrush = (shop.brushOrderCount || 0) > 0 || (shop.brushReceivedAmount || 0) > 0;

                                      return (
                                        <div
                                          key={shop.key || idx}
                                          className="flex items-center justify-between gap-3 rounded-xl bg-black/[0.025] border border-black/4 px-3 py-2 text-xs dark:bg-white/[0.035] dark:border-white/6 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                                        >
                                          <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500/70" />
                                              <span className="truncate text-sm font-semibold text-foreground dark:text-white" title={shop.name}>
                                                {displayShopName}
                                              </span>
                                            </div>
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5 pl-3">
                                              <span>{totalShopOrders}单</span>
                                              {hasBrush ? (
                                                <>
                                                  <span className="opacity-40">·</span>
                                                  <span className="text-sky-600 dark:text-sky-400 font-medium">真{shop.realOrderCount || 0}</span>
                                                  <span className="opacity-40">·</span>
                                                  <span className="text-rose-500 dark:text-rose-400 font-medium">刷{shop.brushOrderCount || 0}</span>
                                                </>
                                              ) : null}
                                            </div>
                                          </div>

                                          <div className="text-right shrink-0">
                                            <div className="text-sm font-semibold text-foreground dark:text-white tabular-nums">
                                              {toCurrency(shopReceived)}
                                            </div>
                                            {hasBrush ? (
                                              <div className="flex items-center justify-end gap-1.5 text-[11px] mt-0.5 tabular-nums">
                                                {(shop.brushReceivedAmount || 0) > 0 && (
                                                  <span className="text-rose-500 dark:text-rose-400 font-medium">
                                                    刷收 {toCurrency(shop.brushReceivedAmount || 0)}
                                                  </span>
                                                )}
                                                {(shop.brushPaidAmount || 0) > 0 && (
                                                  <span className="text-muted-foreground">
                                                    实付 {toCurrency(shop.brushPaidAmount || 0)}
                                                  </span>
                                                )}
                                              </div>
                                            ) : null}
                                          </div>
                                        </div>
                                      );
                                    })
                                  ) : (
                                    <div className="py-4 text-center text-xs text-muted-foreground/60">
                                      暂无分店铺实收数据
                                    </div>
                                  )}
                                </div>

                                <div className="border-t border-black/6 pt-2.5 dark:border-white/8 flex flex-col gap-2">
                                  <div className="flex items-baseline justify-between px-0.5">
                                    <span className="text-xs font-semibold text-foreground dark:text-white">实收总计</span>
                                    <span className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                      {toCurrency(activeSummary.receivedAmount || 0)}
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                                    <div className="flex flex-col justify-between rounded-xl bg-sky-500/8 border border-sky-500/12 px-3 py-2 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                                      <div className="flex items-center justify-between text-xs">
                                        <span className="font-medium">真单实收</span>
                                        <span className="font-bold tabular-nums">{toCurrency(activeSummary.realReceivedAmount || 0)}</span>
                                      </div>
                                      <div className="text-[11px] text-muted-foreground mt-0.5">
                                        {activeOverview.trueOrderCount} 笔真单
                                      </div>
                                    </div>

                                    <div className="flex flex-col justify-between rounded-xl bg-rose-500/8 border border-rose-500/12 px-3 py-2 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                                      <div className="flex items-center justify-between text-xs">
                                        <span className="font-medium">刷单实收</span>
                                        <span className="font-bold tabular-nums">{toCurrency(activeSummary.brushReceivedAmount || 0)}</span>
                                      </div>
                                      <div className="flex items-center justify-between text-[11px] text-rose-600/80 dark:text-rose-300/80 mt-0.5 font-medium">
                                        <span>实付支出</span>
                                        <span className="tabular-nums">{toCurrency(activeSummary.brushPaidAmount || 0)}</span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* 移动端：真正的全屏居中弹窗（Portal 挂载，带遮罩与右上角关闭按钮） */}
                            {typeof document !== "undefined" && isIncomeDetailsOpen && createPortal(
                              <div
                                className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 sm:hidden animate-in fade-in duration-200"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsIncomeDetailsOpen(false);
                                }}
                              >
                                <div
                                  ref={incomeModalRef}
                                  onClick={(e) => e.stopPropagation()}
                                  className="relative flex w-full max-w-[340px] max-h-[85vh] flex-col rounded-3xl border border-black/10 bg-white text-left shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#0c1220] animate-in zoom-in-95 duration-200 overflow-hidden"
                                >
                                  <div className="flex items-center justify-between border-b border-black/6 px-4 py-3 dark:border-white/8">
                                    <div className="flex items-center gap-2 font-semibold text-foreground dark:text-white">
                                      <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
                                        <Store size={15} />
                                      </div>
                                      <span className="text-sm font-bold">各店铺实收明细</span>
                                      <span className="rounded-full bg-black/5 px-2 py-0.5 text-[11px] font-medium text-muted-foreground dark:bg-white/10 dark:text-white/70">
                                        共 {shopReceivedEntries.length} 店
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setIsIncomeDetailsOpen(false);
                                      }}
                                      className="flex h-7 w-7 items-center justify-center rounded-full bg-black/5 text-muted-foreground transition-all hover:bg-black/10 hover:text-foreground active:scale-95 dark:bg-white/10 dark:text-white/80 dark:hover:bg-white/20 dark:hover:text-white"
                                      aria-label="关闭"
                                    >
                                      <X size={15} />
                                    </button>
                                  </div>

                                  <div className="flex-1 flex flex-col gap-1.5 p-3.5 max-h-[42vh] overflow-y-auto">
                                    {shopReceivedEntries.length > 0 ? (
                                      shopReceivedEntries.map((shop, idx) => {
                                        const displayShopName = shop.name === "未匹配店铺" ? shop.name : simplifyShopName(shop.name) || shop.name;
                                        const shopReceived = shop.receivedAmount ?? shop.amount ?? 0;
                                        const totalShopOrders = (shop.realOrderCount || 0) + (shop.brushOrderCount || 0) || shop.count;
                                        const hasBrush = (shop.brushOrderCount || 0) > 0 || (shop.brushReceivedAmount || 0) > 0;

                                        return (
                                          <div
                                            key={shop.key || idx}
                                            className="flex items-center justify-between gap-3 rounded-2xl bg-black/[0.025] border border-black/4 px-3 py-2 text-xs dark:bg-white/[0.035] dark:border-white/6"
                                          >
                                            <div className="min-w-0 flex-1">
                                              <div className="flex items-center gap-1.5">
                                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500/70" />
                                                <span className="truncate text-sm font-semibold text-foreground dark:text-white" title={shop.name}>
                                                  {displayShopName}
                                                </span>
                                              </div>
                                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5 pl-3">
                                                <span>{totalShopOrders}单</span>
                                                {hasBrush ? (
                                                  <>
                                                    <span className="opacity-40">·</span>
                                                    <span className="text-sky-600 dark:text-sky-400 font-medium">真{shop.realOrderCount || 0}</span>
                                                    <span className="opacity-40">·</span>
                                                    <span className="text-rose-500 dark:text-rose-400 font-medium">刷{shop.brushOrderCount || 0}</span>
                                                  </>
                                                ) : null}
                                              </div>
                                            </div>

                                            <div className="text-right shrink-0">
                                              <div className="text-sm font-semibold text-foreground dark:text-white tabular-nums">
                                                {toCurrency(shopReceived)}
                                              </div>
                                              {hasBrush ? (
                                                <div className="flex items-center justify-end gap-1.5 text-[11px] mt-0.5 tabular-nums">
                                                  {(shop.brushReceivedAmount || 0) > 0 && (
                                                    <span className="text-rose-500 dark:text-rose-400 font-medium">
                                                      刷收 {toCurrency(shop.brushReceivedAmount || 0)}
                                                    </span>
                                                  )}
                                                  {(shop.brushPaidAmount || 0) > 0 && (
                                                    <span className="text-muted-foreground">
                                                      实付 {toCurrency(shop.brushPaidAmount || 0)}
                                                    </span>
                                                  )}
                                                </div>
                                              ) : null}
                                            </div>
                                          </div>
                                        );
                                      })
                                    ) : (
                                      <div className="py-6 text-center text-xs text-muted-foreground/60">
                                        暂无分店铺实收数据
                                      </div>
                                    )}
                                  </div>

                                  <div className="border-t border-black/6 bg-black/[0.015] p-3.5 dark:border-white/8 dark:bg-white/[0.02] flex flex-col gap-2.5">
                                    <div className="flex items-baseline justify-between px-0.5">
                                      <span className="text-xs font-semibold text-foreground dark:text-white">实收总计</span>
                                      <span className="text-base font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                        {toCurrency(activeSummary.receivedAmount || 0)}
                                      </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                                      <div className="flex flex-col justify-between rounded-xl bg-sky-500/8 border border-sky-500/12 px-3 py-2 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                                        <div className="flex items-center justify-between text-xs">
                                          <span className="font-medium">真单实收</span>
                                          <span className="font-bold tabular-nums">{toCurrency(activeSummary.realReceivedAmount || 0)}</span>
                                        </div>
                                        <div className="text-[11px] text-muted-foreground mt-0.5">
                                          {activeOverview.trueOrderCount} 笔真单
                                        </div>
                                      </div>

                                      <div className="flex flex-col justify-between rounded-xl bg-rose-500/8 border border-rose-500/12 px-3 py-2 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                                        <div className="flex items-center justify-between text-xs">
                                          <span className="font-medium">刷单实收</span>
                                          <span className="font-bold tabular-nums">{toCurrency(activeSummary.brushReceivedAmount || 0)}</span>
                                        </div>
                                        <div className="flex items-center justify-between text-[11px] text-rose-600/80 dark:text-rose-300/80 mt-0.5 font-medium">
                                          <span>实付支出</span>
                                          <span className="tabular-nums">{toCurrency(activeSummary.brushPaidAmount || 0)}</span>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>,
                              document.body
                            )}
                          </div>
                        </div>

                        {/* 看板网格（移动端自适应为流式横条卡片，零截断无空白，0单项自动隐藏；桌面端保持三竖列大看板） */}
                        <div className="flex flex-col sm:grid sm:grid-cols-3 gap-2 sm:gap-4 mt-1 border-t border-black/4 pt-3 dark:border-white/5 text-[10px]">
                          {/* 第一列：真单 */}
                          <div className={cn(
                            "flex flex-col gap-2 min-w-0 rounded-2xl bg-sky-500/5 border border-sky-500/12 p-2.5 sm:p-3 dark:bg-sky-500/8 dark:border-sky-500/15",
                            activeOverview.trueOrderCount === 0 && (activeOverview.brushCount > 0 || activeOverview.cancelledCount > 0) && "hidden sm:flex"
                          )}>
                            {/* 移动端横向流式布局（< sm） */}
                            <div className="flex flex-col gap-1.5 sm:hidden">
                              <div className="flex items-baseline justify-between border-b border-sky-500/15 pb-1 px-0.5 text-sky-600 dark:text-sky-300 font-bold text-xs">
                                <span className="tracking-wide">真单</span>
                                <span className="text-xs font-black text-foreground dark:text-white tabular-nums">{activeOverview.trueOrderCount}单</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {activeOverview.platformBreakdown?.truePlatformCounts && Object.keys(activeOverview.platformBreakdown.truePlatformCounts).length > 0 ? (
                                  Object.entries(activeOverview.platformBreakdown.truePlatformCounts)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([platform, count]) => {
                                      const meta = getPlatformBadgeMeta(platform);
                                      return (
                                        <div key={platform} className="inline-flex items-center gap-1 rounded-lg bg-black/[0.03] dark:bg-white/[0.05] border border-black/4 dark:border-white/6 px-2 py-0.5 text-[11px] text-foreground/90 dark:text-white/90">
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 object-contain shrink-0" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                          <span className="font-medium">{platform}</span>
                                          <span className="font-bold text-foreground dark:text-white tabular-nums">{count}单</span>
                                        </div>
                                      );
                                    })
                                ) : (
                                  <span className="text-muted-foreground/40 text-[11px] py-0.5">-</span>
                                )}
                              </div>
                            </div>

                            {/* 桌面端垂直布局（sm: 及以上） */}
                            <div className="hidden sm:flex sm:flex-col sm:gap-2">
                              <div className="flex items-baseline justify-between border-b border-sky-500/15 pb-1.5 px-0.5 text-sky-600 dark:text-sky-300 font-bold text-[11px]">
                                <span className="truncate tracking-wide">真单</span>
                                <span className="text-[13px] font-black text-foreground dark:text-white shrink-0">{activeOverview.trueOrderCount}单</span>
                              </div>
                              <div className="flex flex-col gap-1.5 px-0.5 mt-0.5">
                                {activeOverview.platformBreakdown?.truePlatformCounts && Object.keys(activeOverview.platformBreakdown.truePlatformCounts).length > 0 ? (
                                  Object.entries(activeOverview.platformBreakdown.truePlatformCounts)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([platform, count]) => {
                                    const meta = getPlatformBadgeMeta(platform);
                                    return (
                                      <div key={platform} className="flex items-center justify-between text-foreground/90 dark:text-white/90 text-[10px]">
                                        <span className="flex items-center gap-1 min-w-0">
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 object-contain shrink-0" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                          <span className="truncate font-medium">{platform}</span>
                                        </span>
                                        <span className="shrink-0 font-semibold">{count}单</span>
                                      </div>
                                    );
                                  })
                                ) : (
                                  <div className="text-muted-foreground/40 text-center py-1 text-[9px]">-</div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 第二列：刷单 */}
                          <div className={cn(
                            "flex flex-col gap-2 min-w-0 rounded-2xl bg-rose-500/5 border border-rose-500/12 p-2.5 sm:p-3 dark:bg-rose-500/8 dark:border-rose-500/15",
                            activeOverview.brushCount === 0 && "hidden sm:flex"
                          )}>
                            {/* 移动端横向流式布局（< sm） */}
                            <div className="flex flex-col gap-1.5 sm:hidden">
                              <div className="flex items-baseline justify-between border-b border-rose-500/15 pb-1 px-0.5 text-rose-600 dark:text-rose-300 font-bold text-xs">
                                <span className="tracking-wide">刷单</span>
                                <span className="text-xs font-black text-foreground dark:text-white tabular-nums">{activeOverview.brushCount}单</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {activeOverview.platformBreakdown?.brushPlatformCounts && Object.keys(activeOverview.platformBreakdown.brushPlatformCounts).length > 0 ? (
                                  Object.entries(activeOverview.platformBreakdown.brushPlatformCounts)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([platform, count]) => {
                                      const meta = getPlatformBadgeMeta(platform);
                                      return (
                                        <div key={platform} className="inline-flex items-center gap-1 rounded-lg bg-black/[0.03] dark:bg-white/[0.05] border border-black/4 dark:border-white/6 px-2 py-0.5 text-[11px] text-foreground/90 dark:text-white/90">
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 object-contain shrink-0" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                          <span className="font-medium">{platform}</span>
                                          <span className="font-bold text-foreground dark:text-white tabular-nums">{count}单</span>
                                        </div>
                                      );
                                    })
                                ) : (
                                  <span className="text-muted-foreground/40 text-[11px] py-0.5">-</span>
                                )}
                              </div>
                            </div>

                            {/* 桌面端垂直布局（sm: 及以上） */}
                            <div className="hidden sm:flex sm:flex-col sm:gap-2">
                              <div className="flex items-baseline justify-between border-b border-rose-500/15 pb-1.5 px-0.5 text-rose-600 dark:text-rose-300 font-bold text-[11px]">
                                <span className="truncate tracking-wide">刷单</span>
                                <span className="text-[13px] font-black text-foreground dark:text-white shrink-0">{activeOverview.brushCount}单</span>
                              </div>
                              <div className="flex flex-col gap-1.5 px-0.5 mt-0.5">
                                {activeOverview.platformBreakdown?.brushPlatformCounts && Object.keys(activeOverview.platformBreakdown.brushPlatformCounts).length > 0 ? (
                                  Object.entries(activeOverview.platformBreakdown.brushPlatformCounts)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([platform, count]) => {
                                    const meta = getPlatformBadgeMeta(platform);
                                    return (
                                      <div key={platform} className="flex items-center justify-between text-foreground/90 dark:text-white/90 text-[10px]">
                                        <span className="flex items-center gap-1 min-w-0">
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 object-contain shrink-0" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                          <span className="truncate font-medium">{platform}</span>
                                        </span>
                                        <span className="shrink-0 font-semibold">{count}单</span>
                                      </div>
                                    );
                                  })
                                ) : (
                                  <div className="text-muted-foreground/40 text-center py-1 text-[9px]">-</div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 第三列：取消 */}
                          <div className={cn(
                            "flex flex-col gap-2 min-w-0 rounded-2xl bg-amber-500/5 border border-amber-500/12 p-2.5 sm:p-3 dark:bg-amber-500/8 dark:border-amber-500/15",
                            activeOverview.cancelledCount === 0 && "hidden sm:flex"
                          )}>
                            {/* 移动端横向流式布局（< sm） */}
                            <div className="flex flex-col gap-1.5 sm:hidden">
                              <div className="flex items-baseline justify-between border-b border-amber-500/15 pb-1 px-0.5 text-amber-600 dark:text-amber-300 font-bold text-xs">
                                <span className="tracking-wide">取消</span>
                                <span className="text-xs font-black text-foreground dark:text-white tabular-nums">{activeOverview.cancelledCount}单</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {activeOverview.platformBreakdown?.cancelledPlatformCounts && Object.keys(activeOverview.platformBreakdown.cancelledPlatformCounts).length > 0 ? (
                                  Object.entries(activeOverview.platformBreakdown.cancelledPlatformCounts)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([platform, count]) => {
                                      const meta = getPlatformBadgeMeta(platform);
                                      return (
                                        <div key={platform} className="inline-flex items-center gap-1 rounded-lg bg-black/[0.03] dark:bg-white/[0.05] border border-black/4 dark:border-white/6 px-2 py-0.5 text-[11px] text-foreground/90 dark:text-white/90">
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 object-contain shrink-0" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                          <span className="font-medium">{platform}</span>
                                          <span className="font-bold text-foreground dark:text-white tabular-nums">{count}单</span>
                                        </div>
                                      );
                                    })
                                ) : (
                                  <span className="text-muted-foreground/40 text-[11px] py-0.5">-</span>
                                )}
                              </div>
                            </div>

                            {/* 桌面端垂直布局（sm: 及以上） */}
                            <div className="hidden sm:flex sm:flex-col sm:gap-2">
                              <div className="flex items-baseline justify-between border-b border-amber-500/15 pb-1.5 px-0.5 text-amber-600 dark:text-amber-300 font-bold text-[11px]">
                                <span className="truncate tracking-wide">取消</span>
                                <span className="text-[13px] font-black text-foreground dark:text-white shrink-0">{activeOverview.cancelledCount}单</span>
                              </div>
                              <div className="flex flex-col gap-1.5 px-0.5 mt-0.5">
                                {activeOverview.platformBreakdown?.cancelledPlatformCounts && Object.keys(activeOverview.platformBreakdown.cancelledPlatformCounts).length > 0 ? (
                                  Object.entries(activeOverview.platformBreakdown.cancelledPlatformCounts)
                                    .sort((a, b) => b[1] - a[1])
                                    .map(([platform, count]) => {
                                    const meta = getPlatformBadgeMeta(platform);
                                    return (
                                      <div key={platform} className="flex items-center justify-between text-foreground/90 dark:text-white/90 text-[10px]">
                                        <span className="flex items-center gap-1 min-w-0">
                                          {/* eslint-disable-next-line @next/next/no-img-element */}
                                          <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 object-contain shrink-0" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                          <span className="truncate font-medium">{platform}</span>
                                        </span>
                                        <span className="shrink-0 font-semibold">{count}单</span>
                                      </div>
                                    );
                                  })
                                ) : (
                                  <div className="text-muted-foreground/40 text-center py-1 text-[9px]">-</div>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 2. 平台纯利润分布卡片（对齐 orders/page.tsx 新UI） */}
                    <div
                      role="button"
                      tabIndex={0}
                      ref={profitContainerRef}
                      onClick={() => setIsProfitDetailsOpen(true)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setIsProfitDetailsOpen(true);
                        }
                      }}
                      title="查看店铺利润明细"
                      className="group flex h-full min-w-0 cursor-pointer flex-col justify-start gap-2 rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white/80 px-4 py-3.5 text-left shadow-xs transition-colors hover:border-black/18 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-white/10 dark:bg-white/[0.035] dark:hover:border-white/20 sm:gap-3 sm:px-5 sm:py-4.5"
                    >
                      <div className="flex w-full flex-col">
                        <div className="flex h-5 items-center justify-between gap-2">
                          <span className="text-[11px] font-bold leading-none text-muted-foreground">纯利润</span>
                          <span className="inline-flex h-5 items-center gap-1 rounded-full bg-emerald-500/10 px-2 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                            <Store size={10.5} />
                            <span>分店</span>
                          </span>
                        </div>
                        <div className={cn(
                          "mt-2 font-mono text-[26px] font-black leading-none tracking-[-0.03em] tabular-nums sm:text-[30px]",
                          activeSummary.pureProfit < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                        )}>
                          {toCurrency(activeSummary.pureProfit || 0)}
                        </div>
                        <div className="mt-1.5 text-[11.5px] text-muted-foreground">
                          {activeTab === "all-orders" ? "点击查看当前筛选各店利润" : "点击查看今日各店利润明细"}
                        </div>
                      </div>
                      {activeSummary.platformProfit && Object.entries(activeSummary.platformProfit).some(([, info]) => info.amount !== 0) ? (
                        <div className="flex w-full flex-col gap-0.5 sm:gap-1 border-t border-black/[0.06] pt-2 dark:border-white/[0.07] sm:pt-2.5">
                          {Object.entries(activeSummary.platformProfit)
                            .sort((a, b) => b[1].amount - a[1].amount)
                            .map(([platform, info]) => {
                            if (info.amount === 0) return null;
                            const meta = getPlatformBadgeMeta(platform);
                            return (
                              <div key={platform} className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 sm:py-1 text-[11px] sm:text-[11.5px] text-foreground/85 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                  <span className="truncate font-medium">{platform}</span>
                                </span>
                                <span className={cn(
                                  "shrink-0 font-mono font-bold tabular-nums",
                                  info.amount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                                )}>
                                  {toCurrency(info.amount)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                      {typeof document !== "undefined" && isProfitDetailsOpen && createPortal(
                        <div
                          className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/55 p-2 sm:p-4 animate-modal-overlay"
                          onMouseDown={(event) => {
                            event.stopPropagation();
                            setIsProfitDetailsOpen(false);
                          }}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <div
                            ref={profitModalRef}
                            role="dialog"
                            aria-modal="true"
                            aria-label="店铺利润"
                            onMouseDown={(event) => event.stopPropagation()}
                            onClick={(event) => event.stopPropagation()}
                            className="flex max-h-[92dvh] w-full max-w-[1320px] flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white text-foreground shadow-2xl dark:border-white/12 dark:bg-[#111622] sm:max-h-[88dvh] animate-modal-content"
                          >
                            <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                                  <Store size={17} />
                                </span>
                                <div className="min-w-0">
                                  <h2 className="truncate text-base font-black tracking-tight sm:text-lg">店铺利润</h2>
                                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                    {activeTab === "today-orders" ? "今日订单纯利润按店铺汇总" : "当前筛选订单纯利润按店铺汇总"}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onMouseDown={(event) => event.stopPropagation()}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setIsProfitDetailsOpen(false);
                                }}
                                className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
                                aria-label="关闭"
                              >
                                <X size={16} />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-2 border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.07] sm:grid-cols-4 sm:gap-2.5 sm:px-6">
                              {[
                                {
                                  label: "总纯利润",
                                  value: toCurrency(activeSummary.pureProfit),
                                  sub: (() => {
                                    const realReceived = shopProfitEntries.reduce((sum, s) => sum + (s.realReceivedAmount || 0), 0) || activeSummary.receivedAmount;
                                    return activeSummary.validOrderCount > 0
                                      ? `均 ${toCurrency(activeSummary.pureProfit / activeSummary.validOrderCount)}${realReceived > 0 ? ` · ${((activeSummary.pureProfit / realReceived) * 100).toFixed(1)}%` : ""}`
                                      : "";
                                  })(),
                                  tone: activeSummary.pureProfit < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400",
                                  highlight: activeSummary.pureProfit < 0
                                    ? "border-rose-500/20 bg-rose-500/[0.06]"
                                    : "border-emerald-500/20 bg-emerald-500/[0.06]",
                                },
                                {
                                  label: "店铺",
                                  value: `${shopProfitEntries.length} 家`,
                                  sub: activeSummary.receivedAmount > 0 ? `实收 ${toCurrency(activeSummary.receivedAmount)}` : "",
                                  tone: "text-foreground",
                                  highlight: "",
                                },
                                {
                                  label: "订单（真单 + 刷单）",
                                  value: `${activeSummary.validOrderCount} 单`,
                                  isOrderCard: true,
                                  brushTotal: shopProfitEntries.reduce((sum, s) => sum + (s.brushOrderCount || 0), 0),
                                  sub: "",
                                  tone: "text-emerald-600 dark:text-emerald-400",
                                  highlight: "",
                                },
                                {
                                  label: "配送费",
                                  value: toCurrency(activeSummary.totalDeliveryFee),
                                  sub: activeSummary.validOrderCount > 0
                                    ? `单均 ${toCurrency(activeSummary.totalDeliveryFee / activeSummary.validOrderCount)}`
                                    : "",
                                  tone: "text-foreground",
                                  highlight: "",
                                },
                              ].map((item) => (
                                <div
                                  key={item.label}
                                  className={cn(
                                    "rounded-2xl border px-3.5 py-2.5",
                                    item.highlight || "border-black/[0.06] bg-black/[0.02] dark:border-white/[0.07] dark:bg-white/[0.03]"
                                  )}
                                >
                                  <div className="text-[10.5px] font-bold text-muted-foreground">{item.label}</div>
                                  <div className={cn("mt-0.5 font-mono text-base font-black tabular-nums leading-tight sm:text-lg", item.tone)}>
                                    {"isOrderCard" in item && item.isOrderCard ? (
                                      <span className="inline-flex items-baseline gap-1.5">
                                        <span className="text-emerald-600 dark:text-emerald-400">{activeSummary.validOrderCount}</span>
                                        {item.brushTotal ? (
                                          <>
                                            <span className="text-xs font-bold text-muted-foreground">+</span>
                                            <span className="text-rose-500 dark:text-rose-400">{item.brushTotal}</span>
                                          </>
                                        ) : null}
                                        <span className="font-sans text-xs font-bold text-muted-foreground">单</span>
                                      </span>
                                    ) : item.value}
                                  </div>
                                  {item.sub ? (
                                    <div className="mt-1 truncate font-mono text-[10.5px] tabular-nums text-muted-foreground">
                                      {item.sub}
                                    </div>
                                  ) : null}
                                </div>
                              ))}
                            </div>

                            <div className="overflow-y-auto px-3 py-3 sm:px-6 sm:py-4">
                              {shopProfitEntries.length > 0 ? (
                                <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white text-sm dark:border-white/[0.08] dark:bg-[#111622]">
                                  <div className="overflow-x-auto">
                                    <div className={cn(
                                      "hidden min-w-[1160px] border-b border-black/[0.06] bg-black/[0.025] px-4 py-2.5 text-[11px] font-bold text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03] xl:grid",
                                      canViewProductCosts
                                        ? "grid-cols-[3rem_7.25rem_5.75rem_9.25rem_6.25rem_6.25rem_6.25rem_repeat(5,1fr)]"
                                        : "grid-cols-[3rem_7.25rem_5.75rem_9.25rem_6.25rem_6.25rem_repeat(5,1fr)]"
                                    )}>
                                      <div className="text-center">#</div>
                                      <div className="text-center">店铺</div>
                                      <div className="text-center">订单</div>
                                      <div className="text-center">纯利润</div>
                                      {canViewProductCosts ? <div className="text-center">货品</div> : null}
                                      <div className="text-center">配送</div>
                                      <div className="text-center">佣金</div>
                                      {SHOP_PROFIT_PLATFORMS.map((platform) => (
                                        <div key={platform} className="flex items-center justify-center gap-1.5">
                                          <Image
                                            src={SHOP_PROFIT_PLATFORM_ICONS[platform]}
                                            alt=""
                                            width={16}
                                            height={16}
                                            className="h-3.5 w-3.5 shrink-0 rounded"
                                          />
                                          <span>{platform}</span>
                                        </div>
                                      ))}
                                    </div>
                                    {shopProfitEntries.map((shop, idx) => {
                                      const averageProfit = shop.count > 0 ? shop.amount / shop.count : 0;
                                      const displayShopName = shop.name === "未匹配店铺" ? shop.name : simplifyShopName(shop.name) || shop.name;
                                      return (
                                        <div key={shop.key || idx} className={cn(
                                          "border-b border-black/[0.05] px-4 py-2.5 transition-colors last:border-b-0 hover:bg-black/[0.02] dark:border-white/[0.06] dark:hover:bg-white/[0.025] xl:grid xl:min-w-[1160px] xl:items-center xl:px-4 xl:py-2.5",
                                          canViewProductCosts
                                            ? "xl:grid-cols-[3rem_7.25rem_5.75rem_9.25rem_6.25rem_6.25rem_6.25rem_repeat(5,1fr)]"
                                            : "xl:grid-cols-[3rem_7.25rem_5.75rem_9.25rem_6.25rem_6.25rem_repeat(5,1fr)]"
                                        )}>
                                          <div className="hidden text-center font-mono text-xs font-bold tabular-nums text-muted-foreground xl:block">
                                            #{idx + 1}
                                          </div>

                                          <div className="flex min-w-0 items-center gap-2 xl:justify-center xl:px-2">
                                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-black tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300 xl:hidden">
                                              {idx + 1}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                              <div className="truncate text-base font-black leading-5 xl:text-center xl:text-sm" title={shop.name}>
                                                {displayShopName}
                                              </div>
                                              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] text-muted-foreground xl:hidden">
                                                <span className="inline-flex items-baseline gap-0.5 font-bold">
                                                  <span className="text-emerald-600 dark:text-emerald-400">{shop.count}</span>
                                                  {(shop.brushOrderCount || 0) > 0 ? (
                                                    <>
                                                      <span className="text-muted-foreground/70">+</span>
                                                      <span className="text-rose-500 dark:text-rose-400">{shop.brushOrderCount}</span>
                                                    </>
                                                  ) : null}
                                                  <span className="ml-0.5 font-sans font-medium text-muted-foreground">单</span>
                                                </span>
                                                {(shop.realReceivedAmount || shop.receivedAmount || 0) > 0 ? (
                                                  <span>· {((shop.amount / (shop.realReceivedAmount || shop.receivedAmount || 1)) * 100).toFixed(1)}%</span>
                                                ) : null}
                                              </div>
                                            </div>
                                            <div className={cn("shrink-0 font-mono text-lg font-black tabular-nums leading-none xl:hidden", shop.amount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                                              {toCurrency(shop.amount)}
                                            </div>
                                          </div>

                                          <div className="hidden text-center font-mono xl:block">
                                            <div className="inline-flex items-baseline justify-center gap-1 whitespace-nowrap font-bold tabular-nums">
                                              <span className="text-emerald-600 dark:text-emerald-400">{shop.count}</span>
                                              {(shop.brushOrderCount || 0) > 0 ? (
                                                <>
                                                  <span className="text-[10px] font-semibold text-muted-foreground">+</span>
                                                  <span className="text-rose-500 dark:text-rose-400">{shop.brushOrderCount}</span>
                                                </>
                                              ) : null}
                                            </div>
                                          </div>
                                          <div className="hidden text-center font-mono xl:block">
                                            <div className={cn("whitespace-nowrap text-[15px] font-black tabular-nums", shop.amount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                                              {toCurrency(shop.amount)}
                                            </div>
                                            <div className="mt-0.5 whitespace-nowrap text-[10px] font-medium tabular-nums text-muted-foreground">
                                              均利 {toCurrency(averageProfit)}
                                              {(shop.realReceivedAmount || shop.receivedAmount || 0) > 0 ? ` · ${((shop.amount / (shop.realReceivedAmount || shop.receivedAmount || 1)) * 100).toFixed(1)}%` : ""}
                                            </div>
                                          </div>
                                          {canViewProductCosts ? <div className="hidden text-center font-mono text-[13px] font-semibold tabular-nums text-foreground/85 xl:block">{toCurrency(shop.productCost)}</div> : null}
                                          <div className="hidden text-center font-mono xl:block">
                                            <div className="text-[13px] font-semibold tabular-nums text-foreground/85">{toCurrency(shop.deliveryFee)}</div>
                                            {shop.count > 0 ? (
                                              <div className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
                                                均 {toCurrency(shop.deliveryFee / shop.count)}
                                              </div>
                                            ) : null}
                                          </div>
                                          <div className="hidden text-center font-mono text-[13px] font-semibold tabular-nums text-foreground/85 xl:block">{toCurrency(shop.platformCommission)}</div>
                                          {SHOP_PROFIT_PLATFORMS.map((platform) => {
                                            const amount = shop.platformProfit?.[platform] || 0;
                                            const count = shop.platformCount?.[platform] || 0;
                                            const brushCount = shop.platformBrushCount?.[platform] || 0;
                                            return (
                                              <div
                                                key={platform}
                                                className={cn(
                                                  "hidden text-center font-mono text-xs font-bold tabular-nums leading-tight xl:block",
                                                  amount < 0 ? "text-rose-600 dark:text-rose-400" : amount > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground/25"
                                                )}
                                              >
                                                {amount !== 0 || count > 0 || brushCount > 0 ? (
                                                  <>
                                                    <div className="truncate">{toCurrency(amount)}</div>
                                                    <div className="mt-0.5 inline-flex items-baseline justify-center gap-0.5 text-[10px] font-semibold">
                                                      <span className="text-emerald-600/90 dark:text-emerald-400/90">{count}</span>
                                                      {brushCount > 0 ? (
                                                        <>
                                                          <span className="text-muted-foreground/70">+</span>
                                                          <span className="text-rose-500 dark:text-rose-400">{brushCount}</span>
                                                        </>
                                                      ) : null}
                                                      <span className="ml-0.5 font-sans font-medium text-muted-foreground">单</span>
                                                    </div>
                                                  </>
                                                ) : (
                                                  <span className="text-muted-foreground/25">-</span>
                                                )}
                                              </div>
                                            );
                                          })}

                                          <div className={cn("mt-2 grid gap-1.5 text-xs xl:hidden", canViewProductCosts ? "grid-cols-4" : "grid-cols-3")}>
                                            {canViewProductCosts ? <div className="rounded-lg bg-slate-200/50 px-2 py-1.5 dark:bg-white/6">
                                              <div className="text-muted-foreground">货品</div>
                                              <div className="font-mono font-bold tabular-nums">{toCurrency(shop.productCost)}</div>
                                            </div> : null}
                                            <div className="rounded-lg bg-slate-200/50 px-2 py-1.5 dark:bg-white/6">
                                              <div className="text-muted-foreground">配送</div>
                                              <div className="font-mono font-bold tabular-nums">{toCurrency(shop.deliveryFee)}</div>
                                            </div>
                                            <div className="rounded-lg bg-slate-200/50 px-2 py-1.5 dark:bg-white/6">
                                              <div className="text-muted-foreground">佣金</div>
                                              <div className="font-mono font-bold tabular-nums">{toCurrency(shop.platformCommission)}</div>
                                            </div>
                                            <div className="rounded-lg bg-slate-200/50 px-2 py-1.5 dark:bg-white/6">
                                              <div className="text-muted-foreground">均利</div>
                                              <div className={cn("font-mono font-bold tabular-nums", averageProfit < 0 ? "text-rose-500" : "text-emerald-500")}>{toCurrency(averageProfit)}</div>
                                            </div>
                                          </div>

                                          <div className="mt-2 divide-y divide-black/[0.05] overflow-hidden rounded-xl border border-black/[0.05] bg-black/[0.02] text-xs dark:divide-white/[0.06] dark:border-white/[0.06] dark:bg-white/[0.03] xl:hidden">
                                            {SHOP_PROFIT_PLATFORMS.map((platform) => {
                                              const amount = shop.platformProfit?.[platform] || 0;
                                              const count = shop.platformCount?.[platform] || 0;
                                              const brushCount = shop.platformBrushCount?.[platform] || 0;
                                              return (
                                                <div key={platform} className="flex min-w-0 items-center justify-between gap-2 px-3 py-1.5">
                                                  <span className="flex min-w-0 items-center gap-1.5 text-foreground/85">
                                                    <Image
                                                      src={SHOP_PROFIT_PLATFORM_ICONS[platform]}
                                                      alt=""
                                                      width={16}
                                                      height={16}
                                                      className="h-3.5 w-3.5 shrink-0 rounded"
                                                    />
                                                    <span className="truncate font-medium">{platform}</span>
                                                  </span>
                                                  <span className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                                                    <span className={cn("font-bold", amount < 0 ? "text-rose-600 dark:text-rose-400" : amount > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground/35")}>
                                                      {toCurrency(amount)}
                                                    </span>
                                                    <span className="inline-flex min-w-[3.75rem] items-baseline justify-end gap-0.5 rounded-md bg-black/[0.04] px-1.5 py-0.5 text-[10px] font-semibold dark:bg-white/[0.07]">
                                                      <span className="text-emerald-600 dark:text-emerald-400">{count}</span>
                                                      {brushCount > 0 ? (
                                                        <>
                                                          <span className="text-muted-foreground/70">+</span>
                                                          <span className="text-rose-500 dark:text-rose-400">{brushCount}</span>
                                                        </>
                                                      ) : null}
                                                      <span className="ml-0.5 font-sans font-medium text-muted-foreground">单</span>
                                                    </span>
                                                  </span>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ) : (
                                <div className="rounded-2xl border border-dashed border-black/12 py-12 text-center text-sm text-muted-foreground dark:border-white/12">
                                  暂无店铺利润明细
                                </div>
                              )}
                            </div>
                          </div>
                        </div>,
                        document.body
                      )}
                    </div>

                    {/* 3. 最右侧：总配送费与推广费垂直组合列（严格对齐 orders/page.tsx，填满第4列，杜绝突出折行） */}
                    <div className={cn(
                      "h-full lg:col-span-1",
                      activeTab === "today-orders" ? "grid grid-cols-2 gap-2.5 sm:gap-3 lg:flex lg:flex-col" : "flex flex-col gap-3"
                    )}>
                      {activeTab === "today-orders" ? (
                        <>
                          <div className="flex-1 min-w-0 rounded-[20px] border border-black/8 bg-white/76 px-4 py-3.5 shadow-xs dark:border-white/10 dark:bg-white/5 flex flex-col justify-between">
                            <div>
                              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">总配送费</div>
                              <div className="mt-2 text-2xl sm:text-[30px] font-bold leading-none tracking-tight text-foreground">
                                {toCurrency(activeSummary.totalDeliveryFee || 0)}
                              </div>
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">今日订单汇总</p>
                          </div>

                          <div
                            onClick={() => setIsPromotionModalOpen(true)}
                            className="flex-1 min-w-0 rounded-[20px] border border-black/8 bg-white/76 px-4 py-3.5 shadow-xs dark:border-white/10 dark:bg-white/5 flex flex-col justify-between cursor-pointer group hover:border-amber-400/40 hover:bg-amber-50/60 dark:hover:border-amber-400/30 dark:hover:bg-amber-400/8 transition active:scale-[0.99]"
                            title="点击查看历史推广费日历与趋势图"
                          >
                            <div className="flex items-center justify-between">
                              <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">推广费</div>
                              <span className="flex items-center gap-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 opacity-80 group-hover:opacity-100 transition-opacity">
                                <span>历史日历</span>
                                <ArrowUpRight size={13} className="shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                              </span>
                            </div>
                            <div className="mt-2 text-2xl sm:text-[30px] font-bold leading-none tracking-tight text-foreground group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                              {toCurrency(promotionAmount)}
                            </div>
                            <p className="mt-2 text-xs text-muted-foreground">今日推广费录入</p>
                          </div>
                        </>
                      ) : (
                        <div className="flex h-full min-w-0 flex-col gap-2 rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white/80 px-4 py-3.5 shadow-xs dark:border-white/10 dark:bg-white/[0.035] sm:gap-3 sm:px-5 sm:py-4.5">
                          <div className="flex w-full flex-col">
                            <div className="flex h-5 items-center text-[11px] font-bold leading-none text-muted-foreground">总配送费</div>
                            <div className="mt-2 font-mono text-[26px] font-black leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[30px]">
                              {toCurrency(activeSummary.totalDeliveryFee || 0)}
                            </div>
                            <div className="mt-1.5 text-[11.5px] text-muted-foreground">当前筛选各平台汇总</div>
                          </div>
                          <div className="flex w-full flex-col gap-0.5 sm:gap-1 border-t border-black/[0.06] pt-2 dark:border-white/[0.07] sm:pt-2.5">
                            {activeSummary.platformDelivery && Object.keys(activeSummary.platformDelivery).length > 0 ? (
                              Object.entries(activeSummary.platformDelivery)
                                .sort(([, a], [, b]) => b - a)
                                .map(([platform, fee]) => {
                                  const meta = getPlatformBadgeMeta(platform);
                                  return (
                                    <div key={platform} className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 sm:py-1 text-[11px] sm:text-[11.5px] text-foreground/85 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
                                      <span className="inline-flex min-w-0 items-center gap-1.5">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                        <span className="truncate font-medium">{platform}</span>
                                      </span>
                                      <span className="shrink-0 font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400">
                                        {toCurrency(fee)}
                                      </span>
                                    </div>
                                  );
                                })
                            ) : (
                              <div className="py-1.5 text-center text-[11px] text-muted-foreground/40">-</div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 今日订单视图 */}
                  {canViewTodayOrders && (
                    <div className={activeTab === "today-orders" ? "block pt-1 sm:pt-2" : "hidden"}>
                      <TodayOrdersView
                        userId={userId}
                        refreshTrigger={refreshTrigger}
                        onOpenCostBackfill={setBackfillTarget}
                        onOpenMatchEditor={openMatchEditor}
                        onRemoveBundleComponent={removeBundleComponent}
                        onDataLoad={handleTodayDataLoad}
                        localShops={localShops}
                        readOnly={!canManageOrders}
                        canExpandDetails={canViewProductCosts}
                        canViewProductCosts={canViewProductCosts}
                        memberView="today"
                      />
                    </div>
                  )}

                  {/* 全部订单视图 */}
                  {canViewAllOrders && (allOrdersMounted || activeTab === "all-orders") && (
                    <div className={activeTab === "all-orders" ? "block pt-1 sm:pt-2" : "hidden"}>
                      <AllOrdersView
                        userId={userId}
                        refreshTrigger={refreshTrigger}
                        onOpenCostBackfill={setBackfillTarget}
                        onOpenMatchEditor={openMatchEditor}
                        onRemoveBundleComponent={removeBundleComponent}
                        onDataLoad={handleAllDataLoad}
                        localShops={localShops}
                        readOnly={!canManageOrders}
                        canExpandDetails={canViewProductCosts}
                        canViewProductCosts={canViewProductCosts}
                        memberView="all"
                      />
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.div>
        </>
      )}

      {canManageOrders && backfillTarget && (
        <CostBackfillModal order={backfillTarget} userId={userId || undefined}
          onClose={() => setBackfillTarget(null)}
          onSuccess={() => { setBackfillTarget(null); setRefreshTrigger((value) => value + 1); }} />
      )}
      {canManageOrders && userId && matchTarget && (
        <ProductSelectionModal isOpen
          onClose={() => { if (!savingMatch) setMatchTarget(null); }}
          onSelect={(products) => { void saveMatch(products); }}
          onClear={matchTarget[2]?.isAddingBundleItem || matchTarget[2]?.componentIndex !== undefined || isOrderOnlyReplacement ? undefined : () => { void saveMatch([], true); }}
          clearLabel="无需出库 / 解除绑定" selectedIds={[]} singleSelect showQuantityControls
          defaultProductQuantity={isOrderOnlyReplacement ? (matchTarget[1].matchedProduct?.orderOnlyReplacement ? matchTarget[1].matchedProduct.quantity || matchTarget[1].quantity : matchTarget[1].quantity) : undefined}
          closeOnSelect={!isOrderOnlyReplacement}
          confirmLabel={isOrderOnlyReplacement ? "确认本单换货" : undefined}
          headerBanner={isOrderOnlyReplacement ? (
            <p className="px-4 py-2 text-xs text-muted-foreground">
              {matchTarget[0].hasOutbound
                ? "客户同意替换后，选择实际发出的商品。确认将恢复原商品库存、扣减替代商品库存并重算成本，订单金额和状态保持不变。"
                : "仅替换本单实际出库商品，保留原下单信息和订单金额。"}
            </p>
          ) : undefined}
          allowMultipleToggle={!matchTarget[2]?.isAddingBundleItem && matchTarget[2]?.componentIndex === undefined && !isOrderOnlyReplacement}
          loadAllOnOpen showPlatformSelector={false} allowLibrarySwitch={false} fetchPath="/api/shop-products"
          query={{ all: "true", scope: "all", userId, shopId: matchShopId || "all" }}
          emptyStateText={matchShopId && matchShopName ? `当前店铺“${matchShopName}”下没有找到候选商品` : "该成员的店铺下没有找到候选商品"}
          title={savingMatch ? "正在保存匹配…" : accessoryMain ? `添加配件 · ${accessoryMain.name}` : isOrderOnlyReplacement ? `仅本单换货 · ${matchTarget[1].productName}` : matchShopName ? `修改商品匹配 · ${matchShopName}` : "修改商品匹配"} />
      )}

      {/* 查看成员的历史推广费日历与趋势弹窗 */}
      {isPromotionModalOpen && activeTab && memberView !== "trend" && (
        <PromotionCalendarModal
          initialDate={todayDate}
          localShops={localShops}
          userId={userId || undefined}
          memberView={memberView}
          userName={userName || undefined}
          readOnly={!canManageOrders}
          onClose={() => {
            setIsPromotionModalOpen(false);
            void fetchPromotionExpense();
          }}
        />
      )}
    </AnimatePresence>,
    document.body
  );
}
