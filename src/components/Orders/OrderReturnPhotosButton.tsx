"use client";

import Image from "next/image";
import { Camera, Loader2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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

export function OrderReturnPhotosButton({ orderId, compact = false, readOnly = false, recorded = false }: {
  orderId: string;
  compact?: boolean;
  readOnly?: boolean;
  recorded?: boolean;
}) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<OrderReturnPhotos | null>(null);
  const [draft, setDraft] = useState<Preview[][]>([]);
  const [label, setLabel] = useState("去实拍");
  const [submitted, setSubmitted] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const previews = useRef(new Set<string>());
  const loadRequest = useRef<AbortController | null>(null);
  const endpoint = `/api/orders/${encodeURIComponent(orderId)}/return-photos`;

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
    if (next?.submitted || next?.editable) setLabel(next.label);
  }

  async function loadPhotos() {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    setError("");
    setLoading(true);
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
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
      setLabel("已返图");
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

  const locked = loading || saving || needsRefresh;
  const submittedPhotos = [...new Set(view ? [...view.slots.flatMap((slot) => slot.photos), ...view.historyPhotos] : [])];
  const returnStatus = view?.submitted
    ? (submittedPhotos.length ? `已返图 · ${submittedPhotos.length} 张` : "麦芽田已记录返图，当前未返回图片")
    : "暂无已提交的实拍图";

  return (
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
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={compact ? "h-7 shrink-0 gap-1 rounded-full px-2 text-[11px]" : "h-7 shrink-0 gap-1.5 rounded-full px-2 text-[11px] sm:h-8 sm:px-2.5 sm:text-[13px]"}
        >
          <Camera aria-hidden="true" size={compact ? 12 : 14} />
          {readOnly ? ((submitted ?? recorded) ? "已返图 · 查看实拍" : "查看实拍") : label}
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={!saving}
        overlayClassName="z-[90010]"
        className="z-[90011] max-h-[90dvh] overflow-y-auto sm:max-w-xl"
        onEscapeKeyDown={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>实拍返图</DialogTitle>
          <DialogDescription>
            {readOnly ? "查看这笔订单已通过麦芽田提交的实拍图片。" : view?.message || "拍摄本单商品或包装，提交给顾客查看。"}
          </DialogDescription>
        </DialogHeader>
        {loading && <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" />正在读取返图{readOnly ? "记录" : "要求"}</p>}
        {view && !loading && <p role="status" className="font-medium">{returnStatus}</p>}
        {readOnly && view?.version === "" && <p className="text-xs text-muted-foreground">{view.message}</p>}
        {!readOnly && view?.slots.map((slot, index) => (
          <section key={index} className="space-y-2 rounded-xl border p-3">
            <h3 className="font-medium">
              {slot.groupName && slot.groupName !== slot.title ? `${slot.groupName} · ` : ""}{slot.title}
              {slot.required && <span className="ml-2 text-xs text-destructive">必传</span>}
              <span className="ml-2 text-xs text-muted-foreground">{draft[index]?.length ?? 0}/{slot.maxCount}</span>
            </h3>
            {slot.description && <p className="text-xs text-muted-foreground">{slot.description}</p>}
            <div className="flex flex-wrap gap-2">
              {draft[index]?.map((photo, photoIndex) => (
                <div key={`${photo.url}:${photoIndex}`} className="relative size-20">
                  <a href={photo.url} target="_blank" rel="noreferrer" aria-label={`预览${slot.title}第 ${photoIndex + 1} 张照片`}>
                    <Image src={photo.url} alt="" fill sizes="80px" unoptimized className="rounded-lg object-cover" />
                  </a>
                  {slot.editable && (
                    <button type="button" disabled={locked} aria-label={`移除${slot.title}第 ${photoIndex + 1} 张照片`}
                      onClick={() => removePreview(index, photoIndex)}
                      className="absolute right-1 top-1 rounded-full bg-black/65 p-1 text-white disabled:opacity-50">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {slot.editable && (draft[index]?.length ?? 0) < slot.maxCount && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" asChild className="relative h-20 w-20 cursor-pointer flex-col justify-center gap-1 border-dashed text-xs">
                    <label>
                      <Camera className="size-4" aria-hidden="true" />
                      选择图片
                      <input type="file" accept={RETURN_PHOTO_TYPES.join(",")} aria-label={`选择${slot.title}图片`}
                        multiple={slot.maxCount > 1} disabled={locked} className="absolute inset-0 cursor-pointer opacity-0 focus-visible:ring-2"
                        onChange={(event) => {
                          addFiles(index, event.currentTarget.files);
                          event.currentTarget.value = "";
                        }} />
                    </label>
                  </Button>
                </div>
              )}
            </div>
          </section>
        ))}
        <div className="flex flex-wrap gap-2">
          {(readOnly ? submittedPhotos : view?.historyPhotos ?? []).map((url, index) => (
            <a key={url} href={url} target="_blank" rel="noreferrer" aria-label={`预览第 ${index + 1} 张实拍图`} className="relative block size-20">
              <Image src={url} alt="" fill sizes="80px" unoptimized className="rounded-lg object-cover" />
            </a>
          ))}
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <DialogClose asChild><Button variant="outline" disabled={saving}>关闭</Button></DialogClose>
          {needsRefresh ? <Button disabled={loading} onClick={() => void loadPhotos()}>刷新返图状态</Button> : null}
          {!readOnly && view?.editable && (
            <Button disabled={locked || !changedSlots.length} onClick={() => void submitPhotos()}>
              {saving ? <><Loader2 className="size-4 animate-spin" />正在提交</> : "仅返图"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
