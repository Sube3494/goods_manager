"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Check, CheckCheck, ImagePlus, Link2, Loader2, MessagesSquare, Package, Pin, RefreshCw, Search, Send, Smile, Store, Wifi, WifiOff, X } from "lucide-react";
import { Dialog, Popover } from "radix-ui";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { imEmojiOptions, splitImEmoji, type ImTextPart } from "@/lib/maiyatianImEmoji";
import { imPreview, imProductCards, imRichCard, mergeImMessages, type ImChannel, type ImConversation, type ImEvent, type ImMessage, type ImPage, type ImRelatedOrder, type ImSettings, type ImUploadedImage } from "@/lib/maiyatianImProtocol";
import { CustomerServiceError, customerServiceApi as api, customerServiceMutation as post } from "./clientApi";
import { CustomerServiceSettings, QuickReplies } from "./CustomerServiceTools";
import VoiceMessage from "./VoiceMessage";
import CustomerServiceReports from "./CustomerServiceReports";
import GalleryImagePicker from "./GalleryImagePicker";
import { MAX_CHAT_IMAGES, prepareChatImage } from "./imageEditing";

type Account = { id: string; name: string; ready: boolean };
type Subscribe = (callback: (event: ImEvent) => void) => () => void;
const avatarTones = [
  "bg-blue-500/12 text-blue-700 ring-blue-500/20 dark:bg-blue-500/20 dark:text-blue-200 dark:ring-blue-400/25",
  "bg-emerald-500/12 text-emerald-700 ring-emerald-500/20 dark:bg-emerald-500/20 dark:text-emerald-200 dark:ring-emerald-400/25",
  "bg-amber-500/12 text-amber-700 ring-amber-500/20 dark:bg-amber-500/20 dark:text-amber-200 dark:ring-amber-400/25",
  "bg-rose-500/12 text-rose-700 ring-rose-500/20 dark:bg-rose-500/20 dark:text-rose-200 dark:ring-rose-400/25",
  "bg-violet-500/12 text-violet-700 ring-violet-500/20 dark:bg-violet-500/20 dark:text-violet-200 dark:ring-violet-400/25",
  "bg-cyan-500/12 text-cyan-700 ring-cyan-500/20 dark:bg-cyan-500/20 dark:text-cyan-200 dark:ring-cyan-400/25",
];

function avatarTone(name: string) {
  if (!name || name === "匿名" || name === "未知顾客") {
    return "bg-muted text-muted-foreground ring-border";
  }
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return avatarTones[hash % avatarTones.length];
}

const chatCanvasStyle = {
  backgroundImage: "radial-gradient(color-mix(in oklch, var(--foreground) 7%, transparent) 1px, transparent 1px)",
  backgroundSize: "18px 18px",
};

function timeLabel(time: string) {
  if (!time) return "";
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return time.startsWith(today) ? time.slice(11, 16) : time.slice(5, 16);
}

