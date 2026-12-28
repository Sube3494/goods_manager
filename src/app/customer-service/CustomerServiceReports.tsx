"use client";

import { useEffect, useState } from "react";
import { Dialog } from "radix-ui";
import { ChartNoAxesCombined, Download, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ImReport } from "@/lib/maiyatianImReports";
import { imReportCsv } from "@/lib/maiyatianImReportFormat";
import { customerServiceApi } from "./clientApi";

function dateString(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }

export default function CustomerServiceReports({ accountId, channelId }: { accountId: string; channelId: string }) {
  const [open, setOpen] = useState(false);
  return <Dialog.Root open={open} onOpenChange={setOpen}>
    <Dialog.Trigger asChild><button aria-label="客服报表" className="inline-flex h-8 items-center justify-center gap-1.5 rounded-xl border border-black/10 bg-white px-3 text-xs font-medium text-foreground/85 transition hover:bg-black/[0.04] hover:text-foreground dark:border-white/[0.1] dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"><ChartNoAxesCombined className="size-3.5" /><span className="hidden sm:inline">客服报表</span></button></Dialog.Trigger>
    <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[110] bg-black/55" /><Dialog.Content className="fixed left-1/2 top-1/2 z-[111] flex max-h-[88dvh] w-[calc(100vw-24px)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl outline-none dark:border-white/12 dark:bg-[#111622]">
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6"><div className="flex min-w-0 items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400"><ChartNoAxesCombined className="size-4" /></span><div className="min-w-0"><Dialog.Title className="text-base font-bold tracking-tight">客服报表</Dialog.Title><Dialog.Description className="mt-0.5 truncate text-[11px] text-muted-foreground">读取当前账号及筛选店铺的麦芽田统计，平台概况沿用麦芽田口径。</Dialog.Description></div></div><Dialog.Close aria-label="关闭客服报表" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"><X className="size-4" /></Dialog.Close></div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
        <ReportContent accountId={accountId} channelId={channelId} />
      </div>
    </Dialog.Content></Dialog.Portal>
  </Dialog.Root>;
}

function ReportContent({ accountId, channelId }: { accountId: string; channelId: string }) {
  const [start, setStart] = useState(() => dateString(new Date(Date.now() - 6 * 86400000)));
  const [end, setEnd] = useState(() => dateString(new Date()));
  const [range, setRange] = useState(() => ({ start, end }));
  const [data, setData] = useState<ImReport | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"daily" | "staff">("daily");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    void customerServiceApi<ImReport>(`reports?${new URLSearchParams({ accountId, channelId, startDate: range.start, endDate: range.end })}`, { signal: controller.signal })
      .then(result => { setData(result); setError(""); }).catch(error => { if (!controller.signal.aborted) { setError(error.message); setData(null); } }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [accountId, channelId, range]);
  const query = () => {
    if (!start || !end || start > end || Date.parse(end) - Date.parse(start) > 92 * 86400000) { setError("请选择不超过 93 天的有效日期范围"); setData(null); return; }
    setLoading(true); setError(""); setRange({ start, end });
  };
  const exportCsv = () => {
    if (!data) return;
    const url = URL.createObjectURL(new Blob([imReportCsv(data, tab)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `客服统计-${tab}-${data.startDate}-${data.endDate}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end gap-2.5 rounded-2xl border border-black/[0.08] bg-black/[0.015] p-3.5 dark:border-white/[0.08] dark:bg-white/[0.025]"><label className="min-w-0 flex-1 space-y-1 text-xs font-medium text-muted-foreground">开始日期<input aria-label="报表开始日期" type="date" value={start} onChange={e => setStart(e.target.value)} className="block h-9 w-full rounded-xl border border-black/[0.08] bg-white px-2.5 text-sm text-foreground outline-none transition focus:border-sky-500/50 focus:ring-2 focus:ring-sky-500/15 dark:border-white/[0.1] dark:bg-white/[0.04]" /></label><label className="min-w-0 flex-1 space-y-1 text-xs font-medium text-muted-foreground">结束日期<input aria-label="报表结束日期" type="date" value={end} onChange={e => setEnd(e.target.value)} className="block h-9 w-full rounded-xl border border-black/[0.08] bg-white px-2.5 text-sm text-foreground outline-none transition focus:border-sky-500/50 focus:ring-2 focus:ring-sky-500/15 dark:border-white/[0.1] dark:bg-white/[0.04]" /></label><button onClick={query} disabled={loading} className="h-9 rounded-xl bg-foreground px-4 text-xs font-semibold text-background shadow-xs transition hover:opacity-90 disabled:opacity-40">查询</button><button aria-label="导出客服报表" disabled={!data || loading} onClick={() => void exportCsv()} className="flex h-9 items-center justify-center rounded-xl border border-black/10 bg-white px-3 text-foreground/85 transition hover:bg-black/[0.04] disabled:opacity-40 dark:border-white/[0.1] dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"><Download className="size-4" /></button></div>
    {loading && <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />读取统计中</div>}
    {error && <p role="alert" className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    {data && !loading && <><div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">{data.summary.map(metric => <div key={metric.label} className="rounded-2xl border border-black/[0.08] bg-black/[0.015] p-3.5 dark:border-white/[0.08] dark:bg-white/[0.025]"><p className="text-xs text-muted-foreground">{metric.label}</p><p className="font-number mt-2 text-2xl font-semibold tracking-tight">{metric.value ?? "—"}<span className="ml-1 text-xs font-normal text-muted-foreground">{metric.unit}</span></p></div>)}</div><p className="text-[11px] text-muted-foreground">上方为平台概况；下方明细对应查询日期。</p>{data.warnings.length > 0 && <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">{data.warnings.join("；")}</p>}<div className="flex gap-1 rounded-xl border border-black/[0.06] bg-black/[0.03] p-1 text-xs dark:border-white/[0.06] dark:bg-white/[0.04] sm:w-fit">{[["daily", "每日统计"], ["staff", "客服统计"]].map(([value, label]) => <button key={value} onClick={() => setTab(value as "daily" | "staff")} className={cn("flex-1 rounded-lg px-4 py-1.5 transition sm:flex-none", tab === value ? "bg-white font-semibold text-foreground shadow-xs dark:bg-white/[0.12]" : "text-muted-foreground hover:text-foreground")}>{label}</button>)}</div><div className="max-h-80 overflow-auto rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-white/[0.02]"><table className="w-full min-w-[520px] text-left text-xs"><thead className="sticky top-0 bg-black/[0.03] text-muted-foreground dark:bg-white/[0.05]"><tr>{(tab === "daily" ? ["日期", "消息", "回复", "接入", "自动回复", "紧急"] : ["客服", "回复", "接入", "首次响应（秒）"]).map(label => <th key={label} className="px-3.5 py-2.5 font-semibold">{label}</th>)}</tr></thead><tbody>{tab === "daily" ? data.daily.map(row => <tr key={row.date} className="border-t border-black/[0.06] transition hover:bg-black/[0.02] dark:border-white/[0.06] dark:hover:bg-white/[0.04]">{[row.date, row.total, row.replies, row.users, row.automatic, row.urgent].map((value, index) => <td key={index} className={cn("px-3.5 py-2.5", index > 0 && "font-number")}>{value}</td>)}</tr>) : data.staff.map((row, index) => <tr key={index} className="border-t border-black/[0.06] transition hover:bg-black/[0.02] dark:border-white/[0.06] dark:hover:bg-white/[0.04]">{[row.name, row.replies, row.users, row.responseSeconds].map((value, index) => <td key={index} className={cn("px-3.5 py-2.5", index > 0 && "font-number")}>{value}</td>)}</tr>)}{!(tab === "daily" ? data.daily.length : data.staff.length) && <tr><td colSpan={6} className="py-10 text-center text-muted-foreground">所选范围暂无统计记录</td></tr>}</tbody></table></div></>}
  </div>;
}
