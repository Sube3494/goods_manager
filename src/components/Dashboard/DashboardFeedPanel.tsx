"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ArrowRight, Package, PackageOpen } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale/zh-CN";
import { cn } from "@/lib/utils";
import { RecentInboundItem, Shop } from "@/lib/types";
import { useRouter } from "next/navigation";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { isShopNameMatch } from "@/lib/shopIdentity";

type TabKey = "inbound" | "top";
type TopTimeRange = "7d" | "30d" | "month" | "all";

interface TopOutboundProduct {
  productId: string;
  totalQuantity: number;
  latestOutboundAt?: string;
  shopName?: string;
  product: {
    id: string;
    name: string;
    sku: string;
    image: string | null;
  };
}

interface Props {
  recentInboundItems: RecentInboundItem[];
  isLoading?: boolean;
  selectedShopName?: string;
  shopOptions?: Shop[];
  onShopChange?: (shopName: string) => void;
}

const cardClass =
  "h-full w-full min-w-0 overflow-hidden rounded-[28px] border border-black/8 bg-white/75 shadow-xs backdrop-blur-sm dark:border-white/10 dark:bg-white/4";

function isReturnInboundItem(item: RecentInboundItem) {
  const type = String(item.purchaseOrder?.type || "").trim();
  const note = String(item.purchaseOrder?.note || "");
  return type === "Return" || type === "InternalReturn" || note.includes("出库退回") || note.includes("退货入库");
}

function cleanSku(raw?: string | null): string {
  return String(raw || "").replace(/\(自编\)|（自编）/gi, "").trim();
}

function formatCompactRelativeTime(dateInput?: string | Date | null): string {
  if (!dateInput) return "";
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return "";
  const raw = formatDistanceToNow(date, { addSuffix: true, locale: zhCN });
  if (raw.includes("不到 1 分钟")) return "刚刚";
  return raw.replace(/^大约\s*/, "").trim();
}

function formatInt(value: number): string {
  return Math.round(Number(value || 0)).toLocaleString();
}

function getRankBadgeClass(index: number): string {
  if (index === 0) {
    return "size-6 rounded-full bg-amber-500/18 text-amber-700 ring-1 ring-inset ring-amber-500/32 dark:bg-amber-400/18 dark:text-amber-300 dark:ring-amber-400/32";
  }
  if (index === 1) {
    return "size-6 rounded-full bg-slate-400/18 text-slate-700 ring-1 ring-inset ring-slate-400/30 dark:bg-slate-300/15 dark:text-slate-200 dark:ring-slate-300/26";
  }
  if (index === 2) {
    return "size-6 rounded-full bg-orange-500/16 text-orange-700 ring-1 ring-inset ring-orange-500/28 dark:bg-orange-400/15 dark:text-orange-300 dark:ring-orange-400/26";
  }
  return "w-6 text-muted-foreground/60";
}

function getRankBarClass(index: number): string {
  if (index === 0) return "bg-amber-500/85 dark:bg-amber-400/85";
  if (index === 1) return "bg-slate-500/60 dark:bg-slate-300/65";
  if (index === 2) return "bg-orange-500/70 dark:bg-orange-400/70";
  return "bg-sky-500/45 dark:bg-sky-400/45";
}

