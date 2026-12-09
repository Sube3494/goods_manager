"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  UploadCloud,
  Download,
  Search,
  CheckCircle2,
  Link2,
  Trash2,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Package,
  Plus,
  X,
  Store,
  RefreshCw,
  Loader2,
  Tag,
  ChevronDown,
  Check,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { UploadMeituanModal } from "@/components/MeituanMapping/UploadMeituanModal";
import { MeituanProductSelectionModal } from "@/components/MeituanMapping/MeituanProductSelectionModal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Shop } from "@/lib/types";
import { cn } from "@/lib/utils";
import { pinyinMatch } from "@/lib/pinyin";

interface ImportBatch {
  id: string;
  fileName: string;
  totalCount: number;
  matchedCount: number;
  status: "PENDING" | "PARTIAL" | "COMPLETED";
  createdAt: string;
  updatedAt: string;
}

interface MeituanMappingRecord {
  id: string;
  meituanSkuId: string;
  meituanSpuId: string | null;
  meituanName: string | null;
  meituanSpec: string | null;
  createdAt: string;
}

interface SuggestedMeituanItem {
  id: string;
  meituanSkuId: string;
  name: string;
  spec: string | null;
  barcode: string | null;
  price: number | null;
  imageUrl: string | null;
  reason: string;
}

interface ShopProductWithMapping {
  id: string;
  shopProductId?: string | null;
  name: string;
  shopProductName?: string | null;
  sku: string | null;
  shopSku?: string | null;
  image: string | null;
  costPrice: number;
  stock: number;
  jdSkuId?: string | null;
  meituanSkuId?: string | null;
  taobaoSkuId?: string | null;
  doudianSkuId?: string | null;
  barcode?: string | null;
  category: { id: string | null; name: string } | null;
  meituanSkuMappings: MeituanMappingRecord[];
  boundCount: number;
  isBound: boolean;
  suggestedMeituanItem?: SuggestedMeituanItem | null;
}

interface MeituanMappingModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentShop?: Shop | null;
  shops?: Shop[];
  onShopChange?: (shop: Shop) => void;
}

type ProductMappingPlatform = "meituan" | "jd" | "taobao" | "doudian";

const PRODUCT_MAPPING_PLATFORMS: Array<{
  key: ProductMappingPlatform;
  label: string;
  idLabel: string;
  field: "meituanSkuId" | "jdSkuId" | "taobaoSkuId" | "doudianSkuId";
  placeholder: string;
}> = [
  {
    key: "meituan",
    label: "美团",
    idLabel: "美团 SKU ID",
    field: "meituanSkuId",
    placeholder: "输入美团 SKU ID",
  },
  {
    key: "jd",
    label: "京东",
    idLabel: "JD SKU ID",
    field: "jdSkuId",
    placeholder: "输入 JD SKU ID",
  },
  {
    key: "taobao",
    label: "淘宝",
    idLabel: "淘宝 SKU ID",
    field: "taobaoSkuId",
    placeholder: "输入淘宝 SKU ID",
  },
  {
    key: "doudian",
    label: "抖店",
    idLabel: "抖店 SKU ID",
    field: "doudianSkuId",
    placeholder: "输入抖店 SKU ID",
  },
];

