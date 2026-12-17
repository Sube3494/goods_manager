"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarCheck,
  Check,
  Download,
  LayoutGrid,
  List,
  Package,
  PenSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Store,
  Tags,
  Upload,
  X,
} from "lucide-react";
import { BackButton } from "@/components/ui/BackButton";
import { useToast } from "@/components/ui/Toast";
import { BrushProduct, Product, Shop } from "@/lib/types";
import { useUser } from "@/hooks/useUser";
import { hasPermission, SessionUser } from "@/lib/permissions";
import { ProductSelectionModal } from "@/components/Purchases/ProductSelectionModal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ActionBar } from "@/components/ui/ActionBar";
import { ImportModal } from "@/components/Goods/ImportModal";
import { ExportProgressModal } from "@/components/ui/ExportProgressModal";
import { cn } from "@/lib/utils";

type KeywordFilter = "all" | "filled" | "missing";
type ViewMode = "grid" | "list";

const CARD_CLASS =
  "rounded-[28px] border border-black/8 bg-white/75 shadow-xs dark:border-white/10 dark:bg-white/4";

function cleanSku(raw?: string | null): string {
  return String(raw || "").replace(/\(自编\)|（自编）/gi, "").trim();
}

function getCategoryLabel(category: Product["category"]): string {
  if (!category) return "";
  return typeof category === "object" ? category.name || "" : String(category);
}

function formatInt(value: number): string {
  return Math.round(Number(value || 0)).toLocaleString("zh-CN");
}

async function getExcelImageSource(
  imageUrl?: string | null
): Promise<{ base64: string; extension: "jpeg" | "png" } | null> {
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
      const img =
        typeof window !== "undefined" ? new window.Image() : ({} as HTMLImageElement);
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
            resolve(null);
            return;
          }

          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0);

          const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
          if (blobUrl && rawBuffer) URL.revokeObjectURL(blobUrl);

          resolve({
            base64: dataUrl,
            extension: "jpeg",
          });
        } catch {
          if (blobUrl && rawBuffer) URL.revokeObjectURL(blobUrl);
          resolve(null);
        }
      };

      img.onerror = () => {
        if (blobUrl && rawBuffer) URL.revokeObjectURL(blobUrl);
        resolve(null);
      };

      img.src = blobUrl;
    });
  } catch (error) {
    console.error("Failed to prepare export image:", imageUrl, error);
    return null;
  }
}

