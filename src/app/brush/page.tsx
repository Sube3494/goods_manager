"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  PenSquare,
  PieChart as PieChartIcon,
  RefreshCw,
  Sparkles,
  Store,
  Tags,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { useUser } from "@/hooks/useUser";
import { hasPermission, SessionUser } from "@/lib/permissions";
import { cn, getPlatformMeta } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
  BrushDailyShopPlatformRow,
  BrushInsightsSection,
  BrushProductBucket,
  BrushProductCatalogItem,
  RecentBrushOrder,
} from "@/components/BrushCenter/BrushInsightsSection";

type RangeKey = "7" | "14" | "30" | "90" | "all";
type ShopMetricKey = "count" | "payment" | "expense";
type ShopViewMode = "rank" | "trend";
type PlatformMetricKey = "count" | "expense";

type DashboardStats = {
  brushProductCount: number;
  todayPlanItemCount: number;
  todayPlanDoneCount: number;
  todayShopCount: number;
  averageItemsPerShop: number;
  todayOrderCount: number;
  todayPayment: number;
  todayReceived: number;
  todayCommission: number;
  todayExpense: number;
  yesterdayOrderCount: number;
  yesterdayExpense: number;
  monthOrderCount: number;
  monthPayment: number;
  monthExpense: number;
  orderCount: number;
  payment: number;
  received: number;
  commission: number;
  expense: number;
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

type BrushDashboardPayload = {
  todayDate: string;
  stats: DashboardStats;
  brushProductCountByShop: Array<{ shopName: string; count: number }>;
  todayShopProgress: TodayShopProgress[];
  shops: string[];
  platforms: string[];
  orderDailyByShopPlatform: BrushDailyShopPlatformRow[];
  recentOrders: RecentBrushOrder[];
  productCatalog: BrushProductCatalogItem[];
  productBuckets: BrushProductBucket[];
};

type TrendBreakdownRow = {
  name: string;
  count: number;
  expense: number;
  payment: number;
};

type TrendPoint = {
  dateKey: string;
  label: string;
  payment: number;
  received: number;
  platformDiff: number;
  commission: number;
  expense: number;
  count: number;
  shops: TrendBreakdownRow[];
  platforms: TrendBreakdownRow[];
};

type ShopSummaryRow = {
  shopName: string;
  count: number;
  payment: number;
  received: number;
  platformDiff: number;
  commission: number;
  expense: number;
  avgCost: number;
  lossRate: number;
};

type PlatformSummaryRow = {
  platform: string;
  count: number;
  payment: number;
  received: number;
  platformDiff: number;
  commission: number;
  expense: number;
  avgCost: number;
  lossRate: number;
};

const EMPTY_DASHBOARD_STATS: DashboardStats = {
  brushProductCount: 0,
  todayPlanItemCount: 0,
  todayPlanDoneCount: 0,
  todayShopCount: 0,
  averageItemsPerShop: 0,
  todayOrderCount: 0,
  todayPayment: 0,
  todayReceived: 0,
  todayCommission: 0,
  todayExpense: 0,
  yesterdayOrderCount: 0,
  yesterdayExpense: 0,
  monthOrderCount: 0,
  monthPayment: 0,
  monthExpense: 0,
  orderCount: 0,
  payment: 0,
  received: 0,
  commission: 0,
  expense: 0,
};

const CARD_CLASS =
  "rounded-[28px] border border-black/8 bg-white/75 shadow-xs dark:border-white/10 dark:bg-white/4";

const SUB_CARD_CLASS =
  "flex flex-col rounded-2xl border border-black/[0.055] bg-gradient-to-b from-black/[0.012] to-black/[0.026] p-3 transition-colors dark:border-white/[0.07] dark:from-white/[0.026] dark:to-white/[0.01] sm:p-3.5";

const RANGE_OPTIONS: ReadonlyArray<{ value: RangeKey; label: string }> = [
  { value: "7", label: "7天" },
  { value: "14", label: "14天" },
  { value: "30", label: "30天" },
  { value: "90", label: "90天" },
  { value: "all", label: "全部" },
];

const SHOP_METRIC_OPTIONS: ReadonlyArray<{ value: ShopMetricKey; label: string }> = [
  { value: "count", label: "单量" },
  { value: "payment", label: "实付" },
  { value: "expense", label: "支出" },
];

const SHOP_LINE_COLORS = [
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#f43f5e",
  "#14b8a6",
  "#64748b",
] as const;

const PLATFORM_ORDER = ["美团", "京东", "淘宝", "抖店", "线下交易", "其他"] as const;

const PLATFORM_BAR_COLOR: Record<string, string> = {
  美团: "#FFD000",
  京东: "#ef4444",
  淘宝: "#f97316",
  抖店: "#0ea5e9",
  线下交易: "#10b981",
  其他: "#64748b",
};

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

function normalizeZero(value: number): number {
  return Object.is(value, -0) || Math.abs(value) < 0.005 ? 0 : value;
}

function formatInt(value: number): string {
  return Math.round(Number(value || 0)).toLocaleString("zh-CN");
}

function formatMoney(value: number): string {
  const safe = normalizeZero(Number(value || 0));
  const formatted = Math.abs(safe).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${safe < 0 ? "-" : ""}¥${formatted}`;
}

function formatExpense(value: number): string {
  const safe = normalizeZero(Number(value || 0));
  if (safe === 0) return "¥0.00";
  const formatted = Math.abs(safe).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe > 0 ? `-¥${formatted}` : `+¥${formatted}`;
}

function splitMoneyParts(value: number): { intPart: string; decPart: string } {
  const safe = Math.abs(normalizeZero(Number(value || 0)));
  const [intPart, decPart] = safe
    .toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .split(".");
  return { intPart, decPart };
}

function formatCompactCurrencyTick(value: number): string {
  const safe = normalizeZero(value);
  const abs = Math.abs(safe);
  const sign = safe < 0 ? "-" : "";
  if (abs >= 10000) return `${sign}¥${(abs / 10000).toFixed(1).replace(/\.0$/, "")}w`;
  if (abs >= 1000) return `${sign}¥${(abs / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${sign}¥${Math.round(abs)}`;
}

function formatCompactOrderTick(value: number): string {
  const rounded = Math.round(value);
  if (rounded === 0) return "0";
  if (rounded >= 1000) return `${(rounded / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${rounded}单`;
}

function parseUtcDate(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year || 1970, (month || 1) - 1, day || 1));
}

function formatUtcDateKey(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addDaysToKey(dateKey: string, delta: number): string {
  const date = parseUtcDate(dateKey);
  date.setUTCDate(date.getUTCDate() + delta);
  return formatUtcDateKey(date);
}

function diffDateKeys(startKey: string, endKey: string): number {
  const start = parseUtcDate(startKey).getTime();
  const end = parseUtcDate(endKey).getTime();
  return Math.round((end - start) / 86_400_000);
}

function formatAxisDate(dateKey: string, includeYear: boolean): string {
  if (!dateKey || dateKey.length < 10) return dateKey;
  return includeYear ? dateKey.slice(2) : dateKey.slice(5);
}

function formatTooltipDate(dateKey: string): { date: string; weekday: string } {
  const date = parseUtcDate(dateKey);
  return {
    date: dateKey,
    weekday: WEEKDAYS[date.getUTCDay()] || "",
  };
}

function formatSyncTime(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function comparePlatform(a: string, b: string): number {
  const ia = PLATFORM_ORDER.indexOf(a as (typeof PLATFORM_ORDER)[number]);
  const ib = PLATFORM_ORDER.indexOf(b as (typeof PLATFORM_ORDER)[number]);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, "zh-CN");
}

function getPlatformColor(platform: string): string {
  return PLATFORM_BAR_COLOR[platform] || "#64748b";
}

function getPlatformIconSrc(platform: string): string {
  return getPlatformMeta(platform)?.iconSrc || "/platform/其他.svg";
}

function getRankBadgeClass(index: number): string {
  if (index === 0) {
    return "size-5.5 rounded-full bg-amber-500/18 text-amber-700 ring-1 ring-inset ring-amber-500/32 dark:bg-amber-400/18 dark:text-amber-300 dark:ring-amber-400/32";
  }
  if (index === 1) {
    return "size-5.5 rounded-full bg-slate-400/18 text-slate-700 ring-1 ring-inset ring-slate-400/30 dark:bg-slate-300/15 dark:text-slate-200 dark:ring-slate-300/26";
  }
  if (index === 2) {
    return "size-5.5 rounded-full bg-orange-500/16 text-orange-700 ring-1 ring-inset ring-orange-500/28 dark:bg-orange-400/15 dark:text-orange-300 dark:ring-orange-400/26";
  }
  return "w-5.5 text-muted-foreground/60";
}

function useViewportClampedTooltip(active: boolean | undefined, depsKey: string) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el || typeof window === "undefined") return;

    const applyClamp = () => {
      el.style.transform = "translate3d(0px, -50%, 0px)";
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const pad = 12;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let dy = 0;
      if (rect.height >= vh - pad * 2) {
        dy = pad - rect.top;
      } else if (rect.top < pad) {
        dy = pad - rect.top;
      } else if (rect.bottom > vh - pad) {
        dy = vh - pad - rect.bottom;
      }

      let dx = 0;
      if (rect.width >= vw - pad * 2) {
        dx = pad - rect.left;
      } else if (rect.right > vw - pad) {
        const flipDx = -(rect.width + 20);
        dx = rect.left + flipDx >= pad ? flipDx : vw - pad - rect.right;
      } else if (rect.left < pad) {
        dx = pad - rect.left;
      }

      if (dx !== 0 || dy !== 0) {
        el.style.transform = `translate3d(${Math.round(dx)}px, calc(-50% + ${Math.round(dy)}px), 0px)`;
      }
    };

    applyClamp();
    const rafId = window.requestAnimationFrame(applyClamp);

    const wrapper = el.parentElement;
    const observer = wrapper
      ? new MutationObserver(() => {
          applyClamp();
        })
      : null;
    if (wrapper && observer) {
      observer.observe(wrapper, { attributes: true, attributeFilter: ["style"] });
    }

    window.addEventListener("scroll", applyClamp, { passive: true, capture: true });
    window.addEventListener("resize", applyClamp, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("scroll", applyClamp, true);
      window.removeEventListener("resize", applyClamp);
    };
  }, [active, depsKey]);

  return ref;
}

function MistBarShape(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fillId: string;
  capColor: string;
}) {
  const { x = 0, y = 0, width = 0, height = 0, fillId, capColor } = props;
  if (height <= 0.5 || width <= 0.5) return null;
  const capH = Math.min(1.75, height);
  const rx = Math.min(2, width / 2);
  return (
    <g pointerEvents="none">
      <rect x={x} y={y} width={width} height={height} rx={rx} fill={`url(#${fillId})`} />
      <rect
        x={x}
        y={y}
        width={width}
        height={capH}
        rx={Math.min(1, rx)}
        fill={capColor}
        fillOpacity={0.72}
      />
    </g>
  );
}

function ExpensePeakDot(props: {
  cx?: number;
  cy?: number;
  index?: number;
  value?: number | readonly number[];
  payload?: { expense?: number };
  peakIndex: number;
  totalLength: number;
}) {
  const { cx, cy, index, value, payload, peakIndex, totalLength } = props;
  if (cx == null || cy == null || index == null) return null;
  const resolved =
    typeof payload?.expense === "number" && Number.isFinite(payload.expense)
      ? payload.expense
      : Array.isArray(value)
        ? Number(value[value.length - 1] ?? 0)
        : Number(value ?? 0);
  if (!Number.isFinite(resolved)) return null;

  if (totalLength === 1 && resolved !== 0) {
    return (
      <g pointerEvents="none">
        <circle cx={cx} cy={cy} r={6} fill="#f43f5e" fillOpacity={0.18} />
        <circle cx={cx} cy={cy} r={3.5} fill="#0f172a" stroke="#fb7185" strokeWidth={2} />
      </g>
    );
  }
  if (index !== peakIndex || peakIndex < 0) return null;
  if (resolved <= 0) return null;

  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={7} fill="#f43f5e" fillOpacity={0.18} />
      <circle cx={cx} cy={cy} r={3.6} fill="#0b1120" stroke="#fb7185" strokeWidth={2} />
      <text
        x={cx}
        y={cy - 11}
        textAnchor="middle"
        fill="#fb7185"
        fontSize={10}
        fontWeight={700}
        fontFamily="var(--font-mono)"
      >
        {formatCompactCurrencyTick(resolved)}
      </text>
    </g>
  );
}

function ExpenseActiveDot(props: { cx?: number; cy?: number }) {
  const { cx, cy } = props;
  if (cx == null || cy == null) return null;
  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={6.5} fill="#f43f5e" fillOpacity={0.22} />
      <circle cx={cx} cy={cy} r={3.5} fill="#ffffff" stroke="#f43f5e" strokeWidth={2} />
    </g>
  );
}

function PlatformLogo({ platform, size = 16 }: { platform: string; size?: number }) {
  return (
    <Image
      src={getPlatformIconSrc(platform)}
      alt={platform}
      width={size}
      height={size}
      unoptimized
      className="shrink-0 rounded-[4px] object-contain"
    />
  );
}

function BrushTrendTooltip({
  active,
  payload,
  showShopBreakdown,
}: {
  active?: boolean;
  payload?: Array<{ payload?: TrendPoint }>;
  showShopBreakdown: boolean;
}) {
  const point = payload?.[0]?.payload;
  const depsKey = point
    ? `${point.dateKey}:${point.count}:${point.shops.length}:${point.platforms.length}`
    : "";
  const ref = useViewportClampedTooltip(active && Boolean(point), depsKey);

  if (!active || !point) return null;

  const { date, weekday } = formatTooltipDate(point.dateKey);
  const avgCost = point.count > 0 ? point.expense / point.count : 0;
  const visibleShops = showShopBreakdown ? point.shops.slice(0, 5) : [];
  const restShopCount = showShopBreakdown ? Math.max(0, point.shops.length - visibleShops.length) : 0;
  const restShopTotals =
    restShopCount > 0
      ? point.shops.slice(5).reduce(
          (acc, row) => ({ count: acc.count + row.count, expense: acc.expense + row.expense }),
          { count: 0, expense: 0 }
        )
      : null;

  return (
    <div
      ref={ref}
      className="w-[min(304px,calc(100vw-24px))] rounded-[20px] border border-black/10 bg-white px-3.5 py-3 text-xs text-foreground shadow-xl ring-1 ring-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:ring-white/[0.04]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] pb-2 dark:border-white/[0.07]">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-[13px] font-black tracking-tight tabular-nums text-foreground">
            {date}
          </span>
          <span className="text-[11px] font-medium text-muted-foreground">{weekday}</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-sky-600 dark:text-sky-400">
          <span className="h-2 w-1 rounded-[1px] bg-sky-500" />
          {formatInt(point.count)} 单
        </span>
      </div>

      {point.count === 0 ? (
        <div className="py-3 text-center text-[11px] text-muted-foreground">当日无刷单记录</div>
      ) : (
        <>
          <div className="mt-2 space-y-1.5 text-[11.5px]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">刷单实付</span>
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {formatMoney(point.payment)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">平台回款</span>
              <span className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatMoney(point.received)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className="size-1.5 rounded-full bg-teal-500" />
                平台差额
              </span>
              <span className="font-mono font-semibold tabular-nums text-teal-600 dark:text-teal-400">
                {formatExpense(point.platformDiff)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className="size-1.5 rounded-full bg-amber-500" />
                刷单佣金
              </span>
              <span className="font-mono font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                {formatExpense(point.commission)}
              </span>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl bg-rose-500/[0.08] px-3 py-2 dark:bg-rose-500/[0.13]">
            <div>
              <div className="text-[11px] font-bold text-foreground">当日总支出</div>
              <div className="font-mono text-[10px] tabular-nums text-muted-foreground">
                单均 {formatMoney(avgCost)}
              </div>
            </div>
            <span
              className={cn(
                "font-mono text-[15px] font-black tracking-tight tabular-nums",
                point.expense > 0
                  ? "text-rose-600 dark:text-rose-400"
                  : point.expense < 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-foreground"
              )}
            >
              {formatExpense(point.expense)}
            </span>
          </div>

          {visibleShops.length > 0 ? (
            <div className="mt-2.5 border-t border-black/[0.06] pt-2 dark:border-white/[0.07]">
              <div className="mb-1 text-[10px] font-bold tracking-[0.08em] text-muted-foreground/80">
                店铺拆解
              </div>
              <div className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                {visibleShops.map((row) => (
                  <div
                    key={row.name}
                    className="flex items-center justify-between gap-2 py-1 text-[11px]"
                  >
                    <span className="min-w-0 truncate font-medium text-foreground/90">
                      {row.name}
                    </span>
                    <div className="flex shrink-0 items-center gap-2.5 font-mono tabular-nums">
                      <span className="text-muted-foreground">{formatInt(row.count)}单</span>
                      <span
                        className={cn(
                          "w-[72px] text-right font-semibold",
                          row.expense > 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-foreground/80"
                        )}
                      >
                        {formatExpense(row.expense)}
                      </span>
                    </div>
                  </div>
                ))}
                {restShopTotals ? (
                  <div className="flex items-center justify-between gap-2 py-1 text-[11px] text-muted-foreground">
                    <span>其余 {restShopCount} 家店铺</span>
                    <div className="flex shrink-0 items-center gap-2.5 font-mono tabular-nums">
                      <span>{formatInt(restShopTotals.count)}单</span>
                      <span className="w-[72px] text-right font-semibold">
                        {formatExpense(restShopTotals.expense)}
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {point.platforms.length > 0 ? (
            <div className="mt-2 border-t border-black/[0.06] pt-2 dark:border-white/[0.07]">
              <div className="mb-1 text-[10px] font-bold tracking-[0.08em] text-muted-foreground/80">
                平台拆解
              </div>
              <div className="divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                {point.platforms.map((row) => (
                  <div
                    key={row.name}
                    className="flex items-center justify-between gap-2 py-1 text-[11px]"
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground/90">
                      <PlatformLogo platform={row.name} size={14} />
                      <span className="truncate">{row.name}</span>
                    </span>
                    <div className="flex shrink-0 items-center gap-2.5 font-mono tabular-nums">
                      <span className="text-muted-foreground">{formatInt(row.count)}单</span>
                      <span
                        className={cn(
                          "w-[72px] text-right font-semibold",
                          row.expense > 0
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-foreground/80"
                        )}
                      >
                        {formatExpense(row.expense)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function ShopTrendTooltip({
  active,
  payload,
  metric,
}: {
  active?: boolean;
  payload?: Array<{
    name?: string;
    value?: number;
    color?: string;
    payload?: { dateKey?: string };
  }>;
  metric: ShopMetricKey;
}) {
  const dateKey = payload?.[0]?.payload?.dateKey || "";
  const rows = useMemo(() => {
    if (!payload?.length) return [];
    return [...payload]
      .map((item) => ({
        name: String(item.name || ""),
        value: Number(item.value || 0),
        color: item.color || "#0ea5e9",
      }))
      .sort((a, b) => b.value - a.value);
  }, [payload]);

  const ref = useViewportClampedTooltip(active && rows.length > 0, `${dateKey}:${rows.length}:${metric}`);

  if (!active || !dateKey || rows.length === 0) return null;

  const { date, weekday } = formatTooltipDate(dateKey);
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const formatVal = (v: number) => {
    if (metric === "count") return `${formatInt(v)} 单`;
    if (metric === "payment") return formatMoney(v);
    return formatExpense(v);
  };

  return (
    <div
      ref={ref}
      className="w-[min(264px,calc(100vw-24px))] rounded-[18px] border border-black/10 bg-white px-3.5 py-2.5 text-xs text-foreground shadow-xl ring-1 ring-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:ring-white/[0.04]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] pb-1.5 dark:border-white/[0.07]">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-[12.5px] font-black tabular-nums">{date}</span>
          <span className="text-[10.5px] text-muted-foreground">{weekday}</span>
        </div>
        <span className="font-mono text-[11px] font-bold tabular-nums text-muted-foreground">
          {formatVal(total)}
        </span>
      </div>
      <div className="mt-1.5 divide-y divide-black/[0.04] dark:divide-white/[0.05]">
        {rows.map((row) => (
          <div key={row.name} className="flex items-center justify-between gap-3 py-1 text-[11px]">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
              <span className="truncate font-medium text-foreground/90">{row.name}</span>
            </span>
            <span
              className={cn(
                "shrink-0 font-mono font-semibold tabular-nums",
                row.value === 0
                  ? "text-muted-foreground/50"
                  : metric === "expense" && row.value > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-foreground"
              )}
            >
              {formatVal(row.value)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PlatformDonutTooltip({
  active,
  payload,
  total,
  metric,
}: {
  active?: boolean;
  payload?: Array<{ payload?: PlatformSummaryRow & { value: number } }>;
  total: number;
  metric: PlatformMetricKey;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const pct = total > 0 ? (row.value / total) * 100 : 0;

  return (
    <div className="min-w-[176px] rounded-[16px] border border-black/10 bg-white px-3 py-2 text-[11px] text-foreground shadow-xl ring-1 ring-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:ring-white/[0.04]">
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] pb-1 dark:border-white/[0.07]">
        <span className="inline-flex items-center gap-1.5 font-bold">
          <PlatformLogo platform={row.platform} size={14} />
          {row.platform}
        </span>
        <span className="font-mono font-bold tabular-nums text-muted-foreground">
          {pct.toFixed(1)}%
        </span>
      </div>
      <div className="mt-1.5 space-y-0.5 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <span className="font-sans text-muted-foreground">单量</span>
          <span className={cn("font-bold", metric === "count" && "text-sky-600 dark:text-sky-400")}>
            {formatInt(row.count)} 单
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="font-sans text-muted-foreground">支出</span>
          <span className="font-bold text-rose-600 dark:text-rose-400">
            {formatExpense(row.expense)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="font-sans text-muted-foreground">实付</span>
          <span className="font-semibold text-foreground/85">{formatMoney(row.payment)}</span>
        </div>
      </div>
    </div>
  );
}

function BrushCenterSkeleton() {
  return (
    <div
      role="status"
      aria-label="正在加载刷单中心"
      className="space-y-4 sm:space-y-5 animate-pulse motion-reduce:animate-none"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="h-8 w-36 rounded-xl bg-muted/40" />
          <div className="h-3.5 w-52 rounded-lg bg-muted/30" />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
          <div className="h-9.5 rounded-full bg-muted/35 sm:w-24" />
          <div className="h-9.5 rounded-full bg-muted/35 sm:w-24" />
          <div className="h-9.5 rounded-full bg-muted/45 sm:w-24" />
          <div className="hidden h-9.5 w-28 rounded-full bg-muted/30 sm:block" />
        </div>
      </div>

      <div className={cn(CARD_CLASS, "p-3.5 sm:p-4")}>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
          <div className="h-10 rounded-full bg-muted/30" />
          <div className="h-10 rounded-full bg-muted/30" />
          <div className="col-span-2 h-10 rounded-full bg-muted/30 lg:col-span-1" />
        </div>
      </div>

      <div className={cn(CARD_CLASS, "space-y-4 p-5 sm:p-6")}>
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          <div className="space-y-2.5">
            <div className="h-3.5 w-24 rounded bg-muted/35" />
            <div className="h-12 w-48 rounded-xl bg-muted/45" />
            <div className="h-5 w-40 rounded-full bg-muted/30" />
          </div>
          <div className="h-26 rounded-2xl bg-muted/25" />
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="h-22 rounded-2xl bg-muted/25" />
          ))}
        </div>
      </div>

      <div className={cn(CARD_CLASS, "h-92 p-5 sm:p-6")} />

      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.22fr)_minmax(0,0.88fr)]">
        <div className={cn(CARD_CLASS, "h-84 p-5 sm:p-6")} />
        <div className={cn(CARD_CLASS, "h-84 p-5 sm:p-6")} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
        <div className={cn(CARD_CLASS, "h-96 p-5 sm:p-6")} />
        <div className={cn(CARD_CLASS, "h-96 p-5 sm:p-6")} />
      </div>
      <span className="sr-only">正在加载刷单中心</span>
    </div>
  );
}

export default function BrushCenterPage() {
  const chartUid = useId().replace(/:/g, "");
  const { user, isLoading: userLoading } = useUser();
  const canManageBrush = hasPermission(user as SessionUser | null, "brush:manage");

  const [dashboardData, setDashboardData] = useState<BrushDashboardPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);

  // 全局统一筛选状态（联动全页）
  const [selectedShop, setSelectedShop] = useState("all");
  const [selectedPlatform, setSelectedPlatform] = useState("all");
  const [selectedRange, setSelectedRange] = useState<RangeKey>("14");

  // 趋势图构成线叠加开关
  const [showDiffLine, setShowDiffLine] = useState(false);
  const [showCommissionLine, setShowCommissionLine] = useState(false);

  // 分店铺对比模块状态
  const [shopMetric, setShopMetric] = useState<ShopMetricKey>("count");
  const [shopViewMode, setShopViewMode] = useState<ShopViewMode>("rank");
  const [focusedTrendShop, setFocusedTrendShop] = useState<string | null>(null);

  // 平台分布模块指标
  const [platformMetric, setPlatformMetric] = useState<PlatformMetricKey>("count");

  useEffect(() => {
    if (userLoading) return;
    if (!canManageBrush) {
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();

    async function fetchDashboard() {
      setIsLoading(true);
      setErrorMessage(null);
      try {
        const res = await fetch("/api/brush/dashboard", { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`加载失败（HTTP ${res.status}）`);
        }
        const raw = await res.json();
        const fallbackToday = formatUtcDateKey(new Date(Date.now() + 8 * 3_600_000));
        setDashboardData({
          todayDate:
            typeof raw?.todayDate === "string" && raw.todayDate ? raw.todayDate : fallbackToday,
          stats: { ...EMPTY_DASHBOARD_STATS, ...(raw?.stats || {}) },
          brushProductCountByShop: Array.isArray(raw?.brushProductCountByShop)
            ? raw.brushProductCountByShop
            : [],
          todayShopProgress: Array.isArray(raw?.todayShopProgress) ? raw.todayShopProgress : [],
          shops: Array.isArray(raw?.shops) ? raw.shops : [],
          platforms: Array.isArray(raw?.platforms) ? raw.platforms : [],
          orderDailyByShopPlatform: Array.isArray(raw?.orderDailyByShopPlatform)
            ? raw.orderDailyByShopPlatform
            : [],
          recentOrders: Array.isArray(raw?.recentOrders) ? raw.recentOrders : [],
          productCatalog: Array.isArray(raw?.productCatalog) ? raw.productCatalog : [],
          productBuckets: Array.isArray(raw?.productBuckets) ? raw.productBuckets : [],
        });
        setLastSynced(new Date());
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        console.error("Failed to fetch brush center data:", err);
        setErrorMessage(err instanceof Error ? err.message : "加载刷单数据失败，请稍后重试");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    fetchDashboard();
    return () => controller.abort();
  }, [canManageBrush, reloadNonce, userLoading]);

  const stats = dashboardData?.stats || EMPTY_DASHBOARD_STATS;
  const todayDate = dashboardData?.todayDate || "";
  const allRows = useMemo(
    () => dashboardData?.orderDailyByShopPlatform ?? [],
    [dashboardData]
  );

  const shopOptions = useMemo(() => {
    const set = new Set<string>(dashboardData?.shops || []);
    let hasUnassigned = false;
    allRows.forEach((row) => {
      if (row.shopName === "未分店铺") hasUnassigned = true;
      else if (row.shopName) set.add(row.shopName);
    });
    (dashboardData?.todayShopProgress || []).forEach((row) => {
      if (row.shopName === "未分店铺") hasUnassigned = true;
      else if (row.shopName) set.add(row.shopName);
    });
    const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, "zh-CN"));
    if (hasUnassigned) sorted.push("未分店铺");
    return [
      { value: "all", label: "全部店铺" },
      ...sorted.map((name) => ({ value: name, label: name })),
    ];
  }, [allRows, dashboardData]);

  const platformOptions = useMemo(() => {
    const set = new Set<string>(dashboardData?.platforms || []);
    allRows.forEach((row) => {
      if (row.platform) set.add(row.platform);
    });
    const sorted = Array.from(set).sort(comparePlatform);
    return [
      { value: "all", label: "全部平台" },
      ...sorted.map((name) => ({ value: name, label: name })),
    ];
  }, [allRows, dashboardData]);

  // 全局统一自然日期边界
  const dateBounds = useMemo(() => {
    if (allRows.length === 0) {
      return {
        startDate: "",
        endDate: "",
        prevStartDate: "",
        prevEndDate: "",
        spanDays: 0,
        includeYear: false,
      };
    }

    let earliest = allRows[0].dateKey;
    let latest = allRows[0].dateKey;
    for (const row of allRows) {
      if (row.dateKey < earliest) earliest = row.dateKey;
      if (row.dateKey > latest) latest = row.dateKey;
    }

    const endDate = todayDate && todayDate > latest ? todayDate : latest;
    const startDate =
      selectedRange === "all" ? earliest : addDaysToKey(endDate, -(Number(selectedRange) - 1));
    const spanDays = Math.max(1, diffDateKeys(startDate, endDate) + 1);
    const includeYear = startDate.slice(0, 4) !== endDate.slice(0, 4);

    const prevEndDate = selectedRange === "all" ? "" : addDaysToKey(startDate, -1);
    const prevStartDate =
      selectedRange === "all" ? "" : addDaysToKey(prevEndDate, -(spanDays - 1));

    return { startDate, endDate, prevStartDate, prevEndDate, spanDays, includeYear };
  }, [allRows, selectedRange, todayDate]);

  const rangeRows = useMemo(() => {
    if (!dateBounds.startDate || !dateBounds.endDate) return [];
    return allRows.filter(
      (row) => row.dateKey >= dateBounds.startDate && row.dateKey <= dateBounds.endDate
    );
  }, [allRows, dateBounds.endDate, dateBounds.startDate]);

  // 等长上一周期聚合（用于环比涨跌胶囊）
  const previousPeriodSummary = useMemo(() => {
    if (!dateBounds.prevStartDate || !dateBounds.prevEndDate) {
      return { expense: 0, count: 0, payment: 0, hasPrev: false };
    }
    let expense = 0;
    let count = 0;
    let payment = 0;
    for (const row of allRows) {
      if (row.dateKey < dateBounds.prevStartDate || row.dateKey > dateBounds.prevEndDate) continue;
      if (selectedShop !== "all" && row.shopName !== selectedShop) continue;
      if (selectedPlatform !== "all" && row.platform !== selectedPlatform) continue;
      expense += row.expense;
      count += row.count;
      payment += row.payment;
    }
    return { expense, count, payment, hasPrev: count > 0 || Math.abs(expense) > 0.005 };
  }, [allRows, dateBounds.prevEndDate, dateBounds.prevStartDate, selectedPlatform, selectedShop]);

  // 全宽趋势图 + 周期 Hero 汇总（同一事实来源）
  const { trendPoints, activeDaysCount, expenseSummary, orderSummary } = useMemo(() => {
    const scoped = rangeRows.filter((row) => {
      if (selectedShop !== "all" && row.shopName !== selectedShop) return false;
      if (selectedPlatform !== "all" && row.platform !== selectedPlatform) return false;
      return true;
    });

    if (scoped.length === 0) {
      return {
        trendPoints: [] as TrendPoint[],
        activeDaysCount: 0,
        expenseSummary: {
          total: 0,
          diffTotal: 0,
          commissionTotal: 0,
          paymentTotal: 0,
          receivedTotal: 0,
          avg: 0,
          avgPayment: 0,
          avgPerOrder: 0,
          lossRate: 0,
          recoveryRate: 0,
          max: 0,
          min: 0,
          peakIndex: -1,
          hasVariance: false,
          hasNegative: false,
        },
        orderSummary: {
          total: 0,
          avg: 0,
          max: 0,
        },
      };
    }

    type MutableBucket = {
      payment: number;
      received: number;
      commission: number;
      expense: number;
      count: number;
      shopMap: Map<string, TrendBreakdownRow>;
      platformMap: Map<string, TrendBreakdownRow>;
    };

    const byDate = new Map<string, MutableBucket>();
    for (const row of scoped) {
      let bucket = byDate.get(row.dateKey);
      if (!bucket) {
        bucket = {
          payment: 0,
          received: 0,
          commission: 0,
          expense: 0,
          count: 0,
          shopMap: new Map(),
          platformMap: new Map(),
        };
        byDate.set(row.dateKey, bucket);
      }
      bucket.payment += row.payment;
      bucket.received += row.received;
      bucket.commission += row.commission;
      bucket.expense += row.expense;
      bucket.count += row.count;

      const sRow = bucket.shopMap.get(row.shopName) || {
        name: row.shopName,
        count: 0,
        expense: 0,
        payment: 0,
      };
      sRow.count += row.count;
      sRow.expense += row.expense;
      sRow.payment += row.payment;
      bucket.shopMap.set(row.shopName, sRow);

      const pRow = bucket.platformMap.get(row.platform) || {
        name: row.platform,
        count: 0,
        expense: 0,
        payment: 0,
      };
      pRow.count += row.count;
      pRow.expense += row.expense;
      pRow.payment += row.payment;
      bucket.platformMap.set(row.platform, pRow);
    }

    const shouldFillCalendar = selectedRange !== "all" || dateBounds.spanDays <= 180;
    const keys: string[] = [];
    if (shouldFillCalendar) {
      for (let i = 0; i < dateBounds.spanDays; i++) {
        keys.push(addDaysToKey(dateBounds.startDate, i));
      }
    } else {
      keys.push(...Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b)));
    }

    const points: TrendPoint[] = keys.map((dateKey) => {
      const bucket = byDate.get(dateKey);
      if (!bucket) {
        return {
          dateKey,
          label: formatAxisDate(dateKey, dateBounds.includeYear),
          payment: 0,
          received: 0,
          platformDiff: 0,
          commission: 0,
          expense: 0,
          count: 0,
          shops: [],
          platforms: [],
        };
      }
      return {
        dateKey,
        label: formatAxisDate(dateKey, dateBounds.includeYear),
        payment: bucket.payment,
        received: bucket.received,
        platformDiff: bucket.payment - bucket.received,
        commission: bucket.commission,
        expense: bucket.expense,
        count: bucket.count,
        shops: Array.from(bucket.shopMap.values()).sort((a, b) => b.expense - a.expense),
        platforms: Array.from(bucket.platformMap.values()).sort((a, b) =>
          comparePlatform(a.name, b.name)
        ),
      };
    });

    let totalExpense = 0;
    let diffTotal = 0;
    let commissionTotal = 0;
    let paymentTotal = 0;
    let receivedTotal = 0;
    let totalOrders = 0;
    let maxExpense = -Infinity;
    let minExpense = Infinity;
    let peakIndex = -1;
    let maxOrders = 0;

    points.forEach((pt, idx) => {
      totalExpense += pt.expense;
      diffTotal += pt.platformDiff;
      commissionTotal += pt.commission;
      paymentTotal += pt.payment;
      receivedTotal += pt.received;
      totalOrders += pt.count;
      if (pt.expense > maxExpense) {
        maxExpense = pt.expense;
        peakIndex = idx;
      }
      if (pt.expense < minExpense) {
        minExpense = pt.expense;
      }
      if (pt.count > maxOrders) {
        maxOrders = pt.count;
      }
    });

    const divisor = shouldFillCalendar ? points.length : Math.max(1, byDate.size);
    const hasVariance = Math.abs(maxExpense - minExpense) > 0.005;

    return {
      trendPoints: points,
      activeDaysCount: byDate.size,
      expenseSummary: {
        total: totalExpense,
        diffTotal,
        commissionTotal,
        paymentTotal,
        receivedTotal,
        avg: totalExpense / divisor,
        avgPayment: paymentTotal / divisor,
        avgPerOrder: totalOrders > 0 ? totalExpense / totalOrders : 0,
        lossRate: paymentTotal > 0 ? (totalExpense / paymentTotal) * 100 : 0,
        recoveryRate: paymentTotal > 0 ? (receivedTotal / paymentTotal) * 100 : 0,
        max: Number.isFinite(maxExpense) ? maxExpense : 0,
        min: Number.isFinite(minExpense) ? minExpense : 0,
        peakIndex: hasVariance && maxExpense > 0 ? peakIndex : -1,
        hasVariance,
        hasNegative: minExpense < -0.005,
      },
      orderSummary: {
        total: totalOrders,
        avg: totalOrders / divisor,
        max: maxOrders,
      },
    };
  }, [dateBounds, rangeRows, selectedPlatform, selectedRange, selectedShop]);

  // 环比支出变化率
  const expenseMomPct = useMemo(() => {
    if (!previousPeriodSummary.hasPrev || Math.abs(previousPeriodSummary.expense) < 0.01) {
      return null;
    }
    return (
      ((expenseSummary.total - previousPeriodSummary.expense) /
        Math.abs(previousPeriodSummary.expense)) *
      100
    );
  }, [expenseSummary.total, previousPeriodSummary.expense, previousPeriodSummary.hasPrev]);

  // 分店铺汇总排行
  const shopRankRows = useMemo(() => {
    const map = new Map<string, ShopSummaryRow>();
    for (const row of rangeRows) {
      if (selectedPlatform !== "all" && row.platform !== selectedPlatform) continue;
      const cur = map.get(row.shopName) || {
        shopName: row.shopName,
        count: 0,
        payment: 0,
        received: 0,
        platformDiff: 0,
        commission: 0,
        expense: 0,
        avgCost: 0,
        lossRate: 0,
      };
      cur.count += row.count;
      cur.payment += row.payment;
      cur.received += row.received;
      cur.platformDiff += row.payment - row.received;
      cur.commission += row.commission;
      cur.expense += row.expense;
      map.set(row.shopName, cur);
    }

    const list = Array.from(map.values()).map((item) => ({
      ...item,
      avgCost: item.count > 0 ? item.expense / item.count : 0,
      lossRate: item.payment > 0 ? (item.expense / item.payment) * 100 : 0,
    }));

    list.sort((a, b) => {
      if (shopMetric === "count") return b.count - a.count || b.expense - a.expense;
      if (shopMetric === "payment") return b.payment - a.payment || b.count - a.count;
      return b.expense - a.expense || b.count - a.count;
    });

    return list;
  }, [rangeRows, selectedPlatform, shopMetric]);

  const shopRankTotal = useMemo(() => {
    return shopRankRows.reduce((sum, row) => {
      const val =
        shopMetric === "count" ? row.count : shopMetric === "payment" ? row.payment : row.expense;
      return sum + Math.max(0, val);
    }, 0);
  }, [shopMetric, shopRankRows]);

  const shopRankMax = useMemo(() => {
    return shopRankRows.reduce((max, row) => {
      const val =
        shopMetric === "count" ? row.count : shopMetric === "payment" ? row.payment : row.expense;
      return Math.max(max, Math.max(0, val));
    }, 0);
  }, [shopMetric, shopRankRows]);

  // 分店铺折线趋势（Top 6）
  const shopTrendSeries = useMemo(() => {
    if (shopRankRows.length === 0) {
      return { shops: [] as string[], data: [] as Array<Record<string, string | number>> };
    }

    const baseShops = shopRankRows.slice(0, 6).map((r) => r.shopName);
    if (
      selectedShop !== "all" &&
      !baseShops.includes(selectedShop) &&
      shopRankRows.some((r) => r.shopName === selectedShop)
    ) {
      baseShops[baseShops.length - 1] = selectedShop;
    }

    const shopSet = new Set(baseShops);
    const byDate = new Map<string, Record<string, number>>();
    for (const row of rangeRows) {
      if (selectedPlatform !== "all" && row.platform !== selectedPlatform) continue;
      if (!shopSet.has(row.shopName)) continue;
      const bucket = byDate.get(row.dateKey) || {};
      const val =
        shopMetric === "count"
          ? row.count
          : shopMetric === "payment"
            ? row.payment
            : row.expense;
      bucket[row.shopName] = (bucket[row.shopName] || 0) + val;
      byDate.set(row.dateKey, bucket);
    }

    const shouldFillCalendar = selectedRange !== "all" || dateBounds.spanDays <= 180;
    const keys: string[] = [];
    if (shouldFillCalendar) {
      for (let i = 0; i < dateBounds.spanDays; i++) {
        keys.push(addDaysToKey(dateBounds.startDate, i));
      }
    } else {
      keys.push(...Array.from(byDate.keys()).sort((a, b) => a.localeCompare(b)));
    }

    const data = keys.map((dateKey) => {
      const bucket = byDate.get(dateKey) || {};
      const entry: Record<string, string | number> = {
        dateKey,
        label: formatAxisDate(dateKey, dateBounds.includeYear),
      };
      baseShops.forEach((shopName) => {
        entry[shopName] = bucket[shopName] || 0;
      });
      return entry;
    });

    return { shops: baseShops, data };
  }, [
    dateBounds,
    rangeRows,
    selectedPlatform,
    selectedRange,
    selectedShop,
    shopMetric,
    shopRankRows,
  ]);

  const activeFocusedShop = useMemo(() => {
    if (focusedTrendShop && shopTrendSeries.shops.includes(focusedTrendShop)) {
      return focusedTrendShop;
    }
    if (selectedShop !== "all" && shopTrendSeries.shops.includes(selectedShop)) {
      return selectedShop;
    }
    return null;
  }, [focusedTrendShop, selectedShop, shopTrendSeries.shops]);

  // 平台分布汇总 + 环形图数据
  const platformRows = useMemo(() => {
    const map = new Map<string, PlatformSummaryRow>();
    for (const row of rangeRows) {
      if (selectedShop !== "all" && row.shopName !== selectedShop) continue;
      const cur = map.get(row.platform) || {
        platform: row.platform,
        count: 0,
        payment: 0,
        received: 0,
        platformDiff: 0,
        commission: 0,
        expense: 0,
        avgCost: 0,
        lossRate: 0,
      };
      cur.count += row.count;
      cur.payment += row.payment;
      cur.received += row.received;
      cur.platformDiff += row.payment - row.received;
      cur.commission += row.commission;
      cur.expense += row.expense;
      map.set(row.platform, cur);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        avgCost: item.count > 0 ? item.expense / item.count : 0,
        lossRate: item.payment > 0 ? (item.expense / item.payment) * 100 : 0,
      }))
      .sort((a, b) => {
        if (platformMetric === "count") {
          return b.count - a.count || comparePlatform(a.platform, b.platform);
        }
        return b.expense - a.expense || comparePlatform(a.platform, b.platform);
      });
  }, [platformMetric, rangeRows, selectedShop]);

  const platformTotals = useMemo(() => {
    return platformRows.reduce(
      (acc, row) => ({
        count: acc.count + row.count,
        expense: acc.expense + row.expense,
        positiveExpense: acc.positiveExpense + Math.max(0, row.expense),
      }),
      { count: 0, expense: 0, positiveExpense: 0 }
    );
  }, [platformRows]);

  const donutData = useMemo(() => {
    return platformRows
      .map((row) => ({
        ...row,
        value: platformMetric === "count" ? row.count : Math.max(0, row.expense),
        color: getPlatformColor(row.platform),
      }))
      .filter((row) => row.value > 0);
  }, [platformMetric, platformRows]);

  const donutTotal =
    platformMetric === "count" ? platformTotals.count : platformTotals.positiveExpense;

  const costStructure = useMemo(() => {
    const diff = expenseSummary.diffTotal;
    const comm = expenseSummary.commissionTotal;
    const posDiff = Math.max(0, diff);
    const posComm = Math.max(0, comm);
    const denom = posDiff + posComm;
    return {
      diff,
      comm,
      diffPct: denom > 0 ? (posDiff / denom) * 100 : 0,
      commPct: denom > 0 ? (posComm / denom) * 100 : 0,
      hasData: orderSummary.total > 0,
    };
  }, [expenseSummary.commissionTotal, expenseSummary.diffTotal, orderSummary.total]);

  // 概况 Hero 派生数据
  const heroExpenseParts = splitMoneyParts(expenseSummary.total);
  const todayDiff = stats.todayPayment - stats.todayReceived;
  const todayVsYesterdayOrders = stats.todayOrderCount - stats.yesterdayOrderCount;
  const todayProgressPct =
    stats.todayPlanItemCount > 0
      ? Math.min(100, Math.round((stats.todayOrderCount / stats.todayPlanItemCount) * 100))
      : stats.todayOrderCount > 0
        ? 100
        : 0;
  const isTodayCompleted =
    stats.todayPlanItemCount > 0 && stats.todayOrderCount >= stats.todayPlanItemCount;
  const monthExpenseShare =
    stats.expense > 0 ? Math.min(100, Math.max(0, (stats.monthExpense / stats.expense) * 100)) : 0;

  const productByShop = dashboardData?.brushProductCountByShop || [];
  const visibleProductShops = productByShop.slice(0, 3);
  const extraProductShops = Math.max(0, productByShop.length - visibleProductShops.length);
  const todayShopProgress = dashboardData?.todayShopProgress || [];

  const rangeLabel = selectedRange === "all" ? "全部历史" : `近 ${selectedRange} 天`;
  const contextLabel = `${selectedShop === "all" ? "全部店铺" : selectedShop} · ${selectedPlatform === "all" ? "全部平台" : selectedPlatform} · ${rangeLabel}`;

  const useCustomBarShape = trendPoints.length <= 90;
  const barFillId = `${chartUid}-order-bar`;
  const expenseStrokeId = `${chartUid}-expense-stroke`;
  const expenseFillId = `${chartUid}-expense-fill`;
  const expenseGlowId = `${chartUid}-expense-glow`;

  const handleToggleShop = (shopName: string) => {
    setSelectedShop((prev) => (prev === shopName ? "all" : shopName));
    setFocusedTrendShop(null);
  };

  const handleTogglePlatform = (platform: string) => {
    setSelectedPlatform((prev) => (prev === platform ? "all" : platform));
  };

  if (userLoading || (isLoading && !dashboardData)) {
    return <BrushCenterSkeleton />;
  }

  if (!canManageBrush) {
    return (
      <div className="py-24 text-center">
        <div className="mx-auto mb-5 flex h-18 w-18 items-center justify-center rounded-full bg-muted/30">
          <Sparkles size={32} className="text-muted-foreground/45" />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">暂无刷单权限</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          您当前没有刷单中心相关权限，请联系管理员开通。
        </p>
      </div>
    );
  }

  if (errorMessage && !dashboardData) {
    return (
      <div
        className={cn(
          CARD_CLASS,
          "flex flex-col items-center justify-center gap-3 px-6 py-20 text-center"
        )}
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-rose-500">
          <AlertCircle size={22} />
        </div>
        <div className="text-base font-bold text-foreground">刷单数据加载失败</div>
        <p className="max-w-sm text-xs text-muted-foreground">{errorMessage}</p>
        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          className="mt-1 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90 active:scale-95"
        >
          <RefreshCw size={13} />
          <span>重新加载</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* 1. 顶部工作台 Header + 快捷入口 + 主看板同款系统同步胶囊 */}
      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
              刷单中心
            </h1>
            <p className="mt-0.5 text-xs text-muted-foreground sm:text-[13px]">
              排期执行、资金流水与多店成本复盘
            </p>
          </div>

          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={isLoading}
            aria-label="刷新刷单数据"
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] sm:hidden"
          >
            <RefreshCw size={14} className={cn(isLoading && "animate-spin")} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
          <Link
            href="/brush-products"
            className="inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:border-black/15 hover:bg-black/[0.02] active:scale-[0.98] dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] sm:px-4"
          >
            <Tags size={13.5} className="shrink-0 text-sky-500" />
            <span className="truncate">商品池</span>
            <span className="hidden rounded-full bg-black/[0.05] px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.08] sm:inline-block">
              {formatInt(stats.brushProductCount)}
            </span>
          </Link>
          <Link
            href="/brush-plans"
            className="inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:border-black/15 hover:bg-black/[0.02] active:scale-[0.98] dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] sm:px-4"
          >
            <CalendarCheck size={13.5} className="shrink-0 text-amber-500" />
            <span className="truncate">安排表</span>
            {stats.todayPlanItemCount > 0 ? (
              <span className="hidden rounded-full bg-amber-500/12 px-1.5 py-0.2 font-mono text-[10px] font-bold tabular-nums text-amber-700 dark:text-amber-300 sm:inline-block">
                {formatInt(stats.todayPlanItemCount)}
              </span>
            ) : null}
          </Link>
          <Link
            href="/brush-orders"
            className="inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/20 transition-opacity hover:opacity-92 active:scale-[0.98] sm:px-4.5"
          >
            <PenSquare size={13.5} className="shrink-0" />
            <span className="truncate">去录单</span>
          </Link>

          {/* 主看板同款系统同步胶囊 */}
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            disabled={isLoading}
            className="hidden h-9.5 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-black/8 bg-white px-3.5 text-left transition-colors hover:border-black/15 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 sm:inline-flex"
          >
            <RefreshCw
              size={12.5}
              className={cn(
                "shrink-0",
                isLoading
                  ? "animate-spin text-primary"
                  : "text-emerald-500 dark:text-emerald-400"
              )}
            />
            <span className="flex flex-col leading-none">
              <span className="text-[9px] font-bold tracking-[0.08em] text-muted-foreground">
                {isLoading ? "同步中..." : "系统同步"}
              </span>
              <span className="mt-0.5 font-mono text-[10.5px] font-semibold tabular-nums text-foreground/85">
                {lastSynced && !isLoading ? formatSyncTime(lastSynced) : "点击刷新"}
              </span>
            </span>
          </button>
        </div>
      </header>

      {/* 2. 全局筛选控制栏（统一驱动全页所有指标与图表） */}
      <section className={cn(CARD_CLASS, "p-3.5 sm:px-5 sm:py-4")}>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(320px,1.25fr)]">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold tracking-[0.1em] text-muted-foreground">
              店铺范围
            </label>
            <CustomSelect
              value={selectedShop}
              onChange={(val) => {
                setSelectedShop(val);
                setFocusedTrendShop(null);
              }}
              options={shopOptions}
              matchTriggerWidth={false}
              className="h-9.5 w-full"
              triggerClassName="h-full w-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold tracking-[0.1em] text-muted-foreground">
              平台范围
            </label>
            <CustomSelect
              value={selectedPlatform}
              onChange={setSelectedPlatform}
              options={platformOptions}
              matchTriggerWidth={false}
              className="h-9.5 w-full"
              triggerClassName="h-full w-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
            />
          </div>
          <div className="col-span-2 space-y-1.5 lg:col-span-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold tracking-[0.1em] text-muted-foreground">
                统计周期
              </label>
              {dateBounds.startDate && dateBounds.endDate ? (
                <span className="font-mono text-[10.5px] font-semibold tabular-nums text-muted-foreground">
                  {formatAxisDate(dateBounds.startDate, dateBounds.includeYear)} ~{" "}
                  {formatAxisDate(dateBounds.endDate, dateBounds.includeYear)}
                  <span className="ml-1.5 font-sans font-bold text-primary">
                    {dateBounds.spanDays} 天
                  </span>
                </span>
              ) : null}
            </div>
            <div
              role="group"
              aria-label="选择统计周期"
              className="grid h-9.5 w-full grid-cols-5 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04]"
            >
              {RANGE_OPTIONS.map((option) => {
                const active = selectedRange === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setSelectedRange(option.value)}
                    className={cn(
                      "inline-flex h-8 cursor-pointer items-center justify-center rounded-full px-2 text-xs font-bold whitespace-nowrap transition-colors",
                      active
                        ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 非阻塞刷新错误提示 */}
      {errorMessage ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/[0.06] px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle size={14} />
            {errorMessage}（当前展示上次缓存数据）
          </span>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="cursor-pointer rounded-full border border-rose-500/30 px-2.5 py-0.5 font-bold hover:bg-rose-500/10"
          >
            重试
          </button>
        </div>
      ) : null}

      <div
        className={cn(
          "space-y-4 sm:space-y-5 transition-opacity duration-200",
          isLoading && "opacity-65"
        )}
      >
        {/* 3. 旗舰「资金概况」Hero 卡片（对标主看板经营概况） */}
        <section className={cn(CARD_CLASS, "relative p-3.5 sm:p-5 lg:p-6")}>
          {/* 克制顶部双角环境微光晕 */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-clip rounded-[inherit]"
          >
            <div className="absolute -left-16 -top-16 h-52 w-72 rounded-full bg-rose-500/[0.055] blur-3xl dark:bg-rose-500/[0.10]" />
            <div className="absolute -right-20 -top-20 h-52 w-60 rounded-full bg-sky-500/[0.045] blur-3xl dark:bg-sky-400/[0.08]" />
          </div>

          {/* 顶栏标题 + 单一核心状态提示（严格单行不堆叠） */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-md bg-rose-500/12 text-rose-600 dark:text-rose-400">
                <Wallet className="h-3.5 w-3.5" />
              </span>
              <span className="shrink-0 whitespace-nowrap text-[11px] font-black tracking-[0.14em] text-muted-foreground">
                资金概况
              </span>
              <span className="hidden truncate rounded-full bg-black/[0.035] px-2.5 py-0.5 text-[10.5px] font-semibold text-muted-foreground dark:bg-white/[0.055] sm:inline-block">
                {contextLabel}
              </span>
            </div>

            <div className="shrink-0">
              {isTodayCompleted ? (
                <Link
                  href="/brush-plans"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 transition-colors hover:bg-emerald-500/18 dark:text-emerald-400"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  今日已达标
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1 whitespace-nowrap font-mono text-[11px] tabular-nums text-muted-foreground">
                  <span className="font-sans text-[10.5px]">单均</span>
                  <strong className="font-bold text-foreground">
                    {formatMoney(expenseSummary.avgPerOrder)}
                  </strong>
                </span>
              )}
            </div>
          </div>

          {/* 主行：左侧周期总支出 Hero + 右侧资金流水三要素通透面板 */}
          <div className="relative z-10 mt-3.5 grid gap-3.5 sm:mt-4 lg:grid-cols-[minmax(300px,auto)_minmax(0,1fr)] lg:items-center lg:gap-6">
            {/* 左侧超大主数字 */}
            <div className="min-w-0 lg:min-w-[320px] lg:border-r lg:border-black/6 lg:pr-6 dark:lg:border-white/8">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-muted-foreground/85">
                {selectedShop !== "all" || selectedPlatform !== "all" ? (
                  <span className="font-semibold text-foreground/75 sm:hidden">
                    {[
                      selectedShop !== "all" ? selectedShop : null,
                      selectedPlatform !== "all" ? selectedPlatform : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}{" "}
                    ·
                  </span>
                ) : null}
                <span>{selectedRange === "all" ? "历史累计综合支出" : `${rangeLabel}综合支出`}</span>
                {activeDaysCount > 0 ? (
                  <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground/65">
                    · {activeDaysCount}天有单
                  </span>
                ) : null}
              </div>

              <div className="mt-1.5 flex items-baseline font-mono tabular-nums">
                <span
                  className={cn(
                    "mr-1 text-xl font-bold sm:text-2xl",
                    expenseSummary.total > 0
                      ? "text-rose-500 dark:text-rose-400"
                      : expenseSummary.total < 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-muted-foreground/70"
                  )}
                >
                  {expenseSummary.total > 0 ? "-¥" : expenseSummary.total < 0 ? "+¥" : "¥"}
                </span>
                <h2
                  className={cn(
                    "text-[36px] leading-none font-black tracking-[-0.03em] sm:text-[42px] lg:text-[46px]",
                    expenseSummary.total > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : expenseSummary.total < 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-foreground"
                  )}
                >
                  {heroExpenseParts.intPart}
                </h2>
                <span
                  className={cn(
                    "text-xl font-bold sm:text-2xl",
                    expenseSummary.total > 0
                      ? "text-rose-500/70 dark:text-rose-400/70"
                      : "text-muted-foreground/60"
                  )}
                >
                  .{heroExpenseParts.decPart}
                </span>
              </div>

              {/* 轻量行内副指标带（仅保留 1 颗无框微底主标，消除胶囊扎堆） */}
              <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tabular-nums">
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 font-bold text-rose-600 dark:text-rose-400">
                  <span className="font-sans text-[10px] font-medium opacity-85">损耗</span>
                  {expenseSummary.lossRate.toFixed(1)}%
                </span>

                {expenseMomPct !== null ? (
                  <span
                    title={`上个等长周期支出 ${formatExpense(previousPeriodSummary.expense)}`}
                    className={cn(
                      "inline-flex items-center gap-0.5 font-bold",
                      expenseMomPct <= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    )}
                  >
                    {expenseMomPct <= 0 ? (
                      <ArrowDownRight size={12} />
                    ) : (
                      <ArrowUpRight size={12} />
                    )}
                    <span className="font-sans text-[10px] font-medium opacity-80">环比</span>
                    {Math.abs(expenseMomPct).toFixed(1)}%
                  </span>
                ) : null}

                <span aria-hidden="true" className="text-muted-foreground/25">
                  |
                </span>

                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <span className="font-sans text-[10.5px]">日均</span>
                  <strong className="font-bold text-foreground">
                    {formatMoney(expenseSummary.avg)}
                  </strong>
                </span>
              </div>
            </div>

            {/* 右侧：资金流水三要素通透渐变面板 */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-black/6 bg-gradient-to-b from-black/[0.015] to-black/[0.03] p-2.5 dark:border-white/8 dark:from-white/[0.028] dark:to-white/[0.01] sm:gap-4 sm:p-4 lg:px-5 lg:py-4">
              {/* 刷单实付 */}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground sm:text-[11px]">
                  <span className="truncate whitespace-nowrap">刷单实付</span>
                  <span className="hidden shrink-0 rounded-md bg-sky-500/12 px-1.5 py-px font-mono text-[9px] leading-tight font-bold text-sky-700 sm:inline-flex dark:text-sky-300">
                    {formatInt(orderSummary.total)}单
                  </span>
                </div>
                <div className="mt-1.5 truncate font-mono text-[13px] leading-tight font-black tracking-tight text-foreground tabular-nums sm:text-xl lg:text-[22px]">
                  {formatMoney(expenseSummary.paymentTotal)}
                </div>
                <div
                  aria-hidden="true"
                  className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8"
                >
                  <div
                    className={cn(
                      "h-full rounded-full bg-sky-500/75 transition-[width] duration-300",
                      expenseSummary.paymentTotal > 0 ? "w-full" : "w-0"
                    )}
                  />
                </div>
                <div className="mt-1.5 truncate font-mono text-[9.5px] tabular-nums text-muted-foreground/80 sm:text-[10.5px]">
                  <span className="font-sans">
                    日均<span className="hidden sm:inline">流水</span>
                  </span>{" "}
                  {formatMoney(expenseSummary.avgPayment)}
                </div>
              </div>

              {/* 平台回款 */}
              <div className="min-w-0 border-l border-black/6 pl-2 dark:border-white/7 sm:pl-4">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground sm:text-[11px]">
                  <span className="truncate whitespace-nowrap">平台回款</span>
                  {expenseSummary.paymentTotal > 0 ? (
                    <span className="hidden shrink-0 rounded-md bg-emerald-500/12 px-1.5 py-px font-mono text-[9px] leading-tight font-bold text-emerald-700 sm:inline-flex dark:text-emerald-400">
                      {expenseSummary.recoveryRate.toFixed(1)}%
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 truncate font-mono text-[13px] leading-tight font-black tracking-tight text-emerald-600 tabular-nums dark:text-emerald-400 sm:text-xl lg:text-[22px]">
                  {formatMoney(expenseSummary.receivedTotal)}
                </div>
                <div
                  aria-hidden="true"
                  className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8"
                >
                  <div
                    className="h-full rounded-full bg-emerald-500/75 transition-[width] duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(0, expenseSummary.recoveryRate))}%`,
                    }}
                  />
                </div>
                <div className="mt-1.5 truncate font-mono text-[9.5px] tabular-nums text-muted-foreground/80 sm:text-[10.5px]">
                  <span className="font-sans">
                    差额<span className="hidden sm:inline">扣点</span>
                  </span>{" "}
                  {formatMoney(expenseSummary.diffTotal)}
                </div>
              </div>

              {/* 佣金 + 差额 */}
              <div className="min-w-0 border-l border-black/6 pl-2 dark:border-white/7 sm:pl-4">
                <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground sm:text-[11px]">
                  <span className="truncate whitespace-nowrap">刷单佣金</span>
                  {costStructure.hasData ? (
                    <span className="hidden shrink-0 rounded-md bg-amber-500/12 px-1.5 py-px font-mono text-[9px] leading-tight font-bold text-amber-700 sm:inline-flex dark:text-amber-300">
                      {costStructure.commPct.toFixed(0)}%
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 truncate font-mono text-[13px] leading-tight font-black tracking-tight text-amber-600 tabular-nums dark:text-amber-400 sm:text-xl lg:text-[22px]">
                  {formatMoney(expenseSummary.commissionTotal)}
                </div>
                <div
                  aria-hidden="true"
                  className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8"
                >
                  <div
                    className="h-full rounded-full bg-amber-500/80 transition-[width] duration-300"
                    style={{ width: `${Math.min(100, costStructure.commPct)}%` }}
                  />
                </div>
                <div className="mt-1.5 truncate font-mono text-[9.5px] tabular-nums text-muted-foreground/80 sm:text-[10.5px]">
                  <span className="font-sans">
                    单均<span className="hidden sm:inline">佣金</span>
                  </span>{" "}
                  {formatMoney(
                    orderSummary.total > 0
                      ? expenseSummary.commissionTotal / orderSummary.total
                      : 0
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 底部 4 项轻量分层拆解微栏（今日执行 / 今日支出 / 本月累计 / 商品池） */}
          <div className="relative z-10 mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:gap-3 lg:grid-cols-4">
            {/* 今日进度 */}
            <Link
              href="/brush-plans"
              className={cn(
                SUB_CARD_CLASS,
                "group hover:border-sky-500/25 dark:hover:border-sky-400/25"
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-bold text-muted-foreground">
                  <span className="size-1.5 shrink-0 rounded-full bg-sky-500" />
                  今日进度
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-mono text-[10px] font-bold tabular-nums">
                  {stats.todayPlanItemCount > 0 ? (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-px",
                        isTodayCompleted
                          ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                          : "bg-sky-500/12 text-sky-700 dark:text-sky-300"
                      )}
                    >
                      {todayProgressPct}%
                    </span>
                  ) : todayVsYesterdayOrders !== 0 ? (
                    <span className="text-muted-foreground/80">
                      较昨{" "}
                      {todayVsYesterdayOrders > 0
                        ? `+${todayVsYesterdayOrders}`
                        : todayVsYesterdayOrders}
                    </span>
                  ) : null}
                  <ArrowUpRight
                    size={11}
                    className="hidden text-muted-foreground opacity-0 transition-opacity group-hover:opacity-75 sm:inline"
                  />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-[19px] leading-none font-black text-foreground sm:text-xl">
                  {formatInt(stats.todayOrderCount)}
                </span>
                {stats.todayPlanItemCount > 0 ? (
                  <span className="text-xs font-bold text-muted-foreground/75">
                    / {formatInt(stats.todayPlanItemCount)}
                  </span>
                ) : null}
                <span className="font-sans text-[11px] font-semibold text-muted-foreground">
                  单
                </span>
              </div>
              <div className="mt-2.5 h-[3px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-300",
                    isTodayCompleted ? "bg-emerald-500" : "bg-sky-500"
                  )}
                  style={{ width: `${todayProgressPct}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-tight text-muted-foreground/80 sm:text-[10.5px]">
                {stats.todayPlanItemCount > 0 ? (
                  <>
                    <span className="whitespace-nowrap">
                      <span className="hidden sm:inline">覆盖 </span>
                      {stats.todayShopCount} 店
                    </span>
                    {stats.todayPlanDoneCount > 0 ? (
                      <>
                        <span className="opacity-35">·</span>
                        <span className="whitespace-nowrap">
                          已勾 {formatInt(stats.todayPlanDoneCount)} 单
                        </span>
                      </>
                    ) : null}
                  </>
                ) : stats.yesterdayOrderCount > 0 ? (
                  <span>昨日录单 {formatInt(stats.yesterdayOrderCount)} 笔</span>
                ) : (
                  <span>今日暂未安排计划</span>
                )}
              </div>
            </Link>

            {/* 今日支出 */}
            <Link
              href="/brush-orders"
              className={cn(
                SUB_CARD_CLASS,
                "group hover:border-rose-500/25 dark:hover:border-rose-400/25"
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-bold text-muted-foreground">
                  <span className="size-1.5 shrink-0 rounded-full bg-rose-500" />
                  今日支出
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-mono text-[10px] font-semibold tabular-nums text-muted-foreground/80">
                  {stats.todayOrderCount > 0 ? (
                    <>
                      <span className="sm:hidden">
                        ¥{(stats.todayExpense / stats.todayOrderCount).toFixed(1)}/单
                      </span>
                      <span className="hidden sm:inline">
                        单均 {formatMoney(stats.todayExpense / stats.todayOrderCount)}
                      </span>
                    </>
                  ) : (
                    "今日"
                  )}
                  <ArrowUpRight
                    size={11}
                    className="hidden opacity-0 transition-opacity group-hover:opacity-75 sm:inline"
                  />
                </span>
              </div>
              <div
                className={cn(
                  "mt-2 truncate font-mono text-[19px] leading-none font-black tabular-nums sm:text-xl",
                  stats.todayExpense > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-foreground"
                )}
              >
                {formatExpense(stats.todayExpense)}
              </div>
              {/* 移动端分两行清晰展示，避免截断；sm+ 恢复单行 */}
              <div className="mt-2 space-y-0.5 font-mono text-[10px] leading-tight tabular-nums text-muted-foreground/85 sm:hidden">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-sans text-muted-foreground/75">差额</span>
                  <span>{formatMoney(todayDiff)}</span>
                </div>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-sans text-muted-foreground/75">佣金</span>
                  <span>{formatMoney(stats.todayCommission)}</span>
                </div>
              </div>
              <div className="mt-2 hidden truncate font-mono text-[10.5px] tabular-nums text-muted-foreground/85 sm:block">
                <span className="font-sans">差额</span> {formatMoney(todayDiff)}{" "}
                <span className="opacity-40">·</span>{" "}
                <span className="font-sans">佣金</span> {formatMoney(stats.todayCommission)}
              </div>
              <div className="mt-1 hidden truncate font-mono text-[10px] tabular-nums text-muted-foreground/65 sm:block">
                {stats.yesterdayExpense > 0
                  ? `昨日 ${formatExpense(stats.yesterdayExpense)}`
                  : `实付 ${formatMoney(stats.todayPayment)}`}
              </div>
            </Link>

            {/* 本月累计 */}
            <Link
              href="/brush-orders"
              className={cn(
                SUB_CARD_CLASS,
                "group hover:border-amber-500/25 dark:hover:border-amber-400/25"
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-bold text-muted-foreground">
                  <span className="size-1.5 shrink-0 rounded-full bg-amber-500" />
                  本月累计
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-mono text-[10px] font-semibold tabular-nums text-muted-foreground/80">
                  {formatInt(stats.monthOrderCount)} 单
                  <ArrowUpRight
                    size={11}
                    className="hidden opacity-0 transition-opacity group-hover:opacity-75 sm:inline"
                  />
                </span>
              </div>
              <div className="mt-2 truncate font-mono text-[19px] leading-none font-black tabular-nums text-foreground sm:text-xl">
                {formatExpense(stats.monthExpense)}
              </div>
              <div className="mt-2.5 h-[3px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-amber-500/80"
                  style={{ width: `${monthExpenseShare}%` }}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 font-mono text-[10px] leading-tight tabular-nums text-muted-foreground/80 sm:hidden">
                <span className="font-sans text-muted-foreground/75">
                  累计 {formatInt(stats.orderCount)}单
                </span>
                <span>{formatExpense(stats.expense)}</span>
              </div>
              <div className="mt-1.5 hidden truncate font-mono text-[10.5px] tabular-nums text-muted-foreground/80 sm:block">
                <span className="font-sans">历史总计</span> {formatInt(stats.orderCount)} 单 ·{" "}
                {formatExpense(stats.expense)}
              </div>
            </Link>

            {/* 刷单商品池 */}
            <Link
              href="/brush-products"
              className={cn(
                SUB_CARD_CLASS,
                "group hover:border-emerald-500/25 dark:hover:border-emerald-400/25"
              )}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] font-bold text-muted-foreground">
                  <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
                  商品池
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap font-mono text-[10px] font-semibold tabular-nums text-muted-foreground/80">
                  {productByShop.length > 0 ? `${productByShop.length} 店` : "管理"}
                  <ArrowUpRight
                    size={11}
                    className="hidden opacity-0 transition-opacity group-hover:opacity-75 sm:inline"
                  />
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-[19px] leading-none font-black text-foreground sm:text-xl">
                  {formatInt(stats.brushProductCount)}
                </span>
                <span className="font-sans text-[11px] font-semibold text-muted-foreground">
                  件
                </span>
              </div>
              {visibleProductShops.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {visibleProductShops.map((shop) => (
                    <span
                      key={shop.shopName}
                      className="inline-flex max-w-full items-center gap-1 rounded-full bg-black/[0.045] px-1.5 py-px text-[10px] font-medium text-foreground/80 dark:bg-white/[0.065]"
                    >
                      <span className="max-w-[58px] truncate">{shop.shopName}</span>
                      <span className="font-mono text-[9.5px] font-bold tabular-nums text-muted-foreground">
                        {shop.count}
                      </span>
                    </span>
                  ))}
                  {extraProductShops > 0 ? (
                    <span className="rounded-full bg-black/[0.045] px-1.5 py-px font-mono text-[9.5px] font-semibold text-muted-foreground dark:bg-white/[0.065]">
                      +{extraProductShops}
                    </span>
                  ) : null}
                </div>
              ) : (
                <div className="mt-2 text-[10.5px] text-muted-foreground/80">在池可用刷单商品</div>
              )}
            </Link>
          </div>

          {/* 今日各店执行细条（仅今日有排单或录单时展示，点击可联动聚焦店铺） */}
          {todayShopProgress.length > 0 ? (
            <div className="relative z-10 mt-3.5 border-t border-black/[0.055] pt-3 dark:border-white/[0.065]">
              <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-muted-foreground">今日分店执行进度</span>
                <span className="text-[10.5px] text-muted-foreground/70">点击店铺联动筛选</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {todayShopProgress.map((item) => {
                  const pct =
                    item.planned > 0
                      ? Math.min(100, Math.round((item.recorded / item.planned) * 100))
                      : item.recorded > 0
                        ? 100
                        : 0;
                  const done = item.planned > 0 && item.recorded >= item.planned;
                  const isSelected = selectedShop === item.shopName;
                  return (
                    <button
                      key={item.shopName}
                      type="button"
                      onClick={() => handleToggleShop(item.shopName)}
                      className={cn(
                        "cursor-pointer rounded-xl border px-3 py-2 text-left transition-colors",
                        isSelected
                          ? "border-black/15 bg-black/[0.055] dark:border-white/20 dark:bg-white/[0.09]"
                          : "border-black/[0.05] bg-white/70 hover:bg-black/[0.025] dark:border-white/[0.06] dark:bg-white/[0.025] dark:hover:bg-white/[0.055]"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="min-w-0 truncate font-bold text-foreground">
                          {item.shopName}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-foreground/85">
                          {item.planned > 0
                            ? `${formatInt(item.recorded)}/${formatInt(item.planned)}单`
                            : `${formatInt(item.recorded)}单`}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                          <div
                            className={cn(
                              "h-full rounded-full",
                              done
                                ? "bg-emerald-500"
                                : item.recorded > 0
                                  ? "bg-sky-500"
                                  : "bg-amber-500/50"
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span
                          className={cn(
                            "shrink-0 font-mono text-[10px] font-semibold tabular-nums",
                            item.expense > 0
                              ? "text-rose-600 dark:text-rose-400"
                              : "text-muted-foreground/70"
                          )}
                        >
                          {item.recorded > 0 ? formatExpense(item.expense) : "待录"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </section>

        {/* 4. 全宽双轴极光趋势图：支出与单量趋势 */}
        <section className={cn(CARD_CLASS, "min-w-0 p-3.5 sm:p-5 lg:p-6")}>
          <div className="mb-3 flex items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/10 text-rose-600 dark:bg-rose-400/12 dark:text-rose-400">
                <TrendingUp size={16} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                  支出与单量趋势
                </h2>
                <p className="truncate text-[11px] text-muted-foreground">
                  <span className="hidden sm:inline">每日支出曲线与刷单量对比 · </span>
                  {contextLabel}
                </p>
              </div>
            </div>

            <Link
              href="/brush-orders"
              className="group inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-black/8 bg-white px-3 text-[11px] font-bold text-muted-foreground transition-colors hover:border-black/15 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 sm:text-[11.5px]"
            >
              <span className="hidden sm:inline">订单</span>
              <span>明细</span>
              <ArrowRight
                size={12}
                className="transition-transform group-hover:translate-x-0.5"
              />
            </Link>
          </div>

          {/* 双指标摘要带 + 构成线开关 */}
          {trendPoints.length > 0 ? (
            <div className="mb-2.5 flex flex-col gap-2 border-b border-black/[0.045] pb-3 text-[11px] text-muted-foreground dark:border-white/[0.055] lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-5 lg:gap-y-1.5 lg:pb-2.5">
              <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2.5 sm:gap-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 sm:justify-start">
                  <div className="flex items-baseline gap-2">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-[2.5px] w-3 shrink-0 rounded-full bg-rose-500"
                      />
                      <span className="text-[10.5px] text-muted-foreground/80">支出</span>
                      <strong
                        className={cn(
                          "font-mono text-sm font-black tracking-tight tabular-nums sm:tracking-normal",
                          expenseSummary.total > 0
                            ? "text-rose-600 dark:text-rose-400"
                            : expenseSummary.total < 0
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-foreground"
                        )}
                      >
                        {formatExpense(expenseSummary.total)}
                      </strong>
                    </span>
                    <span aria-hidden="true" className="text-muted-foreground/25">
                      |
                    </span>
                    <span className="font-mono text-[10.5px] tabular-nums">
                      <span className="font-sans text-muted-foreground/80">日均</span>{" "}
                      <strong className="font-bold text-foreground/90">
                        {formatMoney(expenseSummary.avg)}
                      </strong>
                    </span>
                  </div>
                  {expenseSummary.max > 0 ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-500/8 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      <span className="size-1.5 rounded-full bg-rose-500" />
                      峰 {formatMoney(expenseSummary.max)}
                    </span>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowDiffLine((v) => !v)}
                    aria-pressed={showDiffLine}
                    title="点击叠加或隐藏平台差额曲线"
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums transition-colors",
                      showDiffLine
                        ? "bg-teal-500/14 text-teal-700 ring-1 ring-inset ring-teal-500/30 dark:text-teal-300"
                        : "bg-black/[0.03] text-muted-foreground hover:text-foreground dark:bg-white/[0.045]"
                    )}
                  >
                    <span
                      className={cn(
                        "h-[2px] w-2.5 rounded-full bg-teal-500",
                        !showDiffLine && "opacity-45"
                      )}
                    />
                    <span className="font-sans">差额</span>
                    <span>{formatMoney(expenseSummary.diffTotal)}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCommissionLine((v) => !v)}
                    aria-pressed={showCommissionLine}
                    title="点击叠加或隐藏刷单佣金虚线"
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums transition-colors",
                      showCommissionLine
                        ? "bg-amber-500/14 text-amber-700 ring-1 ring-inset ring-amber-500/30 dark:text-amber-300"
                        : "bg-black/[0.03] text-muted-foreground hover:text-foreground dark:bg-white/[0.045]"
                    )}
                  >
                    <span
                      className={cn(
                        "h-[2px] w-2.5 rounded-full",
                        !showCommissionLine && "opacity-45"
                      )}
                      style={{
                        backgroundImage:
                          "repeating-linear-gradient(to right, #f59e0b 0 4px, transparent 4px 6px)",
                      }}
                    />
                    <span className="font-sans">佣金</span>
                    <span>{formatMoney(expenseSummary.commissionTotal)}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 border-t border-black/[0.04] pt-2 dark:border-white/[0.045] lg:border-t-0 lg:pt-0">
                <div className="flex items-baseline gap-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-1.5 shrink-0 rounded-[1.5px] bg-sky-500/75 dark:bg-sky-400/75"
                    />
                    <span className="text-[10.5px] text-muted-foreground/80">单量</span>
                    <strong className="font-mono text-sm font-black tabular-nums text-sky-600 dark:text-sky-400">
                      {formatInt(orderSummary.total)}
                      <span className="ml-0.5 font-sans text-[10px] font-semibold text-muted-foreground">
                        单
                      </span>
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-muted-foreground/25">
                    |
                  </span>
                  <span className="font-mono text-[10.5px] tabular-nums">
                    <span className="font-sans text-muted-foreground/80">日均</span>{" "}
                    <strong className="font-bold text-foreground">
                      {orderSummary.avg.toFixed(1)}
                    </strong>{" "}
                    <span className="font-sans text-[10px] text-muted-foreground">单</span>
                  </span>
                </div>
                {orderSummary.max > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                    <span className="size-1.5 rounded-full bg-sky-500" />
                    峰 {formatInt(orderSummary.max)} 单
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}

          {trendPoints.length === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed border-black/10 px-4 text-center text-xs text-muted-foreground dark:border-white/10 sm:h-76">
              <p>
                {allRows.length === 0
                  ? "还没有刷单订单记录，录入第一笔订单后这里会自动生成趋势图。"
                  : `${rangeLabel}在当前筛选条件下暂无刷单记录`}
              </p>
              {allRows.length > 0 && selectedRange !== "all" ? (
                <button
                  type="button"
                  onClick={() => setSelectedRange("all")}
                  className="cursor-pointer rounded-full border border-black/10 bg-white px-3.5 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] dark:border-white/12 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                >
                  查看全部历史
                </button>
              ) : null}
              {allRows.length === 0 ? (
                <Link
                  href="/brush-orders"
                  className="rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-primary-foreground"
                >
                  前往录单
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="h-68 w-full sm:h-82 [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-tooltip-wrapper]:transition-none! [&_*:focus]:outline-none">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  accessibilityLayer={false}
                  data={trendPoints}
                  margin={{ top: 24, right: 4, left: 0, bottom: 2 }}
                  barCategoryGap="24%"
                >
                  <defs>
                    <linearGradient id={expenseStrokeId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#fb7185" stopOpacity={1} />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity={1} />
                    </linearGradient>
                    <linearGradient id={expenseFillId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.27} />
                      <stop offset="52%" stopColor="#f43f5e" stopOpacity={0.11} />
                      <stop offset="86%" stopColor="#f43f5e" stopOpacity={0.03} />
                      <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.005} />
                    </linearGradient>
                    <linearGradient id={barFillId} x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor="#0ea5e9"
                        stopOpacity={trendPoints.length > 90 ? 0.3 : 0.22}
                      />
                      <stop offset="68%" stopColor="#0ea5e9" stopOpacity={0.075} />
                      <stop offset="100%" stopColor="#0ea5e9" stopOpacity={0.008} />
                    </linearGradient>
                    <filter id={expenseGlowId} x="-8%" y="-60%" width="116%" height="220%">
                      <feDropShadow
                        dx="0"
                        dy="4"
                        stdDeviation="3.5"
                        floodColor="#f43f5e"
                        floodOpacity="0.26"
                      />
                    </filter>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    strokeDasharray="2 5"
                    stroke="rgba(148,163,184,0.16)"
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={28}
                    tickMargin={10}
                    tick={{
                      fill: "var(--muted-foreground)",
                      fillOpacity: 0.72,
                      fontSize: 10.5,
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  <YAxis
                    yAxisId="expense"
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tickMargin={6}
                    tickFormatter={formatCompactCurrencyTick}
                    tick={{
                      fill: "var(--muted-foreground)",
                      fillOpacity: 0.74,
                      fontSize: 10.5,
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  <YAxis
                    yAxisId="count"
                    orientation="right"
                    tickLine={false}
                    axisLine={false}
                    width={40}
                    tickMargin={6}
                    allowDecimals={false}
                    domain={[0, (dataMax: number) => Math.max(4, Math.ceil(dataMax * 1.45))]}
                    tickFormatter={formatCompactOrderTick}
                    tick={{
                      fill: "var(--muted-foreground)",
                      fillOpacity: 0.56,
                      fontSize: 10,
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  {expenseSummary.hasNegative ? (
                    <ReferenceLine
                      yAxisId="expense"
                      y={0}
                      stroke="rgba(148,163,184,0.34)"
                      strokeWidth={1}
                    />
                  ) : null}
                  {trendPoints.length >= 2 && expenseSummary.hasVariance ? (
                    <ReferenceLine
                      yAxisId="expense"
                      y={expenseSummary.avg}
                      stroke="rgba(244,63,94,0.28)"
                      strokeDasharray="4 4"
                      strokeWidth={1}
                    />
                  ) : null}
                  <Tooltip
                    isAnimationActive={false}
                    animationDuration={0}
                    cursor={{
                      stroke: "rgba(148,163,184,0.38)",
                      strokeWidth: 1,
                      strokeDasharray: "3 4",
                    }}
                    allowEscapeViewBox={{ x: true, y: true }}
                    wrapperStyle={{
                      zIndex: 1000,
                      outline: "none",
                      pointerEvents: "none",
                      transition: "none",
                    }}
                    content={<BrushTrendTooltip showShopBreakdown={selectedShop === "all"} />}
                  />
                  <Bar
                    yAxisId="count"
                    dataKey="count"
                    name="刷单量"
                    isAnimationActive={false}
                    maxBarSize={26}
                    fill={`url(#${barFillId})`}
                    radius={useCustomBarShape ? undefined : [1.5, 1.5, 0, 0]}
                    shape={
                      useCustomBarShape
                        ? (barProps: {
                            x?: number;
                            y?: number;
                            width?: number;
                            height?: number;
                          }) => (
                            <MistBarShape
                              x={barProps.x}
                              y={barProps.y}
                              width={barProps.width}
                              height={barProps.height}
                              fillId={barFillId}
                              capColor="#38bdf8"
                            />
                          )
                        : undefined
                    }
                  />
                  <Area
                    yAxisId="expense"
                    type="monotone"
                    dataKey="expense"
                    name="总支出"
                    isAnimationActive={false}
                    stroke={expenseSummary.hasVariance ? `url(#${expenseStrokeId})` : "#f43f5e"}
                    fill={`url(#${expenseFillId})`}
                    strokeWidth={trendPoints.length > 60 ? 1.65 : 2.3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    filter={expenseSummary.hasVariance ? `url(#${expenseGlowId})` : undefined}
                    baseValue={0}
                    dot={(dotProps) => {
                      const { key, ...rest } = dotProps;
                      return (
                        <ExpensePeakDot
                          key={key}
                          {...rest}
                          peakIndex={expenseSummary.peakIndex}
                          totalLength={trendPoints.length}
                        />
                      );
                    }}
                    activeDot={<ExpenseActiveDot />}
                  />
                  {showDiffLine ? (
                    <Line
                      yAxisId="expense"
                      type="monotone"
                      dataKey="platformDiff"
                      name="平台差额"
                      isAnimationActive={false}
                      stroke="#14b8a6"
                      strokeWidth={1.65}
                      dot={false}
                      activeDot={{ r: 3, strokeWidth: 0, fill: "#14b8a6" }}
                    />
                  ) : null}
                  {showCommissionLine ? (
                    <Line
                      yAxisId="expense"
                      type="monotone"
                      dataKey="commission"
                      name="刷单佣金"
                      isAnimationActive={false}
                      stroke="#f59e0b"
                      strokeWidth={1.55}
                      strokeDasharray="5 4"
                      dot={false}
                      activeDot={{ r: 3, strokeWidth: 0, fill: "#f59e0b" }}
                    />
                  ) : null}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* 5. 双栏联动分析：分店铺对比 + 平台分布（含环形甜甜圈图） */}
        <div className="grid grid-cols-1 items-stretch gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.18fr)_minmax(0,0.92fr)]">
          {/* 左卡：分店铺对比 */}
          <section className={cn(CARD_CLASS, "flex min-w-0 flex-col p-4 sm:p-5 lg:p-6")}>
            <div className="mb-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-400/12 dark:text-emerald-400">
                  <Store size={16} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-black tracking-tight text-foreground sm:text-lg">
                    分店铺对比
                  </h2>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {selectedPlatform === "all" ? "全部平台" : selectedPlatform} · {rangeLabel}
                    {shopRankRows.length > 0 ? ` · 共 ${shopRankRows.length} 家` : ""}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex h-8 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                  {SHOP_METRIC_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setShopMetric(opt.value)}
                      className={cn(
                        "inline-flex h-7 cursor-pointer items-center justify-center rounded-full px-2.5 text-[11px] font-bold transition-colors",
                        shopMetric === opt.value
                          ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="inline-flex h-8 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                  {(
                    [
                      { value: "rank", label: "排行" },
                      { value: "trend", label: "趋势" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => setShopViewMode(mode.value)}
                      className={cn(
                        "inline-flex h-7 cursor-pointer items-center justify-center rounded-full px-2.5 text-[11px] font-bold transition-colors",
                        shopViewMode === mode.value
                          ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {shopRankRows.length === 0 ? (
              <div className="flex min-h-[240px] flex-1 items-center justify-center rounded-2xl border border-dashed border-black/10 px-4 text-center text-xs text-muted-foreground dark:border-white/10">
                当前时间范围暂无分店铺数据
              </div>
            ) : shopViewMode === "rank" ? (
              <div className="-mx-2 divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {shopRankRows.map((row, index) => {
                  const metricValue =
                    shopMetric === "count"
                      ? row.count
                      : shopMetric === "payment"
                        ? row.payment
                        : row.expense;
                  const sharePct =
                    shopRankTotal > 0 ? (Math.max(0, metricValue) / shopRankTotal) * 100 : 0;
                  const barPct =
                    shopRankMax > 0 ? (Math.max(0, metricValue) / shopRankMax) * 100 : 0;
                  const isSelected = selectedShop === row.shopName;
                  const isDimmed = selectedShop !== "all" && !isSelected;

                  const barColorClass =
                    shopMetric === "count"
                      ? "bg-sky-500/80 dark:bg-sky-400/80"
                      : shopMetric === "payment"
                        ? "bg-emerald-500/80 dark:bg-emerald-400/80"
                        : "bg-rose-500/80 dark:bg-rose-400/80";

                  return (
                    <button
                      key={row.shopName}
                      type="button"
                      onClick={() => handleToggleShop(row.shopName)}
                      className={cn(
                        "flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors sm:px-3",
                        isSelected
                          ? "bg-black/[0.045] dark:bg-white/[0.075]"
                          : "hover:bg-black/[0.02] dark:hover:bg-white/[0.03]",
                        isDimmed && "opacity-55 hover:opacity-85"
                      )}
                    >
                      <span
                        className={cn(
                          "inline-flex shrink-0 items-center justify-center font-mono text-[11px] font-black tabular-nums",
                          getRankBadgeClass(index)
                        )}
                      >
                        {index + 1}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="truncate text-[13px] font-bold text-foreground">
                              {row.shopName}
                            </span>
                            {row.payment > 0 ? (
                              <span
                                title="损耗率 = 总支出 / 刷单实付"
                                className="hidden shrink-0 rounded-md bg-black/[0.045] px-1.5 py-px font-mono text-[9.5px] font-semibold tabular-nums text-muted-foreground dark:bg-white/[0.065] sm:inline-block"
                              >
                                损 {row.lossRate.toFixed(1)}%
                              </span>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                            <span
                              className={cn(
                                "text-[13.5px] font-black",
                                shopMetric === "count"
                                  ? "text-sky-600 dark:text-sky-400"
                                  : shopMetric === "expense" && row.expense > 0
                                    ? "text-rose-600 dark:text-rose-400"
                                    : "text-foreground"
                              )}
                            >
                              {shopMetric === "count"
                                ? `${formatInt(row.count)} 单`
                                : shopMetric === "payment"
                                  ? formatMoney(row.payment)
                                  : formatExpense(row.expense)}
                            </span>
                            <span className="w-10 text-right text-[10.5px] font-semibold text-muted-foreground/80">
                              {sharePct.toFixed(1)}%
                            </span>
                          </div>
                        </div>

                        <div className="mt-1.5 h-[2.5px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                          <div
                            className={cn("h-full rounded-full", barColorClass)}
                            style={{ width: `${Math.max(barPct, metricValue > 0 ? 2 : 0)}%` }}
                          />
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
                          {shopMetric !== "count" ? (
                            <span>
                              <span className="font-sans">单量</span> {formatInt(row.count)}
                            </span>
                          ) : null}
                          {shopMetric !== "payment" ? (
                            <span>
                              <span className="font-sans">实付</span> {formatMoney(row.payment)}
                            </span>
                          ) : null}
                          {shopMetric !== "expense" ? (
                            <span>
                              <span className="font-sans">支出</span>{" "}
                              <span
                                className={
                                  row.expense > 0 ? "text-rose-600/90 dark:text-rose-400/90" : ""
                                }
                              >
                                {formatExpense(row.expense)}
                              </span>
                            </span>
                          ) : null}
                          <span>
                            <span className="font-sans">单均</span> {formatMoney(row.avgCost)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-1 flex-col">
                <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
                  {shopTrendSeries.shops.map((shopName, index) => {
                    const color = SHOP_LINE_COLORS[index % SHOP_LINE_COLORS.length];
                    const isFocused = activeFocusedShop === shopName;
                    const isMuted = activeFocusedShop !== null && !isFocused;
                    return (
                      <button
                        key={shopName}
                        type="button"
                        onClick={() =>
                          setFocusedTrendShop((prev) => (prev === shopName ? null : shopName))
                        }
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-opacity",
                          isFocused
                            ? "bg-black/[0.07] text-foreground dark:bg-white/[0.12]"
                            : "bg-black/[0.03] text-muted-foreground hover:text-foreground dark:bg-white/[0.045]",
                          isMuted && "opacity-45 hover:opacity-80"
                        )}
                      >
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <span className="max-w-[110px] truncate">{shopName}</span>
                      </button>
                    );
                  })}
                  {shopRankRows.length > 6 ? (
                    <span className="px-1 text-[10.5px] text-muted-foreground/70">
                      展示前 6 家
                    </span>
                  ) : null}
                </div>

                <div className="h-64 min-h-[248px] w-full flex-1 [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-tooltip-wrapper]:transition-none! [&_*:focus]:outline-none">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      accessibilityLayer={false}
                      data={shopTrendSeries.data}
                      margin={{ top: 10, right: 8, left: 0, bottom: 2 }}
                    >
                      <CartesianGrid
                        vertical={false}
                        strokeDasharray="2 5"
                        stroke="rgba(148,163,184,0.16)"
                      />
                      <XAxis
                        dataKey="label"
                        tickLine={false}
                        axisLine={false}
                        minTickGap={28}
                        tickMargin={8}
                        tick={{
                          fill: "var(--muted-foreground)",
                          fillOpacity: 0.72,
                          fontSize: 10.5,
                          fontFamily: "var(--font-mono)",
                        }}
                      />
                      <YAxis
                        width={shopMetric === "count" ? 36 : 48}
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={shopMetric !== "count"}
                        tickFormatter={
                          shopMetric === "count"
                            ? formatCompactOrderTick
                            : formatCompactCurrencyTick
                        }
                        tick={{
                          fill: "var(--muted-foreground)",
                          fillOpacity: 0.72,
                          fontSize: 10.5,
                          fontFamily: "var(--font-mono)",
                        }}
                      />
                      <Tooltip
                        isAnimationActive={false}
                        animationDuration={0}
                        cursor={{
                          stroke: "rgba(148,163,184,0.38)",
                          strokeWidth: 1,
                          strokeDasharray: "3 4",
                        }}
                        allowEscapeViewBox={{ x: true, y: true }}
                        wrapperStyle={{
                          zIndex: 1000,
                          outline: "none",
                          pointerEvents: "none",
                          transition: "none",
                        }}
                        content={<ShopTrendTooltip metric={shopMetric} />}
                      />
                      {shopTrendSeries.shops.map((shopName, index) => {
                        const color = SHOP_LINE_COLORS[index % SHOP_LINE_COLORS.length];
                        const isMuted =
                          activeFocusedShop !== null && activeFocusedShop !== shopName;
                        return (
                          <Line
                            key={`${shopMetric}-${shopName}`}
                            type="monotone"
                            dataKey={shopName}
                            name={shopName}
                            isAnimationActive={false}
                            stroke={color}
                            strokeWidth={isMuted ? 1.2 : activeFocusedShop === shopName ? 2.6 : 2}
                            strokeOpacity={isMuted ? 0.22 : 1}
                            dot={
                              shopTrendSeries.data.length === 1
                                ? { r: 3.5, fill: color, strokeWidth: 0 }
                                : false
                            }
                            activeDot={isMuted ? false : { r: 3.5, strokeWidth: 0, fill: color }}
                          />
                        );
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </section>

          {/* 右卡：平台分布（环形甜甜圈图 + SVG Logo 列表 + 成本结构） */}
          <section className={cn(CARD_CLASS, "flex min-w-0 flex-col p-4 sm:p-5 lg:p-6")}>
            <div className="mb-3.5 flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:bg-amber-400/12 dark:text-amber-400">
                  <PieChartIcon size={16} />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-black tracking-tight text-foreground sm:text-lg">
                    平台分布
                  </h2>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {selectedShop === "all" ? "全部店铺" : selectedShop} · {rangeLabel}
                  </p>
                </div>
              </div>

              <div className="inline-flex h-8 shrink-0 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                {(
                  [
                    { value: "count", label: "单量" },
                    { value: "expense", label: "支出" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setPlatformMetric(opt.value)}
                    className={cn(
                      "inline-flex h-7 cursor-pointer items-center justify-center rounded-full px-2.5 text-[11px] font-bold transition-colors",
                      platformMetric === opt.value
                        ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {platformRows.length === 0 ? (
              <div className="flex min-h-[240px] flex-1 items-center justify-center rounded-2xl border border-dashed border-black/10 px-4 text-center text-xs text-muted-foreground dark:border-white/10">
                当前时间范围暂无平台数据
              </div>
            ) : (
              <div className="flex flex-1 flex-col justify-between gap-4">
                <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
                  {/* 精致环形甜甜圈占比图 */}
                  {donutData.length > 0 ? (
                    <div className="relative h-40 w-40 shrink-0 [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-tooltip-wrapper]:transition-none! [&_*:focus]:outline-none">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart accessibilityLayer={false}>
                          <Pie
                            data={donutData}
                            dataKey="value"
                            nameKey="platform"
                            cx="50%"
                            cy="50%"
                            innerRadius="64%"
                            outerRadius="90%"
                            paddingAngle={donutData.length > 1 ? 2.5 : 0}
                            cornerRadius={4}
                            stroke="none"
                            isAnimationActive={false}
                            onClick={(entry) => {
                              const plat = (entry as { platform?: string })?.platform;
                              if (plat) handleTogglePlatform(plat);
                            }}
                          >
                            {donutData.map((entry) => {
                              const isDimmed =
                                selectedPlatform !== "all" && selectedPlatform !== entry.platform;
                              return (
                                <Cell
                                  key={entry.platform}
                                  fill={entry.color}
                                  fillOpacity={isDimmed ? 0.28 : 0.92}
                                  className="cursor-pointer outline-none"
                                />
                              );
                            })}
                          </Pie>
                          <Tooltip
                            isAnimationActive={false}
                            animationDuration={0}
                            wrapperStyle={{
                              zIndex: 1000,
                              outline: "none",
                              pointerEvents: "none",
                              transition: "none",
                            }}
                            content={
                              <PlatformDonutTooltip total={donutTotal} metric={platformMetric} />
                            }
                          />
                        </PieChart>
                      </ResponsiveContainer>

                      {/* 环形中心核心数字 */}
                      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                        <span className="text-[10px] font-semibold text-muted-foreground">
                          {platformMetric === "count" ? "总刷单" : "总支出"}
                        </span>
                        <span className="mt-0.5 font-mono text-base leading-none font-black tracking-tight tabular-nums text-foreground">
                          {platformMetric === "count"
                            ? formatInt(platformTotals.count)
                            : formatCompactCurrencyTick(platformTotals.expense)}
                        </span>
                        <span className="mt-0.5 text-[9.5px] text-muted-foreground/75">
                          {platformMetric === "count"
                            ? `${platformRows.length} 个平台`
                            : `${formatInt(platformTotals.count)} 单`}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  {/* 右侧平台细线交互列表 */}
                  <div className="w-full min-w-0 flex-1 divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                    {platformRows.map((row) => {
                      const numerator =
                        platformMetric === "count" ? row.count : Math.max(0, row.expense);
                      const pct = donutTotal > 0 ? (numerator / donutTotal) * 100 : 0;
                      const isSelected = selectedPlatform === row.platform;
                      const isDimmed = selectedPlatform !== "all" && !isSelected;

                      return (
                        <button
                          key={row.platform}
                          type="button"
                          onClick={() => handleTogglePlatform(row.platform)}
                          className={cn(
                            "w-full cursor-pointer rounded-xl px-2 py-2 text-left transition-colors",
                            isSelected
                              ? "bg-black/[0.045] dark:bg-white/[0.075]"
                              : "hover:bg-black/[0.02] dark:hover:bg-white/[0.03]",
                            isDimmed && "opacity-55 hover:opacity-85"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span
                                className="size-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: getPlatformColor(row.platform) }}
                              />
                              <PlatformLogo platform={row.platform} size={16} />
                              <span className="truncate text-[12.5px] font-bold text-foreground">
                                {row.platform}
                              </span>
                              <span className="font-mono text-[10px] font-semibold tabular-nums text-muted-foreground/80">
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                              <span
                                className={cn(
                                  "text-[11px] font-bold",
                                  platformMetric === "count"
                                    ? "text-sky-600 dark:text-sky-400"
                                    : "text-muted-foreground"
                                )}
                              >
                                {formatInt(row.count)}单
                              </span>
                              <span
                                className={cn(
                                  "text-[12px] font-black",
                                  row.expense > 0
                                    ? "text-rose-600 dark:text-rose-400"
                                    : row.expense < 0
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-foreground"
                                )}
                              >
                                {formatExpense(row.expense)}
                              </span>
                            </div>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 pl-[28px] font-mono text-[10px] tabular-nums text-muted-foreground">
                            <span>
                              <span className="font-sans">实付</span> {formatMoney(row.payment)}
                            </span>
                            <span>
                              <span className="font-sans">单均</span> {formatMoney(row.avgCost)}
                            </span>
                            {row.payment > 0 ? (
                              <span>
                                <span className="font-sans">损</span> {row.lossRate.toFixed(1)}%
                              </span>
                            ) : null}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 底部成本结构占比条 */}
                {costStructure.hasData ? (
                  <div className="rounded-2xl border border-black/[0.05] bg-black/[0.015] px-3.5 py-3 dark:border-white/[0.06] dark:bg-white/[0.02]">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-muted-foreground">区间成本结构</span>
                      <span className="font-mono font-bold tabular-nums text-foreground/90">
                        {formatExpense(expenseSummary.total)}
                      </span>
                    </div>
                    <div className="mt-2 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                      {costStructure.diffPct > 0 ? (
                        <div
                          className="h-full rounded-l-full bg-teal-500/85 last:rounded-r-full"
                          style={{ width: `${costStructure.diffPct}%` }}
                        />
                      ) : null}
                      {costStructure.commPct > 0 ? (
                        <div
                          className="h-full rounded-r-full bg-amber-500/85 first:rounded-l-full"
                          style={{ width: `${costStructure.commPct}%` }}
                        />
                      ) : null}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-muted-foreground">
                        <span className="size-1.5 rounded-full bg-teal-500" />
                        <span className="font-sans">平台差额</span>
                        <strong className="font-semibold text-foreground">
                          {formatMoney(costStructure.diff)}
                        </strong>
                        <span className="text-[10px] opacity-75">
                          {costStructure.diffPct.toFixed(1)}%
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-muted-foreground">
                        <span className="size-1.5 rounded-full bg-amber-500" />
                        <span className="font-sans">刷单佣金</span>
                        <strong className="font-semibold text-foreground">
                          {formatMoney(costStructure.comm)}
                        </strong>
                        <span className="text-[10px] opacity-75">
                          {costStructure.commPct.toFixed(1)}%
                        </span>
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>
            )}
          </section>
        </div>

        {/* 6. 底部双栏深度洞察：月度刷单日历热力图 + 高频商品 / 最近录单 */}
        <BrushInsightsSection
          todayDate={todayDate}
          allRows={allRows}
          selectedShop={selectedShop}
          selectedPlatform={selectedPlatform}
          rangeStartDate={dateBounds.startDate}
          rangeEndDate={dateBounds.endDate}
          rangeLabel={rangeLabel}
          productCatalog={dashboardData?.productCatalog || []}
          productBuckets={dashboardData?.productBuckets || []}
          recentOrders={dashboardData?.recentOrders || []}
        />
      </div>
    </div>
  );
}
