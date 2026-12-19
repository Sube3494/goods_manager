"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Boxes, Layers, Search, X, Check, CheckCircle, Package, Tag, Truck, FileText, Camera, Plus, Minus, ChevronLeft, ChevronRight, ChevronDown, Eye, Crown, Activity, RotateCw, Trash2, Calendar, Pencil, ArrowUpRight } from "lucide-react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Switch } from "@/components/ui/Switch";
import { DatePicker } from "@/components/ui/DatePicker";
import Image from "next/image";

import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

import { Product, GalleryItem, Supplier, Category, PurchaseOrder, PurchaseOrderItem, AutoPickOrder } from "@/lib/types";
import { OrderCard, OrderCardErrorBoundary } from "@/app/orders/OrderCard";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { useToast } from "@/components/ui/Toast";
import { CategoryModal } from "@/components/Categories/CategoryModal";
import { SupplierModal } from "@/components/Suppliers/SupplierModal";
import { PurchaseOrderModal } from "@/components/Purchases/PurchaseOrderModal";

import { useUser } from "@/hooks/useUser";
import { hasPermission, type SessionUser } from "@/lib/permissions";
import { readRecordedCost } from "@/lib/outboundCostSnapshot";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

function normalizeJdSkuPreview(value: string) {
  return Array.from(
    new Set(
      String(value || "")
        .split(/[\s,，;；、]+/g)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function formatInitialJdSkuValue(initialData?: Product | null) {
  const jdSkuIds = initialData && Array.isArray(initialData.jdSkuIds) ? initialData.jdSkuIds.filter(Boolean) : [];
  if (jdSkuIds.length > 0) {
    return jdSkuIds.join(",");
  }
  return initialData?.jdSkuId || "";
}

function normalizeMeituanSkuPreview(value: string) {
  return Array.from(
    new Set(
      String(value || "")
        .split(/[\s,，;；、]+/g)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function formatInitialMeituanSkuValue(initialData?: Product | null) {
  const meituanSkuIds = initialData && Array.isArray(initialData.meituanSkuIds) ? initialData.meituanSkuIds.filter(Boolean) : [];
  if (meituanSkuIds.length > 0) {
    return meituanSkuIds.join(",");
  }
  return initialData?.meituanSkuId || "";
}

function normalizePlatformIdInput(value: string) {
  return value
    .split(/[\s,，;；、]+/g)
    .map((item) => item.trim())
    .filter(Boolean)
    .join(",");
}

function formatInitialTaobaoSkuValue(initialData?: Product | null) {
  return initialData?.taobaoSkuId || "";
}

function formatInitialDoudianSkuValue(initialData?: Product | null) {
  return initialData?.doudianSkuId || "";
}

type BatchOutboundTrace = {
  purchaseItem?: {
    id: string;
    quantity: number;
    remainingQuantity?: number | null;
    costPrice: number;
    product?: { name?: string | null; sku?: string | null } | null;
    shopProduct?: { productName?: string | null; sku?: string | null; shop?: { name?: string | null } | null } | null;
  };
  totals: {
    inboundQuantity: number;
    remainingQuantity?: number | null;
    outboundQuantity: number;
    returnedQuantity: number;
    netQuantity: number;
    totalCost: number;
  };
  reconciliation?: {
    actualRemainingQuantity: number;
    expectedRemainingQuantity: number;
    adjustmentQuantity: number;
  };
  adjustments?: Array<{
    id: string;
    quantity: number;
    beforeQuantity: number;
    afterQuantity: number;
    reason: string;
    createdAt: string;
  }>;
  orders: Array<{
    key: string;
    orderNo?: string | null;
    type?: string;
    date: string;
    status: string;
    platform?: string | null;
    shopName?: string | null;
    outboundOrderId: string;
    outboundOrder?: {
      id: string;
      orderNo?: string | null;
      shopName?: string | null;
    } | null;
    batchQuantity: number;
    returnedQuantity: number;
    netQuantity: number;
    batchCost: number;
    salesOrder?: {
      id: string;
      platform: string;
      dailyPlatformSequence: number;
      orderNo: string;
      orderTime: string;
      status?: string | null;
      actualPaid: number;
      expectedIncome?: number | null;
      userAddress: string;
      customerRemark?: string | null;
      items: Array<{
        id: string;
        productName: string;
        productNo?: string | null;
        quantity: number;
        thumb?: string | null;
      }>;
    } | null;
    outboundItems: Array<{
      outboundOrderItemId: string;
      productName: string;
      sku?: string | null;
      quantity: number;
    }>;
  }>;
};

function parseShelfLife(daysStr: string): { value: string; unit: "天" | "月" | "年" } {
  const days = parseInt(daysStr, 10);
  if (isNaN(days) || days <= 0) return { value: "", unit: "天" };
  if (days % 365 === 0) return { value: String(days / 365), unit: "年" };
  if (days % 30 === 0) return { value: String(days / 30), unit: "月" };
  return { value: String(days), unit: "天" };
}

function calcDays(value: string, unit: "天" | "月" | "年"): string {
  const v = parseInt(value, 10);
  if (isNaN(v) || v <= 0) return "";
  if (unit === "年") return String(v * 365);
  if (unit === "月") return String(v * 30);
  return String(v);
}

const toolbarButtonClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-primary transition-all duration-300 hover:bg-primary hover:text-primary-foreground active:scale-95 shadow-sm disabled:cursor-not-allowed disabled:opacity-50";

const toolbarButtonMutedClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-white/5 px-3 text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-muted-foreground transition-all duration-300 hover:border-primary/20 hover:bg-primary/10 hover:text-primary active:scale-95";

interface ProductFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Omit<Product, "id"> & { id?: string }, galleryItems?: GalleryItem[]) => Promise<void>;
  initialData?: Product | null;
  title?: string;
  hideVisibilityControl?: boolean;
  hideProductionControl?: boolean;
  hideSpecsSection?: boolean;
  hideGallerySection?: boolean;
  coverOnlyMode?: boolean;
  hideSkuField?: boolean;
  hideSupplierField?: boolean;
  hidePricingFields?: boolean;
  hideStockField?: boolean;
  hideRemarkField?: boolean;
  disableHistorySection?: boolean;
  showCoverSection?: boolean;
  mainImageUploadEndpoint?: string;
  showJdSkuField?: boolean;
  showMeituanSkuField?: boolean;
  onStockChange?: (productId: string, newStock: number) => void;
  defaultLibraryId?: string;
}

import { createPortal } from "react-dom";
import { uploadGalleryMedia } from "@/lib/galleryUpload";
import { validateUploadFileSize } from "@/lib/uploadValidation";

export function ProductFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  title,
  hideVisibilityControl = false,
  hideProductionControl = false,
  hideSpecsSection = false,
  hideGallerySection = false,
  coverOnlyMode = false,
  hideSkuField = false,
  hideSupplierField = false,
  hidePricingFields = false,
  hideStockField = false,
  hideRemarkField = false,
  disableHistorySection = false,
  showCoverSection = false,
  mainImageUploadEndpoint,
  showJdSkuField = false,
  showMeituanSkuField = false,
  onStockChange,
  defaultLibraryId,
}: ProductFormModalProps) {
  const { user } = useUser();
  const [formData, setFormData] = useState({
    name: initialData?.name || "",
    categoryId: initialData?.categoryId || "",
    costPrice: initialData?.costPrice?.toString() || "",
    stock: initialData?.stock?.toString() || "",
    image: initialData?.image || "",
    supplierId: initialData?.supplierId || "",
    sku: initialData?.sku || "",
    jdSkuId: formatInitialJdSkuValue(initialData),
    meituanSkuId: formatInitialMeituanSkuValue(initialData),
    taobaoSkuId: formatInitialTaobaoSkuValue(initialData),
    doudianSkuId: formatInitialDoudianSkuValue(initialData),
    isPublic: initialData?.isPublic ?? true,
    isDiscontinued: initialData?.isDiscontinued ?? false,
    specs: (initialData?.specs as Record<string, string>) || {},
    remark: initialData?.remark || "",
    isShelfLife: initialData?.isShelfLife ?? false,
    shelfLifeDays: initialData?.shelfLifeDays !== null && initialData?.shelfLifeDays !== undefined ? String(initialData.shelfLifeDays) : ""
  });
  
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [mounted, setMounted] = useState(false);
  const { showToast } = useToast();
  const [galleryImages, setGalleryImages] = useState<GalleryItem[]>([]);
  const [isUploading, setIsUploading] = useState<boolean | string>(false);
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    onConfirm: () => void;
    message: string;
    variant?: "danger" | "warning";
    title?: string;
    confirmLabel?: string;
  }>({
    isOpen: false,
    onConfirm: () => {},
    message: "",
  });
  const [selectedPreviewImage, setSelectedPreviewImage] = useState<GalleryItem | null>(null);
  const [previewDirection, setPreviewDirection] = useState(0);
  const [transform, setTransform] = useState({ scale: 1, x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  
  const [isBundle, setIsBundle] = useState<boolean>(
    Boolean((initialData as any)?.isBundle || (Array.isArray((initialData as any)?.bundleItems) && (initialData as any).bundleItems.length > 0))
  );
  const [bundleItems, setBundleItems] = useState<Array<{
    id: string;
    name: string;
    sku?: string | null;
    image?: string | null;
    quantity: number;
    shopProductId?: string;
    productId?: string;
  }>>(Array.isArray((initialData as any)?.bundleItems) ? (initialData as any).bundleItems : []);
  const [isBundlePickerOpen, setIsBundlePickerOpen] = useState(false);
  const [bundleSearchText, setBundleSearchText] = useState("");
  const [bundleCandidates, setBundleCandidates] = useState<any[]>([]);
  const [isLoadingBundleCandidates, setIsLoadingBundleCandidates] = useState(false);
  const bundleSearchVersionRef = useRef(0);
  const bundleSearchTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const searchBundleCandidates = (query: string, immediate: boolean = false) => {
    if (bundleSearchTimeoutRef.current) clearTimeout(bundleSearchTimeoutRef.current);

    const execute = async () => {
      const version = ++bundleSearchVersionRef.current;
      setIsLoadingBundleCandidates(true);
      const trimmed = query.trim();

      try {
        const effectiveLibraryId = (initialData as any)?.libraryId || defaultLibraryId || undefined;
        const libraryQuery = effectiveLibraryId ? `&libraryId=${encodeURIComponent(effectiveLibraryId)}` : "";
        const productUrl = `/api/products?search=${encodeURIComponent(trimmed)}&includePublic=true&includeShopOnly=true&pageSize=30${libraryQuery}`;
        const shopId = (initialData as any)?.shopId;
        const shopProductUrl = shopId
          ? `/api/shop-products?shopId=${shopId}&search=${encodeURIComponent(trimmed)}&pageSize=30`
          : null;

        const [pRes, spRes] = await Promise.all([
          fetch(productUrl),
          shopProductUrl ? fetch(shopProductUrl) : Promise.resolve(null),
        ]);

        if (version !== bundleSearchVersionRef.current) return;

        const pData = await pRes.json().catch(() => ({}));
        const spData = spRes ? await spRes.json().catch(() => ({})) : null;

        const pItems = Array.isArray(pData.items) ? pData.items : [];
        const spItems = spData && Array.isArray(spData.items) ? spData.items : [];

        // 合并去重：店铺已有商品优先，主库公共物料全量补充
        const seen = new Set<string>();
        const merged: any[] = [];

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
            sourceType: "shopProduct",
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
              sourceType: "product",
            });
          }
        }

        // 排除当前被编辑的商品自身，避免循环组合
        const filtered = merged.filter((item) => {
          if (item.id === initialData?.id) return false;
          if (initialData?.productId && (item.productId === initialData.productId || item.id === initialData.productId)) return false;
          if ((initialData as any)?.shopProductId && (item.shopProductId === (initialData as any).shopProductId || item.id === (initialData as any).shopProductId)) return false;
          return true;
        });

        setBundleCandidates(filtered);
      } catch {
        if (version === bundleSearchVersionRef.current) {
          setBundleCandidates([]);
        }
      } finally {
        if (version === bundleSearchVersionRef.current) {
          setIsLoadingBundleCandidates(false);
        }
      }
    };

    if (immediate) {
      execute();
    } else {
      bundleSearchTimeoutRef.current = setTimeout(execute, 200);
    }
  };

  const handleAddBundleItem = (candidate: any) => {
    const candidateId = candidate.id;
    if (
      bundleItems.some(
        (item) =>
          item.id === candidateId ||
          (item.shopProductId && item.shopProductId === candidateId) ||
          (candidate.shopProductId && item.shopProductId === candidate.shopProductId) ||
          (candidate.productId && item.productId === candidate.productId)
      )
    ) {
      showToast("该子配件已在清单中", "info");
      return;
    }
    const newItem = {
      id: candidateId,
      name: candidate.name || candidate.productName || "未命名商品",
      sku: candidate.sku || null,
      image: candidate.image || candidate.productImage || null,
      quantity: 1,
      shopProductId: candidate.sourceType === "shopProduct" ? candidate.id : (candidate.shopProductId || undefined),
      productId: candidate.productId || (candidate.sourceType === "product" ? candidate.id : undefined),
    };
    setBundleItems((prev) => [...prev, newItem]);
    showToast(`已添加子配件：${newItem.name}`, "success");
  };

  const handleRemoveBundleItem = (index: number) => {
    setBundleItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUpdateBundleItemQty = (index: number, qty: number) => {
    setBundleItems((prev) => prev.map((item, i) => i === index ? { ...item, quantity: Math.max(1, qty) } : item));
  };

  const [inboundHistory, setInboundHistory] = useState<PurchaseOrder[]>([]);
  const [isLoadingBatches, setIsLoadingBatches] = useState(false);
  const reorderTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isDraggingTask = useRef(false);
  const dragSrcId = useRef<string | null>(null);
  const dragOverId = useRef<string | null>(null);
  const [dragOverImageId, setDragOverImageId] = useState<string|null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement>(null);
  
  // 批量管理状态 (Batch manage state)
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isSingleCoverDraggingOver, setIsSingleCoverDraggingOver] = useState(false);
  // 移动端排序模式 (Mobile reorder mode)
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [selectedDates, setSelectedDates] = useState<Record<string, string>>({});
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingCostValue, setEditingCostValue] = useState<string>("");
  const [isSavingCost, setIsSavingCost] = useState<boolean>(false);
  const [viewingPurchase, setViewingPurchase] = useState<PurchaseOrder | null>(null);
  const [viewingBatchTrace, setViewingBatchTrace] = useState<BatchOutboundTrace | null>(null);
  const [isBatchTraceOpen, setIsBatchTraceOpen] = useState(false);
  const [isLoadingBatchTrace, setIsLoadingBatchTrace] = useState(false);
  const [isReconcilingBatch, setIsReconcilingBatch] = useState(false);
  const [batchSalesOrders, setBatchSalesOrders] = useState<AutoPickOrder[]>([]);
  const [expandedBatchOrderIds, setExpandedBatchOrderIds] = useState<string[]>([]);

  const openBatchTrace = async (purchaseOrderItemId: string) => {
    if (!purchaseOrderItemId) return;
    setIsBatchTraceOpen(true);
    setIsLoadingBatchTrace(true);
    setViewingBatchTrace(null);
    setBatchSalesOrders([]);
    setExpandedBatchOrderIds([]);
    try {
      const res = await fetch(`/api/purchases/items/${purchaseOrderItemId}/outbounds`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "查询关联订单失败");
      }
      setViewingBatchTrace(data);
      const orderIds = Array.from(new Set(
        (Array.isArray(data?.orders) ? data.orders : [])
          .map((entry: { salesOrder?: { id?: string } | null }) => String(entry.salesOrder?.id || "").trim())
          .filter(Boolean)
      ));
      if (orderIds.length > 0) {
        const ordersRes = await fetch(`/api/orders?ids=${encodeURIComponent(orderIds.join(","))}&pageSize=${orderIds.length}`, { cache: "no-store" });
        const ordersData = await ordersRes.json().catch(() => null);
        if (!ordersRes.ok) {
          throw new Error(ordersData?.error || "读取订单详情失败");
        }
        const orderById = new Map((Array.isArray(ordersData?.items) ? ordersData.items : []).map((order: AutoPickOrder) => [order.id, order]));
        setBatchSalesOrders(orderIds.map((id) => orderById.get(id)).filter((order): order is AutoPickOrder => Boolean(order)));
      }
    } catch (error) {
      console.error("Failed to fetch batch outbound trace:", error);
      showToast(error instanceof Error ? error.message : "查询关联订单失败", "error");
      setIsBatchTraceOpen(false);
    } finally {
      setIsLoadingBatchTrace(false);
    }
  };

  const reconcileBatchInventory = async () => {
    const purchaseOrderItemId = viewingBatchTrace?.purchaseItem?.id;
    if (!purchaseOrderItemId || isReconcilingBatch) return;
    setIsReconcilingBatch(true);
    try {
      const res = await fetch(`/api/purchases/items/${purchaseOrderItemId}/outbounds`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "历史订单改匹配遗留库存修复" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "库存校准失败");
      setInboundHistory((current) => current.map((order) => ({
        ...order,
        items: order.items.map((item) => item.id === purchaseOrderItemId
          ? { ...item, remainingQuantity: data.expectedRemainingQuantity }
          : item),
      })));

      const backendStock = typeof data?.latestShopProductStock === "number"
        ? data.latestShopProductStock
        : typeof data?.latestProductStock === "number"
        ? data.latestProductStock
        : null;

      if (backendStock !== null) {
        setFormData((prev) => ({
          ...prev,
          stock: String(backendStock),
        }));

        if (initialData?.id) {
          onStockChange?.(initialData.id, backendStock);
        }

        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("product-stock-updated", {
              detail: {
                productId: data?.productId || initialData?.id,
                shopProductId: data?.shopProductId || initialData?.id,
                stock: backendStock,
              },
            })
          );
        }
      }

      showToast(`库存校准成功，批次剩余已更新为 ${data.expectedRemainingQuantity}，商品总库存已同步`, "success");
      await openBatchTrace(purchaseOrderItemId);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "库存校准失败", "error");
    } finally {
      setIsReconcilingBatch(false);
      setConfirmConfig((current) => ({ ...current, isOpen: false }));
    }
  };

  const [isDeletingBatchId, setIsDeletingBatchId] = useState<string | null>(null);

  const handleDeleteBatch = async (purchaseOrderItemId: string, batchQuantity: number) => {
    if (!purchaseOrderItemId || isDeletingBatchId) return;
    setIsDeletingBatchId(purchaseOrderItemId);
    try {
      const res = await fetch(`/api/purchases/items/${purchaseOrderItemId}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || "删除批次失败");
      }

      setInboundHistory((current) => {
        return current
          .map((order) => ({
            ...order,
            items: order.items.filter((item) => item.id !== purchaseOrderItemId),
          }))
          .filter((order) => order.items.length > 0);
      });

      const backendStock = typeof data?.data?.latestShopProductStock === "number"
        ? data.data.latestShopProductStock
        : typeof data?.data?.latestProductStock === "number"
        ? data.data.latestProductStock
        : null;

      const currentStock = Number(formData.stock || 0);
      const calculatedStock = Math.max(0, currentStock - batchQuantity);
      const nextStock = backendStock !== null ? backendStock : calculatedStock;

      setFormData((prev) => ({
        ...prev,
        stock: String(nextStock),
      }));

      if (initialData?.id) {
        onStockChange?.(initialData.id, nextStock);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("product-stock-updated", {
              detail: {
                productId: data?.data?.productId || initialData.id,
                shopProductId: data?.data?.shopProductId || initialData.id,
                stock: nextStock,
              },
            })
          );
        }
      }

      showToast("批次已成功删除，总库存已同步更新", "success");
    } catch (error) {
      console.error("Failed to delete batch:", error);
      showToast(error instanceof Error ? error.message : "删除批次失败", "error");
    } finally {
      setIsDeletingBatchId(null);
      setConfirmConfig((current) => ({ ...current, isOpen: false }));
    }
  };

  const handleSaveCost = async (purchaseOrderItemId: string, orderId: string) => {
    const raw = String(editingCostValue || "").replace(/[。．，]/g, ".").replace(/[^\d.]/g, "").trim();
    const costPrice = Number(raw);
    if (!raw || isNaN(costPrice) || costPrice < 0) {
      showToast("请输入合法的进价", "error");
      return;
    }

    setIsSavingCost(true);
    try {
      const res = await fetch("/api/purchases/backfill-cost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ purchaseOrderItemId, costPrice }]
        })
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        showToast("进价修改成功！已自动重算采购单总额与销售利润成本快照", "success");
        setInboundHistory(prev => prev.map(order => {
          if (order.id === orderId) {
            const nextItems = order.items.map(item => item.id === purchaseOrderItemId ? { ...item, costPrice } : item);
            const itemsSum = nextItems.reduce((sum, it) => sum + (Number(it.costPrice || 0) * Number(it.quantity || 0)), 0);
            const extraFees = Number(order.extraFees || 0) + Number(order.shippingFees || 0);
            const discount = Number(order.discountAmount || 0);
            const nextTotalAmount = itemsSum + extraFees - discount;
            return {
              ...order,
              totalAmount: nextTotalAmount,
              items: nextItems
            };
          }
          return order;
        }));
        setEditingItemId(null);
        setEditingCostValue("");
      } else {
        showToast(data?.error || "保存失败", "error");
      }
    } catch (err) {
      console.error("Failed to save cost price:", err);
      showToast("网络请求失败", "error");
    } finally {
      setIsSavingCost(false);
    }
  };

  const handleSavePurchaseCosts = async (data: PurchaseOrder & { costBackfill?: boolean }) => {
    try {
      const res = await fetch(`/api/purchases/${data.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, costBackfill: true }),
      });
      const saved = await res.json();
      if (!res.ok) throw new Error(saved?.error || "保存成本失败");
      setInboundHistory((current) => current.map((order) => order.id === saved.id ? saved : order));
      setViewingPurchase(null);
      setEditingItemId(null);
      setEditingCostValue("");
      showToast("采购单金额已更新，关联出库成本已同步", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "保存成本失败", "error");
      throw error;
    }
  };

  const jdSkuPreview = useMemo(() => normalizeJdSkuPreview(formData.jdSkuId), [formData.jdSkuId]);
  const meituanSkuPreview = useMemo(() => normalizeMeituanSkuPreview(formData.meituanSkuId), [formData.meituanSkuId]);
  const [isPlatformIdsOpen, setIsPlatformIdsOpen] = useState(false);
  const showPlatformIdSection = showJdSkuField || showMeituanSkuField;
  const platformIdCount = jdSkuPreview.length + meituanSkuPreview.length + (formData.taobaoSkuId ? 1 : 0) + (formData.doudianSkuId ? 1 : 0);

  const [shelfLifeVal, setShelfLifeVal] = useState("");
  const [shelfLifeUnit, setShelfLifeUnit] = useState<"天" | "月" | "年">("天");
  const handleShelfLifeChange = (value: string, unit: "天" | "月" | "年") => {
    setShelfLifeVal(value);
    setShelfLifeUnit(unit);
    setFormData(prev => ({ ...prev, shelfLifeDays: calcDays(value, unit) }));
  };

  // Lock page scroll without losing the user's current scroll position.
  useEffect(() => {
    if (!isOpen) return;

    const scrollY = window.scrollY;
    const originalBodyOverflow = document.body.style.overflow;
    const originalBodyPosition = document.body.style.position;
    const originalBodyTop = document.body.style.top;
    const originalBodyWidth = document.body.style.width;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    const originalScrollBehavior = document.documentElement.style.scrollBehavior;

    document.documentElement.style.scrollBehavior = "auto";
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";

    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.body.style.position = originalBodyPosition;
      document.body.style.top = originalBodyTop;
      document.body.style.width = originalBodyWidth;
      document.documentElement.style.overflow = originalHtmlOverflow;
      document.documentElement.style.scrollBehavior = originalScrollBehavior;
      window.scrollTo(0, scrollY);
    };
  }, [isOpen]);

  const enterBatchMode = () => {
    setIsBatchMode(true);
    setSelectedIds(new Set());
    showToast("已进入批量选择模式", "info");
  };

  const toggleSelectAll = () => {
    const images = galleryImages || [];
    // 过滤掉封面图 (Filter out cover images)
    const selectableImages = images.filter(img => img.url !== formData.image && img.id !== 'cover-virtual');
    
    if (selectedIds.size === selectableImages.length && selectableImages.length > 0) {
        setSelectedIds(new Set());
    } else {
        const selectableIds = selectableImages.map(img => img.id);
        setSelectedIds(new Set(selectableIds));
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      if (!initialData?.id) return;
      setIsLoadingBatches(true);
      try {
        const historyRes = await fetch(`/api/purchases?type=Inbound&productId=${initialData.id}`);

        if (historyRes.ok) {
          const data = await historyRes.json();
          const list = Array.isArray(data) ? data : (data.items || []);
          // 过滤掉系统自动补库存的入库记录，不显示在商品编辑弹窗里
          const filtered = list.filter((order: PurchaseOrder) => 
            order.type !== "AutoInbound" && 
            !(order.note || "").includes("库存不足，系统自动补齐")
          );
          setInboundHistory(filtered);
        }
      } catch (error) {
        console.error("Failed to fetch product data:", error);
      } finally {
        setIsLoadingBatches(false);
      }
    };

    if (isOpen && initialData) {
      fetchData();
    } else {
      setInboundHistory([]);
    }
  }, [isOpen, initialData]);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [sRes, cRes] = await Promise.all([
          fetch("/api/suppliers"),
          fetch("/api/categories")
        ]);
        
        if (sRes.ok) {
          setSuppliers(await sRes.json());
        }
        
        if (cRes.ok) {
          setCategories(await cRes.json());
        }
      } catch (error) {
        console.error("Failed to fetch form data:", error);
      }
    };

    const fetchGallery = async (productId: string, coverImage: string) => {
      try {
        const res = await fetch(`/api/gallery/product/${productId}`);
        if (res.ok) {
          const data = await res.json();
          let items: GalleryItem[] = data.items || [];
          
          // 如果有封面图，确保它在第一位 (Ensure cover is at index 0)
          if (coverImage) {
            const mainIndex = items.findIndex(img => img.url === coverImage);
            if (mainIndex !== -1) {
              const [mainItem] = items.splice(mainIndex, 1);
              items = [mainItem, ...items];
            } else {
              items.unshift({
                id: 'cover-virtual',
                url: coverImage,
                productId: productId,
                uploadDate: new Date().toISOString(),
                tags: []
              } as GalleryItem);
            }
          }
          setGalleryImages(items);
        }
      } catch (error) {
        console.error("Failed to fetch gallery images:", error);
      }
    };

    if (isOpen) {
      fetchData();
      
      // Clear gallery images first to prevent stale data from showing
      setGalleryImages([]);
      
      if (initialData) {
        setFormData({
          sku: initialData.sku || "",
          jdSkuId: formatInitialJdSkuValue(initialData),
          meituanSkuId: formatInitialMeituanSkuValue(initialData),
          taobaoSkuId: formatInitialTaobaoSkuValue(initialData),
          doudianSkuId: formatInitialDoudianSkuValue(initialData),
          name: initialData.name,
          costPrice: String(initialData.costPrice ?? ""),
          stock: String(initialData.stock || ""),
          categoryId: initialData.categoryId || "",
          supplierId: initialData.supplierId || "",
          image: initialData.image || "",
          isDiscontinued: initialData.isDiscontinued ?? false,
          isPublic: initialData.isPublic ?? true,
          specs: initialData.specs as Record<string, string> || {},
          remark: initialData.remark || "",
          isShelfLife: initialData.isShelfLife ?? false,
          shelfLifeDays: initialData.shelfLifeDays !== null && initialData.shelfLifeDays !== undefined ? String(initialData.shelfLifeDays) : ""
        });
        const _parsed = parseShelfLife(initialData.shelfLifeDays !== null && initialData.shelfLifeDays !== undefined ? String(initialData.shelfLifeDays) : "");
        setShelfLifeVal(_parsed.value);
        setShelfLifeUnit(_parsed.unit);
        setIsBundle(Boolean((initialData as any)?.isBundle || (Array.isArray((initialData as any)?.bundleItems) && (initialData as any).bundleItems.length > 0)));
        setBundleItems(Array.isArray((initialData as any)?.bundleItems) ? (initialData as any).bundleItems : []);
        if (initialData.id && !hideGallerySection) {
          fetchGallery(initialData.id, initialData.image || "");
        }
      } else {
        setFormData({
          sku: "",
          jdSkuId: "",
          meituanSkuId: "",
          taobaoSkuId: "",
          doudianSkuId: "",
          name: "",
          costPrice: "",
          stock: "",
          categoryId: "",
          supplierId: "",
          image: "",
          isDiscontinued: false,
          isPublic: true,
          specs: {},
          remark: "",
          isShelfLife: false,
          shelfLifeDays: ""
        });
        setShelfLifeVal("");
        setShelfLifeUnit("天");
        setIsBundle(false);
        setBundleItems([]);
      }
    }
  }, [hideGallerySection, isOpen, initialData]);

  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(handle);
  }, []);

  const uploadMainImage = async (file: File) => {
    if (!mainImageUploadEndpoint) {
      return uploadGalleryMedia(file, "gallery");
    }

    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch(mainImageUploadEndpoint, {
      method: "POST",
      body: formData,
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || "上传失败");
    }

    return {
      url: data?.url || "",
      path: data?.path || data?.url || "",
      type: data?.type === "video" ? "video" : "image",
      thumbnailUrl: data?.url || "",
      thumbnailPath: data?.path || data?.url || "",
    };
  };


  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, isMain: boolean = false) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(`准备上传 0/${files.length}...`);
    
    try {
      // -- 并发控制逻辑 (Concurrency Control) --
      const CONCURRENCY_LIMIT = 3;
      const filesArray = Array.from(files);
      let completedCount = 0;
      let activePromises: Promise<void>[] = [];

      for (const file of filesArray) {
        const uploadTask = async () => {
          try {
            // 前端大小校验 (Frontend size validation - 50MB)
            const sizeValidation = validateUploadFileSize(file.size);
            if (!sizeValidation.ok) {
              showToast(`"${file.name.length > 16 ? file.name.slice(0, 16) + '…' : file.name}" 超过 50MB 限制`, "error");
              return;
            }

            // 使用基于切片与断点续传的流通道优化处理
            const data = await (isMain ? uploadMainImage(file) : uploadGalleryMedia(file, "gallery", (pct) => {
               setIsUploading(`文件 ${completedCount + 1}/${filesArray.length} : ${pct}%`);
            }));
            const { url, path, type, thumbnailUrl, thumbnailPath } = data;
            const skipped = "skipped" in data ? Boolean(data.skipped) : false;
            const normalizedUrl = isMain && mainImageUploadEndpoint ? url : (path || url);
            
            // 使用函数式状态更新，避免闭包中的陈旧依赖导致重复或遗漏
            let isDuplicate = false;
            setGalleryImages(prev => {
              const currentUrls = new Set([...prev.map(img => img.url), formData.image]);
              if (currentUrls.has(normalizedUrl)) {
                isDuplicate = true;
                return prev;
              }
              return prev;
            });

            if (isDuplicate) {
              showToast(`"${file.name.length > 16 ? file.name.slice(0, 16) + '…' : file.name}" 已在相册中`, "info");
              return;
            }

            if (skipped) {
              showToast(`"${file.name.length > 16 ? file.name.slice(0, 16) + '…' : file.name}" 已存在，已复用`, "success");
            }
            
            const isVideoType = type === 'video';
              
            if (isMain) {
              setFormData(prev => ({ ...prev, image: normalizedUrl }));
              // Synchronize with gallery list as well
              setGalleryImages(prev => {
                const existingIndex = prev.findIndex(item => item.id === 'cover-virtual' || item.url === normalizedUrl);
                const newItem: GalleryItem = {
                  id: 'cover-virtual',
                  url: normalizedUrl,
                  thumbnailUrl: thumbnailUrl || url,
                  productId: initialData?.id || "",
                  uploadDate: new Date().toISOString(),
                  tags: [],
                  type: isVideoType ? 'video' : 'image'
                };
                
                if (existingIndex !== -1) {
                  const next = [...prev];
                  next[existingIndex] = newItem;
                  return next;
                }
                return [newItem, ...prev];
              });
            } else {
              setFormData(prev => {
                if (!prev.image) {
                   return { ...prev, image: url };
                }
                return prev;
              });

              if (initialData?.id) {
                const gRes = await fetch("/api/gallery", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    url,
                    path,
                    thumbnailUrl,
                    thumbnailPath,
                    productId: initialData.id,
                    type: isVideoType ? 'video' : 'image'
                  })
                });
                if (gRes.ok) {
                  const newItem = await gRes.json();
                  setGalleryImages(prev => [...prev, newItem]);
                } else {
                   showToast("保存图片记录失败", "error");
                }
              } else {
                const tempImg: GalleryItem = {
                  id: `temp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                  url,
                  thumbnailUrl: thumbnailUrl || url,
                  productId: "", 
                  uploadDate: new Date().toISOString(),
                  tags: [],
                  type: isVideoType ? 'video' : 'image'
                };
                setGalleryImages(prev => [...prev, tempImg]);
              }
            }
          } catch (error) {
            console.error("Upload process error for file", file.name, error);
            showToast(error instanceof Error ? error.message : "上传处理失败", "error");
          } finally {
            completedCount++;
            setIsUploading(`已完成 ${completedCount}/${filesArray.length}`);
          }
        };

        const p = uploadTask();
        activePromises.push(p);

        p.then(() => {
          activePromises = activePromises.filter(curr => curr !== p);
        });

        if (activePromises.length >= CONCURRENCY_LIMIT) {
          await Promise.race(activePromises);
        }
      }

      await Promise.all(activePromises);
      // -- 并发控制结束 --

    } catch (error) {
      console.error("Upload failed:", error);
      showToast("上传过程中发生错误", "error");
    } finally {
      setIsUploading(false);
      // 重置 input 以允许再次选择相同文件
      if (e.target) e.target.value = "";
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    
    if (isUploading) return;
    
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    // Simulate the change event for handleFileUpload
    const mockEvent = {
        target: { files, value: "" }
    } as unknown as React.ChangeEvent<HTMLInputElement>;
    
    await handleFileUpload(mockEvent);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isUploading) setIsDraggingOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
  };

  const handleSingleCoverDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsSingleCoverDraggingOver(false);
    
    if (isUploading) return;
    
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    const mockEvent = {
      target: { files, value: "" }
    } as unknown as React.ChangeEvent<HTMLInputElement>;
    
    await handleFileUpload(mockEvent, true);
  };

  const handleSingleCoverDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isUploading) setIsSingleCoverDraggingOver(true);
  };

  const handleSingleCoverDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsSingleCoverDraggingOver(false);
  };

  const setAsMainImage = (url: string) => {
    setFormData(prev => ({ ...prev, image: url }));
    
    // 同时更新 galleryImages 顺序，将选中的移动到第一位 (Move chosen covered to index 0)
    setGalleryImages(prev => {
        const newList = [...prev];
        const index = newList.findIndex(img => img.url === url);
        if (index !== -1) {
            const [item] = newList.splice(index, 1);
            return [item, ...newList];
        }
        return newList;
    });
    
    showToast("已设为商品封面", "success");
  };

  const toggleSelectImage = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchDelete = async () => {
    if (selectedIds.size === 0) return;

    const idsToDelete = Array.from(selectedIds).filter(id => id !== 'cover-virtual');
    const deleteVirtualCover = selectedIds.has('cover-virtual');
    const count = selectedIds.size;

    setConfirmConfig({
      isOpen: true,
      message: `确定要移除选中的 ${count} 个项目吗？此操作不可撤销。`,
      variant: "danger",
      onConfirm: async () => {
        try {
          if (idsToDelete.length > 0) {
            const res = await fetch("/api/gallery/batch", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ids: idsToDelete })
            });

            if (res.ok) {
              setGalleryImages(prev => prev.filter(img => !selectedIds.has(img.id)));
              showToast(`成功删除 ${idsToDelete.length} 个项目`, "success");
            } else {
              showToast("批量删除失败", "error");
            }
          }

          if (deleteVirtualCover) {
            setFormData(prev => ({ ...prev, image: "" }));
            showToast("⚠️ 已移除封面引用，请记得【点击保存商品】以使更改生效", "warning");
          }
          
          // 检查正常删除项中是否包含当前封面关联的 ID (Check if regular deletes include current cover)
          const deletedUrls = new Set(galleryImages.filter(img => selectedIds.has(img.id)).map(img => img.url));
          if (deletedUrls.has(formData.image)) {
            setFormData(prev => ({ ...prev, image: "" }));
          }

          setSelectedIds(new Set());
          setIsBatchMode(false);
        } catch (error) {
          console.error("Batch delete failed:", error);
          showToast("删除过程中发生错误", "error");
        }
        setConfirmConfig(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const handleDeletePhoto = async (img: GalleryItem) => {
    const isCover = formData.image === img.url;
    const isVirtual = img.id === 'cover-virtual';

    setConfirmConfig({
      isOpen: true,
      message: isCover 
        ? "确定要移除这张封面图吗？移除后商品将没有主图展示。" 
        : "确定要从相册中移除这个实拍媒体吗？此操作不可撤销。",
      variant: "danger",
      onConfirm: async () => {
        // 如果是封面，先清除封面引用，防止删除后逻辑使其重新生成虚拟项
        if (isCover) {
          setFormData(prev => ({ ...prev, image: "" }));
        }

        // 如果只是虚拟封面项，直接从 UI 移除即可（上面已处理 formData）
        if (isVirtual) {
          setGalleryImages(prev => prev.filter(i => i.id !== img.id));
          showToast("⚠️ 封面引用已剥离，请记得【点击保存商品】生效", "warning");
          setConfirmConfig(prev => ({ ...prev, isOpen: false }));
          return;
        }

        if (img.id.startsWith("temp-")) {
          setGalleryImages(prev => prev.filter(i => i.id !== img.id));
          showToast("已移除", "success");
        } else {
          try {
            const res = await fetch(`/api/gallery/${img.id}`, { method: "DELETE" });
            if (res.ok) {
              setGalleryImages(prev => prev.filter(i => i.id !== img.id));
              showToast("已删除", "success");
            }
          } catch (error) {
            console.error("Delete photo failed:", error);
            showToast("删除失败", "error");
          }
        }
        setConfirmConfig(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const handleReorder = (currentList: GalleryItem[]) => {
    // DB 仅保存真实存在的画册项 (DB only saves real gallery items)
    const realItems = currentList.filter(img => img.id !== 'cover-virtual' && !img.id.startsWith('temp-'));
    
    // 异步排队更新 (Debounced API Call)
    if (reorderTimeoutRef.current) clearTimeout(reorderTimeoutRef.current);
    
    reorderTimeoutRef.current = setTimeout(async () => {
      try {
        const items = realItems.map((img, index) => ({
          id: img.id,
          sortOrder: index
        }));

        const res = await fetch("/api/gallery/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items })
        });
        
        if (!res.ok) {
          showToast("排序保存失败", "error");
        }
      } catch (error) {
        console.error("Failed to save gallery order", error);
      }
    }, 1000);
  };

  // 移动端：将指定图片左移或右移一格（跳过封面位置 index=0）
  const handleMoveImage = (imgId: string, direction: -1 | 1) => {
    setGalleryImages(prev => {
      const idx = prev.findIndex(i => i.id === imgId);
      const targetIdx = idx + direction;
      // 不能移出范围，也不能移到 index=0（封面位）
      if (idx === -1 || targetIdx < 1 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      [next[idx], next[targetIdx]] = [next[targetIdx], next[idx]];
      handleReorder(next);
      return next;
    });
  };

  const handleCreateCategory = async (data: Partial<Category>) => {
    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const newCat = await res.json();
        setCategories(prev => [...prev, newCat]);
        setFormData(prev => ({ ...prev, categoryId: newCat.id }));
        showToast("分类创建成功", "success");
      }
    } catch {
      showToast("分类创建失败", "error");
    }
  };

  const handleCreateSupplier = async (data: Omit<Supplier, "id"> & { id?: string }) => {
    try {
      const res = await fetch("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
      });
      if (res.ok) {
        const newSup = await res.json();
        setSuppliers(prev => [...prev, newSup]);
        setFormData(prev => ({ ...prev, supplierId: newSup.id }));
        showToast("供应商创建成功", "success");
      }
    } catch {
      showToast("供应商创建失败", "error");
    }
  };

  // 使用 galleryImages 作为唯一数据源 (Use galleryImages as single source of truth)
  const displayList = galleryImages || [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validation for mandatory fields
    if (!formData.name.trim()) {
        showToast("请输入商品名称", "error");
        return;
    }
    if (!formData.categoryId) {
        showToast("请选择商品分类", "error");
        return;
    }



    // Clean up empty specs before stringifying/submitting
    const cleanedSpecs: Record<string, string> = {};
    if (formData.specs) {
        Object.entries(formData.specs as Record<string, string>).forEach(([k, v]) => {
            if (k.trim() !== '') {
                cleanedSpecs[k.trim()] = String(v).trim();
            }
        });
    }

    const shelfLifeDaysVal = formData.isShelfLife 
      ? (formData.shelfLifeDays ? parseInt(String(formData.shelfLifeDays), 10) : null) 
      : null;

    await onSubmit({
      ...formData,
      jdSkuIds: jdSkuPreview,
      meituanSkuId: formData.meituanSkuId,
      meituanSkuIds: meituanSkuPreview,
      taobaoSkuId: formData.taobaoSkuId,
      doudianSkuId: formData.doudianSkuId,
      costPrice: Math.max(0, Number(String(formData.costPrice || "").replace(/[。．，]/g, ".")) || 0),
      stock: hideStockField ? 0 : Number(formData.stock),
      specs: Object.keys(cleanedSpecs).length > 0 ? cleanedSpecs : undefined,
      isShelfLife: formData.isShelfLife,
      shelfLifeDays: shelfLifeDaysVal,
      isBundle,
      bundleItems: isBundle ? bundleItems : [],
      id: initialData?.id
    }, galleryImages);
  };

  const handleRotateImage = async (img: GalleryItem) => {
    try {
      showToast("正在处理图片旋转...", "info");
      
      // 1. 加载并旋转
      const imageNode = new window.Image();
      imageNode.crossOrigin = "anonymous";
      imageNode.src = img.url;
      await new Promise((resolve, reject) => {
        imageNode.onload = resolve;
        imageNode.onerror = reject;
      });

      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context error");
      
      canvas.width = imageNode.height;
      canvas.height = imageNode.width;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((90 * Math.PI) / 180);
      ctx.drawImage(imageNode, -imageNode.width / 2, -imageNode.height / 2);

      const blob = await new Promise<Blob>((resolve) => {
        canvas.toBlob((b) => resolve(b!), "image/jpeg", 0.9);
      });

      // 2. 上传
      const rotatedFile = new File([blob], `rotated_${Date.now()}.jpg`, { type: "image/jpeg" });
      const uploadRes = await uploadGalleryMedia(rotatedFile, "gallery");

      // 3. 更新数据库 (如果是已保存的项)
      if (!img.id.startsWith("temp-") && img.id !== 'cover-virtual') {
        const res = await fetch(`/api/gallery/${img.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: uploadRes.url,
            path: uploadRes.path,
            thumbnailUrl: uploadRes.thumbnailUrl,
            thumbnailPath: uploadRes.thumbnailPath,
          }),
        });
        if (!res.ok) throw new Error("Failed to update database");
      }

      // 4. 更新本地状态 (Update local state)
      setGalleryImages(prev => prev.map(item => 
        item.id === img.id ? { ...item, url: uploadRes.url, thumbnailUrl: uploadRes.thumbnailUrl || uploadRes.url } : item
      ));

      // 如果当前是封面，同步更新表单封面数据
      if (formData.image === img.url) {
        setFormData(prev => ({ ...prev, image: uploadRes.url }));
      }

      showToast("旋转已应用并保存", "success");
    } catch (error) {
      console.error("Rotation failed:", error);
      showToast("图片旋转失败", "error");
    }
  };

  // --- Lightbox 增强功能 (Lightbox Enhancements) ---
  const resetTransform = () => setTransform({ scale: 1, x: 0, y: 0 });

  useEffect(() => {
    resetTransform();
  }, [selectedPreviewImage?.id]);

  useEffect(() => {
    if (selectedPreviewImage?.type === 'video' || (selectedPreviewImage?.url && /\.(mp4|webm|ogg|mov)$/i.test(selectedPreviewImage.url))) {
      const video = videoPreviewRef.current;
      if (video) {
        video.currentTime = 0;
        const playPromise = video.play();
        if (playPromise !== undefined) {
          playPromise.catch(() => {
            // Interrupted play is fine to ignore
          });
        }
      }
    }
  }, [selectedPreviewImage?.id, selectedPreviewImage?.url, selectedPreviewImage?.type]);

  const navigatePreview = (dir: number) => {
    if (!selectedPreviewImage) return;
    const currentIndex = displayList.findIndex(img => img.id === selectedPreviewImage.id);
    if (currentIndex === -1) return;
    
    const nextIndex = (currentIndex + dir + displayList.length) % displayList.length;
    setPreviewDirection(dir);
    setSelectedPreviewImage(displayList[nextIndex]);
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (selectedPreviewImage?.type === 'video') return;
    e.preventDefault();
    const delta = -e.deltaY;
    const scaleStep = 0.3;
    const newScale = Math.min(Math.max(transform.scale + (delta > 0 ? scaleStep : -scaleStep), 1), 5);

    if (newScale === transform.scale) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const mouseX = e.clientX - rect.left - centerX;
    const mouseY = e.clientY - rect.top - centerY;
    const scaleRatio = newScale / transform.scale;
    
    let newX = mouseX - (mouseX - transform.x) * scaleRatio;
    let newY = mouseY - (mouseY - transform.y) * scaleRatio;

    if (newScale === 1) { newX = 0; newY = 0; }

    setTransform({ scale: newScale, x: newX, y: newY });
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (transform.scale <= 1 || selectedPreviewImage?.type === 'video') return;
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - transform.x, y: e.clientY - transform.y });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    e.preventDefault();
    setTransform(prev => ({
        ...prev,
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
    }));
  };

  const handlePointerUp = () => setIsDragging(false);
  // --- END Lightbox 增强功能 ---

  const priceChartData = useMemo(() => {
    if (!initialData || inboundHistory.length === 0) return [];
    const data = inboundHistory
      .map(order => {
        const item = order.items.find((i: PurchaseOrderItem) => i.productId === initialData.id || i.shopProductId === initialData.id);
        if (!item) return null;
        return {
          dateText: new Date(order.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          timestamp: new Date(order.date).getTime(),
          price: item.costPrice
        };
      })
      .filter((d): d is NonNullable<typeof d> => d !== null)
      .sort((a, b) => a.timestamp - b.timestamp);
    return data;
  }, [inboundHistory, initialData]);

  useEffect(() => {
    if (!isOpen && !selectedPreviewImage && !isBatchTraceOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (editingItemId) return;
      if (confirmConfig.isOpen || isCategoryModalOpen || isSupplierModalOpen || Boolean(viewingPurchase)) return;
      if (selectedPreviewImage) {
        setSelectedPreviewImage(null);
        return;
      }
      if (isBatchTraceOpen) {
        setIsBatchTraceOpen(false);
        return;
      }
      if (isOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isOpen,
    selectedPreviewImage,
    isBatchTraceOpen,
    editingItemId,
    confirmConfig.isOpen,
    isCategoryModalOpen,
    isSupplierModalOpen,
    viewingPurchase,
    onClose,
  ]);

  if (!mounted) return null;

  // Helper for specs
  const handleAddSpec = () => {
    setFormData(prev => ({
      ...prev,
      specs: { ...(prev.specs || {}), "": "" }
    }));
  };

  const handleUpdateSpecKey = (oldKey: string, newKey: string, index: number) => {
    setFormData(prev => {
      const specs = { ...((prev.specs as Record<string, string>) || {}) };
      const entries = Object.entries(specs);
      if (oldKey === newKey) return prev;
      
      // Reconstruct to maintain order
      const newSpecs: Record<string, string> = {};
      entries.forEach(([k, v], i) => {
        if (i === index) {
          newSpecs[newKey] = v;
        } else {
          newSpecs[k] = v;
        }
      });
      return { ...prev, specs: newSpecs };
    });
  };

  const handleUpdateSpecValue = (key: string, newValue: string) => {
    setFormData(prev => ({
      ...prev,
      specs: { ...((prev.specs as Record<string, string>) || {}), [key]: newValue }
    }));
  };

  const handleRemoveSpec = (keyToRemove: string, index: number) => {
    setFormData(prev => {
      const specs = { ...((prev.specs as Record<string, string>) || {}) };
      const entries = Object.entries(specs);
      const newSpecs: Record<string, string> = {};
      entries.forEach(([k, v], i) => {
        if (i !== index) newSpecs[k] = v;
      });
      return { ...prev, specs: newSpecs };
    });
  };

  return createPortal(
    <>
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="fixed inset-0 z-70000 bg-black/55"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8 }}
            transition={{ duration: 0.16 }}
            className="fixed left-1/2 top-1/2 z-70001 w-[calc(100%-24px)] sm:w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 rounded-[28px] bg-white dark:bg-[#111622] border border-black/10 dark:border-white/12 shadow-2xl overflow-hidden flex flex-col max-h-safe-modal"
          >
            <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.07] px-5 sm:px-6 py-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                  <Package size={17} />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-black text-foreground truncate">{title || (initialData ? "编辑商品" : "新增商品")}</h2>
                  <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
                    {initialData ? (formData.sku ? `SKU: ${formData.sku}` : "维护商品档案、库存成本与实拍图库") : "录入商品档案、价格成本与实拍图库"}
                  </p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={onClose} 
                aria-label="关闭弹窗"
                className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 dark:border-white/12 text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10 hover:text-foreground transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1 overflow-hidden">
                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 sm:py-5 space-y-5 sm:space-y-6 custom-scrollbar">
                    {!hideSkuField && (
                      <div className="space-y-1.5 sm:space-y-2">
                          <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                              <FileText size={16} className="text-sky-600 dark:text-sky-400" /> 商品编号 (SKU)
                          </label>
                          <input 
                              type="text" 
                              value={formData.sku}
                              onChange={(e) => setFormData({...formData, sku: e.target.value})}
                              className="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all font-mono dark:hover:bg-white/10"
                              placeholder="例如：SKU-001"
                          />
                      </div>
                    )}

                    {showPlatformIdSection && (
                      <div className="overflow-hidden rounded-[19px] border border-border bg-white/60 dark:bg-white/5 dark:border-white/10">
                        <button
                          type="button"
                          onClick={() => setIsPlatformIdsOpen((value) => !value)}
                          className={cn(
                            "flex h-[38px] w-full items-center justify-between gap-3 px-3.5 sm:px-4 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary/20",
                            isPlatformIdsOpen ? "rounded-t-[19px]" : "rounded-[19px]"
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2 text-xs sm:text-sm font-medium text-muted-foreground">
                            <Tag size={15} className="shrink-0 text-amber-500" />
                            <span className="truncate">平台商品 ID</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                            <span className="font-mono">{platformIdCount} 条</span>
                            <ChevronDown size={15} className={cn("transition-transform", isPlatformIdsOpen && "rotate-180")} />
                          </span>
                        </button>

                        <AnimatePresence initial={false}>
                          {isPlatformIdsOpen && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.18, ease: "easeOut" }}
                              className="overflow-hidden"
                            >
                              <div className="space-y-4 border-t border-border px-4 py-4 dark:border-white/10">
                                {showJdSkuField && (
                                  <div className="space-y-1.5 sm:space-y-2">
                                      <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                          <FileText size={16} className="text-rose-500" /> JD SKU ID
                                      </label>
                                      <input
                                          type="text"
                                          value={formData.jdSkuId}
                                          onChange={(e) => setFormData({ ...formData, jdSkuId: e.target.value })}
                                          onBlur={(e) => setFormData({ ...formData, jdSkuId: normalizePlatformIdInput(e.target.value) })}
                                          onPaste={(e) => {
                                            const text = e.clipboardData.getData("text");
                                            if (/[\r\n\t;；、，\s]/.test(text)) {
                                              e.preventDefault();
                                              setFormData({ ...formData, jdSkuId: normalizePlatformIdInput(text) });
                                            }
                                          }}
                                          className="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all font-mono dark:hover:bg-white/10"
                                          placeholder="用逗号分隔多个 JD SKU，例如：123456,234567,345678"
                                      />
                                      <div className="flex items-start justify-between gap-3 text-[11px] text-muted-foreground">
                                        <span>支持逗号、空格、换行、分号或顿号分隔多个 JD SKU，保存时会自动去重。</span>
                                        <span className="shrink-0 font-mono">{jdSkuPreview.length} 条</span>
                                      </div>
                                  </div>
                                )}

                                {showMeituanSkuField && (
                                  <div className="space-y-1.5 sm:space-y-2">
                                      <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                          <Tag size={16} className="text-amber-500" /> 美团商品 ID (Meituan SKU ID)
                                      </label>
                                      <input
                                          type="text"
                                          value={formData.meituanSkuId}
                                          onChange={(e) => setFormData({ ...formData, meituanSkuId: e.target.value })}
                                          onBlur={(e) => setFormData({ ...formData, meituanSkuId: normalizePlatformIdInput(e.target.value) })}
                                          onPaste={(e) => {
                                            const text = e.clipboardData.getData("text");
                                            if (/[\r\n\t;；、，\s]/.test(text)) {
                                              e.preventDefault();
                                              setFormData({ ...formData, meituanSkuId: normalizePlatformIdInput(text) });
                                            }
                                          }}
                                          className="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all font-mono dark:hover:bg-white/10"
                                          placeholder="用逗号分隔多个美团商品 ID，例如：100234,100235"
                                      />
                                      <div className="flex items-start justify-between gap-3 text-[11px] text-muted-foreground">
                                        <span>支持逗号、空格、换行、分号或顿号分隔多个美团 ID，保存时将与美团配对池联动更新。</span>
                                        <span className="shrink-0 font-mono text-amber-500 font-bold">{meituanSkuPreview.length} 条</span>
                                      </div>
                                  </div>
                                )}

                                {showMeituanSkuField && (
                                  <div className="space-y-1.5 sm:space-y-2">
                                      <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                          <Tag size={16} className="text-orange-500" /> 淘宝商品 ID (Taobao SKU ID)
                                      </label>
                                      <input
                                          type="text"
                                          value={formData.taobaoSkuId}
                                          onChange={(e) => setFormData({ ...formData, taobaoSkuId: e.target.value.trim() })}
                                          className="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all font-mono dark:hover:bg-white/10"
                                          placeholder="淘宝 sku_id，例如：17709501602235146"
                                      />
                                      <div className="flex items-start justify-between gap-3 text-[11px] text-muted-foreground">
                                        <span>淘宝订单将优先使用该 SKU ID 匹配，自动匹配成功后会回填。</span>
                                        <span className="shrink-0 font-mono text-orange-500 font-bold">{formData.taobaoSkuId ? 1 : 0} 条</span>
                                      </div>
                                  </div>
                                )}

                                {showMeituanSkuField && (
                                  <div className="space-y-1.5 sm:space-y-2">
                                      <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                          <Tag size={16} className="text-sky-500" /> 抖店 SKU ID (Doudian SKU ID)
                                      </label>
                                      <input
                                          type="text"
                                          value={formData.doudianSkuId}
                                          onChange={(e) => setFormData({ ...formData, doudianSkuId: e.target.value.trim() })}
                                          className="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all font-mono dark:hover:bg-white/10"
                                          placeholder="抖店 sku_id，例如：3706599584670722"
                                      />
                                      <div className="flex items-start justify-between gap-3 text-[11px] text-muted-foreground">
                                        <span>抖店订单将优先使用该 SKU ID 匹配，自动匹配成功后会回填。</span>
                                        <span className="shrink-0 font-mono text-sky-500 font-bold">{formData.doudianSkuId ? 1 : 0} 条</span>
                                      </div>
                                  </div>
                                )}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    {/* Name */}
                    <div className="space-y-1.5 sm:space-y-2">
                        <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                            <Package size={16} className="text-blue-500" /> 商品名称 <span className="text-red-500">*</span>
                        </label>
                        <input 
                            required
                            type="text" 
                            value={formData.name}
                            onChange={(e) => setFormData({...formData, name: e.target.value})}
                            className="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all dark:hover:bg-white/10"
                            placeholder="例如：高级皮质手袋"
                        />
                    </div>

                    <div className={cn("grid gap-3 sm:gap-4", hideSupplierField ? "grid-cols-1" : "grid-cols-2")}>
                        {/* Category */}
                        <div className="space-y-1.5 sm:space-y-2 min-w-0">
                            <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-1.5 sm:gap-2 truncate">
                                <Tag size={16} className="text-emerald-500 shrink-0" /> 分类 <span className="text-red-500">*</span>
                            </label>
                            <CustomSelect 
                                value={formData.categoryId}
                                onChange={(value) => setFormData({...formData, categoryId: value})}
                                options={categories.map(c => ({ value: c.id, label: c.name }))}
                                placeholder="选择分类"
                                searchable={true}
                                searchPlaceholder="搜索分类"
                                matchTriggerWidth={true}
                                className="h-[38px]"
                                triggerClassName="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all dark:hover:bg-white/10"
                                onAddNew={() => setIsCategoryModalOpen(true)}
                                addNewLabel="新增分类"
                            />
                        </div>

                        {!hideSupplierField && (
                          <div className="space-y-1.5 sm:space-y-2 min-w-0">
                              <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-1.5 sm:gap-2 truncate">
                                  <Truck size={16} className="text-amber-500 shrink-0" /> 供应商
                              </label>
                              <CustomSelect 
                                  value={formData.supplierId || ""}
                                  onChange={(value) => setFormData({...formData, supplierId: value})}
                                  options={suppliers.map(s => ({ value: s.id, label: s.name }))}
                                  placeholder="选择供应商"
                                  searchable={true}
                                  searchPlaceholder="搜索供应商"
                                  matchTriggerWidth={true}
                                  className="h-[38px]"
                                  triggerClassName="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all dark:hover:bg-white/10"
                                  onAddNew={() => setIsSupplierModalOpen(true)}
                                  addNewLabel="新增供应商"
                              />
                          </div>
                        )}
                    </div>

                    {user?.role === "SUPER_ADMIN" && (!hideProductionControl || !hideVisibilityControl) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            {/* Production Condition Box */}
                            {!hideProductionControl && (
                              <div className="space-y-1.5 sm:space-y-2">
                                  <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                      <Activity size={16} className="text-teal-600 dark:text-teal-400" /> 生产状态
                                  </label>
                                  <div className={cn(
                                      "w-full h-[38px] rounded-full border px-3.5 sm:px-4 flex items-center justify-between transition-all duration-300",
                                      formData.isDiscontinued 
                                          ? "bg-red-500/5 border-red-500/20" 
                                          : "bg-emerald-500/5 border-emerald-500/20"
                                  )}>
                                      <span className={cn(
                                          "text-xs sm:text-sm tracking-wider font-medium",
                                          formData.isDiscontinued ? "text-red-500" : "text-emerald-500"
                                      )}>
                                          {formData.isDiscontinued ? "已停止生产" : "正常供应"}
                                      </span>
                                      <Switch 
                                          checked={!formData.isDiscontinued} 
                                          onChange={(val) => setFormData(prev => ({ ...prev, isDiscontinued: !val }))} 
                                      />
                                  </div>
                              </div>
                            )}

                            {!hideVisibilityControl && (
                              <div className="space-y-1.5 sm:space-y-2">
                                  <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                      <Eye size={16} className="text-sky-500" /> 展示权限
                                  </label>
                                  <div className={cn(
                                      "w-full h-[38px] rounded-full border px-3.5 sm:px-4 flex items-center justify-between transition-all duration-300",
                                      formData.isPublic 
                                          ? "bg-emerald-500/5 border-emerald-500/20" 
                                          : "bg-amber-500/5 border-amber-500/10"
                                  )}>
                                      <span className={cn(
                                          "text-xs sm:text-sm tracking-wider font-medium",
                                          formData.isPublic ? "text-emerald-500" : "text-amber-600"
                                      )}>
                                          {formData.isPublic ? "公开可见" : "仅自己可见"}
                                      </span>
                                      <Switch 
                                          checked={formData.isPublic} 
                                          onChange={(val) => setFormData(prev => ({ ...prev, isPublic: val }))} 
                                      />
                                  </div>
                              </div>
                            )}
                        </div>
                    )}

                    {/* Shelf Life / 保质期管理 - 始终单行双列显示 */}
                    <div className="grid grid-cols-2 gap-3 sm:gap-4">
                        {/* 是否为保质期商品 */}
                        <div className="space-y-1.5 sm:space-y-2">
                            <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                <Activity size={16} className="text-emerald-500" />
                                是否为保质期商品
                            </label>
                            <div className={cn(
                                "w-full h-[38px] rounded-full border px-3.5 sm:px-4 flex items-center justify-between transition-all duration-300",
                                formData.isShelfLife
                                    ? "bg-emerald-500/5 border-emerald-500/25 dark:border-emerald-500/20"
                                    : "bg-white/5 dark:bg-white/5 border-border dark:border-white/10"
                            )}>
                                <span className={cn(
                                    "text-xs sm:text-sm font-semibold whitespace-nowrap",
                                    formData.isShelfLife ? "text-emerald-400" : "text-muted-foreground"
                                )}>
                                    {formData.isShelfLife ? "是" : "否"}
                                </span>
                                <div className="shrink-0 ml-2">
                                    <Switch
                                        checked={formData.isShelfLife}
                                        onChange={(checked) => {
                                            setFormData(prev => ({ ...prev, isShelfLife: checked }));
                                            if (checked && !shelfLifeVal) handleShelfLifeChange("6", "月");
                                            if (!checked) setFormData(prev => ({ ...prev, shelfLifeDays: "" }));
                                        }}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* 保质期时长 - 始终显示，开关关闭时置灰 */}
                        <div className={cn("space-y-1.5 sm:space-y-2 transition-opacity duration-300", !formData.isShelfLife && "opacity-40 pointer-events-none")}>
                            <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                <FileText size={16} className="text-emerald-500" />
                                <span>保质期时长 <span className="text-red-500">*</span></span>
                            </label>
                            <div className="flex items-center w-full h-[38px] rounded-full border border-border dark:border-white/10 bg-white/5 dark:bg-white/5 px-3.5 sm:px-4 focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500/30 transition-all">
                                <input
                                    type="number"
                                    min="1"
                                    value={shelfLifeVal}
                                    onChange={(e) => handleShelfLifeChange(e.target.value, shelfLifeUnit)}
                                    disabled={!formData.isShelfLife}
                                    className="flex-1 bg-transparent border-none outline-none text-foreground text-xs sm:text-sm font-medium no-spinner min-w-0"
                                    placeholder="6"
                                />
                                <div className="h-3.5 w-px bg-border dark:bg-white/10 mx-2 sm:mx-3 shrink-0" />
                                <CustomSelect
                                    value={shelfLifeUnit}
                                    onChange={(val) => handleShelfLifeChange(shelfLifeVal, val as "天" | "月" | "年")}
                                    options={[
                                        { value: "天", label: "天" },
                                        { value: "月", label: "月" },
                                        { value: "年", label: "年" }
                                    ]}
                                    placeholder="单位"
                                    className="w-[72px] shrink-0 h-full"
                                    triggerClassName="!bg-transparent !border-0 hover:!bg-transparent dark:hover:!bg-transparent focus:!ring-0 px-1 sm:px-2 text-xs sm:text-sm font-medium text-foreground h-full flex items-center justify-between cursor-pointer rounded-r-full !shadow-none"
                                />
                            </div>
                        </div>
                    </div>


                    {/* 组合商品 / 配货清单（BOM）设置 */}
                    <div className="rounded-2xl border border-border bg-white dark:border-white/10 dark:bg-white/5 p-4 space-y-4 shadow-sm">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500 dark:bg-emerald-500/20">
                            <Boxes size={18} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-foreground leading-none">
                              组合商品 / 配件清单
                            </div>
                            <p className="mt-1.5 text-xs text-muted-foreground">
                              附带礼盒配件时开启，自动拆单扣库存
                            </p>
                          </div>
                        </div>
                        <div className="shrink-0">
                          <Switch
                            checked={isBundle}
                            onChange={(val) => {
                              setIsBundle(val);
                              if (val && bundleCandidates.length === 0) {
                                searchBundleCandidates("");
                              }
                            }}
                          />
                        </div>
                      </div>

                      {isBundle && (
                        <div className="space-y-3 pt-2 border-t border-border dark:border-white/10">
                          {/* 子物料清单列表 */}
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs text-muted-foreground font-medium px-1">
                              <span>已配置配件 ({bundleItems.length})</span>
                              <span>每套配比</span>
                            </div>

                            {bundleItems.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-border dark:border-white/10 py-6 text-center text-xs text-muted-foreground">
                                暂无子配件，请点击下方按钮添加（如：打火机裸机、礼盒、礼袋、配件包）
                              </div>
                            ) : (
                              <div className="space-y-2">
                                {bundleItems.map((item, index) => (
                                  <div
                                    key={item.id + "-" + index}
                                    className="flex items-center justify-between gap-2.5 rounded-xl border border-border/70 dark:border-white/10 bg-muted/20 hover:bg-muted/30 transition-all p-2 sm:p-2.5"
                                  >
                                    {/* 商品基础信息（图片 + 名称 + SKU） */}
                                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                      {item.image ? (
                                        <img
                                          src={item.image}
                                          alt={item.name}
                                          className="h-9 w-9 shrink-0 rounded-lg object-cover border border-border/60 shadow-2xs"
                                        />
                                      ) : (
                                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                                          <Package size={16} />
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <div className="text-xs font-semibold text-foreground truncate" title={item.name}>
                                          {item.name}
                                        </div>
                                        <div className="text-[10px] font-mono text-muted-foreground truncate mt-0.5">
                                          SKU: {item.sku || "无编码"}
                                        </div>
                                      </div>
                                    </div>

                                    {/* 右侧超紧凑步进器 + 删除 */}
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <div className="inline-flex items-center rounded-lg border border-border/80 bg-white dark:border-white/10 dark:bg-white/10 p-0.5 shadow-2xs">
                                        <button
                                          type="button"
                                          onClick={() => handleUpdateBundleItemQty(index, Math.max(1, (item.quantity || 1) - 1))}
                                          className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10 hover:text-foreground active:scale-90 transition-all cursor-pointer"
                                          title="减少"
                                        >
                                          <Minus size={12} />
                                        </button>
                                        <input
                                          type="number"
                                          min="1"
                                          value={item.quantity || 1}
                                          onChange={(e) => handleUpdateBundleItemQty(index, parseInt(e.target.value, 10) || 1)}
                                          className="h-6 w-8 text-center text-xs font-bold text-foreground outline-none bg-transparent"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => handleUpdateBundleItemQty(index, (item.quantity || 1) + 1)}
                                          className="flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-black/5 dark:hover:bg-white/10 hover:text-foreground active:scale-90 transition-all cursor-pointer"
                                          title="增加"
                                        >
                                          <Plus size={12} />
                                        </button>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveBundleItem(index)}
                                        className="p-1.5 text-muted-foreground hover:text-rose-500 rounded-lg transition-colors hover:bg-rose-500/10 active:scale-90 cursor-pointer"
                                        title="移除此配件"
                                      >
                                        <Trash2 size={15} />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* 添加子配件按钮与搜索浮窗 */}
                          {!isBundlePickerOpen ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsBundlePickerOpen(true);
                                searchBundleCandidates(bundleSearchText, true);
                              }}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border dark:border-white/10 bg-white/5 hover:bg-white/10 py-2.5 text-xs font-medium text-foreground/80 hover:text-foreground transition-all cursor-pointer"
                            >
                              <Plus size={15} /> 添加子配件 / 礼盒 / 物料
                            </button>
                          ) : (
                            <div className="rounded-xl border border-border dark:border-white/10 bg-black/10 dark:bg-black/20 p-3 space-y-3">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
                                  <Search size={14} /> 搜索并添加子配件
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setIsBundlePickerOpen(false)}
                                  className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                                >
                                  收起
                                </button>
                              </div>

                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  value={bundleSearchText}
                                  onChange={(e) => {
                                    setBundleSearchText(e.target.value);
                                    searchBundleCandidates(e.target.value);
                                  }}
                                  placeholder="输入商品名或 SKU 搜索（如：礼盒、礼袋、火石）"
                                  className="h-8 flex-1 rounded-lg border border-border bg-white px-3 text-xs outline-none dark:border-white/10 dark:bg-white/10 focus:ring-1 focus:ring-primary/20"
                                />
                              </div>

                              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
                                {isLoadingBundleCandidates ? (
                                  <div className="py-4 text-center text-xs text-muted-foreground">搜索中...</div>
                                ) : bundleCandidates.length === 0 ? (
                                  <div className="py-4 text-center text-xs text-muted-foreground">未找到相关商品</div>
                                ) : (
                                  bundleCandidates.map((candidate) => {
                                    const isAdded = bundleItems.some(
                                      (it) =>
                                        it.id === candidate.id ||
                                        (it.shopProductId && it.shopProductId === candidate.id) ||
                                        (candidate.shopProductId && it.shopProductId === candidate.shopProductId) ||
                                        (candidate.productId && it.productId === candidate.productId)
                                    );
                                    return (
                                      <div
                                        key={candidate.id}
                                        className="flex items-center justify-between gap-2.5 rounded-lg bg-white/70 dark:bg-white/5 p-2 text-xs border border-border/50 hover:border-emerald-500/30 transition-all"
                                      >
                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                          {candidate.image ? (
                                            <img
                                              src={candidate.image}
                                              alt={candidate.name}
                                              className="h-8 w-8 shrink-0 rounded-md object-cover border border-border/50"
                                            />
                                          ) : (
                                            <div className="h-8 w-8 shrink-0 rounded-md bg-muted flex items-center justify-center text-muted-foreground">
                                              <Package size={14} />
                                            </div>
                                          )}
                                          <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                              <span className="font-medium text-foreground truncate">{candidate.name || candidate.productName}</span>
                                              {candidate.sourceType === "product" && Boolean((initialData as any)?.shopId) && (
                                                <span className="shrink-0 px-1 py-0.2 text-[9px] rounded bg-blue-500/10 text-blue-500 font-normal">主库</span>
                                              )}
                                            </div>
                                            <div className="font-mono text-[10px] text-muted-foreground mt-0.5">
                                              {candidate.sku ? `SKU: ${candidate.sku}` : "无SKU"} · 库存: {candidate.stock ?? 0}
                                            </div>
                                          </div>
                                        </div>

                                        <button
                                          type="button"
                                          disabled={isAdded}
                                          onClick={() => handleAddBundleItem(candidate)}
                                          className={cn(
                                            "shrink-0 rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer",
                                            isAdded
                                              ? "bg-muted text-muted-foreground cursor-not-allowed"
                                              : "bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500 hover:text-white border border-emerald-500/30 shadow-sm"
                                          )}
                                        >
                                          {isAdded ? "已添加" : "+ 添加"}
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

                    {/* Inbound History */}
                    {initialData && !disableHistorySection && (
                        <div className="p-4 rounded-2xl bg-muted/20 border border-white/5 space-y-3">
                            <div className="flex items-center justify-between">
                                <h4 className="text-[10px] uppercase tracking-widest font-bold text-muted-foreground">关联入库记录</h4>
                                <div className="h-4 w-px bg-white/10" />
                                <span className="text-[10px] text-primary font-medium">全部历史</span>
                            </div>
                            
                            {/* 进价走势图 */}
                            {priceChartData.length > 1 && (
                                <div className="h-32 w-full mt-2 mb-4 border-b border-white/5 pb-4">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart data={priceChartData}>
                                            <XAxis dataKey="dateText" tick={{ fontSize: 9, fill: '#888888' }} axisLine={false} tickLine={false} tickMargin={8} />
                                            <YAxis domain={['auto', 'auto']} hide />
                                            <Tooltip 
                                                contentStyle={{ borderRadius: '12px', border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.8)', boxShadow: '0 4px 12px rgba(0,0,0,0.5)', fontSize: '12px', color: '#fff' }}
                                                itemStyle={{ color: '#f97316' }}
                                                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                                                formatter={(value: any) => [`￥${value}`, '成本进价']}
                                                labelStyle={{ color: '#aaa', marginBottom: '4px' }}
                                            />
                                            <Line type="monotone" dataKey="price" stroke="#f97316" strokeWidth={2} dot={{ r: 3, fill: '#f97316', strokeWidth: 0 }} activeDot={{ r: 5, stroke: 'rgba(249,115,22,0.3)', strokeWidth: 4 }} />
                                        </LineChart>
                                    </ResponsiveContainer>
                                </div>
                            )}

                            <div className="space-y-2 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                                {isLoadingBatches ? (
                                    <div className="py-4 text-center text-[10px] text-muted-foreground">加载记录中...</div>
                                ) : inboundHistory.length > 0 ? (
                                    inboundHistory.map((order) => {
                                        // Find the specific item to get quantity/price for this product
                                        const item = order.items.find((i: PurchaseOrderItem) => i.shopProductId === initialData.id)
                                            ?? order.items.find((i: PurchaseOrderItem) => !i.shopProductId && (
                                                i.productId === initialData.id ||
                                                (Boolean(initialData.productId) && (i.productId === initialData.productId || i.productId === initialData.sourceProductId))
                                            ));
                                        if (!item) return null;

                                        const itemId = item.id || "";
                                        const existingDate = item.batches && item.batches.length > 0 && item.batches[0].productionDate
                                            ? new Date(item.batches[0].productionDate).toISOString().split('T')[0]
                                            : "";
                                        const dateVal = itemId ? (selectedDates[itemId] !== undefined ? selectedDates[itemId] : existingDate) : existingDate;

                                        const originalQty = Number(item.quantity || 0);
                                        const remainingQty = Number(item.remainingQuantity ?? originalQty);
                                        const hasOutbound = remainingQty < originalQty;

                                        const itemQty = Math.max(0, originalQty);
                                        const recordedCost = readRecordedCost(item.costPrice);
                                        const baseUnitCost = recordedCost ?? 0;
                                        const totalAdditionalFees = Number(order.shippingFees || 0) + Number(order.extraFees || 0);
                                        let allocatedUnitCost = baseUnitCost;
                                        if (totalAdditionalFees > 0 && Array.isArray(order.items)) {
                                            const totalItemValue = order.items.reduce((sum, it) => sum + (Number(it.costPrice || 0) * Number(it.quantity || 0)), 0);
                                            const totalQuantity = order.items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
                                            if (totalItemValue > 0 && itemQty > 0) {
                                                const itemValue = baseUnitCost * itemQty;
                                                const allocatedFee = totalAdditionalFees * (itemValue / totalItemValue);
                                                allocatedUnitCost = baseUnitCost + (allocatedFee / itemQty);
                                            } else if (totalQuantity > 0) {
                                                allocatedUnitCost = baseUnitCost + (totalAdditionalFees / totalQuantity);
                                            }
                                        }
                                        const shippingCostDiff = allocatedUnitCost - baseUnitCost;
                                        const hasShippingDiff = recordedCost !== null && shippingCostDiff >= 0.001;
                                        const itemSubtotal = (baseUnitCost * originalQty).toFixed(2).replace(/\.00$/, '');
                                        const orderTotalNum = Number(order.totalAmount || 0);
                                        const hasOrderTotalDiff = order.totalAmount !== undefined && order.totalAmount !== null && Math.abs(orderTotalNum - (baseUnitCost * originalQty)) > 0.01;

                                        return (
                                            <div key={order.id} className="flex flex-col gap-2.5 p-3 rounded-xl bg-white dark:bg-white/5 border border-border/40 dark:border-white/5 hover:border-primary/20 transition-colors shadow-xs">
                                                {/* 顶部状态与批次快捷操作行 */}
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="text-[11px] font-mono text-muted-foreground shrink-0">{new Date(order.date).toLocaleDateString()}</span>
                                                        <span className={cn(
                                                            "text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0",
                                                            order.status === "Received" ? "bg-green-500/10 text-green-500 dark:bg-green-500/20" : 
                                                            (order.status === "Ordered" || order.status === "Confirmed" || order.status === "Shipped") ? "bg-blue-500/10 text-blue-500 dark:bg-blue-500/20" :
                                                            "bg-gray-500/10 text-gray-500 dark:bg-gray-500/20"
                                                        )}>
                                                            {order.status === "Received" ? "已入库" : "待入库"}
                                                        </span>
                                                    </div>

                                                    <div className="flex items-center gap-1.5 shrink-0">
                                                        {order.status === "Received" && itemId ? (
                                                            <button
                                                                type="button"
                                                                onClick={() => void openBatchTrace(itemId)}
                                                                className="inline-flex items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-500/20 transition-colors cursor-pointer"
                                                                title="查看这批入库货的出库流向"
                                                            >
                                                                出库
                                                                <ArrowUpRight size={11} />
                                                            </button>
                                                        ) : null}
                                                        {itemId ? (
                                                            <button
                                                                type="button"
                                                                disabled={isDeletingBatchId === itemId}
                                                                onClick={() => {
                                                                    setConfirmConfig({
                                                                        isOpen: true,
                                                                        title: "确认删除入库批次",
                                                                        confirmLabel: isDeletingBatchId === itemId ? "删除中..." : "确认删除",
                                                                        variant: "danger",
                                                                        message: hasOutbound
                                                                            ? `该批次入库 ${originalQty} 件，当前剩余 ${remainingQty} 件。若相关出库单已全部退回对冲，将安全删除该批次并扣减剩余 ${remainingQty} 件实际库存；若仍有未退回的出库流向，系统将自动阻止。确认删除吗？`
                                                                            : `确定要删除该入库批次（入库 ${originalQty} 件，进价 ¥${item.costPrice}）吗？删除后将同步扣减商品总物理库存。`,
                                                                        onConfirm: () => void handleDeleteBatch(itemId, remainingQty),
                                                                    });
                                                                }}
                                                                className="inline-flex items-center justify-center p-1 rounded-full text-muted-foreground/80 hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                                                                title="删除此入库批次"
                                                            >
                                                                <Trash2 size={13} />
                                                            </button>
                                                        ) : null}
                                                    </div>
                                                </div>

                                                {/* 单号与数量行 */}
                                                <div className="flex items-center justify-between gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setViewingPurchase(order)}
                                                        className="group inline-flex min-w-0 max-w-[65%] items-center gap-1 text-left text-xs font-medium text-foreground transition-colors hover:text-primary"
                                                        title="查看采购单"
                                                    >
                                                        <span className="truncate font-mono">单号: {order.id}</span>
                                                        <Eye size={12} className="shrink-0 text-muted-foreground/70 transition-colors group-hover:text-primary" />
                                                    </button>
                                                    <div className="text-xs font-semibold text-foreground shrink-0">
                                                        x{item.quantity}
                                                        {item.remainingQuantity !== undefined && item.remainingQuantity !== null && order.status === 'Received' && (
                                                            <span className="text-[11px] font-normal text-muted-foreground ml-1.5">
                                                                (余: <span className={cn("font-medium", item.remainingQuantity > 0 ? "text-primary" : "text-muted-foreground")}>{item.remainingQuantity}</span>)
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* 价格通栏容器：胶囊药丸槽 */}
                                                <div className="w-full rounded-full bg-muted/40 dark:bg-white/[0.03] px-3 py-1.5 text-[11px] text-muted-foreground border border-border/20">
                                                    {order.status === "Received" && editingItemId === itemId ? (
                                                        <div className="flex flex-wrap items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                                                            <div className="flex items-center gap-1.5">
                                                                <span className="text-xs font-medium text-foreground">进价: ￥</span>
                                                                <input 
                                                                    type="text"
                                                                    inputMode="decimal"
                                                                    value={editingCostValue}
                                                                    onChange={(e) => {
                                                                        const sanitized = e.target.value.replace(/[。．，]/g, ".");
                                                                        if (/^\d*\.?\d*$/.test(sanitized)) {
                                                                            setEditingCostValue(sanitized);
                                                                        }
                                                                    }}
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === 'Enter') {
                                                                            e.preventDefault();
                                                                            e.stopPropagation();
                                                                            handleSaveCost(itemId, order.id);
                                                                        } else if (e.key === 'Escape') {
                                                                            e.preventDefault();
                                                                            e.stopPropagation();
                                                                            setEditingItemId(null);
                                                                            setEditingCostValue("");
                                                                        }
                                                                    }}
                                                                    className="w-20 h-6 px-2.5 text-xs rounded-full border border-border dark:border-white/10 bg-background dark:bg-white/5 text-foreground focus:outline-none focus:ring-1 focus:ring-primary/30 focus:border-primary font-mono"
                                                                    placeholder="0.00"
                                                                    disabled={isSavingCost}
                                                                    autoFocus
                                                                />
                                                            </div>
                                                            <div className="flex items-center gap-1.5 ml-auto">
                                                                <button 
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.preventDefault();
                                                                        e.stopPropagation();
                                                                        handleSaveCost(itemId, order.id);
                                                                    }}
                                                                    disabled={isSavingCost}
                                                                    className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-white bg-green-600 hover:bg-green-700 rounded-full transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                                                                >
                                                                    <Check size={12} />
                                                                    保存
                                                                </button>
                                                                <button 
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.preventDefault();
                                                                        e.stopPropagation();
                                                                        setEditingItemId(null);
                                                                        setEditingCostValue("");
                                                                    }}
                                                                    disabled={isSavingCost}
                                                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted rounded-full transition-colors disabled:opacity-50 cursor-pointer"
                                                                >
                                                                    <X size={12} />
                                                                    取消
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                                            {/* 左侧进价与实摊 */}
                                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                                {order.status === "Received" && recordedCost === null ? (
                                                                    <>
                                                                        <span className="text-[10px] text-amber-600 dark:text-amber-400 font-medium bg-amber-500/10 px-2 py-0.5 rounded-full">无进价</span>
                                                                        <button 
                                                                            type="button"
                                                                            onClick={(e) => {
                                                                                e.preventDefault();
                                                                                e.stopPropagation();
                                                                                setEditingItemId(itemId);
                                                                                setEditingCostValue("");
                                                                            }}
                                                                            className="text-[10px] text-primary bg-primary/10 hover:bg-primary/20 px-2 py-0.5 rounded-full font-medium inline-flex items-center gap-0.5 cursor-pointer ml-1 transition-colors"
                                                                        >
                                                                            补录
                                                                        </button>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <span className="text-foreground font-medium">进价: ￥{recordedCost ?? "—"}</span>
                                                                        {order.status === "Received" && (
                                                                            <button 
                                                                                type="button"
                                                                                onClick={(e) => {
                                                                                    e.preventDefault();
                                                                                    e.stopPropagation();
                                                                                    setEditingItemId(itemId);
                                                                                    setEditingCostValue(String(recordedCost ?? ""));
                                                                                }}
                                                                                className="text-muted-foreground hover:text-primary transition-colors inline-flex items-center cursor-pointer p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
                                                                                title="修改进价"
                                                                            >
                                                                                <Pencil size={11} />
                                                                            </button>
                                                                        )}
                                                                        {hasShippingDiff && (
                                                                            <span className="text-amber-600 dark:text-amber-400 font-medium text-[10px]" title={`包含整单运费/附加费平摊(+￥${shippingCostDiff.toFixed(2)}/件)`}>
                                                                                (实摊: ￥{allocatedUnitCost.toFixed(2).replace(/\.00$/, '')})
                                                                            </span>
                                                                        )}
                                                                    </>
                                                                )}
                                                            </div>

                                                            {/* 右侧小计与整单实付 */}
                                                            <div className="flex items-center gap-1.5 shrink-0 ml-auto text-[11px]">
                                                                <span>小计: <span className="font-medium text-foreground">￥{itemSubtotal}</span></span>
                                                                {hasOrderTotalDiff && (
                                                                    <span className="text-muted-foreground/80 font-normal">
                                                                        (整单实付: ￥{orderTotalNum.toFixed(2).replace(/\.00$/, '')})
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>

                                                {/* 如果是保质期商品，且已入库，则显示生产日期输入框可以直接补录日期 */}
                                                {formData.isShelfLife && order.status === "Received" && (
                                                    <div className="flex items-center justify-between gap-3 mt-1 pt-2 border-t border-border/20 dark:border-white/5 w-full">
                                                        <span className="text-[10px] text-muted-foreground font-bold flex items-center gap-1.5 shrink-0">
                                                            <Calendar size={12} className="text-muted-foreground/80" />
                                                            生产日期:
                                                        </span>
                                                        <div className="flex items-center gap-2 flex-1 justify-end">
                                                            <DatePicker 
                                                                value={dateVal}
                                                                onChange={async (newVal) => {
                                                                    if (!newVal || !itemId) return;
                                                                    setSelectedDates(prev => ({ ...prev, [itemId]: newVal }));
                                                                    try {
                                                                        const res = await fetch("/api/shelf-life/batches", {
                                                                            method: "POST",
                                                                            headers: { "Content-Type": "application/json" },
                                                                            body: JSON.stringify({
                                                                                purchaseOrderItemId: itemId,
                                                                                productionDate: newVal,
                                                                                shelfLifeDays: formData.isShelfLife && formData.shelfLifeDays ? Number(formData.shelfLifeDays) : (initialData?.shelfLifeDays ? Number(initialData.shelfLifeDays) : undefined),
                                                                                productId: initialData?.id
                                                                            })
                                                                        });
                                                                        const resData = await res.json().catch(() => null);
                                                                        if (res.ok) {
                                                                            showToast("保质期批次录入成功！", "success");
                                                                            // 局部静默更新当前 batches 数据，让其在前端即时体现
                                                                            setInboundHistory(prev => prev.map(o => {
                                                                                if (o.id === order.id) {
                                                                                    return {
                                                                                        ...o,
                                                                                        items: o.items.map(i => i.id === item.id ? { ...i, batches: [resData.batch] } : i)
                                                                                    };
                                                                                }
                                                                                return o;
                                                                            }));
                                                                        } else {
                                                                            showToast(resData?.error || "录入失败", "error");
                                                                        }
                                                                    } catch (err) {
                                                                        console.error("Failed to save batch:", err);
                                                                        showToast("网络保存失败", "error");
                                                                    }
                                                                }}
                                                                placeholder="选择日期"
                                                                isCompact={true}
                                                                showClear={false}
                                                                className="w-[125px] h-7"
                                                                triggerClassName="rounded-full bg-white/5 border border-border dark:border-white/10 text-[10px] h-7 px-2"
                                                            />
                                                        </div>
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })
                                ) : (
                                    <div className="py-2 text-center text-[10px] text-muted-foreground">暂无历史记录</div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Remark / 备注 */}
                    {!hideRemarkField && (
                      <div className="space-y-2 pb-2">
                          <label className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                              <FileText size={16} className="text-teal-500" /> 备忘录 / 备注
                          </label>
                          <textarea 
                              value={formData.remark}
                              onChange={(e) => setFormData({...formData, remark: e.target.value})}
                              className="w-full rounded-2xl bg-white dark:bg-white/5 border border-border dark:border-white/10 focus:border-primary/20 px-4 py-3 text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-primary/20 transition-all resize-none dark:hover:bg-white/10"
                              placeholder="例如：某些特殊货品的非单进说明（仅作为备忘）..."
                              rows={3}
                          />
                      </div>
                    )}

                    {!hidePricingFields && (
                    <div className="space-y-4">
                        <div className={cn("grid gap-4", hideStockField ? "grid-cols-1" : "grid-cols-2")}>
                            {/* Cost Price */}
                            <div className="space-y-1.5 sm:space-y-2">
                                <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                    <Tag size={16} className="rotate-90 text-amber-500" /> 进货单价 (￥)
                                </label>
                                <input 
                                    type="number" 
                                    step="any"
                                    min="0"
                                    value={formData.costPrice}
                                    onChange={(e) => setFormData({...formData, costPrice: e.target.value.replace(/[。．，]/g, '.')})}
                                    className="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none ring-1 ring-transparent focus:ring-2 focus:ring-primary/20 transition-all font-medium dark:hover:bg-white/10 no-spinner"
                                    placeholder="0.00"
                                />
                            </div>

                            {/* Stock - 只读，库存由采购批次自动计算，禁止手动修改 */}
                            {!hideStockField && (
                            <div className="space-y-1.5 sm:space-y-2">
                                <label className="text-xs sm:text-sm font-medium text-muted-foreground flex items-center gap-2">
                                    <Package size={16} className="text-blue-500" /> 商品库存
                                </label>
                                <input
                                    type="number"
                                    readOnly
                                    disabled
                                    value={formData.stock ?? 0}
                                    placeholder="由采购批次自动计算"
                                    className="w-full h-[38px] rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 px-3.5 sm:px-4 text-xs sm:text-sm text-foreground outline-none font-medium no-spinner opacity-50 cursor-not-allowed"
                                />
                            </div>
                            )}

                        </div>


                    </div>
                    )}

                    {(coverOnlyMode || showCoverSection) && (
                      <div className="space-y-3 pt-2">
                        <div className="flex items-center justify-between">
                          <label className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                            <Camera size={16} className="text-pink-500" /> 商品封面
                          </label>
                          {formData.image && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormData((prev) => ({ ...prev, image: "" }));
                                if (coverOnlyMode) {
                                  setGalleryImages([]);
                                }
                              }}
                              className="text-[10px] font-bold uppercase tracking-widest text-destructive hover:text-destructive/80"
                            >
                              移除封面
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-4">
                          <label 
                            onDragOver={handleSingleCoverDragOver}
                            onDragLeave={handleSingleCoverDragLeave}
                            onDrop={handleSingleCoverDrop}
                            className={cn(
                              "relative flex h-28 w-28 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed transition-all",
                              isSingleCoverDraggingOver
                                ? "border-primary bg-primary/10 shadow-lg scale-[1.03]"
                                : "border-border bg-white/70 dark:bg-white/5 hover:border-primary/40 hover:bg-primary/5"
                            )}
                          >
                            <input
                              type="file"
                              className="hidden"
                              accept="image/*"
                              onChange={(e) => handleFileUpload(e, true)}
                              disabled={!!isUploading}
                            />
                            {formData.image ? (
                              <Image
                                src={formData.image}
                                alt="商品封面"
                                fill
                                sizes="112px"
                                className="object-cover"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-1.5 p-2 text-center text-muted-foreground">
                                <Camera size={22} className={cn(isSingleCoverDraggingOver ? "text-primary animate-bounce" : "")} />
                                <span className="text-[11px] font-medium leading-tight">
                                  {isSingleCoverDraggingOver ? "松开上传" : "点击/拖拽上传"}
                                </span>
                              </div>
                            )}
                          </label>

                          <div className="min-w-0 text-xs text-muted-foreground leading-6">
                            <div>支持点击或直接将图片拖拽至上方方框。</div>
                            {isUploading && <div className="text-primary font-medium mt-1">{String(isUploading)}</div>}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Specifications */}
                    {!hideSpecsSection && (
                    <div className="space-y-3 pt-2">
                        <div className="flex items-center justify-between">
                            <label className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                                <Tag size={16} className="text-teal-600 dark:text-teal-400" /> 商品参数
                            </label>
                            <button
                                type="button"
                                onClick={handleAddSpec}
                                className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-primary hover:text-primary-foreground bg-primary/10 hover:bg-primary px-3 py-1.5 rounded-full border border-primary/20 transition-all duration-300 active:scale-95 shadow-sm"
                            >
                                <Plus size={12} strokeWidth={3} /> 添加参数
                            </button>
                        </div>
                        
                        <div className="space-y-2">
                            {Object.entries((formData.specs as Record<string, string>) || {}).map(([key, value], index) => (
                                <div key={index} className="flex items-center gap-2 group">
                                    <input
                                        type="text"
                                        value={key}
                                        onChange={(e) => handleUpdateSpecKey(key, e.target.value, index)}
                                        placeholder="参数名"
                                        className="w-1/3 rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 px-4 py-2 text-xs text-foreground outline-none ring-1 ring-transparent focus:ring-2 focus:ring-primary/20 transition-all font-bold tracking-tight"
                                    />
                                    <span className="text-muted-foreground/30 font-medium">/</span>
                                    <input
                                        type="text"
                                        value={value}
                                        onChange={(e) => handleUpdateSpecValue(key, e.target.value)}
                                        placeholder="参数值"
                                        className="flex-1 rounded-full bg-white dark:bg-white/5 border border-border dark:border-white/10 px-4 py-2 text-xs text-foreground outline-none ring-1 ring-transparent focus:ring-2 focus:ring-primary/20 transition-all"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => handleRemoveSpec(key, index)}
                                        className="p-2 text-muted-foreground/30 hover:text-destructive hover:bg-destructive/10 rounded-xl transition-all active:scale-90 shrink-0"
                                        title="删除此参数"
                                    >
                                        <X size={16} />
                                    </button>
                                </div>
                            ))}
                            {Object.keys((formData.specs as Record<string, string>) || {}).length === 0 && (
                                <div className="text-center py-4 bg-muted/20 rounded-xl border border-dashed border-border/50">
                                    <span className="text-xs text-muted-foreground">暂无自定义参数</span>
                                </div>
                            )}
                        </div>
                    </div>
                    )}

                    {/* Real Photos Management */}
                    {!hideGallerySection && (
                    <div className="space-y-4 pt-4 border-t border-border/50">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                                <label className="text-sm font-bold text-foreground flex items-center gap-2 whitespace-nowrap">
                                    <Camera size={18} className="text-rose-500 shrink-0" /> <span className="hidden xs:inline">实拍</span>相册管理
                                </label>
                            </div>
                            
                            <div className="flex items-center gap-3 sm:gap-4 overflow-x-auto no-scrollbar pb-1 sm:pb-0">
                                {initialData?.id && (
                                    <>
                                        {isBatchMode ? (
                                            <div className="flex items-center gap-3 whitespace-nowrap">
                                                <button 
                                                    type="button"
                                                    onClick={toggleSelectAll}
                                                    className={toolbarButtonClass}
                                                >
                                                    {selectedIds.size === galleryImages.length + (formData.image && !galleryImages.find(i => i.url === formData.image) ? 1 : 0) ? "全不选" : "全选"}
                                                </button>
                                                <span className="text-[10px] sm:text-[11px] font-medium text-muted-foreground uppercase tracking-tight">已选 {selectedIds.size}</span>
                                                <button 
                                                    type="button"
                                                    onClick={handleBatchDelete}
                                                    disabled={selectedIds.size === 0}
                                                    className="inline-flex h-9 items-center justify-center rounded-full border border-red-500/20 bg-red-500/10 px-3 text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-red-500 transition-all duration-300 hover:bg-red-500 hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-30"
                                                >
                                                    删除
                                                </button>
                                                <button 
                                                    type="button"
                                                    onClick={() => {
                                                        setIsBatchMode(false);
                                                        setSelectedIds(new Set());
                                                    }}
                                                    className={toolbarButtonMutedClass}
                                                >
                                                    取消
                                                </button>
                                            </div>
                                        ) : isReorderMode ? (
                                            <div className="flex items-center gap-3 whitespace-nowrap">
                                                <span className="text-[10px] sm:text-[11px] font-medium text-muted-foreground uppercase tracking-tight">拖动箭头调整顺序</span>
                                                <button
                                                    type="button"
                                                    onClick={() => setIsReorderMode(false)}
                                                    className={toolbarButtonClass}
                                                >
                                                    完成
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-3 sm:gap-4 whitespace-nowrap">
                                                <button 
                                                    type="button"
                                                    onClick={enterBatchMode}
                                                    className={toolbarButtonMutedClass}
                                                >
                                                    批量管理
                                                </button>
                                                {galleryImages.length > 1 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setIsReorderMode(true)}
                                                        className={cn("sm:hidden", toolbarButtonMutedClass)}
                                                    >
                                                        排序
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                        
                        <div className="grid grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3">
                                {displayList.map((img, index) => {
                                    const isMain = formData.image === img.url;
                                    const isVideo = img.type === 'video' || /\.(mp4|webm|ogg|mov)$/i.test(img.url);
                                    const isSelected = selectedIds.has(img.id);
                                    const isVirtual = img.id === 'cover-virtual';
                                    const isCover = index === 0;
                                    const isDragTarget = dragOverImageId === img.id && !isCover;

                                    return (
                                        <div
                                          key={img.id}
                                          draggable={!isBatchMode && !isCover}
                                          onDragStart={(e) => {
                                            if (isCover) { e.preventDefault(); return; }
                                            dragSrcId.current = img.id;
                                            isDraggingTask.current = true;
                                            e.dataTransfer.effectAllowed = 'move';
                                            // 生成带圆角的拖拽预览 (Create rounded drag ghost)
                                            const el = e.currentTarget as HTMLElement;
                                            const clone = el.cloneNode(true) as HTMLElement;
                                            clone.style.position = 'fixed';
                                            clone.style.top = '-9999px';
                                            clone.style.left = '-9999px';
                                            clone.style.width = `${el.offsetWidth}px`;
                                            clone.style.height = `${el.offsetHeight}px`;
                                            clone.style.borderRadius = '16px';
                                            clone.style.overflow = 'hidden';
                                            clone.style.opacity = '0.95';
                                            clone.style.pointerEvents = 'none';
                                            document.body.appendChild(clone);
                                            e.dataTransfer.setDragImage(clone, el.offsetWidth / 2, el.offsetHeight / 2);
                                            requestAnimationFrame(() => document.body.removeChild(clone));
                                          }}
                                          onDragOver={(e) => {
                                            e.preventDefault();
                                            if (!dragSrcId.current || dragSrcId.current === img.id || isCover) return;
                                            dragOverId.current = img.id;
                                            setDragOverImageId(img.id);
                                            // 实时交换 (Live swap preview)
                                            setGalleryImages(prev => {
                                              const srcIdx = prev.findIndex(i => i.id === dragSrcId.current);
                                              const dstIdx = prev.findIndex(i => i.id === img.id);
                                              if (srcIdx === -1 || dstIdx === -1 || srcIdx === dstIdx || dstIdx === 0) return prev;
                                              const next = [...prev];
                                              const [moved] = next.splice(srcIdx, 1);
                                              next.splice(dstIdx, 0, moved);
                                              return next;
                                            });
                                          }}
                                          onDragEnd={() => {
                                            setDragOverImageId(null);
                                            dragSrcId.current = null;
                                            dragOverId.current = null;
                                            handleReorder(galleryImages);
                                            setTimeout(() => { isDraggingTask.current = false; }, 100);
                                          }}
                                          onClick={() => {
                                            if (isDraggingTask.current) return;
                                            if (isBatchMode) {
                                                toggleSelectImage(img.id);
                                            } else {
                                                setSelectedPreviewImage(img);
                                            }
                                          }}
                                          className={cn(
                                            "relative aspect-square rounded-2xl overflow-hidden border transition-all group/img bg-muted shadow-sm hover:shadow-md",
                                            isCover
                                              ? "cursor-pointer border-primary ring-2 ring-primary/20"
                                              : "cursor-grab active:cursor-grabbing border-border",
                                            isMain && !isCover && "border-primary ring-2 ring-primary/20",
                                            isSelected && "ring-2 ring-primary ring-offset-1 dark:ring-offset-gray-900 border-primary scale-[0.98]",
                                            isBatchMode && isVirtual && "brightness-75",
                                            isDragTarget && "ring-2 ring-primary/60 scale-[0.97] opacity-70"
                                          )}
                                        >
                                            {/* Batch selection overlay (Exclude cover) */}
                                            {isBatchMode && !isMain && (
                                                <div className={cn(
                                                    "absolute top-2 right-2 z-10 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors shadow-sm",
                                                    isSelected 
                                                        ? "bg-foreground border-foreground text-background" 
                                                        : "bg-white/90 dark:bg-[#111622]/90 border-black/15 dark:border-white/25"
                                                )}>
                                                    {isSelected && <Check size={14} strokeWidth={4} />}
                                                </div>
                                            )}

                                            {/* Media */}
                                            {isVideo ? (
                                                <div className="w-full h-full relative group/video">
                                                    <video
                                                        src={img.url}
                                                        className="w-full h-full object-cover"
                                                        muted playsInline
                                                        onMouseOver={(e) => {
                                                            const v = e.target as HTMLVideoElement;
                                                            const playPromise = v.play();
                                                            if (playPromise !== undefined) {
                                                                playPromise.catch(() => {});
                                                            }
                                                        }}
                                                        onMouseOut={(e) => { 
                                                            const v = e.target as HTMLVideoElement; 
                                                            v.pause(); 
                                                            v.currentTime = 0; 
                                                        }}
                                                    />
                                                    {!isBatchMode && (
                                                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none group-hover/video:opacity-0 transition-opacity">
                                                            <div className="bg-black/75 p-2 rounded-full border border-white/20">
                                                                <svg width="16" height="16" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z" /></svg>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <Image
                                                  src={img.thumbnailUrl || img.url}
                                                  alt={img.product?.name || "图库图片"}
                                                  fill unoptimized
                                                  sizes="(max-width: 768px) 25vw, (max-width: 1200px) 20vw, 15vw"
                                                  className="object-cover"
                                                  draggable={false}
                                                />
                                            )}

                                            {/* Hover/Touch overlay：桌面 hover 显示，移动端排序模式时隐藏 */}
                                            {!isBatchMode && !isReorderMode && (
                                                <div className="absolute inset-0 bg-black/35 opacity-0 group-hover/img:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity duration-200 pointer-events-none">
                                                    <div className="absolute top-1.5 right-1.5 flex flex-col gap-1 pointer-events-auto">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => { e.stopPropagation(); handleDeletePhoto(img); }}
                                                            className="p-1.5 bg-black/75 hover:bg-rose-600 text-white rounded-full border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
                                                            title="移除实拍内容"
                                                        ><Trash2 size={12} strokeWidth={2.5} /></button>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => { e.stopPropagation(); handleRotateImage(img); }}
                                                            className="p-1.5 bg-black/75 hover:bg-black/95 text-white rounded-full border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
                                                            title="顺时针旋转 90°"
                                                        ><RotateCw size={12} strokeWidth={2.5} /></button>
                                                        {!isMain && !isVideo && !isCover && (
                                                            <button
                                                                type="button"
                                                                onClick={(e) => { e.stopPropagation(); setAsMainImage(img.url); }}
                                                                className="p-1.5 bg-black/75 hover:bg-amber-500 text-white rounded-full border border-white/15 flex items-center justify-center transition-colors cursor-pointer"
                                                                title="设为主图"
                                                            ><Crown size={12} strokeWidth={2.5} /></button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}

                                            {/* 移动端排序模式：左右箭头 */}
                                            {isReorderMode && !isCover && (
                                                <div className="absolute inset-0 bg-black/50 flex items-center justify-between px-1 pointer-events-auto">
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); handleMoveImage(img.id, -1); }}
                                                        disabled={index <= 1}
                                                        className="p-1 bg-black/70 hover:bg-black/90 disabled:opacity-25 text-white rounded-full border border-white/20 transition-colors cursor-pointer"
                                                    ><ChevronLeft size={16} strokeWidth={2.5} /></button>
                                                    <button
                                                        type="button"
                                                        onClick={(e) => { e.stopPropagation(); handleMoveImage(img.id, 1); }}
                                                        disabled={index >= galleryImages.length - 1}
                                                        className="p-1 bg-black/70 hover:bg-black/90 disabled:opacity-25 text-white rounded-full border border-white/20 transition-colors cursor-pointer"
                                                    ><ChevronRight size={16} strokeWidth={2.5} /></button>
                                                </div>
                                            )}

                                            {/* Labels */}
                                            {isMain && (
                                                <div className="absolute top-2 left-2 px-2 py-0.5 bg-primary text-primary-foreground text-[9px] font-medium rounded-md shadow-lg">封面</div>
                                            )}
                                            {isVideo && (
                                                <div className="absolute top-2 left-2 px-2 py-0.5 bg-blue-600 text-white text-[9px] font-medium rounded-md shadow-lg tracking-tighter">视频</div>
                                            )}
                                        </div>
                                    );
                                })}

                                {/* Add Photo Button */}
                                {!isBatchMode && (
                                    <div className="h-full">
                                        <label
                                            onDragOver={handleDragOver}
                                            onDragLeave={handleDragLeave}
                                            onDrop={handleDrop}
                                            className={cn(
                                                "aspect-square h-full w-full rounded-2xl border-2 border-dashed transition-colors flex flex-col items-center justify-center gap-2 group relative overflow-hidden cursor-pointer px-3",
                                                isDraggingOver
                                                    ? "border-sky-500 bg-sky-500/10"
                                                    : "border-black/12 dark:border-white/15 hover:border-sky-500/45 hover:bg-sky-500/[0.04]"
                                            )}
                                        >
                                            <input
                                                type="file"
                                                className="hidden"
                                                accept="image/*,video/*"
                                                multiple
                                                onChange={(e) => handleFileUpload(e)}
                                                disabled={!!isUploading}
                                            />
                                            <div className={cn(
                                                "p-2.5 md:p-3 rounded-full transition-colors",
                                                isDraggingOver ? "bg-sky-500/20" : "bg-black/[0.04] dark:bg-white/[0.06] group-hover:bg-sky-500/10"
                                            )}>
                                            <Plus size={22} className={cn(
                                                    "transition-colors",
                                                    isDraggingOver ? "text-sky-600 dark:text-sky-400" : "text-muted-foreground group-hover:text-sky-600 dark:group-hover:text-sky-400",
                                                    isUploading && "animate-spin"
                                                )} />
                                            </div>
                                            <span className={cn(
                                                "text-[10px] leading-relaxed font-medium tracking-tight text-center px-2 transition-colors",
                                                isDraggingOver ? "text-sky-600 dark:text-sky-400 font-bold" : "text-muted-foreground group-hover:text-foreground"
                                            )}>
                                                {isUploading ? `${isUploading}` : (isDraggingOver ? "松开即可上传" : "添加或拖入实拍")}
                                            </span>
                                        </label>
                                    </div>
                                )}
                        </div>
                    </div>
                    )}

                </div>
                <div className="flex flex-row justify-end items-center gap-2.5 border-t border-black/[0.06] bg-black/[0.015] dark:border-white/[0.07] dark:bg-white/[0.02] px-5 sm:px-6 py-3.5 shrink-0">
                    <button
                        type="button"
                        onClick={onClose}
                        className="flex-1 sm:flex-none h-10 rounded-full px-5 text-xs font-bold text-muted-foreground border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                        取消
                    </button>
                    <button
                        type="submit"
                        className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 h-10 rounded-full bg-foreground text-background dark:bg-white dark:text-black px-6 text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
                    >
                        <CheckCircle size={15} strokeWidth={2.5} />
                        <span>保存数据</span>
                    </button>
                </div>
            </form>

            <ConfirmModal 
               isOpen={confirmConfig.isOpen}
               onClose={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
               onConfirm={confirmConfig.onConfirm}
               message={confirmConfig.message}
               variant={confirmConfig.variant}
               confirmLabel={confirmConfig.confirmLabel || "确认删除"}
               title={confirmConfig.title || "移除实拍项"}
            />

            <CategoryModal 
                isOpen={isCategoryModalOpen}
                onClose={() => setIsCategoryModalOpen(false)}
                onSubmit={handleCreateCategory}
            />

            <SupplierModal 
                isOpen={isSupplierModalOpen}
                onClose={() => setIsSupplierModalOpen(false)}
                onSubmit={handleCreateSupplier}
            />

            {mounted && isBatchTraceOpen ? createPortal(
                <div
                    className="fixed inset-0 z-100000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
                    onClick={() => setIsBatchTraceOpen(false)}
                >
                    <div
                        className="flex max-h-[92dvh] w-[min(96vw,1200px)] flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-4 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                                    <Truck size={17} />
                                </div>
                                <div className="min-w-0">
                                    <h3 className="text-base font-black text-foreground">关联出库流向</h3>
                                    <p className="mt-0.5 truncate text-[11px] font-medium text-muted-foreground">
                                        {viewingBatchTrace?.purchaseItem?.shopProduct?.productName || viewingBatchTrace?.purchaseItem?.product?.name || "入库批次"}
                                        {viewingBatchTrace?.purchaseItem?.shopProduct?.sku || viewingBatchTrace?.purchaseItem?.product?.sku
                                            ? ` · ${viewingBatchTrace?.purchaseItem?.shopProduct?.sku || viewingBatchTrace?.purchaseItem?.product?.sku}`
                                            : ""}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsBatchTraceOpen(false)}
                                className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 dark:border-white/12 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 cursor-pointer"
                                aria-label="关闭"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        {!isLoadingBatchTrace && viewingBatchTrace?.reconciliation && viewingBatchTrace.reconciliation.adjustmentQuantity !== 0 ? (
                            <div className="flex flex-col gap-3 border-b border-amber-500/20 bg-amber-500/8 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                                <div className="min-w-0">
                                    <div className="text-sm font-black text-amber-700 dark:text-amber-300">检测到批次库存差异</div>
                                    <div className="mt-1 text-xs leading-relaxed text-amber-700/80 dark:text-amber-200/75">
                                        当前剩余 <span className="font-mono font-bold tabular-nums">{viewingBatchTrace.reconciliation.actualRemainingQuantity}</span>，按有效出库记录应剩 <span className="font-mono font-bold tabular-nums">{viewingBatchTrace.reconciliation.expectedRemainingQuantity}</span>，建议校准 <span className="font-mono font-bold tabular-nums">{viewingBatchTrace.reconciliation.adjustmentQuantity > 0 ? "+" : ""}{viewingBatchTrace.reconciliation.adjustmentQuantity}</span> 件。校准不产生采购金额。
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={isReconcilingBatch}
                                    onClick={() => setConfirmConfig({
                                        isOpen: true,
                                        title: "确认库存校准",
                                        confirmLabel: "确认校准",
                                        variant: "warning",
                                        message: `将该批次剩余库存从 ${viewingBatchTrace.reconciliation?.actualRemainingQuantity} 调整为 ${viewingBatchTrace.reconciliation?.expectedRemainingQuantity}，并同步商品总库存。该操作不会修改采购金额。`,
                                        onConfirm: () => void reconcileBatchInventory(),
                                    })}
                                    className="inline-flex h-9 shrink-0 items-center justify-center rounded-full border border-amber-500/25 bg-amber-500/15 px-4 text-xs font-bold text-amber-700 transition-colors hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-200 cursor-pointer"
                                >
                                    {isReconcilingBatch ? "校准中..." : "校准库存"}
                                </button>
                            </div>
                        ) : null}

                        {!isLoadingBatchTrace && viewingBatchTrace?.adjustments?.[0] ? (
                            <div className="border-b border-emerald-500/15 bg-emerald-500/6 px-5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 sm:px-6">
                                最近校准：<span className="font-mono font-bold tabular-nums">{viewingBatchTrace.adjustments[0].beforeQuantity} → {viewingBatchTrace.adjustments[0].afterQuantity}</span>
                                <span className="mx-2 text-emerald-600/40 dark:text-emerald-300/35">|</span>
                                {viewingBatchTrace.adjustments[0].reason}
                                <span className="ml-2 font-mono text-emerald-600/60 dark:text-emerald-300/55">{new Date(viewingBatchTrace.adjustments[0].createdAt).toLocaleString()}</span>
                            </div>
                        ) : null}

                        {isLoadingBatchTrace ? (
                            <div className="flex h-56 items-center justify-center text-xs font-medium text-muted-foreground">
                                <RotateCw size={16} className="mr-2 animate-spin" />
                                正在查询关联出库流向...
                            </div>
                        ) : viewingBatchTrace ? (
                            <div className="overflow-y-auto overscroll-contain bg-black/[0.015] p-4 dark:bg-white/[0.015] sm:p-5 space-y-4 custom-scrollbar">
                                {(() => {
                                    const allManualOrders = (Array.isArray(viewingBatchTrace.orders) ? viewingBatchTrace.orders : []).filter((e) => !e.salesOrder);
                                    if (allManualOrders.length === 0) return null;
                                    const activeManualOrders = allManualOrders.filter((e) => Number(e.netQuantity || 0) > 0);
                                    const returnedManualOrders = allManualOrders.filter((e) => Number(e.netQuantity || 0) <= 0);

                                    const renderOrderCard = (entry: typeof allManualOrders[number], isReturned: boolean) => {
                                        const isLoss = entry.type === "Loss";
                                        const isUse = entry.type === "Use";
                                        const typeLabel = isLoss ? "损耗出库" : isUse ? "领用出库" : entry.type === "SalesOrder" ? "销售订单" : "手动出库";
                                        const typeBadgeClass = isReturned
                                            ? "bg-black/5 dark:bg-white/10 text-muted-foreground border-black/10 dark:border-white/10"
                                            : isLoss
                                            ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                                            : isUse
                                            ? "bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20"
                                            : "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20";

                                        return (
                                            <div
                                                key={entry.key || entry.outboundOrderId}
                                                className={cn(
                                                    "rounded-2xl border p-3.5 transition-colors",
                                                    isReturned
                                                        ? "border-black/[0.06] bg-black/[0.02] opacity-75 dark:border-white/[0.06] dark:bg-white/[0.02]"
                                                        : "border-black/[0.08] bg-white hover:border-black/15 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-white/15"
                                                )}
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-2.5 dark:border-white/[0.06]">
                                                    <div className="flex items-center gap-2">
                                                        <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold", typeBadgeClass)}>
                                                            {typeLabel}
                                                        </span>
                                                        <span className="font-mono text-xs font-bold text-foreground truncate max-w-[160px] sm:max-w-none" title={entry.orderNo || entry.outboundOrder?.orderNo || entry.outboundOrderId}>
                                                            {entry.orderNo || entry.outboundOrder?.orderNo || entry.outboundOrderId}
                                                        </span>
                                                        {isReturned && (
                                                            <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                                                已全额退回 (0件占用)
                                                            </span>
                                                        )}
                                                    </div>
                                                    <span className="font-mono text-xs text-muted-foreground tabular-nums">
                                                        {entry.date ? new Date(entry.date).toLocaleString("zh-CN", { hour12: false }) : "-"}
                                                    </span>
                                                </div>
                                                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:gap-3 sm:grid-cols-4">
                                                    <div>
                                                        <span className="text-muted-foreground">出库门店：</span>
                                                        <span className="font-bold text-foreground ml-1">
                                                            {entry.shopName || entry.outboundOrder?.shopName || "默认门店"}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="text-muted-foreground">本批次扣减：</span>
                                                        <span className={cn("font-mono font-black tabular-nums ml-1", isReturned ? "text-muted-foreground" : "text-rose-600 dark:text-rose-400")}>
                                                            {entry.netQuantity} 件
                                                        </span>
                                                        {entry.returnedQuantity > 0 && (
                                                            <span className="ml-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                                                                (出库 {entry.batchQuantity} / 退回 {entry.returnedQuantity})
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div>
                                                        <span className="text-muted-foreground">对应批次成本：</span>
                                                        <span className="font-mono font-bold tabular-nums text-foreground ml-1">
                                                            ¥{Number(entry.batchCost || 0).toFixed(2)}
                                                        </span>
                                                    </div>
                                                    <div>
                                                        <span className="text-muted-foreground">单据状态：</span>
                                                        <span className={cn("font-bold ml-1", isReturned ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400")}>
                                                            {entry.status === "Returned" ? "已退回 (Returned)" : entry.status === "COMPLETED" ? "已出库" : entry.status || "已完成"}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    };

                                    return (
                                        <div className="space-y-4">
                                            {activeManualOrders.length > 0 && (
                                                <div className="space-y-2">
                                                    <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                                                        <Package size={14} className="text-primary" />
                                                        <span>手动 / 内部出库扣减记录 ({activeManualOrders.length})</span>
                                                    </div>
                                                    <div className="grid gap-3">
                                                        {activeManualOrders.map((entry) => renderOrderCard(entry, false))}
                                                    </div>
                                                </div>
                                            )}

                                            {returnedManualOrders.length > 0 && (
                                                <div className="space-y-2">
                                                    <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
                                                        <RotateCw size={14} className="text-emerald-500" />
                                                        <span>已对冲退回记录 ({returnedManualOrders.length} 笔，净扣减 0 件，不占用库存)</span>
                                                    </div>
                                                    <div className="grid gap-3">
                                                        {returnedManualOrders.map((entry) => renderOrderCard(entry, true))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })()}

                                {batchSalesOrders.length > 0 ? (
                                    <div className="space-y-2">
                                        <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                                            <FileText size={14} className="text-primary" />
                                            <span>关联销售订单 ({batchSalesOrders.length})</span>
                                        </div>
                                        <div className="grid gap-4">
                                            {batchSalesOrders.map((order) => (
                                                <div key={order.id}>
                                                    <OrderCardErrorBoundary orderNo={order.orderNo || order.id}>
                                                        <OrderCard
                                                            order={order}
                                                            expanded={expandedBatchOrderIds.includes(order.id)}
                                                            actingId=""
                                                            readOnly
                                                            onToggleExpanded={(orderId) => setExpandedBatchOrderIds((current) => (
                                                                current.includes(orderId)
                                                                    ? current.filter((id) => id !== orderId)
                                                                    : [...current, orderId]
                                                            ))}
                                                            onRunAction={() => {}}
                                                            onOpenCostBackfill={() => {}}
                                                            onOpenMatchEditor={() => {}}
                                                        />
                                                    </OrderCardErrorBoundary>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ) : null}

                                {batchSalesOrders.length === 0 && (!viewingBatchTrace.orders || viewingBatchTrace.orders.filter((e) => !e.salesOrder).length === 0) ? (
                                    <div className="rounded-xl border border-dashed border-border py-10 text-center text-xs text-muted-foreground dark:border-white/10">
                                        这批货还没有产生任何出库记录
                                    </div>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                </div>,
                document.body
            ) : null}

            <PurchaseOrderModal
                isOpen={Boolean(viewingPurchase)}
                onClose={() => setViewingPurchase(null)}
                onSubmit={handleSavePurchaseCosts}
                initialData={viewingPurchase}
                readOnly
                allowCostEdit={hasPermission(user as SessionUser | null, "purchase:update")}
                defaultType="Purchase"
            />
          </motion.div>
        </>
      )}
      </AnimatePresence>

      {/* 图片预览 (Image Preview Lightbox) */}
      <AnimatePresence>
        {selectedPreviewImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-100000 flex items-center justify-center p-4 overflow-hidden touch-none"
            onWheel={handleWheel}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
          >
            <div
              className="fixed inset-0 bg-black/92"
              onClick={() => setSelectedPreviewImage(null)}
            />
            
            <div className="relative w-full max-w-5xl h-[85dvh] flex items-center justify-center pointer-events-none">
              {/* Close Button */}
              <button 
                onClick={() => setSelectedPreviewImage(null)}
                aria-label="关闭预览"
                className="fixed top-6 right-6 p-2.5 text-white transition-colors bg-black/70 hover:bg-black/90 rounded-full border border-white/15 pointer-events-auto z-50 cursor-pointer"
              >
                <X size={24} />
              </button>

              {/* Navigation Arrows */}
              {displayList.length > 1 && (
                <>
                  <button
                    onClick={(e) => { e.stopPropagation(); navigatePreview(-1); }}
                    className="fixed left-8 top-1/2 -translate-y-1/2 p-4 text-white/40 hover:text-white hover:bg-white/10 rounded-full transition-all pointer-events-auto z-50"
                  >
                    <ChevronLeft size={48} strokeWidth={1} />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); navigatePreview(1); }}
                    className="fixed right-8 top-1/2 -translate-y-1/2 p-4 text-white/40 hover:text-white hover:bg-white/10 rounded-full transition-all pointer-events-auto z-50"
                  >
                    <ChevronRight size={48} strokeWidth={1} />
                  </button>
                </>
              )}

              <AnimatePresence initial={false} custom={previewDirection}>
                <motion.div
                  key={selectedPreviewImage.id}
                  custom={previewDirection}
                  variants={{
                    enter: (dir: number) => ({
                      x: dir === 0 ? 0 : (dir > 0 ? 500 : -500),
                      opacity: 0,
                      scale: dir === 0 ? 0.8 : 1
                    }),
                    center: { x: 0, opacity: 1, scale: 1 },
                    exit: (dir: number) => ({
                      x: dir === 0 ? 0 : (dir < 0 ? 500 : -500),
                      opacity: 0,
                      scale: dir === 0 ? 0.8 : 1
                    })
                  }}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{ 
                    x: { type: "spring", stiffness: 300, damping: 30 },
                    opacity: { duration: 0.2 }
                  }}
                  className="absolute inset-0 flex items-center justify-center"
                >
                  <div 
                    className={cn(
                        "relative max-w-full max-h-full drop-shadow-2xl pointer-events-auto",
                        transform.scale > 1 && selectedPreviewImage.type !== 'video' ? "cursor-grab active:cursor-grabbing" : ""
                    )}
                    style={{
                        transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
                        transition: isDragging ? 'none' : 'transform 0.1s ease-out'
                    }}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                  >
                    {selectedPreviewImage.type === 'video' || /\.(mp4|webm|ogg|mov)$/i.test(selectedPreviewImage.url) ? (
                            <video 
                                src={selectedPreviewImage.url} 
                                className="max-w-full max-h-[85dvh] object-contain rounded-2xl shadow-2xl"
                                controls
                                ref={videoPreviewRef}
                            />

                    ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img 
                            src={selectedPreviewImage.url} 
                            alt="预览" 
                            className="max-w-full max-h-[85dvh] object-contain rounded-2xl shadow-2xl"
                            draggable={false}
                        />
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>

              {/* Navigation Indicators */}
              <div className="fixed bottom-10 flex items-center gap-4 bg-black/80 border border-white/15 px-4 py-2.5 rounded-full pointer-events-auto z-50">
                <div className="flex gap-2">
                    {displayList.map(img => (
                        <button
                            key={img.id}
                            onClick={() => {
                                const currentIndex = displayList.findIndex(i => i.id === selectedPreviewImage.id);
                                const targetIndex = displayList.findIndex(i => i.id === img.id);
                                setPreviewDirection(targetIndex > currentIndex ? 1 : -1);
                                setSelectedPreviewImage(img);
                            }}
                            className={cn(
                                "w-2.5 h-2.5 rounded-full transition-all duration-300",
                                selectedPreviewImage.id === img.id ? "bg-primary w-8" : "bg-white/20 hover:bg-white/40"
                            )}
                        />
                    ))}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
}