function ProductsSkeleton({ viewMode }: { viewMode: ViewMode }) {
  if (viewMode === "list") {
    return (
      <div className={cn(CARD_CLASS, "overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06] animate-pulse motion-reduce:animate-none")}>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
            <div className="size-5 rounded-full bg-muted/40" />
            <div className="size-11 rounded-xl bg-muted/40" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-48 max-w-[70%] rounded bg-muted/45" />
              <div className="h-3 w-32 rounded bg-muted/30" />
            </div>
            <div className="hidden h-9 w-64 rounded-xl bg-muted/30 md:block" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5 animate-pulse motion-reduce:animate-none">
      {Array.from({ length: 10 }, (_, i) => (
        <div
          key={i}
          className="overflow-hidden rounded-[22px] border border-black/8 bg-white/75 dark:border-white/10 dark:bg-white/4"
        >
          <div className="aspect-[4/3] w-full bg-muted/35" />
          <div className="space-y-2.5 p-3.5">
            <div className="h-4 w-5/6 rounded bg-muted/45" />
            <div className="h-3 w-1/2 rounded bg-muted/30" />
            <div className="h-14 w-full rounded-xl bg-muted/25" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BrushProductsPage() {
  const { user, isLoading: userLoading } = useUser();
  const canManage = hasPermission(user as SessionUser | null, "brush:manage");
  const { showToast } = useToast();

  const [shops, setShops] = useState<Shop[]>([]);
  const [shopsLoaded, setShopsLoaded] = useState(false);
  const [selectedShopId, setSelectedShopId] = useState("");
  const [items, setItems] = useState<BrushProduct[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [keywordFilter, setKeywordFilter] = useState<KeywordFilter>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [editingKeywords, setEditingKeywords] = useState<Record<string, string>>({});
  const [selectedBrushProductIds, setSelectedBrushProductIds] = useState<string[]>([]);
  const lastSelectedIdRef = useRef<string | null>(null);
  const [savingProductId, setSavingProductId] = useState<string | null>(null);
  const [isBatchKeywordOpen, setIsBatchKeywordOpen] = useState(false);
  const [batchKeyword, setBatchKeyword] = useState("");
  const [isSavingBatchKeyword, setIsSavingBatchKeyword] = useState(false);
  const latestFetchIdRef = useRef(0);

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

  const getBrushSelectionKey = useCallback((item: BrushProduct) => {
    return String(item.product.shopProductId || item.productId || item.id);
  }, []);

  const fetchBrushProducts = useCallback(async () => {
    if (!selectedShopId) {
      latestFetchIdRef.current += 1;
      setItems([]);
      setIsLoading(false);
      return;
    }

    const fetchId = latestFetchIdRef.current + 1;
    latestFetchIdRef.current = fetchId;
    setIsLoading(true);
    try {
      const params = new URLSearchParams({
        page: "1",
        pageSize: "500",
        shopId: selectedShopId,
      });

      const res = await fetch(`/api/brush-products?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Fetch failed");
      const data = await res.json();
      if (latestFetchIdRef.current !== fetchId) return;
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (error) {
      console.error("Failed to fetch brush products:", error);
      showToast("加载刷单商品池失败", "error");
    } finally {
      if (latestFetchIdRef.current === fetchId) {
        setIsLoading(false);
      }
    }
  }, [selectedShopId, showToast]);

  useEffect(() => {
    if (userLoading || !canManage) return;

    const fetchShops = async () => {
      try {
        const res = await fetch("/api/shops?source=shipping-addresses");
        const data = await res.json().catch(() => ({ shops: [] }));
        if (!res.ok) {
          showToast(data?.error || "加载店铺失败", "error");
          setShops([]);
          setSelectedShopId("");
          return;
        }

        const nextShops: Shop[] = Array.isArray(data?.shops) ? data.shops : [];
        setShops(nextShops);
        setSelectedShopId((current) => {
          if (current && nextShops.some((shop) => shop.id === current)) return current;
          return nextShops[0]?.id || "";
        });
      } catch (error) {
        console.error("Failed to fetch shops:", error);
        showToast("加载店铺失败", "error");
        setShops([]);
        setSelectedShopId("");
      } finally {
        setShopsLoaded(true);
      }
    };

    void fetchShops();
  }, [canManage, showToast, userLoading]);

  useEffect(() => {
    if (canManage && selectedShopId) {
      void fetchBrushProducts();
    }
  }, [canManage, fetchBrushProducts, selectedShopId]);

  const suppliers = useMemo(() => {
    const list = items
      .map((item) => item.product.supplier)
      .filter((supplier): supplier is NonNullable<Product["supplier"]> => Boolean(supplier));
    const unique = new Map(list.map((supplier) => [supplier.id, supplier]));
    return Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
  }, [items]);

  const poolStats = useMemo(() => {
    const total = items.length;
    let filled = 0;
    const categorySet = new Set<string>();
    const supplierSet = new Set<string>();

    items.forEach((item) => {
      if (item.brushKeyword && item.brushKeyword.trim().length > 0) {
        filled += 1;
      }
      const cat = getCategoryLabel(item.product.category);
      if (cat) categorySet.add(cat);
      if (item.product.supplier?.id) supplierSet.add(item.product.supplier.id);
    });

    const missing = total - filled;
    const coveragePct = total > 0 ? Math.round((filled / total) * 100) : 0;

    return {
      total,
      filled,
      missing,
      coveragePct,
      categoryCount: categorySet.size,
      supplierCount: supplierSet.size,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const product = item.product;
      const matchesSearch =
        !keyword ||
        [product.name, product.sku, item.brushKeyword, product.remark, getCategoryLabel(product.category)].some(
          (value) => value?.toLowerCase().includes(keyword)
        );
      const matchesSupplier = !supplierFilter || product.supplierId === supplierFilter;
      const hasKeyword = Boolean(item.brushKeyword && item.brushKeyword.trim().length > 0);
      const matchesKeywordState =
        keywordFilter === "all" ||
        (keywordFilter === "filled" && hasKeyword) ||
        (keywordFilter === "missing" && !hasKeyword);

      return matchesSearch && matchesSupplier && matchesKeywordState;
    });
  }, [items, keywordFilter, searchQuery, supplierFilter]);

  const anySelected = selectedBrushProductIds.length > 0;
  const hasActiveFilters = Boolean(searchQuery || supplierFilter || keywordFilter !== "all");
  const dirtyCount = useMemo(
    () =>
      items.filter((item) => {
        if (!(item.id in editingKeywords)) return false;
        return editingKeywords[item.id] !== (item.brushKeyword ?? "");
      }).length,
    [editingKeywords, items]
  );

  useEffect(() => {
    setSelectedBrushProductIds((prev) => prev.filter((id) => items.some((item) => item.id === id)));
  }, [items]);

  const selectedShop = useMemo(
    () => shops.find((shop) => shop.id === selectedShopId) || null,
    [selectedShopId, shops]
  );

  const handleShopChange = (nextShopId: string) => {
    setSelectedShopId(nextShopId);
    setSupplierFilter("");
    clearSelection();
    setEditingKeywords({});
  };

  const handleAddProducts = async (products: Product[]) => {
    if (!selectedShopId) {
      showToast("请先选择店铺", "error");
      return;
    }

    try {
      const productItems = Array.from(
        new Map(
          products
            .map((product) => {
              const productId = String(product.sourceProductId || product.id || "").trim();
              const shopId = String(selectedShopId).trim();
              const shopProductId = String(product.shopProductId || "").trim();
              if (!productId && !shopProductId) return null;
              const dedupeKey = shopProductId || `${productId}:${shopId}`;
              return [
                dedupeKey,
                { productId, shopId: shopId || null, shopProductId: shopProductId || null },
              ];
            })
            .filter(
              (
                entry
              ): entry is [
                string,
                { productId: string; shopId: string | null; shopProductId: string | null },
              ] => Boolean(entry)
            )
        ).values()
      );
      const res = await fetch("/api/brush-products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: productItems }),
      });

      if (!res.ok) throw new Error("Add failed");

      showToast(`已加入 ${productItems.length} 个刷单商品`, "success");
      setIsPickerOpen(false);
      void fetchBrushProducts();
    } catch (error) {
      console.error("Failed to add brush products:", error);
      showToast("加入刷单商品池失败", "error");
    }
  };

  const handleKeywordChange = (itemId: string, value: string) => {
    setEditingKeywords((prev) => ({ ...prev, [itemId]: value }));
  };

  const handleRevertKeyword = (itemId: string) => {
    setEditingKeywords((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const clearSelection = () => {
    lastSelectedIdRef.current = null;
    setSelectedBrushProductIds([]);
  };

  const toggleSelectProduct = (brushProductId: string, shiftKey: boolean) => {
    const lastSelectedId = lastSelectedIdRef.current;
    if (shiftKey && lastSelectedId && selectedBrushProductIds.includes(lastSelectedId)) {
      const lastIndex = filteredItems.findIndex((item) => item.id === lastSelectedId);
      const currentIndex = filteredItems.findIndex((item) => item.id === brushProductId);
      if (lastIndex !== -1 && currentIndex !== -1) {
        window.getSelection()?.removeAllRanges();
        const start = Math.min(lastIndex, currentIndex);
        const end = Math.max(lastIndex, currentIndex);
        const rangeIds = filteredItems.slice(start, end + 1).map((item) => item.id);
        setSelectedBrushProductIds((prev) => Array.from(new Set([...prev, ...rangeIds])));
        lastSelectedIdRef.current = brushProductId;
        return;
      }
    }

    const isSelected = selectedBrushProductIds.includes(brushProductId);
    lastSelectedIdRef.current = isSelected ? null : brushProductId;
    setSelectedBrushProductIds((prev) =>
      isSelected ? prev.filter((id) => id !== brushProductId) : [...prev, brushProductId]
    );
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredItems.map((item) => item.id);
    const allSelected =
      filteredIds.length > 0 && filteredIds.every((id) => selectedBrushProductIds.includes(id));

    setSelectedBrushProductIds((prev) => {
      if (allSelected) {
        return prev.filter((id) => !filteredIds.includes(id));
      }
      return Array.from(new Set([...prev, ...filteredIds]));
    });
  };

  const handleSaveKeyword = async (item: BrushProduct) => {
    const rawValue = editingKeywords[item.id];
    if (savingProductId || isSavingBatchKeyword || rawValue === undefined || rawValue === (item.brushKeyword ?? "")) return;
    setSavingProductId(item.id);
    try {
      const nextKeyword = rawValue.trim();
      const res = await fetch("/api/brush-products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          brushProductId: item.id,
          brushKeyword: nextKeyword,
        }),
      });

      if (!res.ok) throw new Error("Update failed");

      setItems((prev) =>
        prev.map((current) =>
          current.id === item.id ? { ...current, brushKeyword: nextKeyword } : current
        )
      );
      handleRevertKeyword(item.id);
      showToast("刷单关键词已保存", "success");
    } catch (error) {
      console.error("Failed to update brush keyword:", error);
      showToast("更新刷单关键词失败", "error");
    } finally {
      setSavingProductId(null);
    }
  };

  const handleBatchSaveKeyword = async () => {
    const brushKeyword = batchKeyword.trim();
    if (!brushKeyword || !anySelected || savingProductId || isSavingBatchKeyword) return;

    const ids = new Set(selectedBrushProductIds);
    setIsSavingBatchKeyword(true);
    try {
      const response = await fetch("/api/brush-products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brushProductIds: [...ids], brushKeyword }),
      });
      const result = await response.json();
      if (!response.ok) {
        showToast(result.error || "批量设置关键词失败", "error");
        return;
      }

      setItems((current) => current.map((item) =>
        ids.has(item.id) ? { ...item, brushKeyword: result.brushKeyword } : item
      ));
      setEditingKeywords((current) =>
        Object.fromEntries(Object.entries(current).filter(([id]) => !ids.has(id)))
      );
      setSelectedBrushProductIds((current) => current.filter((id) => !ids.has(id)));
      setIsBatchKeywordOpen(false);
      showToast(`已设置 ${result.count} 个商品的关键词`, "success");
    } catch {
      showToast("批量设置关键词失败", "error");
    } finally {
      setIsSavingBatchKeyword(false);
    }
  };

  const resetFilters = () => {
    setSearchQuery("");
    setSupplierFilter("");
    setKeywordFilter("all");
  };

  const handleBatchRemove = () => {
    if (selectedBrushProductIds.length === 0) return;

    setConfirmConfig({
      isOpen: true,
      title: "批量移出刷单商品池",
      message: `确定将选中的 ${selectedBrushProductIds.length} 个商品移出刷单商品池吗？不会删除原商品资料。`,
      onConfirm: async () => {
        try {
          const res = await fetch("/api/brush-products", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productIds: selectedBrushProductIds }),
          });

          if (!res.ok) throw new Error("Batch delete failed");

          showToast(`已移出 ${selectedBrushProductIds.length} 个刷单商品`, "success");
          setItems((prev) => prev.filter((item) => !selectedBrushProductIds.includes(item.id)));
          clearSelection();
        } catch (error) {
          console.error("Failed to batch remove brush products:", error);
          showToast("批量移除失败", "error");
        }
      },
    });
  };

  const [exportProgress, setExportProgress] = useState<{
    isOpen: boolean;
    current: number;
    total: number;
  } | null>(null);
  const exportCancelledRef = useRef(false);

  const handleCancelExport = useCallback(() => {
    exportCancelledRef.current = true;
  }, []);

  const handleExport = useCallback(async () => {
    exportCancelledRef.current = false;
    showToast("正在准备导出数据...", "info");
    try {
      if (filteredItems.length === 0) {
        showToast("没有可导出的刷单商品", "error");
        return;
      }

      const sortedItems = [...filteredItems].sort((a, b) => {
        const catA = getCategoryLabel(a.product.category) || "未分类";
        const catB = getCategoryLabel(b.product.category) || "未分类";
        if (catA !== catB) {
          if (catA === "未分类") return 1;
          if (catB === "未分类") return -1;
          return catA.localeCompare(catB, "zh-CN");
        }
        return (a.product.name || "").localeCompare(b.product.name || "", "zh-CN");
      });

      setExportProgress({ isOpen: true, current: 0, total: sortedItems.length });

      const exportData = sortedItems.map((item) => ({
        商品图片: "",
        商品名称: item.product.name,
        "SKU/店内码": item.product.sku || "",
        分类: getCategoryLabel(item.product.category) || "未分类",
        供应商: item.product.supplier?.name || "",
        刷单关键词: item.brushKeyword || "",
        备注: item.product.remark || "",
        加入时间: item.createdAt ? new Date(item.createdAt).toLocaleString() : "",
      }));

      const ExcelJS = (await import("exceljs")).default;
      const { saveAs } = await import("file-saver");

      const workbook = new ExcelJS.Workbook();
      const worksheet = workbook.addWorksheet("刷单商品库");

      const headers = Object.keys(exportData[0]);
      const headerRow = worksheet.addRow(headers);
      headerRow.font = { bold: true };

      exportData.forEach((row) => {
        worksheet.addRow(headers.map((header) => row[header as keyof typeof row]));
      });

      worksheet.columns = headers.map((header) => ({
        header,
        key: header,
        width:
          header === "商品图片"
            ? 22
            : header === "商品名称"
              ? 34
              : header === "刷单关键词" || header === "备注"
                ? 24
                : 18,
      }));

      worksheet.eachRow((row: import("exceljs").Row) => {
        row.eachCell((cell: import("exceljs").Cell) => {
          cell.font = { ...cell.font, name: "微软雅黑" };
          cell.alignment = { vertical: "middle", wrapText: true };
        });
      });

      let processedCount = 0;
      const concurrency = 6;
      for (let i = 0; i < sortedItems.length; i += concurrency) {
        if (exportCancelledRef.current) {
          showToast("导出已取消", "info");
          return;
        }
        const chunk = sortedItems.slice(i, i + concurrency);
        await Promise.all(
          chunk.map(async (item, idx) => {
            const index = i + idx;
            const rowNumber = index + 2;
            const row = worksheet.getRow(rowNumber);
            row.height = 108;

            if (item.product.image && !exportCancelledRef.current) {
              const image = await getExcelImageSource(item.product.image);
              if (image && !exportCancelledRef.current) {
                const imageId = workbook.addImage({
                  base64: image.base64,
                  extension: image.extension,
                });

                worksheet.addImage(imageId, {
                  tl: { col: 0.1, row: rowNumber - 1 + 0.08 },
                  ext: { width: 118, height: 118 },
                });
              } else if (!image) {
                worksheet.getCell(`A${rowNumber}`).value = "无图";
                worksheet.getCell(`A${rowNumber}`).alignment = {
                  horizontal: "center",
                  vertical: "middle",
                };
              }
            } else if (!item.product.image) {
              worksheet.getCell(`A${rowNumber}`).value = "无图";
              worksheet.getCell(`A${rowNumber}`).alignment = {
                horizontal: "center",
                vertical: "middle",
              };
            }
            processedCount++;
            setExportProgress({
              isOpen: true,
              current: processedCount,
              total: sortedItems.length,
            });
          })
        );
      }

      if (exportCancelledRef.current) {
        showToast("导出已取消", "info");
        return;
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const timestamp = new Date()
        .toLocaleString("sv-SE", { hour12: false })
        .replace(" ", "_")
        .replace(/:/g, "-");
      saveAs(
        new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        `刷单商品库_${timestamp}.xlsx`
      );
      showToast(`已导出 ${filteredItems.length} 条刷单商品`, "success");
    } catch (error) {
      console.error("Failed to export brush products:", error);
      showToast("导出失败，请重试", "error");
    } finally {
      setExportProgress(null);
    }
  }, [filteredItems, showToast]);

  const handleImport = useCallback(
    async (rows: Record<string, unknown>[] | Record<string, unknown[]>) => {
      if (!selectedShopId) {
        showToast("请先选择店铺", "error");
        return;
      }

      try {
        const payload = Array.isArray(rows) ? rows : [];
        const res = await fetch("/api/brush-products/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rows: payload, shopId: selectedShopId }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data?.error || "导入失败", "error");
          return;
        }

        void fetchBrushProducts();
        const summary = [
          data?.success ? `新增 ${data.success} 条` : "",
          data?.updated ? `更新 ${data.updated} 条` : "",
          data?.failed ? `失败 ${data.failed} 条` : "",
        ]
          .filter(Boolean)
          .join("，");

        showToast(summary || "导入完成", data?.failed ? "info" : "success");
      } catch (error) {
        console.error("Failed to import brush products:", error);
        showToast("导入失败", "error");
      }
    },
    [fetchBrushProducts, selectedShopId, showToast]
  );

  if (userLoading) {
    return (
      <div className="space-y-4 sm:space-y-5">
        <div className="h-18 w-56 animate-pulse rounded-2xl bg-muted/35" />
        <div className={cn(CARD_CLASS, "h-28 animate-pulse")} />
        <ProductsSkeleton viewMode="grid" />
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="py-24 text-center">
        <div className="mx-auto mb-5 flex h-18 w-18 items-center justify-center rounded-full bg-muted/30">
          <Tags size={32} className="text-muted-foreground/45" />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">暂无访问权限</h1>
        <p className="mt-2 text-sm text-muted-foreground">您没有管理刷单商品池的权限。</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24 sm:space-y-5">
      {/* 1. 顶部导航与操作栏 */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <BackButton
            fallbackHref="/brush"
            className="group inline-flex h-8.5 items-center gap-1.5 rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold text-muted-foreground transition-colors hover:border-black/15 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20"
          >
            <ArrowLeft size={14} className="transition-transform group-hover:-translate-x-0.5" />
            <span>返回刷单中心</span>
          </BackButton>

          {/* 子页快捷互跳 */}
          <div className="hidden items-center gap-1.5 sm:flex">
            <Link
              href="/brush-plans"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-[11.5px] font-bold text-muted-foreground transition-colors hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
            >
              <CalendarCheck size={12.5} className="text-amber-500" />
              <span>安排表</span>
            </Link>
            <Link
              href="/brush-orders"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-[11.5px] font-bold text-muted-foreground transition-colors hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
            >
              <PenSquare size={12.5} className="text-sky-500" />
              <span>刷单订单</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
                  刷单商品池
                </h1>
                {selectedShop ? (
                  <span className="rounded-full border border-sky-500/20 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                    {selectedShop.name}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-[13px]">
                按店铺维护常用补单商品与搜索关键词，排单时直接调用
              </p>
            </div>

            <button
              type="button"
              onClick={() => void fetchBrushProducts()}
              disabled={isLoading || !selectedShopId}
              aria-label="刷新商品池"
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:text-foreground disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] sm:hidden"
            >
              <RefreshCw size={14} className={cn(isLoading && "animate-spin")} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-2">
            <button
              type="button"
              onClick={() => setIsImportOpen(true)}
              className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:border-black/15 hover:bg-black/[0.02] active:scale-[0.98] dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] sm:px-4"
            >
              <Upload size={13.5} className="shrink-0 text-muted-foreground" />
              <span className="truncate">导入</span>
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={filteredItems.length === 0}
              className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:border-black/15 hover:bg-black/[0.02] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] sm:px-4"
            >
              <Download size={13.5} className="shrink-0 text-muted-foreground" />
              <span className="truncate">导出</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!selectedShopId) {
                  showToast("请先选择店铺", "error");
                  return;
                }
                setIsPickerOpen(true);
              }}
              disabled={!selectedShopId}
              className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/20 transition-opacity hover:opacity-92 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:px-4.5"
            >
              <Plus size={14.5} className="shrink-0" />
              <span className="truncate sm:hidden">添加</span>
              <span className="hidden truncate sm:inline">添加商品</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchBrushProducts()}
              disabled={isLoading || !selectedShopId}
              title="刷新商品池"
              aria-label="刷新商品池"
              className="hidden h-9.5 w-9.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:border-black/15 hover:text-foreground disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 sm:inline-flex"
            >
              <RefreshCw size={14} className={cn(isLoading && "animate-spin")} />
            </button>
          </div>
        </div>
      </header>

      {/* 2. 紧凑单卡「商品池概况」Hero 条 */}
      <section className={cn(CARD_CLASS, "relative overflow-hidden p-4 sm:p-5")}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-clip rounded-[inherit]"
        >
          <div className="absolute -left-16 -top-16 h-44 w-64 rounded-full bg-sky-500/[0.06] blur-3xl dark:bg-sky-400/[0.09]" />
          <div className="absolute -right-16 -top-16 h-44 w-56 rounded-full bg-emerald-500/[0.045] blur-3xl dark:bg-emerald-400/[0.07]" />
        </div>

        <div className="relative z-10 grid grid-cols-2 gap-3.5 lg:grid-cols-[minmax(190px,1.05fr)_minmax(220px,1.35fr)_minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-0 lg:divide-x lg:divide-black/[0.06] dark:lg:divide-white/[0.07]">
          {/* 在池总数 */}
          <div className="lg:pr-5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
              <span className="size-1.5 rounded-full bg-sky-500" />
              <span>当前店铺在池</span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-mono tabular-nums">
              <span className="text-[28px] leading-none font-black tracking-tight text-foreground sm:text-[34px]">
                {formatInt(poolStats.total)}
              </span>
              <span className="font-sans text-xs font-semibold text-muted-foreground">件</span>
              {hasActiveFilters ? (
                <span className="ml-1.5 rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                  筛出 {formatInt(filteredItems.length)}
                </span>
              ) : null}
            </div>
          </div>

          {/* 关键词覆盖率 */}
          <div className="lg:px-5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-emerald-500" />
                关键词覆盖率
              </span>
              <span
                className={cn(
                  "font-mono text-[11px] font-black tabular-nums",
                  poolStats.coveragePct === 100 && poolStats.total > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-foreground"
                )}
              >
                {poolStats.coveragePct}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
              <div
                className={cn(
                  "h-full rounded-full transition-[width] duration-300",
                  poolStats.coveragePct === 100 && poolStats.total > 0
                    ? "bg-emerald-500"
                    : "bg-sky-500"
                )}
                style={{ width: `${poolStats.coveragePct}%` }}
              />
            </div>
            <div className="mt-1.5 font-mono text-[10.5px] tabular-nums text-muted-foreground">
              已设 <strong className="text-foreground">{formatInt(poolStats.filled)}</strong> /{" "}
              {formatInt(poolStats.total)} 件
            </div>
          </div>

          {/* 待设词快捷入口 */}
          <button
            type="button"
            onClick={() =>
              setKeywordFilter((prev) => (prev === "missing" ? "all" : "missing"))
            }
            className={cn(
              "cursor-pointer rounded-xl text-left transition-colors lg:rounded-none lg:px-5",
              keywordFilter === "missing" && "text-amber-600 dark:text-amber-300"
            )}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
              <span className="size-1.5 rounded-full bg-amber-500" />
              <span>待设关键词</span>
              {poolStats.missing > 0 ? (
                <span className="rounded-full bg-amber-500/12 px-1.5 py-px text-[9.5px] font-bold text-amber-700 dark:text-amber-300">
                  {keywordFilter === "missing" ? "已筛选" : "点击筛选"}
                </span>
              ) : null}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-mono tabular-nums">
              <span
                className={cn(
                  "text-2xl leading-none font-black sm:text-[26px]",
                  poolStats.missing > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                )}
              >
                {formatInt(poolStats.missing)}
              </span>
              <span className="font-sans text-xs font-semibold text-muted-foreground">
                {poolStats.missing > 0 ? "件" : "全部齐备"}
              </span>
            </div>
          </button>

          {/* 分类与供应商 */}
          <div className="lg:pl-5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-muted-foreground">
              <span>分类 / 供应商</span>
              {dirtyCount > 0 ? (
                <span className="rounded-full bg-sky-500/12 px-2 py-px font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300">
                  {dirtyCount} 项未保存
                </span>
              ) : null}
            </div>
            <div className="mt-1.5 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl leading-none font-black text-foreground sm:text-[26px]">
                {formatInt(poolStats.categoryCount)}
              </span>
              <span className="font-sans text-[11px] text-muted-foreground">类</span>
              <span className="text-muted-foreground/30">/</span>
              <span className="text-2xl leading-none font-black text-foreground sm:text-[26px]">
                {formatInt(poolStats.supplierCount)}
              </span>
              <span className="font-sans text-[11px] text-muted-foreground">家</span>
            </div>
          </div>
        </div>

        {/* 多店铺快捷切换条 */}
        {shops.length > 1 ? (
          <div className="relative z-10 mt-3.5 flex items-center gap-1.5 overflow-x-auto border-t border-black/[0.055] pt-3 pb-0.5 no-scrollbar dark:border-white/[0.065]">
            <span className="mr-1 shrink-0 text-[10.5px] font-bold text-muted-foreground/80">
              切换店铺
            </span>
            {shops.map((shop) => {
              const active = shop.id === selectedShopId;
              return (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => handleShopChange(shop.id)}
                  className={cn(
                    "inline-flex h-7 shrink-0 cursor-pointer items-center rounded-full px-3 text-[11.5px] font-bold transition-colors",
                    active
                      ? "bg-foreground text-background shadow-2xs"
                      : "bg-black/[0.035] text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
                  )}
                >
                  {shop.name}
                </button>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* 3. 筛选与视图工具栏 */}
      <section className={cn(CARD_CLASS, "p-3 sm:px-4 sm:py-3.5")}>
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          {/* 搜索框 */}
          <div className="flex h-11 min-w-0 shrink-0 items-center gap-2.5 rounded-full border border-black/8 bg-white pl-4 pr-1 transition-colors focus-within:border-primary/35 dark:border-white/10 dark:bg-white/[0.04] lg:h-9.5 lg:flex-1">
            <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
            <input
              type="text"
              enterKeyHint="search"
              aria-label="搜索商品名称、SKU、分类或刷单关键词"
              placeholder="搜索名称、SKU、分类或关键词"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-full min-w-0 flex-1 border-none bg-transparent text-base font-medium text-foreground outline-none placeholder:text-sm placeholder:text-muted-foreground lg:text-[13px] lg:placeholder:text-[13px]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="清空搜索"
                className="inline-flex h-full w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
            {/* 店铺下拉（配合快捷条，店铺很多时也支持搜索） */}
            <CustomSelect
              options={shops.map((shop) => ({ value: shop.id, label: shop.name }))}
              value={selectedShopId}
              onChange={handleShopChange}
              placeholder="选择店铺"
              matchTriggerWidth={false}
              className="h-9.5 w-full sm:w-36"
              triggerClassName="h-full w-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
            />

            {/* 供应商下拉 */}
            <CustomSelect
              options={[
                { value: "", label: "全部供应商" },
                ...suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name })),
              ]}
              value={supplierFilter}
              onChange={setSupplierFilter}
              matchTriggerWidth={false}
              className="h-9.5 w-full sm:w-36"
              triggerClassName="h-full w-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
            />

            {/* 关键词状态三态胶囊 */}
            <div className="col-span-2 flex items-center justify-between gap-2 sm:col-span-1 sm:justify-start">
              <div className="grid h-9.5 flex-1 grid-cols-3 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04] sm:inline-flex sm:flex-initial">
                {(
                  [
                    { value: "all", label: "全部", count: poolStats.total },
                    { value: "filled", label: "已设词", count: poolStats.filled },
                    { value: "missing", label: "待设词", count: poolStats.missing },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setKeywordFilter(tab.value)}
                    className={cn(
                      "inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-full px-2.5 text-[11.5px] font-bold whitespace-nowrap transition-colors",
                      keywordFilter === tab.value
                        ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10px] opacity-70 tabular-nums">
                      {tab.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* 网格 / 列表切换 */}
              <div className="inline-flex h-9.5 shrink-0 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  title="网格视图"
                  aria-label="网格视图"
                  className={cn(
                    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors",
                    viewMode === "grid"
                      ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  title="列表视图（适合批量维护关键词）"
                  aria-label="列表视图"
                  className={cn(
                    "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors",
                    viewMode === "list"
                      ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. 商品展示区（网格 / 列表双视图） */}
      {isLoading || !shopsLoaded ? (
        <ProductsSkeleton viewMode={viewMode} />
      ) : filteredItems.length === 0 ? (
        <div
          className={cn(
            CARD_CLASS,
            "flex flex-col items-center justify-center gap-3 px-6 py-20 text-center"
          )}
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted/30 text-muted-foreground/40">
            <Tags size={28} />
          </div>
          <h3 className="text-base font-black text-foreground">
            {items.length === 0 ? "当前店铺刷单商品池还是空的" : "没有找到匹配的商品"}
          </h3>
          <p className="max-w-sm text-xs text-muted-foreground">
            {items.length === 0
              ? "先从店铺商品库里挑选常用补单商品加进来，后续排单与录单都会更顺手。"
              : "试试更换关键词、供应商或切换关键词状态筛选。"}
          </p>
          {items.length === 0 && selectedShopId ? (
            <button
              type="button"
              onClick={() => setIsPickerOpen(true)}
              className="mt-1 inline-flex h-9.5 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground"
            >
              <Plus size={14} />
              <span>挑选商品加入</span>
            </button>
          ) : hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-1 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-4 text-xs font-bold text-foreground hover:bg-black/[0.03] dark:border-white/12 dark:bg-white/[0.05]"
            >
              <RotateCcw size={13} />
              <span>清除筛选条件</span>
            </button>
          ) : null}
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          {filteredItems.map((item) => {
            const product = item.product;
            const sku = cleanSku(product.sku);
            const category = getCategoryLabel(product.category);
            const editingValue = editingKeywords[item.id] ?? item.brushKeyword ?? "";
            const isDirty = editingValue !== (item.brushKeyword ?? "");
            const hasSavedKeyword = Boolean(item.brushKeyword && item.brushKeyword.trim());
            const isSelected = selectedBrushProductIds.includes(item.id);
            const isSaving = savingProductId === item.id;

            return (
              <article
                key={item.id}
                className={cn(
                  "group relative flex flex-col overflow-hidden rounded-[22px] border bg-white/85 shadow-2xs transition-colors dark:bg-white/[0.04]",
                  isSelected
                    ? "border-foreground/35 bg-black/[0.03] ring-1 ring-inset ring-foreground/20 dark:border-white/35 dark:bg-white/[0.08]"
                    : "border-black/8 hover:border-black/16 dark:border-white/10 dark:hover:border-white/18"
                )}
              >
                {/* 商品主图（点击勾选按钮选择） */}
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/[0.03] dark:bg-white/[0.03]">
                  {product.image ? (
                    <Image
                      src={product.image}
                      alt={product.name}
                      fill
                      sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 20vw"
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      unoptimized
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
                      <Package size={26} />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={(event) => toggleSelectProduct(item.id, event.shiftKey)}
                    aria-label={isSelected ? "取消选择" : "选择商品"}
                    className={cn(
                      "absolute left-2.5 top-2.5 z-10 inline-flex size-6 cursor-pointer items-center justify-center rounded-full border-2 transition-all",
                      isSelected
                        ? "border-foreground bg-foreground text-background"
                        : anySelected
                          ? "border-white/80 bg-black/25 text-transparent dark:border-white/40"
                          : "border-white/80 bg-black/25 text-transparent opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                    )}
                  >
                    <Check size={12} strokeWidth={3.5} />
                  </button>

                  {category ? (
                    <span className="pointer-events-none absolute right-2 top-2 max-w-[96px] truncate rounded-full bg-black/55 px-2 py-0.5 text-[9.5px] font-semibold text-white">
                      {category}
                    </span>
                  ) : null}
                </div>

                {/* 内容区 */}
                <div className="flex flex-1 flex-col p-3 sm:p-3.5">
                  <h3
                    title={product.name}
                    className="line-clamp-2 min-h-[34px] text-[12.5px] leading-snug font-bold text-foreground sm:min-h-[38px] sm:text-[13.5px]"
                  >
                    {product.name}
                  </h3>

                  <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] text-muted-foreground">
                    {sku ? (
                      <span className="max-w-full truncate rounded-md bg-black/[0.045] px-1.5 py-px font-mono tabular-nums dark:bg-white/[0.065]">
                        {sku}
                      </span>
                    ) : null}
                    {product.supplier?.name ? (
                      <span className="hidden max-w-[116px] items-center gap-0.5 truncate rounded-md bg-black/[0.035] px-1.5 py-px dark:bg-white/[0.05] sm:inline-flex">
                        <Store size={9.5} className="shrink-0 opacity-70" />
                        <span className="truncate">{product.supplier.name}</span>
                      </span>
                    ) : null}
                  </div>

                  {/* 紧凑关键词编辑区 */}
                  <div className="mt-auto pt-3">
                    <div className="mb-1 flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-muted-foreground">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            isDirty
                              ? "bg-sky-500"
                              : hasSavedKeyword
                                ? "bg-emerald-500"
                                : "bg-amber-500/70"
                          )}
                        />
                        {isDirty ? "待保存" : hasSavedKeyword ? "搜索关键词" : "待设关键词"}
                      </span>
                      {isDirty ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleRevertKeyword(item.id)}
                            disabled={isSaving}
                            className="cursor-pointer rounded-full px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                          >
                            撤销
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveKeyword(item)}
                            disabled={isSaving}
                            className="cursor-pointer rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                          >
                            {isSaving ? "保存中" : "保存"}
                          </button>
                        </div>
                      ) : null}
                    </div>
                    <textarea
                      value={editingValue}
                      onChange={(e) => handleKeywordChange(item.id, e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && isDirty) {
                          e.preventDefault();
                          void handleSaveKeyword(item);
                        }
                      }}
                      placeholder="填写搜索提示词（Ctrl+Enter 保存）"
                      rows={2}
                      className={cn(
                        "w-full resize-none rounded-xl border bg-black/[0.02] px-2.5 py-1.5 text-[11.5px] leading-relaxed font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/55 dark:bg-white/[0.03] sm:text-xs",
                        isDirty
                          ? "border-sky-500/45 bg-white dark:bg-[#0f1522]"
                          : "border-black/[0.06] focus:border-primary/35 focus:bg-white dark:border-white/[0.08] dark:focus:bg-[#0f1522]"
                      )}
                    />
                  </div>

                  {product.remark ? (
                    <div
                      title={product.remark}
                      className="mt-2 line-clamp-1 rounded-lg bg-amber-500/[0.08] px-2 py-1 text-[10.5px] text-amber-700 dark:text-amber-300"
                    >
                      备注：{product.remark}
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* 列表视图（适合快速批量维护关键词） */
        <section className={cn(CARD_CLASS, "isolate overflow-hidden")}>
          <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            {filteredItems.map((item) => {
              const product = item.product;
              const sku = cleanSku(product.sku);
              const category = getCategoryLabel(product.category);
              const editingValue = editingKeywords[item.id] ?? item.brushKeyword ?? "";
              const isDirty = editingValue !== (item.brushKeyword ?? "");
              const hasSavedKeyword = Boolean(item.brushKeyword && item.brushKeyword.trim());
              const isSelected = selectedBrushProductIds.includes(item.id);
              const isSaving = savingProductId === item.id;

              return (
                <div
                  key={item.id}
                  className={cn(
                    "flex flex-col gap-2.5 px-4 py-3 transition-colors sm:px-5 md:flex-row md:items-center md:gap-4",
                    isSelected
                      ? "bg-black/[0.04] dark:bg-white/[0.07]"
                      : "hover:bg-black/[0.015] dark:hover:bg-white/[0.02]"
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <button
                      type="button"
                      onClick={(event) => toggleSelectProduct(item.id, event.shiftKey)}
                      aria-label={isSelected ? "取消选择" : "选择商品"}
                      className={cn(
                        "inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition-colors",
                        isSelected
                          ? "border-foreground bg-foreground text-background"
                          : "border-muted-foreground/35 hover:border-foreground/60"
                      )}
                    >
                      {isSelected ? <Check size={11} strokeWidth={3.5} /> : null}
                    </button>

                    <div className="relative size-11 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                      {product.image ? (
                        <Image
                          src={product.image}
                          alt={product.name}
                          fill
                          unoptimized
                          className="object-cover"
                          sizes="44px"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
                          <Package size={16} />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p
                        title={product.name}
                        className="truncate text-[13px] font-bold text-foreground"
                      >
                        {product.name}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-muted-foreground">
                        {sku ? (
                          <span className="rounded-md bg-black/[0.045] px-1.5 py-px font-mono tabular-nums dark:bg-white/[0.065]">
                            {sku}
                          </span>
                        ) : null}
                        {category ? (
                          <span className="rounded-md bg-black/[0.035] px-1.5 py-px dark:bg-white/[0.05]">
                            {category}
                          </span>
                        ) : null}
                        {product.supplier?.name ? (
                          <span className="inline-flex items-center gap-0.5 text-muted-foreground/85">
                            <Store size={10} />
                            {product.supplier.name}
                          </span>
                        ) : null}
                        {product.remark ? (
                          <span className="truncate text-amber-600 dark:text-amber-400">
                            · {product.remark}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* 行内快捷关键词输入 */}
                  <div className="flex items-center gap-2 pl-8 md:w-[340px] md:shrink-0 md:pl-0 lg:w-[400px]">
                    <div className="relative flex-1">
                      <span
                        title={isDirty ? "待保存" : hasSavedKeyword ? "已设关键词" : "待设关键词"}
                        className={cn(
                          "pointer-events-none absolute left-3 top-1/2 size-1.5 -translate-y-1/2 rounded-full",
                          isDirty
                            ? "bg-sky-500"
                            : hasSavedKeyword
                              ? "bg-emerald-500"
                              : "bg-amber-500/75"
                        )}
                      />
                      <input
                        type="text"
                        value={editingValue}
                        onChange={(e) => handleKeywordChange(item.id, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && isDirty) {
                            e.preventDefault();
                            void handleSaveKeyword(item);
                          } else if (e.key === "Escape" && isDirty) {
                            handleRevertKeyword(item.id);
                          }
                        }}
                        placeholder="输入搜索关键词，回车保存..."
                        className={cn(
                          "h-9 w-full rounded-full border bg-black/[0.02] pl-6.5 pr-3 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/55 dark:bg-white/[0.03]",
                          isDirty
                            ? "border-sky-500/45 bg-white dark:bg-[#0f1522]"
                            : "border-black/[0.06] focus:border-primary/35 focus:bg-white dark:border-white/[0.08] dark:focus:bg-[#0f1522]"
                        )}
                      />
                    </div>
                    {isDirty ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleSaveKeyword(item)}
                          disabled={isSaving}
                          className="h-8.5 shrink-0 cursor-pointer rounded-full bg-primary px-3 text-[11px] font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                        >
                          {isSaving ? "保存中" : "保存"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRevertKeyword(item.id)}
                          disabled={isSaving}
                          aria-label="撤销修改"
                          className="inline-flex size-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground hover:text-foreground dark:border-white/10"
                        >
                          <X size={13} />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <ProductSelectionModal
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onSelect={(products) => void handleAddProducts(products)}
        selectedIds={items.map((item) => getBrushSelectionKey(item))}
        pinSelected={false}
        selectedBadgeLabel="已加入刷单库"
        unselectedOnlyLabel="显示未加入"
        unselectedOnlyTitle="切换是否只显示未加入刷单商品库的商品"
        showPrice={false}
        showSku={true}
        fetchPath="/api/purchase-products"
        title={selectedShop ? `选择要加入 ${selectedShop.name} 的商品` : "先选择店铺"}
        showPlatformSelector={false}
        allowLibrarySwitch={false}
        query={selectedShopId ? { shopId: selectedShopId } : undefined}
        emptyStateText={selectedShop ? `${selectedShop.name} 还没有可选商品` : "请先选择店铺"}
      />

      <ImportModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImport={handleImport}
        title="导入刷单商品"
        description="支持按导出表头回填刷单商品库，至少填写商品名称或 SKU，可同时带入刷单关键词。"
        templateFileName="刷单商品导入模板.xlsx"
        templateData={[
          {
            商品名称: "示例商品",
            "SKU/店内码": "EXAMPLE-001",
            刷单关键词: "按摩仪 送礼",
          },
        ]}
      />

      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        message={confirmConfig.message}
        variant="warning"
        onConfirm={confirmConfig.onConfirm}
        onClose={() => setConfirmConfig((prev) => ({ ...prev, isOpen: false }))}
      />

      <ActionBar
        selectedCount={isBatchKeywordOpen ? 0 : selectedBrushProductIds.length}
        totalCount={filteredItems.length}
        onToggleSelectAll={toggleSelectAllFiltered}
        onClear={clearSelection}
        onDelete={handleBatchRemove}
        label="个商品"
        extraActions={[{
          label: "设置关键词",
          title: "批量设置关键词",
          icon: <Tags size={14} />,
          onClick: () => {
            setBatchKeyword("");
            setIsBatchKeywordOpen(true);
          },
        }]}
      />

      <ConfirmModal
        isOpen={isBatchKeywordOpen}
        title="批量设置关键词"
        variant="info"
        message={
          <span className="block w-full space-y-3 text-left">
            <span className="block">将为选中的 {selectedBrushProductIds.length} 个商品设置同一个关键词，覆盖已有关键词和未保存的编辑。</span>
            <input
              aria-label="搜索关键词"
              autoFocus
              value={batchKeyword}
              onChange={(event) => setBatchKeyword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void handleBatchSaveKeyword();
                }
              }}
              disabled={isSavingBatchKeyword}
              placeholder="输入搜索关键词"
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none focus:border-primary sm:text-sm"
            />
          </span>
        }
        confirmLabel={isSavingBatchKeyword ? "保存中…" : "应用到选中商品"}
        confirmDisabled={!batchKeyword.trim() || !anySelected || Boolean(savingProductId) || isSavingBatchKeyword}
        closeOnConfirm={false}
        onConfirm={() => void handleBatchSaveKeyword()}
        onClose={() => {
          if (!isSavingBatchKeyword) setIsBatchKeywordOpen(false);
        }}
      />

      {exportProgress && (
        <ExportProgressModal
          isOpen={exportProgress.isOpen}
          current={exportProgress.current}
          total={exportProgress.total}
          title="正在生成刷单商品库 Excel 数据包"
          subtitle="正在抓取转码商品主图并排版单元格，请稍候..."
          onCancel={handleCancelExport}
        />
      )}
    </div>
  );
}
