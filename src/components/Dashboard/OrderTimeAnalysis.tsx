"use client";

import { useId, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  BarChart3,
  ChevronDown,
  Clock3,
  Flame,
  Info,
} from "lucide-react";
import {
  summarizeOrderTime,
  type OrderTimeBucket,
  type OrderTimeScope,
} from "@/lib/orderTimeAnalysis";
import { cn } from "@/lib/utils";

const CHART_TICKS = [0, 4, 8, 12, 16, 20, 23];

const SCOPE_META: Record<
  OrderTimeScope,
  {
    label: string;
    shortLabel: string;
    dot: string;
    activeText: string;
    glowBg: string;
    accent: string;
    capColor: string;
    strokePeak: string;
    barBarClass: string;
    avgStroke: string;
    legendCapClass: string;
    peakFill: string;
    peakCap: string;
    peakLegendClass: string;
    peakLabelClass: string;
  }
> = {
  real: {
    label: "真实来单",
    shortLabel: "真单",
    dot: "bg-sky-500",
    activeText: "text-sky-600 dark:text-sky-400",
    glowBg: "bg-sky-500/[0.06] dark:bg-sky-500/[0.10]",
    accent: "#0ea5e9",
    capColor: "#38bdf8",
    strokePeak: "#7dd3fc",
    barBarClass: "bg-sky-500",
    avgStroke: "rgba(148,163,184,0.34)",
    legendCapClass: "bg-sky-400",
    peakFill: "#f59e0b",
    peakCap: "#fbbf24",
    peakLegendClass: "bg-amber-400",
    peakLabelClass: "fill-amber-600 dark:fill-amber-300",
  },
  brush: {
    label: "刷单",
    shortLabel: "刷单",
    dot: "bg-rose-500",
    activeText: "text-rose-600 dark:text-rose-400",
    glowBg: "bg-rose-500/[0.06] dark:bg-rose-500/[0.10]",
    accent: "#f43f5e",
    capColor: "#fb7185",
    strokePeak: "#fda4af",
    barBarClass: "bg-rose-500",
    avgStroke: "rgba(148,163,184,0.34)",
    legendCapClass: "bg-rose-400",
    peakFill: "#f97316",
    peakCap: "#fb923c",
    peakLegendClass: "bg-orange-400",
    peakLabelClass: "fill-orange-600 dark:fill-orange-300",
  },
  count: {
    label: "全部来单",
    shortLabel: "全部",
    dot: "bg-indigo-500",
    activeText: "text-indigo-600 dark:text-indigo-400",
    glowBg: "bg-indigo-500/[0.06] dark:bg-indigo-500/[0.10]",
    accent: "#6366f1",
    capColor: "#818cf8",
    strokePeak: "#a5b4fc",
    barBarClass: "bg-indigo-500",
    avgStroke: "rgba(148,163,184,0.34)",
    legendCapClass: "bg-indigo-400",
    peakFill: "#f59e0b",
    peakCap: "#fbbf24",
    peakLegendClass: "bg-amber-400",
    peakLabelClass: "fill-amber-600 dark:fill-amber-300",
  },
};

const SCOPE_ORDER: OrderTimeScope[] = ["real", "brush", "count"];

const DAY_PERIODS = [
  {
    key: "night",
    label: "凌晨",
    range: "00–05时",
    start: 0,
    end: 5,
    barClass: "bg-slate-400 dark:bg-slate-500",
    dotClass: "bg-slate-400 dark:bg-slate-500",
  },
  {
    key: "morning",
    label: "上午",
    range: "06–11时",
    start: 6,
    end: 11,
    barClass: "bg-emerald-400 dark:bg-emerald-500",
    dotClass: "bg-emerald-500",
  },
  {
    key: "afternoon",
    label: "午后",
    range: "12–17时",
    start: 12,
    end: 17,
    barClass: "bg-amber-400 dark:bg-amber-500",
    dotClass: "bg-amber-500",
  },
  {
    key: "evening",
    label: "晚间",
    range: "18–23时",
    start: 18,
    end: 23,
    barClass: "bg-sky-500 dark:bg-sky-400",
    dotClass: "bg-sky-500",
  },
] as const;

function getPeriodLabel(hour: number): string {
  if (hour <= 5) return "凌晨";
  if (hour <= 11) return "上午";
  if (hour <= 17) return "午后";
  return "晚间";
}

const formatCount = (value: number) => value.toLocaleString("zh-CN");

// 极简薄雾顶沿柱（Top-Cap Translucent Bar）：告别塑料泛白渐变与发光大黄棒，与极光面积曲线保持同一视觉语言
function TopCapBarShape({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  value = 0,
  peakCount,
  mistFillUrl,
  peakMistFillUrl,
  capColor,
  peakCapColor,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  value?: number;
  peakCount: number;
  mistFillUrl: string;
  peakMistFillUrl: string;
  capColor: string;
  peakCapColor: string;
}) {
  if (width <= 0 || height <= 0) return null;

  const isPeak = peakCount > 0 && value === peakCount;
  const ratio = peakCount > 0 ? Math.min(1, value / peakCount) : 0;

  // 连续平滑浓度映射，鼠标悬停不变色、零重渲染
  const bodyOpacity = isPeak ? 0.96 : 0.48 + ratio * 0.48;
  const capOpacity = isPeak ? 1 : 0.56 + ratio * 0.44;
  const capH = Math.min(isPeak ? 2.5 : 2, height);
  const r = Math.min(3, width / 4, height / 2);

  // 顶部微圆角、底部平齐贴紧 X 轴基线
  const bodyPath = `M ${x},${y + height} L ${x},${y + r} Q ${x},${y} ${x + r},${y} L ${x + width - r},${y} Q ${x + width},${y} ${x + width},${y + r} L ${x + width},${y + height} Z`;

  return (
    <g>
      <path
        d={bodyPath}
        fill={isPeak ? peakMistFillUrl : mistFillUrl}
        fillOpacity={bodyOpacity}
      />
      <rect
        x={x}
        y={y}
        width={width}
        height={capH}
        rx={Math.min(1.25, capH / 2)}
        fill={isPeak ? peakCapColor : capColor}
        fillOpacity={capOpacity}
      />
    </g>
  );
}

