"use client";

import { AlertTriangle, Check, Info, KeyRound, Monitor, Moon, Save, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

interface GeneralTabProps {
  theme: string | undefined;
  setTheme: (theme: string) => void;
  lowStockThreshold: number | "";
  setLowStockThreshold: (val: number | "") => void;
  ttlockClientId: string;
  setTtlockClientId: (value: string) => void;
  ttlockClientSecret: string;
  setTtlockClientSecret: (value: string) => void;
  saveSettings: (newSettings: Record<string, unknown>, options?: { silent?: boolean }) => Promise<void>;
}

export function GeneralTab({
  theme,
  setTheme,
  lowStockThreshold,
  setLowStockThreshold,
  ttlockClientId,
  setTtlockClientId,
  ttlockClientSecret,
  setTtlockClientSecret,
  saveSettings,
}: GeneralTabProps) {
  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* 1. 外观主题 */}
      <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
        <div className="flex items-center gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Monitor size={15} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-foreground">外观主题</h3>
            <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">随时切换浅色或深色界面，选择后立即生效</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 p-4 sm:gap-3 sm:p-6">
          {[
            { id: "light", label: "浅色模式", shortDesc: "明亮通透 · 日间核对", desc: "明亮通透，适合白天办公与复杂表格核对", icon: Sun },
            { id: "dark", label: "深色模式", shortDesc: "极净深邃 · 暗光专注", desc: "极净深邃，降低夜间眩光并突出核心数据", icon: Moon },
          ].map((option) => {
            const isSelected = theme === option.id;
            const Icon = option.icon;
            return (
              <button
                key={option.id}
                type="button"
                onClick={(e) => {
                  if (theme === option.id) return;
                  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
                  if (!doc.startViewTransition) {
                    setTheme(option.id);
                    return;
                  }
                  const transition = doc.startViewTransition(() => setTheme(option.id));
                  if (transition) {
                    const x = e.clientX;
                    const y = e.clientY;
                    const endRadius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
                    transition.ready.then(() => {
                      const clipPath = [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`];
                      document.documentElement.animate({ clipPath }, { duration: 500, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" });
                    });
                  }
                }}
                className={cn(
                  "flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 text-left transition-colors cursor-pointer sm:flex-row sm:items-center sm:gap-3 sm:p-4",
                  isSelected
                    ? "border-foreground/30 bg-black/[0.03] dark:border-white/30 dark:bg-white/[0.06]"
                    : "border-black/[0.08] bg-transparent hover:bg-black/[0.02] dark:border-white/[0.08] dark:hover:bg-white/[0.03]"
                )}
              >
                <div className="flex w-full items-center justify-between sm:w-auto sm:justify-start sm:gap-3.5 sm:min-w-0">
                  <div
                    className={cn(
                      "flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full transition-colors",
                      isSelected
                        ? "bg-foreground text-background dark:bg-white dark:text-black"
                        : "border border-black/[0.08] bg-black/[0.03] text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.04]"
                    )}
                  >
                    <Icon size={17} />
                  </div>
                  <div className="hidden min-w-0 sm:block">
                    <div className="text-sm font-black text-foreground">{option.label}</div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{option.desc}</div>
                  </div>
                  <div
                    className={cn(
                      "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors sm:hidden",
                      isSelected
                        ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                        : "border-black/15 dark:border-white/15"
                    )}
                  >
                    {isSelected && <Check size={12} strokeWidth={3} />}
                  </div>
                </div>
                <div className="min-w-0 sm:hidden">
                  <div className="text-sm font-black text-foreground">{option.label}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">{option.shortDesc}</div>
                </div>
                <div
                  className={cn(
                    "hidden h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors sm:flex",
                    isSelected
                      ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                      : "border-black/15 dark:border-white/15"
                  )}
                >
                  {isSelected && <Check size={12} strokeWidth={3} />}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. 库存预警逻辑 */}
      <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
        <div className="p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <AlertTriangle size={15} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black text-foreground">库存低位预警阈值</h3>
                <p className="mt-0.5 hidden text-xs leading-relaxed text-muted-foreground sm:block">
                  当商品可售库存低于此数值时，系统将在数据看板与商品列表中自动标记为“库存预警”。
                </p>
              </div>
            </div>

            <div className="relative w-24 shrink-0 sm:w-32">
              <input
                type="number"
                min="0"
                value={lowStockThreshold ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "") {
                    setLowStockThreshold("");
                    return;
                  }
                  const num = parseInt(val, 10);
                  setLowStockThreshold(Number.isNaN(num) ? "" : num);
                  if (!Number.isNaN(num)) {
                    void saveSettings({ lowStockThreshold: num }, { silent: true });
                  }
                }}
                onBlur={() => {
                  if (lowStockThreshold === "" || (typeof lowStockThreshold === "number" && lowStockThreshold < 0)) {
                    setLowStockThreshold(10);
                    void saveSettings({ lowStockThreshold: 10 });
                  }
                }}
                className="h-9 sm:h-10 w-full rounded-full border border-black/10 bg-black/[0.02] pl-3 pr-8 sm:pl-4 sm:pr-10 text-center font-mono text-sm font-black tabular-nums text-foreground outline-none no-spinner transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
              />
              <span className="pointer-events-none absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted-foreground">
                件
              </span>
            </div>
          </div>
          <p className="mt-2.5 text-[11px] leading-relaxed text-muted-foreground sm:hidden">
            商品可售库存低于该值时，看板与商品列表将自动标记“库存预警”。
          </p>
        </div>
      </section>

      {/* 3. TTLock 应用凭据 */}
      <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <KeyRound size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-foreground">TTLock 应用凭据</h3>
              <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">
                全局配置开发者凭据后，门锁管理页仅需输入 App 账号密码即可登录授权
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void saveSettings({
                ttlockRegion: "cn",
                ttlockClientId,
                ttlockClientSecret,
              });
            }}
            className="inline-flex h-8.5 sm:h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3.5 sm:px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
          >
            <Save size={13} />
            <span>保存</span>
            <span className="hidden sm:inline -ml-1">凭据</span>
          </button>
        </div>

        <div className="space-y-3.5 p-4 sm:space-y-4 sm:p-6">
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 sm:gap-4">
            <label className="space-y-1.5">
              <div className="text-xs font-bold text-muted-foreground">应用 ID (Client ID)</div>
              <input
                type="text"
                value={ttlockClientId}
                onChange={(e) => {
                  setTtlockClientId(e.target.value);
                  void saveSettings({ ttlockClientId: e.target.value }, { silent: true });
                }}
                placeholder="TTLock clientId"
                className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 font-mono text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
              />
            </label>

            <label className="space-y-1.5">
              <div className="text-xs font-bold text-muted-foreground">应用密钥 (Client Secret)</div>
              <input
                type="password"
                value={ttlockClientSecret}
                onChange={(e) => {
                  setTtlockClientSecret(e.target.value);
                  void saveSettings({ ttlockClientSecret: e.target.value }, { silent: true });
                }}
                placeholder="TTLock clientSecret"
                className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 font-mono text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
              />
            </label>
          </div>

          <div className="flex items-start gap-2 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5 sm:px-4 sm:py-3 text-[11px] sm:text-xs leading-relaxed text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.02]">
            <Info size={14} className="mt-0.5 shrink-0 text-sky-500" />
            <span>
              保存开发者应用凭据用于换取门锁接口 Token；具体门锁账号登录请前往「门锁管理」页面。
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