export default function CustomerService({ canSend, canManage = false, canViewReports = false, canViewOrders = false }: { canSend: boolean; canManage?: boolean; canViewReports?: boolean; canViewOrders?: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountId, setAccountId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api<{ accounts: Account[] }>("accounts", { signal: controller.signal }).then(data => {
      setAccounts(data.accounts);
      setAccountId(current => data.accounts.some(a => a.id === current) ? current : (data.accounts.find(a => a.ready)?.id || data.accounts[0]?.id || ""));
      setError("");
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);

  return <div className="mx-auto w-full max-w-[1600px] space-y-2.5 p-2 sm:space-y-4 sm:p-3 md:space-y-5 md:p-6">
    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3.5">
      <div className="flex items-center gap-2.5 sm:gap-3.5">
        <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white shadow-xs dark:border-white/[0.1] dark:bg-white/[0.05] sm:size-11 sm:rounded-2xl">
          <MessagesSquare className="size-4 text-foreground sm:size-5" />
        </span>
        <div className="min-w-0">
          <h1 className="text-lg font-semibold tracking-tight sm:text-xl md:text-2xl">客服中心</h1>
          <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block md:text-sm">顾客咨询、聊天记录与实时回复</p>
        </div>
      </div>
      {!loading && accounts.length > 0 && <div className="w-full sm:w-60">
        <Select value={accountId} onValueChange={setAccountId}>
          <SelectTrigger aria-label="麦芽田账号" className="h-auto! w-full gap-2.5 rounded-xl border-black/10 bg-white px-3 py-1.5 shadow-xs transition hover:border-black/20 dark:border-white/[0.1] dark:bg-[#111622]! dark:hover:border-white/20 sm:gap-3 sm:rounded-2xl sm:px-3.5 sm:py-2.5">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-black/[0.04] text-muted-foreground dark:bg-white/[0.06] sm:size-8 sm:rounded-xl">
              <Store className="size-3.5 sm:size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
              <span className="text-[10px] font-normal leading-none text-muted-foreground">当前接入账号</span>
              <span className="flex w-full items-center gap-1.5 text-xs font-medium sm:text-sm">
                <SelectValue placeholder="选择麦芽田账号" />
              </span>
            </span>
          </SelectTrigger>
          <SelectContent position="popper" align="start" sideOffset={4} className="z-[100] w-[var(--radix-select-trigger-width)] min-w-0 translate-y-0! rounded-xl border border-black/10 bg-white p-0! shadow-xl ring-0! [&_[data-position=popper]]:h-auto! [&_[data-position=popper]]:w-full! [&_[data-position=popper]]:min-w-0! [&_[data-position=popper]]:p-1.5! dark:border-white/12 dark:bg-[#111622] sm:rounded-2xl">
            {accounts.map(account => <SelectItem key={account.id} value={account.id} className="cursor-pointer rounded-[7px] py-2 pl-3 pr-9 text-xs focus:bg-black/[0.04] dark:focus:bg-white/[0.07] sm:rounded-[10px] sm:py-2.5 sm:text-sm"><span className="flex min-w-0 items-center gap-2.5"><span className={cn("size-1.5 shrink-0 rounded-full", account.ready ? "bg-emerald-500" : "bg-amber-500")} /><span className="truncate font-medium">{account.name}</span>{!account.ready && <span className="shrink-0 rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-600 dark:text-amber-400">待连接</span>}</span></SelectItem>)}
          </SelectContent>
        </Select>
      </div>}
    </div>
    {error && <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/20 bg-destructive/8 px-4 py-3 text-sm text-destructive"><span>{error}</span><button onClick={() => setRetry(n => n + 1)} className="shrink-0 rounded-lg px-2 py-1 text-xs font-medium underline underline-offset-2 hover:bg-destructive/10">重试</button></div>}
    {loading ? <div className="flex h-80 items-center justify-center gap-2.5 rounded-3xl border border-border bg-card text-sm text-muted-foreground shadow-xs"><Loader2 className="size-4 animate-spin" />正在读取账号</div>
      : accountId && accounts.find(a => a.id === accountId)?.ready ? <Workspace key={`${accountId}:${retry}`} accountId={accountId} canSend={canSend} canManage={canManage} canViewReports={canViewReports} canViewOrders={canViewOrders} />
      : <div className="relative flex min-h-[520px] items-center justify-center overflow-hidden rounded-3xl border border-border bg-card px-5 py-12 shadow-xs md:py-16" style={chatCanvasStyle}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-blue-500/[0.045] to-transparent dark:from-blue-400/[0.06]" />
        <div className="relative w-full max-w-2xl text-center">
          <span className="mx-auto flex size-16 items-center justify-center rounded-[22px] border border-border bg-background shadow-sm ring-8 ring-foreground/[0.025]">
            <Link2 className="size-7 text-foreground/80" />
          </span>
          <h2 className="mt-6 text-xl font-semibold tracking-tight md:text-2xl">{accounts.length ? "完成账号连接，开始接待顾客" : "连接麦芽田，开始接待顾客"}</h2>
          <p className="mx-auto mt-3 max-w-md text-balance text-sm leading-6 text-muted-foreground">{accounts.length ? "当前账号的登录信息尚不完整，更新后即可同步会话与消息。" : "接入已有的麦芽田账号，在这里统一查看咨询、接收消息和回复顾客。"}</p>
          <ol className="my-8 grid gap-3.5 text-left sm:grid-cols-3">{[
            ["配置账号", "在订单接入配置中添加麦芽田账号"],
            ["保存登录信息", "填写完整 Cookie，并启用该账号"],
            ["开始接待", "返回此页，重新检测即可同步会话"],
          ].map(([title, description], index) => <li key={title} className="group rounded-2xl border border-border bg-background/90 p-4 shadow-2xs backdrop-blur-xs transition hover:border-foreground/20"><span className="mb-3 flex size-6 items-center justify-center rounded-full border border-border bg-muted/60 font-number text-[11px] font-semibold text-foreground/80">{index + 1}</span><h3 className="text-sm font-semibold">{title}</h3><p className="mt-1.5 text-xs leading-5 text-muted-foreground">{description}</p></li>)}</ol>
          <div className="flex flex-col items-stretch justify-center gap-3 sm:flex-row"><Link href="/orders?integration=open" className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90">前往配置账号<ArrowUpRight className="size-4" /></Link><button onClick={() => setRetry(n => n + 1)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-sm font-medium transition hover:bg-muted/70"><RefreshCw className="size-3.5" />我已配置，重新检测</button></div>
        </div>
      </div>}
  </div>;
}

function Workspace({ accountId, canSend, canManage, canViewReports, canViewOrders }: { accountId: string; canSend: boolean; canManage: boolean; canViewReports: boolean; canViewOrders: boolean }) {
  const [rows, setRows] = useState<ImConversation[]>([]);
  const [active, setActive] = useState<ImConversation | null>(null);
  const [keyword, setKeyword] = useState("");
  const [query, setQuery] = useState("");
  const [flag, setFlag] = useState("");
  const [channelId, setChannelId] = useState("0");
  const [settings, setSettings] = useState<(ImSettings & { channels: ImChannel[]; channelsError?: string }) | null>(null);
  const [settingsError, setSettingsError] = useState("");
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [pinning, setPinning] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [listError, setListError] = useState("");
  const [revision, setRevision] = useState(0);
  const [streamRevision, setStreamRevision] = useState(0);
  const [status, setStatus] = useState<ImEvent & { type: "status" }>({ type: "status", status: "connecting", message: "正在连接麦芽田客服" });
  const listeners = useRef(new Set<(event: ImEvent) => void>());
  const requestVersion = useRef(0);
  const listScope = useRef("");
  const drafts = useRef(new Map<string, string>());
  const subscribe: Subscribe = useCallback(callback => { listeners.current.add(callback); return () => { listeners.current.delete(callback); }; }, []);

  useEffect(() => {
    const controller = new AbortController();
    void api<ImSettings & { channels: ImChannel[]; channelsError?: string }>(`settings?${new URLSearchParams({ accountId })}`, { signal: controller.signal }).then(data => {
      setSettings(data); setSettingsError(data.channelsError || "");
    }).catch(error => { if (!controller.signal.aborted) setSettingsError(error.message); });
    return () => controller.abort();
  }, [accountId, settingsRevision]);

  useEffect(() => { const timer = setTimeout(() => setQuery(keyword.trim()), 300); return () => clearTimeout(timer); }, [keyword]);
  useEffect(() => {
    const controller = new AbortController();
    const version = ++requestVersion.current;
    const scope = JSON.stringify([accountId, query, flag, channelId]);
    const params = new URLSearchParams({ accountId, keyword: query, flag, channelId, type: "im", page: "1" });
    void api<ImPage<ImConversation>>(`conversations?${params}`, { signal: controller.signal }).then(data => {
      if (version !== requestVersion.current) return;
      const replace = listScope.current !== scope;
      listScope.current = scope;
      setRows(current => replace ? data.items : [...new Map([...data.items, ...current.filter(row => !data.items.some(next => next.id === row.id) && (flag !== "unread" || row.unread) && (flag !== "unreply" || row.unreplied))].map(row => [row.id, row])).values()]);
      if (replace) { setPage(1); setHasMore(data.hasMore); }
      setListError("");
      setActive(current => current ? data.items.find(row => row.id === current.id) || current : null);
    }).catch(error => { if (!controller.signal.aborted) setListError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [accountId, query, flag, channelId, revision]);

  useEffect(() => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (refreshTimer) return;
      refreshTimer = setTimeout(() => { setRevision(n => n + 1); refreshTimer = undefined; }, 700);
    };
    const source = new EventSource(`/api/customer-service/events?${new URLSearchParams({ accountId })}`);
    source.onmessage = event => {
      let data: ImEvent;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.type === "status") {
        setStatus(data);
        if (data.status === "error") source.close();
      }
      if (data.type === "message") {
        setRows(current => current.map(row => row.id === data.message.conversationId ? {
          ...row, preview: imPreview(data.message), time: data.message.time,
          unread: !data.message.mine, unreplied: !data.message.mine,
        } : row));
        refresh();
      }
      if (data.type === "refresh") refresh();
      for (const callback of listeners.current) callback(data);
    };
    source.onerror = () => setStatus({ type: "status", status: "reconnecting", message: "实时连接中断，正在重连；可刷新聊天记录" });
    const onFocus = () => {
      if (document.visibilityState === "visible") {
        refresh();
        for (const callback of listeners.current) callback({ type: "refresh" });
      }
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => { source.close(); if (refreshTimer) clearTimeout(refreshTimer); document.removeEventListener("visibilitychange", onFocus); window.removeEventListener("focus", onFocus); };
  }, [accountId, streamRevision]);

  const loadMore = async () => {
    if (loadingMore) return;
    const version = requestVersion.current;
    setLoadingMore(true);
    try {
      const data = await api<ImPage<ImConversation>>(`conversations?${new URLSearchParams({ accountId, keyword: query, flag, channelId, type: "im", page: String(page + 1) })}`);
      if (version !== requestVersion.current) return;
      setRows(current => [...new Map([...current, ...data.items].map(row => [row.id, row])).values()]);
      setPage(data.page); setHasMore(data.hasMore); setListError("");
    } catch (error) { if (version === requestVersion.current) setListError((error as Error).message); }
    finally { setLoadingMore(false); }
  };

  const togglePin = async () => {
    if (!active || pinning) return;
    setPinning(true);
    try { await post("conversations", { accountId, conversation: active.reference, pinned: !active.pinned }, "PATCH"); setRevision(n => n + 1); }
    catch (error) { setListError((error as Error).message); }
    finally { setPinning(false); }
  };

  return <div className="overflow-hidden rounded-2xl border border-black/10 bg-white shadow-sm dark:border-white/[0.1] dark:bg-[#111622] sm:rounded-3xl">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] bg-black/[0.015] px-2.5 py-1.5 text-xs dark:border-white/[0.07] dark:bg-white/[0.025] sm:px-3.5 sm:py-2.5 md:px-4">
      <span role="status" className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium sm:gap-2 sm:px-2.5 sm:py-1 sm:text-xs", status.status === "connected" ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300")}>
        <span className={cn("size-1.5 rounded-full", status.status === "connected" ? "bg-emerald-500" : "animate-pulse bg-amber-500")} />
        {status.status === "connected" ? <Wifi className="size-3 sm:size-3.5" /> : <WifiOff className="size-3 sm:size-3.5" />}
        <span>{status.message}</span>
      </span>
      <div className="flex items-center gap-1.5">{canViewReports && <CustomerServiceReports accountId={accountId} channelId={channelId} />}{canManage && <CustomerServiceSettings accountId={accountId} settings={settings} onSaved={() => { setSettingsRevision(n => n + 1); setStreamRevision(n => n + 1); }} />}<button aria-label="刷新连接" className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-white px-2.5 text-xs font-medium text-foreground/85 transition hover:bg-black/[0.04] hover:text-foreground dark:border-white/[0.1] dark:bg-white/[0.05] dark:hover:bg-white/[0.1] sm:px-3" onClick={() => { setRevision(n => n + 1); setSettingsRevision(n => n + 1); setStreamRevision(n => n + 1); for (const callback of listeners.current) callback({ type: "refresh" }); }}><RefreshCw className="size-3.5" /><span className="hidden sm:inline">刷新连接</span></button></div>
    </div>
    {settingsError && <p role="status" className="border-b border-black/[0.06] bg-amber-500/[0.06] px-4 py-2 text-xs text-amber-700 dark:border-white/[0.07] dark:text-amber-300">{settingsError}<button onClick={() => setSettingsRevision(n => n + 1)} className="ml-2 font-medium underline underline-offset-2">重试</button></p>}
    <div className="flex h-[calc(100dvh-215px)] min-h-[380px] max-h-[1000px] sm:h-[calc(100dvh-235px)] md:min-h-[500px]">
      <aside className={cn("flex w-full shrink-0 flex-col border-r border-black/[0.06] bg-white dark:border-white/[0.07] dark:bg-[#111622] md:w-[292px] lg:w-[308px]", active && "hidden md:flex")}>
        <div className="space-y-1.5 border-b border-black/[0.06] p-2.5 dark:border-white/[0.07]">
          <Select value={channelId} onValueChange={value => { setChannelId(value); setActive(null); }}>
            <SelectTrigger aria-label="筛选店铺" className="h-8 w-full rounded-lg border-black/[0.08] bg-white px-2.5 text-xs shadow-2xs transition hover:border-black/20 dark:border-white/[0.1] dark:bg-white/[0.04]! dark:hover:border-white/20">
              <span className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                <Store className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate text-xs"><SelectValue placeholder="全部店铺" /></span>
              </span>
            </SelectTrigger>
            <SelectContent position="popper" align="start" sideOffset={4} className="z-[100] w-[var(--radix-select-trigger-width)] min-w-[260px] max-w-[min(360px,calc(100vw-24px))] translate-y-0! rounded-xl border border-black/10 bg-white p-0! shadow-xl ring-0! [&_[data-position=popper]]:h-auto! [&_[data-position=popper]]:w-full! [&_[data-position=popper]]:min-w-0! [&_[data-position=popper]]:p-1.5! dark:border-white/12 dark:bg-[#111622]">
              <SelectItem value="0" className="cursor-pointer rounded-[7px] py-1.5 pl-3 pr-8 text-xs focus:bg-black/[0.04] dark:focus:bg-white/[0.07]">全部店铺</SelectItem>
              {settings?.channels.map(channel => <SelectItem key={channel.id} value={channel.id} className="cursor-pointer rounded-[7px] py-1.5 pl-3 pr-8 text-xs focus:bg-black/[0.04] dark:focus:bg-white/[0.07]">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-medium">{channel.name}</span>
                  <span className="shrink-0 rounded bg-black/[0.05] px-1 py-px text-[10px] font-normal text-muted-foreground dark:bg-white/[0.08]">{channel.platformName}</span>
                </span>
              </SelectItem>)}
            </SelectContent>
          </Select>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
            <input aria-label="搜索会话" placeholder="搜索顾客或会话" maxLength={100} value={keyword} onChange={e => setKeyword(e.target.value)} className="h-8 w-full rounded-lg border border-black/[0.08] bg-white pl-8 pr-2.5 text-xs outline-none transition placeholder:text-muted-foreground/65 focus:border-sky-500/50 focus:ring-2 focus:ring-sky-500/15 dark:border-white/[0.1] dark:bg-white/[0.04]" />
          </div>
          <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-black/[0.04] p-0.5 dark:bg-white/[0.05]">
            {[["", "全部"], ["unread", "未读"], ["unreply", "未回复"]].map(([value, label]) => <button key={value} onClick={() => { setFlag(value); }} className={cn("h-6.5 rounded-md px-1.5 text-[11px] transition", flag === value ? "bg-white font-semibold text-foreground shadow-xs dark:bg-white/[0.12]" : "text-muted-foreground hover:text-foreground")}>{label}</button>)}
          </div>
        </div>
        {listError && <div role="alert" className="m-2 rounded-lg border border-rose-500/20 bg-rose-500/10 p-2 text-xs text-rose-600 dark:text-rose-400">{listError}<button onClick={() => setRevision(n => n + 1)} className="ml-2 font-medium underline underline-offset-2">重试</button></div>}
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {loading && <div className="flex justify-center p-8"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>}
          {!loading && !rows.length && !listError && <div className="flex flex-col items-center justify-center px-6 py-12 text-center text-muted-foreground"><MessagesSquare className="mb-2 size-7 opacity-25" /><p className="text-xs font-medium text-foreground/70">暂无符合条件的会话</p><p className="mt-1 text-[11px]">切换筛选条件或等待新咨询</p></div>}
          <div className="space-y-0.5">
            {rows.map(row => {
              const isSelected = active?.id === row.id;
              const showShopTag = channelId === "0" && (settings?.channels.length ?? 0) !== 1 && !!row.shopName;
              return <button key={row.id} onClick={() => setActive(row)} title={row.shopName || undefined} className={cn("group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition", isSelected ? "bg-sky-500/[0.09] ring-1 ring-inset ring-sky-500/25 dark:bg-sky-500/[0.14] dark:ring-sky-400/25" : "hover:bg-black/[0.03] dark:hover:bg-white/[0.04]")}>
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold ring-1 ring-inset", avatarTone(row.name || row.shopName || "客"))}>
                  {row.name.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1">
                      <span className={cn("shrink-0 max-w-[112px] truncate text-[13px] leading-[18px]", row.unread || isSelected ? "font-semibold text-foreground" : "font-medium text-foreground/90")}>{row.name}</span>
                      {row.pinned && <Pin className="size-2.5 shrink-0 fill-current text-sky-500/80" />}
                      {showShopTag && <span className="min-w-0 truncate rounded bg-black/[0.04] px-1 py-px text-[10px] font-normal leading-tight text-muted-foreground dark:bg-white/[0.07]">{row.shopName}</span>}
                    </span>
                    <span className="font-number shrink-0 text-[10px] leading-4 text-muted-foreground/80">{timeLabel(row.time)}</span>
                  </span>
                  <span className="mt-0.5 flex items-center justify-between gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-[11.5px] leading-4", row.unread ? "font-medium text-foreground/75" : "text-muted-foreground")}><ImText content={row.preview || "暂无消息"} compact /></span>
                    {row.unread && <span className="size-1.5 shrink-0 rounded-full bg-orange-500" aria-label="未读" />}
                  </span>
                </span>
              </button>;
            })}
          </div>
          {hasMore && <button onClick={() => void loadMore()} disabled={loadingMore} className="mt-1.5 w-full rounded-lg py-2 text-[11px] font-medium text-sky-600 transition hover:bg-sky-500/5 disabled:opacity-50 dark:text-sky-400">{loadingMore ? "加载中…" : "加载更多会话"}</button>}
        </div>
      </aside>
      <main className={cn("min-w-0 flex-1 bg-black/[0.015] dark:bg-white/[0.01]", !active && "hidden md:block")}>
        {active ? <Chat key={active.id} accountId={accountId} conversation={active} canSend={canSend && active.canReply !== false} canViewOrders={canViewOrders} settings={settings} pinning={pinning} onPin={canSend ? () => void togglePin() : undefined} connected={status.status === "connected"} subscribe={subscribe} drafts={drafts.current} onBack={() => setActive(null)} onRead={id => setRows(current => current.map(row => row.id === id ? { ...row, unread: false } : row))} />
          : <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-muted-foreground" style={chatCanvasStyle}>
            <span className="flex size-16 items-center justify-center rounded-3xl border border-black/[0.08] bg-white shadow-xs dark:border-white/[0.08] dark:bg-white/[0.04]">
              <MessagesSquare className="size-7 opacity-45" />
            </span>
            <div>
              <p className="text-sm font-medium text-foreground/80">选择左侧会话，查看聊天记录</p>
              <p className="mt-1 text-xs text-muted-foreground">顾客下单前的咨询也会显示在这里</p>
            </div>
          </div>}
      </main>
    </div>
  </div>;
}

