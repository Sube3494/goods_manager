"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { X, Package, Eye, EyeOff, Hash, Maximize, Minimize, BarChart3, Loader2 } from "lucide-react";

import { PurchaseOrder } from "@/lib/types";
import { sortPurchaseItems } from "@/lib/pinyin";
import { cn } from "@/lib/utils";

interface PurchaseOverviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  purchases: PurchaseOrder[];
}

const CARD_CONTENT_VISIBILITY_STYLE = {
  contentVisibility: "auto",
  containIntrinsicSize: "200px",
} as CSSProperties;

export function PurchaseOverviewModal({ isOpen, onClose, purchases }: PurchaseOverviewModalProps) {
  const [showSku, setShowSku] = useState(true);
  const [showIndex, setShowIndex] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isRendered, setIsRendered] = useState(false);

  if (!isOpen && isRendered) {
    setIsRendered(false);
  }

  useEffect(() => {
    if (!isOpen) return;

    const timer = setTimeout(() => setIsRendered(true), 80);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (isFullscreen) {
        setIsFullscreen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isFullscreen, onClose]);

  const stats = useMemo(() => {
    const orderCount = purchases.length;

    const productMap = new Map<
      string,
      {
        name: string;
        sku: string;
        totalQty: number;
        image?: string;
        supplierId?: string;
        supplierName?: string;
      }
    >();

    for (const po of purchases) {
      for (const item of po.items) {
        const pid = item.shopProductId || item.productId || "";
        if (!pid) {
          continue;
        }
        const name = item.shopProduct?.productName || item.shopProduct?.name || "未知商品";
        const sku = item.shopProduct?.sku || "";
        const qty = item.quantity || 0;
        const sid = item.supplierId || item.shopProduct?.supplierId || item.product?.supplierId || "";
        const sname =
          item.supplier?.name || (item.product as { supplier?: { name: string } })?.supplier?.name || "";
        const image = item.shopProduct?.image || item.image;

        if (productMap.has(pid)) {
          productMap.get(pid)!.totalQty += qty;
        } else {
          productMap.set(pid, { name, sku, totalQty: qty, image, supplierId: sid, supplierName: sname });
        }
      }
    }

    let products = Array.from(productMap.values());
    products = sortPurchaseItems(products, (p) => p.sku, (p) => p.name);

    const totalQty = products.reduce((s, p) => s + p.totalQty, 0);

    return { orderCount, products, totalQty };
  }, [purchases]);

  if (typeof document === "undefined" || !isOpen) return null;

  return createPortal(
    <div
      className={cn(
        "fixed inset-0 z-85000 flex items-center justify-center overflow-hidden",
        isFullscreen ? "p-0" : "p-3 sm:p-4"
      )}
    >
      <div className="fixed inset-0 bg-black/55 animate-modal-overlay" onClick={onClose} />
      <div
        className={cn(
          "relative z-10 flex flex-col overflow-hidden bg-white shadow-2xl animate-modal-content dark:bg-[#111622]",
          isFullscreen
            ? "h-dynamic-screen w-screen max-h-none max-w-none rounded-none border-none"
            : "max-h-[min(92dvh,900px)] w-full max-w-6xl rounded-[28px] border border-black/10 dark:border-white/12"
        )}
      >
        {/* 顶栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <BarChart3 size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-[16px] font-bold tracking-tight text-foreground sm:text-lg">
                {stats.orderCount === 1 ? "采购单明细汇总" : "批量进货明细汇总"}
              </h2>
              <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-muted-foreground">
                {stats.orderCount === 1 && purchases[0]?.id ? `${purchases[0].id} · ` : `共 ${stats.orderCount} 单 · `}
                {stats.products.length} 款 · 合计 {stats.totalQty} 件
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setShowIndex((prev) => !prev)}
              className={cn(
                "inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors",
                showIndex
                  ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                  : "border-black/10 bg-black/[0.02] text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
              )}
              title={showIndex ? "隐藏序号" : "显示序号"}
            >
              <Hash size={13} />
              <span className="hidden sm:inline">序号</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSku((prev) => !prev)}
              className={cn(
                "inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors",
                showSku
                  ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                  : "border-black/10 bg-black/[0.02] text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
              )}
              title={showSku ? "隐藏商品编码" : "显示商品编码"}
            >
              {showSku ? <Eye size={13} /> : <EyeOff size={13} />}
              <span className="hidden sm:inline">编码</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((prev) => !prev)}
              className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-black/[0.02] px-3 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
              title={isFullscreen ? "退出全屏" : "全屏模式"}
            >
              {isFullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
              <span className="hidden sm:inline">{isFullscreen ? "退出全屏" : "全屏"}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="ml-0.5 flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 内容网格 */}
        <div
          className="flex flex-1 flex-col gap-6 overflow-y-auto p-4 custom-scrollbar sm:p-6"
          style={{
            WebkitOverflowScrolling: "touch",
            overscrollBehavior: "contain",
          }}
        >
          {!isRendered ? (
            <div className="flex flex-1 items-center justify-center gap-2 py-20 text-xs font-medium text-muted-foreground">
              <Loader2 size={18} className="animate-spin text-sky-500" />
              <span>正在整理商品汇总视图...</span>
            </div>
          ) : stats.products.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-20 text-center text-muted-foreground">
              <Package size={32} className="opacity-35" />
              <span className="text-sm font-bold text-foreground">暂无可汇总的商品</span>
            </div>
          ) : (
            <div
              className={cn(
                "grid gap-3 sm:gap-4",
                isFullscreen
                  ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8"
                  : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"
              )}
              style={{ contain: "paint" }}
            >
              {stats.products.slice(0, 200).map((p, i) => (
                <div
                  key={`${p.sku || p.name}-${i}`}
                  className="group relative aspect-square shrink-0 overflow-hidden rounded-2xl border border-black/8 bg-black/[0.025] dark:border-white/10 dark:bg-[#161c2a]"
                  style={CARD_CONTENT_VISIBILITY_STYLE}
                  title={`${p.name}${p.sku ? ` (${p.sku})` : ""} ×${p.totalQty}`}
                >
                  {p.image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={p.image}
                      alt={p.sku || p.name || "商品图"}
                      loading="lazy"
                      decoding="async"
                      fetchPriority="low"
                      className="pointer-events-none h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Package size={32} className="text-muted-foreground/30" />
                    </div>
                  )}

                  {/* 数量角标 */}
                  <div className="absolute right-2 top-2 z-10 flex items-center gap-0.5 rounded-full border border-white/15 bg-black/85 px-2.5 py-1 font-mono text-sm font-black leading-none tabular-nums text-white sm:text-base">
                    <span className="text-[10px] font-normal opacity-75">×</span>
                    <span>{p.totalQty}</span>
                  </div>

                  {/* 序号角标 */}
                  {showIndex ? (
                    <div className="absolute left-2 top-2 z-10 rounded-full border border-white/15 bg-black/80 px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-white">
                      #{i + 1}
                    </div>
                  ) : null}

                  {/* 底部微渐变保护文字对比度 */}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-0 h-14 bg-linear-to-t from-black/65 to-transparent" />

                  {/* SKU 编码胶囊 */}
                  {showSku ? (
                    <div className="absolute bottom-2 left-2 right-2 z-10 flex">
                      <div className="flex max-w-full items-center overflow-hidden rounded-full border border-white/15 bg-black/82 px-2.5 py-1 text-white">
                        {p.sku ? (
                          <span className="min-w-0 truncate font-mono text-[10.5px] font-bold tracking-tight" title={p.sku}>
                            {p.sku}
                          </span>
                        ) : (
                          <span className="text-[10.5px] text-white/40">-</span>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
