"use client";

import { useState, useEffect, useCallback, useMemo, Suspense } from "react";
import { Search, Package, Calendar, Eye, Store, RefreshCw, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { PurchaseOrderModal } from "@/components/Purchases/PurchaseOrderModal";
import { PurchaseOrder } from "@/lib/types";
import { formatLocalDateTime } from "@/lib/dateUtils";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { startOfDay, endOfDay, parseISO, isWithinInterval } from "date-fns";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { AUTO_INBOUND_TYPE, isAutoInboundOrderLike } from "@/lib/purchaseOrderTypes";
import { cn } from "@/lib/utils";

function InboundTableSkeleton() {
  return (
    <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="grid grid-cols-[180px_1fr_120px_90px_160px_72px] items-center gap-4 px-5 py-4">
          <div className="flex flex-col gap-1.5">
            <div className="h-5 w-28 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
            <div className="h-3 w-20 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="h-7 w-36 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
            <div className="h-7 w-28 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="flex justify-end">
            <div className="h-5 w-20 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="flex justify-center">
            <div className="h-5 w-14 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="flex justify-center">
            <div className="h-4 w-28 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="flex justify-end">
            <div className="h-8 w-8 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function InboundCardSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-[22px] border border-black/8 bg-white p-4 space-y-3 dark:border-white/10 dark:bg-[#111622]"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-5 w-16 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
              <div className="h-5 w-20 rounded-full bg-black/[0.05] dark:bg-white/[0.06]" />
            </div>
            <div className="h-5 w-14 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <div className="h-6 w-32 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
            <div className="h-6 w-24 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
          <div className="flex items-center justify-between border-t border-black/[0.06] pt-2.5 dark:border-white/[0.06]">
            <div className="h-4 w-28 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
            <div className="h-4 w-20 rounded bg-black/[0.06] dark:bg-white/[0.07]" />
          </div>
        </div>
      ))}
    </div>
  );
}

const INBOUND_TYPE_ALL = "全部类型";
const INBOUND_TYPE_OPTIONS = [
  { value: INBOUND_TYPE_ALL, label: INBOUND_TYPE_ALL },
  { value: "Inbound", label: "采购入库" },
  { value: "Transfer", label: "调货入库" },
  { value: AUTO_INBOUND_TYPE, label: "自动补库存" },
  { value: "ReturnGroup", label: "退回入库" },
] as const;

function isTransferInboundOrder(order: PurchaseOrder) {
  return (
    Boolean(order.id?.startsWith("PO-TR-")) ||
    order.type === "Transfer" ||
    order.type === "TransferIn" ||
    Boolean(order.note?.includes("调货入库")) ||
    Boolean(order.note?.includes("调拨入库"))
  );
}

function extractTransferSourceShop(order: PurchaseOrder): string | null {
  const noteMatch = order.note?.match(/(?:调出自|源自)[:：]\s*([^，,）\)]+)/);
  if (noteMatch && noteMatch[1]) return noteMatch[1].trim();
  const addrMatch = order.shippingAddress?.match(/调出方[:：]\s*([^➔\s]+)/);
  if (addrMatch && addrMatch[1]) return addrMatch[1].trim();
  return null;
}

function resolveInboundCategory(order: PurchaseOrder): "Inbound" | "Transfer" | typeof AUTO_INBOUND_TYPE | "ReturnGroup" {
  if (isAutoInboundOrderLike(order)) return AUTO_INBOUND_TYPE;
  if (isTransferInboundOrder(order)) return "Transfer";
  if (order.type === "Return" || order.type === "InternalReturn") return "ReturnGroup";
  return "Inbound";
}

function getInboundTypeLabel(order: PurchaseOrder) {
  if (isAutoInboundOrderLike(order)) return "自动补库存";
  if (isTransferInboundOrder(order)) return "调货入库";
  if (order.type === "Purchase" && order.status === "Received") return "采购入库";
  switch (order.type) {
    case "Return":
      return "退货入库";
    case "InternalReturn":
      return "样品退回";
    case "Inbound":
    default:
      return "采购入库";
  }
}

