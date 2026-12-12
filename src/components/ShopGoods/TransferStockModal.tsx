"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import Image from "next/image";
import {
  X,
  ArrowRightLeft,
  Store,
  Package,
  AlertCircle,
  Clock,
  History,
  CheckCircle,
  Loader2,
  Search,
  Check,
  PlusCircle,
  Layers,
  SlidersHorizontal,
  ArrowLeft,
  Minus,
  Plus,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useDebounce } from "@/hooks/useDebounce";
import { cn } from "@/lib/utils";

export interface TransferItem {
  id: string; // shopProductId
  name: string;
  sku?: string | null;
  image?: string | null;
  stock: number;
  shopId: string;
  shopName: string;
  productId?: string | null;
  costPrice?: number;
}

interface TransferRecordItem {
  id: string;
  productName: string;
  sku?: string | null;
  quantity: number;
  shippingFee?: number | null;
  sourceCostPrice?: number | null;
  targetCostPrice?: number | null;
  remark?: string | null;
  createdAt: string;
  sourceShop?: { id: string; name: string };
  targetShop?: { id: string; name: string };
  user?: { id: string; name?: string; email: string };
}

export interface TargetProductOption {
  id: string; // shopProductId
  name: string;
  sku?: string | null;
  stock: number;
  image?: string | null;
  productId?: string | null;
  costPrice?: number;
}

interface TransferBatch {
  id: string;
  orderId: string;
  date: string;
  costPrice: number;
  available: number;
}

const batchDateFormatter = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

interface TransferStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: TransferItem | null;
  shops: Array<{
    id: string;
    name: string;
    libraryId?: string | null;
    library?: { id: string; name: string } | null;
  }>;
  onSuccess?: (result: {
    shopProductId: string;
    sourceStock: number;
    quantity: number;
    targetShopName: string;
  }) => void;
}

function resolveImageUrl(url?: string | null): string {
  if (!url) return "";
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("data:")) return trimmed;
  if (trimmed.startsWith("/api/uploads/")) return trimmed;
  if (trimmed.startsWith("api/uploads/")) return `/${trimmed}`;
  let clean = trimmed;
  if (clean.startsWith("/uploads/")) clean = clean.substring(9);
  else if (clean.startsWith("uploads/")) clean = clean.substring(8);
  else if (clean.startsWith("/")) clean = clean.substring(1);
  return `/api/uploads/${clean}`;
}

