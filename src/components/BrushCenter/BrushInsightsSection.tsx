"use client";

import Image from "next/image";
import Link from "next/link";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Flame,
  PackageOpen,
  ReceiptText,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale/zh-CN";
import { cn, getPlatformMeta } from "@/lib/utils";

export type BrushDailyShopPlatformRow = {
  dateKey: string;
  label: string;
  shopName: string;
  platform: string;
  payment: number;
  received: number;
  commission: number;
  expense: number;
  count: number;
};

export type BrushProductCatalogItem = {
  id: string;
  name: string;
  sku: string;
  image: string | null;
};

export type BrushProductBucket = {
  productId: string;
  shopName: string;
  platform: string;
  dateKey: string;
  quantity: number;
  orderCount: number;
};

export type RecentBrushOrder = {
  id: string;
  dateKey: string;
  createdAt: string;
  shopName: string;
  platform: string;
  status: string;
  payment: number;
  received: number;
  commission: number;
  expense: number;
  note: string | null;
  itemSummary: string;
  itemCount: number;
  totalQuantity: number;
  primaryImage: string | null;
};

type CalendarDaySummary = {
  dateKey: string;
  count: number;
  payment: number;
  received: number;
  platformDiff: number;
  commission: number;
  expense: number;
  platforms: Array<{ name: string; count: number; expense: number }>;
  shops: Array<{ name: string; count: number; expense: number }>;
};

type CalendarMode = "count" | "expense";
type FeedTab = "products" | "recent";

interface Props {
  todayDate: string;
  allRows: BrushDailyShopPlatformRow[];
  selectedShop: string;
  selectedPlatform: string;
  rangeStartDate: string;
  rangeEndDate: string;
  rangeLabel: string;
  productCatalog: BrushProductCatalogItem[];
  productBuckets: BrushProductBucket[];
  recentOrders: RecentBrushOrder[];
}

const CARD_CLASS =
  "rounded-[28px] border border-black/8 bg-white/75 shadow-xs dark:border-white/10 dark:bg-white/4";

const WEEK_HEADERS = ["一", "二", "三", "四", "五", "六", "日"] as const;
const WEEKDAYS_FULL = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;
const PLATFORM_ORDER = ["美团", "京东", "淘宝", "抖店", "线下交易", "其他"] as const;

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

