"use client";

import { useEffect, useState } from "react";
import {
  BarChart2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Cloud,
  Database,
  Download,
  Eye,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Zap,
} from "lucide-react";
import { BackupModal } from "@/components/Settings/BackupModal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { triggerBlobDownload, triggerBrowserDownload } from "@/lib/download";
import { formatLocalDateTime } from "@/lib/dateUtils";
import { cn } from "@/lib/utils";

interface BackupFile {
  name: string;
  size: number;
  createdAt: string | Date;
  source?: "local" | "webdav";
  fullPath?: string;
}

interface TrendPoint {
  label: string;
  pv: number;
  uv: number;
}

interface AnalyticsData {
  today: { pv: number; uv: number };
  month: { pv: number; uv: number };
  total: { pv: number; uv: number };
  trend: TrendPoint[];
}

interface DataTabProps {
  allowGalleryUpload: boolean;
  maxLoginDevices: number | "";
  setMaxLoginDevices: (val: number | "") => void;
  toggleGalleryUpload: () => void;
  requireLoginForLightbox: boolean;
  toggleRequireLoginForLightbox: () => void;
  gallerySortDesc: boolean;
  setGallerySortDesc: (val: boolean) => void;
  shareExpireDuration: number | "";
  setShareExpireDuration: (val: number | "") => void;
  shareExpireUnit: "minutes" | "hours" | "days";
  setShareExpireUnit: (val: "minutes" | "hours" | "days") => void;
  saveSettings: (newSettings: Record<string, unknown>, options?: { silent?: boolean }) => Promise<void>;
  mode?: "full" | "backup_only";
  canManageDangerZone?: boolean;
}

const INTERVAL_UNIT_LABELS: Record<string, string> = {
  hours: "小时",
  days: "天",
  weeks: "周",
};