function HourAreaPeakDot({
  cx,
  cy,
  payload,
  scope,
  peakCount,
  peakCap,
  labelClass,
}: {
  cx?: number;
  cy?: number;
  payload?: OrderTimeBucket;
  scope: OrderTimeScope;
  peakCount: number;
  peakCap: string;
  labelClass: string;
}) {
  if (cx == null || cy == null || !payload || peakCount <= 0) return null;
  const val = payload[scope];
  if (val !== peakCount) return null;
  const anchor = payload.hour <= 1 ? "start" : payload.hour >= 22 ? "end" : "middle";
  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={8.5} fill={peakCap} fillOpacity={0.2} />
      <circle cx={cx} cy={cy} r={3.8} fill={peakCap} stroke="var(--card)" strokeWidth={2} />
      <text
        x={cx}
        y={Math.max(12, cy - 12)}
        textAnchor={anchor}
        fontSize={10}
        fontWeight={700}
        className={labelClass}
        style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
      >
        {formatCount(val)}
      </text>
    </g>
  );
}

function HourAreaActiveDot({
  cx,
  cy,
  color,
  halo,
}: {
  cx?: number;
  cy?: number;
  color: string;
  halo: string;
}) {
  if (cx == null || cy == null) return null;
  return (
    <g pointerEvents="none">
      <circle cx={cx} cy={cy} r={10} fill={halo} fillOpacity={0.22} />
      <circle cx={cx} cy={cy} r={5} fill="var(--card)" stroke={color} strokeWidth={2.25} />
      <circle cx={cx} cy={cy} r={2} fill={color} />
    </g>
  );
}

function PeakBarLabel(props: {
  x?: number | string;
  y?: number | string;
  width?: number | string;
  value?: number | string;
  peakCount: number;
  className: string;
}) {
  const numVal = Number(props.value ?? 0);
  if (props.peakCount <= 0 || numVal !== props.peakCount) return null;
  const x = Number(props.x ?? 0);
  const y = Number(props.y ?? 0);
  const width = Number(props.width ?? 0);
  if (!Number.isFinite(x) || !Number.isFinite(y) || width <= 0) return null;

  return (
    <g pointerEvents="none">
      <text
        x={x + width / 2}
        y={Math.max(11, y - 8)}
        textAnchor="middle"
        fontSize={10}
        fontWeight={700}
        className={props.className}
        style={{ fontFamily: "var(--font-mono)", fontVariantNumeric: "tabular-nums" }}
      >
        {formatCount(numVal)}
      </text>
    </g>
  );
}