function formatCompactMoneyCell(value: number): string {
  const abs = Math.abs(normalizeZero(value));
  if (abs === 0) return "";
  if (abs >= 10000) return `-${(abs / 10000).toFixed(1).replace(/\.0$/, "")}w`;
  if (abs >= 1000) return `-${(abs / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `-¥${Math.round(abs)}`;
}

function formatCompactRelativeTime(dateInput?: string | null): string {
  if (!dateInput) return "";
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "";
  const raw = formatDistanceToNow(date, { addSuffix: true, locale: zhCN });
  if (raw.includes("不到 1 分钟")) return "刚刚";
  return raw.replace(/^大约\s*/, "").trim();
}

function comparePlatform(a: string, b: string): number {
  const ia = PLATFORM_ORDER.indexOf(a as (typeof PLATFORM_ORDER)[number]);
  const ib = PLATFORM_ORDER.indexOf(b as (typeof PLATFORM_ORDER)[number]);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, "zh-CN");
}

function getPlatformIcon(platform: string): string {
  return getPlatformMeta(platform)?.iconSrc || "/platform/其他.svg";
}

function getWeekdayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
  return WEEKDAYS_FULL[dt.getUTCDay()] || "";
}

function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getHeatLevel(value: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0 || max <= 0) return 0;
  const ratio = value / max;
  if (ratio <= 0.25) return 1;
  if (ratio <= 0.52) return 2;
  if (ratio <= 0.78) return 3;
  return 4;
}

function getHeatCellClass(mode: CalendarMode, level: 0 | 1 | 2 | 3 | 4): string {
  if (level === 0) {
    return "bg-black/[0.022] text-muted-foreground/65 hover:bg-black/[0.045] dark:bg-white/[0.024] dark:text-muted-foreground/55 dark:hover:bg-white/[0.05]";
  }
  if (mode === "count") {
    if (level === 1) return "bg-sky-500/[0.11] text-sky-800 hover:bg-sky-500/[0.18] dark:bg-sky-400/[0.12] dark:text-sky-200 dark:hover:bg-sky-400/[0.19]";
    if (level === 2) return "bg-sky-500/[0.20] text-sky-900 hover:bg-sky-500/[0.28] dark:bg-sky-400/[0.22] dark:text-sky-100 dark:hover:bg-sky-400/[0.30]";
    if (level === 3) return "bg-sky-500/[0.32] text-sky-950 hover:bg-sky-500/[0.40] dark:bg-sky-400/[0.34] dark:text-white dark:hover:bg-sky-400/[0.42]";
    return "bg-sky-500/[0.46] text-sky-950 hover:bg-sky-500/[0.54] dark:bg-sky-400/[0.48] dark:text-white dark:hover:bg-sky-400/[0.56]";
  }
  if (level === 1) return "bg-rose-500/[0.10] text-rose-800 hover:bg-rose-500/[0.17] dark:bg-rose-400/[0.12] dark:text-rose-200 dark:hover:bg-rose-400/[0.19]";
  if (level === 2) return "bg-rose-500/[0.19] text-rose-900 hover:bg-rose-500/[0.26] dark:bg-rose-400/[0.22] dark:text-rose-100 dark:hover:bg-rose-400/[0.30]";
  if (level === 3) return "bg-rose-500/[0.30] text-rose-950 hover:bg-rose-500/[0.38] dark:bg-rose-400/[0.34] dark:text-white dark:hover:bg-rose-400/[0.42]";
  return "bg-rose-500/[0.44] text-rose-950 hover:bg-rose-500/[0.52] dark:bg-rose-400/[0.46] dark:text-white dark:hover:bg-rose-400/[0.54]";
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

function getRankBarClass(index: number): string {
  if (index === 0) return "bg-amber-500/85 dark:bg-amber-400/85";
  if (index === 1) return "bg-slate-500/60 dark:bg-slate-300/65";
  if (index === 2) return "bg-orange-500/70 dark:bg-orange-400/70";
  return "bg-sky-500/50 dark:bg-sky-400/50";
}

const CalendarDayDetailContent = memo(function CalendarDayDetailContent({
  dateKey,
  summary,
  showShops,
}: {
  dateKey: string;
  summary: CalendarDaySummary | undefined;
  showShops: boolean;
}) {
  const weekday = getWeekdayLabel(dateKey);
  if (!summary || summary.count === 0) {
    return (
      <>
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] pb-1.5 dark:border-white/[0.07]">
          <span className="font-mono text-xs font-black tabular-nums text-foreground">
            {dateKey}
          </span>
          <span className="text-[10.5px] text-muted-foreground">{weekday}</span>
        </div>
        <div className="py-2 text-center text-[11px] text-muted-foreground">当日无刷单记录</div>
      </>
    );
  }

  const avgCost = summary.expense / summary.count;
  const visibleShops = showShops ? summary.shops.slice(0, 4) : [];
  const restShopCount = showShops ? Math.max(0, summary.shops.length - visibleShops.length) : 0;

  return (
    <>
      <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] pb-1.5 dark:border-white/[0.07]">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-[12.5px] font-black tabular-nums text-foreground">
            {dateKey}
          </span>
          <span className="text-[10.5px] text-muted-foreground">{weekday}</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-sky-600 dark:text-sky-400">
          {formatInt(summary.count)} 单
        </span>
      </div>

      <div className="mt-2 space-y-1 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">实付 / 回款</span>
          <span className="font-mono font-semibold tabular-nums text-foreground">
            {formatMoney(summary.payment)}{" "}
            <span className="text-muted-foreground/50">/</span>{" "}
            {formatMoney(summary.received)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-muted-foreground">差额 / 佣金</span>
          <span className="font-mono font-semibold tabular-nums">
            <span className="text-teal-600 dark:text-teal-400">
              {formatMoney(summary.platformDiff)}
            </span>{" "}
            <span className="text-muted-foreground/50">/</span>{" "}
            <span className="text-amber-600 dark:text-amber-400">
              {formatMoney(summary.commission)}
            </span>
          </span>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-rose-500/[0.08] px-2.5 py-1.5 dark:bg-rose-500/[0.13]">
        <div>
          <span className="text-[11px] font-bold text-foreground">当日支出</span>
          <span className="ml-1.5 font-mono text-[10px] tabular-nums text-muted-foreground">
            单均 {formatMoney(avgCost)}
          </span>
        </div>
        <span
          className={cn(
            "font-mono text-[13.5px] font-black tabular-nums",
            summary.expense > 0
              ? "text-rose-600 dark:text-rose-400"
              : summary.expense < 0
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-foreground"
          )}
        >
          {formatExpense(summary.expense)}
        </span>
      </div>

      {visibleShops.length > 0 ? (
        <div className="mt-2 border-t border-black/[0.06] pt-1.5 dark:border-white/[0.07]">
          {visibleShops.map((shop) => (
            <div
              key={shop.name}
              className="flex items-center justify-between gap-2 py-0.5 text-[10.5px]"
            >
              <span className="truncate text-foreground/85">{shop.name}</span>
              <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                {formatInt(shop.count)}单 ·{" "}
                <span className={shop.expense > 0 ? "text-rose-600 dark:text-rose-400" : ""}>
                  {formatExpense(shop.expense)}
                </span>
              </span>
            </div>
          ))}
          {restShopCount > 0 ? (
            <div className="pt-0.5 text-[10px] text-muted-foreground/75">
              另有 {restShopCount} 家店铺
            </div>
          ) : null}
        </div>
      ) : null}

      {summary.platforms.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t border-black/[0.06] pt-1.5 dark:border-white/[0.07]">
          {summary.platforms.map((plat) => (
            <span
              key={plat.name}
              className="inline-flex items-center gap-1 rounded-full bg-black/[0.04] px-2 py-0.5 text-[10px] font-medium text-foreground/85 dark:bg-white/[0.06]"
            >
              <Image
                src={getPlatformIcon(plat.name)}
                alt={plat.name}
                width={12}
                height={12}
                unoptimized
                className="shrink-0 rounded-[2px] object-contain"
              />
              <span>{plat.name}</span>
              <span className="font-mono font-bold tabular-nums text-muted-foreground">
                {plat.count}
              </span>
            </span>
          ))}
        </div>
      ) : null}
    </>
  );
});

export function BrushInsightsSection({
  todayDate,
  allRows,
  selectedShop,
  selectedPlatform,
  rangeStartDate,
  rangeEndDate,
  rangeLabel,
  productCatalog,
  productBuckets,
  recentOrders,
}: Props) {
  const fallbackMonth = todayDate ? todayDate.slice(0, 7) : "2026-12";
  const [monthKey, setMonthKey] = useState(fallbackMonth);
  const [calendarMode, setCalendarMode] = useState<CalendarMode>("count");
  const [selectedMobileDay, setSelectedMobileDay] = useState<string | null>(null);
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const hoveredKeyRef = useRef<string | null>(null);

  const [feedTab, setFeedTab] = useState<FeedTab>("products");

  // 按店铺 + 平台过滤后的每日汇总（供日历整月渲染，不受 7/14/30 天截断限制）
  const daySummaryMap = useMemo(() => {
    type MutableDay = {
      count: number;
      payment: number;
      received: number;
      commission: number;
      expense: number;
      platformMap: Map<string, { name: string; count: number; expense: number }>;
      shopMap: Map<string, { name: string; count: number; expense: number }>;
    };
    const map = new Map<string, MutableDay>();
    for (const row of allRows) {
      if (selectedShop !== "all" && row.shopName !== selectedShop) continue;
      if (selectedPlatform !== "all" && row.platform !== selectedPlatform) continue;
      let cur = map.get(row.dateKey);
      if (!cur) {
        cur = {
          count: 0,
          payment: 0,
          received: 0,
          commission: 0,
          expense: 0,
          platformMap: new Map(),
          shopMap: new Map(),
        };
        map.set(row.dateKey, cur);
      }
      cur.count += row.count;
      cur.payment += row.payment;
      cur.received += row.received;
      cur.commission += row.commission;
      cur.expense += row.expense;

      const pCur = cur.platformMap.get(row.platform) || {
        name: row.platform,
        count: 0,
        expense: 0,
      };
      pCur.count += row.count;
      pCur.expense += row.expense;
      cur.platformMap.set(row.platform, pCur);

      const sCur = cur.shopMap.get(row.shopName) || {
        name: row.shopName,
        count: 0,
        expense: 0,
      };
      sCur.count += row.count;
      sCur.expense += row.expense;
      cur.shopMap.set(row.shopName, sCur);
    }

    const result = new Map<string, CalendarDaySummary>();
    map.forEach((val, key) => {
      result.set(key, {
        dateKey: key,
        count: val.count,
        payment: val.payment,
        received: val.received,
        platformDiff: val.payment - val.received,
        commission: val.commission,
        expense: val.expense,
        platforms: Array.from(val.platformMap.values()).sort((a, b) =>
          comparePlatform(a.name, b.name)
        ),
        shops: Array.from(val.shopMap.values()).sort((a, b) => b.expense - a.expense),
      });
    });
    return result;
  }, [allRows, selectedPlatform, selectedShop]);

  // 当月日历格子（周一为一周第一天）
  const calendarMeta = useMemo(() => {
    const [year, month] = monthKey.split("-").map(Number);
    const firstDay = new Date(Date.UTC(year, month - 1, 1));
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const startOffset = (firstDay.getUTCDay() + 6) % 7;

    const cells: Array<{ dateKey: string | null; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateKey: null, day: null });
    }

    let totalCount = 0;
    let totalExpense = 0;
    let totalPayment = 0;
    let activeDays = 0;
    let maxCount = 0;
    let maxExpense = 0;
    let peakCountDate = "";
    let peakExpenseDate = "";

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${monthKey}-${String(day).padStart(2, "0")}`;
      cells.push({ dateKey, day });
      const summary = daySummaryMap.get(dateKey);
      if (summary && summary.count > 0) {
        totalCount += summary.count;
        totalExpense += summary.expense;
        totalPayment += summary.payment;
        activeDays += 1;
        if (summary.count > maxCount) {
          maxCount = summary.count;
          peakCountDate = dateKey;
        }
        if (summary.expense > maxExpense) {
          maxExpense = summary.expense;
          peakExpenseDate = dateKey;
        }
      }
    }

    while (cells.length % 7 !== 0) {
      cells.push({ dateKey: null, day: null });
    }

    return {
      year,
      month,
      cells,
      totalCount,
      totalExpense,
      totalPayment,
      activeDays,
      maxCount,
      maxExpense,
      peakCountDate,
      peakExpenseDate,
    };
  }, [daySummaryMap, monthKey]);

  const positionTooltip = useCallback((clientX: number, clientY: number) => {
    const el = tooltipRef.current;
    if (!el || typeof window === "undefined") return;
    const pad = 12;
    const offset = 14;
    const rect = el.getBoundingClientRect();
    const w = rect.width || 268;
    const h = rect.height || 168;
    let left = clientX + offset;
    let top = clientY - h / 2;

    if (left + w > window.innerWidth - pad) {
      left = clientX - w - offset;
    }
    if (left < pad) left = pad;
    if (top < pad) top = pad;
    if (top + h > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - pad - h);
    }

    el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0px)`;
  }, []);

  const handleGridMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (typeof window !== "undefined" && window.innerWidth < 640) return;
      const target = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-brush-date]");
      const dateKey = target?.dataset.brushDate || null;
      if (dateKey !== hoveredKeyRef.current) {
        hoveredKeyRef.current = dateKey;
        setHoveredDateKey(dateKey);
      }
      if (dateKey) {
        positionTooltip(e.clientX, e.clientY);
      }
    },
    [positionTooltip]
  );

  const handleGridMouseLeave = useCallback(() => {
    if (hoveredKeyRef.current !== null) {
      hoveredKeyRef.current = null;
      setHoveredDateKey(null);
    }
  }, []);

  // 高频刷单商品 TOP 10（跟随全局店铺 + 平台 + 日期范围）
  const productCatalogMap = useMemo(() => {
    const map = new Map<string, BrushProductCatalogItem>();
    productCatalog.forEach((p) => map.set(p.id, p));
    return map;
  }, [productCatalog]);

  const topProducts = useMemo(() => {
    type MutableProd = {
      productId: string;
      quantity: number;
      orderCount: number;
      latestDate: string;
      shops: Set<string>;
      platforms: Set<string>;
    };
    const map = new Map<string, MutableProd>();
    for (const bucket of productBuckets) {
      if (selectedShop !== "all" && bucket.shopName !== selectedShop) continue;
      if (selectedPlatform !== "all" && bucket.platform !== selectedPlatform) continue;
      if (rangeStartDate && bucket.dateKey < rangeStartDate) continue;
      if (rangeEndDate && bucket.dateKey > rangeEndDate) continue;
      const cur = map.get(bucket.productId) || {
        productId: bucket.productId,
        quantity: 0,
        orderCount: 0,
        latestDate: bucket.dateKey,
        shops: new Set<string>(),
        platforms: new Set<string>(),
      };
      cur.quantity += bucket.quantity;
      cur.orderCount += bucket.orderCount;
      if (bucket.dateKey > cur.latestDate) cur.latestDate = bucket.dateKey;
      if (bucket.shopName && bucket.shopName !== "未分店铺") cur.shops.add(bucket.shopName);
      if (bucket.platform) cur.platforms.add(bucket.platform);
      map.set(bucket.productId, cur);
    }

    return Array.from(map.values())
      .map((item) => {
        const meta = productCatalogMap.get(item.productId);
        if (!meta) return null;
        return {
          ...item,
          product: meta,
          shopList: Array.from(item.shops),
          platformList: Array.from(item.platforms).sort(comparePlatform),
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.quantity - a.quantity || b.orderCount - a.orderCount || b.latestDate.localeCompare(a.latestDate))
      .slice(0, 10);
  }, [productBuckets, productCatalogMap, rangeEndDate, rangeStartDate, selectedPlatform, selectedShop]);

  const maxProductQty = topProducts[0]?.quantity || 0;

  // 最近录单（跟随店铺 + 平台筛选，展示最新 10 笔）
  const filteredRecentOrders = useMemo(() => {
    return recentOrders
      .filter((order) => {
        if (selectedShop !== "all" && order.shopName !== selectedShop) return false;
        if (selectedPlatform !== "all" && order.platform !== selectedPlatform) return false;
        return true;
      })
      .slice(0, 10);
  }, [recentOrders, selectedPlatform, selectedShop]);

  const isCurrentMonth = monthKey === fallbackMonth;
  const isFutureMonth = monthKey >= fallbackMonth;
  const maxHeat = calendarMode === "count" ? calendarMeta.maxCount : calendarMeta.maxExpense;
  const activeMobileSummary = selectedMobileDay ? daySummaryMap.get(selectedMobileDay) : undefined;
  const hoveredSummary = hoveredDateKey ? daySummaryMap.get(hoveredDateKey) : undefined;

  return (
    <div className="grid grid-cols-1 items-stretch gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
      {/* 左卡：月度刷单日历热力图 */}
      <section className={cn(CARD_CLASS, "flex min-w-0 flex-col p-4 sm:p-5 lg:p-6")}>
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:bg-sky-400/12 dark:text-sky-400">
              <CalendarDays size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-foreground sm:text-lg">
                刷单日历
              </h2>
              <p className="truncate text-[11px] text-muted-foreground">
                {selectedShop === "all" ? "全部店铺" : selectedShop} ·{" "}
                {selectedPlatform === "all" ? "全部平台" : selectedPlatform}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end">
            {/* 色阶指标切换 */}
            <div className="inline-flex h-8 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
              {(
                [
                  { value: "count", label: "单量" },
                  { value: "expense", label: "支出" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setCalendarMode(opt.value)}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center justify-center rounded-full px-2.5 text-[11px] font-bold transition-colors",
                    calendarMode === opt.value
                      ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* 月份翻页 */}
            <div className="inline-flex h-8 items-center gap-0.5 rounded-full border border-black/8 bg-white px-1 dark:border-white/10 dark:bg-white/[0.04]">
              <button
                type="button"
                aria-label="上个月"
                onClick={() => {
                  setMonthKey((m) => shiftMonth(m, -1));
                  setSelectedMobileDay(null);
                }}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="min-w-[78px] text-center font-mono text-[11.5px] font-bold tabular-nums text-foreground">
                {calendarMeta.year}.{String(calendarMeta.month).padStart(2, "0")}
              </span>
              <button
                type="button"
                aria-label="下个月"
                disabled={isFutureMonth}
                onClick={() => {
                  setMonthKey((m) => shiftMonth(m, 1));
                  setSelectedMobileDay(null);
                }}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-30 dark:hover:bg-white/[0.08]"
              >
                <ChevronRight size={14} />
              </button>
              {!isCurrentMonth ? (
                <button
                  type="button"
                  onClick={() => {
                    setMonthKey(fallbackMonth);
                    setSelectedMobileDay(null);
                  }}
                  className="ml-0.5 cursor-pointer rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary hover:bg-primary/18"
                >
                  今
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* 月度汇总条 */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-y border-black/[0.05] py-2 text-[11px] dark:border-white/[0.06]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
            <span>
              <span className="font-sans text-muted-foreground">单量</span>{" "}
              <strong className="font-black text-sky-600 dark:text-sky-400">
                {formatInt(calendarMeta.totalCount)}
              </strong>{" "}
              <span className="font-sans text-[10px] text-muted-foreground">单</span>
            </span>
            <span className="text-muted-foreground/25">|</span>
            <span>
              <span className="font-sans text-muted-foreground">支出</span>{" "}
              <strong
                className={cn(
                  "font-black",
                  calendarMeta.totalExpense > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-foreground"
                )}
              >
                {formatExpense(calendarMeta.totalExpense)}
              </strong>
            </span>
            <span className="hidden text-muted-foreground/25 sm:inline">|</span>
            <span className="hidden sm:inline">
              <span className="font-sans text-muted-foreground">实付</span>{" "}
              <strong className="font-bold text-foreground/90">
                {formatMoney(calendarMeta.totalPayment)}
              </strong>
            </span>
          </div>
          <span className="font-mono text-[10.5px] font-semibold tabular-nums text-muted-foreground">
            {calendarMeta.activeDays} 天有单
          </span>
        </div>

        {/* 星期头 */}
        <div className="mt-3 grid grid-cols-7 gap-1.5 text-center text-[10.5px] font-bold text-muted-foreground/70">
          {WEEK_HEADERS.map((w) => (
            <div key={w} className="py-0.5">
              周{w}
            </div>
          ))}
        </div>

        {/* 日历格子矩阵（事件委托悬停） */}
        <div
          onMouseMove={handleGridMouseMove}
          onMouseLeave={handleGridMouseLeave}
          className="mt-1 grid flex-1 grid-cols-7 gap-1.5"
        >
          {calendarMeta.cells.map((cell, idx) => {
            if (!cell.dateKey || cell.day === null) {
              return <div key={`empty-${idx}`} className="min-h-[48px] sm:min-h-[58px]" />;
            }
            const summary = daySummaryMap.get(cell.dateKey);
            const hasData = Boolean(summary && summary.count > 0);
            const metricVal = hasData
              ? calendarMode === "count"
                ? summary!.count
                : Math.max(0, summary!.expense)
              : 0;
            const level = getHeatLevel(metricVal, maxHeat);
            const isToday = cell.dateKey === todayDate;
            const isFuture = Boolean(todayDate && cell.dateKey > todayDate);
            const isMobileSelected = selectedMobileDay === cell.dateKey;

            return (
              <button
                key={cell.dateKey}
                type="button"
                data-brush-date={cell.dateKey}
                onClick={() =>
                  setSelectedMobileDay((prev) => (prev === cell.dateKey ? null : cell.dateKey))
                }
                className={cn(
                  "flex min-h-[48px] cursor-pointer flex-col justify-between rounded-xl p-1.5 text-left transition-colors duration-75 sm:min-h-[58px] sm:rounded-2xl sm:p-2",
                  getHeatCellClass(calendarMode, level),
                  isFuture && !hasData && "opacity-40",
                  isMobileSelected && "ring-1.5 ring-inset ring-foreground/45 sm:ring-0"
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      "inline-flex font-mono text-[10.5px] leading-none font-bold tabular-nums sm:text-[11px]",
                      isToday &&
                        "h-4.5 min-w-4.5 items-center justify-center rounded-full bg-foreground px-1 text-[9.5px] text-background"
                    )}
                  >
                    {cell.day}
                  </span>
                  {isToday ? (
                    <span className="hidden rounded-full bg-foreground/10 px-1.5 py-px text-[8.5px] font-bold leading-none text-foreground sm:inline-block">
                      今
                    </span>
                  ) : null}
                </div>

                {hasData ? (
                  <div className="mt-1 space-y-0.5 overflow-hidden font-mono leading-none tabular-nums">
                    <div className="truncate text-[10px] font-black sm:text-[11px]">
                      {calendarMode === "count"
                        ? `${formatInt(summary!.count)}单`
                        : formatCompactMoneyCell(summary!.expense)}
                    </div>
                    <div className="hidden truncate text-[9px] font-semibold opacity-75 sm:block">
                      {calendarMode === "count"
                        ? formatCompactMoneyCell(summary!.expense)
                        : `${formatInt(summary!.count)}单`}
                    </div>
                  </div>
                ) : (
                  <span className="h-3" />
                )}
              </button>
            );
          })}
        </div>

        {/* 移动端点击日期后的内联明细卡 */}
        {selectedMobileDay ? (
          <div className="mt-3 rounded-2xl border border-black/8 bg-white p-3 text-xs dark:border-white/10 dark:bg-[#111622] sm:hidden">
            <CalendarDayDetailContent
              dateKey={selectedMobileDay}
              summary={activeMobileSummary}
              showShops={selectedShop === "all"}
            />
          </div>
        ) : null}

        {/* 底部色阶图例 + 月度峰值提示 */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] text-muted-foreground">
          <div className="inline-flex items-center gap-1.5">
            <span>少</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                className={cn(
                  "size-3 rounded-[4px]",
                  getHeatCellClass(calendarMode, lvl).split(" ")[0]
                )}
              />
            ))}
            <span>多</span>
          </div>
          {calendarMode === "count" && calendarMeta.peakCountDate ? (
            <span className="font-mono tabular-nums">
              峰值 {calendarMeta.peakCountDate.slice(5)} · {formatInt(calendarMeta.maxCount)} 单
            </span>
          ) : calendarMode === "expense" && calendarMeta.peakExpenseDate ? (
            <span className="font-mono tabular-nums">
              峰值 {calendarMeta.peakExpenseDate.slice(5)} · {formatExpense(calendarMeta.maxExpense)}
            </span>
          ) : (
            <span>当月暂无记录</span>
          )}
        </div>

        {/* PC 端零重渲染委托悬浮卡 */}
        {hoveredDateKey ? (
          <div
            ref={tooltipRef}
            style={{ position: "fixed", left: 0, top: 0, transform: "translate3d(-9999px, -9999px, 0px)" }}
            className="pointer-events-none z-50 hidden w-[272px] rounded-[18px] border border-black/10 bg-white px-3.5 py-2.5 text-xs text-foreground shadow-xl ring-1 ring-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:ring-white/[0.04] sm:block"
          >
            <CalendarDayDetailContent
              dateKey={hoveredDateKey}
              summary={hoveredSummary}
              showShops={selectedShop === "all"}
            />
          </div>
        ) : null}
      </section>

      {/* 右卡：高频刷单商品 TOP 10 & 最近录单动态 */}
      <section className={cn(CARD_CLASS, "flex min-w-0 flex-col overflow-hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.05] px-4 py-4 dark:border-white/[0.06] sm:px-5 sm:py-4.5">
          <div className="inline-flex h-8.5 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
            <button
              type="button"
              onClick={() => setFeedTab("products")}
              className={cn(
                "inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors",
                feedTab === "products"
                  ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Flame
                size={13}
                className={feedTab === "products" ? "text-amber-500" : "text-muted-foreground"}
              />
              <span>高频商品</span>
            </button>
            <button
              type="button"
              onClick={() => setFeedTab("recent")}
              className={cn(
                "inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors",
                feedTab === "recent"
                  ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <ReceiptText
                size={13}
                className={feedTab === "recent" ? "text-sky-500" : "text-muted-foreground"}
              />
              <span>最近录单</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {feedTab === "products" ? (
              <span className="hidden text-[11px] font-medium text-muted-foreground sm:inline">
                {rangeLabel}
              </span>
            ) : null}
            <Link
              href="/brush-orders"
              className="group inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11.5px] font-bold text-muted-foreground transition-colors hover:text-foreground"
            >
              <span>全部订单</span>
              <ArrowRight
                size={12}
                className="transition-transform group-hover:translate-x-0.5"
              />
            </Link>
          </div>
        </div>

        <div className="max-h-[468px] flex-1 overflow-y-auto divide-y divide-black/[0.045] dark:divide-white/[0.055]">
          {feedTab === "products" ? (
            topProducts.length === 0 ? (
              <div className="flex min-h-[300px] flex-col items-center justify-center gap-2 px-6 text-center text-xs text-muted-foreground">
                <PackageOpen size={24} className="opacity-35" />
                <span>{rangeLabel}暂无关联商品的刷单记录</span>
              </div>
            ) : (
              topProducts.map((item, index) => {
                const ratioPct =
                  maxProductQty > 0 ? Math.max(4, (item.quantity / maxProductQty) * 100) : 0;
                const shopTag =
                  item.shopList.length === 1
                    ? item.shopList[0]
                    : item.shopList.length > 1
                      ? `${item.shopList[0]} +${item.shopList.length - 1}`
                      : null;

                return (
                  <div
                    key={item.productId}
                    className="flex min-w-0 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025] sm:px-5"
                  >
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center justify-center font-mono text-[11px] font-black tabular-nums",
                        getRankBadgeClass(index)
                      )}
                    >
                      {index + 1}
                    </span>

                    <div className="relative size-9.5 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                      {item.product.image ? (
                        <Image
                          src={item.product.image}
                          alt={item.product.name}
                          fill
                          unoptimized
                          className="object-cover"
                          sizes="40px"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
                          <PackageOpen size={15} />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        title={item.product.name}
                        className="truncate text-[12.5px] leading-snug font-semibold text-foreground"
                      >
                        {item.product.name}
                      </p>
                      <div className="mt-0.5 flex items-center gap-1.5 overflow-hidden text-[10px] text-muted-foreground">
                        {item.platformList.length > 0 ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5">
                            {item.platformList.slice(0, 4).map((plat) => (
                              <Image
                                key={plat}
                                src={getPlatformIcon(plat)}
                                alt={plat}
                                title={plat}
                                width={13}
                                height={13}
                                unoptimized
                                className="rounded-[3px] object-contain"
                              />
                            ))}
                          </span>
                        ) : null}
                        {shopTag ? (
                          <span className="max-w-[104px] shrink-0 truncate rounded-md bg-black/[0.045] px-1.5 py-px font-medium dark:bg-white/[0.065]">
                            {shopTag}
                          </span>
                        ) : null}
                        {item.product.sku ? (
                          <span className="min-w-0 truncate font-mono tabular-nums opacity-75">
                            {item.product.sku}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.065]">
                        <div
                          className={cn("h-full rounded-full", getRankBarClass(index))}
                          style={{ width: `${ratioPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="shrink-0 pl-1 text-right font-mono tabular-nums">
                      <div className="flex items-baseline justify-end gap-0.5 leading-none">
                        <span
                          className={cn(
                            "text-[14.5px] font-black",
                            index === 0
                              ? "text-amber-600 dark:text-amber-300"
                              : "text-foreground"
                          )}
                        >
                          {formatInt(item.quantity)}
                        </span>
                        <span className="font-sans text-[10px] font-medium text-muted-foreground">
                          件
                        </span>
                      </div>
                      <div className="mt-1 text-[10px] leading-none text-muted-foreground/75">
                        {formatInt(item.orderCount)}单 · {item.latestDate.slice(5)}
                      </div>
                    </div>
                  </div>
                );
              })
            )
          ) : filteredRecentOrders.length === 0 ? (
            <div className="flex min-h-[300px] flex-col items-center justify-center gap-2 px-6 text-center text-xs text-muted-foreground">
              <ReceiptText size={24} className="opacity-35" />
              <span>当前筛选条件下暂无刷单记录</span>
            </div>
          ) : (
            filteredRecentOrders.map((order) => {
              const relTime = formatCompactRelativeTime(order.createdAt);
              return (
                <Link
                  key={order.id}
                  href="/brush-orders"
                  className="flex min-w-0 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025] sm:px-5"
                >
                  <div className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                    {order.primaryImage ? (
                      <Image
                        src={order.primaryImage}
                        alt={order.itemSummary}
                        fill
                        unoptimized
                        className="object-cover"
                        sizes="40px"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
                        <PackageOpen size={16} />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p
                      title={order.itemSummary}
                      className="truncate text-[12.5px] font-semibold text-foreground"
                    >
                      {order.itemSummary}
                    </p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-muted-foreground">
                      <Image
                        src={getPlatformIcon(order.platform)}
                        alt={order.platform}
                        title={order.platform}
                        width={14}
                        height={14}
                        unoptimized
                        className="shrink-0 rounded-[3px] object-contain"
                      />
                      <span className="max-w-[108px] truncate rounded-md bg-black/[0.04] px-1.5 py-px font-medium dark:bg-white/[0.06]">
                        {order.shopName}
                      </span>
                      <span className="font-mono tabular-nums">{order.dateKey.slice(5)}</span>
                      {relTime ? (
                        <>
                          <span className="opacity-35">·</span>
                          <span className="opacity-80">{relTime}</span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div
                      className={cn(
                        "text-[13px] leading-none font-black",
                        order.expense > 0
                          ? "text-rose-600 dark:text-rose-400"
                          : order.expense < 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-foreground"
                      )}
                    >
                      {formatExpense(order.expense)}
                    </div>
                    <div className="mt-1 text-[10px] leading-none text-muted-foreground/80">
                      实付 {formatMoney(order.payment)}
                    </div>
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
