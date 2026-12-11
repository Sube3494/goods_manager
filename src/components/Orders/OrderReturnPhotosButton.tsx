"use client";

import Image from "next/image";
import { Camera, Loader2, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import { OrderActionButton } from "@/components/Orders/OrderActionButton";
import { useMemberOrderQuery } from "./OrderListContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/Toast";
import {
  RETURN_PHOTO_MAX_BATCH_BYTES,
  RETURN_PHOTO_MAX_BATCH_LABEL,
  RETURN_PHOTO_TYPES,
  type OrderReturnPhotos,
} from "@/lib/orderReturnPhotos";

type Preview = { url: string; file: File } | { url: string; originalIndex: number };

function useReturnPhotoAvailability(endpoint: string, orderVersion: string, enabled: boolean) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<{ orderVersion: string; editable: boolean; label?: string } | null>(null);

  useEffect(() => {
    if (!enabled || !anchor.current) return;
    const controller = new AbortController();
    let visible = false;
    let checking = false;

    async function refresh() {
      if (!visible || document.hidden || checking) return;
      checking = true;
      try {
        const response = await fetch(`${endpoint}?availability=1`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = response.ok ? await response.json() : null;
        if (!controller.signal.aborted) {
          setState({ orderVersion, editable: result?.editable === true, label: result?.label });
        }
      } catch {
        if (!controller.signal.aborted) setState({ orderVersion, editable: false });
      } finally {
        checking = false;
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) void refresh();
    });
    observer.observe(anchor.current);
    const interval = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      observer.disconnect();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [enabled, endpoint, orderVersion]);

  return {
    anchor,
    availability: state?.orderVersion === orderVersion ? state : null,
    updateAvailability: (editable: boolean, label?: string) => setState({ orderVersion, editable, label }),
  };
}

export function OrderReturnPhotosButton({ orderId, orderVersion = "", compact = false, readOnly = false, recorded = false }: {
  orderId: string;
  orderVersion?: string;
  compact?: boolean;
  readOnly?: boolean;
  recorded?: boolean;
}) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<OrderReturnPhotos | null>(null);
  const [draft, setDraft] = useState<Preview[][]>([]);
  const [submitted, setSubmitted] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const previews = useRef(new Set<string>());
  const loadRequest = useRef<AbortController | null>(null);
  const endpoint = `/api/orders/${encodeURIComponent(orderId)}/return-photos`;
  const memberOrderQuery = useMemberOrderQuery();
  const { anchor, availability, updateAvailability } = useReturnPhotoAvailability(endpoint, orderVersion, !readOnly);
  const canShowTrigger = readOnly || availability?.editable;

  useEffect(() => {
    const urls = previews.current;
    return () => {
      loadRequest.current?.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  function applyView(next: OrderReturnPhotos | null) {
    previews.current.forEach((url) => URL.revokeObjectURL(url));
    previews.current.clear();
    setView(next);
    setDraft(next?.slots.map((slot) =>
      slot.photos.map((url, originalIndex) => ({ url, originalIndex }))) ?? []);
    if (next) setSubmitted(next.submitted);
    if (next && !readOnly) updateAvailability(next.editable, next.label);
  }

  async function loadPhotos() {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    setError("");
    setLoading(true);
    try {
      const response = await fetch(`${endpoint}${memberOrderQuery}`, { cache: "no-store", signal: controller.signal });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(data.error || "读取实拍要求失败");
      applyView(data as OrderReturnPhotos);
      setNeedsRefresh(false);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError((err as Error).message || "读取实拍要求失败");
      setNeedsRefresh(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function addFiles(index: number, files: FileList | null) {
    const slot = view?.slots[index];
    if (!slot || !files?.length) return;
    const selected = Array.from(files);
    if (draft[index].length + selected.length > slot.maxCount) {
      setError(`${slot.title}最多可添加 ${slot.maxCount} 张`);
      return;
    }
    if (selected.some((file) =>
      !RETURN_PHOTO_TYPES.includes(file.type) || !file.size)) {
      setError("请选择有效的 JPG、PNG 或 WebP 图片");
      return;
    }

    setError("");
    const added = selected.map((file) => {
      const url = URL.createObjectURL(file);
      previews.current.add(url);
      return { file, url };
    });
    setDraft((previous) => previous.map((photos, slotIndex) => slotIndex === index ? [...photos, ...added] : photos));
  }

  function removePreview(index: number, photoIndex: number) {
    const { url } = draft[index][photoIndex];
    if (previews.current.delete(url)) URL.revokeObjectURL(url);
    setError("");
    setDraft((previous) => previous.map((photos, slotIndex) =>
      slotIndex === index ? photos.filter((_, position) => position !== photoIndex) : photos));
  }

  const changedSlots = draft.flatMap((photos, slot) => {
    const original = view?.slots[slot]?.photos;
    return original && (photos.length !== original.length || photos.some((photo) => "file" in photo)) ? [slot] : [];
  });

  async function submitPhotos() {
    if (readOnly || !view || saving || loading || needsRefresh || !changedSlots.length) return;
    const missing = view.slots.find((slot, index) => slot.required && slot.editable && !draft[index].length);
    if (missing) {
      setError(`请添加必传项「${missing.title}」的照片`);
      return;
    }

    const form = new FormData();
    form.set("version", view.version);
    let totalBytes = 0;
    const edits = changedSlots.map((slot) => {
      const keep: number[] = [];
      for (const photo of draft[slot]) {
        if ("file" in photo) {
          form.append(`photo:${slot}`, photo.file);
          totalBytes += photo.file.size;
        } else {
          keep.push(photo.originalIndex);
        }
      }
      return { slot, keep };
    });
    if (totalBytes > RETURN_PHOTO_MAX_BATCH_BYTES) {
      setError(`本次上传图片不能超过 ${RETURN_PHOTO_MAX_BATCH_LABEL}`);
      return;
    }
    form.set("edits", JSON.stringify(edits));

    setError("");
    setSaving(true);
    try {
      const response = await fetch(endpoint, { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) {
        setNeedsRefresh(Boolean(data.refresh));
        setError(data.error || "实拍返图失败");
        return;
      }
      if (!data.view) updateAvailability(false);
      applyView(data.view ?? null);
      setOpen(false);
      showToast("实拍图已提交给麦芽田", "success");
      setSubmitted(true);
    } catch {
      setNeedsRefresh(true);
      setError("暂时无法确认提交结果，请先刷新返图状态");
    } finally {
      setSaving(false);
    }
  }

  const locked = loading || saving || needsRefresh || (!readOnly && !availability?.editable);
  const canSubmit = !readOnly && view?.editable;
  const photoCount = new Set(view ? [...view.slots.flatMap((slot) => slot.photos), ...view.historyPhotos] : []).size;
  const returnStatus = view?.submitted
    ? (photoCount ? `已返图 · ${photoCount} 张` : "麦芽田已记录返图，当前未返回图片")
    : "暂无已提交的实拍图";
  const visibleSlots = view?.slots.flatMap((slot, index) =>
    readOnly && !slot.photos.length ? [] : [{ slot, index }]) ?? [];

  const dialog = (
    <Dialog open={open} onOpenChange={(next) => {
      if (saving) return;
      setOpen(next);
      if (next) {
        applyView(null);
        void loadPhotos();
      } else {
        loadRequest.current?.abort();
        applyView(null);
      }
    }}>
      {canShowTrigger && <DialogTrigger asChild>
        <OrderActionButton
          icon={<Camera aria-hidden="true" size={compact ? 12 : 14} />}
          label={readOnly ? ((submitted ?? recorded) ? "已返图 · 查看实拍" : "查看实拍") : availability?.label || "去实拍"}
          iconOnly={compact}
          mobileIconOnly={!readOnly}
        />
      </DialogTrigger>}
      <DialogContent
        showCloseButton={!saving}
        overlayClassName="z-[90010] bg-black/55"
        className="z-[90011] flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[28px] border border-black/10 bg-white p-0 text-foreground shadow-2xl ring-0 sm:max-h-[85dvh] sm:max-w-xl dark:border-white/12 dark:bg-[#111622]"
        onEscapeKeyDown={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <DialogHeader className="shrink-0 border-b border-black/8 px-4 py-4 pr-11 sm:px-6 sm:pr-12 dark:border-white/10">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-black/8 bg-white/85 dark:border-white/10 dark:bg-white/5">
              <Camera aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <DialogTitle className="text-base">{readOnly ? "查看实拍" : "实拍返图"}</DialogTitle>
              <DialogDescription className="mt-1 text-xs leading-relaxed">
                {readOnly ? "麦芽田已提交的实拍图片" : view?.message || "拍摄本单商品或包装，提交给顾客查看。"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-1 sm:px-6">
          {loading && (
            <p role="status" className="flex items-center gap-2 py-5 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />正在读取返图{readOnly ? "记录" : "要求"}
            </p>
          )}
          {view && !loading && (view.submitted || readOnly || !visibleSlots.length) && (
            <p role="status" className="py-3 text-sm font-medium">{returnStatus}</p>
          )}
          {readOnly && view?.version === "" && <p className="pb-2 text-xs text-muted-foreground">{view.message}</p>}
          {visibleSlots.map(({ slot, index }, position) => {
            const photos = draft[index] ?? [];
            return (
              <Fragment key={index}>
                {slot.groupName && slot.groupName !== slot.title && slot.groupName !== visibleSlots[position - 1]?.slot.groupName && (
                  <h3 className="pt-3 text-xs font-medium text-muted-foreground">{slot.groupName}</h3>
                )}
                <section className="border-b border-border/60 py-3 last:border-b-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h4 className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
                        <span>{slot.title}</span>
                        {!readOnly && <span className="text-xs font-normal tabular-nums text-muted-foreground">{photos.length}/{slot.maxCount}</span>}
                        {!readOnly && slot.required && (
                          <span className="rounded bg-rose-500/10 px-1 text-xs text-rose-700 dark:text-rose-300">必传</span>
                        )}
                      </h4>
                      {!readOnly && slot.description && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{slot.description}</p>}
                    </div>
                    {!readOnly && slot.editable && photos.length < slot.maxCount && (
                      <label className="relative inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 text-xs font-medium hover:bg-muted focus-within:ring-2 focus-within:ring-ring has-disabled:cursor-not-allowed has-disabled:opacity-50 sm:min-h-9 sm:px-3">
                        <Camera className="size-4" aria-hidden="true" />
                        选图
                        <input
                          type="file"
                          accept={RETURN_PHOTO_TYPES.join(",")}
                          aria-label={`选择${slot.title}图片`}
                          multiple={slot.maxCount > 1}
                          disabled={locked}
                          className="absolute inset-0 cursor-pointer opacity-0"
                          onChange={(event) => {
                            addFiles(index, event.currentTarget.files);
                            event.currentTarget.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                  {photos.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {photos.map((photo, photoIndex) => (
                        <div key={`${photo.url}:${photoIndex}`} className="relative size-16 sm:size-20">
                          <a href={photo.url} target="_blank" rel="noreferrer" aria-label={`预览${slot.title}第 ${photoIndex + 1} 张照片`} className="absolute inset-0">
                            <Image src={photo.url} alt="" fill sizes="(min-width: 640px) 80px, 64px" unoptimized className="rounded-lg object-cover" />
                          </a>
                          {!readOnly && slot.editable && (
                            <button type="button" disabled={locked} aria-label={`移除${slot.title}第 ${photoIndex + 1} 张照片`}
                              onClick={() => removePreview(index, photoIndex)}
                              className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/70 text-white disabled:opacity-50">
                              <X className="size-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </Fragment>
            );
          })}
          {view?.historyPhotos.length ? (
            <section className="space-y-2 py-3">
              <h3 className="text-xs font-medium text-muted-foreground">已提交图片</h3>
              <div className="flex flex-wrap gap-2">
                {view.historyPhotos.map((url, index) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`预览第 ${index + 1} 张实拍图`} className="relative block size-16 sm:size-20">
                    <Image src={url} alt="" fill sizes="(min-width: 640px) 80px, 64px" unoptimized className="rounded-lg object-cover" />
                  </a>
                ))}
              </div>
            </section>
          ) : null}
        </div>
        <div className="shrink-0 border-t border-black/8 px-4 py-3 sm:px-6 dark:border-white/10">
          {error && <p role="alert" className="mb-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
          <DialogFooter className="m-0 flex-row justify-end border-0 bg-transparent p-0">
            <DialogClose asChild>
              <Button variant="outline" disabled={saving} className={canSubmit || needsRefresh
                ? "hidden h-11 px-5 sm:inline-flex sm:h-9"
                : "h-11 flex-1 px-5 sm:h-9 sm:flex-none"}>
                关闭
              </Button>
            </DialogClose>
            {needsRefresh ? <Button disabled={loading} onClick={() => void loadPhotos()} className="h-11 flex-1 sm:h-9 sm:flex-none">刷新返图状态</Button> : null}
            {canSubmit && !needsRefresh && (
              <Button disabled={locked || !changedSlots.length} onClick={() => void submitPhotos()} className="h-11 min-w-28 flex-1 sm:h-9 sm:flex-none">
                {saving ? <><Loader2 className="size-4 animate-spin" />正在提交</> : "仅返图"}
              </Button>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );

  return (
    <>
      {!readOnly && <span ref={anchor} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 size-px" />}
      {(canShowTrigger || open) && dialog}
    </>
  );
}
