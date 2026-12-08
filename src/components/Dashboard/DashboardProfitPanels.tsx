"use client";

import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  ShieldCheck,
  Store,
  TrendingDown,
  TrendingUp,
  Trophy,
} from "lucide-react";
import { FinanceMath } from "@/lib/math";
import type { DashboardBusinessTrendPoint, StatsData } from "@/lib/types";
import { cn, getPlatformMeta } from "@/lib/utils";

const PLATFORM_BAR_COLORS: Record<string, string> = {
  美团: "bg-[#FFD000]",
  京东: "bg-red-500",
  淘宝: "bg-orange-500",
  抖店: "bg-sky-500",
  线下交易: "bg-emerald-500",
};

const WEEKDAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;
const SHORT_WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"] as const;

const countFormatter = new Intl.NumberFormat("zh-CN");

function normalizeZero(value: number): number {
  return Object.is(value, -0) || Math.abs(value) < 0.005 ? 0 : value;
}

function formatMoney(value: number): string {
  const safe = normalizeZero(Number(value || 0));
  const absFormatted = Math.abs(safe).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${safe < 0 ? "-" : ""}¥${absFormatted}`;
}

function amountColor(value: number): string {
  const safe = normalizeZero(value);
  if (safe > 0) return "text-emerald-600 dark:text-emerald-400";
  if (safe < 0) return "text-rose-600 dark:text-rose-400";
  return "text-muted-foreground";
}

type PlatformSummary = {
  platform: string;
  orders: number;
  trueOrders: number;
  brushOrders: number;
  userPaid: number;
  profit: number;
};

function OrderQualityBar({
  orders,
  trueOrders,
  brushOrders,
  className,
}: {
  orders: number;
  trueOrders: number;
  brushOrders: number;
  className?: string;
}) {
  const truePct = orders > 0 ? Math.min(100, (trueOrders / orders) * 100) : 0;
  const brushPct = orders > 0 ? Math.min(100 - truePct, (brushOrders / orders) * 100) : 0;

  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-1 w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/10",
        trueOrders > 0 && brushOrders > 0 && "gap-px",
        className,
      )}
    >
      {trueOrders > 0 ? (
        <span
          className="h-full shrink-0 rounded-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${truePct}%` }}
        />
      ) : null}
      {brushOrders > 0 ? (
        <span
          className="h-full shrink-0 rounded-full bg-rose-500 transition-all duration-300"
          style={{ width: `${brushPct}%` }}
        />
      ) : null}
    </div>
  );
}

function PlatformChannelCard({
  row,
  rank,
  totalOrders,
  isTotal = false,
}: {
  row: PlatformSummary;
  rank?: number;
  totalOrders: number;
  isTotal?: boolean;
}) {
  const meta = getPlatformMeta(row.platform);
  const hasOrders = row.orders > 0;
  const hasActivity = hasOrders || normalizeZero(row.profit) !== 0;
  const shareText =
    !isTotal && totalOrders > 0 && hasOrders
      ? `${((row.orders / totalOrders) * 100).toFixed(1)}%`
      : null;
  const avgProfit = hasOrders ? FinanceMath.divide(row.profit, row.orders) : 0;
  const isTopProfit = !isTotal && rank === 1 && normalizeZero(row.profit) > 0;

  return (
    <div
      className={cn(
        "group relative flex w-[176px] shrink-0 snap-start flex-col justify-between rounded-2xl border p-3.5 transition-all sm:w-auto",
        isTotal
          ? "border-primary/20 bg-gradient-to-b from-primary/[0.055] via-white/80 to-white/60 shadow-[0_1px_3px_rgba(0,0,0,0.02)] hover:border-primary/35 dark:from-primary/[0.09] dark:via-white/[0.035] dark:to-white/[0.02]"
          : isTopProfit
            ? "border-amber-500/25 bg-gradient-to-b from-amber-500/[0.045] via-white/80 to-white/60 hover:border-amber-500/40 dark:from-amber-500/[0.07] dark:via-white/[0.03] dark:to-white/[0.02]"
            : "border-black/8 bg-white/80 shadow-[0_1px_3px_rgba(0,0,0,0.02)] hover:border-black/16 dark:border-white/8 dark:bg-white/[0.03] dark:hover:border-white/16",
        !isTotal && !hasActivity && "opacity-45 hover:opacity-75",
      )}
    >
      <div>
        {/* 顶行：图标 + 平台名 + 总盘/占比徽章 */}
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {!isTotal && hasActivity && typeof rank === "number" ? (
              <span
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-[9px] font-black",
                  isTopProfit
                    ? "border border-amber-500/35 bg-amber-500/15 text-amber-600 dark:text-amber-400"
                    : "bg-black/5 text-muted-foreground dark:bg-white/8",
                )}
              >
                {rank}
              </span>
            ) : null}
            {meta?.iconSrc ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={meta.iconSrc}
                alt=""
                className="size-4 shrink-0 rounded-xs object-contain"
              />
            ) : (
              <span className="flex size-4 shrink-0 items-center justify-center rounded-xs bg-black/5 text-muted-foreground dark:bg-white/10">
                <Store className="size-3" aria-hidden="true" />
              </span>
            )}
            <span className="truncate text-xs font-black tracking-tight text-foreground">
              {isTotal ? "全渠道合计" : meta?.name || row.platform}
            </span>
          </div>

          {isTotal ? (
            <span className="shrink-0 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-primary">
              总盘
            </span>
          ) : shareText ? (
            <span className="shrink-0 rounded-md border border-black/6 bg-black/[0.03] px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-muted-foreground dark:border-white/8 dark:bg-white/6">
              {shareText}
            </span>
          ) : (
            <span className="shrink-0 font-mono text-[10px] font-medium text-muted-foreground/50">
              0%
            </span>
          )}
        </div>

        {/* 主数：净利润 */}
        <div
          className={cn(
            "mt-2.5 truncate font-mono text-lg leading-tight font-black tracking-tight tabular-nums sm:text-[19px]",
            hasActivity ? amountColor(row.profit) : "text-muted-foreground/45",
          )}
          title={formatMoney(row.profit)}
        >
          {formatMoney(row.profit)}
        </div>

        {/* 次行：订单数 + 单均净利 */}
        <div className="mt-1 flex items-baseline justify-between gap-1.5 font-mono text-[10px] tabular-nums">
          <span className={cn(hasOrders ? "font-bold text-foreground/90" : "text-muted-foreground/55")}>
            {countFormatter.format(row.orders)}
            <span className="ml-0.5 font-sans font-medium text-muted-foreground">单</span>
          </span>
          {hasOrders ? (
            <span className="truncate text-muted-foreground/80">
              均 {formatMoney(avgProfit)}
            </span>
          ) : (
            <span className="text-muted-foreground/45">暂无订单</span>
          )}
        </div>

        {/* 微型真/刷单双色质量条 */}
        <OrderQualityBar
          orders={row.orders}
          trueOrders={row.trueOrders}
          brushOrders={row.brushOrders}
          className="mt-2 h-1"
        />
      </div>

      {/* 底行：真单 / 刷单 */}
      <div className="mt-2.5 flex items-center justify-between gap-1 text-[10px]">
        <span className="flex items-center gap-1 text-muted-foreground">
          <span
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              row.trueOrders > 0 ? "bg-emerald-500" : "bg-muted-foreground/30",
            )}
          />
          <span>真单</span>
          <span
            className={cn(
              "font-mono tabular-nums",
              row.trueOrders > 0 ? "font-black text-foreground" : "font-medium text-muted-foreground/50",
            )}
          >
            {countFormatter.format(row.trueOrders)}
          </span>
        </span>

        {row.brushOrders > 0 ? (
          <span className="shrink-0 rounded-md bg-rose-500/12 px-1.5 py-0.5 font-mono text-[10px] leading-none font-bold text-rose-500 tabular-nums dark:text-rose-400">
            刷 {countFormatter.format(row.brushOrders)}
          </span>
        ) : (
          <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-600/80 dark:text-emerald-400/80">
            {hasOrders ? "100% 真实" : "—"}
          </span>
        )}
      </div>
    </div>
  );
}

const DEFAULT_PLATFORM_ORDER = ["美团", "京东", "淘宝", "抖店", "线下交易"];

