"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Plus,
  Search,
  Package,
  History,
  RotateCcw,
  AlertCircle,
  Store,
  Eye,
  Pencil,
  BarChart3,
  TrendingUp,
  ArrowDownUp,
  X,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { createPortal } from "react-dom";
import { useToast } from "@/components/ui/Toast";
import { OutboundModal } from "@/components/Outbound/OutboundModal";
import { OutboundDetailModal } from "@/components/Outbound/OutboundDetailModal";
import { PartialReturnModal } from "@/components/Outbound/PartialReturnModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import Image from "next/image";
import { format } from "date-fns";
import { zhCN } from "date-fns/locale/zh-CN";
import { OutboundOrder, OutboundOrderItem } from "@/lib/types";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { useUser } from "@/hooks/useUser";
import { useDebounce } from "@/hooks/useDebounce";
import { hasPermission, SessionUser } from "@/lib/permissions";
import { cn, parseOutboundNote, getPlatformMeta } from "@/lib/utils";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

function OutboundTableSkeleton() {
  return (
    <div className="w-full divide-y divide-black/[0.06] dark:divide-white/[0.06]">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex items-center px-5 py-4 gap-4">
          <div className="w-[150px] space-y-1.5">
            <div className="h-5 w-24 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
            <div className="h-3 w-16 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
          </div>
          <div className="w-[90px]">
            <div className="h-5 w-14 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="w-[100px]">
            <div className="h-5 w-16 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="w-[130px]">
            <div className="h-4 w-28 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="flex-1 flex gap-2">
            <div className="h-6 w-32 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
            <div className="h-6 w-24 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="w-[90px] flex justify-end gap-2">
            <div className="h-8 w-8 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
            <div className="h-8 w-8 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function OutboundCardSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="rounded-[22px] border border-black/8 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#111622]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <div className="h-5 w-18 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
              <div className="h-5 w-14 rounded-full bg-black/[0.05] dark:bg-white/[0.06]" />
            </div>
            <div className="flex gap-1.5">
              <div className="h-7 w-7 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
              <div className="h-7 w-7 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <div className="h-6 w-32 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
            <div className="h-6 w-24 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="flex items-center justify-between border-t border-black/[0.06] pt-2.5 dark:border-white/[0.06]">
            <div className="h-3.5 w-24 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
            <div className="h-4 w-16 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
        </div>
      ))}
    </div>
  );
}

type AnalyticsSort = "sold-desc" | "return-rate-desc" | "returned-desc" | "net-desc" | "recent-desc";

interface OutboundProductSalesItem {
  key: string;
  productId?: string | null;
  shopProductId?: string | null;
  name: string;
  sku?: string | null;
  image?: string | null;
  shopName?: string | null;
  soldQuantity: number;
  returnedQuantity: number;
  netQuantity: number;
  orderCount: number;
  returnRate: number;
  lastOutboundAt?: string | null;
}

interface OutboundAnalytics {
  productSales: OutboundProductSalesItem[];
  totals: {
    soldQuantity: number;
    returnedQuantity: number;
    netQuantity: number;
    skuCount: number;
    returnRate: number;
  };
}

const emptyOutboundAnalytics: OutboundAnalytics = {
  productSales: [],
  totals: {
    soldQuantity: 0,
    returnedQuantity: 0,
    netQuantity: 0,
    skuCount: 0,
    returnRate: 0,
  },
};

function formatPercent(value: number) {
  return `${(Math.max(0, value || 0) * 100).toFixed(1)}%`;
}

