"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import {
  LayoutGrid,
  List,
  Loader2,
  Minus,
  Package,
  Plus,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
import { ProductSelectionIndicator, ProductSelectionThumbnail } from "@/components/Goods/ProductSelectionVisuals";
import { Category, Product } from "@/lib/types";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useToast } from "@/components/ui/Toast";
import { useDebounce } from "@/hooks/useDebounce";
import { cn, getPlatformMeta } from "@/lib/utils";

type ExtendedProduct = Product & {
  shopProductId?: string | null;
  categoryName?: string | null;
  brushProductId?: string;
  brushKeyword?: string;
};

interface ProductLibraryItem {
  id: string;
  name: string;
}

const PLATFORM_OPTIONS = ["美团", "淘宝", "京东", "抖店"] as const;
const CUID_OR_UUID_PATTERN =
  /^(?:c[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function getPlatformIcon(platform: string): string {
  return getPlatformMeta(platform)?.iconSrc || "/platform/其他.svg";
}

function getDisplaySku(product: Product): string {
  const raw = String(product.sku || "")
    .replace(/\(自编\)|（自编）/gi, "")
    .trim();
  if (!raw || CUID_OR_UUID_PATTERN.test(raw)) {
    return "";
  }
  return raw;
}

function getProductCategoryName(product: Product): string {
  const ext = product as ExtendedProduct;
  return String(product.category?.name || ext.categoryName || "").trim();
}

function formatPrice(value: number | null | undefined): string {
  const num = Number(value);
  if (value === null || value === undefined || !Number.isFinite(num)) {
    return "";
  }
  return `¥${num.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}


function normalizeShopName(value: string | null | undefined) {
  return String(value || "").trim();
}

function stripShopSuffix(value: string) {
  return value.replace(/(门店|店铺|旗舰店|总店|分店|一店|二店|三店|四店|五店|店)$/g, "").trim();
}

function isShopNameMatch(candidate: string | null | undefined, scopedShopName: string | null | undefined) {
  const normalizedCandidate = normalizeShopName(candidate);
  const normalizedScoped = normalizeShopName(scopedShopName);
  if (!normalizedScoped) {
    return true;
  }
  if (!normalizedCandidate) {
    return false;
  }
  if (normalizedCandidate === normalizedScoped) {
    return true;
  }
  if (normalizedCandidate.includes(normalizedScoped) || normalizedScoped.includes(normalizedCandidate)) {
    return true;
  }

  const coreCandidate = stripShopSuffix(normalizedCandidate);
  const coreScoped = stripShopSuffix(normalizedScoped);
  if (!coreCandidate || !coreScoped) {
    return false;
  }

  return (
    coreCandidate === coreScoped ||
    coreCandidate.includes(coreScoped) ||
    coreScoped.includes(coreCandidate)
  );
}

const naturalSortCollator = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});

const SORT_OPTIONS = [
  { value: "sku-desc", label: "编号从大到小" },
  { value: "sku-asc", label: "编号从小到大" },
  { value: "createdAt-desc", label: "最新创建" },
  { value: "createdAt-asc", label: "最早创建" },
  { value: "name-asc", label: "名称 A-Z" },
  { value: "stock-desc", label: "库存从高到低" },
  { value: "stock-asc", label: "库存从低到高" },
];

function sortProducts(items: Product[], sortKey: string) {
  const getSortCode = (item: Product) => {
    const ext = item as ExtendedProduct;
    return String(item.sku || ext.shopProductId || item.id || "").trim();
  };
  const cloned = [...items];
  cloned.sort((a, b) => {
    if (sortKey === "sku-asc") {
      const cmp = naturalSortCollator.compare(getSortCode(a), getSortCode(b));
      if (cmp !== 0) return cmp;
    } else if (sortKey === "sku-desc") {
      const cmp = naturalSortCollator.compare(getSortCode(b), getSortCode(a));
      if (cmp !== 0) return cmp;
    } else if (sortKey === "createdAt-desc") {
      const diff = new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      if (diff !== 0) return diff;
      return String(a.id || "").localeCompare(String(b.id || ""));
    } else if (sortKey === "createdAt-asc") {
      const diff = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      if (diff !== 0) return diff;
      return String(a.id || "").localeCompare(String(b.id || ""));
    } else if (sortKey === "name-asc") {
      const cmp = naturalSortCollator.compare(String(a.name || "").trim(), String(b.name || "").trim());
      if (cmp !== 0) return cmp;
    } else if (sortKey === "stock-desc") {
      const diff = ((b.stock ?? 0) as number) - ((a.stock ?? 0) as number);
      if (diff !== 0) return diff;
    } else if (sortKey === "stock-asc") {
      const diff = ((a.stock ?? 0) as number) - ((b.stock ?? 0) as number);
      if (diff !== 0) return diff;
    } else {
      const cmp = naturalSortCollator.compare(getSortCode(b), getSortCode(a));
      if (cmp !== 0) return cmp;
    }

    const nameCmp = naturalSortCollator.compare(String(a.name || "").trim(), String(b.name || "").trim());
    if (nameCmp !== 0) return nameCmp;
    return naturalSortCollator.compare(
      (a as ExtendedProduct).brushProductId || a.shopProductId || a.id,
      (b as ExtendedProduct).brushProductId || b.shopProductId || b.id,
    );
  });
  return cloned;
}

interface ProductSelectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (products: Product[], platform: string) => void;
  selectedIds: string[];
  pinSelected?: boolean;
  selectedBadgeLabel?: string;
  unselectedOnlyLabel?: string;
  unselectedOnlyTitle?: string;
  hideUnselectedOnlyToggle?: boolean;
  singleSelect?: boolean;
  showPrice?: boolean;
  showSku?: boolean;
  showStock?: boolean;
  showCategory?: boolean;
  fetchPath?: string;
  title?: string;
  titleIcon?: LucideIcon;
  orderSelectionMode?: "accessory" | "match";
  isSubmitting?: boolean;
  showPlatformSelector?: boolean;
  imageOnly?: boolean;
  allowMultipleToggle?: boolean; // 是否允许切换多选开关
  multipleToggleLabel?: string;
  multipleToggleDescription?: string;
  minimalView?: boolean;
  showCategoryFilter?: boolean;
  showSortSelector?: boolean;
  query?: Record<string, string>;
  emptyStateText?: string;
  prefetchedProducts?: Product[];
  externalLoading?: boolean;
  loadAllOnOpen?: boolean;
  respectPublicVisibility?: boolean;
  defaultLibraryId?: string;
  lockLibraryId?: string;
  allowLibrarySwitch?: boolean;
  showQuantityControls?: boolean;
  defaultProductQuantity?: number;
  closeOnSelect?: boolean;
  disableAlreadySelected?: boolean;
  defaultViewMode?: "grid" | "list";
  onClear?: () => void;
  clearLabel?: string;
  confirmLabel?: string;
  headerBanner?: React.ReactNode;
  getRecommendation?: (products: Product[]) => { product: Product; reason: string } | null;
  initialSearchQuery?: string;
  initialCategoryName?: string;
  preferredCategoryPattern?: RegExp | string;
}

function ProductSkeleton({ imageOnly = false }: { imageOnly?: boolean }) {
  if (imageOnly) {
    return (
      <div className="flex flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-white animate-pulse dark:border-white/[0.08] dark:bg-[#171d2b]">
        <div className="aspect-square w-full bg-black/[0.04] dark:bg-white/[0.05]" />
        <div className="flex flex-1 flex-col gap-1.5 p-2.5 min-h-[60px]">
          <div className="h-3 w-4/5 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
          <div className="h-2.5 w-1/2 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full items-center gap-3 rounded-2xl border border-black/[0.06] bg-white px-3 py-2.5 animate-pulse min-h-[60px] dark:border-white/[0.08] dark:bg-[#171d2b]">
      <div className="size-10.5 shrink-0 rounded-xl bg-black/[0.05] dark:bg-white/[0.06]" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-3 w-2/3 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
        <div className="h-2.5 w-1/3 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
      </div>
    </div>
  );
}

export function ProductSelectionModal({
  isOpen,
  onClose,
  onSelect,
  selectedIds,
  pinSelected = true,
  selectedBadgeLabel = "已在计划中",
  singleSelect = false,
  showPrice = true,
  showSku = true,
  showStock = true,
  showCategory = true,
  fetchPath = "/api/products",
  title = "选择商品",
  titleIcon: TitleIcon = Package,
  orderSelectionMode,
  isSubmitting = false,
  showPlatformSelector = true,
  imageOnly = false,
  minimalView = false,
  showCategoryFilter = false,
  query,
  emptyStateText = "未找到相关商品",
  prefetchedProducts,
  externalLoading = false,
  loadAllOnOpen = false,
  respectPublicVisibility = true,
  allowMultipleToggle = false,
  multipleToggleLabel = "组合匹配",
  multipleToggleDescription = "勾选多件合并绑定（如礼盒套装）",
  defaultLibraryId,
  lockLibraryId,
  allowLibrarySwitch = true,
  showQuantityControls = false,
  defaultProductQuantity = 1,
  closeOnSelect = true,
  disableAlreadySelected = true,
  showSortSelector = true,
  defaultViewMode,
  onClear,
  clearLabel = "解除匹配",
  confirmLabel,
  headerBanner,
  getRecommendation,
  initialSearchQuery,
  initialCategoryName,
  preferredCategoryPattern,
}: ProductSelectionModalProps) {
  const [localSingleSelect, setLocalSingleSelect] = useState(Boolean(singleSelect));
  const queryRef = useRef(query);
  queryRef.current = query;
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery || "");
  const debouncedSearch = useDebounce(searchQuery, searchQuery ? 300 : 0);
  const hasAppliedPreferredCategoryRef = useRef(false);

  const [savedSortBy, setSortByState] = useState<string>(() => {
    if (typeof window !== "undefined") {
      try {
        const savedGoodsSort = localStorage.getItem("goods_sort_by");
        if (savedGoodsSort) return savedGoodsSort;
        const savedShopSort = localStorage.getItem("shop_goods_sort_by");
        if (savedShopSort) return savedShopSort;
      } catch {}
    }
    return "sku-desc";
  });
  const sortBy = !showStock && savedSortBy.startsWith("stock-") ? "sku-desc" : savedSortBy;
  const sortOptions = showStock ? SORT_OPTIONS : SORT_OPTIONS.filter(option => !option.value.startsWith("stock-"));

  const handleSortChange = useCallback((newSort: string) => {
    setSortByState(newSort);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("goods_sort_by", newSort);
      } catch {}
    }
  }, []);

  useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const [tempSelectedIds, setTempSelectedIds] = useState<string[]>([]);
  const [selectedProducts, setSelectedProducts] = useState<Product[]>([]);
  const [productQuantities, setProductQuantities] = useState<Record<string, number>>({});
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoadedResults, setHasLoadedResults] = useState(false);
  const [showInitialSkeleton, setShowInitialSkeleton] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [isSelectingAll, setIsSelectingAll] = useState(false);
  const [isNextPageLoading, setIsNextPageLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const pageRef = useRef(1);
  const [selectedCategoryName, setSelectedCategoryName] = useState<string>("all");
  const [categories, setCategories] = useState<Category[]>([]);
  const observerTarget = useRef<HTMLDivElement>(null);
  const [isInitialized, setIsInitialized] = useState(false);
  const [libraries, setLibraries] = useState<ProductLibraryItem[]>([]);
  const [activeLibraryId, setActiveLibraryId] = useState<string>(lockLibraryId || defaultLibraryId || "all");
  const isShopCatalogEndpoint =
    fetchPath === "/api/purchase-products" ||
    fetchPath === "/api/shop-products" ||
    fetchPath === "/api/brush-products/products";
  const hasScopedShop = Boolean(
    (query?.shopId && query.shopId !== "all") || String(query?.shopName || "").trim()
  );
  // 门店本身已绑定独立商品池/所属库，查询门店商品或采购门店商品时不再允许切换商品库
  const effectiveAllowLibrarySwitch =
    allowLibrarySwitch &&
    fetchPath !== "/api/purchase-products" &&
    !(isShopCatalogEndpoint && hasScopedShop);
  const shouldLockLibraryScope = !effectiveAllowLibrarySwitch || Boolean(lockLibraryId);

  const [viewMode, setViewMode] = useState<"grid" | "list">(() => {
    if (defaultViewMode) return defaultViewMode;
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("product_picker_view_mode");
      if (saved === "grid" || saved === "list") return saved;
    }
    return "grid";
  });

  const handleViewModeChange = (mode: "grid" | "list") => {
    setViewMode(mode);
    if (typeof window !== "undefined") {
      localStorage.setItem("product_picker_view_mode", mode);
    }
  };

  const isGridView = imageOnly || viewMode === "grid";

  useEffect(() => {
    if (isOpen) {
      if (defaultViewMode) {
        setViewMode(defaultViewMode);
      }
      const initialLib = shouldLockLibraryScope 
        ? (lockLibraryId || "all") 
        : (lockLibraryId || defaultLibraryId || (libraries.length > 0 ? libraries[0].id : "all"));
      setActiveLibraryId(initialLib);
    }
  }, [defaultLibraryId, defaultViewMode, isOpen, libraries, lockLibraryId, shouldLockLibraryScope]);

  useEffect(() => {
    if (isOpen) {
      if (!effectiveAllowLibrarySwitch) {
        setLibraries([]);
        setActiveLibraryId(lockLibraryId || "all");
        return;
      }

      fetch("/api/product-libraries")
        .then((res) => (res.ok ? res.json() : []))
        .then((data) => {
          if (Array.isArray(data)) {
            setLibraries(data);
            if (data.length > 0) {
              const targetId = lockLibraryId || defaultLibraryId;
              const hasTarget = targetId && data.some((lib) => lib.id === targetId);
              if (hasTarget) {
                setActiveLibraryId(targetId);
              } else {
                setActiveLibraryId((prev) => {
                  if (prev && prev !== "all" && data.some((lib) => lib.id === prev)) {
                    return prev;
                  }
                  return data[0].id;
                });
              }
            }
          }
        })
        .catch(() => {});
    }
  }, [defaultLibraryId, effectiveAllowLibrarySwitch, isOpen, lockLibraryId]);

  const [showUnselectedOnly, setShowUnselectedOnly] = useState(true);
  const [localVisibleCount, setLocalVisibleCount] = useState(50);
  const { showToast } = useToast();
  const resultsVersion = useRef(0);
  const [mounted] = useState(typeof window !== "undefined");
  const [targetPlatform, setTargetPlatform] = useState("美团");
  const shouldShowCategoryFilter = !imageOnly && (showCategoryFilter !== undefined ? showCategoryFilter : !minimalView);
  const effectiveLibraryId = effectiveAllowLibrarySwitch
    ? activeLibraryId
    : lockLibraryId || (hasScopedShop ? "all" : defaultLibraryId || "all");
  const shouldShowLibraryTabs = effectiveAllowLibrarySwitch && libraries.length > 1 && !lockLibraryId;
  const loadingDelayRef = useRef<NodeJS.Timeout | null>(null);
  const lastLoadedSignatureRef = useRef("");
  const usesPrefetchedData = Array.isArray(prefetchedProducts);
  const remoteSearch = loadAllOnOpen ? "" : debouncedSearch;
  const remoteCategoryName = loadAllOnOpen ? "all" : selectedCategoryName;
  const querySignature = JSON.stringify({
    fetchPath,
    minimalView,
    query: query || {},
    selectedCategoryName: remoteCategoryName,
    debouncedSearch: remoteSearch,
    activeLibraryId: effectiveLibraryId,
    sortBy,
  });

  const getSelectionKey = useCallback((product: Product) => {
    return String(product.shopProductId || product.id || product.sourceProductId || "").trim();
  }, []);


  const externalSignature = useMemo(() => {
    if (!Array.isArray(selectedIds)) return "";
    return selectedIds.map((id) => String(id).trim()).filter(Boolean).sort().join("+");
  }, [selectedIds]);

  const lastExternalSignatureRef = useRef<string | null>(null);

  // 初始化重置逻辑
  useEffect(() => {
    if (isOpen) {
      try {
        const saved = localStorage.getItem("goods_sort_by") || localStorage.getItem("shop_goods_sort_by");
        if (saved) {
          setSortByState(saved);
        }
      } catch {}

      setLocalSingleSelect(Boolean(singleSelect));
      if (!disableAlreadySelected && Array.isArray(selectedIds) && selectedIds.length > 0) {
        setTempSelectedIds(selectedIds);
      } else {
        setTempSelectedIds([]);
      }
      setSelectedProducts([]);
      setProductQuantities({});
      setProducts([]);
      setSearchQuery("");
      setSelectedCategoryName("all");
      hasAppliedPreferredCategoryRef.current = false;
      setHasLoadedResults(false);
      setHasMore(false);
      setIsNextPageLoading(false);
      setIsSearching(false);
      resultsVersion.current += 1;
      lastLoadedSignatureRef.current = "";
      lastExternalSignatureRef.current = Array.isArray(selectedIds)
        ? selectedIds.map((id) => String(id).trim()).filter(Boolean).sort().join("+")
        : "";

      // singleSelect 模式（如"修改商品匹配"）下，已选商品应以勾选态显示而非被过滤掉
      setShowUnselectedOnly(!disableAlreadySelected ? false : !singleSelect);
      setIsLoading(usesPrefetchedData ? externalLoading : true);
      setShowInitialSkeleton(!(usesPrefetchedData && !externalLoading));
      pageRef.current = 1;
      setLocalVisibleCount(50);
      setIsInitialized(true);
    } else {
      setIsInitialized(false);
      setShowInitialSkeleton(false);
      hasAppliedPreferredCategoryRef.current = false;
      lastExternalSignatureRef.current = null;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]); 

  // 当分类或商品列表加载完毕时，如配置了 preferredCategoryPattern，自动匹配并切换到相关分类（如礼袋相关）
  useEffect(() => {
    if (!isOpen) {
      hasAppliedPreferredCategoryRef.current = false;
      return;
    }
    if (hasAppliedPreferredCategoryRef.current) return;

    const pattern = typeof preferredCategoryPattern === "string"
      ? new RegExp(preferredCategoryPattern)
      : preferredCategoryPattern;

    if (!pattern && !initialCategoryName) return;

    const candidateNames = Array.from(new Set([
      ...categories.map((c) => c.name),
      ...products.map((p) => getProductCategoryName(p)).filter(Boolean),
    ])).filter((name): name is string => typeof name === "string" && name.trim().length > 0);

    if (candidateNames.length === 0) return;

    let matched: string | undefined;
    if (pattern) {
      matched =
        candidateNames.find((name) => name.includes("礼袋")) ||
        candidateNames.find((name) => pattern.test(name));
    } else if (initialCategoryName) {
      matched = candidateNames.find((name) => name === initialCategoryName || name.includes(initialCategoryName));
    }

    if (matched) {
      setSelectedCategoryName(matched);
      hasAppliedPreferredCategoryRef.current = true;
    }
  }, [categories, initialCategoryName, isOpen, preferredCategoryPattern, products]);

  const allCategoryOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      if (c.name) map.set(c.name, c.name);
    }
    for (const p of products) {
      const pCat = getProductCategoryName(p);
      if (pCat) {
        map.set(pCat, pCat);
      }
    }
    return [
      { value: "all", label: "所有分类" },
      ...Array.from(map.values()).map((name) => ({ value: name, label: name })),
    ];
  }, [categories, products]); 

  useEffect(() => {
    setLocalVisibleCount(50);
  }, [debouncedSearch, selectedCategoryName, showUnselectedOnly]);

  // 当外部 selectedIds 真正发生变化（例如在弹窗内切换了正在匹配的订单项）时，才同步更新内部选中的 tempSelectedIds 与 selectedProducts
  useEffect(() => {
    if (!isOpen) return;
    if (lastExternalSignatureRef.current === null) {
      lastExternalSignatureRef.current = externalSignature;
      return;
    }
    // 只有当外部选中的商品 ID 组合真正发生变动时才重置内部选择（避免父组件重渲染导致临时选择被冲掉）
    if (lastExternalSignatureRef.current !== externalSignature) {
      lastExternalSignatureRef.current = externalSignature;
      if (!disableAlreadySelected && Array.isArray(selectedIds)) {
        setTempSelectedIds(selectedIds);
        setProductQuantities({});
        if (selectedIds.length === 0) {
          setSelectedProducts([]);
        } else {
          const matchingProducts = products.filter((p) => selectedIds.includes(getSelectionKey(p)));
          setSelectedProducts(matchingProducts);
        }
      }
    }
  }, [disableAlreadySelected, externalSignature, getSelectionKey, isOpen, products, selectedIds]);

  // 当 products 列表加载完成或更新时，增量补充 tempSelectedIds 对应但 selectedProducts 中尚未包含的 Product 对象
  useEffect(() => {
    if (!isOpen || products.length === 0 || tempSelectedIds.length === 0) return;

    setSelectedProducts((prev) => {
      const existingKeys = new Set(prev.map((p) => getSelectionKey(p)));
      const newlyFound = products.filter((p) => {
        const key = getSelectionKey(p);
        return tempSelectedIds.includes(key) && !existingKeys.has(key);
      });

      if (newlyFound.length === 0) return prev;
      return [...prev, ...newlyFound];
    });
  }, [getSelectionKey, isOpen, products, tempSelectedIds]);

  useEffect(() => {
    if (!usesPrefetchedData) return;
    setProducts(prefetchedProducts || []);
  }, [prefetchedProducts, usesPrefetchedData]);

  useEffect(() => {
    if (!usesPrefetchedData) return;
    setIsLoading(externalLoading);
    if (!externalLoading) {
      setIsSearching(false);
      setIsNextPageLoading(false);
      setHasMore(false);
      setShowInitialSkeleton(false);
    }
  }, [externalLoading, usesPrefetchedData]);

  // 打开时锁定页面滚动并支持 Esc 关闭
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  const fetchData = useCallback(async (mode: 'initial' | 'search' | 'next' = 'initial') => {
    const version = ++resultsVersion.current;
    
    if (mode === 'initial' || mode === 'search') {
      pageRef.current = 1;
      if (mode === 'search') setIsSearching(true);
      if (mode === 'initial') setIsLoading(true);
    } else {
      setIsNextPageLoading(true);
    }

    try {
      const targetPage = pageRef.current;
      const queryParams = new URLSearchParams({
        page: targetPage.toString(),
        ...(loadAllOnOpen ? { all: "true" } : { pageSize: "40" }),
        ...(remoteSearch ? { search: remoteSearch } : {}),
        ...(queryRef.current || {}),
        sortBy,
        ...(effectiveLibraryId && effectiveLibraryId !== "all" ? { libraryId: effectiveLibraryId } : {}),
        ...(remoteCategoryName !== "all" ? { category: remoteCategoryName, categoryName: remoteCategoryName } : {}),
        ...(fetchPath === "/api/products" && minimalView ? { view: "picker" } : {}),
      });

      const shopId = queryRef.current?.shopId;
      const categoryUrl = shopId 
        ? `/api/categories?shopId=${shopId}` 
        : fetchPath === "/api/shop-products" 
        ? "/api/categories" 
        : "/api/categories?scope=main-products";
      const [pRes, sRes] = await Promise.all([
        fetch(`${fetchPath}?${queryParams.toString()}`),
        mode === 'initial' && shouldShowCategoryFilter ? fetch(categoryUrl) : Promise.resolve(null)
      ]);

      if (version !== resultsVersion.current) return;

      if (pRes.ok) {
        const pData = await pRes.json();
        if (version !== resultsVersion.current) return;
        const newItems = Array.isArray(pData.items) ? pData.items : [];
        setHasLoadedResults(true);
        
        if (mode === 'initial' || mode === 'search') {
          setProducts(newItems);
        } else {
          setProducts(prev => {
            const existingIds = new Set(prev.map(i => i.id));
            return [...prev, ...newItems.filter((i: Product) => !existingIds.has(i.id))];
          });
        }
        
        setHasMore(loadAllOnOpen ? false : pData.hasMore);
        pageRef.current = targetPage + 1;
        if (mode === "initial") {
          lastLoadedSignatureRef.current = querySignature;
        }
      }

      if (sRes && sRes.ok) {
        setCategories(await sRes.json());
      }
    } catch (error) {
      console.error("Failed to fetch products or categories:", error);
    } finally {
      if (version === resultsVersion.current) {
        setIsLoading(false);
        setIsSearching(false);
        setIsNextPageLoading(false);
      }
    }
  }, [effectiveLibraryId, fetchPath, loadAllOnOpen, minimalView, querySignature, remoteCategoryName, remoteSearch, shouldShowCategoryFilter, sortBy]);

  useEffect(() => {
    if (loadingDelayRef.current) {
      clearTimeout(loadingDelayRef.current);
      loadingDelayRef.current = null;
    }

    if (isLoading && products.length === 0 && !hasLoadedResults) {
      if (isOpen) {
        setShowInitialSkeleton(true);
        return;
      }
      loadingDelayRef.current = setTimeout(() => {
        setShowInitialSkeleton(true);
      }, 180);
    } else {
      setShowInitialSkeleton(false);
    }

    return () => {
      if (loadingDelayRef.current) {
        clearTimeout(loadingDelayRef.current);
        loadingDelayRef.current = null;
      }
    };
  }, [hasLoadedResults, isLoading, products.length, isOpen]);

  useEffect(() => {
    if (usesPrefetchedData) return;
    if (!isOpen || !isInitialized) return;

    // 如果开启了商品库切换，且没有锁定库和默认库，且商品库列表尚未加载完成，
    // 则先不盲目使用 "all" 发起全库查询，避免把全部库成千上万件商品全量拉取导致卡死
    if (effectiveAllowLibrarySwitch && !lockLibraryId && !defaultLibraryId && libraries.length === 0) {
      return;
    }

    if (lastLoadedSignatureRef.current === querySignature) {
      setIsLoading(false);
      setShowInitialSkeleton(false);
      return;
    }

    setHasMore(false);
    pageRef.current = 1;
    fetchData('initial');
  }, [defaultLibraryId, effectiveAllowLibrarySwitch, fetchData, isInitialized, isOpen, libraries.length, lockLibraryId, querySignature, usesPrefetchedData]);

  const filterVisibleProducts = useCallback((candidates: Product[], categoryName = selectedCategoryName) => {
    const normalizedSearch = debouncedSearch.trim().toLowerCase();
    const scopedShopName = normalizeShopName(queryRef.current?.shopName);

    return candidates.filter((p) => {
      const matchesVisibility = respectPublicVisibility ? (p.isPublic ?? true) : true;
      const isVisible = matchesVisibility && !(p.isDiscontinued ?? false);
      const productCategoryName = p.category?.name || (p as Product & { categoryName?: string | null }).categoryName || "";
      const matchesCategory = categoryName === "all" || productCategoryName === categoryName;
      const matchesUnselected = !showUnselectedOnly || !disableAlreadySelected || !selectedIds.includes(getSelectionKey(p));
      const searchableText = [p.name, p.sku, p.jdSkuId, (p as ExtendedProduct).brushKeyword].filter(Boolean).join(" ").toLowerCase();
      const matchesSearch = !normalizedSearch || searchableText.includes(normalizedSearch);
      const matchesShop = !scopedShopName || isShopNameMatch(p.shopName, scopedShopName);
      const matchesLibrary = !effectiveAllowLibrarySwitch || effectiveLibraryId === "all" || !p.libraryId || p.libraryId === effectiveLibraryId;

      return isVisible && matchesCategory && matchesUnselected && matchesSearch && matchesShop && matchesLibrary;
    });
  }, [debouncedSearch, disableAlreadySelected, effectiveAllowLibrarySwitch, effectiveLibraryId, getSelectionKey, respectPublicVisibility, selectedCategoryName, selectedIds, showUnselectedOnly]);

  const displayCategoryName = selectedCategoryName;

  const filteredProducts = useMemo(() => {
    const rawList = filterVisibleProducts(Array.isArray(products) ? products : [], displayCategoryName);
    const sortedRawList = sortProducts(rawList, sortBy);

    // 搜索或关闭选中置顶时，勾选不改变当前商品顺序。
    if (!pinSelected || debouncedSearch.trim()) {
      return sortedRawList;
    }

    // 未搜索模式下：将已勾选的商品置顶显示，避免用户搜索选中后清空搜索时，因分页或排序找不到刚才选中的商品
    const selectedKeySet = new Set(tempSelectedIds);
    if (selectedKeySet.size === 0) {
      return sortedRawList;
    }

    const selectedInList: Product[] = [];
    const unselectedInList: Product[] = [];
    const seenKeys = new Set<string>();

    // 优先把 selectedProducts 中记录的已选商品加入置顶队列（防止由于列表分页尚未完全拉取而缺失对象）
    for (const p of selectedProducts) {
      const key = getSelectionKey(p);
      if (selectedKeySet.has(key) && !seenKeys.has(key)) {
        selectedInList.push(p);
        seenKeys.add(key);
      }
    }

    // 再遍历当前店铺排序后的 sortedRawList
    for (const p of sortedRawList) {
      const key = getSelectionKey(p);
      if (selectedKeySet.has(key)) {
        if (!seenKeys.has(key)) {
          selectedInList.push(p);
          seenKeys.add(key);
        }
      } else {
        if (!seenKeys.has(key)) {
          unselectedInList.push(p);
          seenKeys.add(key);
        }
      }
    }

    return [...selectedInList, ...unselectedInList];
  }, [debouncedSearch, displayCategoryName, filterVisibleProducts, getSelectionKey, pinSelected, products, selectedProducts, sortBy, tempSelectedIds]);

  const hasMoreLocal = filteredProducts.length > localVisibleCount;

  useEffect(() => {
    if (!isOpen) return;

    const needBackendMore = !usesPrefetchedData && hasMore && !isLoading && !isSearching && !isNextPageLoading;
    const needFrontendMore = hasMoreLocal;

    if (!needBackendMore && !needFrontendMore) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries[0].isIntersecting) {
          if (needBackendMore) {
            fetchData('next');
          } else if (needFrontendMore) {
            setLocalVisibleCount(prev => prev + 50);
          }
        }
      },
      { threshold: 0.1 }
    );

    if (observerTarget.current) {
      observer.observe(observerTarget.current);
    }

    return () => observer.disconnect();
  }, [fetchData, hasMore, isLoading, isNextPageLoading, isOpen, isSearching, usesPrefetchedData, hasMoreLocal]);

  const selectableProducts = useMemo(() => {
    return disableAlreadySelected
      ? filteredProducts.filter((product: Product) => !selectedIds.includes(getSelectionKey(product)))
      : filteredProducts;
  }, [disableAlreadySelected, filteredProducts, selectedIds, getSelectionKey]);

  const allFilteredSelected = useMemo(() => {
    return (
      !localSingleSelect &&
      selectableProducts.length > 0 &&
      selectableProducts.every((product: Product) => tempSelectedIds.includes(getSelectionKey(product)))
    );
  }, [localSingleSelect, selectableProducts, tempSelectedIds, getSelectionKey]);

  const displayedProducts = useMemo(() => {
    return filteredProducts.slice(0, localVisibleCount);
  }, [filteredProducts, localVisibleCount]);

  const handleToggleSelectAll = async () => {
    if (localSingleSelect || selectableProducts.length === 0) {
      return;
    }

    if (allFilteredSelected) {
      setTempSelectedIds([]);
      setSelectedProducts([]);
      return;
    }

    if (usesPrefetchedData || loadAllOnOpen) {
      setTempSelectedIds(selectableProducts.map((product: Product) => getSelectionKey(product)));
      setSelectedProducts(selectableProducts);
      return;
    }

    setIsSelectingAll(true);
    try {
      const queryParams = new URLSearchParams({
        page: "1",
        all: "true",
        search: debouncedSearch,
        ...(query || {}),
        ...(effectiveLibraryId && effectiveLibraryId !== "all" ? { libraryId: effectiveLibraryId } : {}),
        category: selectedCategoryName,
        ...(fetchPath === "/api/products" && minimalView ? { view: "picker" } : {}),
      });
      const res = await fetch(`${fetchPath}?${queryParams.toString()}`);
      if (!res.ok) throw new Error("Failed to fetch all products");

      const data = await res.json();
      const allProducts = filterVisibleProducts(Array.isArray(data.items) ? data.items : [], selectedCategoryName);
      setProducts(allProducts);
      setHasMore(false);
      setTempSelectedIds(allProducts.map((product: Product) => getSelectionKey(product)));
      setSelectedProducts(allProducts);
    } catch (error) {
      console.error("Failed to select all products:", error);
      showToast("全选失败，请稍后重试", "error");
    } finally {
      setIsSelectingAll(false);
    }
  };

  const toggleProduct = useCallback((product: Product) => {
    const id = getSelectionKey(product);
    if (disableAlreadySelected && selectedIds.includes(id)) {
      return;
    }
    if (localSingleSelect) {
        setTempSelectedIds([id]);
        setSelectedProducts([product]);
    } else {
        setTempSelectedIds(prev => {
            const isSelected = prev.includes(id);
            if (isSelected) return prev.filter(i => i !== id);
            return [...prev, id];
        });
        
        setSelectedProducts(prev => {
            const isSelected = prev.some(p => getSelectionKey(p) === id);
            if (isSelected) return prev.filter(p => getSelectionKey(p) !== id);
            return [...prev, product];
        });
    }
  }, [disableAlreadySelected, getSelectionKey, selectedIds, localSingleSelect]);

  const handleClearTempSelection = () => {
    setTempSelectedIds([]);
    setSelectedProducts([]);
  };

  const confirmedSelection = useMemo(() => {
    const selectedKeys = new Set(tempSelectedIds);
    return selectedProducts.filter((product) => selectedKeys.has(getSelectionKey(product)));
  }, [getSelectionKey, selectedProducts, tempSelectedIds]);
  const canConfirm = !isSubmitting && confirmedSelection.length > 0
    && confirmedSelection.length === tempSelectedIds.length;

  const handleConfirm = () => {
    if (!canConfirm) return;
    const productsWithQty = confirmedSelection.map(p => {
      const key = getSelectionKey(p);
      const qty = productQuantities[key] || defaultProductQuantity;
      return {
        ...p,
        matchQuantity: qty,
      };
    });
    onSelect(productsWithQty, targetPlatform);
    if (closeOnSelect) onClose();
  };

  const recommendation = useMemo(() => {
    if (!isOpen || !getRecommendation || !localSingleSelect || isLoading) return null;
    if (!usesPrefetchedData && lastLoadedSignatureRef.current !== querySignature) return null;
    return getRecommendation(products);
  }, [getRecommendation, isLoading, isOpen, localSingleSelect, products, querySignature, usesPrefetchedData]);

  if (!mounted || !isOpen) return null;

  const hasResultCount = hasLoadedResults || (usesPrefetchedData && !externalLoading);
  const showLoadMoreRow =
    isNextPageLoading ||
    (hasMoreLocal && !isLoading && !isSearching) ||
    (hasMore && !isLoading && !isSearching);

  const renderLibraryTabs = (className?: string) => (
    <div
      className={cn(
        "inline-flex max-w-full items-center gap-0.5 overflow-x-auto no-scrollbar rounded-full border border-black/8 bg-black/[0.03] p-0.5 dark:border-white/10 dark:bg-white/[0.04]",
        className
      )}
    >
      {libraries.map((lib) => {
        const active = activeLibraryId === lib.id;
        return (
          <button
            key={lib.id}
            type="button"
            onClick={() => setActiveLibraryId(lib.id)}
            className={cn(
              "h-7.5 cursor-pointer whitespace-nowrap rounded-full px-3.5 text-xs font-bold transition-colors shrink-0",
              active
                ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {lib.name}
          </button>
        );
      })}
    </div>
  );

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-110000 bg-black/55 animate-modal-overlay"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="fixed left-1/2 top-1/2 z-110001 flex h-[min(92dvh,820px)] sm:h-[min(88dvh,820px)] w-[calc(100%-16px)] sm:w-[calc(100%-32px)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content"
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-3.5 sm:px-6 sm:py-4 shrink-0 dark:border-white/[0.07]">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
              <TitleIcon size={17} aria-hidden="true" />
            </span>
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                {title}
              </h2>
              {hasResultCount ? (
                <span className="shrink-0 rounded-full bg-black/[0.045] px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.07]">
                  {filteredProducts.length}
                  {hasMore ? "+" : ""}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {shouldShowLibraryTabs ? renderLibraryTabs("hidden md:inline-flex") : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭弹窗"
              className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* 内容区 */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3.5 sm:p-5">
          {headerBanner}

          {recommendation ? (
            <div className="flex shrink-0 items-center gap-2.5 rounded-xl border border-sky-500/20 bg-sky-500/[0.06] p-2.5">
              <ProductSelectionThumbnail image={recommendation.product.image} name={recommendation.product.name} />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 break-words text-sm font-semibold" title={recommendation.product.name}>
                  {recommendation.product.name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {recommendation.reason}{recommendation.product.sku ? ` · ${recommendation.product.sku}` : ""}
                </p>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  const product = { ...recommendation.product, matchQuantity: defaultProductQuantity };
                  onSelect([product], targetPlatform);
                  if (closeOnSelect) onClose();
                }}
                className="shrink-0 cursor-pointer rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting ? "保存中…" : "采纳推荐"}
              </button>
            </div>
          ) : getRecommendation && localSingleSelect ? (
            <div role="status" className="shrink-0 rounded-xl border border-foreground/10 px-3 py-2.5 text-xs text-muted-foreground">
              {!isInitialized || isLoading
                ? "正在查找推荐商品…"
                : hasResultCount
                  ? "暂无明确推荐，可搜索商品名称或编号手动匹配。"
                  : "推荐商品加载失败，请重新打开匹配弹窗。"}
            </div>
          ) : null}

          {shouldShowLibraryTabs ? (
            <div className="shrink-0 md:hidden">{renderLibraryTabs("w-fit")}</div>
          ) : null}

          {/* 搜索与筛选工具栏 */}
          <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap sm:gap-2.5 shrink-0">
            <div className="group relative w-full min-w-0 sm:w-auto sm:flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-foreground"
                size={15}
              />
              <input
                type="text"
                placeholder="搜索商品名称或编号..."
                aria-label="搜索商品名称或编号"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-10 w-full min-w-0 rounded-full border border-black/10 bg-black/[0.02] pl-9.5 pr-9 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-foreground/30 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:border-white/25 dark:focus:bg-[#0d121c]"
              />
              {searchQuery && !isLoading && !isSearching ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground/70 transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/10"
                  title="清空搜索"
                  aria-label="清空搜索"
                >
                  <X size={13} />
                </button>
              ) : null}
              {(isLoading || isSearching) && products.length > 0 ? (
                <Loader2 className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
              ) : null}
            </div>

            {shouldShowCategoryFilter ? (
              <div className="min-w-0 flex-1 sm:w-38 sm:flex-none">
                <CustomSelect
                  options={allCategoryOptions}
                  value={selectedCategoryName}
                  onChange={setSelectedCategoryName}
                  placeholder="筛选分类"
                  triggerClassName="h-10 rounded-full border border-black/10 bg-black/[0.02] px-3.5 text-xs font-semibold text-foreground shadow-none outline-none transition-colors hover:border-black/20 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-white/20"
                />
              </div>
            ) : null}

            {showSortSelector ? (
              <div className="min-w-0 flex-1 sm:w-38 sm:flex-none">
                <CustomSelect
                  options={sortOptions}
                  value={sortBy}
                  onChange={handleSortChange}
                  searchable={false}
                  placeholder="排序方式"
                  triggerClassName="h-10 rounded-full border border-black/10 bg-black/[0.02] px-3.5 text-xs font-semibold text-foreground shadow-none outline-none transition-colors hover:border-black/20 dark:border-white/12 dark:bg-white/[0.04] dark:hover:border-white/20"
                />
              </div>
            ) : null}

            {!imageOnly ? (
              <div className="inline-flex h-10 shrink-0 items-center rounded-full border border-black/8 bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/[0.04]">
                <button
                  type="button"
                  onClick={() => handleViewModeChange("list")}
                  title="列表视图"
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-bold transition-colors sm:px-3",
                    !isGridView
                      ? "bg-white text-foreground shadow-xs dark:bg-white/[0.14] dark:text-white"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <List size={14} />
                  <span className="hidden sm:inline">列表</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleViewModeChange("grid")}
                  title="大图网格"
                  className={cn(
                    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-bold transition-colors sm:px-3",
                    isGridView
                      ? "bg-white text-foreground shadow-xs dark:bg-white/[0.14] dark:text-white"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <LayoutGrid size={14} />
                  <span className="hidden sm:inline">大图</span>
                </button>
              </div>
            ) : null}
          </div>

          {allowMultipleToggle ? (
            <div className="flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2 dark:border-white/[0.07] dark:bg-white/[0.03]">
              <div className="flex items-center gap-2 text-left">
                <span className="text-xs font-bold text-foreground">{multipleToggleLabel}</span>
                <span className="hidden text-[11px] text-muted-foreground sm:inline">
                  {multipleToggleDescription}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {!localSingleSelect ? (
                  <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                    多选已开启
                  </span>
                ) : null}
                <label className="relative inline-flex shrink-0 cursor-pointer select-none items-center">
                  <input
                    type="checkbox"
                    aria-label={multipleToggleLabel}
                    checked={!localSingleSelect}
                    onChange={(e) => {
                      const isMultiple = e.target.checked;
                      setLocalSingleSelect(!isMultiple);
                      setShowUnselectedOnly(disableAlreadySelected && isMultiple);
                    }}
                    className="peer sr-only"
                  />
                  <div className="peer relative flex h-6 w-11 items-center rounded-full bg-zinc-200 px-[2px] transition-colors peer-checked:bg-emerald-500 peer-focus:outline-none dark:bg-zinc-700 dark:peer-checked:bg-emerald-600">
                    <div
                      className={cn(
                        "h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200",
                        !localSingleSelect ? "translate-x-5" : "translate-x-0"
                      )}
                    />
                  </div>
                </label>
              </div>
            </div>
          ) : null}

          {/* 商品列表滚动体 */}
          <div className="relative min-h-0 flex-1 overflow-y-auto no-scrollbar sm:min-h-[200px]">
            {showInitialSkeleton && products.length === 0 ? (
              <div
                className={cn(
                  isGridView
                    ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5"
                    : "space-y-2"
                )}
              >
                {[...Array(10)].map((_, i) => (
                  <ProductSkeleton key={i} imageOnly={isGridView} />
                ))}
              </div>
            ) : (
              <div
                className={cn(
                  isGridView
                    ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-5"
                    : "space-y-2"
                )}
              >
                {displayedProducts.map((product: Product) => {
                  const selectionKey = getSelectionKey(product);
                  const isSelected = tempSelectedIds.includes(selectionKey);
                  const isAlreadySelected = disableAlreadySelected && selectedIds.includes(selectionKey);
                  const displaySku = getDisplaySku(product);
                  const categoryName = getProductCategoryName(product);
                  const formattedPrice =
                    showPrice && !minimalView ? formatPrice(product.costPrice) : "";
                  const hasGridMeta = Boolean(
                    (showSku && displaySku) ||
                      (showCategory && categoryName) ||
                      (showStock && typeof product.stock === "number" && product.stock > 0) ||
                      formattedPrice
                  );

                  return (
                    <button
                      key={(product as ExtendedProduct).brushProductId || product.id}
                      type="button"
                      onClick={() => toggleProduct(product)}
                      disabled={isAlreadySelected || isSubmitting}
                      aria-pressed={isSelected || isAlreadySelected}
                      className={cn(
                        isGridView
                          ? "group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white text-left transition-colors dark:bg-[#171d2b]"
                          : "group relative flex min-h-[60px] w-full cursor-pointer items-center gap-3 rounded-2xl border bg-white px-3 py-2 text-left transition-colors dark:bg-[#171d2b]",
                        isSelected
                          ? orderSelectionMode
                            ? "border-sky-500/50 bg-sky-50 dark:border-sky-400/50 dark:bg-sky-950/35"
                            : "border-foreground ring-1 ring-inset ring-foreground/20 bg-black/[0.025] dark:border-white/85 dark:bg-[#1d2538] dark:ring-white/25"
                          : isAlreadySelected
                            ? "cursor-not-allowed border-emerald-500/25 bg-emerald-500/[0.04] opacity-70"
                            : "border-black/[0.07] hover:border-black/22 dark:border-white/[0.08] dark:hover:border-white/22"
                      )}
                    >
                      <ProductSelectionIndicator
                        selected={isSelected}
                        alreadySelected={isAlreadySelected}
                        className={cn(
                          isGridView ? "absolute right-2 top-2 z-10" : "order-last ml-1",
                          !isSelected &&
                            !isAlreadySelected &&
                            isGridView &&
                            "border-white/75 bg-black/45 text-transparent opacity-0 group-hover:opacity-100"
                        )}
                      />

                      <ProductSelectionThumbnail
                        image={product.image}
                        name={product.name}
                        grid={isGridView}
                      />

                      {!imageOnly ? (
                        isGridView ? (
                          <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5">
                            {isAlreadySelected ? (
                              <span className="inline-flex w-fit rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-px text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                {selectedBadgeLabel}
                              </span>
                            ) : null}
                            <span
                              title={product.name}
                              className="line-clamp-2 text-[12px] font-bold leading-[1.38] text-foreground"
                            >
                              {product.name}
                            </span>
                            {hasGridMeta ? (
                              <div className="mt-auto flex flex-wrap items-center gap-1 pt-0.5">
                                {showSku && displaySku ? (
                                  <span className="max-w-full truncate rounded-md bg-black/[0.045] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-foreground/80 dark:bg-white/[0.08] dark:text-zinc-200">
                                    {displaySku}
                                  </span>
                                ) : null}
                                {showCategory && categoryName ? (
                                  <span className="max-w-full truncate rounded-md bg-black/[0.035] px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground dark:bg-white/[0.055]">
                                    {categoryName}
                                  </span>
                                ) : null}
                                {showStock && typeof product.stock === "number" && product.stock > 0 ? (
                                  <span className="shrink-0 rounded-full bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                                    库存 {product.stock}
                                  </span>
                                ) : null}
                                {formattedPrice ? (
                                  <span className="ml-auto shrink-0 font-mono text-[11px] font-bold tabular-nums text-foreground">
                                    {formattedPrice}
                                  </span>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          <>
                            <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span
                                  title={product.name}
                                  className="truncate text-[13px] font-bold leading-snug text-foreground"
                                >
                                  {product.name}
                                </span>
                                {isAlreadySelected ? (
                                  <span className="shrink-0 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-px text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                    {selectedBadgeLabel}
                                  </span>
                                ) : null}
                              </div>
                              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                {showSku && displaySku ? (
                                  <span className="shrink-0 rounded-md bg-black/[0.045] px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-foreground/80 dark:bg-white/[0.08] dark:text-zinc-200">
                                    {displaySku}
                                  </span>
                                ) : null}
                                {product.shopName ? (
                                  <span className="shrink-0 rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-700 dark:border-sky-500/25 dark:bg-sky-500/15 dark:text-sky-300">
                                    {product.shopName}
                                  </span>
                                ) : null}
                                {showCategory && categoryName ? (
                                  <span className="shrink-0 rounded-md bg-black/[0.035] px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground dark:bg-white/[0.055]">
                                    {categoryName}
                                  </span>
                                ) : null}
                                {showStock && typeof product.stock === "number" && product.stock > 0 ? (
                                  <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                                    库存 {product.stock}
                                  </span>
                                ) : null}
                                {!minimalView && product.remark ? (
                                  <span className="flex min-w-0 max-w-[200px] items-center gap-1 truncate rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-400">
                                    <span className="shrink-0 font-bold opacity-75">注:</span>
                                    <span className="truncate">{product.remark}</span>
                                  </span>
                                ) : null}
                              </div>
                            </div>
                            {formattedPrice ? (
                              <span className="shrink-0 font-mono text-[13px] font-bold tabular-nums text-foreground">
                                {formattedPrice}
                              </span>
                            ) : null}
                          </>
                        )
                      ) : (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 via-black/40 to-transparent px-2.5 pb-2.5 pt-10 text-left">
                          {isAlreadySelected ? (
                            <div className="mb-1 inline-flex rounded-full border border-emerald-400/30 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                              {selectedBadgeLabel}
                            </div>
                          ) : null}
                          <div className="line-clamp-2 text-xs font-bold leading-snug text-white">
                            {product.name}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {showSku && displaySku ? (
                              <span className="inline-flex max-w-full items-center rounded-full bg-black/45 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-white/90">
                                {displaySku}
                              </span>
                            ) : null}
                            {showStock && typeof product.stock === "number" && product.stock > 0 ? (
                              <span className="inline-flex max-w-full items-center rounded-full bg-emerald-600/85 px-2 py-0.5 font-mono text-[10px] font-medium tabular-nums text-white">
                                库存 {product.stock}
                              </span>
                            ) : null}
                            {showCategory && categoryName ? (
                              <span className="inline-flex max-w-full items-center rounded-full bg-white/15 px-2 py-0.5 text-[10px] text-white/80">
                                {categoryName}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      )}
                    </button>
                  );
                })}

                {filteredProducts.length === 0 &&
                !showInitialSkeleton &&
                !isLoading &&
                !isSearching &&
                !isNextPageLoading ? (
                  <div className="col-span-full flex w-full flex-col items-center justify-center px-4 py-16 text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-black/[0.07] bg-black/[0.025] text-muted-foreground/50 dark:border-white/[0.08] dark:bg-white/[0.04]">
                      <Package size={24} strokeWidth={1.5} />
                    </div>
                    <div className="mb-1 text-sm font-bold text-foreground">
                      {emptyStateText || "未找到相关候选商品"}
                    </div>
                    <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                      {searchQuery
                        ? "当前搜索条件下未匹配到商品，可尝试缩短关键词或清空搜索。"
                        : effectiveAllowLibrarySwitch
                          ? "当前商品库中暂无可用的商品数据。"
                          : "当前范围内暂无可用的商品数据。"}
                    </p>
                    {searchQuery || selectedCategoryName !== "all" ? (
                      <div className="mt-3 flex items-center gap-3">
                        {searchQuery ? (
                          <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            className="cursor-pointer rounded-full border border-black/10 px-3.5 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-black/[0.04] dark:border-white/12 dark:hover:bg-white/[0.08]"
                          >
                            清空搜索词
                          </button>
                        ) : null}
                        {selectedCategoryName !== "all" ? (
                          <button
                            type="button"
                            onClick={() => setSelectedCategoryName("all")}
                            className="cursor-pointer rounded-full border border-black/10 px-3.5 py-1.5 text-xs font-bold text-foreground transition-colors hover:bg-black/[0.04] dark:border-white/12 dark:hover:bg-white/[0.08]"
                          >
                            显示全部分类
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div
                  ref={observerTarget}
                  className={cn(
                    "col-span-full flex items-center justify-center",
                    showLoadMoreRow ? "h-12" : "h-1"
                  )}
                >
                  {isNextPageLoading || (hasMoreLocal && !isLoading && !isSearching) ? (
                    <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>加载更多...</span>
                    </div>
                  ) : hasMore && !isLoading && !isSearching ? (
                    <div className="h-4 opacity-0" aria-hidden="true" />
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 固定底栏 */}
        <div className="shrink-0 border-t border-black/[0.06] bg-black/[0.015] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 sm:py-3.5 sm:pb-3.5">
          {showPlatformSelector ? (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="shrink-0 text-[11.5px] font-bold text-muted-foreground">
                添加到平台
              </span>
              <div className="inline-flex w-fit max-w-full items-center gap-1 overflow-x-auto no-scrollbar rounded-full border border-black/8 bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/[0.04]">
                {PLATFORM_OPTIONS.map((p) => {
                  const active = targetPlatform === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTargetPlatform(p)}
                      className={cn(
                        "inline-flex h-7.5 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-bold transition-colors",
                        active
                          ? "bg-white text-foreground shadow-xs dark:bg-white/[0.14] dark:text-white"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Image
                        src={getPlatformIcon(p)}
                        alt={p}
                        width={14}
                        height={14}
                        unoptimized
                        className="shrink-0 rounded-[3px] object-contain"
                      />
                      <span>{p}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* 数量与配比控制区 */}
          {showQuantityControls && confirmedSelection.length > 0 ? (
            <div className={cn(
              "mb-3 shrink-0 p-2.5",
              orderSelectionMode ? "rounded-xl bg-foreground/4" : "rounded-2xl border border-amber-500/20 bg-amber-500/[0.07] dark:bg-amber-500/[0.08]",
            )}>
              <div className="mb-2 flex items-center justify-between text-[11px] font-bold text-amber-800 dark:text-amber-300 sm:text-xs">
                <span className="flex items-center gap-1.5">
                  <span className={orderSelectionMode ? "text-foreground" : undefined}>
                    {orderSelectionMode === "accessory" ? "本单配件总数" : orderSelectionMode === "match" ? "匹配数量" : "已选配比数量"}
                  </span>
                  {!orderSelectionMode ? <span className="hidden font-normal text-muted-foreground sm:inline">
                    （调整每件商品匹配数量）
                  </span> : null}
                </span>
                {confirmedSelection.length > 1 ? (
                  <span className="font-mono text-[10.5px] font-bold tabular-nums text-amber-700 dark:text-amber-400">
                    共 {confirmedSelection.length} 种
                  </span>
                ) : null}
              </div>
              <div className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto pr-0.5 sm:max-h-28 sm:gap-2">
                {confirmedSelection.map((product) => {
                  const key = getSelectionKey(product);
                  const currentQty = productQuantities[key] || defaultProductQuantity;
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-1.5 rounded-full border border-black/8 bg-white py-1 pl-1.5 pr-1.5 dark:border-white/10 dark:bg-[#171d2b] sm:gap-2"
                    >
                      {product.image ? (
                        <Image
                          src={product.image}
                          alt={product.name}
                          width={22}
                          height={22}
                          unoptimized
                          className="size-5.5 shrink-0 rounded-full object-cover"
                        />
                      ) : null}
                      <span
                        className="max-w-[88px] truncate text-[11px] font-semibold text-foreground sm:max-w-[140px] sm:text-xs"
                        title={product.name}
                      >
                        {product.name}
                      </span>
                      <div className="inline-flex shrink-0 items-center rounded-full border border-black/8 bg-black/[0.025] px-0.5 dark:border-white/10 dark:bg-white/[0.05]">
                        <button
                          type="button"
                          aria-label="减少数量"
                          onClick={() =>
                            setProductQuantities((prev) => ({
                              ...prev,
                              [key]: Math.max(1, (prev[key] || defaultProductQuantity) - 1),
                            }))
                          }
                          className="inline-flex size-5.5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/10"
                        >
                          <Minus size={10} />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={currentQty}
                          onChange={(e) => {
                            const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                            setProductQuantities((prev) => ({ ...prev, [key]: val }));
                          }}
                          className="w-7 border-none bg-transparent p-0 text-center font-mono text-xs font-bold tabular-nums text-foreground outline-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          aria-label="增加数量"
                          onClick={() =>
                            setProductQuantities((prev) => ({
                              ...prev,
                              [key]: (prev[key] || defaultProductQuantity) + 1,
                            }))
                          }
                          className="inline-flex size-5.5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/10"
                        >
                          <Plus size={10} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 whitespace-nowrap text-xs">
              {!localSingleSelect ? (
                <>
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    aria-pressed={allFilteredSelected}
                    aria-busy={isSelectingAll}
                    disabled={selectableProducts.length === 0 || isSelectingAll}
                    className="group inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-1.5 font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isSelectingAll ? <Loader2 size={16} className="shrink-0 animate-spin" aria-hidden="true" /> : (
                      <ProductSelectionIndicator selected={allFilteredSelected} className="size-4" />
                    )}
                    {isSelectingAll ? "正在全选" : allFilteredSelected ? "取消全选" : "全选"}
                  </button>
                  <span aria-hidden="true" className="h-3.5 w-px shrink-0 bg-border" />
                </>
              ) : null}
              <span className="text-muted-foreground">
                已选 <strong className="font-semibold tabular-nums text-foreground">{tempSelectedIds.length}</strong> 项
              </span>
              {!localSingleSelect && tempSelectedIds.length > 0 ? (
                <button
                  type="button"
                  onClick={handleClearTempSelection}
                  className="inline-flex min-h-8 cursor-pointer items-center rounded-md px-1.5 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                  清空
                </button>
              ) : null}
            </div>

            {/* 右侧主次按钮（移动端撑满底行） */}
            <div className="flex w-full items-center justify-end gap-2 sm:w-auto sm:shrink-0">
              {onClear ? (
                <button
                  type="button"
                  onClick={onClear}
                  className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-full border border-rose-500/25 bg-rose-500/10 px-4 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-500/16 dark:text-rose-400 sm:flex-initial sm:px-5"
                >
                  {clearLabel || "无需出库 / 解除绑定"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] sm:flex-initial"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!canConfirm}
                className={cn(
                  "inline-flex h-10 flex-[1.5] items-center justify-center whitespace-nowrap rounded-full px-6 text-xs font-black transition-opacity active:scale-[0.98] sm:flex-initial sm:px-7",
                  canConfirm
                    ? "cursor-pointer bg-foreground text-background shadow-sm hover:opacity-90 dark:bg-white dark:text-black"
                    : "cursor-not-allowed bg-black/[0.06] text-muted-foreground/45 dark:bg-white/[0.08]"
                )}
              >
                {isSubmitting ? "保存中…" : (confirmLabel || "确认添加")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}