function getInboundTypeBadgeClass(order: PurchaseOrder) {
  if (isAutoInboundOrderLike(order)) {
    return "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  }
  if (isTransferInboundOrder(order)) {
    return "border-teal-500/25 bg-teal-500/10 text-teal-700 dark:text-teal-300";
  }
  if (order.type === "Return" || order.type === "InternalReturn") {
    return "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400";
  }
  return "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300";
}

function getCleanShortId(id: string): string {
  if (id.startsWith("PO-AUTO-")) {
    return id.slice("PO-AUTO-".length).replace(/^[-\s]+/, "");
  }
  if (id.startsWith("PO-INIT-")) {
    return id.slice("PO-INIT-".length);
  }
  if (id.startsWith("PO-")) {
    const sub = id.slice("PO-".length);
    if (sub.length > 8 && /^\d{8}-\d+$/.test(sub)) {
      return sub.slice(4);
    }
    return sub;
  }
  return id.slice(-6).toUpperCase().replace(/^[-\s]+/, "");
}

function getInboundDisplayAmount(order: PurchaseOrder): number {
  const storedTotal = Number(order.totalAmount) || 0;
  if (storedTotal > 0) {
    return storedTotal;
  }

  return order.items.reduce((sum, item) => {
    const quantity = Number(item.quantity) || 0;
    const costPrice = Number(item.costPrice) || 0;
    return sum + costPrice * quantity;
  }, 0);
}

const formatMoney = (value: number) =>
  `¥${Number(value || 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function HeroMoney({ value }: { value: number }) {
  const [intPart, decPart] = Number(value || 0)
    .toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .split(".");
  return (
    <div className="flex items-baseline font-mono tracking-tight text-foreground">
      <span className="mr-1 text-base font-bold text-muted-foreground/80 sm:text-lg">¥</span>
      <span className="text-3xl font-black tabular-nums sm:text-[34px] leading-none">{intPart}</span>
      <span className="text-sm font-bold tabular-nums text-muted-foreground/75">.{decPart}</span>
    </div>
  );
}

function InboundContent() {
  const { showToast } = useToast();
  const [inbounds, setInbounds] = useState<PurchaseOrder[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrder | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedShop, setSelectedShop] = useState("全部");
  const [selectedInboundType, setSelectedInboundType] = useState(INBOUND_TYPE_ALL);
  const [platformFilter, setPlatformFilter] = useState("全部平台");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const allShopNames = useMemo(() => {
    const names = inbounds.flatMap((p) => [p.shopName, extractTransferSourceShop(p)]).filter(Boolean) as string[];
    return Array.from(new Set(names)).sort();
  }, [inbounds]);

  const extractPlatform = (note: string | undefined | null): string | null => {
    if (!note) return null;
    const match = note.match(/\[([^\[\]]+)导入\]/);
    return match ? match[1] : null;
  };

  const allPlatforms = useMemo(() => {
    const platforms = inbounds.map((p) => extractPlatform(p.note)).filter(Boolean) as string[];
    return Array.from(new Set(platforms)).sort();
  }, [inbounds]);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/purchases?type=Inbound&page=1&pageSize=99999&_ts=" + Date.now());
      if (res.ok) {
        const data = await res.json();
        setInbounds(Array.isArray(data) ? data : data.items || []);
      }
    } catch (error) {
      console.error("Failed to fetch inbound records:", error);
      showToast("加载数据失败", "error");
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  const handleView = (po: PurchaseOrder) => {
    setSelectedOrder(po);
    setIsModalOpen(true);
  };

  // 先按搜索/门店/平台/日期过滤（用于 Hero 4 档类型统计）
  const baseFilteredInbounds = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return inbounds.filter((p) => {
      const matchesSearch =
        !query ||
        p.id.toLowerCase().includes(query) ||
        p.items.some((item) =>
          (item.shopProduct?.name || item.product?.name || item.shopProduct?.productName || "")
            .toLowerCase()
            .includes(query)
        );

      const transferSource = extractTransferSourceShop(p);
      const matchesShop =
        selectedShop === "全部" || p.shopName === selectedShop || (Boolean(transferSource) && transferSource === selectedShop);

      const orderPlatform = extractPlatform(p.note);
      const matchesPlatform = platformFilter === "全部平台" || orderPlatform === platformFilter;

      let matchesDate = true;
      if (startDate || endDate) {
        const orderDate = new Date(p.date);
        const start = startDate ? startOfDay(parseISO(startDate)) : new Date(0);
        const end = endDate ? endOfDay(parseISO(endDate)) : new Date(8640000000000000);
        matchesDate = isWithinInterval(orderDate, { start, end });
      }

      return matchesSearch && matchesShop && matchesPlatform && matchesDate;
    });
  }, [inbounds, searchQuery, selectedShop, platformFilter, startDate, endDate]);

  const filteredInbounds = useMemo(() => {
    if (selectedInboundType === INBOUND_TYPE_ALL) return baseFilteredInbounds;
    return baseFilteredInbounds.filter((p) => resolveInboundCategory(p) === selectedInboundType);
  }, [baseFilteredInbounds, selectedInboundType]);

  const summary = useMemo(() => {
    let totalAmount = 0;
    let totalPieces = 0;
    const byType = {
      Inbound: { count: 0, amount: 0 },
      Transfer: { count: 0, amount: 0 },
      [AUTO_INBOUND_TYPE]: { count: 0, amount: 0 },
      ReturnGroup: { count: 0, amount: 0 },
    };

    for (const po of baseFilteredInbounds) {
      const amt = getInboundDisplayAmount(po);
      const cat = resolveInboundCategory(po);
      byType[cat].count += 1;
      byType[cat].amount += amt;
    }

    for (const po of filteredInbounds) {
      totalAmount += getInboundDisplayAmount(po);
      totalPieces += po.items.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
    }

    return { totalAmount, totalPieces, byType };
  }, [baseFilteredInbounds, filteredInbounds]);

  const totalItems = filteredInbounds.length;
  const totalPages = Math.ceil(totalItems / pageSize);
  const paginatedInbounds = filteredInbounds.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, startDate, endDate, selectedShop, selectedInboundType, platformFilter, pageSize]);

  const heroTypes = [
    {
      key: "Inbound",
      label: "采购入库",
      count: summary.byType.Inbound.count,
      amount: summary.byType.Inbound.amount,
      dot: "bg-sky-500",
      text: "text-sky-600 dark:text-sky-400",
      activeBg: "bg-sky-500/[0.07]",
    },
    {
      key: "Transfer",
      label: "调货入库",
      count: summary.byType.Transfer.count,
      amount: summary.byType.Transfer.amount,
      dot: "bg-teal-500",
      text: "text-teal-600 dark:text-teal-400",
      activeBg: "bg-teal-500/[0.07]",
    },
    {
      key: AUTO_INBOUND_TYPE,
      label: "自动补库存",
      count: summary.byType[AUTO_INBOUND_TYPE].count,
      amount: summary.byType[AUTO_INBOUND_TYPE].amount,
      dot: "bg-amber-500",
      text: "text-amber-600 dark:text-amber-400",
      activeBg: "bg-amber-500/[0.07]",
    },
    {
      key: "ReturnGroup",
      label: "退回入库",
      count: summary.byType.ReturnGroup.count,
      amount: summary.byType.ReturnGroup.amount,
      dot: "bg-rose-500",
      text: "text-rose-600 dark:text-rose-400",
      activeBg: "bg-rose-500/[0.07]",
    },
  ] as const;

  return (
    <div className="space-y-4 sm:space-y-6 pb-20">
      {/* 1. 统一无图标大标题 + 刷新 */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[30px] font-black tracking-tight text-foreground truncate">入库管理</h1>
          <p className="mt-1 hidden sm:block text-xs text-muted-foreground">
            查看采购、调货、自动补库与退回入库明细及对应凭证
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchData()}
          disabled={isLoading}
          className="inline-flex h-9 sm:h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] disabled:opacity-55 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
          title="刷新入库记录"
        >
          <RefreshCw size={14} className={isLoading ? "animate-spin text-sky-500" : "text-muted-foreground"} />
          <span className="hidden sm:inline">刷新记录</span>
        </button>
      </div>

      {/* 2. 旗舰「入库概况」Hero 概览卡 */}
      <section className="rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#111622] sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
            <span className="font-black text-foreground">入库概况</span>
            <span className="text-muted-foreground/50">·</span>
            <span className="font-mono tabular-nums">
              {selectedInboundType === INBOUND_TYPE_ALL ? "全类型统计" : INBOUND_TYPE_OPTIONS.find((o) => o.value === selectedInboundType)?.label}
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            累计 {summary.totalPieces.toLocaleString("zh-CN")} 件
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[260px_minmax(0,1fr)] xl:items-stretch">
          <div className="flex flex-col justify-between rounded-[20px] border border-black/[0.06] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
                <span>入库总金额</span>
                <span className="font-mono text-[11px] tabular-nums text-sky-600 dark:text-sky-400">
                  {totalItems.toLocaleString("zh-CN")} 笔单据
                </span>
              </div>
              <div className="mt-2.5">
                <HeroMoney value={summary.totalAmount} />
              </div>
            </div>
            <p className="mt-4 text-[11px] text-muted-foreground">
              点击右侧分类卡片可快速切换对应入库类型筛选
            </p>
          </div>

          <div className="grid grid-cols-2 overflow-hidden rounded-[20px] border border-black/[0.06] bg-black/[0.015] lg:grid-cols-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
            {heroTypes.map((item, idx) => {
              const active = selectedInboundType === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSelectedInboundType((prev) => (prev === item.key ? INBOUND_TYPE_ALL : item.key))}
                  className={cn(
                    "flex cursor-pointer flex-col justify-between p-3.5 text-left transition-colors sm:p-4",
                    idx < 2 && "border-b border-black/[0.06] lg:border-b-0 dark:border-white/[0.07]",
                    idx % 2 === 0 && "border-r border-black/[0.06] dark:border-white/[0.07]",
                    idx < 3 && "lg:border-r lg:border-black/[0.06] dark:lg:border-white/[0.07]",
                    active ? item.activeBg : "hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                  )}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-muted-foreground">{item.label}</span>
                    <span className={cn("h-2 w-2 rounded-full shrink-0", item.dot)} />
                  </div>
                  <div className="my-2 flex items-baseline gap-1">
                    <span className={cn("font-mono text-2xl font-black tracking-tight tabular-nums leading-none", item.text)}>
                      {item.count.toLocaleString("zh-CN")}
                    </span>
                    <span className="text-[11px] font-medium text-muted-foreground">单</span>
                  </div>
                  <div className="truncate font-mono text-[11px] font-bold tabular-nums text-muted-foreground">
                    {formatMoney(item.amount)}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. 扁平搜索与多维筛选栏（不套外层大边框，无多余重置按钮） */}
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:gap-2.5">
        <div className="relative min-w-0 flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            placeholder="搜索入库单号或商品名称..."
            aria-label="搜索入库记录"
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
              options={[{ value: "全部", label: "全部门店" }, ...allShopNames.map((name) => ({ value: name, label: name }))]}
              placeholder="全部门店"
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedShop !== "全部"
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>

          <div className="h-9.5 sm:h-10 xl:w-32">
            <CustomSelect
              value={platformFilter}
              onChange={setPlatformFilter}
              options={[{ value: "全部平台", label: "全部平台" }, ...allPlatforms.map((name) => ({ value: name, label: name }))]}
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
              value={selectedInboundType}
              onChange={setSelectedInboundType}
              options={INBOUND_TYPE_OPTIONS.map((item) => ({ value: item.value, label: item.label }))}
              placeholder="全部类型"
              searchable={false}
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedInboundType !== INBOUND_TYPE_ALL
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
              placeholder="入库日期"
              className="h-full w-full"
              triggerClassName="h-full w-full rounded-full border border-black/10 bg-white px-3 text-xs font-bold shadow-none hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
            />
          </div>
        </div>
      </div>

      {/* 4. 桌面端实底明细表格 */}
      <div className="hidden md:block overflow-hidden rounded-[28px] border border-black/8 bg-white shadow-xs dark:border-white/10 dark:bg-[#111622]">
        <div className="overflow-auto max-h-[calc(100dvh-280px-env(safe-area-inset-bottom,0px))] custom-scrollbar">
          {isLoading ? (
            <InboundTableSkeleton />
          ) : filteredInbounds.length > 0 ? (
            <table className="w-full min-w-[820px] table-auto border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-black/[0.06] bg-black/[0.015] text-[11px] font-bold text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.02]">
                  <th className="px-5 py-3.5">入库单信息</th>
                  <th className="px-5 py-3.5">包含商品</th>
                  <th className="px-5 py-3.5 text-right">入库金额</th>
                  <th className="px-5 py-3.5 text-center">状态</th>
                  <th className="px-5 py-3.5 text-center">入库时间</th>
                  <th className="w-20 px-5 py-3.5 text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {paginatedInbounds.map((po) => {
                  const serialMatch = po.note?.match(/\[流水号:(.*?)\]/);
                  const cleanId = getCleanShortId(po.id);
                  const serialText = serialMatch && serialMatch[1] !== "无" ? `流水单号 #${serialMatch[1]}` : `#${cleanId}`;
                  const displayAmount = getInboundDisplayAmount(po);
                  const transferSource = extractTransferSourceShop(po);

                  return (
                    <tr
                      key={po.id}
                      className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                    >
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                                getInboundTypeBadgeClass(po)
                              )}
                            >
                              {getInboundTypeLabel(po)}
                            </span>
                            {po.shopName && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                                <Store size={10} className="shrink-0" />
                                <span>{po.shopName}</span>
                              </span>
                            )}
                            {transferSource && (
                              <span
                                className="inline-flex items-center rounded-full border border-teal-500/20 bg-teal-500/10 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-300"
                                title={`从【${transferSource}】调拨入库至【${po.shopName || "目标店"}】`}
                              >
                                调自: {transferSource}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] font-medium text-muted-foreground">{serialText}</span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1.5 max-w-[340px]">
                          {po.items.slice(0, 3).map((item, idx) => (
                            <div
                              key={idx}
                              className="flex max-w-[180px] items-center gap-1.5 rounded-full border border-black/[0.08] bg-black/[0.02] p-0.5 pr-2.5 dark:border-white/[0.08] dark:bg-white/[0.04]"
                              title={item.shopProduct?.name || item.product?.name || item.shopProduct?.productName || ""}
                            >
                              <div className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                                {item.shopProduct?.image || item.product?.image ? (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={item.shopProduct?.image || item.product?.image || ""}
                                    className="h-full w-full object-cover"
                                    alt=""
                                    loading="lazy"
                                  />
                                ) : (
                                  <Package size={10} className="text-muted-foreground/60" />
                                )}
                              </div>
                              <span className="truncate text-[11px] font-medium leading-none text-foreground/85">
                                {item.shopProduct?.name || item.product?.name || item.shopProduct?.productName || "未知商品"}
                              </span>
                              <span className="shrink-0 font-mono text-[11px] font-bold leading-none text-sky-600 dark:text-sky-400">
                                ×{item.quantity}
                              </span>
                            </div>
                          ))}
                          {po.items.length > 3 && (
                            <div className="flex h-6 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 font-mono text-[11px] font-bold text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.05]">
                              +{po.items.length - 3}
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap font-mono text-sm font-black tabular-nums text-foreground">
                        {formatMoney(displayAmount)}
                      </td>

                      <td className="px-5 py-3.5 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          已入库
                        </span>
                      </td>

                      <td className="px-5 py-3.5 text-center whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
                        <div className="inline-flex items-center gap-1.5">
                          <Calendar size={13} className="text-muted-foreground/60" />
                          <span>{formatLocalDateTime(po.date)}</span>
                        </div>
                      </td>

                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleView(po)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:border-sky-500/40 hover:bg-sky-500/10 hover:text-sky-600 dark:border-white/12 dark:bg-white/[0.04] dark:hover:text-sky-400"
                          title="查看详情"
                          aria-label="查看入库单详情"
                        >
                          <Eye size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <EmptyState
              icon={<Package size={36} strokeWidth={1.5} />}
              title="暂无入库记录"
              description={searchQuery ? "没有找到匹配的入库记录。" : "当前条件下暂无入库记录。"}
            />
          )}
        </div>
      </div>

      {/* 5. 移动端独立实底卡片列表（商品摘要保持横向紧凑圆胶囊排布） */}
      <div className="md:hidden">
        {isLoading ? (
          <InboundCardSkeleton />
        ) : paginatedInbounds.length > 0 ? (
          <div className="space-y-3">
            {paginatedInbounds.map((po) => {
              const serialMatch = po.note?.match(/\[流水号:(.*?)\]/);
              const cleanId = getCleanShortId(po.id);
              const shortIdText = serialMatch && serialMatch[1] !== "无" ? `#${serialMatch[1]}` : `#${cleanId}`;
              const displayAmount = getInboundDisplayAmount(po);
              const transferSource = extractTransferSourceShop(po);

              return (
                <div
                  key={po.id}
                  onClick={() => handleView(po)}
                  className="cursor-pointer rounded-[22px] border border-black/8 bg-white p-4 transition-colors hover:border-black/15 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
                >
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full border px-2 py-0.5 text-[10.5px] font-bold",
                          getInboundTypeBadgeClass(po)
                        )}
                      >
                        {getInboundTypeLabel(po)}
                      </span>
                      {po.shopName && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.5 text-[10.5px] font-bold text-sky-700 dark:text-sky-300">
                          <Store size={10} className="shrink-0" />
                          <span>{po.shopName}</span>
                        </span>
                      )}
                      {transferSource && (
                        <span className="inline-flex items-center rounded-full border border-teal-500/20 bg-teal-500/10 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-300">
                          调自: {transferSource}
                        </span>
                      )}
                      <span className="inline-flex items-center rounded-full border border-black/[0.08] bg-black/[0.03] px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.05]">
                        {shortIdText}
                      </span>
                    </div>
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      已入库
                    </span>
                  </div>

                  {/* 横向紧凑圆胶囊商品摘要 */}
                  <div className="mb-3 flex flex-wrap gap-1.5 rounded-2xl border border-black/[0.06] bg-black/[0.015] p-2.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
                    {po.items.slice(0, 4).map((item, idx) => (
                      <div
                        key={idx}
                        className="flex max-w-[165px] items-center gap-1.5 rounded-full border border-black/[0.08] bg-white p-0.5 pr-2 dark:border-white/[0.08] dark:bg-[#111622]"
                        title={item.shopProduct?.name || item.product?.name || item.shopProduct?.productName || ""}
                      >
                        <div className="flex h-4.5 w-4.5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                          {item.shopProduct?.image || item.product?.image ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={item.shopProduct?.image || item.product?.image || ""}
                              className="h-full w-full object-cover"
                              alt=""
                              loading="lazy"
                            />
                          ) : (
                            <Package size={9} className="text-muted-foreground/60" />
                          )}
                        </div>
                        <span className="truncate text-[10.5px] font-medium leading-none text-foreground/85">
                          {item.shopProduct?.name || item.product?.name || item.shopProduct?.productName || "未知商品"}
                        </span>
                        <span className="shrink-0 font-mono text-[10.5px] font-bold leading-none text-sky-600 dark:text-sky-400">
                          ×{item.quantity}
                        </span>
                      </div>
                    ))}
                    {po.items.length > 4 && (
                      <div className="flex h-5.5 items-center justify-center rounded-full border border-black/[0.08] bg-white px-2 font-mono text-[10px] font-bold text-muted-foreground dark:border-white/[0.08] dark:bg-[#111622]">
                        +{po.items.length - 4}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between border-t border-black/[0.06] pt-2.5 dark:border-white/[0.06]">
                    <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                      <Calendar size={11} className="text-muted-foreground/65" />
                      <span>{formatLocalDateTime(po.date)}</span>
                    </div>
                    <div className="flex items-baseline gap-1 font-mono text-sm font-black tabular-nums text-foreground">
                      <span className="font-sans text-[10px] font-normal text-muted-foreground">金额</span>
                      <span>{formatMoney(displayAmount)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-[24px] border border-black/8 bg-white p-4 dark:border-white/10 dark:bg-[#111622]">
            <EmptyState
              icon={<Package size={36} strokeWidth={1.5} />}
              title="暂无入库记录"
              description="当前条件下暂时没有入库数据。"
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

      <PurchaseOrderModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialData={selectedOrder}
        onSubmit={() => {}}
        readOnly={true}
        defaultType="Inbound"
      />
    </div>
  );
}

export default function InboundPage() {
  return (
    <Suspense fallback={<div className="flex h-[50dvh] items-center justify-center text-xs text-muted-foreground">加载中...</div>}>
      <InboundContent />
    </Suspense>
  );
}
