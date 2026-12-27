"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import {
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  EyeOff,
  Filter,
  Monitor,
  Play,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Store,
  Trash2,
  Truck,
  Upload,
  Volume2,
  X,
  XCircle,
  ShoppingBag,
} from "lucide-react";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { useUser } from "@/hooks/useUser";
import { cn } from "@/lib/utils";
import {
  DEFAULT_ORDER_NOTIFICATION_SETTINGS,
  ORDER_NOTIFICATION_EVENT_OPTIONS,
  ORDER_NOTIFICATION_PLATFORMS,
  deleteCustomAudio,
  getPlatformNotificationIconPath,
  loadOrderNotificationSettings,
  playOrderNotificationSound,
  saveCustomAudio,
  saveOrderNotificationSettings,
  showDesktopNotification,
  type OrderNotificationEventKey,
  type OrderNotificationSettings,
} from "@/lib/orderNotifications";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  availableShops?: string[];
};

type TabKey = "mode" | "events" | "scope";

const EVENT_ICON_MAP: Record<OrderNotificationEventKey, { Icon: typeof Bell; tone: string }> = {
  new_order: { Icon: ShoppingBag, tone: "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  order_cancelled: { Icon: XCircle, tone: "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400" },
  order_delivering: { Icon: Truck, tone: "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  order_completed: { Icon: CheckCircle2, tone: "border-violet-500/20 bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  order_deleted: { Icon: Trash2, tone: "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
};

export function OrderNotificationModal({ isOpen, onClose, availableShops = [] }: Props) {
  const { user } = useUser();
  const { showToast } = useToast();
  const userId = user?.id || "";

  const [mounted, setMounted] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>("mode");
  const [settings, setSettings] = useState<OrderNotificationSettings>(DEFAULT_ORDER_NOTIFICATION_SETTINGS);
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const fileInputRefs = useRef<Partial<Record<OrderNotificationEventKey, HTMLInputElement | null>>>({});
  const testIndexRef = useRef(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setSettings(loadOrderNotificationSettings(userId));
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(Notification.permission);
    } else {
      setPermission("unsupported");
    }
  }, [isOpen, userId]);

  if (!mounted || !isOpen) return null;

  const updateSettings = (updater: (prev: OrderNotificationSettings) => OrderNotificationSettings) => {
    setSettings((prev) => {
      const next = updater(prev);
      if (userId) saveOrderNotificationSettings(userId, next);
      return next;
    });
  };

  const requestPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("当前浏览器不支持系统通知", "error");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") {
        showToast("已开启浏览器系统通知权限", "success");
      } else if (result === "denied") {
        showToast("浏览器已拦截通知权限，请在地址栏左侧重新允许", "warning");
      }
    } catch {
      showToast("请求通知权限失败", "error");
    }
  };

  const handleToggleMaster = async (checked: boolean) => {
    updateSettings((prev) => ({ ...prev, enabled: checked }));
    if (checked && permission === "default") {
      await requestPermission();
    }
  };

  const handleTestNotification = async () => {
    if (permission === "default") {
      await requestPermission();
    }
    const testSamples = [
      { platform: "美团", eventKey: "new_order" as const, title: "南山店 · 新订单 #88", body: "【绵羊时代】纯羊毛围巾 等2件  ·  ¥88.50\n汉唐长风（2单元2002号）", canSelfDeliver: true },
      { platform: "京东", eventKey: "order_cancelled" as const, title: "天河店 · 已取消 #12", body: "【特技飞行】遥控飞机礼盒  ·  ¥126.00\n珠江新城华穗路 188 号", canSelfDeliver: false },
      { platform: "淘宝", eventKey: "order_delivering" as const, title: "遵义店 · 配送中 #35", body: "迪奥香水礼盒礼袋 ×1  ·  ¥54.20\n汇川区香港路 66 号 3栋", canSelfDeliver: false },
      { platform: "抖店", eventKey: "order_completed" as const, title: "白云店 · 已完成 #09", body: "拼豆96色套装女生礼物  ·  ¥99.00\n白云大道南万达广场 B2", canSelfDeliver: false },
      { platform: "线下交易", eventKey: "new_order" as const, title: "宝安店 · 新订单 #03", body: "手工配送商品 ×1  ·  ¥68.00\n宝安中心区壹方城 A座", canSelfDeliver: true },
    ];
    const sample = testSamples[testIndexRef.current % testSamples.length];
    testIndexRef.current += 1;

    if (settings.desktopEnabled && typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
      await showDesktopNotification(sample.title, sample.body, `picknote-test-${Date.now()}`, "/orders", sample.platform, {
        orderId: "test-order",
        orderNo: sample.title,
        canQuickSelfDelivery: sample.canSelfDeliver,
        isTest: true,
      });
    }
    if (settings.soundEnabled && userId) {
      await playOrderNotificationSound(userId, sample.eventKey, settings);
    }
    showToast(`已发送测试提醒（${sample.platform}）`, "success");
  };

  const handleUploadAudio = async (eventKey: OrderNotificationEventKey, file?: File | null) => {
    if (!file || !userId) return;
    if (!file.type.startsWith("audio/") && !/\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name)) {
      showToast("请选择音频文件（mp3 / wav / ogg / m4a）", "error");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("自定义音频不能超过 5MB", "error");
      return;
    }
    try {
      const meta = await saveCustomAudio(userId, eventKey, file);
      updateSettings((prev) => ({
        ...prev,
        customAudioMeta: {
          ...prev.customAudioMeta,
          [eventKey]: meta,
        },
      }));
      showToast(`已上传自定义提示音：${file.name}`, "success");
    } catch {
      showToast("保存音频失败，请重试", "error");
    }
  };

  const handleResetAudio = async (eventKey: OrderNotificationEventKey) => {
    if (!userId) return;
    await deleteCustomAudio(userId, eventKey);
    updateSettings((prev) => {
      const nextMeta = { ...prev.customAudioMeta };
      delete nextMeta[eventKey];
      return { ...prev, customAudioMeta: nextMeta };
    });
    showToast("已恢复默认提示音", "info");
  };

  const togglePlatform = (platform: string) => {
    updateSettings((prev) => {
      const exists = prev.platforms.includes(platform);
      const next = exists ? prev.platforms.filter((p) => p !== platform) : [...prev.platforms, platform];
      return { ...prev, platforms: next };
    });
  };

  const toggleShop = (shop: string) => {
    updateSettings((prev) => {
      const exists = prev.shops.includes(shop);
      const next = exists ? prev.shops.filter((s) => s !== shop) : [...prev.shops, shop];
      return { ...prev, shops: next };
    });
  };

  const uniqueShops = Array.from(new Set(availableShops.map((s) => s.trim()).filter(Boolean)));
  const enabledEventCount = Object.values(settings.events).filter(Boolean).length;
  const scopeBadge = settings.platforms.length + settings.shops.length;

  const tabs: Array<{ id: TabKey; label: string; icon: typeof Bell; count?: number }> = [
    { id: "mode", label: "提醒方式", icon: SlidersHorizontal },
    { id: "events", label: "事件与音效", icon: Volume2, count: enabledEventCount },
    { id: "scope", label: "筛选范围", icon: Filter, count: scopeBadge > 0 ? scopeBadge : undefined },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-80 flex items-center justify-center bg-black/55 p-2.5 sm:p-4 animate-modal-overlay"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="订单提醒"
        onMouseDown={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-[600px] flex-col overflow-hidden rounded-[26px] border border-black/10 bg-white text-foreground shadow-2xl dark:border-white/12 dark:bg-[#111622] sm:rounded-[28px] animate-modal-content"
      >
        {/* 顶栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className={cn(
              "flex h-9.5 w-9.5 shrink-0 items-center justify-center rounded-xl border transition-colors",
              settings.enabled
                ? "border-emerald-500/25 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                : "border-black/10 bg-black/[0.03] text-muted-foreground dark:border-white/10 dark:bg-white/[0.05]"
            )}>
              <BellRing size={18} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-base font-black tracking-tight sm:text-lg">订单提醒</h2>
                {settings.enabled ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    已开启
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">改动即时生效 · 关闭网页后停止接收浏览器提醒</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        {/* 固定控制条：总开关 + 权限 + 测试 */}
        <div className="shrink-0 space-y-3 border-b border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm font-bold text-foreground">系统级提醒总开关</span>
              {permission === "granted" ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <Check size={12} /> 权限已授权
                </span>
              ) : permission === "denied" ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-500">
                  <ShieldAlert size={12} /> 已被浏览器拦截
                </span>
              ) : permission === "unsupported" ? (
                <span className="text-[11px] text-muted-foreground">不支持桌面弹窗</span>
              ) : (
                <button
                  type="button"
                  onClick={() => void requestPermission()}
                  className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-full bg-amber-500/15 px-2.5 text-[10.5px] font-bold text-amber-700 transition-colors hover:bg-amber-500/25 dark:text-amber-300"
                >
                  <Bell size={10} /> 点此授权
                </button>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleTestNotification()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 text-[11px] font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.06] dark:hover:bg-white/12"
              >
                <Play size={10.5} />
                测试提醒
              </button>
              <Switch checked={settings.enabled} onChange={(v) => void handleToggleMaster(v)} />
            </div>
          </div>

          {/* 平移弹簧圆胶囊 Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] p-1 dark:border-white/[0.08] dark:bg-white/[0.04]">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "relative z-0 inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-xs font-bold whitespace-nowrap transition-colors",
                    active ? "text-background dark:text-black" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {active ? (
                    <motion.span
                      layoutId="order-notification-active-tab"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-0 -z-10 rounded-full bg-foreground shadow-xs dark:bg-white"
                    />
                  ) : null}
                  <Icon size={13} className="shrink-0" />
                  <span>{tab.label}</span>
                  {tab.count !== undefined ? (
                    <span className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none",
                      active
                        ? "bg-background/20 text-background dark:bg-black/15 dark:text-black"
                        : "bg-black/[0.06] text-muted-foreground dark:bg-white/[0.08]"
                    )}>
                      {tab.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab 内容区（紧凑几乎零滚动） */}
        <div className="custom-scrollbar flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          {activeTab === "mode" ? (
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-white/[0.02]">
              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                    <Monitor size={15} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground">系统桌面弹窗</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">显示平台图标、商品图文与「拣货后自配」快捷按钮</div>
                  </div>
                </div>
                <Switch checked={settings.desktopEnabled} onChange={(v) => updateSettings((p) => ({ ...p, desktopEnabled: v }))} />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-500/20 bg-violet-500/10 text-violet-600 dark:text-violet-400">
                    <EyeOff size={15} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground">仅在后台 / 未聚焦时弹窗</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">正在看当前网站时避免通知卡片遮挡操作</div>
                  </div>
                </div>
                <Switch checked={settings.onlyWhenBackground} onChange={(v) => updateSettings((p) => ({ ...p, onlyWhenBackground: v }))} />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                    <ShoppingBag size={15} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-foreground">仅提醒真实订单</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">开启后自动跳过刷单/自配订单提醒</div>
                  </div>
                </div>
                <Switch checked={settings.onlyRealOrders} onChange={(v) => updateSettings((p) => ({ ...p, onlyRealOrders: v }))} />
              </div>

              <div className="space-y-3 px-4 py-3.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                      <Volume2 size={15} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-foreground">声音提示</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">未上传音频时自动使用不同事件的默认区分音效</div>
                    </div>
                  </div>
                  <Switch checked={settings.soundEnabled} onChange={(v) => updateSettings((p) => ({ ...p, soundEnabled: v }))} />
                </div>

                {settings.soundEnabled ? (
                  <div className="flex items-center gap-3 pl-11">
                    <span className="shrink-0 text-[11px] font-medium text-muted-foreground">音量</span>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={settings.soundVolume}
                      onChange={(e) => updateSettings((p) => ({ ...p, soundVolume: Number(e.target.value) }))}
                      className="h-1.5 flex-1 cursor-pointer accent-foreground dark:accent-white"
                    />
                    <span className="w-9 text-right font-mono text-[11px] font-bold tabular-nums text-foreground">
                      {settings.soundVolume}%
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {activeTab === "events" ? (
            <div className="divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-white/[0.02]">
              {ORDER_NOTIFICATION_EVENT_OPTIONS.map((opt) => {
                const enabled = settings.events[opt.key];
                const customMeta = settings.customAudioMeta?.[opt.key];
                const { Icon, tone } = EVENT_ICON_MAP[opt.key];
                return (
                  <div key={opt.key} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border", tone)}>
                          <Icon size={14} />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-foreground">{opt.label}</div>
                          <div className="mt-0.5 truncate text-[11px] text-muted-foreground">{opt.desc}</div>
                        </div>
                      </div>
                      <Switch
                        checked={enabled}
                        onChange={(v) =>
                          updateSettings((p) => ({
                            ...p,
                            events: { ...p.events, [opt.key]: v },
                          }))
                        }
                      />
                    </div>

                    {enabled && settings.soundEnabled ? (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-11">
                        <span className="max-w-[180px] truncate rounded-lg bg-black/[0.03] px-2 py-1 text-[10.5px] font-medium text-muted-foreground dark:bg-white/[0.05]">
                          {customMeta ? customMeta.fileName : "默认音效"}
                        </span>

                        <input
                          ref={(el) => {
                            fileInputRefs.current[opt.key] = el;
                          }}
                          type="file"
                          accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            void handleUploadAudio(opt.key, file);
                            e.target.value = "";
                          }}
                        />

                        <button
                          type="button"
                          onClick={() => void playOrderNotificationSound(userId, opt.key, settings)}
                          className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full border border-black/10 px-2.5 text-[10.5px] font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:hover:bg-white/10"
                        >
                          <Play size={10} />
                          试听
                        </button>

                        <button
                          type="button"
                          onClick={() => fileInputRefs.current[opt.key]?.click()}
                          className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 text-[10.5px] font-bold text-sky-600 transition-colors hover:bg-sky-500/18 dark:text-sky-400"
                        >
                          <Upload size={10} />
                          {customMeta ? "更换" : "上传音频"}
                        </button>

                        {customMeta ? (
                          <button
                            type="button"
                            onClick={() => void handleResetAudio(opt.key)}
                            className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full border border-black/10 px-2.5 text-[10.5px] font-bold text-muted-foreground transition-colors hover:text-foreground dark:border-white/12"
                          >
                            <RotateCcw size={10} />
                            恢复默认
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : null}

          {activeTab === "scope" ? (
            <div className="space-y-4">
              {/* 平台筛选 */}
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">提醒平台</span>
                  <span className="text-[11px] text-muted-foreground">
                    {settings.platforms.length === 0 ? "全部平台" : `已选 ${settings.platforms.length} 个`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => updateSettings((p) => ({ ...p, platforms: [] }))}
                    className={cn(
                      "inline-flex h-8.5 cursor-pointer items-center rounded-full border px-3.5 text-xs font-bold transition-colors",
                      settings.platforms.length === 0
                        ? "border-transparent bg-foreground text-background dark:bg-white dark:text-black"
                        : "border-black/10 text-muted-foreground hover:text-foreground dark:border-white/12"
                    )}
                  >
                    全部平台
                  </button>
                  {ORDER_NOTIFICATION_PLATFORMS.map((platform) => {
                    const active = settings.platforms.includes(platform);
                    return (
                      <button
                        key={platform}
                        type="button"
                        onClick={() => togglePlatform(platform)}
                        className={cn(
                          "inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors",
                          active
                            ? "border-transparent bg-foreground text-background dark:bg-white dark:text-black"
                            : "border-black/10 text-muted-foreground hover:text-foreground dark:border-white/12"
                        )}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={getPlatformNotificationIconPath(platform)} alt="" className="h-3.5 w-3.5 shrink-0 object-contain" />
                        {platform}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 门店筛选 */}
              <div className="rounded-2xl border border-black/[0.08] bg-white p-4 dark:border-white/[0.08] dark:bg-white/[0.02]">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Store size={13} className="text-muted-foreground" />
                    <span>提醒门店</span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {settings.shops.length === 0 ? "全部门店" : `已选 ${settings.shops.length} 家`}
                  </span>
                </div>
                {uniqueShops.length === 0 ? (
                  <p className="text-xs text-muted-foreground">当前暂无可筛选的门店，默认接收全部门店订单提醒。</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => updateSettings((p) => ({ ...p, shops: [] }))}
                      className={cn(
                        "inline-flex h-8.5 cursor-pointer items-center rounded-full border px-3.5 text-xs font-bold transition-colors",
                        settings.shops.length === 0
                          ? "border-transparent bg-foreground text-background dark:bg-white dark:text-black"
                          : "border-black/10 text-muted-foreground hover:text-foreground dark:border-white/12"
                      )}
                    >
                      全部门店
                    </button>
                    {uniqueShops.map((shop) => {
                      const active = settings.shops.includes(shop);
                      return (
                        <button
                          key={shop}
                          type="button"
                          onClick={() => toggleShop(shop)}
                          className={cn(
                            "inline-flex h-8.5 cursor-pointer items-center rounded-full border px-3.5 text-xs font-bold transition-colors",
                            active
                              ? "border-transparent bg-foreground text-background dark:bg-white dark:text-black"
                              : "border-black/10 text-muted-foreground hover:text-foreground dark:border-white/12"
                          )}
                        >
                          {shop}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>

        {/* 底栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <span className="text-[11px] text-muted-foreground">所有设置自动保存，无需手动确认</span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 cursor-pointer items-center rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
          >
            完成
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
