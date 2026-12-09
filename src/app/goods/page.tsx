"use client";

import { useState, useEffect, useCallback, useRef, useTransition } from "react";
import { GoodsCard } from "@/components/Goods/GoodsCard";
import { GoodsCardSkeleton } from "@/components/Goods/GoodsCardSkeleton";
import { QuickEditTable } from "@/components/Goods/QuickEditTable";
import { ImportModal } from "@/components/Goods/ImportModal";
import { ProductFormModal } from "@/components/Goods/ProductFormModal";
import { PurchaseOrderModal } from "@/components/Purchases/PurchaseOrderModal";
import { Search, Plus, Download, Upload, ArrowUp, X, Settings, AlertCircle, Boxes, LayoutGrid, TableProperties, Copy } from "lucide-react";
import { Product, Category, Supplier, GalleryItem, PurchaseOrder } from "@/lib/types";
import { ManageLibrariesModal } from "@/components/Goods/ManageLibrariesModal";
import { BatchEditModal } from "@/components/Goods/BatchEditModal";
import { BatchBundleModal, BundleSubItem } from "@/components/Goods/BatchBundleModal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { useToast } from "@/components/ui/Toast";
import { ActionBar } from "@/components/ui/ActionBar";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";


import { useUser } from "@/hooks/useUser";
import { hasPermission } from "@/lib/permissions";
import { SessionUser } from "@/lib/permissions";
import { useDebounce } from "@/hooks/useDebounce";
import { ExportProgressModal } from "@/components/ui/ExportProgressModal";
async function loadAndConvertImageForExcel(imageUrl: string): Promise<{ buffer: ArrayBuffer; width?: number; height?: number; extension: "jpeg" | "png" } | null> {
  if (!imageUrl || imageUrl === "暂无图片") return null;
  try {
    let rawBuffer: ArrayBuffer | null = null;
    try {
      const response = await fetch(imageUrl);
      if (response.ok) {
        rawBuffer = await response.arrayBuffer();
      }
    } catch {
      rawBuffer = null;
    }

    let blobUrl = "";
    if (rawBuffer) {
      const blob = new Blob([rawBuffer]);
      blobUrl = URL.createObjectURL(blob);
    } else {
      blobUrl = imageUrl;
    }

    return await new Promise((resolve) => {
      const img = typeof window !== "undefined" ? new window.Image() : ({} as HTMLImageElement);
      if (!rawBuffer) {
        img.crossOrigin = "anonymous";
      }
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          const width = img.width || 120;
          const height = img.height || 120;
          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext("2d");
          if (!ctx) {
            if (blobUrl && rawBuffer) URL.revokeObjectURL(blobUrl);
            resolve(rawBuffer ? { buffer: rawBuffer, width, height, extension: "jpeg" } : null);
            return;
          }

          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0);

          const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
          if (blobUrl && rawBuffer) URL.revokeObjectURL(blobUrl);

          const base64Data = dataUrl.split(",")[1];
          const binaryString = atob(base64Data);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }

          resolve({
            buffer: bytes.buffer,
            width,
            height,
            extension: "jpeg",
          });
        } catch {
          if (blobUrl && rawBuffer) URL.revokeObjectURL(blobUrl);
          resolve(rawBuffer ? { buffer: rawBuffer, width: img.width || 120, height: img.height || 120, extension: "jpeg" } : null);
        }
      };

      img.onerror = () => {
        if (blobUrl && rawBuffer) URL.revokeObjectURL(blobUrl);
        resolve(rawBuffer ? { buffer: rawBuffer, width: 100, height: 100, extension: "jpeg" } : null);
      };

      img.src = blobUrl;
    });
  } catch {
    return null;
  }
}

