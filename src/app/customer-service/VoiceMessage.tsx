"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Volume2 } from "lucide-react";
import { prepareVoiceBlob } from "@/lib/maiyatianImVoice";

export default function VoiceMessage({ url, id }: { url: string; id: string }) {
  const [source, setSource] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const audio = useRef<HTMLAudioElement>(null);
  const request = useRef<AbortController | null>(null);
  const objectUrl = useRef("");

  useEffect(() => {
    const stopOther = (event: Event) => { if ((event as CustomEvent<string>).detail !== id) audio.current?.pause(); };
    window.addEventListener("customer-service-voice-play", stopOther);
    return () => {
      window.removeEventListener("customer-service-voice-play", stopOther);
      request.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    };
  }, [id]);

  useEffect(() => { const element = audio.current; return () => element?.pause(); }, [source]);

  const load = async () => {
    if (loading) return;
    const controller = new AbortController(); request.current = controller;
    setLoading(true); setError("");
    try {
      const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || "语音加载失败，请重试");
      }
      const blob = await prepareVoiceBlob(await response.blob());
      if (controller.signal.aborted) return;
      const next = URL.createObjectURL(blob); objectUrl.current = next; setSource(next);
    } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "语音加载失败，请重试"); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  };

  return <div className="w-56 max-w-full" aria-label="语音消息">
    {source ? <audio ref={audio} controls preload="metadata" src={source} aria-label="播放语音" className="h-9 w-full rounded-lg" onPlay={() => window.dispatchEvent(new CustomEvent("customer-service-voice-play", { detail: id }))} onError={() => {
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = ""; setSource(""); setError("浏览器无法播放此语音，请重试或在麦芽田查看");
    }} />
      : <button type="button" onClick={() => void load()} disabled={loading} className="group flex w-full items-center gap-2.5 rounded-xl py-0.5 text-left text-sm transition hover:opacity-85 disabled:opacity-50">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-foreground/80 transition group-hover:bg-blue-500/15 group-hover:text-blue-600 dark:group-hover:text-blue-400">
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <Volume2 className="size-3.5" />}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-medium">{loading ? "正在加载语音…" : error ? "重新加载语音" : "语音 · 点击加载"}</span>
        <span className="flex shrink-0 items-center gap-[2px] opacity-40" aria-hidden="true">
          <span className="h-1.5 w-[2px] rounded-full bg-current" />
          <span className="h-3 w-[2px] rounded-full bg-current" />
          <span className="h-2 w-[2px] rounded-full bg-current" />
          <span className="h-3.5 w-[2px] rounded-full bg-current" />
          <span className="h-1.5 w-[2px] rounded-full bg-current" />
        </span>
      </button>}
    {error && <p role="status" className="mt-1.5 text-[11px] leading-4 text-muted-foreground">{error}</p>}
  </div>;
}
