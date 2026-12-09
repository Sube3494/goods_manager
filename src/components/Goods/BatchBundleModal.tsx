"use client";

import { useState, useEffect, useRef } from "react";
import { X, Boxes, Search, Plus, Minus, Trash2, CheckCircle, Package, AlertCircle } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export interface BundleSubItem {
  id: string;
  name: string;
  sku?: string | null;
  image?: string | null;
  quantity: number;
  shopProductId?: string;
  productId?: string;
}

interface BundleCandidate {
  id: string;
  name?: string | null;
  productName?: string | null;
  image?: string | null;
  productImage?: string | null;
  sku?: string | null;
  productId?: string;
  shopProductId?: string;
}

interface BatchBundleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: { isBundle: boolean; bundleItems: BundleSubItem[] }) => Promise<void> | void;
  selectedCount: number;
  shopId?: string;
  libraryId?: string;
}

const BatchBundleForm = ({
  onClose,
  onConfirm,
  selectedCount,
  shopId,
  libraryId,
}: Omit<BatchBundleModalProps, "isOpen">) => {
  const [actionType, setActionType] = useState<"configure" | "clear">("configure");
  const [bundleItems, setBundleItems] = useState<BundleSubItem[]>([]);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [candidates, setCandidates] = useState<BundleCandidate[]>([]);
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const searchVersionRef = useRef(0);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [isSubmitting, onClose]);

  const handleSearchCandidates = (query: string, immediate: boolean = false) => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);

    const execute = async () => {
      const version = ++searchVersionRef.current;
      setIsLoadingCandidates(true);
      const trimmed = query.trim();

      try {
        const libraryQuery = libraryId ? `&libraryId=${encodeURIComponent(libraryId)}` : "";
        const productUrl = `/api/products?search=${encodeURIComponent(trimmed)}&includePublic=true&includeShopOnly=true&pageSize=30${libraryQuery}`;
        const shopProductUrl = shopId
          ? `/api/shop-products?shopId=${shopId}&search=${encodeURIComponent(trimmed)}&pageSize=30`
          : null;

        const [pRes, spRes] = await Promise.all([
          fetch(productUrl),
          shopProductUrl ? fetch(shopProductUrl) : Promise.resolve(null),
        ]);

        if (version !== searchVersionRef.current) return;

        const pData = await pRes.json().catch(() => ({}));
        const spData = spRes ? await spRes.json().catch(() => ({})) : null;

        const pItems: BundleCandidate[] = Array.isArray(pData.items) ? pData.items : [];
        const spItems: BundleCandidate[] = spData && Array.isArray(spData.items) ? spData.items : [];

        const seen = new Set<string>();
        const merged: BundleCandidate[] = [];

        for (const item of spItems) {
          const key = item.productId || item.id;
          seen.add(key);
          merged.push({
            ...item,
            id: item.id,
            shopProductId: item.id,
            productId: item.productId || item.id,
            name: item.productName || item.name,
            image: item.productImage || item.image,
            sku: item.sku || null,
          });
        }

        for (const item of pItems) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push({
              ...item,
              id: item.id,
              productId: item.id,
              name: item.name,
              image: item.image,
              sku: item.sku || null,
            });
          }
        }

        setCandidates(merged);
      } catch {
        if (version === searchVersionRef.current) {
          setCandidates([]);
        }
      } finally {
        if (version === searchVersionRef.current) {
          setIsLoadingCandidates(false);
        }
      }
    };

    if (immediate) {
      void execute();
    } else {
      searchTimeoutRef.current = setTimeout(() => void execute(), 200);
    }
  };

  const handleAddCandidate = (candidate: BundleCandidate) => {
    const candidateId = candidate.id;
    if (bundleItems.some((item) => item.id === candidateId || (item.shopProductId && item.shopProductId === candidateId))) {
      return;
    }
    const newItem: BundleSubItem = {
      id: candidateId,
      name: candidate.name || candidate.productName || "未命名商品",
      sku: candidate.sku || null,
      image: candidate.image || candidate.productImage || null,
      quantity: 1,
      shopProductId: shopId ? candidate.id : undefined,
      productId: candidate.productId || candidate.id,
    };
    setBundleItems((prev) => [...prev, newItem]);
  };

  const handleUpdateQty = (index: number, qty: number) => {
    const safeQty = Math.max(1, Math.floor(qty) || 1);
    setBundleItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, quantity: safeQty } : item))
    );
  };

  const handleRemoveItem = (index: number) => {
    setBundleItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    try {
      setIsSubmitting(true);
      if (actionType === "clear") {
        await onConfirm({ isBundle: false, bundleItems: [] });
      } else {
        await onConfirm({ isBundle: true, bundleItems });
      }
      onClose();
    } catch (error) {
      console.error("Batch bundle action failed:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="relative flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
      onClick={(e) => e.stopPropagation()}
    >
      {/* 顶栏 */}
      <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Boxes size={17} />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-black text-foreground truncate">批量配置配件清单 (BOM)</h2>
            <p className="mt-0.5 text-[11px] font-medium text-muted-foreground truncate">
              已选中 <strong className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">{selectedCount}</strong> 件商品进行组合发货配置
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          aria-label="关闭弹窗"
          className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:hover:bg-white/10 cursor-pointer"
        >
          <X size={16} />
        </button>
      </div>

      {/* 表单内容 */}
      <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-4 custom-scrollbar">
          {/* 模式分段胶囊 */}
          <div className="grid grid-cols-2 gap-1 rounded-full border border-black/10 bg-black/[0.03] p-1 dark:border-white/12 dark:bg-white/[0.04]">
            <button
              type="button"
              onClick={() => setActionType("configure")}
              className={cn(
                "flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors cursor-pointer",
                actionType === "configure"
                  ? "bg-foreground text-background dark:bg-white dark:text-black"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Boxes size={14} /> 批量统一配置配件
            </button>
            <button
              type="button"
              onClick={() => setActionType("clear")}
              className={cn(
                "flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-bold transition-colors cursor-pointer",
                actionType === "clear"
                  ? "bg-rose-600 text-white"
                  : "text-muted-foreground hover:text-rose-500"
              )}
            >
              <Trash2 size={14} /> 批量清空组合
            </button>
          </div>

          {actionType === "clear" ? (
            <div className="rounded-2xl border border-rose-500/20 bg-rose-500/[0.06] p-5 text-center space-y-2.5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-500">
                <AlertCircle size={20} />
              </div>
              <h3 className="text-sm font-black text-foreground">确认清空组合商品配置？</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto leading-relaxed">
                确认后，选中的 <strong className="font-mono font-bold tabular-nums text-foreground">{selectedCount}</strong> 件商品将全部恢复为普通单品，发货与出库时不再自动关联扣减子配件。
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* 提示条 */}
              <div className="flex items-start gap-2 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] px-3.5 py-3 text-xs text-emerald-700 dark:text-emerald-400">
                <Boxes size={15} className="shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  统一为所选商品配置随单赠送或打包的配件（如礼盒、煤油、火石等），发货时系统将按设定配比自动扣减子配件批次库存。
                </span>
              </div>

              {/* 已选子配件列表 */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1 text-xs font-bold text-muted-foreground">
                  <span>
                    配件清单 (<span className="font-mono tabular-nums">{bundleItems.length}</span>)
                  </span>
                  <span>每件配比数量</span>
                </div>

                {bundleItems.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-black/12 py-7 text-center text-xs text-muted-foreground space-y-1 dark:border-white/15">
                    <Package size={22} className="mx-auto text-muted-foreground/50 mb-1" />
                    <div className="font-semibold text-foreground/80">暂未添加配件</div>
                    <div className="text-[11px] opacity-75">点击下方按钮搜索并添加物料</div>
                  </div>
                ) : (
                  <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.08] bg-black/[0.015] dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-white/[0.02]">
                    {bundleItems.map((item, index) => (
                      <div
                        key={item.id + "-" + index}
                        className="flex items-center justify-between gap-2.5 p-2.5 sm:px-3.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          {item.image ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={item.image}
                              alt={item.name}
                              className="h-9 w-9 shrink-0 rounded-xl object-cover border border-black/10 dark:border-white/10"
                            />
                          ) : (
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/[0.04] text-muted-foreground dark:bg-white/[0.06]">
                              <Package size={15} />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-foreground truncate" title={item.name}>
                              {item.name}
                            </div>
                            <div className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                              SKU: {item.sku || "无编码"}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="inline-flex items-center rounded-full border border-black/10 bg-white p-0.5 dark:border-white/12 dark:bg-[#111622]">
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(index, item.quantity - 1)}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 cursor-pointer"
                              title="减少"
                            >
                              <Minus size={12} />
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={item.quantity}
                              onChange={(e) => handleUpdateQty(index, parseInt(e.target.value, 10) || 1)}
                              className="h-6 w-8 bg-transparent text-center font-mono text-xs font-bold tabular-nums text-foreground outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateQty(index, item.quantity + 1)}
                              className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 cursor-pointer"
                              title="增加"
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(index)}
                            className="flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                            title="移除"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 添加配件入口与搜索面板 */}
              {!isPickerOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsPickerOpen(true);
                    handleSearchCandidates(searchText, true);
                  }}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-black/15 bg-black/[0.015] text-xs font-bold text-foreground/80 transition-colors hover:border-emerald-500/40 hover:bg-emerald-500/[0.04] hover:text-emerald-600 dark:border-white/15 dark:bg-white/[0.02] dark:hover:text-emerald-400 cursor-pointer"
                >
                  <Plus size={15} /> 添加子配件 / 礼盒 / 物料
                </button>
              ) : (
                <div className="rounded-2xl border border-black/[0.08] bg-black/[0.02] p-3.5 space-y-3 dark:border-white/[0.08] dark:bg-white/[0.025]">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                      <Search size={13} className="text-emerald-600 dark:text-emerald-400" /> 搜索并添加子配件
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsPickerOpen(false)}
                      className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                    >
                      收起
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      value={searchText}
                      onChange={(e) => {
                        setSearchText(e.target.value);
                        handleSearchCandidates(e.target.value);
                      }}
                      placeholder="输入商品名或 SKU 搜索（如：礼盒、煤油、火石、皮套）"
                      className="h-9.5 w-full rounded-full border border-black/10 bg-white px-4 text-xs text-foreground outline-none transition-colors focus:border-emerald-500/50 dark:border-white/12 dark:bg-[#111622]"
                    />
                  </div>

                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                    {isLoadingCandidates ? (
                      <div className="py-5 text-center text-xs text-muted-foreground">搜索中...</div>
                    ) : candidates.length === 0 ? (
                      <div className="py-5 text-center text-xs text-muted-foreground">未找到相关商品</div>
                    ) : (
                      candidates.map((candidate) => {
                        const isAdded = bundleItems.some(
                          (item) => item.id === candidate.id || (item.shopProductId && item.shopProductId === candidate.id)
                        );
                        return (
                          <div
                            key={candidate.id}
                            className={cn(
                              "flex items-center justify-between gap-2.5 rounded-xl border p-2 transition-colors",
                              isAdded
                                ? "border-transparent bg-black/[0.03] opacity-60 pointer-events-none dark:bg-white/[0.03]"
                                : "border-black/[0.06] bg-white hover:border-emerald-500/35 cursor-pointer dark:border-white/[0.08] dark:bg-[#111622]"
                            )}
                            onClick={() => !isAdded && handleAddCandidate(candidate)}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              {candidate.image || candidate.productImage ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={candidate.image || candidate.productImage || ""}
                                  alt=""
                                  className="h-7.5 w-7.5 shrink-0 rounded-lg object-cover border border-black/10 dark:border-white/10"
                                />
                              ) : (
                                <div className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg bg-black/[0.04] text-muted-foreground dark:bg-white/[0.06]">
                                  <Package size={14} />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold text-foreground">
                                  {candidate.name || candidate.productName}
                                </div>
                                <div className="truncate font-mono text-[10px] text-muted-foreground">
                                  SKU: {candidate.sku || "无编码"}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={isAdded}
                              className={cn(
                                "h-7 rounded-full px-3 text-[11px] font-bold transition-colors shrink-0 cursor-pointer",
                                isAdded
                                  ? "bg-transparent text-muted-foreground"
                                  : "bg-emerald-500/12 text-emerald-600 hover:bg-emerald-500 hover:text-white dark:text-emerald-400"
                              )}
                            >
                              {isAdded ? "已添加" : "添加"}
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 分区底栏 */}
        <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="flex-1 sm:flex-none h-10 rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10 cursor-pointer"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={isSubmitting || (actionType === "configure" && bundleItems.length === 0)}
            className={cn(
              "flex-1 sm:flex-none inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-5 text-xs font-bold transition-opacity disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer",
              actionType === "clear"
                ? "bg-rose-600 text-white hover:opacity-90"
                : "bg-foreground text-background hover:opacity-90 dark:bg-white dark:text-black"
            )}
          >
            <CheckCircle size={15} />
            {isSubmitting ? "正在应用..." : actionType === "clear" ? "确认清空组合配置" : "确认批量应用配件"}
          </button>
        </div>
      </form>
    </div>
  );
};

export const BatchBundleModal = ({
  isOpen,
  onClose,
  onConfirm,
  selectedCount,
  shopId,
  libraryId,
}: BatchBundleModalProps) => {
  useEffect(() => {
    if (!isOpen) return;
    const originalStyle = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalStyle;
    };
  }, [isOpen]);

  if (typeof document === "undefined" || !isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-60000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onClick={onClose}
    >
      <BatchBundleForm
        onClose={onClose}
        onConfirm={onConfirm}
        selectedCount={selectedCount}
        shopId={shopId}
        libraryId={libraryId}
      />
    </div>,
    document.body
  );
};
