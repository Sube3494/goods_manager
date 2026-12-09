"use client";

import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  X,
  Package,
  LayoutGrid,
  List,
  Loader2,
  Tag,
  CheckCircle2,
} from "lucide-react";
import { useDebounce } from "@/hooks/useDebounce";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { cn } from "@/lib/utils";

export interface MeituanCandidateItem {
  id: string;
  batchId: string;
  meituanSkuId: string;
  meituanSpuId?: string | null;
  name: string;
  spec?: string | null;
  barcode?: string | null;
  price?: number | null;
  imageUrl?: string | null;
  status: string;
  bindProduct?: {
    id: string;
    name: string;
    sku: string | null;
  } | null;
}

interface ImportBatch {
  id: string;
  fileName: string;
  totalCount: number;
  matchedCount: number;
}

interface MeituanProductSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetProduct: {
    id: string;
    name: string;
    sku: string | null;
    image?: string | null;
  } | null;
  batches: ImportBatch[];
  currentBatchId?: string;
  platform?: string;
  platformLabel?: string;
  onSelect: (item: MeituanCandidateItem) => void;
}

export function MeituanProductSelectionModal({
  isOpen,
  onClose,
  targetProduct,
  batches,
  currentBatchId = "ALL",
  platform = "meituan",
  platformLabel = "美团",
  onSelect,
}: MeituanProductSelectionModalProps) {
  const [selectedBatchId, setSelectedBatchId] = useState(currentBatchId);
  const isMeituan = platform === "meituan";
  const batchId = isMeituan ? currentBatchId : selectedBatchId;
  const currentFile = batches.find((batch) => batch.id === currentBatchId);
  const [filterStatus, setFilterStatus] = useState<"ALL" | "UNBOUND" | "BOUND">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 250);
  const [results, setResults] = useState<MeituanCandidateItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && targetProduct) {
      setSearchQuery(targetProduct.name || "");
      setSelectedBatchId(currentBatchId);
      setFilterStatus("ALL");
      const focusTimer = setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 100);
      return () => clearTimeout(focusTimer);
    }
  }, [isOpen, targetProduct, currentBatchId]);

  useEffect(() => {
    if (!isOpen || (isMeituan && batchId === "ALL")) return;
    const controller = new AbortController();
    const searchMeituan = async () => {
      try {
        setLoading(true);
        setResults([]);
        const params = new URLSearchParams();
        if (debouncedSearch.trim()) params.append("query", debouncedSearch.trim());
        if (batchId && batchId !== "ALL") params.append("batchId", batchId);
        params.append("platform", platform);
        if (filterStatus !== "ALL") params.append("filterStatus", filterStatus);

        const res = await fetch(
          `/api/meituan-mapping/search-meituan-pool?${params.toString()}`,
          { signal: controller.signal, cache: "no-store" }
        );
        if (res.ok) {
          const data = await res.json();
          if (!controller.signal.aborted) setResults(data.items || []);
        }
      } catch (err) {
        if (!controller.signal.aborted) console.error("搜索美团数据池失败", err);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void searchMeituan();
    return () => controller.abort();
  }, [isOpen, debouncedSearch, batchId, filterStatus, isMeituan, platform]);

  if (typeof document === "undefined" || !isOpen || !targetProduct) return null;

  const visibleResults = isMeituan ? results.filter((item) => item.batchId === batchId) : results;

  return createPortal(
    <div
      className="fixed inset-0 z-[10015] flex items-center justify-center bg-black/55 p-3 sm:p-6 overflow-hidden"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col w-full max-w-5xl h-[88vh] max-h-[88vh] rounded-[28px] border border-black/10 dark:border-white/12 bg-white dark:bg-[#111622] shadow-2xl overflow-hidden"
      >
        {/* 1. 顶部 Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Tag className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-black text-foreground">
                  挑选{platformLabel}商品进行配对
                </h3>
                <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20">
                  <span className="truncate max-w-[200px]">目标: {targetProduct.name}</span>
                  {targetProduct.sku && (
                    <span className="font-mono opacity-80">({targetProduct.sku})</span>
                  )}
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                从已导入的{platformLabel}数据池中挑选商品，点击直接将{platformLabel}商品 ID 赋给当前系统商品
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 2. 工具栏 */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-3 border-b border-black/[0.06] dark:border-white/[0.07] bg-black/[0.015] dark:bg-white/[0.02] shrink-0">
          {/* 搜索框 */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`搜索${platformLabel}品名 / ID / 条形码...`}
              className="w-full pl-9 pr-8 h-9.5 text-xs sm:text-sm rounded-full bg-white dark:bg-white/[0.04] border border-black/10 dark:border-white/12 focus:outline-none focus:border-sky-500/50 text-foreground transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground rounded-full cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* 批次选择 */}
          {isMeituan ? (
            <span className="max-w-52 truncate text-xs font-bold text-muted-foreground" title={currentFile?.fileName}>
              {currentFile?.fileName || "当前导入文件"}
            </span>
          ) : (
            <div className="w-44 sm:w-52 h-9.5">
              <CustomSelect
                value={selectedBatchId}
                onChange={setSelectedBatchId}
                options={[
                  { value: "ALL", label: "全部导入数据" },
                  ...batches.map((b) => ({
                    value: b.id,
                    label: b.fileName,
                  })),
                ]}
                placeholder="筛选数据批次"
                triggerClassName="h-9.5 rounded-full bg-white dark:bg-white/[0.04] border border-black/10 dark:border-white/12 px-3.5 text-xs font-bold text-foreground truncate"
              />
            </div>
          )}

          {/* 配对分类分段胶囊 */}
          <div className="inline-flex h-9 items-center gap-0.5 p-[3px] bg-black/[0.04] dark:bg-white/[0.05] rounded-full border border-black/8 dark:border-white/10 shrink-0">
            {(
              [
                { key: "ALL", label: "全部" },
                { key: "UNBOUND", label: "未配对" },
                { key: "BOUND", label: "已配对" },
              ] as const
            ).map((tab) => {
              const isActive = filterStatus === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterStatus(tab.key)}
                  className={cn(
                    "inline-flex h-full items-center px-3 rounded-full text-xs font-bold transition-colors cursor-pointer",
                    isActive
                      ? "bg-foreground text-background dark:bg-white dark:text-black"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* 视图切换 */}
          <div className="inline-flex h-9 items-center gap-0.5 p-[3px] bg-black/[0.04] dark:bg-white/[0.05] rounded-full border border-black/8 dark:border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              title="大图网格"
              className={cn(
                "inline-flex h-full items-center gap-1.5 px-3 rounded-full text-xs font-bold transition-colors cursor-pointer",
                viewMode === "grid"
                  ? "bg-foreground text-background dark:bg-white dark:text-black"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">大图</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              title="列表视图"
              className={cn(
                "inline-flex h-full items-center gap-1.5 px-3 rounded-full text-xs font-bold transition-colors cursor-pointer",
                viewMode === "list"
                  ? "bg-foreground text-background dark:bg-white dark:text-black"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <List className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">列表</span>
            </button>
          </div>
        </div>

        {/* 3. 候选商品展示区 */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 custom-scrollbar">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 text-muted-foreground gap-3">
              <Loader2 className="h-7 w-7 animate-spin text-sky-500" />
              <p className="text-xs font-bold">正在检索{platformLabel}候选数据池...</p>
            </div>
          ) : visibleResults.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center space-y-2.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-muted-foreground">
                <Package className="h-6 w-6 opacity-50" />
              </div>
              <div>
                <h4 className="text-sm font-black text-foreground">
                  未在{platformLabel}候选池中找到匹配的商品
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  可以尝试修改上方搜索关键词，或切换“全部 / 未配对”筛选
                </p>
              </div>
            </div>
          ) : viewMode === "grid" ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {visibleResults.map((item) => {
                const isBound = item.status === "BOUND" && item.bindProduct;
                return (
                  <div
                    key={item.id}
                    onClick={() => onSelect(item)}
                    className={cn(
                      "group relative flex flex-col overflow-hidden rounded-2xl border transition-colors cursor-pointer text-left",
                      isBound
                        ? "border-emerald-500/30 bg-emerald-500/[0.03] dark:bg-emerald-500/[0.05]"
                        : "border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-white/[0.02] hover:border-sky-500/45"
                    )}
                  >
                    <div className="relative aspect-square w-full overflow-hidden bg-black/[0.03] dark:bg-white/[0.04] border-b border-black/[0.06] dark:border-white/[0.06]">
                      {item.imageUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                          <Package className="h-9 w-9 opacity-30" />
                        </div>
                      )}

                      {item.price !== undefined && item.price !== null && (
                        <div className="absolute bottom-2 left-2 px-2.5 py-0.5 rounded-full bg-black/80 text-white font-mono text-xs font-bold tabular-nums">
                          ¥{item.price}
                        </div>
                      )}

                      {isBound ? (
                        <div className="absolute top-2 right-2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>已配对</span>
                        </div>
                      ) : (
                        <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/70 text-white/90 text-[10px] font-bold">
                          待配对
                        </div>
                      )}
                    </div>

                    <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                      <div>
                        <h4 className="font-bold text-xs sm:text-sm text-foreground line-clamp-2 leading-snug">
                          {item.name}
                        </h4>
                        {item.spec && (
                          <span className="inline-block text-[10px] font-bold bg-black/[0.04] dark:bg-white/[0.08] px-2 py-0.5 rounded-full text-muted-foreground mt-1">
                            {item.spec}
                          </span>
                        )}
                      </div>

                      <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] space-y-1">
                        {isBound ? (
                          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold truncate">
                            已绑定: {item.bindProduct?.name} ({item.bindProduct?.sku || "无SKU"})
                          </p>
                        ) : (
                          <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                            <span className="font-mono font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded-full text-[10px] truncate">
                              ID: {item.meituanSkuId}
                            </span>
                            <span className="text-[11px] font-bold text-sky-600 dark:text-sky-400 shrink-0">
                              选用 →
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              {visibleResults.map((item) => {
                const isBound = item.status === "BOUND" && item.bindProduct;
                return (
                  <div
                    key={item.id}
                    onClick={() => onSelect(item)}
                    className={cn(
                      "group flex items-center justify-between gap-4 p-3 sm:p-3.5 rounded-2xl border transition-colors cursor-pointer text-left",
                      isBound
                        ? "border-emerald-500/30 bg-emerald-500/[0.03] dark:bg-emerald-500/[0.05]"
                        : "border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-white/[0.02] hover:border-sky-500/45"
                    )}
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
                      <div className="relative h-12 w-12 shrink-0 rounded-xl overflow-hidden bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08]">
                        {item.imageUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                            <Package className="h-5 w-5 opacity-35" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-foreground">
                            {item.name}
                          </span>
                          {item.spec && (
                            <span className="text-[10px] font-bold bg-black/[0.04] dark:bg-white/[0.08] px-2 py-0.5 rounded-full text-muted-foreground">
                              {item.spec}
                            </span>
                          )}
                          {isBound && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>已配对: {item.bindProduct?.name}</span>
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5 text-xs text-muted-foreground flex-wrap">
                          <span className="font-mono font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded-full text-[11px]">
                            ID: {item.meituanSkuId}
                          </span>
                          {item.barcode && (
                            <span className="font-mono text-[11px]">
                              条码: {item.barcode}
                            </span>
                          )}
                          {item.price !== undefined && item.price !== null && (
                            <span className="font-mono font-bold tabular-nums text-foreground">
                              ¥{item.price}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={cn(
                        "px-4 h-8.5 rounded-full text-xs font-bold transition-opacity shrink-0 cursor-pointer hover:opacity-90",
                        isBound
                          ? "bg-emerald-600 text-white"
                          : "bg-foreground text-background dark:bg-white dark:text-black"
                      )}
                    >
                      {isBound ? "重新关联" : "选择此项"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