function getOutboundTypeMeta(type?: string | null) {
  switch (type) {
    case "Sale":
      return {
        label: "销售",
        className: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
      };
    case "Transfer":
      return {
        label: "调拨",
        className: "border-teal-500/25 bg-teal-500/10 text-teal-700 dark:text-teal-300",
      };
    case "Sample":
      return {
        label: "领用",
        className: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "Return":
      return {
        label: "退货",
        className: "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400",
      };
    default:
      return {
        label: "损耗",
        className: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      };
  }
}

export default function OutboundPage() {
  const [orders, setOrders] = useState<OutboundOrder[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [analytics, setAnalytics] = useState<OutboundAnalytics>(emptyOutboundAnalytics);
  const [allShopNames, setAllShopNames] = useState<string[]>([]);
  const [allPlatforms, setAllPlatforms] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedDetailOrder, setSelectedDetailOrder] = useState<OutboundOrder | null>(null);
  const [returningOrder, setReturningOrder] = useState<OutboundOrder | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 250);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("全部平台");
  const [selectedShop, setSelectedShop] = useState("全部门店");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [analyticsSort, setAnalyticsSort] = useState<AnalyticsSort>("sold-desc");
  const [isAnalyticsOpen, setIsAnalyticsOpen] = useState(false);
  const [isAnalyticsLoading, setIsAnalyticsLoading] = useState(false);
  const [analyticsStartDate, setAnalyticsStartDate] = useState("");
  const [analyticsEndDate, setAnalyticsEndDate] = useState("");
  const [analyticsPlatform, setAnalyticsPlatform] = useState("全部平台");
  const [analyticsShop, setAnalyticsShop] = useState("全部门店");
  const { showToast } = useToast();
  const { user } = useUser();
  const canCreate = hasPermission(user as SessionUser | null, "outbound:manage");

  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title?: string;
    message: React.ReactNode;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: "primary" | "danger" | "warning" | "info" | "success";
    onConfirm: () => void;
  }>({
    isOpen: false,
    message: "",
    onConfirm: () => {},
  });

  const fetchOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(currentPage),
        pageSize: String(pageSize),
      });
      if (debouncedSearch.trim()) params.set("q", debouncedSearch.trim());
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      if (typeFilter !== "all") params.set("type", typeFilter);
      if (platformFilter !== "全部平台") params.set("platform", platformFilter);
      if (selectedShop !== "全部门店") params.set("shop", selectedShop);

      const res = await fetch(`/api/outbound?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setOrders(data);
          setTotalItems(data.length);
          setTotalPages(Math.max(1, Math.ceil(data.length / pageSize)));
          return;
        }

        setOrders(Array.isArray(data.items) ? data.items : []);
        setTotalItems(Number(data.meta?.total || 0));
        setTotalPages(Math.max(1, Number(data.meta?.totalPages || 1)));
        setAllPlatforms(Array.isArray(data.filters?.platforms) ? data.filters.platforms : []);
        setAllShopNames(Array.isArray(data.filters?.shops) ? data.filters.shops : []);
      }
    } catch (error) {
      console.error("Failed to fetch outbound orders:", error);
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, pageSize, debouncedSearch, startDate, endDate, typeFilter, platformFilter, selectedShop]);

  const fetchAnalytics = useCallback(async () => {
    setIsAnalyticsLoading(true);
    try {
      const params = new URLSearchParams({
        page: "1",
        pageSize: "10",
        analytics: "1",
      });
      if (analyticsStartDate) params.set("startDate", analyticsStartDate);
      if (analyticsEndDate) params.set("endDate", analyticsEndDate);
      if (analyticsPlatform !== "全部平台") params.set("platform", analyticsPlatform);
      if (analyticsShop !== "全部门店") params.set("shop", analyticsShop);

      const res = await fetch(`/api/outbound?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setAnalytics(data.analytics && Array.isArray(data.analytics.productSales) ? data.analytics : emptyOutboundAnalytics);
        if (Array.isArray(data.filters?.platforms)) setAllPlatforms(data.filters.platforms);
        if (Array.isArray(data.filters?.shops)) setAllShopNames(data.filters.shops);
      }
    } catch (error) {
      console.error("Failed to fetch outbound analytics:", error);
    } finally {
      setIsAnalyticsLoading(false);
    }
  }, [analyticsStartDate, analyticsEndDate, analyticsPlatform, analyticsShop]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  useEffect(() => {
    if (isAnalyticsOpen) {
      void fetchAnalytics();
    }
  }, [isAnalyticsOpen, fetchAnalytics]);

  useEffect(() => {
    if (!isAnalyticsOpen || typeof document === "undefined") {
      return;
    }

    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsAnalyticsOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isAnalyticsOpen]);

  const handleCreateOutbound = async (data: Partial<OutboundOrder>) => {
    try {
      const res = await fetch("/api/outbound", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (res.ok) {
        showToast("出库登记成功", "success");
        setIsModalOpen(false);
        void fetchOrders();
      } else {
        const result = await res.json().catch(() => null);
        showToast(result?.error || "登记失败，请稍后重试", "error");
      }
    } catch (error) {
      console.error("Create outbound failed:", error);
      showToast("网络错误", "error");
    }
  };

  const handleReturn = (order: OutboundOrder) => {
    setReturningOrder(order);
  };

  const handleDeleteOrder = (order: OutboundOrder) => {
    setConfirmConfig({
      isOpen: true,
      title: "确认删除出库单",
      confirmLabel: "彻底删除",
      variant: "danger",
      message: (
        <div className="space-y-2 text-center">
          <p>确定要彻底删除该出库单吗？此操作不可撤销。</p>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-black/5 px-3 py-1 font-mono text-xs text-muted-foreground dark:bg-white/5">
            单号：{order.id}
          </div>
        </div>
      ),
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/outbound/${order.id}`, {
            method: "DELETE",
          });
          const data = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(data?.error || "删除出库单失败");
          }
          setOrders((prev) => prev.filter((o) => o.id !== order.id));
          showToast("出库单记录已彻底清除", "success");
          void fetchOrders();
        } catch (error) {
          console.error("Failed to delete outbound order:", error);
          showToast(error instanceof Error ? error.message : "删除出库单失败", "error");
        }
      },
    });
  };

  const extractShopName = (note: string | undefined | null): string | null => {
    return parseOutboundNote(note).shopName;
  };

  const resolveOrderShopName = (order: OutboundOrder): string | null => {
    const noteShopName = extractShopName(order.note);
    if (noteShopName) return noteShopName;

    const itemShopName = order.items.find((item) => item.shopProduct?.shopName)?.shopProduct?.shopName;
    if (itemShopName) return itemShopName;

    return order.shopName || null;
  };

  const extractPlatform = (note: string | undefined | null): string | null => {
    const rawPlatform = parseOutboundNote(note).platform;
    return getPlatformMeta(rawPlatform)?.name || null;
  };

  const paginatedOrders = orders;

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, startDate, endDate, typeFilter, platformFilter, selectedShop, pageSize]);

  const sortedProductSales = useMemo(() => {
    const items = [...analytics.productSales];
    items.sort((a, b) => {
      if (analyticsSort === "return-rate-desc") {
        return b.returnRate - a.returnRate || b.returnedQuantity - a.returnedQuantity || b.soldQuantity - a.soldQuantity;
      }
      if (analyticsSort === "returned-desc") {
        return b.returnedQuantity - a.returnedQuantity || b.returnRate - a.returnRate || b.soldQuantity - a.soldQuantity;
      }
      if (analyticsSort === "net-desc") {
        return b.netQuantity - a.netQuantity || b.soldQuantity - a.soldQuantity;
      }
      if (analyticsSort === "recent-desc") {
        return new Date(b.lastOutboundAt || 0).getTime() - new Date(a.lastOutboundAt || 0).getTime();
      }
      return b.soldQuantity - a.soldQuantity || b.netQuantity - a.netQuantity;
    });
    return items;
  }, [analytics.productSales, analyticsSort]);

  const highReturnProducts = useMemo(() => {
    return [...analytics.productSales]
      .filter((item) => item.returnedQuantity > 0)
      .sort((a, b) => b.returnRate - a.returnRate || b.returnedQuantity - a.returnedQuantity)
      .slice(0, 6);
  }, [analytics.productSales]);

  return (
    <div className="space-y-4 sm:space-y-6 pb-20">
      {/* 1. 统一无图标大标题 + 操作按钮 */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[30px] font-black tracking-tight text-foreground truncate">出库管理</h1>
          <p className="mt-1 hidden sm:block text-xs text-muted-foreground">
            处理销售、调拨、领用与损耗出库，支持对冲退回与商品销量分析
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void fetchOrders()}
            disabled={isLoading}
            className="inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground disabled:opacity-55 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
            title="刷新出库记录"
            aria-label="刷新出库记录"
          >
            <RefreshCw size={14} className={isLoading ? "animate-spin text-sky-500" : ""} />
          </button>

          <button
            type="button"
            onClick={() => setIsAnalyticsOpen(true)}
            className="inline-flex h-9 sm:h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3 sm:px-4 text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
          >
            <BarChart3 size={14} className="text-sky-600 dark:text-sky-400 shrink-0" />
            <span>商品分析</span>
            {analytics.totals.skuCount > 0 && (
              <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-emerald-500/12 px-1.5 font-mono text-[10px] font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {analytics.totals.skuCount}
              </span>
            )}
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="inline-flex h-9 sm:h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-foreground px-3.5 sm:px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
            >
              <Plus size={15} />
              <span className="hidden sm:inline">新增出库</span>
              <span className="sm:hidden">新增</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. 扁平搜索与多维筛选栏（不套外框，无多余重置按钮） */}
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:gap-2.5">
        <div className="relative min-w-0 flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            placeholder="搜索单号、备注或商品名称..."
            aria-label="搜索出库记录"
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

        <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 xl:flex xl:w-auto xl:items-center xl:gap-2">
          <div className="h-9.5 sm:h-10 xl:w-36">
            <CustomSelect
              value={selectedShop}
              onChange={setSelectedShop}
              options={[
                { value: "全部门店", label: "全部门店" },
                ...allShopNames.map((name) => ({ value: name, label: name })),
              ]}
              placeholder="全部门店"
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedShop !== "全部门店"
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>

          <div className="h-9.5 sm:h-10 xl:w-32">
            <CustomSelect
              value={platformFilter}
              onChange={setPlatformFilter}
              options={[
                { value: "全部平台", label: "全部平台" },
                ...allPlatforms.map((name) => ({ value: name, label: name })),
              ]}
              placeholder="全部平台"
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                platformFilter !== "全部平台"
                  ? "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>

          <div className="h-9.5 sm:h-10 xl:w-34">
            <CustomSelect
              value={typeFilter}
              onChange={setTypeFilter}
              options={[
                { value: "all", label: "所有类型" },
                { value: "Sale", label: "销售出库" },
                { value: "Transfer", label: "调拨出库" },
                { value: "Sample", label: "样板领用" },
                { value: "Loss", label: "损耗出库" },
                { value: "Return", label: "退货入库" },
              ]}
              searchable={false}
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                typeFilter !== "all"
                  ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>

          <div className="h-9.5 sm:h-10 xl:w-auto">
            <DateRangePicker
              startDate={startDate}
              endDate={endDate}
              onChange={({ startDate: s, endDate: e }) => {
                setStartDate(s);
                setEndDate(e);
                setCurrentPage(1);
              }}
              placeholder="出库日期"
              className="h-full w-full"
              triggerClassName="h-full w-full rounded-full border border-black/10 bg-white px-3 text-xs font-bold shadow-none hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
            />
          </div>
        </div>
      </div>

      {/* 3. 桌面端实底明细表格 */}
      <div className="hidden md:block overflow-hidden rounded-[28px] border border-black/8 bg-white shadow-xs dark:border-white/10 dark:bg-[#111622]">
        <div className="overflow-auto max-h-[calc(100dvh-280px-env(safe-area-inset-bottom,0px))] custom-scrollbar">
          {isLoading ? (
            <OutboundTableSkeleton />
          ) : paginatedOrders.length > 0 ? (
            <table className="w-full min-w-[900px] table-auto border-collapse text-left">
              <thead>
                <tr className="border-b border-black/[0.06] bg-black/[0.015] text-[11px] font-bold text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.02]">
                  <th className="px-5 py-3.5 whitespace-nowrap">单据信息</th>
                  <th className="px-5 py-3.5 text-center whitespace-nowrap">类型</th>
                  <th className="px-5 py-3.5 text-center whitespace-nowrap">平台</th>
                  <th className="px-5 py-3.5 text-center whitespace-nowrap">出库时间</th>
                  <th className="px-5 py-3.5 whitespace-nowrap">商品概览</th>
                  <th className="w-28 px-5 py-3.5 text-right whitespace-nowrap">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {paginatedOrders.map((order) => {
                  const isReturned = order.status === "Returned";
                  const isPartialReturned = order.status === "PartialReturned";
                  const parsed = parseOutboundNote(order.note);
                  const shopName = parsed.shopName || resolveOrderShopName(order);
                  const platformName = order.type === "Transfer" ? "调拨" : extractPlatform(order.note);
                  const platformMeta = getPlatformMeta(platformName);
                  const serialNum = parsed.serialNum;
                  const typeMeta = getOutboundTypeMeta(order.type);

                  return (
                    <tr
                      key={order.id}
                      className={cn(
                        "transition-colors",
                        isReturned
                          ? "opacity-45 grayscale-[0.5] bg-black/[0.015] dark:bg-white/[0.015]"
                          : "hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                      )}
                    >
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col gap-1.5">
                          {shopName && (
                            <div>
                              <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                                <Store size={10} className="shrink-0" />
                                <span>{shopName}</span>
                              </span>
                            </div>
                          )}
                          <span className="font-mono text-[11px] font-medium text-muted-foreground">
                            {serialNum ? `流水单号 #${serialNum}` : `#${order.id.slice(-6).toUpperCase()}`}
                          </span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                              typeMeta.className
                            )}
                          >
                            {typeMeta.label}
                          </span>
                          {isReturned && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                              <RotateCcw size={10} />
                              已对冲
                            </span>
                          )}
                          {isPartialReturned && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                              <RotateCcw size={10} />
                              部分退回
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center">
                          {platformMeta ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold",
                                platformMeta.className
                              )}
                            >
                              <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                                <Image
                                  src={platformMeta.iconSrc}
                                  alt={platformMeta.name}
                                  width={14}
                                  height={14}
                                  className="h-3.5 w-3.5 object-cover"
                                  unoptimized
                                />
                              </span>
                              <span>{platformMeta.name}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.05]">
                              <Pencil size={10} className="shrink-0" />
                              <span>手动登记</span>
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-center whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
                        <div className="inline-flex items-center gap-1.5">
                          <History size={12} className="text-sky-500/75" />
                          <span>{format(new Date(order.date), "yyyy-MM-dd HH:mm", { locale: zhCN })}</span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1.5 max-w-[340px]">
                          {order.items.slice(0, 3).map((item: OutboundOrderItem) => (
                            <div
                              key={item.id}
                              className="flex max-w-[180px] items-center gap-1.5 rounded-full border border-black/[0.08] bg-black/[0.02] p-0.5 pr-2.5 dark:border-white/[0.08] dark:bg-white/[0.04]"
                              title={item.shopProduct?.name || item.product?.name}
                            >
                              <div className="relative flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                                {item.shopProduct?.image || item.product?.image ? (
                                  <Image
                                    src={item.shopProduct?.image || item.product?.image || ""}
                                    className="object-cover"
                                    alt=""
                                    fill
                                    sizes="20px"
                                  />
                                ) : (
                                  <Package size={10} className="text-muted-foreground/60" />
                                )}
                              </div>
                              <span className="truncate text-[11px] font-medium leading-none text-foreground/85">
                                {item.shopProduct?.name || item.product?.name || "未知商品"}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] font-bold leading-none text-sky-600 dark:text-sky-400">
                                ×{item.quantity}
                              </span>
                            </div>
                          ))}
                          {order.items.length > 3 && (
                            <div className="flex h-6 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.03] px-2 font-mono text-[11px] font-bold text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.05]">
                              +{order.items.length - 3}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDetailOrder(order);
                              setIsDetailOpen(true);
                            }}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:border-sky-500/40 hover:bg-sky-500/10 hover:text-sky-600 dark:border-white/12 dark:bg-white/[0.04] dark:hover:text-sky-400"
                            title="查看详细信息"
                            aria-label="查看详细信息"
                          >
                            <Eye size={14} />
                          </button>
                          {!isReturned ? (
                            <button
                              type="button"
                              onClick={() => handleReturn(order)}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:border-amber-500/40 hover:bg-amber-500/10 hover:text-amber-600 dark:border-white/12 dark:bg-white/[0.04] dark:hover:text-amber-400"
                              title={isPartialReturned ? "继续退货入库" : "退货入库"}
                              aria-label="退货入库"
                            >
                              <RotateCcw size={14} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleDeleteOrder(order)}
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-rose-500/25 bg-rose-500/10 text-rose-600 transition-colors hover:bg-rose-500 hover:text-white dark:text-rose-400"
                              title="彻底删除此已对冲出库单"
                              aria-label="彻底删除此已对冲出库单"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <EmptyState
              icon={<History size={36} strokeWidth={1.5} />}
              title="暂无出库记录"
              description="点击右上角「新增出库」开始记录。"
              className="py-24"
            />
          )}
        </div>
      </div>

      {/* 4. 移动端独立实底卡片列表（商品摘要保持横向紧凑圆胶囊排布） */}
      <div className="md:hidden">
        {isLoading ? (
          <OutboundCardSkeleton />
        ) : paginatedOrders.length > 0 ? (
          <div className="space-y-3">
            {paginatedOrders.map((order) => {
              const isReturned = order.status === "Returned";
              const isPartialReturned = order.status === "PartialReturned";
              const parsed = parseOutboundNote(order.note);
              const shopName = parsed.shopName || resolveOrderShopName(order);
              const platformName = order.type === "Transfer" ? "调拨" : extractPlatform(order.note);
              const platformMeta = getPlatformMeta(platformName);
              const serialNum = parsed.serialNum;
              const typeMeta = getOutboundTypeMeta(order.type);

              const noteParts = order.note?.match(/^(.*)\s*\(已退回:\s*(.*)\)$/);
              const returnReason = noteParts ? noteParts[2] : isReturned ? "常规退回" : null;
              const totalPieces = order.items.reduce((acc: number, item: OutboundOrderItem) => acc + item.quantity, 0);

              return (
                <div
                  key={order.id}
                  className={cn(
                    "rounded-[22px] border border-black/8 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#111622]",
                    isReturned && "opacity-60 grayscale-[0.4]"
                  )}
                >
                  {/* 顶行：单号/标签 + 操作钮 */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                      {platformMeta ? (
                        <span
                          className={cn(
                            "inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-[10.5px] font-bold whitespace-nowrap",
                            platformMeta.className
                          )}
                        >
                          <span className="inline-flex h-3 w-3 shrink-0 items-center justify-center">
                            <Image
                              src={platformMeta.iconSrc}
                              alt={platformMeta.name}
                              width={12}
                              height={12}
                              className="h-3 w-3 object-cover"
                              unoptimized
                            />
                          </span>
                          <span className="font-mono">{serialNum ? `#${serialNum}` : `#${order.id.slice(-4).toUpperCase()}`}</span>
                        </span>
                      ) : (
                        <>
                          <span className="inline-flex h-6 items-center rounded-full border border-black/[0.08] bg-black/[0.03] px-2 font-mono text-[10px] font-bold text-foreground whitespace-nowrap dark:border-white/[0.08] dark:bg-white/[0.05]">
                            {serialNum ? `#${serialNum}` : `#${order.id.slice(-4).toUpperCase()}`}
                          </span>
                          <span className="inline-flex h-6 items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] px-2 text-[10px] font-bold text-muted-foreground whitespace-nowrap dark:border-white/[0.08] dark:bg-white/[0.05]">
                            <Pencil size={9} className="shrink-0" />
                            <span>手动</span>
                          </span>
                        </>
                      )}

                      {shopName && (
                        <span className="inline-flex h-6 items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2 text-[10.5px] font-bold text-sky-700 whitespace-nowrap dark:text-sky-300">
                          <Store size={9} />
                          <span>{shopName}</span>
                        </span>
                      )}

                      <span
                        className={cn(
                          "inline-flex h-6 items-center rounded-full border px-2 text-[10.5px] font-bold whitespace-nowrap",
                          typeMeta.className
                        )}
                      >
                        {typeMeta.label}
                      </span>

                      {isReturned && (
                        <span className="inline-flex h-6 items-center rounded-full border border-rose-500/25 bg-rose-500/10 px-2 text-[10px] font-bold text-rose-600 whitespace-nowrap dark:text-rose-400">
                          已对冲
                        </span>
                      )}
                      {isPartialReturned && (
                        <span className="inline-flex h-6 items-center rounded-full border border-amber-500/25 bg-amber-500/10 px-2 text-[10px] font-bold text-amber-700 whitespace-nowrap dark:text-amber-300">
                          部分退回
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDetailOrder(order);
                          setIsDetailOpen(true);
                        }}
                        className="inline-flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:text-sky-600 dark:border-white/12 dark:bg-white/[0.04] dark:hover:text-sky-400"
                        title="查看详情"
                        aria-label="查看详情"
                      >
                        <Eye size={13} />
                      </button>
                      {!isReturned ? (
                        <button
                          type="button"
                          onClick={() => handleReturn(order)}
                          className="inline-flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full border border-amber-500/25 bg-amber-500/10 text-amber-600 transition-colors hover:bg-amber-500 hover:text-white dark:text-amber-400"
                          title={isPartialReturned ? "继续退货入库" : "对冲退回"}
                          aria-label="对冲退回"
                        >
                          <RotateCcw size={13} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDeleteOrder(order)}
                          className="inline-flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full border border-rose-500/25 bg-rose-500/10 text-rose-600 transition-colors hover:bg-rose-500 hover:text-white dark:text-rose-400"
                          title="彻底删除此已对冲出库单"
                          aria-label="彻底删除"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 横向紧凑圆胶囊商品清单 */}
                  <div className="flex flex-wrap gap-1.5 rounded-2xl border border-black/[0.06] bg-black/[0.015] p-2.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
                    {order.items.slice(0, 4).map((item: OutboundOrderItem) => (
                      <div
                        key={item.id}
                        className="flex max-w-[165px] items-center gap-1.5 rounded-full border border-black/[0.08] bg-white p-0.5 pr-2 dark:border-white/[0.08] dark:bg-[#111622]"
                        title={item.shopProduct?.name || item.product?.name}
                      >
                        <div className="relative flex h-4.5 w-4.5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                          {item.shopProduct?.image || item.product?.image ? (
                            <Image
                              src={item.shopProduct?.image || item.product?.image || ""}
                              className="object-cover"
                              alt=""
                              fill
                              sizes="18px"
                            />
                          ) : (
                            <Package size={9} className="text-muted-foreground/60" />
                          )}
                        </div>
                        <span className="truncate text-[10.5px] font-medium leading-none text-foreground/85">
                          {item.shopProduct?.name || item.product?.name || "未知商品"}
                        </span>
                        <span className="shrink-0 font-mono text-[10.5px] font-bold leading-none text-sky-600 dark:text-sky-400">
                          ×{item.quantity}
                        </span>
                      </div>
                    ))}
                    {order.items.length > 4 && (
                      <div className="flex h-5.5 items-center justify-center rounded-full border border-black/[0.08] bg-white px-2 font-mono text-[10px] font-bold text-muted-foreground dark:border-white/[0.08] dark:bg-[#111622]">
                        +{order.items.length - 4}
                      </div>
                    )}
                  </div>

                  {/* 底行：时间 + 理由 + 总件数 */}
                  <div className="flex items-center justify-between border-t border-black/[0.06] pt-2.5 dark:border-white/[0.06]">
                    <div className="min-w-0 flex-1 pr-3">
                      <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                        <History size={11} className="text-sky-500/80" />
                        <span>{format(new Date(order.date), "MM-dd HH:mm", { locale: zhCN })}</span>
                      </div>
                      {isReturned && returnReason && (
                        <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                          <AlertCircle size={10} /> 理由: {returnReason}
                        </p>
                      )}
                    </div>
                    <p className="shrink-0 font-mono text-xs font-black tabular-nums text-foreground">
                      {totalPieces}
                      <span className="ml-0.5 font-sans text-[10px] font-normal text-muted-foreground">件商品</span>
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-[24px] border border-black/8 bg-white p-4 dark:border-white/10 dark:bg-[#111622]">
            <EmptyState
              icon={<History size={36} strokeWidth={1.5} />}
              title="暂无出库记录"
              description="当前条件下暂时没有出库数据。"
            />
          </div>
        )}
      </div>

      {!isLoading && totalItems > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
        />
      )}

      {/* 5. 内置「商品分析」子弹窗（极净实底 + Esc 关闭） */}
      {isAnalyticsOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-100000 flex items-center justify-center overflow-hidden bg-black/55 p-3 overscroll-none sm:p-6"
            onMouseDown={() => setIsAnalyticsOpen(false)}
          >
            <div
              className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl overscroll-contain dark:border-white/12 dark:bg-[#111622]"
              onMouseDown={(event) => event.stopPropagation()}
            >
              {/* 顶栏 */}
              <div className="flex items-center justify-between gap-4 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6 shrink-0">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                    <BarChart3 size={17} />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-black tracking-tight text-foreground">商品分析</h2>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">独立按门店商品统计销量、净出库和退货率</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAnalyticsOpen(false)}
                  className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"
                  aria-label="关闭商品分析"
                >
                  <X size={16} />
                </button>
              </div>

              {/* 筛选栏 */}
              <div className="border-b border-black/[0.06] bg-black/[0.015] px-5 py-3 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 shrink-0">
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                  <DateRangePicker
                    startDate={analyticsStartDate}
                    endDate={analyticsEndDate}
                    onChange={({ startDate: s, endDate: e }) => {
                      setAnalyticsStartDate(s);
                      setAnalyticsEndDate(e);
                    }}
                    placeholder="分析日期范围"
                    className="col-span-2 h-9.5 sm:w-auto"
                    triggerClassName="h-full w-full rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-[#111622]"
                  />
                  <div className="h-9.5 sm:w-34">
                    <CustomSelect
                      value={analyticsPlatform}
                      onChange={setAnalyticsPlatform}
                      options={[
                        { value: "全部平台", label: "全部平台" },
                        ...allPlatforms.map((name) => ({ value: name, label: name })),
                      ]}
                      className="h-full"
                      triggerClassName="h-full rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-[#111622]"
                    />
                  </div>
                  <div className="h-9.5 sm:w-36">
                    <CustomSelect
                      value={analyticsShop}
                      onChange={setAnalyticsShop}
                      options={[
                        { value: "全部门店", label: "全部门店" },
                        ...allShopNames.map((name) => ({ value: name, label: name })),
                      ]}
                      className="h-full"
                      triggerClassName="h-full rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-[#111622]"
                    />
                  </div>
                  <div className="col-span-2 h-9.5 sm:col-span-1 sm:w-36">
                    <CustomSelect
                      value={analyticsSort}
                      onChange={(value) => setAnalyticsSort(value as AnalyticsSort)}
                      options={[
                        { value: "sold-desc", label: "销量最高" },
                        { value: "return-rate-desc", label: "退货率最高" },
                        { value: "returned-desc", label: "退货最多" },
                        { value: "net-desc", label: "净销量最高" },
                        { value: "recent-desc", label: "最近出库" },
                      ]}
                      searchable={false}
                      className="h-full"
                      triggerClassName="h-full rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-[#111622]"
                    />
                  </div>
                </div>
              </div>

              {/* 分析内容主体 */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6 custom-scrollbar">
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.75fr)]">
                  <section className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-white/[0.02]">
                    <div className="flex flex-col gap-2.5 border-b border-black/[0.06] bg-black/[0.015] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.07] dark:bg-white/[0.025]">
                      <div className="min-w-0">
                        <h3 className="text-sm font-black text-foreground">销量排行</h3>
                        <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                          {analytics.totals.skuCount} 个 SKU · 出库 {analytics.totals.soldQuantity} 件 · 退回{" "}
                          {analytics.totals.returnedQuantity} 件
                        </p>
                      </div>
                      <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-2.5 py-1 text-[11px] font-bold text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.04]">
                        <ArrowDownUp size={12} />
                        {analyticsSort === "sold-desc"
                          ? "销量最高"
                          : analyticsSort === "return-rate-desc"
                            ? "退货率最高"
                            : analyticsSort === "returned-desc"
                              ? "退货最多"
                              : analyticsSort === "net-desc"
                                ? "净销量最高"
                                : "最近出库"}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 border-b border-black/[0.06] sm:grid-cols-4 dark:border-white/[0.07]">
                      {[
                        { label: "销售件数", value: analytics.totals.soldQuantity, color: "text-foreground" },
                        { label: "净出库", value: analytics.totals.netQuantity, color: "text-sky-600 dark:text-sky-400" },
                        { label: "退货件数", value: analytics.totals.returnedQuantity, color: "text-amber-600 dark:text-amber-400" },
                        { label: "整体退货率", value: formatPercent(analytics.totals.returnRate), color: "text-rose-600 dark:text-rose-400" },
                      ].map((item, idx) => (
                        <div
                          key={item.label}
                          className={cn(
                            "px-4 py-3 border-black/[0.06] dark:border-white/[0.07]",
                            idx < 2 && "border-b sm:border-b-0",
                            idx % 2 === 0 && "border-r",
                            idx < 3 && "sm:border-r"
                          )}
                        >
                          <p className="text-[10.5px] font-bold text-muted-foreground">{item.label}</p>
                          <p className={cn("mt-1 font-mono text-lg font-black tabular-nums", item.color)}>{item.value}</p>
                        </div>
                      ))}
                    </div>

                    <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                      {isAnalyticsLoading ? (
                        Array.from({ length: 6 }).map((_, index) => (
                          <div key={index} className="flex items-center gap-3 px-4 py-3">
                            <div className="h-10 w-10 rounded-xl bg-black/[0.06] dark:bg-white/[0.07]" />
                            <div className="flex-1 space-y-1.5">
                              <div className="h-3.5 w-2/3 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
                              <div className="h-2.5 w-1/3 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
                            </div>
                            <div className="h-4 w-16 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
                          </div>
                        ))
                      ) : sortedProductSales.length > 0 ? (
                        sortedProductSales.slice(0, 30).map((item, index) => (
                          <div
                            key={item.key}
                            className="grid grid-cols-[auto_minmax(0,1fr)] gap-3 px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)_76px_76px_76px_76px] sm:items-center transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                          >
                            <div
                              className={cn(
                                "flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-black tabular-nums",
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
                            </div>
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                                {item.image ? (
                                  <Image src={item.image} alt="" fill sizes="40px" className="object-cover" />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
                                    <Package size={15} />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <p className="truncate text-xs sm:text-sm font-bold text-foreground">{item.name}</p>
                                <p className="truncate text-[10.5px] font-medium text-muted-foreground">
                                  {[item.shopName, item.sku].filter(Boolean).join(" · ") || "未记录门店/SKU"}
                                </p>
                              </div>
                            </div>
                            <div className="col-span-2 grid grid-cols-4 gap-2 text-right sm:col-span-4">
                              <div>
                                <p className="text-[10px] font-bold text-muted-foreground">销量</p>
                                <p className="font-mono text-xs sm:text-sm font-black tabular-nums text-foreground">
                                  {item.soldQuantity}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold text-muted-foreground">净销</p>
                                <p className="font-mono text-xs sm:text-sm font-black tabular-nums text-sky-600 dark:text-sky-400">
                                  {item.netQuantity}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold text-muted-foreground">退货</p>
                                <p
                                  className={cn(
                                    "font-mono text-xs sm:text-sm font-black tabular-nums",
                                    item.returnedQuantity > 0 ? "text-amber-600 dark:text-amber-400" : "text-foreground"
                                  )}
                                >
                                  {item.returnedQuantity}
                                </p>
                              </div>
                              <div>
                                <p className="text-[10px] font-bold text-muted-foreground">退货率</p>
                                <p
                                  className={cn(
                                    "font-mono text-xs sm:text-sm font-black tabular-nums",
                                    item.returnRate >= 0.2
                                      ? "text-rose-600 dark:text-rose-400"
                                      : item.returnRate > 0
                                        ? "text-amber-600 dark:text-amber-400"
                                        : "text-foreground"
                                  )}
                                >
                                  {formatPercent(item.returnRate)}
                                </p>
                              </div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="px-4 py-12 text-center text-xs font-medium text-muted-foreground">
                          当前分析条件内暂无销售出库商品。
                        </div>
                      )}
                    </div>
                  </section>

                  <section className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-white/[0.02]">
                    <div className="flex items-center gap-3 border-b border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.025]">
                      <span className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                        <TrendingUp size={16} />
                      </span>
                      <div>
                        <h3 className="text-sm font-black text-foreground">退货率预警</h3>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">按门店商品的退货率和退货件数排序</p>
                      </div>
                    </div>
                    <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                      {isAnalyticsLoading ? (
                        Array.from({ length: 5 }).map((_, index) => (
                          <div key={index} className="px-4 py-4 space-y-2">
                            <div className="h-3.5 w-3/4 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
                            <div className="h-2.5 w-1/2 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
                          </div>
                        ))
                      ) : highReturnProducts.length > 0 ? (
                        highReturnProducts.map((item) => (
                          <div key={item.key} className="px-4 py-3.5 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-xs sm:text-sm font-bold text-foreground">{item.name}</p>
                                <p className="mt-1 truncate font-mono text-[10.5px] tabular-nums text-muted-foreground">
                                  {item.shopName || "未分门店"} · 出库 {item.soldQuantity} 件 · 退回 {item.returnedQuantity} 件
                                </p>
                              </div>
                              <span
                                className={cn(
                                  "shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-black tabular-nums",
                                  item.returnRate >= 0.2
                                    ? "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                                    : "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                                )}
                              >
                                {formatPercent(item.returnRate)}
                              </span>
                            </div>
                            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                              <div
                                className={cn("h-full rounded-full", item.returnRate >= 0.2 ? "bg-rose-500" : "bg-amber-500")}
                                style={{ width: `${Math.min(100, Math.max(3, item.returnRate * 100))}%` }}
                              />
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="px-4 py-12 text-center text-xs font-medium text-muted-foreground">
                          当前分析条件内没有退货商品。
                        </div>
                      )}
                    </div>
                  </section>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      <OutboundModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateOutbound}
      />

      <OutboundDetailModal
        isOpen={isDetailOpen}
        onClose={() => {
          setIsDetailOpen(false);
          setSelectedDetailOrder(null);
        }}
        order={selectedDetailOrder}
      />

      <PartialReturnModal
        isOpen={Boolean(returningOrder)}
        order={returningOrder}
        onClose={() => setReturningOrder(null)}
        onSuccess={() => {
          setReturningOrder(null);
          void fetchOrders();
        }}
      />

      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        onClose={() => setConfirmConfig((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmConfig.onConfirm}
        title={confirmConfig.title}
        message={confirmConfig.message}
        confirmLabel={confirmConfig.confirmLabel}
        cancelLabel={confirmConfig.cancelLabel}
        variant={confirmConfig.variant}
      />
    </div>
  );
}