function HourTooltip({
  active,
  payload,
  total,
  days,
  scope,
  peakCount,
  hourlyAvg,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: OrderTimeBucket }>;
  total: number;
  days: number;
  scope: OrderTimeScope;
  peakCount: number;
  hourlyAvg: number;
}) {
  const bucket = payload?.[0]?.payload;
  if (!active || !bucket) return null;

  const count = bucket[scope];
  const isPeak = peakCount > 0 && count === peakCount;
  const sharePct = total > 0 ? (count / total) * 100 : 0;
  const peakRatioPct = peakCount > 0 ? Math.min(100, (count / peakCount) * 100) : 0;
  const vsAvgPct = hourlyAvg > 0 ? ((count - hourlyAvg) / hourlyAvg) * 100 : null;
  const meta = SCOPE_META[scope];

  return (
    <div className="pointer-events-none min-w-50 rounded-[20px] border border-black/8 bg-white/95 p-3.5 text-popover-foreground shadow-[0_18px_46px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/95">
      <div className="flex items-center justify-between gap-3 border-b border-black/6 pb-2 dark:border-white/8">
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "size-1.5 rounded-full",
              isPeak ? "bg-amber-500" : count > 0 ? meta.dot : "bg-muted-foreground/35",
            )}
          />
          <span className="font-mono text-[11px] font-bold text-foreground tabular-nums">
            {bucket.label}
          </span>
        </div>
        {isPeak ? (
          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/14 px-1.5 py-0.5 text-[10px] leading-none font-bold text-amber-700 dark:text-amber-400">
            <Flame className="size-2.5" aria-hidden="true" />
            高峰
          </span>
        ) : (
          <span className="rounded-full bg-black/[0.04] px-1.5 py-0.5 text-[10px] leading-none font-medium text-muted-foreground dark:bg-white/[0.07]">
            {getPeriodLabel(bucket.hour)}
          </span>
        )}
      </div>

      <div className="mt-2.5 flex items-baseline justify-between gap-4">
        <span className="text-[11px] text-muted-foreground">{meta.label}</span>
        <span
          className={cn(
            "font-mono text-xl leading-none font-black tabular-nums",
            isPeak
              ? "text-amber-600 dark:text-amber-400"
              : count > 0
                ? meta.activeText
                : "text-muted-foreground/60",
          )}
        >
          {formatCount(count)}
          <span className="ml-0.5 font-sans text-[11px] font-semibold text-muted-foreground">
            单
          </span>
        </span>
      </div>

      <div
        aria-hidden="true"
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.08]"
      >
        <div
          className={cn(
            "h-full rounded-full",
            isPeak ? "bg-gradient-to-r from-amber-400 to-amber-500" : meta.barBarClass,
          )}
          style={{ width: `${count > 0 ? Math.max(4, peakRatioPct) : 0}%` }}
        />
      </div>

      {scope === "count" && count > 0 ? (
        <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-black/[0.025] px-2 py-1 font-mono text-[10px] tabular-nums dark:bg-white/[0.04]">
          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            真单 {formatCount(bucket.real)}
          </span>
          <span className="inline-flex items-center gap-1 text-rose-500 dark:text-rose-400">
            <span className="size-1.5 rounded-full bg-rose-500" />
            刷单 {formatCount(bucket.brush)}
          </span>
        </div>
      ) : null}

      <div className="mt-2 flex items-center justify-between gap-4 border-t border-dashed border-black/8 pt-2 font-mono text-[10.5px] text-muted-foreground tabular-nums dark:border-white/10">
        <span>占比 {sharePct.toFixed(1)}%</span>
        <span>日均 {(count / days).toFixed(1)} 单</span>
      </div>

      {vsAvgPct !== null && Math.abs(vsAvgPct) >= 1 ? (
        <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground/80">
          <span>较 24h 时均 ({hourlyAvg.toFixed(1)}单)</span>
          <span
            className={cn(
              "font-mono font-semibold tabular-nums",
              vsAvgPct > 0
                ? isPeak
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground",
            )}
          >
            {vsAvgPct > 0 ? `+${Math.round(vsAvgPct)}%` : `${Math.round(vsAvgPct)}%`}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function OrderTimeAnalysis({
  buckets,
  rangeDays,
  brushWithoutTime = 0,
}: {
  buckets: OrderTimeBucket[];
  rangeDays: number;
  brushWithoutTime?: number;
}) {
  const [scope, setScope] = useState<OrderTimeScope>("real");
  const [chartMode, setChartMode] = useState<"bar" | "area">("bar");
  const animateChart = useReducedMotion() === false;
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [onlyActiveHours, setOnlyActiveHours] = useState(false);
  const [isRuleOpen, setIsRuleOpen] = useState(false);
  const uid = useId().replace(/:/g, "");
  const detailRegionId = `${uid}-detail`;
  const ruleRegionId = `${uid}-rule`;

  const days = Math.max(1, rangeDays);
  const summary = useMemo(
    () => summarizeOrderTime(buckets, days, scope),
    [buckets, days, scope],
  );
  const unlinkedCount = scope === "real" ? 0 : brushWithoutTime;
  const total = summary.total + unlinkedCount;
  const hasOrders = summary.total > 0;
  const activeHourCount = useMemo(
    () => buckets.filter((b) => b[scope] > 0).length,
    [buckets, scope],
  );
  const hourlyAvg = buckets.length > 0 ? summary.total / buckets.length : 0;

  // 汇总凌晨 / 上午 / 午后 / 晚间 4 个自然时段分布
  const periodStats = useMemo(() => {
    const items = DAY_PERIODS.map((period) => {
      const value = buckets.reduce(
        (sum, b) => (b.hour >= period.start && b.hour <= period.end ? sum + b[scope] : sum),
        0,
      );
      const pct = summary.total > 0 ? (value / summary.total) * 100 : 0;
      return { ...period, value, pct };
    });
    const top = items.reduce(
      (best, cur) => (cur.value > best.value ? cur : best),
      items[0],
    );
    return { items, top: top.value > 0 ? top : null };
  }, [buckets, scope, summary.total]);

  const detailRows = useMemo(
    () => (onlyActiveHours ? buckets.filter((b) => b[scope] > 0) : buckets),
    [buckets, onlyActiveHours, scope],
  );

  const meta = SCOPE_META[scope];

  return (
    <section
      aria-label="来单时段分析"
      className="relative z-10 min-w-0 overflow-clip rounded-[28px] border border-black/8 bg-white/75 shadow-xs backdrop-blur-md dark:border-white/10 dark:bg-white/4"
    >
      {/* 角落克制环境微光（无顶边渐变线） */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-clip rounded-[inherit]"
      >
        <div
          className={cn(
            "absolute -left-20 -top-24 h-56 w-64 rounded-full blur-3xl transition-colors duration-500",
            meta.glowBg,
          )}
        />
        {hasOrders ? (
          <div className="absolute -right-24 top-10 h-48 w-56 rounded-full bg-amber-500/[0.04] blur-3xl dark:bg-amber-500/[0.06]" />
        ) : null}
      </div>

      <div className="relative z-10 p-4 sm:p-5">
        {/* 顶栏 */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-xl border transition-colors sm:size-9",
                scope === "real"
                  ? "border-sky-500/18 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                  : scope === "brush"
                    ? "border-rose-500/18 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    : "border-indigo-500/18 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
              )}
            >
              <Clock3 className="size-4 sm:size-[17px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                  来单时段分析
                </h2>
                <span className="hidden shrink-0 rounded-full border border-black/6 bg-black/[0.025] px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground sm:inline-flex dark:border-white/8 dark:bg-white/[0.04]">
                  24H
                </span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-xs">
                按下单时间 · 北京时间 · 近 {formatCount(days)} 天汇总
              </p>
            </div>
          </div>

          {/* 圆润胶囊分段切换（与全站视觉统一） */}
          <div
            role="group"
            aria-label="来单类型"
            className="grid w-full grid-cols-3 gap-1 rounded-full border border-black/7 bg-black/[0.03] p-1 sm:inline-grid sm:w-auto dark:border-white/9 dark:bg-white/[0.04]"
          >
            {SCOPE_ORDER.map((value) => {
              const item = SCOPE_META[value];
              const isActive = scope === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setScope(value)}
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    isActive
                      ? "bg-white text-foreground shadow-xs ring-1 ring-black/6 dark:bg-white/12 dark:ring-white/12"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "size-1.5 shrink-0 rounded-full transition-opacity duration-150",
                      item.dot,
                      isActive ? "opacity-100" : "opacity-35",
                    )}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 紧凑玻璃 KPI 指标带（克制留白、全等宽数字） */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-[0.85fr_0.85fr_1.15fr_1.25fr] sm:gap-3">
          {/* 来单总量 */}
          <div className="rounded-2xl border border-black/6 bg-white/65 px-3.5 py-3 dark:border-white/8 dark:bg-white/[0.025]">
            <div className="flex items-center justify-between gap-1.5 text-[11px] font-bold text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className={cn("size-1.5 rounded-full", meta.dot)} />
                来单总量
              </span>
              <span className="hidden font-mono text-[10px] font-medium text-muted-foreground/70 tabular-nums sm:inline">
                {activeHourCount}/24h
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span
                className={cn(
                  "font-mono text-2xl leading-tight font-black tracking-tight tabular-nums sm:text-[26px]",
                  total > 0 ? meta.activeText : "text-muted-foreground/60",
                )}
              >
                {formatCount(total)}
              </span>
              <span className="text-[11px] font-medium text-muted-foreground">单</span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground/80 tabular-nums">
              {meta.label} · {formatCount(days)} 天累计
            </p>
          </div>

          {/* 日均来单 */}
          <div className="rounded-2xl border border-black/6 bg-white/65 px-3.5 py-3 dark:border-white/8 dark:bg-white/[0.025]">
            <div className="flex items-center justify-between gap-1.5 text-[11px] font-bold text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-slate-400 dark:bg-slate-500" />
                日均来单
              </span>
              {hasOrders ? (
                <span className="hidden font-mono text-[10px] font-medium text-muted-foreground/70 tabular-nums sm:inline">
                  时均 {hourlyAvg.toFixed(1)}
                </span>
              ) : null}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="font-mono text-2xl leading-tight font-black tracking-tight text-foreground tabular-nums sm:text-[26px]">
                {(total / days).toFixed(1)}
              </span>
              <span className="text-[11px] font-medium text-muted-foreground">单/天</span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground/80">
              含无订单日期
            </p>
          </div>

          {/* 来单高峰：移动端/平板占满整行采用紧凑左右两栏，lg+ 保持 4 列竖排 */}
          <div className="col-span-2 rounded-2xl border border-amber-500/20 bg-amber-500/[0.045] px-3.5 py-2.5 dark:border-amber-400/18 dark:bg-amber-500/[0.06] lg:col-span-1 lg:py-3">
            <div className="flex items-center justify-between gap-3 lg:hidden">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-400">
                  <Flame className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>来单高峰</span>
                  {summary.peaks.length > 1 ? (
                    <span className="rounded-full bg-amber-500/14 px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-bold tabular-nums">
                      {summary.peaks.length} 并列
                    </span>
                  ) : null}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {hasOrders ? (
                    <>
                      {summary.peaks.slice(0, 2).map((bucket) => (
                        <span
                          key={bucket.hour}
                          className="rounded-full border border-amber-500/22 bg-white/85 px-2.5 py-0.5 font-mono text-xs font-black tracking-tight text-amber-800 tabular-nums shadow-2xs dark:border-amber-400/22 dark:bg-amber-500/12 dark:text-amber-300"
                        >
                          {bucket.label}
                        </span>
                      ))}
                      {summary.peaks.length > 2 ? (
                        <span
                          title={summary.peaks
                            .slice(2)
                            .map((bucket) => bucket.label)
                            .join("、")}
                          className="font-mono text-[10.5px] font-bold text-amber-700 dark:text-amber-400"
                        >
                          +{summary.peaks.length - 2}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-sm font-bold text-muted-foreground/70">暂无高峰</span>
                  )}
                </div>
              </div>

              {hasOrders ? (
                <div className="shrink-0 text-right">
                  <div className="flex items-baseline justify-end gap-0.5 font-mono leading-tight tabular-nums">
                    <span className="text-[22px] font-black tracking-tight text-amber-700 dark:text-amber-300">
                      {formatCount(summary.peakCount)}
                    </span>
                    <span className="font-sans text-[10.5px] font-medium text-amber-800/75 dark:text-amber-300/75">
                      单
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[10px] text-amber-800/75 tabular-nums dark:text-amber-300/75">
                    {summary.peaks.length > 1 ? "各占" : "占"}{" "}
                    {(total > 0 ? (summary.peakCount / total) * 100 : 0).toFixed(1)}%
                  </p>
                </div>
              ) : (
                <p className="max-w-32 shrink-0 text-right text-[10px] leading-snug text-amber-800/70 dark:text-amber-300/70">
                  {unlinkedCount > 0 ? "关联下单时间后识别" : "有订单后自动识别"}
                </p>
              )}
            </div>

            <div className="hidden lg:block">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-amber-700 dark:text-amber-400">
                <span className="inline-flex items-center gap-1">
                  <Flame className="size-3.5 shrink-0" aria-hidden="true" />
                  来单高峰
                </span>
                {summary.peaks.length > 1 ? (
                  <span className="rounded-full bg-amber-500/14 px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-bold tabular-nums">
                    {summary.peaks.length} 并列
                  </span>
                ) : hasOrders ? (
                  <span className="font-mono text-[10px] font-bold tabular-nums">
                    {formatCount(summary.peakCount)} 单
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 flex min-h-[30px] flex-wrap items-center gap-1.5 sm:min-h-[32px]">
                {hasOrders ? (
                  <>
                    {summary.peaks.slice(0, 2).map((bucket) => (
                      <span
                        key={bucket.hour}
                        className="rounded-full border border-amber-500/22 bg-white/85 px-2.5 py-0.5 font-mono text-xs font-black tracking-tight text-amber-800 tabular-nums shadow-2xs dark:border-amber-400/22 dark:bg-amber-500/12 dark:text-amber-300"
                      >
                        {bucket.label}
                      </span>
                    ))}
                    {summary.peaks.length > 2 ? (
                      <span
                        title={summary.peaks
                          .slice(2)
                          .map((bucket) => bucket.label)
                          .join("、")}
                        className="font-mono text-[10.5px] font-bold text-amber-700 dark:text-amber-400"
                      >
                        +{summary.peaks.length - 2}
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="text-sm font-bold text-muted-foreground/70">暂无高峰</span>
                )}
              </div>
              <p className="mt-0.5 truncate text-[10px] text-amber-800/75 tabular-nums dark:text-amber-300/75">
                {hasOrders
                  ? `${summary.peaks.length > 1 ? "各高峰" : "该时段"} ${formatCount(summary.peakCount)} 单 · 占 ${(total > 0 ? (summary.peakCount / total) * 100 : 0).toFixed(1)}%`
                  : unlinkedCount > 0
                    ? "关联下单时间后自动识别"
                    : "有订单后自动识别高峰时段"}
              </p>
            </div>
          </div>

          {/* 昼夜 4 时段结构占比 */}
          <div className="col-span-2 rounded-2xl border border-black/6 bg-white/65 px-3.5 py-3 dark:border-white/8 dark:bg-white/[0.025] lg:col-span-1">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-muted-foreground">
              <span>昼夜结构</span>
              {periodStats.top ? (
                <span className="truncate font-mono text-[10px] font-bold text-foreground tabular-nums">
                  主力{periodStats.top.label} {periodStats.top.pct.toFixed(0)}%
                </span>
              ) : (
                <span className="text-[10px] font-normal text-muted-foreground/60">暂无分布</span>
              )}
            </div>
            <div
              role="img"
              aria-label={
                hasOrders
                  ? `昼夜来单分布：${periodStats.items.map((p) => `${p.label} ${p.pct.toFixed(1)}%`).join("，")}`
                  : "暂无昼夜来单分布"
              }
              className="mt-2.5 flex h-2 w-full gap-0.5 overflow-hidden rounded-full bg-black/[0.05] p-px dark:bg-white/[0.07]"
            >
              {hasOrders
                ? periodStats.items
                    .filter((p) => p.value > 0)
                    .map((p) => (
                      <span
                        key={p.key}
                        title={`${p.label}（${p.range}）：${formatCount(p.value)}单（${p.pct.toFixed(1)}%）`}
                        className={cn("h-full min-w-[4px] rounded-full transition-all duration-300", p.barClass)}
                        style={{ flex: p.value }}
                      />
                    ))
                : null}
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1 font-mono text-[10px] text-muted-foreground tabular-nums">
              {periodStats.items.map((p) => {
                const isTop = periodStats.top?.key === p.key;
                return (
                  <div
                    key={p.key}
                    title={`${p.label}（${p.range}）：${formatCount(p.value)}单`}
                    className="flex min-w-0 items-center gap-1 whitespace-nowrap"
                  >
                    <span className={cn("size-1.5 shrink-0 rounded-full", p.dotClass, p.value === 0 && "opacity-30")} />
                    <span className={cn("font-sans text-[9.5px]", isTop && "font-bold text-foreground")}>
                      {p.label}
                    </span>
                    <span className={cn("text-[9.5px]", isTop ? "font-bold text-foreground" : "text-muted-foreground/75")}>
                      {hasOrders ? `${Math.round(p.pct)}%` : "0%"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {unlinkedCount > 0 ? (
          <p
            role="status"
            className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/18 bg-amber-500/[0.06] px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-300"
          >
            <Info className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              有 <strong className="font-mono tabular-nums">{formatCount(unlinkedCount)}</strong> 条刷单记录未关联下单时间，已计入总量和日均，暂不归入小时分布。
            </span>
          </p>
        ) : null}

        {/* 24 小时分布图（去内框更通透，支持极简顶沿薄雾柱 / 极光曲线切换） */}
        <div className="mt-5 border-t border-black/[0.05] pt-4 dark:border-white/[0.06]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 sm:mb-2.5 md:flex-nowrap">
            <div className="order-1 flex min-w-0 items-baseline gap-2 text-xs font-bold text-foreground">
              <span className="truncate">24 小时来单分布</span>
              <span className="shrink-0 font-mono text-[10px] font-medium text-muted-foreground/70">
                单位：单
              </span>
            </div>

            <div className="order-3 flex w-full items-center justify-between gap-3 text-[10.5px] text-muted-foreground sm:order-2 sm:ml-auto sm:w-auto sm:justify-end">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className={cn("h-[3px] w-2.5 rounded-full", meta.legendCapClass)} />
                  普通时段
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span className={cn("h-[3px] w-2.5 rounded-full", meta.peakLegendClass)} />
                  高峰时段
                </span>
              </div>
              {hasOrders ? (
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-[10px] tabular-nums sm:text-[10.5px]">
                  <span
                    aria-hidden="true"
                    className="inline-block w-3 border-t border-dashed border-muted-foreground/55"
                  />
                  时均 {hourlyAvg.toFixed(1)}
                </span>
              ) : null}
            </div>

            <div
              role="group"
              aria-label="图表形态"
              className="order-2 inline-flex shrink-0 items-center rounded-full border border-black/7 bg-black/[0.025] p-0.5 dark:border-white/9 dark:bg-white/[0.035] sm:order-3"
            >
              <button
                type="button"
                aria-label="柱状分布"
                aria-pressed={chartMode === "bar"}
                onClick={() => setChartMode("bar")}
                title="柱状分布"
                className={cn(
                  "inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[10px] font-semibold transition-colors sm:h-5.5 sm:px-2",
                  chartMode === "bar"
                    ? "bg-white text-foreground shadow-2xs ring-1 ring-black/6 dark:bg-white/12 dark:ring-white/10"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <BarChart3 className="size-3" aria-hidden="true" />
                <span className="hidden sm:inline">柱状</span>
              </button>
              <button
                type="button"
                aria-label="曲线分布"
                aria-pressed={chartMode === "area"}
                onClick={() => setChartMode("area")}
                title="曲线分布"
                className={cn(
                  "inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[10px] font-semibold transition-colors sm:h-5.5 sm:px-2",
                  chartMode === "area"
                    ? "bg-white text-foreground shadow-2xs ring-1 ring-black/6 dark:bg-white/12 dark:ring-white/10"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Activity className="size-3" aria-hidden="true" />
                <span className="hidden sm:inline">曲线</span>
              </button>
            </div>
          </div>

          {hasOrders ? (
            <div className="relative h-56 w-full min-w-0 sm:h-68 [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-tooltip-wrapper]:transition-none! [&_*:focus]:outline-none">
              <AnimatePresence initial={false}>
                <motion.div
                  key={chartMode}
                  className="absolute inset-0 min-w-0"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, pointerEvents: "none" }}
                  transition={{ duration: animateChart ? 0.22 : 0 }}
                >
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    {chartMode === "bar" ? (
                      <BarChart
                        data={buckets}
                        accessibilityLayer={false}
                        margin={{ top: 24, right: 8, left: -10, bottom: 2 }}
                        barCategoryGap="24%"
                      >
                        <defs>
                          <linearGradient id={`${uid}-bar-mist-${scope}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={meta.capColor} stopOpacity={0.34} />
                            <stop offset="52%" stopColor={meta.accent} stopOpacity={0.14} />
                            <stop offset="100%" stopColor={meta.accent} stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id={`${uid}-peak-mist-${scope}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={meta.peakCap} stopOpacity={0.38} />
                            <stop offset="52%" stopColor={meta.peakFill} stopOpacity={0.16} />
                            <stop offset="100%" stopColor={meta.peakFill} stopOpacity={0.025} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid
                          vertical={false}
                          strokeDasharray="2 5"
                          stroke="rgba(148,163,184,0.14)"
                        />
                        <XAxis
                          dataKey="hour"
                          ticks={CHART_TICKS}
                          tickFormatter={(hour: number) => `${String(hour).padStart(2, "0")}时`}
                          tickLine={false}
                          axisLine={{ stroke: "rgba(148,163,184,0.18)", strokeWidth: 1 }}
                          tick={{
                            fill: "var(--muted-foreground)",
                            fillOpacity: 0.7,
                            fontSize: 10.5,
                            fontFamily: "var(--font-mono)",
                          }}
                          minTickGap={10}
                          tickMargin={10}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          width={36}
                          tickMargin={4}
                          tick={{
                            fill: "var(--muted-foreground)",
                            fillOpacity: 0.7,
                            fontSize: 10.5,
                            fontFamily: "var(--font-mono)",
                          }}
                        />
                        {hourlyAvg > 0 ? (
                          <ReferenceLine
                            y={hourlyAvg}
                            stroke={meta.avgStroke}
                            strokeDasharray="3 4"
                            strokeWidth={1}
                          />
                        ) : null}
                        <Tooltip
                          cursor={{ fill: "rgba(148,163,184,0.05)", radius: 4 }}
                          isAnimationActive={false}
                          animationDuration={0}
                          wrapperStyle={{ zIndex: 1000, outline: "none", pointerEvents: "none", transition: "none" }}
                          content={
                            <HourTooltip
                              total={total}
                              days={days}
                              scope={scope}
                              peakCount={summary.peakCount}
                              hourlyAvg={hourlyAvg}
                            />
                          }
                        />
                        <Bar
                          dataKey={scope}
                          name={meta.label}
                          maxBarSize={28}
                          isAnimationActive={animateChart}
                          animationBegin={0}
                          animationDuration={420}
                          animationEasing="ease-out"
                          shape={(barProps) => {
                            const bucket = barProps.payload as OrderTimeBucket | undefined;
                            return (
                              <TopCapBarShape
                                x={typeof barProps.x === "number" ? barProps.x : Number(barProps.x ?? 0)}
                                y={typeof barProps.y === "number" ? barProps.y : Number(barProps.y ?? 0)}
                                width={typeof barProps.width === "number" ? barProps.width : Number(barProps.width ?? 0)}
                                height={typeof barProps.height === "number" ? barProps.height : Number(barProps.height ?? 0)}
                                value={bucket ? bucket[scope] : 0}
                                peakCount={summary.peakCount}
                                mistFillUrl={`url(#${uid}-bar-mist-${scope})`}
                                peakMistFillUrl={`url(#${uid}-peak-mist-${scope})`}
                                capColor={meta.capColor}
                                peakCapColor={meta.peakCap}
                              />
                            );
                          }}
                        >
                          <LabelList
                            dataKey={scope}
                            content={(labelProps) => (
                              <PeakBarLabel
                                x={labelProps.x}
                                y={labelProps.y}
                                width={labelProps.width}
                                value={typeof labelProps.value === "number" || typeof labelProps.value === "string" ? labelProps.value : undefined}
                                peakCount={summary.peakCount}
                                className={meta.peakLabelClass}
                              />
                            )}
                          />
                        </Bar>
                      </BarChart>
                    ) : (
                      <AreaChart
                        data={buckets}
                        accessibilityLayer={false}
                        margin={{ top: 26, right: 12, left: -10, bottom: 2 }}
                      >
                        <defs>
                          <linearGradient id={`${uid}-area-stroke-${scope}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={meta.strokePeak} stopOpacity={1} />
                            <stop offset="45%" stopColor={meta.capColor} stopOpacity={1} />
                            <stop offset="100%" stopColor={meta.accent} stopOpacity={0.92} />
                          </linearGradient>
                          <linearGradient id={`${uid}-area-fill-${scope}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={meta.capColor} stopOpacity={0.3} />
                            <stop offset="50%" stopColor={meta.accent} stopOpacity={0.12} />
                            <stop offset="85%" stopColor={meta.accent} stopOpacity={0.03} />
                            <stop offset="100%" stopColor={meta.accent} stopOpacity={0} />
                          </linearGradient>
                          <filter id={`${uid}-area-glow-${scope}`} x="-8%" y="-60%" width="116%" height="220%">
                            <feDropShadow
                              dx="0"
                              dy="4"
                              stdDeviation="3"
                              floodColor={meta.accent}
                              floodOpacity="0.24"
                            />
                          </filter>
                        </defs>
                        <CartesianGrid
                          vertical={false}
                          strokeDasharray="2 5"
                          stroke="rgba(148,163,184,0.14)"
                        />
                        <XAxis
                          dataKey="hour"
                          ticks={CHART_TICKS}
                          tickFormatter={(hour: number) => `${String(hour).padStart(2, "0")}时`}
                          tickLine={false}
                          axisLine={{ stroke: "rgba(148,163,184,0.18)", strokeWidth: 1 }}
                          tick={{
                            fill: "var(--muted-foreground)",
                            fillOpacity: 0.7,
                            fontSize: 10.5,
                            fontFamily: "var(--font-mono)",
                          }}
                          minTickGap={10}
                          tickMargin={10}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          width={36}
                          tickMargin={4}
                          tick={{
                            fill: "var(--muted-foreground)",
                            fillOpacity: 0.7,
                            fontSize: 10.5,
                            fontFamily: "var(--font-mono)",
                          }}
                        />
                        {hourlyAvg > 0 ? (
                          <ReferenceLine
                            y={hourlyAvg}
                            stroke={meta.avgStroke}
                            strokeDasharray="3 4"
                            strokeWidth={1}
                          />
                        ) : null}
                        <Tooltip
                          cursor={{ stroke: "rgba(148,163,184,0.36)", strokeWidth: 1, strokeDasharray: "3 4" }}
                          isAnimationActive={false}
                          animationDuration={0}
                          wrapperStyle={{ zIndex: 1000, outline: "none", pointerEvents: "none", transition: "none" }}
                          content={
                            <HourTooltip
                              total={total}
                              days={days}
                              scope={scope}
                              peakCount={summary.peakCount}
                              hourlyAvg={hourlyAvg}
                            />
                          }
                        />
                        <Area
                          type="monotone"
                          dataKey={scope}
                          name={meta.label}
                          isAnimationActive={animateChart}
                          animationBegin={0}
                          animationDuration={420}
                          animationEasing="ease-out"
                          stroke={`url(#${uid}-area-stroke-${scope})`}
                          fill={`url(#${uid}-area-fill-${scope})`}
                          strokeWidth={2.25}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          filter={`url(#${uid}-area-glow-${scope})`}
                          dot={(dotProps) => (
                            <HourAreaPeakDot
                              key={dotProps.key}
                              cx={dotProps.cx}
                              cy={dotProps.cy}
                              payload={dotProps.payload as OrderTimeBucket | undefined}
                              scope={scope}
                              peakCount={summary.peakCount}
                              peakCap={meta.peakCap}
                              labelClass={meta.peakLabelClass}
                            />
                          )}
                          activeDot={<HourAreaActiveDot color={meta.accent} halo={meta.capColor} />}
                        />
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                </motion.div>
              </AnimatePresence>
            </div>
          ) : (
            <div
              role="status"
              className="flex min-h-52 flex-col items-center justify-center rounded-xl border border-dashed border-black/10 bg-black/[0.012] px-5 text-center dark:border-white/10 dark:bg-white/[0.012] sm:min-h-64"
            >
              <div className="mb-2.5 flex size-10 items-center justify-center rounded-2xl border border-black/6 bg-black/[0.03] text-muted-foreground/65 dark:border-white/8 dark:bg-white/[0.04]">
                <Clock3 className="size-5" aria-hidden="true" />
              </div>
              <p className="text-xs font-bold text-foreground/85 sm:text-sm">
                {unlinkedCount > 0 ? "刷单记录尚未关联下单时间" : `暂无${meta.label}`}
              </p>
              <p className="mt-1 max-w-64 text-[11px] leading-relaxed text-muted-foreground">
                {unlinkedCount > 0
                  ? "已有记录计入总量，关联订单后即可展示小时分布。"
                  : "调整日期、店铺、平台或来单类型后将自动更新时段分布。"}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 底部统一操作栏：各时段明细 + 口径说明合并为一行，减少多余分隔线 */}
      <div className="relative z-10 border-t border-black/6 dark:border-white/8">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5">
          <button
            type="button"
            aria-expanded={isDetailOpen}
            aria-controls={detailRegionId}
            onClick={() => setIsDetailOpen((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full py-1 text-xs font-bold text-foreground transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span>各时段明细</span>
            <span className="hidden font-normal text-muted-foreground sm:inline">
              订单数 / 占比 / 日均
            </span>
            <span className="rounded-full bg-black/[0.04] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground tabular-nums dark:bg-white/[0.07]">
              {activeHourCount}/24
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3.5 text-muted-foreground transition-transform duration-150",
                isDetailOpen && "rotate-180",
              )}
            />
          </button>

          <button
            type="button"
            aria-expanded={isRuleOpen}
            aria-controls={ruleRegionId}
            onClick={() => setIsRuleOpen((prev) => !prev)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              isRuleOpen
                ? "bg-black/[0.05] text-foreground dark:bg-white/[0.08]"
                : "text-muted-foreground hover:bg-black/[0.03] hover:text-foreground dark:hover:bg-white/[0.05]",
            )}
          >
            <Info className="size-3 shrink-0" aria-hidden="true" />
            <span>口径说明</span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-3 transition-transform duration-150",
                isRuleOpen && "rotate-180",
              )}
            />
          </button>
        </div>

        {isRuleOpen ? (
          <div id={ruleRegionId} className="px-4 pb-3 sm:px-5">
            <p className="rounded-xl border border-black/5 bg-black/[0.02] px-3 py-2 text-[11px] leading-relaxed text-muted-foreground dark:border-white/7 dark:bg-white/[0.025]">
              关联刷单管理记录与系统刷单标记，按平台及单号去重，全部来单为真实来单与刷单合计。按订单下单时间统计，后续取消或退款不改变分类。未关联下单时间的刷单按记录日期计入总量和日均，不归入小时分布；占比以总量计算，日均包含所选范围内无订单日期。
            </p>
          </div>
        ) : null}

        {isDetailOpen ? (
          <div id={detailRegionId} className="px-4 pb-4 sm:px-5">
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span>
                共展示 <strong className="font-mono text-foreground tabular-nums">{detailRows.length}</strong> 个时段
              </span>
              {hasOrders && activeHourCount < buckets.length ? (
                <button
                  type="button"
                  aria-pressed={onlyActiveHours}
                  onClick={() => setOnlyActiveHours((prev) => !prev)}
                  className={cn(
                    "cursor-pointer rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold transition-colors",
                    onlyActiveHours
                      ? "border-primary/25 bg-primary/10 text-primary"
                      : "border-black/8 bg-white/70 text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]",
                  )}
                >
                  {onlyActiveHours ? "已仅看有单时段" : "仅看有单时段"}
                </button>
              ) : null}
            </div>

            <div className="isolate overflow-hidden rounded-2xl border border-black/6 bg-white/65 dark:border-white/8 dark:bg-white/[0.02]">
              <div className="max-h-76 overflow-auto">
                <table className="w-full border-separate border-spacing-0 text-left text-xs tabular-nums">
                  <caption className="sr-only">
                    {meta.label}每小时订单数、占比和日均订单数
                  </caption>
                  <thead className="sticky top-0 z-10 bg-slate-50 text-[11px] font-semibold text-muted-foreground/85 dark:bg-[#0c1018] [&_th]:whitespace-nowrap [&_th]:bg-slate-50 dark:[&_th]:bg-[#0c1018]">
                    <tr>
                      <th scope="col" className="border-b border-black/6 py-2.5 pl-3 pr-1.5 sm:pl-3.5 sm:pr-2 dark:border-white/7">
                        时段
                      </th>
                      {scope === "count" ? (
                        <th scope="col" className="hidden border-b border-black/6 px-2 py-2.5 text-center sm:table-cell dark:border-white/7">
                          真单 / 刷单
                        </th>
                      ) : null}
                      <th scope="col" className="border-b border-black/6 px-1.5 py-2.5 text-right sm:px-2 dark:border-white/7">
                        订单数
                      </th>
                      <th scope="col" className="border-b border-black/6 px-1.5 py-2.5 text-right sm:w-[34%] sm:px-3 dark:border-white/7">
                        占比<span className="hidden sm:inline">分布</span>
                      </th>
                      <th scope="col" className="border-b border-black/6 py-2.5 pl-1.5 pr-3 text-right sm:pl-2 sm:pr-3.5 dark:border-white/7">
                        日均
                      </th>
                    </tr>
                  </thead>
                  <tbody className="[&_td]:border-b [&_td]:border-black/[0.045] [&_th]:border-b [&_th]:border-black/[0.045] [&_tr:last-child_td]:border-b-0 [&_tr:last-child_th]:border-b-0 dark:[&_td]:border-white/[0.05] dark:[&_th]:border-white/[0.05]">
                    {detailRows.map((bucket) => {
                      const count = bucket[scope];
                      const isPeak = hasOrders && count === summary.peakCount;
                      const sharePct = total > 0 ? (count / total) * 100 : 0;
                      const ratioPct = summary.peakCount > 0 ? (count / summary.peakCount) * 100 : 0;
                      return (
                        <tr
                          key={bucket.hour}
                          className={cn(
                            "transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025]",
                            isPeak && "bg-amber-500/[0.06] dark:bg-amber-500/[0.07]",
                            count === 0 && "opacity-45",
                          )}
                        >
                          <th scope="row" className="whitespace-nowrap py-2 pl-3 pr-1.5 font-mono text-[11px] font-semibold text-foreground sm:pl-3.5 sm:pr-2 sm:text-[11.5px]">
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap sm:gap-2">
                              <span
                                className={cn(
                                  "size-1.5 shrink-0 rounded-full",
                                  isPeak
                                    ? "bg-amber-500"
                                    : count > 0
                                      ? meta.dot
                                      : "bg-muted-foreground/30",
                                )}
                              />
                              <span>{bucket.label}</span>
                              <span className="hidden font-sans text-[10px] font-normal text-muted-foreground/70 sm:inline">
                                {getPeriodLabel(bucket.hour)}
                              </span>
                              {isPeak ? (
                                <span className="rounded-full bg-amber-500/14 px-1.5 py-0.5 font-sans text-[9px] leading-none font-bold text-amber-700 sm:text-[9.5px] dark:text-amber-400">
                                  <span className="sm:hidden">峰</span>
                                  <span className="hidden sm:inline">高峰</span>
                                </span>
                              ) : null}
                            </span>
                          </th>
                          {scope === "count" ? (
                            <td className="hidden whitespace-nowrap px-2 py-2 text-center font-mono text-[11px] sm:table-cell">
                              {count > 0 ? (
                                <span className="inline-flex items-center gap-1">
                                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                    {formatCount(bucket.real)}
                                  </span>
                                  <span className="text-muted-foreground/35">/</span>
                                  <span
                                    className={cn(
                                      bucket.brush > 0
                                        ? "font-bold text-rose-500 dark:text-rose-400"
                                        : "text-muted-foreground/45",
                                    )}
                                  >
                                    {formatCount(bucket.brush)}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-muted-foreground/35">—</span>
                              )}
                            </td>
                          ) : null}
                          <td
                            className={cn(
                              "whitespace-nowrap px-1.5 py-2 text-right font-mono text-[11.5px] font-bold sm:px-2 sm:text-xs",
                              isPeak ? "text-amber-700 dark:text-amber-400" : "text-foreground",
                            )}
                          >
                            {formatCount(count)}
                            <span className="ml-0.5 font-sans text-[10px] font-normal text-muted-foreground/70">
                              单
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-1.5 py-2 text-right font-mono text-[11px] text-muted-foreground sm:px-3">
                            <div className="flex items-center justify-end gap-2.5">
                              <span
                                aria-hidden="true"
                                className="hidden h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.055] sm:block dark:bg-white/[0.08]"
                              >
                                <span
                                  className={cn(
                                    "block h-full rounded-full",
                                    isPeak
                                      ? "bg-gradient-to-r from-amber-400 to-amber-500"
                                      : meta.barBarClass,
                                  )}
                                  style={{ width: `${count > 0 ? Math.max(4, ratioPct) : 0}%` }}
                                />
                              </span>
                              <span className="shrink-0 text-right sm:w-11">
                                {sharePct.toFixed(1)}%
                              </span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap py-2 pl-1.5 pr-3 text-right font-mono text-[11px] text-muted-foreground sm:pl-2 sm:pr-3.5">
                            {(count / days).toFixed(1)}
                          </td>
                        </tr>
                      );
                    })}
                    {unlinkedCount > 0 ? (
                      <tr className="bg-amber-500/[0.05] text-amber-800 dark:text-amber-300">
                        <th scope="row" className="whitespace-nowrap py-2 pl-3 pr-1.5 text-[11px] font-semibold sm:pl-3.5 sm:pr-2 sm:text-[11.5px]">
                          未关联下单时间
                        </th>
                        {scope === "count" ? (
                          <td className="hidden whitespace-nowrap px-2 py-2 text-center font-mono text-[11px] sm:table-cell">
                            0 / {formatCount(unlinkedCount)}
                          </td>
                        ) : null}
                        <td className="whitespace-nowrap px-1.5 py-2 text-right font-mono text-[11.5px] font-bold sm:px-2 sm:text-xs">
                          {formatCount(unlinkedCount)}
                          <span className="ml-0.5 font-sans text-[10px] font-normal opacity-80">单</span>
                        </td>
                        <td className="whitespace-nowrap px-1.5 py-2 text-right font-mono text-[11px] sm:px-3">
                          {(total > 0 ? (unlinkedCount / total) * 100 : 0).toFixed(1)}%
                        </td>
                        <td className="whitespace-nowrap py-2 pl-1.5 pr-3 text-right font-mono text-[11px] sm:pl-2 sm:pr-3.5">
                          {(unlinkedCount / days).toFixed(1)}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
