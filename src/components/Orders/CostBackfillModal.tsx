import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Loader2, Check, AlertTriangle, Coins, RefreshCw } from "lucide-react";
import Image from "next/image";
import { readRecordedCost } from "@/lib/outboundCostSnapshot";

type OutboundBatch = {
  purchaseOrderItemId: string;
  purchaseOrderId: string | null;
  quantity: number;
  unitCost: number;
  purchaseCostPrice?: number | null;
  isVirtual?: boolean;
};

type OutboundBreakdownItem = {
  outboundOrderItemId?: string | null;
  productId?: string | null;
  name: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  shopProductId?: string | null;
  hasBackfilled?: boolean;
  image?: string | null;
  batches?: OutboundBatch[];
  availableBatches?: Array<{
    purchaseOrderItemId: string;
    purchaseOrderId: string | null;
    quantity: number;
    remainingQuantity: number;
    costPrice: number;
    date: string | null;
    feeLabel?: string;
  }>;
};

interface CostBackfillModalProps {
  userId?: string;
  order: {
    id: string;
    orderNo: string;
    matchedShopName?: string | null;
    items?: Array<{
      productName: string;
      quantity: number;
      thumb?: string | null;
      matchedProduct?: {
        id: string;
        name: string;
        image?: string | null;
        shopProductId?: string | null;
      } | null;
      displayItems?: Array<{
        name: string;
        image?: string | null;
        quantity: number;
      }>;
    }>;
    productCostBreakdown?: OutboundBreakdownItem[] | null;
  };
  onClose: () => void;
  onSuccess: () => void;
}

type ReferencePrice = {
  price: number;
  date: string;
  orderId: string;
};

