"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { format } from "date-fns";
import {
  BadgeDollarSign,
  ChevronRight,
  FileText,
  LayoutGrid,
  Loader2,
  Megaphone,
  PackageOpen,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  Target,
  Users,
  X,
} from "lucide-react";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Pagination } from "@/components/ui/Pagination";
import { useToast } from "@/components/ui/Toast";
import type { AutoPickOrder, DashboardBusinessTrendPoint, DashboardProductSalesItem, Shop, StatsData } from "@/lib/types";
import { cn, getPlatformMeta } from "@/lib/utils";

const RelatedOrderCard = dynamic(() => import("@/components/MarketingAnalysis/RelatedOrderCard"), {
  loading: () => (
    <div role="status" className="rounded-2xl border border-black/[0.06] bg-white p-4 text-xs text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.03]">
      正在加载订单详情...
    </div>
  ),
});

type MarketingStats = Pick<
  StatsData,
  "rangeStart" | "rangeEnd" | "rangeDays" | "userPaid" | "promotionExpense" | "platformMatrix" | "customerAnalysis" | "productSales" | "businessTrend" | "platformBusinessTrend"
>;

const money = (value: number) =>
  `¥${Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const moneyFixed = (value: number) =>
  `¥${Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const integer = (value: number) => Math.round(Number(value || 0)).toLocaleString("zh-CN");
const percent = (value: number) => `${Number.isFinite(value) ? (value * 100).toFixed(1) : "0.0"}%`;

const resolvePlatformMeta = (platform?: string | null) => {
  return (
    getPlatformMeta(platform) || {
      name: platform || "其他",
      iconSrc: "/platform/其他.svg",
      className: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20",
    }
  );
};

function HeroMoneyDisplay({ value }: { value: number }) {
  const formatted = Number(value || 0).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const [intPart, decPart] = formatted.split(".");
  return (
    <div className="flex items-baseline font-mono tracking-tight text-foreground">
      <span className="mr-1 text-lg font-bold text-muted-foreground/80 sm:text-xl">¥</span>
      <span className="text-3xl font-black tabular-nums sm:text-[38px] leading-none">{intPart}</span>
      {decPart !== undefined ? (
        <span className="text-sm font-bold tabular-nums text-muted-foreground/75 sm:text-base">.{decPart}</span>
      ) : null}
    </div>
  );
}

function SubMetricValue({ value, toneClass }: { value: string; toneClass?: string }) {
  if (value.startsWith("¥")) {
    const raw = value.slice(1);
    const [intPart, decPart] = raw.split(".");
    return (
      <div className={cn("flex items-baseline font-mono tracking-tight", toneClass || "text-foreground")}>
        <span className="mr-0.5 text-xs font-bold opacity-75">¥</span>
        <span className="text-lg font-black tabular-nums sm:text-xl leading-none">{intPart}</span>
        {decPart !== undefined ? (
          <span className="text-[11px] font-bold tabular-nums opacity-70">.{decPart}</span>
        ) : null}
      </div>
    );
  }
  if (value.endsWith("x") || value.endsWith("%")) {
    const unit = value.slice(-1);
    const num = value.slice(0, -1);
    return (
      <div className={cn("flex items-baseline font-mono tracking-tight", toneClass || "text-foreground")}>
        <span className="text-lg font-black tabular-nums sm:text-xl leading-none">{num}</span>
        <span className="ml-0.5 text-xs font-bold opacity-75">{unit}</span>
      </div>
    );
  }
  return (
    <span className={cn("font-mono text-lg font-black tabular-nums sm:text-xl leading-none", toneClass || "text-foreground")}>
      {value}
    </span>
  );
}

function Panel({
  title,
  subtitle,
  action,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#111622] sm:p-6",
        className
      )}
    >
      <div className="mb-4 sm:mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-black tracking-tight text-foreground sm:text-lg">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
        {action ? <div className="w-full shrink-0 sm:w-auto">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

export default function MarketingAnalysisPage() {
  const { showToast } = useToast();
  const today = format(new Date(), "yyyy-MM-dd");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [shopName, setShopName] = useState("");
  const [platform, setPlatform] = useState("");
  const [shops, setShops] = useState<Shop[]>([]);
  const [data, setData] = useState<MarketingStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(10);
  const [productSearch, setProductSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<DashboardProductSalesItem | null>(null);
  const [relatedOrders, setRelatedOrders] = useState<AutoPickOrder[]>([]);
  const [relatedOrdersLoading, setRelatedOrdersLoading] = useState(false);
  const [relatedOrdersError, setRelatedOrdersError] = useState("");
  const [expandedRelatedOrderIds, setExpandedRelatedOrderIds] = useState<string[]>([]);
  const [isRelatedContentReady, setIsRelatedContentReady] = useState(false);
  const [relatedOrderPlatform, setRelatedOrderPlatform] = useState("");

  useEffect(() => {
    fetch("/api/shops?source=shipping-addresses", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("shops"))))
      .then((result) => setShops(Array.isArray(result?.shops) ? result.shops : []))
      .catch(() => setShops([]));
  }, []);

  const loadData = useCallback(
    async (quiet = true) => {
      setLoading(true);
      try {
        const query = new URLSearchParams();
        query.set("view", "marketing");
        if (!startDate && !endDate) {
          query.set("range", "all");
        } else {
          if (startDate) query.set("startDate", startDate);
          if (endDate) query.set("endDate", endDate);
        }
        if (shopName) query.set("shopName", shopName);
        if (platform) query.set("platform", platform);
        const response = await fetch(`/api/stats?${query.toString()}`, { cache: "no-store" });
        if (!response.ok) throw new Error("stats");
        setData(await response.json());
        setLastUpdated(new Date());
        if (!quiet) showToast("营销数据已更新", "success");
      } catch {
        showToast("营销数据加载失败，请稍后重试", "error");
      } finally {
        setLoading(false);
      }
    },
    [endDate, platform, shopName, showToast, startDate]
  );

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  const channelRows = useMemo(() => {
    return Object.entries(data?.platformBusinessTrend || {})
      .map(([platformKey, points]) => {
        const list = points as DashboardBusinessTrendPoint[];
        const orders = list.reduce((sum, point) => sum + Number(point.trueOrderCount || 0), 0);
        const profit = list.reduce((sum, point) => sum + Number(point.pureProfit ?? point.netProfit ?? 0), 0);
        const promotion = list.reduce((sum, point) => sum + Number(point.promotionExpense || 0), 0);
        return { platform: platformKey, orders, profit, promotion };
      })
      .filter((row) => row.orders > 0 || row.profit !== 0)
      .sort((a, b) => b.orders - a.orders);
  }, [data]);

  const shopRows = useMemo(() => {
    const totals = new Map<string, number>();
    for (const point of data?.businessTrend || []) {
      for (const [name, value] of Object.entries(point.shopPureProfit || {})) {
        totals.set(name, (totals.get(name) || 0) + Number(value || 0));
      }
    }
    return Array.from(totals, ([name, profit]) => ({ name, profit }))
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 6);
  }, [data]);

  const customer = data?.customerAnalysis;
  const trueOrders = Number(data?.platformMatrix?.trueOrderTotal || 0);
  const revenue = Number(data?.userPaid || 0);
  const promotion = Number(data?.promotionExpense || 0);
  const roas = promotion > 0 ? revenue / promotion : 0;
  const promoRate = revenue > 0 ? promotion / revenue : 0;
  const averageOrder = trueOrders > 0 ? revenue / trueOrders : 0;
  const hasData = Boolean(data && (trueOrders > 0 || revenue > 0 || (data.businessTrend?.length || 0) > 0));
  const maxShopProfit = Math.max(...shopRows.map((item) => Math.abs(item.profit)), 1);
  const productSales = data?.productSales;
  const productRows = useMemo(() => productSales?.items || [], [productSales]);

  const filteredProductRows = useMemo(() => {
    let list = productRows;
    if (platform) {
      list = list.filter((item) => Number(item.platformQuantities?.[platform] || 0) > 0);
    }
    const keyword = productSearch.trim().toLowerCase();
    if (!keyword) return list;
    return list.filter((item) =>
      [item.productName, item.sku, item.shopName, ...Object.keys(item.platformQuantities || {})].some((value) =>
        String(value || "").toLowerCase().includes(keyword)
      )
    );
  }, [platform, productRows, productSearch]);

  const productTotalPages = Math.max(1, Math.ceil(filteredProductRows.length / productPageSize));
  const visibleProductRows = filteredProductRows.slice(
    (productPage - 1) * productPageSize,
    productPage * productPageSize
  );

  useEffect(() => {
    setProductPage(1);
    setSelectedProduct(null);
  }, [startDate, endDate, shopName, platform, productSearch]);

  useEffect(() => {
    if (productPage > productTotalPages) setProductPage(productTotalPages);
  }, [productPage, productTotalPages]);

  useEffect(() => {
    if (!selectedProduct) {
      setRelatedOrders([]);
      setRelatedOrdersError("");
      setExpandedRelatedOrderIds([]);
      setRelatedOrderPlatform("");
      return;
    }
    const orderKeys = Array.from(
      new Set(
        selectedProduct.orders
          .map((order) => order.id || order.orderNo)
          .filter(Boolean)
          .filter((key) => !String(key).startsWith("outbound:"))
      )
    );
    let cancelled = false;
    setRelatedOrdersLoading(true);
    setRelatedOrdersError("");
    setExpandedRelatedOrderIds([]);
    Promise.all(
      Array.from({ length: Math.max(1, Math.ceil(orderKeys.length / 100)) }, (_, index) => {
        const keys = orderKeys.slice(index * 100, (index + 1) * 100);
        if (keys.length === 0) return Promise.resolve([]);
        return fetch(`/api/orders?ids=${encodeURIComponent(keys.join(","))}&pageSize=${keys.length}&_lite=1&_marketing=1`, {
          cache: "no-store",
        }).then(async (response) => {
          const result = await response.json().catch(() => null);
          if (!response.ok) throw new Error(result?.error || "读取关联订单失败");
          return Array.isArray(result?.items) ? (result.items as AutoPickOrder[]) : [];
        });
      })
    )
      .then((groups) => {
        if (!cancelled) {
          const uniqueOrders = Array.from(
            new Map(groups.flat().map((order) => [String(order.orderNo || order.sourceId || order.id), order])).values()
          );
          setRelatedOrders(uniqueOrders.sort((a, b) => new Date(b.orderTime).getTime() - new Date(a.orderTime).getTime()));
        }
      })
      .catch((error) => {
        if (!cancelled) setRelatedOrdersError(error instanceof Error ? error.message : "读取关联订单失败");
      })
      .finally(() => {
        if (!cancelled) setRelatedOrdersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedProduct]);

  const relatedOrderPlatformOptions = useMemo(
    () => Array.from(new Set(relatedOrders.map((order) => order.platform).filter(Boolean))).sort(),
    [relatedOrders]
  );
  const visibleRelatedOrders = useMemo(
    () => (relatedOrderPlatform ? relatedOrders.filter((order) => order.platform === relatedOrderPlatform) : relatedOrders),
    [relatedOrderPlatform, relatedOrders]
  );

  const unlinkedOutbounds = useMemo(() => {
    if (!selectedProduct) return [];
    const matchedOrderNos = new Set(relatedOrders.map((o) => o.orderNo).filter(Boolean));
    const matchedOrderIds = new Set(relatedOrders.map((o) => o.id).filter(Boolean));
    return selectedProduct.orders.filter(
      (o) => (!o.orderNo || !matchedOrderNos.has(o.orderNo)) && (!o.id || !matchedOrderIds.has(o.id))
    );
  }, [selectedProduct, relatedOrders]);

  useEffect(() => {
    if (!selectedProduct) {
      setIsRelatedContentReady(false);
      return;
    }
    const timer = window.setTimeout(() => setIsRelatedContentReady(true), 120);
    return () => window.clearTimeout(timer);
  }, [selectedProduct]);

  // 关联订单弹窗锁定滚动条 + 键盘 ESC 退出
  useEffect(() => {
    if (!selectedProduct) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedProduct(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedProduct]);

  const rangeSummary = useMemo(() => {
    if (!startDate && !endDate) return "全周期汇总";
    if (startDate && endDate) return `${startDate} 至 ${endDate}`;
    return startDate || endDate;
  }, [startDate, endDate]);

  return (
    <div className="relative min-w-0 space-y-4 sm:space-y-6 pb-10">
      {/* 1. 统一无图标大标题 + 同步状态 + 刷新 */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl sm:text-[30px] font-black tracking-tight text-foreground truncate">营销分析</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-black/8 bg-white px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground dark:border-white/10 dark:bg-[#111622]">
              <span className={cn("h-1.5 w-1.5 rounded-full", loading ? "bg-amber-500" : "bg-emerald-500")} />
              <span className="font-mono tabular-nums">
                {loading ? "加载中..." : lastUpdated ? `${format(lastUpdated, "HH:mm")} 更新` : "等待数据"}
              </span>
            </span>
          </div>
          <p className="mt-1 hidden sm:block text-xs text-muted-foreground">
            商品销量走势、各平台投放转化与客户复购全景洞察
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData(false)}
          disabled={loading}
          className="inline-flex h-9 sm:h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-55 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
          title="刷新营销数据"
        >
          <RefreshCw size={14} className={loading ? "animate-spin text-sky-500" : "text-muted-foreground"} />
          <span className="hidden sm:inline">刷新数据</span>
        </button>
      </div>

      {/* 2. 扁平全局筛选栏（不套多余外层边框卡片，无多余重置按钮） */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <DateRangePicker
          startDate={startDate}
          endDate={endDate}
          onChange={({ startDate: nextStart, endDate: nextEnd }) => {
            setStartDate(nextStart);
            setEndDate(nextEnd);
          }}
          maxDate={today}
          hasAllPreset={true}
          placeholder="全部周期"
          className="h-9.5 sm:h-10 min-w-0 w-full sm:w-auto"
          triggerClassName="h-9.5 sm:h-10 w-full sm:w-auto rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold shadow-none hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
        />

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <div className="relative min-w-0 sm:w-44">
            <Store size={13} className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground" />
            <CustomSelect
              value={shopName}
              onChange={setShopName}
              options={[{ value: "", label: "全部店铺" }, ...shops.map((shop) => ({ value: shop.name, label: shop.name }))]}
              className="h-9.5 sm:h-10 w-full"
              triggerClassName={cn(
                "h-9.5 sm:h-10 rounded-full border pl-8.5 pr-3 text-xs font-bold shadow-none transition-colors truncate",
                shopName
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>

          <div className="relative min-w-0 sm:w-36">
            <LayoutGrid size={13} className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground" />
            <CustomSelect
              value={platform}
              onChange={setPlatform}
              options={[
                { value: "", label: "全部平台" },
                { value: "美团", label: "美团" },
                { value: "京东", label: "京东" },
                { value: "淘宝", label: "淘宝" },
                { value: "抖店", label: "抖店" },
                { value: "线下交易", label: "线下交易" },
              ]}
              className="h-9.5 sm:h-10 w-full"
              triggerClassName={cn(
                "h-9.5 sm:h-10 rounded-full border pl-8.5 pr-3 text-xs font-bold shadow-none transition-colors truncate",
                platform
                  ? "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="flex min-h-80 flex-col items-center justify-center gap-3 rounded-[28px] border border-black/8 bg-white p-12 text-muted-foreground shadow-xs dark:border-white/10 dark:bg-[#111622]">
          <Loader2 className="animate-spin text-sky-500" size={28} />
          <p className="text-xs font-medium">正在深度分析全渠道营销数据...</p>
        </div>
      ) : !hasData ? (
        <Panel title="营销数据看板" subtitle="按所选周期与店铺汇总分析">
          <div className="flex min-h-64 flex-col items-center justify-center rounded-[20px] border border-dashed border-black/12 p-8 text-center dark:border-white/12">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Megaphone size={22} />
            </div>
            <h2 className="mt-3.5 text-base font-black text-foreground">所选周期内暂无营销数据</h2>
            <p className="mt-1 text-xs text-muted-foreground">可尝试切换时间跨度为“全部”，或选择“全部店铺 / 全部平台”查看。</p>
          </div>
        </Panel>
      ) : (
        <>
          {/* 3. 旗舰「营销概况」Hero 概览卡 */}
          <section className="rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#111622] sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
                <span className="text-foreground font-black">营销概况</span>
                <span className="text-muted-foreground/50">·</span>
                <span className="font-mono">{rangeSummary}</span>
                {shopName ? (
                  <>
                    <span className="text-muted-foreground/50">·</span>
                    <span className="text-sky-600 dark:text-sky-400">{shopName}</span>
                  </>
                ) : null}
              </div>

              {promotion > 0 ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                    roas >= 3
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", roas >= 3 ? "bg-emerald-500" : "bg-amber-500")} />
                  投产比 {roas >= 3 ? "高效" : "偏低"}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-black/8 bg-black/[0.03] px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
                  自然流量为主
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[270px_minmax(0,1fr)] xl:items-stretch">
              {/* 左侧主锚点：销售实收 */}
              <div className="flex flex-col justify-between rounded-[20px] border border-black/[0.06] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-muted-foreground">销售实收</span>
                    <span className="font-mono text-[11px] font-bold tabular-nums text-sky-600 dark:text-sky-400">
                      {integer(trueOrders)} 笔真实订单
                    </span>
                  </div>
                  <div className="mt-2.5" title={moneyFixed(revenue)}>
                    <HeroMoneyDisplay value={revenue} />
                  </div>
                </div>

                <div className="mt-4 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
                    <span>推广费占比</span>
                    <span className="font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {percent(promoRate)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-sky-500 transition-[width] duration-300"
                      style={{ width: `${Math.min(100, Math.max(revenue > 0 ? 4 : 0, (1 - Math.min(1, promoRate)) * 100))}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* 右侧 5 项结构化细分指标 */}
              <div className="grid grid-cols-2 overflow-hidden rounded-[20px] border border-black/[0.06] bg-black/[0.015] sm:grid-cols-3 lg:grid-cols-5 dark:border-white/[0.07] dark:bg-white/[0.025]">
                {/* 推广投入 */}
                <div className="flex flex-col justify-between border-b border-r border-black/[0.06] p-3.5 sm:p-4 lg:border-b-0 dark:border-white/[0.07]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-muted-foreground">推广投入</span>
                    <Megaphone size={13} className="text-amber-500 shrink-0" />
                  </div>
                  <div className="my-2">
                    <SubMetricValue value={money(promotion)} toneClass="text-amber-600 dark:text-amber-400" />
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">活动投放与平台推广</p>
                </div>

                {/* 营销投产比 ROAS */}
                <div className="flex flex-col justify-between border-b border-black/[0.06] p-3.5 sm:border-r sm:p-4 lg:border-b-0 dark:border-white/[0.07]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-muted-foreground">营销投产比</span>
                    <Target size={13} className="text-emerald-500 shrink-0" />
                  </div>
                  <div className="my-2">
                    <SubMetricValue
                      value={promotion > 0 ? `${roas >= 100 ? roas.toFixed(1) : roas.toFixed(2)}x` : "—"}
                      toneClass="text-emerald-600 dark:text-emerald-400"
                    />
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {promotion > 0 ? "实收 ÷ 推广费" : "暂无推广费用"}
                  </p>
                </div>

                {/* 平均客单价 */}
                <div className="flex flex-col justify-between border-b border-r border-black/[0.06] p-3.5 sm:border-r-0 sm:p-4 lg:border-b-0 lg:border-r dark:border-white/[0.07]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-muted-foreground">平均客单价</span>
                    <ShoppingBag size={13} className="text-sky-500 shrink-0" />
                  </div>
                  <div className="my-2">
                    <SubMetricValue value={money(averageOrder)} toneClass="text-sky-600 dark:text-sky-400" />
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">实收 ÷ 真实订单数</p>
                </div>

                {/* 新客占比 */}
                <div className="flex flex-col justify-between border-b border-black/[0.06] p-3.5 sm:border-b-0 sm:border-r sm:p-4 dark:border-white/[0.07]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-muted-foreground">新客占比</span>
                    <Users size={13} className="text-rose-500 shrink-0" />
                  </div>
                  <div className="my-2">
                    <SubMetricValue value={percent(customer?.newRate || 0)} toneClass="text-rose-600 dark:text-rose-400" />
                  </div>
                  <p className="truncate font-mono text-[11px] tabular-nums text-muted-foreground">
                    {integer(customer?.newCustomerOrders || 0)} 笔新客订单
                  </p>
                </div>

                {/* 老客复购率 */}
                <div className="col-span-2 flex flex-col justify-between p-3.5 sm:col-span-2 sm:p-4 lg:col-span-1">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[11px] font-bold text-muted-foreground truncate">复购率</span>
                      {customer && customer.totalKnownOrders > 0 ? (
                        <span
                          className={cn(
                            "shrink-0 rounded-full px-1.5 py-0.2 text-[9px] font-bold",
                            customer.returningRate >= 0.3
                              ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                              : "bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]"
                          )}
                        >
                          {customer.returningRate >= 0.3 ? "稳定" : "待提升"}
                        </span>
                      ) : null}
                    </div>
                    <BadgeDollarSign size={13} className="text-teal-600 dark:text-teal-400 shrink-0" />
                  </div>
                  <div className="my-2">
                    <SubMetricValue
                      value={percent(customer?.returningRate || 0)}
                      toneClass="text-teal-600 dark:text-teal-400"
                    />
                  </div>
                  <p className="truncate font-mono text-[11px] tabular-nums text-muted-foreground">
                    {integer(customer?.returningCustomerOrders || 0)} 笔老客复购
                  </p>
                </div>
              </div>
            </div>
          </section>

          {/* 4. 商品销售分析：排行榜 + 专属搜索框 + 移动端卡片视图 + 关联订单查看 */}
          <Panel
            title="商品销售分析"
            subtitle={`累计售出 ${integer(productSales?.totalQuantity || 0)} 件 · 覆盖 ${integer(productSales?.productCount || 0)} 个门店商品 · 按真实销售出库统计`}
            action={
              <div className="relative w-full sm:w-80 md:w-96">
                <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={productSearch}
                  onChange={(event) => setProductSearch(event.target.value)}
                  placeholder="搜索商品名称、货号或店铺..."
                  className="h-9.5 sm:h-10 w-full rounded-full border border-black/10 bg-white pl-9.5 pr-9 text-xs sm:text-[13px] font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-foreground/30 dark:border-white/12 dark:bg-white/[0.04] dark:focus:border-white/25"
                />
                {productSearch ? (
                  <button
                    type="button"
                    onClick={() => setProductSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                    title="清空搜索"
                  >
                    <X size={13} />
                  </button>
                ) : null}
              </div>
            }
          >
            {productRows.length ? (
              <div className="min-w-0">
                {filteredProductRows.length ? (
                  <>
                    {/* 移动端紧凑排行卡片列表 */}
                    <div className="space-y-2 md:hidden">
                      {visibleProductRows.map((item, visibleIndex) => {
                        const index = (productPage - 1) * productPageSize + visibleIndex;
                        return (
                          <button
                            key={item.shopProductId || `${item.shopName}-${item.sku || ""}-${item.productName}`}
                            type="button"
                            onClick={() => setSelectedProduct(item)}
                            className="flex w-full cursor-pointer items-center gap-3 rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3 text-left transition-colors hover:border-black/15 dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-white/15"
                          >
                            <span
                              className={cn(
                                "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-black tabular-nums",
                                index === 0
                                  ? "bg-amber-500 text-white"
                                  : index === 1
                                    ? "bg-slate-500 text-white"
                                    : index === 2
                                      ? "bg-amber-700 text-white"
                                      : "bg-black/[0.06] text-muted-foreground dark:bg-white/[0.08]"
                              )}
                            >
                              {index + 1}
                            </span>

                            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                              {item.image ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={item.image}
                                  alt=""
                                  loading="lazy"
                                  className="h-full w-full object-cover"
                                  onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                  }}
                                />
                              ) : (
                                <PackageOpen size={16} className="text-muted-foreground/45" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-bold text-foreground">{item.productName}</p>
                              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.2 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                  {item.shopName}
                                </span>
                                {item.sku ? (
                                  <span className="font-mono text-[10px] text-muted-foreground truncate max-w-[100px]">
                                    {item.sku}
                                  </span>
                                ) : null}
                              </div>
                              <div className="mt-1.5 flex items-center gap-3 font-mono text-[11px] tabular-nums">
                                <span className="font-black text-sky-600 dark:text-sky-400">
                                  售 {integer(item.quantity)} 件
                                </span>
                                <span className="text-muted-foreground">
                                  {integer(item.orderCount)} 单
                                </span>
                                <span
                                  className={cn(
                                    "font-bold",
                                    item.stock === 0
                                      ? "text-rose-500"
                                      : item.stock != null && item.stock <= 10
                                        ? "text-amber-500"
                                        : "text-muted-foreground"
                                  )}
                                >
                                  库存 {item.stock == null ? "—" : integer(item.stock)}
                                </span>
                              </div>
                            </div>

                            <ChevronRight size={15} className="shrink-0 text-muted-foreground/60" />
                          </button>
                        );
                      })}
                    </div>

                    {/* 桌面端高质感细线排行榜表格 */}
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full min-w-160 text-left">
                        <thead>
                          <tr className="border-b border-black/[0.06] text-[11px] font-bold text-muted-foreground dark:border-white/[0.08]">
                            <th className="w-14 pb-3 pl-2">排名</th>
                            <th className="pb-3">商品档案</th>
                            <th className="pb-3 text-center">销量 (件)</th>
                            <th className="pb-3 text-center">订单数</th>
                            <th className="pb-3 text-center">当前库存</th>
                            <th className="w-14 pb-3 pr-2 text-right">明细</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                          {visibleProductRows.map((item, visibleIndex) => {
                            const index = (productPage - 1) * productPageSize + visibleIndex;
                            return (
                              <tr
                                key={item.shopProductId || `${item.shopName}-${item.sku || ""}-${item.productName}`}
                                tabIndex={0}
                                role="button"
                                onClick={() => setSelectedProduct(item)}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter" || event.key === " ") setSelectedProduct(item);
                                }}
                                className="group cursor-pointer transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                              >
                                <td className="py-3 pl-2">
                                  <span
                                    className={cn(
                                      "inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-black tabular-nums",
                                      index === 0
                                        ? "bg-amber-500 text-white"
                                        : index === 1
                                          ? "bg-slate-500 text-white"
                                          : index === 2
                                            ? "bg-amber-700 text-white"
                                            : "bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]"
                                    )}
                                  >
                                    {index + 1}
                                  </span>
                                </td>

                                <td className="max-w-105 py-3 pr-4">
                                  <div className="flex items-center gap-3">
                                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                                      {item.image ? (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img
                                          src={item.image}
                                          alt=""
                                          loading="lazy"
                                          className="h-full w-full object-cover"
                                          onError={(e) => {
                                            e.currentTarget.style.display = "none";
                                          }}
                                        />
                                      ) : (
                                        <PackageOpen size={17} className="text-muted-foreground/45" />
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <p className="truncate text-sm font-bold text-foreground" title={item.productName}>
                                        {item.productName}
                                      </p>
                                      <div className="mt-1 flex items-center gap-1.5">
                                        {item.sku ? (
                                          <span className="inline-flex items-center rounded-full border border-black/[0.06] bg-black/[0.03] px-2 py-0.2 font-mono text-[10px] text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.06]">
                                            {item.sku}
                                          </span>
                                        ) : (
                                          <span className="text-[10px] text-muted-foreground/60">未绑定货号</span>
                                        )}
                                        <span className="inline-flex items-center rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.2 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                                          {item.shopName}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                <td className="py-3 text-center font-mono text-sm font-black tabular-nums text-sky-600 dark:text-sky-400">
                                  {integer(item.quantity)}{" "}
                                  <span className="font-sans text-[11px] font-normal text-muted-foreground">件</span>
                                </td>

                                <td className="py-3 text-center font-mono text-sm font-bold tabular-nums text-foreground">
                                  {integer(item.orderCount)}{" "}
                                  <span className="font-sans text-[11px] font-normal text-muted-foreground">单</span>
                                </td>

                                <td
                                  className={cn(
                                    "py-3 text-center font-mono text-sm font-bold tabular-nums",
                                    item.stock === 0
                                      ? "text-rose-500"
                                      : item.stock != null && item.stock <= 10
                                        ? "text-amber-500"
                                        : "text-foreground"
                                  )}
                                >
                                  {item.stock == null ? (
                                    "—"
                                  ) : (
                                    <>
                                      {integer(item.stock)}{" "}
                                      <span className="font-sans text-[11px] font-normal text-muted-foreground">件</span>
                                    </>
                                  )}
                                </td>

                                <td className="py-3 pr-2 text-right">
                                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground/65 transition-colors group-hover:bg-black/[0.06] group-hover:text-foreground dark:group-hover:bg-white/[0.08]">
                                    <ChevronRight size={15} />
                                  </span>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="flex h-44 flex-col items-center justify-center text-center text-xs text-muted-foreground">
                    <Search size={22} className="mb-2 opacity-40" />
                    <p>没有找到与“{productSearch}”匹配的商品</p>
                    <button
                      type="button"
                      onClick={() => setProductSearch("")}
                      className="mt-2 cursor-pointer text-xs font-bold text-sky-600 hover:underline dark:text-sky-400"
                    >
                      清空搜索条件
                    </button>
                  </div>
                )}

                {filteredProductRows.length ? (
                  <Pagination
                    currentPage={productPage}
                    totalPages={productTotalPages}
                    totalItems={filteredProductRows.length}
                    pageSize={productPageSize}
                    onPageChange={setProductPage}
                    onPageSizeChange={(size) => {
                      setProductPageSize(size);
                      setProductPage(1);
                    }}
                    pageSizeOptions={[10, 20, 50, 100]}
                  />
                ) : null}
              </div>
            ) : (
              <div className="flex h-52 flex-col items-center justify-center text-center text-xs text-muted-foreground">
                <PackageOpen className="mb-3 opacity-40" size={28} />
                当前筛选范围暂无已出库的商品销售记录
              </div>
            )}
          </Panel>

          {/* 5. 下半部分三栏：客户构成 + 渠道经营表现 + 店铺利润贡献 */}
          <div className="grid gap-4 sm:gap-5 xl:grid-cols-3">
            {/* 客户构成 */}
            <Panel title="客户构成" subtitle="已识别订单中新客与老客复购分布">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center xl:flex-col xl:items-stretch">
                <div className="relative mx-auto h-40 w-40 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={[
                          { name: "新客", value: customer?.newCustomerOrders || 0, color: "#f43f5e" },
                          { name: "老客", value: customer?.returningCustomerOrders || 0, color: "#10b981" },
                          { name: "待识别", value: customer?.unknownCustomerOrders || 0, color: "#94a3b8" },
                        ]}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={46}
                        outerRadius={66}
                        paddingAngle={3}
                        strokeWidth={0}
                        isAnimationActive={false}
                      >
                        {["#f43f5e", "#10b981", "#94a3b8"].map((color) => (
                          <Cell key={color} fill={color} />
                        ))}
                      </Pie>
                      <Tooltip
                        content={({ active, payload }) => {
                          if (active && payload && payload.length) {
                            const p = payload[0];
                            return (
                              <div className="rounded-xl border border-black/10 bg-white px-3 py-2 text-xs shadow-xl dark:border-white/12 dark:bg-[#182032]">
                                <span className="font-bold text-foreground">{p.name}：</span>
                                <span className="font-mono font-bold tabular-nums">{integer(Number(p.value))} 单</span>
                              </div>
                            );
                          }
                          return null;
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-mono text-xl font-black tabular-nums text-foreground">
                      {integer(customer?.totalKnownOrders || 0)}
                    </span>
                    <span className="text-[10px] text-muted-foreground">已识别订单</span>
                  </div>
                </div>

                <div className="flex-1 space-y-2">
                  {[
                    {
                      label: "新客订单",
                      value: customer?.newCustomerOrders || 0,
                      total: customer?.totalKnownOrders || 1,
                      color: "text-rose-600 dark:text-rose-400",
                      barColor: "bg-rose-500",
                    },
                    {
                      label: "老客复购",
                      value: customer?.returningCustomerOrders || 0,
                      total: customer?.totalKnownOrders || 1,
                      color: "text-emerald-600 dark:text-emerald-400",
                      barColor: "bg-emerald-500",
                    },
                    {
                      label: "待识别客户",
                      value: customer?.unknownCustomerOrders || 0,
                      total: trueOrders || 1,
                      color: "text-slate-500 dark:text-slate-400",
                      barColor: "bg-slate-400",
                    },
                  ].map((item) => {
                    const rate = item.total > 0 ? (item.value / item.total) * 100 : 0;
                    return (
                      <div
                        key={item.label}
                        className="rounded-2xl border border-black/[0.06] bg-black/[0.015] p-3 dark:border-white/[0.07] dark:bg-white/[0.025]"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-muted-foreground">{item.label}</span>
                          <span className={cn("font-mono font-bold tabular-nums", item.color)}>
                            {integer(item.value)} 单{" "}
                            <span className="text-[10px] font-normal text-muted-foreground">({rate.toFixed(1)}%)</span>
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                          <div
                            className={cn("h-full rounded-full", item.barColor)}
                            style={{ width: `${Math.min(100, Math.max(2, rate))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Panel>

            {/* 渠道经营表现 */}
            <Panel title="渠道经营表现" subtitle="按真实订单排序，利润计入履约与推广">
              {channelRows.length ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-black/[0.06] text-[11px] font-bold text-muted-foreground dark:border-white/[0.08]">
                        <th className="pb-2.5">渠道</th>
                        <th className="pb-2.5 text-right">真实订单</th>
                        <th className="pb-2.5 text-right">渠道利润</th>
                        <th className="pb-2.5 text-right">单均利润</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                      {channelRows.map((row) => {
                        const meta = resolvePlatformMeta(row.platform);
                        return (
                          <tr key={row.platform}>
                            <td className="py-2.5">
                              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold", meta.className)}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={meta.iconSrc}
                                  alt={meta.name}
                                  className="h-3.5 w-3.5 shrink-0 object-contain"
                                  onError={(e) => {
                                    e.currentTarget.style.display = "none";
                                  }}
                                />
                                <span>{meta.name}</span>
                              </span>
                            </td>
                            <td className="py-2.5 text-right font-mono text-xs font-bold tabular-nums text-foreground">
                              {integer(row.orders)} 单
                            </td>
                            <td
                              className={cn(
                                "py-2.5 text-right font-mono text-xs font-black tabular-nums",
                                row.profit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                              )}
                            >
                              {row.profit >= 0 ? `+${money(row.profit)}` : money(row.profit)}
                            </td>
                            <td className="py-2.5 text-right font-mono text-xs font-bold tabular-nums text-muted-foreground">
                              {money(row.orders ? row.profit / row.orders : 0)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="flex h-44 flex-col items-center justify-center text-center text-xs text-muted-foreground">
                  <LayoutGrid className="mb-2 opacity-40" size={22} />
                  暂无渠道经营记录
                </div>
              )}
            </Panel>

            {/* 店铺利润贡献 */}
            <Panel title="店铺利润贡献" subtitle="周期内各经营店铺产生的纯利润排行">
              {shopRows.length ? (
                <div className="space-y-3.5">
                  {shopRows.map((shop, index) => {
                    const ratio = Math.max(3, (Math.abs(shop.profit) / maxShopProfit) * 100);
                    return (
                      <div key={shop.name}>
                        <div className="mb-1.5 flex items-center justify-between text-xs">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={cn(
                                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-black tabular-nums",
                                index === 0
                                  ? "bg-amber-500 text-white"
                                  : index === 1
                                    ? "bg-slate-500 text-white"
                                    : index === 2
                                      ? "bg-amber-700 text-white"
                                      : "bg-black/[0.05] text-muted-foreground dark:bg-white/[0.08]"
                              )}
                            >
                              {index + 1}
                            </span>
                            <span className="truncate font-bold text-foreground" title={shop.name}>
                              {shop.name}
                            </span>
                          </div>
                          <span
                            className={cn(
                              "font-mono text-xs font-black tabular-nums",
                              shop.profit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                            )}
                          >
                            {shop.profit >= 0 ? `+${money(shop.profit)}` : money(shop.profit)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                          <div
                            className={cn("h-full rounded-full", shop.profit >= 0 ? "bg-emerald-500" : "bg-rose-500")}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex h-44 flex-col items-center justify-center text-center text-xs text-muted-foreground">
                  <Store className="mb-2 opacity-40" size={22} />
                  暂无匹配的店铺利润明细
                </div>
              )}
            </Panel>
          </div>
        </>
      )}

      {/* 6. 商品关联订单弹窗（极净实底 + Esc 关闭） */}
      {typeof document !== "undefined" && selectedProduct
        ? createPortal(
            <div
              className="fixed inset-0 z-80 flex items-center justify-center bg-black/55 p-3 sm:p-4"
              onClick={() => setSelectedProduct(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative flex h-[min(90dvh,820px)] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white text-foreground shadow-2xl dark:border-white/12 dark:bg-[#111622]"
              >
                {/* 顶栏 */}
                <div className="flex items-center justify-between gap-4 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6 shrink-0">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                      {selectedProduct.image ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={selectedProduct.image} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <PackageOpen size={18} className="text-muted-foreground/45" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-black text-foreground" title={selectedProduct.productName}>
                        {selectedProduct.productName}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        {selectedProduct.sku ? (
                          <span className="inline-flex items-center rounded-full border border-black/[0.06] bg-black/[0.03] px-2 py-0.2 font-mono text-[10px] font-bold text-foreground dark:border-white/[0.08] dark:bg-white/[0.06]">
                            {selectedProduct.sku}
                          </span>
                        ) : null}
                        <span className="inline-flex items-center rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.2 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                          {selectedProduct.shopName}
                        </span>
                        <span>·</span>
                        <span className="font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400">
                          共售出 {integer(selectedProduct.quantity)} 件
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          共 {selectedProduct.orders.length} 笔销售记录
                          {unlinkedOutbounds.length > 0 && !relatedOrdersLoading
                            ? `（${relatedOrders.length} 笔平台订单 + ${unlinkedOutbounds.length} 笔线下出库）`
                            : ""}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedProduct(null)}
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"
                    aria-label="关闭弹窗"
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* 订单卡片列表区 */}
                <div className="flex-1 overflow-y-auto overscroll-contain bg-black/[0.015] p-4 custom-scrollbar dark:bg-white/[0.015] sm:p-6">
                  <div className="mb-4 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5 font-bold text-foreground">
                      <FileText size={14} className="text-sky-600 dark:text-sky-400" />
                      <span>
                        {unlinkedOutbounds.length > 0 ? "平台销售订单" : "相关销售订单"}
                        <span className="ml-1 font-mono tabular-nums text-muted-foreground">
                          (
                          {relatedOrdersLoading
                            ? "读取中..."
                            : relatedOrderPlatform
                              ? `${visibleRelatedOrders.length} / ${relatedOrders.length} 笔`
                              : `${relatedOrders.length} 笔`}
                          )
                        </span>
                      </span>
                    </div>
                    <CustomSelect
                      value={relatedOrderPlatform}
                      onChange={setRelatedOrderPlatform}
                      options={[
                        { value: "", label: "全部渠道" },
                        ...relatedOrderPlatformOptions.map((item) => ({ value: item, label: item })),
                      ]}
                      className="h-8.5 w-32"
                      triggerClassName="h-full rounded-full border border-black/10 bg-white px-3 text-xs font-bold shadow-none dark:border-white/12 dark:bg-[#111622]"
                    />
                  </div>

                  {relatedOrdersLoading || !isRelatedContentReady ? (
                    <div className="flex h-52 flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
                      <Loader2 size={18} className="animate-spin text-sky-500" />
                      <span>正在同步读取完整订单详情...</span>
                    </div>
                  ) : relatedOrdersError ? (
                    <div className="rounded-2xl border border-dashed border-rose-500/30 bg-rose-500/[0.06] py-12 text-center text-xs font-bold text-rose-600 dark:text-rose-400">
                      {relatedOrdersError}
                    </div>
                  ) : visibleRelatedOrders.length ? (
                    <div className="grid gap-3.5">
                      {visibleRelatedOrders.map((order) => (
                        <RelatedOrderCard
                          key={order.id}
                          order={order}
                          expanded={expandedRelatedOrderIds.includes(order.id)}
                          actingId=""
                          readOnly
                          onToggleExpanded={(orderId) =>
                            setExpandedRelatedOrderIds((current) =>
                              current.includes(orderId) ? current.filter((id) => id !== orderId) : [...current, orderId]
                            )
                          }
                          onRunAction={() => {}}
                          onOpenCostBackfill={() => {}}
                          onOpenMatchEditor={() => {}}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-black/12 py-12 text-center text-xs text-muted-foreground dark:border-white/12">
                      {relatedOrderPlatform ? `当前商品没有 ${relatedOrderPlatform} 订单` : "暂无可读取的关联订单记录"}
                    </div>
                  )}

                  {/* 线下/手工出库记录 */}
                  {unlinkedOutbounds.length > 0 && !relatedOrderPlatform ? (
                    <div className="mt-4 rounded-2xl border border-black/[0.08] bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.03]">
                      <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-foreground">
                        <PackageOpen size={14} className="text-amber-500" />
                        <span>
                          其他销售出库记录 (<span className="font-mono tabular-nums">{unlinkedOutbounds.length}</span> 笔)
                        </span>
                      </div>
                      <div className="divide-y divide-black/[0.06] text-xs dark:divide-white/[0.06]">
                        {unlinkedOutbounds.map((item, idx) => (
                          <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-muted-foreground">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-[11px] font-bold text-foreground">{item.orderNo}</span>
                              <span>·</span>
                              <span>{item.shopName}</span>
                              <span>·</span>
                              <span className="font-mono tabular-nums">{item.date}</span>
                            </div>
                            <div className="font-mono font-bold tabular-nums text-foreground">
                              出库 {integer(item.quantity)} 件
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