export default function GoodsPage() {
  const { user } = useUser();
  const [isPending, startTransition] = useTransition();
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  // 新增：商品库相关状态
  const [libraries, setLibraries] = useState<any[]>([]);
  const [activeLibraryId, setActiveLibraryId] = useState<string>("");
  const [librariesLoaded, setLibrariesLoaded] = useState(false);
  const [isManageLibrariesOpen, setIsManageLibrariesOpen] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const observerTarget = useRef<HTMLDivElement>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isNewProductOpen, setIsNewProductOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | undefined>(undefined);
  const [isSyncingStandalone, setIsSyncingStandalone] = useState(false);
  
  const [items, setItems] = useState<Product[]>([]);
  const itemsRef = useRef<Product[]>([]);
  const [, setPage] = useState(1);
  const currentPageRef = useRef(1);
  const isFetchingRef = useRef(false);
  const requestVersionRef = useRef(0);
  const goodsRequestControllerRef = useRef<AbortController | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [isNextPageLoading, setIsNextPageLoading] = useState(false);
  const [totalResults, setTotalResults] = useState(0);
  
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    variant?: "primary" | "danger" | "warning" | "info" | "success";
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    confirmLabel: "确定",
    variant: "warning",
    onConfirm: () => {},
  });

  // Batch selection states
  const [selectedIds, setSelectedIds] = useState<string[]>([]);



  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [selectedSupplier, setSelectedSupplier] = useState("all");
  const [isBatchEditOpen, setIsBatchEditOpen] = useState(false);
  const [isBatchBundleOpen, setIsBatchBundleOpen] = useState(false);
  const [sortBy, setSortByState] = useState<string>("sku-desc");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("goods_sort_by");
      if (saved) {
        setSortByState(saved);
      }
    } catch {}
  }, []);

  const setSortBy = useCallback((val: string | ((prev: string) => string)) => {
    setSortByState((prev) => {
      const nextVal = typeof val === "function" ? val(prev) : val;
      try {
        localStorage.setItem("goods_sort_by", nextVal);
      } catch {}
      return nextVal;
    });
  }, []);
  const [viewMode, setViewMode] = useState<"card" | "quickEdit">("card");
  const [purchaseDraft, setPurchaseDraft] = useState<PurchaseOrder | null>(null);

  const debouncedSearch = useDebounce(searchQuery, 500);

  const { showToast } = useToast();

  const handleQuickSaveItem = useCallback(
    async (id: string, updates: { sku: string; costPrice: number }) => {
      try {
        const res = await fetch(`/api/products/${id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updates),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          showToast(data?.error || "保存失败", "error");
          return false;
        }
        setItems((prev) =>
          prev.map((item) => (item.id === id ? { ...item, sku: updates.sku, costPrice: updates.costPrice } : item))
        );
        return true;
      } catch {
        showToast("保存异常", "error");
        return false;
      }
    },
    [showToast]
  );

  const handleQuickBatchSave = useCallback(
    async (updates: Array<{ id: string; sku: string; costPrice: number }>) => {
      try {
        const res = await fetch("/api/products/batch", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          showToast(data?.error || "批量保存失败", "error");
          return false;
        }
        const updateMap = new Map(updates.map((u) => [u.id, u]));
        setItems((prev) =>
          prev.map((item) => {
            const u = updateMap.get(item.id);
            return u ? { ...item, sku: u.sku, costPrice: u.costPrice } : item;
          })
        );
        return true;
      } catch {
        showToast("批量保存异常", "error");
        return false;
      }
    },
    [showToast]
  );

  useEffect(() => {
    if (importErrors.length === 0) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setImportErrors([]);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [importErrors.length]);

  const canCreate = hasPermission(user as SessionUser | null, "product:create");
  const canUpdate = hasPermission(user as SessionUser | null, "product:update");
  const canDelete = hasPermission(user as SessionUser | null, "product:delete");
  const canPurchase = hasPermission(user as SessionUser | null, "purchase:create") || hasPermission(user as SessionUser | null, "purchase:manage");
  const isSuperAdmin = user?.role === "SUPER_ADMIN";

  const handleStartPurchase = useCallback((product: Product) => {
    const today = new Date();
    const draft: any = {
      id: `PO-${today.toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`,
      status: "Confirmed",
      type: "Purchase",
      date: today.toLocaleString("sv-SE").slice(0, 16).replace("T", " "),
      items: [
        {
          productId: product.id,
          product: {
            id: product.id,
            name: product.name,
            sku: product.sku || "",
            image: product.image || null,
            costPrice: product.costPrice || 0,
            supplierId: product.supplierId || null,
            supplier: product.supplier || null,
          },
          image: product.image || null,
          supplierId: product.supplierId || null,
          quantity: 1,
          costPrice: product.costPrice || 0,
        },
      ],
      shippingFees: 0,
      extraFees: 0,
      totalAmount: product.costPrice || 0,
      discountAmount: 0,
      shippingAddress: "",
      shopName: "",
      isDraft: true,
    };
    setPurchaseDraft(draft);
  }, []);

  const handleSavePurchase = async (data: PurchaseOrder) => {
    try {
      const res = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(result?.error || "创建采购单失败");
      }
      showToast(data.status === "Received" ? "采购单已入库，商品库存已更新" : "采购单已成功创建", "success");
      setPurchaseDraft(null);
      if (data.status === "Received") {
        fetchGoods(true);
      }
    } catch (error) {
      console.error("Failed to create purchase order:", error);
      showToast(error instanceof Error ? error.message : "创建采购单失败", "error");
    }
  };

  useEffect(() => {
    if (user && !isSuperAdmin) {
      setIsLoading(false);
    }
  }, [user, isSuperAdmin]);

  // Sync ref with items
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    const handleGlobalStockUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<{ productId?: string; shopProductId?: string; stock?: number }>;
      const { productId, stock } = customEvent.detail || {};
      if (typeof stock !== "number" || !productId) return;
      setItems((prev) =>
        prev.map((item) => (item.id === productId ? { ...item, stock } : item))
      );
    };

    window.addEventListener("product-stock-updated", handleGlobalStockUpdate);
    return () => window.removeEventListener("product-stock-updated", handleGlobalStockUpdate);
  }, []);

  // 新增：拉取有权访问的商品库的方法
  const fetchLibraries = useCallback(async () => {
    try {
      const res = await fetch("/api/product-libraries");
      if (!res.ok) throw new Error("Failed to fetch libraries");
      const data = await res.json();
      const nextLibraries = Array.isArray(data) ? data : [];
      setLibraries(nextLibraries);
      setActiveLibraryId(prev => nextLibraries.some(lib => lib.id === prev)
        ? prev : nextLibraries[0]?.id || "");
    } catch (error) {
      console.error("Failed to fetch libraries", error);
    } finally {
      setLibrariesLoaded(true);
    }
  }, []);

  // 新增：挂载时拉取有权访问的商品库，并初始化默认选中第一个
  useEffect(() => {
    fetchLibraries();
  }, [fetchLibraries]);

  const handleLibraryChange = (libId: string) => {
    if (libId === activeLibraryId) return;
    goodsRequestControllerRef.current?.abort();
    requestVersionRef.current += 1;
    isFetchingRef.current = false;
    setActiveLibraryId(libId);
    setTotalResults(0);
    setItems([]);
    setSelectedIds([]);
    setPage(1);
    currentPageRef.current = 1;
    setHasMore(true);
  };

  const fetchGoods = useCallback(async (isFirstPage = true) => {
    // Never request an unscoped list while the default library is loading.
    if (!librariesLoaded || !activeLibraryId) return;
    if (!isFirstPage && isFetchingRef.current) return;

    // A refresh or a new filter/library must replace the previous request.
    goodsRequestControllerRef.current?.abort();
    const controller = new AbortController();
    goodsRequestControllerRef.current = controller;
    isFetchingRef.current = true;
    const requestVersion = ++requestVersionRef.current;

    try {
      const targetPage = isFirstPage ? 1 : currentPageRef.current + 1;
      
      if (isFirstPage) {
        setIsLoading(true);
        setHasMore(true);
      } else if (!isFirstPage) {
        setIsNextPageLoading(true);
      }
      
      const queryParams = new URLSearchParams({
        page: targetPage.toString(),
        pageSize: "20",
        search: debouncedSearch,
        category: selectedCategory,
        status: selectedStatus,
        supplierId: selectedSupplier,
        sortBy: sortBy,
        includeShopOnly: "true",
      });

      if (activeLibraryId) {
        queryParams.append("libraryId", activeLibraryId);
      }

      const res = await fetch(`/api/products?${queryParams.toString()}`, { signal: controller.signal });
      if (!res.ok) throw new Error("Fetch failed");
      
      const data = await res.json();

      if (requestVersion !== requestVersionRef.current) {
        return;
      }
      
      if (isFirstPage) {
        setItems(data.items);
      } else {
        setItems(prev => {
          const existingIds = new Set(prev.map(i => i.id));
          const newItems = data.items.filter((i: Product) => !existingIds.has(i.id));
          return [...prev, ...newItems];
        });
      }
      
      currentPageRef.current = targetPage;
      setPage(targetPage);
      setHasMore(data.hasMore);
      setTotalResults(data.total || 0);
    } catch (error) {
      if (!controller.signal.aborted && requestVersion === requestVersionRef.current) {
        console.error("Failed to fetch data", error);
      }
    } finally {
      if (requestVersion === requestVersionRef.current) {
        isFetchingRef.current = false;
        goodsRequestControllerRef.current = null;
        setIsLoading(false);
        setIsNextPageLoading(false);
      }
    }
  }, [debouncedSearch, selectedCategory, selectedStatus, selectedSupplier, sortBy, activeLibraryId, librariesLoaded]);

  // Fetch metadata once on mount
  useEffect(() => {
    // Categories
    fetch("/api/categories")
      .then(r => r.ok ? r.json() : [])
      .then(data => Array.isArray(data) ? setCategories(data) : setCategories([]))
      .catch(() => setCategories([]));
    
    // Suppliers (Permission based)
    const canReadSuppliers = hasPermission(user as SessionUser | null, "supplier:manage");
    if (canReadSuppliers) {
      fetch("/api/suppliers").then(r => r.ok && r.json()).then(setSuppliers).catch(() => {});
    }

  }, [user]);

  useEffect(() => {
    setItems([]);
    setSelectedIds([]);
    setTotalResults(0);
    setPage(1);
    currentPageRef.current = 1;
    setHasMore(Boolean(activeLibraryId));
    if (librariesLoaded && !activeLibraryId) setIsLoading(false);
    void fetchGoods(true);
    return () => {
      goodsRequestControllerRef.current?.abort();
      goodsRequestControllerRef.current = null;
      requestVersionRef.current += 1;
      isFetchingRef.current = false;
    };
  }, [fetchGoods, activeLibraryId, librariesLoaded]);

  // Infinite Scroll Observer
  useEffect(() => {
    if (!hasMore || isLoading || isNextPageLoading) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting && hasMore) {
          fetchGoods(false);
        }
      },
      { threshold: 0.1 }
    );

    if (observerTarget.current) {
      observer.observe(observerTarget.current);
    }

    return () => observer.disconnect();
  }, [hasMore, isLoading, isNextPageLoading, fetchGoods]);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          const st = window.pageYOffset || document.documentElement.scrollTop || 0;
          setShowScrollTop(st > 10);
          ticking = false;
        });
        ticking = true;
      }
    };
    
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.documentElement.scrollTo({ top: 0, behavior: "smooth" });
    document.body.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCreate = () => {
    setSelectedIds([]);
    setEditingProduct(undefined);
    setIsNewProductOpen(true);
  };

  const handleEdit = (product: Product) => {
    setSelectedIds([]);
    setEditingProduct(product);
    setIsNewProductOpen(true);
  };

  const handleDelete = (id: string, name: string) => {
    if (!activeLibraryId || !items.some(item => item.id === id && item.libraryId === activeLibraryId)) {
      showToast("商品与当前库不一致，请刷新页面后重试", "error");
      return;
    }
    setConfirmConfig({
      isOpen: true,
      title: "删除商品",
      message: user?.role === "SUPER_ADMIN"
        ? `确定删除商品 "${name}" 及所有用户、门店中的复制商品吗？历史交易记录保留。此操作不可恢复。`
        : `确定删除商品 "${name}" 及你名下的复制商品吗？历史交易记录保留。此操作不可恢复。`,
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/products?${new URLSearchParams({ id, libraryId: activeLibraryId })}`, {
            method: "DELETE",
          });
          const data = await res.json();
          if (res.ok) {
            showToast(data.message || "商品已删除", "success");
            fetchGoods();
            setConfirmConfig(prev => ({ ...prev, isOpen: false }));
          } else {
            showToast(data.error || "删除失败", "error");
          }
        } catch {
          showToast("删除请求失败", "error");
        }
      },
    });
  };

  const lastSelectedIdRef = useRef<string | null>(null);

  // Batch selection handlers with Shift range selection
  const toggleSelectProduct = useCallback((id: string, e?: React.MouseEvent) => {
    if (e?.shiftKey && lastSelectedIdRef.current) {
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }
      const allIds = items.map((p) => p.id);
      const lastIndex = allIds.indexOf(lastSelectedIdRef.current);
      const currentIndex = allIds.indexOf(id);

      if (lastIndex !== -1 && currentIndex !== -1) {
        const start = Math.min(lastIndex, currentIndex);
        const end = Math.max(lastIndex, currentIndex);
        const rangeIds = allIds.slice(start, end + 1);

        setSelectedIds((prev) => {
          const nextSet = new Set(prev);
          rangeIds.forEach((rangeId) => nextSet.add(rangeId));
          return Array.from(nextSet);
        });
        lastSelectedIdRef.current = id;
        return;
      }
    }

    setSelectedIds((prev) => {
      const isSelecting = !prev.includes(id);
      if (isSelecting) {
        lastSelectedIdRef.current = id;
        return [...prev, id];
      } else {
        lastSelectedIdRef.current = null;
        return prev.filter((item) => item !== id);
      }
    });
  }, [items]);

  const handleToggleSelectAll = useCallback(async () => {
    if (!activeLibraryId) return;
    const requestVersion = requestVersionRef.current;
    // If all possible matches are already selected, clear all
    if (selectedIds.length === totalResults && totalResults > 0) {
      setSelectedIds([]);
      return;
    }

    // Otherwise, fetch ALL matching IDs from the backend
    try {
      const queryParams = new URLSearchParams({
        search: debouncedSearch,
        category: selectedCategory,
        status: selectedStatus,
        supplierId: selectedSupplier,
        sortBy: sortBy,
        idsOnly: "true",
        includeShopOnly: "true",
        ...(activeLibraryId ? { libraryId: activeLibraryId } : {}),
      });


      const res = await fetch(`/api/products?${queryParams.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.ids && requestVersion === requestVersionRef.current) {
          setSelectedIds(data.ids);
        }
      } else {
        showToast("获取全选列表失败", "error");
      }
    } catch (error) {
      console.error("Failed to fetch all IDs:", error);
      showToast("网络请求失败", "error");
    }
  }, [selectedIds.length, totalResults, debouncedSearch, selectedCategory, selectedStatus, selectedSupplier, sortBy, activeLibraryId, showToast]);


  const handleBatchUpdate = async (updateData: { 
    categoryId?: string; 
    supplierId?: string; 
    isPublic?: boolean; 
    isDiscontinued?: boolean; 
    costPrice?: number;
    isShelfLife?: boolean;
    shelfLifeDays?: number;
  }) => {
    const count = selectedIds.length;
    try {
      const res = await fetch("/api/products/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: selectedIds,
          ...updateData
        })
      });

      if (res.ok) {
        showToast(`成功更新 ${count} 个商品`, "success");
        
        // 本地更新状态，避免全量刷新
        setItems(prev => prev.map(item => {
          if (selectedIds.includes(item.id)) {
            const newItem = { ...item, ...updateData };
            
            // 如果更新了分类，同步分类对象
            if (updateData.categoryId) {
              const cat = categories.find(c => c.id === updateData.categoryId);
              if (cat) newItem.category = cat;
            }
            
            // 如果更新了供应商，同步供应商对象
            if (updateData.supplierId) {
              const sup = suppliers.find(s => s.id === updateData.supplierId);
              if (sup) newItem.supplier = sup;
            }
            
            return newItem;
          }
          return item;
        }));
        
        setSelectedIds([]);
      } else {
        showToast("批量更新失败", "error");
      }
    } catch {
      showToast("批量更新请求失败", "error");
    }
  };

  const handleBatchBundleConfirm = async ({ isBundle, bundleItems }: { isBundle: boolean; bundleItems: BundleSubItem[] }) => {
    if (selectedIds.length === 0) return;
    try {
      const count = selectedIds.length;
      const res = await fetch("/api/products/batch", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ids: selectedIds,
          isBundle,
          bundleItems,
        }),
      });

      if (res.ok) {
        showToast(
          isBundle
            ? `已成功为 ${count} 件商品统一配置 ${bundleItems.length} 项发货配件！`
            : `已成功清空 ${count} 件商品的组合配置！`,
          "success"
        );
        setItems((prev) =>
          prev.map((item) => {
            if (selectedIds.includes(item.id)) {
              return {
                ...item,
                isBundle,
                bundleItems: isBundle ? bundleItems : [],
              };
            }
            return item;
          })
        );
        setSelectedIds([]);
        setIsBatchBundleOpen(false);
      } else {
        const data = await res.json().catch(() => null);
        showToast(data?.error || "批量配置配件失败", "error");
      }
    } catch {
      showToast("批量配置配件请求失败", "error");
    }
  };

  const handleBatchDelete = useCallback(() => {
    if (!activeLibraryId || selectedIds.length === 0) return;
    const count = selectedIds.length;
    setConfirmConfig({
      isOpen: true,
      title: "批量删除商品",
      message: user?.role === "SUPER_ADMIN"
        ? `确定删除选中的 ${count} 个商品及所有用户、门店中的复制商品吗？历史交易记录保留。此操作不可恢复。`
        : `确定删除选中的 ${count} 个商品及你名下的复制商品吗？历史交易记录保留。此操作不可恢复。`,
      onConfirm: async () => {
        try {
          const res = await fetch("/api/products/batch", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: selectedIds, libraryId: activeLibraryId }),
          });
          const data = await res.json();
          if (res.ok) {
            showToast(`已删除 ${data.count} 个商品、${data.copiedCount} 个复制商品及 ${data.shopProductCount} 个门店商品，历史交易记录已保留`, "success");
            fetchGoods();
            
            setSelectedIds([]);
            setConfirmConfig(prev => ({ ...prev, isOpen: false }));
          } else {
            showToast(data.error || "删除失败", "error");
          }
        } catch {
          showToast("请求失败", "error");
        }
      },
    });
  }, [selectedIds, showToast, user?.role, fetchGoods, activeLibraryId]);

  const handleSaveItem = async (data: Partial<Product>, galleryItems?: GalleryItem[]) => {
    try {
      const method = editingProduct ? "PUT" : "POST";
      const url = "/api/products";
      
      const normalizedData = editingProduct 
        ? { ...data, stock: 0 } 
        : { ...data, stock: 0, libraryId: activeLibraryId };
      const body = editingProduct ? { ...normalizedData, id: editingProduct.id } : normalizedData;

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const result = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(result?.error || "操作失败");
      }

      const product = result;
      
      // Handle gallery items persistence, especially for new products
      if (galleryItems && galleryItems.length > 0) {
        const tempItems = galleryItems.filter(item => item.id.startsWith('temp-'));
        if (tempItems.length > 0) {
          await fetch("/api/gallery", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              productId: product.id,
              urls: tempItems.map(item => ({
                url: item.url,
                thumbnailUrl: item.thumbnailUrl,
                type: item.type
              }))
            })
          });
        }
      }

      showToast(editingProduct ? "商品更新成功" : "商品创建成功", "success");
      setIsNewProductOpen(false);
      
      if (editingProduct) {
        // 静默更新本地数据，避免页面滚动到顶部
        setItems(prev => prev.map(item => item.id === product.id ? { ...item, ...product } : item));
      } else {
        // 新建商品：将其插入到列表最前面，避免全量刷新
        setItems(prev => [product, ...prev]);
        setTotalResults(prev => prev + 1);
        // 如果列表是按某种顺序排列的，且后端返回的数据可能不在首位，
        // 可以在一段时间后静默同步一次
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "请求失败";
      showToast(message, "error");
      throw error;
    }
  };
  // Sync URL filter to state on mount if needed, or just use state
  // For simplicity and unified UI, we prioritize local state controlled by dropdowns
  
  // No local sorting needed anymore, we trust server-side globally-sorted pagination
  const filteredGoods = items;

  const [exportProgress, setExportProgress] = useState<{ isOpen: boolean; current: number; total: number } | null>(null);
  const exportCancelledRef = useRef(false);

  const handleCancelExport = useCallback(() => {
    exportCancelledRef.current = true;
  }, []);

  const handleExport = useCallback(async () => {
    exportCancelledRef.current = false;
    try {
      let allGoods: Product[];

      if (selectedIds.length > 0) {
        // 有选中商品时，只导出选中的商品
        showToast(`正在导出 ${selectedIds.length} 件选中商品...`, "info");
        // 先用页面中已有的数据
        const selectedFromCurrent = items.filter(item => selectedIds.includes(item.id));
        const remainingIds = selectedIds.filter(id => !selectedFromCurrent.find(item => item.id === id));
        // 若有翻页后选中的商品不在当前页，批量拉取剩余的
        if (remainingIds.length > 0) {
          const res = await fetch(`/api/products?${new URLSearchParams({ ids: remainingIds.join(","), all: "true" }).toString()}`);
          if (!res.ok) throw new Error("获取选中商品数据失败");
          const data = await res.json();
          const extra: Product[] = Array.isArray(data.items) ? data.items : [];
          allGoods = [...selectedFromCurrent, ...extra];
        } else {
          allGoods = selectedFromCurrent;
        }
      } else {
        // 无选中时，导出所有符合当前筛选条件的商品
        showToast("正在获取主库商品数据...", "info");
        const queryParams = new URLSearchParams({
          page: "1",
          all: "true",
          search: debouncedSearch,
          category: selectedCategory,
          status: selectedStatus,
          supplier: selectedSupplier,
          sort: sortBy,
          ...(activeLibraryId && activeLibraryId !== "all" ? { libraryId: activeLibraryId } : {}),
        });
        const res = await fetch(`/api/products?${queryParams.toString()}`);
        if (!res.ok) throw new Error("获取商品数据失败");
        const data = await res.json();
        allGoods = Array.isArray(data.items) ? data.items : [];
      }

      if (allGoods.length === 0) {
        showToast("没有可导出的商品数据", "error");
        return;
      }

      // 按商品分类（种类）归类排序，未分类放在最后，同一分类内按商品名称排序
      allGoods.sort((a, b) => {
        const catA = (typeof a.category === "object" ? a.category?.name : a.category) || "未分类";
        const catB = (typeof b.category === "object" ? b.category?.name : b.category) || "未分类";
        if (catA !== catB) {
          if (catA === "未分类") return 1;
          if (catB === "未分类") return -1;
          return catA.localeCompare(catB, "zh-CN");
        }
        return (a.name || "").localeCompare(b.name || "", "zh-CN");
      });

      setExportProgress({ isOpen: true, current: 0, total: allGoods.length });

      const ExcelJS = (await import("exceljs")).default;
      const { saveAs } = await import("file-saver");
      
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Goods Manager";
      workbook.lastModifiedBy = "Goods Manager";
      workbook.created = new Date();
      workbook.modified = new Date();

      const worksheet = workbook.addWorksheet("商品库");

      const columnsConfig = [
        { header: "商品名称", key: "name", width: 36, align: "left" as const },
        { header: "主图", key: "image", width: 22, align: "center" as const },
        { header: "SKU/店内码", key: "sku", width: 22, align: "center" as const },
        { header: "分类", key: "category", width: 18, align: "center" as const },
        { header: "进货单价", key: "costPrice", width: 16, align: "center" as const, numFmt: "￥#,##0.00" },
        { header: "供应商", key: "supplier", width: 20, align: "center" as const },
        { header: "关联门店数", key: "shopCount", width: 14, align: "center" as const, numFmt: "#,##0" },
        { header: "公开状态", key: "isPublic", width: 14, align: "center" as const },
        { header: "生产状态", key: "isDiscontinued", width: 14, align: "center" as const },
        { header: "商品参数", key: "specs", width: 28, align: "left" as const },
        { header: "备注", key: "remark", width: 28, align: "left" as const },
        { header: "创建时间", key: "createdAt", width: 20, align: "center" as const },
      ];

      worksheet.columns = columnsConfig.map(c => ({ key: c.key, width: c.width }));

      // 表头样式
      const headerRow = worksheet.addRow(columnsConfig.map(c => c.header));
      headerRow.height = 30;
      headerRow.eachCell((cell) => {
        cell.font = { name: "微软雅黑", size: 11, bold: true, color: { argb: "FF1F2937" } };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF3F4F6" },
        };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFE5E7EB" } },
          bottom: { style: "medium", color: { argb: "FFD1D5DB" } },
          left: { style: "thin", color: { argb: "FFE5E7EB" } },
          right: { style: "thin", color: { argb: "FFE5E7EB" } },
        };
      });

      const rowElements: { g: Product; rowIndex: number }[] = [];
      let rowIndex = 2;
      for (const g of allGoods) {
        const categoryName = typeof g.category === "object" ? (g.category as Category).name : String(g.category || "未分类");
        const supplierName = g.supplier?.name || "未知供应商";
        const costPrice = typeof g.costPrice === "number" ? g.costPrice : 0;
        const shopCount = g.assignedShopIds?.length || 0;
        const createdAt = g.createdAt ? new Date(g.createdAt).toLocaleString() : "";
        let specString = "";
        if (g.specs && typeof g.specs === "object") {
          specString = Object.entries(g.specs)
            .map(([k, v]) => `${k}: ${v}`)
            .join("\n");
        }

        const row = worksheet.addRow({
          name: g.name || "",
          image: "",
          sku: g.sku || "",
          category: categoryName,
          costPrice,
          supplier: supplierName,
          shopCount,
          isPublic: g.isPublic ? "公开" : "私密",
          isDiscontinued: g.isDiscontinued ? "已停止生产" : "正常供应",
          specs: specString,
          remark: g.remark || "",
          createdAt,
        });

        row.height = 108;

        columnsConfig.forEach((col, colIdx) => {
          const cell = row.getCell(colIdx + 1);
          cell.font = { name: "微软雅黑", size: 10 };
          cell.alignment = {
            horizontal: col.align,
            vertical: "middle",
            wrapText: col.key === "name" || col.key === "remark" || col.key === "specs",
          };
          if (col.numFmt) {
            cell.numFmt = col.numFmt;
          }
          cell.border = {
            top: { style: "thin", color: { argb: "FFE5E7EB" } },
            bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
            left: { style: "thin", color: { argb: "FFE5E7EB" } },
            right: { style: "thin", color: { argb: "FFE5E7EB" } },
          };
        });

        rowElements.push({ g, rowIndex });
        rowIndex++;
      }

      // 并发分批抓取转码图片并驱动进度条更新
      let processedCount = 0;
      const concurrency = 6;
      for (let i = 0; i < rowElements.length; i += concurrency) {
        if (exportCancelledRef.current) {
          showToast("导出已取消", "info");
          return;
        }
        const chunk = rowElements.slice(i, i + concurrency);
        await Promise.all(
          chunk.map(async ({ g, rowIndex: rIdx }) => {
            if (g.image && !exportCancelledRef.current) {
              const imgResult = await loadAndConvertImageForExcel(g.image);
              if (imgResult && !exportCancelledRef.current) {
                const imageId = workbook.addImage({
                  buffer: imgResult.buffer,
                  extension: imgResult.extension,
                });

                const imgW = imgResult.width || 100;
                const imgH = imgResult.height || 100;
                const scale = Math.min(125 / imgW, 125 / imgH);
                const finalW = Math.round(imgW * scale);
                const finalH = Math.round(imgH * scale);

                const COL_WIDTH_PX = 176;
                const ROW_HEIGHT_PX = 144; // 108pt / 0.75
                const colOffset = Math.max(0, ((COL_WIDTH_PX - finalW) / 2) / COL_WIDTH_PX);
                const rowOffset = Math.max(0, ((ROW_HEIGHT_PX - finalH) / 2) / ROW_HEIGHT_PX);

                worksheet.addImage(imageId, {
                  tl: { col: 1 + colOffset, row: rIdx - 1 + rowOffset } as any,
                  ext: { width: finalW, height: finalH } as any,
                  editAs: "oneCell",
                });
              }
            }
            processedCount++;
            setExportProgress({ isOpen: true, current: processedCount, total: allGoods.length });
          })
        );
      }

      if (exportCancelledRef.current) {
        showToast("导出已取消", "info");
        return;
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const prefix = selectedIds.length > 0 ? `选中商品导出_` : `商品模板库导出_`;
      const filename = `${prefix}${new Date().toLocaleString("sv-SE", { hour12: false }).replace(" ", "_").replace(/:/g, "-")}.xlsx`;
      saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
      showToast(`已成功导出 ${allGoods.length} 条商品数据 (含主图)`, "success");
    } catch (error) {
      console.error("Export failed:", error);
      showToast("导出失败，请重试", "error");
    } finally {
      setExportProgress(null);
    }
  }, [debouncedSearch, selectedCategory, selectedStatus, selectedSupplier, sortBy, activeLibraryId, selectedIds, items, showToast]);


  const handleImport = async (data: Record<string, unknown>[] | Record<string, unknown[]>) => {
    if (!Array.isArray(data)) return;
    try {
      const res = await fetch("/api/products/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ products: data, libraryId: activeLibraryId }),
      });

      const resData = await res.json().catch(() => ({}));
      if (res.ok) {
        if (Array.isArray(resData?.errors) && resData.errors.length > 0) {
          setImportErrors(resData.errors.map((e: any) => `${e.sku ? `SKU ${e.sku}: ` : ''}${e.reason}`));
        }
        const summary = [
          resData?.successCount ? `新增/更新 ${resData.successCount} 条` : "",
          resData?.failCount ? `失败 ${resData.failCount} 条` : ""
        ].filter(Boolean).join("，");
        showToast(summary || "导入成功", resData?.failCount ? "info" : "success");
        setIsImportOpen(false);
        fetchGoods(true);
      } else {
        showToast(resData?.error || "导入失败", "error");
      }
    } catch {
      showToast("导入请求失败", "error");
    }
  };

  const refreshCategories = useCallback(async () => {
    try {
      const res = await fetch("/api/categories");
      const data = await res.json().catch(() => []);
      if (res.ok && Array.isArray(data)) {
        setCategories(data);
      }
    } catch (error) {
      console.error("Failed to refresh categories:", error);
    }
  }, []);

  const handleSyncStandaloneProducts = useCallback(async () => {
    try {
      setIsSyncingStandalone(true);
      const res = await fetch("/api/products/sync-shop-standalone", {
        method: "POST",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "同步失败", "error");
        return;
      }

      const synced = Number(data?.synced || 0);
      const scanned = Number(data?.scanned || 0);
      showToast(
        scanned > 0
          ? `已同步 ${synced} 条历史自建商品到主库`
          : "没有需要同步的历史自建商品",
        "success"
      );
      fetchGoods(true);
    } catch (error) {
      console.error("Failed to sync standalone shop products:", error);
      showToast("同步失败", "error");
    } finally {
      setIsSyncingStandalone(false);
    }
  }, [fetchGoods, showToast]);
  
  
  // Sync URL filter to state on mount if needed, or just use state
  // For simplicity and unified UI, we prioritize local state controlled by dropdowns
  
  // No local sorting needed anymore, we trust server-side globally-sorted pagination

  if (user && !isSuperAdmin) {
    return null;
  }

  return (
    <div className="space-y-4 pb-20 sm:space-y-5">
      {/* 1. 统一无图标大标题 + 操作栏 */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
            商品模板库
          </h1>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-[13px]">
            {isLoading ? "正在从数据库加载商品模板..." : "统一管理多商品库档案、SKU 编码与默认进货资料"}
          </p>
        </div>

        {canCreate ? (
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] sm:h-10 sm:w-auto sm:px-4"
              title="导出 Excel"
              aria-label="导出 Excel"
            >
              <Upload size={14.5} className="shrink-0 text-muted-foreground" />
              <span className="hidden sm:inline">导出</span>
            </button>

            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] sm:h-10 sm:w-auto sm:px-4"
              title="Excel 导入"
              aria-label="Excel 导入"
            >
              <Download size={14.5} className="shrink-0 text-muted-foreground" />
              <span className="hidden sm:inline">导入</span>
            </button>

            <button
              type="button"
              onClick={handleCreate}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-foreground px-3.5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black sm:h-10 sm:px-5"
            >
              <Plus size={15} />
              <span className="hidden sm:inline">新建商品</span>
              <span className="sm:hidden">新建</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* 2. 商品库切换分段胶囊 + 管理商品库 */}
      {(libraries.length > 1 || isSuperAdmin) ? (
        <div className="flex items-center justify-between gap-2.5">
          <div className="inline-flex h-10 max-w-full min-w-0 items-center gap-0.5 overflow-x-auto no-scrollbar rounded-full border border-black/8 bg-black/[0.03] p-[3px] dark:border-white/10 dark:bg-white/[0.04]">
            {libraries.map((lib) => {
              const active = activeLibraryId === lib.id;
              return (
                <button
                  key={lib.id}
                  type="button"
                  onClick={() => handleLibraryChange(lib.id)}
                  className={cn(
                    "inline-flex h-full shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold leading-none transition-colors sm:px-3.5",
                    active
                      ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                      : "text-muted-foreground hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06] dark:hover:text-white"
                  )}
                >
                  <span>{lib.name}</span>
                  {lib._count?.products !== undefined ? (
                    <span
                      className={cn(
                        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] font-bold leading-none tabular-nums transition-colors",
                        active
                          ? "bg-background/16 text-background dark:bg-black/10 dark:text-black/80"
                          : "bg-black/[0.05] text-muted-foreground/85 dark:bg-white/[0.07] dark:text-white/55"
                      )}
                    >
                      {lib._count.products}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {isSuperAdmin ? (
            <button
              type="button"
              onClick={() => setIsManageLibrariesOpen(true)}
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
              title="管理商品库"
            >
              <Settings size={14} className="shrink-0 text-muted-foreground" />
              <span className="hidden sm:inline">管理商品库</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* 3. 搜索与多维筛选栏（扁平直出，不套多余外框） */}
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:gap-2.5">
        <div className="relative min-w-0 flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            placeholder="搜索商品名称、SKU 编码或备注..."
            aria-label="搜索商品"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9.5 w-full rounded-full border border-black/10 bg-white pl-9.5 pr-9 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-foreground/30 dark:border-white/10 dark:bg-[#111622] dark:focus:border-white/25 sm:h-10 sm:text-[13px]"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="清空搜索"
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>

        <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 xl:flex xl:w-auto xl:items-center xl:gap-2">
          <div className="h-9.5 sm:h-10 xl:w-32">
            <CustomSelect
              value={selectedStatus}
              onChange={(val) => startTransition(() => setSelectedStatus(val))}
              options={[
                { value: "all", label: "所有状态" },
                { value: "public", label: "公开可见" },
                { value: "private", label: "隐藏不公开" },
                { value: "discontinued", label: "已停产商品" },
              ]}
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedStatus !== "all"
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20",
                isPending && "opacity-70"
              )}
            />
          </div>

          <div className="h-9.5 sm:h-10 xl:w-36">
            <CustomSelect
              value={selectedCategory}
              onChange={(val) => startTransition(() => setSelectedCategory(val))}
              onOpenChange={(open) => {
                if (open) {
                  void refreshCategories();
                }
              }}
              options={[
                { value: "all", label: "所有分类" },
                ...(Array.isArray(categories) ? categories.map((c) => ({ value: c.name, label: c.name })) : []),
              ]}
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedCategory !== "all"
                  ? "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20",
                isPending && "opacity-70"
              )}
            />
          </div>

          <div className="h-9.5 sm:h-10 xl:w-36">
            <CustomSelect
              value={selectedSupplier}
              onChange={(val) => startTransition(() => setSelectedSupplier(val))}
              options={[
                { value: "all", label: "所有供应商" },
                { value: "unknown", label: "未知供应商" },
                ...(Array.isArray(suppliers) ? suppliers.map((s) => ({ value: s.id, label: s.name })) : []),
              ]}
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedSupplier !== "all"
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20",
                isPending && "opacity-70"
              )}
            />
          </div>

          <div className="h-9.5 sm:h-10 xl:w-40">
            <CustomSelect
              value={sortBy}
              onChange={(val) => startTransition(() => setSortBy(val))}
              options={[
                { value: "sku-asc", label: "编号从小到大" },
                { value: "sku-desc", label: "编号从大到小" },
                { value: "createdAt-desc", label: "最新创建" },
                { value: "createdAt-asc", label: "最早创建" },
                { value: "name-asc", label: "名称 A-Z" },
              ]}
              searchable={false}
              align="right"
              matchTriggerWidth
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border border-black/10 bg-white px-3 text-xs font-bold text-foreground shadow-none transition-colors hover:border-black/20 truncate dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20",
                isPending && "opacity-70"
              )}
            />
          </div>
        </div>
      </div>

      {/* 4. 统计与视图切换 */}
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-xs tabular-nums text-muted-foreground sm:text-[13px]">
          共 <strong className="font-black text-foreground">{totalResults}</strong> 件商品
        </p>

        <div className="inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full border border-black/8 bg-black/[0.03] p-[3px] dark:border-white/10 dark:bg-white/[0.04]">
          <button
            type="button"
            onClick={() => setViewMode("card")}
            className={cn(
              "inline-flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-bold leading-none transition-colors",
              viewMode === "card"
                ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <LayoutGrid size={13} />
            <span>卡片视图</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("quickEdit")}
            className={cn(
              "inline-flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-bold leading-none transition-colors",
              viewMode === "quickEdit"
                ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <TableProperties size={13} />
            <span className="hidden sm:inline">快速编辑模式</span>
            <span className="sm:hidden">快速编辑</span>
          </button>
        </div>
      </div>

      {/* 5. 商品卡片网格或快速编辑子视图 */}
      {viewMode === "quickEdit" ? (
        <QuickEditTable
          items={items.map((item) => ({
            id: item.id,
            name: item.name,
            sku: item.sku,
            costPrice: item.costPrice,
            image: item.image,
            categoryName: item.category?.name,
          }))}
          onSaveItem={handleQuickSaveItem}
          onBatchSave={handleQuickBatchSave}
          isLoading={isLoading}
        />
      ) : isLoading && items.length === 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-3 xl:grid-cols-5">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => (
            <GoodsCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <div
          className={cn(
            "grid grid-cols-2 gap-3 transition-opacity sm:gap-5 lg:grid-cols-3 xl:grid-cols-5",
            isPending && "pointer-events-none opacity-60"
          )}
        >
          {filteredGoods.map((product, index) => (
            <GoodsCard
              key={product.id}
              product={{ ...product, stock: product.assignedShopIds?.length || 0 }}
              onEdit={canUpdate ? handleEdit : undefined}
              onDelete={canDelete ? handleDelete : undefined}
              lowStockThreshold={0}
              isSelected={selectedIds.includes(product.id)}
              anySelected={selectedIds.length > 0}
              onToggleSelect={toggleSelectProduct}
              priority={index < 4}
              stockTitle="关联门店"
              stockUnit="店"
              disableLowStockTone={true}
            />
          ))}
        </div>
      )}

      {/* 无限滚动哨兵 */}
      {filteredGoods.length > 0 ? (
        <div ref={observerTarget} className="mt-6 flex justify-center py-4">
          {isNextPageLoading ? (
            <div className="inline-flex items-center gap-2.5 rounded-full border border-black/8 bg-white px-5 py-2 text-xs font-semibold text-muted-foreground shadow-xs dark:border-white/10 dark:bg-[#111622]">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground" />
              <span>正在加载更多商品...</span>
            </div>
          ) : hasMore ? (
            <div className="invisible h-8" />
          ) : (
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground/60">
              <span className="h-1 w-1 rounded-full bg-current" />
              <span>已展示全部商品</span>
              <span className="h-1 w-1 rounded-full bg-current" />
            </div>
          )}
        </div>
      ) : null}

      {/* 空状态 */}
      {!isLoading && !isPending && filteredGoods.length === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center rounded-[28px] border border-dashed border-black/12 bg-white text-center dark:border-white/12 dark:bg-[#111622]">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-black/8 bg-black/[0.025] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
            <Search size={22} />
          </div>
          <h3 className="text-base font-bold text-foreground">未找到商品</h3>
          <p className="mt-1 text-xs text-muted-foreground">可尝试调整筛选条件或清空搜索关键词</p>
        </div>
      ) : null}

      <ImportModal 
        isOpen={isImportOpen} 
        onClose={() => setIsImportOpen(false)}
        onImport={handleImport}
        title="导入商品"
        description="支持通过 Excel 批量导入商品模板"
        templateFileName="商品导入模版.xlsx"
        templateData={[
          {
            "*商品名称": "示例商品1",
            "SKU/店内码": "EXAMPLE-001 (选填，留空自动生成)",
            "分类": "默认分类 (选填，留空归为其他分类)",
            "进货单价": 99.00,
            "供应商": "默认供应商",
            "商品图片": "https://example.com/main.jpg",
            "图库图片": "https://example.com/p1.jpg\nhttps://example.com/p2.jpg",
            "公开状态": "公开",
            "商品参数": "材质: 不锈钢\n规格: 100ml",
            "备注": "这是一条示例备注文本"
          }
        ]}
      />

      <ProductFormModal 
        key={editingProduct?.id || 'create'}
        isOpen={isNewProductOpen}
        onClose={() => setIsNewProductOpen(false)}
        onSubmit={handleSaveItem}
        initialData={editingProduct}
        defaultLibraryId={activeLibraryId}
        disableHistorySection={true}
        hideStockField={true}
        showJdSkuField={true}
        showMeituanSkuField={true}
      />

      
      <BatchEditModal 
        isOpen={isBatchEditOpen}
        onClose={() => setIsBatchEditOpen(false)}
        onConfirm={handleBatchUpdate}
        categories={categories}
        suppliers={suppliers}
        selectedCount={selectedIds.length}
      />

      <ConfirmModal 
        isOpen={confirmConfig.isOpen}
        onClose={() => setConfirmConfig(prev => ({ ...prev, isOpen: false }))}
        onConfirm={confirmConfig.onConfirm}
        message={confirmConfig.message}
        title={confirmConfig.title}
        confirmLabel={confirmConfig.confirmLabel || "确定"}
        variant={confirmConfig.variant || "warning"}
      />

      <ActionBar 
        selectedCount={selectedIds.length}
        totalCount={totalResults}
        onToggleSelectAll={handleToggleSelectAll}
        onClear={() => setSelectedIds([])}
        label="个商品"
        onDelete={handleBatchDelete}
        onEdit={() => setIsBatchEditOpen(true)}
        extraActions={[
          {
            label: "配配件",
            icon: <Boxes size={16} />,
            onClick: () => setIsBatchBundleOpen(true),
            title: "批量配置发货配件 (BOM)",
          },
        ]}
      />

      <BatchBundleModal
        isOpen={isBatchBundleOpen}
        onClose={() => setIsBatchBundleOpen(false)}
        onConfirm={handleBatchBundleConfirm}
        selectedCount={selectedIds.length}
        libraryId={activeLibraryId}
      />

      <ManageLibrariesModal
        isOpen={isManageLibrariesOpen}
        onClose={() => setIsManageLibrariesOpen(false)}
        libraries={libraries}
        onUpdate={fetchLibraries}
      />

      {/* 返回顶部与导入失败日志弹窗 */}
      {typeof document !== "undefined" && (showScrollTop || importErrors.length > 0) && createPortal(
        <>
          {showScrollTop ? (
            <button
              type="button"
              onClick={scrollToTop}
              aria-label="返回顶部"
              className="fixed bottom-24 right-4 z-9999 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-black/12 bg-white text-foreground shadow-lg transition-colors hover:bg-black/[0.04] dark:border-white/15 dark:bg-[#182032] dark:hover:bg-[#202a40] sm:bottom-12 sm:right-10"
            >
              <ArrowUp size={18} />
            </button>
          ) : null}

          {importErrors.length > 0 ? (
            <div className="fixed inset-0 z-60000 flex items-center justify-center p-4">
              <div
                className="fixed inset-0 bg-black/55 animate-modal-overlay"
                onClick={() => setImportErrors([])}
              />
              <div className="relative z-10 flex max-h-[82dvh] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl animate-modal-content dark:border-white/12 dark:bg-[#111622]">
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400">
                      <AlertCircle size={18} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-bold tracking-tight text-foreground">导入失败日志明细</h3>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                        共 {importErrors.length} 条记录未能成功导入
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportErrors([])}
                    aria-label="关闭弹窗"
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4 custom-scrollbar sm:px-6">
                  {importErrors.map((err, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 rounded-2xl border border-rose-500/18 bg-rose-500/[0.06] px-3.5 py-3 text-xs font-medium text-rose-700 dark:text-rose-300 sm:text-[13px]"
                    >
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 font-mono text-[10.5px] font-bold tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{err}</span>
                    </div>
                  ))}
                </div>

                <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(importErrors.join("\n"));
                      showToast("日志复制成功", "success");
                    }}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-foreground transition-colors hover:bg-black/[0.04] dark:border-white/12 dark:hover:bg-white/[0.06]"
                  >
                    <Copy size={14} />
                    <span>复制全部日志</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportErrors([])}
                    className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
                  >
                    关闭
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </>,
        document.body
      )}
      {exportProgress && (
        <ExportProgressModal
          isOpen={exportProgress.isOpen}
          current={exportProgress.current}
          total={exportProgress.total}
          title="正在生成商品库 Excel 数据包"
          subtitle="正在抓取转码商品主图并排版单元格，请稍候..."
          onCancel={handleCancelExport}
        />
      )}
    </div>
  );
}
