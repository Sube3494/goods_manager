"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { ClipboardList, Minus, Package2, Plus, RotateCcw, X } from "lucide-react";
import { OutboundOrder } from "@/lib/types";
import {
  getOutboundReturnedQuantityMap,
  getOutboundLatestReturnReason,
  parseOutboundReturnMeta,
} from "@/lib/outboundReturnMeta";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

interface PartialReturnModalProps {
  isOpen: boolean;
  order: OutboundOrder | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function PartialReturnModal({ isOpen, order, onClose, onSuccess }: PartialReturnModalProps) {
  const { showToast } = useToast();
  const [refundAmount, setRefundAmount] = useState("");
  const [extraExpense, setExtraExpense] = useState("");
  const [reason, setReason] = useState("售后退货");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefundAmountManual, setIsRefundAmountManual] = useState(false);

  const returnState = useMemo(() => {
    const meta = parseOutboundReturnMeta(order?.note);
    const returnedMap = getOutboundReturnedQuantityMap(meta.returns);
    const rows = (order?.items || []).map((item) => {
      const alreadyReturned = returnedMap.get(String(item.id || "")) || 0;
      const originalQuantity = Math.max(0, Number(item.quantity || 0));
      const remainingQuantity = Math.max(0, originalQuantity - alreadyReturned);
      return {
        itemId: String(item.id || ""),
        name: item.shopProduct?.name || item.product?.name || "未命名商品",
        image: item.shopProduct?.image || item.product?.image || null,
        originalQuantity,
        alreadyReturned,
        remainingQuantity,
        price: Number(item.price || 0),
      };
    });
    return {
      rows,
      latestReason: getOutboundLatestReturnReason(meta.returns),
    };
  }, [order]);

  const suggestedAmount = useMemo(() => {
    return returnState.rows.reduce((sum, row) => {
      const qty = quantities[row.itemId] || 0;
      return sum + qty * row.price;
    }, 0);
  }, [quantities, returnState.rows]);

  useEffect(() => {
    if (!isOpen || !order) return;
    const next: Record<string, number> = {};
    returnState.rows.forEach((row) => {
      next[row.itemId] = 0;
    });
    setQuantities(next);
    setRefundAmount("");
    setExtraExpense("");
    setReason("售后退货");
    setIsRefundAmountManual(false);
  }, [isOpen, order, returnState.rows]);