export function PlatformProfitOverview({ data }: { data: StatsData | null }) {
  const [isDesktopTableOpen, setIsDesktopTableOpen] = useState(false);
  const desktopTableId = useId();

  const { allRows, activeRows } = useMemo(() => {
    const trend = data?.platformBusinessTrend || {};
    const columns = new Map(data?.platformMatrix?.columns.map((column) => [column.platform, column]));
    const platforms = new Set([...columns.keys(), ...Object.keys(trend)]);
    const orderIndex = (name: string) => {
      const idx = DEFAULT_PLATFORM_ORDER.indexOf(name);
      return idx === -1 ? 99 : idx;
    };

    const allRows = [...platforms]
      .map((platform): PlatformSummary => {
        const points = trend[platform] || [];
        const column = columns.get(platform);
        const trueOrders = column?.trueOrderCount ?? points.reduce((sum, day) => sum + day.trueOrderCount, 0);
        const brushOrders = column?.brushOrderCount ?? points.reduce((sum, day) => sum + day.brushOrderCount, 0);
        return {
          platform,
          trueOrders,
          brushOrders,
          orders: column?.totalCount ?? (trueOrders + brushOrders),
          userPaid: points.reduce((sum, day) => FinanceMath.add(sum, Number(day.userPaid || 0)), 0),
          profit: points.reduce((sum, day) => FinanceMath.add(sum, day.netProfit), 0),
        };
      })
      .sort((left, right) => {
        const leftActive = left.orders > 0 || normalizeZero(left.profit) !== 0 ? 1 : 0;
        const rightActive = right.orders > 0 || normalizeZero(right.profit) !== 0 ? 1 : 0;
        if (leftActive !== rightActive) return rightActive - leftActive;
        if (leftActive === 0) return orderIndex(left.platform) - orderIndex(right.platform);
        return right.profit - left.profit || right.orders - left.orders;
      });

    const activeRows = allRows.filter((row) => row.orders > 0 || normalizeZero(row.profit) !== 0);
    return { allRows, activeRows };
  }, [data?.platformBusinessTrend, data?.platformMatrix]);

  const matrix = data?.platformMatrix;
  const rowsProfitSum = activeRows.reduce((sum, row) => FinanceMath.add(sum, row.profit), 0);
  const rowsUserPaidSum = activeRows.reduce((sum, row) => FinanceMath.add(sum, row.userPaid), 0);
  const total: PlatformSummary = {
    platform: "全渠道",
    orders: matrix?.grandTotal ?? activeRows.reduce((sum, row) => sum + row.orders, 0),
    trueOrders: matrix?.trueOrderTotal ?? activeRows.reduce((sum, row) => sum + row.trueOrders, 0),
    brushOrders: matrix?.brushOrderTotal ?? activeRows.reduce((sum, row) => sum + row.brushOrders, 0),
    userPaid: typeof data?.userPaid === "number" ? data.userPaid : rowsUserPaidSum,
    profit: data?.netProfit ?? rowsProfitSum,
  };
  const hasAnyUserPaid =
    total.userPaid > 0.005 || activeRows.some((row) => row.userPaid > 0.005);

  const trueRate = total.orders > 0 ? (total.trueOrders / total.orders) * 100 : 0;
  const shareRows = activeRows
    .filter((row) => row.orders > 0)
    .sort((left, right) => right.orders - left.orders || right.profit - left.profit);
  const topByOrders = shareRows[0] ?? null;
  const operatingExpense = Number(data?.operatingExpense || 0);
  const hasPublicExpenseGap =
    operatingExpense > 0.005 || Math.abs(FinanceMath.add(rowsProfitSum, -total.profit)) > 0.01;
  const avgOrderValue =
    total.orders > 0 && typeof data?.userPaid === "number"
      ? FinanceMath.divide(data.userPaid, total.orders)
      : null;
  const avgNetProfit =
    total.orders > 0 ? FinanceMath.divide(total.profit, total.orders) : null;
  const hasAnyData = activeRows.length > 0;
  const hasEmptyNetProfit =
    !hasAnyData && (normalizeZero(total.profit) !== 0 || operatingExpense > 0.005);

  return (
    <section className="relative min-w-0 overflow-clip rounded-[28px] border border-black/8 bg-white/75 p-4.5 shadow-xs backdrop-blur-md dark:border-white/10 dark:bg-white/4 sm:p-5">
      {/* 顶部微光环境光晕 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-clip rounded-[inherit]"
      >
        <div className="absolute -right-20 -top-20 h-56 w-56 rounded-full bg-sky-500/[0.05] blur-3xl transition-all duration-700 dark:bg-sky-500/[0.08]" />
      </div>

      {/* 顶栏 */}
      <div className="relative z-10 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Store className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <h2 className="shrink-0 whitespace-nowrap text-[11px] font-black uppercase tracking-[0.1em] text-muted-foreground sm:tracking-[0.16em]">
            平台利润
          </h2>
          <span className="hidden shrink-0 rounded-full border border-black/6 bg-black/[0.025] px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground sm:inline-flex dark:border-white/8 dark:bg-white/[0.04]">
            盈利与结构
          </span>
          {hasAnyData && hasPublicExpenseGap ? (
            <span className="hidden text-[11px] text-muted-foreground/75 tabular-nums md:inline">
              ·{" "}
              {operatingExpense > 0.005
                ? `全渠道已扣经营成本 ${formatMoney(operatingExpense)}`
                : "全渠道净利已扣公共经营费用"}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {total.orders > 0 ? (
            <div className="hidden items-center gap-2.5 text-[11px] text-muted-foreground xl:inline-flex">
              {avgOrderValue !== null ? (
                <span>
                  平均客单{" "}
                  <strong className="font-mono font-bold text-foreground tabular-nums">
                    {formatMoney(avgOrderValue)}
                  </strong>
                </span>
              ) : null}
              {topByOrders ? (
                <>
                  <span aria-hidden="true" className="text-muted-foreground/30">·</span>
                  <span>
                    主力{" "}
                    <strong className="font-semibold text-foreground">
                      {getPlatformMeta(topByOrders.platform)?.name || topByOrders.platform}
                    </strong>{" "}
                    <span className="font-mono tabular-nums">
                      {((topByOrders.orders / total.orders) * 100).toFixed(1)}%
                    </span>
                  </span>
                </>
              ) : null}
              {avgNetProfit !== null ? (
                <>
                  <span aria-hidden="true" className="text-muted-foreground/30">·</span>
                  <span>
                    单均净利{" "}
                    <strong className={cn("font-mono font-bold tabular-nums", amountColor(avgNetProfit))}>
                      {formatMoney(avgNetProfit)}
                    </strong>
                  </span>
                </>
              ) : null}
            </div>
          ) : null}

          {total.orders > 0 ? (
            <div className="inline-flex shrink-0 items-center overflow-hidden rounded-full border border-black/8 bg-black/[0.025] p-0.5 text-[10px] font-bold whitespace-nowrap tabular-nums sm:text-[11px] dark:border-white/10 dark:bg-white/[0.04]">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-1.5 py-0.5 text-emerald-700 sm:px-2.5 dark:text-emerald-400">
                <ShieldCheck className="size-3 shrink-0" aria-hidden="true" />
                <span>
                  <span className="hidden sm:inline">全渠道</span>真单率 {trueRate.toFixed(1)}%
                </span>
              </span>
              <span className="px-1.5 py-0.5 font-mono text-muted-foreground sm:px-2.5">
                <span className="hidden sm:inline">共 </span>
                {countFormatter.format(total.orders)} 单
              </span>
            </div>
          ) : (
            <span className="inline-flex shrink-0 items-center rounded-full border border-black/8 bg-black/[0.025] px-2.5 py-0.5 font-mono text-[10px] font-bold text-muted-foreground tabular-nums sm:text-[11px] dark:border-white/10 dark:bg-white/[0.04]">
              共 0 单
            </span>
          )}

          {hasAnyData ? (
            <button
              type="button"
              aria-expanded={isDesktopTableOpen}
              aria-controls={desktopTableId}
              onClick={() => setIsDesktopTableOpen((prev) => !prev)}
              className={cn(
                "hidden h-[26px] shrink-0 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold whitespace-nowrap transition-colors active:scale-[0.98] md:inline-flex",
                isDesktopTableOpen
                  ? "border-black/14 bg-black/[0.05] text-foreground dark:border-white/18 dark:bg-white/[0.09]"
                  : "border-black/8 bg-white/75 text-muted-foreground hover:border-black/14 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/18 dark:hover:text-foreground",
              )}
            >
              <span>{isDesktopTableOpen ? "收起明细" : "展开明细"}</span>
              <ChevronDown
                aria-hidden="true"
                className={cn(
                  "size-3.5 transition-transform duration-150",
                  isDesktopTableOpen && "rotate-180",
                )}
              />
            </button>
          ) : null}
        </div>
      </div>

      {hasAnyData ? (
        <div className="relative z-10 mt-3 flex flex-col gap-3">
          {/* 全渠道份额彩色分段流体条 + 图例（按订单占比降序） */}
          {total.orders > 0 ? (
            <div className="space-y-2 rounded-2xl border border-black/6 bg-white/60 p-2.5 backdrop-blur-sm dark:border-white/8 dark:bg-white/[0.02] sm:px-3.5 sm:py-3">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-black text-foreground">
                  <span className="size-1.5 rounded-full bg-primary" />
                  全渠道份额分布
                </span>
                <div className="flex items-center gap-3 font-mono text-[10px] text-muted-foreground tabular-nums sm:text-[11px]">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    真单 {countFormatter.format(total.trueOrders)}
                  </span>
                  {total.brushOrders > 0 ? (
                    <span className="inline-flex items-center gap-1 text-rose-500 dark:text-rose-400">
                      <span className="size-1.5 rounded-full bg-rose-500" />
                      刷单 {countFormatter.format(total.brushOrders)}
                    </span>
                  ) : (
                    <span className="font-semibold text-emerald-600/85 dark:text-emerald-400/85">
                      100% 真实
                    </span>
                  )}
                </div>
              </div>

              <div
                role="img"
                aria-label={`全渠道订单份额：${shareRows.map((row) => `${row.platform} ${(row.orders / total.orders * 100).toFixed(1)}%`).join("，")}`}
                className="flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-black/5 p-px dark:bg-white/6 sm:h-2.5"
              >
                {shareRows.map((row) => {
                  const pct = (row.orders / total.orders) * 100;
                  return (
                    <span
                      key={row.platform}
                      title={`${row.platform}：${countFormatter.format(row.orders)}单（${pct.toFixed(1)}%）`}
                      className={cn(
                        "h-full min-w-[3px] rounded-full transition-all duration-500",
                        PLATFORM_BAR_COLORS[row.platform] || "bg-primary",
                      )}
                      style={{ flex: row.orders }}
                    />
                  );
                })}
              </div>

              <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:flex">
                {shareRows.map((row) => {
                  const meta = getPlatformMeta(row.platform);
                  const pct = ((row.orders / total.orders) * 100).toFixed(1);
                  return (
                    <div
                      key={row.platform}
                      title={`${meta?.name || row.platform}：${countFormatter.format(row.orders)}单（${pct}%）· 净利 ${formatMoney(row.profit)}`}
                      className="flex items-center gap-1.5 font-medium"
                    >
                      {meta?.iconSrc ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={meta.iconSrc} alt="" className="size-3.5 shrink-0 object-contain" />
                      ) : (
                        <span className={cn("size-2 rounded-full", PLATFORM_BAR_COLORS[row.platform] || "bg-primary")} />
                      )}
                      <span className="font-bold text-foreground">{meta?.name || row.platform}</span>
                      <span className="font-mono text-muted-foreground tabular-nums">{pct}%</span>
                      <span className="font-mono text-[10px] text-muted-foreground/65 tabular-nums">
                        ({countFormatter.format(row.orders)}单)
                      </span>
                    </div>
                  );
                })}
                {!isDesktopTableOpen ? (
                  <span className="ml-auto hidden items-baseline gap-1.5 text-[11px] text-muted-foreground md:inline-flex">
                    <span>合计净利</span>
                    <strong className={cn("font-mono text-xs font-black tabular-nums", amountColor(total.profit))}>
                      {formatMoney(total.profit)}
                    </strong>
                  </span>
                ) : null}
              </div>
            </div>
          ) : !isDesktopTableOpen ? (
            <div className="hidden items-center justify-between gap-2 rounded-2xl border border-black/6 bg-white/60 px-3.5 py-2.5 text-[11px] text-muted-foreground dark:border-white/8 dark:bg-white/[0.02] md:flex">
              <span>当前区间暂无有效订单，含 {activeRows.length} 个渠道净利变动</span>
              <span className="inline-flex items-baseline gap-1.5">
                <span>合计净利</span>
                <strong className={cn("font-mono text-xs font-black tabular-nums", amountColor(total.profit))}>
                  {formatMoney(total.profit)}
                </strong>
              </span>
            </div>
          ) : null}

          {/* PC / 平板端：紧凑对齐列表（默认折叠，点击顶栏按钮展开） */}
          {isDesktopTableOpen ? (
          <div
            id={desktopTableId}
            className="hidden overflow-hidden rounded-2xl border border-black/7 bg-white/65 dark:border-white/8 dark:bg-white/[0.02] md:block"
          >
            <table className="w-full table-fixed border-collapse text-left">
              <thead>
                <tr className="border-b border-black/6 bg-black/[0.018] text-[11px] font-semibold text-muted-foreground/85 dark:border-white/7 dark:bg-white/[0.02]">
                  <th scope="col" className="w-[21%] py-2.5 pl-4 pr-2 lg:w-[18%] xl:w-[16%]">
                    平台
                  </th>
                  <th scope="col" className="w-[19%] py-2.5 pl-2 pr-4 text-right lg:w-[16%] lg:pr-6 xl:w-[14%]">
                    <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
                      <span>订单</span>
                      <span className="w-12 text-center">占比</span>
                    </div>
                  </th>
                  <th scope="col" className="w-[29%] py-2.5 pl-4 pr-3 lg:w-[25%] lg:pl-6 xl:w-[25%]">
                    <div className="flex items-center gap-2.5 whitespace-nowrap">
                      <span className="grid w-[74px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1 lg:w-[88px]">
                        <span className="text-right">真单</span>
                        <span className="text-muted-foreground/40">/</span>
                        <span className="text-left">刷单</span>
                      </span>
                      <span aria-hidden="true" className="min-w-[36px] flex-1" />
                      <span className="w-11 shrink-0 text-right">真单率</span>
                    </div>
                  </th>
                  {hasAnyUserPaid ? (
                    <th scope="col" className="hidden w-[13%] px-2 py-2.5 text-right lg:table-cell xl:w-[12%]">
                      实付流水
                    </th>
                  ) : null}
                  <th scope="col" className="w-[14%] px-2 py-2.5 text-right lg:w-[12%] xl:w-[10%]">
                    单均净利
                  </th>
                  {hasAnyUserPaid ? (
                    <th scope="col" className="hidden w-[10%] px-2 py-2.5 text-right xl:table-cell">
                      净利率
                    </th>
                  ) : null}
                  <th scope="col" className="w-[17%] pl-2 pr-4 py-2.5 text-right lg:w-[16%] xl:w-[13%]">
                    净利润
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.055]">
                {allRows.map((row, index) => {
                  const rank = index + 1;
                  const meta = getPlatformMeta(row.platform);
                  const hasOrders = row.orders > 0;
                  const safeProfit = normalizeZero(row.profit);
                  const hasActivity = hasOrders || safeProfit !== 0;
                  const isTopProfit = rank === 1 && safeProfit > 0;
                  const orderShare = total.orders > 0 && hasOrders ? (row.orders / total.orders) * 100 : null;
                  const rowTrueRate = hasOrders ? (row.trueOrders / row.orders) * 100 : null;
                  const avgProfit = hasOrders ? FinanceMath.divide(row.profit, row.orders) : null;
                  const marginPct = row.userPaid > 0.005 ? (row.profit / row.userPaid) * 100 : null;
                  const marginBarPct =
                    marginPct !== null && Math.abs(marginPct) > 0.05
                      ? Math.max(6, Math.min(100, Math.abs(marginPct)))
                      : 0;

                  return (
                    <tr
                      key={row.platform}
                      className={cn(
                        "group transition-colors hover:bg-black/[0.022] dark:hover:bg-white/[0.028]",
                        isTopProfit && "bg-amber-500/[0.028] dark:bg-amber-500/[0.032]",
                        !hasActivity && "opacity-45 hover:opacity-75",
                      )}
                    >
                      {/* 平台 */}
                      <td className="py-2.5 pl-4 pr-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              "flex size-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-black tabular-nums",
                              isTopProfit
                                ? "border border-amber-500/35 bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                : "bg-black/[0.045] text-muted-foreground dark:bg-white/[0.07]",
                            )}
                          >
                            {rank}
                          </span>
                          {meta?.iconSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={meta.iconSrc}
                              alt=""
                              className="size-4.5 shrink-0 rounded-xs object-contain"
                            />
                          ) : (
                            <span
                              className={cn(
                                "size-2.5 shrink-0 rounded-full",
                                PLATFORM_BAR_COLORS[row.platform] || "bg-primary",
                              )}
                            />
                          )}
                          <span className="truncate text-[13px] font-bold tracking-tight text-foreground">
                            {meta?.name || row.platform}
                          </span>
                        </div>
                      </td>

                      {/* 订单 / 占比 */}
                      <td className="py-2.5 pl-2 pr-4 text-right font-mono text-xs tabular-nums lg:pr-6">
                        {hasOrders ? (
                          <div className="inline-flex items-baseline justify-end gap-2">
                            <span className="font-bold text-foreground">
                              {countFormatter.format(row.orders)}
                              <span className="ml-0.5 font-sans text-[10px] font-medium text-muted-foreground/75">
                                单
                              </span>
                            </span>
                            <span className="w-12 rounded bg-black/[0.035] px-1 py-0.5 text-center text-[10px] font-semibold text-muted-foreground dark:bg-white/[0.05]">
                              {orderShare !== null ? `${orderShare.toFixed(1)}%` : "0%"}
                            </span>
                          </div>
                        ) : (
                          <div className="inline-flex items-baseline justify-end gap-2">
                            <span className="text-muted-foreground/45">0 单</span>
                            <span className="w-12 text-center text-[10px] text-muted-foreground/35">0%</span>
                          </div>
                        )}
                      </td>

                      {/* 真单 / 刷单 */}
                      <td className="py-2.5 pl-4 pr-3 lg:pl-6">
                        {hasOrders ? (
                          <div className="flex items-center gap-2.5 font-mono text-[11px] tabular-nums">
                            <div className="grid w-[74px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1 whitespace-nowrap lg:w-[88px]">
                              <span className="text-right font-bold text-emerald-600 dark:text-emerald-400">
                                {countFormatter.format(row.trueOrders)}
                              </span>
                              <span className="text-muted-foreground/40">/</span>
                              <span
                                className={cn(
                                  "text-left",
                                  row.brushOrders > 0
                                    ? "font-bold text-rose-500 dark:text-rose-400"
                                    : "text-muted-foreground/45",
                                )}
                              >
                                {countFormatter.format(row.brushOrders)}
                              </span>
                            </div>
                            <OrderQualityBar
                              orders={row.orders}
                              trueOrders={row.trueOrders}
                              brushOrders={row.brushOrders}
                              className="h-1.5 min-w-[36px] flex-1"
                            />
                            <span
                              className={cn(
                                "w-11 shrink-0 text-right text-[10px] font-semibold",
                                row.brushOrders === 0
                                  ? "text-emerald-600/85 dark:text-emerald-400/85"
                                  : "text-muted-foreground",
                              )}
                            >
                              {rowTrueRate !== null
                                ? row.brushOrders === 0
                                  ? "100%"
                                  : `${rowTrueRate.toFixed(1)}%`
                                : "—"}
                            </span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2.5">
                            <span className="w-[74px] shrink-0 text-center font-mono text-[11px] text-muted-foreground/40 lg:w-[88px]">
                              —
                            </span>
                            <div className="h-1.5 min-w-[36px] flex-1 rounded-full bg-black/[0.04] dark:bg-white/[0.05]" />
                            <span className="w-11 shrink-0 text-right font-mono text-[10px] text-muted-foreground/40">
                              —
                            </span>
                          </div>
                        )}
                      </td>

                      {/* 实付流水 */}
                      {hasAnyUserPaid ? (
                        <td className="hidden px-2 py-2.5 text-right font-mono text-xs font-medium text-foreground/85 tabular-nums lg:table-cell">
                          {row.userPaid > 0.005 ? (
                            formatMoney(row.userPaid)
                          ) : (
                            <span className="text-muted-foreground/45">—</span>
                          )}
                        </td>
                      ) : null}

                      {/* 单均净利 */}
                      <td className="px-2 py-2.5 text-right font-mono text-xs font-medium tabular-nums">
                        {avgProfit !== null ? (
                          <span className="text-muted-foreground">{formatMoney(avgProfit)}</span>
                        ) : (
                          <span className="text-muted-foreground/45">—</span>
                        )}
                      </td>

                      {/* 净利率 */}
                      {hasAnyUserPaid ? (
                        <td className="hidden px-2 py-2.5 text-right font-mono text-xs tabular-nums xl:table-cell">
                          {marginPct !== null ? (
                            <div className="inline-flex flex-col items-end gap-1">
                              <span
                                className={cn(
                                  "text-[11px] leading-none font-semibold",
                                  marginPct > 0
                                    ? "text-emerald-600/90 dark:text-emerald-400/90"
                                    : marginPct < 0
                                      ? "text-rose-500/90 dark:text-rose-400/90"
                                      : "text-muted-foreground",
                                )}
                              >
                                {marginPct.toFixed(1)}%
                              </span>
                              <span
                                aria-hidden="true"
                                className="h-[2.5px] w-14 overflow-hidden rounded-full bg-black/6 dark:bg-white/8"
                              >
                                <span
                                  className={cn(
                                    "ml-auto block h-full rounded-full",
                                    safeProfit < 0 ? "bg-rose-500/75" : "bg-emerald-500/75",
                                  )}
                                  style={{ width: `${marginBarPct}%` }}
                                />
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground/45">—</span>
                          )}
                        </td>
                      ) : null}

                      {/* 净利润 */}
                      <td className="py-2.5 pl-2 pr-4 text-right font-mono text-[13px] font-black tracking-tight tabular-nums lg:text-sm">
                        <span className={cn(hasActivity ? amountColor(row.profit) : "text-muted-foreground/45")}>
                          {formatMoney(row.profit)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                {(() => {
                  const totalMeta = getPlatformMeta("全渠道");
                  const totalMarginPct = total.userPaid > 0.005 ? (total.profit / total.userPaid) * 100 : null;
                  return (
                    <tr className="border-t border-black/8 bg-black/[0.022] dark:border-white/10 dark:bg-white/[0.032]">
                      <td className="py-2.5 pl-4 pr-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          {totalMeta?.iconSrc ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={totalMeta.iconSrc}
                              alt=""
                              className="size-5 shrink-0 rounded-xs object-contain"
                            />
                          ) : (
                            <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary">
                              <Store className="size-3" aria-hidden="true" />
                            </span>
                          )}
                          <span className="truncate text-[13px] font-black tracking-tight text-foreground">
                            全渠道合计
                          </span>
                          <span className="hidden shrink-0 rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[9px] leading-none font-bold text-primary lg:inline-flex">
                            总盘
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 pl-2 pr-4 text-right font-mono text-xs tabular-nums lg:pr-6">
                        <div className="inline-flex items-baseline justify-end gap-2">
                          <span className="font-black text-foreground">
                            {countFormatter.format(total.orders)}
                            <span className="ml-0.5 font-sans text-[10px] font-medium text-muted-foreground/80">
                              单
                            </span>
                          </span>
                          <span className="w-12 rounded bg-black/[0.045] px-1 py-0.5 text-center text-[10px] font-bold text-foreground/75 dark:bg-white/[0.07]">
                            100%
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 pl-4 pr-3 lg:pl-6">
                        <div className="flex items-center gap-2.5 font-mono text-[11px] tabular-nums">
                          <div className="grid w-[74px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-1 whitespace-nowrap lg:w-[88px]">
                            <span className="text-right font-black text-emerald-600 dark:text-emerald-400">
                              {countFormatter.format(total.trueOrders)}
                            </span>
                            <span className="text-muted-foreground/40">/</span>
                            <span
                              className={cn(
                                "text-left",
                                total.brushOrders > 0
                                  ? "font-black text-rose-500 dark:text-rose-400"
                                  : "text-muted-foreground/50",
                              )}
                            >
                              {countFormatter.format(total.brushOrders)}
                            </span>
                          </div>
                          <OrderQualityBar
                            orders={total.orders}
                            trueOrders={total.trueOrders}
                            brushOrders={total.brushOrders}
                            className="h-1.5 min-w-[36px] flex-1"
                          />
                          <span className="w-11 shrink-0 text-right text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            {total.orders > 0
                              ? total.brushOrders === 0
                                ? "100%"
                                : `${trueRate.toFixed(1)}%`
                              : "—"}
                          </span>
                        </div>
                      </td>

                      {hasAnyUserPaid ? (
                        <td className="hidden px-2 py-2.5 text-right font-mono text-xs font-bold text-foreground tabular-nums lg:table-cell">
                          {formatMoney(total.userPaid)}
                        </td>
                      ) : null}

                      <td className="px-2 py-2.5 text-right font-mono text-xs font-bold tabular-nums">
                        {avgNetProfit !== null ? (
                          <span className={amountColor(avgNetProfit)}>{formatMoney(avgNetProfit)}</span>
                        ) : (
                          <span className="text-muted-foreground/45">—</span>
                        )}
                      </td>

                      {hasAnyUserPaid ? (
                        <td className="hidden px-2 py-2.5 text-right font-mono text-[11px] font-bold tabular-nums xl:table-cell">
                          {totalMarginPct !== null ? (
                            <div className="inline-flex flex-col items-end gap-1">
                              <span className={cn("leading-none", amountColor(totalMarginPct))}>
                                {totalMarginPct.toFixed(1)}%
                              </span>
                              <span
                                aria-hidden="true"
                                className="h-[2.5px] w-14 overflow-hidden rounded-full bg-black/8 dark:bg-white/10"
                              >
                                <span
                                  className={cn(
                                    "ml-auto block h-full rounded-full",
                                    normalizeZero(total.profit) < 0 ? "bg-rose-500" : "bg-emerald-500",
                                  )}
                                  style={{
                                    width: `${
                                      Math.abs(totalMarginPct) > 0.05
                                        ? Math.max(6, Math.min(100, Math.abs(totalMarginPct)))
                                        : 0
                                    }%`,
                                  }}
                                />
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground/45">—</span>
                          )}
                        </td>
                      ) : null}

                      <td
                        className="py-2.5 pl-2 pr-4 text-right font-mono text-sm font-black tracking-tight tabular-nums lg:text-[15px]"
                        title={
                          hasPublicExpenseGap && operatingExpense > 0.005
                            ? `已扣除公共经营成本 ${formatMoney(operatingExpense)}`
                            : undefined
                        }
                      >
                        <span className={amountColor(total.profit)}>{formatMoney(total.profit)}</span>
                      </td>
                    </tr>
                  );
                })()}
              </tfoot>
            </table>
          </div>
          ) : null}

          {/* 移动端：紧凑卡片（横滑 / 小平板双列） */}
          <div className="-mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-1.5 scrollbar-none sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 md:hidden">
            <PlatformChannelCard row={total} totalOrders={total.orders} isTotal />
            {allRows.map((row, index) => (
              <PlatformChannelCard
                key={row.platform}
                row={row}
                rank={index + 1}
                totalOrders={total.orders}
              />
            ))}
          </div>

          {/* 中窄屏补充摘要（xl+ 桌面端已在顶栏展示） */}
          {(total.orders > 0 || hasPublicExpenseGap) ? (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-0.5 text-[10px] text-muted-foreground xl:hidden">
              {total.orders > 0 && avgOrderValue !== null ? (
                <span>
                  平均客单{" "}
                  <strong className="font-mono font-bold text-foreground tabular-nums">
                    {formatMoney(avgOrderValue)}
                  </strong>
                  {avgNetProfit !== null ? (
                    <>
                      {" "}· 单均净利{" "}
                      <strong className={cn("font-mono font-bold tabular-nums", amountColor(avgNetProfit))}>
                        {formatMoney(avgNetProfit)}
                      </strong>
                    </>
                  ) : null}
                </span>
              ) : null}
              {hasPublicExpenseGap ? (
                <span className="text-muted-foreground/80 md:hidden">
                  {operatingExpense > 0.005
                    ? `已扣经营成本 ${formatMoney(operatingExpense)}`
                    : "已扣公共经营费用"}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="relative z-10 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-black/10 bg-black/[0.014] px-4 py-4 dark:border-white/10 dark:bg-white/[0.016]">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-black/6 bg-black/[0.03] text-muted-foreground/65 dark:border-white/8 dark:bg-white/[0.04]">
              <Store className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-foreground/85">当前筛选范围暂无平台数据</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground/75">
                调整上方日期或店铺筛选后将自动汇总各渠道盈利与订单结构
              </p>
            </div>
          </div>
          {hasEmptyNetProfit ? (
            <span className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-black/8 bg-white/75 px-2.5 py-1 font-mono text-[10px] text-muted-foreground tabular-nums dark:border-white/10 dark:bg-white/[0.04]">
              <span>
                全渠道净利{" "}
                <strong className={cn("font-bold", amountColor(total.profit))}>
                  {formatMoney(total.profit)}
                </strong>
              </span>
              {operatingExpense > 0.005 ? (
                <span>· 已扣经营成本 {formatMoney(operatingExpense)}</span>
              ) : null}
            </span>
          ) : null}
        </div>
      )}
    </section>
  );
}

const MS_PER_DAY = 86_400_000;

type HeatLevel = -3 | -2 | -1 | 0 | 1 | 2 | 3 | 4;

// 极净扁平色阶：做减法去掉拟物高光、亮边框与外发光，直接复用全站 emerald / rose 纯净阶梯，单月与全年 365 格均干净通透
const HEAT_LEVEL_CLASSES: Record<HeatLevel, string> = {
  [-3]: "bg-rose-500 dark:bg-rose-500/90",
  [-2]: "bg-rose-300 dark:bg-rose-500/[0.45]",
  [-1]: "bg-rose-100 dark:bg-rose-500/[0.18]",
  0: "bg-slate-900/[0.045] dark:bg-white/[0.045]",
  1: "bg-emerald-100 dark:bg-emerald-500/[0.16]",
  2: "bg-emerald-300/80 dark:bg-emerald-500/[0.34]",
  3: "bg-emerald-500/75 dark:bg-emerald-500/[0.62]",
  4: "bg-emerald-500 dark:bg-[#10c488]",
};

// 零外扩极简内描边选中态：不膨胀占位、无多余霓虹外发光
const HEAT_SELECTED_INSET_CLASSES: Record<HeatLevel, string> = {
  [-3]: "shadow-[inset_0_0_0_2px_rgba(255,255,255,0.92)] dark:shadow-[inset_0_0_0_1.75px_rgba(255,255,255,0.92)]",
  [-2]: "shadow-[inset_0_0_0_1.75px_#e11d48] dark:shadow-[inset_0_0_0_1.5px_#fda4af]",
  [-1]: "shadow-[inset_0_0_0_1.75px_#f43f5e] dark:shadow-[inset_0_0_0_1.5px_#fb7185]",
  0: "shadow-[inset_0_0_0_1.75px_#475569] dark:shadow-[inset_0_0_0_1.5px_rgba(226,232,240,0.8)]",
  1: "shadow-[inset_0_0_0_1.75px_#10b981] dark:shadow-[inset_0_0_0_1.5px_#34d399]",
  2: "shadow-[inset_0_0_0_1.75px_#059669] dark:shadow-[inset_0_0_0_1.5px_#6ee7b7]",
  3: "shadow-[inset_0_0_0_1.75px_rgba(255,255,255,0.9)] dark:shadow-[inset_0_0_0_1.5px_#a7f3d0]",
  4: "shadow-[inset_0_0_0_2px_rgba(255,255,255,0.94)] dark:shadow-[inset_0_0_0_1.75px_rgba(255,255,255,0.94)]",
};

function parseUtcDate(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00Z`);
}

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

function getMondayWeekdayIndex(date: Date): number {
  return (date.getUTCDay() + 6) % 7;
}

function getWeekdayLabel(dateStr: string): string {
  const date = parseUtcDate(dateStr);
  if (Number.isNaN(date.getTime())) return "";
  return WEEKDAYS[getMondayWeekdayIndex(date)];
}

function computeQuantile(sortedAsc: readonly number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  const pos = (sortedAsc.length - 1) * q;
  const low = Math.floor(pos);
  const high = Math.ceil(pos);
  if (low === high) return sortedAsc[low];
  return sortedAsc[low] + (sortedAsc[high] - sortedAsc[low]) * (pos - low);
}

function createHeatClassifier(values: readonly number[]) {
  const positives = values.filter((v) => v > 0).sort((a, b) => a - b);
  const losses = values.filter((v) => v < 0).map((v) => Math.abs(v)).sort((a, b) => a - b);
  const maxProfit = positives.at(-1) ?? 0;
  const maxLoss = losses.at(-1) ?? 0;

  const useProfitQuantiles = positives.length >= 6 && positives[0] !== maxProfit;
  const p25 = useProfitQuantiles ? computeQuantile(positives, 0.25) : maxProfit * 0.2;
  const p55 = useProfitQuantiles ? computeQuantile(positives, 0.55) : maxProfit * 0.48;
  const p82 = useProfitQuantiles ? computeQuantile(positives, 0.82) : maxProfit * 0.78;

  const useLossQuantiles = losses.length >= 4 && losses[0] !== maxLoss;
  const l35 = useLossQuantiles ? computeQuantile(losses, 0.35) : maxLoss * 0.33;
  const l75 = useLossQuantiles ? computeQuantile(losses, 0.75) : maxLoss * 0.72;

  return (raw: number): HeatLevel => {
    const value = normalizeZero(raw);
    if (value > 0) {
      if (positives.length === 1) return 3;
      if (value >= p82) return 4;
      if (value >= p55) return 3;
      if (value >= p25) return 2;
      return 1;
    }
    if (value < 0) {
      const abs = Math.abs(value);
      if (losses.length === 1) return -2;
      if (abs >= l75) return -3;
      if (abs >= l35) return -2;
      return -1;
    }
    return 0;
  };
}

type HeatmapCell = {
  date: string;
  inWindow: boolean;
  point?: DashboardBusinessTrendPoint;
};

type MonthLabel = {
  weekIndex: number;
  text: string;
};

const HEAT_DAY_TEXT_CLASSES: Record<HeatLevel, string> = {
  [-3]: "text-white",
  [-2]: "text-rose-950/85 dark:text-rose-100",
  [-1]: "text-rose-700/90 dark:text-rose-300/85",
  0: "text-slate-500/70 dark:text-slate-400/60",
  1: "text-emerald-800/80 dark:text-emerald-300/80",
  2: "text-emerald-950/85 dark:text-emerald-200/95",
  3: "text-white dark:text-emerald-50",
  4: "text-white",
};

function getMonthBounds(dateStr: string): { monthStart: Date; monthEnd: Date } {
  const [year, month] = dateStr.split("-").map(Number);
  return {
    monthStart: new Date(Date.UTC(year, month - 1, 1)),
    monthEnd: new Date(Date.UTC(year, month, 0)),
  };
}

function buildHeatmapWeeks(
  windowKey: string,
  firstDate: string,
  lastDate: string,
  byDate: ReadonlyMap<string, DashboardBusinessTrendPoint>,
): { weeks: HeatmapCell[][]; monthLabels: MonthLabel[]; windowStart: string; windowEnd: string; rangeBadge: string } {
  let start: Date;
  let end: Date;
  let rangeBadge = "";
  const isRolling = windowKey === "rolling";
  const isRange = windowKey === "range";

  if (isRange) {
    const first = parseUtcDate(firstDate);
    const last = parseUtcDate(lastDate);
    const spanDays = Math.max(1, Math.round((last.getTime() - first.getTime()) / MS_PER_DAY) + 1);
    if (firstDate.slice(0, 7) === lastDate.slice(0, 7)) {
      // 同月短筛选：补齐完整 1 个自然月的位置
      const bounds = getMonthBounds(lastDate);
      start = bounds.monthStart;
      end = bounds.monthEnd;
      rangeBadge = `${Number(lastDate.slice(0, 4))}年${Number(lastDate.slice(5, 7))}月`;
    } else if (spanDays < 30) {
      // 跨月且不足 1 个月：向后补足至 30 天位置
      start = first;
      end = addUtcDays(first, 29);
      rangeBadge =
        firstDate.slice(0, 4) === lastDate.slice(0, 4)
          ? `${firstDate.slice(5)} ~ ${lastDate.slice(5)}`
          : `${firstDate} ~ ${lastDate}`;
    } else {
      start = first;
      end = last;
      rangeBadge =
        firstDate.slice(0, 4) === lastDate.slice(0, 4)
          ? `${firstDate.slice(0, 4)} · ${firstDate.slice(5)} ~ ${lastDate.slice(5)}`
          : `${firstDate} ~ ${lastDate}`;
    }
  } else if (isRolling) {
    end = parseUtcDate(lastDate);
    const endMonday = addUtcDays(end, -getMondayWeekdayIndex(end));
    // 超过 1 年的筛选默认展示最新 53 周
    start = addUtcDays(endMonday, -52 * 7);
    rangeBadge = `${formatUtcDate(start)} ~ ${lastDate}`;
  } else {
    const year = Number(windowKey);
    start = new Date(Date.UTC(year, 0, 1));
    end = new Date(Date.UTC(year, 11, 31));
    rangeBadge = `${year}年`;
  }

  const gridStart = addUtcDays(start, -getMondayWeekdayIndex(start));
  const gridEnd = addUtcDays(end, 6 - getMondayWeekdayIndex(end));
  const startKey = formatUtcDate(start);
  const endKey = formatUtcDate(end);

  const weeks: HeatmapCell[][] = [];
  for (let cursor = gridStart; cursor.getTime() <= gridEnd.getTime(); cursor = addUtcDays(cursor, 7)) {
    const column: HeatmapCell[] = [];
    for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
      const cellDate = addUtcDays(cursor, dayOffset);
      const dateKey = formatUtcDate(cellDate);
      const inWindow = dateKey >= startKey && dateKey <= endKey;
      column.push({
        date: dateKey,
        inWindow,
        point: inWindow ? byDate.get(dateKey) : undefined,
      });
    }
    weeks.push(column);
  }

  const rawLabels: MonthLabel[] = [];
  let prevMonth = "";
  let prevYear = "";
  weeks.forEach((column, weekIndex) => {
    const firstOfMonth = column.find((cell) => cell.inWindow && cell.date.endsWith("-01"));
    const candidate = weekIndex === 0 ? column.find((cell) => cell.inWindow) : firstOfMonth;
    if (!candidate) return;
    const year = candidate.date.slice(0, 4);
    const monthKey = candidate.date.slice(0, 7);
    if (monthKey === prevMonth) return;
    const monthNum = Number(candidate.date.slice(5, 7));
    const showYear = (isRolling || isRange) && prevYear !== "" && year !== prevYear;
    rawLabels.push({
      weekIndex,
      text: showYear ? `${year.slice(2)}/${monthNum}月` : `${monthNum}月`,
    });
    prevMonth = monthKey;
    prevYear = year;
  });

  // 防止相邻月份标签在首尾或窄列重叠
  const minGap = weeks.length <= 14 ? 2 : 3;
  const monthLabels: MonthLabel[] = [];
  for (const label of rawLabels) {
    const last = monthLabels.at(-1);
    if (last && label.weekIndex - last.weekIndex < minGap) {
      if (last.weekIndex === 0) {
        monthLabels[monthLabels.length - 1] = label;
      }
      continue;
    }
    monthLabels.push(label);
  }

  return { weeks, monthLabels, windowStart: startKey, windowEnd: endKey, rangeBadge };
}

type HoveredCellState = {
  date: string;
  point?: DashboardBusinessTrendPoint;
  left: number;
  top: number;
  arrowOffset: number;
};

type CalendarTooltipHandle = {
  show: (next: HoveredCellState) => void;
  hide: () => void;
};

// 独立轻量悬浮卡片：由父容器事件委托命令式更新，划过全年 371 格时父组件零重渲染
function CalendarHoverTooltip({
  ref,
  todayDate,
}: {
  ref?: React.Ref<CalendarTooltipHandle>;
  todayDate?: string;
}) {
  const [state, setState] = useState<HoveredCellState | null>(null);

  useImperativeHandle(
    ref,
    () => ({
      show: (next) => setState(next),
      hide: () => setState((prev) => (prev === null ? prev : null)),
    }),
    [],
  );

  if (!state) return null;

  const isToday = Boolean(todayDate && state.date === todayDate);
  const point = state.point;
  const safeNet = point ? normalizeZero(point.netProfit) : 0;
  const totalOrders = point ? point.trueOrderCount + point.brushOrderCount : 0;
  const dotColor = !point
    ? "bg-slate-400/50"
    : safeNet > 0
      ? "bg-emerald-500"
      : safeNet < 0
        ? "bg-rose-500"
        : "bg-slate-400";

  return (
    <div
      role="tooltip"
      style={{
        transform: `translate3d(${Math.round(state.left)}px, ${Math.round(state.top - 9)}px, 0) translate(-50%, -100%)`,
      }}
      className="pointer-events-none absolute left-0 top-0 z-30 min-w-[162px] rounded-[11px] border border-black/10 bg-white px-2.5 py-2 text-popover-foreground shadow-[0_10px_28px_-6px_rgba(15,23,42,0.18)] will-change-transform dark:border-white/[0.11] dark:bg-[#121722] dark:shadow-[0_14px_34px_-6px_rgba(0,0,0,0.7)] dark:ring-1 dark:ring-inset dark:ring-white/[0.04]"
    >
      <div className="flex items-center justify-between gap-2.5 whitespace-nowrap text-[10.5px] leading-none">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", dotColor)} />
          <span className="font-mono font-semibold text-foreground/90 tabular-nums">
            {state.date}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
          <span>{getWeekdayLabel(state.date)}</span>
          {isToday ? (
            <span className="inline-flex items-center rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[9px] leading-none font-bold text-sky-600 dark:text-sky-400">
              今
            </span>
          ) : null}
        </span>
      </div>

      {point ? (
        <div className="mt-1.5 flex items-baseline justify-between gap-3 whitespace-nowrap border-t border-black/[0.06] pt-1.5 dark:border-white/[0.07]">
          <span
            className={cn(
              "font-mono text-[13px] leading-none font-black tracking-tight tabular-nums",
              amountColor(point.netProfit),
            )}
          >
            {safeNet > 0 ? "+" : ""}
            {formatMoney(point.netProfit)}
          </span>
          {totalOrders > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-black/[0.04] px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-semibold text-muted-foreground tabular-nums dark:bg-white/[0.06]">
              <span>真 {point.trueOrderCount}</span>
              {point.brushOrderCount > 0 ? (
                <>
                  <span className="opacity-35">/</span>
                  <span className="text-rose-500 dark:text-rose-400">刷 {point.brushOrderCount}</span>
                </>
              ) : null}
            </span>
          ) : (
            <span className="text-[10px] leading-none text-muted-foreground/65">无订单</span>
          )}
        </div>
      ) : (
        <div className="mt-1.5 whitespace-nowrap border-t border-black/[0.06] pt-1.5 text-[10px] leading-none text-muted-foreground/75 dark:border-white/[0.07]">
          筛选范围外
        </div>
      )}

      {/* 精准指格小尖角（气泡贴边时自动跟随偏移） */}
      <span
        aria-hidden="true"
        style={{ transform: `translateX(calc(-50% + ${Math.round(state.arrowOffset)}px)) rotate(45deg)` }}
        className="absolute -bottom-[4.5px] left-1/2 size-2 border-b border-r border-black/10 bg-white dark:border-white/[0.11] dark:bg-[#121722]"
      />
    </div>
  );
}

export function NetProfitCalendar({
  points,
  todayDate,
  scopeNote,
}: {
  points: readonly DashboardBusinessTrendPoint[];
  todayDate?: string;
  scopeNote?: string;
}) {
  const { byDate, years, firstDate, lastDate, totalSpanDays } = useMemo(() => {
    const byDate = new Map<string, DashboardBusinessTrendPoint>();
    const yearSet = new Set<string>();
    let firstDate = "";
    let lastDate = "";

    for (const point of points) {
      byDate.set(point.date, point);
      yearSet.add(point.date.slice(0, 4));
      if (!firstDate || point.date < firstDate) firstDate = point.date;
      if (!lastDate || point.date > lastDate) lastDate = point.date;
    }

    const years = [...yearSet].sort((a, b) => b.localeCompare(a));
    const totalSpanDays =
      firstDate && lastDate
        ? Math.max(1, Math.round((parseUtcDate(lastDate).getTime() - parseUtcDate(firstDate).getTime()) / MS_PER_DAY) + 1)
        : 0;
    return { byDate, years, firstDate, lastDate, totalSpanDays };
  }, [points]);

  const isMultiYearRange = totalSpanDays > 371;
  const showYearTabs = isMultiYearRange || (years.length > 1 && totalSpanDays >= 180);
  const defaultWindow = isMultiYearRange ? "rolling" : "range";

  const [windowKey, setWindowKey] = useState<string>("");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [insightTab, setInsightTab] = useState<"rank" | "shop">("rank");
  const [isMobileDetailOpen, setIsMobileDetailOpen] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<CalendarTooltipHandle>(null);
  const lastHoveredDateRef = useRef<string | null>(null);

  const validKeys = useMemo(() => {
    const keys = [defaultWindow];
    if (showYearTabs) keys.push(...years);
    return keys;
  }, [defaultWindow, showYearTabs, years]);

  const activeWindow = windowKey && validKeys.includes(windowKey) ? windowKey : defaultWindow;

  const fallbackDate = todayDate || formatUtcDate(new Date());
  const anchorFirstDate = firstDate || fallbackDate;
  const anchorLastDate = lastDate || fallbackDate;

  const { weeks, monthLabels, windowStart, windowEnd, rangeBadge } = useMemo(
    () => buildHeatmapWeeks(activeWindow, anchorFirstDate, anchorLastDate, byDate),
    [activeWindow, anchorFirstDate, anchorLastDate, byDate],
  );

  const windowPoints = useMemo(() => {
    const list: DashboardBusinessTrendPoint[] = [];
    for (const point of points) {
      if (point.date >= windowStart && point.date <= windowEnd) {
        list.push(point);
      }
    }
    return list.sort((a, b) => a.date.localeCompare(b.date));
  }, [points, windowStart, windowEnd]);

  const sortedWindowDates = useMemo(
    () => windowPoints.map((point) => point.date),
    [windowPoints],
  );

  // 可横向滚动时，默认定位到最右侧最新日期
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if ((activeWindow === "rolling" || activeWindow === "range") && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = el.scrollWidth;
    } else {
      el.scrollLeft = 0;
    }
  }, [activeWindow, anchorFirstDate, anchorLastDate, weeks.length]);

  const stats = useMemo(() => {
    const values = windowPoints.map((point) => normalizeZero(point.netProfit));
    const classify = createHeatClassifier(values);
    let totalProfit = 0;
    let profitDays = 0;
    let lossDays = 0;
    let flatDays = 0;
    let currentStreak = 0;
    let longestStreak = 0;
    let prevProfitDate = "";
    let peakPoint: DashboardBusinessTrendPoint | null = null;

    for (const point of windowPoints) {
      const value = normalizeZero(point.netProfit);
      totalProfit = FinanceMath.add(totalProfit, value);
      if (value > 0) {
        profitDays += 1;
        const isConsecutive =
          prevProfitDate !== "" &&
          parseUtcDate(point.date).getTime() - parseUtcDate(prevProfitDate).getTime() === MS_PER_DAY;
        currentStreak = isConsecutive ? currentStreak + 1 : 1;
        if (currentStreak > longestStreak) longestStreak = currentStreak;
        prevProfitDate = point.date;
        if (!peakPoint || value > peakPoint.netProfit) {
          peakPoint = point;
        }
      } else {
        currentStreak = 0;
        prevProfitDate = "";
        if (value < 0) lossDays += 1;
        else flatDays += 1;
      }
    }

    const avgDaily =
      windowPoints.length > 0 ? FinanceMath.divide(totalProfit, windowPoints.length) : 0;

    return {
      classify,
      totalProfit,
      avgDaily,
      profitDays,
      lossDays,
      flatDays,
      longestStreak,
      peakPoint,
    };
  }, [windowPoints]);

  if (points.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-black/10 px-4 py-10 text-center text-sm text-muted-foreground dark:border-white/10">
        当前筛选范围暂无每日净利润数据
      </div>
    );
  }

  const latestInWindow = windowPoints.at(-1);
  const selected =
    selectedDate && selectedDate >= windowStart && selectedDate <= windowEnd
      ? byDate.get(selectedDate) || latestInWindow
      : latestInWindow;

  const selectedIndex = selected ? sortedWindowDates.indexOf(selected.date) : -1;
  const prevDate = selectedIndex > 0 ? sortedWindowDates[selectedIndex - 1] : null;
  const nextDate =
    selectedIndex >= 0 && selectedIndex < sortedWindowDates.length - 1
      ? sortedWindowDates[selectedIndex + 1]
      : null;

  const monthLabelByWeek = new Map(monthLabels.map((item) => [item.weekIndex, item.text]));

  const hideTooltip = () => {
    if (lastHoveredDateRef.current !== null) {
      lastHoveredDateRef.current = null;
      tooltipRef.current?.hide();
    }
  };

  const showTooltipForTarget = (rawTarget: EventTarget | null) => {
    const stage = stageRef.current;
    if (!stage || !(rawTarget instanceof Element)) return;
    const cellEl = rawTarget.closest<HTMLElement>("[data-heat-date]");
    if (!cellEl || !stage.contains(cellEl)) {
      hideTooltip();
      return;
    }
    const date = cellEl.dataset.heatDate;
    if (!date || lastHoveredDateRef.current === date) return;
    lastHoveredDateRef.current = date;

    const stageRect = stage.getBoundingClientRect();
    const cellRect = cellEl.getBoundingClientRect();
    const centerX = cellRect.left - stageRect.left + cellRect.width / 2;
    const halfTip = Math.min(92, stageRect.width / 2);
    const clampedLeft = Math.max(halfTip, Math.min(stageRect.width - halfTip, centerX));
    const maxArrow = Math.max(0, halfTip - 18);
    const arrowOffset = Math.max(-maxArrow, Math.min(maxArrow, centerX - clampedLeft));
    tooltipRef.current?.show({
      date,
      point: cellEl.dataset.heatHasPoint === "1" ? byDate.get(date) : undefined,
      left: clampedLeft,
      top: cellRect.top - stageRect.top,
      arrowOffset,
    });
  };

  // 单日详情拆解数据
  const selectedOrders = selected ? selected.trueOrderCount + selected.brushOrderCount : 0;
  const selectedTrueRate =
    selected && selectedOrders > 0 ? (selected.trueOrderCount / selectedOrders) * 100 : null;
  const selectedAvgProfit =
    selected && selectedOrders > 0
      ? FinanceMath.divide(selected.netProfit, selectedOrders)
      : null;
  const selectedSafeNet = selected ? normalizeZero(selected.netProfit) : 0;

  const selectedUserPaid = Number(selected?.userPaid ?? 0);
  const hasPureProfit = typeof selected?.pureProfit === "number";
  const selectedPureProfit = Number(selected?.pureProfit ?? 0);
  const selectedPromoExpense = Number(selected?.promotionExpense ?? 0);
  const selectedBrushExpense = Number(selected?.brushExpense ?? 0);
  const selectedOperatingExpense = Number(selected?.operatingExpense ?? 0);

  const breakdownRows = [
    selectedUserPaid > 0.005
      ? { label: "实付流水", value: formatMoney(selectedUserPaid), tone: "text-foreground" }
      : null,
    hasPureProfit && (normalizeZero(selectedPureProfit) !== 0 || selectedOrders > 0)
      ? { label: "订单纯利", value: formatMoney(selectedPureProfit), tone: amountColor(selectedPureProfit) }
      : null,
    selectedPromoExpense > 0.005
      ? { label: "推广费", value: `-${formatMoney(selectedPromoExpense)}`, tone: "text-amber-600 dark:text-amber-400" }
      : null,
    selectedBrushExpense > 0.005
      ? { label: "刷单支出", value: `-${formatMoney(selectedBrushExpense)}`, tone: "text-rose-500 dark:text-rose-400" }
      : null,
    selectedOperatingExpense > 0.005
      ? { label: "经营成本", value: `-${formatMoney(selectedOperatingExpense)}`, tone: "text-rose-500 dark:text-rose-400" }
      : null,
  ].filter((item): item is { label: string; value: string; tone: string } => Boolean(item));

  const selectedPlatformEntries = selected?.platformPureProfit
    ? Object.entries(selected.platformPureProfit)
        .filter(([platform, amount]) => {
          const orderCnt = selected.platformOrderCount?.[platform] || 0;
          return normalizeZero(Number(amount || 0)) !== 0 || orderCnt > 0;
        })
        .sort(([, left], [, right]) => Number(right) - Number(left))
    : [];

  const selectedShopEntries = selected?.shopPureProfit
    ? Object.entries(selected.shopPureProfit)
        .filter(([, amount]) => normalizeZero(Number(amount || 0)) !== 0)
        .sort(([, left], [, right]) => Number(right) - Number(left))
    : [];
  const selectedMarginPct =
    selectedUserPaid > 0.005 ? (selectedSafeNet / selectedUserPaid) * 100 : null;

  // 短周期右栏：区间盈亏极值排行（最多 5 天，支持点击联动切日）
  const rankedDays = (() => {
    if (windowPoints.length < 2) {
      return {
        items: [] as Array<{ point: DashboardBusinessTrendPoint; kind: "profit" | "loss" | "flat"; rankInGroup: number }>,
        maxProfit: 0,
        maxLoss: 0,
        hasSplit: false,
      };
    }
    const positives = windowPoints
      .filter((p) => normalizeZero(p.netProfit) > 0)
      .sort((a, b) => b.netProfit - a.netProfit || b.date.localeCompare(a.date));
    const negatives = windowPoints
      .filter((p) => normalizeZero(p.netProfit) < 0)
      .sort((a, b) => a.netProfit - b.netProfit || b.date.localeCompare(a.date));
    const flats = windowPoints
      .filter((p) => normalizeZero(p.netProfit) === 0)
      .sort((a, b) => b.date.localeCompare(a.date));

    let pickedPos: DashboardBusinessTrendPoint[] = [];
    let pickedNeg: DashboardBusinessTrendPoint[] = [];
    let pickedFlat: DashboardBusinessTrendPoint[] = [];

    if (positives.length > 0 && negatives.length > 0) {
      const negQuota = Math.min(2, negatives.length);
      const posQuota = Math.min(5 - negQuota, positives.length);
      pickedPos = positives.slice(0, posQuota);
      pickedNeg = negatives.slice(0, Math.min(5 - pickedPos.length, negatives.length));
    } else if (positives.length > 0) {
      pickedPos = positives.slice(0, 5);
    } else if (negatives.length > 0) {
      pickedNeg = negatives.slice(0, 5);
    }

    const remain = 5 - pickedPos.length - pickedNeg.length;
    if (remain > 0 && flats.length > 0) {
      pickedFlat = flats.slice(0, remain);
    }

    const items = [
      ...pickedPos.map((point, idx) => ({ point, kind: "profit" as const, rankInGroup: idx + 1 })),
      ...pickedNeg.map((point, idx) => ({ point, kind: "loss" as const, rankInGroup: idx + 1 })),
      ...pickedFlat.map((point, idx) => ({ point, kind: "flat" as const, rankInGroup: idx + 1 })),
    ];

    return {
      items,
      maxProfit: pickedPos[0] ? Math.abs(pickedPos[0].netProfit) : 0,
      maxLoss: pickedNeg[0] ? Math.abs(pickedNeg[0].netProfit) : 0,
      hasSplit: pickedPos.length > 0 && pickedNeg.length > 0,
    };
  })();

  const maxAbsShopProfit = Math.max(
    0,
    ...selectedShopEntries.map(([, raw]) => Math.abs(normalizeZero(Number(raw || 0)))),
  );

  const windowOptions: Array<{ key: string; label: string }> = showYearTabs
    ? [
        { key: defaultWindow, label: defaultWindow === "rolling" ? "近一年" : "全部范围" },
        ...years.map((year) => ({ key: year, label: `${year}年` })),
      ]
    : [];

  const summaryPrefix =
    activeWindow === "rolling"
      ? "近一年筛选"
      : activeWindow === "range"
        ? "筛选区间"
        : `${activeWindow}年筛选`;

  // 1 个月以内（<= 6 周）用标准 7 列（一~日）上下月历热力网格；2 个月 ~ 半年（7~28 周）用 GitHub 横向热力图并排；> 28 周上下全宽
  const weekCount = weeks.length;
  const isSideBySide = weekCount <= 28;
  const isShortSide = weekCount <= 10;
  const isMonthCompact = weekCount <= 6;
  const isCrossMonthCompact =
    isMonthCompact && windowStart.slice(0, 7) !== windowEnd.slice(0, 7);
  const monthCalendarHeading = (() => {
    if (!isMonthCompact) return "";
    const startYear = Number(windowStart.slice(0, 4));
    const startMonth = Number(windowStart.slice(5, 7));
    const endYear = Number(windowEnd.slice(0, 4));
    const endMonth = Number(windowEnd.slice(5, 7));
    if (startYear === endYear && startMonth === endMonth) {
      return `${startYear}年${startMonth}月`;
    }
    if (startYear === endYear) {
      return `${startYear}年${startMonth}月 – ${endMonth}月`;
    }
    return `${startYear}年${startMonth}月 – ${endYear}年${endMonth}月`;
  })();
  const isMidSide = weekCount > 10 && weekCount <= 16;
  const isWideHalfYear = weekCount > 16 && weekCount <= 28;
  const cellPx = weekCount <= 10 ? 25 : weekCount <= 16 ? 20 : 16;
  const gapPx = weekCount <= 14 ? 4 : 3;
  const cellRadiusClass =
    weekCount <= 6
      ? "rounded-[8px]"
      : weekCount <= 14
        ? "rounded-[5px]"
        : "rounded-[3px] lg:rounded-[4px]";
  const sideGridWidthPx = weekCount * cellPx + Math.max(0, weekCount - 1) * gapPx;
  const fullScrollMinWidthPx = Math.max(360, weekCount * 13 + 28);
  // 29~44 周上下全宽展示时限制单格上限 22px，避免方块被 1fr 拉得过大；53 周在常规桌面屏仍自然铺满
  const fullGridMaxWidthPx = Math.round(weekCount * 22 + Math.max(0, weekCount - 1) * 3.5 + 24);
  const needsMobileScroll = isMonthCompact
    ? false
    : isSideBySide
      ? sideGridWidthPx + 28 > 225
      : true;
  const hasDetailExtras = breakdownRows.length > 0 || selectedPlatformEntries.length > 0;

  const canShowRankTab = rankedDays.items.length >= 2;
  const canShowShopTab = canShowRankTab
    ? selectedShopEntries.length >= 2
    : selectedShopEntries.length >= 1;
  const showInsightPanel = isShortSide && (canShowRankTab || canShowShopTab);
  const activeInsightTab: "rank" | "shop" =
    insightTab === "shop" && canShowShopTab
      ? "shop"
      : canShowRankTab
        ? "rank"
        : "shop";

  // 与各周数档位的并排断点严格配对的详情网格及分隔线，防止折行后边框错位
  const outerLayoutClass = !isSideBySide
    ? "space-y-3"
    : showInsightPanel
      ? "grid gap-3.5 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-stretch xl:grid-cols-[auto_minmax(0,1.22fr)_minmax(272px,0.78fr)]"
      : isWideHalfYear
        ? "grid gap-3.5 xl:grid-cols-[auto_minmax(0,1fr)] xl:items-stretch"
        : "grid gap-3.5 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-stretch";

  const detailGridClass = !hasDetailExtras
    ? "sm:grid-cols-2 sm:items-center"
    : !isSideBySide
      ? "md:grid-cols-2 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.18fr)_minmax(0,0.94fr)] lg:items-start"
      : isWideHalfYear
        ? "md:grid-cols-2 lg:grid-cols-[minmax(0,0.88fr)_minmax(0,1.18fr)_minmax(0,0.94fr)] lg:items-start xl:grid-cols-2 xl:items-start"
        : isMidSide
          ? "md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 xl:items-start"
          : "md:grid-cols-2 xl:grid-cols-[minmax(0,0.88fr)_minmax(0,1.22fr)_minmax(0,0.9fr)] xl:items-start";

  const middleColBorderClass = !hasDetailExtras
    ? "border-t border-black/6 pt-3 dark:border-white/8 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4"
    : isMidSide
      ? "border-t border-black/6 pt-3 dark:border-white/8 md:border-t-0 md:border-l md:pt-0 md:pl-4 lg:border-t lg:border-l-0 lg:pt-3 lg:pl-0 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4"
      : "border-t border-black/6 pt-3 dark:border-white/8 md:border-t-0 md:border-l md:pt-0 md:pl-4";

  const rightColBorderClass = !isSideBySide
    ? "border-t border-black/6 pt-3 dark:border-white/8 md:col-span-2 lg:col-span-1 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4"
    : isWideHalfYear
      ? "border-t border-black/6 pt-3 dark:border-white/8 md:col-span-2 lg:col-span-1 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4 xl:col-span-2 xl:border-t xl:border-l-0 xl:pt-3 xl:pl-0"
      : isMidSide
        ? "border-t border-black/6 pt-3 dark:border-white/8 md:col-span-2 lg:col-span-1 xl:col-span-2"
        : "border-t border-black/6 pt-3 dark:border-white/8 md:col-span-2 xl:col-span-1 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-4";

  const platformListClass = !isSideBySide
    ? "grid gap-y-1.5 md:grid-cols-2 md:gap-x-6 lg:grid-cols-1 lg:gap-x-0"
    : isWideHalfYear
      ? "grid gap-y-1.5 md:grid-cols-2 md:gap-x-6 lg:grid-cols-1 lg:gap-x-0 xl:grid-cols-2 xl:gap-x-6"
      : isMidSide
        ? "grid gap-y-1.5 md:grid-cols-2 md:gap-x-6 lg:grid-cols-1 lg:gap-x-0 xl:grid-cols-2 xl:gap-x-6"
        : "grid gap-y-1.5 md:grid-cols-2 md:gap-x-6 xl:grid-cols-1 xl:gap-x-0";

  return (
    <div className="min-w-0 space-y-3">
      {/* 顶部摘要统计 + 年份切换 / 当前范围徽章（移动端收紧为 2 行紧凑条，桌面端单行展开） */}
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2.5">
        <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-black/6 bg-black/[0.015] px-3 py-2.5 text-xs text-muted-foreground dark:border-white/7 dark:bg-white/[0.02] sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2.5 sm:gap-y-1.5 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:dark:bg-transparent">
          {/* 行 1（移动端左右分布：总净利 + 日均） */}
          <div className="flex w-full items-baseline justify-between gap-2 sm:w-auto">
            <span className="inline-flex min-w-0 items-baseline gap-1.5 text-foreground">
              <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                {summaryPrefix}（{windowPoints.length}天）
              </span>
              <strong className={cn("truncate font-mono text-[15px] font-black tabular-nums", amountColor(stats.totalProfit))}>
                {formatMoney(stats.totalProfit)}
              </strong>
            </span>
            <span className="shrink-0 font-mono text-[10px] text-muted-foreground/85 tabular-nums sm:hidden">
              日均{" "}
              <strong className={cn("font-bold", amountColor(stats.avgDaily))}>
                {formatMoney(stats.avgDaily)}
              </strong>
            </span>
          </div>

          <span aria-hidden="true" className="hidden text-muted-foreground/30 sm:inline">|</span>

          {/* 行 2（移动端：盈亏天数 + 连盈/峰值徽章紧凑收拢；桌面端无缝摊平） */}
          <div className="flex w-full flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-t border-black/5 pt-2 dark:border-white/6 sm:contents sm:border-0 sm:pt-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] tabular-nums sm:gap-x-2.5">
              <span className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                盈 {stats.profitDays}
                <span className="hidden sm:inline"> 天</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-rose-500" />
                亏 {stats.lossDays}
                <span className="hidden sm:inline"> 天</span>
              </span>
              {stats.flatDays > 0 ? (
                <span className="inline-flex items-center gap-1 text-muted-foreground/75">
                  <span className="size-1.5 rounded-full bg-muted-foreground/45" />
                  平 {stats.flatDays}
                </span>
              ) : null}
              <span className="hidden text-muted-foreground/85 md:inline">
                日均{" "}
                <strong className={cn("font-bold", amountColor(stats.avgDaily))}>
                  {formatMoney(stats.avgDaily)}
                </strong>
              </span>
            </div>

            {stats.longestStreak >= 2 || stats.peakPoint ? (
              <div className="flex flex-wrap items-center gap-1.5 sm:contents">
                {stats.longestStreak >= 2 ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-500/20 bg-emerald-500/8 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700 tabular-nums sm:gap-1 sm:px-2 dark:text-emerald-400">
                    <Flame className="size-2.5 shrink-0 sm:size-3" aria-hidden="true" />
                    连盈 {stats.longestStreak}天
                  </span>
                ) : null}

                {stats.peakPoint ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(stats.peakPoint!.date);
                      setIsMobileDetailOpen(true);
                    }}
                    title={`点击定位到单日峰值：${stats.peakPoint.date}`}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full border border-amber-500/22 bg-amber-500/8 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-700 tabular-nums transition-colors hover:bg-amber-500/15 sm:gap-1 sm:px-2 dark:text-amber-300"
                  >
                    <Trophy className="size-2.5 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">峰值</span>
                    {formatMoney(stats.peakPoint.netProfit)}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {/* 跨年/超 1 年时显示年份胶囊切换；单月移动端隐藏与月历标题重复的范围徽章 */}
        {windowOptions.length > 1 ? (
          <div
            role="group"
            aria-label="日历时间窗口"
            className="inline-flex w-fit shrink-0 items-center gap-0.5 rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04]"
          >
            {windowOptions.map((option) => {
              const isActive = activeWindow === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setWindowKey(option.key);
                    hideTooltip();
                  }}
                  className={cn(
                    "cursor-pointer rounded-full px-2.5 py-1 font-mono text-[11px] font-bold whitespace-nowrap transition-all",
                    isActive
                      ? "bg-white text-foreground shadow-2xs ring-1 ring-black/6 dark:bg-white/14 dark:ring-white/10"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        ) : rangeBadge ? (
          <span
            className={cn(
              "w-fit shrink-0 items-center rounded-full border border-black/8 bg-black/[0.025] px-2.5 py-1 font-mono text-[11px] font-semibold text-muted-foreground tabular-nums dark:border-white/10 dark:bg-white/[0.04]",
              isMonthCompact ? "hidden sm:inline-flex" : "inline-flex",
            )}
          >
            {rangeBadge}
          </span>
        ) : null}
      </div>

      {/* 主体：短/中周期（<=28周）左右并排，长周期（>28周）上下全宽 */}
      <div className={cn("min-w-0", outerLayoutClass)}>
        {/* 核心：GitHub 贡献热力图网格 */}
        <div
          ref={stageRef}
          onMouseOver={(event) => showTooltipForTarget(event.target)}
          onMouseLeave={hideTooltip}
          onFocusCapture={(event) => showTooltipForTarget(event.target)}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              hideTooltip();
            }
          }}
          className={cn(
            "relative flex min-w-0 flex-col justify-between rounded-2xl border border-black/7 bg-gradient-to-b from-black/[0.014] to-black/[0.026] p-3.5 dark:border-white/9 dark:from-white/[0.024] dark:to-white/[0.01] sm:p-4",
            isMonthCompact && "lg:w-[308px] xl:w-[330px]",
          )}
        >
          {/* 独立轻量悬浮卡片（零父级重渲染） */}
          <CalendarHoverTooltip ref={tooltipRef} todayDate={todayDate} />

          {isMonthCompact ? (
            /* 单月 / 近 30 天：标准 7 列（周一~周日）× 5~6 行（周次从上到下）热力月历 */
            <div className="mx-auto w-full max-w-[360px] lg:max-w-none">
              <div className="mb-2.5 flex items-baseline justify-between gap-2 px-0.5">
                <span className="font-mono text-xs font-bold tracking-tight text-foreground tabular-nums">
                  {monthCalendarHeading}
                </span>
                <span className="text-[10px] text-muted-foreground/70">
                  <span className="sm:hidden">点击查看明细</span>
                  <span className="hidden sm:inline">悬停预览，点击锁定</span>
                </span>
              </div>

              <div aria-hidden="true" className="mb-1.5 grid grid-cols-7 gap-1.5 text-center">
                {SHORT_WEEKDAYS.map((day, colIdx) => (
                  <span
                    key={day}
                    className={cn(
                      "font-sans text-[11px] leading-none font-semibold",
                      colIdx >= 5 ? "text-muted-foreground/55" : "text-muted-foreground/80",
                    )}
                  >
                    {day}
                  </span>
                ))}
              </div>

              <div
                role="group"
                aria-label={`${rangeBadge || summaryPrefix}净利润月历热力图`}
                className="grid grid-cols-7 gap-1.5 py-0.5"
              >
                {weeks.flat().map((cell) => {
                  const rowHeightClass = weekCount <= 5 ? "h-[35px]" : "h-[30px]";
                  if (!cell.inWindow) {
                    return (
                      <span
                        key={cell.date}
                        aria-hidden="true"
                        className={cn("block w-full opacity-0", rowHeightClass, cellRadiusClass)}
                      />
                    );
                  }

                  const dayNumber = Number(cell.date.slice(8, 10));
                  const monthNumber = Number(cell.date.slice(5, 7));
                  const showMonthPrefix = isCrossMonthCompact && dayNumber === 1;
                  const dayLabel = showMonthPrefix ? `${monthNumber}/1` : String(dayNumber);
                  const isToday = Boolean(todayDate && cell.date === todayDate);

                  if (!cell.point) {
                    return (
                      <span
                        key={cell.date}
                        data-heat-date={cell.date}
                        className={cn(
                          "relative flex w-full items-center justify-center bg-black/[0.028] ring-1 ring-inset ring-black/[0.03] dark:bg-white/[0.03] dark:ring-white/[0.03]",
                          rowHeightClass,
                          cellRadiusClass,
                          isToday && "ring-[1.5px] ring-inset ring-sky-500/75 dark:ring-sky-400/80",
                        )}
                        aria-label={`${cell.date} 筛选范围外`}
                      >
                        <span
                          className={cn(
                            "font-mono leading-none tabular-nums select-none",
                            showMonthPrefix ? "text-[10px]" : "text-xs",
                            isToday
                              ? "font-bold text-sky-600 dark:text-sky-400"
                              : "font-medium text-muted-foreground/35",
                          )}
                        >
                          {dayLabel}
                        </span>
                        {isToday ? (
                          <span
                            aria-hidden="true"
                            className="absolute right-1 top-1 size-[4.5px] rounded-full bg-sky-500 dark:bg-sky-400"
                          />
                        ) : null}
                      </span>
                    );
                  }

                  const level = stats.classify(cell.point.netProfit);
                  const isSelected = selected?.date === cell.date;
                  const dayOrders = cell.point.trueOrderCount + cell.point.brushOrderCount;

                  return (
                    <button
                      key={cell.date}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`${cell.date} 净利润 ${formatMoney(cell.point.netProfit)}${dayOrders > 0 ? `，共 ${dayOrders} 单` : ""}`}
                      onClick={() => { setSelectedDate(cell.date); setIsMobileDetailOpen(true); }}
                      data-heat-date={cell.date}
                      data-heat-has-point="1"
                      className={cn(
                        "relative flex w-full cursor-pointer items-center justify-center hover:brightness-95 dark:hover:brightness-112 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                        rowHeightClass,
                        cellRadiusClass,
                        HEAT_LEVEL_CLASSES[level],
                        HEAT_DAY_TEXT_CLASSES[level],
                        isToday && !isSelected && "z-[1] ring-[1.5px] ring-inset ring-sky-500/80 dark:ring-sky-400/85",
                        isSelected && cn("z-10 ring-0", HEAT_SELECTED_INSET_CLASSES[level]),
                      )}
                    >
                      <span
                        className={cn(
                          "font-mono leading-none tabular-nums select-none",
                          showMonthPrefix ? "text-[10px]" : "text-xs",
                          isSelected ? "-translate-y-[1.5px] font-black" : "font-semibold",
                        )}
                      >
                        {dayLabel}
                      </span>
                      {isSelected ? (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-[3.5px] left-1/2 h-[2px] w-3 -translate-x-1/2 rounded-full bg-current opacity-85"
                        />
                      ) : null}
                      {isToday ? (
                        <span
                          aria-hidden="true"
                          className="absolute right-1 top-1 size-[4.5px] rounded-full bg-sky-500 ring-1 ring-white/85 dark:bg-sky-400 dark:ring-slate-950/80"
                        />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
          /* 多月 / 半年 / 全年：GitHub 贡献热力图（7 行 × N 列周次） */
          <div
            ref={scrollRef}
            onScroll={hideTooltip}
            className={cn(
              "overflow-x-auto py-2 scrollbar-none",
              isWideHalfYear ? "xl:overflow-x-visible xl:py-1" : "lg:overflow-x-visible lg:py-1",
            )}
          >
            <div
              className={cn(
                isSideBySide
                  ? cn("mx-auto w-fit px-1.5", isWideHalfYear ? "xl:px-0" : "lg:px-0")
                  : "mx-auto w-full min-w-[var(--hm-min-w)] max-w-[var(--hm-max-w)] pr-2 lg:min-w-0 lg:p-0",
              )}
              style={
                !isSideBySide
                  ? ({
                      "--hm-min-w": `${fullScrollMinWidthPx}px`,
                      "--hm-max-w": `${fullGridMaxWidthPx}px`,
                    } as React.CSSProperties)
                  : undefined
              }
            >
              {/* 月份刻度行 */}
              <div className="flex items-end">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "sticky left-0 z-10 h-[18px] w-6 shrink-0 pr-2 lg:static lg:bg-transparent",
                      needsMobileScroll ? "bg-card" : "bg-transparent",
                    )}
                  />
                  <div
                    aria-hidden="true"
                    className={cn(
                      "grid h-[18px] items-end",
                      isSideBySide ? "shrink-0" : "min-w-0 flex-1 gap-[3px] lg:gap-[3.5px]",
                    )}
                    style={
                      isSideBySide
                        ? { gridTemplateColumns: `repeat(${weekCount}, ${cellPx}px)`, gap: `${gapPx}px` }
                        : { gridTemplateColumns: `repeat(${weekCount}, minmax(0, 1fr))` }
                    }
                  >
                    {weeks.map((_, weekIndex) => {
                      const text = monthLabelByWeek.get(weekIndex);
                      return (
                        <div key={weekIndex} className="relative h-full overflow-visible">
                          {text ? (
                            <span className="absolute bottom-0.5 left-0 whitespace-nowrap font-mono text-[10px] leading-none font-medium text-muted-foreground/80">
                              {text}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 左侧星期轴（与右侧 7 行严格等高拉伸）+ 7 行 × N 列热力方块 */}
                <div className="mt-1 flex items-stretch">
                  <div
                    aria-hidden="true"
                    className={cn(
                      "sticky left-0 z-10 grid w-6 shrink-0 grid-rows-7 pr-2 lg:static lg:bg-transparent",
                      needsMobileScroll ? "bg-card" : "bg-transparent",
                      !isSideBySide && "gap-[3px] lg:gap-[3.5px]",
                    )}
                    style={isSideBySide ? { gap: `${gapPx}px` } : undefined}
                  >
                    {SHORT_WEEKDAYS.map((day, rowIdx) => (
                      <span
                        key={day}
                        className="flex items-center justify-end font-sans text-[10px] leading-none font-medium text-muted-foreground/75"
                      >
                        {rowIdx === 0 || rowIdx === 2 || rowIdx === 4 || rowIdx === 6 ? day : ""}
                      </span>
                    ))}
                  </div>

                  <div
                    role="group"
                    aria-label={`${rangeBadge || summaryPrefix}净利润热力图`}
                    className={cn(
                      "grid",
                      isSideBySide ? "shrink-0" : "min-w-0 flex-1 gap-[3px] lg:gap-[3.5px]",
                    )}
                    style={
                      isSideBySide
                        ? { gridTemplateColumns: `repeat(${weekCount}, ${cellPx}px)`, gap: `${gapPx}px` }
                        : { gridTemplateColumns: `repeat(${weekCount}, minmax(0, 1fr))` }
                    }
                  >
                    {weeks.map((column, weekIndex) => (
                      <div
                        key={weekIndex}
                        className={cn("grid grid-rows-7", !isSideBySide && "gap-[3px] lg:gap-[3.5px]")}
                        style={isSideBySide ? { gap: `${gapPx}px` } : undefined}
                      >
                        {column.map((cell) => {
                          if (!cell.inWindow) {
                            return (
                              <span
                                key={cell.date}
                                aria-hidden="true"
                                className={cn("block opacity-0", !isSideBySide && "aspect-square w-full", cellRadiusClass)}
                                style={isSideBySide ? { width: `${cellPx}px`, height: `${cellPx}px` } : undefined}
                              />
                            );
                          }

                          const isToday = Boolean(todayDate && cell.date === todayDate);
                          if (!cell.point) {
                            return (
                              <span
                                key={cell.date}
                                data-heat-date={cell.date}
                                className={cn(
                                  "relative flex items-center justify-center bg-black/[0.028] ring-1 ring-inset ring-black/[0.03] dark:bg-white/[0.03] dark:ring-white/[0.03]",
                                  !isSideBySide && "aspect-square w-full",
                                  cellRadiusClass,
                                  isToday && "ring-[1.5px] ring-inset ring-sky-500/75 dark:ring-sky-400/80",
                                )}
                                style={isSideBySide ? { width: `${cellPx}px`, height: `${cellPx}px` } : undefined}
                                aria-label={`${cell.date} 筛选范围外`}
                              />
                            );
                          }

                          const level = stats.classify(cell.point.netProfit);
                          const isSelected = selected?.date === cell.date;
                          const dayOrders = cell.point.trueOrderCount + cell.point.brushOrderCount;

                          return (
                            <button
                              key={cell.date}
                              type="button"
                              aria-pressed={isSelected}
                              aria-label={`${cell.date} 净利润 ${formatMoney(cell.point.netProfit)}${dayOrders > 0 ? `，共 ${dayOrders} 单` : ""}`}
                              onClick={() => { setSelectedDate(cell.date); setIsMobileDetailOpen(true); }}
                              data-heat-date={cell.date}
                              data-heat-has-point="1"
                              style={isSideBySide ? { width: `${cellPx}px`, height: `${cellPx}px` } : undefined}
                              className={cn(
                                "relative flex cursor-pointer items-center justify-center hover:z-10 hover:brightness-95 dark:hover:brightness-115 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                                !isSideBySide && "aspect-square w-full",
                                cellRadiusClass,
                                HEAT_LEVEL_CLASSES[level],
                                HEAT_DAY_TEXT_CLASSES[level],
                                isToday && !isSelected && "z-[1] ring-[1.5px] ring-inset ring-sky-500/80 dark:ring-sky-400/85",
                                isSelected && cn("z-10 ring-0", HEAT_SELECTED_INSET_CLASSES[level]),
                              )}
                            >
                              {isSelected ? (
                                <span
                                  aria-hidden="true"
                                  className="size-[3.5px] rounded-full bg-current opacity-90"
                                />
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
            </div>
          </div>
          )}

          {/* 热力图底栏：操作提示 + 双色色阶图例 */}
          <div
            className={cn(
              "mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-black/5 pt-2.5 text-[10px] text-muted-foreground/80 dark:border-white/6",
              isMonthCompact ? "justify-center" : "justify-between",
            )}
          >
            {!isMonthCompact ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  <span className="sm:hidden">点击查看</span>
                  <span className="hidden sm:inline">悬停预览，点击锁定</span>
                </span>
                {needsMobileScroll ? <span className="lg:hidden">· 左右滑动</span> : null}
                {scopeNote ? <span>· {scopeNote}</span> : null}
              </div>
            ) : null}

            <div
              className="flex items-center gap-1 whitespace-nowrap"
              aria-label="色阶图例：左侧玫红表示亏损，中间灰色表示持平，右侧翠绿表示盈利"
            >
              <span>深亏</span>
              {([-3, -2, -1] as HeatLevel[]).map((level) => (
                <span
                  key={level}
                  aria-hidden="true"
                  className={cn("size-[10px] rounded-[3px] sm:size-[11px]", HEAT_LEVEL_CLASSES[level])}
                />
              ))}
              <span className="mx-0.5 text-muted-foreground/50">平</span>
              <span
                aria-hidden="true"
                className={cn("size-[10px] rounded-[3px] sm:size-[11px]", HEAT_LEVEL_CLASSES[0])}
              />
              {([1, 2, 3, 4] as HeatLevel[]).map((level) => (
                <span
                  key={level}
                  aria-hidden="true"
                  className={cn("size-[10px] rounded-[3px] sm:size-[11px]", HEAT_LEVEL_CLASSES[level])}
                />
              ))}
              <span>大盈</span>
            </div>

            {isMonthCompact && scopeNote ? (
              <p className="w-full text-center text-[10px] text-muted-foreground/75">{scopeNote}</p>
            ) : null}
          </div>
        </div>

        {/* 移动端（<md）默认折叠下方详情与排行：一行速览触发条 */}
        {selected ? (
          <button
            type="button"
            aria-expanded={isMobileDetailOpen}
            onClick={() => setIsMobileDetailOpen((prev) => !prev)}
            className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border border-black/7 bg-white/75 px-3.5 py-2.5 text-left transition-colors hover:border-black/14 active:scale-[0.99] dark:border-white/9 dark:bg-white/[0.03] dark:hover:border-white/16 md:hidden"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  selectedSafeNet > 0
                    ? "bg-emerald-500"
                    : selectedSafeNet < 0
                      ? "bg-rose-500"
                      : "bg-muted-foreground/45",
                )}
              />
              <span className="shrink-0 font-mono text-[11px] font-semibold text-muted-foreground tabular-nums">
                {selected.date.slice(5)}
                <span className="ml-1 hidden font-sans font-normal text-muted-foreground/75 min-[360px]:inline">
                  {getWeekdayLabel(selected.date)}
                </span>
              </span>
              <strong className={cn("truncate font-mono text-xs font-black tabular-nums", amountColor(selectedSafeNet))}>
                {formatMoney(selectedSafeNet)}
              </strong>
              <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground/70 tabular-nums min-[390px]:inline">
                {countFormatter.format(selectedOrders)}单
              </span>
            </span>

            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-muted-foreground">
              {isMobileDetailOpen ? "收起明细" : showInsightPanel ? "明细与排行" : "展开明细"}
              <ChevronDown
                aria-hidden="true"
                className={cn("size-3.5 transition-transform duration-150", isMobileDetailOpen && "rotate-180")}
              />
            </span>
          </button>
        ) : null}

        {/* 选中日期盈亏详情面板（移动端默认折叠，md+ 常驻展开） */}
        <aside
          aria-live="polite"
          aria-label="单日净利润详情"
          className={cn(
            "min-w-0 rounded-2xl border border-black/7 bg-white/65 p-3.5 dark:border-white/9 dark:bg-white/[0.025] sm:p-4",
            isSideBySide
              ? isMobileDetailOpen
                ? "flex flex-col"
                : "hidden md:flex md:flex-col"
              : isMobileDetailOpen
                ? "block"
                : "hidden md:block",
            isSideBySide && !isShortSide && "justify-center",
            isShortSide && "justify-between",
          )}
        >
          {selected ? (
            isShortSide ? (
              <div className="flex h-full min-w-0 flex-col justify-between gap-4 sm:p-0.5">
                {/* 上层：日期/状态 + 切日 + 主金额与关键指标 */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <p className="font-mono text-xs font-bold text-muted-foreground tabular-nums">
                        {selected.date}
                        <span className="ml-1.5 font-sans font-medium text-muted-foreground/75">
                          {getWeekdayLabel(selected.date)}
                        </span>
                      </p>
                      {todayDate && selected.date === todayDate ? (
                        <span className="inline-flex items-center rounded-full bg-sky-500/14 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-400">
                          今天
                        </span>
                      ) : null}
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                          selectedSafeNet > 0
                            ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                            : selectedSafeNet < 0
                              ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                              : "bg-black/6 text-muted-foreground dark:bg-white/8",
                        )}
                      >
                        {selectedSafeNet > 0 ? (
                          <TrendingUp className="size-3" aria-hidden="true" />
                        ) : selectedSafeNet < 0 ? (
                          <TrendingDown className="size-3" aria-hidden="true" />
                        ) : null}
                        {selectedSafeNet > 0 ? "盈利" : selectedSafeNet < 0 ? "亏损" : "持平"}
                      </span>
                    </div>

                    {sortedWindowDates.length > 1 ? (
                      <div className="inline-flex w-fit shrink-0 items-center gap-0.5 rounded-full border border-black/7 bg-black/[0.025] p-0.5 dark:border-white/9 dark:bg-white/[0.04]">
                        <button
                          type="button"
                          disabled={!prevDate}
                          aria-label="上一天"
                          onClick={() => prevDate && setSelectedDate(prevDate)}
                          className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-white hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 sm:px-2 dark:hover:bg-white/10"
                        >
                          <ChevronLeft className="size-3.5 sm:size-3" aria-hidden="true" />
                          <span className="hidden sm:inline">上一天</span>
                        </button>
                        <span className="px-1 font-mono text-[10px] text-muted-foreground/75 tabular-nums">
                          {selectedIndex + 1}/{sortedWindowDates.length}
                        </span>
                        <button
                          type="button"
                          disabled={!nextDate}
                          aria-label="下一天"
                          onClick={() => nextDate && setSelectedDate(nextDate)}
                          className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-white hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 sm:px-2 dark:hover:bg-white/10"
                        >
                          <span className="hidden sm:inline">下一天</span>
                          <ChevronRight className="size-3.5 sm:size-3" aria-hidden="true" />
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <p
                      className={cn(
                        "wrap-anywhere font-mono text-2xl leading-tight font-black tracking-tight tabular-nums sm:text-[28px]",
                        amountColor(selectedSafeNet),
                      )}
                    >
                      {formatMoney(selectedSafeNet)}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      {selectedAvgProfit !== null ? (
                        <span>
                          共{" "}
                          <span className="font-mono font-semibold text-foreground tabular-nums">
                            {countFormatter.format(selectedOrders)}
                          </span>{" "}
                          单 · 单均{" "}
                          <span className={cn("font-mono font-semibold tabular-nums", amountColor(selectedAvgProfit))}>
                            {formatMoney(selectedAvgProfit)}
                          </span>
                        </span>
                      ) : (
                        <span>当日暂无有效成交订单</span>
                      )}
                      {selectedMarginPct !== null ? (
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 font-mono text-[10px] leading-none font-bold tabular-nums",
                            selectedMarginPct > 0
                              ? "border-emerald-500/20 bg-emerald-500/8 text-emerald-700 dark:text-emerald-400"
                              : selectedMarginPct < 0
                                ? "border-rose-500/20 bg-rose-500/8 text-rose-600 dark:text-rose-400"
                                : "border-black/8 bg-black/[0.03] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]",
                          )}
                        >
                          净利率 {selectedMarginPct.toFixed(1)}%
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* 下层：左 订单构成与盈亏拆解 | 右 各平台订单纯利 */}
                <div
                  className={cn(
                    "grid flex-1 min-w-0 gap-4 border-t border-black/6 pt-3 dark:border-white/8",
                    hasDetailExtras && "sm:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] sm:items-start",
                  )}
                >
                  <div className="min-w-0 space-y-2.5">
                    <div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-muted-foreground">订单构成</span>
                        <span className="font-mono text-[10px] font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                          {selectedTrueRate !== null ? `真单率 ${selectedTrueRate.toFixed(1)}%` : "0 单"}
                        </span>
                      </div>
                      <OrderQualityBar
                        orders={selectedOrders}
                        trueOrders={selected.trueOrderCount}
                        brushOrders={selected.brushOrderCount}
                        className="my-1.5 h-1.5"
                      />
                      <dl className="grid grid-cols-2 text-xs">
                        <div className="flex items-baseline justify-between gap-1.5 pr-2.5">
                          <dt className="text-muted-foreground">真单</dt>
                          <dd className="font-mono font-bold text-foreground tabular-nums">
                            {countFormatter.format(selected.trueOrderCount)} 单
                          </dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-1.5 border-l border-black/6 pl-2.5 dark:border-white/8">
                          <dt className="text-muted-foreground">刷单</dt>
                          <dd
                            className={cn(
                              "font-mono font-bold tabular-nums",
                              selected.brushOrderCount > 0
                                ? "text-rose-500 dark:text-rose-400"
                                : "text-muted-foreground",
                            )}
                          >
                            {countFormatter.format(selected.brushOrderCount)} 单
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {breakdownRows.length > 0 ? (
                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t border-black/6 pt-2.5 text-xs dark:border-white/8">
                        {breakdownRows.map((item) => (
                          <div key={item.label} className="flex items-center justify-between gap-1">
                            <dt className="truncate text-[11px] text-muted-foreground">{item.label}</dt>
                            <dd className={cn("shrink-0 font-mono text-[11px] font-semibold tabular-nums", item.tone)}>
                              {item.value}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                  </div>

                  {hasDetailExtras ? (
                    <div className="min-w-0 space-y-1.5 border-t border-black/6 pt-3 dark:border-white/8 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
                      <p className="text-[11px] font-semibold text-muted-foreground">平台订单纯利</p>
                      {selectedPlatformEntries.length > 0 ? (
                        <div className="space-y-1.5">
                          {selectedPlatformEntries.map(([platform, rawAmount]) => {
                            const amount = Number(rawAmount || 0);
                            const meta = getPlatformMeta(platform);
                            const platformOrders = selected.platformOrderCount?.[platform];
                            return (
                              <div key={platform} className="flex items-center justify-between gap-2 text-xs">
                                <span className="flex min-w-0 items-center gap-1.5">
                                  {meta?.iconSrc ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={meta.iconSrc}
                                      alt=""
                                      className="size-3.5 shrink-0 rounded-xs object-contain"
                                    />
                                  ) : (
                                    <span
                                      className={cn(
                                        "size-2 shrink-0 rounded-full",
                                        PLATFORM_BAR_COLORS[platform] || "bg-primary",
                                      )}
                                    />
                                  )}
                                  <span className="truncate text-[11px] font-medium text-foreground">
                                    {meta?.name || platform}
                                  </span>
                                  {typeof platformOrders === "number" && platformOrders > 0 ? (
                                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground/75 tabular-nums">
                                      {platformOrders}单
                                    </span>
                                  ) : null}
                                </span>
                                <span
                                  className={cn(
                                    "shrink-0 font-mono text-[11px] font-semibold tabular-nums",
                                    amountColor(amount),
                                  )}
                                >
                                  {formatMoney(amount)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="py-2 text-[11px] text-muted-foreground/70">当日暂无平台纯利明细</p>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
            <div className={cn("grid min-w-0 gap-4", detailGridClass)}>
            {/* 左：日期、主金额与切日 */}
            <div className="flex min-w-0 flex-col justify-between gap-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <p className="font-mono text-xs font-bold text-muted-foreground tabular-nums">
                    {selected.date}
                    <span className="ml-1.5 font-sans font-medium text-muted-foreground/75">
                      {getWeekdayLabel(selected.date)}
                    </span>
                  </p>
                  {todayDate && selected.date === todayDate ? (
                    <span className="inline-flex items-center rounded-full bg-sky-500/14 px-2 py-0.5 text-[10px] font-bold text-sky-600 dark:text-sky-400">
                      今天
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      "ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold lg:ml-0",
                      selectedSafeNet > 0
                        ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                        : selectedSafeNet < 0
                          ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                          : "bg-black/6 text-muted-foreground dark:bg-white/8",
                    )}
                  >
                    {selectedSafeNet > 0 ? (
                      <TrendingUp className="size-3" aria-hidden="true" />
                    ) : selectedSafeNet < 0 ? (
                      <TrendingDown className="size-3" aria-hidden="true" />
                    ) : null}
                    {selectedSafeNet > 0 ? "盈利" : selectedSafeNet < 0 ? "亏损" : "持平"}
                  </span>
                </div>

                <p
                  className={cn(
                    "mt-1.5 wrap-anywhere font-mono text-2xl font-black tracking-tight tabular-nums",
                    amountColor(selectedSafeNet),
                  )}
                >
                  {formatMoney(selectedSafeNet)}
                </p>

                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {selectedAvgProfit !== null ? (
                    <>
                      共{" "}
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {countFormatter.format(selectedOrders)}
                      </span>{" "}
                      单 · 单均{" "}
                      <span className={cn("font-mono font-semibold tabular-nums", amountColor(selectedAvgProfit))}>
                        {formatMoney(selectedAvgProfit)}
                      </span>
                    </>
                  ) : (
                    "当日暂无有效成交订单"
                  )}
                </p>
              </div>

              {sortedWindowDates.length > 1 ? (
                <div className="inline-flex w-fit items-center gap-1 rounded-full border border-black/7 bg-black/[0.025] p-0.5 dark:border-white/9 dark:bg-white/[0.04]">
                  <button
                    type="button"
                    disabled={!prevDate}
                    onClick={() => prevDate && setSelectedDate(prevDate)}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-white hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
                  >
                    <ChevronLeft className="size-3" aria-hidden="true" />
                    上一天
                  </button>
                  <span className="px-1 font-mono text-[10px] text-muted-foreground/75 tabular-nums">
                    {selectedIndex + 1}/{sortedWindowDates.length}
                  </span>
                  <button
                    type="button"
                    disabled={!nextDate}
                    onClick={() => nextDate && setSelectedDate(nextDate)}
                    className="inline-flex cursor-pointer items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold text-muted-foreground transition-colors hover:bg-white hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
                  >
                    下一天
                    <ChevronRight className="size-3" aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>

            {/* 中：订单构成 + 盈亏拆解 */}
            <div className={cn("min-w-0 space-y-2.5", middleColBorderClass)}>
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-muted-foreground">订单构成</span>
                  <span className="font-mono text-[10px] font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
                    {selectedTrueRate !== null ? `真单率 ${selectedTrueRate.toFixed(1)}%` : "0 单"}
                  </span>
                </div>
                <OrderQualityBar
                  orders={selectedOrders}
                  trueOrders={selected.trueOrderCount}
                  brushOrders={selected.brushOrderCount}
                  className="my-1.5 h-1.5"
                />
                <dl className="grid grid-cols-2 text-xs">
                  <div className="flex items-baseline justify-between gap-1.5 pr-2.5">
                    <dt className="text-muted-foreground">真单</dt>
                    <dd className="font-mono font-bold text-foreground tabular-nums">
                      {countFormatter.format(selected.trueOrderCount)} 单
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-1.5 border-l border-black/6 pl-2.5 dark:border-white/8">
                    <dt className="text-muted-foreground">刷单</dt>
                    <dd
                      className={cn(
                        "font-mono font-bold tabular-nums",
                        selected.brushOrderCount > 0
                          ? "text-rose-500 dark:text-rose-400"
                          : "text-muted-foreground",
                      )}
                    >
                      {countFormatter.format(selected.brushOrderCount)} 单
                    </dd>
                  </div>
                </dl>
              </div>

              {breakdownRows.length > 0 ? (
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-black/6 pt-2.5 text-xs dark:border-white/8">
                  {breakdownRows.map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-1.5">
                      <dt className="truncate text-[11px] text-muted-foreground">{item.label}</dt>
                      <dd className={cn("shrink-0 font-mono text-[11px] font-semibold tabular-nums", item.tone)}>
                        {item.value}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
            </div>

            {/* 右：各平台订单纯利 */}
            {hasDetailExtras ? (
              <div className={cn("min-w-0 space-y-1.5", rightColBorderClass)}>
                <p className="text-[11px] font-semibold text-muted-foreground">平台订单纯利</p>
                {selectedPlatformEntries.length > 0 ? (
                  <div className={platformListClass}>
                    {selectedPlatformEntries.map(([platform, rawAmount]) => {
                      const amount = Number(rawAmount || 0);
                      const meta = getPlatformMeta(platform);
                      const platformOrders = selected.platformOrderCount?.[platform];
                      return (
                        <div key={platform} className="flex items-center justify-between gap-2 text-xs">
                          <span className="flex min-w-0 items-center gap-1.5">
                            {meta?.iconSrc ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={meta.iconSrc}
                                alt=""
                                className="size-3.5 shrink-0 rounded-xs object-contain"
                              />
                            ) : (
                              <span
                                className={cn(
                                  "size-2 shrink-0 rounded-full",
                                  PLATFORM_BAR_COLORS[platform] || "bg-primary",
                                )}
                              />
                            )}
                            <span className="truncate text-[11px] font-medium text-foreground">
                              {meta?.name || platform}
                            </span>
                            {typeof platformOrders === "number" && platformOrders > 0 ? (
                              <span className="shrink-0 font-mono text-[10px] text-muted-foreground/75 tabular-nums">
                                {platformOrders}单
                              </span>
                            ) : null}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 font-mono text-[11px] font-semibold tabular-nums",
                              amountColor(amount),
                            )}
                          >
                            {formatMoney(amount)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="py-2 text-[11px] text-muted-foreground/70">当日暂无平台纯利明细</p>
                )}
              </div>
            ) : null}
          </div>
          )
        ) : (
          <p className="py-3 text-center text-xs text-muted-foreground">
            当前时间窗口内暂无筛选数据
          </p>
        )}
        </aside>

        {/* 短周期（<=10周）右栏：区间盈亏极值排行（可点击联动切日） / 当日店铺纯利 */}
        {showInsightPanel ? (
          <div
            className={cn(
              "min-w-0 flex-col rounded-2xl border border-black/7 bg-white/65 p-3.5 dark:border-white/9 dark:bg-white/[0.025] sm:p-4 lg:col-span-2 xl:col-span-1",
              isMobileDetailOpen ? "flex" : "hidden md:flex",
            )}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="truncate text-[11px] font-bold text-foreground/90">
                  {activeInsightTab === "rank" ? "区间盈亏排行" : "当日店铺纯利"}
                </span>
                {activeInsightTab === "rank" ? (
                  <span className="hidden text-[10px] text-muted-foreground/65 sm:inline">
                    点击定位
                  </span>
                ) : null}
              </div>

              {canShowRankTab && canShowShopTab ? (
                <div
                  role="group"
                  aria-label="右侧洞察视图切换"
                  className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-black/7 bg-black/[0.025] p-0.5 dark:border-white/9 dark:bg-white/[0.04]"
                >
                  {(
                    [
                      { key: "rank", label: "排行" },
                      { key: "shop", label: "店铺" },
                    ] as const
                  ).map((tab) => {
                    const active = activeInsightTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setInsightTab(tab.key)}
                        className={cn(
                          "cursor-pointer rounded-full px-2 py-0.5 text-[10px] font-bold transition-colors",
                          active
                            ? "bg-white text-foreground shadow-2xs ring-1 ring-black/6 dark:bg-white/14 dark:ring-white/10"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground/65 tabular-nums">
                  {activeInsightTab === "rank"
                    ? `Top ${rankedDays.items.length}`
                    : `${selectedShopEntries.length} 家`}
                </span>
              )}
            </div>

            {activeInsightTab === "rank" ? (
              <div className="grid flex-1 content-between gap-1.5 md:grid-cols-2 md:content-start md:gap-x-3 xl:grid-cols-1 xl:content-between xl:gap-x-0">
                {rankedDays.items.map((item, idx) => {
                  const isCurrent = selected?.date === item.point.date;
                  const safeNet = normalizeZero(item.point.netProfit);
                  const orders = item.point.trueOrderCount + item.point.brushOrderCount;
                  const barPct =
                    item.kind === "profit" && rankedDays.maxProfit > 0.005
                      ? Math.max(10, Math.min(100, (Math.abs(safeNet) / rankedDays.maxProfit) * 100))
                      : item.kind === "loss" && rankedDays.maxLoss > 0.005
                        ? Math.max(10, Math.min(100, (Math.abs(safeNet) / rankedDays.maxLoss) * 100))
                        : 0;
                  const prevItem = idx > 0 ? rankedDays.items[idx - 1] : null;
                  const showDivider =
                    rankedDays.hasSplit && prevItem?.kind === "profit" && item.kind === "loss";

                  return (
                    <div
                      key={item.point.date}
                      className={cn(
                        showDivider && "mt-0.5 border-t border-black/6 pt-1 dark:border-white/7 md:mt-0 md:border-t-0 md:pt-0 xl:mt-0.5 xl:border-t xl:pt-1",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedDate(item.point.date)}
                        aria-pressed={isCurrent}
                        className={cn(
                          "group relative flex w-full cursor-pointer flex-col gap-1.5 rounded-[10px] border px-2.5 py-2 text-left transition-colors duration-150",
                          isCurrent
                            ? "border-black/[0.07] bg-black/[0.04] dark:border-white/[0.09] dark:bg-white/[0.065]"
                            : "border-transparent hover:bg-black/[0.025] dark:hover:bg-white/[0.03]",
                        )}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex size-4 shrink-0 items-center justify-center rounded-[5px] text-[9px] font-black transition-colors",
                                isCurrent
                                  ? item.kind === "profit"
                                    ? item.rankInGroup === 1
                                      ? "bg-amber-500 text-white"
                                      : "bg-emerald-500 text-white"
                                    : item.kind === "loss"
                                      ? "bg-rose-500 text-white"
                                      : "bg-slate-500 text-white"
                                  : item.kind === "profit"
                                    ? item.rankInGroup === 1
                                      ? "bg-amber-500/18 text-amber-600 dark:text-amber-300"
                                      : "bg-emerald-500/14 text-emerald-700 dark:text-emerald-400"
                                    : item.kind === "loss"
                                      ? "bg-rose-500/14 text-rose-600 dark:text-rose-400"
                                      : "bg-black/6 text-muted-foreground dark:bg-white/8",
                              )}
                            >
                              {item.kind === "profit" ? item.rankInGroup : item.kind === "loss" ? "亏" : "平"}
                            </span>
                            <span
                              className={cn(
                                "font-mono text-[11px] text-foreground tabular-nums",
                                isCurrent ? "font-bold" : "font-semibold",
                              )}
                            >
                              {item.point.date.slice(5)}
                            </span>
                            <span className="text-[10px] text-muted-foreground/70">
                              {getWeekdayLabel(item.point.date)}
                            </span>
                            <span className="font-mono text-[10px] text-muted-foreground/55 tabular-nums">
                              {orders}单
                            </span>
                          </span>
                          <span
                            className={cn(
                              "shrink-0 font-mono text-[11px] font-bold tabular-nums",
                              amountColor(safeNet),
                            )}
                          >
                            {safeNet > 0 ? `+${formatMoney(safeNet)}` : formatMoney(safeNet)}
                          </span>
                        </div>
                        <span
                          aria-hidden="true"
                          className="block h-[2px] w-full overflow-hidden rounded-full bg-black/[0.045] dark:bg-white/[0.06]"
                        >
                          <span
                            className={cn(
                              "block h-full rounded-full transition-colors duration-150",
                              item.kind === "profit"
                                ? isCurrent
                                  ? "bg-emerald-500 dark:bg-emerald-400"
                                  : "bg-emerald-500/55"
                                : item.kind === "loss"
                                  ? isCurrent
                                    ? "bg-rose-500 dark:bg-rose-400"
                                    : "bg-rose-500/60"
                                  : "bg-transparent",
                            )}
                            style={{ width: `${barPct}%` }}
                          />
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="custom-scrollbar grid max-h-[236px] flex-1 content-start gap-2 overflow-y-auto pr-0.5 md:grid-cols-2 md:gap-x-4 xl:grid-cols-1 xl:gap-x-0">
                {selectedShopEntries.map(([shopName, rawAmount]) => {
                  const amount = normalizeZero(Number(rawAmount || 0));
                  const barPct =
                    maxAbsShopProfit > 0.005
                      ? Math.max(8, Math.min(100, (Math.abs(amount) / maxAbsShopProfit) * 100))
                      : 0;
                  return (
                    <div key={shopName} className="space-y-1 rounded-lg px-1 py-0.5">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium text-foreground">{shopName}</span>
                        <span className={cn("shrink-0 font-mono font-semibold tabular-nums", amountColor(amount))}>
                          {amount > 0 ? `+${formatMoney(amount)}` : formatMoney(amount)}
                        </span>
                      </div>
                      <span
                        aria-hidden="true"
                        className="block h-[2px] w-full overflow-hidden rounded-full bg-black/[0.045] dark:bg-white/[0.06]"
                      >
                        <span
                          className={cn(
                            "block h-full rounded-full",
                            amount < 0 ? "bg-rose-500/75" : "bg-emerald-500/70",
                          )}
                          style={{ width: `${barPct}%` }}
                        />
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