export function DashboardFeedPanel({
  recentInboundItems,
  isLoading = false,
  selectedShopName = "",
  shopOptions = [],
  onShopChange,
}: Props) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>("top");
  const [topTimeRange, setTopTimeRange] = useState<TopTimeRange>("7d");
  const [topItems, setTopItems] = useState<TopOutboundProduct[]>([]);
  const [isTopLoading, setIsTopLoading] = useState(true);
  const [topError, setTopError] = useState<string | null>(null);
  const [topReloadNonce, setTopReloadNonce] = useState(0);
  const [feedShopName, setFeedShopName] = useState<string>(selectedShopName || "");

  useEffect(() => {
    setFeedShopName(selectedShopName || "");
  }, [selectedShopName]);

  const filteredInboundItems = useMemo(() => {
    if (!feedShopName) return recentInboundItems;
    return recentInboundItems.filter((item) => {
      const itemShop = item.purchaseOrder?.shopName;
      if (!itemShop) return true;
      return isShopNameMatch(itemShop, feedShopName);
    });
  }, [recentInboundItems, feedShopName]);

  useEffect(() => {
    const controller = new AbortController();

    const fetchTop = async () => {
      setIsTopLoading(true);
      setTopError(null);
      try {
        const query = new URLSearchParams();
        if (feedShopName) query.set("shopName", feedShopName);
        query.set("range", topTimeRange);
        const res = await fetch(`/api/stats/top-outbound?${query.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!controller.signal.aborted) {
          setTopItems(Array.isArray(data) ? data : []);
        }
      } catch (error: unknown) {
        if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
          return;
        }
        console.error("Failed to fetch top outbound:", error);
        setTopError("热销榜加载失败，请重试");
      } finally {
        if (!controller.signal.aborted) {
          setIsTopLoading(false);
        }
      }
    };

    fetchTop();
    return () => {
      controller.abort();
    };
  }, [feedShopName, topTimeRange, topReloadNonce]);

  const topTotalQty = useMemo(
    () => topItems.reduce((sum, item) => sum + Number(item.totalQuantity || 0), 0),
    [topItems],
  );
  const maxTopQty = useMemo(
    () => topItems.reduce((max, item) => Math.max(max, Number(item.totalQuantity || 0)), 0),
    [topItems],
  );
  const inboundTotalQty = useMemo(
    () => filteredInboundItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    [filteredInboundItems],
  );

  const summaryText =
    activeTab === "top"
      ? topItems.length > 0
        ? `Top ${topItems.length} · 共 ${formatInt(topTotalQty)} 件`
        : ""
      : filteredInboundItems.length > 0
        ? `近 ${filteredInboundItems.length} 条 · 共 ${formatInt(inboundTotalQty)} 件`
        : "";

  const hasShopSelect = Boolean(shopOptions && shopOptions.length > 0);
  const shopSelectOptions = useMemo(
    () => [
      { value: "", label: "全部店铺" },
      ...shopOptions.map((shop) => ({ value: shop.name, label: shop.name })),
    ],
    [shopOptions],
  );

  const renderSkeletonRows = (count: number) => {
    const leftCount = Math.ceil(count / 2);
    const renderCol = (items: number[]) => (
      <div className="divide-y divide-black/[0.045] dark:divide-white/[0.055]">
        {items.map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-3 animate-pulse sm:px-5">
            <div className="size-6 shrink-0 rounded-full bg-black/[0.045] dark:bg-white/[0.06]" />
            <div className="size-10 shrink-0 rounded-xl bg-black/[0.045] dark:bg-white/[0.06] sm:size-11" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-3.5 w-3/4 rounded-full bg-black/[0.045] dark:bg-white/[0.06]" />
              <div className="h-2.5 w-1/3 rounded-full bg-black/[0.035] dark:bg-white/[0.045]" />
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <div className="h-4 w-10 rounded-full bg-black/[0.045] dark:bg-white/[0.06]" />
              <div className="h-2.5 w-12 rounded-full bg-black/[0.035] dark:bg-white/[0.045]" />
            </div>
          </div>
        ))}
      </div>
    );
    const ids = Array.from({ length: count }, (_, idx) => idx);
    return (
      <div className="grid grid-cols-1 divide-y divide-black/[0.045] dark:divide-white/[0.055] xl:grid-cols-2 xl:divide-x xl:divide-y-0">
        {renderCol(ids.slice(0, leftCount))}
        {renderCol(ids.slice(leftCount))}
      </div>
    );
  };

  const renderTopRow = (item: TopOutboundProduct, index: number) => {
    const sku = cleanSku(item.product.sku);
    const relTime = formatCompactRelativeTime(item.latestOutboundAt);
    const qty = Number(item.totalQuantity || 0);
    const ratioPct = maxTopQty > 0 ? Math.max(6, Math.min(100, (qty / maxTopQty) * 100)) : 0;

    return (
      <div
        key={`${item.productId}-${item.shopName || ""}-${item.latestOutboundAt || "unknown"}-${index}`}
        className="group flex min-w-0 items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-black/[0.024] dark:hover:bg-white/[0.028] sm:px-5"
      >
        {/* 排名徽章：Top 3 低饱和金/银/铜，4+ 极净无框等宽数字 */}
        <span
          className={cn(
            "inline-flex shrink-0 items-center justify-center font-mono text-[11px] font-black tabular-nums",
            getRankBadgeClass(index),
          )}
        >
          {index + 1}
        </span>

        {/* 商品缩略图 */}
        <div className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04] sm:size-11">
          {item.product.image ? (
            <Image src={item.product.image} alt={item.product.name} fill className="object-cover" sizes="44px" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground/25">
              <PackageOpen className="size-4" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* 主信息 + 极细相对热度条 */}
        <div className="min-w-0 flex-1">
          <p
            title={item.product.name}
            className="truncate text-[13px] leading-snug font-semibold tracking-tight text-foreground"
          >
            {item.product.name}
          </p>
          {item.shopName || sku ? (
            <div className="mt-1 flex items-center gap-1.5 overflow-hidden text-[10px] leading-tight text-muted-foreground">
              {item.shopName ? (
                <span className="max-w-[116px] shrink-0 truncate rounded-md bg-black/[0.045] px-1.5 py-px font-medium text-muted-foreground dark:bg-white/[0.065]">
                  {item.shopName}
                </span>
              ) : null}
              {sku ? (
                <span className="min-w-0 truncate font-mono text-muted-foreground/75 tabular-nums">
                  {sku}
                </span>
              ) : null}
            </div>
          ) : null}
          <div
            aria-hidden="true"
            className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.048] dark:bg-white/[0.065]"
          >
            <div
              className={cn("h-full rounded-full", getRankBarClass(index))}
              style={{ width: `${ratioPct}%` }}
            />
          </div>
        </div>

        {/* 右侧黄金位：销量主值 + 精简相对时间 */}
        <div className="shrink-0 pl-2 text-right">
          <div className="flex items-baseline justify-end gap-0.5 font-mono leading-none tabular-nums">
            <span
              className={cn(
                "text-[15px] font-black tracking-tight sm:text-base",
                index === 0 ? "text-amber-600 dark:text-amber-300" : "text-foreground",
              )}
            >
              {formatInt(qty)}
            </span>
            <span className="font-sans text-[10px] font-medium text-muted-foreground/70">件</span>
          </div>
          {relTime ? (
            <p className="mt-1.5 whitespace-nowrap font-mono text-[10px] leading-none text-muted-foreground/65 tabular-nums">
              {relTime}
            </p>
          ) : null}
        </div>
      </div>
    );
  };

  const renderTopOutbound = () => {
    if (isTopLoading && !topItems.length && !topError) {
      return renderSkeletonRows(6);
    }

    if (topError && !topItems.length) {
      return (
        <div className="flex flex-wrap items-center justify-center gap-2.5 px-4 py-12 text-xs text-rose-600 dark:text-rose-400">
          <span>{topError}</span>
          <button
            type="button"
            onClick={() => setTopReloadNonce((n) => n + 1)}
            className="cursor-pointer rounded-full border border-rose-500/30 bg-white/80 px-3 py-1 font-bold text-rose-600 transition-colors hover:bg-rose-500/10 dark:bg-white/5 dark:text-rose-300"
          >
            重新加载
          </button>
        </div>
      );
    }

    if (!topItems.length) {
      return (
        <div className="flex min-h-[240px] flex-col items-center justify-center px-5 py-10 text-center">
          <div className="mb-2.5 flex size-10 items-center justify-center rounded-2xl border border-black/6 bg-black/[0.03] text-muted-foreground/55 dark:border-white/8 dark:bg-white/[0.04]">
            <PackageOpen className="size-5" aria-hidden="true" />
          </div>
          <p className="text-xs font-bold text-foreground/80">暂无热销商品</p>
          <p className="mt-1 text-[11px] text-muted-foreground/75">
            切换店铺或时间范围后将自动更新榜单
          </p>
        </div>
      );
    }

    const useTwoCols = topItems.length > 3;
    const splitIndex = Math.ceil(topItems.length / 2);
    const leftItems = useTwoCols ? topItems.slice(0, splitIndex) : topItems;
    const rightItems = useTwoCols ? topItems.slice(splitIndex) : [];

    return (
      <div
        className={cn(
          "transition-opacity duration-150",
          isTopLoading && "pointer-events-none opacity-55",
          useTwoCols
            ? "grid grid-cols-1 divide-y divide-black/[0.045] dark:divide-white/[0.055] xl:grid-cols-2 xl:divide-x xl:divide-y-0"
            : "divide-y divide-black/[0.045] dark:divide-white/[0.055]",
        )}
      >
        {useTwoCols ? (
          <>
            <div className="min-w-0 divide-y divide-black/[0.045] dark:divide-white/[0.055]">
              {leftItems.map((item, idx) => renderTopRow(item, idx))}
            </div>
            <div className="min-w-0 divide-y divide-black/[0.045] dark:divide-white/[0.055]">
              {rightItems.map((item, idx) => renderTopRow(item, splitIndex + idx))}
            </div>
          </>
        ) : (
          leftItems.map((item, idx) => renderTopRow(item, idx))
        )}
      </div>
    );
  };

  const renderInboundRow = (item: RecentInboundItem) => {
    const productName = item.product?.name || "未知商品";
    const sku = cleanSku(item.product?.sku);
    const productImage = item.product?.image;
    const isReturnInbound = isReturnInboundItem(item);
    const relTime = formatCompactRelativeTime(item.purchaseOrder?.date);
    const shopName = item.purchaseOrder?.shopName;

    return (
      <div
        key={item.id}
        className="flex min-w-0 items-center gap-3 px-4 py-3 transition-colors duration-100 hover:bg-black/[0.024] dark:hover:bg-white/[0.028] sm:px-5"
      >
        {/* 商品缩略图 */}
        <div className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04] sm:size-11">
          {productImage ? (
            <Image src={productImage} alt={productName} fill className="object-cover" sizes="44px" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground/25">
              <Package className="size-4" aria-hidden="true" />
            </div>
          )}
        </div>

        {/* 主信息：商品名 + 仅在退货时点出的微标签 + 店铺 + SKU */}
        <div className="min-w-0 flex-1">
          <p
            title={productName}
            className="truncate text-[13px] leading-snug font-semibold tracking-tight text-foreground"
          >
            {productName}
          </p>
          {isReturnInbound || shopName || sku ? (
            <div className="mt-1 flex items-center gap-1.5 overflow-hidden text-[10px] leading-tight text-muted-foreground">
              {isReturnInbound ? (
                <span className="shrink-0 rounded-md bg-amber-500/12 px-1.5 py-px font-semibold text-amber-700 dark:bg-amber-400/14 dark:text-amber-300">
                  退货入库
                </span>
              ) : null}
              {shopName ? (
                <span className="max-w-[116px] shrink-0 truncate rounded-md bg-black/[0.045] px-1.5 py-px font-medium text-muted-foreground dark:bg-white/[0.065]">
                  {shopName}
                </span>
              ) : null}
              {sku ? (
                <span className="min-w-0 truncate font-mono text-muted-foreground/75 tabular-nums">
                  {sku}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* 右侧黄金位：入库数量 + 精简相对时间 */}
        <div className="shrink-0 pl-2 text-right">
          <div className="flex items-baseline justify-end gap-0.5 font-mono leading-none tabular-nums">
            <span
              className={cn(
                "text-[15px] font-black tracking-tight sm:text-base",
                isReturnInbound
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400",
              )}
            >
              +{formatInt(item.quantity)}
            </span>
            <span className="font-sans text-[10px] font-medium text-muted-foreground/70">件</span>
          </div>
          {relTime ? (
            <p className="mt-1.5 whitespace-nowrap font-mono text-[10px] leading-none text-muted-foreground/65 tabular-nums">
              {relTime}
            </p>
          ) : null}
        </div>
      </div>
    );
  };

  const renderInbound = () => {
    if (isLoading) {
      return renderSkeletonRows(6);
    }

    if (!filteredInboundItems.length) {
      return (
        <div className="flex min-h-[240px] flex-col items-center justify-center px-5 py-10 text-center">
          <div className="mb-2.5 flex size-10 items-center justify-center rounded-2xl border border-black/6 bg-black/[0.03] text-muted-foreground/55 dark:border-white/8 dark:bg-white/[0.04]">
            <Package className="size-5" aria-hidden="true" />
          </div>
          <p className="text-xs font-bold text-foreground/80">暂无入库记录</p>
          <p className="mt-1 text-[11px] text-muted-foreground/75">
            新入库或退货入库的商品会在此处按时间展示
          </p>
        </div>
      );
    }

    const useTwoCols = filteredInboundItems.length > 3;
    const splitIndex = Math.ceil(filteredInboundItems.length / 2);
    const leftItems = useTwoCols ? filteredInboundItems.slice(0, splitIndex) : filteredInboundItems;
    const rightItems = useTwoCols ? filteredInboundItems.slice(splitIndex) : [];

    return (
      <div
        className={cn(
          useTwoCols
            ? "grid grid-cols-1 divide-y divide-black/[0.045] dark:divide-white/[0.055] xl:grid-cols-2 xl:divide-x xl:divide-y-0"
            : "divide-y divide-black/[0.045] dark:divide-white/[0.055]",
        )}
      >
        {useTwoCols ? (
          <>
            <div className="min-w-0 divide-y divide-black/[0.045] dark:divide-white/[0.055]">
              {leftItems.map((item) => renderInboundRow(item))}
            </div>
            <div className="min-w-0 divide-y divide-black/[0.045] dark:divide-white/[0.055]">
              {rightItems.map((item) => renderInboundRow(item))}
            </div>
          </>
        ) : (
          leftItems.map((item) => renderInboundRow(item))
        )}
      </div>
    );
  };

  return (
    <section className={cardClass}>
      {/* 顶栏：移动端分两行（Tab+合计 / 等宽双筛选），sm+ 单行两端对齐 */}
      <div className="flex flex-col gap-2.5 border-b border-black/6 px-4 py-3 dark:border-white/8 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5 sm:py-3.5">
        <div className="flex min-w-0 items-center justify-between gap-3 sm:justify-start">
          <div
            role="tablist"
            aria-label="商品动态切换"
            className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-black/8 bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/[0.04]"
          >
            {(
              [
                { key: "top", label: "热销榜", dot: "bg-amber-500" },
                { key: "inbound", label: "最近入库", dot: "bg-emerald-500" },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.key)}
                  className={cn(
                    "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-bold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    active
                      ? "bg-white text-foreground shadow-2xs ring-1 ring-black/6 dark:bg-white/12 dark:ring-white/12"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn("size-1.5 shrink-0 rounded-full", tab.dot, !active && "opacity-35")}
                  />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {summaryText ? (
            <span className="truncate font-mono text-[11px] text-muted-foreground/75 tabular-nums">
              {summaryText}
            </span>
          ) : null}
        </div>

        <div
          className={cn(
            hasShopSelect
              ? "grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-center"
              : "flex w-full items-center justify-end sm:w-auto",
          )}
        >
          {hasShopSelect ? (
            <CustomSelect
              value={feedShopName}
              onChange={(val) => {
                setFeedShopName(val);
                if (onShopChange) onShopChange(val);
              }}
              options={shopSelectOptions}
              className="h-8.5 min-w-0 sm:h-9 sm:min-w-29 sm:max-w-44"
              triggerClassName="h-full rounded-full border border-black/8 bg-white px-3 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3 sm:px-3.5"
            />
          ) : null}

          {activeTab === "top" ? (
            <CustomSelect
              value={topTimeRange}
              onChange={(val) => setTopTimeRange(val as TopTimeRange)}
              options={[
                { value: "7d", label: "近 7 天" },
                { value: "30d", label: "近 30 天" },
                { value: "month", label: "本月" },
                { value: "all", label: "全部时间" },
              ]}
              className={cn("h-8.5 sm:h-9 sm:min-w-28", hasShopSelect ? "min-w-0" : "min-w-28")}
              triggerClassName="h-full rounded-full border border-black/8 bg-white px-3 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/3 sm:px-3.5"
            />
          ) : (
            <button
              type="button"
              onClick={() => router.push("/inbound")}
              className="group inline-flex h-8.5 cursor-pointer items-center justify-center gap-1 rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold text-muted-foreground transition-colors hover:border-black/16 hover:text-foreground dark:border-white/10 dark:bg-white/3 dark:hover:border-white/18 sm:h-9"
            >
              <span>入库历史</span>
              <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="max-h-[560px] overflow-y-auto custom-scrollbar">
        {activeTab === "inbound" ? renderInbound() : renderTopOutbound()}
      </div>
    </section>
  );
}
