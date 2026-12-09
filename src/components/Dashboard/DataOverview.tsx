"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Area, Bar, CartesianGrid, ComposedChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DashboardBusinessTrendPoint, Shop, StatsData } from "@/lib/types";
import { PromotionCalendarModal } from "@/app/orders/PromotionCalendarModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { RefreshCw, X, Layers, ArrowUpRight, Store, ReceiptText, Truck, Megaphone, Repeat2, Ellipsis, BadgePercent, Wallet } from "lucide-react";
import { format } from "date-fns";
import { cn, getPlatformMeta } from "@/lib/utils";
import { OverviewAiPanel } from "@/components/Dashboard/OverviewAiPanel";
import { DataOverviewSkeleton } from "@/components/Dashboard/DataOverviewSkeleton";
import { NetProfitCalendar, PlatformProfitOverview } from "@/components/Dashboard/DashboardProfitPanels";
import { OrderTimeAnalysis } from "@/components/Dashboard/OrderTimeAnalysis";
import { dashboardRangeDayCount } from "@/lib/dashboardDateRange";

function Panel({
  ref,
  title,
  subtitle,
  action,
  children,
  className,
  actionMobileStack = false,
}: {
  ref?: React.Ref<HTMLElement>;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  actionMobileStack?: boolean;
}) {
  return (
    <section
      ref={ref}
      className={cn("rounded-[28px] border border-black/8 bg-white/75 p-4 shadow-xs backdrop-blur-sm dark:border-white/10 dark:bg-white/4 sm:p-5", className)}
    >
      <div className={cn("flex", actionMobileStack ? "mb-3 flex-col gap-2.5 sm:mb-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4" : "mb-4 items-start justify-between gap-4")}>
        <div className="min-w-0">
          <h2 className="text-base font-black tracking-tight text-foreground sm:text-lg">{title}</h2>
          {subtitle ? <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function HeroMetric({
  label,
  value,
  hint,
  tone = "default",
  className,
}: {
  label: string;
  value: string;
  hint: string;
  tone?: "default" | "danger" | "success";
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 overflow-hidden rounded-[20px] border border-black/8 bg-white/80 px-3.5 py-3.5 dark:border-white/10 dark:bg-white/5 sm:px-4 sm:py-4", className)}>
      <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-2 overflow-hidden text-[clamp(1.25rem,1.7vw,2rem)] font-black leading-none tracking-tight tabular-nums",
          tone === "danger" ? "text-red-500" : tone === "success" ? "text-emerald-500" : "text-foreground"
        )}
      >
        {value}
      </div>
      {hint ? <p className="mt-2 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function CompactMetric({
  label,
  value,
  hint,
  tone = "default",
  onClick,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "danger" | "success";
  onClick?: () => void;
  className?: string;
}) {
  return (
    <div
      onClick={onClick}
      className={cn(
        "min-w-0 overflow-hidden rounded-[18px] border border-black/8 bg-white/72 px-3 py-3 dark:border-white/10 dark:bg-white/4 sm:px-4 sm:py-3.5 transition-all duration-200",
        onClick ? "cursor-pointer hover:bg-black/3 active:scale-[0.98] dark:hover:bg-white/8" : "",
        className
      )}
    >
      <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-2 overflow-hidden text-[clamp(1.05rem,1.3vw,1.5rem)] font-black leading-none tracking-tight tabular-nums",
          tone === "danger" ? "text-red-500" : tone === "success" ? "text-emerald-500" : "text-foreground"
        )}
      >
        {value}
      </div>
      {hint ? <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const money = (value: number | undefined) =>
  `${Number(value || 0) < 0 ? "-" : ""}¥${Math.abs(Number(value || 0)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const int = (value: number | undefined) => Number(value || 0).toLocaleString();

const EXPENSE_ITEM_STYLES = {
  配送费: { icon: Truck, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  推广费: { icon: Megaphone, tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  刷单支出: { icon: Repeat2, tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  经营成本: { icon: Store, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  其他支出: { icon: Ellipsis, tone: "bg-slate-500/10 text-slate-600 dark:text-slate-400" },
  平台佣金: { icon: Layers, tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  公司扣点: { icon: BadgePercent, tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
};

function ExpenseBreakdownDetails({
  label,
  items,
  onClose,
}: {
  label: string;
  items: Array<{ label: string; value: number }>;
  onClose?: () => void;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const isOperatingExpense = label === "运营与支出";

  return (
    <>
      <div className="flex items-center gap-2.5 px-1 pb-3">
        <span className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset",
          isOperatingExpense ? "bg-rose-500/10 text-rose-500 ring-rose-500/10 dark:text-rose-400" : "bg-sky-500/10 text-sky-600 ring-sky-500/10 dark:text-sky-400"
        )}>
          <ReceiptText aria-hidden="true" className="h-4 w-4" strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-bold tracking-tight text-popover-foreground">{label}明细</h3>
          <p className="mt-0.5 text-[10px] text-muted-foreground">本期费用构成 · {items.length} 项</p>
        </div>
        {onClose ? (
          <button type="button" onClick={onClose} aria-label="关闭费用明细" className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-muted/60 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <div className="max-h-[min(50dvh,320px)] space-y-1 overflow-y-auto">
        {items.map((item) => {
          const style = EXPENSE_ITEM_STYLES[item.label as keyof typeof EXPENSE_ITEM_STYLES] || EXPENSE_ITEM_STYLES.其他支出;
          const Icon = style.icon;
          return (
            <div key={item.label} className="flex items-center gap-2.5 rounded-xl bg-muted/45 px-2.5 py-2 dark:bg-white/[0.035]">
              <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", style.tone)}>
                <Icon aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
              </span>
              <span className="min-w-0 flex-1 text-xs font-medium text-muted-foreground">{item.label}</span>
              <span className="shrink-0 text-[13px] font-semibold tracking-tight tabular-nums text-popover-foreground">{money(item.value)}</span>
            </div>
          );
        })}
      </div>

      <div className={cn(
        "mt-3 flex items-center justify-between gap-3 rounded-xl border px-3 py-3",
        isOperatingExpense ? "border-rose-500/10 bg-rose-500/[0.06]" : "border-sky-500/10 bg-sky-500/[0.06]"
      )}>
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Wallet aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.8} />
          合计金额
        </span>
        <span className={cn("text-base font-bold tracking-tight tabular-nums", isOperatingExpense && total > 0 ? "text-rose-500 dark:text-rose-400" : "text-popover-foreground")}>
          {money(total)}
        </span>
      </div>
    </>
  );
}

function amountTooltip(value: unknown) {
  return money(typeof value === "number" ? value : Number(value || 0));
}

const TOOLTIP_PLATFORM_ORDER = ["美团", "京东", "淘宝", "抖店", "线下交易"] as const;

// 同步视口及祖先容器防裁切偏移：监听 Recharts wrapper 异步 transform 变更及页面滚动，贴近卡片/裁剪容器右缘时优先翻转至光标左侧
function useViewportClampedTooltip(
  active: boolean | undefined,
  depsKey: string,
) {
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

      let minLeft = pad;
      let maxRight = vw - pad;
      let minTop = pad;
      let maxBottom = vh - pad;

      // 向上收集所有水平裁剪祖先（如页面 overflow-x-clip）及图表所属卡片容器边界，避免在大屏居中布局下伸出卡片右侧被裁切
      let ancestor: HTMLElement | null = el.parentElement;
      let chartCardBounded = false;
      while (ancestor && ancestor !== document.body && ancestor !== document.documentElement) {
        const style = window.getComputedStyle(ancestor);
        const clipX =
          style.overflowX === "hidden" ||
          style.overflowX === "clip" ||
          style.overflowX === "scroll" ||
          style.overflowX === "auto";
        const clipY = style.overflowY === "hidden" || style.overflowY === "clip";
        const isChartSection = !chartCardBounded && ancestor.tagName === "SECTION";

        if (clipX || clipY || isChartSection) {
          const aRect = ancestor.getBoundingClientRect();
          if (aRect.width > 0 && aRect.height > 0) {
            if (clipX || isChartSection) {
              minLeft = Math.max(minLeft, aRect.left + pad);
              maxRight = Math.min(maxRight, aRect.right - pad);
            }
            if (clipY) {
              minTop = Math.max(minTop, aRect.top + pad);
              maxBottom = Math.min(maxBottom, aRect.bottom - pad);
            }
          }
          if (isChartSection) {
            chartCardBounded = true;
          }
        }
        ancestor = ancestor.parentElement;
      }

      if (maxRight <= minLeft) {
        minLeft = pad;
        maxRight = vw - pad;
      }
      if (maxBottom <= minTop) {
        minTop = pad;
        maxBottom = vh - pad;
      }

      const availW = maxRight - minLeft;
      const availH = maxBottom - minTop;

      let dy = 0;
      if (rect.height >= availH) {
        dy = minTop - rect.top;
      } else if (rect.top < minTop) {
        dy = minTop - rect.top;
      } else if (rect.bottom > maxBottom) {
        dy = maxBottom - rect.bottom;
      }

      let dx = 0;
      if (rect.width >= availW) {
        dx = minLeft - rect.left;
      } else if (rect.right > maxRight) {
        // Recharts 默认 offset 约 10px；左侧放得下时直接翻转到光标左侧避免遮挡数据点
        const flipDx = -(rect.width + 20);
        dx = rect.left + flipDx >= minLeft ? flipDx : maxRight - rect.right;
      } else if (rect.left < minLeft) {
        dx = minLeft - rect.left;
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

    window.addEventListener("scroll", applyClamp, { capture: true, passive: true });
    window.addEventListener("resize", applyClamp, { passive: true });

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("scroll", applyClamp, { capture: true });
      window.removeEventListener("resize", applyClamp);
    };
  }, [active, depsKey]);

  return ref;
}

function PlatformTinyLogo({
  iconSrc,
  className = "size-3.5",
}: {
  iconSrc?: string | null;
  className?: string;
}) {
  if (!iconSrc) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-[3px] bg-black/5 text-muted-foreground dark:bg-white/10",
          className,
        )}
      >
        <Store className="size-2.5" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={iconSrc}
      alt=""
      aria-hidden="true"
      decoding="async"
      className={cn("shrink-0 rounded-[3px] object-contain", className)}
    />
  );
}

function ChartTooltip({
  active,
  payload,
  label,
  coordinate,
  includeOrders = false,
  orderScope = "all",
  platformBrushByDate,
}: {
  active?: boolean;
  payload?: Array<{
    value?: number | string;
    name?: string;
    color?: string;
    payload?: {
      date?: string;
      pureProfit?: number;
      platformPureProfit?: Record<string, number>;
      platformOrderCount?: Record<string, number>;
      shopPureProfit?: Record<string, number>;
      shopPlatformPureProfit?: Record<string, Record<string, number>>;
      promotionExpense?: number;
      brushExpense?: number;
      operatingExpense?: number;
      netProfit?: number;
      orderCount?: number;
      trueOrderCount?: number;
      brushOrderCount?: number;
      otherOrderCount?: number;
    };
  }>;
  label?: string;
  coordinate?: { x?: number; y?: number };
  valueFormatter?: (value: unknown) => string;
  nameMap?: Record<string, string>;
  includeOrders?: boolean;
  orderScope?: "all" | "true";
  platformBrushByDate?: Map<string, Record<string, number>>;
}) {
  const dataPoint = payload?.[0]?.payload;
  const shopProfits = dataPoint?.shopPureProfit || {};
  const shopEntries = Object.entries(shopProfits)
    .filter(([, val]) => Math.abs(Number(val || 0)) >= 0.005 || Object.keys(shopProfits).length <= 1)
    .sort(([, a], [, b]) => Number(b || 0) - Number(a || 0));

  const clampRef = useViewportClampedTooltip(
    Boolean(active && payload?.length),
    `${label ?? ""}|${Math.round(coordinate?.x ?? 0)}|${Math.round(coordinate?.y ?? 0)}|${shopEntries.length}|${includeOrders ? orderScope : "p"}`,
  );

  if (!active || !payload?.length) return null;

  const showPlatformBrush = includeOrders && orderScope === "all";
  const dayPlatformBrush = showPlatformBrush && dataPoint?.date
    ? (platformBrushByDate?.get(dataPoint.date) || {})
    : {};
  const platformProfits = dataPoint?.platformPureProfit || {};
  const platformCounts = dataPoint?.platformOrderCount || {};
  const platformKeys = Array.from(
    new Set<string>([
      ...Object.keys(platformProfits),
      ...(includeOrders ? Object.keys(platformCounts) : []),
      ...(showPlatformBrush ? Object.keys(dayPlatformBrush) : []),
    ]),
  );
  const platformRows = platformKeys
    .map((platform) => {
      const trueCount = Number(platformCounts[platform] || 0);
      const brush = showPlatformBrush ? Number(dayPlatformBrush[platform] || 0) : 0;
      return {
        platform,
        profit: Number(platformProfits[platform] || 0),
        brush,
        displayCount: trueCount + brush,
      };
    })
    .filter((row) =>
      Math.abs(row.profit) >= 0.005 ||
      (includeOrders && row.displayCount > 0) ||
      (!includeOrders && Object.keys(platformProfits).length <= 1 && row.platform in platformProfits),
    )
    .sort((a, b) => (b.profit !== a.profit ? b.profit - a.profit : b.displayCount - a.displayCount));
  const totalOrders = orderScope === "true"
    ? Number(dataPoint?.trueOrderCount ?? 0)
    : Number(dataPoint?.orderCount ?? 0);
  const brushOrderCount = Number(dataPoint?.brushOrderCount ?? 0);
  const assignedBrushCount = showPlatformBrush
    ? Object.values(dayPlatformBrush).reduce((sum, val) => sum + Number(val || 0), 0)
    : 0;
  const unassignedBrushCount = showPlatformBrush ? Math.max(0, brushOrderCount - assignedBrushCount) : 0;
  const otherOrderCount = Number(dataPoint?.otherOrderCount ?? 0);
  const hasExtraOrders = showPlatformBrush && (unassignedBrushCount > 0 || otherOrderCount > 0);
  const shopPlatformProfits = dataPoint?.shopPlatformPureProfit || {};
  const totalPureProfit = Number(dataPoint?.pureProfit ?? 0);
  const promotionExpense = Number(dataPoint?.promotionExpense ?? 0);
  const brushExpense = Number(dataPoint?.brushExpense ?? 0);
  const operatingExpense = Number(dataPoint?.operatingExpense ?? 0);
  const netProfit = Number(dataPoint?.netProfit ?? (totalPureProfit - promotionExpense - brushExpense - operatingExpense));

  const expectedNetProfit = totalPureProfit - promotionExpense - brushExpense - operatingExpense;
  const otherExpense = Number((expectedNetProfit - netProfit).toFixed(2));

  // 始终保持单列竖排，靠过滤零值平台与视口边界自动防裁切保证完整显示
  const isCompactList = shopEntries.length >= 8;
  const maxVisibleShops = 14;
  const visibleShops = shopEntries.slice(0, maxVisibleShops);
  const hiddenShops = shopEntries.slice(maxVisibleShops);
  const hiddenShopSum = hiddenShops.reduce((sum, [, val]) => sum + Number(val || 0), 0);

  const deductions: Array<{ key: string; label: string; text: string; tone: string }> = [];
  if (promotionExpense > 0) {
    deductions.push({ key: "promo", label: "推广费", text: `-${money(promotionExpense)}`, tone: "text-amber-600 dark:text-amber-400" });
  }
  if (brushExpense > 0) {
    deductions.push({ key: "brush", label: "刷单支出", text: `-${money(brushExpense)}`, tone: "text-rose-500 dark:text-rose-400" });
  }
  if (operatingExpense > 0) {
    deductions.push({ key: "op", label: "经营成本", text: `-${money(operatingExpense)}`, tone: "text-rose-500 dark:text-rose-400" });
  }
  if (otherExpense > 0.009) {
    deductions.push({ key: "otherNeg", label: "其他支出", text: `-${money(otherExpense)}`, tone: "text-rose-500 dark:text-rose-400" });
  } else if (otherExpense < -0.009) {
    deductions.push({ key: "otherPos", label: "收益补贴", text: `+${money(Math.abs(otherExpense))}`, tone: "text-emerald-600 dark:text-emerald-400" });
  }

  const isNetNeg = netProfit < -0.004;
  const isNetPos = netProfit > 0.004;

  return (
    <div
      ref={clampRef}
      className={cn(
        "relative z-1000 pointer-events-none flex max-h-[calc(100vh-24px)] flex-col overflow-hidden rounded-[18px] border border-black/8 bg-white px-3.5 py-3 font-normal shadow-[0_18px_48px_-12px_rgba(15,23,42,0.22)] ring-1 ring-black/[0.02] will-change-transform dark:border-white/10 dark:bg-[#111622] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.78)] dark:ring-white/[0.03]",
        includeOrders ? "w-[min(304px,calc(100vw-24px))]" : "w-[min(276px,calc(100vw-24px))]",
      )}
    >
      {/* 顶栏（固定不裁切） */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-black/[0.06] pb-2 dark:border-white/[0.07]">
        <span className="inline-flex items-center gap-1.5 text-[11.5px]">
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              isNetPos ? "bg-emerald-500" : isNetNeg ? "bg-rose-500" : "bg-slate-400",
            )}
          />
          <span className="font-mono font-bold text-slate-800 tabular-nums dark:text-slate-100">{label}</span>
          <span className="font-medium text-slate-400 dark:text-slate-500">
            {includeOrders ? "盈亏与单量" : "盈亏明细"}
          </span>
        </span>
        <span className="rounded-full bg-black/[0.045] px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-500 tabular-nums dark:bg-white/[0.065] dark:text-slate-400">
          {shopEntries.length > 0 ? `${shopEntries.length} 家店铺` : "明细"}
        </span>
      </div>

      {/* 店铺利润（单列竖排极净细线列表；单平台合并为一行降噪省高） */}
      {visibleShops.length > 0 ? (
        <div className="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="mb-1 shrink-0 text-[10px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
            店铺利润
          </div>
          <div className="flex flex-col divide-y divide-black/[0.045] overflow-hidden dark:divide-white/[0.055]">
            {visibleShops.map(([shop, amount]) => {
              const shopVal = Number(amount || 0);
              const rawPlatforms = shopPlatformProfits[shop] || {};
              const orderedKeys = Array.from(
                new Set<string>([...TOOLTIP_PLATFORM_ORDER, ...Object.keys(rawPlatforms)]),
              );
              const nonZeroPlatforms = orderedKeys
                .map((platform) => [platform, Number(rawPlatforms[platform] || 0)] as const)
                .filter(([, val]) => Math.abs(val) >= 0.005)
                .sort(([, a], [, b]) => Math.abs(b) - Math.abs(a));
              const isSingleInlinePlatform =
                nonZeroPlatforms.length === 1 && Math.abs(nonZeroPlatforms[0][1] - shopVal) < 0.01;
              const singlePlatformMeta = isSingleInlinePlatform ? getPlatformMeta(nonZeroPlatforms[0][0]) : null;
              const singlePlatformLabel = isSingleInlinePlatform
                ? (nonZeroPlatforms[0][0] === "线下交易"
                    ? "线下"
                    : (singlePlatformMeta?.name || nonZeroPlatforms[0][0]))
                : null;

              return (
                <div
                  key={shop}
                  className={cn("min-w-0", isCompactList ? "py-1" : "py-1.5")}
                >
                  <div className="flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          shopVal > 0.004
                            ? "bg-emerald-500/75"
                            : shopVal < -0.004
                              ? "bg-rose-500"
                              : "bg-slate-400/50",
                        )}
                      />
                      <span className="min-w-0 truncate font-semibold text-slate-700 dark:text-slate-200" title={shop}>
                        {shop}
                      </span>
                      {singlePlatformLabel ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-black/[0.045] px-1.5 py-px text-[9.5px] leading-tight font-medium text-slate-500 dark:bg-white/[0.065] dark:text-slate-400">
                          <PlatformTinyLogo iconSrc={singlePlatformMeta?.iconSrc} className="size-2.5 rounded-[2px]" />
                          <span>{singlePlatformLabel}</span>
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 font-mono font-semibold tabular-nums",
                        shopVal > 0.004
                          ? "text-emerald-600 dark:text-emerald-400"
                          : shopVal < -0.004
                            ? "text-rose-500 dark:text-rose-400"
                            : "text-slate-500 dark:text-slate-400",
                      )}
                    >
                      {money(shopVal)}
                    </span>
                  </div>
                  {!isSingleInlinePlatform && nonZeroPlatforms.length > 0 ? (
                    <div
                      className={cn(
                        "mt-1 gap-1 pl-3 text-[10px] leading-tight",
                        nonZeroPlatforms.length === 1 ? "flex flex-wrap" : "grid grid-cols-2",
                      )}
                    >
                      {nonZeroPlatforms.map(([platform, pVal]) => {
                        const isNeg = pVal < -0.004;
                        const isPos = pVal > 0.004;
                        const pMeta = getPlatformMeta(platform);
                        const pName = platform === "线下交易" ? "线下" : (pMeta?.name || platform);
                        return (
                          <span
                            key={platform}
                            className={cn(
                              "flex min-w-0 items-center justify-between gap-1 rounded-md px-1.5 py-0.5",
                              isNeg
                                ? "bg-rose-500/[0.075] dark:bg-rose-500/[0.11]"
                                : "bg-black/[0.032] dark:bg-white/[0.045]",
                            )}
                          >
                            <span className="inline-flex shrink-0 items-center gap-1 text-slate-500 dark:text-slate-400">
                              <PlatformTinyLogo iconSrc={pMeta?.iconSrc} className="size-2.5 rounded-[2px]" />
                              <span>{pName}</span>
                            </span>
                            <span
                              className={cn(
                                "truncate font-mono font-medium tabular-nums",
                                isNeg
                                  ? "text-rose-500 dark:text-rose-400"
                                  : isPos
                                    ? "text-emerald-600/85 dark:text-emerald-400/85"
                                    : "text-slate-500 dark:text-slate-400",
                              )}
                            >
                              {money(pVal)}
                            </span>
                          </span>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          {hiddenShops.length > 0 ? (
            <div className="mt-1 flex shrink-0 items-center justify-between border-t border-black/[0.045] pt-1 text-[10px] text-slate-400 dark:border-white/[0.055] dark:text-slate-500">
              <span>另有 {hiddenShops.length} 家店铺</span>
              <span
                className={cn(
                  "font-mono font-semibold tabular-nums",
                  hiddenShopSum > 0.004
                    ? "text-emerald-600 dark:text-emerald-400"
                    : hiddenShopSum < -0.004
                      ? "text-rose-500 dark:text-rose-400"
                      : "text-slate-500 dark:text-slate-400",
                )}
              >
                合计 {money(hiddenShopSum)}
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 平台汇总（位于店铺利润下方；合并模式同行展示单量与纯利） */}
      <div
        className={cn(
          "shrink-0",
          visibleShops.length > 0
            ? "mt-2 border-t border-black/[0.06] pt-2 dark:border-white/[0.07]"
            : "mt-2",
        )}
      >
        {platformRows.length > 0 || hasExtraOrders ? (
          <>
            <div className="mb-1 flex items-center justify-between text-[10px] font-semibold tracking-wide text-slate-400 dark:text-slate-500">
              <span>{includeOrders ? "平台拆解" : "平台纯利"}</span>
              {includeOrders ? <span className="font-normal">单量 / 纯利</span> : null}
            </div>
            <div className="space-y-1.5 text-[11.5px]">
              {platformRows.map(({ platform, profit, brush, displayCount }) => {
                const meta = getPlatformMeta(platform);
                return (
                  <div key={platform} className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-500 dark:text-slate-400">
                      <PlatformTinyLogo iconSrc={meta?.iconSrc} className="size-3.5" />
                      <span className="truncate">{meta?.name || platform}</span>
                    </span>
                    <span className="inline-flex shrink-0 items-baseline gap-2.5 font-mono tabular-nums">
                      {includeOrders ? (
                        <span className="whitespace-nowrap text-[10.5px] font-medium text-slate-400 dark:text-slate-500">
                          {displayCount > 0 ? (
                            <>
                              <span className="text-slate-600 dark:text-slate-300">{int(displayCount)}</span>
                              <span className="ml-0.5 font-sans text-[9.5px]">单</span>
                              {brush > 0 ? (
                                <span className="ml-0.5 font-sans text-[9.5px] text-rose-500/85 dark:text-rose-400/90">
                                  (含刷<span className="font-mono">{int(brush)}</span>)
                                </span>
                              ) : null}
                            </>
                          ) : (
                            "—"
                          )}
                        </span>
                      ) : null}
                      <span
                        className={cn(
                          "text-right font-semibold",
                          includeOrders && "min-w-[66px]",
                          profit > 0.004
                            ? "text-emerald-600 dark:text-emerald-400"
                            : profit < -0.004
                              ? "text-rose-500 dark:text-rose-400"
                              : "text-slate-500 dark:text-slate-400",
                        )}
                      >
                        {money(profit)}
                      </span>
                    </span>
                  </div>
                );
              })}
              {hasExtraOrders ? (
                <>
                  {unassignedBrushCount > 0 ? (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 text-rose-500 dark:text-rose-400">
                        <span aria-hidden="true" className="inline-flex size-3.5 shrink-0 items-center justify-center">
                          <span className="size-1.5 rounded-full bg-rose-500/80" />
                        </span>
                        其他刷单
                      </span>
                      <span className="font-mono font-semibold text-rose-500 tabular-nums dark:text-rose-400">
                        {int(unassignedBrushCount)}
                        <span className="ml-0.5 font-sans text-[9.5px] font-normal opacity-80">单</span>
                      </span>
                    </div>
                  ) : null}
                  {otherOrderCount > 0 ? (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                        <span aria-hidden="true" className="inline-flex size-3.5 shrink-0 items-center justify-center">
                          <span className="size-1.5 rounded-full bg-amber-500/80" />
                        </span>
                        已取消/异常
                      </span>
                      <span className="font-mono font-semibold text-amber-600 tabular-nums dark:text-amber-400">
                        {int(otherOrderCount)}
                        <span className="ml-0.5 font-sans text-[9.5px] font-normal opacity-80">单</span>
                      </span>
                    </div>
                  ) : null}
                </>
              ) : null}
            </div>
          </>
        ) : (
          <div className="py-1.5 text-center text-[11px] text-muted-foreground">
            {includeOrders ? "当日暂无订单与纯利明细" : "暂无订单纯利润明细"}
          </div>
        )}
      </div>

      {/* 汇总与费用扣除（固定底栏，永不裁切；最高对比度留给当日最终净利润） */}
      <div className="mt-2.5 shrink-0 space-y-1 border-t border-dashed border-black/10 pt-2 dark:border-white/10">
        <div className="flex items-center justify-between gap-4 text-[11px]">
          <span className="text-slate-500 dark:text-slate-400">订单纯利润小计</span>
          <span
            className={cn(
              "font-mono font-semibold tabular-nums",
              totalPureProfit > 0.004
                ? "text-emerald-600 dark:text-emerald-400"
                : totalPureProfit < -0.004
                  ? "text-rose-500 dark:text-rose-400"
                  : "text-slate-500 dark:text-slate-400",
            )}
          >
            {money(totalPureProfit)}
          </span>
        </div>

        {deductions.length > 0 ? (
          <div className="space-y-0.5 text-[11px]">
            {deductions.map((item) => (
              <div key={item.key} className={cn("flex items-center justify-between gap-2", item.tone)}>
                <span>{item.key === "otherPos" ? item.label : `扣除${item.label}`}</span>
                <span className="font-mono font-semibold tabular-nums">{item.text}</span>
              </div>
            ))}
          </div>
        ) : null}

        <div
          className={cn(
            "mt-1.5 flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-xs font-bold",
            isNetNeg
              ? "bg-rose-500/[0.085] dark:bg-rose-500/[0.13]"
              : isNetPos
                ? "bg-emerald-500/[0.085] dark:bg-emerald-500/[0.12]"
                : "bg-black/[0.03] dark:bg-white/[0.05]",
          )}
        >
          <span className="text-slate-800 dark:text-slate-100">当日最终净利润</span>
          <span
            className={cn(
              "font-mono text-[15px] leading-none font-black tracking-tight tabular-nums",
              isNetNeg
                ? "text-rose-500 dark:text-rose-400"
                : isNetPos
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-700 dark:text-slate-200",
            )}
          >
            {money(netProfit)}
          </span>
        </div>

        {includeOrders ? (
          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-black/[0.055] pt-1.5 text-[10.5px] dark:border-white/[0.065]">
            <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-400 dark:text-slate-500">
              <span
                aria-hidden="true"
                className={cn("h-2.5 w-1 shrink-0 rounded-full", orderScope === "true" ? "bg-emerald-500" : "bg-sky-500")}
              />
              <span className="truncate">{orderScope === "true" ? "当日真单" : "当日单量"}</span>
            </span>
            <span className="inline-flex shrink-0 items-baseline gap-1 font-mono tabular-nums">
              <strong
                className={cn(
                  "font-bold",
                  orderScope === "true"
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-sky-600 dark:text-sky-400",
                )}
              >
                {int(totalOrders)}
                <span className="ml-0.5 font-sans text-[9.5px] font-medium opacity-80">单</span>
              </strong>
              {orderScope === "all" && brushOrderCount > 0 ? (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                  <span className="text-[10px] font-medium text-rose-500/85 dark:text-rose-400/90">
                    含刷 {int(brushOrderCount)}
                  </span>
                </>
              ) : null}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function formatCompactCurrencyTick(value: number): string {
  const num = Number(value || 0);
  if (Math.abs(num) < 0.005) return "¥0";
  const sign = num < 0 ? "-" : "";
  const abs = Math.abs(num);
  if (abs >= 10000) {
    const w = abs / 10000;
    return `${sign}¥${Number.isInteger(w) ? w : w.toFixed(1).replace(/\.0$/, "")}w`;
  }
  if (abs >= 1000) {
    const k = abs / 1000;
    return `${sign}¥${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, "")}k`;
  }
  return `${sign}¥${Math.round(abs)}`;
}

interface TrendDotProps {
  cx?: number;
  cy?: number;
  index?: number;
  payload?: DashboardBusinessTrendPoint;
}

function ProfitPeakDot({
  cx,
  cy,
  index,
  payload,
  peakIndex,
  troughIndex,
  totalLength,
}: TrendDotProps & {
  peakIndex: number;
  troughIndex: number;
  totalLength: number;
}) {
  if (cx == null || cy == null || index == null || !payload) return null;
  const isSingle = totalLength === 1;
  const showExtrema = totalLength >= 2 && totalLength <= 62;
  const isPeak = showExtrema && index === peakIndex;
  const isTrough = showExtrema && index === troughIndex && troughIndex !== peakIndex;
  if (!isSingle && !isPeak && !isTrough) return null;

  const val = Number(payload.netProfit || 0);
  const isNegative = val < 0;
  const strokeColor = isNegative ? "#f43f5e" : "#10b981";
  const glowColor = isNegative ? "#fb7185" : "#34d399";
  const anchor = index <= 1 ? "start" : index >= totalLength - 2 ? "end" : "middle";
  const labelOffsetX = anchor === "start" ? 2 : anchor === "end" ? -2 : 0;

  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={8.5} fill={glowColor} fillOpacity={0.18} />
      <circle cx={cx} cy={cy} r={4} fill={strokeColor} stroke="var(--card)" strokeWidth={2} />
      {isPeak && val > 0 ? (
        <text
          x={cx + labelOffsetX}
          y={cy - 12}
          textAnchor={anchor}
          fill={strokeColor}
          fontSize={10}
          fontWeight={700}
          style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
        >
          {formatCompactCurrencyTick(val)}
        </text>
      ) : null}
    </g>
  );
}

function ProfitActiveDot(props: TrendDotProps) {
  const { cx, cy, payload } = props;
  if (cx == null || cy == null || !payload) return null;
  const isNegative = Number(payload.netProfit || 0) < 0;
  const color = isNegative ? "#f43f5e" : "#10b981";
  const halo = isNegative ? "#fb7185" : "#34d399";
  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={11} fill={halo} fillOpacity={0.2} />
      <circle cx={cx} cy={cy} r={5.5} fill="var(--card)" stroke={color} strokeWidth={2.25} />
      <circle cx={cx} cy={cy} r={2.2} fill={color} />
    </g>
  );
}

function OrderScopeToggle({
  value,
  onChange,
  size = "md",
  className,
}: {
  value: "all" | "true";
  onChange: (next: "all" | "true") => void;
  size?: "sm" | "md";
  className?: string;
}) {
  const isSmall = size === "sm";
  const options = isSmall
    ? ([
        { value: "all", label: "全部", dot: "bg-sky-500" },
        { value: "true", label: "仅真单", dot: "bg-emerald-500" },
      ] as const)
    : ([
        { value: "all", label: "全部订单", dot: "bg-sky-500" },
        { value: "true", label: "仅真单", dot: "bg-emerald-500" },
      ] as const);

  return (
    <div
      role="group"
      aria-label="订单口径"
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border border-black/8 bg-black/[0.03] dark:border-white/10 dark:bg-white/[0.04]",
        isSmall ? "gap-0.5 p-0.5" : "h-9 gap-0.5 p-1",
        className,
      )}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "inline-flex cursor-pointer items-center rounded-full font-sans font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              isSmall
                ? "h-5.5 gap-1 px-2 text-[10px] sm:h-5 sm:px-2"
                : "h-7 gap-1.5 px-2.5 text-[11px]",
              active
                ? "bg-white text-foreground shadow-2xs ring-1 ring-black/6 dark:bg-white/12 dark:ring-white/12"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span
              aria-hidden="true"
              className={cn("size-1.5 shrink-0 rounded-full", opt.dot, !active && "opacity-35")}
            />
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function formatCompactOrderTick(value: number): string {
  const num = Math.round(Number(value || 0));
  if (num <= 0) return "0";
  if (num >= 1000) {
    const k = num / 1000;
    return `${Number.isInteger(k) ? k : k.toFixed(1).replace(/\.0$/, "")}k单`;
  }
  return `${num}单`;
}

// 合并双轴图背景薄雾顶沿柱（<= 90 天启用，克制低干扰，突出前景盈亏极光曲线）
function CombinedOrderBarShape(props: {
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
      <rect x={x} y={y} width={width} height={capH} rx={Math.min(1, rx)} fill={capColor} fillOpacity={0.68} />
    </g>
  );
}

interface ProfitTrendSummary {
  offset: number;
  total: number;
  avg: number;
  max: number;
  min: number;
  peakIndex: number;
  troughIndex: number;
  hasVariance: boolean;
  hasMixedSign: boolean;
}

interface OrderTrendSummary {
  total: number;
  avg: number;
  max: number;
  peakIndex: number;
  hasVariance: boolean;
}

function computeProfitSummary(trend: DashboardBusinessTrendPoint[]): ProfitTrendSummary {
  if (!trend || trend.length === 0) {
    return {
      offset: 1,
      total: 0,
      avg: 0,
      max: 0,
      min: 0,
      peakIndex: -1,
      troughIndex: -1,
      hasVariance: false,
      hasMixedSign: false,
    };
  }
  let total = 0;
  let max = -Infinity;
  let min = Infinity;
  let peakIndex = 0;
  let troughIndex = -1;
  trend.forEach((item, idx) => {
    const val = Number(item.netProfit || 0);
    total += val;
    if (val > max) {
      max = val;
      peakIndex = idx;
    }
    if (val < min) {
      min = val;
      if (val < 0) troughIndex = idx;
    }
  });
  const avg = total / trend.length;
  const offset = max <= 0 ? 0 : min >= 0 ? 1 : max / (max - min);
  return {
    offset,
    total,
    avg,
    max,
    min,
    peakIndex: max > 0 ? peakIndex : -1,
    troughIndex,
    hasVariance: Math.abs(max - min) > 0.005,
    hasMixedSign: max > 0 && min < 0,
  };
}

function computeOrderSummary(
  trend: DashboardBusinessTrendPoint[],
  seriesKey: "orderCount" | "trueOrderCount",
): OrderTrendSummary {
  if (!trend || trend.length === 0) {
    return { total: 0, avg: 0, max: 0, peakIndex: -1, hasVariance: false };
  }
  let total = 0;
  let max = -Infinity;
  let min = Infinity;
  let peakIndex = -1;
  trend.forEach((item, idx) => {
    const val = Number(item[seriesKey] || 0);
    total += val;
    if (val > max) {
      max = val;
      peakIndex = idx;
    }
    if (val < min) min = val;
  });
  return {
    total,
    avg: total / trend.length,
    max: max === -Infinity ? 0 : max,
    peakIndex: max > 0 ? peakIndex : -1,
    hasVariance: max > min,
  };
}

export function DataOverview({
  data,
  rangePreset,
  onRangePresetChange,
  selectedPlatform = "",
  onSelectedPlatformChange,
  selectedShopName,
  shopOptions,
  onSelectedShopNameChange,
  startDate,
  endDate,
  onDateRangeChange,
  onStartDateChange,
  onEndDateChange,
  isLoading = false,
  lastSynced = null,
  onRefresh,
}: {
  data: StatsData | null;
  rangePreset?: string;
  onRangePresetChange?: (value: string) => void;
  selectedPlatform?: string;
  onSelectedPlatformChange?: (value: string) => void;
  selectedShopName: string;
  shopOptions: Shop[];
  onSelectedShopNameChange: (value: string) => void;
  startDate: string;
  endDate: string;
  onDateRangeChange?: (range: { startDate: string; endDate: string }) => void;
  onStartDateChange?: (value: string) => void;
  onEndDateChange?: (value: string) => void;
  isLoading?: boolean;
  lastSynced?: Date | null;
  onRefresh?: () => void;
}) {
  const router = useRouter();
  const chartUid = useId().replace(/:/g, "");
  const todayDate = new Date().toISOString().slice(0, 10);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  const mappedLocalShops = useMemo(() => {
    return shopOptions.map((shop) => ({
      id: shop.id || shop.name,
      name: shop.name,
      address: shop.address || "",
    }));
  }, [shopOptions]);

  const [trendPlatform, setTrendPlatform] = useState("all");
  const [trendShopName, setTrendShopName] = useState("all");
  const [orderScope, setOrderScope] = useState<"all" | "true">("all");
  const [trendShopState, setTrendShopState] = useState<{
    key: string;
    businessTrend: DashboardBusinessTrendPoint[];
    platformBusinessTrend: Record<string, DashboardBusinessTrendPoint[]>;
    error?: string;
  } | null>(null);
  const [trendShopReloadNonce, setTrendShopReloadNonce] = useState(0);
  const [calendarPlatform, setCalendarPlatform] = useState("all");
  const [calendarShopName, setCalendarShopName] = useState("all");
  const [calendarShopState, setCalendarShopState] = useState<{
    key: string;
    businessTrend: DashboardBusinessTrendPoint[];
    platformBusinessTrend: Record<string, DashboardBusinessTrendPoint[]>;
    error?: string;
  } | null>(null);
  const [calendarShopReloadNonce, setCalendarShopReloadNonce] = useState(0);
  const calendarShopCacheRef = useRef<
    Map<
      string,
      {
        businessTrend: DashboardBusinessTrendPoint[];
        platformBusinessTrend: Record<string, DashboardBusinessTrendPoint[]>;
      }
    >
  >(new Map());
  const [activeBreakdown, setActiveBreakdown] = useState<{
    label: string;
    items: { label: string; value: number }[];
  } | null>(null);

  // 弹窗打开时彻底锁定底层背景页面滚动，杜绝移动端滑动手势穿透
  useEffect(() => {
    if (activeBreakdown) {
      const originalOverflow = document.body.style.overflow;
      const originalTouchAction = document.body.style.touchAction;
      document.body.style.overflow = "hidden";
      document.body.style.touchAction = "none";
      return () => {
        document.body.style.overflow = originalOverflow;
        document.body.style.touchAction = originalTouchAction;
      };
    }
  }, [activeBreakdown]);

  const businessTrend = useMemo(() => data?.businessTrend || [], [data?.businessTrend]);
  const rangeDays = dashboardRangeDayCount({ rangePreset: rangePreset || "custom", startDate, endDate }, data?.rangeDays, isLoading);
  const platformBusinessTrend = useMemo(() => data?.platformBusinessTrend || {}, [data?.platformBusinessTrend]);
  const platformOptions = [
    { value: "all", label: "全部平台" },
    { value: "美团", label: "美团" },
    { value: "京东", label: "京东" },
    { value: "淘宝", label: "淘宝" },
    { value: "抖店", label: "抖店" },
    { value: "线下交易", label: "线下交易" },
  ];

  const localTodayDate = format(new Date(), "yyyy-MM-dd");
  const calendarShopSelectOptions = useMemo(
    () => [
      { value: "all", label: "全部店铺" },
      ...shopOptions.map((shop) => ({ value: shop.name, label: shop.name })),
    ],
    [shopOptions],
  );
  const resolvedTrendShop = selectedShopName
    ? "all"
    : shopOptions.some((shop) => shop.name === trendShopName)
      ? trendShopName
      : "all";
  const isUsingLocalTrendShop = !selectedShopName && resolvedTrendShop !== "all";
  const resolvedCalendarShop = selectedShopName
    ? "all"
    : shopOptions.some((shop) => shop.name === calendarShopName)
      ? calendarShopName
      : "all";
  const isUsingLocalCalendarShop = !selectedShopName && resolvedCalendarShop !== "all";
  const calendarReqStart = rangePreset === "all" ? "" : (startDate || data?.rangeStart || "");
  const calendarReqEnd = rangePreset === "all" ? localTodayDate : (endDate || data?.rangeEnd || "");
  const lastSyncedStamp = lastSynced ? lastSynced.getTime() : 0;
  const trendShopCacheKey = isUsingLocalTrendShop
    ? JSON.stringify([
        rangePreset || "",
        calendarReqStart,
        calendarReqEnd,
        selectedPlatform || "",
        resolvedTrendShop,
        lastSyncedStamp,
      ])
    : "";
  const calendarShopCacheKey = isUsingLocalCalendarShop
    ? JSON.stringify([
        rangePreset || "",
        calendarReqStart,
        calendarReqEnd,
        selectedPlatform || "",
        resolvedCalendarShop,
        lastSyncedStamp,
      ])
    : "";

  // 合并趋势图独立按店铺筛选时，与净利润日历共用 /api/stats 快照缓存，保持扣除项口径完全一致
  useEffect(() => {
    if (!isUsingLocalTrendShop || !trendShopCacheKey) return;
    const controller = new AbortController();
    const cached = calendarShopCacheRef.current.get(trendShopCacheKey);
    if (cached) {
      Promise.resolve().then(() => {
        if (!controller.signal.aborted) {
          setTrendShopState({ key: trendShopCacheKey, ...cached });
        }
      });
      return () => controller.abort();
    }

    const query = new URLSearchParams();
    if (rangePreset === "all") query.set("range", "all");
    if (calendarReqStart) query.set("startDate", calendarReqStart);
    if (calendarReqEnd) query.set("endDate", calendarReqEnd);
    query.set("shopName", resolvedTrendShop);
    if (selectedPlatform) query.set("platform", selectedPlatform);

    fetch(`/api/stats?${query.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload: StatsData = await res.json();
        const entry = {
          businessTrend: payload.businessTrend || [],
          platformBusinessTrend: payload.platformBusinessTrend || {},
        };
        if (calendarShopCacheRef.current.size >= 30) {
          const oldestKey = calendarShopCacheRef.current.keys().next().value;
          if (oldestKey) calendarShopCacheRef.current.delete(oldestKey);
        }
        calendarShopCacheRef.current.set(trendShopCacheKey, entry);
        if (!controller.signal.aborted) {
          setTrendShopState({ key: trendShopCacheKey, ...entry });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
          return;
        }
        setTrendShopState({
          key: trendShopCacheKey,
          businessTrend: [],
          platformBusinessTrend: {},
          error: "店铺趋势数据加载失败，请重试",
        });
      });

    return () => controller.abort();
  }, [
    isUsingLocalTrendShop,
    trendShopCacheKey,
    rangePreset,
    calendarReqStart,
    calendarReqEnd,
    selectedPlatform,
    resolvedTrendShop,
    trendShopReloadNonce,
  ]);

  const isTrendShopReady = isUsingLocalTrendShop && trendShopState?.key === trendShopCacheKey;
  const isTrendShopLoading = isUsingLocalTrendShop && !isTrendShopReady;
  const trendShopError = isTrendShopReady ? trendShopState?.error : undefined;
  const fallbackTrendShopState =
    trendShopState && !trendShopState.error && trendShopState.businessTrend.length > 0
      ? trendShopState
      : null;
  const trendSourceBusiness = isUsingLocalTrendShop
    ? (isTrendShopReady ? trendShopState!.businessTrend : (fallbackTrendShopState?.businessTrend ?? businessTrend))
    : businessTrend;
  const trendSourcePlatform = isUsingLocalTrendShop
    ? (isTrendShopReady ? trendShopState!.platformBusinessTrend : (fallbackTrendShopState?.platformBusinessTrend ?? platformBusinessTrend))
    : platformBusinessTrend;

  const activeTrendPlatform = selectedPlatform ? "all" : trendPlatform;
  const unifiedTrend = useMemo(
    () => (activeTrendPlatform === "all" ? trendSourceBusiness : (trendSourcePlatform[activeTrendPlatform] || [])),
    [activeTrendPlatform, trendSourceBusiness, trendSourcePlatform],
  );
  // 从现有 platformBusinessTrend 聚合每日各平台刷单数，零后端改动即可并入平台单量括号展示
  const platformBrushByDate = useMemo(() => {
    const map = new Map<string, Record<string, number>>();
    const entries = activeTrendPlatform === "all"
      ? Object.entries(trendSourcePlatform)
      : [[activeTrendPlatform, trendSourcePlatform[activeTrendPlatform] || []] as const];
    for (const [platform, points] of entries) {
      for (const pt of points || []) {
        const brush = Number(pt.brushOrderCount || 0);
        if (brush <= 0 || !pt.date) continue;
        const bucket = map.get(pt.date);
        if (bucket) {
          bucket[platform] = (bucket[platform] || 0) + brush;
        } else {
          map.set(pt.date, { [platform]: brush });
        }
      }
    }
    return map;
  }, [activeTrendPlatform, trendSourcePlatform]);
  const profitSummary = useMemo(() => computeProfitSummary(unifiedTrend), [unifiedTrend]);
  const orderSeriesKey: "orderCount" | "trueOrderCount" = orderScope === "true" ? "trueOrderCount" : "orderCount";
  const orderSummary = useMemo(
    () => computeOrderSummary(unifiedTrend, orderSeriesKey),
    [unifiedTrend, orderSeriesKey],
  );
  const showTrendShopSelect = !selectedShopName && shopOptions.length > 0;
  const showTrendPlatformSelect = !selectedPlatform;
  const isSingleLocalPlatform = !selectedPlatform && trendPlatform !== "all";
  const trendBaseSubtitle = orderScope === "true" ? "每日净利润与真单量对比" : "每日净利润与订单量对比";
  const trendSubtitle = [
    isUsingLocalTrendShop ? resolvedTrendShop : null,
    isSingleLocalPlatform ? trendPlatform : null,
    trendBaseSubtitle,
    isSingleLocalPlatform ? "不含公共经营成本" : null,
  ].filter(Boolean).join(" · ") + (isTrendShopLoading ? "（加载中…）" : "");

  // 净利润日历独立按店铺筛选时，复用 /api/stats 同口径按需拉取并按当前同步快照缓存
  useEffect(() => {
    if (!isUsingLocalCalendarShop || !calendarShopCacheKey) return;
    const controller = new AbortController();
    const cached = calendarShopCacheRef.current.get(calendarShopCacheKey);
    if (cached) {
      Promise.resolve().then(() => {
        if (!controller.signal.aborted) {
          setCalendarShopState({ key: calendarShopCacheKey, ...cached });
        }
      });
      return () => controller.abort();
    }

    const query = new URLSearchParams();
    if (rangePreset === "all") query.set("range", "all");
    if (calendarReqStart) query.set("startDate", calendarReqStart);
    if (calendarReqEnd) query.set("endDate", calendarReqEnd);
    query.set("shopName", resolvedCalendarShop);
    if (selectedPlatform) query.set("platform", selectedPlatform);

    fetch(`/api/stats?${query.toString()}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const payload: StatsData = await res.json();
        const entry = {
          businessTrend: payload.businessTrend || [],
          platformBusinessTrend: payload.platformBusinessTrend || {},
        };
        if (calendarShopCacheRef.current.size >= 30) {
          const oldestKey = calendarShopCacheRef.current.keys().next().value;
          if (oldestKey) calendarShopCacheRef.current.delete(oldestKey);
        }
        calendarShopCacheRef.current.set(calendarShopCacheKey, entry);
        if (!controller.signal.aborted) {
          setCalendarShopState({ key: calendarShopCacheKey, ...entry });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
          return;
        }
        setCalendarShopState({
          key: calendarShopCacheKey,
          businessTrend: [],
          platformBusinessTrend: {},
          error: "店铺日历数据加载失败，请重试",
        });
      });

    return () => controller.abort();
  }, [
    isUsingLocalCalendarShop,
    calendarShopCacheKey,
    rangePreset,
    calendarReqStart,
    calendarReqEnd,
    selectedPlatform,
    resolvedCalendarShop,
    calendarShopReloadNonce,
  ]);

  const isCalendarShopReady = isUsingLocalCalendarShop && calendarShopState?.key === calendarShopCacheKey;
  const isCalendarShopLoading = isUsingLocalCalendarShop && !isCalendarShopReady;
  const calendarShopError = isCalendarShopReady ? calendarShopState?.error : undefined;
  const fallbackCalendarShopState =
    calendarShopState && !calendarShopState.error && calendarShopState.businessTrend.length > 0
      ? calendarShopState
      : null;
  const calendarSourceBusinessTrend = isUsingLocalCalendarShop
    ? (isCalendarShopReady ? calendarShopState!.businessTrend : (fallbackCalendarShopState?.businessTrend ?? businessTrend))
    : businessTrend;
  const calendarSourcePlatformTrend = isUsingLocalCalendarShop
    ? (isCalendarShopReady ? calendarShopState!.platformBusinessTrend : (fallbackCalendarShopState?.platformBusinessTrend ?? platformBusinessTrend))
    : platformBusinessTrend;

  const activeCalendarPlatform = selectedPlatform || calendarPlatform;
  const calendarTrend =
    selectedPlatform || calendarPlatform === "all"
      ? calendarSourceBusinessTrend
      : (calendarSourcePlatformTrend[calendarPlatform] || []);
  const calendarScopeNote =
    !selectedPlatform && calendarPlatform !== "all"
      ? "单平台口径不含公共经营成本"
      : undefined;
  const showCalendarShopSelect = !selectedShopName && shopOptions.length > 0;
  const showCalendarPlatformSelect = !selectedPlatform;
  const calendarSubtitlePrefix = [
    isUsingLocalCalendarShop ? resolvedCalendarShop : null,
    activeCalendarPlatform && activeCalendarPlatform !== "all" ? activeCalendarPlatform : null,
  ].filter(Boolean).join(" · ");
  const calendarSubtitle = calendarSubtitlePrefix
    ? `${calendarSubtitlePrefix} · 每日盈亏热力分布与单日拆解${isCalendarShopLoading ? "（加载中…）" : ""}`
    : "每日盈亏热力分布与单日拆解";
  const contextLabel = [
    selectedPlatform || null,
    selectedShopName || "全部店铺",
    rangeDays > 0 ? `${int(rangeDays)} 天` : null,
  ].filter(Boolean).join(" · ");
  const grossProfit = Number(data?.userPaid || 0) - Number(data?.productCost || 0);
  const commissionTotal = Number(data?.platformCommission || 0) + Number(data?.companyCommission || 0);
  const extraExpenseTotal =
    Number(data?.deliveryExpense || 0) +
    Number(data?.promotionExpense || 0) +
    Number(data?.brushExpense || 0) +
    Number(data?.operatingExpense || 0) +
    Number(data?.otherExpense || 0);
  const netMargin = Number(data?.userPaid || 0) > 0 ? (Number(data?.netProfit || 0) / Number(data?.userPaid || 0)) * 100 : 0;
  return (
    <div className="space-y-5 sm:space-y-8">
      <OverviewAiPanel />
      <section className="overflow-hidden rounded-[28px] border border-black/8 bg-white/75 p-4 shadow-xs backdrop-blur-sm dark:border-white/10 dark:bg-white/4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3 border-b border-black/6 pb-3.5 dark:border-white/8">
          <div className="min-w-0 flex-1">
            <h1 className="text-[26px] font-black leading-none tracking-tight text-foreground sm:text-3xl">概览</h1>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              经营结果与趋势
            </p>
          </div>

          {onRefresh ? (
            <button
              onClick={onRefresh}
              disabled={isLoading}
              className="group relative flex h-10 shrink-0 items-center gap-2 rounded-full border border-black/8 bg-white/75 px-4 transition-all hover:border-primary/30 hover:bg-white sm:gap-2.5 sm:px-4 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/8 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer active:scale-95 shadow-2xs"
            >
              <div className={`flex h-5 w-5 items-center justify-center rounded-full ${isLoading ? "bg-primary/20" : "bg-black/5 transition-colors group-hover:bg-primary/15 dark:bg-white/10"}`}>
                <RefreshCw
                  size={12}
                  className={cn(
                    "transition-all duration-700",
                    isLoading ? "animate-spin text-primary" : "text-muted-foreground group-hover:rotate-180 group-hover:text-primary"
                  )}
                />
              </div>

              <div className="flex flex-col items-start leading-none">
                <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
                  {isLoading ? "同步中..." : "系统同步"}
                </span>
                <span className="mt-0.5 text-[10px] font-mono tabular-nums text-foreground/80 sm:text-[11px]">
                  {lastSynced && !isLoading ? format(lastSynced, "HH:mm:ss") : "点击刷新"}
                </span>
              </div>
            </button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">平台范围</label>
            <CustomSelect
              value={selectedPlatform}
              onChange={onSelectedPlatformChange || (() => {})}
              options={[
                { value: "", label: "全部平台" },
                { value: "美团", label: "美团" },
                { value: "京东", label: "京东" },
                { value: "淘宝", label: "淘宝" },
                { value: "抖店", label: "抖店" },
                { value: "线下交易", label: "线下交易" },
              ]}
              className="h-10"
              triggerClassName="h-full rounded-full border border-black/8 bg-white px-4 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">店铺范围</label>
            <CustomSelect
              value={selectedShopName}
              onChange={onSelectedShopNameChange}
              options={[{ value: "", label: "全部店铺" }, ...shopOptions.map((shop) => ({ value: shop.name, label: shop.name }))]}
              className="h-10"
              triggerClassName="h-full rounded-full border border-black/8 bg-white px-4 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
            />
          </div>
          <div className="col-span-2 space-y-1.5 lg:col-span-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">日期范围</label>
              {rangePreset === "all" && isLoading ? (
                <span className="text-[11px] text-muted-foreground">计算中...</span>
              ) : rangeDays > 0 ? (
                <span className="text-[11px] font-bold text-primary">共 {int(rangeDays)} 天</span>
              ) : null}
            </div>
            <DateRangePicker
              startDate={rangePreset === "all" ? "" : startDate}
              endDate={rangePreset === "all" ? "" : endDate}
              onPresetChange={onRangePresetChange}
              onChange={({ startDate: nextStart, endDate: nextEnd }) => {
                if (onDateRangeChange) {
                  onDateRangeChange({ startDate: nextStart, endDate: nextEnd });
                } else {
                  onStartDateChange?.(nextStart);
                  onEndDateChange?.(nextEnd);
                }
              }}
              maxDate={todayDate}
              includeToday={true}
              className="h-10 w-full"
              triggerClassName="h-full rounded-full border border-black/8 bg-white px-4 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
            />
            {rangePreset === "all" ? (
              <p aria-live="polite" className="px-1 text-[11px] leading-relaxed tabular-nums text-muted-foreground">
                {isLoading ? "正在确认统计起止日期..." : data?.rangeStart && data?.rangeEnd ? (
                  <>统计范围：<time dateTime={data.rangeStart}>{data.rangeStart}</time> 至 <time dateTime={data.rangeEnd}>{data.rangeEnd}</time></>
                ) : "统计范围尚未获取"}
              </p>
            ) : null}
          </div>
        </div>
      </section>

      {!data && isLoading ? (
        <DataOverviewSkeleton />
      ) : (
        <div className={cn("space-y-5 sm:space-y-8 transition-opacity duration-300", isLoading && "opacity-65 pointer-events-none")}>
          <div className="space-y-4 sm:space-y-5">
            {/* 经营概况核心卡片（全宽精修排布） */}
            {(() => {
              const netVal = Number(data?.netProfit || 0);
              const userPaidVal = Number(data?.userPaid || 0);
              const productCostVal = Number(data?.productCost || 0);
              const brushExpenseVal = Number(data?.brushExpense || 0);
              const isNeg = netVal < 0;
              const absVal = Math.abs(netVal);
              const formatted = absVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
              const [intPart, decPart] = formatted.split(".");
              const dailyAvgNet = rangeDays > 1 ? netVal / rangeDays : null;
              const dailyAvgPaid = rangeDays > 1 && userPaidVal > 0 ? userPaidVal / rangeDays : null;
              const costShare = userPaidVal > 0 ? Math.max(0, (productCostVal / userPaidVal) * 100) : 0;
              const brushShareVal = userPaidVal > 0 ? Math.max(0, (brushExpenseVal / userPaidVal) * 100) : 0;
              const grossMargin = userPaidVal > 0 ? (grossProfit / userPaidVal) * 100 : 0;
              const commissionShare = userPaidVal > 0 ? (commissionTotal / userPaidVal) * 100 : 0;
              const extraExpenseShare = userPaidVal > 0 ? (extraExpenseTotal / userPaidVal) * 100 : 0;
              const netBarWidth = Math.min(100, Math.max(0, Math.abs(netMargin)));

              return (
                <section className="relative z-20 rounded-[28px] border border-black/8 bg-white/75 p-4.5 shadow-xs backdrop-blur-md dark:border-white/10 dark:bg-white/4 sm:p-5 lg:p-6">
                  {/* 顶部环境柔和光晕 */}
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-clip rounded-[inherit]">
                    <div
                      className={cn(
                        "absolute -left-16 -top-16 h-56 w-72 rounded-full blur-3xl transition-all duration-700",
                        isNeg
                          ? "bg-rose-500/[0.06] dark:bg-rose-500/[0.11]"
                          : "bg-emerald-500/[0.06] dark:bg-emerald-500/[0.10]"
                      )}
                    />
                    <div
                      className={cn(
                        "absolute -right-20 -top-24 h-56 w-56 rounded-full blur-3xl transition-all duration-700",
                        isNeg
                          ? "bg-rose-500/[0.05] dark:bg-rose-500/[0.08]"
                          : "bg-sky-500/[0.04] dark:bg-emerald-400/[0.07]"
                      )}
                    />
                  </div>

                  {/* 顶栏标题与状态胶囊 */}
                  <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <Layers className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-[11px] font-black uppercase tracking-[0.16em] text-muted-foreground">经营概况</span>
                      <span className="rounded-full border border-black/6 bg-black/[0.025] px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground dark:border-white/8 dark:bg-white/[0.04]">
                        {contextLabel}
                      </span>
                    </div>

                    <div className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold shadow-2xs transition-colors",
                      !isNeg
                        ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : "border-rose-500/20 bg-rose-500/10 text-rose-500 dark:text-rose-400"
                    )}>
                      <span className={cn(
                        "h-1.5 w-1.5 rounded-full animate-pulse",
                        !isNeg ? "bg-emerald-500" : "bg-rose-500"
                      )} />
                      {!isNeg ? "净利润为正" : "净利润承压"}
                    </div>
                  </div>

                  {/* 主行：左侧净利润 Hero + 右侧收支三要素（auto + 1fr 消除中间空隙） */}
                  <div className="relative z-10 mt-3.5 grid gap-3.5 lg:mt-4 lg:grid-cols-[minmax(280px,auto)_minmax(0,1fr)] lg:items-center lg:gap-6">
                    {/* 左侧：净利润大字阶 + 净利率/日均胶囊 */}
                    <div className="min-w-0 lg:min-w-[310px] lg:border-r lg:border-black/6 lg:pr-6 dark:lg:border-white/8">
                      <div className="text-[11px] font-semibold text-muted-foreground/80">
                        周期综合净利润
                      </div>
                      <div className="mt-1 flex items-baseline">
                        <span className={cn(
                          "mr-1 font-mono text-xl font-bold transition-colors sm:text-2xl",
                          isNeg ? "text-rose-500 dark:text-rose-400" : "text-muted-foreground/75"
                        )}>
                          {isNeg ? "-¥" : "¥"}
                        </span>
                        <h2 className={cn(
                          "font-mono text-[34px] leading-none font-black tracking-[-0.03em] tabular-nums transition-colors sm:text-[44px] lg:text-[48px]",
                          isNeg ? "text-rose-500 dark:text-rose-400" : "text-foreground"
                        )}>
                          {intPart}
                        </h2>
                        <span className={cn(
                          "font-mono text-xl font-bold tabular-nums transition-colors sm:text-2xl",
                          isNeg ? "text-rose-500/75 dark:text-rose-400/75" : "text-muted-foreground/60"
                        )}>
                          .{decPart}
                        </span>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
                        <span className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-bold",
                          netMargin < 0
                            ? "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            : "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                        )}>
                          <span className="font-sans text-[10px] font-medium opacity-80">净利率</span>
                          {netMargin.toFixed(1)}%
                        </span>
                        {dailyAvgNet !== null ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-black/6 bg-black/[0.025] px-2 py-0.5 text-muted-foreground dark:border-white/8 dark:bg-white/[0.04]">
                            <span className="font-sans text-[10px]">日均</span>
                            <strong className={cn("font-bold", dailyAvgNet < 0 ? "text-rose-500 dark:text-rose-400" : "text-foreground")}>
                              {money(dailyAvgNet)}
                            </strong>
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* 右侧：收支流水三要素通透面板 */}
                    <div className="grid grid-cols-3 gap-2 rounded-2xl border border-black/6 bg-gradient-to-b from-black/[0.015] to-black/[0.03] p-3 dark:border-white/8 dark:from-white/[0.028] dark:to-white/[0.01] sm:gap-4 sm:p-4 lg:px-5 lg:py-4">
                      {/* 用户实付 */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground sm:text-[11px]">
                          <span className="truncate">用户实付</span>
                          <span className="hidden shrink-0 rounded-md bg-emerald-500/12 px-1.5 py-px font-mono text-[9px] leading-tight font-bold text-emerald-700 sm:inline-flex dark:text-emerald-400">
                            流入
                          </span>
                        </div>
                        <div className="mt-1.5 truncate font-mono text-sm leading-tight font-black tracking-tight text-foreground tabular-nums sm:text-xl lg:text-[22px]">
                          {money(userPaidVal)}
                        </div>
                        <div aria-hidden="true" className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8">
                          <div className={cn("h-full rounded-full bg-emerald-500/65 transition-all duration-500", userPaidVal > 0 ? "w-full" : "w-0")} />
                        </div>
                        <div className="mt-1.5 truncate text-[9px] text-muted-foreground/75 tabular-nums sm:text-[10px]">
                          {dailyAvgPaid !== null ? `日均流水 ${money(dailyAvgPaid)}` : "全渠道实付流水"}
                        </div>
                      </div>

                      {/* 商品成本 */}
                      <div className="min-w-0 border-l border-black/6 pl-2.5 dark:border-white/7 sm:pl-4">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground sm:text-[11px]">
                          <span className="truncate">商品成本</span>
                          {userPaidVal > 0 ? (
                            <span className="hidden shrink-0 rounded-md bg-black/6 px-1.5 py-px font-mono text-[9px] leading-tight font-semibold text-muted-foreground tabular-nums sm:inline-flex dark:bg-white/8">
                              {costShare.toFixed(1)}%
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1.5 truncate font-mono text-sm leading-tight font-black tracking-tight text-foreground tabular-nums sm:text-xl lg:text-[22px]">
                          {money(productCostVal)}
                        </div>
                        <div aria-hidden="true" className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8">
                          <div
                            className="h-full rounded-full bg-slate-400/80 transition-all duration-500 dark:bg-slate-400/70"
                            style={{ width: `${Math.min(100, costShare)}%` }}
                          />
                        </div>
                        <div className="mt-1.5 truncate text-[9px] text-muted-foreground/75 sm:text-[10px]">
                          货品出库总成本
                        </div>
                      </div>

                      {/* 刷单支出 */}
                      <div className="min-w-0 border-l border-black/6 pl-2.5 dark:border-white/7 sm:pl-4">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground sm:text-[11px]">
                          <span className="truncate">刷单支出</span>
                          {brushExpenseVal > 0 ? (
                            <span className="hidden shrink-0 rounded-md bg-rose-500/12 px-1.5 py-px font-mono text-[9px] leading-tight font-bold text-rose-600 sm:inline-flex dark:text-rose-400">
                              补单
                            </span>
                          ) : null}
                        </div>
                        <div className={cn(
                          "mt-1.5 truncate font-mono text-sm leading-tight font-black tracking-tight tabular-nums sm:text-xl lg:text-[22px]",
                          brushExpenseVal > 0 ? "text-rose-500 dark:text-rose-400" : "text-foreground"
                        )}>
                          {money(brushExpenseVal)}
                        </div>
                        <div aria-hidden="true" className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8">
                          <div
                            className="h-full rounded-full bg-rose-500/80 transition-all duration-500"
                            style={{ width: `${Math.min(100, brushShareVal)}%` }}
                          />
                        </div>
                        <div className="mt-1.5 truncate text-[9px] text-muted-foreground/75 tabular-nums sm:text-[10px]">
                          {userPaidVal > 0 && brushExpenseVal > 0
                            ? `占流水 ${brushShareVal.toFixed(1)}%`
                            : "营销补单支出"}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 底部利润构成 4 拆解项：分层磨砂微卡片 */}
                  <div className="relative z-10 mt-3.5 grid grid-cols-2 gap-2 sm:mt-4 sm:grid-cols-4 sm:gap-3">
                    {[
                      {
                        label: "商品毛利",
                        dot: "bg-emerald-500",
                        badge: userPaidVal > 0 ? `毛利率 ${grossMargin.toFixed(1)}%` : null,
                        value: money(grossProfit),
                        hint: "实付 - 商品成本",
                        tone: grossProfit < 0 ? "text-rose-500 dark:text-rose-400 font-bold" : "text-emerald-600 dark:text-emerald-400 font-black",
                        cardClass: "",
                        showRateBar: false,
                        breakdown: null,
                      },
                      {
                        label: "渠道与扣点",
                        dot: "bg-sky-500",
                        badge: null,
                        value: money(commissionTotal),
                        hint: userPaidVal > 0 && commissionTotal > 0
                          ? `佣金与技术费 · 占 ${commissionShare.toFixed(1)}%`
                          : "平台佣金与技术费",
                        tone: "text-foreground font-bold",
                        cardClass: "",
                        showRateBar: false,
                        breakdown: [
                          { label: "平台佣金", value: Number(data?.platformCommission || 0) },
                          { label: "公司扣点", value: Number(data?.companyCommission || 0) },
                        ].filter((b) => b.value !== 0),
                      },
                      {
                        label: "运营与支出",
                        dot: "bg-rose-500",
                        badge: null,
                        value: money(extraExpenseTotal),
                        hint: userPaidVal > 0 && extraExpenseTotal > 0
                          ? `配送/推广/经营 · 占 ${extraExpenseShare.toFixed(1)}%`
                          : "配送/推广/经营成本",
                        tone: extraExpenseTotal > 0 ? "text-rose-500 dark:text-rose-400 font-bold" : "text-foreground font-bold",
                        cardClass: "",
                        showRateBar: false,
                        breakdown: [
                          { label: "配送费", value: Number(data?.deliveryExpense || 0) },
                          { label: "推广费", value: Number(data?.promotionExpense || 0) },
                          { label: "刷单支出", value: Number(data?.brushExpense || 0) },
                          { label: "经营成本", value: Number(data?.operatingExpense || 0) },
                          { label: "其他支出", value: Number(data?.otherExpense || 0) },
                        ].filter((b) => b.value !== 0),
                      },
                      {
                        label: "百元净利",
                        dot: netMargin < 0 ? "bg-rose-500" : "bg-emerald-500",
                        badge: "每百元实付",
                        value: `${netMargin.toFixed(1)}元`,
                        hint: "综合净利润率",
                        tone: netMargin < 0 ? "text-rose-500 dark:text-rose-400 font-bold" : "text-emerald-600 dark:text-emerald-400 font-black",
                        cardClass: netMargin < 0
                          ? "border-rose-500/18 bg-gradient-to-br from-rose-500/[0.06] to-white/60 dark:border-rose-400/18 dark:from-rose-500/[0.09] dark:to-white/[0.015]"
                          : "border-emerald-500/18 bg-gradient-to-br from-emerald-500/[0.06] to-white/60 dark:border-emerald-400/18 dark:from-emerald-500/[0.09] dark:to-white/[0.015]",
                        showRateBar: true,
                        breakdown: null,
                      },
                    ].map((item) => {
                      const hasBreakdown = Boolean(item.breakdown && item.breakdown.length > 0);
                      const openMobileBreakdown = () => {
                        if (!hasBreakdown || typeof window === "undefined") return;
                        if (window.matchMedia("(min-width: 640px)").matches) return;
                        setActiveBreakdown({ label: item.label, items: item.breakdown! });
                      };
                      return (
                        <div
                          key={item.label}
                          className="group/breakdown relative z-10 min-w-0 hover:z-30 has-[:focus-visible]:z-30"
                        >
                          <div
                            tabIndex={hasBreakdown ? 0 : undefined}
                            aria-label={hasBreakdown ? `${item.label}明细` : undefined}
                            onClick={hasBreakdown ? openMobileBreakdown : undefined}
                            onKeyDown={
                              hasBreakdown
                                ? (event) => {
                                    if (event.key === "Enter" || event.key === " ") {
                                      if (typeof window !== "undefined" && !window.matchMedia("(min-width: 640px)").matches) {
                                        event.preventDefault();
                                        setActiveBreakdown({ label: item.label, items: item.breakdown! });
                                      }
                                    }
                                  }
                                : undefined
                            }
                            className={cn(
                              "peer/breakdown relative flex h-full min-w-0 flex-col justify-between rounded-2xl border border-black/6 bg-white/65 p-2.5 transition-colors duration-75 dark:border-white/8 dark:bg-white/[0.025] sm:p-3.5",
                              item.cardClass,
                              hasBreakdown && "cursor-pointer sm:cursor-default hover:border-primary/30 hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:hover:border-primary/40 dark:hover:bg-white/[0.05]",
                            )}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <div className="flex min-w-0 items-center gap-1.5 text-[10px] font-bold text-muted-foreground sm:text-[11px]">
                                <span className={cn("size-1.5 shrink-0 rounded-full", item.dot)} />
                                <span className="truncate">{item.label}</span>
                              </div>
                              {hasBreakdown ? (
                                <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-primary/8 px-1.5 py-0.5 text-[9px] leading-none font-bold text-primary/85 transition-colors group-hover/breakdown:bg-primary/14 group-hover/breakdown:text-primary sm:text-[10px]">
                                  明细 <ArrowUpRight className="h-2.5 w-2.5 sm:hidden" aria-hidden="true" />
                                </span>
                              ) : item.badge ? (
                                <span className="hidden shrink-0 font-mono text-[9px] font-semibold text-muted-foreground/75 tabular-nums sm:inline">
                                  {item.badge}
                                </span>
                              ) : null}
                            </div>
                            <div className={cn("mt-1.5 truncate font-mono text-base leading-tight tracking-tight tabular-nums sm:text-lg", item.tone)}>
                              {item.value}
                            </div>
                            {item.showRateBar ? (
                              <div className="mt-1.5 flex items-center gap-2">
                                <div aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-black/6 dark:bg-white/10">
                                  <div
                                    className={cn(
                                      "h-full rounded-full transition-all duration-500",
                                      netMargin < 0 ? "bg-rose-500" : "bg-emerald-500",
                                    )}
                                    style={{ width: `${netBarWidth}%` }}
                                  />
                                </div>
                                <span className="shrink-0 text-[9px] text-muted-foreground/75 sm:text-[10px]">
                                  {item.hint}
                                </span>
                              </div>
                            ) : (
                              <div className="mt-1 truncate text-[9px] text-muted-foreground/75 tabular-nums sm:text-[10px]">
                                {item.hint}
                              </div>
                            )}
                          </div>

                          {/* 桌面端纯 CSS 预挂载悬浮层：零 JS / 零 Portal / 零 Floating UI 布局测量 */}
                          {hasBreakdown ? (
                            <div
                              role="tooltip"
                              className="pointer-events-none invisible absolute bottom-[calc(100%+10px)] left-1/2 z-40 hidden w-72 max-w-[calc(100vw-32px)] -translate-x-1/2 translate-y-1 rounded-[20px] border border-border/80 bg-popover p-3.5 text-popover-foreground opacity-0 shadow-xl shadow-black/12 ring-1 ring-foreground/[0.03] transition-[opacity,transform,visibility] duration-100 ease-out will-change-[opacity,transform] dark:shadow-black/50 sm:block sm:group-hover/breakdown:visible sm:group-hover/breakdown:translate-y-0 sm:group-hover/breakdown:opacity-100 sm:peer-focus-visible/breakdown:visible sm:peer-focus-visible/breakdown:translate-y-0 sm:peer-focus-visible/breakdown:opacity-100"
                            >
                              <ExpenseBreakdownDetails label={item.label} items={item.breakdown!} />
                              <span
                                aria-hidden="true"
                                className="absolute -bottom-[5px] left-1/2 size-2.5 -translate-x-1/2 rotate-45 border-b border-r border-border/80 bg-popover"
                              />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })()}

          <PlatformProfitOverview data={data} />
        </div>

      <Panel
        className="relative z-10 hover:z-20 focus-within:z-20"
        title="净利润日历"
        subtitle={calendarSubtitle}
        actionMobileStack
        action={
          showCalendarShopSelect || showCalendarPlatformSelect ? (
            <div
              className={cn(
                showCalendarShopSelect && showCalendarPlatformSelect
                  ? "grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center"
                  : "w-full sm:w-auto",
              )}
            >
              {showCalendarShopSelect ? (
                <CustomSelect
                  value={resolvedCalendarShop}
                  onChange={(value) => {
                    setCalendarShopName(value);
                  }}
                  options={calendarShopSelectOptions}
                  className="h-9 min-w-0 sm:min-w-32 sm:max-w-44 shrink-0"
                  triggerClassName="h-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
                />
              ) : null}
              {showCalendarPlatformSelect ? (
                <CustomSelect
                  value={calendarPlatform}
                  onChange={setCalendarPlatform}
                  options={platformOptions}
                  className="h-9 min-w-0 sm:min-w-29 shrink-0"
                  triggerClassName="h-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
                />
              ) : null}
            </div>
          ) : undefined
        }
      >
        {calendarShopError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/[0.05] px-4 py-6 text-xs text-rose-600 dark:text-rose-400">
            <span>{calendarShopError}</span>
            <button
              type="button"
              onClick={() => {
                calendarShopCacheRef.current.delete(calendarShopCacheKey);
                setCalendarShopState(null);
                setCalendarShopReloadNonce((n) => n + 1);
              }}
              className="cursor-pointer rounded-full border border-rose-500/30 bg-white/80 px-3 py-1 font-bold text-rose-600 transition-colors hover:bg-rose-500/10 dark:bg-white/5 dark:text-rose-300"
            >
              重新加载
            </button>
          </div>
        ) : (
          <div className={cn("transition-opacity duration-150", isCalendarShopLoading && "pointer-events-none opacity-55")}>
            <NetProfitCalendar
              key={`${calendarTrend[0]?.date || ""}:${calendarTrend.at(-1)?.date || ""}`}
              points={calendarTrend}
              todayDate={localTodayDate}
              scopeNote={calendarScopeNote}
            />
          </div>
        )}
      </Panel>

      {(() => {
        const retryTrendShop = () => {
          calendarShopCacheRef.current.delete(trendShopCacheKey);
          setTrendShopState(null);
          setTrendShopReloadNonce((n) => n + 1);
        };

        const hasProfitPeak = profitSummary.max > 0;
        const hasProfitTrough = profitSummary.min < 0;
        const hasBothProfitExtrema = hasProfitPeak && hasProfitTrough;
        const isTrueOrder = orderScope === "true";
        const barColor = isTrueOrder ? "#10b981" : "#0ea5e9";
        const barCapColor = isTrueOrder ? "#34d399" : "#38bdf8";
        const barFillId = `${chartUid}-order-bar-${orderScope}`;
        const useCustomBarShape = unifiedTrend.length <= 90;
        const showBothSelects = showTrendShopSelect && showTrendPlatformSelect;

        return (
          <section className="relative z-20 min-w-0 rounded-[28px] border border-black/8 bg-white/75 p-4 shadow-xs backdrop-blur-sm hover:z-[25] focus-within:z-[25] dark:border-white/10 dark:bg-white/4 sm:p-5">
            {/* 顶栏：店铺 / 平台 / 全部订单·去刷单 */}
            <div className="mb-3.5 flex flex-col gap-2.5 sm:mb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-base font-black tracking-tight text-foreground sm:text-lg">
                    盈亏与单量趋势
                  </h2>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground sm:mt-1 sm:text-sm">
                    {trendSubtitle}
                  </p>
                </div>
                <div className="mt-0.5 shrink-0 sm:hidden">
                  <OrderScopeToggle value={orderScope} onChange={setOrderScope} size="sm" />
                </div>
              </div>

              {/* 移动端筛选行 */}
              {showTrendShopSelect || showTrendPlatformSelect ? (
                <div className={cn("grid gap-2 sm:hidden", showBothSelects ? "grid-cols-2" : "grid-cols-1")}>
                  {showTrendShopSelect ? (
                    <CustomSelect
                      value={resolvedTrendShop}
                      onChange={setTrendShopName}
                      options={calendarShopSelectOptions}
                      className="h-8.5 min-w-0"
                      triggerClassName="h-full rounded-full border border-black/8 bg-white px-3 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
                    />
                  ) : null}
                  {showTrendPlatformSelect ? (
                    <CustomSelect
                      value={trendPlatform}
                      onChange={setTrendPlatform}
                      options={platformOptions}
                      className="h-8.5 min-w-0"
                      triggerClassName="h-full rounded-full border border-black/8 bg-white px-3 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
                    />
                  ) : null}
                </div>
              ) : null}

              {/* 桌面/平板统一筛选条 */}
              <div className="hidden flex-wrap items-center gap-2 sm:flex sm:justify-end">
                {showTrendShopSelect ? (
                  <CustomSelect
                    value={resolvedTrendShop}
                    onChange={setTrendShopName}
                    options={calendarShopSelectOptions}
                    className="h-9 min-w-28 max-w-44"
                    triggerClassName="h-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
                  />
                ) : null}
                {showTrendPlatformSelect ? (
                  <CustomSelect
                    value={trendPlatform}
                    onChange={setTrendPlatform}
                    options={platformOptions}
                    className="h-9 min-w-28"
                    triggerClassName="h-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3"
                  />
                ) : null}
                <OrderScopeToggle value={orderScope} onChange={setOrderScope} size="md" />
              </div>
            </div>

            {/* 双指标摘要带：兼具左轴曲线 / 右轴柱状图例语义 */}
            {!trendShopError && unifiedTrend.length > 0 ? (
              <div
                className={cn(
                  "mb-2.5 flex flex-col gap-2 border-b border-black/[0.045] pb-3 text-[11px] text-muted-foreground transition-opacity duration-150 dark:border-white/[0.05] lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-x-5 lg:gap-y-1.5 lg:pb-2.5",
                  isTrendShopLoading && "opacity-55",
                )}
              >
                {/* 左侧：净利润（曲线） */}
                <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2.5 sm:gap-y-1">
                  <div className="flex items-baseline justify-between gap-2.5 sm:justify-start">
                    <span className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="h-[2.5px] w-3 shrink-0 rounded-full bg-emerald-500" />
                      <span className="text-[10.5px] text-muted-foreground/80 sm:text-[10px]">净利</span>
                      <strong
                        className={cn(
                          "font-mono text-[15px] font-black tracking-tight tabular-nums sm:text-sm sm:tracking-normal",
                          profitSummary.total > 0
                            ? "text-emerald-600 dark:text-emerald-400"
                            : profitSummary.total < 0
                              ? "text-rose-500 dark:text-rose-400"
                              : "text-foreground",
                        )}
                      >
                        {money(profitSummary.total)}
                      </strong>
                    </span>
                    <span aria-hidden="true" className="hidden text-muted-foreground/25 sm:inline">|</span>
                    <span className="font-mono text-[10.5px] tabular-nums">
                      <span className="font-sans text-muted-foreground/80">日均</span>{" "}
                      <strong className={cn("font-bold", profitSummary.avg > 0 ? "text-emerald-600/90 dark:text-emerald-400/90" : profitSummary.avg < 0 ? "text-rose-500/90 dark:text-rose-400/90" : "text-foreground")}>
                        {money(profitSummary.avg)}
                      </strong>
                    </span>
                  </div>
                  {hasProfitPeak || hasProfitTrough ? (
                    <div
                      className={cn(
                        "font-mono text-[10px] tabular-nums",
                        hasBothProfitExtrema
                          ? "grid grid-cols-2 gap-1.5 sm:flex sm:items-center"
                          : "flex items-center gap-1.5",
                      )}
                    >
                      {hasProfitPeak ? (
                        <span
                          className={cn(
                            "inline-flex min-w-0 items-center rounded-full bg-emerald-500/8 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-400",
                            hasBothProfitExtrema ? "justify-between gap-1 sm:justify-start" : "gap-1",
                          )}
                        >
                          <span className="inline-flex shrink-0 items-center gap-1">
                            <span className="size-1.5 rounded-full bg-emerald-500" />
                            <span>峰</span>
                          </span>
                          <span className="truncate">{money(profitSummary.max)}</span>
                        </span>
                      ) : null}
                      {hasProfitTrough ? (
                        <span
                          className={cn(
                            "inline-flex min-w-0 items-center rounded-full bg-rose-500/8 px-2 py-0.5 font-semibold text-rose-600 dark:text-rose-400",
                            hasBothProfitExtrema ? "justify-between gap-1 sm:justify-start" : "gap-1",
                          )}
                        >
                          <span className="inline-flex shrink-0 items-center gap-1">
                            <span className="size-1.5 rounded-full bg-rose-500" />
                            <span>谷</span>
                          </span>
                          <span className="truncate">{money(profitSummary.min)}</span>
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* 右侧：订单量（背景薄雾柱） */}
                <div className="flex flex-wrap items-center justify-between gap-x-2.5 gap-y-1 border-t border-black/[0.04] pt-2 dark:border-white/[0.045] lg:border-t-0 lg:pt-0">
                  <div className="flex items-baseline gap-2.5">
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "h-2.5 w-1.5 shrink-0 rounded-[1.5px]",
                          isTrueOrder ? "bg-emerald-500/75 dark:bg-emerald-400/75" : "bg-sky-500/75 dark:bg-sky-400/75",
                        )}
                      />
                      <span className="text-[10.5px] text-muted-foreground/80 sm:text-[10px]">
                        {isTrueOrder ? "真单" : "单量"}
                      </span>
                      <strong
                        className={cn(
                          "font-mono text-sm font-black tabular-nums",
                          isTrueOrder ? "text-emerald-600 dark:text-emerald-400" : "text-sky-600 dark:text-sky-400",
                        )}
                      >
                        {int(orderSummary.total)}
                        <span className="ml-0.5 font-sans text-[10px] font-semibold text-muted-foreground">单</span>
                      </strong>
                    </span>
                    <span aria-hidden="true" className="text-muted-foreground/25">|</span>
                    <span className="font-mono text-[10.5px] tabular-nums">
                      <span className="font-sans text-muted-foreground/80">日均</span>{" "}
                      <strong className="font-bold text-foreground">{orderSummary.avg.toFixed(1)}</strong>{" "}
                      <span className="font-sans text-[10px] text-muted-foreground">单</span>
                    </span>
                  </div>
                  {orderSummary.max > 0 ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums",
                        isTrueOrder
                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                          : "bg-sky-500/10 text-sky-700 dark:text-sky-300",
                      )}
                    >
                      <span className={cn("size-1.5 rounded-full", isTrueOrder ? "bg-emerald-500" : "bg-sky-500")} />
                      峰 {int(orderSummary.max)} 单
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* 双轴合并极光画布 */}
            {trendShopError ? (
              <div className="flex h-72 flex-wrap items-center justify-center gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/[0.05] px-4 text-xs text-rose-600 dark:text-rose-400 sm:h-84">
                <span>{trendShopError}</span>
                <button
                  type="button"
                  onClick={retryTrendShop}
                  className="cursor-pointer rounded-full border border-rose-500/30 bg-white/80 px-3 py-1 font-bold text-rose-600 transition-colors hover:bg-rose-500/10 dark:bg-white/5 dark:text-rose-300"
                >
                  重新加载
                </button>
              </div>
            ) : unifiedTrend.length === 0 ? (
              <div className="flex h-72 items-center justify-center rounded-2xl border border-dashed border-black/10 text-xs text-muted-foreground dark:border-white/10 sm:h-84">
                当前筛选范围暂无走势数据
              </div>
            ) : (
              <div
                className={cn(
                  "h-72 w-full transition-opacity duration-150 sm:h-84 [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-tooltip-wrapper]:transition-none! [&_*:focus]:outline-none",
                  isTrendShopLoading && "pointer-events-none opacity-55",
                )}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    accessibilityLayer={false}
                    data={unifiedTrend}
                    margin={{ top: 26, right: 6, left: 2, bottom: 2 }}
                    barCategoryGap="24%"
                  >
                    <defs>
                      <linearGradient id={`${chartUid}-profit-stroke`} x1="0" y1="0" x2="0" y2="1">
                        {profitSummary.offset > 0 ? (
                          <>
                            <stop offset="0%" stopColor="#34d399" stopOpacity={1} />
                            <stop offset={`${(profitSummary.offset * 100).toFixed(3)}%`} stopColor="#10b981" stopOpacity={1} />
                          </>
                        ) : null}
                        {profitSummary.offset < 1 ? (
                          <>
                            <stop offset={`${(profitSummary.offset * 100).toFixed(3)}%`} stopColor="#f43f5e" stopOpacity={1} />
                            <stop offset="100%" stopColor="#fb7185" stopOpacity={1} />
                          </>
                        ) : null}
                      </linearGradient>
                      <linearGradient id={`${chartUid}-profit-fill`} x1="0" y1="0" x2="0" y2="1">
                        {profitSummary.offset > 0 ? (
                          <>
                            <stop offset="0%" stopColor="#10b981" stopOpacity={0.28} />
                            <stop offset={`${(profitSummary.offset * 48).toFixed(3)}%`} stopColor="#10b981" stopOpacity={0.14} />
                            <stop offset={`${(profitSummary.offset * 82).toFixed(3)}%`} stopColor="#10b981" stopOpacity={0.055} />
                            <stop offset={`${(profitSummary.offset * 100).toFixed(3)}%`} stopColor="#10b981" stopOpacity={0.008} />
                          </>
                        ) : null}
                        {profitSummary.offset < 1 ? (
                          <>
                            <stop offset={`${(profitSummary.offset * 100).toFixed(3)}%`} stopColor="#f43f5e" stopOpacity={0.015} />
                            <stop offset={`${((profitSummary.offset + (1 - profitSummary.offset) * 0.52) * 100).toFixed(3)}%`} stopColor="#f43f5e" stopOpacity={0.14} />
                            <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.28} />
                          </>
                        ) : null}
                      </linearGradient>
                      <linearGradient id={barFillId} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={barColor} stopOpacity={unifiedTrend.length > 90 ? (isTrueOrder ? 0.25 : 0.32) : (isTrueOrder ? 0.17 : 0.22)} />
                        <stop offset="65%" stopColor={barColor} stopOpacity={isTrueOrder ? 0.06 : 0.08} />
                        <stop offset="100%" stopColor={barColor} stopOpacity={0.008} />
                      </linearGradient>
                      <filter id={`${chartUid}-profit-glow`} x="-8%" y="-60%" width="116%" height="220%">
                        <feDropShadow
                          dx="0"
                          dy="4"
                          stdDeviation="3.5"
                          floodColor={profitSummary.offset === 0 ? "#f43f5e" : "#10b981"}
                          floodOpacity="0.28"
                        />
                      </filter>
                    </defs>
                    <CartesianGrid vertical={false} strokeDasharray="2 5" stroke="rgba(148,163,184,0.16)" />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={28}
                      tickMargin={10}
                      tick={{ fill: "var(--muted-foreground)", fillOpacity: 0.72, fontSize: 10.5, fontFamily: "var(--font-mono)" }}
                    />
                    <YAxis
                      yAxisId="profit"
                      tickLine={false}
                      axisLine={false}
                      width={48}
                      tickMargin={6}
                      tickFormatter={formatCompactCurrencyTick}
                      tick={{ fill: "var(--muted-foreground)", fillOpacity: 0.74, fontSize: 10.5, fontFamily: "var(--font-mono)" }}
                    />
                    <YAxis
                      yAxisId="order"
                      orientation="right"
                      tickLine={false}
                      axisLine={false}
                      width={42}
                      tickMargin={6}
                      allowDecimals={false}
                      domain={[0, (dataMax: number) => Math.max(4, Math.ceil(dataMax * 1.45))]}
                      tickFormatter={formatCompactOrderTick}
                      tick={{ fill: "var(--muted-foreground)", fillOpacity: 0.56, fontSize: 10, fontFamily: "var(--font-mono)" }}
                    />
                    {profitSummary.hasMixedSign ? (
                      <ReferenceLine yAxisId="profit" y={0} stroke="rgba(148,163,184,0.34)" strokeWidth={1} />
                    ) : null}
                    {unifiedTrend.length >= 2 && profitSummary.hasVariance ? (
                      <ReferenceLine
                        yAxisId="profit"
                        y={profitSummary.avg}
                        stroke={profitSummary.avg < 0 ? "rgba(244,63,94,0.32)" : "rgba(16,185,129,0.28)"}
                        strokeDasharray="4 4"
                        strokeWidth={1}
                      />
                    ) : null}
                    <Tooltip
                      isAnimationActive={false}
                      animationDuration={0}
                      cursor={{ stroke: "rgba(148,163,184,0.38)", strokeWidth: 1, strokeDasharray: "3 4" }}
                      allowEscapeViewBox={{ x: true, y: true }}
                      wrapperStyle={{ zIndex: 1000, outline: "none", pointerEvents: "none", transition: "none" }}
                      content={(
                        <ChartTooltip
                          valueFormatter={amountTooltip}
                          nameMap={{ netProfit: "净利润" }}
                          includeOrders
                          orderScope={orderScope}
                          platformBrushByDate={platformBrushByDate}
                        />
                      )}
                    />
                    <Bar
                      yAxisId="order"
                      dataKey={orderSeriesKey}
                      name={orderSeriesKey}
                      isAnimationActive={false}
                      maxBarSize={26}
                      fill={`url(#${barFillId})`}
                      radius={useCustomBarShape ? undefined : [1.5, 1.5, 0, 0]}
                      shape={
                        useCustomBarShape
                          ? (barProps: { x?: number; y?: number; width?: number; height?: number }) => (
                              <CombinedOrderBarShape
                                x={barProps.x}
                                y={barProps.y}
                                width={barProps.width}
                                height={barProps.height}
                                fillId={barFillId}
                                capColor={barCapColor}
                              />
                            )
                          : undefined
                      }
                    />
                    <Area
                      yAxisId="profit"
                      type="monotone"
                      dataKey="netProfit"
                      name="netProfit"
                      isAnimationActive={false}
                      stroke={profitSummary.hasVariance ? `url(#${chartUid}-profit-stroke)` : (profitSummary.max < 0 ? "#f43f5e" : "#10b981")}
                      fill={`url(#${chartUid}-profit-fill)`}
                      strokeWidth={unifiedTrend.length > 60 ? 1.65 : 2.35}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter={profitSummary.hasVariance ? `url(#${chartUid}-profit-glow)` : undefined}
                      baseValue={0}
                      dot={(dotProps) => {
                        const { key, ...rest } = dotProps;
                        return (
                          <ProfitPeakDot
                            key={key}
                            {...rest}
                            peakIndex={profitSummary.peakIndex}
                            troughIndex={profitSummary.troughIndex}
                            totalLength={unifiedTrend.length}
                          />
                        );
                      }}
                      activeDot={<ProfitActiveDot />}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        );
      })()}

      <OrderTimeAnalysis buckets={data?.orderTimeDistribution || []} rangeDays={data?.rangeDays || 1} brushWithoutTime={data?.orderTimeBrushWithoutTime || 0} />
        </div>
      )}
      {isCalendarOpen && (
        <PromotionCalendarModal
          initialDate={todayDate}
          localShops={mappedLocalShops}
          onClose={() => setIsCalendarOpen(false)}
        />
      )}

      {/* 移动端费用与扣点明细弹窗（PC 端仅保留悬停浮层） */}
      {activeBreakdown ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs animate-in fade-in duration-200 touch-none overscroll-contain sm:hidden"
          onClick={() => setActiveBreakdown(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${activeBreakdown.label}明细`}
            className="w-full max-w-sm overflow-hidden rounded-[24px] border border-border/80 bg-popover p-4 text-popover-foreground shadow-2xl ring-1 ring-foreground/[0.03] animate-in zoom-in-95 duration-200 touch-auto overscroll-contain motion-reduce:animate-none"
            onClick={(e) => e.stopPropagation()}
          >
            <ExpenseBreakdownDetails label={activeBreakdown.label} items={activeBreakdown.items} onClose={() => setActiveBreakdown(null)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
