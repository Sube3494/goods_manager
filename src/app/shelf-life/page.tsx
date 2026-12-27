"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import {
  Clock,
  Search,
  AlertCircle,
  X,
  Edit3,
  RefreshCw,
  Package,
  Store,
  Loader2,
  Minus,
  Plus,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { EmptyState } from "@/components/ui/EmptyState";
import { useUser } from "@/hooks/useUser";
import { useDebounce } from "@/hooks/useDebounce";
import { hasPermission, SessionUser } from "@/lib/permissions";

interface BatchItem {
  id: string;
  productId: string | null;
  shopProductId: string;
  batchNo: string;
  productionDate: string | null;
  expirationDate: string;
  quantity: number;
  remainingStock: number;
  purchaseOrderId: string | null;
  productName: string;
  productImage: string | null;
  sku: string | null;
  shopName: string;
  shelfLifeDays: number | null;
  remainingDays: number;
  status: "expired" | "critical" | "warning" | "safe";
  remark: string;
}

interface StatsSummary {
  expired: { count: number; value: number };
  critical: { count: number; value: number };
  warning: { count: number; value: number };
  safe: { count: number; value: number };
}

type StatusFilter = "all" | "expired" | "critical" | "warning" | "safe";

const formatMoney = (value?: number | null) =>
  `¥${Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatInt = (value?: number | null) => Math.round(Number(value || 0)).toLocaleString("zh-CN");

export default function ShelfLifeDashboard() {
  const { showToast } = useToast();
  const { user } = useUser();
  const sessionUser = user as SessionUser | null;
  const canManage = hasPermission(sessionUser, "shelf_life:manage");

  useEffect(() => {
    document.title = "保质期与临期库存管理 | 智能批次追溯管理系统";
  }, []);

  const [stats, setStats] = useState<{ summary: StatsSummary } | null>(null);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [isLoadingStats, setIsLoadingStats] = useState(true);
  const [isLoadingBatches, setIsLoadingBatches] = useState(true);

  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 250);
  const [selectedStatus, setSelectedStatus] = useState<StatusFilter>("all");
  const [selectedShop, setSelectedShop] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalBatches, setTotalBatches] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [shops, setShops] = useState<{ id: string; name: string }[]>([]);

  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [activeAdjustBatch, setActiveAdjustBatch] = useState<BatchItem | null>(null);
  const [adjustStock, setAdjustStock] = useState<number | "">("");
  const [adjustRemark, setAdjustRemark] = useState("");
  const [isAdjustingBatch, setIsAdjustingBatch] = useState(false);

  const fetchStats = useCallback(async () => {
    try {
      setIsLoadingStats(true);
      const res = await fetch("/api/shelf-life/stats");
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.error("Failed to fetch shelf life stats:", err);
    } finally {
      setIsLoadingStats(false);
    }
  }, []);

  const fetchBatches = useCallback(
    async (page = 1) => {
      try {
        setIsLoadingBatches(true);
        const queryParams = new URLSearchParams({
          page: page.toString(),
          pageSize: "15",
          status: selectedStatus,
          shopId: selectedShop,
          search: debouncedSearch,
        });

        const res = await fetch(`/api/shelf-life/batches?${queryParams.toString()}`);
        if (res.ok) {
          const data = await res.json();
          if (page === 1) {
            setBatches(data.items);
          } else {
            setBatches((prev) => [...prev, ...data.items]);
          }
          setTotalBatches(data.total);
          setCurrentPage(page);
          setHasMore(data.hasMore);
        }
      } catch (err) {
        console.error("Failed to fetch product batches:", err);
      } finally {
        setIsLoadingBatches(false);
      }
    },
    [selectedStatus, selectedShop, debouncedSearch]
  );

  const fetchShops = useCallback(async () => {
    try {
      const res = await fetch("/api/shops?source=shipping-addresses");
      if (res.ok) {
        const data = await res.json();
        const shopList = Array.isArray(data?.shops) ? data.shops : [];
        setShops(shopList);
        if (shopList.length === 1) {
          setSelectedShop(shopList[0].id);
        }
      }
    } catch (err) {
      console.error("Failed to fetch shops:", err);
    }
  }, []);

  useEffect(() => {
    void fetchStats();
    void fetchShops();
  }, [fetchStats, fetchShops]);

  useEffect(() => {
    void fetchBatches(1);
  }, [selectedStatus, selectedShop, debouncedSearch, fetchBatches]);

  useEffect(() => {
    if (!isAdjustModalOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isAdjustingBatch) {
        setIsAdjustModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isAdjustModalOpen, isAdjustingBatch]);

  const handleRefreshAll = async () => {
    await Promise.all([fetchStats(), fetchBatches(1)]);
    showToast("保质期台账已刷新", "success");
  };

  const handleOpenAdjustModal = (batch: BatchItem) => {
    setActiveAdjustBatch(batch);
    setAdjustStock(batch.remainingStock);
    setAdjustRemark(batch.remark);
    setIsAdjustModalOpen(true);
  };

  const handleAdjustBatch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeAdjustBatch || adjustStock === "") {
      showToast("请输入合法的剩余库存数量", "warning");
      return;
    }
    setIsAdjustingBatch(true);
    try {
      const res = await fetch("/api/shelf-life/batches", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeAdjustBatch.id,
          remainingStock: Number(adjustStock),
          remark: adjustRemark,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data?.error || "调整批次失败", "error");
        return;
      }
      showToast(Number(adjustStock) === 0 ? "该批次库存已成功核销报废！" : "批次库存调整成功！", "success");
      setIsAdjustModalOpen(false);
      void fetchStats();
      void fetchBatches(1);
    } catch (err) {
      console.error("Failed to adjust batch:", err);
      showToast("请求失败，请稍后重试", "error");
    } finally {
      setIsAdjustingBatch(false);
    }
  };

  const summary = stats?.summary;
  const totalSummaryCount = useMemo(() => {
    if (!summary) return 0;
    return (
      (summary.expired.count || 0) +
      (summary.critical.count || 0) +
      (summary.warning.count || 0) +
      (summary.safe.count || 0)
    );
  }, [summary]);

  const totalInventoryValue = useMemo(() => {
    if (!summary) return 0;
    return (
      (summary.expired.value || 0) +
      (summary.critical.value || 0) +
      (summary.warning.value || 0) +
      (summary.safe.value || 0)
    );
  }, [summary]);

  const safeRate = totalSummaryCount > 0 ? Math.round(((summary?.safe.count || 0) / totalSummaryCount) * 100) : 100;
  const urgentCount = (summary?.expired.count || 0) + (summary?.critical.count || 0);

  const statusTabs: Array<{ key: StatusFilter; label: string; count: number; accentClass?: string }> = [
    { key: "all", label: "全部", count: totalSummaryCount },
    { key: "expired", label: "已过期", count: summary?.expired.count || 0, accentClass: "text-rose-600 dark:text-rose-400" },
    { key: "critical", label: "严重临期", count: summary?.critical.count || 0, accentClass: "text-orange-600 dark:text-orange-400" },
    { key: "warning", label: "临期提醒", count: summary?.warning.count || 0, accentClass: "text-amber-600 dark:text-amber-400" },
    { key: "safe", label: "安全在库", count: summary?.safe.count || 0, accentClass: "text-emerald-600 dark:text-emerald-400" },
  ];

  const heroItems: Array<{
    key: Exclude<StatusFilter, "all">;
    label: string;
    valueLabel: string;
    count: number;
    value: number;
    dotClass: string;
    numClass: string;
    activeRing: string;
  }> = [
    {
      key: "expired",
      label: "已过期",
      valueLabel: "损失估值",
      count: summary?.expired.count || 0,
      value: summary?.expired.value || 0,
      dotClass: "bg-rose-500",
      numClass: "text-rose-600 dark:text-rose-400",
      activeRing: "bg-rose-500/[0.07]",
    },
    {
      key: "critical",
      label: "严重临期",
      valueLabel: "过期风险",
      count: summary?.critical.count || 0,
      value: summary?.critical.value || 0,
      dotClass: "bg-orange-500",
      numClass: "text-orange-600 dark:text-orange-400",
      activeRing: "bg-orange-500/[0.07]",
    },
    {
      key: "warning",
      label: "临期提醒",
      valueLabel: "预警成本",
      count: summary?.warning.count || 0,
      value: summary?.warning.value || 0,
      dotClass: "bg-amber-500",
      numClass: "text-amber-600 dark:text-amber-400",
      activeRing: "bg-amber-500/[0.07]",
    },
    {
      key: "safe",
      label: "安全在库",
      valueLabel: "安全货值",
      count: summary?.safe.count || 0,
      value: summary?.safe.value || 0,
      dotClass: "bg-emerald-500",
      numClass: "text-emerald-600 dark:text-emerald-400",
      activeRing: "bg-emerald-500/[0.07]",
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6 pb-12">
      {/* 1. 统一无图标大标题 + 刷新操作 */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[30px] font-black tracking-tight text-foreground truncate">
            保质期与临期库存
          </h1>
          <p className="mt-1 hidden sm:block text-xs text-muted-foreground">
            集中监控商品在库批次效期、临期风险预警与快速核销调整
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefreshAll()}
          disabled={isLoadingStats || isLoadingBatches}
          className="inline-flex h-9 sm:h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-55 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
          title="刷新数据"
        >
          <RefreshCw
            size={14}
            className={isLoadingStats || isLoadingBatches ? "animate-spin text-sky-500" : "text-muted-foreground"}
          />
          <span className="hidden sm:inline">刷新台账</span>
        </button>
      </div>

      {/* 2. 旗舰「保质期概况」Hero 概览卡（点击右侧四档可直接联动筛选） */}
      <section className="rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#111622] sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
            <span className="font-black text-foreground">效期概况</span>
            <span className="text-muted-foreground/50">·</span>
            <span className="font-mono tabular-nums">安全占比 {isLoadingStats ? "—" : `${safeRate}%`}</span>
          </div>

          {!isLoadingStats && (
            urgentCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                <span className="font-mono tabular-nums">{urgentCount}</span> 批需优先处理
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                暂无高危临期批次
              </span>
            )
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[260px_minmax(0,1fr)] xl:items-stretch">
          {/* 左侧主锚点：在库监控批次 & 总货值 */}
          <div className="flex flex-col justify-between rounded-[20px] border border-black/[0.06] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
                <span>监控在库批次</span>
                <span className="font-mono text-[11px] tabular-nums text-emerald-600 dark:text-emerald-400">
                  安全 {isLoadingStats ? "—" : formatInt(summary?.safe.count)} 批
                </span>
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="font-mono text-3xl font-black tracking-tight tabular-nums text-foreground sm:text-4xl leading-none">
                  {isLoadingStats ? "—" : formatInt(totalSummaryCount)}
                </span>
                <span className="text-xs font-bold text-muted-foreground">批次</span>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-muted-foreground">在库总货值</span>
                <span className="font-mono font-bold tabular-nums text-foreground">
                  {isLoadingStats ? "—" : formatMoney(totalInventoryValue)}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, Math.max(totalSummaryCount > 0 ? 4 : 0, safeRate))}%` }}
                />
              </div>
            </div>
          </div>

          {/* 右侧 4 档可交互效期指标 */}
          <div className="grid grid-cols-2 overflow-hidden rounded-[20px] border border-black/[0.06] bg-black/[0.015] lg:grid-cols-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
            {heroItems.map((item, idx) => {
              const isSelected = selectedStatus === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelectedStatus((prev) => (prev === item.key ? "all" : item.key))}
                  className={cn(
                    "flex cursor-pointer flex-col justify-between p-3.5 text-left transition-colors sm:p-4",
                    idx < 2 && "border-b border-black/[0.06] lg:border-b-0 dark:border-white/[0.07]",
                    idx % 2 === 0 && "border-r border-black/[0.06] dark:border-white/[0.07]",
                    idx < 3 && "lg:border-r lg:border-black/[0.06] dark:lg:border-white/[0.07]",
                    isSelected
                      ? item.activeRing
                      : "hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                  )}
                  title={`点击按「${item.label}」筛选台账`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-muted-foreground">{item.label}</span>
                    <span className={cn("h-2 w-2 rounded-full shrink-0", item.dotClass)} />
                  </div>
                  <div className="my-2.5 flex items-baseline gap-1">
                    <span className={cn("font-mono text-2xl font-black tracking-tight tabular-nums sm:text-[28px] leading-none", item.numClass)}>
                      {isLoadingStats ? "—" : formatInt(item.count)}
                    </span>
                    <span className="text-[11px] font-medium text-muted-foreground">批</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 border-t border-black/[0.05] pt-2 text-[11px] dark:border-white/[0.06]">
                    <span className="text-muted-foreground">{item.valueLabel}</span>
                    <span className={cn("font-mono font-bold tabular-nums", item.numClass)}>
                      {isLoadingStats ? "—" : formatMoney(item.value)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. 扁平搜索与多维筛选栏（不套外层大卡片，无多余重置按钮） */}
      <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center">
        {/* 搜索框 */}
        <div className="relative min-w-0 flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            placeholder="搜索商品名、SKU 店内码、简拼..."
            aria-label="搜索保质期批次"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9.5 sm:h-10 w-full rounded-full border border-black/10 bg-white pl-9.5 pr-9 text-xs sm:text-[13px] font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-foreground/30 dark:border-white/10 dark:bg-[#111622] dark:focus:border-white/25"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="清空搜索"
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* 状态分段胶囊 + 店铺选择 */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center xl:shrink-0">
          <div className="inline-flex h-9.5 sm:h-10 max-w-full items-center gap-0.5 overflow-x-auto no-scrollbar rounded-full border border-black/8 bg-black/[0.03] p-[3px] dark:border-white/10 dark:bg-white/[0.04]">
            {statusTabs.map((tab) => {
              const active = selectedStatus === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSelectedStatus(tab.key)}
                  className={cn(
                    "inline-flex h-full shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold leading-none transition-colors",
                    active
                      ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] font-bold leading-none tabular-nums",
                      active
                        ? "bg-background/16 text-background dark:bg-black/10 dark:text-black/80"
                        : cn("bg-black/[0.05] dark:bg-white/[0.07]", tab.accentClass || "text-muted-foreground")
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative h-9.5 sm:h-10 w-full sm:w-40 shrink-0">
            <Store
              size={13}
              className="pointer-events-none absolute left-3.5 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
            />
            <CustomSelect
              value={selectedShop}
              onChange={(val) => setSelectedShop(val)}
              options={
                shops.length === 1
                  ? shops.map((s) => ({ value: s.id, label: s.name }))
                  : [{ value: "all", label: "所有店铺" }, ...shops.map((s) => ({ value: s.id, label: s.name }))]
              }
              className="h-full w-full"
              triggerClassName={cn(
                "h-full rounded-full border pl-8.5 pr-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedShop !== "all"
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>
        </div>
      </div>

      {/* 4. 保质期库存批次台账 */}
      <section className="overflow-hidden rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white shadow-xs dark:border-white/10 dark:bg-[#111622]">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-2">
            <h2 className="text-sm sm:text-base font-black text-foreground">库存批次台账</h2>
            <span className="rounded-full bg-black/[0.05] px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.08]">
              {formatInt(totalBatches)} 条
            </span>
          </div>
          {isLoadingBatches && batches.length > 0 && (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 size={13} className="animate-spin text-sky-500" />
              同步中...
            </span>
          )}
        </div>

        {isLoadingBatches && batches.length === 0 ? (
          <div className="space-y-2.5 p-4 sm:p-6">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-16 rounded-2xl border border-black/[0.06] bg-black/[0.02] dark:border-white/[0.06] dark:bg-white/[0.03]"
              />
            ))}
          </div>
        ) : batches.length === 0 ? (
          <EmptyState
            icon={<Clock size={32} className="text-muted-foreground/40" />}
            title="没有匹配的库存批次档案"
            description="在当前筛选条件与搜索关键字下，未能检索到对应的保质期在库库存数据。"
            className="py-16"
          />
        ) : (
          <>
            {/* 桌面端高质感细线表格 */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-black/[0.06] bg-black/[0.015] text-[11px] font-bold text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.02]">
                    <th className="w-16 min-w-16 whitespace-nowrap px-4 py-3 text-center">序号</th>
                    <th className="px-4 py-3">商品信息</th>
                    <th className="px-4 py-3 text-center">所属店铺</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">生产日期</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">保质期状态</th>
                    <th className="px-4 py-3 text-center whitespace-nowrap">在库剩余</th>
                    {canManage && <th className="w-28 px-4 py-3 text-right whitespace-nowrap">操作</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {batches.map((batch, index) => {
                    const isExpired = batch.status === "expired";
                    const isCritical = batch.status === "critical";
                    const isWarning = batch.status === "warning";
                    const stockRatio = batch.quantity > 0 ? Math.min(100, (batch.remainingStock / batch.quantity) * 100) : 0;

                    return (
                      <tr
                        key={batch.id}
                        className={cn(
                          "transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]",
                          isExpired && "bg-rose-500/[0.03]",
                          isCritical && "bg-orange-500/[0.025]"
                        )}
                      >
                        <td className="px-4 py-3 text-center font-mono text-xs font-bold tabular-nums text-muted-foreground">
                          {index + 1}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                              {batch.productImage ? (
                                <Image
                                  src={batch.productImage}
                                  alt={batch.productName}
                                  fill
                                  unoptimized
                                  className="object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
                                  <Package size={16} />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-xs sm:text-[13px] font-bold text-foreground max-w-[220px] lg:max-w-[300px]" title={batch.productName}>
                                {batch.productName}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                {batch.sku && <span className="font-mono">{batch.sku}</span>}
                                {batch.remark && (
                                  <span className="truncate max-w-[160px] text-muted-foreground/80" title={batch.remark}>
                                    · {batch.remark}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                            <Store size={11} className="shrink-0" />
                            <span>{batch.shopName}</span>
                          </span>
                        </td>

                        <td className="px-4 py-3 text-center whitespace-nowrap font-mono text-xs tabular-nums text-foreground/85">
                          {batch.productionDate || "—"}
                        </td>

                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                                isExpired && "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400",
                                isCritical && "border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400",
                                isWarning && "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                                batch.status === "safe" && "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              )}
                            >
                              <span
                                className={cn(
                                  "h-1.5 w-1.5 rounded-full",
                                  isExpired && "bg-rose-500",
                                  isCritical && "bg-orange-500",
                                  isWarning && "bg-amber-500",
                                  batch.status === "safe" && "bg-emerald-500"
                                )}
                              />
                              <span className="font-mono tabular-nums">
                                {isExpired ? `已过期 ${Math.abs(batch.remainingDays)} 天` : `剩余 ${batch.remainingDays} 天`}
                              </span>
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                              到期 {batch.expirationDate}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <div className="flex flex-col items-center gap-1.5">
                            <div className="font-mono text-xs tabular-nums">
                              <strong className="font-black text-foreground">{formatInt(batch.remainingStock)}</strong>
                              <span className="text-muted-foreground"> / {formatInt(batch.quantity)} 件</span>
                            </div>
                            <div className="h-1 w-20 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                              <div
                                className={cn(
                                  "h-full rounded-full",
                                  isExpired && "bg-rose-500",
                                  isCritical && "bg-orange-500",
                                  isWarning && "bg-amber-500",
                                  batch.status === "safe" && "bg-emerald-500"
                                )}
                                style={{ width: `${stockRatio}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        {canManage && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleOpenAdjustModal(batch)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                              title="报废核销或更正库存"
                            >
                              <Edit3 size={12} />
                              <span>调整/核销</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* 移动端紧凑卡片列表 */}
            <div className="divide-y divide-black/[0.06] md:hidden dark:divide-white/[0.06]">
              {batches.map((batch, index) => {
                const isExpired = batch.status === "expired";
                const isCritical = batch.status === "critical";
                const isWarning = batch.status === "warning";
                const stockRatio = batch.quantity > 0 ? Math.min(100, (batch.remainingStock / batch.quantity) * 100) : 0;

                return (
                  <div
                    key={batch.id}
                    className={cn(
                      "flex flex-col gap-3 p-4",
                      isExpired && "bg-rose-500/[0.03]",
                      isCritical && "bg-orange-500/[0.025]"
                    )}
                  >
                    {/* 顶行：图片 + 商品名 + 状态胶囊 */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                          {batch.productImage ? (
                            <Image
                              src={batch.productImage}
                              alt={batch.productName}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
                              <Package size={16} />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="shrink-0 rounded-full bg-black/[0.06] px-1.5 py-0.2 font-mono text-[10px] font-bold text-muted-foreground dark:bg-white/[0.08]">
                              {index + 1}
                            </span>
                            <span className="truncate text-xs font-bold text-foreground">{batch.productName}</span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.2 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                              <Store size={10} />
                              {batch.shopName}
                            </span>
                          </div>
                        </div>
                      </div>

                      <span
                        className={cn(
                          "shrink-0 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums",
                          isExpired && "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400",
                          isCritical && "border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400",
                          isWarning && "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                          batch.status === "safe" && "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        )}
                      >
                        {isExpired ? `过期 ${Math.abs(batch.remainingDays)} 天` : `剩 ${batch.remainingDays} 天`}
                      </span>
                    </div>

                    {/* 中段：日期与在库进度 */}
                    <div className="rounded-2xl border border-black/[0.06] bg-black/[0.015] p-3 space-y-2 dark:border-white/[0.07] dark:bg-white/[0.025]">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-muted-foreground">
                        <span>生产: {batch.productionDate || "—"}</span>
                        <span>到期: {batch.expirationDate}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">在库剩余</span>
                        <span className="font-mono font-bold tabular-nums text-foreground">
                          {formatInt(batch.remainingStock)} / {formatInt(batch.quantity)} 件
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            isExpired && "bg-rose-500",
                            isCritical && "bg-orange-500",
                            isWarning && "bg-amber-500",
                            batch.status === "safe" && "bg-emerald-500"
                          )}
                          style={{ width: `${stockRatio}%` }}
                        />
                      </div>
                    </div>

                    {/* 底部：备注与调整操作 */}
                    {canManage && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] text-muted-foreground">
                          {batch.remark ? `备注: ${batch.remark}` : ""}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOpenAdjustModal(batch)}
                          className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                        >
                          <Edit3 size={12} />
                          <span>调整/核销</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {hasMore && (
              <div className="border-t border-black/[0.06] p-4 dark:border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => void fetchBatches(currentPage + 1)}
                  disabled={isLoadingBatches}
                  className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-black/10 bg-black/[0.02] text-xs font-bold text-foreground transition-colors hover:bg-black/[0.05] disabled:opacity-50 dark:border-white/12 dark:bg-white/[0.03] dark:hover:bg-white/[0.06]"
                >
                  {isLoadingBatches ? (
                    <>
                      <Loader2 size={14} className="animate-spin text-sky-500" />
                      <span>加载中...</span>
                    </>
                  ) : (
                    <span>加载更多台账记录</span>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* 5. 批次库存调整与核销弹窗（Portal + 极净实底 + Esc 关闭） */}
      {typeof document !== "undefined" && isAdjustModalOpen && activeAdjustBatch
        ? createPortal(
            <div
              className="fixed inset-0 z-60000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
              onClick={() => {
                if (!isAdjustingBatch) setIsAdjustModalOpen(false);
              }}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
              >
                {/* 顶栏 */}
                <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                      <Edit3 size={16} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-black text-foreground truncate">批次库存调整与核销</h3>
                      <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
                        更正在库实数，设为 0 将直接报废核销
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAdjustModalOpen(false)}
                    disabled={isAdjustingBatch}
                    aria-label="关闭弹窗"
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:hover:bg-white/10"
                  >
                    <X size={16} />
                  </button>
                </div>

                {/* 表单内容 */}
                <form onSubmit={(e) => void handleAdjustBatch(e)} className="flex flex-col flex-1 min-h-0 overflow-hidden">
                  <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-4 custom-scrollbar">
                    {/* 批次档案信息卡（紧凑双层结构） */}
                    <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-black/[0.015] dark:border-white/[0.08] dark:bg-white/[0.025]">
                      <div className="flex items-start gap-3 p-3.5">
                        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                          {activeAdjustBatch.productImage ? (
                            <Image
                              src={activeAdjustBatch.productImage}
                              alt={activeAdjustBatch.productName}
                              fill
                              unoptimized
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
                              <Package size={16} />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-foreground leading-snug line-clamp-2" title={activeAdjustBatch.productName}>
                              {activeAdjustBatch.productName}
                            </p>
                            <span
                              className={cn(
                                "shrink-0 inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums whitespace-nowrap",
                                activeAdjustBatch.status === "expired" && "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400",
                                activeAdjustBatch.status === "critical" && "border-orange-500/25 bg-orange-500/10 text-orange-600 dark:text-orange-400",
                                activeAdjustBatch.status === "warning" && "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                                activeAdjustBatch.status === "safe" && "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                              )}
                            >
                              {activeAdjustBatch.status === "expired"
                                ? `过期 ${Math.abs(activeAdjustBatch.remainingDays)} 天`
                                : `剩 ${activeAdjustBatch.remainingDays} 天`}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1 rounded-md border border-black/[0.06] bg-white px-1.5 py-0.5 font-semibold text-foreground/80 dark:border-white/[0.08] dark:bg-white/[0.05]">
                              <Store size={10} className="opacity-70" />
                              {activeAdjustBatch.shopName}
                            </span>
                            <span className="font-mono select-all truncate max-w-[200px]" title={activeAdjustBatch.purchaseOrderId || activeAdjustBatch.batchNo || ""}>
                              {activeAdjustBatch.purchaseOrderId || activeAdjustBatch.batchNo || "—"}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 divide-x divide-black/[0.06] border-t border-black/[0.06] bg-black/[0.02] text-[11px] dark:divide-white/[0.06] dark:border-white/[0.06] dark:bg-white/[0.02]">
                        <div className="px-3 py-2 text-center">
                          <span className="block text-[10px] text-muted-foreground">原始到货</span>
                          <span className="mt-0.5 block font-mono text-xs font-bold tabular-nums text-foreground">
                            {formatInt(activeAdjustBatch.quantity)}
                            <span className="ml-0.5 text-[10px] font-medium text-muted-foreground">件</span>
                          </span>
                        </div>
                        <div className="px-3 py-2 text-center">
                          <span className="block text-[10px] text-muted-foreground">生产日期</span>
                          <span className="mt-0.5 block font-mono text-[11px] font-semibold tabular-nums text-foreground">
                            {activeAdjustBatch.productionDate || "未填"}
                          </span>
                        </div>
                        <div className="px-3 py-2 text-center">
                          <span className="block text-[10px] text-muted-foreground">保质到期</span>
                          <span className="mt-0.5 block font-mono text-[11px] font-semibold tabular-nums text-foreground">
                            {activeAdjustBatch.expirationDate}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 在库剩余库存（步进器 + 差值实时提示） */}
                    {(() => {
                      const prevStock = Number(activeAdjustBatch.remainingStock || 0);
                      const nextStock = adjustStock === "" ? null : Number(adjustStock);
                      const diff = nextStock === null || Number.isNaN(nextStock) ? null : nextStock - prevStock;
                      return (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <label className="text-xs font-bold text-foreground">在库剩余库存</label>
                              {diff !== null && diff !== 0 ? (
                                <span
                                  className={cn(
                                    "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                                    nextStock === 0
                                      ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                                      : diff < 0
                                      ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                                      : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                                  )}
                                >
                                  {nextStock === 0 ? "报废核销" : diff > 0 ? `+${diff} 件` : `${diff} 件`}
                                </span>
                              ) : (
                                <span className="text-[10.5px] font-mono tabular-nums text-muted-foreground">
                                  当前 {formatInt(prevStock)} 件
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setAdjustStock(0)}
                              className="cursor-pointer rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-[10px] font-bold text-rose-600 transition-colors hover:bg-rose-500 hover:text-white dark:text-rose-400"
                            >
                              设为 0 核销
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const cur = adjustStock === "" ? prevStock : Number(adjustStock);
                                setAdjustStock(Math.max(0, cur - 1));
                              }}
                              aria-label="减少1件"
                              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-black/10 bg-white text-foreground transition-colors hover:bg-black/5 active:scale-95 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                            >
                              <Minus size={15} />
                            </button>
                            <input
                              type="number"
                              min="0"
                              placeholder="输入实盘数量"
                              value={adjustStock}
                              onChange={(e) => setAdjustStock(e.target.value !== "" ? Math.max(0, Number(e.target.value)) : "")}
                              className="h-10 flex-1 rounded-xl border border-black/10 bg-white px-4 text-center font-mono text-base font-black tabular-nums text-foreground outline-none transition-colors focus:border-sky-500/60 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none dark:border-white/12 dark:bg-white/[0.04]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const cur = adjustStock === "" ? prevStock : Number(adjustStock);
                                setAdjustStock(cur + 1);
                              }}
                              aria-label="增加1件"
                              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-black/10 bg-white text-foreground transition-colors hover:bg-black/5 active:scale-95 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                            >
                              <Plus size={15} />
                            </button>
                          </div>

                          {adjustStock === 0 && (
                            <div className="flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2.5 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                              <AlertCircle size={14} className="mt-0.5 shrink-0" />
                              <span>数量设为 0 后，该批次将执行核销下架，不再计入在库货值。</span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* 备注输入 + 快捷原因胶囊 */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-foreground">更新备注</label>
                        <span className="text-[10.5px] text-muted-foreground">选填</span>
                      </div>
                      <input
                        type="text"
                        placeholder="填写调整原因，例如：盘点更正 / 临期损耗..."
                        value={adjustRemark}
                        onChange={(e) => setAdjustRemark(e.target.value)}
                        className="h-10 w-full rounded-xl border border-black/10 bg-white px-3.5 text-xs font-medium text-foreground placeholder:text-muted-foreground/60 outline-none transition-colors focus:border-sky-500/60 dark:border-white/12 dark:bg-white/[0.04]"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {["盘点更正", "临期报废", "破损损耗", "线下售出"].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setAdjustRemark(preset)}
                            className={cn(
                              "cursor-pointer rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
                              adjustRemark === preset
                                ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                                : "border-black/[0.08] bg-black/[0.025] text-muted-foreground hover:border-black/15 hover:text-foreground dark:border-white/[0.08] dark:bg-white/[0.04] dark:hover:text-foreground"
                            )}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 分区底栏 */}
                  <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsAdjustModalOpen(false)}
                      disabled={isAdjustingBatch}
                      className="flex-1 sm:flex-none h-10 cursor-pointer rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      disabled={isAdjustingBatch || adjustStock === ""}
                      className={cn(
                        "flex-1 sm:flex-none inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-6 text-xs font-bold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45",
                        adjustStock === 0
                          ? "bg-rose-600 text-white"
                          : "bg-foreground text-background dark:bg-white dark:text-black"
                      )}
                    >
                      {isAdjustingBatch ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>保存中...</span>
                        </>
                      ) : adjustStock === 0 ? (
                        "确认报废核销"
                      ) : (
                        "确认调整保存"
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
