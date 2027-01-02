"use client";

import { useCallback, useEffect, useState } from "react";
import { Switch } from "@/components/ui/Switch";

type Status = {
  configured: boolean; enabled: boolean; lastSeenAt?: string | null;
  pending: number; sent: number; retrying: number;
  targets: Array<{ id: string; sessionId: string; shops: string[]; platforms: string[]; events: string[]; onlyReal: boolean }>;
};

export function OrderBotSettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/orders/bot", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "读取连接状态失败");
      setStatus(data); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "读取连接状态失败"); }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 15000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/orders/bot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "操作失败");
      if (data.token) setToken(data.token);
      setMessage(body.action === "test" ? "测试消息已排队，机器人连接后会发送" : "已保存");
      await refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "操作失败"); }
    finally { setBusy(false); }
  };
  const buttonClass = "rounded-lg border border-black/10 px-3 py-2 text-xs font-semibold hover:bg-black/5 disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/10";
  return <div className="space-y-4 text-sm">
    <div className="rounded-2xl border border-black/10 p-4 dark:border-white/10">
      <div className="flex items-center justify-between gap-3">
        <div><h3 className="font-bold">AstrBot 机器人通知</h3><p className="mt-1 text-xs text-muted-foreground">关闭网页后仍可接收 · 按会话绑定门店 · 失败自动重试</p></div>
        {status?.configured && <Switch checked={status.enabled} disabled={busy} onChange={(enabled) => void act({ action: "toggle", enabled })} />}
      </div>
      {status?.configured && <div className="mt-3 space-y-1 text-xs text-muted-foreground">
        <p>最近连接：{status.lastSeenAt ? new Date(status.lastSeenAt).toLocaleString("zh-CN") : "尚未连接"}</p>
        <p>待发送 {status.pending} · 重试中 {status.retrying} · 最近 30 天已发送 {status.sent}</p>
        {!status.enabled && <p>已停用：暂停发送，也不再记录停用期间的新提醒。</p>}
      </div>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={buttonClass} disabled={busy || !status} onClick={() => void act({ action: "rotate" })}>{status?.configured ? "重置连接密钥" : "生成连接密钥"}</button>
        <button type="button" className={buttonClass} disabled={busy || !status?.enabled || !status.targets.length} onClick={() => void act({ action: "test" })}>发送测试</button>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => void refresh()}>刷新状态</button>
      </div>
      {status?.configured && <p className="mt-2 text-xs text-muted-foreground">重置后旧密钥立即失效，已绑定会话保留。</p>}
      {token && <div className="mt-3 space-y-2 rounded-xl bg-black/5 p-3 dark:bg-white/5">
        <p className="text-xs font-semibold">密钥仅此次显示，请复制到 AstrBot 插件配置，勿发到群聊。</p>
        <input readOnly type="password" value={token} aria-label="机器人连接密钥" className="w-full rounded border p-2 font-mono text-xs" onFocus={(event) => event.target.select()} />
        <button type="button" className={buttonClass} onClick={() => void navigator.clipboard.writeText(token).then(() => setMessage("密钥已复制"), () => setError("复制失败，请选中密钥手动复制"))}>复制密钥</button>
      </div>}
    </div>
    <div className="rounded-2xl border border-black/10 p-4 dark:border-white/10">
      <h3 className="font-bold">连接步骤</h3>
      <ol className="mt-2 list-inside list-decimal space-y-2 text-xs leading-5 text-muted-foreground">
        <li>在 AstrBot 安装「Goods 订单通知」插件。</li>
        <li>填写本站地址和上方连接密钥，启用插件并重载。</li>
        <li>由机器人管理员在目标会话发送 <code>/goods bind</code>，接收所有门店；发送 <code>/goods bind 南山店,天河店</code> 可指定门店。</li>
        <li>发送 <code>/goods test</code> 验证推送。更多筛选项可在插件配置中设置，修改后重新绑定生效。</li>
      </ol>
    </div>
    {Boolean(status?.targets.length) && <div className="space-y-2">
      <h3 className="font-bold">已绑定会话</h3>
      {status?.targets.map((target) => <div key={target.id} className="rounded-xl border border-black/10 p-3 text-xs dark:border-white/10">
        <p className="break-all font-mono">{target.sessionId}</p>
        <p className="mt-1 text-muted-foreground">{target.shops.join("、") || "全部门店"} · {target.platforms.join("、") || "全部平台"} · {target.onlyReal ? "跳过刷单/自配" : "全部订单"}</p>
        <button type="button" disabled={busy} className="mt-2 text-rose-500 disabled:opacity-50" onClick={() => void act({ action: "remove", targetId: target.id })}>解除绑定并清除该会话待发提醒</button>
      </div>)}
    </div>}
    {error && <p role="alert" className="text-xs text-rose-500">{error}</p>}
    {message && <p role="status" className="text-xs text-emerald-600">{message}</p>}
  </div>;
}