export function DataTab({
  allowGalleryUpload,
  maxLoginDevices,
  setMaxLoginDevices,
  toggleGalleryUpload,
  requireLoginForLightbox,
  toggleRequireLoginForLightbox,
  gallerySortDesc,
  setGallerySortDesc,
  shareExpireDuration,
  setShareExpireDuration,
  shareExpireUnit,
  setShareExpireUnit,
  saveSettings,
  mode = "full",
  canManageDangerZone = true,
}: DataTabProps) {
  const { showToast } = useToast();
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [analyticsRange, setAnalyticsRange] = useState<"7d" | "30d" | "12m">("7d");
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);
  const [backupEnabled, setBackupEnabled] = useState(false);
  const [backupIntervalUnit, setBackupIntervalUnit] = useState("days");
  const [backupIntervalValue, setBackupIntervalValue] = useState<number | "">(1);
  const [backupRetention, setBackupRetention] = useState<number | "">(10);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [webdavEnabled, setWebdavEnabled] = useState(false);
  const [webdavUrl, setWebdavUrl] = useState("");
  const [webdavUser, setWebdavUser] = useState("");
  const [webdavPassword, setWebdavPassword] = useState("");
  const [webdavPath, setWebdavPath] = useState("");
  const [webdavOpen, setWebdavOpen] = useState(false);
  const [isTestingWebDAV, setIsTestingWebDAV] = useState(false);
  const [backupConfig, setBackupConfig] = useState<{ isOpen: boolean; type: "export" | "import"; file?: File }>({
    isOpen: false,
    type: "export",
  });
  const [deleteBackupTarget, setDeleteBackupTarget] = useState<string | null>(null);
  const [isDeletingBackup, setIsDeletingBackup] = useState(false);

  const showAnalytics = mode === "full";
  const showLogicControls = mode === "full";
  const showDangerZone = canManageDangerZone;

  const handleDeleteBackup = async () => {
    if (!deleteBackupTarget) return;
    setIsDeletingBackup(true);
    try {
      const res = await fetch(`/api/system/backup?fileName=${encodeURIComponent(deleteBackupTarget)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showToast("备份归档已成功删除", "success");
        setBackups((prev) => prev.filter((row) => row.name !== deleteBackupTarget));
      } else {
        const data = await res.json().catch(() => ({}));
        showToast(data.error || "删除失败", "error");
      }
    } catch {
      showToast("删除请求失败", "error");
    } finally {
      setIsDeletingBackup(false);
      setDeleteBackupTarget(null);
    }
  };

  const downloadBackupFile = (fileName: string) => {
    triggerBrowserDownload(`/api/system/backup/download?fileName=${encodeURIComponent(fileName)}`, fileName);
  };

  const openBackupImport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".pnk";
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) setBackupConfig({ isOpen: true, type: "import", file });
    };
    input.click();
  };

  useEffect(() => {
    const run = async () => {
      setIsLoadingBackups(true);
      if (showAnalytics) setIsLoadingAnalytics(true);
      try {
        const [settingsRes, backupsRes, analyticsRes] = await Promise.all([
          fetch("/api/system/settings"),
          fetch("/api/system/backup"),
          showAnalytics ? fetch(`/api/analytics/stats?range=${analyticsRange}`) : Promise.resolve(null),
        ]);
        if (settingsRes.ok) {
          const data = await settingsRes.json();
          setBackupEnabled(data.backupEnabled ?? false);
          setBackupIntervalUnit(data.backupIntervalUnit || "days");
          setBackupIntervalValue(data.backupIntervalValue ?? 1);
          setBackupRetention(data.backupRetention ?? 10);
          setWebdavEnabled(data.webdavEnabled ?? false);
          setWebdavUrl(data.webdavUrl || "");
          setWebdavUser(data.webdavUser || "");
          setWebdavPassword(data.webdavPassword || "");
          setWebdavPath(data.webdavPath || "");
        }
        if (backupsRes.ok) setBackups(await backupsRes.json());
        if (analyticsRes?.ok) {
          setAnalytics(await analyticsRes.json());
        }
      } finally {
        setIsLoadingBackups(false);
        setIsLoadingAnalytics(false);
      }
    };
    void run();
  }, [analyticsRange, showAnalytics]);

  const refreshBackups = async () => {
    setIsLoadingBackups(true);
    try {
      const res = await fetch("/api/system/backup");
      if (res.ok) setBackups(await res.json());
    } finally {
      setIsLoadingBackups(false);
    }
  };

  const handleManualBackup = async () => {
    setIsCreatingBackup(true);
    showToast("正在创建备份...", "info");
    try {
      const res = await fetch("/api/system/backup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "备份失败", "error");
        return;
      }
      showToast(
        data.webdav?.success ? `备份创建并已同步至 WebDAV: ${data.webdav.fullPath}` : "备份创建成功",
        "success"
      );
      await refreshBackups();
    } catch {
      showToast("请求失败", "error");
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleTestWebDAV = async () => {
    if (!webdavUrl) {
      showToast("请输入 WebDAV 服务器地址", "warning");
      return;
    }
    setIsTestingWebDAV(true);
    try {
      const res = await fetch("/api/system/backup/test-webdav", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: webdavUrl, user: webdavUser, password: webdavPassword }),
      });
      const data = await res.json();
      showToast(res.ok ? data.message || "WebDAV 连接成功" : data.error || "连接测试失败", res.ok ? "success" : "error");
    } catch {
      showToast("连接请求失败", "error");
    } finally {
      setIsTestingWebDAV(false);
    }
  };

  const trend = analytics?.trend ?? [];
  const maxPV = trend.length ? Math.max(...trend.map((p) => p.pv), 1) : 1;
  const maxUV = trend.length ? Math.max(...trend.map((p) => p.uv), 1) : 1;
  const path = (key: "pv" | "uv", max: number) =>
    trend
      .map((p, i) => `${i === 0 ? "M" : "L"}${trend.length > 1 ? (i / (trend.length - 1)) * 400 : 200},${80 - (p[key] / max) * 72}`)
      .join(" ");
  const localBackupCount = backups.filter((item) => item.source !== "webdav").length;
  const cloudBackupCount = backups.filter((item) => item.source === "webdav").length;
  const latestBackup = backups[0];

  return (
    <div className="min-w-0 space-y-3.5 sm:space-y-5">
      {/* 1. 访问量统计 */}
      {showAnalytics && (
        <section className="min-w-0 overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
          <div className="flex flex-col gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <BarChart2 size={15} />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black text-foreground">访问量统计</h3>
                <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">近期页面浏览量 (PV) 与独立访客 (UV) 趋势</p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] p-1 dark:border-white/[0.08] dark:bg-white/[0.04] sm:inline-flex">
              {(["7d", "30d", "12m"] as const).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setAnalyticsRange(range)}
                  className={cn(
                    "h-7.5 cursor-pointer rounded-full px-3 text-xs font-bold transition-colors",
                    analyticsRange === range
                      ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {range === "7d" ? "近 7 天" : range === "30d" ? "近 30 天" : "近 12 月"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3.5 p-4 sm:space-y-4 sm:p-6">
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              {[
                {
                  label: "今日",
                  fullLabel: "今日访问",
                  icon: Eye,
                  color: "text-sky-600 dark:text-sky-400",
                  bg: "bg-sky-500/10 border-sky-500/20",
                  pv: analytics?.today.pv ?? 0,
                  uv: analytics?.today.uv ?? 0,
                },
                {
                  label: "本月",
                  fullLabel: "本月访问",
                  icon: TrendingUp,
                  color: "text-teal-600 dark:text-teal-400",
                  bg: "bg-teal-500/10 border-teal-500/20",
                  pv: analytics?.month.pv ?? 0,
                  uv: analytics?.month.uv ?? 0,
                },
                {
                  label: "累计",
                  fullLabel: "累计总量",
                  icon: Users,
                  color: "text-emerald-600 dark:text-emerald-400",
                  bg: "bg-emerald-500/10 border-emerald-500/20",
                  pv: analytics?.total.pv ?? 0,
                  uv: analytics?.total.uv ?? 0,
                },
              ].map((card) => (
                <div
                  key={card.fullLabel}
                  className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3 sm:p-4 dark:border-white/[0.07] dark:bg-white/[0.02]"
                >
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <div className={cn("hidden h-7 w-7 items-center justify-center rounded-full border sm:flex", card.bg)}>
                      <card.icon size={13} className={card.color} />
                    </div>
                    <span className="text-[11px] sm:text-xs font-bold text-muted-foreground">
                      <span className="sm:hidden">{card.label}</span>
                      <span className="hidden sm:inline">{card.fullLabel}</span>
                    </span>
                  </div>
                  <div className="mt-2 flex flex-col gap-1.5 sm:mt-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-2">
                    <div>
                      <div className="font-mono text-lg sm:text-2xl font-black tabular-nums leading-none text-foreground">
                        {card.pv.toLocaleString()}
                      </div>
                      <div className="mt-0.5 text-[10px] sm:text-[11px] text-muted-foreground">PV</div>
                    </div>
                    <div className="sm:text-right">
                      <div className="font-mono text-xs sm:text-lg font-black tabular-nums leading-none text-foreground/80">
                        {card.uv.toLocaleString()}
                      </div>
                      <div className="mt-0.5 text-[10px] sm:text-[11px] text-muted-foreground">UV</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
              <div className="mb-3 flex flex-wrap items-center gap-4 text-[11px] font-bold text-muted-foreground">
                <div className="flex items-center gap-1.5">
                  <div className="h-1 w-4 rounded-full bg-sky-500" />
                  浏览量 (PV)
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="w-4 border-t-2 border-dashed border-emerald-500" />
                  独立访客 (UV)
                </div>
              </div>
              {isLoadingAnalytics ? (
                <div className="flex h-24 items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 size={16} className="animate-spin text-sky-500" />
                  <span>加载趋势中...</span>
                </div>
              ) : trend.length === 0 ? (
                <div className="flex h-24 items-center justify-center text-xs text-muted-foreground">暂无统计数据</div>
              ) : (
                <>
                  <svg viewBox="0 0 400 80" className="w-full" style={{ height: 80 }} preserveAspectRatio="none">
                    <defs>
                      <linearGradient id="pvGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#0ea5e9" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {trend.length > 1 && <path d={`${path("pv", maxPV)} L400,80 L0,80 Z`} fill="url(#pvGrad)" />}
                    <path d={path("pv", maxPV)} fill="none" stroke="#0ea5e9" strokeWidth="2.5" />
                    <path d={path("uv", maxUV)} fill="none" stroke="#10b981" strokeWidth="2" strokeDasharray="4 3" />
                  </svg>
                  <div className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(0,1fr))] px-0.5">
                    {trend.map((point, index) => (
                      <span
                        key={`${point.label}-${index}`}
                        className={cn(
                          "truncate text-center font-mono text-[10px] text-muted-foreground/75",
                          !(
                            index === 0 ||
                            index === trend.length - 1 ||
                            (trend.length <= 12 && index % Math.ceil(trend.length / 6) === 0)
                          ) && "invisible"
                        )}
                      >
                        {point.label}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 2. 业务与分享策略 */}
      {showLogicControls && (
        <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
          <div className="flex items-center gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <ShieldCheck size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-foreground">业务与分享策略</h3>
              <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">控制相册访问权限、设备并发登录上限与外部直链有效期</p>
            </div>
          </div>

          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
            <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <div className="text-sm font-bold text-foreground">允许实物照片上传</div>
                <div className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">允许前端与管理台向存储空间上传图片附件</div>
              </div>
              <Switch checked={allowGalleryUpload} onChange={toggleGalleryUpload} />
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <div className="text-sm font-bold text-foreground">实物相册需要登录</div>
                <div className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">开启后游客无法浏览，必须登录账号后访问</div>
              </div>
              <Switch checked={requireLoginForLightbox} onChange={toggleRequireLoginForLightbox} />
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <div className="text-sm font-bold text-foreground">实物相册排序方式</div>
                <div className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">默认按编号升序或降序展示</div>
              </div>
              <CustomSelect
                value={gallerySortDesc ? "desc" : "asc"}
                triggerClassName="h-9 w-28 sm:w-32 shrink-0 rounded-full border border-black/10 bg-black/[0.02] px-3 text-xs font-bold dark:border-white/12 dark:bg-white/[0.04]"
                onChange={(val) => {
                  const next = val === "desc";
                  setGallerySortDesc(next);
                  void saveSettings({ gallerySortDesc: next });
                }}
                options={[
                  { value: "desc", label: "编号降序" },
                  { value: "asc", label: "编号升序" },
                ]}
              />
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <div className="text-sm font-bold text-foreground">同时登录设备限制</div>
                <div className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">超出时自动挤出最早在线会话</div>
              </div>
              <div className="relative w-20 shrink-0 sm:w-24">
                <input
                  type="number"
                  min="1"
                  value={maxLoginDevices ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "") {
                      setMaxLoginDevices("");
                      return;
                    }
                    const num = parseInt(val, 10);
                    setMaxLoginDevices(Number.isNaN(num) ? "" : num);
                  }}
                  onBlur={() => {
                    const next = typeof maxLoginDevices === "number" && maxLoginDevices >= 1 ? Math.floor(maxLoginDevices) : 2;
                    setMaxLoginDevices(next);
                    void saveSettings({ maxLoginDevices: next });
                  }}
                  className="h-9 w-full rounded-full border border-black/10 bg-black/[0.02] pl-3 pr-7 text-center font-mono text-sm font-black tabular-nums text-foreground outline-none no-spinner transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted-foreground">
                  台
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4">
              <div className="min-w-0">
                <div className="text-sm font-bold text-foreground">分享链接有效期</div>
                <div className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">外部图片与视频直链自动失效时间</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <input
                  type="number"
                  min="1"
                  value={shareExpireDuration ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "") {
                      setShareExpireDuration("");
                      return;
                    }
                    const num = parseInt(val, 10);
                    setShareExpireDuration(Number.isNaN(num) ? "" : num);
                    if (!Number.isNaN(num)) {
                      void saveSettings({ shareExpireDuration: num }, { silent: true });
                    }
                  }}
                  onBlur={() => {
                    if (shareExpireDuration === "" || (typeof shareExpireDuration === "number" && shareExpireDuration <= 0)) {
                      setShareExpireDuration(1);
                      void saveSettings({ shareExpireDuration: 1 });
                    }
                  }}
                  className="h-9 w-16 sm:w-20 rounded-full border border-black/10 bg-black/[0.02] px-2 text-center font-mono text-sm font-black tabular-nums text-foreground outline-none no-spinner transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                />
                <CustomSelect
                  value={shareExpireUnit}
                  triggerClassName="h-9 w-20 sm:w-24 rounded-full border border-black/10 bg-black/[0.02] px-3 text-xs font-bold dark:border-white/12 dark:bg-white/[0.04]"
                  onChange={(val) => {
                    setShareExpireUnit(val as "minutes" | "hours" | "days");
                    void saveSettings({ shareExpireUnit: val });
                  }}
                  options={[
                    { value: "minutes", label: "分钟" },
                    { value: "hours", label: "小时" },
                    { value: "days", label: "天" },
                  ]}
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. 数据备份与恢复 */}
      <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
        <div className="flex flex-col gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Database size={15} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-foreground">数据备份与恢复</h3>
              <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">
                {showDangerZone
                  ? "管理快照导出、定时归档与 WebDAV 同步"
                  : "支持导出加密快照或下载历史备份"}
              </p>
            </div>
          </div>

          <div className={cn("grid gap-2 shrink-0 sm:flex sm:items-center", showDangerZone ? "grid-cols-2" : "grid-cols-1")}>
            {showDangerZone && (
              <button
                type="button"
                onClick={openBackupImport}
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-4 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
              >
                <Upload size={13} />
                选择备份包
              </button>
            )}
            <button
              type="button"
              onClick={() => setBackupConfig({ isOpen: true, type: "export" })}
              className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
            >
              <Download size={13} />
              立即导出
            </button>
          </div>
        </div>

        <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
          {/* 紧凑归档状态概览条 */}
          <div className="grid grid-cols-2 gap-2.5 p-4 sm:grid-cols-3 sm:gap-3 sm:p-6">
            <div className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3.5 sm:p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] sm:text-xs font-bold text-muted-foreground">可用归档</span>
                <span className="rounded-full border border-black/[0.08] bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.04]">
                  {backups.length}/{backupRetention}
                </span>
              </div>
              <div className="mt-1.5 font-mono text-xl sm:text-2xl font-black tabular-nums text-foreground">{backups.length}</div>
              <div className="mt-1 text-[11px] sm:text-xs text-muted-foreground">
                本地 {localBackupCount} · 云端 {cloudBackupCount}
              </div>
            </div>

            <div className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3.5 sm:p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
              <div className="text-[11px] sm:text-xs font-bold text-muted-foreground">自动调度</div>
              <div className="mt-2 text-xs sm:text-sm font-black text-foreground">
                {backupEnabled ? "周期自动备份" : "仅手动导出"}
              </div>
              <div className="mt-1.5">
                <span
                  className={cn(
                    "inline-flex rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold",
                    backupEnabled
                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "border-black/[0.08] bg-black/[0.03] text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.04]"
                  )}
                >
                  {backupEnabled
                    ? `每 ${backupIntervalValue} ${INTERVAL_UNIT_LABELS[backupIntervalUnit] || backupIntervalUnit}`
                    : "手动触发"}
                </span>
              </div>
            </div>

            <div className="col-span-2 rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3.5 sm:col-span-1 sm:p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
              <div className="text-[11px] sm:text-xs font-bold text-muted-foreground">最新归档</div>
              <div className="mt-1.5 truncate font-mono text-xs sm:text-sm font-black tabular-nums text-foreground">
                {latestBackup ? formatLocalDateTime(new Date(latestBackup.createdAt)) : "暂无记录"}
              </div>
              <div className="mt-1 text-[11px] sm:text-xs text-muted-foreground">
                {latestBackup
                  ? `${latestBackup.source === "webdav" ? "云端同步" : "本地存储"} · ${(latestBackup.size / 1024 / 1024).toFixed(2)} MB`
                  : "待创建首份备份"}
              </div>
            </div>
          </div>

          {/* 定时备份计划与 WebDAV */}
          {showDangerZone ? (
            <>
              <div className="space-y-3.5 p-4 sm:space-y-4 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-black text-foreground">自动定时备份计划</div>
                    <div className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">
                      按周期自动生成全量归档，超出上限自动淘汰最旧快照
                    </div>
                  </div>
                  <Switch
                    checked={backupEnabled}
                    onChange={(val) => {
                      setBackupEnabled(val);
                      void saveSettings({ backupEnabled: val });
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
                  <div className="flex flex-col justify-between gap-2 rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3.5 sm:p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
                    <div>
                      <div className="text-xs font-bold text-foreground">备份频率</div>
                      <div className="mt-0.5 hidden text-[11px] text-muted-foreground sm:block">自动快照生成间隔</div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="1"
                        value={backupIntervalValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "") {
                            setBackupIntervalValue("");
                            return;
                          }
                          const num = parseInt(val, 10);
                          setBackupIntervalValue(Number.isNaN(num) ? "" : num);
                          if (!Number.isNaN(num)) {
                            void saveSettings({ backupIntervalValue: num }, { silent: true });
                          }
                        }}
                        onBlur={() => {
                          if (
                            backupIntervalValue === "" ||
                            (typeof backupIntervalValue === "number" && backupIntervalValue <= 0)
                          ) {
                            setBackupIntervalValue(1);
                            void saveSettings({ backupIntervalValue: 1 });
                          }
                        }}
                        className="h-9 w-14 sm:w-20 rounded-full border border-black/10 bg-white px-2 text-center font-mono text-sm font-black tabular-nums text-foreground outline-none no-spinner transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-[#111622]"
                      />
                      <CustomSelect
                        value={backupIntervalUnit}
                        triggerClassName="h-9 flex-1 rounded-full border border-black/10 bg-white px-2.5 sm:px-3 text-xs font-bold dark:border-white/12 dark:bg-[#111622]"
                        onChange={(val) => {
                          setBackupIntervalUnit(val);
                          void saveSettings({ backupIntervalUnit: val });
                        }}
                        options={[
                          { value: "hours", label: "小时" },
                          { value: "days", label: "天" },
                          { value: "weeks", label: "周" },
                        ]}
                      />
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-2 rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3.5 sm:p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
                    <div>
                      <div className="text-xs font-bold text-foreground">保留份数</div>
                      <div className="mt-0.5 hidden text-[11px] text-muted-foreground sm:block">超出后自动清理最早记录</div>
                    </div>
                    <div className="relative w-full">
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={backupRetention}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "") {
                            setBackupRetention("");
                            return;
                          }
                          const num = parseInt(val, 10);
                          setBackupRetention(Number.isNaN(num) ? "" : num);
                          if (!Number.isNaN(num)) {
                            void saveSettings({ backupRetention: num }, { silent: true });
                          }
                        }}
                        onBlur={() => {
                          if (backupRetention === "" || (typeof backupRetention === "number" && backupRetention <= 0)) {
                            setBackupRetention(10);
                            void saveSettings({ backupRetention: 10 });
                          }
                        }}
                        className="h-9 w-full rounded-full border border-black/10 bg-white pl-3.5 pr-8 font-mono text-sm font-black tabular-nums text-foreground outline-none no-spinner transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-[#111622]"
                      />
                      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted-foreground">
                        份
                      </span>
                    </div>
                  </div>

                  <div className="col-span-2 flex flex-col justify-between gap-2.5 rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3.5 sm:col-span-1 sm:p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
                    <div>
                      <div className="text-xs font-bold text-foreground">即时全量快照</div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">立刻在服务端生成最新副本</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => { void handleManualBackup(); }}
                      disabled={isCreatingBackup}
                      className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black"
                    >
                      {isCreatingBackup ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
                      立即触发备份
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-4 sm:p-6">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setWebdavOpen(!webdavOpen)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setWebdavOpen(!webdavOpen);
                    }
                  }}
                  className="flex flex-col gap-3 cursor-pointer sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                      <Cloud size={15} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-foreground">WebDAV 云端异地同步</span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                            webdavEnabled
                              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              : "border-black/[0.08] bg-black/[0.03] text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.04]"
                          )}
                        >
                          {webdavEnabled ? "已启用" : "未启用"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        将备份自动同步到群晖 NAS、坚果云或自建 WebDAV 目录
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleTestWebDAV();
                      }}
                      disabled={isTestingWebDAV}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:bg-black/5 disabled:opacity-50 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                    >
                      {isTestingWebDAV ? <Loader2 size={12} className="animate-spin" /> : <Cloud size={12} />}
                      测试
                    </button>
                    <div onClick={(e) => e.stopPropagation()}>
                      <Switch
                        checked={webdavEnabled}
                        onChange={(checked) => {
                          setWebdavEnabled(checked);
                          void saveSettings({ webdavEnabled: checked });
                          if (checked) setWebdavOpen(true);
                        }}
                      />
                    </div>
                    <div className="flex h-8 w-8 items-center justify-center rounded-full border border-black/10 text-muted-foreground dark:border-white/12">
                      {webdavOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </div>
                  </div>
                </div>

                {webdavOpen && (
                  <div className="mt-4 grid grid-cols-1 gap-3 border-t border-black/[0.06] pt-4 dark:border-white/[0.07] sm:grid-cols-2">
                    <input
                      type="text"
                      value={webdavUrl}
                      onChange={(e) => {
                        setWebdavUrl(e.target.value);
                        void saveSettings({ webdavUrl: e.target.value }, { silent: true });
                      }}
                      placeholder="https://nas.example.com/dav"
                      className="h-10 rounded-full border border-black/10 bg-black/[0.02] px-4 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04] sm:col-span-2"
                    />
                    <input
                      type="text"
                      value={webdavUser}
                      onChange={(e) => {
                        setWebdavUser(e.target.value);
                        void saveSettings({ webdavUser: e.target.value }, { silent: true });
                      }}
                      placeholder="WebDAV 账号"
                      className="h-10 rounded-full border border-black/10 bg-black/[0.02] px-4 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                    <input
                      type="password"
                      value={webdavPassword}
                      onChange={(e) => {
                        setWebdavPassword(e.target.value);
                        void saveSettings({ webdavPassword: e.target.value }, { silent: true });
                      }}
                      placeholder="WebDAV 密码"
                      className="h-10 rounded-full border border-black/10 bg-black/[0.02] px-4 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                    <input
                      type="text"
                      value={webdavPath}
                      onChange={(e) => {
                        setWebdavPath(e.target.value);
                        void saveSettings({ webdavPath: e.target.value }, { silent: true });
                      }}
                      placeholder="/GoodsManager/Backups"
                      className="h-10 rounded-full border border-black/10 bg-black/[0.02] px-4 font-mono text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04] sm:col-span-2"
                    />
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="p-5 sm:p-6">
              <div className="rounded-2xl border border-dashed border-black/12 bg-black/[0.015] px-4 py-3.5 dark:border-white/12 dark:bg-white/[0.02]">
                <div className="text-sm font-black text-foreground">自动计划任务与云端异地同步</div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  该能力需要系统设置或备份管理权限，当前账号仅支持导出与查看归档记录。
                </div>
              </div>
            </div>
          )}

          {/* 归档历史列表 */}
          <div>
            <div className="flex items-center justify-between gap-2 bg-black/[0.015] px-5 py-3.5 dark:bg-white/[0.02] sm:px-6">
              <div>
                <div className="text-sm font-black text-foreground">归档历史列表</div>
                <div className="mt-0.5 text-xs text-muted-foreground">查看、下载或按需从历史快照恢复</div>
              </div>
              <span className="shrink-0 rounded-full border border-black/[0.08] bg-white px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.04]">
                共 {backups.length} 份
              </span>
            </div>

            {/* 移动端列表 */}
            <div className="block sm:hidden">
              {isLoadingBackups ? (
                <div className="flex flex-col items-center gap-2.5 px-4 py-10 text-center text-xs text-muted-foreground">
                  <Loader2 size={18} className="animate-spin text-sky-500" />
                  <span>正在同步归档记录...</span>
                </div>
              ) : backups.length === 0 ? (
                <div className="px-4 py-12 text-center">
                  <Database size={26} className="mx-auto text-muted-foreground/35" />
                  <p className="mt-2.5 text-sm font-bold text-muted-foreground">暂无备份记录</p>
                  <p className="mt-1 text-xs text-muted-foreground/70">开启自动备份或点击上方导出即可生成归档</p>
                </div>
              ) : (
                <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                  {backups.map((item) => (
                    <div key={item.name} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="font-mono text-xs font-bold text-foreground break-all">{item.name}</div>
                        <span
                          className={cn(
                            "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                            item.source === "webdav"
                              ? "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                              : "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          )}
                        >
                          {item.source === "webdav" ? "云端" : "本地"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono tabular-nums">
                        <span>{formatLocalDateTime(new Date(item.createdAt))}</span>
                        <span>{(item.size / 1024 / 1024).toFixed(2)} MB</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => downloadBackupFile(item.name)}
                          className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full border border-black/10 bg-white text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                        >
                          <Download size={13} />
                          下载
                        </button>
                        {showDangerZone && (
                          <button
                            type="button"
                            onClick={() =>
                              setBackupConfig({ isOpen: true, type: "import", file: { name: item.name } as File })
                            }
                            className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 text-xs font-bold text-emerald-600 dark:text-emerald-400"
                          >
                            <RotateCcw size={13} />
                            恢复
                          </button>
                        )}
                        {showDangerZone && (
                          <button
                            type="button"
                            onClick={() => setDeleteBackupTarget(item.name)}
                            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-rose-500/25 bg-rose-500/10 text-rose-500"
                            title="删除备份"
                            aria-label="删除备份"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 桌面端表格 */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead>
                  <tr className="border-y border-black/[0.06] bg-black/[0.015] text-[11px] font-bold text-muted-foreground dark:border-white/[0.06] dark:bg-white/[0.015]">
                    <th className="px-6 py-3">文件名</th>
                    <th className="px-5 py-3 text-center">生成时间</th>
                    <th className="px-5 py-3 text-right">文件体积</th>
                    <th className="px-6 py-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                  {isLoadingBackups ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-14 text-center">
                        <div className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 size={15} className="animate-spin text-sky-500" />
                          <span>正在同步归档记录...</span>
                        </div>
                      </td>
                    </tr>
                  ) : backups.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-16 text-center">
                        <Database size={28} className="mx-auto text-muted-foreground/35" />
                        <p className="mt-2.5 text-sm font-bold text-muted-foreground">暂无备份记录</p>
                        <p className="mt-1 text-xs text-muted-foreground/70">开启自动备份或点击立即导出即可生成归档</p>
                      </td>
                    </tr>
                  ) : (
                    backups.map((item) => (
                      <tr key={item.name} className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                        <td className="px-6 py-3.5">
                          <div className="flex items-center gap-2">
                            <span className="max-w-[260px] truncate font-mono text-xs font-semibold text-foreground">
                              {item.name}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                                item.source === "webdav"
                                  ? "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                                  : "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                              )}
                            >
                              {item.source === "webdav" ? "云端" : "本地"}
                            </span>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-center font-mono tabular-nums text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar size={12} className="opacity-50" />
                            {formatLocalDateTime(new Date(item.createdAt))}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono tabular-nums text-muted-foreground">
                          {(item.size / 1024 / 1024).toFixed(2)} MB
                        </td>
                        <td className="px-6 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => downloadBackupFile(item.name)}
                              title="下载备份"
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/[0.08] text-foreground transition-colors hover:bg-black/5 dark:border-white/[0.08] dark:hover:bg-white/10"
                            >
                              <Download size={14} />
                            </button>
                            {showDangerZone && (
                              <button
                                type="button"
                                onClick={() =>
                                  setBackupConfig({ isOpen: true, type: "import", file: { name: item.name } as File })
                                }
                                title="从快照恢复"
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 transition-colors hover:bg-emerald-500/20 dark:text-emerald-400"
                              >
                                <RotateCcw size={14} />
                              </button>
                            )}
                            {showDangerZone && (
                              <button
                                type="button"
                                onClick={() => setDeleteBackupTarget(item.name)}
                                title="删除备份"
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-500 transition-colors hover:bg-rose-500/20"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <BackupModal
        isOpen={backupConfig.isOpen}
        type={backupConfig.type}
        file={backupConfig.file}
        requirePassword={false}
        onClose={() => setBackupConfig((prev) => ({ ...prev, isOpen: false }))}
        onAction={async (password: string, onProgress: (p: number) => void) => {
          onProgress(10);
          await new Promise((resolve) => setTimeout(resolve, 600));
          onProgress(35);
          if (backupConfig.type === "export") {
            const res = await fetch("/api/backup/export", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ password }),
            });
            onProgress(85);
            if (!res.ok) {
              const err = await res.json();
              throw new Error(err.error || "导出失败");
            }
            const blob = await res.blob();
            onProgress(100);
            triggerBlobDownload(
              blob,
              `PickNote_备份数据_${new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" }).replace(" ", "_").replace(/:/g, "")}.pnk`
            );
            return;
          }
          const isServerRestore = !backupConfig.file || !("size" in backupConfig.file);
          if (isServerRestore) {
            if (!backupConfig.file?.name) return;
            const res = await fetch("/api/system/backup/restore", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ fileName: backupConfig.file.name, password }),
            });
            onProgress(90);
            if (!res.ok) {
              const err = await res.json();
              throw new Error(err.error || "恢复失败");
            }
          } else {
            if (!backupConfig.file) return;
            const formData = new FormData();
            formData.append("file", backupConfig.file);
            formData.append("password", password);
            const res = await fetch("/api/backup/import", { method: "POST", body: formData });
            onProgress(90);
            if (!res.ok) {
              const err = await res.json();
              throw new Error(err.error || "恢复失败");
            }
          }
          onProgress(100);
          setTimeout(() => window.location.reload(), 2000);
        }}
      />

      <ConfirmModal
        isOpen={!!deleteBackupTarget}
        onClose={() => setDeleteBackupTarget(null)}
        onConfirm={handleDeleteBackup}
        title="删除备份归档"
        message={
          deleteBackupTarget
            ? `确定要删除归档文件「${deleteBackupTarget}」吗？此操作不可逆，已被清理的文件将无法找回。`
            : ""
        }
        confirmLabel="确认删除"
        cancelLabel="取消"
        variant="danger"
        confirmDisabled={isDeletingBackup}
      />
    </div>
  );
}