export function TransferStockModal({
  isOpen,
  onClose,
  item,
  shops,
  onSuccess,
}: TransferStockModalProps) {
  const { showToast } = useToast();

  // 页面滚动锁
  useEffect(() => {
    if (isOpen) {
      const originalStyle = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalStyle;
      };
    }
  }, [isOpen]);

  // 目标店铺与接收商品状态
  const [targetShopId, setTargetShopId] = useState("");
  const [targetProduct, setTargetProduct] = useState<TargetProductOption | null>(null);
  const [isMatchingTarget, setIsMatchingTarget] = useState(false);
  const [isPickerMode, setIsPickerMode] = useState(false);

  // 目标店铺商品搜索
  const [productSearchQuery, setProductSearchQuery] = useState("");
  const debouncedSearchQuery = useDebounce(productSearchQuery, 300);
  const [searchedProducts, setSearchedProducts] = useState<TargetProductOption[]>([]);
  const [isSearchingProducts, setIsSearchingProducts] = useState(false);

  // 调拨数量
  const [purchaseBatchId, setPurchaseBatchId] = useState("");
  const [batches, setBatches] = useState<TransferBatch[]>([]);
  const [batchStatus, setBatchStatus] = useState<"loading" | "ready" | "error">("loading");
  const [batchReload, setBatchReload] = useState(0);
  const [quantity, setQuantity] = useState<string>("1");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 成本与运费核算状态
  const [shippingFee, setShippingFee] = useState<string>("");

  // 历史流水查看
  const [showHistory, setShowHistory] = useState(false);
  const [historyRecords, setHistoryRecords] = useState<TransferRecordItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // 候选目标店铺（排除源店铺）
  const candidateShops = useMemo(() => {
    if (!item?.shopId) return [];
    return shops.filter((s) => s.id !== item.shopId);
  }, [shops, item?.shopId]);

  // 每次打开弹窗初始化状态
  useEffect(() => {
    if (isOpen && item) {
      if (candidateShops.length > 0) {
        setTargetShopId(candidateShops[0].id);
      } else {
        setTargetShopId("");
      }
      setTargetProduct(null);
      setIsPickerMode(false);
      setProductSearchQuery("");
      setQuantity(item.stock > 0 ? "1" : "0");
      setPurchaseBatchId("");
      setBatches([]);
      setBatchStatus("loading");
      setShippingFee("");
      setShowHistory(false);
      setHistoryRecords([]);
    }
  }, [isOpen, item, candidateShops]);

  // 自动对齐匹配目标店铺的商品
  useEffect(() => {
    if (!isOpen || !item || !targetShopId) return;

    let isCancelled = false;
    const matchTargetProduct = async () => {
      setIsMatchingTarget(true);
      try {
        const keyword = item.name.trim().slice(0, 15);
        const res = await fetch(
          `/api/shops/${targetShopId}/products?search=${encodeURIComponent(keyword)}&pageSize=30`
        );
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        const candidateItems: Array<{
          id: string;
          name?: string | null;
          productName?: string | null;
          sku?: string | null;
          stock?: number | null;
          image?: string | null;
          productImage?: string | null;
          productId?: string | null;
          costPrice?: number | null;
        }> = Array.isArray(data?.items) ? data.items : [];

        if (isCancelled) return;

        let matched = null;
        if (item.productId) {
          matched = candidateItems.find((p) => p.productId === item.productId);
        }
        if (!matched && item.sku) {
          matched = candidateItems.find((p) => p.sku === item.sku);
        }
        if (!matched) {
          matched = candidateItems.find(
            (p) => (p.name || p.productName || "").trim() === item.name.trim()
          );
        }

        if (matched) {
          setTargetProduct({
            id: matched.id,
            name: matched.name || matched.productName || "未命名商品",
            sku: matched.sku,
            stock: Number(matched.stock) || 0,
            image: matched.image || matched.productImage,
            productId: matched.productId,
            costPrice: matched.costPrice ?? undefined,
          });
        } else {
          setTargetProduct(null);
        }
      } catch (err) {
        console.error("智能匹配目标店铺商品失败:", err);
      } finally {
        if (!isCancelled) {
          setIsMatchingTarget(false);
        }
      }
    };

    void matchTargetProduct();

    return () => {
      isCancelled = true;
    };
  }, [isOpen, item, targetShopId]);

  // 检索目标店铺全部商品
  useEffect(() => {
    if (!isOpen || !targetShopId || !isPickerMode) return;

    let isCancelled = false;
    const searchTargetProducts = async () => {
      setIsSearchingProducts(true);
      try {
        const query = debouncedSearchQuery.trim();
        const res = await fetch(
          `/api/shops/${targetShopId}/products?search=${encodeURIComponent(query)}&pageSize=50`
        );
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        const list: Array<{
          id: string;
          name?: string | null;
          productName?: string | null;
          sku?: string | null;
          stock?: number | null;
          image?: string | null;
          productImage?: string | null;
          productId?: string | null;
          costPrice?: number | null;
        }> = Array.isArray(data?.items) ? data.items : [];

        if (isCancelled) return;

        setSearchedProducts(
          list.map((p) => ({
            id: p.id,
            name: p.name || p.productName || "未命名商品",
            sku: p.sku,
            stock: Number(p.stock) || 0,
            image: p.image || p.productImage,
            productId: p.productId,
            costPrice: p.costPrice ?? undefined,
          }))
        );
      } catch (err) {
        console.error("搜索目标店铺商品异常:", err);
      } finally {
        if (!isCancelled) {
          setIsSearchingProducts(false);
        }
      }
    };

    void searchTargetProducts();

    return () => {
      isCancelled = true;
    };
  }, [isOpen, targetShopId, isPickerMode, debouncedSearchQuery]);

  // 加载该商品调拨历史
  const fetchHistory = useCallback(async () => {
    if (!item?.shopId || !item?.id) return;
    setIsLoadingHistory(true);
    try {
      const res = await fetch(`/api/shops/${item.shopId}/transfer?shopProductId=${item.id}&limit=20`);
      if (res.ok) {
        const data = await res.json();
        setHistoryRecords(data.records || []);
      }
    } catch (e) {
      console.error("加载调拨记录异常:", e);
    } finally {
      setIsLoadingHistory(false);
    }
  }, [item?.shopId, item?.id]);

  useEffect(() => {
    if (isOpen && showHistory) {
      void fetchHistory();
    }
  }, [isOpen, showHistory, fetchHistory]);

  const sourceProductId = item?.id;
  const sourceShopId = item?.shopId;
  useEffect(() => {
    if (!isOpen || !sourceProductId || !sourceShopId) return;

    const controller = new AbortController();
    const params = new URLSearchParams({ view: "batches", shopProductId: sourceProductId });
    fetch(`/api/shops/${sourceShopId}/transfer?${params}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("获取入库批次失败");
        const data = await response.json();
        if (controller.signal.aborted) return;
        setBatches(data.batches);
        setBatchStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setBatchStatus("error");
      });

    return () => controller.abort();
  }, [isOpen, sourceProductId, sourceShopId, item, candidateShops, batchReload]);

  const selectedBatch = batchStatus === "ready" ? batches.find((batch) => batch.id === purchaseBatchId) : undefined;
  const stock = item?.stock ?? 0;
  const maxStock = selectedBatch ? Math.min(stock, selectedBatch.available) : stock;
  const numQuantity = Number(quantity) || 0;
  const isQuantityValid = Number.isInteger(numQuantity) && numQuantity > 0 && numQuantity <= maxStock && (!purchaseBatchId || !!selectedBatch);

  // 成本与运费计算（总运费与单件分摊）
  const sourceCost = selectedBatch?.costPrice ?? (Number(item?.costPrice) || 0);
  const numShippingFee = Math.max(0, Number(shippingFee) || 0); // 本次调拨整单总运费
  const unitShippingFee = numQuantity > 0 ? numShippingFee / numQuantity : 0; // 单件分摊运费
  // 单件自动核算到岸采购成本（原进价 + 单件分摊运费）
  const inboundUnitCost = Math.round((sourceCost + unitShippingFee) * 100) / 100;
  // 调拨整单总货值（含运费）
  const totalInboundAmount = Math.round((sourceCost * numQuantity + numShippingFee) * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;

    if (!targetShopId) {
      showToast("请选择接收商品的目标店铺", "error");
      return;
    }

    if (maxStock <= 0) {
      showToast("当前商品可用库存为 0，无法调拨", "error");
      return;
    }

    if (!isQuantityValid) {
      showToast(`调拨数量须介于 1 到 ${maxStock} 件之间`, "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/shops/${item.shopId}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopProductId: item.id,
          targetShopId,
          targetShopProductId: targetProduct ? targetProduct.id : undefined,
          quantity: numQuantity,
          shippingFee: numShippingFee,
          purchaseBatchId: selectedBatch?.id,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok) {
        throw new Error(data?.error || "调拨处理失败");
      }

      showToast(data?.message || "库存调拨成功", "success");

      const targetShop = shops.find((s) => s.id === targetShopId);
      if (onSuccess) {
        onSuccess({
          shopProductId: item.id,
          sourceStock: data?.data?.sourceStock ?? stock - numQuantity,
          quantity: numQuantity,
          targetShopName: targetShop?.name || "目标店铺",
        });
      }

      onClose();
    } catch (error) {
      const msg = error instanceof Error ? error.message : "调拨失败";
      showToast(msg, "error");
      if (purchaseBatchId) {
        setBatchStatus("loading");
        setBatchReload((value) => value + 1);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (isPickerMode) {
        setIsPickerMode(false);
        return;
      }
      if (showHistory) {
        setShowHistory(false);
        return;
      }
      if (!isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isPickerMode, showHistory, isSubmitting, onClose]);

  if (typeof window === "undefined" || !isOpen || !item) return null;

  const sourceShop = shops.find((s) => s.id === item.shopId);
  const selectedTargetShop = shops.find((s) => s.id === targetShopId);
  const isCrossLibrary = Boolean(
    sourceShop?.libraryId &&
    selectedTargetShop?.libraryId &&
    sourceShop.libraryId !== selectedTargetShop.libraryId
  );
  const imageUrl = resolveImageUrl(item.image);
  const targetImage = resolveImageUrl(targetProduct?.image);
  const selectStyle = "h-11 w-full rounded-xl border border-black/10 bg-black/[0.02] px-3 text-xs font-medium dark:border-white/10 dark:bg-white/[0.045]";

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-60000 flex items-center justify-center p-3 sm:p-5">
        {/* 背景遮罩 */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 bg-black/55"
          onClick={() => {
            if (!isSubmitting) onClose();
          }}
        />

        {/* 弹窗主体 */}
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          transition={{ duration: 0.16 }}
          className="relative z-10 flex max-h-[94dvh] sm:max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
        >
          {/* 顶栏 */}
          <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6 shrink-0">
            {isPickerMode ? (
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setIsPickerMode(false)}
                  className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 transition-colors hover:bg-sky-500/18 dark:text-sky-400"
                  title="返回调拨表单"
                >
                  <ArrowLeft size={16} />
                </button>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-black text-foreground truncate">选择接收商品</h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground truncate hidden sm:block">
                    对应到【{selectedTargetShop?.name}】中的商品条目
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                  <ArrowRightLeft size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold tracking-tight text-foreground">跨门店调拨</h3>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {item.shopName}
                    {!showHistory && selectedTargetShop && <span> → {selectedTargetShop.name}</span>}
                  </p>
                </div>
              </div>
            )}
            <div className="flex items-center gap-1.5 shrink-0">
              {isPickerMode ? (
                <button
                  type="button"
                  onClick={() => setIsPickerMode(false)}
                  className="flex h-8.5 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full bg-foreground px-3.5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
                >
                  <ArrowLeft size={13} />
                  <span>返回</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowHistory(!showHistory);
                    setIsPickerMode(false);
                  }}
                  className={cn(
                    "flex h-8.5 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-3 text-xs font-bold transition-colors",
                    showHistory
                      ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                      : "border-black/10 bg-white text-muted-foreground hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                  )}
                  title="查看调拨历史"
                >
                  <History size={13} />
                  <span>{showHistory ? "返回" : "流水明细"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                aria-label="关闭弹窗"
                className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* 弹窗内容主体 */}
          {showHistory ? (
            /* 调拨历史明细视图 */
            <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 space-y-3 overscroll-contain custom-scrollbar">
              <div className="flex items-center justify-between pb-1">
                <span className="flex items-center gap-1.5 text-xs font-black tracking-wide text-muted-foreground">
                  <Clock size={13} className="text-sky-600 dark:text-sky-400" />
                  <span>最近调拨记录</span>
                </span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">共 {historyRecords.length} 笔记录</span>
              </div>

              {isLoadingHistory ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
                  <Loader2 size={22} className="animate-spin text-sky-500" />
                  <span className="text-xs font-medium">正在拉取调拨流水...</span>
                </div>
              ) : historyRecords.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/12 p-6 py-16 text-center text-muted-foreground dark:border-white/15">
                  <Clock size={28} className="opacity-35 mb-2" />
                  <p className="text-sm font-bold text-foreground">暂无该商品的调拨记录</p>
                  <p className="text-xs text-muted-foreground mt-1">调拨成功后，系统会自动在此生成可溯源的流水明细</p>
                </div>
              ) : (
                historyRecords.map((rec) => {
                  const isOut = rec.sourceShop?.id === item.shopId;
                  return (
                    <div
                      key={rec.id}
                      className="space-y-1.5 rounded-2xl border border-black/[0.08] bg-black/[0.015] p-3.5 text-xs transition-colors dark:border-white/[0.08] dark:bg-white/[0.02]"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-bold">
                          <span
                            className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-bold",
                              isOut
                                ? "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                                : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                            )}
                          >
                            {isOut ? "调出" : "调入"}
                          </span>
                          <span className="text-foreground">
                            {rec.sourceShop?.name || "未知"} → {rec.targetShop?.name || "未知"}
                          </span>
                        </div>
                        <span className="font-mono text-sm font-bold tabular-nums text-sky-600 dark:text-sky-400">
                          {rec.quantity} 件
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground font-medium truncate">
                        流转商品：{rec.productName}
                      </div>
                      {((rec.shippingFee !== undefined && rec.shippingFee !== null && rec.shippingFee > 0) || (rec.targetCostPrice !== undefined && rec.targetCostPrice !== null)) && (
                        <div className="flex flex-wrap items-center gap-1.5 py-0.5">
                          {rec.shippingFee !== undefined && rec.shippingFee !== null && rec.shippingFee > 0 && (
                            <span className="rounded-full bg-sky-500/10 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-sky-700 dark:text-sky-300">
                              整单运费: ¥{rec.shippingFee}
                              {rec.quantity > 1 && (
                                <span className="opacity-80 font-normal ml-1">
                                  (均摊 ¥{(rec.shippingFee / rec.quantity).toFixed(2)}/件)
                                </span>
                              )}
                            </span>
                          )}
                          {rec.targetCostPrice !== undefined && rec.targetCostPrice !== null && (
                            <span className="rounded-full bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-amber-700 dark:text-amber-300">
                              到岸采购价: ¥{rec.targetCostPrice}/件
                              {rec.sourceCostPrice !== undefined && rec.sourceCostPrice !== null && (
                                <span className="text-muted-foreground font-normal ml-1">
                                  (原进价 ¥{rec.sourceCostPrice}{rec.shippingFee ? ` + 均摊运费 ¥${(rec.shippingFee / rec.quantity).toFixed(2)}` : ""})
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      )}
                      <div className="flex items-center justify-between pt-0.5 text-[11px] text-muted-foreground">
                        <span className="font-mono tabular-nums">{new Date(rec.createdAt).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                        {rec.user?.name && <span>经办人: {rec.user.name}</span>}
                      </div>
                      {rec.remark && (
                        <p className="mt-1 rounded-xl bg-black/[0.04] px-2.5 py-1.5 text-[11px] text-muted-foreground dark:bg-white/[0.04]">
                          备注: {rec.remark}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          ) : isPickerMode ? (
            /* 检索并更换目标商品视图 */
            <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 space-y-4 overscroll-contain custom-scrollbar">
                <div className="relative">
                  <Search size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="输入目标店铺中的商品名称、SKU或商品编码搜索..."
                    value={productSearchQuery}
                    onChange={(e) => setProductSearchQuery(e.target.value)}
                    autoFocus
                    className="h-11 w-full min-w-0 rounded-xl border border-black/10 bg-white pl-9.5 pr-9 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sky-500/50 transition-colors dark:border-white/12 dark:bg-white/[0.04]"
                  />
                  {productSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setProductSearchQuery("")}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {/* 选项 1：作为全新商品上架 */}
                <div
                  onClick={() => {
                    setTargetProduct(null);
                    setIsPickerMode(false);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-between rounded-2xl border p-3.5 transition-colors",
                    targetProduct === null
                      ? "border-sky-500/45 bg-sky-500/[0.06]"
                      : "border-dashed border-black/15 hover:bg-black/[0.02] dark:border-white/15 dark:hover:bg-white/[0.03]"
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      <PlusCircle size={18} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                        <span>在【{selectedTargetShop?.name}】作为新商品上架</span>
                        <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          新建条目
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        目标店尚未铺过此货时选此项，调拨后将自动完成上架并入库
                      </p>
                    </div>
                  </div>
                  {targetProduct === null && <Check size={17} className="text-sky-600 dark:text-sky-400 shrink-0 mr-1" />}
                </div>

                {/* 选项列表：B 店已存在的商品 */}
                <div className="space-y-2">
                  <span className="flex items-center gap-1.5 px-1 text-xs font-black tracking-wide text-muted-foreground">
                    <Package size={13} className="text-sky-600 dark:text-sky-400" />
                    <span>目标店铺已有商品 (<span className="font-mono tabular-nums">{searchedProducts.length}</span>)</span>
                  </span>

                  {isSearchingProducts ? (
                    <div className="flex items-center justify-center py-10 text-muted-foreground gap-2 text-xs">
                      <Loader2 size={15} className="animate-spin text-sky-500" />
                      <span>正在搜索目标店铺商品...</span>
                    </div>
                  ) : searchedProducts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-black/12 py-8 text-center text-xs text-muted-foreground dark:border-white/15">
                      没有找到符合条件的商品，您可以直接选择上方的“作为新商品上架”
                    </div>
                  ) : (
                    searchedProducts.map((p) => {
                      const isSelected = targetProduct?.id === p.id;
                      const pImg = resolveImageUrl(p.image);
                      return (
                        <div
                          key={p.id}
                          onClick={() => {
                            setTargetProduct(p);
                            setIsPickerMode(false);
                          }}
                          className={cn(
                            "flex cursor-pointer items-center justify-between rounded-2xl border p-3 transition-colors",
                            isSelected
                              ? "border-sky-500/45 bg-sky-500/[0.06]"
                              : "border-black/[0.07] bg-black/[0.015] hover:bg-black/[0.03] dark:border-white/[0.07] dark:bg-white/[0.02] dark:hover:bg-white/[0.04]"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                              {pImg ? (
                                <Image src={pImg} alt={p.name} fill className="object-cover" sizes="40px" unoptimized />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                                  <Package size={15} />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-xs text-foreground truncate">{p.name}</div>
                              <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground">
                                {p.sku && <span className="font-mono">商品编码: {p.sku}</span>}
                                <span>当前库存: <strong className="font-mono font-bold tabular-nums text-foreground">{p.stock}</strong> 件</span>
                              </div>
                            </div>
                          </div>
                          {isSelected && <Check size={17} className="text-sky-600 dark:text-sky-400 shrink-0 ml-2 mr-1" />}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* 底部固定返回栏 */}
              <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsPickerMode(false)}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                >
                  <ArrowLeft size={14} />
                  <span>返回调拨单</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPickerMode(false)}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-6 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
                >
                  <Check size={14} />
                  <span>完成选择并返回</span>
                </button>
              </div>
            </div>
          ) : (
            /* 标准调拨表单 */
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 space-y-4 overscroll-contain custom-scrollbar">
                <div className="space-y-4">
                  <div className="flex items-center gap-3 rounded-2xl bg-linear-to-r from-sky-500/10 to-sky-500/[0.025] p-3 ring-1 ring-inset ring-sky-500/15">
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                      {imageUrl ? (
                        <Image src={imageUrl} alt={item.name} fill className="object-cover" sizes="48px" unoptimized />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                          <Package size={18} />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className="font-semibold text-sky-700 dark:text-sky-300">调出 · {item.shopName}</span>
                        {item.sku && <span className="font-mono text-muted-foreground wrap-anywhere">{item.sku}</span>}
                      </div>
                      <p title={item.name} className="my-1 line-clamp-2 text-sm font-semibold leading-snug">{item.name}</p>
                      <p className="text-xs text-muted-foreground">
                        库存 <b className="font-mono text-foreground">{stock}</b> 件
                        {isQuantityValid && <span> → 调后剩 <b className="font-mono text-sky-700 dark:text-sky-300">{stock - numQuantity}</b> 件</span>}
                      </p>
                    </div>
                  </div>

                  {/* 目标门店选择 */}
                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1.5 px-1 text-xs font-bold text-muted-foreground">
                        <Store size={13} className="text-emerald-600 dark:text-emerald-400" /> 调入门店
                      </label>
                      {isCrossLibrary && (
                        <span className="rounded-full border border-teal-500/20 bg-teal-500/12 px-2 py-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-300">
                          跨商品库调货
                        </span>
                      )}
                    </div>
                    {candidateShops.length === 0 ? (
                      <div className="rounded-full border border-rose-500/20 bg-rose-500/10 p-3 text-xs font-bold text-rose-600 dark:text-rose-400">
                        暂无可调入的其他门店
                      </div>
                    ) : (
                      <CustomSelect
                        value={targetShopId}
                        onChange={(val) => {
                          setTargetShopId(val);
                          setTargetProduct(null);
                        }}
                        options={candidateShops.map((s) => ({
                          value: s.id,
                          label: s.library?.name ? `${s.name} (${s.library.name})` : s.name,
                        }))}
                        placeholder="请选择接收门店"
                        triggerClassName={selectStyle}
                      />
                    )}
                  </div>

                  {/* 目标商品对齐条目 */}
                  {selectedTargetShop && (
                    <div className="flex items-center gap-2.5 rounded-2xl bg-linear-to-r from-emerald-500/[0.085] to-emerald-500/[0.025] p-3 ring-1 ring-inset ring-emerald-500/15">
                      {targetImage && !isMatchingTarget && (
                        <div className="relative hidden size-12 shrink-0 overflow-hidden rounded-xl sm:block">
                          <Image src={targetImage} alt="" fill sizes="48px" className="object-cover" unoptimized />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        {isMatchingTarget ? (
                          <div className="flex items-center gap-2 text-xs text-muted-foreground py-0.5">
                            <Loader2 size={13} className="animate-spin text-sky-500" />
                            <span>正在匹配【{selectedTargetShop?.name}】同款商品...</span>
                          </div>
                        ) : targetProduct ? (
                          <div className="space-y-1 text-xs">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                                <Check size={13} /> 已匹配
                              </span>
                              {targetProduct.sku && <span className="font-mono text-muted-foreground wrap-anywhere">{targetProduct.sku}</span>}
                            </div>
                            <p title={targetProduct.name} className="line-clamp-2 text-sm font-semibold leading-snug">{targetProduct.name}</p>
                            <p className="text-muted-foreground">
                              库存 <b className="font-mono text-foreground">{targetProduct.stock}</b> 件
                              {isQuantityValid && <span> → 调后 <b className="font-mono text-emerald-700 dark:text-emerald-400">{targetProduct.stock + numQuantity}</b> 件</span>}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                              <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                新商品
                              </span>
                              <span>调入时新建商品</span>
                            </div>
                            <p className="text-[11px] text-muted-foreground">
                              初始库存设为: <strong className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{numQuantity}</strong> 件
                            </p>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setIsPickerMode(true);
                          setProductSearchQuery("");
                        }}
                        className="shrink-0 cursor-pointer whitespace-nowrap rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-500/18 dark:text-sky-300"
                      >
                        {targetProduct ? "更换商品" : "指定已有商品"}
                      </button>
                    </div>
                  )}
                </div>

                {/* 零库存提示 */}
                {maxStock <= 0 && (
                  <div className="flex items-center gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>当前源店铺该商品可用库存为 0，暂无法发起调拨。</span>
                  </div>
                )}

                <div className="space-y-4 border-t border-black/8 pt-4 dark:border-white/10">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Layers size={14} className="text-sky-600 dark:text-sky-400" /> 调出批次
                      </span>
                      <span className="text-muted-foreground">
                        {selectedBatch ? "批次进价" : "原店进价"} <b className="font-mono text-foreground">¥{sourceCost.toFixed(2)}</b> /件
                      </span>
                    </div>
                    {batchStatus === "loading" ? (
                      <p className="text-xs text-muted-foreground">正在读取入库批次…</p>
                    ) : batchStatus === "error" ? (
                      <button
                        type="button"
                        className="text-xs font-semibold text-sky-600 dark:text-sky-400"
                        onClick={() => {
                          setBatchStatus("loading");
                          setBatchReload((value) => value + 1);
                        }}
                      >
                        批次读取失败，点击重试
                      </button>
                    ) : (
                      <CustomSelect
                        value={purchaseBatchId}
                        placeholder="原批次已不可用，请重新选择"
                        options={[
                          { value: "", label: "自动分配（先进先出）" },
                          ...batches.map((batch) => ({
                            value: batch.id,
                            label: `${batchDateFormatter.format(new Date(batch.date))} · ¥${batch.costPrice.toFixed(2)} · 余${batch.available}件 · ${batch.orderId.slice(-8)}`,
                          })),
                        ]}
                        onChange={(value) => {
                          const batch = batches.find((entry) => entry.id === value);
                          setPurchaseBatchId(value);
                          if (batch && numQuantity > batch.available) setQuantity(String(batch.available));
                        }}
                        triggerClassName={selectStyle}
                      />
                    )}
                    {selectedBatch && (
                      <p className="break-all text-[11px] text-muted-foreground">入库单号 {selectedBatch.orderId}</p>
                    )}
                    {batchStatus === "ready" && batches.length === 0 && (
                      <p className="text-xs text-muted-foreground">当前没有可指定的入库批次。</p>
                    )}
                  </div>

                  {/* 调拨件数与运费并排双列 */}
                  <div className="grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-end gap-3 sm:grid-cols-2">
                    {/* 调拨件数 */}
                    <div className="space-y-1.5">
                      <div className="flex min-h-5 flex-wrap items-center justify-between text-xs">
                        <label className="flex items-center gap-1.5 font-bold text-muted-foreground">
                          <SlidersHorizontal size={12} className="text-sky-600 dark:text-sky-400" />
                          <span>数量</span>
                        </label>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span>
                            <span className="hidden sm:inline">最多可调 </span><strong className="font-mono font-bold tabular-nums text-foreground">{maxStock}</strong> 件
                          </span>
                          {maxStock > 0 && (
                            <button
                              type="button"
                              onClick={() => setQuantity(String(maxStock))}
                              className="cursor-pointer rounded-full bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-700 transition-colors hover:bg-sky-500/18 dark:text-sky-300"
                              title="调拨全部可用数量"
                            >
                              全部
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="relative flex items-center">
                        <button
                          type="button"
                          disabled={maxStock <= 0 || numQuantity <= 1}
                          onClick={() => setQuantity(String(Math.max(1, numQuantity - 1)))}
                          className="absolute left-1.5 z-10 flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:pointer-events-none disabled:opacity-30 dark:hover:bg-white/10"
                        >
                          <Minus size={14} aria-label="减少数量" />
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={quantity}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/\D/g, "");
                            if (raw === "") {
                              setQuantity("");
                              return;
                            }
                            const val = parseInt(raw, 10);
                            if (val > maxStock) {
                              setQuantity(String(maxStock));
                            } else {
                              setQuantity(String(val));
                            }
                          }}
                          onBlur={() => {
                            const val = parseInt(quantity, 10);
                            if (isNaN(val) || val < 1) {
                              setQuantity(maxStock > 0 ? "1" : "0");
                            } else if (val > maxStock) {
                              setQuantity(String(maxStock));
                            }
                          }}
                          disabled={maxStock <= 0}
                          aria-label="调拨件数"
                          className="h-11 w-full min-w-0 rounded-xl border border-black/10 bg-white px-10 text-center font-mono text-xs font-bold tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-sky-500/50 disabled:opacity-50 transition-colors dark:border-white/12 dark:bg-white/[0.04]"
                        />
                        <button
                          type="button"
                          disabled={maxStock <= 0 || numQuantity >= maxStock}
                          onClick={() => setQuantity(String(Math.min(maxStock, numQuantity + 1)))}
                          className="absolute right-1.5 z-10 flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:pointer-events-none disabled:opacity-30 dark:hover:bg-white/10"
                        >
                          <Plus size={14} aria-label="增加数量" />
                        </button>
                      </div>
                    </div>

                    {/* 整单调拨总运费 */}
                    <div className="space-y-1.5">
                      <label htmlFor="transfer-shipping" className="flex h-5 items-center text-xs font-semibold text-muted-foreground">整单运费</label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-muted-foreground">
                          ¥
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={0.01}
                          id="transfer-shipping"
                          placeholder="0.00"
                          value={shippingFee}
                          onChange={(e) => setShippingFee(e.target.value)}
                          className="h-11 w-full min-w-0 rounded-xl border border-black/10 bg-white pl-8 pr-4 font-mono text-xs font-bold tabular-nums text-foreground placeholder:font-sans placeholder:font-normal placeholder:text-muted-foreground focus:outline-none focus:border-sky-500/50 transition-colors dark:border-white/12 dark:bg-white/[0.04]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl bg-linear-to-r from-emerald-500/10 to-sky-500/[0.055] px-4 py-3 ring-1 ring-black/5 ring-inset dark:ring-white/8">
                    <dl className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                      <div>
                        <dt>入库单价</dt>
                        <dd className="mt-1 font-mono text-lg font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400">
                          {isQuantityValid ? "¥" + inboundUnitCost.toFixed(2) : "—"}
                        </dd>
                      </div>
                      <div className="ml-auto text-right">
                        <dt>入库总额</dt>
                        <dd className="mt-1 font-mono text-lg font-bold tracking-tight text-foreground tabular-nums">
                          {isQuantityValid ? "¥" + totalInboundAmount.toFixed(2) : "—"}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      {numShippingFee > 0 && isQuantityValid && <span>每件含运费 ¥{unitShippingFee.toFixed(2)} · </span>}
                      调入门店将生成独立采购批次
                    </p>
                  </div>
                </div>
              </div>

              {/* 固定分区底栏 */}
              <div className="flex flex-row items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 shrink-0">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="flex-1 sm:flex-none h-10 cursor-pointer rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={
                    isSubmitting ||
                    maxStock <= 0 ||
                    isMatchingTarget ||
                    !isQuantityValid ||
                    !targetShopId ||
                    candidateShops.length === 0
                  }
                  className="shrink-0 inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 sm:px-6 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>正在调拨…</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle size={15} />
                      <span>确认调拨 · {numQuantity} 件</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
}