export function MeituanMappingModal({
  isOpen,
  onClose,
  currentShop,
  shops,
  onShopChange,
}: MeituanMappingModalProps) {
  const { showToast } = useToast();
  const [selectedShop, setSelectedShop] = useState<Shop | null>(currentShop || null);
  const [shopList, setShopList] = useState<Shop[]>(shops || []);
  const [isShopDropdownOpen, setIsShopDropdownOpen] = useState(false);
  const [shopSearchQuery, setShopSearchQuery] = useState("");
  const shopDropdownRef = useRef<HTMLDivElement>(null);

  const [batches, setBatches] = useState<ImportBatch[]>([]);
  const [currentBatchId, setCurrentBatchId] = useState<string>("ALL");
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [activePlatform, setActivePlatform] = useState<ProductMappingPlatform>("meituan");
  const hasMeituanBatch = activePlatform === "meituan" && currentBatchId !== "ALL";
  const [platformIdDrafts, setPlatformIdDrafts] = useState<Record<string, string>>({});
  const [savingPlatformIds, setSavingPlatformIds] = useState<Record<string, boolean>>({});

  // 同步外部 currentShop
  useEffect(() => {
    if (currentShop) {
      setSelectedShop(currentShop);
    }
  }, [currentShop]);

  // 门店列表更新或拉取
  useEffect(() => {
    if (shops && shops.length > 0) {
      setShopList(shops);
    } else if (isOpen) {
      const fetchShops = async () => {
        try {
          const res = await fetch("/api/shops?source=shipping-addresses");
          const data = await res.json().catch(() => ({ shops: [] }));
          const list: Shop[] = Array.isArray(data?.shops) ? data.shops : [];
          setShopList(list);
          if (!selectedShop && list.length > 0) {
            setSelectedShop(list[0]);
          }
        } catch (e) {
          console.error("加载店铺列表失败", e);
        }
      };
      fetchShops();
    }
  }, [isOpen, shops, selectedShop]);

  // 点击外部关闭门店下拉
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (shopDropdownRef.current && !shopDropdownRef.current.contains(e.target as Node)) {
        setIsShopDropdownOpen(false);
      }
    };
    if (isShopDropdownOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("touchstart", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [isShopDropdownOpen]);

  const filteredShopList = useMemo(() => {
    if (!shopSearchQuery.trim()) return shopList;
    return shopList.filter((s) => pinyinMatch(s.name, shopSearchQuery));
  }, [shopList, shopSearchQuery]);

  const handleSelectShop = (shop: Shop) => {
    setSelectedShop(shop);
    setPage(1);
    setIsShopDropdownOpen(false);
    onShopChange?.(shop);
  };

  // 系统商品列表与分页
  const [products, setProducts] = useState<ShopProductWithMapping[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "UNBOUND" | "HAS_SUGGESTION" | "BOUND"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const productRequestIdRef = useRef(0);
  const productAbortRef = useRef<AbortController | null>(null);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({
    TOTAL: 0,
    UNBOUND: 0,
    HAS_SUGGESTION: 0,
    BOUND: 0,
  });

  // 挑选美团商品弹窗激活的目标商品
  const [targetProductForPicker, setTargetProductForPicker] = useState<ShopProductWithMapping | null>(null);

  // 确认弹窗
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  // 获取导入批次列表
  const fetchBatches = useCallback(async (signal: AbortSignal) => {
    try {
      const res = await fetch(`/api/meituan-mapping/batches?platform=${activePlatform}`, { signal, cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (!signal.aborted) setBatches(data.batches || []);
      }
    } catch (err) {
      if (!signal.aborted) console.error("加载美团批次列表失败", err);
    }
  }, [activePlatform]);

  // 获取系统店铺商品正向配对列表
  const fetchShopProducts = useCallback(async () => {
    if (!isOpen || (activePlatform === "meituan" && currentBatchId === "ALL")) return;
    const requestId = ++productRequestIdRef.current;
    productAbortRef.current?.abort();
    const controller = new AbortController();
    productAbortRef.current = controller;
    try {
      setIsLoading(true);
      const params = new URLSearchParams({
        status: statusFilter,
        search: searchQuery,
        page: page.toString(),
        pageSize: pageSize.toString(),
        platform: activePlatform,
      });
      if (selectedShop?.id) {
        params.append("shopId", selectedShop.id);
      }
      if (activePlatform === "meituan" && currentBatchId && currentBatchId !== "ALL") {
        params.append("batchId", currentBatchId);
      }

      const res = await fetch(
        `/api/meituan-mapping/shop-products?${params.toString()}`,
        { signal: controller.signal, cache: "no-store" }
      );
      const data = await res.json();
      if (requestId !== productRequestIdRef.current) return;
      if (!res.ok) throw new Error(data.error || "加载店铺商品配对列表失败");
      setProducts(data.items || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
      setStatusCounts(data.statusCounts || {});
    } catch (err) {
      if (controller.signal.aborted || requestId !== productRequestIdRef.current) return;
      console.error("加载店铺商品配对列表失败", err);
      setProducts([]);
      setTotal(0);
      setTotalPages(1);
      setStatusCounts({});
      showToast(err instanceof Error ? err.message : "搜索失败，请重试", "error");
    } finally {
      if (requestId === productRequestIdRef.current) setIsLoading(false);
    }
  }, [isOpen, selectedShop?.id, currentBatchId, activePlatform, statusFilter, searchQuery, page, pageSize, showToast]);

  const selectBatch = (batchId: string) => {
    if (batchId === currentBatchId) return;
    productRequestIdRef.current += 1;
    productAbortRef.current?.abort();
    setTargetProductForPicker(null);
    setProducts([]);
    setTotal(0);
    setTotalPages(1);
    setStatusCounts({});
    setIsLoading(batchId !== "ALL");
    setPage(1);
    setCurrentBatchId(batchId);
  };

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    fetchBatches(controller.signal);
    return () => controller.abort();
  }, [isOpen, fetchBatches, refreshVersion]);

  useEffect(() => {
    if (isOpen) {
      fetchShopProducts();
    }
    return () => {
      productRequestIdRef.current += 1;
      productAbortRef.current?.abort();
    };
  }, [isOpen, fetchShopProducts, refreshVersion]);

  const refreshMapping = () => setRefreshVersion((version) => version + 1);

  useEffect(() => {
    setPlatformIdDrafts((prev) => {
      const next = { ...prev };
      for (const product of products) {
        if (!product.shopProductId) continue;
        for (const option of PRODUCT_MAPPING_PLATFORMS) {
          const key = `${product.shopProductId}:${option.key}`;
          if (next[key] === undefined) {
            next[key] = String(product[option.field] || "");
          }
        }
      }
      return next;
    });
  }, [products]);

  const activePlatformConfig = useMemo(
    () => PRODUCT_MAPPING_PLATFORMS.find((item) => item.key === activePlatform) || PRODUCT_MAPPING_PLATFORMS[0],
    [activePlatform]
  );

  const platformProducts = useMemo(() => {
    return products;
  }, [products]);

  const platformStatusCounts = useMemo(() => {
    return statusCounts;
  }, [statusCounts]);

  const handleSavePlatformId = async (product: ShopProductWithMapping, nextValue?: string) => {
    if (!product.shopProductId) {
      showToast("当前商品没有对应的店铺商品记录，无法保存平台 ID", "error");
      return;
    }

    const draftKey = `${product.shopProductId}:${activePlatform}`;
    const value = (nextValue ?? platformIdDrafts[draftKey] ?? String(product[activePlatformConfig.field] || "")).trim();

    try {
      setSavingPlatformIds((prev) => ({ ...prev, [draftKey]: true }));
      const res = await fetch(`/api/shop-products/${product.shopProductId}/platform-id`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: activePlatform,
          value,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "保存平台商品 ID 失败");
      }

      showToast(`已保存${activePlatformConfig.idLabel}`, "success");
      setPlatformIdDrafts((prev) => ({ ...prev, [draftKey]: value }));
      refreshMapping();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "保存平台商品 ID 失败", "error");
    } finally {
      setSavingPlatformIds((prev) => ({ ...prev, [draftKey]: false }));
    }
  };

  // 给系统商品绑定选中的美团商品
  const handleBindMeituan = async (
    product: ShopProductWithMapping,
    meituanItem: {
      meituanSkuId: string;
      meituanSpuId?: string | null;
      name: string;
      spec?: string | null;
    }
  ) => {
    if (!hasMeituanBatch) return;
    try {
      if (!product.shopProductId) throw new Error("当前商品没有对应的店铺商品记录");
      const res = await fetch(`/api/shop-products/${product.shopProductId}/platform-id`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: "meituan",
          value: meituanItem.meituanSkuId,
          operation: "append",
          batchId: currentBatchId,
        }),
      });

      if (res.ok) {
        showToast(
          `已成功为【${product.name}】配对美团 ID: ${meituanItem.meituanSkuId}`,
          "success"
        );
        setTargetProductForPicker(null);
        refreshMapping();
      } else {
        const errData = await res.json();
        showToast(errData.error || "配对美团ID失败", "error");
      }
    } catch (err) {
      console.error("绑定美团ID失败", err);
      showToast("配对操作异常", "error");
    }
  };

  // 解绑指定的美团 ID
  const handleUnbindMeituan = async (
    productId: string,
    meituanSkuId: string,
    productName: string
  ) => {
    try {
      const product = products.find((item) => item.id === productId);
      if (!product?.shopProductId) throw new Error("当前商品没有对应的店铺商品记录");
      const res = await fetch(`/api/shop-products/${product.shopProductId}/platform-id`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: "meituan",
          value: meituanSkuId,
          operation: "remove",
        }),
      });

      if (res.ok) {
        showToast(`已解除【${productName}】的美团 ID 关联`, "success");
        refreshMapping();
      } else {
        showToast("解绑失败", "error");
      }
    } catch (err) {
      console.error("解绑异常", err);
      showToast("解绑操作异常", "error");
    }
  };

  // 一键采纳本页所有智能推荐美团商品
  const handleAcceptAllPageSuggestions = async () => {
    if (!hasMeituanBatch) return;
    const productsWithSuggestion = products.filter(
      (p) => !p.isBound && p.suggestedMeituanItem
    );

    if (productsWithSuggestion.length === 0) {
      showToast("当前页没有可采纳的美团智能推荐", "info");
      return;
    }

    try {
      let successCount = 0;
      for (const prod of productsWithSuggestion) {
        const sugg = prod.suggestedMeituanItem!;
        if (!prod.shopProductId) continue;
        const res = await fetch(`/api/shop-products/${prod.shopProductId}/platform-id`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: "meituan",
            value: sugg.meituanSkuId,
            operation: "append",
            batchId: currentBatchId,
          }),
        });
        if (res.ok) successCount++;
      }

      const failedCount = productsWithSuggestion.length - successCount;
      showToast(
        failedCount ? `成功采纳 ${successCount} 个，失败 ${failedCount} 个` : `成功采纳 ${successCount} 个美团 ID`,
        failedCount ? "error" : "success"
      );
      refreshMapping();
    } catch (err) {
      console.error("批量采纳异常", err);
      showToast("批量采纳失败", "error");
    }
  };

  // 导出回写 Excel
  const handleExportExcel = async () => {
    if (!selectedShop?.id) {
      showToast("请先选择要导出的店铺", "error");
      return;
    }
    if (!hasMeituanBatch) {
      showToast("请先选择要导出的美团文件", "error");
      return;
    }

    try {
      setIsExporting(true);
      const exportParams = new URLSearchParams({ batchId: currentBatchId, shopId: selectedShop.id });
      const res = await fetch(
        `/api/meituan-mapping/export?${exportParams.toString()}`
      );
      if (!res.ok) {
        const result = await res.json().catch(() => ({}));
        throw new Error(result.error || "导出失败");
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition");
      let fileName = "美团商品_已配对店内码SKU回写.xlsx";
      if (disposition && disposition.includes("filename=")) {
        const match = disposition.match(/filename="?([^";]+)"?/);
        if (match && match[1]) {
          fileName = decodeURIComponent(match[1]);
        }
      }

      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      showToast("已成功导出回写表格！可使用油猴助手在美团后台批量回填店内码", "success");
    } catch (err: unknown) {
      console.error("导出异常", err);
      showToast(err instanceof Error ? err.message : "导出表格失败", "error");
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPlatformList = () => {
    const escapeCsv = (value: unknown) => {
      const text = String(value ?? "");
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = [
      ["商品名称", "店内码/SKU", activePlatformConfig.idLabel, "分类"],
      ...platformProducts.map((item) => [
        item.shopProductName || item.name,
        item.shopSku || item.sku || "",
        item[activePlatformConfig.field] || "",
        item.category?.name || "",
      ]),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedShop?.name || "店铺"}_${activePlatformConfig.label}_商品配对表.csv`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
    showToast(`已导出${activePlatformConfig.label}商品配对表`, "success");
  };

  // 删除批次
  const handleDeleteBatch = () => {
    if (currentBatchId === "ALL") return;
    const currentBatch = batches.find((b) => b.id === currentBatchId);
    setConfirmConfig({
      isOpen: true,
      title: "删除美团数据批次",
      message: `确定要删除美团数据批次 "${currentBatch?.fileName || "当前批次"}" 吗？该批次的候选数据将被清空（系统商品的已有绑定映射不会丢失）。`,
      onConfirm: async () => {
        try {
          const res = await fetch(
            `/api/meituan-mapping/batches?batchId=${currentBatchId}&platform=${activePlatform}`,
            { method: "DELETE" }
          );
          if (res.ok) {
            showToast("批次已删除", "success");
            selectBatch("ALL");
            refreshMapping();
          }
        } catch (err) {
          console.error("删除批次异常", err);
        }
      },
    });
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (isUploadOpen || Boolean(targetProductForPicker) || confirmConfig.isOpen) return;
      if (isShopDropdownOpen) {
        setIsShopDropdownOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isUploadOpen, targetProductForPicker, confirmConfig.isOpen, isShopDropdownOpen, onClose]);

  if (!isOpen) return null;

  return createPortal(
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/55 p-2 sm:p-5 md:p-6 overflow-hidden"
        onClick={() => {
          if (!isUploadOpen && !targetProductForPicker && !confirmConfig.isOpen) {
            onClose();
          }
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => e.stopPropagation()}
          className="relative flex flex-col w-full max-w-7xl h-[96dvh] max-h-[96dvh] rounded-[24px] sm:h-[92vh] sm:max-h-[92vh] sm:rounded-[28px] border border-black/10 dark:border-white/12 bg-white dark:bg-[#111622] shadow-2xl overflow-hidden"
        >
          {/* 1. 顶部 Header */}
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
            <div className="flex items-start gap-3">
              <div className="hidden h-9.5 sm:flex w-9.5 shrink-0 items-center justify-center rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
                <Link2 className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3 sm:hidden">
                  <div className="min-w-0">
                    <h2 className="text-base font-black leading-tight tracking-tight text-foreground">
                      店铺商品 · 商品配对工作台
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      统一维护三平台商品 ID
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="关闭弹窗"
                    className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="hidden sm:flex sm:items-center gap-2.5 flex-wrap">
                  <h2 className="text-base sm:text-lg font-black tracking-tight text-foreground">
                    店铺商品 · 商品配对工作台
                  </h2>
                  <div className="relative inline-block" ref={shopDropdownRef}>
                    <button
                      type="button"
                      onClick={() => setIsShopDropdownOpen((prev) => !prev)}
                      className={cn(
                        "inline-flex h-8 items-center gap-1.5 px-3 rounded-full text-xs font-bold transition-colors group cursor-pointer border select-none",
                        isShopDropdownOpen
                          ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35"
                          : "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20 hover:bg-sky-500/15"
                      )}
                      title="点击切换当前门店"
                    >
                      <Store className="h-3.5 w-3.5 shrink-0" />
                      <span className="max-w-[160px] truncate">{selectedShop?.name || "选择门店"}</span>
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 opacity-70 transition-transform duration-150 shrink-0",
                          isShopDropdownOpen && "rotate-180"
                        )}
                      />
                    </button>

                    <AnimatePresence>
                      {isShopDropdownOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 6 }}
                          transition={{ duration: 0.14 }}
                          className="absolute left-0 top-full mt-2 w-72 max-h-80 flex flex-col rounded-2xl bg-white dark:bg-[#182032] border border-black/10 dark:border-white/12 shadow-2xl z-50 p-2 overflow-hidden"
                        >
                          <div className="flex items-center justify-between px-2.5 pt-1.5 pb-2 text-[11px] font-bold text-muted-foreground select-none">
                            <span className="flex items-center gap-1.5">
                              <Store className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                              切换工作台门店
                            </span>
                            <span className="rounded-full bg-black/[0.05] dark:bg-white/[0.08] px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-muted-foreground">
                              共 {shopList.length} 家
                            </span>
                          </div>

                          {shopList.length >= 4 && (
                            <div className="relative flex items-center mb-1.5 px-0.5">
                              <Search className="absolute left-3 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                              <input
                                type="text"
                                value={shopSearchQuery}
                                onChange={(e) => setShopSearchQuery(e.target.value)}
                                placeholder="搜索门店名称 / 拼音..."
                                className="w-full h-8.5 pl-8 pr-7 text-xs bg-black/[0.03] dark:bg-white/[0.05] rounded-full outline-none border border-black/10 dark:border-white/12 focus:border-sky-500/50 text-foreground placeholder:text-muted-foreground transition-colors"
                                autoFocus
                              />
                              {shopSearchQuery && (
                                <button
                                  type="button"
                                  onClick={() => setShopSearchQuery("")}
                                  className="absolute right-2.5 h-4 w-4 rounded-full text-muted-foreground hover:text-foreground text-[10px] flex items-center justify-center cursor-pointer"
                                >
                                  <X size={11} />
                                </button>
                              )}
                            </div>
                          )}

                          <div className="overflow-y-auto space-y-1 max-h-56 pr-0.5 custom-scrollbar">
                            {filteredShopList.length === 0 ? (
                              <div className="py-6 text-center text-xs text-muted-foreground">
                                未找到匹配门店
                              </div>
                            ) : (
                              filteredShopList.map((shop) => {
                                const isSelected = selectedShop?.id === shop.id;
                                return (
                                  <button
                                    key={shop.id}
                                    type="button"
                                    onClick={() => handleSelectShop(shop)}
                                    className={cn(
                                      "group w-full flex items-center justify-between p-2 rounded-xl text-xs text-left transition-colors cursor-pointer select-none border",
                                      isSelected
                                        ? "bg-sky-500/10 text-sky-700 dark:text-sky-300 font-bold border-sky-500/25"
                                        : "text-foreground hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border-transparent"
                                    )}
                                  >
                                    <div className="flex items-center gap-2.5 truncate min-w-0">
                                      <div
                                        className={cn(
                                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                                          isSelected
                                            ? "bg-sky-600 text-white"
                                            : "bg-black/[0.04] dark:bg-white/[0.06] text-muted-foreground"
                                        )}
                                      >
                                        <Store className="h-3.5 w-3.5" />
                                      </div>
                                      <span className="truncate text-xs">{shop.name}</span>
                                    </div>

                                    {isSelected && (
                                      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-400">
                                        <Check className="h-3 w-3 stroke-[3]" />
                                      </div>
                                    )}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
                <div className="mt-2.5 sm:hidden">
                  <div className="relative inline-block w-full" ref={shopDropdownRef}>
                    <button
                      type="button"
                      onClick={() => setIsShopDropdownOpen((prev) => !prev)}
                      className={cn(
                        "inline-flex h-9.5 w-full items-center justify-center gap-2 px-3.5 rounded-full text-xs font-bold transition-colors group cursor-pointer border select-none",
                        isShopDropdownOpen
                          ? "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35"
                          : "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20"
                      )}
                      title="点击切换当前门店"
                    >
                      <Store className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 truncate">{selectedShop?.name || "选择门店"}</span>
                      <ChevronDown className={cn("h-3.5 w-3.5 opacity-70 transition-transform duration-150 shrink-0", isShopDropdownOpen && "rotate-180")} />
                    </button>

                    <AnimatePresence>
                      {isShopDropdownOpen && (
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 6 }}
                          transition={{ duration: 0.14 }}
                          className="absolute left-0 top-full mt-2 w-full max-h-72 flex flex-col rounded-2xl bg-white dark:bg-[#182032] border border-black/10 dark:border-white/12 shadow-2xl z-50 p-2 overflow-hidden"
                        >
                          {shopList.length >= 4 && (
                            <div className="relative flex items-center mb-1.5 px-0.5">
                              <Search className="absolute left-3 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                              <input
                                type="text"
                                value={shopSearchQuery}
                                onChange={(e) => setShopSearchQuery(e.target.value)}
                                placeholder="搜索门店名称 / 拼音..."
                                className="w-full h-8.5 pl-8 pr-7 text-xs bg-black/[0.03] dark:bg-white/[0.05] rounded-full outline-none border border-black/10 dark:border-white/12 focus:border-sky-500/50 text-foreground placeholder:text-muted-foreground transition-colors"
                                autoFocus
                              />
                            </div>
                          )}
                          <div className="overflow-y-auto space-y-1 max-h-56 pr-0.5 custom-scrollbar">
                            {filteredShopList.length === 0 ? (
                              <div className="py-6 text-center text-xs text-muted-foreground">未找到匹配门店</div>
                            ) : (
                              filteredShopList.map((shop) => {
                                const isSelected = selectedShop?.id === shop.id;
                                return (
                                  <button
                                    key={shop.id}
                                    type="button"
                                    onClick={() => handleSelectShop(shop)}
                                    className={cn(
                                      "group w-full flex items-center justify-between p-2 rounded-xl text-xs text-left transition-colors cursor-pointer select-none border",
                                      isSelected
                                        ? "bg-sky-500/10 text-sky-700 dark:text-sky-300 font-bold border-sky-500/25"
                                        : "text-foreground hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border-transparent"
                                    )}
                                  >
                                    <span className="truncate">{shop.name}</span>
                                    {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>
                <p className="hidden sm:block text-xs text-muted-foreground mt-0.5">
                  以店铺商品为主体，统一维护美团、京东、淘宝的平台商品 ID
                </p>
              </div>
            </div>

            {/* 顶栏操作按钮 */}
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 sm:flex sm:self-auto shrink-0">
              <button
                type="button"
                onClick={activePlatform === "meituan" ? handleExportExcel : handleExportPlatformList}
                disabled={activePlatform === "meituan" ? isExporting || !hasMeituanBatch : platformProducts.length === 0}
                title={
                  activePlatform === "meituan"
                    ? hasMeituanBatch ? "导出当前美团文件的回写表格" : "请先选择一份美团导入文件"
                    : `导出${activePlatformConfig.label}商品配对表`
                }
                className={cn(
                  "flex items-center justify-center gap-1.5 px-4 h-9.5 sm:h-10 rounded-full text-xs font-bold transition-opacity",
                  activePlatform === "meituan"
                    ? hasMeituanBatch
                      ? "bg-emerald-600 hover:opacity-90 text-white cursor-pointer"
                      : "bg-black/[0.05] dark:bg-white/[0.06] text-muted-foreground cursor-not-allowed opacity-50"
                    : platformProducts.length > 0
                    ? "bg-emerald-600 hover:opacity-90 text-white cursor-pointer"
                    : "bg-black/[0.05] dark:bg-white/[0.06] text-muted-foreground cursor-not-allowed opacity-50"
                )}
              >
                {isExporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span className="truncate">
                  {activePlatform === "meituan" ? "导出回写美团表格" : `导出${activePlatformConfig.label}配对表`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsUploadOpen(true)}
                className="flex items-center justify-center gap-1.5 px-4 h-9.5 sm:h-10 rounded-full text-xs font-bold bg-foreground text-background dark:bg-white dark:text-black hover:opacity-90 transition-opacity cursor-pointer"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                <span className="truncate">导入{activePlatformConfig.label}数据池</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="关闭弹窗"
                className="hidden sm:flex h-9 w-9 items-center justify-center rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 2. 紧凑控制栏 */}
          <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07] bg-black/[0.015] dark:bg-white/[0.02] shrink-0 overflow-x-auto no-scrollbar">
            {/* 左侧：平台选择胶囊 + 状态统计胶囊 */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="h-9 inline-flex items-center gap-0.5 p-[3px] bg-black/[0.04] dark:bg-white/[0.05] rounded-full border border-black/8 dark:border-white/10">
                {PRODUCT_MAPPING_PLATFORMS.map((platform) => {
                  const isActive = activePlatform === platform.key;
                  return (
                    <button
                      key={platform.key}
                      type="button"
                      onClick={() => {
                        if (isActive) return;
                        selectBatch("ALL");
                        setBatches([]);
                        setTargetProductForPicker(null);
                        setActivePlatform(platform.key);
                        setStatusFilter("ALL");
                        setPage(1);
                      }}
                      className={cn(
                        "inline-flex shrink-0 items-center justify-center px-3 h-full rounded-full text-xs font-bold transition-colors cursor-pointer select-none",
                        isActive
                          ? "bg-foreground text-background dark:bg-white dark:text-black"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span>{platform.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="h-9 inline-flex items-center gap-0.5 p-[3px] bg-black/[0.04] dark:bg-white/[0.05] rounded-full border border-black/8 dark:border-white/10">
                {(
                  [
                    { key: "ALL", label: "全部", count: platformStatusCounts.TOTAL || total },
                    { key: "UNBOUND", label: "未配对", count: platformStatusCounts.UNBOUND || 0, color: "text-amber-600 dark:text-amber-400" },
                    ...(activePlatform === "meituan"
                      ? [{ key: "HAS_SUGGESTION", label: "有推荐", count: platformStatusCounts.HAS_SUGGESTION || 0, color: "text-sky-600 dark:text-sky-400" }]
                      : []),
                    { key: "BOUND", label: "已配对", count: platformStatusCounts.BOUND || 0, color: "text-emerald-600 dark:text-emerald-400" },
                  ] as Array<{ key: "ALL" | "UNBOUND" | "BOUND" | "HAS_SUGGESTION"; label: string; count: number; color?: string }>
                ).map((tab) => {
                  const isActive = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setStatusFilter(tab.key);
                        setPage(1);
                      }}
                      className={cn(
                        "inline-flex shrink-0 items-center justify-center gap-1.5 px-2.5 h-full rounded-full text-xs font-bold transition-colors cursor-pointer select-none",
                        isActive
                          ? "bg-foreground text-background dark:bg-white dark:text-black"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1.5 font-mono text-[10.5px] font-bold leading-none tabular-nums",
                          isActive
                            ? "bg-background/16 text-background dark:bg-black/10 dark:text-black/80"
                            : cn("bg-black/[0.05] dark:bg-white/[0.07]", tab.color || "text-foreground")
                        )}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 右侧：搜索框 + 批次选择 + 操作按钮 */}
            <div className="flex items-center gap-1.5 shrink-0">
              <div className="relative w-36 sm:w-44 md:w-52 shrink-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                <input
                  type="text"
                  placeholder="搜索商品/SKU..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="w-full pl-8 pr-7 h-9 text-xs rounded-full bg-white dark:bg-white/[0.04] border border-black/10 dark:border-white/12 focus:outline-none focus:border-sky-500/50 text-foreground placeholder:text-muted-foreground transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 rounded-full text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>

              {activePlatform === "meituan" && (
                <div className="w-36 sm:w-44 min-w-0 shrink-0">
                  <CustomSelect
                    value={currentBatchId}
                    onChange={selectBatch}
                    options={batches.map((b) => ({ value: b.id, label: b.fileName }))}
                    placeholder="选择一份美团文件"
                    triggerClassName="h-9 rounded-full bg-white dark:bg-white/[0.04] border border-black/10 dark:border-white/12 px-3 text-xs font-bold text-foreground hover:border-black/20 dark:hover:border-white/20 transition-colors truncate"
                  />
                </div>
              )}

              {hasMeituanBatch && (
                <button
                  type="button"
                  onClick={handleDeleteBatch}
                  title="删除当前美团数据池"
                  className="h-9 w-9 flex items-center justify-center text-muted-foreground hover:text-rose-500 rounded-full hover:bg-rose-500/10 border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] transition-colors shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}

              {hasMeituanBatch && statusCounts.HAS_SUGGESTION > 0 && (
                <button
                  type="button"
                  onClick={handleAcceptAllPageSuggestions}
                  title="采纳本页推荐美团ID"
                  className="flex items-center gap-1 px-3 h-9 text-xs font-bold rounded-full bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25 hover:bg-sky-500/18 transition-colors cursor-pointer shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">采纳推荐</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => fetchShopProducts()}
                disabled={activePlatform === "meituan" && !hasMeituanBatch}
                title="刷新商品列表"
                className="h-9 w-9 flex shrink-0 items-center justify-center rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] hover:bg-black/5 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground disabled:opacity-40 transition-colors cursor-pointer"
              >
                <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
              </button>
            </div>
          </div>

          {/* 3. 系统商品主列表与配对操作 */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-2.5 custom-scrollbar">
            {activePlatform === "meituan" && !hasMeituanBatch ? (
              <p className="py-20 text-center text-sm text-muted-foreground">
                {batches.length ? "选择一份美团导入文件后开始配对" : "请先导入一份美团商品表格"}
              </p>
            ) : isLoading && products.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
                <Loader2 className="h-6 w-6 animate-spin text-sky-500" />
                <p className="text-xs font-bold">正在加载店铺商品与配对数据...</p>
              </div>
            ) : platformProducts.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 text-center space-y-2.5">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-black/[0.04] dark:bg-white/[0.06] text-muted-foreground">
                  <Package className="h-6 w-6 opacity-50" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-foreground">没有找到符合条件的系统商品</h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    可以尝试清除搜索词或切换状态筛选
                  </p>
                </div>
              </div>
            ) : (
              platformProducts.map((prod) => {
                const isBound = prod.isBound;
                const hasSuggestion = !isBound && prod.suggestedMeituanItem;
                const platformDraftKey = prod.shopProductId ? `${prod.shopProductId}:${activePlatform}` : "";
                const currentPlatformValue = String(prod[activePlatformConfig.field] || "");
                const draftPlatformValue = platformIdDrafts[platformDraftKey] ?? currentPlatformValue;
                const isSavingPlatformId = Boolean(savingPlatformIds[platformDraftKey]);
                const isPlatformValueChanged = draftPlatformValue.trim() !== currentPlatformValue.trim();

                return (
                  <div
                    key={prod.id}
                    className={cn(
                      "group relative flex min-w-0 flex-col gap-3 px-4 py-3.5 rounded-2xl border transition-colors",
                      activePlatform === "meituan" && isBound
                        ? "border-emerald-500/25 bg-emerald-500/[0.03] dark:bg-emerald-500/[0.04]"
                        : activePlatform === "meituan" && hasSuggestion
                        ? "border-sky-500/25 bg-sky-500/[0.03] dark:bg-sky-500/[0.04]"
                        : "border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-white/[0.02] hover:border-black/15 dark:hover:border-white/15"
                    )}
                  >
                    {/* 左侧：系统商品缩略图与主体信息 */}
                    <div className="flex items-center gap-3.5 flex-1 min-w-0">
                      <div className="relative h-11 w-11 sm:h-12 sm:w-12 shrink-0 overflow-hidden rounded-xl bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center">
                        {prod.image ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={prod.image}
                            alt={prod.name}
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              (e.currentTarget as HTMLElement).style.display = "none";
                            }}
                          />
                        ) : null}
                        <Package className="h-5 w-5 opacity-40 text-muted-foreground absolute pointer-events-none" />
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-foreground truncate max-w-xs sm:max-w-md">
                            {prod.shopProductName || prod.name}
                          </span>
                          {prod.category && (
                            <span className="text-[10px] font-bold bg-teal-500/10 text-teal-700 dark:text-teal-300 border border-teal-500/20 px-2 py-0.5 rounded-full shrink-0">
                              {prod.category.name}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-mono text-[11px] font-bold bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/20 px-2 py-0.5 rounded-full">
                            <span className="text-[10px] opacity-75">店内码/SKU:</span>
                            <span>{prod.shopSku || prod.sku || "未设置"}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 右侧：配对状态与操作 */}
                    <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:pl-[62px]">
                      {activePlatform === "meituan" && isBound && (
                        <div className="flex flex-wrap items-center gap-2">
                          {prod.meituanSkuMappings.map((mapping) => (
                            <div
                              key={mapping.id}
                              className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-xs"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              <div className="min-w-0 max-w-[180px]">
                                <span className="font-bold font-mono text-emerald-700 dark:text-emerald-300 text-xs">
                                  ID: {mapping.meituanSkuId}
                                </span>
                                {mapping.meituanName && (
                                  <span className="text-[10px] text-muted-foreground block truncate">
                                    {mapping.meituanName}
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  handleUnbindMeituan(
                                    prod.id,
                                    mapping.meituanSkuId,
                                    prod.name
                                  )
                                }
                                title="解除该美团ID关联"
                                className="p-0.5 rounded-full text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {activePlatform === "meituan" && hasSuggestion && (
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-2xl bg-sky-500/10 border border-sky-500/25 text-xs">
                          <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                          <div className="min-w-0 max-w-[160px]">
                            <span className="font-bold text-foreground block truncate text-xs">
                              {prod.suggestedMeituanItem?.name}
                            </span>
                            <span className="text-[10px] text-sky-600 dark:text-sky-400 font-mono font-bold block">
                              ID: {prod.suggestedMeituanItem?.meituanSkuId}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              handleBindMeituan(
                                prod,
                                prod.suggestedMeituanItem!
                              )
                            }
                            className="px-3 py-1 text-xs font-bold rounded-full bg-sky-600 hover:opacity-90 text-white transition-opacity shrink-0 cursor-pointer"
                          >
                            采纳
                          </button>
                        </div>
                      )}

                      {activePlatform === "meituan" ? (
                        <button
                          type="button"
                          onClick={() => setTargetProductForPicker(prod)}
                          className={cn(
                            "flex items-center gap-1.5 px-3.5 h-8.5 text-xs font-bold rounded-full transition-colors cursor-pointer",
                            isBound
                              ? "border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] hover:bg-black/5 dark:hover:bg-white/10 text-foreground"
                              : "bg-foreground text-background dark:bg-white dark:text-black hover:opacity-90"
                          )}
                        >
                          {isBound ? <Plus className="h-3.5 w-3.5" /> : <Search className="h-3.5 w-3.5" />}
                          <span>{isBound ? "追加美团ID" : "配对美团ID"}</span>
                        </button>
                      ) : (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto">
                          <div className="flex items-center gap-2 px-3.5 h-9 rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] min-w-0 sm:w-72 focus-within:border-sky-500/50">
                            <Tag className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                            <input
                              value={draftPlatformValue}
                              onChange={(event) =>
                                setPlatformIdDrafts((prev) => ({
                                  ...prev,
                                  [platformDraftKey]: event.target.value,
                                }))
                              }
                              placeholder={activePlatformConfig.placeholder}
                              className="w-full min-w-0 bg-transparent outline-none text-xs font-mono font-bold text-foreground placeholder:text-muted-foreground"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setTargetProductForPicker(prod)}
                            disabled={!prod.shopProductId}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-full text-xs font-bold border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] hover:bg-black/5 dark:hover:bg-white/10 text-foreground transition-colors disabled:opacity-40 cursor-pointer"
                          >
                            <Search className="h-3.5 w-3.5" />
                            <span>挑选</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSavePlatformId(prod)}
                            disabled={!prod.shopProductId || isSavingPlatformId || !isPlatformValueChanged}
                            className={cn(
                              "inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-full text-xs font-bold transition-opacity cursor-pointer disabled:cursor-not-allowed",
                              isPlatformValueChanged
                                ? "bg-foreground text-background dark:bg-white dark:text-black hover:opacity-90"
                                : "border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] text-muted-foreground opacity-55"
                            )}
                          >
                            {isSavingPlatformId ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                            <span>保存</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* 4. 底部分页栏 */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between px-5 sm:px-6 py-3.5 border-t border-black/[0.06] dark:border-white/[0.07] bg-black/[0.015] dark:bg-white/[0.02] text-xs text-muted-foreground shrink-0">
              <div className="font-mono tabular-nums">
                第 <span className="font-black text-foreground">{page}</span> /{" "}
                <span className="font-bold">{totalPages}</span> 页 (共{" "}
                <span className="font-bold">{total}</span> 个商品)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="flex items-center gap-1 px-4 h-9 rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 transition-colors font-bold text-foreground cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>上一页</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages}
                  className="flex items-center gap-1 px-4 h-9 rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 transition-colors font-bold text-foreground cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>下一页</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </motion.div>

        {/* 全功能大图美团商品挑选弹窗 */}
        <MeituanProductSelectionModal
          isOpen={Boolean(targetProductForPicker) && (activePlatform !== "meituan" || hasMeituanBatch)}
          onClose={() => setTargetProductForPicker(null)}
          targetProduct={targetProductForPicker}
          batches={batches}
          currentBatchId={currentBatchId}
          platform={activePlatform}
          platformLabel={activePlatformConfig.label}
          onSelect={(mItem) => {
            if (targetProductForPicker) {
              if (activePlatform === "meituan") {
                if (mItem.batchId !== currentBatchId) return;
                handleBindMeituan(targetProductForPicker, mItem);
              } else {
                handleSavePlatformId(targetProductForPicker, mItem.meituanSkuId);
              }
              setTargetProductForPicker(null);
            }
          }}
        />

        {/* 上传模态框 */}
        <UploadMeituanModal
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          platform={activePlatform}
          platformLabel={activePlatformConfig.label}
          onSuccess={(newBatchId) => {
            selectBatch(newBatchId);
            refreshMapping();
          }}
        />

        {/* 确认删除等弹窗 */}
        <ConfirmModal
          isOpen={confirmConfig.isOpen}
          title={confirmConfig.title}
          message={confirmConfig.message}
          onConfirm={confirmConfig.onConfirm}
          onClose={() =>
            setConfirmConfig((prev) => ({ ...prev, isOpen: false }))
          }
        />
      </div>
    </AnimatePresence>,
    document.body
  );
}