  useEffect(() => {
    if (!isOpen || isRefundAmountManual) return;
    if (suggestedAmount > 0) {
      setRefundAmount(suggestedAmount.toFixed(2));
    } else {
      setRefundAmount("");
    }
  }, [isOpen, suggestedAmount, isRefundAmountManual]);

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, isSubmitting, onClose]);

  if (typeof document === "undefined" || !isOpen || !order) {
    return null;
  }

  const selectedCount = Object.values(quantities).reduce((sum, qty) => sum + Math.max(0, Number(qty || 0)), 0);
  const selectedSkuCount = returnState.rows.filter((row) => Number(quantities[row.itemId] || 0) > 0).length;

  const updateQuantity = (itemId: string, nextValue: number, max: number) => {
    const safeValue = Math.max(0, Math.min(max, Number.isFinite(nextValue) ? nextValue : 0));
    setQuantities((current) => ({ ...current, [itemId]: safeValue }));
  };

  const handleSubmit = async () => {
    const items = returnState.rows
      .map((row) => ({
        outboundOrderItemId: row.itemId,
        quantity: Math.max(0, Number(quantities[row.itemId] || 0)),
      }))
      .filter((item) => item.quantity > 0);

    if (items.length === 0) {
      showToast("请先选择要退回的商品数量", "error");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/outbound/${order.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: reason.trim() || "售后退货",
          refundAmount: Number(refundAmount || 0),
          extraExpense: Number(extraExpense || 0),
          items,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || "退货入库失败", "error");
        return;
      }

      showToast("退货已回库，利润会按退款、退货成本和额外支出一起对冲", "success");
      onSuccess();
      onClose();
    } catch (error) {
      console.error("Partial return failed:", error);
      showToast("网络错误", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-60000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
      >
        {/* 顶栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <RotateCcw size={16} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black tracking-tight text-foreground truncate">部分退货入库</h2>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                选择要退回的商品数量，库存将自动回补并按退款、退货成本与额外支出冲回利润
              </p>
            </div>
          </div>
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

        {/* 主体内容 */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 custom-scrollbar">
          <div className="space-y-4">
            {/* 摘要三格 */}
            <div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-black/[0.07] bg-black/[0.015] dark:border-white/[0.07] dark:bg-white/[0.025]">
              <div className="border-r border-black/[0.06] px-3.5 py-3 dark:border-white/[0.07]">
                <div className="text-[10.5px] font-bold text-muted-foreground">出库单</div>
                <div className="mt-1 font-mono text-xs sm:text-sm font-black text-foreground truncate">
                  #{order.id.slice(-8).toUpperCase()}
                </div>
              </div>
              <div className="border-r border-black/[0.06] px-3.5 py-3 dark:border-white/[0.07]">
                <div className="text-[10.5px] font-bold text-muted-foreground">当前状态</div>
                <div className="mt-1 text-xs sm:text-sm font-black text-foreground">
                  {order.status === "PartialReturned" ? "部分退回" : order.status === "Returned" ? "已全部退回" : "正常"}
                </div>
              </div>
              <div className="px-3.5 py-3">
                <div className="text-[10.5px] font-bold text-muted-foreground">最近退货</div>
                <div className="mt-1 truncate text-xs sm:text-sm font-bold text-foreground">
                  {returnState.latestReason || "暂无"}
                </div>
              </div>
            </div>

            {/* 退货商品选择 */}
            <div className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
              <div className="mb-3 flex items-center gap-1.5 text-xs font-black text-foreground">
                <ClipboardList size={14} className="text-sky-600 dark:text-sky-400" />
                <span>退货商品选择</span>
              </div>

              <div className="space-y-2">
                {returnState.rows.map((row) => {
                  const selectedQuantity = Number(quantities[row.itemId] || 0);
                  const isSelected = selectedQuantity > 0;
                  return (
                    <div
                      key={row.itemId}
                      className={cn(
                        "grid gap-2.5 rounded-2xl border px-3.5 py-3 transition-colors md:grid-cols-[minmax(0,1fr)_56px_56px_56px_132px] md:items-center",
                        isSelected
                          ? "border-sky-500/35 bg-sky-500/[0.06]"
                          : "border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]"
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-3">
                          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                            {row.image ? (
                              <Image
                                src={row.image}
                                alt={row.name}
                                fill
                                sizes="36px"
                                className="object-cover"
                                unoptimized
                              />
                            ) : (
                              <Package2 size={15} className="text-muted-foreground/50" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs sm:text-sm font-bold text-foreground">{row.name}</div>
                            <div className="mt-0.5 flex items-center gap-2 font-mono text-[10.5px] tabular-nums text-muted-foreground md:hidden">
                              <span>原 {row.originalQuantity}</span>
                              <span className="text-amber-600 dark:text-amber-400">已退 {row.alreadyReturned}</span>
                              <span className="text-emerald-600 dark:text-emerald-400">可退 {row.remainingQuantity}</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="hidden text-center md:block">
                        <div className="text-[10px] font-bold text-muted-foreground">原数量</div>
                        <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-foreground">
                          {row.originalQuantity}
                        </div>
                      </div>
                      <div className="hidden text-center md:block">
                        <div className="text-[10px] font-bold text-muted-foreground">已退</div>
                        <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-amber-600 dark:text-amber-400">
                          {row.alreadyReturned}
                        </div>
                      </div>
                      <div className="hidden text-center md:block">
                        <div className="text-[10px] font-bold text-muted-foreground">可退</div>
                        <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {row.remainingQuantity}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 md:block">
                        <span className="text-[11px] font-bold text-muted-foreground md:mb-1 md:block md:text-center md:text-[10px]">
                          本次退回
                        </span>
                        <div className="flex w-32 md:w-full items-center overflow-hidden rounded-full border border-black/10 bg-white dark:border-white/12 dark:bg-white/[0.04]">
                          <button
                            type="button"
                            onClick={() => updateQuantity(row.itemId, selectedQuantity - 1, row.remainingQuantity)}
                            disabled={selectedQuantity <= 0}
                            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
                            aria-label={`减少 ${row.name} 的退回数量`}
                          >
                            <Minus size={13} />
                          </button>
                          <input
                            type="number"
                            min={0}
                            max={row.remainingQuantity}
                            value={selectedQuantity}
                            onChange={(e) => updateQuantity(row.itemId, Number(e.target.value || 0), row.remainingQuantity)}
                            className="h-8 min-w-0 flex-1 bg-transparent px-1 text-center font-mono text-xs font-bold tabular-nums text-foreground outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => updateQuantity(row.itemId, selectedQuantity + 1, row.remainingQuantity)}
                            disabled={selectedQuantity >= row.remainingQuantity}
                            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-white/10"
                            aria-label={`增加 ${row.name} 的退回数量`}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 退货说明与财务冲回 */}
            <div className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.025] space-y-3">
              <div className="text-xs font-black text-foreground">退货说明与费用</div>
              <div className="grid items-end gap-3 md:grid-cols-3">
                <label className="space-y-1.5">
                  <span className="px-1 text-xs font-bold text-muted-foreground">退货原因</span>
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="例如：客户退单、少件退回"
                    className="h-10 w-full rounded-full border border-black/10 bg-white px-4 text-xs font-medium text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                  />
                </label>

                <label className="space-y-1.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-bold text-muted-foreground">退款金额</span>
                    {suggestedAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRefundAmount(suggestedAmount.toFixed(2));
                          setIsRefundAmountManual(true);
                        }}
                        className="cursor-pointer font-mono text-[11px] font-bold text-sky-600 transition-colors hover:underline dark:text-sky-400"
                      >
                        参考 ¥{suggestedAmount.toFixed(2)}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-muted-foreground">
                      ¥
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={refundAmount}
                      onChange={(e) => {
                        setRefundAmount(e.target.value);
                        setIsRefundAmountManual(true);
                      }}
                      placeholder="0.00"
                      className="h-10 w-full rounded-full border border-black/10 bg-white pl-8 pr-4 font-mono text-xs font-bold tabular-nums text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                  </div>
                </label>

                <label className="space-y-1.5">
                  <span className="px-1 text-xs font-bold text-muted-foreground">额外退货支出</span>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 font-mono text-xs font-bold text-muted-foreground">
                      ¥
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={extraExpense}
                      onChange={(e) => setExtraExpense(e.target.value)}
                      placeholder="0.00"
                      className="h-10 w-full rounded-full border border-black/10 bg-white pl-8 pr-4 font-mono text-xs font-bold tabular-nums text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                  </div>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* 分区底栏 */}
        <div className="flex shrink-0 flex-col gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="font-mono text-xs tabular-nums text-muted-foreground">
            本次将退回 <strong className="font-black text-foreground">{selectedCount}</strong> 件，共{" "}
            <strong className="font-black text-foreground">{selectedSkuCount}</strong> 种商品
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:flex sm:items-center">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="h-10 cursor-pointer rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={isSubmitting}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-6 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black"
            >
              <RotateCcw size={14} />
              {isSubmitting ? "处理中..." : "确认退货入库"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
