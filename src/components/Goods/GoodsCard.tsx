import { memo, useState } from "react";
import { Edit, Package, Truck, Trash2, Check, ShoppingBag, Copy } from "lucide-react";
import Image from "next/image";
import { Product } from "@/lib/types";
import { getCategoryName, cn } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";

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

export const GoodsCard = memo(function GoodsCard({
  product,
  onEdit,
  onDelete,
  onPurchase,
  lowStockThreshold = 10,
  isSelected = false,
  anySelected = false,
  onToggleSelect,
  priority,
  hideDiscontinuedState = false,
  stockTitle = "库存",
  stockUnit = "件",
  disableLowStockTone = false,
  shopLabel,
}: {
  product: Product;
  onEdit?: (product: Product) => void;
  onDelete?: (id: string, name: string) => void;
  onPurchase?: (product: Product) => void;
  lowStockThreshold?: number;
  isSelected?: boolean;
  anySelected?: boolean;
  onToggleSelect?: (id: string, e?: React.MouseEvent) => void;
  priority?: boolean;
  hideDiscontinuedState?: boolean;
  stockTitle?: string;
  stockUnit?: string;
  disableLowStockTone?: boolean;
  shopLabel?: string;
}) {
  const [isCopied, setIsCopied] = useState(false);
  const { showToast } = useToast();

  const handleCopyName = (e: React.MouseEvent) => {
    e.stopPropagation();
    void navigator.clipboard.writeText(product.name).then(() => {
      setIsCopied(true);
      showToast("商品名称已复制", "success");
      setTimeout(() => setIsCopied(false), 2000);
    });
  };

  const handleCardClick = (e: React.MouseEvent) => {
    if (onToggleSelect) {
      onToggleSelect(product.id, e);
    }
  };

  return (
    <div
      onClick={handleCardClick}
      className={cn(
        "group relative flex cursor-pointer flex-col overflow-hidden rounded-[22px] border bg-white transition-colors dark:bg-[#111622] sm:rounded-[24px]",
        isSelected
          ? "border-foreground ring-1 ring-inset ring-foreground/15 dark:border-white/80 dark:ring-white/20"
          : "border-black/8 hover:border-black/18 dark:border-white/10 dark:hover:border-white/20",
        product.isDiscontinued && !hideDiscontinuedState && "opacity-85"
      )}
    >
      {/* 已停产印章遮罩 */}
      {product.isDiscontinued && !hideDiscontinuedState ? (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center overflow-hidden">
          <div className="absolute inset-0 bg-white/60 dark:bg-black/75" />
          <div className="relative z-10 -rotate-45 select-none whitespace-nowrap text-5xl font-black tracking-widest text-rose-600/40 dark:text-rose-500/35 sm:text-6xl">
            已停产
          </div>
        </div>
      ) : null}

      {/* 商品封面图 */}
      <div className="relative aspect-4/3 w-full overflow-hidden bg-black/[0.025] dark:bg-white/[0.03]">
        {/* 左上角多选圆圈 */}
        <div
          className={cn(
            "absolute left-2.5 top-2.5 z-10 transition-opacity duration-150 sm:left-3 sm:top-3",
            isSelected || anySelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          )}
        >
          <button
            type="button"
            aria-label={isSelected ? "取消勾选商品" : "勾选商品"}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect?.(product.id, e);
            }}
            className={cn(
              "flex h-5.5 w-5.5 cursor-pointer items-center justify-center rounded-full border transition-colors",
              isSelected
                ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                : "border-black/20 bg-white/95 text-transparent shadow-xs hover:border-foreground/50 dark:border-white/25 dark:bg-[#151c2b]/95"
            )}
          >
            {isSelected ? <Check size={12} strokeWidth={3.5} /> : null}
          </button>
        </div>

        {product.image ? (
          <Image
            src={resolveImageUrl(product.image)}
            alt={product.name}
            fill
            unoptimized
            sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
            priority={priority}
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Package size={32} strokeWidth={1.3} className="text-muted-foreground/25" />
          </div>
        )}

        {/* 右上角快捷操作组（桌面端悬停平滑淡入，零缩放抖动） */}
        <div className="absolute right-2.5 top-2.5 z-10 hidden flex-col gap-1.5 opacity-100 transition-opacity duration-150 sm:flex lg:opacity-0 lg:group-hover:opacity-100">
          {onPurchase ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPurchase(product);
              }}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-foreground shadow-sm transition-colors hover:border-emerald-500/35 hover:text-emerald-600 dark:border-white/15 dark:bg-[#151c2b] dark:hover:text-emerald-400"
              title="采购进货"
              aria-label="采购进货"
            >
              <ShoppingBag size={14} />
            </button>
          ) : null}
          {onEdit ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEdit(product);
              }}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-foreground shadow-sm transition-colors hover:border-sky-500/35 hover:text-sky-600 dark:border-white/15 dark:bg-[#151c2b] dark:hover:text-sky-400"
              title="编辑商品"
              aria-label="编辑商品"
            >
              <Edit size={14} />
            </button>
          ) : null}
          {onDelete ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(product.id, product.name);
              }}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-rose-600 shadow-sm transition-colors hover:border-rose-500/35 hover:bg-rose-600 hover:text-white dark:border-white/15 dark:bg-[#151c2b] dark:text-rose-400 dark:hover:bg-rose-600 dark:hover:text-white"
              title="删除商品"
              aria-label="删除商品"
            >
              <Trash2 size={14} />
            </button>
          ) : null}
        </div>
      </div>

      {/* 内容区 */}
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <div>
          <h3 className="mb-2 line-clamp-2 text-[13px] font-bold leading-snug text-foreground sm:mb-2.5 sm:text-[14px]">
            <span>{product.name}</span>
            <button
              type="button"
              onClick={handleCopyName}
              className={cn(
                "ml-1 inline-flex cursor-pointer items-center justify-center rounded-md p-1 align-middle transition-opacity",
                isCopied
                  ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "text-muted-foreground opacity-0 hover:bg-black/[0.06] hover:text-foreground group-hover:opacity-100 dark:hover:bg-white/[0.08]"
              )}
              title="复制商品名称"
              aria-label="复制商品名称"
            >
              {isCopied ? <Check size={12} strokeWidth={3} /> : <Copy size={12} />}
            </button>
          </h3>

          <div className="flex min-h-[22px] flex-wrap items-center gap-1.5">
            {product.sku ? (
              <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-black/8 bg-black/[0.03] px-2 font-mono text-[10.5px] font-semibold leading-none text-foreground/85 dark:border-white/10 dark:bg-white/[0.06]">
                {product.sku}
              </span>
            ) : null}
            <span className="inline-flex h-5 items-center gap-1 rounded-full border border-teal-500/20 bg-teal-500/10 px-2 text-[10.5px] font-semibold leading-none text-teal-700 dark:text-teal-300">
              <Package size={10} strokeWidth={2.5} className="shrink-0" />
              <span className="max-w-[90px] truncate">{getCategoryName(product.category)}</span>
            </span>
            {product.supplierId ? (
              <span className="inline-flex h-5 items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2 text-[10.5px] font-semibold leading-none text-sky-700 dark:text-sky-300">
                <Truck size={10} className="shrink-0" />
                <span className="max-w-[96px] truncate">
                  {product.supplier?.name || "未知供应商"}
                </span>
              </span>
            ) : null}
            {shopLabel ? (
              <span className="inline-flex h-5 items-center rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 text-[10.5px] font-semibold leading-none text-emerald-700 dark:text-emerald-300">
                <span className="max-w-[96px] truncate">{shopLabel}</span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex-1" />

        {/* 底部指标：库存 / 关联门店 与 进货单价 */}
        <div className="mt-3 flex items-end justify-between border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
          <div>
            <p className="text-[10.5px] font-medium text-muted-foreground">{stockTitle}</p>
            <p className="mt-0.5 flex items-baseline font-mono leading-none tabular-nums">
              {product.stock === 0 && !disableLowStockTone ? (
                <>
                  <span className="text-sm font-black text-rose-600 dark:text-rose-400 sm:text-base">0</span>
                  <span className="ml-0.5 text-[10.5px] font-semibold text-rose-500/80">{stockUnit}</span>
                </>
              ) : !disableLowStockTone && product.stock < lowStockThreshold ? (
                <>
                  <span className="text-sm font-black text-amber-600 dark:text-amber-400 sm:text-base">{product.stock}</span>
                  <span className="ml-0.5 text-[10.5px] font-semibold text-amber-500/80">{stockUnit}</span>
                </>
              ) : (
                <>
                  <span className="text-sm font-black text-foreground sm:text-base">{product.stock}</span>
                  <span className="ml-0.5 text-[10.5px] font-medium text-muted-foreground">{stockUnit}</span>
                </>
              )}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10.5px] font-medium text-muted-foreground">进货单价</p>
            <p className="mt-0.5 font-mono text-[15px] font-black leading-none tabular-nums text-foreground sm:text-base">
              ¥{Number(product.costPrice || 0).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>

        {/* 移动端操作行 */}
        {(onPurchase || onEdit || onDelete) ? (
          <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.07] sm:hidden">
            {onPurchase ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPurchase(product);
                }}
                className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                title="采购进货"
                aria-label="采购进货"
              >
                <ShoppingBag size={13.5} />
              </button>
            ) : null}
            {onEdit ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(product);
                }}
                className="inline-flex h-7.5 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full border border-black/10 bg-black/[0.03] px-2.5 text-[11px] font-bold text-foreground dark:border-white/12 dark:bg-white/[0.06]"
                title="编辑"
              >
                <Edit size={12.5} />
                <span>编辑</span>
              </button>
            ) : null}
            {onDelete ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(product.id, product.name);
                }}
                className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                title="删除"
                aria-label="删除"
              >
                <Trash2 size={13.5} />
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}, (prev, next) => {
  return (
    prev.onEdit === next.onEdit &&
    prev.onDelete === next.onDelete &&
    prev.onPurchase === next.onPurchase &&
    prev.isSelected === next.isSelected &&
    prev.anySelected === next.anySelected &&
    prev.lowStockThreshold === next.lowStockThreshold &&
    prev.priority === next.priority &&
    prev.stockTitle === next.stockTitle &&
    prev.stockUnit === next.stockUnit &&
    prev.disableLowStockTone === next.disableLowStockTone &&
    prev.shopLabel === next.shopLabel &&
    prev.product.id === next.product.id &&
    prev.product.name === next.product.name &&
    prev.product.stock === next.product.stock &&
    prev.product.costPrice === next.product.costPrice &&
    prev.product.image === next.product.image &&
    prev.product.sku === next.product.sku &&
    prev.product.supplierId === next.product.supplierId &&
    prev.product.supplier?.name === next.product.supplier?.name &&
    prev.product.categoryId === next.product.categoryId &&
    prev.product.isDiscontinued === next.product.isDiscontinued &&
    prev.hideDiscontinuedState === next.hideDiscontinuedState
  );
});