export default function CostBackfillModal({
  userId,
  order,
  onClose,
  onSuccess,
}: CostBackfillModalProps) {
  const [isMounted, setIsMounted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  
  // 记录每个批次输入框的修改值: { purchaseOrderItemId_or_outboundOrderItemId: string_value }
  const [costInputs, setCostInputs] = useState<Record<string, string>>({});
  
  // 记录各商品的历史参考价格: { productId_or_shopProductId: ReferencePrice[] }
  const [refPrices, setRefPrices] = useState<Record<string, ReferencePrice[]>>({});
  const [loadingHistory, setLoadingHistory] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setIsMounted(true);
    return () => setIsMounted(false);
  }, []);

  // 虚拟绑定 FIFO 计算方法
  const resolveDisplayBatches = (item: OutboundBreakdownItem): OutboundBatch[] => {
    if (item.batches && item.batches.length > 0) {
      return item.batches;
    }

    if (!item.availableBatches || item.availableBatches.length === 0) {
      return [];
    }

    const displayBatches: OutboundBatch[] = [];
    let remaining = item.quantity;

    for (const available of item.availableBatches) {
      if (remaining <= 0) break;
      const deduct = Math.min(available.remainingQuantity, remaining);
      if (deduct > 0) {
        displayBatches.push({
          purchaseOrderItemId: available.purchaseOrderItemId,
          purchaseOrderId: available.purchaseOrderId,
          quantity: deduct,
          unitCost: available.costPrice,
          isVirtual: true,
        });
        remaining -= deduct;
      }
    }

    return displayBatches;
  };

  const resolveBreakdownDisplay = (item: OutboundBreakdownItem) => {
    if (item.image) {
      return {
        name: item.name,
        image: item.image,
      };
    }

    const orderItems = Array.isArray(order.items) ? order.items : [];

    const matchedOrderItem = orderItems.find((orderItem) => {
      if (item.productId && orderItem.matchedProduct?.id === item.productId) {
        return true;
      }

      if (item.shopProductId && orderItem.matchedProduct?.shopProductId === item.shopProductId) {
        return true;
      }

      const matchedDisplayItem = orderItem.displayItems?.find((displayItem) =>
        displayItem.name === item.name && Number(displayItem.quantity || 0) === Number(item.quantity || 0)
      );
      if (matchedDisplayItem) {
        return true;
      }

      return orderItem.productName === item.name && Number(orderItem.quantity || 0) === Number(item.quantity || 0);
    });

    const matchedDisplayItem = matchedOrderItem?.displayItems?.find((displayItem) =>
      displayItem.name === item.name && Number(displayItem.quantity || 0) === Number(item.quantity || 0)
    );

    return {
      name: item.name,
      image:
        matchedDisplayItem?.image
        || matchedOrderItem?.matchedProduct?.image
        || matchedOrderItem?.thumb
        || null,
    };
  };

  // 1. 初始化成本输入框的值
  useEffect(() => {
    if (!order.productCostBreakdown) return;
    
    const initialInputs: Record<string, string> = {};
    order.productCostBreakdown.forEach((item) => {
      const displayBatches = resolveDisplayBatches(item);
      const hasBackfilled = item.hasBackfilled;
      if (displayBatches.length > 0) {
        displayBatches.forEach((batch) => {
          // 编辑采购原价，避免将已分摊的运费再次计入采购单价；明确的 0 也是有效成本。
          const purchaseCost = batch.purchaseCostPrice === undefined ? batch.unitCost : batch.purchaseCostPrice;
          initialInputs[batch.purchaseOrderItemId] = readRecordedCost(purchaseCost) !== null ? String(purchaseCost) : "";
        });
      } else if (item.outboundOrderItemId) {
        const hasValue = hasBackfilled || item.unitCost > 0;
        initialInputs[item.outboundOrderItemId] = hasValue ? String(item.unitCost) : "";
      }
    });
    setCostInputs(initialInputs);
  }, [order.productCostBreakdown]);

  // 2. 并行拉取每个缺成本商品的历史采购价
  useEffect(() => {
    if (!order.productCostBreakdown) return;

    order.productCostBreakdown.forEach((item) => {
      const targetId = item.shopProductId || item.productId;
      if (!targetId) return;

      // 如果当前商品的某些批次价格 <= 0，就去查询历史记录
      const displayBatches = resolveDisplayBatches(item);
      const hasMissingCost = displayBatches.length > 0
        ? displayBatches.some((b) => b.unitCost <= 0)
        : item.unitCost <= 0;

      if (!hasMissingCost) return;

      // 防止重复加载
      if (loadingHistory[targetId] || refPrices[targetId]) return;

      setLoadingHistory((prev) => ({ ...prev, [targetId]: true }));

      fetch(`/api/purchases?type=Inbound&productId=${targetId}&pageSize=8${userId ? `&userId=${encodeURIComponent(userId)}` : ""}`)
        .then((res) => {
          if (!res.ok) throw new Error("Fetch failed");
          return res.json();
        })
        .then((data) => {
          const prices: ReferencePrice[] = [];
          const seen = new Set<number>(); // 价格去重，只保留最近一次出现的该价格

          data.items?.forEach((po: { id: string; date?: string; items?: Array<{ productId?: string | null; shopProductId?: string | null; costPrice?: number }> }) => {
            po.items?.forEach((poi) => {
              const matchesProduct = poi.productId === targetId || poi.shopProductId === targetId;
              const hasPrice = typeof poi.costPrice === "number" && poi.costPrice > 0;
              
              if (matchesProduct && hasPrice) {
                if (!seen.has(poi.costPrice!)) {
                  seen.add(poi.costPrice!);
                  
                  // 格式化日期：YYYY-MM-DD
                  let formattedDate = "";
                  if (po.date) {
                    const dateObj = new Date(po.date);
                    formattedDate = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, "0")}-${String(dateObj.getDate()).padStart(2, "0")}`;
                  }
                  
                  prices.push({
                    price: poi.costPrice!,
                    date: formattedDate || "无日期",
                    orderId: po.id,
                  });
                }
              }
            });
          });

          setRefPrices((prev) => ({ ...prev, [targetId]: prices }));
        })
        .catch((err) => {
          console.error(`Failed to fetch history for ${item.name}:`, err);
        })
        .finally(() => {
          setLoadingHistory((prev) => ({ ...prev, [targetId]: false }));
        });
    });
  }, [order.productCostBreakdown, loadingHistory, refPrices, userId]);

  const handleInputChange = (purchaseOrderItemId: string, val: string) => {
    val = val.replace(/[。．，]/g, '.');
    // 仅允许数字和小数点
    if (val !== "" && !/^\d*\.?\d*$/.test(val)) return;
    setCostInputs((prev) => ({ ...prev, [purchaseOrderItemId]: val }));
  };

  const handleApplyRefPrice = (purchaseOrderItemId: string, price: number) => {
    setCostInputs((prev) => ({ ...prev, [purchaseOrderItemId]: String(price) }));
  };

  const executeSave = async (itemsToSubmit: any[]) => {
    setIsSaving(true);
    try {
      const res = await fetch("/api/purchases/backfill-cost", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ items: itemsToSubmit, userId }),
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData?.error || "成本保存失败");
      }

      onSuccess();
    } catch (err) {
      alert(err instanceof Error ? err.message : "成本保存发生错误");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    if (isSaving) return;
    
    // 构造待提交的数据项
    const submitItems: Array<{
      purchaseOrderItemId?: string;
      outboundOrderItemId?: string;
      quantity?: number;
      costPrice: number;
    }> = [];
    let hasMissingCost = false;

    if (!order.productCostBreakdown) return;

    for (const item of order.productCostBreakdown) {
      const displayBatches = resolveDisplayBatches(item);
      if (displayBatches.length > 0) {
        for (const batch of displayBatches) {
          const rawVal = costInputs[batch.purchaseOrderItemId];
          const costPrice = parseFloat(rawVal || "0");
          
          if (readRecordedCost(rawVal) === null) {
            hasMissingCost = true;
          }
          
          submitItems.push({
            purchaseOrderItemId: batch.purchaseOrderItemId,
            outboundOrderItemId: batch.isVirtual ? (item.outboundOrderItemId || undefined) : undefined,
            quantity: batch.isVirtual ? batch.quantity : undefined,
            costPrice: isNaN(costPrice) ? 0 : costPrice,
          });
        }
      } else if (item.outboundOrderItemId) {
        // 兜底手动回填
        const rawVal = costInputs[item.outboundOrderItemId];
        const costPrice = parseFloat(rawVal || "0");
        
        if (readRecordedCost(rawVal) === null) {
          hasMissingCost = true;
        }
        
        submitItems.push({
          outboundOrderItemId: item.outboundOrderItemId,
          costPrice: isNaN(costPrice) ? 0 : costPrice,
        });
      }
    }

    if (hasMissingCost) {
      alert("请填写每个批次的有效成本；成本为零时请明确输入 0。");
      return;
    }

    void executeSave(submitItems);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!isMounted) return null;

  const modalContent = (
    <div className="fixed inset-0 z-100000 flex items-center justify-center p-2 sm:p-4">
      {/* 遮罩背景 */}
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={onClose} />
      
      {/* 对话框主体 */}
      <div className="relative flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] sm:max-h-[90dvh] animate-modal-content">
        
        {/* 头部 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <Coins size={17} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                  订单成本回填
                </h2>
                {order.matchedShopName ? (
                  <span className="inline-flex shrink-0 items-center rounded-full bg-black/[0.05] px-2 py-0.5 text-[10.5px] font-bold text-muted-foreground dark:bg-white/[0.08]">
                    {order.matchedShopName}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-muted-foreground">
                单号 {order.orderNo}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        {/* 滚动列表 */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:space-y-5 sm:px-6">
          {!order.productCostBreakdown || order.productCostBreakdown.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-muted-foreground text-sm gap-2">
              <AlertTriangle size={24} className="text-amber-500" />
              当前订单似乎没有任何出库记录，无法获取出库商品。
            </div>
          ) : (
            order.productCostBreakdown.map((item, itemIdx) => {
              const targetId = item.shopProductId || item.productId;
              const isHistoryLoading = targetId ? loadingHistory[targetId] : false;
              const historyCosts = targetId ? (refPrices[targetId] || []) : [];
              const displayMeta = resolveBreakdownDisplay(item);

              return (
                <div 
                  key={`${item.name}-${itemIdx}`} 
                  className="flex flex-col gap-3 rounded-2xl border border-black/6 bg-black/2 p-3 dark:border-white/8 dark:bg-white/2 sm:p-4"
                >
                  {/* 商品头部信息 */}
                  <div className="flex items-start justify-between gap-3 sm:gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-black/8 bg-white/80 dark:border-white/10 dark:bg-white/6 sm:h-12 sm:w-12">
                        {displayMeta.image ? (
                          <Image
                            src={displayMeta.image}
                            alt={displayMeta.name}
                            fill
                            sizes="56px"
                            className="object-cover"
                            unoptimized
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-muted-foreground">
                            无图
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="line-clamp-2 break-all text-sm font-medium leading-snug text-foreground">
                          {displayMeta.name}
                        </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>数量: x{item.quantity}</span>
                        <span className="hidden sm:inline">·</span>
                        {item.hasBackfilled || item.unitCost > 0 ? (
                          <span className="font-medium text-emerald-600 dark:text-emerald-400">当前成本: ¥{(item.unitCost / 100).toFixed(2)}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-orange-500/10 px-1.5 py-0.25 font-semibold text-orange-600 dark:text-orange-400">
                            待回填成本
                          </span>
                        )}
                      </div>
                    </div>
                    </div>
                  </div>

                  {/* 批次编辑区域 */}
                  <div className="space-y-3 border-t border-black/4 pt-3 dark:border-white/4">
                    {(() => {
                      const displayBatches = resolveDisplayBatches(item);
                      if (displayBatches.length === 0) {
                        // 如果完全没有批次，且也没有候选批次，退回到纯手动兜底回填
                        if (item.outboundOrderItemId) {
                          const idKey = item.outboundOrderItemId;
                          return (
                            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0 text-xs">
                                <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                                  <span className="rounded bg-amber-200 px-1.5 py-0.25 text-[10px] text-amber-600 dark:bg-amber-500/20 dark:text-amber-400">无关联入库</span>
                                  <span className="text-muted-foreground">出库后补录成本</span>
                                </div>
                                <div className="mt-0.5 text-muted-foreground/80">
                                  回填数量: {item.quantity} 件
                                </div>
                              </div>

                              <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
                                <div className="flex w-full items-center gap-2 sm:w-auto sm:justify-end">
                                  <span className="text-sm font-bold text-muted-foreground sm:shrink-0">¥</span>
                                  <input
                                    type="text"
                                    value={costInputs[idKey] || ""}
                                    onChange={(e) => handleInputChange(idKey, e.target.value)}
                                    placeholder="输入采购单价"
                                    disabled={isSaving}
                                    className="h-11 w-full rounded-xl border border-black/8 bg-white/50 px-3 text-base font-medium text-foreground outline-none focus:border-primary/30 focus:ring-2 focus:ring-primary/12 dark:border-white/10 dark:bg-white/5 dark:focus:border-primary/40 sm:h-10 sm:w-40 sm:text-sm"
                                  />
                                </div>
                                {targetId && (
                                  <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground sm:justify-end">
                                    {isHistoryLoading ? (
                                      <span className="flex items-center gap-1 text-[10px] text-muted-foreground/50">
                                        <RefreshCw size={10} className="animate-spin" />
                                        查询历史进价中...
                                      </span>
                                    ) : historyCosts.length > 0 ? (
                                      <>
                                        <span>参考历史:</span>
                                        {historyCosts.map((ref, idx) => (
                                          <button
                                            key={idx}
                                            onClick={() => handleApplyRefPrice(idKey, ref.price)}
                                            disabled={isSaving}
                                            title={`采购单: ${ref.orderId} (${ref.date})`}
                                            className="cursor-pointer rounded bg-primary/8 px-1.5 py-0.25 font-medium text-primary transition-colors active:scale-95 hover:text-primary/80 hover:underline"
                                          >
                                            ¥{ref.price.toFixed(2)}
                                          </button>
                                        ))}
                                      </>
                                    ) : (
                                      <span className="text-[10px] text-muted-foreground/40">无历史进价记录</span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        }
                        return (
                          <div className="py-1 text-xs italic text-muted-foreground/60">
                            未定位到该商品绑定的采购入库明细。
                          </div>
                        );
                      }

                      return displayBatches.map((batch) => (
                        <div 
                          key={batch.purchaseOrderItemId}
                          className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          {/* 批次信息描述 */}
                          <div className="min-w-0 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                              {batch.isVirtual ? (
                                <span className="rounded bg-orange-200 px-1.5 py-0.25 text-[10px] text-orange-600 dark:bg-orange-500/20 dark:text-orange-400">补录关联批次</span>
                              ) : (
                                <span className="rounded bg-slate-200 px-1.5 py-0.25 text-[10px] text-muted-foreground dark:bg-white/10">批次</span>
                              )}
                              <span className="break-all font-mono text-muted-foreground">{batch.purchaseOrderId || "未知入库单"}</span>
                            </div>
                            <div className="mt-0.5 text-muted-foreground/80">
                              {`回填数量: ${batch.quantity} 件`}
                            </div>
                          </div>

                          {/* 输入框和参考价格 */}
                          <div className="flex w-full flex-col gap-2 sm:w-auto sm:items-end">
                            <div className="flex w-full items-center gap-2 sm:w-auto sm:justify-end">
                              <span className="text-sm font-bold text-muted-foreground sm:shrink-0">¥</span>
                              <input
                                type="text"
                                value={costInputs[batch.purchaseOrderItemId] || ""}
                                onChange={(e) => handleInputChange(batch.purchaseOrderItemId, e.target.value)}
                                placeholder="输入采购单价"
                                disabled={isSaving}
                                className="h-11 w-full rounded-xl border border-black/8 bg-white/50 px-3 text-base font-medium text-foreground outline-none focus:border-primary/30 focus:ring-2 focus:ring-primary/12 dark:border-white/10 dark:bg-white/5 dark:focus:border-primary/40 sm:h-10 sm:w-40 sm:text-sm"
                              />
                            </div>
                             
                             {/* 历史进价参考展示 */}
                            {targetId && (
                              <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground sm:justify-end">
                                {isHistoryLoading ? (
                                  <span className="flex items-center gap-1 text-[10px] text-muted-foreground/50">
                                    <RefreshCw size={10} className="animate-spin" />
                                    查询历史进价中...
                                  </span>
                                ) : historyCosts.length > 0 ? (
                                  <>
                                    <span>参考历史:</span>
                                    {historyCosts.map((ref, idx) => (
                                      <button
                                        key={idx}
                                        onClick={() => handleApplyRefPrice(batch.purchaseOrderItemId, ref.price)}
                                        disabled={isSaving}
                                        title={`采购单: ${ref.orderId} (${ref.date})`}
                                      className="cursor-pointer rounded bg-primary/8 px-1.5 py-0.25 font-medium text-primary transition-colors active:scale-95 hover:text-primary/80 hover:underline"
                                      >
                                        ¥{ref.price.toFixed(2)}
                                      </button>
                                    ))}
                                  </>
                                ) : (
                                  <span className="text-[10px] text-muted-foreground/40">无历史进价记录</span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* 底部按钮栏 */}
        <div className="shrink-0 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex items-center gap-1.5 text-[11.5px] leading-5 text-muted-foreground">
              <AlertTriangle size={13.5} className="shrink-0 text-amber-500" />
              <span>更新采购价后将自动同步重算销售出库成本与净利润</span>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || !order.productCostBreakdown || order.productCostBreakdown.length === 0}
                className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-6 text-xs font-black text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black"
              >
                {isSaving ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>保存中...</span>
                  </>
                ) : (
                  <>
                    <Check size={13} />
                    <span>保存回填</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );

  return (
    <>
      {createPortal(modalContent, document.body)}
    </>
  );
}
