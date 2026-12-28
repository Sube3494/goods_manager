"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Dialog } from "radix-ui";
import { ArrowLeft, ChevronRight, FolderOpen, ImageOff, Images, LayoutGrid, List, Loader2, Search, Send, Store, X } from "lucide-react";
import { ProductSelectionIndicator } from "@/components/Goods/ProductSelectionVisuals";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { customerServiceApi } from "./clientApi";
import { MAX_CHAT_IMAGES } from "./imageEditing";

type Product = { id: string; name: string; sku: string; gallery: { id: string }[] };
type GalleryPage = {
  products: Product[];
  libraries: { id: string; name: string }[];
  categories: { name: string }[];
  page: number;
  total: number;
  hasMore: boolean;
  defaultLibraryId?: string;
  matchedShopName?: string;
};

const ALL_VALUE = "__all__";
const VIEW_STORAGE_KEY = "cs-gallery-view-mode";
const navButton = "inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-black/10 bg-white px-2.5 text-xs font-medium text-foreground/85 transition hover:bg-black/[0.04] hover:text-foreground disabled:opacity-40 dark:border-white/[0.1] dark:bg-white/[0.05] dark:hover:bg-white/[0.1]";

function GalleryThumb({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-1 bg-black/[0.03] text-muted-foreground/60 dark:bg-white/[0.04]", className || "aspect-square w-full")}>
        <ImageOff className="size-4" />
        {!className && <span className="text-[10px]">图片暂不可用</span>}
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={cn("bg-black/[0.03] object-cover text-[0px] transition duration-300 dark:bg-white/[0.04]", className || "aspect-square w-full group-hover:scale-[1.03]")} />;
}

export default function GalleryImagePicker({ accountId, recipient, shopName = "", available, onClose, onSelect }: {
  accountId: string; recipient: string; shopName?: string; available: number; onClose: () => void; onSelect: (files: File[]) => Promise<void>;
}) {
  const [keyword, setKeyword] = useState("");
  const [search, setSearch] = useState("");
  const [library, setLibrary] = useState("");
  const [category, setCategory] = useState("");
  const [libraries, setLibraries] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<{ name: string }[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [product, setProduct] = useState<Product | null>(null);
  const [selected, setSelected] = useState<{ id: string; name: string }[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const originalFiles = useRef(new Map<string, File>());
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [retry, setRetry] = useState(0);
  const [boundLibraryId, setBoundLibraryId] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">(() => {
    try { return localStorage.getItem(VIEW_STORAGE_KEY) === "list" ? "list" : "grid"; } catch { return "grid"; }
  });

  const autoBindApplied = useRef(false);
  const skipNextAutoSync = useRef(false);
  const requestSeq = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  const changeViewMode = (mode: "grid" | "list") => {
    setViewMode(mode);
    try { localStorage.setItem(VIEW_STORAGE_KEY, mode); } catch {}
  };

  useEffect(() => {
    const timer = setTimeout(() => { setSearch(keyword.trim()); }, 300);
    return () => clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    if (skipNextAutoSync.current) {
      skipNextAutoSync.current = false;
      return;
    }
    const controller = new AbortController();
    const seq = ++requestSeq.current;
    const isInitialAutoBind = !autoBindApplied.current && !library && !!shopName;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({
      accountId,
      query: search,
      libraryId: library,
      category,
      page: "1",
      ...(shopName ? { shopName } : {}),
      ...(isInitialAutoBind ? { autoBind: "1" } : {}),
    });
    void customerServiceApi<GalleryPage>(`gallery?${params}`, { signal: controller.signal })
      .then(data => {
        if (seq !== requestSeq.current) return;
        setProducts(data.products);
        setLibraries(data.libraries);
        setCategories(data.categories);
        setTotal(data.total);
        setPage(1);
        setHasMore(data.hasMore);
        if (data.defaultLibraryId) setBoundLibraryId(data.defaultLibraryId);
        if (isInitialAutoBind) {
          autoBindApplied.current = true;
          if (data.defaultLibraryId) {
            skipNextAutoSync.current = true;
            setLibrary(data.defaultLibraryId);
          }
        }
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
      })
      .catch(error => { if (!controller.signal.aborted && seq === requestSeq.current) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted && seq === requestSeq.current) setLoading(false); });
    return () => controller.abort();
  }, [accountId, search, library, category, shopName, retry]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore || busy) return;
    const seq = requestSeq.current;
    const nextPage = page + 1;
    setLoadingMore(true);
    setError("");
    try {
      const params = new URLSearchParams({
        accountId,
        query: search,
        libraryId: library,
        category,
        page: String(nextPage),
        ...(shopName ? { shopName } : {}),
      });
      const data = await customerServiceApi<GalleryPage>(`gallery?${params}`);
      if (seq !== requestSeq.current) return;
      setProducts(current => {
        const seen = new Set(current.map(item => item.id));
        return [...current, ...data.products.filter(item => !seen.has(item.id))];
      });
      setTotal(data.total);
      setPage(nextPage);
      setHasMore(data.hasMore);
    } catch (error) {
      if (seq === requestSeq.current) setError((error as Error).message);
    } finally {
      if (seq === requestSeq.current) setLoadingMore(false);
    }
  }, [accountId, busy, category, hasMore, library, loading, loadingMore, page, search, shopName]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el || loading || loadingMore || !hasMore) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 120) {
      void loadMore();
    }
  };

  const imageUrl = (id: string, preview = true) => `/api/customer-service/gallery?${new URLSearchParams({ accountId, imageId: id, ...(preview ? { preview: "1" } : {}) })}`;
  const openProduct = (item: Product | null) => {
    setSelected([]); setError(""); originalFiles.current.clear(); setProduct(item);
  };
  const add = async () => {
    if (busy || !product || !selected.length || selected.some(image => !product.gallery.some(item => item.id === image.id))) return;
    setBusy(true); setError("");
    try {
      for (const [index, image] of selected.entries()) {
        setProgress(`正在读取原图 ${index + 1}/${selected.length}`);
        if (originalFiles.current.has(image.id)) continue;
        const response = await fetch(imageUrl(image.id, false), { cache: "no-store", signal: AbortSignal.timeout(30000) });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || "相册图片读取失败");
        const blob = await response.blob();
        const extension = blob.type === "image/png" ? "png" : blob.type === "image/gif" ? "gif" : "jpg";
        originalFiles.current.set(image.id, new File([blob], `${image.name}-${index + 1}.${extension}`, { type: blob.type }));
      }
      for (const [index, image] of selected.entries()) {
        setProgress(`正在发送 ${index + 1}/${selected.length}`);
        await onSelect([originalFiles.current.get(image.id)!]);
        setSelected(current => current.filter(item => item.id !== image.id));
        originalFiles.current.delete(image.id);
      }
      onClose();
    } catch (error) { setError((error as Error).message); }
    finally { setBusy(false); setProgress(""); }
  };
  return <Dialog.Root open onOpenChange={open => { if (!open && !busy) onClose(); }}><Dialog.Portal>
    <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/55" />
    <Dialog.Content className="fixed left-1/2 top-1/2 z-[101] flex h-[min(640px,84dvh)] w-[min(780px,calc(100vw-24px))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white text-foreground shadow-2xl outline-none dark:border-white/12 dark:bg-[#111622]" onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onInteractOutside={event => { if (busy) event.preventDefault(); }}>
      {/* 顶栏 */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Images className="size-4" />
          </span>
          <div className="min-w-0">
            <Dialog.Title className="text-base font-bold tracking-tight text-foreground">从实物相册选图</Dialog.Title>
            <Dialog.Description className="mt-0.5 truncate text-[11px] text-muted-foreground">发给 {recipient} · 每次只选一个商品，点击图片可预览原图</Dialog.Description>
          </div>
        </div>
        <button aria-label="关闭相册选图" disabled={busy} onClick={onClose} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-40 dark:border-white/12 dark:hover:bg-white/10">
          <X className="size-4" />
        </button>
      </div>

      {!product ? <>
        {/* 筛选栏：手机端两行整齐排布，桌面端单行 */}
        <div className="flex shrink-0 flex-col gap-2 border-b border-black/[0.06] bg-black/[0.015] px-4 py-2.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:flex-row sm:items-center sm:px-6 sm:py-3">
          <label className="flex h-9 w-full items-center gap-2 rounded-xl border border-black/[0.08] bg-white px-3 transition focus-within:border-sky-500/50 focus-within:ring-2 focus-within:ring-sky-500/15 dark:border-white/[0.1] dark:bg-white/[0.04] sm:min-w-[180px] sm:flex-1">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input aria-label="搜索相册商品" placeholder="商品名称、SKU 或拼音" value={keyword} onChange={event => setKeyword(event.target.value)} className="w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground/65" />
          </label>
          <div className="flex items-center gap-2">
            <Select value={library || ALL_VALUE} onValueChange={value => { autoBindApplied.current = true; setLibrary(value === ALL_VALUE ? "" : value); }}>
              <SelectTrigger aria-label="相册商品库" className="h-9! min-w-0 flex-1 rounded-xl border-black/[0.08] bg-white px-2.5 text-xs shadow-none transition hover:border-black/20 dark:border-white/[0.1] dark:bg-white/[0.04]! dark:hover:border-white/20 sm:w-[148px] sm:flex-none">
                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                  <Store className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate"><SelectValue placeholder="全部商品库" /></span>
                </span>
              </SelectTrigger>
            <SelectContent position="popper" align="start" sideOffset={4} className="z-[120] w-[var(--radix-select-trigger-width)] min-w-0 translate-y-0! rounded-xl border border-black/10 bg-white p-0! shadow-xl ring-0! [&_[data-position=popper]]:h-auto! [&_[data-position=popper]]:w-full! [&_[data-position=popper]]:min-w-0! [&_[data-position=popper]]:p-1.5! dark:border-white/12 dark:bg-[#111622]">
              <SelectItem value={ALL_VALUE} className="cursor-pointer rounded-[7px] py-1.5 pl-3 pr-8 text-xs focus:bg-black/[0.04] dark:focus:bg-white/[0.07]">全部商品库</SelectItem>
              {libraries.map(item => <SelectItem key={item.id} value={item.id} className="cursor-pointer rounded-[7px] py-1.5 pl-3 pr-8 text-xs focus:bg-black/[0.04] dark:focus:bg-white/[0.07]">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate">{item.name}</span>
                    {boundLibraryId === item.id && <span className="shrink-0 rounded bg-sky-500/10 px-1 py-px text-[9px] text-sky-600 dark:text-sky-400">本店</span>}
                  </span>
                </SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={category || ALL_VALUE} onValueChange={value => { setCategory(value === ALL_VALUE ? "" : value); }}>
              <SelectTrigger aria-label="相册分类" className="h-9! min-w-0 flex-1 rounded-xl border-black/[0.08] bg-white px-2.5 text-xs shadow-none transition hover:border-black/20 dark:border-white/[0.1] dark:bg-white/[0.04]! dark:hover:border-white/20 sm:w-[136px] sm:flex-none">
                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                  <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate"><SelectValue placeholder="全部分类" /></span>
                </span>
              </SelectTrigger>
              <SelectContent position="popper" align="start" sideOffset={4} className="z-[120] w-[var(--radix-select-trigger-width)] min-w-0 translate-y-0! rounded-xl border border-black/10 bg-white p-0! shadow-xl ring-0! [&_[data-position=popper]]:h-auto! [&_[data-position=popper]]:w-full! [&_[data-position=popper]]:min-w-0! [&_[data-position=popper]]:p-1.5! dark:border-white/12 dark:bg-[#111622]">
                <SelectItem value={ALL_VALUE} className="cursor-pointer rounded-[7px] py-1.5 pl-3 pr-8 text-xs focus:bg-black/[0.04] dark:focus:bg-white/[0.07]">全部分类</SelectItem>
                {categories.map(item => <SelectItem key={item.name} value={item.name} className="cursor-pointer rounded-[7px] py-1.5 pl-3 pr-8 text-xs focus:bg-black/[0.04] dark:focus:bg-white/[0.07]"><span className="truncate">{item.name}</span></SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex h-9 shrink-0 items-center rounded-xl border border-black/[0.08] bg-white p-0.5 dark:border-white/[0.1] dark:bg-white/[0.04]" role="group" aria-label="切换视图">
              <button type="button" aria-label="网格视图" aria-pressed={viewMode === "grid"} onClick={() => changeViewMode("grid")} className={cn("flex size-7 items-center justify-center rounded-lg transition", viewMode === "grid" ? "bg-black/[0.07] text-foreground dark:bg-white/[0.12]" : "text-muted-foreground hover:text-foreground")}><LayoutGrid className="size-3.5" /></button>
              <button type="button" aria-label="列表视图" aria-pressed={viewMode === "list"} onClick={() => changeViewMode("list")} className={cn("flex size-7 items-center justify-center rounded-lg transition", viewMode === "list" ? "bg-black/[0.07] text-foreground dark:bg-white/[0.12]" : "text-muted-foreground hover:text-foreground")}><List className="size-3.5" /></button>
            </div>
          </div>
        </div>

        {/* 商品列表（无限滚动） */}
        <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4">
          {loading ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
              <span>正在读取相册…</span>
            </div>
          ) : products.length > 0 ? (
            <>
              {viewMode === "grid" ? (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5">
                  {products.map(item => (
                    <button key={item.id} disabled={busy} onClick={() => openProduct(item)} className="group flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white text-left transition hover:border-sky-500/50 hover:shadow-sm disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-sky-400/50 dark:hover:bg-white/[0.05]">
                      <div className="relative overflow-hidden">
                        <GalleryThumb src={imageUrl(item.gallery[0].id)} alt={item.name} />
                        <span className="font-number absolute bottom-1.5 right-1.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">{item.gallery.length} 张</span>
                      </div>
                      <div className="flex-1 px-2.5 py-2">
                        <p className="truncate text-xs font-medium leading-4 text-foreground">{item.name}</p>
                        <p className="font-number mt-1 truncate text-[10.5px] leading-3.5 text-muted-foreground">{item.sku || "未设 SKU"}</p>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {products.map(item => (
                    <button key={item.id} disabled={busy} onClick={() => openProduct(item)} className="group flex w-full items-center gap-3 rounded-2xl border border-black/[0.08] bg-white p-2 text-left transition hover:border-sky-500/50 hover:bg-black/[0.015] disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-sky-400/50 dark:hover:bg-white/[0.05]">
                      <div className="size-12 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] dark:border-white/[0.08]">
                        <GalleryThumb src={imageUrl(item.gallery[0].id)} alt={item.name} className="size-full" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium leading-5 text-foreground sm:text-[13px]">{item.name}</p>
                        <p className="font-number mt-0.5 truncate text-[11px] text-muted-foreground">{item.sku || "未设 SKU"}</p>
                      </div>
                      <span className="font-number shrink-0 rounded-lg bg-black/[0.04] px-2 py-1 text-[10.5px] font-medium text-muted-foreground dark:bg-white/[0.07]">{item.gallery.length} 张</span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 transition group-hover:translate-x-0.5 group-hover:text-foreground" />
                    </button>
                  ))}
                </div>
              )}
              <div className="flex items-center justify-center py-3.5 text-[11px] text-muted-foreground">
                {loadingMore ? (
                  <span className="inline-flex items-center gap-1.5"><Loader2 className="size-3.5 animate-spin" />正在加载更多…</span>
                ) : hasMore ? (
                  <button type="button" onClick={() => void loadMore()} className="rounded-lg px-2.5 py-1 transition hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]">继续滚动或点击加载更多</button>
                ) : (
                  <span className="font-number">已显示全部 {total} 个商品</span>
                )}
              </div>
            </>
          ) : !error && (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
              <ImageOff className="size-7 opacity-35" />
              <p className="text-xs">没有找到可用的实物图片，试试其他关键词或分类。</p>
            </div>
          )}
        </div>
      </> : <>
        {/* 实拍图子视图头部 */}
        <div className="flex shrink-0 items-center gap-2.5 border-b border-black/[0.06] bg-black/[0.015] px-4 py-3 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button className={navButton} disabled={busy} onClick={() => openProduct(null)}><ArrowLeft className="size-3.5" />返回商品</button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">{product.name}</p>
            {product.sku && <p className="font-number truncate text-[10.5px] text-muted-foreground">{product.sku}</p>}
          </div>
          <span className="font-number shrink-0 rounded-md bg-black/[0.05] px-2 py-0.5 text-[10.5px] text-muted-foreground dark:bg-white/[0.07]">共 {product.gallery.length} 张</span>
        </div>

        {/* 实拍图网格 */}
        <div className="grid min-h-0 flex-1 grid-cols-2 content-start gap-2.5 overflow-y-auto px-4 py-3.5 sm:grid-cols-4 sm:gap-3 sm:px-6 sm:py-4 lg:grid-cols-5">
          {product.gallery.map((image, index) => {
            const order = selected.findIndex(item => item.id === image.id);
            return <div key={image.id} className={cn("group relative self-start overflow-hidden rounded-2xl border-2 transition", order >= 0 ? "border-sky-500 ring-2 ring-sky-500/20" : "border-black/[0.06] hover:border-sky-500/40 dark:border-white/[0.08]")}>
              <button type="button" aria-label={`预览实拍图 ${index + 1}`} onClick={() => setPreviewImage(image.id)} className="block w-full"><GalleryThumb src={imageUrl(image.id)} alt={`实拍图 ${index + 1}`} /></button>
              <button type="button" disabled={busy} aria-label={`选择实拍图 ${index + 1}`} aria-pressed={order >= 0} onClick={() => {
              if (order >= 0) setSelected(current => current.filter(item => item.id !== image.id));
              else if (selected.length >= available) setError(`本次还可添加 ${available} 张图片，每次最多 ${MAX_CHAT_IMAGES} 张`);
              else { setSelected(current => [...current, { id: image.id, name: product.name }]); setError(""); }
            }} className="absolute right-1 top-1 flex size-8 items-center justify-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">
                <ProductSelectionIndicator selected={order >= 0} />
              </button>
            </div>;
          })}
        </div>
      </>}

      {error && <p role="alert" className="mx-4 mb-2 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400 sm:mx-6">{error}{!busy && <button className="ml-2 font-medium underline underline-offset-2" onClick={() => setRetry(value => value + 1)}>重试</button>}</p>}

      {/* 底栏 */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.06] bg-white px-4 py-3 dark:border-white/[0.07] dark:bg-[#111622] sm:px-6">
        <span className="font-number text-xs text-muted-foreground">已选 <strong className="font-semibold text-foreground">{selected.length}</strong> 张 · 可添加 {available} 张</span>
        <button className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-foreground px-4 text-xs font-semibold text-background shadow-xs transition hover:opacity-90 disabled:bg-black/[0.06] disabled:text-muted-foreground disabled:shadow-none dark:disabled:bg-white/[0.08]" disabled={busy || !product || !selected.length} onClick={() => void add()}>
          {busy && <Loader2 className="size-3.5 animate-spin" />}
          {!busy && <Send className="size-3.5" />}{progress || "发送图片"}
        </button>
      </div>
      <Dialog.Root open={previewImage !== null} onOpenChange={open => { if (!open) setPreviewImage(null); }}><Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[130] bg-black/90" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[131] w-[calc(100vw-32px)] max-w-5xl -translate-x-1/2 -translate-y-1/2 outline-none">
          <Dialog.Title className="sr-only">相册原图预览</Dialog.Title><Dialog.Description className="sr-only">可以使用系统截图工具截取图片，关闭预览后粘贴到聊天输入框。</Dialog.Description>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {previewImage && <img key={previewImage} src={imageUrl(previewImage, false)} alt="相册图片原图" className="mx-auto max-h-[80dvh] max-w-full rounded-xl object-contain" />}
          <Dialog.Close aria-label="关闭相册图片预览" className="absolute -top-11 right-0 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><X className="size-5" /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal></Dialog.Root>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}
