"use client";

import { useState } from "react";
import { Dialog, Popover } from "radix-ui";
import { ArrowDown, ArrowUp, Bot, Check, Loader2, MessageSquareText, Plus, Settings2, Trash2, UserRound, X } from "lucide-react";
import type { ImSettings } from "@/lib/maiyatianImProtocol";
import { customerServiceMutation as mutate } from "./clientApi";

const fieldClass = "w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground/65 focus:border-sky-500/50 focus:ring-2 focus:ring-sky-500/15 dark:border-white/[0.1] dark:bg-white/[0.04]";
const textareaClass = `${fieldClass} resize-none leading-6`;
const buttonClass = "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-white px-3 text-xs font-medium text-foreground/85 transition hover:bg-black/[0.04] hover:text-foreground disabled:opacity-40 dark:border-white/[0.1] dark:bg-white/[0.05] dark:hover:bg-white/[0.1]";

export function QuickReplies({ settings, disabled, onInsert }: { settings: ImSettings | null; disabled: boolean; onInsert: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild><button type="button" disabled={disabled} aria-label="快捷回复" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-black/[0.05] hover:text-foreground disabled:opacity-40 dark:hover:bg-white/[0.08] sm:gap-1.5"><MessageSquareText className="size-3.5 shrink-0" /><span className="sm:hidden">快捷</span><span className="hidden sm:inline">快捷回复</span></button></Popover.Trigger>
    <Popover.Portal><Popover.Content side="top" align="start" sideOffset={10} collisionPadding={12} className="z-[100] w-[min(360px,calc(100vw-24px))] rounded-2xl border border-black/10 bg-white p-3 text-foreground shadow-xl outline-none dark:border-white/12 dark:bg-[#111622]" onCloseAutoFocus={e => e.preventDefault()}>
      <div className="mb-2 flex items-center justify-between border-b border-black/[0.06] pb-2 dark:border-white/[0.07]"><span className="text-xs font-semibold">快捷回复 · 点击填入输入框</span><Popover.Close aria-label="关闭快捷回复" className="rounded-lg p-1 text-muted-foreground transition hover:bg-black/5 dark:hover:bg-white/10"><X className="size-3.5" /></Popover.Close></div>
      <div className="max-h-64 space-y-1 overflow-y-auto">{settings?.quickReplies.map(reply => <button key={reply.id} type="button" onClick={() => { onInsert(reply.content); setOpen(false); }} className="block w-full rounded-xl px-3 py-2 text-left text-sm leading-6 transition hover:bg-black/[0.04] dark:hover:bg-white/[0.06]">{reply.content}</button>)}{!settings?.quickReplies.length && <p className="p-4 text-center text-xs text-muted-foreground">暂无快捷回复，可在客服设置中添加。</p>}</div>
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}

export function CustomerServiceSettings({ accountId, settings, onSaved }: { accountId: string; settings: ImSettings | null; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger asChild><button aria-label="客服设置" className={buttonClass}><Settings2 className="size-3.5" /><span className="hidden sm:inline">客服设置</span></button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[110] bg-black/55" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[111] flex max-h-[86dvh] w-[calc(100vw-24px)] max-w-[540px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl outline-none dark:border-white/12 dark:bg-[#111622]">
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Settings2 className="size-4" />
          </span>
          <div className="min-w-0">
            <Dialog.Title className="text-base font-bold tracking-tight text-foreground">客服设置</Dialog.Title>
            <Dialog.Description className="mt-0.5 truncate text-[11px] text-muted-foreground">设置会同步到当前麦芽田账号，多个客服共用</Dialog.Description>
          </div>
        </div>
        <Dialog.Close aria-label="关闭客服设置" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"><X className="size-4" /></Dialog.Close>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
        {settings ? <SettingsForm key={accountId} accountId={accountId} settings={settings} onSaved={onSaved} /> : <p className="py-10 text-center text-sm text-muted-foreground">正在读取设置，请稍后重试。</p>}
      </div>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}

function SettingsForm({ accountId, settings, onSaved }: { accountId: string; settings: ImSettings; onSaved: () => void }) {
  const [nickname, setNickname] = useState(settings.nickname);
  const [content, setContent] = useState("");
  const [preferences, setPreferences] = useState(settings.preferences);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteId, setDeleteId] = useState("");
  const run = async (key: string, action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key); setNotice("");
    try { await action(); setNotice("已保存到麦芽田"); onSaved(); }
    catch (error) { setNotice((error as Error).message); }
    finally { setBusy(""); }
  };
  const saveField = (field: string, value: string) => mutate("settings", { accountId, field, content: value }, "PATCH");
  const custom = settings.quickReplies.filter(reply => reply.editable);
  const reorder = (index: number, direction: number) => {
    const next = custom.map(reply => reply.id);
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    void run(`sort-${index}`, () => mutate("quick-replies", { accountId, ids: next }, "PATCH"));
  };
  return <div className="space-y-4">
    <section className="space-y-2.5 rounded-2xl border border-black/[0.08] bg-black/[0.015] p-3.5 dark:border-white/[0.08] dark:bg-white/[0.025]">
      <div className="flex items-center gap-2">
        <UserRound className="size-3.5 text-muted-foreground" />
        <label htmlFor="im-nickname" className="text-xs font-semibold text-foreground/90">客服昵称</label>
      </div>
      <div className="flex items-center gap-2">
        <input id="im-nickname" value={nickname} maxLength={20} onChange={e => setNickname(e.target.value)} className={`${fieldClass} h-9 py-0`} />
        <button disabled={!!busy || !nickname.trim() || nickname === settings.nickname} onClick={() => void run("nickname", () => saveField("account_nickname", nickname.trim()))} className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-foreground px-4 text-xs font-semibold text-background shadow-xs transition hover:opacity-90 disabled:bg-black/[0.06] disabled:text-muted-foreground disabled:shadow-none dark:disabled:bg-white/[0.08]">保存</button>
      </div>
      <p className="text-[11px] text-muted-foreground">昵称保存后实时连接会重新登录。</p>
    </section>

    <section className="space-y-3 rounded-2xl border border-black/[0.08] bg-black/[0.015] p-3.5 dark:border-white/[0.08] dark:bg-white/[0.025]">
      <div className="flex items-center gap-2">
        <Bot className="size-3.5 text-muted-foreground" />
        <h3 className="text-xs font-semibold text-foreground/90">自动回复</h3>
      </div>
      <div className="divide-y divide-black/[0.06] overflow-hidden rounded-xl border border-black/[0.08] bg-white dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-white/[0.03]">
        {[
          ["first_auto_reply", "首次咨询自动回复"], ["auto_reply", "启用自动回复"], ["scene_auto_reply", "启用场景自动回复"],
        ].map(([field, label]) => <label key={field} className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-[13px] transition hover:bg-black/[0.02] dark:hover:bg-white/[0.04]">
          <span className="font-medium text-foreground/90">{label}</span>
          <span className="relative inline-flex shrink-0 items-center">
            <input type="checkbox" aria-label={label} checked={preferences[field] === "1"} disabled={!!busy} onChange={e => {
              const value = e.target.checked ? "1" : "0";
              const previous = preferences[field];
              setPreferences(current => ({ ...current, [field]: value }));
              void run(field, async () => {
                try { await saveField(field, value); }
                catch (error) { setPreferences(current => ({ ...current, [field]: previous })); throw error; }
              });
            }} className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed" />
            <span className="pointer-events-none h-5.5 w-10 rounded-full border border-black/5 bg-zinc-200 transition-colors duration-200 peer-checked:bg-emerald-500 peer-checked:shadow-[0_2px_8px_-1px_rgba(16,185,129,0.45)] peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500/35 peer-disabled:opacity-50 dark:border-white/10 dark:bg-white/15" />
            <span className="pointer-events-none absolute left-0.5 size-4.5 rounded-full bg-white shadow-sm transition-transform duration-200 peer-checked:translate-x-[18px]" />
          </span>
        </label>)}
      </div>
      <div className="space-y-3 pt-0.5">
        {[["auto_reply_tpl", "自动回复内容"], ["scene_auto_reply_tpl", "场景自动回复内容"]].map(([field, label]) => {
          const val = preferences[field] || "";
          const changed = !!val.trim() && val !== settings.preferences[field];
          return <div key={field} className="space-y-1.5">
            <label htmlFor={field} className="block text-[11px] font-medium text-muted-foreground">{label}</label>
            <textarea id={field} rows={2} maxLength={200} value={val} onChange={e => setPreferences(current => ({ ...current, [field]: e.target.value }))} className={textareaClass} />
            <div className="flex items-center justify-between gap-2">
              <span className="font-number text-[10.5px] text-muted-foreground/80">{val.length}/200</span>
              <button disabled={!!busy || !changed} onClick={() => void run(field, () => saveField(field, val))} className={changed ? "inline-flex h-7 shrink-0 items-center justify-center rounded-lg bg-foreground px-3 text-[11px] font-semibold text-background shadow-xs transition hover:opacity-90 disabled:opacity-40" : "inline-flex h-7 shrink-0 items-center justify-center rounded-lg border border-black/[0.08] bg-black/[0.025] px-3 text-[11px] font-medium text-muted-foreground/80 transition dark:border-white/[0.08] dark:bg-white/[0.04]"}>保存内容</button>
            </div>
          </div>;
        })}
      </div>
    </section>

    <section className="space-y-2.5 rounded-2xl border border-black/[0.08] bg-black/[0.015] p-3.5 dark:border-white/[0.08] dark:bg-white/[0.025]">
      <div className="flex items-center gap-2">
        <MessageSquareText className="size-3.5 text-muted-foreground" />
        <h3 className="text-xs font-semibold text-foreground/90">快捷回复</h3>
      </div>
      <p className="text-[11px] leading-4 text-muted-foreground">新增后替代平台默认回复；删除所有自定义内容后恢复默认回复。</p>
      {custom.length > 0 && <div className="space-y-1.5">
        {custom.map((reply, index) => <div key={reply.id} className="flex items-start gap-2 rounded-xl border border-black/[0.08] bg-white px-3 py-2 dark:border-white/[0.08] dark:bg-white/[0.04]">
          <p className="min-w-0 flex-1 break-words text-[13px] leading-5">{reply.content}</p>
          <div className="flex shrink-0 items-center gap-0.5">
            <button aria-label="上移快捷回复" disabled={!!busy || index === 0} onClick={() => reorder(index, -1)} className="rounded-lg p-1 text-muted-foreground transition hover:bg-black/5 hover:text-foreground disabled:opacity-25 dark:hover:bg-white/10"><ArrowUp className="size-3.5" /></button>
            <button aria-label="下移快捷回复" disabled={!!busy || index === custom.length - 1} onClick={() => reorder(index, 1)} className="rounded-lg p-1 text-muted-foreground transition hover:bg-black/5 hover:text-foreground disabled:opacity-25 dark:hover:bg-white/10"><ArrowDown className="size-3.5" /></button>
            <button aria-label={deleteId === reply.id ? "确认删除快捷回复" : "删除快捷回复"} disabled={!!busy} onClick={() => {
              if (deleteId !== reply.id) { setDeleteId(reply.id); return; }
              void run(`delete-${reply.id}`, () => mutate("quick-replies", { accountId, id: reply.id }, "DELETE")); setDeleteId("");
            }} className="rounded-lg p-1 text-rose-500 transition hover:bg-rose-500/10">{deleteId === reply.id ? <Check className="size-3.5" /> : <Trash2 className="size-3.5" />}</button>
          </div>
        </div>)}
      </div>}
      <div className="space-y-1.5 pt-0.5">
        <textarea aria-label="新增快捷回复内容" rows={2} maxLength={200} value={content} onChange={e => setContent(e.target.value)} placeholder="添加常用回复，最多 200 字" className={textareaClass} />
        <div className="flex items-center justify-between gap-2">
          <span className="font-number text-[10.5px] text-muted-foreground/80">{content.length}/200</span>
          <button disabled={!!busy || !content.trim()} onClick={() => void run("add", async () => { await mutate("quick-replies", { accountId, content }); setContent(""); })} className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-xl bg-foreground px-3 text-xs font-semibold text-background shadow-xs transition hover:opacity-90 disabled:bg-black/[0.06] disabled:text-muted-foreground disabled:shadow-none dark:disabled:bg-white/[0.08]">{busy === "add" ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}添加快捷回复</button>
        </div>
      </div>
    </section>

    {notice && <p role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">{notice}</p>}
  </div>;
}
