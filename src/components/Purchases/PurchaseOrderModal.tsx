"use client";

import { useState, useEffect, useMemo, useCallback, useRef, memo } from "react";
import { createPortal } from "react-dom";
import { X, Check, CheckCircle, Package, Truck, Calendar, Plus, Minus, Trash2, ListOrdered, FileText, ShoppingBag, Download, AlertCircle, MapPin, BarChart3, Search, Loader2 } from "lucide-react";
import { PurchaseOrder, Product, PurchaseOrderItem, PurchaseStatus, User as UserType, Supplier, Shop } from "@/lib/types";
import { DatePicker } from "@/components/ui/DatePicker";
import { ProductSelectionModal } from "./ProductSelectionModal";
import { uploadFileWithChunking } from "@/lib/uploadWithChunking";
import { ImageGallery } from "@/components/ui/ImageGallery";
import { useToast } from "@/components/ui/Toast";
import { sortPurchaseItems } from "@/lib/pinyin";
import { useUser } from "@/hooks/useUser";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { AUTO_INBOUND_TYPE } from "@/lib/purchaseOrderTypes";
import { formatLocalDateTime, parseAsShanghaiTime } from "@/lib/dateUtils";
import { isShopNameMatch } from "@/lib/shopIdentity";
import { isAddressDisabled } from "@/lib/addressBook";

interface PurchaseOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: PurchaseOrder & { costBackfill?: boolean }) => void | Promise<void>;
  onExport?: (po: PurchaseOrder) => void;
  onOverview?: (po: PurchaseOrder) => void;
  initialData?: (PurchaseOrder & { isDraft?: boolean }) | null;
  readOnly?: boolean;
  allowCostEdit?: boolean;
  costBackfillItemId?: string | null;
  defaultType?: "Purchase" | "Inbound";
  onCreateNew?: () => void;
  lockShop?: boolean;
  allowDirectReceipt?: boolean;
  notice?: string;
}

