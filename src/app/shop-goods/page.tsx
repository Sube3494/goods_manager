"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { nanoid } from "nanoid/non-secure";
import { AnimatePresence, motion } from "framer-motion";
import { Search, Plus, Store, X, ArrowUp, Trash2, AlertCircle, ListOrdered, Save, Check, Link2, ArrowRightLeft, ChevronUp, ChevronDown, Boxes, Upload, Download, CopyPlus, FileSpreadsheet, LayoutGrid, TableProperties, Loader2 } from "lucide-react";
import Link from "next/link";
import { ImportModal } from "@/components/Goods/ImportModal";
import { GoodsCard } from "@/components/Goods/GoodsCard";
import { QuickEditTable } from "@/components/Goods/QuickEditTable";
import { BatchEditModal } from "@/components/Goods/BatchEditModal";
import { BatchBundleModal, BundleSubItem } from "@/components/Goods/BatchBundleModal";
import { GoodsCardSkeleton } from "@/components/Goods/GoodsCardSkeleton";
import { ProductFormModal } from "@/components/Goods/ProductFormModal";
import { PurchaseOrderModal } from "@/components/Purchases/PurchaseOrderModal";
import { ProductSelectionModal } from "@/components/Purchases/ProductSelectionModal";
import { MeituanMappingModal } from "@/components/ShopGoods/MeituanMappingModal";
import { TransferStockModal, TransferItem } from "@/components/ShopGoods/TransferStockModal";
import { ImportFromShopDialog } from "@/components/ShopGoods/ImportFromShopDialog";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ActionBar } from "@/components/ui/ActionBar";
import { useToast } from "@/components/ui/Toast";
import { useDebounce } from "@/hooks/useDebounce";
import { ExportProgressModal } from "@/components/ui/ExportProgressModal";
import { Category, Product, Shop, ShopCatalogItem, Supplier, PurchaseOrder } from "@/lib/types";
import { cn } from "@/lib/utils";
import { EXCLUDED_SHOP_SORT_NUMBER, buildShopSortUpdate, setShopSortExcluded, getShopSortGroupName, reconcileShopSortCategories, renumberShopSortRows, restoreShopSortDraftRows } from "@/lib/shopSortWorkbench";
import { parseShopSortDraft, shopSortDraftFingerprint, type ShopSortDraft } from "@/lib/shopSortDraft";
import { saveAccountShopSortDraft } from "@/lib/shopSortDraftClient";

interface ShopProductsResponse {
  items?: ShopCatalogItem[];
  total?: number;
  hasMore?: boolean;
}

type SortWorkbenchRow = ShopCatalogItem & {
  sortExcluded: boolean;
  skuInput: string;
  sortGroupNameInput: string;
  sortCategoryNameInput: string;
};

type SortWorkbenchCategory = {
  id: string;
  name: string;
  rangeSize: string;
};

function getShopSortDraftKey(shopId: string) {
  return `shop-sort-draft:${shopId}`;
}

