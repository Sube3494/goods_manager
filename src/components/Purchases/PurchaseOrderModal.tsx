"use client";

import { useState, useEffect, useMemo, useCallback, useRef, memo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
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
  onSubmit: (data: PurchaseOrder) => void | Promise<void>;
  onExport?: (po: PurchaseOrder) => void;
  onOverview?: (po: PurchaseOrder) => void;
  initialData?: (PurchaseOrder & { isDraft?: boolean }) | null;
  readOnly?: boolean;
  costBackfillItemId?: string | null;
  defaultType?: "Purchase" | "Inbound";
  onCreateNew?: () => void;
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
            productSku: item.shopProductId ? (item.shopProduct?.sku || "") : (item.product?.sku || p?.sku || ""),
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
                "group relative flex flex-col sm:grid items-center gap-3 sm:gap-4 px-3 sm:px-5 py-3 sm:py-3.5 transition-colors hover:bg-muted/20 dark:hover:bg-white/[0.02]",
                isBatchMode
                    ? isChecked
                        ? 'bg-destructive/5 dark:bg-destructive/10 cursor-pointer'
                        : 'cursor-pointer'
                    : '',
                readOnly ? 'sm:grid-cols-[1fr_100px_120px_120px]' : 'sm:grid-cols-[1fr_90px_120px_120px_48px]'
            )}
            onClick={isBatchMode ? () => onToggle(itemKey) : undefined}
        >
            {/* Product Info Column */}
            <div className="flex w-full items-center gap-3 min-w-0">
                {/* Batch selection indicator on desktop */}
                {isBatchMode && (
                    <div className="hidden sm:flex shrink-0 items-center justify-center">
                        <div className={cn(
                            "h-5 w-5 rounded-full border-2 transition-all duration-200 flex items-center justify-center shrink-0",
                            isChecked
                                ? 'bg-destructive border-destructive text-white shadow-xs'
                                : 'bg-white dark:bg-white/5 border-border/80 dark:border-white/20 group-hover:border-destructive/60'
                        )}>
                            {isChecked && <Check size={11} strokeWidth={3.5} />}
                        </div>
                    </div>
                )}
                <div className="h-11 w-11 shrink-0 rounded-xl overflow-hidden bg-muted/40 dark:bg-white/5 border border-border/60 dark:border-white/10 shadow-2xs">
                    {productData.imageUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img 
                            src={productData.imageUrl} 
                            alt="商品" 
                            className="h-full w-full object-cover" 
                        />
                    ) : (
                        <div className="h-full w-full flex items-center justify-center text-muted-foreground/40">
                            <Package size={16} />
                        </div>
                    )}
                </div>
                <div className="flex-1 space-y-1 min-w-0">
                    <div className="flex flex-col gap-0.5 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                            <span className="text-xs sm:text-sm font-bold text-foreground line-clamp-2">
                                {productData.productName}
                            </span>
                            {!readOnly && (
                                isBatchMode ? (
                                    <div className={cn(
                                        "sm:hidden shrink-0 flex items-center justify-center h-5 w-5 rounded-full border-2 transition-all",
                                        isChecked
                                            ? 'bg-destructive border-destructive text-white'
                                            : 'border-border/80 dark:border-white/20 bg-white dark:bg-white/5'
                                    )}>
                                        {isChecked && <Check size={11} strokeWidth={3.5} />}
                                    </div>
                                ) : (
                                     <button 
                                        type="button"
                                        onClick={handleDeleteClick}
                                        className={cn(
                                            "sm:hidden h-8 px-2.5 rounded-full transition-all inline-flex items-center justify-center gap-1 active:scale-95 shrink-0 flex-nowrap",
                                            confirmingDelete
                                                ? 'bg-destructive text-white shadow-xs min-w-[54px]'
                                                : 'text-muted-foreground/60 hover:text-destructive hover:bg-destructive/10 min-w-[32px]'
                                        )}
                                        title="移除商品"
                                    >
                                        <Trash2 size={14} className="shrink-0" />
                                        {confirmingDelete && <span className="text-[10px] font-bold whitespace-nowrap">确认</span>}
                                    </button>
                                )
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            {productData.productSku && (
                                <span className="text-[10px] font-mono font-semibold text-muted-foreground bg-muted/50 dark:bg-white/5 px-2 py-0.5 rounded-full border border-border/40 dark:border-white/10">
                                    #{productData.productSku}
                                </span>
                            )}
                            {productData.supplierName && (
                                <span className="text-[10px] text-muted-foreground/80 flex items-center gap-1 font-mono">
                                    • {productData.supplierName}
                                </span>
                            )}
                            {productData.remark && (
                                <span className="flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20 w-fit max-w-full truncate">
                                    <span className="font-bold opacity-70 shrink-0">注:</span>
                                    <span className="truncate leading-none">{productData.remark}</span>
                                </span>
                            )}
                            {/* Shelf Life Expiration Badge */}
                            {readOnly && item.shopProduct?.isShelfLife && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (onManageShelfLife) {
                                            onManageShelfLife(item);
                                        }
                                    }}
                                    className={cn(
                                        "flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-full w-fit max-w-full font-bold shadow-2xs transition-all duration-300 hover:scale-105 active:scale-95 border",
                                        item.batches && item.batches.length > 0
                                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                                            : "bg-amber-500/10 text-amber-600 dark:text-amber-500 border-amber-500/20 animate-pulse animate-duration-3000"
                                    )}
                                >
                                    <Calendar size={10} className="shrink-0" />
                                    {item.batches && item.batches.length > 0 ? (
                                        <span>生产日期: {new Date(item.batches[0].productionDate!).toISOString().split('T')[0]}</span>
                                    ) : (
                                        <span>未录入生产日期 (点击录入)</span>
                                    )}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
            
            {/* Mobile Stats Row / Desktop Columns */}
            <div className="grid grid-cols-3 sm:contents gap-2 w-full pt-2.5 sm:pt-0 border-t border-border/40 sm:border-0 items-center">
                {/* Quantity Column */}
                <div className="flex flex-col sm:block items-center justify-center">
                    <label className="sm:hidden text-[9px] text-muted-foreground/60 font-bold uppercase tracking-tighter mb-0.5">数量</label>
                    {readOnly ? (
                        <div className="w-full h-9 flex items-center justify-center rounded-full bg-muted/40 dark:bg-white/[0.03] border border-border/70 dark:border-white/10 text-xs font-mono font-bold text-foreground shadow-2xs">
                            {item.quantity}
                        </div>
                    ) : (
                        <input 
                            type="number" 
                            min="1"
                            value={quantityInput ?? ""}
                            onChange={(e) => onQuantityInputChange?.(itemKey, e.target.value)}
                            onBlur={() => onQuantityInputBlur?.(itemKey)}
                            className="w-full h-9 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 px-2 py-1 text-foreground outline-none text-center focus:ring-2 focus:ring-primary/20 focus:border-primary/40 transition-all font-mono text-xs font-bold no-spinner shadow-2xs"
                        />
                    )}
                </div>

                {/* Price Column */}
                <div className="flex flex-col sm:block items-center justify-center">
                    <label className="sm:hidden text-[9px] text-muted-foreground/60 font-bold uppercase tracking-tighter mb-0.5">单价</label>
                    {readOnly && !allowCostEdit ? (
                        <div className="relative w-full h-9 flex items-center justify-center rounded-full bg-muted/40 dark:bg-white/[0.03] border border-border/70 dark:border-white/10 text-xs font-mono font-bold text-foreground shadow-2xs">
                            <span className="text-[10px] text-muted-foreground mr-0.5">￥</span>
                            {item.costPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                        </div>
                    ) : (
                        <div className="relative w-full">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-mono">￥</span>
                            <input 
                                type="number" 
                                step="any"
                                inputMode="decimal"
                                value={costPriceInput ?? ""}
                                onChange={(e) => onCostPriceInputChange?.(itemKey, e.target.value.replace(/[。．，]/g, '.'))}
                                onBlur={() => onCostPriceInputBlur?.(itemKey)}
                                className="w-full h-9 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 pl-6 pr-2 py-1 text-foreground outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/40 transition-all font-mono text-xs font-bold text-center no-spinner shadow-2xs"
                            />
                        </div>
                    )}
                </div>

                {/* Total Column */}
                <div className="flex flex-col sm:block items-center justify-center">
                    <label className="sm:hidden text-[9px] text-muted-foreground/60 font-bold uppercase tracking-tighter mb-0.5">小计</label>
                    {readOnly || allowCostEdit ? (
                        <div className="h-9 flex items-center justify-end px-3 rounded-full bg-muted/40 dark:bg-white/[0.03] border border-border/70 dark:border-white/10 text-foreground font-bold font-mono text-xs overflow-hidden whitespace-nowrap shadow-2xs">
                            <span className="text-muted-foreground mr-0.5 font-normal text-[10px]">￥</span>
                            {(item.quantity * item.costPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                    ) : (
                        <div className="relative w-full">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-mono">￥</span>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={lineTotalInput ?? ""}
                                onChange={(e) => onLineTotalInputChange?.(itemKey, e.target.value)}
                                onBlur={() => onLineTotalInputBlur?.(itemKey)}
                                className="w-full h-9 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 pl-6 pr-3 py-1 text-foreground outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/40 transition-all font-mono text-xs font-bold text-right no-spinner shadow-2xs"
                            />
                        </div>
                    )}
                </div>
                {!readOnly && (
                    <div className="hidden sm:flex w-full sm:w-auto justify-end">
                        {!isBatchMode && (
                            <button 
                                type="button"
                                onClick={handleDeleteClick}
                                className={cn(
                                    "h-8 px-2 rounded-full transition-all inline-flex items-center justify-center gap-1 active:scale-95 shrink-0 flex-nowrap",
                                    confirmingDelete
                                        ? 'bg-destructive text-white shadow-xs min-w-[54px]'
                                        : 'text-muted-foreground/50 hover:text-destructive hover:bg-destructive/10 min-w-[32px] sm:opacity-0 group-hover:opacity-100'
                                )}
                                title="移除商品"
                            >
                                <Trash2 size={14} className="shrink-0" />
                                {confirmingDelete && <span className="text-[10px] font-bold whitespace-nowrap">确认</span>}
                            </button>
                        )}
                    </div>
                )}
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
    prefix = "￥" 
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
    <div className={cn("flex min-w-0 items-center gap-1 rounded-full border border-border/80 bg-white px-2 py-2 shadow-2xs transition-all hover:border-primary/40 sm:gap-2 sm:px-3 sm:py-1.5 dark:border-white/10 dark:bg-white/5", colorClass)}>
        <div className={cn("hidden rounded-full p-1 sm:block", colorClass.replace('border-', 'bg-').replace('/30', '/10'))}>
            <Icon size={11} />
        </div>
        <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-muted-foreground">{label}</span>
        {readOnly ? (
            <span className="min-w-0 wrap-anywhere text-xs font-mono font-black text-foreground">{prefix}{value}</span>
        ) : (
            <div className="flex min-w-0 flex-1 items-center text-xs font-mono font-black">
                <span className="text-[10px] text-muted-foreground/60 mr-0.5">{prefix}</span>
                <input 
                    type="number" 
                    aria-label={label}
                    value={inputValue}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={onBlur}
                    className="h-auto w-full min-w-0 bg-transparent p-0 font-mono font-bold text-foreground outline-none no-spinner"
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
  costBackfillItemId = null,
  defaultType = "Purchase",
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
  const isPurchaseShopLocked = formData.type === "Purchase" && !isNewPurchase;
  const [purchaseDate, purchaseTime] = formData.type === "Purchase" && formData.date
    ? formatLocalDateTime(parseAsShanghaiTime(formData.date), true).split(" ")
    : [];
  
  // Derived: system-generated records (auto-created from outbound returns) are always locked
  const isSystemGenerated =
    formData.type === "Return" ||
    formData.type === "InternalReturn" ||
    formData.type === AUTO_INBOUND_TYPE;
  const canBackfillReceivedCosts = !readOnly
    && !isSystemGenerated
    && formData.status === "Received"
    && Boolean(costBackfillItemId);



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
            const canUseDefaultAddress = initialData.type !== "Purchase" || Boolean(initialData.isDraft);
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
  }, [defaultType, isOpen, initialData, activeShippingAddresses]);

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
        status: targetStatus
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveReadOnly && !canBackfillReceivedCosts && formData.status !== "Confirmed" && formData.status !== "Shipped") return;
    handleAction(formData.status);
  };

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <>
          <div className="fixed inset-0 z-80000 flex items-center justify-center overflow-hidden px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:p-4 md:p-6">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 16 }}
            transition={{ type: "spring", stiffness: 350, damping: 28 }}
            className="relative z-10 flex h-full max-h-[min(100dvh,920px)] w-full max-w-5xl flex-col overflow-hidden rounded-[24px] border border-border/60 bg-white shadow-2xl backdrop-blur-2xl sm:max-h-[min(92dvh,920px)] sm:rounded-[32px] dark:border-white/10 dark:bg-gray-900/75"
          >
            {/* Expiration Batch Form Modal */}
            {shelfLifeModalOpen && activeShelfLifeItem && (
              <div className="fixed inset-0 z-90000 flex items-center justify-center p-4">
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShelfLifeModalOpen(false)} />
                <div className="relative w-full max-w-md rounded-[28px] border border-border/60 dark:border-white/10 bg-white dark:bg-gray-900/80 backdrop-blur-2xl p-6 shadow-2xl overflow-hidden">
                  <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-blue-500/10 blur-2xl" />
                  <div className="relative mb-4 flex items-center justify-between">
                    <h3 className="text-lg font-black text-foreground flex items-center gap-2">
                      <Calendar size={18} className="text-primary" />
                      录入到货生产日期
                    </h3>
                    <button onClick={() => setShelfLifeModalOpen(false)} className="rounded-full p-1.5 hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground transition-colors">
                      <X size={18} />
                    </button>
                  </div>
                  
                  <div className="space-y-4">
                    <div className="bg-primary/5 border border-primary/10 rounded-2xl p-3 text-xs space-y-1">
                      <p className="font-bold text-primary">商品名称: {activeShelfLifeItem.shopProduct?.productName || activeShelfLifeItem.product?.name}</p>
                      <p className="text-muted-foreground/80">到货数量: {activeShelfLifeItem.quantity} 件</p>
                      <p className="text-muted-foreground/80">保质期设定: {activeShelfLifeItem.shopProduct?.shelfLifeDays} 天</p>
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">生产日期</label>
                      <DatePicker 
                        value={selectedProductionDate}
                        onChange={(val) => setSelectedProductionDate(val)}
                        placeholder="请选择生产日期"
                        showClear={true}
                        className="w-full h-10"
                        triggerClassName="rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 px-4 h-10 text-sm text-foreground font-mono shadow-2xs"
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">批次备注 (可选)</label>
                      <input 
                        type="text"
                        placeholder="例如: 瓶身喷码/箱体完好"
                        value={shelfLifeRemark}
                        onChange={(e) => setShelfLifeRemark(e.target.value)}
                        className="w-full h-10 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 px-4 text-foreground text-sm outline-none focus:ring-2 focus:ring-primary/20 transition-all shadow-2xs"
                      />
                    </div>

                    <div className="flex gap-3 pt-2">
                      <button
                        onClick={() => setShelfLifeModalOpen(false)}
                        className="flex-1 h-10 rounded-full border border-border/80 dark:border-white/10 text-sm font-bold text-muted-foreground hover:bg-black/5 dark:hover:bg-white/5 transition-all active:scale-95 shadow-2xs"
                      >
                        取消
                      </button>
                      <button
                        onClick={handleSaveShelfLife}
                        disabled={isSavingShelfLife || !selectedProductionDate}
                        className="flex-1 h-10 rounded-full bg-primary text-primary-foreground text-sm font-bold shadow-lg shadow-primary/20 hover:shadow-primary/40 transition-all active:scale-95 disabled:opacity-50"
                      >
                        {isSavingShelfLife ? "保存中..." : "保存批次"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
            
            <div className="flex shrink-0 items-center justify-between border-b border-border/60 px-3 py-3 sm:px-8 sm:py-6 dark:border-white/10">
              <div className="flex flex-col gap-0.5 min-w-0">
                <h2 className="text-lg sm:text-2xl font-black text-foreground flex items-center gap-2 sm:gap-3 truncate">
                  {formData.type === "Inbound" || formData.type === AUTO_INBOUND_TYPE || formData.type === "Return" || formData.type === "InternalReturn" ? (
                      <div className="flex items-center gap-2 truncate">
                          <Package size={20} className="text-primary shrink-0 sm:w-6 sm:h-6" />
                          <span className="truncate">
                            {formData.type === AUTO_INBOUND_TYPE
                              ? "自动补库存详情"
                              : (Boolean(formData.id?.startsWith("PO-TR-")) || Boolean(formData.note?.includes("调货入库")) || Boolean(formData.note?.includes("调拨入库")))
                              ? "调货入库详情"
                              : effectiveReadOnly
                              ? "单据详情"
                              : (initialData ? "编辑单据" : "新增入库")}
                          </span>
                      </div>
                  ) : (
                      <div className="flex items-center gap-2 truncate">
                          <ShoppingBag size={20} className="text-secondary shrink-0 sm:w-6 sm:h-6" />
                          <span className="truncate">{effectiveReadOnly ? "采购详情" : (initialData && !initialData.isDraft ? "编辑采购单" : "新建采购单")}</span>
                      </div>
                  )}
                </h2>
                {isSystemGenerated && (
                  <p className="text-[10px] font-bold text-orange-500/80 tracking-wider flex items-center gap-1 whitespace-nowrap overflow-hidden">
                    <AlertCircle size={10} strokeWidth={3} className="shrink-0" /> <span className="truncate">{formData.type === AUTO_INBOUND_TYPE ? "系统自动补库存记录，不支持修改" : "系统自动生成的记录，不支持修改"}</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {onCreateNew ? (
                  <button
                    type="button"
                    onClick={onCreateNew}
                    className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3.5 text-xs font-bold text-primary transition-all hover:bg-primary/20 active:scale-95"
                    title="不使用当前在途采购单，按本次缺口新建一张采购单"
                  >
                    <Plus size={15} />
                    <span className="hidden sm:inline">新建采购单</span>
                    <span className="sm:hidden">新建</span>
                  </button>
                ) : null}
                {initialData && !initialData.isDraft && (
                  <div className="flex items-center gap-1.5 sm:gap-2 mr-1 sm:mr-2 border-r border-border/60 dark:border-white/10 pr-2 sm:pr-4">
                    {onOverview && (
                      <button 
                        type="button"
                        onClick={() => onOverview(formData)}
                        className="h-8.5 px-3.5 rounded-full border border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 transition-all flex items-center gap-1.5 active:scale-95 shadow-2xs font-bold"
                        title="查看货品明细汇总"
                      >
                        <BarChart3 size={15} className="shrink-0" />
                        <span className="hidden md:inline text-xs">汇总</span>
                      </button>
                    )}
                    {onExport && (
                      <button 
                        type="button"
                        onClick={() => onExport(formData)}
                        className="h-8.5 px-3.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-all flex items-center gap-1.5 active:scale-95 shadow-2xs font-bold"
                        title="导出采购明细到 Excel"
                      >
                        <Download size={15} className="shrink-0" />
                        <span className="hidden md:inline text-xs">导出</span>
                      </button>
                    )}
                  </div>
                )}
                <button type="button" aria-label="关闭采购单" onClick={onClose} className="rounded-full p-2 text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors active:scale-95 shrink-0">
                  <X className="w-5 h-5 sm:w-5.5 sm:h-5.5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 overflow-hidden">
                <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-3 sm:space-y-6 sm:p-7">
                    {/* Basic Info - 通透无套盒的高级卡片 */}
                    <div className="rounded-[20px] border border-border/60 bg-linear-to-br from-white/95 via-white/85 to-background p-3 shadow-xs backdrop-blur-md sm:rounded-[26px] sm:p-5 dark:border-white/10 dark:from-white/[0.06] dark:via-white/[0.03] dark:to-transparent">
                        {formData.type === "Purchase" ? (
                            <div className="grid grid-cols-[minmax(7.25rem,1fr)_minmax(0,1fr)] gap-x-2 gap-y-3.5 sm:gap-x-3.5 lg:grid-cols-3">
                                <div className="col-span-2 min-w-0 space-y-1.5 lg:col-span-1">
                                    <label className="text-xs font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider">
                                        <FileText size={13} className="text-primary/70" /> 单据编号
                                    </label>
                                    <div className="h-10 px-4 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 flex items-center text-xs sm:text-sm font-mono font-semibold text-foreground/85 shadow-2xs truncate">
                                        {formData.id}
                                    </div>
                                </div>

                                <div className="min-w-0 space-y-1.5">
                                    <label className="text-xs font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider">
                                        <Calendar size={13} className="text-primary/70" /> 下单时间
                                    </label>
                                    {effectiveReadOnly ? (
                                        <div className="flex min-h-11 flex-col items-center justify-center rounded-full border border-border/80 bg-white px-2.5 py-1 text-xs font-semibold text-foreground tabular-nums shadow-2xs sm:px-4 sm:text-sm dark:border-white/10 dark:bg-white/5">
                                            <span>{purchaseDate || "未设置时间"}</span>
                                            {purchaseTime && <span className="text-[11px] leading-tight text-muted-foreground">{purchaseTime}</span>}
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
                                            className="h-11 w-full"
                                            triggerClassName="h-11 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 px-2 sm:px-4 text-xs sm:text-sm text-foreground shadow-2xs font-mono"
                                        />
                                    )}
                                </div>

                                <div className="min-w-0 space-y-1.5">
                                    <label className="flex items-center gap-1 whitespace-nowrap text-xs font-bold text-muted-foreground sm:gap-1.5 sm:tracking-wider">
                                        <MapPin size={13} className="shrink-0 text-primary/70" /> 收货店铺
                                    </label>
                                    {effectiveReadOnly || isPurchaseShopLocked ? (
                                        <div className="flex h-11 items-center rounded-full border border-border/80 bg-white px-2.5 text-xs font-semibold shadow-2xs sm:px-4 sm:text-sm dark:border-white/10 dark:bg-white/5">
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
                                                const matched = addressList.find(a => a.address === val);
                                                setFormData({
                                                    ...formData,
                                                    shippingAddress: val,
                                                    shopName: matched?.label || formData.shopName || ""
                                                });
                                            }}
                                            options={addressList
                                                .filter((item) => !!item.address)
                                                .sort((left, right) => Number(Boolean(right.isDefault)) - Number(Boolean(left.isDefault)))
                                                .map((item) => ({
                                                    value: item.address || "",
                                                    label: item.label?.trim() || "未命名店铺"
                                                }))}
                                            placeholder="选择店铺"
                                            className="h-11"
                                            triggerClassName="h-11 rounded-full border border-border/80 dark:border-white/10 bg-white dark:bg-white/5 px-2.5 sm:px-4 text-xs sm:text-sm shadow-2xs"
                                            onAddNew={() => router.push("/profile#address-library")}
                                            addNewLabel="管理地址"
                                        />
                                    )}
                                </div>
                                {isPurchaseShopLocked && !effectiveReadOnly && (
                                    <p className="col-span-full text-[11px] leading-snug text-muted-foreground lg:col-start-3">更换店铺需新建采购单。</p>
                                )}
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider">
                                        <FileText size={13} className="text-primary/70" /> 单据编号
                                    </label>
                                    <div className="h-10 px-4 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 flex items-center text-xs sm:text-sm font-mono font-semibold text-foreground/85 shadow-2xs truncate">
                                        {formData.id}
                                    </div>
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-bold text-muted-foreground flex items-center gap-1.5 uppercase tracking-wider">
                                        <Calendar size={13} className="text-primary/70" /> {formData.type === "Inbound" ? "入库时间" : (effectiveReadOnly ? "订单时间" : "时间")}
                                    </label>
                                    <div className={`h-10 ${effectiveReadOnly ? "pointer-events-none opacity-80" : ""}`}>
                                        <DatePicker 
                                            value={formData.date}
                                            onChange={(val) => setFormData({...formData, date: val})}
                                            placeholder="选择日期"
                                            showClear={false}
                                            className="h-10 w-full"
                                            triggerClassName="h-10 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 px-4 text-xs sm:text-sm text-foreground shadow-2xs font-mono"
                                        />
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Items Section */}
                    <div className="space-y-3">
                        {/* Title & Buttons Row */}
                        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                            <label className="text-sm font-black text-foreground flex items-center gap-2 shrink-0 tracking-wide">
                                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary">
                                    <ListOrdered size={13} />
                                </div>
                                {formData.type === "Inbound" ? "入库项目" : "采购项目"} {formData.items.length > 0 && `(${formData.items.length})`}
                            </label>
                            {formData.items.length > 0 && !effectiveReadOnly && (
                                <div className="flex items-center gap-2">
                                    {batchMode ? (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const allIds = filteredItems.map(i => getPurchaseItemKey(i)).filter(Boolean);
                                                    const allSelected = allIds.every(id => batchSelected.has(id));
                                                    setBatchSelected(allSelected ? new Set() : new Set(allIds));
                                                }}
                                                className="text-xs font-bold text-muted-foreground hover:text-foreground px-3.5 py-1.5 rounded-full border border-border/80 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 transition-all active:scale-95 whitespace-nowrap shadow-2xs"
                                            >
                                                {filteredItems.every(i => batchSelected.has(getPurchaseItemKey(i))) ? "取消全选" : "全选"}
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
                                                    "flex items-center gap-1 text-xs font-bold px-3.5 py-1.5 rounded-full transition-all active:scale-95 disabled:opacity-30 disabled:pointer-events-none whitespace-nowrap shadow-2xs",
                                                    batchConfirming
                                                        ? "text-white bg-destructive hover:bg-destructive/90"
                                                        : "text-destructive bg-destructive/10 hover:bg-destructive/20 border border-destructive/20"
                                                )}
                                            >
                                                <Trash2 size={12} /> {batchConfirming ? `确认？` : (batchSelected.size > 0 ? `删除 ${batchSelected.size}` : "删除")}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => { setBatchMode(false); setBatchSelected(new Set()); setBatchConfirming(false); }}
                                                className="text-xs font-bold text-muted-foreground px-3.5 py-1.5 rounded-full border border-border/80 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 transition-all active:scale-95 shadow-2xs"
                                            >
                                                取消
                                            </button>
                                        </>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => setBatchMode(true)}
                                                className="text-xs font-bold text-muted-foreground hover:text-destructive hover:bg-destructive/5 px-3 py-1.5 rounded-full border border-transparent hover:border-destructive/20 transition-all active:scale-95"
                                            >
                                                批量删除
                                            </button>
                                            <button 
                                                type="button"
                                                onClick={addItem}
                                                className="flex items-center gap-1.5 text-xs font-black text-primary hover:bg-primary/15 bg-primary/10 px-4 py-1.5 rounded-full border border-primary/20 transition-all active:scale-95 shadow-2xs"
                                            >
                                                <Plus size={14} /> 继续添加
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                        
                        {/* Search Bar Row */}
                        {formData.items.length > 0 && (
                            <div className="relative">
                                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                                <input 
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="搜索商品名或货号..."
                                    className="w-full h-10 pl-9.5 pr-8 rounded-full bg-white dark:bg-white/5 border border-border/80 dark:border-white/10 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/40 transition-all font-semibold placeholder:font-normal placeholder:text-muted-foreground/50 shadow-2xs"
                                />
                                {searchQuery && (
                                    <button 
                                        type="button" 
                                        onClick={() => setSearchQuery("")}
                                        className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground active:scale-90 rounded-full"
                                    >
                                        <X size={13} />
                                    </button>
                                )}
                            </div>
                        )}

                        {/* 一体化现代平铺表格容器 */}
                        <div className="rounded-[22px] sm:rounded-[28px] border border-border/60 bg-linear-to-br from-white/95 via-white/85 to-background dark:border-white/10 dark:from-white/[0.05] dark:via-blue-500/[0.02] dark:to-transparent overflow-hidden shadow-xs backdrop-blur-md">
                            {/* Desktop Header */}
                            {formData.items.length > 0 && (
                                <div className={`hidden sm:grid ${batchMode ? (effectiveReadOnly ? 'grid-cols-[1fr_100px_120px_120px]' : 'grid-cols-[1fr_90px_120px_120px_48px]') : (effectiveReadOnly ? 'grid-cols-[1fr_100px_120px_120px]' : 'grid-cols-[1fr_90px_120px_120px_48px]')} gap-4 px-5 py-3 text-xs font-black text-foreground bg-muted/40 dark:bg-white/[0.03] border-b border-border/60 dark:border-white/10`}>
                                    <div className="text-left">商品明细 <span className="text-red-500">*</span></div>
                                    <div className="text-center">数量 <span className="text-red-500">*</span></div>
                                    <div className="text-center">单价 <span className="text-red-500">*</span></div>
                                    <div className="text-right pr-2">小计</div>
                                    {!effectiveReadOnly && <div></div>}
                                </div>
                            )}

                            <div className="divide-y divide-border/60 dark:divide-white/[0.06]">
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
                            
                            {formData.items.length > 0 && filteredItems.length === 0 && (
                                <div className="py-12 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                                    <span className="text-sm font-bold text-foreground">未找到匹配商品</span>
                                    <button 
                                        type="button" 
                                        onClick={() => setSearchQuery("")}
                                        className="text-xs text-primary hover:underline font-bold"
                                    >
                                        清除搜索内容
                                    </button>
                                </div>
                            )}
                            
                            {formData.items.length === 0 && (
                                <button
                                    type="button"
                                    onClick={addItem}
                                    className="w-full h-44 flex flex-col items-center justify-center gap-2 p-8 hover:bg-primary/5 transition-all text-muted-foreground hover:text-primary group"
                                >
                                    <div className="h-11 w-11 rounded-full bg-muted/60 dark:bg-white/5 group-hover:bg-primary/10 flex items-center justify-center transition-colors">
                                        <Plus size={20} />
                                    </div>
                                    <div className="flex flex-col text-center">
                                        <span className="text-sm font-bold">{effectiveReadOnly ? "暂无采购项目" : "添加采购项目"}</span>
                                        <span className="text-xs opacity-60">
                                            {effectiveReadOnly ? "该采购单中不包含任何商品明细" : "点击开始为这张采购单添加商品项目"}
                                        </span>
                                    </div>
                                </button>
                            )}
                        </div>
                    </div>

                </div>

                {/* Modern Footer Summary Panel */}
                <div className="relative z-10 shrink-0 border-t border-border/60 bg-white/90 p-3 backdrop-blur-xl sm:p-4 sm:px-8 dark:border-white/10 dark:bg-gray-900/80">
                    <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center lg:gap-6">
                        {/* Fee inputs */}
                        {!isSystemGenerated && formData.type !== "Inbound" && (
                            <div className="flex min-w-0 flex-1 flex-col gap-2">
                                <div className="grid grid-cols-3 items-center gap-1.5 sm:gap-2">
                                    <FeePill 
                                        icon={Truck}
                                        label="运费"
                                        value={formData.shippingFees}
                                        inputValue={shippingFeeInput}
                                        onChange={setShippingFeeInput}
                                        onBlur={() => commitFeeInput("shippingFees", shippingFeeInput, setShippingFeeInput)}
                                        readOnly={effectiveReadOnly}
                                        colorClass="hover:border-orange-500/30"
                                    />
                                    <FeePill 
                                        icon={Plus}
                                        label="其它"
                                        value={formData.extraFees}
                                        inputValue={extraFeeInput}
                                        onChange={setExtraFeeInput}
                                        onBlur={() => commitFeeInput("extraFees", extraFeeInput, setExtraFeeInput)}
                                        readOnly={effectiveReadOnly}
                                        colorClass="hover:border-blue-500/30"
                                    />
                                    <FeePill 
                                        icon={Minus}
                                        label="折扣"
                                        value={formData.discountAmount || 0}
                                        inputValue={discountInput}
                                        onChange={setDiscountInput}
                                        onBlur={() => commitFeeInput("discountAmount", discountInput, setDiscountInput)}
                                        readOnly={effectiveReadOnly}
                                        colorClass="bg-amber-500/5 border-amber-500/20 hover:border-amber-500/40"
                                    />
                                </div>
                                <p className="text-[10px] leading-snug text-muted-foreground sm:text-[11px]">
                                    运费和其它费用会按采购单总件数自动均摊到单件成本，折扣仅抵扣整单金额。
                                </p>
                            </div>
                        )}

                        {/* Total & Primary Action Container */}
                        <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-8">
                            {/* Final Total */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-0 sm:gap-3">
                                <span className="text-[9px] sm:text-[10px] font-black text-muted-foreground uppercase tracking-widest opacity-60">实付总计</span>
                                <div className="flex items-baseline gap-0.5 sm:gap-1">
                                    <span className="text-[10px] sm:text-xs font-bold text-primary">￥</span>
                                    <span className="text-xl sm:text-2xl font-black text-foreground font-mono tabular-nums leading-none">
                                        {calculateTotal().toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>
                            </div>

                            {/* Actions Container */}
                            {!readOnly && (
                                <div className="flex items-center gap-2 sm:border-l sm:border-border/60 dark:border-white/10 sm:pl-6 h-9 sm:h-10">
                                    {canBackfillReceivedCosts && (
                                        <button
                                            type="submit"
                                            disabled={isSubmitting}
                                            className="px-4 sm:px-6 py-2 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-black transition-all shadow-lg bg-primary text-primary-foreground shadow-primary/20 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none flex items-center gap-1.5"
                                        >
                                            {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : null}
                                            {isSubmitting ? "保存中..." : "保存成本"}
                                        </button>
                                    )}
                                    {formData.status === "Received" && !isSystemGenerated && (
                                        <button
                                            type="button"
                                            disabled={isSubmitting}
                                            onClick={handleRevokeReceived}
                                            className="px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-black transition-all shadow-2xs bg-amber-500/12 text-amber-600 hover:bg-amber-500/20 dark:text-amber-400 disabled:opacity-50 disabled:pointer-events-none flex items-center gap-1.5"
                                        >
                                            {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : null}
                                            {isSubmitting ? "处理中..." : "撤销入库"}
                                        </button>
                                    )}
                                    {!canBackfillReceivedCosts && ((formData.status as string) === "Confirmed" || (formData.status as string) === "Ordered" || formData.status === "Shipped") && (
                                        <>
                                            <button
                                                type="submit"
                                                disabled={isSubmitting}
                                                className="px-3.5 sm:px-4 py-1.5 sm:py-2 text-[10px] sm:text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5 rounded-full border border-border/80 dark:border-white/10 transition-all disabled:opacity-50 disabled:pointer-events-none flex items-center gap-1.5 shadow-2xs"
                                            >
                                                {isSubmitting ? <Loader2 size={13} className="animate-spin" /> : null}
                                                {isSubmitting ? "保存中..." : "保存采购单"}
                                            </button>

                                            {isNewPurchase ? (
                                                <button
                                                    type="submit"
                                                    disabled={isSubmitting}
                                                    className="px-5 sm:px-6 py-2 sm:py-2.5 bg-primary text-primary-foreground text-[10px] sm:text-xs font-black rounded-full shadow-lg shadow-primary/25 hover:shadow-primary/35 hover:-translate-y-0.5 active:translate-y-0 transition-all flex items-center gap-1.5 sm:gap-2 disabled:opacity-50 disabled:pointer-events-none"
                                                >
                                                    {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle size={14} className="hidden sm:block" />}
                                                    {isSubmitting ? "下单中..." : "确认下单"}
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    disabled={isSubmitting}
                                                    onClick={() => handleAction("Received")}
                                                    className="px-6 sm:px-8 py-2 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-black transition-all shadow-lg bg-emerald-500 text-white shadow-emerald-500/25 hover:shadow-emerald-500/35 hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:pointer-events-none flex items-center gap-1.5"
                                                >
                                                    {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : null}
                                                    {isSubmitting ? "入库中..." : "确认入库"}
                                                </button>
                                            )}
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </form>
          </motion.div>
        </div>

        <ProductSelectionModal 
          isOpen={isSelectionModalOpen}
          onClose={() => setIsSelectionModalOpen(false)}
          onSelect={handleBatchAdd}
          showPrice={true}
          selectedIds={selectedProductIds}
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

        {/* Image Gallery Preview */}
        <ImageGallery 
          isOpen={galleryState.isOpen}
          images={galleryState.images}
          initialIndex={galleryState.currentIndex}
          onClose={() => setGalleryState(prev => ({ ...prev, isOpen: false }))}
        />
      </>
    )}
  </AnimatePresence>,
    document.body
  );
}