const PurchaseItemRow = memo(({ 
    item, 
    readOnly, 
    products, 
    suppliers, 
    onUpdate, 
    onRemove,
    quantityInput,
    onQuantityInputChange,
    onQuantityInputBlur,
    costPriceInput,
    onCostPriceInputChange,
    onCostPriceInputBlur,
    lineTotalInput,
    onLineTotalInputChange,
    onLineTotalInputBlur,
    allowCostEdit,
    isChecked,
    onToggle,
    onManageShelfLife
  }: { 
    item: PurchaseOrderItem; 
    readOnly: boolean; 
    products: Product[]; 
    suppliers: Supplier[];
    onUpdate: (productId: string, field: keyof PurchaseOrderItem | "lineTotal", value: string | number) => void;
    onRemove: (productId: string) => void;
    quantityInput?: string;
    onQuantityInputChange?: (productId: string, value: string) => void;
    onQuantityInputBlur?: (productId: string) => void;
    costPriceInput?: string;
    onCostPriceInputChange?: (productId: string, value: string) => void;
    onCostPriceInputBlur?: (productId: string) => void;
    lineTotalInput?: string;
    onLineTotalInputChange?: (productId: string, value: string) => void;
    onLineTotalInputBlur?: (productId: string) => void;
    allowCostEdit?: boolean;
    isChecked?: boolean;
    onToggle?: (productId: string) => void;
    onManageShelfLife?: (item: PurchaseOrderItem) => void;
  }) => {
    const itemKey = item.shopProductId || item.productId || "";
    const productData = useMemo(() => {
        const p = products.find(g => g.id === itemKey);
        const supplierId = item.shopProduct?.supplierId || item.supplierId;
        return {
            imageUrl: item.shopProduct?.image || item.image || item.product?.image || p?.image,
            productName: item.shopProduct?.productName || item.shopProduct?.name || item.product?.name || p?.name || "加载中...",
            productSku: item.shopProduct?.sku || item.product?.sku || p?.sku || "",
            supplierName: suppliers.find(s => s.id === supplierId)?.name,
            remark: item.shopProduct?.remark || item.product?.remark || p?.remark
        };
    }, [item, products, suppliers, itemKey]);

    const isBatchMode = onToggle !== undefined;
    const [confirmingDelete, setConfirmingDelete] = useState(false);

    const handleDeleteClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();
        if (confirmingDelete) {
            onRemove(itemKey);
        } else {
            setConfirmingDelete(true);
            setTimeout(() => setConfirmingDelete(false), 2500);
        }
    }, [confirmingDelete, itemKey, onRemove]);

    return (
        <div
            className={cn(
                "group relative flex flex-col items-center gap-3 px-3 py-3 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02] sm:grid sm:gap-4 sm:px-5 sm:py-3.5",
                isBatchMode
                    ? isChecked
                        ? "cursor-pointer bg-rose-500/[0.06] dark:bg-rose-500/[0.1]"
                        : "cursor-pointer"
                    : "",
                readOnly ? "sm:grid-cols-[1fr_100px_120px_120px]" : "sm:grid-cols-[1fr_90px_120px_120px_48px]"
            )}
            onClick={isBatchMode ? () => onToggle(itemKey) : undefined}
        >
            {/* 商品信息列 */}
            <div className="flex w-full min-w-0 items-center gap-3">
                {isBatchMode ? (
                    <div className="hidden shrink-0 items-center justify-center sm:flex">
                        <div className={cn(
                            "flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors",
                            isChecked
                                ? "border-rose-600 bg-rose-600 text-white"
                                : "border-black/20 bg-white group-hover:border-rose-500/60 dark:border-white/25 dark:bg-white/[0.04]"
                        )}>
                            {isChecked ? <Check size={11} strokeWidth={3.5} /> : null}
                        </div>
                    </div>
                ) : null}
                <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-black/8 bg-black/[0.025] dark:border-white/10 dark:bg-white/[0.04]">
                    {productData.imageUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                            src={productData.imageUrl}
                            alt="商品"
                            className="h-full w-full object-cover"
                        />
                    ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground/40">
                            <Package size={16} />
                        </div>
                    )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex min-w-0 flex-col gap-0.5">
                        <div className="flex items-start justify-between gap-2">
                            <span className="line-clamp-2 text-xs font-bold text-foreground sm:text-[13.5px]">
                                {productData.productName}
                            </span>
                            {!readOnly && (
                                isBatchMode ? (
                                    <div className={cn(
                                        "flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors sm:hidden",
                                        isChecked
                                            ? "border-rose-600 bg-rose-600 text-white"
                                            : "border-black/20 bg-white dark:border-white/25 dark:bg-white/[0.04]"
                                    )}>
                                        {isChecked ? <Check size={11} strokeWidth={3.5} /> : null}
                                    </div>
                                ) : (
                                     <button
                                        type="button"
                                        onClick={handleDeleteClick}
                                        className={cn(
                                            "inline-flex h-7.5 shrink-0 cursor-pointer flex-nowrap items-center justify-center gap-1 rounded-full px-2.5 transition-colors sm:hidden",
                                            confirmingDelete
                                                ? "min-w-[54px] bg-rose-600 text-white"
                                                : "min-w-[30px] text-muted-foreground hover:bg-rose-500/12 hover:text-rose-600"
                                        )}
                                        title="移除商品"
                                    >
                                        <Trash2 size={13.5} className="shrink-0" />
                                        {confirmingDelete ? <span className="whitespace-nowrap text-[10px] font-bold">确认</span> : null}
                                    </button>
                                )
                            )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            {productData.productSku ? (
                                <span className="rounded-md border border-black/8 bg-black/[0.03] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground dark:border-white/10 dark:bg-white/[0.05]">
                                    #{productData.productSku}
                                </span>
                            ) : null}
                            {productData.supplierName ? (
                                <span className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
                                    · {productData.supplierName}
                                </span>
                            ) : null}
                            {productData.remark ? (
                                <span className="flex w-fit max-w-full items-center gap-1 truncate rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[10.5px] text-amber-700 dark:text-amber-400">
                                    <span className="shrink-0 font-bold opacity-80">注:</span>
                                    <span className="truncate leading-none">{productData.remark}</span>
                                </span>
                            ) : null}
                            {readOnly && item.shopProduct?.isShelfLife ? (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (onManageShelfLife) {
                                            onManageShelfLife(item);
                                        }
                                    }}
                                    className={cn(
                                        "flex w-fit max-w-full cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold transition-colors",
                                        item.batches && item.batches.length > 0
                                            ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/16 dark:text-emerald-400"
                                            : "border-amber-500/30 bg-amber-500/12 text-amber-700 hover:bg-amber-500/20 dark:text-amber-400"
                                    )}
                                >
                                    <Calendar size={10.5} className="shrink-0" />
                                    {item.batches && item.batches.length > 0 ? (
                                        <span className="font-mono tabular-nums">生产日期: {new Date(item.batches[0].productionDate!).toISOString().split("T")[0]}</span>
                                    ) : (
                                        <span>未录生产日期 · 点击录入</span>
                                    )}
                                </button>
                            ) : null}
                        </div>
                    </div>
                </div>
            </div>

            {/* 数量 / 单价 / 小计 */}
            <div className="grid w-full grid-cols-3 items-center gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.06] sm:contents sm:border-0 sm:pt-0">
                <div className="flex flex-col items-center justify-center sm:block">
                    <label className="mb-1 text-[10px] font-semibold text-muted-foreground sm:hidden">数量</label>
                    {readOnly ? (
                        <div className="flex h-9 w-full items-center justify-center rounded-xl border border-black/8 bg-black/[0.025] font-mono text-xs font-bold tabular-nums text-foreground dark:border-white/10 dark:bg-white/[0.04]">
                            {item.quantity}
                        </div>
                    ) : (
                        <input
                            type="number"
                            min="1"
                            value={quantityInput ?? ""}
                            onChange={(e) => onQuantityInputChange?.(itemKey, e.target.value)}
                            onBlur={() => onQuantityInputBlur?.(itemKey)}
                            className="h-9 w-full rounded-xl border border-black/10 bg-black/[0.02] px-2.5 py-1 text-center font-mono text-xs font-bold tabular-nums text-foreground outline-none transition-colors focus:border-foreground/35 focus:bg-white no-spinner dark:border-white/10 dark:bg-white/[0.04] dark:focus:border-white/30 dark:focus:bg-[#0e131e]"
                        />
                    )}
                </div>

                <div className="flex flex-col items-center justify-center sm:block">
                    <label className="mb-1 text-[10px] font-semibold text-muted-foreground sm:hidden">单价</label>
                    {readOnly && !allowCostEdit ? (
                        <div className="flex h-9 w-full items-center justify-center rounded-xl border border-black/8 bg-black/[0.025] font-mono text-xs font-bold tabular-nums text-foreground dark:border-white/10 dark:bg-white/[0.04]">
                            <span className="mr-0.5 text-[10.5px] font-normal text-muted-foreground">¥</span>
                            {item.costPrice.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                        </div>
                    ) : (
                        <div className="relative w-full">
                            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] font-medium text-muted-foreground">¥</span>
                            <input
                                type="number"
                                step="any"
                                inputMode="decimal"
                                aria-label="单价"
                                value={costPriceInput ?? ""}
                                onChange={(e) => onCostPriceInputChange?.(itemKey, e.target.value.replace(/[。．，]/g, "."))}
                                onBlur={() => onCostPriceInputBlur?.(itemKey)}
                                className="h-9 w-full rounded-xl border border-black/10 bg-black/[0.02] py-1 pl-6 pr-2.5 text-right font-mono text-xs font-bold tabular-nums text-foreground outline-none transition-colors focus:border-foreground/35 focus:bg-white no-spinner dark:border-white/10 dark:bg-white/[0.04] dark:focus:border-white/30 dark:focus:bg-[#0e131e]"
                            />
                        </div>
                    )}
                </div>

                <div className="flex flex-col items-center justify-center sm:block">
                    <label className="mb-1 text-[10px] font-semibold text-muted-foreground sm:hidden">小计</label>
                    {readOnly || allowCostEdit ? (
                        <div className="flex h-9 items-center justify-end overflow-hidden whitespace-nowrap rounded-xl border border-black/8 bg-black/[0.025] px-3 font-mono text-xs font-bold tabular-nums text-foreground dark:border-white/10 dark:bg-white/[0.04]">
                            <span className="mr-0.5 text-[10.5px] font-normal text-muted-foreground">¥</span>
                            {(item.quantity * item.costPrice).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                    ) : (
                        <div className="relative w-full">
                            <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] font-medium text-muted-foreground">¥</span>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={lineTotalInput ?? ""}
                                onChange={(e) => onLineTotalInputChange?.(itemKey, e.target.value)}
                                onBlur={() => onLineTotalInputBlur?.(itemKey)}
                                className="h-9 w-full rounded-xl border border-black/10 bg-black/[0.02] py-1 pl-6 pr-3 text-right font-mono text-xs font-bold tabular-nums text-foreground outline-none transition-colors focus:border-foreground/35 focus:bg-white no-spinner dark:border-white/10 dark:bg-white/[0.04] dark:focus:border-white/30 dark:focus:bg-[#0e131e]"
                            />
                        </div>
                    )}
                </div>
                {!readOnly ? (
                    <div className="hidden w-full justify-end sm:flex sm:w-auto">
                        {!isBatchMode ? (
                            <button
                                type="button"
                                onClick={handleDeleteClick}
                                className={cn(
                                    "inline-flex h-8 shrink-0 cursor-pointer flex-nowrap items-center justify-center gap-1 rounded-full px-2 transition-colors",
                                    confirmingDelete
                                        ? "min-w-[54px] bg-rose-600 text-white"
                                        : "min-w-[32px] text-muted-foreground/60 hover:bg-rose-500/12 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100"
                                )}
                                title="移除商品"
                            >
                                <Trash2 size={14} className="shrink-0" />
                                {confirmingDelete ? <span className="whitespace-nowrap text-[10px] font-bold">确认</span> : null}
                            </button>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </div>
    );
});

PurchaseItemRow.displayName = "PurchaseItemRow";

const FeePill = memo(({
    icon: Icon,
    label,
    value,
    inputValue,
    onChange,
    onBlur,
    readOnly,
    colorClass,
    prefix = "¥"
}: {
    icon: React.ComponentType<{ size?: number; className?: string }>;
    label: string;
    value: number;
    inputValue: string;
    onChange: (val: string) => void;
    onBlur?: () => void;
    readOnly: boolean;
    colorClass: string;
    prefix?: string;
}) => (
    <div className={cn("flex h-9.5 min-w-0 items-center gap-1.5 rounded-xl border border-black/10 bg-white px-2.5 transition-colors dark:border-white/10 dark:bg-[#161c2a] sm:gap-2 sm:px-3", colorClass)}>
        <Icon size={12} className="hidden shrink-0 text-muted-foreground sm:block" />
        <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold text-muted-foreground">{label}</span>
        {readOnly ? (
            <span className="min-w-0 truncate font-mono text-xs font-bold tabular-nums text-foreground">{prefix}{value}</span>
        ) : (
            <div className="flex min-w-0 flex-1 items-center font-mono text-xs font-bold tabular-nums">
                <span className="mr-0.5 text-[11px] font-normal text-muted-foreground">{prefix}</span>
                <input
                    type="number"
                    aria-label={label}
                    value={inputValue}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={onBlur}
                    className="h-auto w-full min-w-0 bg-transparent p-0 font-mono text-xs font-bold tabular-nums text-foreground outline-none no-spinner"
                />
            </div>
        )}
    </div>
));
FeePill.displayName = "FeePill";

export function PurchaseOrderModal({
  isOpen,
  onClose,
  onSubmit,
  onCreateNew,
  onExport,
  onOverview,
  initialData,
  readOnly = false,
  allowCostEdit = false,
  costBackfillItemId = null,
  defaultType = "Purchase",
  lockShop = false,
  allowDirectReceipt = false,
  notice,
}: PurchaseOrderModalProps) {
  const { showToast } = useToast();
  const { user } = useUser();
  const router = useRouter();
  const typedUser = user as unknown as UserType;
  const activeShippingAddresses = useMemo(
    () => (typedUser?.shippingAddresses || []).filter((address) => !isAddressDisabled(address)),
    [typedUser?.shippingAddresses]
  );
  
  const [formData, setFormData] = useState<PurchaseOrder>(() => {
    if (initialData) return initialData;
    const today = new Date();
    const defaultAddress = activeShippingAddresses.find((address) => address.isDefault) || activeShippingAddresses[0];
    return {
      id: `PO-${today.toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`,
      status: "Confirmed",
      type: defaultType,
      date: defaultType === "Purchase" ? today.toISOString() : today.toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
      items: [],
      shippingFees: 0,
      extraFees: 0,
      totalAmount: 0,
      discountAmount: 0,
      shippingAddress: defaultAddress?.address || "",
      shopName: defaultAddress?.label || ""
    };
  });
  
  // Data fetch status to avoid redundant calls
  const [hasFetchedData, setHasFetchedData] = useState(false);

  const addressList = useMemo(() => {
    return activeShippingAddresses;
  }, [activeShippingAddresses]);


  // Only 'Received' status or system-generated records are truly read-only for core product/price info
  const effectiveReadOnly = readOnly || formData.status === "Received" || (initialData?.status === "Received");
  const isNewPurchase = (!initialData || Boolean(initialData.isDraft)) && formData.type === "Purchase";
  const isPurchaseShopLocked = formData.type === "Purchase" && (lockShop || !isNewPurchase);
  const [purchaseDate, purchaseTime] = formData.type === "Purchase" && formData.date
    ? formatLocalDateTime(parseAsShanghaiTime(formData.date), true).split(" ")
    : [];
  
  // Derived: system-generated records (auto-created from outbound returns) are always locked
  const isSystemGenerated =
    formData.type === "Return" ||
    formData.type === "InternalReturn" ||
    formData.type === AUTO_INBOUND_TYPE;
  const canBackfillReceivedCosts = (!readOnly || allowCostEdit)
    && !isSystemGenerated
    && formData.status === "Received"
    && (formData.type === "Purchase" || Boolean(costBackfillItemId));



  // Local state for fee inputs to allow typing "0." or decimals comfortably
  const [shippingFeeInput, setShippingFeeInput] = useState(initialData?.shippingFees?.toString() || "0");
  const [extraFeeInput, setExtraFeeInput] = useState(initialData?.extraFees?.toString() || "0");
  const [discountInput, setDiscountInput] = useState(initialData?.discountAmount?.toString() || "0");
  const formSessionRef = useRef<{ recordId: string | null; type: string } | null>(null);
  const [quantityDrafts, setQuantityDrafts] = useState<Record<string, string>>({});
  const [costPriceDrafts, setCostPriceDrafts] = useState<Record<string, string>>({});
  const [lineTotalDrafts, setLineTotalDrafts] = useState<Record<string, string>>({});

  const [isSelectionModalOpen, setIsSelectionModalOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [batchMode, setBatchMode] = useState(false);
  const [batchSelected, setBatchSelected] = useState<Set<string>>(new Set());
  const [batchConfirming, setBatchConfirming] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const purchaseCatalogFetchPath = "/api/purchase-products";
  
  // Shelf Life Modal State
  const [shelfLifeModalOpen, setShelfLifeModalOpen] = useState(false);
  const [activeShelfLifeItem, setActiveShelfLifeItem] = useState<PurchaseOrderItem | null>(null);
  const [selectedProductionDate, setSelectedProductionDate] = useState("");
  const [shelfLifeRemark, setShelfLifeRemark] = useState("");
  const [isSavingShelfLife, setIsSavingShelfLife] = useState(false);

  const parseDraftNumber = useCallback((value: string) => {
    const trimmed = value.replace(/[。．，]/g, ".").trim();
    if (trimmed === "") return null;
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) ? numeric : null;
  }, []);
  
  const handleOpenShelfLifeModal = useCallback((item: PurchaseOrderItem) => {
    setActiveShelfLifeItem(item);
    if (item.batches && item.batches.length > 0 && item.batches[0].productionDate) {
      setSelectedProductionDate(new Date(item.batches[0].productionDate).toISOString().split("T")[0]);
      setShelfLifeRemark(item.batches[0].remark || "");
    } else {
      setSelectedProductionDate(new Date().toISOString().split("T")[0]);
      setShelfLifeRemark("");
    }
    setShelfLifeModalOpen(true);
  }, []);

  const handleSaveShelfLife = async () => {
    if (!activeShelfLifeItem || !selectedProductionDate) return;
    setIsSavingShelfLife(true);
    try {
      const res = await fetch("/api/shelf-life/batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purchaseOrderItemId: activeShelfLifeItem.id,
          productionDate: selectedProductionDate,
          remark: shelfLifeRemark
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "保存保质期失败", "error");
        return;
      }
      showToast("保质期批次录入成功！", "success");
      
      setFormData(prev => ({
        ...prev,
        items: prev.items.map(item => {
          if (item.id === activeShelfLifeItem.id) {
            return {
              ...item,
              batches: [data.batch]
            };
          }
          return item;
        })
      }));
      
      setShelfLifeModalOpen(false);
      setActiveShelfLifeItem(null);
    } catch (error) {
      console.error("Failed to save shelf life batch:", error);
      showToast("保存失败", "error");
    } finally {
      setIsSavingShelfLife(false);
    }
  };
  const selectedPurchaseShopId = useMemo(
    () => shops.find((shop) => shop.name === formData.shopName)?.id || "",
    [shops, formData.shopName]
  );
  const lockedLibraryIdForPurchase = useMemo(() => {
    if (!formData.shopName || !shops.length) return undefined;
    const currentShop = shops.find((shop) => shop.name === formData.shopName);
    return currentShop?.libraryId || undefined;
  }, [shops, formData.shopName]);
  const purchaseCatalogQuery = useMemo<Record<string, string> | undefined>(() => {
    if (selectedPurchaseShopId) {
      const nextQuery: Record<string, string> = { shopId: selectedPurchaseShopId };
      return nextQuery;
    }
    if (formData.shopName) {
      const nextQuery: Record<string, string> = { shopName: formData.shopName };
      return nextQuery;
    }
    return undefined;
  }, [selectedPurchaseShopId, formData.shopName]);
  const getPurchaseItemKey = useCallback((item: PurchaseOrderItem) => item.shopProductId || item.productId || "", []);

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return formData.items;
    const query = searchQuery.toLowerCase();
    return formData.items.filter(item => {
        const product = item.product || products.find(p => p.id === getPurchaseItemKey(item));
        const nameMatch = product?.name.toLowerCase().includes(query);
        const skuMatch = product?.sku?.toLowerCase().includes(query);
        return nameMatch || skuMatch;
    });
  }, [formData.items, searchQuery, products, getPurchaseItemKey]);
  const [, setIsUploadingVoucher] = useState(false);
  const [galleryState, setGalleryState] = useState<{
    isOpen: boolean;
    images: string[];
    currentIndex: number;
  }>({
    isOpen: false,
    images: [],
    currentIndex: 0
  });

  // State for two-step inline delete confirmations
  const [isConfirmingClear, setIsConfirmingClear] = useState(false);
  const [confirmingDeleteIndex, setConfirmingDeleteIndex] = useState<number | null>(null);
  const [hoveredZone] = useState<{ type: 'payment' | 'waybill', index?: number } | null>(null);

  useEffect(() => {
      let clearTba: NodeJS.Timeout;
      if (isConfirmingClear) {
          clearTba = setTimeout(() => setIsConfirmingClear(false), 3000);
      }
      return () => clearTimeout(clearTba);
  }, [isConfirmingClear]);

  useEffect(() => {
      let deleteTba: NodeJS.Timeout;
      if (confirmingDeleteIndex !== null) {
          deleteTba = setTimeout(() => setConfirmingDeleteIndex(null), 3000);
      }
      return () => clearTimeout(deleteTba);
  }, [confirmingDeleteIndex]);

  const selectedProductIds = useMemo(() => {
    return formData.items.map(item => getPurchaseItemKey(item)).filter(Boolean);
  }, [formData.items, getPurchaseItemKey]);


  // Robust scroll lock logic: standard overflow hidden on both body and html to prevent leakage
  useEffect(() => {
    if (isOpen) {
      const originalBodyOverflow = document.body.style.overflow;
      const originalHtmlOverflow = document.documentElement.style.overflow;
      
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
      
      return () => {
        document.body.style.overflow = originalBodyOverflow;
        document.documentElement.style.overflow = originalHtmlOverflow;
      };
    }
  }, [isOpen]);

  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    
    const fetchData = async () => {
      try {
        const queryString = new URLSearchParams(purchaseCatalogQuery || {}).toString();
        const [pRes, sRes] = await Promise.all([
          fetch(queryString ? `${purchaseCatalogFetchPath}?${queryString}` : purchaseCatalogFetchPath),
          fetch("/api/suppliers")
        ]);
        
        if (pRes.ok) {
          const pData = await pRes.json();
          const items = Array.isArray(pData.items) ? pData.items : (Array.isArray(pData) ? pData : []);
          setProducts(items);
        }
        
        if (sRes.ok) {
          const sData = await sRes.json();
          setSuppliers(sData);
        }

        const shopRes = await fetch("/api/shops");
        if (shopRes.ok) {
          const shopData = await shopRes.json();
          setShops(Array.isArray(shopData?.shops) ? shopData.shops : []);
        }
        setHasFetchedData(true);
      } catch (error) {
        console.error("Failed to fetch data:", error);
      }
    };

    if (isOpen) fetchData();
    return () => cancelAnimationFrame(handle);
  }, [isOpen, hasFetchedData, purchaseCatalogFetchPath, purchaseCatalogQuery]);

  // Initialize each editing session once; background user/list updates must not overwrite a draft.
  useEffect(() => {
    if (!isOpen) {
      formSessionRef.current = null;
      return;
    }
    const recordId = initialData?.id ?? null;
    if (formSessionRef.current?.recordId === recordId && formSessionRef.current.type === defaultType) return;

    // Use setTimeout to avoid the "cascading renders" lint error while 
    // keeping initialization out of the render path (fixing the Math.random error)
    const timeoutId = setTimeout(() => {
        formSessionRef.current = { recordId, type: defaultType };
        setQuantityDrafts({});
        setLineTotalDrafts({});
        if (initialData) {
            const sortedItems = sortPurchaseItems(
                initialData.items,
                (item) => item.product?.sku,
                (item) => item.product?.name
            );
            const defaultAddress = activeShippingAddresses.find((address) => address.isDefault) || activeShippingAddresses[0];
            const canUseDefaultAddress = initialData.type !== "Purchase" || Boolean(initialData.isDraft && !lockShop);
            setFormData({
              ...initialData,
              items: sortedItems,
              shippingAddress: initialData.shippingAddress || (canUseDefaultAddress ? defaultAddress?.address : "") || "",
              shopName: initialData.shopName || (canUseDefaultAddress ? defaultAddress?.label : "") || "",
            });
            setShippingFeeInput(initialData.shippingFees?.toString() || "0");
            setExtraFeeInput(initialData.extraFees?.toString() || "0");
            setDiscountInput(initialData.discountAmount?.toString() || "0");
            setCostPriceDrafts({});
        } else {
            const newId = `PO-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`;
            
            const defaultAddress = activeShippingAddresses.find((address) => address.isDefault) || activeShippingAddresses[0];
            const defaultAddr = defaultAddress?.address || "";

            setFormData(() => ({
                id: newId,
                status: "Confirmed",
                date: defaultType === "Purchase" ? new Date().toISOString() : new Date().toLocaleString('sv-SE').slice(0, 16).replace('T', ' '),
                items: [],
                type: defaultType,
                shippingFees: 0,
                extraFees: 0,
                totalAmount: 0,
                trackingData: undefined,
                paymentVouchers: [],
                shippingAddress: defaultAddr,
                shopName: defaultAddress?.label || ""
            }));
            setShippingFeeInput("0");
            setExtraFeeInput("0");
            setDiscountInput("0");
            setCostPriceDrafts({});
        }
    }, 0);

    return () => clearTimeout(timeoutId);
  }, [defaultType, isOpen, initialData, activeShippingAddresses, lockShop]);

  // Auto-select default address if empty and list is available
  useEffect(() => {
    if (isPurchaseShopLocked) return;
    if (formData.type === "Purchase" && !formData.shippingAddress && addressList.length > 0) {
      const defaultAddr = addressList.find(a => a.isDefault)?.address || addressList[0].address;
      if (defaultAddr && defaultAddr !== formData.shippingAddress) {
        // Using a microtask or next tick to avoid cascading render warning in some React versions/environments
        const handle = requestAnimationFrame(() => {
          setFormData(prev => prev.shippingAddress ? prev : { ...prev, shippingAddress: defaultAddr });
        });
        return () => cancelAnimationFrame(handle);
      }
    }
  }, [formData.type, formData.shippingAddress, addressList, isPurchaseShopLocked]);

  // Auto-sync shopName if address changes and matches a known label
  useEffect(() => {
    if (isPurchaseShopLocked) return;
    if (formData.shippingAddress && addressList.length > 0 && !formData.shopName) {
        const matched = addressList.find(a => a.address === formData.shippingAddress);
        if (matched) {
            setFormData(prev => ({ ...prev, shopName: matched.label }));
        }
    }
  }, [formData.shippingAddress, addressList, formData.shopName, isPurchaseShopLocked]);

  useEffect(() => {
    if (isPurchaseShopLocked) return;
    if (!formData.shopName || formData.shippingAddress || addressList.length === 0) {
      return;
    }

    const matched = addressList.find((address) => isShopNameMatch(address.label, formData.shopName));
    if (!matched?.address) {
      return;
    }

    setFormData((prev) => (
      prev.shippingAddress
        ? prev
        : { ...prev, shippingAddress: matched.address }
    ));
  }, [formData.shopName, formData.shippingAddress, addressList, isPurchaseShopLocked]);


  const calculateTotal = useCallback(() => {
    const itemsTotal = formData.items.reduce((sum, item) => {
      const lineSubtotal = Number(((Number(item.quantity) || 0) * (Number(item.costPrice) || 0)).toFixed(2));
      return sum + lineSubtotal;
    }, 0);
    const gross = Number(itemsTotal.toFixed(2)) + (Number(formData.shippingFees) || 0) + (Number(formData.extraFees) || 0);
    return Math.max(0, Number((gross - (Number(formData.discountAmount) || 0)).toFixed(2)));
  }, [formData.items, formData.shippingFees, formData.extraFees, formData.discountAmount]);

  const addItem = useCallback(() => {
    setIsSelectionModalOpen(true);
  }, []);

  const handleBatchAdd = (selectedProducts: Product[]) => {
    setFormData(prev => {
      let newItems = [...prev.items];
      
      selectedProducts.forEach(product => {
        const itemKey = product.shopProductId || product.id;
        const resolvedProductId = product.sourceType === "shopProduct"
          ? (product.productId || null)
          : product.id;

        // Check against the growing newItems list to prevent duplicates within the same batch
        if (!newItems.some(item => (item.shopProductId || item.productId) === itemKey)) {
          newItems.push({
            productId: resolvedProductId,
            shopProductId: product.shopProductId,
            product: product, // Store snapshot for stable name display
            image: product.image,
            supplierId: product.supplierId,
            quantity: 1,
            costPrice: product.costPrice
          });
        }
      });

      newItems = sortPurchaseItems(
        newItems,
        (item) => item.product?.sku,
        (item) => item.product?.name
      );

      return { ...prev, items: newItems };
    });
  };

  const removeItem = useCallback((itemKey: string) => {
    setQuantityDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
    setCostPriceDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
    setLineTotalDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
    setFormData(prev => ({
      ...prev,
      items: prev.items.filter(item => getPurchaseItemKey(item) !== itemKey)
    }));
  }, [getPurchaseItemKey]);

  const toggleBatchSelect = useCallback((itemKey: string) => {
    setBatchSelected(prev => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey); else next.add(itemKey);
      return next;
    });
  }, []);

  const batchDelete = useCallback(() => {
    setFormData(prev => ({
      ...prev,
      items: prev.items.filter(item => !batchSelected.has(getPurchaseItemKey(item)))
    }));
    setBatchSelected(new Set());
    setBatchMode(false);
  }, [batchSelected, getPurchaseItemKey]);

  const updateItem = useCallback((itemKey: string, field: keyof PurchaseOrderItem | "lineTotal", value: string | number) => {
    setFormData(prev => {
      const newItems = [...prev.items];
      const index = newItems.findIndex(item => getPurchaseItemKey(item) === itemKey);
      if (index === -1) return prev;
      
      let processedValue: string | number = value;
      if (field === "lineTotal") {
          const subtotal = typeof value === "number" ? value : parseDraftNumber(value);
          if (subtotal === null) return prev;
          const quantity = Math.max(0, Number(newItems[index].quantity) || 0);
          const nextCostPrice = quantity > 0 ? Number((subtotal / quantity).toFixed(4)) : 0;
          newItems[index] = { ...newItems[index], costPrice: nextCostPrice };
          return { ...prev, items: newItems };
      }
      if (field === "quantity" || field === "costPrice") {
          const numeric = typeof value === "number" ? value : parseDraftNumber(value);
          if (numeric === null) return prev;
          processedValue = field === "quantity" ? Math.trunc(numeric) : numeric;
      }

      newItems[index] = { ...newItems[index], [field]: processedValue };
      return { ...prev, items: newItems };
    });
  }, [getPurchaseItemKey, parseDraftNumber]);

  const handleQuantityInputChange = useCallback((itemKey: string, value: string) => {
    setQuantityDrafts((prev) => ({ ...prev, [itemKey]: value }));
    setLineTotalDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
    if (parseDraftNumber(value) !== null) {
      updateItem(itemKey, "quantity", value);
    }
  }, [parseDraftNumber, updateItem]);

  const handleQuantityInputBlur = useCallback((itemKey: string) => {
    setQuantityDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
  }, []);

  const handleCostPriceInputChange = useCallback((itemKey: string, value: string) => {
    setCostPriceDrafts((prev) => ({ ...prev, [itemKey]: value }));
    setLineTotalDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
    if (parseDraftNumber(value) !== null) {
      updateItem(itemKey, "costPrice", value);
    }
  }, [parseDraftNumber, updateItem]);

  const handleCostPriceInputBlur = useCallback((itemKey: string) => {
    setCostPriceDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
  }, []);

  const handleLineTotalInputChange = useCallback((itemKey: string, value: string) => {
    setLineTotalDrafts((prev) => ({ ...prev, [itemKey]: value }));
    setCostPriceDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
    if (parseDraftNumber(value) !== null) {
      updateItem(itemKey, "lineTotal", value);
    }
  }, [parseDraftNumber, updateItem]);

  const handleLineTotalInputBlur = useCallback((itemKey: string) => {
    setLineTotalDrafts((prev) => {
      if (!(itemKey in prev)) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
  }, []);

  const commitFeeInput = useCallback((
    field: "shippingFees" | "extraFees" | "discountAmount",
    value: string,
    resetInput: (value: string) => void
  ) => {
    const numeric = parseDraftNumber(value);
    if (numeric === null) {
      const currentValue = formData[field] ?? 0;
      resetInput(String(currentValue));
      return;
    }

    setFormData((prev) => ({ ...prev, [field]: numeric }));
    resetInput(String(numeric));
  }, [formData, parseDraftNumber]);

  const handleFeeInputChange = (
    field: "shippingFees" | "extraFees" | "discountAmount",
    value: string,
    setInput: (value: string) => void,
  ) => {
    setInput(value);
    const numeric = parseDraftNumber(value);
    if (numeric !== null) setFormData((prev) => ({ ...prev, [field]: numeric }));
  };

  const inferStatus = (currentData: PurchaseOrder): PurchaseStatus => {
    if (currentData.status === "Received") return "Received";
    return "Confirmed";
  };

  const handleAction = async (status: PurchaseStatus) => {
    if (isSubmitting || formData.items.length === 0) return;

    const targetStatus = status === "Received" ? "Received" : inferStatus(formData);

    setIsSubmitting(true);
    try {
      await onSubmit({
        ...formData,
        totalAmount: calculateTotal(),
        status: targetStatus,
        ...(canBackfillReceivedCosts && targetStatus === "Received" ? { costBackfill: true } : {}),
      });
    } catch (error) {
      console.error("Failed to submit purchase order:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevokeReceived = useCallback(async () => {
    if (isSubmitting || formData.status !== "Received") return;

    setIsSubmitting(true);
    try {
      await onSubmit({
        ...formData,
        totalAmount: calculateTotal(),
        status: "Confirmed",
      });
    } catch (error) {
      console.error("Failed to revoke received status:", error);
    } finally {
      setIsSubmitting(false);
    }
  }, [formData, onSubmit, calculateTotal, isSubmitting]);

  const handleFileUpload = useCallback(async (files: FileList | File[], type: 'payment' | 'waybill', rowIndex?: number) => {
    if (!files || files.length === 0) return;

    if (type === 'payment') setIsUploadingVoucher(true);

    const uploadPromises = Array.from(files).map(async (file) => {
      try {
        const result = await uploadFileWithChunking(file, type === 'payment' ? "vouchers" : "labels");
        return result.url as string;
      } catch (error) {
        console.error(`${type} upload failed:`, error);
      }
      return null;
    });

    try {
      const results = await Promise.all(uploadPromises);
      const urls = results.filter((url): url is string => !!url);
      
      if (urls.length > 0) {
        if (type === 'payment') {
          setFormData(prev => ({
            ...prev,
            paymentVouchers: [...(prev.paymentVouchers || []), ...urls]
          }));
          showToast(`成功上传 ${urls.length} 张支付凭证`, "success");
        } else if (type === 'waybill' && typeof rowIndex === 'number') {
          setFormData(prev => {
            const current = [...(prev.trackingData || [])];
            if (current[rowIndex]) {
              const images = current[rowIndex].waybillImages || (current[rowIndex].waybillImage ? [current[rowIndex].waybillImage] : []);
            const newImages = [...images, ...urls].filter((url): url is string => url !== undefined);
            current[rowIndex] = { ...current[rowIndex], waybillImages: newImages };
            }
            return { ...prev, trackingData: current };
          });
          showToast(`成功上传 ${urls.length} 张物流面单`, "success");
        }
      } else {
        showToast("上传文件失败，请重试", "error");
      }
    } catch (error) {
      console.error("File upload failed:", error);
      showToast("上传过程中发生错误", "error");
    } finally {
      if (type === 'payment') setIsUploadingVoucher(false);
    }
  }, [showToast]);

  const handlePasteUpload = useCallback(async (e: React.ClipboardEvent | ClipboardEvent, type: 'payment' | 'waybill', rowIndex?: number) => {
      const items = (e as ClipboardEvent).clipboardData?.items || (e as React.ClipboardEvent).clipboardData?.items;
      if (!items) return;

      const imageItems = Array.from(items).filter(item => item.type.startsWith('image/'));
      if (imageItems.length === 0) return;

      e.preventDefault();
      
      const files = imageItems.map(item => item.getAsFile()).filter(file => file !== null) as File[];
      handleFileUpload(files, type, rowIndex);
  }, [handleFileUpload]);

  useEffect(() => {
      if (!isOpen) return;

      const handleGlobalPaste = (e: ClipboardEvent) => {
          const target = e.target as HTMLElement;
          if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') return;

          if (hoveredZone) {
              handlePasteUpload(e, hoveredZone.type, hoveredZone.index);
          }
      };

      document.addEventListener('paste', handleGlobalPaste);
      return () => document.removeEventListener('paste', handleGlobalPaste);
  }, [isOpen, hoveredZone, handlePasteUpload]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (isSelectionModalOpen || galleryState.isOpen) return;
      if (shelfLifeModalOpen) {
        if (!isSavingShelfLife) setShelfLifeModalOpen(false);
        return;
      }
      if (!isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSelectionModalOpen, galleryState.isOpen, shelfLifeModalOpen, isSavingShelfLife, isSubmitting, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveReadOnly && !canBackfillReceivedCosts && formData.status !== "Confirmed" && formData.status !== "Shipped") return;
    handleAction(formData.status);
  };

  if (!mounted || !isOpen) return null;

  const isInboundLike =
    formData.type === "Inbound" ||
    formData.type === AUTO_INBOUND_TYPE ||
    formData.type === "Return" ||
    formData.type === "InternalReturn";

  return createPortal(
    <>
      <div className="fixed inset-0 z-80000 flex items-center justify-center overflow-hidden px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-4 md:p-6">
        <div
          className="fixed inset-0 bg-black/55 animate-modal-overlay"
          onClick={() => {
            if (!isSubmitting) onClose();
          }}
        />
        <div className="relative z-10 flex max-h-[min(96dvh,880px)] w-full max-w-5xl flex-col overflow-hidden rounded-[22px] border border-black/10 bg-white shadow-2xl animate-modal-content sm:max-h-[min(90dvh,880px)] sm:rounded-[26px] dark:border-white/12 dark:bg-[#111622]">
          {/* 保质期批次子弹窗 */}
          {shelfLifeModalOpen && activeShelfLifeItem ? (
            <div className="fixed inset-0 z-90000 flex items-center justify-center p-4">
              <div
                className="fixed inset-0 bg-black/55 animate-modal-overlay"
                onClick={() => {
                  if (!isSavingShelfLife) setShelfLifeModalOpen(false);
                }}
              />
              <div className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl animate-modal-content dark:border-white/12 dark:bg-[#111622]">
                <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                      <Calendar size={17} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-bold tracking-tight text-foreground">录入到货生产日期</h3>
                      <p className="mt-0.5 text-xs text-muted-foreground">关联批次保质期追踪管理</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShelfLifeModalOpen(false)}
                    disabled={isSavingShelfLife}
                    aria-label="关闭弹窗"
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="space-y-4 px-5 py-5 sm:px-6">
                  <div className="space-y-1 rounded-2xl border border-black/[0.07] bg-black/[0.02] px-3.5 py-3 text-xs dark:border-white/[0.08] dark:bg-white/[0.03]">
                    <p className="font-bold text-foreground">
                      {activeShelfLifeItem.shopProduct?.productName || activeShelfLifeItem.product?.name}
                    </p>
                    <p className="font-mono tabular-nums text-muted-foreground">
                      到货数量 {activeShelfLifeItem.quantity} 件 · 保质期设定 {activeShelfLifeItem.shopProduct?.shelfLifeDays} 天
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground">生产日期</label>
                    <DatePicker
                      value={selectedProductionDate}
                      onChange={(val) => setSelectedProductionDate(val)}
                      placeholder="请选择生产日期"
                      showClear={true}
                      className="h-10.5 w-full"
                      triggerClassName="h-10.5 rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 font-mono text-sm font-semibold text-foreground shadow-none dark:border-white/10 dark:bg-white/[0.04]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-muted-foreground">批次备注（可选）</label>
                    <input
                      type="text"
                      placeholder="例如：瓶身喷码 / 箱体完好"
                      value={shelfLifeRemark}
                      onChange={(e) => setShelfLifeRemark(e.target.value)}
                      className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-amber-500/45 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
                  <button
                    type="button"
                    onClick={() => setShelfLifeModalOpen(false)}
                    disabled={isSavingShelfLife}
                    className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.06]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveShelfLife()}
                    disabled={isSavingShelfLife || !selectedProductionDate}
                    className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black"
                  >
                    {isSavingShelfLife ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                    <span>{isSavingShelfLife ? "保存中..." : "保存批次"}</span>
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {/* 弹窗顶栏 */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
            <div className="flex min-w-0 items-center gap-3">
              <div
                className={cn(
                  "flex h-9.5 w-9.5 shrink-0 items-center justify-center rounded-xl border",
                  isInboundLike
                    ? "border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400"
                    : "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                )}
              >
                {isInboundLike ? <Package size={18} /> : <ShoppingBag size={18} />}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-[16px] font-bold tracking-tight text-foreground sm:text-lg">
                  {isInboundLike
                    ? formData.type === AUTO_INBOUND_TYPE
                      ? "自动补库存详情"
                      : Boolean(formData.id?.startsWith("PO-TR-")) ||
                          Boolean(formData.note?.includes("调货入库")) ||
                          Boolean(formData.note?.includes("调拨入库"))
                        ? "调货入库详情"
                        : effectiveReadOnly
                          ? "单据详情"
                          : initialData
                            ? "编辑单据"
                            : "新增入库"
                    : effectiveReadOnly
                      ? "采购单详情"
                      : initialData && !initialData.isDraft
                        ? "编辑采购单"
                        : "新建采购单"}
                </h2>
                {isSystemGenerated ? (
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    <AlertCircle size={11} className="shrink-0" />
                    <span className="truncate">
                      {formData.type === AUTO_INBOUND_TYPE ? "系统自动补库存记录，不支持修改" : "系统自动生成的记录，不支持修改"}
                    </span>
                  </p>
                ) : (
                  <p className="mt-0.5 truncate font-mono text-[11.5px] tabular-nums text-muted-foreground">
                    {formData.id}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {onCreateNew ? (
                <button
                  type="button"
                  onClick={onCreateNew}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-500/18 dark:text-sky-300"
                  title="不使用当前在途采购单，按本次缺口新建一张采购单"
                >
                  <Plus size={14} />
                  <span className="hidden sm:inline">新建采购单</span>
                  <span className="sm:hidden">新建</span>
                </button>
              ) : null}
              {initialData && !initialData.isDraft ? (
                <div className="mr-0.5 flex items-center gap-1.5 border-r border-black/[0.08] pr-2 dark:border-white/[0.1] sm:mr-1 sm:gap-2 sm:pr-3">
                  {onOverview ? (
                    <button
                      type="button"
                      onClick={() => onOverview(formData)}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 text-xs font-bold text-sky-700 transition-colors hover:bg-sky-500/18 dark:text-sky-300"
                      title="查看货品明细汇总"
                    >
                      <BarChart3 size={14} className="shrink-0" />
                      <span className="hidden md:inline">汇总</span>
                    </button>
                  ) : null}
                  {onExport ? (
                    <button
                      type="button"
                      onClick={() => onExport(formData)}
                      className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-500/18 dark:text-emerald-300"
                      title="导出采购明细"
                    >
                      <Download size={14} className="shrink-0" />
                      <span className="hidden md:inline">导出</span>
                    </button>
                  ) : null}
                </div>
              ) : null}
              <button
                type="button"
                aria-label="关闭采购单"
                onClick={onClose}
                disabled={isSubmitting}
                className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 custom-scrollbar sm:space-y-5 sm:p-6">
              {notice ? (
                <p className="flex items-start gap-2 text-xs font-semibold leading-5 text-yellow-800 dark:text-yellow-300 sm:text-sm">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  {notice}
                </p>
              ) : null}
              {/* 基础信息区 */}
              <div className="pb-1">
                {formData.type === "Purchase" ? (
                  <div className="grid grid-cols-[minmax(7.25rem,1fr)_minmax(0,1fr)] gap-x-2.5 gap-y-3 sm:gap-x-4 lg:grid-cols-3">
                    <div className="min-w-0 space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <FileText size={12.5} className="opacity-70" />
                        <span>单据编号</span>
                      </label>
                      <div className="flex h-10 items-center truncate rounded-xl border border-black/[0.08] bg-black/[0.025] px-3.5 font-mono text-xs font-semibold text-foreground/85 dark:border-white/[0.08] dark:bg-white/[0.03] sm:text-sm">
                        {formData.id}
                      </div>
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <Calendar size={12.5} className="opacity-70" />
                        <span>下单时间</span>
                      </label>
                      {effectiveReadOnly ? (
                        <div className="flex min-h-10 flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-xl border border-black/[0.08] bg-black/[0.025] px-2.5 py-1 font-mono text-xs font-semibold tabular-nums text-foreground dark:border-white/[0.08] dark:bg-white/[0.03] sm:px-3.5 sm:text-sm">
                          <span className="whitespace-nowrap">{purchaseDate || "未设置时间"}</span>
                          {purchaseTime ? <span className="whitespace-nowrap text-muted-foreground">{purchaseTime}</span> : null}
                        </div>
                      ) : (
                        <DatePicker
                          value={purchaseTime ? purchaseDate : ""}
                          onChange={(value) => {
                            if (value === purchaseDate) return;
                            setFormData((current) => ({
                              ...current,
                              date: purchaseTime ? `${value} ${purchaseTime}` : value,
                            }));
                          }}
                          placeholder="选择日期"
                          showClear={false}
                          isCompact
                          secondaryLabel={purchaseTime}
                          className="h-10 w-full"
                          triggerClassName="h-10 rounded-xl border border-black/[0.1] bg-black/[0.02] px-2.5 font-mono text-xs font-semibold text-foreground shadow-none dark:border-white/[0.1] dark:bg-white/[0.04] sm:px-3.5 sm:text-sm"
                        />
                      )}
                    </div>

                    <div className="col-span-2 min-w-0 space-y-1.5 lg:col-span-1">
                      <label className="flex items-center justify-between gap-2 whitespace-nowrap text-xs font-medium text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <MapPin size={12.5} className="shrink-0 opacity-70" />
                          <span>收货店铺</span>
                        </span>
                        {isPurchaseShopLocked && !effectiveReadOnly ? (
                          <span className="truncate text-[10.5px] font-normal text-muted-foreground/75">
                            更换请新建
                          </span>
                        ) : null}
                      </label>
                      {effectiveReadOnly || isPurchaseShopLocked ? (
                        <div className="flex h-10 items-center rounded-xl border border-black/[0.08] bg-black/[0.025] px-3 text-xs font-semibold text-foreground dark:border-white/[0.08] dark:bg-white/[0.03] sm:px-3.5 sm:text-sm">
                          <span className="min-w-0 truncate">
                            {formData.shopName?.trim()
                              || addressList.find((item) => item.address && item.address === formData.shippingAddress)?.label?.trim()
                              || "未设置店铺简称"}
                          </span>
                        </div>
                      ) : (
                        <CustomSelect
                          value={formData.shippingAddress || ""}
                          onChange={(val) => {
                            const matched = addressList.find((a) => a.address === val);
                            setFormData({
                              ...formData,
                              shippingAddress: val,
                              shopName: matched?.label || formData.shopName || "",
                            });
                          }}
                          options={addressList
                            .filter((item) => !!item.address)
                            .sort((left, right) => Number(Boolean(right.isDefault)) - Number(Boolean(left.isDefault)))
                            .map((item) => ({
                              value: item.address || "",
                              label: item.label?.trim() || "未命名店铺",
                            }))}
                          placeholder="选择店铺"
                          className="h-10"
                          triggerClassName="h-10 rounded-xl border border-black/[0.1] bg-black/[0.02] px-3 text-xs font-semibold shadow-none dark:border-white/[0.1] dark:bg-white/[0.04] sm:px-3.5 sm:text-sm"
                          onAddNew={() => router.push("/profile#address-library")}
                          addNewLabel="管理地址"
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <FileText size={12.5} className="text-teal-600 dark:text-teal-400" />
                        <span>单据编号</span>
                      </label>
                      <div className="flex h-10.5 items-center truncate rounded-2xl border border-black/8 bg-white px-3.5 font-mono text-xs font-semibold text-foreground/90 dark:border-white/10 dark:bg-[#151c2b] sm:text-sm">
                        {formData.id}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                        <Calendar size={12.5} className="text-teal-600 dark:text-teal-400" />
                        <span>{formData.type === "Inbound" ? "入库时间" : effectiveReadOnly ? "订单时间" : "时间"}</span>
                      </label>
                      <div className={cn("h-10.5", effectiveReadOnly && "pointer-events-none opacity-80")}>
                        <DatePicker
                          value={formData.date}
                          onChange={(val) => setFormData({ ...formData, date: val })}
                          placeholder="选择日期"
                          showClear={false}
                          className="h-10.5 w-full"
                          triggerClassName="h-10.5 rounded-2xl border border-black/8 bg-white px-3.5 font-mono text-xs font-semibold text-foreground shadow-none dark:border-white/10 dark:bg-[#151c2b] sm:text-sm"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* 商品项目明细区 */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                  <div className="flex shrink-0 items-center gap-2 text-sm font-bold text-foreground">
                    <div className="flex h-6.5 w-6.5 items-center justify-center rounded-lg border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                      <ListOrdered size={13} />
                    </div>
                    <span>{formData.type === "Inbound" ? "入库项目" : "采购项目"}</span>
                    {formData.items.length > 0 ? (
                      <span className="rounded-full border border-black/8 bg-black/[0.03] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:border-white/10 dark:bg-white/[0.05]">
                        {formData.items.length}
                      </span>
                    ) : null}
                  </div>
                  {formData.items.length > 0 && !effectiveReadOnly ? (
                    <div className="flex items-center gap-1.5">
                      {batchMode ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const allIds = filteredItems.map((i) => getPurchaseItemKey(i)).filter(Boolean);
                              const allSelected = allIds.every((id) => batchSelected.has(id));
                              setBatchSelected(allSelected ? new Set() : new Set(allIds));
                            }}
                            className="h-8 cursor-pointer whitespace-nowrap rounded-full border border-black/10 px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.06]"
                          >
                            {filteredItems.every((i) => batchSelected.has(getPurchaseItemKey(i))) ? "取消全选" : "全选"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (batchConfirming) {
                                batchDelete();
                                setBatchConfirming(false);
                              } else {
                                setBatchConfirming(true);
                                setTimeout(() => setBatchConfirming(false), 3000);
                              }
                            }}
                            disabled={batchSelected.size === 0}
                            className={cn(
                              "inline-flex h-8 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-3 text-xs font-bold transition-colors disabled:pointer-events-none disabled:opacity-40",
                              batchConfirming
                                ? "bg-rose-600 text-white"
                                : "border border-rose-500/25 bg-rose-500/10 text-rose-600 hover:bg-rose-500/18 dark:text-rose-400"
                            )}
                          >
                            <Trash2 size={12} />
                            <span>{batchConfirming ? "确认删除？" : batchSelected.size > 0 ? `删除 ${batchSelected.size}` : "删除"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBatchMode(false);
                              setBatchSelected(new Set());
                              setBatchConfirming(false);
                            }}
                            className="h-8 cursor-pointer rounded-full border border-black/10 px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.06]"
                          >
                            取消
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setBatchMode(true)}
                            className="h-8 cursor-pointer rounded-full border border-transparent px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-rose-500/20 hover:bg-rose-500/8 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            批量删除
                          </button>
                          <button
                            type="button"
                            onClick={addItem}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-foreground px-3.5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
                          >
                            <Plus size={13} />
                            <span>继续添加</span>
                          </button>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>

                {formData.items.length > 0 ? (
                  <div className="relative">
                    <Search size={14} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="搜索本单商品名称或货号..."
                      className="h-9.5 w-full rounded-xl border border-black/10 bg-black/[0.02] pl-9.5 pr-8 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/55 focus:border-foreground/30 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:border-white/25 dark:focus:bg-[#0e131e]"
                    />
                    {searchQuery ? (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="清空搜索"
                        className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:text-foreground"
                      >
                        <X size={13} />
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {/* 极净实底商品明细表 */}
                <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#151c2b]">
                  {formData.items.length > 0 ? (
                    <div className={cn(
                      "hidden gap-4 border-b border-black/[0.06] bg-black/[0.025] px-5 py-3 text-xs font-bold text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03] sm:grid",
                      effectiveReadOnly ? "grid-cols-[1fr_100px_120px_120px]" : "grid-cols-[1fr_90px_120px_120px_48px]"
                    )}>
                      <div className="text-left">商品明细 <span className="text-rose-500">*</span></div>
                      <div className="text-center">数量 <span className="text-rose-500">*</span></div>
                      <div className="text-center">单价 <span className="text-rose-500">*</span></div>
                      <div className="pr-2 text-right">小计</div>
                      {!effectiveReadOnly ? <div /> : null}
                    </div>
                  ) : null}

                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                    {filteredItems.map((item) => (
                      <PurchaseItemRow
                        key={getPurchaseItemKey(item)}
                        item={item}
                        readOnly={effectiveReadOnly}
                        products={products}
                        suppliers={suppliers}
                        onUpdate={updateItem}
                        onRemove={removeItem}
                        quantityInput={quantityDrafts[getPurchaseItemKey(item)] ?? (item.quantity ? String(item.quantity) : "")}
                        onQuantityInputChange={handleQuantityInputChange}
                        onQuantityInputBlur={handleQuantityInputBlur}
                        costPriceInput={costPriceDrafts[getPurchaseItemKey(item)] ?? (item.costPrice ? String(item.costPrice) : "")}
                        onCostPriceInputChange={handleCostPriceInputChange}
                        onCostPriceInputBlur={handleCostPriceInputBlur}
                        lineTotalInput={
                          lineTotalDrafts[getPurchaseItemKey(item)] ??
                          (item.quantity ? String(Number((item.quantity * (item.costPrice ?? 0)).toFixed(2))) : "")
                        }
                        onLineTotalInputChange={handleLineTotalInputChange}
                        onLineTotalInputBlur={handleLineTotalInputBlur}
                        allowCostEdit={canBackfillReceivedCosts}
                        isChecked={batchMode ? batchSelected.has(getPurchaseItemKey(item)) : undefined}
                        onToggle={batchMode && !effectiveReadOnly ? toggleBatchSelect : undefined}
                        onManageShelfLife={handleOpenShelfLifeModal}
                      />
                    ))}
                  </div>

                  {formData.items.length > 0 && filteredItems.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-2 py-12 text-muted-foreground">
                      <span className="text-sm font-bold text-foreground">未找到匹配商品</span>
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="cursor-pointer text-xs font-bold text-sky-600 hover:underline dark:text-sky-400"
                      >
                        清除搜索内容
                      </button>
                    </div>
                  ) : null}

                  {formData.items.length === 0 ? (
                    <button
                      type="button"
                      onClick={addItem}
                      disabled={effectiveReadOnly}
                      className="group flex h-44 w-full cursor-pointer flex-col items-center justify-center gap-2 p-8 text-muted-foreground transition-colors hover:bg-black/[0.02] hover:text-foreground disabled:cursor-default disabled:hover:bg-transparent dark:hover:bg-white/[0.02]"
                    >
                      <div className="flex h-11 w-11 items-center justify-center rounded-full border border-black/10 bg-black/[0.03] transition-colors group-hover:border-foreground/25 dark:border-white/10 dark:bg-white/[0.05]">
                        <Plus size={19} />
                      </div>
                      <div className="flex flex-col text-center">
                        <span className="text-sm font-bold text-foreground">{effectiveReadOnly ? "暂无采购项目" : "添加采购项目"}</span>
                        <span className="mt-0.5 text-xs text-muted-foreground">
                          {effectiveReadOnly ? "该采购单中不包含任何商品明细" : "点击开始为这张采购单挑选商品"}
                        </span>
                      </div>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            {/* 底栏：费用汇总 + 操作按钮 */}
            <div className="relative z-10 shrink-0 border-t border-black/[0.06] bg-black/[0.015] px-4 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 sm:py-4">
              <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center lg:gap-6">
                {!isSystemGenerated && formData.type !== "Inbound" ? (
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="grid grid-cols-3 items-center gap-2">
                      <FeePill
                        icon={Truck}
                        label="运费"
                        value={formData.shippingFees}
                        inputValue={shippingFeeInput}
                        onChange={(value) => handleFeeInputChange("shippingFees", value, setShippingFeeInput)}
                        onBlur={() => commitFeeInput("shippingFees", shippingFeeInput, setShippingFeeInput)}
                        readOnly={effectiveReadOnly && !canBackfillReceivedCosts}
                        colorClass="focus-within:border-sky-500/45"
                      />
                      <FeePill
                        icon={Plus}
                        label="其它"
                        value={formData.extraFees}
                        inputValue={extraFeeInput}
                        onChange={(value) => handleFeeInputChange("extraFees", value, setExtraFeeInput)}
                        onBlur={() => commitFeeInput("extraFees", extraFeeInput, setExtraFeeInput)}
                        readOnly={effectiveReadOnly && !canBackfillReceivedCosts}
                        colorClass="focus-within:border-sky-500/45"
                      />
                      <FeePill
                        icon={Minus}
                        label="折扣"
                        value={formData.discountAmount || 0}
                        inputValue={discountInput}
                        onChange={(value) => handleFeeInputChange("discountAmount", value, setDiscountInput)}
                        onBlur={() => commitFeeInput("discountAmount", discountInput, setDiscountInput)}
                        readOnly={effectiveReadOnly && !canBackfillReceivedCosts}
                        colorClass="border-amber-500/25 bg-amber-500/[0.05] dark:bg-amber-500/[0.08]"
                      />
                    </div>
                    <p className="text-[11px] leading-snug text-muted-foreground">
                      运费与其它费用按商品货值比例分摊至单件成本，货值为零时按件数均摊；折扣仅抵扣整单实付。
                    </p>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end sm:gap-6">
                  <div className="flex flex-col sm:items-end">
                    <span className="text-[11px] font-medium text-muted-foreground">实付总计</span>
                    <div className="flex items-baseline gap-0.5 font-mono leading-none tabular-nums">
                      <span className="text-xs font-bold text-muted-foreground">¥</span>
                      <span className="text-xl font-black text-foreground sm:text-2xl">
                        {calculateTotal().toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>

                  {!readOnly || canBackfillReceivedCosts ? (
                    <div className="flex items-center gap-2 sm:border-l sm:border-black/[0.08] sm:pl-5 dark:sm:border-white/[0.1]">
                      {canBackfillReceivedCosts ? (
                        <button
                          type="submit"
                          disabled={isSubmitting}
                          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-50 dark:bg-white dark:text-black"
                        >
                          {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : <Check size={14} />}
                          <span>{isSubmitting ? "保存中..." : "保存成本"}</span>
                        </button>
                      ) : null}
                      {!readOnly && formData.status === "Received" && !isSystemGenerated ? (
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => void handleRevokeReceived()}
                          className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/12 px-4.5 text-xs font-bold text-amber-700 transition-colors hover:bg-amber-500/20 disabled:pointer-events-none disabled:opacity-50 dark:text-amber-300"
                        >
                          {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : null}
                          <span>{isSubmitting ? "处理中..." : "撤销入库"}</span>
                        </button>
                      ) : null}
                      {!canBackfillReceivedCosts && ((formData.status as string) === "Confirmed" || (formData.status as string) === "Ordered" || formData.status === "Shipped") ? (
                        <>
                          <button
                            type="submit"
                            disabled={isSubmitting}
                            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/12 bg-transparent px-4 text-xs font-semibold text-foreground transition-colors hover:bg-black/[0.04] disabled:pointer-events-none disabled:opacity-50 dark:border-white/14 dark:hover:bg-white/[0.06]"
                          >
                            {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : null}
                            <span>{isSubmitting ? "保存中..." : "保存采购单"}</span>
                          </button>

                          {isNewPurchase && !allowDirectReceipt ? (
                            <button
                              type="submit"
                              disabled={isSubmitting}
                              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-50 dark:bg-white dark:text-black"
                            >
                              {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} className="hidden sm:block" />}
                              <span>{isSubmitting ? "下单中..." : "确认下单"}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isSubmitting}
                              onClick={() => void handleAction("Received")}
                              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-emerald-600 px-5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-50"
                            >
                              {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                              <span>{isSubmitting ? "入库中..." : "确认入库"}</span>
                            </button>
                          )}
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ProductSelectionModal
        isOpen={isSelectionModalOpen}
        onClose={() => setIsSelectionModalOpen(false)}
        onSelect={handleBatchAdd}
        showPrice={true}
        selectedIds={selectedProductIds}
        pinSelected={false}
        selectedBadgeLabel="已在采购单中"
        unselectedOnlyLabel="显示未添加"
        unselectedOnlyTitle="切换是否只显示当前采购单未添加的商品"
        fetchPath={purchaseCatalogFetchPath}
        respectPublicVisibility={false}
        showPlatformSelector={false}
        query={purchaseCatalogQuery}
        loadAllOnOpen
        lockLibraryId={lockedLibraryIdForPurchase}
        defaultViewMode="list"
      />

      <ImageGallery
        isOpen={galleryState.isOpen}
        images={galleryState.images}
        initialIndex={galleryState.currentIndex}
        onClose={() => setGalleryState((prev) => ({ ...prev, isOpen: false }))}
      />
    </>,
    document.body
  );
}