function getIncrementingCodeNumber(value: string | null | undefined) {
  const match = String(value || "").trim().match(/(\d+)(\D*)$/);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

async function loadAndConvertImageForExcel(imageUrl: string): Promise<{ buffer: ArrayBuffer; width?: number; height?: number; extension: "jpeg" | "png" } | null> {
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

function ShopSortWorkbench({
  isOpen,
  shop,
  onClose,
  onSaved,
}: {
  isOpen: boolean;
  shop: Shop | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const [rows, setRows] = useState<SortWorkbenchRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [startNumber, setStartNumber] = useState("1001");
  const [categories, setCategories] = useState<SortWorkbenchCategory[]>([]);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [selectedCategoryName, setSelectedCategoryName] = useState<string | null>("all");
  const [batchTargetCategoryName, setBatchTargetCategoryName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [draggingCategoryId, setDraggingCategoryId] = useState<string | null>(null);
  const [draggingRowId, setDraggingRowId] = useState<string | null>(null);
  const [hasRestoredDraft, setHasRestoredDraft] = useState(false);
  const [isDraftReady, setIsDraftReady] = useState(false);
  const [draftShopId, setDraftShopId] = useState("");
  const [deleteCategoryTarget, setDeleteCategoryTarget] = useState<SortWorkbenchCategory | null>(null);
  const activeShopIdRef = useRef<string | null>(null);
  const draftSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const latestDraftRef = useRef<{ shopId: string; draft: ShopSortDraft } | null>(null);
  const loadedDraftFingerprintRef = useRef("");
  const hasEditedDraftRef = useRef(false);
  const draftSaveSequenceRef = useRef(0);
  const [draftSaveStatus, setDraftSaveStatus] = useState<"loading" | "ready" | "saving" | "saved" | "error">("loading");
  const [draftSaveError, setDraftSaveError] = useState("");

  const persistDraft = useCallback((shopId: string, draft: ShopSortDraft) => {
    const sequence = ++draftSaveSequenceRef.current;
    setDraftSaveStatus("saving");
    setDraftSaveError("");
    const pending = draftSaveQueueRef.current.catch(() => undefined).then(async () => {
      await saveAccountShopSortDraft(shopId, draft);
    });
    draftSaveQueueRef.current = pending;
    void pending.then(() => {
      if (sequence === draftSaveSequenceRef.current) setDraftSaveStatus("saved");
    }, (error: unknown) => {
      if (sequence === draftSaveSequenceRef.current) {
        setDraftSaveStatus("error");
        setDraftSaveError(error instanceof Error ? error.message : "账户排序记忆保存失败");
      }
    });
    return pending;
  }, []);

  const retryDraftSave = useCallback(async () => {
    const latest = latestDraftRef.current;
    if (!latest || latest.shopId !== shop?.id) return;
    try {
      await persistDraft(latest.shopId, latest.draft);
      showToast("当前排序已保存到账户", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "保存失败，请重试", "error");
    }
  }, [persistDraft, shop?.id, showToast]);

  const closeWorkbench = useCallback(async () => {
    try {
      const latest = latestDraftRef.current;
      if (latest && latest.shopId === shop?.id && hasEditedDraftRef.current) await persistDraft(latest.shopId, latest.draft);
      else await draftSaveQueueRef.current;
      onClose();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "排序记忆尚未保存到账户，请重试", "error");
    }
  }, [onClose, persistDraft, shop?.id, showToast]);

  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return;
    const previousOverflow = document.body.style.overflow;
    const previousOverscrollBehavior = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "contain";
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscrollBehavior;
    };
  }, [isOpen]);

  const loadRows = useCallback(async () => {
    if (!shop?.id) return;
    const currentShopId = shop.id;
    activeShopIdRef.current = currentShopId;
    setIsDraftReady(false);
    setLoadError("");
    latestDraftRef.current = null;
    loadedDraftFingerprintRef.current = "";
    hasEditedDraftRef.current = false;
    setDraftSaveStatus("loading");
    setDraftShopId("");
    setRows([]);
    setCategories([]);
    setIsLoading(true);
    try {
      await draftSaveQueueRef.current.catch(() => undefined);
      const query = new URLSearchParams({
        shopId: currentShopId,
        all: "true",
        sortBy: "sortNumber-asc",
      });
      const productsRes = await fetch(`/api/shop-products?${query.toString()}`, { cache: "no-store" });
      const data: ShopProductsResponse = await productsRes.json().catch(() => ({}));
      if (!productsRes.ok) {
        throw new Error("加载排序商品失败");
      }
      const loadedRows = (Array.isArray(data.items) ? data.items : []).map((item) => ({
        ...item,
        sortExcluded: item.sortNumber === EXCLUDED_SHOP_SORT_NUMBER,
        skuInput: item.sortNumber === EXCLUDED_SHOP_SORT_NUMBER ? "" : item.sku || "",
        sortGroupNameInput: item.sortGroupName || "",
        sortCategoryNameInput: item.sortGroupName || "",
      }));
      let nextRows = loadedRows;
      let nextStartNumber = "1001";
      let nextCategories = Array.from(
        new Set(
          [
            ...loadedRows
              .map((row) => getShopSortGroupName(row))
              .filter(Boolean),
          ]
        )
      ).map((name) => ({ id: `${name}-${nanoid()}`, name, rangeSize: "" }));
      let restoredDraft = false;

      {
        const draftResponse = await fetch(`/api/shops/${currentShopId}/sort-draft`, { cache: "no-store" });
        if (!draftResponse.ok) throw new Error("加载账户排序记忆失败");
        const draftData = await draftResponse.json();
        let draft = parseShopSortDraft(draftData.draft);
        if (draftData.draft !== null && !draft) throw new Error("账户排序记忆格式不正确");
        if (!draft) {
          let legacyDraft: ShopSortDraft | null = null;
          try {
            const draftRaw = localStorage.getItem(getShopSortDraftKey(currentShopId));
            legacyDraft = draftRaw ? parseShopSortDraft(JSON.parse(draftRaw)) : null;
          } catch { /* 旧浏览器草稿不可读时仍可使用账户存储。 */ }
          if (legacyDraft) {
            const migrationResponse = await fetch(`/api/shops/${currentShopId}/sort-draft`, {
              method: "PUT", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ draft: legacyDraft, importOnly: true }),
            });
            if (!migrationResponse.ok) throw new Error("旧排序草稿导入账户失败");
            draft = parseShopSortDraft((await migrationResponse.json()).draft);
            if (!draft) throw new Error("旧排序草稿导入账户失败");
            // 导入成功也保留原浏览器草稿，供恢复核对；账户记录仍是正常读取来源。
          }
        }
        if (draft) {
          nextRows = restoreShopSortDraftRows(loadedRows, draft.rows);
          nextStartNumber = draft.startNumber || nextStartNumber;
          nextCategories = draft.categories;
          restoredDraft = true;
        }
      }

      nextRows = nextRows.map(row => row.sortExcluded ? setShopSortExcluded(row, true) : row);
      nextCategories = reconcileShopSortCategories(nextRows, nextCategories, (name) => ({
        id: `${name}-${nanoid()}`, name, rangeSize: "",
      }));

      if (activeShopIdRef.current !== currentShopId) return;
      const loadedDraft: ShopSortDraft = {
        startNumber: nextStartNumber, categories: nextCategories, updatedAt: Date.now(),
        rows: nextRows.map(row => ({
          id: row.id, sortExcluded: row.sortExcluded, skuInput: row.skuInput,
          sortGroupNameInput: row.sortGroupNameInput, sortCategoryNameInput: row.sortCategoryNameInput,
        })),
      };
      loadedDraftFingerprintRef.current = shopSortDraftFingerprint(loadedDraft);
      latestDraftRef.current = { shopId: currentShopId, draft: loadedDraft };
      setDraftSaveStatus(restoredDraft ? "saved" : "ready");
      setStartNumber(nextStartNumber);
      setRows(nextRows);
      setSelectedRowIds([]);
      setSelectedCategoryName("all");
      setBatchTargetCategoryName("");
      setSearchQuery("");
      setCategories(nextCategories);
      setHasRestoredDraft(restoredDraft);
      setDraftShopId(currentShopId);
      setIsDraftReady(true);
      if (restoredDraft) {
        showToast("已恢复账户保存的排序记忆", "info");
      }
    } catch (error) {
      console.error("Failed to load shop sort rows:", error);
      setLoadError(error instanceof Error ? error.message : "加载排序商品失败");
      setDraftSaveStatus("error");
      showToast(error instanceof Error ? error.message : "加载排序商品失败", "error");
    } finally {
      if (activeShopIdRef.current === currentShopId) {
        setIsLoading(false);
      }
    }
  }, [shop?.id, showToast]);

  useEffect(() => {
    if (isOpen) void loadRows();
    return () => { activeShopIdRef.current = null; };
  }, [isOpen, loadRows]);

  useEffect(() => {
    if (!isOpen || !isDraftReady || !shop?.id || draftShopId !== shop.id) return;
    const draft: ShopSortDraft = {
      startNumber,
      categories,
      rows: rows.map((row) => ({
        id: row.id,
        sortExcluded: row.sortExcluded,
        skuInput: row.skuInput,
        sortGroupNameInput: row.sortGroupNameInput,
        sortCategoryNameInput: row.sortCategoryNameInput,
      })),
      updatedAt: Date.now(),
    };
    latestDraftRef.current = { shopId: shop.id, draft };
    // 打开窗口或读取默认商品不属于编辑，不能因此覆盖服务器上的记忆。
    const fingerprint = shopSortDraftFingerprint(draft);
    if (fingerprint === loadedDraftFingerprintRef.current) return;
    hasEditedDraftRef.current = true;
    loadedDraftFingerprintRef.current = fingerprint;
    void persistDraft(shop.id, draft).catch(() => undefined);
  }, [categories, draftShopId, isDraftReady, isOpen, persistDraft, rows, shop?.id, startNumber]);

  const updateRow = useCallback((id: string, field: "skuInput" | "sortGroupNameInput", value: string) => {
    setRows((prev) =>
      prev.map((row) =>
        row.id === id && !row.sortExcluded
          ? {
              ...row,
              [field]: value,
              ...(field === "sortGroupNameInput" ? { sortCategoryNameInput: value } : {}),
            }
          : row
      )
    );
  }, []);

  const renumberRowsByCategoryOrder = useCallback((sourceRows: SortWorkbenchRow[], orderedCategories: SortWorkbenchCategory[]) => {
    return renumberShopSortRows(sourceRows, orderedCategories, startNumber);
  }, [startNumber]);

  const completeTemporaryCategories = useCallback(() => {
    setCategories((previous) => reconcileShopSortCategories(rows, previous, (name) => ({
      id: `${name}-${nanoid()}`, name, rangeSize: "",
    })));
  }, [rows]);

  const syncCategoriesFromRows = useCallback((nextRows: SortWorkbenchRow[], preferredOrder = categories) => {
    const names = Array.from(
      new Set(nextRows.map((row) => getShopSortGroupName(row)).filter(Boolean))
    );
    const existingByName = new Map(preferredOrder.map((category) => [category.name, category]));
    return [
      ...preferredOrder.filter((category) => names.includes(category.name)),
      ...names
        .filter((name) => !existingByName.has(name))
        .map((name) => ({ id: `${name}-${nanoid()}`, name, rangeSize: "" })),
    ];
  }, [categories]);

  const addCategory = useCallback(() => {
    const name = newCategoryName.trim();
    if (!name) {
      showToast("请输入临时分类名称", "error");
      return;
    }
    if (categories.some((category) => category.name === name)) {
      showToast("这个临时分类已存在", "error");
      return;
    }
    setCategories((prev) => [...prev, { id: `${name}-${nanoid()}`, name, rangeSize: "" }]);
    setSelectedCategoryName(name);
    setNewCategoryName("");
  }, [categories, newCategoryName, showToast]);

  const pinCategoryToTop = useCallback((id: string) => {
    setCategories((prev) => {
      const index = prev.findIndex((category) => category.id === id);
      if (index <= 0) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.unshift(item);
      setRows((prevRows) => renumberRowsByCategoryOrder(prevRows, next));
      return next;
    });
  }, [renumberRowsByCategoryOrder]);

  const deleteCategory = useCallback((category: SortWorkbenchCategory) => {
    if (!category) return;
    const productCount = rows.filter((row) => row.sortGroupNameInput === category.name).length;

    setCategories((prev) => {
      const nextBase = prev.filter((item) => item.id !== category.id);
      const needsUngrouped = productCount > 0 && !nextBase.some((item) => item.name === "未分组");
      const next = needsUngrouped
        ? [...nextBase, { id: `未分组-${nanoid()}`, name: "未分组", rangeSize: category.rangeSize || "" }]
        : nextBase;
      setRows((prevRows) => {
        const movedRows = prevRows.map((row) =>
          row.sortGroupNameInput === category.name
            ? { ...row, sortGroupNameInput: "未分组", sortCategoryNameInput: "未分组" }
            : row
        );
        return renumberRowsByCategoryOrder(movedRows, next);
      });
      return next;
    });
    setSelectedCategoryName((current) => (current === category.name ? "all" : current));
    setBatchTargetCategoryName((current) => (current === category.name ? "" : current));
    setDeleteCategoryTarget(null);
  }, [renumberRowsByCategoryOrder, rows]);

  const renameCategory = useCallback((id: string, value: string) => {
    const nextName = value.trim();
    setCategories((prev) => prev.map((category) => (category.id === id ? { ...category, name: value } : category)));
    if (!nextName) return;
    const oldName = categories.find((category) => category.id === id)?.name;
    if (!oldName || oldName === nextName) return;
    setRows((prev) =>
      prev.map((row) =>
        row.sortGroupNameInput === oldName
          ? { ...row, sortGroupNameInput: nextName, sortCategoryNameInput: row.sortCategoryNameInput === oldName ? nextName : row.sortCategoryNameInput }
          : row
      )
    );
    setSelectedCategoryName((current) => (current === oldName ? nextName : current));
  }, [categories]);

  const updateCategoryRange = useCallback((id: string, value: string) => {
    setCategories((prev) => {
      const next = prev.map((category) => (category.id === id ? { ...category, rangeSize: value } : category));
      setRows((prevRows) => renumberRowsByCategoryOrder(prevRows, next));
      return next;
    });
  }, [renumberRowsByCategoryOrder]);

  const handleCategoryDrop = useCallback((targetId: string) => {
    if (!draggingCategoryId || draggingCategoryId === targetId) return;
    setCategories((prev) => {
      const fromIndex = prev.findIndex((category) => category.id === draggingCategoryId);
      const toIndex = prev.findIndex((category) => category.id === targetId);
      if (fromIndex < 0 || toIndex < 0) return prev;
      const next = [...prev];
      const [item] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, item);
      setRows((prevRows) => renumberRowsByCategoryOrder(prevRows, next));
      return next;
    });
    setDraggingCategoryId(null);
  }, [draggingCategoryId, renumberRowsByCategoryOrder]);

  const applyCategoryToSelected = useCallback((categoryName: string) => {
    if (selectedRowIds.length === 0) {
      showToast("请先勾选商品", "error");
      return;
    }
    const count = selectedRowIds.length;
    setRows((prev) => {
      const nextRows = prev.map((row) =>
        !row.sortExcluded && selectedRowIds.includes(row.id)
          ? { ...row, sortGroupNameInput: categoryName, sortCategoryNameInput: categoryName }
          : row
      );
      return renumberRowsByCategoryOrder(nextRows, categories);
    });
    setSelectedRowIds([]);
    setBatchTargetCategoryName("");
    showToast(`已把 ${count} 件商品改到「${categoryName}」`, "success");
  }, [categories, renumberRowsByCategoryOrder, selectedRowIds, showToast]);

  const applyBatchTargetCategory = useCallback(() => {
    if (!batchTargetCategoryName) {
      showToast("请选择要转移到的临时分类", "error");
      return;
    }
    applyCategoryToSelected(batchTargetCategoryName);
  }, [applyCategoryToSelected, batchTargetCategoryName, showToast]);

  const fillGroupsFromOriginalCategory = useCallback(() => {
    setRows((prev) => {
      const nextRows = prev.map((row) => {
        if (row.sortExcluded) return row;
        const groupName = row.categoryName || "未分类";
        return {
          ...row,
          sortGroupNameInput: groupName,
          sortCategoryNameInput: groupName,
        };
      });
      setCategories(syncCategoriesFromRows(nextRows, []));
      return nextRows;
    });
    showToast("已用原分类初始化临时分类", "success");
  }, [showToast, syncCategoriesFromRows]);

  const autoNumberByGroup = useCallback(() => {
    setRows((prev) => renumberRowsByCategoryOrder(prev, categories));
    showToast("已按临时分类生成店内码", "success");
  }, [categories, renumberRowsByCategoryOrder, showToast]);

  const sortedPreview = useMemo(
    () => {
      const orderByName = new Map(categories.map((category, index) => [category.name.trim(), index]));
      const normalizedQuery = searchQuery.trim().toLowerCase();

      return [...rows]
        .filter((row) => {
          if (selectedCategoryName === "__excluded") {
            return row.sortExcluded && (!normalizedQuery || String(row.name || row.productName || "").toLowerCase().includes(normalizedQuery));
          }
          if (row.sortExcluded) return false;
          const groupName = getShopSortGroupName(row);
          const matchesCategory = selectedCategoryName === "all"
            || (selectedCategoryName === null ? !groupName : groupName === selectedCategoryName.trim());
          if (!matchesCategory) return false;

          if (!normalizedQuery) return true;
          const name = String(row.name || row.productName || "").toLowerCase();
          const skuInput = String(row.skuInput || "").toLowerCase();
          const sku = String(row.sku || "").toLowerCase();
          const jdSku = String(row.jdSkuId || "").toLowerCase();
          const mtSku = String(row.meituanSkuId || "").toLowerCase();
          const group = getShopSortGroupName(row).toLowerCase();
          return name.includes(normalizedQuery) || skuInput.includes(normalizedQuery) || sku.includes(normalizedQuery) || jdSku.includes(normalizedQuery) || mtSku.includes(normalizedQuery) || group.includes(normalizedQuery);
        })
        .sort((a, b) => {
          const groupA = getShopSortGroupName(a);
          const groupB = getShopSortGroupName(b);
          const orderA = orderByName.has(groupA) ? orderByName.get(groupA)! : Number.MAX_SAFE_INTEGER;
          const orderB = orderByName.has(groupB) ? orderByName.get(groupB)! : Number.MAX_SAFE_INTEGER;
          if (orderA !== orderB) return orderA - orderB;
          const numberA = getIncrementingCodeNumber(a.skuInput);
          const numberB = getIncrementingCodeNumber(b.skuInput);
          if (numberA !== numberB) return numberA - numberB;
          return (a.name || "").localeCompare(b.name || "", "zh-CN");
        });
    },
    [categories, rows, searchQuery, selectedCategoryName]
  );

  const handleRowDrop = useCallback((targetId: string) => {
    if (selectedCategoryName === "__excluded") return;
    if (!draggingRowId || draggingRowId === targetId) return;
    let blockedByCategory = false;
    setRows((prev) => {
      const fromRow = prev.find((row) => row.id === draggingRowId);
      const targetRow = prev.find((row) => row.id === targetId);
      if (!fromRow || !targetRow) return prev;
      const fromGroup = getShopSortGroupName(fromRow);
      const targetGroup = getShopSortGroupName(targetRow);
      if (fromGroup !== targetGroup) {
        blockedByCategory = true;
        return prev;
      }
      const orderedIds = sortedPreview.map((row) => row.id);
      const fromIndex = orderedIds.indexOf(draggingRowId);
      const toIndex = orderedIds.indexOf(targetId);
      if (fromIndex < 0 || toIndex < 0) return prev;
      const nextIds = [...orderedIds];
      const [movedId] = nextIds.splice(fromIndex, 1);
      nextIds.splice(toIndex, 0, movedId);
      const visibleOrderById = new Map(nextIds.map((id, index) => [id, index]));
      const nextRows = [...prev].sort((a, b) => {
        const orderA = visibleOrderById.has(a.id) ? visibleOrderById.get(a.id)! : Number.MAX_SAFE_INTEGER;
        const orderB = visibleOrderById.has(b.id) ? visibleOrderById.get(b.id)! : Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) return orderA - orderB;
        return 0;
      });
      return renumberRowsByCategoryOrder(nextRows, categories);
    });
    if (blockedByCategory) {
      showToast("只能在同一个临时分类内调整商品顺序", "error");
    }
    setDraggingRowId(null);
  }, [categories, draggingRowId, renumberRowsByCategoryOrder, showToast, sortedPreview, selectedCategoryName]);

  const pinRowToCategoryTop = useCallback((rowId: string) => {
    const targetRow = rows.find((row) => row.id === rowId);
    if (!targetRow || targetRow.sortExcluded) return;
    const targetGroup = getShopSortGroupName(targetRow);
    const groupRows = sortedPreview.filter((row) => getShopSortGroupName(row) === targetGroup);
    if (groupRows[0]?.id === rowId) return;

    const nextGroupIds = [rowId, ...groupRows.map((row) => row.id).filter((id) => id !== rowId)];
    const groupOrderById = new Map(nextGroupIds.map((id, index) => [id, index]));

    setRows((prev) => {
      const sourceOrderById = new Map(prev.map((row, index) => [row.id, index]));
      const nextRows = [...prev].sort((a, b) => {
        const groupA = getShopSortGroupName(a);
        const groupB = getShopSortGroupName(b);
        if (groupA === targetGroup && groupB === targetGroup) {
          return (groupOrderById.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (groupOrderById.get(b.id) ?? Number.MAX_SAFE_INTEGER);
        }
        return (sourceOrderById.get(a.id) ?? 0) - (sourceOrderById.get(b.id) ?? 0);
      });
      return renumberRowsByCategoryOrder(nextRows, categories);
    });
  }, [categories, renumberRowsByCategoryOrder, rows, sortedPreview]);

  const moveRowInCategory = useCallback((rowId: string, direction: 'up' | 'down') => {
    const targetRow = rows.find((row) => row.id === rowId);
    if (!targetRow || targetRow.sortExcluded) return;
    const targetGroup = getShopSortGroupName(targetRow);
    const groupRows = sortedPreview.filter((row) => getShopSortGroupName(row) === targetGroup);
    const currentIndex = groupRows.findIndex((row) => row.id === rowId);
    if (currentIndex < 0) return;
    const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= groupRows.length) return;

    const nextGroupRows = [...groupRows];
    const [moved] = nextGroupRows.splice(currentIndex, 1);
    nextGroupRows.splice(targetIndex, 0, moved);

    const groupOrderById = new Map(nextGroupRows.map((row, index) => [row.id, index]));

    setRows((prev) => {
      const sourceOrderById = new Map(prev.map((row, index) => [row.id, index]));
      const nextRows = [...prev].sort((a, b) => {
        const groupA = getShopSortGroupName(a);
        const groupB = getShopSortGroupName(b);
        if (groupA === targetGroup && groupB === targetGroup) {
          return (groupOrderById.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (groupOrderById.get(b.id) ?? Number.MAX_SAFE_INTEGER);
        }
        return (sourceOrderById.get(a.id) ?? 0) - (sourceOrderById.get(b.id) ?? 0);
      });
      return renumberRowsByCategoryOrder(nextRows, categories);
    });
  }, [categories, renumberRowsByCategoryOrder, rows, sortedPreview]);

  const changedCount = useMemo(
    () =>
      rows.filter((row) =>
        row.sortExcluded !== (row.sortNumber === EXCLUDED_SHOP_SORT_NUMBER) ||
        (row.skuInput || "") !== (row.sku || "") ||
        (row.sortGroupNameInput || "") !== (row.sortGroupName || "") ||
        (row.sortCategoryNameInput || "") !== (row.sortGroupName || "")
      ).length,
    [rows]
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((row) => {
      if (row.sortExcluded) return;
      const name = getShopSortGroupName(row);
      counts.set(name, (counts.get(name) || 0) + 1);
    });
    return counts;
  }, [rows]);

  const unassignedCount = categoryCounts.get("") || 0;

  const visibleRowIds = useMemo(() => sortedPreview.map((row) => row.id), [sortedPreview]);
  const firstRowIdByGroup = useMemo(() => {
    const next = new Map<string, string>();
    sortedPreview.forEach((row) => {
      const groupName = getShopSortGroupName(row);
      if (!next.has(groupName)) next.set(groupName, row.id);
    });
    return next;
  }, [sortedPreview]);
  const allVisibleSelected = visibleRowIds.length > 0 && visibleRowIds.every((id) => selectedRowIds.includes(id));

  const toggleRowSelection = useCallback((id: string) => {
    setSelectedRowIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }, []);

  const toggleVisibleSelection = useCallback(() => {
    setSelectedRowIds((prev) => {
      if (allVisibleSelected) {
        return prev.filter((id) => !visibleRowIds.includes(id));
      }
      return Array.from(new Set([...prev, ...visibleRowIds]));
    });
  }, [allVisibleSelected, visibleRowIds]);

  const saveRows = useCallback(async () => {
    if (!shop?.id || !isDraftReady) return;
    setIsSaving(true);
    try {
      const latest = latestDraftRef.current;
      if (latest?.shopId === shop.id) await persistDraft(shop.id, latest.draft);
      const categoryOrderByName = new Map(categories.map((category, index) => [category.name.trim(), index]));
      const orderedRows = rows.filter(row => !row.sortExcluded).sort((a, b) => {
        const groupA = getShopSortGroupName(a);
        const groupB = getShopSortGroupName(b);
        const categoryOrderA = categoryOrderByName.get(groupA) ?? Number.MAX_SAFE_INTEGER;
        const categoryOrderB = categoryOrderByName.get(groupB) ?? Number.MAX_SAFE_INTEGER;
        if (categoryOrderA !== categoryOrderB) return categoryOrderA - categoryOrderB;
        const skuNumberA = getIncrementingCodeNumber(a.skuInput);
        const skuNumberB = getIncrementingCodeNumber(b.skuInput);
        if (skuNumberA !== skuNumberB) return skuNumberA - skuNumberB;
        return (a.name || "").localeCompare(b.name || "", "zh-CN");
      });
      const sortNumberById = new Map(orderedRows.map((row, index) => [row.id, index + 1]));
      const updates = rows.map((row) => ({
        ...buildShopSortUpdate(row, sortNumberById.get(row.id) ?? null),
      }));
      const res = await fetch(`/api/shops/${shop.id}/products/batch`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ updates }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || "应用排序失败", "error");
        return;
      }
      setHasRestoredDraft(false);
      showToast(`已应用 ${updates.length} 件店铺商品排序`, "success");
      await onSaved();
      onClose();
    } catch (error) {
      console.error("Failed to save shop sort rows:", error);
      showToast("应用排序失败", "error");
    } finally {
      setIsSaving(false);
    }
  }, [categories, isDraftReady, onClose, onSaved, persistDraft, rows, shop?.id, showToast]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (deleteCategoryTarget) {
        setDeleteCategoryTarget(null);
        return;
      }
      void closeWorkbench();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, deleteCategoryTarget, closeWorkbench]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      <motion.div
        key="shop-sort-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        className="fixed inset-0 z-9998 bg-black/55"
        onClick={() => { void closeWorkbench(); }}
      />
      <motion.div
        key="shop-sort-panel"
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.16 }}
        className="fixed inset-0 z-9999 mx-auto flex max-w-7xl flex-col overflow-hidden border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] sm:inset-x-6 sm:top-4 sm:bottom-4 sm:rounded-[28px]"
      >
        <div className="flex flex-col gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:py-4">
          <div className="flex items-start justify-between gap-3 min-w-0">
            <div className="flex items-start gap-3 min-w-0">
              <div className="mt-0.5 hidden h-9 w-9 shrink-0 items-center justify-center rounded-full border border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400 sm:flex">
                <ListOrdered size={17} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <h2 className="text-base font-black text-foreground">店铺商品排序</h2>
                  <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    {draftSaveStatus === "loading" ? "正在读取账户记忆" : draftSaveStatus === "ready" ? "修改后保存到账户" : draftSaveStatus === "saving" ? "正在保存到账户" : draftSaveStatus === "error" ? "账户保存失败，请重试" : "已保存到账户"}
                  </span>
                  {hasRestoredDraft && (
                    <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                      已恢复草稿
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{shop?.name || "当前店铺"} · 以临时分类排序；不参与排序的商品会清空店内码；点击“应用到店铺”保存</p>
                {draftSaveStatus === "error" && draftSaveError && <p className="mt-1 text-xs text-rose-500">{draftSaveError}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => { void closeWorkbench(); }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10 cursor-pointer lg:hidden"
              title="关闭"
              aria-label="关闭"
            >
              <X size={16} />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 shrink-0 sm:flex sm:flex-wrap sm:items-center">
            {draftSaveStatus === "error" && isDraftReady && (
              <button type="button" onClick={() => { void retryDraftSave(); }} className="col-span-3 sm:col-span-1 h-9 rounded-full border border-rose-500/35 bg-rose-500/10 px-3.5 text-xs font-bold text-rose-600 dark:text-rose-400 cursor-pointer">
                重试保存到账户
              </button>
            )}
            <button type="button" onClick={fillGroupsFromOriginalCategory} className="inline-flex h-9 items-center justify-center rounded-full border border-black/10 bg-white px-2.5 sm:px-3.5 text-[11px] sm:text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10 cursor-pointer whitespace-nowrap">
              <span className="sm:hidden">原分类初始化</span>
              <span className="hidden sm:inline">用原分类初始化</span>
            </button>
            <button type="button" onClick={autoNumberByGroup} className="inline-flex h-9 items-center justify-center gap-1 sm:gap-1.5 rounded-full bg-foreground px-2.5 sm:px-4 text-[11px] sm:text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black cursor-pointer whitespace-nowrap">
              <ListOrdered size={13} className="shrink-0 sm:h-3.5 sm:w-3.5" />
              <span>生成店内码</span>
            </button>
            <button type="button" onClick={() => { void saveRows(); }} disabled={isSaving || rows.length === 0} className="inline-flex h-9 items-center justify-center gap-1 sm:gap-1.5 rounded-full bg-emerald-600 px-2.5 sm:px-4 text-[11px] sm:text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer whitespace-nowrap">
              <Save size={13} className="shrink-0 sm:h-3.5 sm:w-3.5" />
              <span>{isSaving ? "应用中" : `应用到店铺${changedCount ? ` (${changedCount})` : ""}`}</span>
            </button>
            <button
              type="button"
              onClick={() => { void closeWorkbench(); }}
              className="hidden h-9 w-9 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10 cursor-pointer lg:inline-flex"
              title="关闭"
              aria-label="关闭"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="grid gap-3 border-b border-black/[0.06] bg-black/[0.015] px-4 py-3 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 md:grid-cols-[160px_minmax(0,1fr)_260px]">
          <label className="text-xs font-bold text-muted-foreground">
            起始店内码
            <input value={startNumber} onChange={(e) => setStartNumber(e.target.value)} placeholder="如 1001 / N1 / A001" className="mt-1 h-9.5 w-full rounded-full border border-black/10 bg-white px-3.5 font-mono text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]" />
          </label>
          
          <div className="flex flex-col justify-end">
            <label className="mb-1 flex items-center justify-between text-xs font-bold text-muted-foreground">
              <span>搜索商品</span>
              <span className="hidden sm:inline text-[11px] font-normal text-muted-foreground/70">支持 N1、A001；每个分类单独占位</span>
            </label>
            <div className="relative flex items-center">
              <Search size={14} className="pointer-events-none absolute left-3.5 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索商品名称、店内码、分类..."
                className="h-9.5 w-full rounded-full border border-black/10 bg-white pl-9 pr-8 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/75 outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 cursor-pointer"
                  title="清空搜索"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-end">
            <span className="mb-1 text-xs font-bold text-muted-foreground">新建临时分类</span>
            <div className="flex items-center gap-2">
              <input value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addCategory(); }} placeholder="输入分类名称" className="h-9.5 min-w-0 flex-1 rounded-full border border-black/10 bg-white px-3.5 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]" />
              <button type="button" onClick={addCategory} className="h-9.5 shrink-0 rounded-full bg-foreground px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black cursor-pointer">新建</button>
            </div>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[300px_1fr]">
          <aside className="custom-scrollbar shop-sort-scrollbar max-h-[42vh] min-h-0 overflow-y-auto border-b border-black/[0.06] bg-black/[0.015] p-3 dark:border-white/[0.07] dark:bg-white/[0.015] lg:max-h-none lg:border-b-0 lg:border-r">
            <button
              type="button"
              onClick={() => setSelectedCategoryName("all")}
              className={cn(
                "mb-2 flex h-10 w-full items-center justify-between rounded-2xl px-3.5 text-left text-xs sm:text-sm font-bold transition-colors cursor-pointer",
                selectedCategoryName === "all"
                  ? "bg-foreground text-background dark:bg-white dark:text-black"
                  : "hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
              )}
            >
              <span>参与排序</span>
              <span className="font-mono tabular-nums">{rows.filter(row => !row.sortExcluded).length}</span>
            </button>
            <button
              type="button"
              onClick={() => { setSelectedCategoryName(null); setSearchQuery(""); }}
              aria-pressed={selectedCategoryName === null}
              className={cn(
                "mb-2.5 flex w-full items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left text-xs sm:text-sm font-bold transition-colors cursor-pointer",
                selectedCategoryName === null
                  ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                  : "border-amber-500/25 bg-amber-500/8 text-amber-700 hover:bg-amber-500/15 dark:text-amber-400"
              )}
            >
              <span>
                未分配临时分类
                <span className="mt-0.5 block text-[11px] font-normal opacity-80">点击查看，勾选后可批量分配</span>
              </span>
              <span className="font-mono tabular-nums">{unassignedCount}</span>
            </button>
            <button type="button" onClick={() => { setSelectedCategoryName("__excluded"); setSearchQuery(""); setSelectedRowIds([]); }} className={cn("mb-3 flex h-10 w-full items-center justify-between rounded-2xl px-3.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer", selectedCategoryName === "__excluded" ? "bg-foreground text-background dark:bg-white dark:text-black" : "bg-black/[0.03] text-muted-foreground hover:bg-black/[0.06] dark:bg-white/[0.04] dark:hover:bg-white/[0.08]")}>
              <span>不参与排序（无编码）</span><span className="font-mono tabular-nums">{rows.filter(row => row.sortExcluded).length}</span>
            </button>
            <div className="space-y-2">
              {categories.map((category, index) => (
                <div
                  key={category.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleCategoryDrop(category.id)}
                  className={cn(
                    "rounded-2xl border border-black/[0.08] bg-white p-2.5 transition-colors dark:border-white/[0.08] dark:bg-[#111622]",
                    selectedCategoryName === category.name && "border-sky-500/45 bg-sky-500/[0.05] dark:bg-sky-500/[0.08]",
                    draggingCategoryId === category.id && "opacity-60"
                  )}
                >
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", category.id);
                        setDraggingCategoryId(category.id);
                      }}
                      onDragEnd={() => setDraggingCategoryId(null)}
                      onClick={() => setSelectedCategoryName(category.name)}
                      className="h-8 w-7 cursor-grab rounded-lg text-muted-foreground hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:cursor-grabbing"
                      title="拖动分类排序"
                    >
                      ::
                    </button>
                    <div className="flex min-w-0 flex-1 items-center gap-1.5">
                      <div className="relative h-8 max-w-30 shrink-0">
                        <span aria-hidden className="invisible block whitespace-pre pr-1 text-sm font-semibold">
                          {category.name || " "}
                        </span>
                        <input
                          value={category.name}
                          onChange={(e) => renameCategory(category.id, e.target.value)}
                          className="absolute inset-0 h-8 w-full bg-transparent text-sm font-semibold text-foreground outline-none"
                        />
                      </div>
                      <span className="shrink-0 rounded-full bg-black/[0.05] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.08]">{categoryCounts.get(category.name.trim()) || 0}</span>
                    </div>
                    <label className="flex h-8 w-24 shrink-0 items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 text-[10px] font-bold text-muted-foreground dark:border-white/12 dark:bg-white/[0.04]">
                      <span>占</span>
                      <input
                        value={category.rangeSize}
                        onChange={(e) => updateCategoryRange(category.id, e.target.value)}
                        type="number"
                        step="1"
                        min="1"
                        placeholder="自动"
                        className="min-w-0 flex-1 bg-transparent font-mono text-xs tabular-nums text-foreground outline-none"
                      />
                    </label>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button type="button" onClick={() => pinCategoryToTop(category.id)} disabled={index === 0} className="h-7.5 rounded-full border border-black/10 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:opacity-35 dark:border-white/10 dark:hover:bg-white/[0.06] cursor-pointer">置顶</button>
                    <button type="button" onClick={() => setDeleteCategoryTarget(category)} className="h-7.5 rounded-full border border-rose-500/20 text-xs font-bold text-rose-500 transition-colors hover:bg-rose-500/10 cursor-pointer">删除</button>
                  </div>
                </div>
              ))}
              {categories.length === 0 && (
                <div className="rounded-2xl border border-dashed border-black/12 p-4 text-center text-xs text-muted-foreground dark:border-white/15">还没有可用分类</div>
              )}
            </div>
          </aside>

          <div className="custom-scrollbar shop-sort-scrollbar min-h-0 overflow-auto">
          {isLoading ? (
            <div className="flex h-full items-center justify-center gap-2 text-xs font-medium text-muted-foreground">
              <Loader2 size={15} className="animate-spin text-sky-500" />
              正在加载排序商品...
            </div>
          ) : loadError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-sm text-muted-foreground">
              <p>{loadError}，已有排序记忆不会被覆盖。</p>
              <button type="button" onClick={() => { void loadRows(); }} className="h-9 rounded-full border border-black/10 bg-white px-4 text-xs font-bold text-foreground hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] cursor-pointer">重新加载</button>
            </div>
          ) : (
            <>
            <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] bg-white px-4 py-2.5 dark:border-white/[0.07] dark:bg-[#111622]">
              <div className="text-xs font-medium text-muted-foreground">
                已选 <strong className="font-mono tabular-nums text-foreground">{selectedRowIds.length}</strong> 件，当前显示 <strong className="font-mono tabular-nums text-foreground">{sortedPreview.length}</strong> 件
                {rows.length !== sortedPreview.length && (
                  <span className="ml-1 font-mono tabular-nums text-muted-foreground/70">(共 {rows.length} 件)</span>
                )}
              </div>
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="text-xs font-bold text-sky-600 hover:underline dark:text-sky-400 cursor-pointer"
                >
                  清除搜索「{searchQuery}」
                </button>
              )}
            </div>
            <div className="space-y-2 p-3 md:hidden">
              {sortedPreview.map((row, index) => (
                <div
                  key={row.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleRowDrop(row.id)}
                  className={cn(
                    "rounded-2xl border border-black/[0.08] bg-white p-3 transition-colors dark:border-white/[0.08] dark:bg-white/[0.02]",
                    draggingRowId === row.id && "opacity-60"
                  )}
                >
                  <div className="mb-3 flex items-center gap-2.5">
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", row.id);
                        setDraggingRowId(row.id);
                      }}
                      onDragEnd={() => setDraggingRowId(null)}
                      className="h-8 w-6 shrink-0 cursor-grab rounded-lg text-muted-foreground active:cursor-grabbing"
                      title="拖动调整商品顺序"
                    >
                      ::
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleRowSelection(row.id)}
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors cursor-pointer",
                        selectedRowIds.includes(row.id)
                          ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                          : "border-black/20 dark:border-white/25"
                      )}
                      title="选择商品"
                    >
                      {selectedRowIds.includes(row.id) && <Check size={12} strokeWidth={4} />}
                    </button>
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                      {row.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={row.image} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Store size={15} className="text-muted-foreground/45" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-1 text-sm font-bold text-foreground">{row.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground">顺序 #{index + 1}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveRowInCategory(row.id, 'up')}
                        disabled={row.sortExcluded || firstRowIdByGroup.get(getShopSortGroupName(row)) === row.id}
                        className="inline-flex h-7.5 w-7 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-30 dark:border-white/12 dark:hover:bg-white/10 cursor-pointer"
                        title="上移一位"
                      >
                        <ChevronUp size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveRowInCategory(row.id, 'down')}
                        className="inline-flex h-7.5 w-7 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-30 dark:border-white/12 dark:hover:bg-white/10 cursor-pointer"
                        title="下移一位"
                      >
                        <ChevronDown size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => pinRowToCategoryTop(row.id)}
                        disabled={row.sortExcluded || firstRowIdByGroup.get(getShopSortGroupName(row)) === row.id}
                        className="inline-flex h-7.5 w-7 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-30 dark:border-white/12 dark:hover:bg-white/10 cursor-pointer"
                        title="置顶到当前分类"
                      >
                        <ArrowUp size={13} />
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] font-bold text-muted-foreground">
                      店内码
                      <input value={row.skuInput} disabled={row.sortExcluded} onChange={(e) => updateRow(row.id, "skuInput", e.target.value)} placeholder="店内码" className="mt-1 h-9 w-full rounded-full border border-black/10 bg-white px-3.5 font-mono text-xs text-foreground outline-none focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]" />
                    </label>
                    <label className="text-[11px] font-bold text-muted-foreground">
                      临时分类
                      <input value={row.sortGroupNameInput} disabled={row.sortExcluded} onBlur={completeTemporaryCategories} onChange={(e) => updateRow(row.id, "sortGroupNameInput", e.target.value)} placeholder="临时分类" className="mt-1 h-9 w-full rounded-full border border-black/10 bg-white px-3.5 text-xs text-foreground outline-none focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]" />
                    </label>
                  </div>
                </div>
              ))}
              {rows.length === 0 ? (
                <div className="py-16 text-center text-sm text-muted-foreground">当前店铺还没有商品可排序</div>
              ) : sortedPreview.length === 0 ? (
                <div className="py-16 text-center text-sm text-muted-foreground">
                  {searchQuery ? `未找到与「${searchQuery}」相关的商品` : selectedCategoryName === null ? "所有商品均已分配临时分类" : "当前临时分类暂无商品"}
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="ml-2 text-xs font-bold text-sky-600 hover:underline dark:text-sky-400 cursor-pointer"
                    >
                      清空搜索
                    </button>
                  )}
                </div>
              ) : null}
            </div>
            <table className="hidden w-full min-w-190 text-left text-sm md:table">
              <thead className="sticky top-[41px] z-10 border-b border-black/[0.06] bg-slate-50 text-center text-xs font-bold text-muted-foreground dark:border-white/[0.07] dark:bg-[#182032]">
                <tr>
                  <th className="w-28 px-3 py-2.5"></th>
                  <th className="w-20 px-3 py-2.5 text-center">顺序</th>
                  <th className="w-36 px-3 py-2.5 text-center">店内码</th>
                  <th className="w-44 px-3 py-2.5 text-center">临时分类</th>
                  <th className="px-3 py-2.5 text-left">商品</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {sortedPreview.map((row, index) => (
                  <tr
                    key={row.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => handleRowDrop(row.id)}
                    className={cn("transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]", draggingRowId === row.id && "opacity-60")}
                  >
                    <td className="px-3 py-2 text-center">
                      <div className="flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => pinRowToCategoryTop(row.id)}
                        disabled={row.sortExcluded || firstRowIdByGroup.get(getShopSortGroupName(row)) === row.id}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-35 dark:border-white/12 dark:hover:bg-white/10 cursor-pointer"
                        title="置顶到当前分类"
                      >
                        <ArrowUp size={13} />
                      </button>
                      <button
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", row.id);
                          setDraggingRowId(row.id);
                        }}
                        onDragEnd={() => setDraggingRowId(null)}
                        className="h-7 w-5 cursor-grab rounded text-muted-foreground active:cursor-grabbing"
                        title="拖动调整商品顺序"
                      >
                        ::
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleRowSelection(row.id)}
                        className={cn(
                          "flex h-5 w-5 items-center justify-center rounded-full border-2 transition-colors cursor-pointer",
                          selectedRowIds.includes(row.id)
                            ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                            : "border-black/20 hover:border-foreground/60 dark:border-white/25 dark:hover:border-white/70"
                        )}
                        title="选择商品"
                      >
                        {selectedRowIds.includes(row.id) && <Check size={12} strokeWidth={4} />}
                      </button>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center font-mono text-xs font-bold tabular-nums text-muted-foreground">{index + 1}</td>
                    <td className="px-3 py-2">
                      <input value={row.skuInput} disabled={row.sortExcluded} onChange={(e) => updateRow(row.id, "skuInput", e.target.value)} placeholder="店内码" className="h-8.5 w-full rounded-full border border-black/10 bg-white px-3 font-mono text-xs outline-none focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]" />
                    </td>
                    <td className="px-3 py-2">
                      <input value={row.sortGroupNameInput} disabled={row.sortExcluded} onBlur={completeTemporaryCategories} onChange={(e) => updateRow(row.id, "sortGroupNameInput", e.target.value)} placeholder="临时分类" className="h-8.5 w-full rounded-full border border-black/10 bg-white px-3 text-xs outline-none focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]" />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                          {row.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={row.image} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <Store size={15} className="text-muted-foreground/45" />
                          )}
                        </div>
                        <div className="min-w-0 font-semibold text-foreground line-clamp-1">{row.name}</div>
                      </div>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-16 text-center text-sm text-muted-foreground">当前店铺还没有商品可排序</td>
                  </tr>
                ) : sortedPreview.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-16 text-center text-sm text-muted-foreground">
                      {searchQuery ? `未找到与「${searchQuery}」相关的商品` : selectedCategoryName === null ? "所有商品均已分配临时分类" : "当前临时分类暂无商品"}
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery("")}
                          className="ml-2 text-xs font-bold text-sky-600 hover:underline dark:text-sky-400 cursor-pointer"
                        >
                          清空搜索
                        </button>
                      )}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
            </>
          )}
          </div>
        </div>
        <AnimatePresence>
          {selectedRowIds.length > 0 && (
            <motion.div
              key="shop-sort-batch-bar"
              initial={{ y: 24, x: "-50%", opacity: 0 }}
              animate={{ y: 0, x: "-50%", opacity: 1 }}
              exit={{ y: 24, x: "-50%", opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="pointer-events-none absolute bottom-4 left-1/2 z-30 w-[calc(100%-1.5rem)] sm:w-fit sm:max-w-[calc(100%-2rem)]"
            >
              <div className="pointer-events-auto flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[22px] border border-black/10 bg-white px-4 py-2.5 shadow-2xl dark:border-white/15 dark:bg-[#182032] sm:h-12 sm:flex-nowrap sm:gap-3.5 sm:rounded-full sm:px-5 sm:py-0">
                <button
                  type="button"
                  onClick={toggleVisibleSelection}
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors cursor-pointer",
                    allVisibleSelected
                      ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                      : "border-black/20 hover:border-foreground/60 dark:border-white/25 dark:hover:border-white/70"
                  )}
                  title={allVisibleSelected ? "取消当前显示" : "全选当前显示"}
                >
                  {allVisibleSelected && <Check size={12} strokeWidth={4} />}
                </button>
                <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none">
                  <span className="truncate whitespace-nowrap text-xs font-black text-foreground sm:text-sm">
                    已选 <span className="font-mono tabular-nums">{selectedRowIds.length}</span> 件
                  </span>
                </div>
                <button type="button" onClick={() => {
                  const excluded = selectedCategoryName !== "__excluded";
                  setRows(previous => previous.map(row => selectedRowIds.includes(row.id) ? setShopSortExcluded(row, excluded) : row));
                  setSelectedRowIds([]);
                  showToast(excluded ? "已排除排序并清空编码，点击应用到店铺保存" : "已恢复参与排序，可重新分配分类和编码", "success");
                }} className="h-8 shrink-0 rounded-full border border-black/10 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.06] dark:hover:bg-white/10 cursor-pointer">
                  {selectedCategoryName === "__excluded" ? "恢复参与排序" : "不参与排序"}
                </button>
                {selectedCategoryName !== "__excluded" && <div className="h-8 w-40 sm:w-48">
                  <CustomSelect
                    value={batchTargetCategoryName}
                    onChange={setBatchTargetCategoryName}
                    options={[
                      { value: "", label: "选择临时分类" },
                      ...categories.map((category) => ({ value: category.name, label: category.name })),
                    ]}
                    className="h-full"
                    triggerClassName="h-full rounded-full border border-black/10 bg-white px-3 text-xs font-bold text-foreground dark:border-white/12 dark:bg-white/[0.06]"
                  />
                </div>}
                {selectedCategoryName !== "__excluded" &&
                <button
                  type="button"
                  onClick={applyBatchTargetCategory}
                  className="h-8 shrink-0 whitespace-nowrap rounded-full bg-foreground px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black cursor-pointer"
                >
                  转移
                </button>}
                <button
                  type="button"
                  onClick={() => setSelectedRowIds([])}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 cursor-pointer"
                  title="清空选择"
                >
                  <X size={16} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>
          {deleteCategoryTarget && (
            <motion.div
              key="delete-category-confirm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              className="absolute inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
              onClick={() => setDeleteCategoryTarget(null)}
            >
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="w-full max-w-sm overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="p-5 sm:p-6">
                  <div className="text-base font-black text-foreground">删除临时分类</div>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    确定删除「{deleteCategoryTarget.name}」吗？
                    {(categoryCounts.get(deleteCategoryTarget.name) || 0) > 0
                      ? ` 该分类下 ${categoryCounts.get(deleteCategoryTarget.name) || 0} 件商品会移到「未分组」。`
                      : ""}
                  </p>
                </div>
                <div className="flex justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
                  <button
                    type="button"
                    onClick={() => setDeleteCategoryTarget(null)}
                    className="h-9.5 rounded-full border border-black/10 bg-white px-4 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10 cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteCategory(deleteCategoryTarget)}
                    className="h-9.5 rounded-full bg-rose-600 px-5 text-xs font-bold text-white transition-opacity hover:opacity-90 cursor-pointer"
                  >
                    确认删除
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}

export default function ShopGoodsPage() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const [shops, setShops] = useState<Shop[]>([]);
  const [needsAddress, setNeedsAddress] = useState(false);
  const [selectedShopId, setSelectedShopId] = useState("");
  
  const [importErrors, setImportErrors] = useState<string[]>([]);

  const filteredShops = shops;

  // 保证选中的店铺始终存在于店铺列表中
  useEffect(() => {
    if (shops.length > 0) {
      const isCurrentShopValid = shops.some((shop) => shop.id === selectedShopId);
      if (!isCurrentShopValid) {
        setSelectedShopId(shops[0].id);
      }
    } else {
      setSelectedShopId("");
    }
  }, [shops, selectedShopId]);
  const [items, setItems] = useState<ShopCatalogItem[]>([]);
  const itemsRef = useRef<ShopCatalogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isNextPageLoading, setIsNextPageLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [totalResults, setTotalResults] = useState(0);
  const currentPageRef = useRef(1);
  const observerTarget = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 400);
  const [viewMode, setViewMode] = useState<"card" | "quickEdit">("card");
  const [purchaseDraft, setPurchaseDraft] = useState<PurchaseOrder | null>(null);

  const handleQuickSaveItem = useCallback(
    async (id: string, updates: { sku: string; costPrice: number }) => {
      if (!selectedShopId) return false;
      try {
        const item = items.find((i) => i.id === id);
        if (!item) return false;

        const res = await fetch(`/api/shops/${selectedShopId}/products`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id,
            sku: updates.sku,
            name: item.name,
            costPrice: updates.costPrice,
            image: item.image || "",
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          showToast(data?.error || "保存失败", "error");
          return false;
        }
        setItems((prev) =>
          prev.map((i) => (i.id === id ? { ...i, sku: updates.sku, costPrice: updates.costPrice } : i))
        );
        return true;
      } catch {
        showToast("保存异常", "error");
        return false;
      }
    },
    [selectedShopId, items, showToast]
  );

  const handleQuickBatchSave = useCallback(
    async (updates: Array<{ id: string; sku: string; costPrice: number }>) => {
      if (!selectedShopId) return false;
      try {
        const res = await fetch(`/api/shops/${selectedShopId}/products/batch`, {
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
    [selectedShopId, showToast]
  );
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedSupplier, setSelectedSupplier] = useState("all");
  const [sortBy, setSortByState] = useState("sku-desc");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("shop_goods_sort_by");
      if (saved) {
        setSortByState(saved);
      }
    } catch {}
  }, []);

  const setSortBy = useCallback((val: string | ((prev: string) => string)) => {
    setSortByState((prev) => {
      const nextVal = typeof val === "function" ? val(prev) : val;
      try {
        localStorage.setItem("shop_goods_sort_by", nextVal);
      } catch {}
      return nextVal;
    });
  }, []);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [assignedTemplateIds, setAssignedTemplateIds] = useState<string[]>([]);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isImportFromShopOpen, setIsImportFromShopOpen] = useState(false);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSortOpen, setIsSortOpen] = useState(false);
  const [isMeituanMappingOpen, setIsMeituanMappingOpen] = useState(false);
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [transferItem, setTransferItem] = useState<TransferItem | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState("");
  const [editingShopId, setEditingShopId] = useState("");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [isBatchEditOpen, setIsBatchEditOpen] = useState(false);
  const [isBatchBundleOpen, setIsBatchBundleOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const editScrollTopRef = useRef<number | null>(null);
  const autoOpenedEditKeyRef = useRef("");
  const autoLookupEditKeyRef = useRef("");
  const isFetchingRef = useRef(false);
  const requestVersionRef = useRef(0);
  const hasMoreRef = useRef(true);
  const requestedShopId = String(searchParams.get("shopId") || "").trim();
  const requestedEditItemId = String(searchParams.get("editItemId") || "").trim();

  const selectedShop = useMemo(
    () => shops.find((shop) => shop.id === selectedShopId) || null,
    [selectedShopId, shops]
  );

  const templateCatalogQuery = useMemo(
    () => {
      const nextQuery: Record<string, string> = { includePublic: "true" };
      if (selectedShopId) {
        nextQuery.shopId = selectedShopId;
        nextQuery.shopFilterMode = "unassigned";
      }
      return nextQuery;
    },
    [selectedShopId]
  );

  const categoryOptions = useMemo(() => {
    const names = Array.from(new Set([
      ...categories.map((category) => String(category.name || "").trim()),
      ...items.map((item) => String(item.categoryName || "").trim() || "未分类"),
    ].filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, "zh-CN"));

    return [{ value: "all", label: "全部分类" }, ...names.map((name) => ({ value: name, label: name }))];
  }, [categories, items]);

  const displayedItems = useMemo(
    () =>
      items.map((item) => {
        const matchedSupplier = suppliers.find((s) => s.id === item.supplierId);
        return {
          ...item,
          displayId: item.id,
          linkedIds: [item.id],
          shopNames: item.shopName ? [item.shopName] : [],
          supplier: matchedSupplier ? { id: matchedSupplier.id, name: matchedSupplier.name } : undefined,
        };
      }),
    [items, suppliers]
  );

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    hasMoreRef.current = hasMore;
  }, [hasMore]);

  useEffect(() => {
    const fetchShops = async () => {
      try {
        const res = await fetch("/api/shops?source=shipping-addresses");
        const data = await res.json().catch(() => ({ shops: [] }));
        if (!res.ok) {
          showToast(data?.error || "店铺加载失败", "error");
          setShops([]);
          setNeedsAddress(false);
          return;
        }
        setNeedsAddress(Boolean(data?.needsAddress));
        const nextShops: Shop[] = Array.isArray(data?.shops) ? data.shops : [];
        setShops(nextShops);
        setSelectedShopId((current) => {
          if (requestedShopId && nextShops.some((shop) => shop.id === requestedShopId)) {
            return requestedShopId;
          }
          if (current && nextShops.some((shop) => shop.id === current)) return current;
          return nextShops[0]?.id || "";
        });
      } catch (error) {
        console.error("Failed to fetch shops:", error);
        showToast("店铺加载失败", "error");
        setNeedsAddress(false);
        setSelectedShopId("");
      }
    };
    void fetchShops();
  }, [requestedShopId, showToast]);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch("/api/categories");
      const data = await res.json().catch(() => []);
      if (res.ok && Array.isArray(data)) setCategories(data);
    } catch (error) {
      console.error("Failed to fetch categories:", error);
    }
  }, []);

  const fetchSuppliers = useCallback(async () => {
    try {
      const res = await fetch("/api/suppliers");
      const data = await res.json().catch(() => []);
      if (res.ok && Array.isArray(data)) setSuppliers(data);
    } catch (error) {
      console.error("Failed to fetch suppliers:", error);
    }
  }, []);

  useEffect(() => {
    void fetchCategories();
    void fetchSuppliers();
  }, [fetchCategories, fetchSuppliers]);

  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop || 0;
      setShowScrollTop(scrollTop > 10);
    };
    window.addEventListener("scroll", handleScroll, true);
    return () => window.removeEventListener("scroll", handleScroll, true);
  }, []);

  const buildAggregateQuery = useCallback((page: number, extra?: Record<string, string>) => {
    const queryParams = new URLSearchParams({
      page: String(page),
      pageSize: "20",
      search: debouncedSearch,
      categoryName: selectedCategory,
      supplierId: selectedSupplier,
      sortBy,
      ...(selectedShopId ? { shopId: selectedShopId } : {}),
      ...extra,
    });
    return queryParams;
  }, [debouncedSearch, selectedCategory, selectedShopId, selectedSupplier, sortBy]);

  const fetchShopProducts = useCallback(async (isFirstPage = true) => {
    if (!selectedShopId) {
      requestVersionRef.current += 1;
      isFetchingRef.current = false;
      setItems([]);
      setHasMore(false);
      setTotalResults(0);
      setIsLoading(false);
      setIsNextPageLoading(false);
      return;
    }

    // 防抢跑卫语句：如果当前选中的店铺已不属于当前选中的库，暂不发送请求，等联动重置完成后再发送
    const isCurrentShopValid = filteredShops.some((shop) => shop.id === selectedShopId);
    if (!isCurrentShopValid) {
      return;
    }

    // 只有在加载下一页时才拦截重复请求
    // 重新加载第一页数据（如切换筛选条件、切换店铺或初始化）时，应该允许发起请求，并通过版本号（requestVersion）机制处理并发
    if (isFetchingRef.current && !isFirstPage) {
      return;
    }

    const requestVersion = isFirstPage ? requestVersionRef.current + 1 : requestVersionRef.current;
    if (isFirstPage) {
      requestVersionRef.current = requestVersion;
      currentPageRef.current = 1;
      setHasMore(true);
      hasMoreRef.current = true;
      setIsLoading(true);
      setIsNextPageLoading(false);
    } else {
      if (!hasMoreRef.current) return;
      setIsNextPageLoading(true);
    }

    isFetchingRef.current = true;

    try {
      const targetPage = isFirstPage ? 1 : currentPageRef.current + 1;

      const res = await fetch(`/api/shop-products?${buildAggregateQuery(targetPage).toString()}`);
      const data: ShopProductsResponse = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error("Failed to fetch shop products");

      if (requestVersion !== requestVersionRef.current) {
        return;
      }

      if (isFirstPage) {
        setItems(data.items || []);
      } else {
        setItems((prev) => {
          const existingIds = new Set(prev.map((item) => item.id));
          return [...prev, ...((data.items || []).filter((item) => !existingIds.has(item.id)))];
        });
      }

      currentPageRef.current = targetPage;
      setHasMore(Boolean(data.hasMore));
      setTotalResults(data.total || 0);
    } catch (error) {
      if (requestVersion !== requestVersionRef.current) {
        return;
      }
      console.error("Failed to fetch shop products:", error);
      showToast("加载店铺商品失败", "error");
    } finally {
      if (requestVersion === requestVersionRef.current) {
        setIsLoading(false);
        setIsNextPageLoading(false);
        isFetchingRef.current = false;
      }
    }
  }, [buildAggregateQuery, selectedShopId, showToast, filteredShops]);

  useEffect(() => {
    setItems([]);
    setSelectedIds([]);
    void fetchShopProducts(true);
  }, [fetchShopProducts]);

  useEffect(() => {
    const fetchAssignedTemplateIds = async () => {
      if (!isPickerOpen || !selectedShopId) {
        setAssignedTemplateIds([]);
        return;
      }

      try {
        const res = await fetch(`/api/shops/${selectedShopId}/products?templateIdsOnly=true`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || "Failed to fetch assigned template ids");
        }

        const nextIds = Array.isArray(data?.ids)
          ? data.ids
          : Array.isArray(data?.items)
          ? data.items
              .map((item: ShopCatalogItem) => String(item.productId || item.sourceProductId || "").trim())
              .filter(Boolean)
          : [];

        setAssignedTemplateIds(Array.from(new Set(nextIds)));
      } catch (error) {
        console.error("Failed to fetch assigned template ids:", error);
        setAssignedTemplateIds([]);
      }
    };

    void fetchAssignedTemplateIds();
  }, [isPickerOpen, selectedShopId]);

  useEffect(() => {
    if (!hasMore || isLoading || isNextPageLoading) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) void fetchShopProducts(false);
    }, { threshold: 0.1 });
    if (observerTarget.current) observer.observe(observerTarget.current);
    return () => observer.disconnect();
  }, [fetchShopProducts, hasMore, isLoading, isNextPageLoading]);

  const lastSelectedIdRef = useRef<string | null>(null);

  const handleToggleSelect = useCallback((id: string, e?: React.MouseEvent) => {
    if (e?.shiftKey && lastSelectedIdRef.current) {
      if (typeof window !== "undefined") {
        window.getSelection()?.removeAllRanges();
      }
      const allIds = displayedItems.map((p) => p.displayId);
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
  }, [displayedItems]);

  const handleToggleSelectAll = useCallback(async () => {
    if (selectedIds.length === displayedItems.length && displayedItems.length > 0) {
      setSelectedIds([]);
      return;
    }
    try {
      const queryParams = buildAggregateQuery(1, { idsOnly: "true" });
      const res = await fetch(`/api/shop-products?${queryParams.toString()}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "获取商品失败", "error");
        return;
      }
      setSelectedIds(Array.isArray(data?.ids) ? data.ids : []);
    } catch (error) {
      console.error("Failed to fetch shop product ids:", error);
      showToast("获取商品失败", "error");
    }
  }, [buildAggregateQuery, displayedItems, selectedIds.length, showToast]);

  const handleAssignProducts = useCallback(async (products: Product[]) => {
    if (!selectedShop || products.length === 0) return;
    try {
      const res = await fetch(`/api/shops/${selectedShop.id}/products`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds: products.map((product) => product.id) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || "复制商品失败", "error");
        return;
      }
      showToast(data?.message || `已复制到 ${selectedShop.name}`, "success");
      setIsPickerOpen(false);
      void fetchShopProducts(true);
      void fetchCategories();
      void fetchSuppliers();
    } catch (error) {
      console.error("Failed to assign products:", error);
      showToast("复制商品失败", "error");
    }
  }, [fetchCategories, fetchShopProducts, fetchSuppliers, selectedShop, showToast]);

  const handleCreateStandaloneProduct = useCallback(async (formData: Omit<Product, "id"> & { id?: string }) => {
    if (!selectedShop) {
      showToast("请先选择店铺", "error");
      return;
    }

    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: formData.sku?.trim() || "",
          jdSkuId: formData.jdSkuId?.trim() || "",
          meituanSkuId: formData.meituanSkuId?.trim() || "",
          meituanSkuIds: formData.meituanSkuIds || [],
          taobaoSkuId: formData.taobaoSkuId?.trim() || "",
          doudianSkuId: formData.doudianSkuId?.trim() || "",
          name: formData.name.trim(),
          categoryId: formData.categoryId || "",
          supplierId: formData.supplierId || "",
          image: formData.image?.trim() || "",
          costPrice: formData.costPrice ?? 0,
          stock: formData.stock ?? 0,
          isPublic: formData.isPublic ?? true,
          isDiscontinued: formData.isDiscontinued ?? false,
          remark: formData.remark?.trim() || "",
          specs: {},
          shopId: selectedShop.id,
          isShopOnly: true,
        }),
      });

      const result = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(result?.error || "创建店铺商品失败");
      }

      setIsCreateOpen(false);
      showToast(`已在 ${selectedShop.name} 新建商品`, "success");
      await fetchShopProducts(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "创建店铺商品失败";
      showToast(message, "error");
      throw error;
    }
  }, [fetchShopProducts, selectedShop, showToast]);

  const fetchSelectedItems = useCallback(async () => {
    if (selectedIds.length === 0) return [] as ShopCatalogItem[];
    try {
      const queryParams = buildAggregateQuery(1, {
        ids: selectedIds.join(","),
        pageSize: String(selectedIds.length),
      });
      const res = await fetch(`/api/shop-products?${queryParams.toString()}`);
      const data: ShopProductsResponse = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error("Failed to fetch selected shop products");
      }
      return Array.isArray(data.items) ? data.items : [];
    } catch (error) {
      console.error("Failed to fetch selected shop products:", error);
      throw error;
    }
  }, [buildAggregateQuery, selectedIds]);

  const handleRemoveSelected = useCallback(async () => {
    if (selectedIds.length === 0) return;
    try {
      showToast(`正在删除 ${selectedIds.length} 个店铺商品...`, "info");
      const res = await fetch("/api/shop-products", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "删除商品失败");
      const removedCount = Number(data?.count || 0);
      showToast(`已删除 ${removedCount} 个店铺商品`, "success");
      setSelectedIds([]);
      void fetchShopProducts(true);
    } catch (error) {
      console.error("Failed to remove products from shops:", error);
      showToast(error instanceof Error ? error.message : "删除商品失败", "error");
    }
  }, [fetchShopProducts, selectedIds, showToast]);

  const openEditModal = useCallback(async (item: ShopCatalogItem) => {
    editScrollTopRef.current = window.scrollY;
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const targetShopId = item.shopId || selectedShopId || "";
    let latestItem = item;
    if (targetShopId) {
      try {
        const queryParams = buildAggregateQuery(1, {
          ids: item.id,
          pageSize: "1",
          shopId: targetShopId,
        });
        const res = await fetch(`/api/shop-products?${queryParams.toString()}`, { cache: "no-store" });
        const data = await res.json().catch(() => ({})) as ShopProductsResponse & { error?: string };
        if (res.ok && Array.isArray(data.items) && data.items[0]) {
          latestItem = data.items[0];
          setItems((prev) => prev.map((current) => current.id === latestItem.id ? latestItem : current));
        }
      } catch (error) {
        console.error("Failed to refresh shop product before edit:", error);
      }
    }

    setEditingItemId(latestItem.id);
    setEditingShopId(latestItem.shopId || targetShopId);
    setEditingProduct({
      id: latestItem.id,
      shopId: latestItem.shopId || targetShopId,
      productId: latestItem.productId,
      sku: latestItem.sku || "",
      jdSkuId: latestItem.jdSkuId || "",
      meituanSkuId: latestItem.shopMeituanSkuId ?? latestItem.meituanSkuId ?? "",
      meituanSkuIds: latestItem.shopMeituanSkuIds ?? latestItem.meituanSkuIds ?? [],
      taobaoSkuId: latestItem.taobaoSkuId || "",
      doudianSkuId: latestItem.doudianSkuId || "",
      name: latestItem.name,
      categoryId: latestItem.categoryId || "",
      costPrice: latestItem.costPrice || 0,
      stock: latestItem.stock || 0,
      image: latestItem.image || "",
      supplierId: latestItem.supplierId || "",
      isPublic: latestItem.isPublic ?? true,
      isDiscontinued: latestItem.isDiscontinued ?? false,
      specs: latestItem.specs || {},
      remark: latestItem.remark || "",
      isShelfLife: latestItem.isShelfLife ?? false,
      shelfLifeDays: latestItem.shelfLifeDays ?? null,
      isBundle: latestItem.isBundle ?? false,
      bundleItems: latestItem.bundleItems || [],
    });
    setIsEditOpen(true);
  }, [buildAggregateQuery, selectedShopId]);

  useEffect(() => {
    if (!requestedShopId || !requestedEditItemId) {
      return;
    }
    if (selectedShopId !== requestedShopId || isEditOpen || items.length === 0) {
      return;
    }

    const target = items.find((item) => item.id === requestedEditItemId);
    const currentKey = `${requestedShopId}:${requestedEditItemId}`;
    if (autoOpenedEditKeyRef.current === currentKey) {
      return;
    }

    if (target) {
      autoOpenedEditKeyRef.current = currentKey;
      void openEditModal(target);
      return;
    }

    if (autoLookupEditKeyRef.current === currentKey) {
      return;
    }
    autoLookupEditKeyRef.current = currentKey;

    let cancelled = false;
    const fetchTargetItem = async () => {
      try {
        const queryParams = buildAggregateQuery(1, {
          ids: requestedEditItemId,
          pageSize: "1",
          shopId: requestedShopId,
        });
        const res = await fetch(`/api/shop-products?${queryParams.toString()}`);
        const data = await res.json().catch(() => ({})) as ShopProductsResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data?.error || "读取待回填商品失败");
        }
        const fetchedItem = Array.isArray(data.items) ? data.items[0] : null;
        if (!fetchedItem || cancelled) {
          return;
        }
        setItems((prev) => (
          prev.some((item) => item.id === fetchedItem.id) ? prev : [fetchedItem, ...prev]
        ));
        autoOpenedEditKeyRef.current = currentKey;
        void openEditModal(fetchedItem);
      } catch (error) {
        console.error("Failed to fetch requested edit item:", error);
      }
    };

    void fetchTargetItem();
    return () => {
      cancelled = true;
    };
  }, [buildAggregateQuery, isEditOpen, items, openEditModal, requestedEditItemId, requestedShopId, selectedShopId]);

  const restoreEditScrollPosition = useCallback(() => {
    const scrollTop = editScrollTopRef.current;
    if (scrollTop === null) return;

    const restore = () => {
      window.scrollTo({ top: scrollTop, behavior: "auto" });
      document.documentElement.scrollTo({ top: scrollTop, behavior: "auto" });
      document.body.scrollTo({ top: scrollTop, behavior: "auto" });
    };

    restore();
    requestAnimationFrame(() => {
      restore();
      window.setTimeout(restore, 0);
    });
    editScrollTopRef.current = null;
  }, []);

  const closeEditModal = useCallback(() => {
    setIsEditOpen(false);
    setEditingProduct(null);
    setEditingItemId("");
    setEditingShopId("");
    restoreEditScrollPosition();
  }, [restoreEditScrollPosition]);

  const handleEditSelected = useCallback(() => {
    if (selectedIds.length !== 1) {
      showToast("请选择 1 个商品进行编辑", "error");
      return;
    }
    const target = displayedItems.find((item) => item.displayId === selectedIds[0]);
    if (!target) {
      showToast("未找到要编辑的店铺商品", "error");
      return;
    }
    const rawTarget = items.find((item) => item.id === target.linkedIds[0]);
    if (!rawTarget) {
      showToast("未找到要编辑的店铺商品", "error");
      return;
    }
    void openEditModal(rawTarget);
  }, [displayedItems, items, openEditModal, selectedIds, showToast]);

  const handleOpenTransferModal = useCallback((targetProduct: Product | ShopCatalogItem) => {
    const rawTarget = items.find((item) => item.id === targetProduct.id) || (targetProduct as ShopCatalogItem);
    const currentShopId = rawTarget.shopId || selectedShop?.id || "";
    const currentShopName = rawTarget.shopName || selectedShop?.name || shops.find((s) => s.id === currentShopId)?.name || "当前店铺";

    if (!currentShopId) {
      showToast("无法获取当前店铺信息，请先选择店铺", "error");
      return;
    }

    const availableStock = Number(rawTarget.stock) || 0;
    if (availableStock <= 0) {
      showToast(`【${rawTarget.name}】当前库存为 0，无法调拨`, "warning");
      return;
    }

    setTransferItem({
      id: rawTarget.id,
      name: rawTarget.name,
      sku: rawTarget.sku,
      image: rawTarget.image,
      stock: availableStock,
      shopId: currentShopId,
      shopName: currentShopName,
      productId: rawTarget.productId,
      costPrice: rawTarget.costPrice ?? 0,
    });
    setIsTransferOpen(true);
  }, [items, selectedShop, shops, showToast]);

  const handleTransferSuccess = useCallback((result: {
    shopProductId: string;
    sourceStock: number;
    quantity: number;
    targetShopName: string;
  }) => {
    setItems((prevItems) =>
      prevItems.map((item) =>
        item.id === result.shopProductId
          ? { ...item, stock: result.sourceStock }
          : item
      )
    );
    void fetchShopProducts(false);
  }, [fetchShopProducts]);

  const handleStartPurchase = useCallback((displayProduct: ShopCatalogItem, rawItem?: ShopCatalogItem) => {
    const today = new Date();
    const targetShop = shops.find((shop) => shop.id === (rawItem?.shopId || selectedShopId));
    const targetShopName = targetShop?.name || rawItem?.shopName || selectedShop?.name || "";
    const shopProductId = rawItem?.id || displayProduct.id;
    const productId = rawItem?.productId || null;
    const price = typeof displayProduct.costPrice === "number" ? displayProduct.costPrice : (rawItem?.costPrice || 0);

    const draft: PurchaseOrder & { isDraft: boolean } = {
      id: `PO-${today.toISOString().slice(0, 10).replace(/-/g, "")}-${Math.floor(Math.random() * 1000).toString().padStart(3, "0")}`,
      status: "Confirmed",
      type: "Purchase",
      date: today.toISOString(),
      items: [
        {
          productId: productId,
          shopProductId: shopProductId,
          shopProduct: rawItem,
          product: {
            id: shopProductId,
            name: displayProduct.name,
            sku: displayProduct.sku || "",
            image: displayProduct.image || undefined,
            categoryId: displayProduct.categoryId || "",
            stock: displayProduct.stock ?? 0,
            costPrice: price,
            supplierId: displayProduct.supplierId || undefined,
            supplier: displayProduct.supplier || undefined,
          },
          image: displayProduct.image || undefined,
          supplierId: displayProduct.supplierId || undefined,
          quantity: 1,
          costPrice: price,
        },
      ],
      shippingFees: 0,
      extraFees: 0,
      totalAmount: price,
      discountAmount: 0,
      shippingAddress: targetShop?.address || "",
      shopName: targetShopName,
      isDraft: true,
    };
    setPurchaseDraft(draft);
  }, [selectedShop, shops, selectedShopId]);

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
      showToast(data.status === "Received" ? "采购单已入库，店铺商品库存已更新" : "采购单已成功创建", "success");
      setPurchaseDraft(null);
      if (data.status === "Received") {
        fetchShopProducts(true);
      }
    } catch (error) {
      console.error("Failed to create purchase order:", error);
      showToast(error instanceof Error ? error.message : "创建采购单失败", "error");
    }
  };

  const handleSaveEdit = useCallback(async (formData: Omit<Product, "id"> & { id?: string }) => {
    if (!editingShopId || !editingItemId) return;
    let nextCategories = categories;
    if (!nextCategories.some((category) => category.id === formData.categoryId)) {
      try {
        const res = await fetch("/api/categories");
        const refreshed = await res.json().catch(() => []);
        if (res.ok && Array.isArray(refreshed)) {
          nextCategories = refreshed;
          setCategories(refreshed);
        }
      } catch (error) {
        console.error("Failed to refresh categories:", error);
      }
    }
    const categoryName = nextCategories.find((category) => category.id === formData.categoryId)?.name || "未分类";
    try {
      const res = await fetch(`/api/shops/${editingShopId}/products`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingItemId,
          sku: formData.sku?.trim() || "",
          jdSkuId: formData.jdSkuId?.trim() || "",
          meituanSkuId: formData.meituanSkuId?.trim() || "",
          meituanSkuIds: formData.meituanSkuIds || [],
          taobaoSkuId: formData.taobaoSkuId?.trim() || "",
          doudianSkuId: formData.doudianSkuId?.trim() || "",
          name: formData.name.trim(),
          categoryId: formData.categoryId,
          categoryName,
          image: formData.image?.trim() || "",
          supplierId: formData.supplierId || "",
          costPrice: formData.costPrice ?? 0,
          stock: formData.stock ?? 0,
          isPublic: formData.isPublic ?? true,
          isDiscontinued: formData.isDiscontinued ?? false,
          remark: formData.remark?.trim() || "",
          specs: formData.specs || {},
          isShelfLife: formData.isShelfLife,
          shelfLifeDays: formData.isShelfLife ? (Number(formData.shelfLifeDays) || null) : null,
          isBundle: formData.isBundle,
          bundleItems: formData.bundleItems,
        }),
      });
      const responseData = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(responseData?.error || "保存失败", "error");
        return;
      }
      setItems((prev) => prev.map((item) => (item.id === responseData.id ? { ...item, ...responseData, shopId: item.shopId, shopName: item.shopName } : item)));
      closeEditModal();
      showToast("店铺商品已更新", "success");
    } catch (error) {
      console.error("Failed to update shop product:", error);
      showToast("保存失败", "error");
    }
  }, [categories, closeEditModal, editingItemId, editingShopId, showToast]);

  const handleItemStockChange = useCallback((targetId: string, newStock: number) => {
    setItems((prev) =>
      prev.map((item) => item.id === targetId ? { ...item, stock: newStock } : item)
    );
    setEditingProduct((prev) => prev?.id === targetId ? { ...prev, stock: newStock } : prev);
  }, []);

  useEffect(() => {
    const handleGlobalStockUpdate = (event: Event) => {
      const customEvent = event as CustomEvent<{ productId?: string; shopProductId?: string; stock?: number }>;
      const { shopProductId, stock } = customEvent.detail || {};
      if (shopProductId && typeof stock === "number") handleItemStockChange(shopProductId, stock);
    };

    window.addEventListener("product-stock-updated", handleGlobalStockUpdate);
    return () => window.removeEventListener("product-stock-updated", handleGlobalStockUpdate);
  }, [handleItemStockChange]);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
    document.documentElement.scrollTo({ top: 0, behavior: "smooth" });
    document.body.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleBatchUpdate = useCallback(async (updateData: {
    categoryId?: string;
    supplierId?: string;
    isPublic?: boolean;
    isDiscontinued?: boolean;
    costPrice?: number;
    stock?: number;
    isShelfLife?: boolean;
    shelfLifeDays?: number;
  }) => {
    if (selectedIds.length === 0) return;
    const categoryName = updateData.categoryId
      ? categories.find((category) => category.id === updateData.categoryId)?.name || "未分类"
      : undefined;
    const selectedItems = (await fetchSelectedItems()).filter((item) => item.shopId);
    const grouped = selectedItems.reduce<Record<string, string[]>>((acc, item) => {
      const shopId = item.shopId!;
      if (!acc[shopId]) acc[shopId] = [];
      acc[shopId].push(item.id);
      return acc;
    }, {});
    try {
      await Promise.all(Object.entries(grouped).map(async ([shopId, ids]) => {
        const res = await fetch(`/api/shops/${shopId}/products`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, ...updateData, categoryName }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "批量更新失败");
      }));
      setItems((prev) => prev.map((item) => {
        if (!selectedIds.includes(item.id)) return item;
        return {
          ...item,
          ...(updateData.categoryId ? { categoryId: updateData.categoryId, categoryName } : {}),
          ...(updateData.supplierId !== undefined ? { supplierId: updateData.supplierId || null } : {}),
          ...(updateData.costPrice !== undefined ? { costPrice: updateData.costPrice } : {}),
          ...(updateData.stock !== undefined ? { stock: updateData.stock } : {}),
          ...(updateData.isPublic !== undefined ? { isPublic: updateData.isPublic } : {}),
          ...(updateData.isShelfLife !== undefined ? { isShelfLife: updateData.isShelfLife } : {}),
          ...(updateData.shelfLifeDays !== undefined ? { shelfLifeDays: updateData.shelfLifeDays } : {}),
        };
      }));
      setSelectedIds([]);
      setIsBatchEditOpen(false);
      showToast(`成功更新 ${selectedItems.length} 个商品`, "success");
    } catch (error) {
      console.error("Failed to batch update shop products:", error);
      showToast(error instanceof Error ? error.message : "批量更新请求失败", "error");
    }
  }, [categories, fetchSelectedItems, selectedIds, showToast]);

  const handleBatchBundleConfirm = useCallback(async ({ isBundle, bundleItems }: { isBundle: boolean; bundleItems: BundleSubItem[] }) => {
    if (selectedIds.length === 0) return;
    const selectedItems = (await fetchSelectedItems()).filter((item) => item.shopId);
    const grouped = selectedItems.reduce<Record<string, string[]>>((acc, item) => {
      const shopId = item.shopId!;
      if (!acc[shopId]) acc[shopId] = [];
      acc[shopId].push(item.id);
      return acc;
    }, {});

    try {
      await Promise.all(Object.entries(grouped).map(async ([shopId, ids]) => {
        const res = await fetch(`/api/shops/${shopId}/products`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, isBundle, bundleItems }),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || "批量更新失败");
      }));

      setItems((prev) => prev.map((item) => {
        if (!selectedIds.includes(item.id)) return item;
        return {
          ...item,
          isBundle,
          bundleItems: isBundle ? bundleItems : [],
        };
      }));
      setSelectedIds([]);
      setIsBatchBundleOpen(false);
      showToast(
        isBundle
          ? `成功为 ${selectedItems.length} 个商品配置配件！`
          : `已清空 ${selectedItems.length} 个商品的配件组合配置！`,
        "success"
      );
    } catch (error) {
      console.error("Failed to batch update bundle for shop products:", error);
      showToast(error instanceof Error ? error.message : "批量配置配件请求失败", "error");
    }
  }, [fetchSelectedItems, selectedIds, showToast]);

  const [exportProgress, setExportProgress] = useState<{ isOpen: boolean; current: number; total: number } | null>(null);
  const exportCancelledRef = useRef(false);

  const handleCancelExport = useCallback(() => {
    exportCancelledRef.current = true;
  }, []);

  const handleExport = useCallback(async () => {
    exportCancelledRef.current = false;
    try {
      let exportItems: ShopCatalogItem[];

      if (selectedIds.length > 0) {
        showToast(`正在导出 ${selectedIds.length} 件选中店铺商品...`, "info");
        exportItems = await fetchSelectedItems();
      } else {
        showToast("正在获取店铺商品数据...", "info");
        const queryParams = buildAggregateQuery(1, { pageSize: "2000" });
        const res = await fetch(`/api/shop-products?${queryParams.toString()}`);
        const data: ShopProductsResponse = await res.json().catch(() => ({}));
        exportItems = Array.isArray(data.items) ? data.items : [];
      }

      if (exportItems.length === 0) {
        showToast("没有可导出的店铺商品", "error");
        return;
      }

      // 按店铺和商品分类（种类）归类排序，未分类放在最后，同一分类内按商品名称排序
      exportItems.sort((a, b) => {
        const shopA = a.shopName || "";
        const shopB = b.shopName || "";
        if (shopA !== shopB) {
          return shopA.localeCompare(shopB, "zh-CN");
        }
        const catA = a.categoryName || "未分类";
        const catB = b.categoryName || "未分类";
        if (catA !== catB) {
          if (catA === "未分类") return 1;
          if (catB === "未分类") return -1;
          return catA.localeCompare(catB, "zh-CN");
        }
        return (a.name || "").localeCompare(b.name || "", "zh-CN");
      });

      setExportProgress({ isOpen: true, current: 0, total: exportItems.length });

      const ExcelJS = (await import("exceljs")).default;
      const { saveAs } = await import("file-saver");
      const workbook = new ExcelJS.Workbook();
      workbook.creator = "Goods Manager";
      workbook.lastModifiedBy = "Goods Manager";
      workbook.created = new Date();
      workbook.modified = new Date();

      const sheetName = selectedShop?.name || "店铺商品";
      const worksheet = workbook.addWorksheet(sheetName);

      const columnsConfig = [
        { header: "店铺", key: "shopName", width: 20, align: "center" as const },
        { header: "主图", key: "image", width: 22, align: "center" as const },
        { header: "商品名称", key: "name", width: 36, align: "left" as const },
        { header: "SKU/店内码", key: "sku", width: 22, align: "center" as const },
        { header: "JD SKU ID", key: "jdSkuId", width: 22, align: "center" as const },
        { header: "美团商品 ID", key: "meituanSkuId", width: 24, align: "center" as const },
        { header: "分类", key: "categoryName", width: 18, align: "center" as const },
        { header: "供应商", key: "supplierName", width: 20, align: "center" as const },
        { header: "进货单价", key: "costPrice", width: 16, align: "center" as const, numFmt: "￥#,##0.00" },
        { header: "库存", key: "stock", width: 14, align: "center" as const, numFmt: "#,##0" },
        { header: "备注", key: "remark", width: 28, align: "left" as const },
      ];

      // 设置列宽
      worksheet.columns = columnsConfig.map(col => ({
        key: col.key,
        width: col.width,
      }));

      // 表头行设置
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

      // 预先初始化表格数据行
      const rowElements: { item: ShopCatalogItem; rowIndex: number }[] = [];
      let rowIndex = 2;
      for (const item of exportItems) {
        const supplierName = suppliers.find((supplier) => supplier.id === item.supplierId)?.name || "";
        const costPrice = typeof item.costPrice === "number" ? item.costPrice : 0;
        const stock = typeof item.stock === "number" ? item.stock : 0;
        const jdSkuText = (Array.isArray(item.jdSkuIds) && item.jdSkuIds.length > 0 ? item.jdSkuIds.join(",") : item.jdSkuId) || "";
        const meituanSkuText = (Array.isArray(item.meituanSkuIds) && item.meituanSkuIds.length > 0 ? item.meituanSkuIds.join(",") : item.meituanSkuId) || "";

        const row = worksheet.addRow({
          shopName: item.shopName || "",
          image: "", // 图片列稍后嵌入
          name: item.name || "",
          sku: item.sku || "",
          jdSkuId: jdSkuText,
          meituanSkuId: meituanSkuText,
          categoryName: item.categoryName || "未分类",
          supplierName,
          costPrice,
          stock,
          remark: item.remark || "",
        });

        row.height = 108; // 为嵌入主图保留充裕行高

        // 设置每个单元格样式
        columnsConfig.forEach((col, colIdx) => {
          const cell = row.getCell(colIdx + 1);
          cell.font = { name: "微软雅黑", size: 10 };
          cell.alignment = {
            horizontal: col.align,
            vertical: "middle",
            wrapText: col.key === "name" || col.key === "remark",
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

        rowElements.push({ item, rowIndex });
        rowIndex++;
      }

      // 分批并发下载抓取转码主图，并实时推进进度条
      let processedCount = 0;
      const concurrency = 6;
      for (let i = 0; i < rowElements.length; i += concurrency) {
        if (exportCancelledRef.current) {
          showToast("导出已取消", "info");
          return;
        }
        const chunk = rowElements.slice(i, i + concurrency);
        await Promise.all(
          chunk.map(async ({ item, rowIndex: rIdx }) => {
            if (item.image && !exportCancelledRef.current) {
              const imgResult = await loadAndConvertImageForExcel(item.image);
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
                  tl: { col: 1 + colOffset, row: rIdx - 1 + rowOffset },
                  ext: { width: finalW, height: finalH },
                  editAs: "oneCell",
                });
              }
            }
            processedCount++;
            setExportProgress({ isOpen: true, current: processedCount, total: exportItems.length });
          })
        );
      }

      if (exportCancelledRef.current) {
        showToast("导出已取消", "info");
        return;
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const filename = `${selectedShop?.name || "全部店铺"}商品_${new Date().toLocaleString("sv-SE", { hour12: false }).replace(" ", "_").replace(/:/g, "-")}.xlsx`;
      saveAs(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename);
      showToast(`已成功导出 ${exportItems.length} 条商品数据 (含主图)`, "success");
    } catch (error) {
      console.error("Failed to export shop products:", error);
      showToast("导出店铺商品失败", "error");
    } finally {
      setExportProgress(null);
    }
  }, [buildAggregateQuery, fetchSelectedItems, selectedIds.length, selectedShop, showToast, suppliers]);

  const handleImport = useCallback(async (rows: Record<string, unknown>[] | Record<string, unknown[]>) => {
    if (!selectedShop) {
      showToast("请先选择要导入到哪个店铺", "error");
      return;
    }
    try {
      const payload = Array.isArray(rows) ? rows : [];
      const res = await fetch(`/api/shops/${selectedShop.id}/products/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || "导入失败", "error");
        return;
      }
      await fetchShopProducts(true);
      void fetchCategories();
      void fetchSuppliers();

      if (Array.isArray(data?.errors) && data.errors.length > 0) {
        setImportErrors(data.errors);
      }

      const summary = [data?.success ? `新增 ${data.success} 条` : "", data?.skipped ? `跳过重复商品 ${data.skipped} 条` : "", data?.failed ? `失败 ${data.failed} 条` : ""].filter(Boolean).join("，");
      showToast(summary || "导入完成", data?.failed || !data?.success ? "info" : "success");
    } catch (error) {
      console.error("Failed to import shop products:", error);
      showToast("导入失败", "error");
    }
  }, [fetchCategories, fetchShopProducts, fetchSuppliers, selectedShop, showToast]);

  useEffect(() => {
    if (importErrors.length === 0) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setImportErrors([]);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [importErrors.length]);

  return (
    <div className="space-y-3 sm:space-y-6">
      {/* 1. 统一无图标大标题 + 操作栏（移动端：标题与主操作同行，辅助 5 钮满宽等分带短标；桌面端：单行两端对齐） */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-[30px] font-black tracking-tight text-foreground truncate">店铺商品</h1>
            <p className="mt-1 hidden sm:block text-xs text-muted-foreground">
              集中维护门店专属商品、店内码排序与跨店库存调拨
            </p>
          </div>

          {filteredShops.length > 0 && (
            <button
              type="button"
              onClick={() => selectedShop ? setIsCreateOpen(true) : showToast("先选择一个目标店铺再新建商品", "error")}
              title="新建店铺商品"
              className={cn(
                "inline-flex sm:hidden h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-bold transition-opacity",
                selectedShop
                  ? "cursor-pointer bg-foreground text-background hover:opacity-90 dark:bg-white dark:text-black"
                  : "cursor-not-allowed bg-black/10 text-muted-foreground opacity-55 dark:bg-white/10"
              )}
            >
              <Plus size={14} strokeWidth={2.5} />
              <span>新建</span>
            </button>
          )}
        </div>

        {filteredShops.length > 0 && (
          <div className="grid grid-cols-5 gap-1.5 sm:flex sm:items-center sm:justify-end sm:gap-2">
            <button
              type="button"
              onClick={() => setIsMeituanMappingOpen(true)}
              title="商品配对"
              className="inline-flex h-9 sm:h-10 sm:w-auto shrink-0 cursor-pointer items-center justify-center gap-1 sm:gap-1.5 rounded-full border border-black/10 bg-white px-1 sm:px-3.5 text-[11px] sm:text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
            >
              <Link2 size={13} className="shrink-0 text-amber-600 dark:text-amber-400 sm:size-[14px]" />
              <span className="sm:hidden whitespace-nowrap">配对</span>
              <span className="hidden sm:inline whitespace-nowrap">商品配对</span>
            </button>

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="导入"
                  aria-label="导入"
                  disabled={!selectedShop}
                  className="inline-flex h-9 sm:h-10 sm:w-auto shrink-0 cursor-pointer items-center justify-center gap-1 sm:gap-1.5 rounded-full border border-black/10 bg-white px-1 sm:px-3.5 text-[11px] sm:text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
                >
                  <Upload size={13} className="shrink-0 text-sky-600 dark:text-sky-400 sm:size-[14px]" />
                  <span className="whitespace-nowrap">导入</span>
                  <ChevronDown size={13} className="hidden text-muted-foreground sm:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-40">
                <DropdownMenuItem onSelect={() => setIsImportOpen(true)}><FileSpreadsheet />从 Excel 导入</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setIsImportFromShopOpen(true)}><Store />从其他店铺导入</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <button
              type="button"
              onClick={handleExport}
              title="导出"
              className="inline-flex h-9 sm:h-10 sm:w-auto shrink-0 cursor-pointer items-center justify-center gap-1 sm:gap-1.5 rounded-full border border-black/10 bg-white px-1 sm:px-3.5 text-[11px] sm:text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
            >
              <Download size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400 sm:size-[14px]" />
              <span className="whitespace-nowrap">导出</span>
            </button>

            <button
              type="button"
              onClick={() => selectedShop ? setIsSortOpen(true) : showToast("先选择一个目标店铺再排序", "error")}
              title="排序"
              className={cn(
                "inline-flex h-9 sm:h-10 sm:w-auto shrink-0 items-center justify-center gap-1 sm:gap-1.5 rounded-full border px-1 sm:px-3.5 text-[11px] sm:text-xs font-bold transition-colors",
                selectedShop
                  ? "cursor-pointer border-black/10 bg-white text-foreground hover:bg-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
                  : "cursor-not-allowed border-black/[0.06] bg-black/[0.03] text-muted-foreground opacity-55 dark:border-white/[0.06] dark:bg-white/[0.03]"
              )}
            >
              <ListOrdered size={13} className="shrink-0 text-teal-600 dark:text-teal-400 sm:size-[14px]" />
              <span className="whitespace-nowrap">排序</span>
            </button>

            <button
              type="button"
              onClick={() => selectedShop ? setIsPickerOpen(true) : showToast("先选择一个目标店铺再从主库复制", "error")}
              title="从主库复制"
              className={cn(
                "inline-flex h-9 sm:h-10 sm:w-auto shrink-0 items-center justify-center gap-1 sm:gap-1.5 rounded-full border px-1 sm:px-3.5 text-[11px] sm:text-xs font-bold transition-colors",
                selectedShop
                  ? "cursor-pointer border-black/10 bg-white text-foreground hover:bg-black/[0.03] dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/[0.06]"
                  : "cursor-not-allowed border-black/[0.06] bg-black/[0.03] text-muted-foreground opacity-55 dark:border-white/[0.06] dark:bg-white/[0.03]"
              )}
            >
              <CopyPlus size={13} className="shrink-0 text-sky-600 dark:text-sky-400 sm:size-[14px]" />
              <span className="sm:hidden whitespace-nowrap">复制</span>
              <span className="hidden sm:inline whitespace-nowrap">从主库复制</span>
            </button>

            <button
              type="button"
              onClick={() => selectedShop ? setIsCreateOpen(true) : showToast("先选择一个目标店铺再新建商品", "error")}
              title="新建店铺商品"
              className={cn(
                "hidden sm:inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4.5 text-xs font-bold transition-opacity",
                selectedShop
                  ? "cursor-pointer bg-foreground text-background hover:opacity-90 dark:bg-white dark:text-black"
                  : "cursor-not-allowed bg-black/10 text-muted-foreground opacity-55 dark:bg-white/10"
              )}
            >
              <Plus size={15} />
              <span>新建商品</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. 扁平搜索与多维筛选栏（无多余嵌套外框、无重置按钮） */}
      <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:gap-2.5">
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            placeholder="搜索商品名称、店内码或店铺..."
            aria-label="搜索店铺商品"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9.5 w-full rounded-full border border-black/10 bg-white pl-9.5 pr-9 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-foreground/30 dark:border-white/10 dark:bg-[#111622] dark:focus:border-white/25 sm:h-10 sm:text-[13px]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="清空搜索"
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 xl:flex xl:w-auto xl:items-center xl:gap-2">
          {filteredShops.length > 0 && (
            <div className="h-9.5 sm:h-10 xl:w-36">
              <CustomSelect
                value={selectedShopId}
                onChange={setSelectedShopId}
                options={filteredShops.map((shop) => ({ value: shop.id, label: shop.name }))}
                placeholder="选择店铺"
                matchTriggerWidth
                className="h-full"
                triggerClassName={cn(
                  "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                  selectedShop
                    ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                    : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
                )}
              />
            </div>
          )}
          <div className="h-9.5 sm:h-10 xl:w-34">
            <CustomSelect
              value={selectedCategory}
              onChange={setSelectedCategory}
              options={categoryOptions}
              placeholder="全部分类"
              matchTriggerWidth
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedCategory !== "all"
                  ? "border-teal-500/30 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>
          <div className="h-9.5 sm:h-10 xl:w-34">
            <CustomSelect
              value={selectedSupplier}
              onChange={setSelectedSupplier}
              options={[
                { value: "all", label: "所有供应商" },
                { value: "unknown", label: "未知供应商" },
                ...suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name })),
              ]}
              placeholder="所有供应商"
              matchTriggerWidth
              className="h-full"
              triggerClassName={cn(
                "h-full rounded-full border px-3 text-xs font-bold shadow-none transition-colors truncate",
                selectedSupplier !== "all"
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-black/10 bg-white text-foreground hover:border-black/20 dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
              )}
            />
          </div>
          <div className="h-9.5 sm:h-10 xl:w-40">
            <CustomSelect
              value={sortBy}
              onChange={setSortBy}
              options={[
                { value: "sku-asc", label: "店内码从小到大" },
                { value: "sku-desc", label: "店内码从大到小" },
                { value: "createdAt-desc", label: "最新创建" },
                { value: "createdAt-asc", label: "最早创建" },
                { value: "stock-desc", label: "库存从高到低" },
                { value: "stock-asc", label: "库存从低到高" },
                { value: "shop-asc", label: "店铺 A-Z" },
                { value: "shop-desc", label: "店铺 Z-A" },
                { value: "name-asc", label: "名称 A-Z" },
              ]}
              searchable={false}
              align="right"
              matchTriggerWidth
              className="h-full"
              triggerClassName="h-full rounded-full border border-black/10 bg-white px-3 text-xs font-bold text-foreground shadow-none transition-colors hover:border-black/20 truncate dark:border-white/10 dark:bg-[#111622] dark:hover:border-white/20"
            />
          </div>
        </div>
      </div>

      {needsAddress && !isLoading && (
        <div className="flex h-64 flex-col items-center justify-center rounded-[24px] border border-dashed border-black/12 bg-white px-6 text-center dark:border-white/12 dark:bg-[#111622]">
          <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Store size={22} />
          </div>
          <h3 className="text-base font-black text-foreground">还没有店铺地址信息</h3>
          <p className="mt-1 mb-5 text-xs text-muted-foreground sm:text-sm">请先到个人信息里添加店铺地址，系统会自动把地址同步成可选店铺。</p>
          <Link href="/profile#address-library" className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black">
            去添加店铺地址
          </Link>
        </div>
      )}

      {/* 3. 统计与视图切换 */}
      <div className="flex items-center justify-between gap-3">
        <p className="font-mono text-xs tabular-nums text-muted-foreground sm:text-[13px]">
          共 <strong className="font-black text-foreground">{totalResults || displayedItems.length}</strong> 件店铺商品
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
              "inline-flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-bold leading-none transition-colors touch-manipulation",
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

      {viewMode === "quickEdit" ? (
        <QuickEditTable
          items={displayedItems.map((item) => ({
            id: item.displayId,
            name: item.name,
            sku: item.sku,
            costPrice: item.costPrice,
            image: item.image,
            categoryName: item.categoryName,
          }))}
          onSaveItem={handleQuickSaveItem}
          onBatchSave={handleQuickBatchSave}
          isLoading={isLoading}
        />
      ) : !needsAddress && isLoading && items.length === 0 ? (
        <div className="grid gap-3 sm:gap-5 grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">{Array.from({ length: 10 }).map((_, index) => <GoodsCardSkeleton key={index} />)}</div>
      ) : !needsAddress ? (
        <>
          <div className="grid gap-3 sm:gap-5 grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {displayedItems.map((product, index) => (
              <GoodsCard key={product.displayId} product={{ id: product.displayId, sku: product.sku || undefined, name: product.name, categoryId: product.categoryId || "", category: product.categoryName ? { id: product.categoryId || "", name: product.categoryName, count: 0 } : undefined, costPrice: product.costPrice || 0, stock: product.stock || 0, image: product.image || undefined, isPublic: product.isPublic ?? true, isDiscontinued: product.isDiscontinued ?? false, remark: product.remark || undefined, specs: product.specs || undefined, supplierId: product.supplierId || undefined, supplier: product.supplier || undefined }} onEdit={() => {
                const rawTarget = items.find((item) => item.id === product.linkedIds[0]);
                if (rawTarget) openEditModal(rawTarget);
              }} onPurchase={() => {
                const rawTarget = items.find((item) => item.id === product.linkedIds[0]);
                handleStartPurchase(product, rawTarget);
              }} isSelected={selectedIds.includes(product.displayId)} anySelected={selectedIds.length > 0} onToggleSelect={handleToggleSelect} priority={index < 4} hideDiscontinuedState={true} />
            ))}
          </div>
          {displayedItems.length > 0 && (
            <div ref={observerTarget} className="mt-8 mb-12 flex justify-center py-4">
              {isNextPageLoading ? (
                <div className="inline-flex items-center gap-2.5 rounded-full border border-black/10 bg-white px-5 py-2 text-xs font-bold text-muted-foreground dark:border-white/12 dark:bg-[#111622]">
                  <Loader2 size={14} className="animate-spin text-sky-500" />
                  <span>正在拉取更多记录...</span>
                </div>
              ) : hasMore ? (
                <div className="h-10 invisible" />
              ) : (
                <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground/65">
                  <span className="h-1 w-1 rounded-full bg-current" />
                  <span>当前店铺商品已全部展示</span>
                  <span className="h-1 w-1 rounded-full bg-current" />
                </div>
              )}
            </div>
          )}
          {!isLoading && displayedItems.length === 0 && (
            <div className="flex h-64 flex-col items-center justify-center rounded-[24px] border border-dashed border-black/12 bg-white px-6 text-center dark:border-white/12 dark:bg-[#111622]">
              <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <Store size={22} />
              </div>
              <h3 className="text-base font-black text-foreground">还没有店铺商品</h3>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                {selectedShop ? `当前店铺是 ${selectedShop.name}，可以从右上角“从主库复制”或“新建商品”添加。` : "请先选择一个店铺。"}
              </p>
            </div>
          )}
        </>
      ) : null}

      <ActionBar
        selectedCount={selectedIds.length}
        totalCount={totalResults}
        onToggleSelectAll={handleToggleSelectAll}
        onClear={() => setSelectedIds([])}
        onEdit={() => { if (selectedIds.length === 1) { handleEditSelected(); return; } setIsBatchEditOpen(true); }}
        label="个商品"
        extraActions={[
          ...(selectedIds.length === 1
            ? (() => {
                const target = displayedItems.find((item) => item.displayId === selectedIds[0]);
                if (!target) return [];
                const rawTarget = items.find((item) => item.id === target.linkedIds[0]) || target;
                const availableStock = Number(rawTarget.stock) || 0;
                // 只有库存大于 0 的商品才展示调拨入口
                if (availableStock <= 0) return [];

                return [{
                  label: "调拨",
                  icon: <ArrowRightLeft size={16} />,
                  onClick: () => {
                    handleOpenTransferModal(rawTarget);
                  },
                  title: "跨门店调拨库存",
                }];
              })()
            : []),
          {
            label: "配配件",
            icon: <Boxes size={16} />,
            onClick: () => setIsBatchBundleOpen(true),
            title: "批量配置发货配件 (BOM)",
          },
          { label: "删除商品", icon: <Trash2 size={16} />, onClick: handleRemoveSelected, variant: "danger" }
        ]}
      />
      <ProductSelectionModal
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        onSelect={(products) => { void handleAssignProducts(products); }}
        selectedIds={assignedTemplateIds}
        pinSelected={false}
        selectedBadgeLabel="当前店铺已复制"
        title={selectedShop ? `复制到 ${selectedShop.name}` : "复制商品"}
        showPlatformSelector={false}
        minimalView={true}
        query={templateCatalogQuery}
        emptyStateText="主库里还没有商品"
        respectPublicVisibility={false}
        defaultViewMode="list"
        defaultLibraryId={selectedShop?.libraryId || undefined}
      />
      <ImportModal isOpen={isImportOpen} onClose={() => setIsImportOpen(false)} onImport={handleImport} title={selectedShop ? `导入到 ${selectedShop.name}` : "导入店铺商品"} description="跳过店铺已有商品。匹配到主库公开商品时使用主库资料，未匹配时仅在当前店铺新增。" templateFileName="店铺商品导入模板.xlsx" templateData={[{ "*商品名称": "示例商品", "SKU/店内码": "SHOP-001", "JD SKU ID": "100234,100235 (选填)", "美团商品 ID": "MT-001,MT-002 (选填)", "*分类": "默认分类", 供应商: "默认供应商", 进货单价: 19.9, 主图: "https://example.com/cover.jpg", 备注: "店铺自定义备注" }]} />
      {isImportFromShopOpen && selectedShop && (
        <ImportFromShopDialog
          key={selectedShop.id}
          targetShop={selectedShop}
          shops={shops}
          onClose={() => setIsImportFromShopOpen(false)}
          onImported={({ imported, skipped }) => {
            setIsImportFromShopOpen(false);
            showToast(`导入 ${imported} 件商品${skipped ? `，跳过 ${skipped} 件` : ""}`, imported ? "success" : "info");
            void fetchShopProducts(true);
          }}
        />
      )}
      <ProductFormModal isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} onSubmit={async (data) => { await handleCreateStandaloneProduct(data); }} title={selectedShop ? `新建 ${selectedShop.name} 商品` : "新建店铺商品"} hideVisibilityControl={true} hideProductionControl={true} hideGallerySection={true} hideSpecsSection={true} disableHistorySection={true} showCoverSection={true} showJdSkuField={true} showMeituanSkuField={true} mainImageUploadEndpoint={selectedShopId ? `/api/shops/${selectedShopId}/products/cover-upload` : undefined} defaultLibraryId={selectedShop?.libraryId || undefined} />
      <ProductFormModal key={editingProduct?.id || 'shop-edit'} isOpen={isEditOpen} onClose={closeEditModal} onSubmit={async (data) => { await handleSaveEdit(data); }} initialData={editingProduct} title="编辑店铺商品" hideVisibilityControl={true} hideProductionControl={true} hideGallerySection={true} hideSpecsSection={true} showCoverSection={true} showJdSkuField={true} showMeituanSkuField={true} mainImageUploadEndpoint={editingShopId ? `/api/shops/${editingShopId}/products/cover-upload` : undefined} onStockChange={handleItemStockChange} defaultLibraryId={selectedShop?.libraryId || undefined} />
      <BatchEditModal isOpen={isBatchEditOpen} onClose={() => setIsBatchEditOpen(false)} onConfirm={handleBatchUpdate} categories={categories} suppliers={suppliers} selectedCount={selectedIds.length} hideProductionStatus={true} />
      <BatchBundleModal
        isOpen={isBatchBundleOpen}
        onClose={() => setIsBatchBundleOpen(false)}
        onConfirm={handleBatchBundleConfirm}
        selectedCount={selectedIds.length}
        shopId={selectedShopId}
        libraryId={selectedShop?.libraryId || undefined}
      />
      <MeituanMappingModal
        isOpen={isMeituanMappingOpen}
        onClose={() => setIsMeituanMappingOpen(false)}
        currentShop={selectedShop}
        shops={filteredShops.length > 0 ? filteredShops : shops}
        onShopChange={(shop) => setSelectedShopId(shop.id)}
      />
      <TransferStockModal
        isOpen={isTransferOpen}
        onClose={() => {
          setIsTransferOpen(false);
          setTransferItem(null);
        }}
        item={transferItem}
        shops={shops}
        onSuccess={handleTransferSuccess}
      />
      <ShopSortWorkbench
        isOpen={isSortOpen}
        shop={selectedShop}
        onClose={() => setIsSortOpen(false)}
        onSaved={async () => {
          await fetchShopProducts(false);
        }}
      />

      {purchaseDraft ? (
        <PurchaseOrderModal
          isOpen={Boolean(purchaseDraft)}
          onClose={() => setPurchaseDraft(null)}
          onSubmit={handleSavePurchase}
          initialData={purchaseDraft}
          defaultType="Purchase"
          allowDirectReceipt
        />
      ) : null}

      {typeof document !== "undefined" && createPortal(
        <>
          {showScrollTop && (
            <button
              type="button"
              onClick={scrollToTop}
              aria-label="返回顶部"
              className="fixed bottom-24 sm:bottom-10 right-5 sm:right-10 z-9999 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-foreground shadow-lg transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10"
            >
              <ArrowUp size={18} />
            </button>
          )}
          {importErrors.length > 0 && (
            <div
              className="fixed inset-0 z-60000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
              onClick={() => setImportErrors([])}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
              >
                <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400">
                      <AlertCircle size={17} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-black text-foreground truncate">导入失败日志明细</h3>
                      <p className="mt-0.5 text-[11px] font-medium text-muted-foreground">
                        共 <span className="font-mono font-bold tabular-nums text-rose-600 dark:text-rose-400">{importErrors.length}</span> 条异常记录
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportErrors([])}
                    aria-label="关闭弹窗"
                    className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 sm:px-6 space-y-2 custom-scrollbar">
                  {importErrors.map((err, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 rounded-2xl border border-rose-500/15 bg-rose-500/[0.06] p-3 text-xs font-medium text-rose-700 dark:text-rose-300"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 font-mono text-[10px] font-black tabular-nums">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{err}</span>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(importErrors.join("\n"));
                      showToast("日志复制成功", "success");
                    }}
                    className="h-10 cursor-pointer rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                  >
                    复制全部日志
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportErrors([])}
                    className="h-10 cursor-pointer rounded-full bg-foreground px-6 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
                  >
                    关闭
                  </button>
                </div>
              </div>
            </div>
          )}
        </>,
        document.body
      )}
      {exportProgress && (
        <ExportProgressModal
          isOpen={exportProgress.isOpen}
          current={exportProgress.current}
          total={exportProgress.total}
          title="正在生成店铺商品 Excel 数据包"
          subtitle="正在抓取转码商品主图并排版单元格，请稍候..."
          onCancel={handleCancelExport}
        />
      )}
    </div>
  );
}
