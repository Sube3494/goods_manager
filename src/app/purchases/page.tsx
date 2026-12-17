"use client";

import { useState, useEffect, useCallback, Suspense, useTransition, useRef } from "react";
import { Plus, ShoppingBag, Calendar, Trash2, Eye, Store, Package, Archive, Check, ArrowUp, X, FileSpreadsheet, FileText, Download, Loader2, CheckCircle2, BarChart3 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { PurchaseOrderModal } from "@/components/Purchases/PurchaseOrderModal";
import { PurchaseOverviewModal } from "@/components/Purchases/PurchaseOverviewModal";
import { PurchaseOrder, User as UserType } from "@/lib/types";
import { createPortal } from "react-dom";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { Pagination } from "@/components/ui/Pagination";
import { ActionBar } from "@/components/ui/ActionBar";
import { useUser } from "@/hooks/useUser";
import { hasPermission } from "@/lib/permissions";
import { SessionUser } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { PurchaseFilters } from "@/components/Purchases/PurchaseFilters";
import { PurchaseStatusBadge } from "@/components/Purchases/PurchaseStatusBadge";



import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { formatLocalDateTime } from "@/lib/dateUtils";
import { sortPurchaseItems } from "@/lib/pinyin";
import { isPurchaseStatusFilter, PurchaseStatusFilter } from "@/lib/purchases";
import { isAddressDisabled } from "@/lib/addressBook";

function sortPurchasesByRecency(items: PurchaseOrder[]) {
  return [...items].sort((a, b) => {
    const aTime = new Date(a.createdAt || a.date || 0).getTime();
    const bTime = new Date(b.createdAt || b.date || 0).getTime();
    return bTime - aTime;
  });
}

async function receivePurchase(id: string) {
  const response = await fetch(`/api/purchases/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Received" }),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data?.error || `入库失败: ${id}`);
  }
}

function formatPurchaseItemsSummary(purchase: PurchaseOrder) {
  const visibleItems = purchase.items.slice(0, 2);
  const totalQuantity = purchase.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  return {
    items: visibleItems.map((item) => ({
      key: item.id || item.shopProductId || item.productId || `${item.quantity}-${item.costPrice}`,
      name: item.shopProduct?.productName || item.shopProduct?.name || "未知商品",
      image: item.shopProduct?.image || "",
      quantity: item.quantity,
    })),
    hasMore: purchase.items.length > visibleItems.length,
    totalQuantity,
  };
}

function replaceCurrentSearch(pathname: string, params: URLSearchParams) {
  if (typeof window === "undefined") return;
  const query = params.toString();
  const nextUrl = query ? `${pathname}?${query}` : pathname;
  window.history.replaceState(null, "", nextUrl);
}

function formatCurrency(value: number) {
  return `¥${value.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function PurchasesTableSkeleton() {
  return (
    <div className="w-full divide-y divide-black/[0.06] dark:divide-white/[0.06]">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex items-center gap-4 px-4 py-4">
          <div className="flex w-10 justify-center">
            <div className="h-4.5 w-4.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
          <div className="flex w-10 justify-center">
            <div className="h-4 w-6 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
          <div className="flex w-28 justify-center">
            <div className="h-6 w-20 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
          <div className="flex flex-1 items-center gap-2.5">
            <div className="h-8 w-8 shrink-0 rounded-xl bg-black/[0.06] dark:bg-white/[0.08]" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-2/3 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
              <div className="h-2.5 w-1/3 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
            </div>
          </div>
          <div className="flex w-24 justify-end">
            <div className="h-4 w-16 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
          <div className="flex w-20 justify-center">
            <div className="h-6 w-14 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
          <div className="flex w-32 justify-center">
            <div className="h-3.5 w-24 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
          <div className="flex w-20 justify-center gap-2">
            <div className="h-7 w-7 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
            <div className="h-7 w-7 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PurchasesCardSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="space-y-3 rounded-[24px] border border-black/8 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#111622]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="h-4.5 w-4.5 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
              <div className="h-5 w-20 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
            </div>
            <div className="h-5 w-14 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
          <div className="flex items-center gap-3 pt-1">
            <div className="h-10 w-10 shrink-0 rounded-xl bg-black/[0.06] dark:bg-white/[0.08]" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-2/3 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
              <div className="h-3 w-1/3 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
            </div>
          </div>
          <div className="flex items-center justify-between border-t border-black/[0.06] pt-2.5 dark:border-white/[0.06]">
            <div className="h-4 w-24 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
            <div className="h-7 w-16 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
        </div>
      ))}
    </div>
  );
}

function PurchasesContent() {
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const { user } = useUser();
  const typedUser = user as unknown as UserType;
  const canCreate = hasPermission(user as SessionUser | null, "purchase:manage");
  const canEdit = canCreate; // For now assuming create permission allows editing drafts
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const [purchases, setPurchases] = useState<PurchaseOrder[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [exportTargetPO, setExportTargetPO] = useState<PurchaseOrder | undefined>(undefined);
  const [exportColumns, setExportColumns] = useState<string[]>([
    "shippingAddress", "shopName", "index", "image", "name", "sku", "price", "quantity", "subtotal"
  ]);
  const [overviewPurchases, setOverviewPurchases] = useState<PurchaseOrder[]>([]);
  const [editingPurchase, setEditingPurchase] = useState<PurchaseOrder | null>(null);


  const [detailReadOnly, setDetailReadOnly] = useState(false);
  const [costBackfillItemId, setCostBackfillItemId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<PurchaseStatusFilter>("Confirmed");
  const [shopFilter, setShopFilter] = useState<string>("All");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [receivingPurchaseId, setReceivingPurchaseId] = useState<string | null>(null);
  const [selectedPurchaseIds, setSelectedPurchaseIds] = useState<string[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [availableShops, setAvailableShops] = useState<string[]>([]);
  const [purchaseStats, setPurchaseStats] = useState({
    totalCount: 0,
    totalAmount: 0,
    receivedCount: 0,
    receivedAmount: 0,
    pendingCount: 0,
    pendingAmount: 0,
    shopCount: 0,
  });
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    onConfirm: () => void;
    message: string;
    title?: string;
    confirmLabel?: string;
    variant?: "primary" | "danger" | "warning" | "info" | "success";
  }>({
    isOpen: false,
    onConfirm: () => {},
    message: "",
    confirmLabel: "确定",
    variant: "warning",
  });
  const [exportProgress, setExportProgress] = useState<{
    isOpen: boolean;
    title: string;
    percentage: number;
    currentStepText: string;
  }>({
    isOpen: false,
    title: "",
    percentage: 0,
    currentStepText: "",
  });
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop || 0;
      setShowScrollTop(scrollTop > 240);
    };

    window.addEventListener("scroll", handleScroll, true);
    return () => window.removeEventListener("scroll", handleScroll, true);
  }, []);

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(currentPage),
        pageSize: String(pageSize),
        _ts: String(Date.now()),
      });
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (statusFilter !== "All") params.set("status", statusFilter);
      if (shopFilter !== "All") params.set("shop", shopFilter);

      const pRes = await fetch(`/api/purchases?${params.toString()}`, {
        cache: "no-store",
      });
      const data = await pRes.json().catch(() => ({}));

      if (!pRes.ok) {
        throw new Error(data?.error || "加载采购单失败");
      }
      const nextItems = Array.isArray(data) ? data : (data.items || []);
      setPurchases(sortPurchasesByRecency(nextItems));
      setTotalItems(Number(data.total || nextItems.length) || 0);
      setAvailableShops(Array.isArray(data.shops) ? data.shops.filter(Boolean) : []);
      if (data.stats && typeof data.stats === "object") {
        setPurchaseStats({
          totalCount: Number(data.stats.totalCount || 0),
          totalAmount: Number(data.stats.totalAmount || 0),
          receivedCount: Number(data.stats.receivedCount || 0),
          receivedAmount: Number(data.stats.receivedAmount || 0),
          pendingCount: Number(data.stats.pendingCount || 0),
          pendingAmount: Number(data.stats.pendingAmount || 0),
          shopCount: Number(data.stats.shopCount || 0),
        });
      }
    } catch (error) {
      console.error("Failed to fetch purchases data:", error);
      showToast("加载数据失败", "error");
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, pageSize, searchQuery, statusFilter, shopFilter, showToast]);

  // 1. Initial Data Fetch (Run only once on mount)
  useEffect(() => {
    fetchData(true);
  }, [fetchData]);

  // 2. Sync filter from URL on searchParams change
  useEffect(() => {
    const statusParam = searchParams.get('status');
    if (!statusParam) {
      setStatusFilter("Confirmed");
    } else {
      const normalizedStatus = statusParam === "Ordered" ? "Confirmed" : statusParam;
      if (isPurchaseStatusFilter(normalizedStatus)) {
        setStatusFilter(normalizedStatus);
      }
    }
  }, [searchParams]); 

  // 2. Auto-open detail if orderId in URL (Depends on purchases being loaded)
  useEffect(() => {
    const orderIdParam = searchParams.get('orderId');
    const costBackfillItemIdParam = String(searchParams.get('costItemId') || "").trim();
    const costBackfillMode = searchParams.get('costBackfill') === '1';
    if (!orderIdParam) {
      return;
    }
    const order = purchases.find(p => p.id === orderIdParam);
    const openTargetOrder = (target: PurchaseOrder) => {
      const handle = requestAnimationFrame(() => {
        setEditingPurchase(target);
        setDetailReadOnly(false);
        setCostBackfillItemId(costBackfillMode ? (costBackfillItemIdParam || null) : null);
        setIsModalOpen(true);
        const params = new URLSearchParams(searchParams);
        params.delete('orderId');
        params.delete('costItemId');
        params.delete('costBackfill');
        router.replace(`${pathname}?${params.toString()}`);
      });
      return () => cancelAnimationFrame(handle);
    };
    if (order) {
      return openTargetOrder(order);
    }
    let cancelled = false;
    const fetchTargetOrder = async () => {
      try {
        const res = await fetch(`/api/purchases?orderId=${encodeURIComponent(orderIdParam)}&pageSize=1`);
        const data = await res.json().catch(() => ({})) as { items?: PurchaseOrder[]; error?: string };
        if (!res.ok) {
          throw new Error(data?.error || "读取采购单失败");
        }
        const fetchedOrder = Array.isArray(data.items) ? data.items[0] : null;
        if (!fetchedOrder || cancelled) {
          return;
        }
        setPurchases((prev) => sortPurchasesByRecency([fetchedOrder, ...prev.filter((item) => item.id !== fetchedOrder.id)]));
        setEditingPurchase(fetchedOrder);
        setDetailReadOnly(false);
        setCostBackfillItemId(costBackfillMode ? (costBackfillItemIdParam || null) : null);
        setIsModalOpen(true);
        const params = new URLSearchParams(searchParams);
        params.delete('orderId');
        params.delete('costItemId');
        params.delete('costBackfill');
        router.replace(`${pathname}?${params.toString()}`);
      } catch (error) {
        console.error("Failed to fetch purchase order for auto-open:", error);
      }
    };
    void fetchTargetOrder();
    return () => {
      cancelled = true;
    };
  }, [searchParams, purchases, router, pathname]);


  const handleStatusFilterChange = (status: PurchaseStatusFilter) => {
    startTransition(() => {
      setStatusFilter(status);
    });
    
    const params = new URLSearchParams(searchParams);
    if (status === "Confirmed") {
      params.delete("status");
    } else {
      params.set("status", status);
    }
    replaceCurrentSearch(pathname, params);
  };

  const handleCreate = () => {
    setEditingPurchase(null);
    setDetailReadOnly(false);
    setCostBackfillItemId(null);
    setIsModalOpen(true);
  };



  const handleEdit = (po: PurchaseOrder) => {
    setEditingPurchase(po);
    setDetailReadOnly(false);
    setCostBackfillItemId(null);
    setIsModalOpen(true);
  };

  const handleReceive = (purchase: PurchaseOrder) => {
    if (!canEdit || receivingPurchaseId || purchase.status === "Received") return;

    setConfirmConfig({
      isOpen: true,
      title: "确认入库",
      message: "确认这张采购单的商品已到货并验收无误，立即入库吗？",
      confirmLabel: "确认入库",
      variant: "success",
      onConfirm: async () => {
        setReceivingPurchaseId(purchase.id);
        try {
          await receivePurchase(purchase.id);
          setPurchases((current) => current.map((item) => (
            item.id === purchase.id ? { ...item, status: "Received" } : item
          )));
          setSelectedPurchaseIds((current) => current.filter((id) => id !== purchase.id));
          showToast("采购单已入库", "success");
          void fetchData(true);
        } catch (error) {
          console.error("Receive purchase failed:", error);
          showToast(error instanceof Error ? error.message : "入库失败", "error");
        } finally {
          setReceivingPurchaseId(null);
        }
      },
    });
  };


  const handleDelete = async (id: string) => {
    const po = purchases.find(p => p.id === id);
    if (!po) return;

    const isReceived = po.status === "Received";
    
    let message = `确定要删除单号为 ${id} 的采购单吗？此操作将移除所有关联的采购项目，且不可恢复。`;
    if (isReceived) {
      message = `该采购单 [${id}] 已入库。删除时会同步回滚这张单带来的入库库存；如果这批货已经被后续出库或占用，系统会阻止删除。确定继续吗？`;
    }

    setConfirmConfig({
      isOpen: true,
      title: isReceived ? "删除已入库单据" : "删除采购单",
      message,
      confirmLabel: "确认删除",
      variant: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/purchases/${id}`, { method: "DELETE" });
          if (res.ok) {
            setPurchases(prev => prev.filter(p => p.id !== id));
            showToast("采购单已删除", "success");
            setIsModalOpen(false); // Close modal if delete was triggered from inside
          } else {
            const errData = await res.json().catch(() => ({}));
            showToast(errData.error || "删除失败", "error");
          }
        } catch (error) {
          console.error("Delete purchase failed:", error);
          showToast("网络错误", "error");
        }
      }
    });
  };





  const handleSave = async (data: Partial<PurchaseOrder>) => {
    try {
      const isEdit = !!editingPurchase;
      const url = isEdit ? `/api/purchases/${editingPurchase.id}` : "/api/purchases";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          costBackfillItemId
            ? {
                ...data,
                costBackfill: true,
                costBackfillItemId,
              }
            : data
        ),
      });

      if (res.ok) {
        const savedPO = await res.json();
        
        // 由于返回的数据可能没有经过 URL resolve，我们在这里执行一次静默获取或者手动维护状态
        // 为了保险起见（图片 resolve 等），我们使用显式的刷新，但采用不带 loading 的方式
        if (isEdit) {
            setPurchases(prev => sortPurchasesByRecency(prev.map(p => p.id === savedPO.id ? { ...p, ...savedPO } : p)));
        } else {
            setPurchases(prev => sortPurchasesByRecency([savedPO, ...prev.filter(p => p.id !== savedPO.id)]));
        }

        if (!isEdit) {
          setSearchQuery("");
          setStatusFilter("Confirmed");
          setShopFilter("All");
          setCurrentPage(1);

          const params = new URLSearchParams(searchParams);
          params.delete("status");
          replaceCurrentSearch(pathname, params);
        }
        
        if (isEdit) {
          // 编辑时再静默对齐一次后端返回，避免覆盖刚创建的新单
          setTimeout(() => {
             fetchData(true);
          }, 500);
        }
        
        const msg = isEdit ? "采购单已更新" : "采购单已创建";
        showToast(msg, "success");
        setCostBackfillItemId(null);
        setIsModalOpen(false);
      } else {
        const errorData = await res.json().catch(() => ({}));
        showToast(errorData?.error || "保存失败", "error");
      }
    } catch (error) {
      console.error("Purchase save failed:", error);
      showToast("网络错误", "error");
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const filteredPurchases = purchases;
  const paginatedPurchases = purchases;
  const selectedPurchases = purchases.filter((purchase) => selectedPurchaseIds.includes(purchase.id));

  const lastSelectedIdRef = useRef<string | null>(null);

  const togglePurchaseSelection = useCallback((id: string, e?: React.MouseEvent) => {
    if (e?.shiftKey && lastSelectedIdRef.current) {
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }
      const allIds = paginatedPurchases.map((p) => p.id);
      const lastIndex = allIds.indexOf(lastSelectedIdRef.current);
      const currentIndex = allIds.indexOf(id);

      if (lastIndex !== -1 && currentIndex !== -1) {
        const start = Math.min(lastIndex, currentIndex);
        const end = Math.max(lastIndex, currentIndex);
        const rangeIds = allIds.slice(start, end + 1);

        setSelectedPurchaseIds((prev) => {
          const nextSet = new Set(prev);
          rangeIds.forEach((rangeId) => nextSet.add(rangeId));
          return Array.from(nextSet);
        });
        lastSelectedIdRef.current = id;
        return;
      }
    }

    setSelectedPurchaseIds((prev) => {
      const isSelecting = !prev.includes(id);
      if (isSelecting) {
        lastSelectedIdRef.current = id;
        return [...prev, id];
      } else {
        lastSelectedIdRef.current = null;
        return prev.filter((item) => item !== id);
      }
    });
  }, [paginatedPurchases]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, shopFilter, pageSize]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handleBatchDelete = useCallback(() => {
    if (selectedPurchases.length === 0) return;

    const receivedCount = selectedPurchases.filter((purchase) => purchase.status === "Received").length;
    const message = receivedCount > 0
      ? `已选 ${selectedPurchases.length} 张采购单，其中 ${receivedCount} 张已入库。删除时会自动回滚这些单据带来的库存；若其中有商品已被后续出库或占用，对应单据会删除失败。确定继续吗？`
      : `确定删除已选中的 ${selectedPurchases.length} 张采购单吗？此操作不可恢复。`;

    setConfirmConfig({
      isOpen: true,
      title: "批量删除采购单",
      message,
      confirmLabel: "确认删除",
      variant: "danger",
      onConfirm: async () => {
        try {
          const results = await Promise.allSettled(
            selectedPurchases.map((purchase) =>
              fetch(`/api/purchases/${purchase.id}`, { method: "DELETE" }).then(async (res) => {
                if (!res.ok) {
                  const data = await res.json().catch(() => ({}));
                  throw new Error(data.error || `删除失败: ${purchase.id}`);
                }
                return purchase.id;
              })
            )
          );

          const successIds = results
            .filter((result): result is PromiseFulfilledResult<string> => result.status === "fulfilled")
            .map((result) => result.value);
          const failedCount = results.length - successIds.length;

          if (successIds.length > 0) {
            setPurchases((prev) => prev.filter((purchase) => !successIds.includes(purchase.id)));
            setSelectedPurchaseIds([]);
          }

          if (failedCount > 0) {
            showToast(`已删除 ${successIds.length} 张，失败 ${failedCount} 张`, "error");
          } else {
            showToast(`已删除 ${successIds.length} 张采购单`, "success");
          }
        } catch (error) {
          console.error("Batch delete purchases failed:", error);
          showToast("批量删除失败", "error");
        }
      }
    });
  }, [selectedPurchases, showToast]);

  const handleBatchReceive = useCallback(() => {
    if (selectedPurchases.length === 0) return;

    const eligiblePurchases = selectedPurchases.filter((purchase) => purchase.status !== "Received");
    const skippedCount = selectedPurchases.length - eligiblePurchases.length;

    if (eligiblePurchases.length === 0) {
      showToast("所选采购单都已经入库，无需重复操作", "info");
      return;
    }

    const message = skippedCount > 0
      ? `将批量入库 ${eligiblePurchases.length} 张采购单，另外 ${skippedCount} 张已入库会自动跳过。确定继续吗？`
      : `确定将已选中的 ${eligiblePurchases.length} 张采购单批量入库吗？`;

    setConfirmConfig({
      isOpen: true,
      title: "批量确认入库",
      message,
      confirmLabel: "确认入库",
      variant: "success",
      onConfirm: async () => {
        try {
          const results = await Promise.allSettled(
            eligiblePurchases.map(async (purchase) => {
              await receivePurchase(purchase.id);
              return purchase.id;
            })
          );

          const successIds = results
            .filter((result): result is PromiseFulfilledResult<string> => result.status === "fulfilled")
            .map((result) => result.value);
          const failedMessages = results
            .filter((result): result is PromiseRejectedResult => result.status === "rejected")
            .map((result) => result.reason instanceof Error ? result.reason.message : String(result.reason));

          if (successIds.length > 0) {
            setPurchases((prev) => sortPurchasesByRecency(
              prev.map((purchase) => (
                successIds.includes(purchase.id)
                  ? { ...purchase, status: "Received" }
                  : purchase
              ))
            ));
            setSelectedPurchaseIds([]);
            void fetchData(true);
          }

          if (failedMessages.length > 0) {
            showToast(`已入库 ${successIds.length} 张，失败 ${failedMessages.length} 张`, successIds.length > 0 ? "info" : "error");
            console.error("Batch receive purchase failures:", failedMessages);
            return;
          }

          showToast(
            skippedCount > 0
              ? `已入库 ${successIds.length} 张，跳过 ${skippedCount} 张已入库采购单`
              : `已成功入库 ${successIds.length} 张采购单`,
            "success"
          );
        } catch (error) {
          console.error("Batch receive purchases failed:", error);
          showToast("批量入库失败", "error");
        }
      }
    });
  }, [fetchData, selectedPurchases, showToast]);

async function loadAndConvertImageForExcel(imageUrl: string): Promise<{ buffer: ArrayBuffer; width: number; height: number; extension: "jpeg" | "png" } | null> {
  if (!imageUrl) return null;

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
          const width = img.width || 100;
          const height = img.height || 100;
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

          const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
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
          resolve(rawBuffer ? { buffer: rawBuffer, width: img.width || 100, height: img.height || 100, extension: "jpeg" } : null);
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

  const handleExportPdf = useCallback(
    async (
      specificPO?: PurchaseOrder,
      targets: PurchaseOrder[] = [],
      tableColumns: { key: string; header: string; width: number; align: "center" | "left" }[] = [],
      columnsToInclude: string[] = []
    ) => {
      setExportProgress({
        isOpen: true,
        title: "正在准备 A4 高清 PDF...",
        percentage: 10,
        currentStepText: "正在初始化 PDF 渲染引擎...",
      });

      try {
        const html2canvas = (await import("html2canvas")).default;
        const { jsPDF } = await import("jspdf");

        const now = new Date();
        const dateStr = `${now.toLocaleDateString("zh-CN")} ${now.toLocaleTimeString("zh-CN", { hour12: false })}`;
        const title = specificPO ? `采购单明细` : `进货汇总`;

        setExportProgress({
          isOpen: true,
          title: "正在计算排版与布局...",
          percentage: 20,
          currentStepText: "动态计算 A4 尺寸与分页...",
        });

        let displayAddress = "";
        if (columnsToInclude.includes("shippingAddress")) {
          if (specificPO) {
            displayAddress = specificPO.shippingAddress || "";
          } else if (targets.length > 0) {
            const activeAddresses = (typedUser?.shippingAddresses || []).filter((address) => !isAddressDisabled(address));
            const defaultAddr = activeAddresses.find((a) => a.isDefault)?.address || activeAddresses[0]?.address;
            displayAddress = targets[0].shippingAddress || defaultAddr || "";
          }
        }

        let displayShopName = "";
        if (columnsToInclude.includes("shopName")) {
          if (specificPO) {
            displayShopName = specificPO.shopName || "";
          } else if (targets.length > 0) {
            displayShopName = targets.map((t) => t.shopName).filter(Boolean).join(", ") || "";
          }
        }

        // 1. 获取用户在弹窗中实际勾选的字段
        const showIndex = tableColumns.some((c) => c.key === "index");
        const showImage = tableColumns.some((c) => c.key === "image");
        const showName = tableColumns.some((c) => c.key === "name");
        const showSku = tableColumns.some((c) => c.key === "sku");
        const showPrice = tableColumns.some((c) => c.key === "price");
        const showQty = tableColumns.some((c) => c.key === "quantity");
        const showSubtotal = tableColumns.some((c) => c.key === "subtotal");

        // 2. 平铺收集所有的商品数据行
        interface FlatItem {
          globalIndex: number;
          productName: string;
          sku: string;
          imageUrl: string | null;
          price: number;
          quantity: number;
          subtotal: number;
        }

        const flatItems: FlatItem[] = [];
        let globalIndex = 1;
        let totalQty = 0;
        let totalAmount = 0;

        for (const po of targets) {
          const sortedItems = sortPurchaseItems(
            po.items,
            (item) => (item.shopProductId ? item.shopProduct?.sku || "" : item.product?.sku || ""),
            (item) => item.shopProduct?.name || item.product?.name
          );

          for (const item of sortedItems) {
            const qty = item.quantity || 0;
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const price = (item as any).price || item.costPrice || item.shopProduct?.costPrice || item.product?.costPrice || 0;
            const subtotal = qty * price;
            totalQty += qty;
            totalAmount += subtotal;

            flatItems.push({
              globalIndex,
              productName: item.shopProduct?.name || item.product?.name || "未知商品",
              sku: item.shopProductId ? item.shopProduct?.sku || "" : item.product?.sku || "",
              imageUrl: item.shopProduct?.image || item.image || null,
              price,
              quantity: qty,
              subtotal,
            });
            globalIndex++;
          }
        }

        // 3. 智能计算极致紧凑的 A4 分页充实配额：
        const hasExtraAttributes = showName || showSku || showPrice || showQty || showSubtotal;
        const isGridCatalogMode = showImage && !hasExtraAttributes;
        const hasHeaderBanner = Boolean(displayAddress);

        let FIRST_PAGE_LIMIT = 5;
        let OTHER_PAGE_LIMIT = 6;

        if (isGridCatalogMode) {
          FIRST_PAGE_LIMIT = hasHeaderBanner ? 6 : 9;
          OTHER_PAGE_LIMIT = 9;
        } else if (!showImage) {
          FIRST_PAGE_LIMIT = hasHeaderBanner ? 13 : 16;
          OTHER_PAGE_LIMIT = 17;
        } else {
          // 带主图的详细卡片模式 (高度 130px)
          FIRST_PAGE_LIMIT = hasHeaderBanner ? 5 : 6;
          OTHER_PAGE_LIMIT = 6; // 续页最大装载 6 个，充实度达到 92%，消除底部大面积留白
        }

        const pagesData: FlatItem[][] = [];
        const remaining = [...flatItems];

        if (remaining.length > 0) {
          pagesData.push(remaining.splice(0, FIRST_PAGE_LIMIT));
        }
        while (remaining.length > 0) {
          pagesData.push(remaining.splice(0, OTHER_PAGE_LIMIT));
        }

        if (pagesData.length === 0) {
          pagesData.push([]);
        }

        const totalPages = pagesData.length;

        setExportProgress({
          isOpen: true,
          title: "正在预抓取商品图片...",
          percentage: 35,
          currentStepText: `共 ${flatItems.length} 项数据，准备抓取主图...`,
        });

        // 4. 创建离屏总容器
        const container = document.createElement("div");
        container.style.position = "absolute";
        container.style.left = "-9999px";
        container.style.top = "-9999px";
        container.style.display = "flex";
        container.style.flexDirection = "column";
        container.style.gap = "40px";
        container.style.backgroundColor = "#e5e7eb";

        const pageNodes: HTMLElement[] = [];

        for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
          const pageItems = pagesData[pageIdx];
          const isFirstPage = pageIdx === 0;
          const isLastPage = pageIdx === totalPages - 1;

          const pageDiv = document.createElement("div");
          pageDiv.style.width = "794px";
          pageDiv.style.minHeight = "1123px";
          pageDiv.style.height = "1123px"; // 固定精准 A4 比例
          pageDiv.style.padding = "36px 40px";
          pageDiv.style.boxSizing = "border-box";
          pageDiv.style.backgroundColor = "#ffffff";
          pageDiv.style.color = "#111827";
          pageDiv.style.position = "relative";
          pageDiv.style.display = "flex";
          pageDiv.style.flexDirection = "column";
          pageDiv.style.fontFamily = "system-ui, -apple-system, sans-serif";

          let html = ``;

          if (isFirstPage) {
            html += `
              <div style="width: 100%; text-align: center; margin-bottom: 20px; box-sizing: border-box;">
                <h1 style="font-size: 24px; font-weight: 800; margin: 0 auto 6px auto; color: #111827; letter-spacing: -0.5px; line-height: 1.3; text-align: center;">${title}</h1>
                <p style="font-size: 12px; color: #64748b; margin: 0; text-align: center;">生成时间：${dateStr}</p>
              </div>
            `;

            if (displayAddress) {
              html += `
                <div style="width: 100%; background-color: #fef2f2; border: 1.5px solid #fecaca; border-radius: 12px; padding: 12px 16px; margin-bottom: 16px; box-sizing: border-box;">
                  <p style="font-size: 15px; font-weight: 800; color: #dc2626; margin: 0; text-align: center; line-height: 1.4; word-break: break-all; width: 100%;">收货地址：${displayAddress}</p>
                </div>
              `;
            }
          } else {
            html += `
              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; border-bottom: 2px solid #111827; padding-bottom: 8px;">
                <h2 style="font-size: 15px; font-weight: 800; margin: 0; color: #111827;">${title} (续页)</h2>
                <span style="font-size: 11px; color: #6b7280;">${dateStr}</span>
              </div>
            `;
          }

          // ── 模式 1：网格大图画册模式 (一排 3 个，编号与信息在图片下方) ──
          if (isGridCatalogMode) {
            html += `
              <div style="flex: 1; display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px 16px; align-content: start;">
            `;

            for (const rowItem of pageItems) {
              html += `
                <div style="border: 1.5px solid #cbd5e1; border-radius: 16px; padding: 14px; background-color: #ffffff; display: flex; flex-direction: column; align-items: center; text-align: center; box-shadow: 0 2px 5px rgba(0,0,0,0.03);">
                  <!-- 200px 超大图展示区 -->
                  <div style="width: 200px; height: 200px; border-radius: 12px; overflow: hidden; border: 1.5px solid #cbd5e1; background-color: #f8fafc; margin-bottom: 10px; display: flex; align-items: center; justify-content: center; shrink-0;">
                    ${
                      rowItem.imageUrl
                        ? `<img src="${rowItem.imageUrl}" style="width: 100%; height: 100%; object-fit: cover;" />`
                        : `<span style="color: #64748b; font-size: 12px; font-weight: 700;">无主图</span>`
                    }
                  </div>

                  <!-- 图片下方：编号 + 名称 + SKU -->
                  <div style="display: flex; flex-direction: column; align-items: center; gap: 4px; width: 100%;">
                    ${
                      showIndex
                        ? `
                          <div style="width: 28px; height: 28px; flex-shrink: 0; display: flex; align-items: center; justify-content: center; margin-bottom: 2px;">
                            <svg width="28" height="28" viewBox="0 0 28 28" style="display: block;">
                              <circle cx="14" cy="14" r="12.5" fill="#f1f5f9" stroke="#64748b" stroke-width="1.2" />
                              <text x="14" y="14.5" text-anchor="middle" dominant-baseline="central" fill="#0f172a" font-size="12" font-weight="700" font-family="system-ui, -apple-system, sans-serif">
                                ${rowItem.globalIndex}
                              </text>
                            </svg>
                          </div>
                        `
                        : ""
                    }

                    ${
                      showName
                        ? `<div style="font-size: 14px; font-weight: 700; color: #09090b; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; word-break: break-all;">${rowItem.productName}</div>`
                        : ""
                    }

                    ${
                      showSku && rowItem.sku
                        ? (() => {
                            const textStr = String(rowItem.sku);
                            const skuW = Math.max(48, textStr.length * 8 + 14);
                            return `
                              <div style="margin-top: 2px;">
                                <svg width="${skuW}" height="22" viewBox="0 0 ${skuW} 22" style="display: block;">
                                  <rect x="0.5" y="0.5" width="${skuW - 1}" height="21" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1" />
                                  <text x="${skuW / 2}" y="11.5" text-anchor="middle" dominant-baseline="central" fill="#0f172a" font-size="11" font-weight="700" font-family="system-ui, -apple-system, sans-serif">
                                    ${textStr}
                                  </text>
                                </svg>
                              </div>
                            `;
                          })()
                        : ""
                    }
                  </div>
                </div>
              `;
            }

            html += `</div>`;
          } else {
            // ── 模式 2：详细采购卡片列表 / 模式 3：标准文本列表 ──
            html += `<div style="flex: 1; display: flex; flex-direction: column; gap: 14px; overflow: hidden;">`;

            for (const rowItem of pageItems) {
              html += `
                <div style="border: 1.5px solid #cbd5e1; border-radius: 14px; padding: 14px 16px; background-color: #ffffff; display: flex; gap: 16px; align-items: center; box-shadow: 0 2px 4px rgba(0,0,0,0.04);">
                  <!-- 最左侧：序号圆形徽章 -->
                  ${
                    showIndex
                      ? `
                        <div style="width: 32px; height: 32px; min-width: 32px; flex-shrink: 0; display: flex; align-items: center; justify-content: center;">
                          <svg width="32" height="32" viewBox="0 0 32 32" style="display: block;">
                            <circle cx="16" cy="16" r="14.5" fill="#f1f5f9" stroke="#64748b" stroke-width="1.2" />
                            <text x="16" y="16.5" text-anchor="middle" dominant-baseline="central" fill="#0f172a" font-size="13" font-weight="700" font-family="system-ui, -apple-system, sans-serif">
                              ${rowItem.globalIndex}
                            </text>
                          </svg>
                        </div>
                      `
                      : ""
                  }

                  <!-- 中间：图片 -->
                  ${
                    showImage
                      ? `
                        <div style="width: 104px; height: 104px; min-width: 104px; border-radius: 10px; overflow: hidden; border: 1.5px solid #cbd5e1; background-color: #f8fafc; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                          ${
                            rowItem.imageUrl
                              ? `<img src="${rowItem.imageUrl}" style="width: 100%; height: 100%; object-fit: cover;" />`
                              : `<span style="color: #64748b; font-size: 11px; font-weight: 700;">无主图</span>`
                          }
                        </div>
                      `
                      : ""
                  }
                  
                  <!-- 右侧详情区 -->
                  ${
                    showName || showSku || showPrice || showQty || showSubtotal
                      ? `
                        <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px;">
                          ${
                            showName
                              ? `
                                <h3 style="font-size: 16px; font-weight: 800; color: #09090b; margin: 0; line-height: 1.35; word-break: break-all;">
                                  ${rowItem.productName}
                                </h3>
                              `
                              : ""
                          }

                          ${
                            showSku && rowItem.sku
                              ? (() => {
                                  const textStr = String(rowItem.sku);
                                  const skuBadgeW = Math.max(50, textStr.length * 8.5 + 16);
                                  const labelW = 76;
                                  const totalW = labelW + skuBadgeW;
                                  return `
                                    <div style="height: 22px; margin-top: 1px;">
                                      <svg width="${totalW}" height="22" viewBox="0 0 ${totalW} 22" style="display: block;">
                                        <text x="0" y="11.5" dominant-baseline="central" fill="#334155" font-size="12" font-weight="600" font-family="system-ui, -apple-system, sans-serif">SKU / 编码:</text>
                                        <rect x="${labelW + 0.5}" y="0.5" width="${skuBadgeW - 1}" height="21" rx="5" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1" />
                                        <text x="${labelW + skuBadgeW / 2}" y="11.5" text-anchor="middle" dominant-baseline="central" fill="#0f172a" font-size="12" font-weight="700" font-family="system-ui, -apple-system, sans-serif">
                                          ${textStr}
                                        </text>
                                      </svg>
                                    </div>
                                  `;
                                })()
                              : ""
                          }

                          ${
                            showPrice || showQty || showSubtotal
                              ? `
                                <div style="display: flex; gap: 24px; align-items: center; margin-top: 2px; padding-top: 8px; border-top: 1.5px dashed #cbd5e1;">
                                  ${showPrice ? `<div style="font-size: 13px; color: #334155; font-weight: 600;">进货单价: <strong style="color: #0f172a; font-size: 14px; font-weight: 800;">¥${rowItem.price.toFixed(2)}</strong></div>` : ""}
                                  ${showQty ? `<div style="font-size: 13px; color: #334155; font-weight: 600;">采购数量: <strong style="font-size: 17px; color: #1d4ed8; font-weight: 800;">${rowItem.quantity}</strong></div>` : ""}
                                  ${showSubtotal ? `<div style="font-size: 13px; color: #047857; font-weight: 600; margin-left: auto;">小计: <strong style="font-size: 18px; font-weight: 800;">¥${rowItem.subtotal.toFixed(2)}</strong></div>` : ""}
                                </div>
                              `
                              : ""
                          }
                        </div>
                      `
                      : ""
                  }
                </div>
              `;
            }

            html += `</div>`;
          }

          // 如果是最后一页，追加底部总计卡片
          if (isLastPage && (showQty || showSubtotal)) {
            html += `
              <div style="margin-top: 12px; background-color: #f8fafc; border: 2px solid #94a3b8; border-radius: 12px; padding: 12px 18px; display: flex; justify-content: space-between; align-items: center;">
                <span style="font-size: 14px; font-weight: 800; color: #0f172a;">全单采购汇总合计：</span>
                <div style="display: flex; gap: 24px; align-items: center;">
                  ${showQty ? `<span style="font-size: 13px; color: #334155; font-weight: 700;">总数量: <strong style="font-size: 17px; color: #0f172a; font-weight: 800;">${totalQty}</strong> 件</span>` : ""}
                  ${showSubtotal ? `<span style="font-size: 13px; color: #047857; font-weight: 700;">总金额: <strong style="font-size: 19px; font-weight: 800;">¥${totalAmount.toFixed(2)}</strong></span>` : ""}
                </div>
              </div>
            `;
          }

          // 5. 页脚页码 (已移除 'Goods Manager 采购打印单' 文本)
          html += `
            <div style="margin-top: auto; padding-top: 12px; border-top: 1px solid #e5e7eb; text-align: center; font-size: 10px; color: #9ca3af;">
              第 ${pageIdx + 1} 页 / 共 ${totalPages} 页
            </div>
          `;

          pageDiv.innerHTML = html;
          container.appendChild(pageDiv);
          pageNodes.push(pageDiv);
        }

        document.body.appendChild(container);

        setExportProgress({
          isOpen: true,
          title: "正在处理网页实物图片...",
          percentage: 50,
          currentStepText: "等待跨域与离屏图片加裁完成...",
        });

        // 等待所有页面上的图片全部加载完成
        const images = Array.from(container.querySelectorAll("img"));
        await Promise.all(
          images.map((img) => {
            if (img.complete) return Promise.resolve();
            return new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
            });
          })
        );

        // 6. 逐页生成高清 Image 拼接导出 PDF
        const pdf = new jsPDF("p", "mm", "a4");

        for (let i = 0; i < pageNodes.length; i++) {
          const pagePercent = 60 + Math.round(((i + 1) / pageNodes.length) * 35);
          setExportProgress({
            isOpen: true,
            title: "正在生成 2X 4K 高清离屏页面...",
            percentage: pagePercent,
            currentStepText: `正在渲染 Canvas 第 ${i + 1}/${pageNodes.length} 页...`,
          });

          const canvas = await html2canvas(pageNodes[i], {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: "#ffffff",
          });

          const imgData = canvas.toDataURL("image/jpeg", 0.95);
          if (i > 0) {
            pdf.addPage();
          }
          pdf.addImage(imgData, "JPEG", 0, 0, 210, 297);
        }

        document.body.removeChild(container);

        setExportProgress({
          isOpen: true,
          title: "PDF 打包成功！",
          percentage: 100,
          currentStepText: "准备就绪，即将开始下载文件...",
        });

        const timestamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
        const filename = `${title}_${timestamp}.pdf`;
        pdf.save(filename);

        setTimeout(() => {
          setExportProgress((prev) => ({ ...prev, isOpen: false }));
        }, 800);

        showToast(specificPO ? `已导出标准 A4 PDF 单据` : `已成功导出 ${targets.length} 张 A4 PDF 采购单`, "success");
      } catch (error) {
        console.error("PDF export failed:", error);
        setExportProgress((prev) => ({ ...prev, isOpen: false }));
        showToast("生成 PDF 失败，请稍后重试", "error");
      }
    },
    [typedUser?.shippingAddresses, showToast]
  );

  const handleExport = useCallback(async (specificPO?: PurchaseOrder, columnsToInclude: string[] = exportColumns, format: "excel" | "pdf" = "excel") => {
    // 过滤得到需要的表格列 (商品名称改为居中对齐)
    const tableColumns = [
      { key: "index", header: "序号", width: 8, align: "center" as const },
      { key: "image", header: "商品图片", width: 18, align: "center" as const },
      { key: "name", header: "商品名称", width: 35, align: "center" as const },
      { key: "sku", header: "货品编码", width: 18, align: "center" as const },
      { key: "price", header: "单价", width: 12, align: "center" as const },
      { key: "quantity", header: "数量", width: 12, align: "center" as const },
      { key: "subtotal", header: "小计", width: 15, align: "center" as const },
    ].filter(col => columnsToInclude.includes(col.key));

    const targets = specificPO ? [specificPO] : filteredPurchases;

    if (targets.length === 0) {
      showToast("没有可导出的采购记录", "error");
      return;
    }

    if (tableColumns.length === 0) {
      showToast("请至少选择一个表格列属性导出", "warning");
      return;
    }

    if (format === "pdf") {
      await handleExportPdf(specificPO, targets, tableColumns, columnsToInclude);
      return;
    }

    setExportProgress({
      isOpen: true,
      title: "正在构建 Excel 工作表...",
      percentage: 15,
      currentStepText: "正在初始化 ExcelJS 绘图引擎...",
    });

    try {
      const ExcelJS = (await import("exceljs")).default;
      const { saveAs } = await import("file-saver");
      
      const workbook = new ExcelJS.Workbook();
      
      // 添加工作簿元数据，提升文件受信任度，避免编辑限制
      workbook.creator = "Goods Manager";
      workbook.lastModifiedBy = "Goods Manager";
      workbook.created = new Date();
      workbook.modified = new Date();
      
      const worksheet = workbook.addWorksheet("明细");
      
      const now = new Date();
      const dateStr = `${now.toLocaleDateString("zh-CN")} ${now.toLocaleTimeString("zh-CN", { hour12: false })}`;
      const title = specificPO ? `采购单明细` : `进货汇总`;
      
      // 动态计算列总数和字母索引
      const totalCols = tableColumns.length;
      const lastColLetter = String.fromCharCode(65 + Math.max(0, totalCols - 1));

      // 添加标题行
      worksheet.addRow([`${title} — ${dateStr}`]);
      worksheet.mergeCells(`A1:${lastColLetter}1`);
      worksheet.getCell('A1').font = { size: 14, bold: true };
      worksheet.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
      
      // 添加收货地址
      let displayAddress = "";
      if (columnsToInclude.includes("shippingAddress")) {
        if (specificPO) {
          displayAddress = specificPO.shippingAddress || "";
        } else if (targets.length > 0) {
          const activeAddresses = (typedUser?.shippingAddresses || []).filter((address) => !isAddressDisabled(address));
          const defaultAddr = activeAddresses.find(a => a.isDefault)?.address || activeAddresses[0]?.address;
          displayAddress = targets[0].shippingAddress || defaultAddr || "";
        }
      }

      if (displayAddress) {
        worksheet.addRow([`收货地址：${displayAddress}`]);
        const addrRowIdx = worksheet.rowCount;
        worksheet.mergeCells(`A${addrRowIdx}:${lastColLetter}${addrRowIdx}`);
        const addressCell = worksheet.getCell(`A${addrRowIdx}`);
        addressCell.font = { size: 14, bold: true, color: { argb: 'FFFF0000' } }; 
        addressCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: false };
        worksheet.getRow(addrRowIdx).height = 25;
      }

      // 添加空行
      worksheet.addRow([]);
      
      // 添加表头
      const headers = tableColumns.map(col => col.header);
      const headerRow = worksheet.addRow(headers);
      headerRow.font = { bold: true };
      headerRow.alignment = { horizontal: 'center', vertical: 'middle' };
      
      // 设置列宽
      tableColumns.forEach((col, idx) => {
        worksheet.getColumn(idx + 1).width = col.width;
      });
      
      let globalIndex = 1;
      let currentRowIndex = worksheet.rowCount + 1; // 动态计算下一个数据行的起始索引
      let totalQty = 0;
      let totalAmount = 0;

      const totalItemsCount = targets.reduce((sum, t) => sum + t.items.length, 0);
      let processedItemCount = 0;
      
      for (const po of targets) {
        const sortedItems = sortPurchaseItems(
            po.items,
            item => item.shopProductId ? (item.shopProduct?.sku || "") : (item.product?.sku || ""),
            item => item.shopProduct?.name || item.product?.name
        );
        for (const item of sortedItems) {
          processedItemCount++;
          const percent = 20 + Math.round((processedItemCount / totalItemsCount) * 65);
          setExportProgress({
            isOpen: true,
            title: "正在转换导出数据...",
            percentage: percent,
            currentStepText: `正在转码图片与表格单元格 (${processedItemCount}/${totalItemsCount})...`,
          });

          const qty = item.quantity || 0;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const price = (item as any).price || item.costPrice || item.shopProduct?.costPrice || item.product?.costPrice || 0;
          const subtotal = qty * price;

          totalQty += qty;
          totalAmount += subtotal;

          // ── 第一步：预取图片并转码为标准 JPEG/PNG，用于动态行高与兼容 Excel 显示 ──
          const hasImageColumn = columnsToInclude.includes("image");
          const imageUrl = item.shopProduct?.image || item.image;
          let imageBuffer: ArrayBuffer | null = null;
          let imageExtension: "jpeg" | "png" = "jpeg";
          let imgW = 0;
          let imgH = 0;

          if (hasImageColumn && imageUrl) {
            const converted = await loadAndConvertImageForExcel(imageUrl);
            if (converted) {
              imageBuffer = converted.buffer;
              imageExtension = converted.extension;
              imgW = converted.width;
              imgH = converted.height;
            }
          }

          const COL_WIDTH_PX = 135;
          const IMG_MAX_W = 125;
          const MIN_ROW_H = hasImageColumn ? 80 : 30; // 如果没有图片，行高为较扁平紧凑的 30 磅
          const MAX_ROW_H = 200;
          const PADDING_PX = 12;

          let rowHeightPts = MIN_ROW_H;
          let finalW = IMG_MAX_W;
          let finalH = IMG_MAX_W;

          if (hasImageColumn && imgW > 0 && imgH > 0) {
            const scale = IMG_MAX_W / imgW;
            finalW = imgW * scale;
            finalH = imgH * scale;
            rowHeightPts = Math.round((finalH + PADDING_PX) * 0.75);
            rowHeightPts = Math.max(MIN_ROW_H, Math.min(MAX_ROW_H, rowHeightPts));
          }

          // ── 第二步：组装数据项 ──
          const rowData = tableColumns.map(col => {
            if (col.key === "index") return globalIndex;
            if (col.key === "image") return ""; // 占位符
            if (col.key === "name") return item.shopProduct?.name || item.product?.name || "未知商品";
            if (col.key === "sku") return item.shopProductId ? (item.shopProduct?.sku || "") : (item.product?.sku || "");
            if (col.key === "price") return price;
            if (col.key === "quantity") return qty;
            if (col.key === "subtotal") {
              const priceIdx = tableColumns.findIndex(c => c.key === "price");
              const qtyIdx = tableColumns.findIndex(c => c.key === "quantity");
              if (priceIdx !== -1 && qtyIdx !== -1) {
                const priceColLetter = String.fromCharCode(65 + priceIdx);
                const qtyColLetter = String.fromCharCode(65 + qtyIdx);
                return { formula: `${priceColLetter}${currentRowIndex}*${qtyColLetter}${currentRowIndex}`, result: subtotal };
              }
              return subtotal;
            }
            return "";
          });

          globalIndex++;

          const row = worksheet.addRow(rowData);
          row.height = rowHeightPts;
          row.alignment = { vertical: 'middle', wrapText: true };

          // 设置对齐方式与格式化
          tableColumns.forEach((col, idx) => {
            const cell = worksheet.getCell(`${String.fromCharCode(65 + idx)}${currentRowIndex}`);
            cell.alignment = { 
              horizontal: col.align, 
              vertical: 'middle',
              wrapText: col.key === "name" 
            };
            
            if (col.key === "price" || col.key === "subtotal") {
              cell.numFmt = '¥#,##0.00';
            }
          });

          // ── 第三步：将图片插入对应列 ──
          if (hasImageColumn && imageBuffer) {
            const imageIdx = tableColumns.findIndex(c => c.key === "image");
            if (imageIdx !== -1) {
              try {
                const imageId = workbook.addImage({
                  buffer: imageBuffer,
                  extension: imageExtension,
                });

                const cellHeightPx = rowHeightPts / 0.75;
                const colOffset = ((COL_WIDTH_PX - finalW) / 2) / COL_WIDTH_PX;
                const rowOffset = ((cellHeightPx - finalH) / 2) / cellHeightPx;

                worksheet.addImage(imageId, {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  tl: { col: imageIdx + colOffset, row: currentRowIndex - 1 + rowOffset } as any,
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  ext: { width: finalW, height: finalH } as any,
                  editAs: 'oneCell',
                });
              } catch (imgErr) {
                console.error("Failed to insert image into worksheet", imgErr);
              }
            }
          }

          currentRowIndex++;
        }
      }
      
      const lastDataRow = currentRowIndex - 1;

      // ── 第四步：添加总计行 ──
      if (totalCols > 0) {
        const totalRowData = tableColumns.map((col, idx) => {
          if (col.key === "name") return "总计";
          if (col.key === "quantity") {
            const colLetter = String.fromCharCode(65 + idx);
            return lastDataRow >= 4 ? { formula: `SUM(${colLetter}4:${colLetter}${lastDataRow})`, result: totalQty } : totalQty;
          }
          if (col.key === "subtotal") {
            const colLetter = String.fromCharCode(65 + idx);
            return lastDataRow >= 4 ? { formula: `SUM(${colLetter}4:${colLetter}${lastDataRow})`, result: totalAmount } : totalAmount;
          }
          return "";
        });

        if (!tableColumns.some(c => c.key === "name")) {
          totalRowData[0] = "总计";
        }

        const totalRow = worksheet.addRow(totalRowData);
        totalRow.font = { bold: true };
        totalRow.height = 35;
        
        tableColumns.forEach((col, idx) => {
          const cell = worksheet.getCell(`${String.fromCharCode(65 + idx)}${currentRowIndex}`);
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
          if (col.key === "subtotal") {
            cell.numFmt = '¥#,##0.00';
          }
        });
      }
      
      // 样式边框应用
      worksheet.eachRow((row, rowNumber) => {
        row.eachCell((cell) => {
          cell.font = { ...cell.font, name: '微软雅黑' };
          if (rowNumber > 2) {
            cell.border = {
              top: {style:'thin'},
              left: {style:'thin'},
              bottom: {style:'thin'},
              right: {style:'thin'}
            };
          }
        });
      });
      
      setExportProgress({
        isOpen: true,
        title: "Excel 打包成功！",
        percentage: 100,
        currentStepText: "文件构建完毕，准备开始下载...",
      });

      // 保存
      const buffer = await workbook.xlsx.writeBuffer();
      const timestamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}_${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
      const filename = `${title}_${timestamp}.xlsx`;
          
      saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
      
      setTimeout(() => {
        setExportProgress((prev) => ({ ...prev, isOpen: false }));
      }, 800);

      showToast(specificPO ? `已导出单据` : `已导出 ${targets.length} 张单据`, "success");
      
    } catch (error) {
      console.error("Export failed:", error);
      setExportProgress((prev) => ({ ...prev, isOpen: false }));
      showToast("导出失败，请重试", "error");
    }
  }, [filteredPurchases, showToast, typedUser?.shippingAddresses, exportColumns, handleExportPdf]);

  const handleExportClick = useCallback((specificPO?: PurchaseOrder) => {
    setExportTargetPO(specificPO);
    setIsExportModalOpen(true);
  }, []);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.documentElement.scrollTo({ top: 0, behavior: "smooth" });
    document.body.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const receivedRate = purchaseStats.totalCount > 0
    ? Math.round((purchaseStats.receivedCount / purchaseStats.totalCount) * 100)
    : 0;

  return (
    <div className="space-y-4 pb-20 sm:space-y-5">
      {/* 1. 统一无图标大标题 + 操作栏 */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
            采购管理
          </h1>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-[13px]">
            先下单采购，实物到货验收无误后直接确认入库
          </p>
        </div>

        {canCreate ? (
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCreate}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-3.5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black sm:h-10 sm:px-5"
            >
              <Plus size={14} />
              <span>新建采购单</span>
            </button>
          </div>
        ) : null}
      </div>

      {/* 2. 旗舰采购概况 Hero 卡片（移动端紧凑高密度排版） */}
      <section className="rounded-[28px] border border-black/8 bg-white p-4 shadow-xs dark:border-white/10 dark:bg-[#111622] sm:p-6">
        <div className="flex items-center justify-between gap-2 pb-3 sm:pb-4">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-xs font-bold text-foreground">采购概况</span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              已入库 {purchaseStats.receivedCount} / {purchaseStats.totalCount} 单
            </span>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] font-bold tabular-nums text-sky-700 dark:text-sky-300 sm:px-3">
            <Store size={11.5} />
            <span>{purchaseStats.shopCount} 家门店</span>
          </span>
        </div>

        <div className="grid gap-3 lg:grid-cols-[260px_1fr] lg:items-center lg:gap-4">
          {/* 左侧主指标：采购总金额 + 入库率进度条 */}
          <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-stretch lg:justify-between lg:gap-0">
            <div className="min-w-0 shrink-0">
              <div className="text-[11px] font-medium text-muted-foreground sm:text-xs">采购总金额</div>
              <div className="mt-1 font-mono text-2xl font-black leading-none tracking-tight tabular-nums text-foreground sm:mt-1.5 sm:text-[34px]">
                {formatCurrency(purchaseStats.totalAmount)}
              </div>
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:mt-4 lg:flex-row lg:items-center lg:gap-3">
              <div className="flex items-center justify-between lg:hidden">
                <span className="text-[10.5px] text-muted-foreground">入库进度</span>
                <span className="font-mono text-[11px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {receivedRate}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08] lg:flex-1">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
                  style={{ width: `${receivedRate}%` }}
                />
              </div>
              <span className="hidden shrink-0 font-mono text-[11px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400 lg:inline">
                入库 {receivedRate}%
              </span>
            </div>
          </div>

          {/* 右侧三列细线分割指标带 */}
          <div className="grid grid-cols-2 divide-y divide-black/[0.06] rounded-2xl border border-black/[0.06] bg-black/[0.015] dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-white/[0.02] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="px-3 py-2.5 sm:px-5 sm:py-4">
              <div className="text-[11px] font-medium text-muted-foreground sm:text-xs">待入库金额</div>
              <div className="mt-1 truncate font-mono text-lg font-black leading-none tabular-nums text-amber-600 dark:text-amber-400 sm:mt-1.5 sm:text-2xl">
                {formatCurrency(purchaseStats.pendingAmount)}
              </div>
              <div className="mt-1 font-mono text-[10.5px] tabular-nums text-muted-foreground sm:mt-1.5 sm:text-[11px]">
                待入库 {purchaseStats.pendingCount} 单
              </div>
            </div>

            <div className="border-l border-black/[0.06] px-3 py-2.5 dark:border-white/[0.06] sm:border-l-0 sm:px-5 sm:py-4">
              <div className="text-[11px] font-medium text-muted-foreground sm:text-xs">已入库金额</div>
              <div className="mt-1 truncate font-mono text-lg font-black leading-none tabular-nums text-emerald-600 dark:text-emerald-400 sm:mt-1.5 sm:text-2xl">
                {formatCurrency(purchaseStats.receivedAmount)}
              </div>
              <div className="mt-1 font-mono text-[10.5px] tabular-nums text-muted-foreground sm:mt-1.5 sm:text-[11px]">
                已完成 {purchaseStats.receivedCount} 单
              </div>
            </div>

            <div className="col-span-2 flex items-center justify-between gap-2 px-3 py-2.5 sm:col-span-1 sm:block sm:px-5 sm:py-4">
              <div className="text-[11px] font-medium text-muted-foreground sm:text-xs">累计采购单</div>
              <div className="flex items-baseline gap-1 font-mono text-base font-black leading-none tabular-nums text-foreground sm:mt-1.5 sm:text-2xl">
                <span>{purchaseStats.totalCount}</span>
                <span className="text-[11px] font-semibold text-muted-foreground sm:text-xs">单</span>
              </div>
              <div className="mt-1.5 hidden text-[11px] text-muted-foreground sm:block">
                涉及 {purchaseStats.shopCount} 家归属店铺
              </div>
            </div>
          </div>
        </div>
      </section>

      <PurchaseFilters
        shops={availableShops}
        searchQuery={searchQuery}
        statusFilter={statusFilter}
        shopFilter={shopFilter}
        onSearchChange={setSearchQuery}
        onStatusChange={handleStatusFilterChange}
        onShopChange={setShopFilter}
      />

      {/* 3. 桌面端表格视图 */}
      <div className="hidden overflow-hidden rounded-[28px] border border-black/8 bg-white shadow-xs dark:border-white/10 dark:bg-[#111622] md:block">
        <div className="max-h-[calc(100dvh-220px-env(safe-area-inset-bottom,0px))] overflow-auto custom-scrollbar">
          {isLoading && purchases.length === 0 ? (
            <PurchasesTableSkeleton />
          ) : paginatedPurchases.length > 0 ? (
            <table className="w-full min-w-[780px] border-collapse text-left">
              <thead>
                <tr className="border-b border-black/[0.06] bg-black/[0.025] dark:border-white/[0.07] dark:bg-white/[0.03]">
                  <th className="w-12 px-3 py-3.5 text-center align-middle">
                    <div className="flex justify-center">
                      <button
                        type="button"
                        aria-label="全选当页采购单"
                        onClick={() => {
                          lastSelectedIdRef.current = null;
                          if (selectedPurchaseIds.length === filteredPurchases.length) {
                            setSelectedPurchaseIds([]);
                          } else {
                            setSelectedPurchaseIds(filteredPurchases.map((purchase) => purchase.id));
                          }
                        }}
                        className={cn(
                          "flex h-4.5 w-4.5 cursor-pointer items-center justify-center rounded-full border transition-colors",
                          selectedPurchaseIds.length === filteredPurchases.length && filteredPurchases.length > 0
                            ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                            : "border-black/20 bg-white hover:border-foreground/50 dark:border-white/25 dark:bg-white/[0.04]"
                        )}
                      >
                        {selectedPurchaseIds.length === filteredPurchases.length && filteredPurchases.length > 0 ? (
                          <Check size={11} strokeWidth={3.5} />
                        ) : null}
                      </button>
                    </div>
                  </th>
                  <th className="w-12 px-2 py-3.5 text-center text-xs font-bold text-muted-foreground whitespace-nowrap">
                    序号
                  </th>
                  <th className="w-36 px-3 py-3.5 text-left text-xs font-bold text-muted-foreground whitespace-nowrap">
                    归属店铺
                  </th>
                  <th className="px-4 py-3.5 text-left text-xs font-bold text-muted-foreground whitespace-nowrap">
                    商品与数量
                  </th>
                  <th className="w-32 px-4 py-3.5 text-right text-xs font-bold text-muted-foreground whitespace-nowrap">
                    交易金额
                  </th>
                  <th className="w-24 px-3 py-3.5 text-center text-xs font-bold text-muted-foreground whitespace-nowrap">
                    状态
                  </th>
                  <th className="w-38 px-3 py-3.5 text-center text-xs font-bold text-muted-foreground whitespace-nowrap">
                    下单时间
                  </th>
                  <th className="w-24 px-3 py-3.5 text-center text-xs font-bold text-muted-foreground whitespace-nowrap">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody
                className={cn(
                  "divide-y divide-black/[0.06] transition-opacity dark:divide-white/[0.06]",
                  (isPending || (isLoading && purchases.length > 0)) && "opacity-60"
                )}
              >
                {paginatedPurchases.map((po, index) => {
                  const summary = formatPurchaseItemsSummary(po);
                  const isSelected = selectedPurchaseIds.includes(po.id);
                  return (
                    <tr
                      key={po.id}
                      onClick={() => handleEdit(po)}
                      className={cn(
                        "group cursor-pointer transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025]",
                        isSelected && "bg-sky-500/[0.04] dark:bg-sky-500/[0.07]"
                      )}
                    >
                      <td
                        className="px-3 py-3.5 text-center align-middle"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="flex justify-center">
                          <button
                            type="button"
                            aria-label={isSelected ? "取消勾选采购单" : "勾选采购单"}
                            onClick={(event) => {
                              event.stopPropagation();
                              togglePurchaseSelection(po.id, event);
                            }}
                            className={cn(
                              "flex h-4.5 w-4.5 cursor-pointer items-center justify-center rounded-full border transition-colors",
                              isSelected
                                ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                                : "border-black/20 bg-white hover:border-foreground/50 dark:border-white/25 dark:bg-white/[0.04]"
                            )}
                          >
                            {isSelected ? <Check size={11} strokeWidth={3.5} /> : null}
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-3.5 text-center align-middle font-mono text-xs font-semibold tabular-nums text-muted-foreground">
                        {(currentPage - 1) * pageSize + index + 1}
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        {po.shopName ? (
                          <span className="inline-flex max-w-[132px] items-center gap-1.5 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                            <Store size={11} className="shrink-0 text-sky-600 dark:text-sky-400" />
                            <span className="truncate">{po.shopName}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-dashed border-black/15 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground dark:border-white/15">
                            未归属
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-middle">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {summary.items.length > 0 ? (
                              summary.items.map((item) => (
                                <div
                                  key={item.key}
                                  className="inline-flex min-w-0 max-w-[220px] items-center gap-1.5 rounded-full border border-black/8 bg-black/[0.02] p-0.5 pr-2.5 dark:border-white/10 dark:bg-white/[0.04]"
                                  title={item.name}
                                >
                                  <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-black/6 bg-white dark:border-white/10 dark:bg-white/10">
                                    {item.image ? (
                                      /* eslint-disable-next-line @next/next/no-img-element */
                                      <img src={item.image} className="h-full w-full object-cover" alt="" loading="lazy" />
                                    ) : (
                                      <Package size={11} className="text-muted-foreground/50" />
                                    )}
                                  </div>
                                  <span className="truncate text-[11.5px] font-semibold text-foreground/90">
                                    {item.name}
                                  </span>
                                  <span className="shrink-0 font-mono text-[11px] font-bold tabular-nums text-sky-600 dark:text-sky-400">
                                    ×{item.quantity}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <span className="text-xs text-muted-foreground">暂无商品</span>
                            )}
                            {summary.hasMore ? (
                              <span className="inline-flex h-7 items-center rounded-full border border-black/8 bg-black/[0.03] px-2.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:border-white/10 dark:bg-white/[0.05]">
                                +{po.items.length - summary.items.length}
                              </span>
                            ) : null}
                          </div>
                          <div className="font-mono text-[11px] tabular-nums text-muted-foreground">
                            共 <span className="font-bold text-foreground">{po.items.length}</span> 项 · 合计{" "}
                            <span className="font-bold text-foreground">{summary.totalQuantity}</span> 件
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right align-middle whitespace-nowrap">
                        <span className="font-mono text-sm font-black tabular-nums text-foreground">
                          {formatCurrency(po.totalAmount)}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-center align-middle whitespace-nowrap">
                        <PurchaseStatusBadge status={po.status} />
                      </td>
                      <td className="px-3 py-3.5 text-center align-middle whitespace-nowrap">
                        <span className="font-mono text-xs tabular-nums text-muted-foreground">
                          {formatLocalDateTime(po.date)}
                        </span>
                      </td>
                      <td
                        className="px-3 py-3.5 text-center align-middle whitespace-nowrap"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1 rounded-full border border-black/8 bg-black/[0.02] p-1 dark:border-white/10 dark:bg-white/[0.03]">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              handleEdit(po);
                            }}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-sky-600 transition-colors hover:bg-sky-500/15 dark:text-sky-400"
                            title="详细管理"
                            aria-label="详细管理"
                          >
                            <Eye size={14} />
                          </button>

                          {canEdit ? (
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                void handleDelete(po.id);
                              }}
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-rose-600 transition-colors hover:bg-rose-500/15 dark:text-rose-400"
                              title="删除采购单"
                              aria-label="删除采购单"
                            >
                              <Trash2 size={14} />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-black/8 bg-black/[0.025] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
                <ShoppingBag size={26} strokeWidth={1.6} />
              </div>
              <h3 className="text-base font-bold text-foreground">暂无采购记录</h3>
              <p className="mt-1.5 max-w-xs text-xs leading-5 text-muted-foreground">
                {searchQuery || statusFilter !== "Confirmed" || shopFilter !== "All"
                  ? "当前筛选条件下没有找到记录，可调整筛选或清空搜索关键词。"
                  : "还没有采购记录，点击右上角「新建采购单」开始。"}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 4. 移动端卡片视图 */}
      <div
        className={cn(
          "grid grid-cols-1 gap-3 pb-24 transition-opacity md:hidden",
          (isPending || (isLoading && purchases.length > 0)) && "opacity-60"
        )}
      >
        {isLoading && purchases.length === 0 ? (
          <PurchasesCardSkeleton />
        ) : paginatedPurchases.length > 0 ? (
          paginatedPurchases.map((po, index) => {
            const summary = formatPurchaseItemsSummary(po);
            const isSelected = selectedPurchaseIds.includes(po.id);
            return (
              <div
                key={po.id}
                onClick={() => handleEdit(po)}
                className={cn(
                  "overflow-hidden rounded-[24px] border bg-white p-3.5 shadow-xs transition-colors dark:bg-[#111622]",
                  isSelected
                    ? "border-foreground/30 dark:border-white/30"
                    : "border-black/8 dark:border-white/10"
                )}
              >
                {/* 顶行：勾选圆圈 + 序号 + 店铺 + 状态严格同水平中线 */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        togglePurchaseSelection(po.id, event);
                      }}
                      className={cn(
                        "flex h-4.5 w-4.5 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors",
                        isSelected
                          ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                          : "border-black/20 bg-white dark:border-white/25 dark:bg-white/[0.04]"
                      )}
                      aria-label={isSelected ? "取消勾选采购单" : "勾选采购单"}
                    >
                      {isSelected ? <Check size={11} strokeWidth={3.5} /> : null}
                    </button>

                    <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-black/[0.05] px-1.5 font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.08]">
                      {(currentPage - 1) * pageSize + index + 1}
                    </span>

                    <span className="inline-flex min-w-0 max-w-[160px] items-center gap-1 rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                      <Store size={11} className="shrink-0" />
                      <span className="truncate">{po.shopName || "未归属店铺"}</span>
                    </span>
                  </div>

                  <PurchaseStatusBadge status={po.status} />
                </div>

                {/* 中间：横向紧凑商品胶囊与汇总 */}
                <div className="mt-3 space-y-2 border-t border-black/[0.05] pt-3 dark:border-white/[0.06]">
                  <div
                    className={cn(
                      "grid items-center justify-items-start gap-1.5",
                      summary.hasMore
                        ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
                        : summary.items.length > 1
                          ? "grid-cols-2"
                          : "grid-cols-1"
                    )}
                  >
                    {summary.items.length > 0 ? (
                      summary.items.map((item) => (
                        <div
                          key={item.key}
                          className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-black/8 bg-black/[0.025] p-0.5 pr-2.5 dark:border-white/10 dark:bg-[#161c2a]"
                          title={item.name}
                        >
                          <div className="flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/[0.04] dark:bg-white/[0.08]">
                            {item.image ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src={item.image} className="h-full w-full object-cover" alt="" loading="lazy" />
                            ) : (
                              <Package size={10} className="text-muted-foreground/50" />
                            )}
                          </div>
                          <span className="min-w-0 truncate text-[11px] font-semibold text-foreground/90">
                            {item.name}
                          </span>
                          <span className="shrink-0 font-mono text-[10.5px] font-bold tabular-nums text-sky-600 dark:text-sky-400">
                            ×{item.quantity}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="text-xs text-muted-foreground">暂无商品</div>
                    )}
                    {summary.hasMore ? (
                      <span className="inline-flex h-6 items-center rounded-full border border-black/8 bg-black/[0.03] px-2 font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground dark:border-white/10 dark:bg-white/[0.05]">
                        +{po.items.length - summary.items.length}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-muted-foreground">
                    <span>
                      共 <strong className="font-bold text-foreground">{po.items.length}</strong> 项
                    </span>
                    <span>
                      合计 <strong className="font-bold text-foreground">{summary.totalQuantity}</strong> 件
                    </span>
                  </div>
                </div>

                {/* 底行：金额、下单时间与采购操作 */}
                <div
                  className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.05] pt-3 dark:border-white/[0.06]"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[17px] font-black leading-none tabular-nums text-foreground">
                      {formatCurrency(po.totalAmount)}
                    </div>
                    <div className="mt-1 flex items-center gap-1 font-mono text-[10.5px] tabular-nums text-muted-foreground">
                      <Calendar size={10.5} className="shrink-0 opacity-75" />
                      <span className="truncate">{formatLocalDateTime(po.date)}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => handleReceive(po)}
                        disabled={po.status === "Received" || receivingPurchaseId !== null}
                        className="flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 transition-colors hover:bg-emerald-500/18 disabled:cursor-default disabled:opacity-45 dark:text-emerald-400"
                        title={po.status === "Received" ? "已入库" : "入库"}
                        aria-label={po.status === "Received" ? "已入库" : "入库"}
                      >
                        {receivingPurchaseId === po.id ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
                      </button>
                    ) : null}

                    <button
                      type="button"
                      onClick={() => handleEdit(po)}
                      className="flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.03] text-foreground transition-colors hover:bg-black/[0.07] dark:border-white/12 dark:bg-white/[0.06] dark:hover:bg-white/[0.1]"
                      title="详细"
                      aria-label="详细"
                    >
                      <Eye size={14} />
                    </button>

                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => void handleDelete(po.id)}
                        className="flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-600 transition-colors hover:bg-rose-500/18 dark:text-rose-400"
                        title="删除采购单"
                        aria-label="删除采购单"
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <div className="flex flex-col items-center justify-center rounded-[24px] border border-black/8 bg-white py-14 text-center dark:border-white/10 dark:bg-[#111622]">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-black/8 bg-black/[0.025] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
              <ShoppingBag size={24} />
            </div>
            <h3 className="text-base font-bold text-foreground">暂无采购记录</h3>
            <p className="mt-1 max-w-60 text-xs text-muted-foreground">
              {searchQuery || statusFilter !== "Confirmed" || shopFilter !== "All"
                ? "未找到匹配结果，尝试调整筛选或搜索关键词。"
                : "您目前还没有任何采购订单，立即创建一个吧。"}
            </p>
          </div>
        )}
      </div>

      {!isLoading && totalItems > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={totalItems}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
        />
      )}



       <PurchaseOrderModal 
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setCostBackfillItemId(null);
        }}
        onSubmit={handleSave}
        onExport={handleExportClick}
        onOverview={(po) => setOverviewPurchases([po])}
        initialData={editingPurchase || undefined}
        readOnly={detailReadOnly}
        costBackfillItemId={costBackfillItemId}
        defaultType="Purchase"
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
      {/* Purchase Overview Modal */}
      <PurchaseOverviewModal
        isOpen={overviewPurchases.length > 0}
        onClose={() => setOverviewPurchases([])}
        purchases={overviewPurchases}
      />

      {/* Export Settings Modal */}
      <ExportSettingsModal
        isOpen={isExportModalOpen}
        onClose={() => {
          setIsExportModalOpen(false);
          setExportTargetPO(undefined);
        }}
        selectedColumns={exportColumns}
        onChange={setExportColumns}
        onConfirm={(cols, format) => {
          setIsExportModalOpen(false);
          void handleExport(exportTargetPO, cols, format);
          setExportTargetPO(undefined);
        }}
      />

      <ActionBar
        selectedCount={selectedPurchaseIds.length}
        totalCount={filteredPurchases.length}
        onToggleSelectAll={() => {
          lastSelectedIdRef.current = null;
          if (selectedPurchaseIds.length === filteredPurchases.length) {
            setSelectedPurchaseIds([]);
          } else {
            setSelectedPurchaseIds(filteredPurchases.map((purchase) => purchase.id));
          }
        }}
        onClear={() => {
          lastSelectedIdRef.current = null;
          setSelectedPurchaseIds([]);
        }}
        label="张采购单"
        onDelete={canEdit ? handleBatchDelete : undefined}
        extraActions={[
          {
            label: "批量汇总",
            icon: <BarChart3 size={16} />,
            onClick: () => {
              const selected = purchases.filter((purchase) => selectedPurchaseIds.includes(purchase.id));
              setOverviewPurchases(selected);
            },
          },
          ...(canEdit ? [{
            label: "批量入库",
            icon: <Archive size={16} />,
            onClick: handleBatchReceive,
          }] : []),
        ]}
      />

      {typeof document !== "undefined" && showScrollTop && createPortal(
        <button
          type="button"
          onClick={scrollToTop}
          className="fixed bottom-24 right-4 z-9999 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-black/12 bg-white text-foreground shadow-lg transition-colors hover:bg-black/[0.04] dark:border-white/15 dark:bg-[#182032] dark:hover:bg-[#202a40] sm:bottom-12 sm:right-10 sm:h-11 sm:w-11"
          aria-label="返回顶部"
        >
          <ArrowUp size={18} />
        </button>,
        document.body
      )}

      {/* 实时导出进度通知 Modal */}
      {mounted && exportProgress.isOpen && createPortal(
        <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/55 p-4 animate-modal-overlay">
          <div className="w-full max-w-sm space-y-5 rounded-[28px] border border-black/10 bg-white p-6 shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                {exportProgress.percentage >= 100 ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                ) : (
                  <Loader2 className="h-5 w-5 animate-spin text-amber-500" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-[15px] font-bold leading-tight text-foreground">
                  {exportProgress.title}
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {exportProgress.percentage >= 100 ? "准备工作已就绪" : "正在后台处理中，请稍候..."}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="max-w-[220px] truncate text-muted-foreground">
                  {exportProgress.currentStepText}
                </span>
                <span className="font-mono text-sm font-black tabular-nums text-foreground">
                  {Math.min(100, Math.round(exportProgress.percentage))}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-[width] duration-300 ease-out"
                  style={{ width: `${Math.min(100, Math.max(3, exportProgress.percentage))}%` }}
                />
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>

  );
}

export default function PurchasesPage() {
  return (
    <Suspense fallback={
        <div className="flex h-[50dvh] items-center justify-center text-muted-foreground">
            正在加载采购数据...
        </div>
    }>
      <PurchasesContent />
    </Suspense>
  );
}

interface ExportSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (selectedColumns: string[], format: "excel" | "pdf") => void;
  selectedColumns: string[];
  onChange: (columns: string[]) => void;
}

function ExportSettingsModal({ isOpen, onClose, onConfirm, selectedColumns, onChange }: ExportSettingsModalProps) {
  const [exportFormat, setExportFormat] = useState<"excel" | "pdf">("excel");

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const allColumns = [
    { key: "shippingAddress", label: "收货地址（外部信息）", desc: "在表格/文档上方醒目展示采购收货详细地址" },
    { key: "index", label: "序号", desc: "明细列：显示商品排列序号 (1, 2, 3...)" },
    { key: "image", label: "商品图片", desc: "明细列：在导出文件中嵌入商品实物缩略图" },
    { key: "name", label: "商品名称", desc: "明细列：商品详细标题" },
    { key: "sku", label: "货品编码", desc: "明细列：店内识别码 / SKU（可为空）" },
    { key: "price", label: "单价", desc: "明细列：商品进货单价，自动保留两位小数" },
    { key: "quantity", label: "数量", desc: "明细列：本单采购数量" },
    { key: "subtotal", label: "小计", desc: "明细列：单价 × 数量自动核算小计" },
  ];

  const handleToggle = (key: string) => {
    if (selectedColumns.includes(key)) {
      onChange(selectedColumns.filter((c) => c !== key));
    } else {
      onChange([...selectedColumns, key]);
    }
  };

  const handleSelectAll = () => {
    onChange(allColumns.map((c) => c.key));
  };

  const handleSelectNone = () => {
    onChange([]);
  };

  if (typeof document === "undefined" || !isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-85000 flex items-center justify-center p-3 sm:p-4">
      <div className="fixed inset-0 bg-black/55 animate-modal-overlay" onClick={onClose} />

      <div className="relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        {/* 顶栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Download size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[16px] font-bold tracking-tight text-foreground">自定义导出设置</h3>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">选择导出格式与需要包含的采购明细列</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
          >
            <X size={16} />
          </button>
        </div>

        {/* 格式切换区 */}
        <div className="shrink-0 border-b border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="mb-2 text-xs font-semibold text-muted-foreground">导出文件格式</div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setExportFormat("excel")}
              className={cn(
                "flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full border text-xs font-bold transition-colors sm:text-sm",
                exportFormat === "excel"
                  ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                  : "border-black/10 bg-white text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
              )}
            >
              <FileSpreadsheet size={16} />
              <span>Excel 表格 (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() => setExportFormat("pdf")}
              className={cn(
                "flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full border text-xs font-bold transition-colors sm:text-sm",
                exportFormat === "pdf"
                  ? "border-rose-500/40 bg-rose-500/12 text-rose-700 dark:text-rose-400"
                  : "border-black/10 bg-white text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
              )}
            >
              <FileText size={16} />
              <span>PDF 文档 (.pdf)</span>
            </button>
          </div>
        </div>

        {/* 字段选择列表 */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 custom-scrollbar sm:px-6">
          <div className="flex items-center justify-between text-xs">
            <span className="font-mono tabular-nums text-muted-foreground">
              已选 <strong className="text-foreground">{selectedColumns.length}</strong> / {allColumns.length} 项
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="cursor-pointer font-bold text-sky-600 hover:underline dark:text-sky-400"
              >
                全选
              </button>
              <span className="text-muted-foreground/30">|</span>
              <button
                type="button"
                onClick={handleSelectNone}
                className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground"
              >
                清空
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {allColumns.map((col) => {
              const isChecked = selectedColumns.includes(col.key);
              return (
                <button
                  key={col.key}
                  type="button"
                  onClick={() => handleToggle(col.key)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors",
                    isChecked
                      ? "border-foreground/30 bg-black/[0.03] dark:border-white/30 dark:bg-[#1a2234]"
                      : "border-black/[0.07] bg-white hover:border-black/18 dark:border-white/[0.08] dark:bg-[#151c2b] dark:hover:border-white/18"
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full border transition-colors",
                      isChecked
                        ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                        : "border-black/20 bg-white dark:border-white/25 dark:bg-white/[0.04]"
                    )}
                  >
                    {isChecked ? <Check size={11} strokeWidth={3.5} /> : null}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold leading-tight text-foreground sm:text-[13px]">{col.label}</p>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">{col.desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 底栏 */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom,0))] dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 sm:pb-3.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.06]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => onConfirm(selectedColumns, exportFormat)}
            disabled={selectedColumns.length === 0}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black"
          >
            <Download size={14} />
            <span>确认导出 ({exportFormat === "excel" ? "Excel" : "PDF"})</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