function safeImageUrl(content: string) {
  try { const url = new URL(content); return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
}

function PlatformEmoji({ part, compact = false }: { part: Extract<ImTextPart, { type: "emoji" }>; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <>{part.text}</>;
  // Platform images preserve the exact expression; the code remains available as alt text and on failure.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={part.url} alt={part.text} title={part.text.slice(1, -1)} referrerPolicy="no-referrer" onError={() => setFailed(true)} className={cn("mx-[0.04em] inline-block object-contain", compact ? "size-[1.15em] align-[-0.18em]" : "size-[1.35em] align-[-0.25em]")} />;
}

function ImText({ content, compact = false }: { content: string; compact?: boolean }) {
  const parts = splitImEmoji(content);
  return <span className={compact ? undefined : "text-sm font-normal leading-6"}>{parts.map((part, index) => part.type === "emoji"
    ? <PlatformEmoji key={`${index}:${part.text}`} part={part} compact={compact} /> : <span key={index}>{part.text}</span>)}</span>;
}

function MessageContent({ message }: { message: ImMessage }) {
  if (message.mediaError) return <p className="text-xs text-muted-foreground">{message.mediaError}</p>;
  if (message.type === 1) return <p className="whitespace-pre-wrap break-words text-sm font-normal leading-6"><ImText content={message.content} /></p>;
  if (message.type === 2) {
    const url = message.mediaUrl?.startsWith("/api/customer-service/media?") ? message.mediaUrl : safeImageUrl(message.content);
    return url ? <ChatImage url={url} /> : <p className="text-sm">[图片地址暂不可用]</p>;
  }
  if (message.type === 6) {
    const url = message.mediaUrl?.startsWith("/api/customer-service/media?") ? message.mediaUrl : safeImageUrl(message.content);
    return url ? <VoiceMessage key={url} id={`${message.conversationId}:${message.id}`} url={url} /> : <p className="text-xs text-muted-foreground">语音地址暂不可用</p>;
  }
  if (message.type === 4) {
    const products = imProductCards(message.content);
    return <div className="w-72 max-w-full space-y-3">{products.map((product, i) => {
      const image = product.image ? safeImageUrl(product.image) : null;
      return <div key={i} className={cn("flex min-w-0 items-start gap-3", i > 0 && "border-t border-border pt-3")}>
        {image ? <ChatImage key={image} url={image} compact /> : <span className="flex size-20 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground" aria-label="暂无商品图片"><Package className="size-6" /></span>}
        <div className="flex min-h-20 min-w-0 flex-1 flex-col"><p title={product.name} className="line-clamp-2 break-words text-sm font-medium leading-5">{product.name}</p>{product.description && <p title={product.description} className="mt-1 line-clamp-1 text-xs leading-4 text-muted-foreground">{product.description}</p>}{product.price !== undefined && <p className="font-number mt-auto pt-1 text-sm font-semibold text-orange-600 dark:text-orange-400">¥{product.price.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}</p>}</div>
      </div>;
    })}{!products.length && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Package className="size-3.5 shrink-0" />[商品卡片]</p>}</div>;
  }
  if ([3, 5, 99].includes(message.type)) {
    const card = imRichCard(message.content);
    return <div className="min-w-44 max-w-sm space-y-2"><p className="text-sm font-semibold leading-snug">{card.title}</p>{card.description && <p className="whitespace-pre-wrap break-words text-xs leading-5 text-muted-foreground">{card.description}</p>}{card.items.map((item, index) => <div key={index} className="rounded-lg border border-border/80 bg-muted/45 px-2.5 py-2"><p className="text-xs font-medium">{item.name}</p>{item.detail && <p className="mt-0.5 text-xs text-muted-foreground">{item.detail}</p>}</div>)}</div>;
  }
  return <p className="text-sm text-muted-foreground">{imPreview(message)}，<a href="https://saas.maiyatian.com/im/" target="_blank" rel="noreferrer" className="underline">在麦芽田查看</a></p>;
}

function ChatImage({ url, compact = false }: { url: string; compact?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className={cn("space-y-2 text-xs text-muted-foreground", compact && "flex size-20 shrink-0 flex-col items-center justify-center rounded-lg bg-muted/50")}><p>{compact ? "图片加载失败" : "图片暂时加载失败"}</p><button onClick={() => setFailed(false)} className="underline">重新加载</button></div>;
  return <Dialog.Root>
    <Dialog.Trigger asChild><button type="button" aria-label={compact ? "预览商品图片" : "预览聊天图片"} className={cn("block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring", compact && "shrink-0")}>
      {/* Upstream customer images have arbitrary vendor hosts; never proxy arbitrary URLs through the server. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={compact ? "商品图片" : "聊天图片"} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={compact ? "block size-20 rounded-lg border border-border object-cover" : "block max-h-64 min-h-20 w-auto min-w-20 max-w-full rounded-xl object-contain md:max-w-72"} />
    </button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[120] bg-black/85 backdrop-blur-sm" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[121] w-[calc(100vw-32px)] max-w-5xl -translate-x-1/2 -translate-y-1/2 outline-none">
      <Dialog.Title className="sr-only">聊天图片预览</Dialog.Title><Dialog.Description className="sr-only">查看图片原图，按 Escape 关闭</Dialog.Description>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="图片原图" referrerPolicy="no-referrer" className="mx-auto max-h-[80dvh] max-w-full rounded-xl object-contain" />
      <Dialog.Close aria-label="关闭图片预览" className="absolute -top-11 right-0 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"><X className="size-5" /></Dialog.Close>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}

function Chat({ accountId, conversation, canSend, canViewOrders, settings, pinning, onPin, connected, subscribe, drafts, onBack, onRead }: {
  accountId: string; conversation: ImConversation; canSend: boolean; connected: boolean;
  canViewOrders: boolean; settings: ImSettings | null; pinning: boolean; onPin?: () => void;
  subscribe: Subscribe; drafts: Map<string, string>; onBack: () => void; onRead: (id: string) => void;
}) {
  const [messages, setMessages] = useState<ImMessage[]>([]);
  const messagesRef = useRef<ImMessage[]>([]);
  messagesRef.current = messages;
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [sendNotice, setSendNotice] = useState("");
  const [draft, setDraft] = useState(() => drafts.get(conversation.id) || "");
  const [sending, setSending] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const sendingRef = useRef(false);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [retryImages, setRetryImages] = useState<File[]>([]);
  const imageRequests = useRef(new WeakMap<File, { file: File; uploaded?: ImUploadedImage; requestId: string }>());
  const mounted = useRef(true);
  const [orderOpen, setOrderOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pinned = useRef(true);
  const readRef = useRef(onRead);
  readRef.current = onRead;
  const referenceRef = useRef(conversation.reference);
  referenceRef.current = conversation.reference;
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  const fetchVersion = useRef(0);
  const historyInitialized = useRef(false);
  const resetHistoryCursor = useRef(true);
  const historyPage = useRef(1);
  const initialReadDone = useRef(false);
  const markRead = useCallback(() => {
    if (document.visibilityState !== "visible") return;
    void post("read", { accountId, conversation: referenceRef.current }).then(() => readRef.current(conversation.id)).catch(() => {});
  }, [accountId, conversation.id]);

  useEffect(() => {
    const controller = new AbortController();
    const version = ++fetchVersion.current;
    const params = new URLSearchParams({ accountId, conversation: referenceRef.current, page: "1" });
    void (async () => {
      let data = await api<ImPage<ImMessage>>(`messages?${params}`, { signal: controller.signal });
      let recovered = data.items;
      const known = new Set(messagesRef.current.map(message => message.id));
      let recoveredPages = 1;
      // Recover a long disconnect until the new history overlaps what is already visible.
      // If the gap is larger than this bounded batch, history pagination remains available.
      while (resetHistoryCursor.current && known.size && data.hasMore && !data.items.some(message => known.has(message.id)) && recoveredPages < 20) {
        params.set("page", String(++recoveredPages));
        data = await api<ImPage<ImMessage>>(`messages?${params}`, { signal: controller.signal });
        recovered = mergeImMessages(recovered, data.items);
      }
      return { ...data, items: recovered, recoveredPages };
    })().then(data => {
      if (version !== fetchVersion.current) return;
      setMessages(current => mergeImMessages(current, data.items));
      // Background reconciliation must not rewind the older-history cursor.
      if (!historyInitialized.current || resetHistoryCursor.current) {
        setPage(data.recoveredPages); historyPage.current = data.recoveredPages; setHasMore(data.hasMore);
        historyInitialized.current = true; resetHistoryCursor.current = false;
      } else if (historyPage.current === 1) setHasMore(data.hasMore);
      setError("");
      if (!initialReadDone.current) { initialReadDone.current = true; markRead(); }
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [accountId, revision, markRead]);

  useEffect(() => subscribe(event => {
    if (event.type === "message" && event.message.conversationId === conversation.id) {
      setMessages(current => mergeImMessages(current, [event.message]));
      if (!event.message.mine) markRead();
    }
    if (event.type === "status" && event.status === "connected") resetHistoryCursor.current = true;
    if (event.type === "refresh") setRevision(n => n + 1);
  }), [subscribe, conversation.id, markRead]);

  useEffect(() => {
    const onFocus = () => { if (document.visibilityState === "visible") markRead(); };
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [markRead]);

  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === "visible" && connected) setRevision(n => n + 1); }, 15000);
    return () => clearInterval(timer);
  }, [connected]);

  useEffect(() => {
    if (pinned.current && bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
  }, [messages]);

  const loadOlder = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    const element = bodyRef.current;
    const previousHeight = element?.scrollHeight || 0;
    pinned.current = false;
    try {
      const data = await api<ImPage<ImMessage>>(`messages?${new URLSearchParams({ accountId, conversation: referenceRef.current, page: String(page + 1) })}`);
      setMessages(current => mergeImMessages(data.items, current)); setPage(data.page); historyPage.current = data.page; setHasMore(data.hasMore); setError("");
      requestAnimationFrame(() => { if (element) element.scrollTop += element.scrollHeight - previousHeight; });
    } catch (error) { setError((error as Error).message); }
    finally { setLoadingMore(false); }
  };

  const send = async () => {
    if (sendingRef.current || !canSend || !connected || !draft.trim()) return;
    const content = draft;
    sendingRef.current = true; setSending(true); setSendNotice("");
    try {
      await post("messages", { accountId, conversation: referenceRef.current, content, requestId: crypto.randomUUID() });
      if (latestDraft.current === content) { setDraft(""); drafts.delete(conversation.id); }
      setSendNotice("麦芽田已接受发送，正在同步聊天记录"); pinned.current = true; setRevision(n => n + 1);
    } catch (error) { setSendNotice((error as Error).message); setRevision(n => n + 1); }
    finally { sendingRef.current = false; setSending(false); }
  };

  const sendImages = async (files: File[], local = false) => {
    if (sendingRef.current || !canSend) throw new Error("当前无法发送图片，请稍后重试");
    if (!connected) throw new Error("客服连接未就绪，请稍后重试");
    if (!files.length || files.length > MAX_CHAT_IMAGES) throw new Error(`每次最多发送 ${MAX_CHAT_IMAGES} 张图片`);
    sendingRef.current = true; setSending(true); setSendNotice("");
    let sent = 0;
    try {
      // Validate the entire local batch before sending its first image.
      for (const file of files) if (!imageRequests.current.has(file)) imageRequests.current.set(file, { file: await prepareChatImage(file), requestId: crypto.randomUUID() });
      for (const file of files) {
        if (!mounted.current) throw new Error("会话已切换，剩余图片未发送");
        setSendNotice(`正在发送图片 ${sent + 1}/${files.length}`);
        const item = imageRequests.current.get(file)!;
        if (!item.uploaded) {
          const form = new FormData(); form.set("file", item.file);
          item.uploaded = await api<ImUploadedImage>(`images?${new URLSearchParams({ accountId, conversation: referenceRef.current })}`, { method: "POST", body: form });
        }
        if (!mounted.current) throw new Error("会话已切换，剩余图片未发送");
        try { await post("messages", { accountId, conversation: referenceRef.current, imageReference: item.uploaded.reference, requestId: item.requestId }); }
        catch (error) {
          if (error instanceof CustomerServiceError && error.status !== 504) item.requestId = crypto.randomUUID();
          if ((error as Error).message.includes("图片授权已失效")) item.uploaded = undefined;
          throw error;
        }
        sent++; imageRequests.current.delete(file);
        pinned.current = true; setRevision(n => n + 1);
      }
      if (local) setRetryImages([]);
      setSendNotice("图片已发送，正在同步聊天记录");
    } catch (error) {
      if (local) setRetryImages(files.slice(sent));
      setSendNotice((error as Error).message); throw error;
    } finally { sendingRef.current = false; setSending(false); }
  };
  const chooseImages = (files: File[]) => { void sendImages(files, true).catch(error => setSendNotice(error.message)); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const insertEmoji = (code: string) => {
    const input = inputRef.current;
    if (!input || sending || !canSend) return;
    const start = Math.min(input.selectionStart, draft.length);
    const end = Math.min(input.selectionEnd, draft.length);
    const next = draft.slice(0, start) + code + draft.slice(end);
    if (next.length > 2000) { setSendNotice("回复最多 2000 字，请缩短内容后再插入"); return; }
    setDraft(next); drafts.set(conversation.id, next);
    const caret = start + code.length;
    setEmojiOpen(false);
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(caret, caret); });
  };

  return <div className="flex h-full flex-col">
    <header className="flex items-center justify-between gap-2 border-b border-black/[0.06] bg-white px-3 py-2.5 dark:border-white/[0.07] dark:bg-[#111622] md:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <button aria-label="返回会话列表" onClick={onBack} className="rounded-xl p-2 text-muted-foreground transition hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10 md:hidden"><ArrowLeft className="size-4" /></button>
        <span className={cn("hidden size-9 shrink-0 items-center justify-center rounded-xl text-xs font-semibold ring-1 ring-inset sm:flex", avatarTone(conversation.name || conversation.shopName || "客"))}>{conversation.name.slice(0, 1)}</span>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">{conversation.name}</h2>
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground"><Store className="size-3 shrink-0 opacity-70" /><span className="truncate">{conversation.shopName || "未命名店铺"}</span></p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {canViewOrders && conversation.canReply !== false && <button aria-label="关联订单" onClick={() => setOrderOpen(current => !current)} className={cn("flex size-8 items-center justify-center rounded-xl border border-transparent text-muted-foreground transition hover:border-black/[0.08] hover:bg-black/[0.04] hover:text-foreground dark:hover:border-white/[0.1] dark:hover:bg-white/[0.08]", orderOpen && "border-black/[0.08] bg-black/[0.04] text-foreground dark:border-white/[0.1] dark:bg-white/[0.08]")}><Package className="size-4" /></button>}
        {onPin && <button aria-label={conversation.pinned ? "取消置顶会话" : "置顶会话"} disabled={pinning} onClick={onPin} className={cn("flex size-8 items-center justify-center rounded-xl border border-transparent text-muted-foreground transition hover:border-black/[0.08] hover:bg-black/[0.04] hover:text-foreground disabled:opacity-40 dark:hover:border-white/[0.1] dark:hover:bg-white/[0.08]", conversation.pinned && "text-sky-600 dark:text-sky-400")}>{pinning ? <Loader2 className="size-4 animate-spin" /> : <Pin className={cn("size-4", conversation.pinned && "fill-current")} />}</button>}
        <button aria-label="刷新聊天记录" onClick={() => setRevision(n => n + 1)} className="flex size-8 items-center justify-center rounded-xl border border-transparent text-muted-foreground transition hover:border-black/[0.08] hover:bg-black/[0.04] hover:text-foreground dark:hover:border-white/[0.1] dark:hover:bg-white/[0.08]"><RefreshCw className="size-4" /></button>
      </div>
    </header>
    {orderOpen && <RelatedOrder accountId={accountId} reference={conversation.reference} />}
    {error && <div role="alert" className="border-b border-rose-500/20 bg-rose-500/10 px-4 py-2 text-xs text-rose-600 dark:text-rose-400">{error}<button onClick={() => setRevision(n => n + 1)} className="ml-2 font-medium underline underline-offset-2">重试</button></div>}
    <div ref={bodyRef} onScroll={() => { const el = bodyRef.current; if (el) pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100; }} style={chatCanvasStyle} className="min-h-0 flex-1 space-y-3.5 overflow-y-auto bg-black/[0.015] p-4 dark:bg-[#0d121d] md:p-6">
      {hasMore && <button onClick={() => void loadOlder()} disabled={loadingMore} className="mx-auto block rounded-full border border-black/[0.08] bg-white px-3.5 py-1 text-xs font-medium text-muted-foreground shadow-2xs transition hover:border-black/20 hover:text-foreground disabled:opacity-50 dark:border-white/[0.1] dark:bg-white/[0.06]">{loadingMore ? "正在加载…" : "查看更早消息"}</button>}
      {loading && <div className="flex justify-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
      {!loading && !messages.length && !error && <p className="py-10 text-center text-sm text-muted-foreground">暂无聊天记录</p>}
      {messages.map(message => {
        const isImage = message.type === 2 && !message.mediaError;
        return <div key={message.id} className={cn("flex", message.mine ? "justify-end" : "justify-start")}>
          <div className={cn("flex min-w-0 max-w-[85%] flex-col md:max-w-[75%]", message.mine ? "items-end" : "items-start")}>
            <p className={cn("font-number mb-1 px-0.5 text-[11px] font-normal leading-4 text-muted-foreground", message.mine && "text-right")}>{message.name} · {timeLabel(message.time)}</p>
            <div data-message-bubble className={cn("w-fit max-w-full overflow-hidden rounded-2xl border text-sm font-normal leading-6 shadow-2xs", isImage ? "p-1" : "px-3 py-2", message.mine ? "rounded-tr-md border-sky-500/20 bg-sky-500/[0.1] text-foreground dark:border-sky-400/25 dark:bg-sky-500/[0.16]" : "rounded-tl-md border-black/[0.08] bg-white text-foreground dark:border-white/[0.08] dark:bg-white/[0.05]")}><MessageContent message={message} /></div>
            {message.mine && <p title={message.read ? "平台已返回此消息的已读状态" : "消息已进入平台记录，尚无已读回执；不代表顾客未读"} className="mt-1 flex items-center justify-end gap-1 px-0.5 text-[10px] text-muted-foreground">{message.read ? <CheckCheck className="size-3 text-emerald-500 dark:text-emerald-400" /> : <Check className="size-3" />}{message.read ? "平台已读" : "已发送"}</p>}
          </div>
        </div>;
      })}
    </div>
    <div onDragOver={event => { if (canSend && !sending && event.dataTransfer.types.includes("Files")) event.preventDefault(); }} onDrop={event => { if (canSend && !sending && event.dataTransfer.files.length) { event.preventDefault(); chooseImages(Array.from(event.dataTransfer.files)); } }} className="shrink-0 border-t border-black/[0.06] bg-white p-2 dark:border-white/[0.07] dark:bg-[#111622] sm:p-3 md:p-4">
      {retryImages.length > 0 && <div className="mb-2 flex items-center gap-2 text-xs"><button disabled={sending} onClick={() => chooseImages(retryImages)} className="rounded-lg border border-border px-2 py-1 disabled:opacity-40">重试失败图片（{retryImages.length}）</button><button disabled={sending} onClick={() => setRetryImages([])} className="text-muted-foreground">取消重试</button></div>}
      {sendNotice && <p role="status" className="mb-2 inline-flex items-center gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300"><span className="size-1.5 rounded-full bg-amber-500" />{sendNotice}</p>}
      <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-black/[0.015] transition focus-within:border-sky-500/50 focus-within:ring-2 focus-within:ring-sky-500/15 dark:border-white/[0.1] dark:bg-white/[0.035]">
        <div className="flex items-center gap-0.5 overflow-x-auto border-b border-black/[0.06] px-1.5 py-1 dark:border-white/[0.07] sm:gap-1 sm:px-2 sm:py-1.5">
          <Popover.Root open={emojiOpen} onOpenChange={setEmojiOpen}>
            <Popover.Trigger asChild><button type="button" aria-label="选择表情" disabled={!canSend || sending} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-black/[0.05] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.08] sm:gap-1.5"><Smile className="size-3.5 shrink-0" />表情</button></Popover.Trigger>
            <Popover.Portal><Popover.Content side="top" align="start" sideOffset={10} collisionPadding={12} onCloseAutoFocus={e => e.preventDefault()} className="z-[100] w-[min(320px,calc(100vw-24px))] rounded-2xl border border-black/10 bg-white p-3 text-foreground shadow-xl outline-none dark:border-white/12 dark:bg-[#111622]">
              <div className="mb-2 flex items-center justify-between border-b border-black/[0.06] pb-2 dark:border-white/[0.07]"><span className="text-xs font-semibold">选择表情</span><Popover.Close aria-label="关闭表情选择" className="rounded-lg p-1 text-muted-foreground transition hover:bg-black/5 dark:hover:bg-white/10"><X className="size-3.5" /></Popover.Close></div>
              <div className="grid max-h-52 grid-cols-8 gap-1 overflow-y-auto" aria-label="麦芽田表情">{imEmojiOptions.map(part => <button key={part.text} type="button" aria-label={`插入${part.text.slice(1, -1)}表情`} title={part.text.slice(1, -1)} onMouseDown={e => e.preventDefault()} onClick={() => insertEmoji(part.text)} className="flex aspect-square min-w-0 items-center justify-center rounded-lg text-lg transition hover:bg-black/[0.05] focus-visible:bg-black/[0.05] focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-white/[0.08] dark:focus-visible:bg-white/[0.08]"><PlatformEmoji part={part} /></button>)}</div>
            </Popover.Content></Popover.Portal>
          </Popover.Root>
          <input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/gif,image/bmp,image/webp,image/avif" className="hidden" aria-label="选择聊天图片" onChange={event => { if (event.target.files?.length) chooseImages(Array.from(event.target.files)); event.target.value = ""; }} />
          <button aria-label="添加图片" disabled={!canSend || sending} onClick={() => fileRef.current?.click()} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-black/[0.05] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.08] sm:gap-1.5"><ImagePlus className="size-3.5 shrink-0" /><span className="sm:hidden">图片</span><span className="hidden sm:inline">上传图片</span></button>
          <button aria-label="实物相册" disabled={!canSend || sending} onClick={() => setGalleryOpen(true)} className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-black/[0.05] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.08] sm:gap-1.5"><Package className="size-3.5 shrink-0" /><span className="sm:hidden">相册</span><span className="hidden sm:inline">实物相册</span></button>
          <QuickReplies settings={settings} disabled={!canSend || sending} onInsert={insertEmoji} />
          <span className="ml-auto hidden pr-1.5 text-[10px] text-muted-foreground/80 xl:block">支持粘贴或拖入图片</span>
        </div>
        {galleryOpen && <GalleryImagePicker accountId={accountId} recipient={conversation.name} shopName={conversation.shopName} available={MAX_CHAT_IMAGES} onClose={() => setGalleryOpen(false)} onSelect={sendImages} />}
        <textarea ref={inputRef} aria-label="回复内容" placeholder={conversation.canReply === false ? "此会话不支持回复" : canSend ? "输入回复内容…" : "当前账号只有查看权限"} disabled={!canSend || sending} maxLength={2000} rows={2} value={draft}
          onChange={e => { setDraft(e.target.value); drafts.set(conversation.id, e.target.value); }}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }}
          onPaste={event => { const files = Array.from(event.clipboardData.files).filter(file => file.type.startsWith("image/")); if (files.length) { event.preventDefault(); chooseImages(files); } }}
          className="block min-h-[52px] w-full resize-none bg-transparent px-3 py-2 text-sm leading-5 outline-none placeholder:text-muted-foreground/65 disabled:opacity-60 sm:min-h-[76px] sm:px-3.5 sm:py-2.5 sm:leading-6" />
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2 pt-0.5 sm:gap-3 sm:px-3 sm:pb-2.5 sm:pt-1">
          <span className="font-number text-[11px] text-muted-foreground/85">
            <span className="hidden sm:inline">{conversation.canReply === false ? "无法回复此会话" : !canSend ? "当前为只读模式" : !connected ? "连接就绪后可发送" : "Enter 发送 · Shift + Enter 换行"} · </span>
            <span className="sm:hidden">{conversation.canReply === false ? "不可回复 · " : !canSend ? "只读 · " : !connected ? "未连接 · " : ""}</span>
            {draft.length}/2000
          </span>
          <button onClick={() => void send()} disabled={!canSend || !connected || sending || !draft.trim()} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-semibold text-background shadow-xs transition hover:opacity-90 active:scale-[0.98] disabled:bg-black/[0.06] disabled:text-muted-foreground disabled:shadow-none dark:disabled:bg-white/[0.08] sm:px-4">{sending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}发送</button>
        </div>
      </div>
    </div>
  </div>;
}

function RelatedOrder({ accountId, reference }: { accountId: string; reference: string }) {
  const [result, setResult] = useState<{ order: ImRelatedOrder | null } | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void api<{ order: ImRelatedOrder | null }>(`related-order?${new URLSearchParams({ accountId, conversation: reference })}`, { signal: controller.signal }).then(data => { setResult(data); setError(""); }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [accountId, reference, retry]);
  return <section aria-label="关联订单详情" className="max-h-52 shrink-0 overflow-y-auto border-b border-black/[0.06] bg-black/[0.02] px-4 py-3 text-xs dark:border-white/[0.07] dark:bg-white/[0.02]">
    {error ? <p role="alert" className="text-rose-600 dark:text-rose-400">{error}<button onClick={() => setRetry(n => n + 1)} className="ml-2 font-medium underline underline-offset-2">重试</button></p> : !result ? <p className="flex items-center gap-1.5 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />正在读取关联订单…</p> : result.order ? <div className="rounded-2xl border border-black/[0.08] bg-white p-3 dark:border-white/[0.08] dark:bg-white/[0.04]"><div className="flex flex-wrap items-center justify-between gap-2 font-medium"><span className="flex items-center gap-2"><span className="rounded-md bg-sky-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-sky-600 dark:text-sky-400">{result.order.platform}{result.order.sequence ? ` #${result.order.sequence}` : ""}</span><span className="font-number text-foreground/85">{result.order.orderNo}</span></span><span className="flex items-center gap-2"><span className="rounded-md bg-black/[0.05] px-1.5 py-0.5 text-[11px] text-muted-foreground dark:bg-white/[0.08]">{result.order.status}</span><span className="font-number text-sm font-semibold text-orange-600 dark:text-orange-400">¥{(result.order.amount / 100).toFixed(2)}</span></span></div><div className="mt-2.5 space-y-1 border-t border-black/[0.06] pt-2 dark:border-white/[0.06]">{result.order.items.map((item, index) => <p key={index} className="flex justify-between gap-3 text-muted-foreground"><span className="truncate">{item.name}</span><span className="font-number shrink-0 font-medium text-foreground/80">× {item.quantity}</span></p>)}</div></div> : <p className="text-muted-foreground">此会话暂未匹配到系统订单，下单前咨询可正常回复。</p>}
  </section>;
}
