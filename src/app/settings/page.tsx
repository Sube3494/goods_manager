"use client";

import { useState, useEffect, useRef, useCallback, useMemo, Suspense } from "react";
import Link from "next/link";
import { ShieldCheck, Database, Zap, Info, ShieldAlert, Users, Loader2, AlertCircle } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useTheme } from "next-themes";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { useUser } from "@/hooks/useUser";
import { GeneralTab } from "@/components/Settings/GeneralTab";
import { StorageTab } from "@/components/Settings/StorageTab";
import { DataTab } from "@/components/Settings/DataTab";
import { SystemTab } from "@/components/Settings/SystemTab";
import { hasAdminAccess, hasPermission, SessionUser } from "@/lib/permissions";

type ActiveTab = "general" | "storage" | "data" | "system";

interface TabMeta {
  id: ActiveTab;
  label: string;
  icon: typeof Zap;
  desc: string;
}

interface SystemInfo {
  version: string;
  dbType: string;
  nodeVersion: string;
  lastBackup: string;
}

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-[60dvh] items-center justify-center gap-2.5 text-sm font-medium text-muted-foreground">
          <Loader2 size={16} className="animate-spin" />
          <span>准备配置中心...</span>
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}

function SettingsContent() {
  const searchParams = useSearchParams();
  const { user } = useUser();
  const sessionUser = user as SessionUser | null;
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const canManageRoles = hasAdminAccess(sessionUser, "roles:manage");
  const canManageMembers = hasAdminAccess(sessionUser, "members:manage");
  const canManageSettings = hasPermission(sessionUser, "settings:manage");
  const canManageBackups = hasPermission(sessionUser, "backup:manage");
  const canTransferData = hasPermission(sessionUser, "data:transfer");
  const canAccessSettingsPage = isSuperAdmin || canManageSettings || canManageBackups || canTransferData;
  const [lowStockThreshold, setLowStockThreshold] = useState<number | "">(10);
  const [ttlockClientId, setTtlockClientId] = useState("");
  const [ttlockClientSecret, setTtlockClientSecret] = useState("");
  const [maxLoginDevices, setMaxLoginDevices] = useState<number | "">(2);
  const [allowGalleryUpload, setAllowGalleryUpload] = useState<boolean>(true);
  const [requireLoginForLightbox, setRequireLoginForLightbox] = useState<boolean>(false);
  const [gallerySortDesc, setGallerySortDesc] = useState<boolean>(true);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "error">("saved");
  const [isLoading, setIsLoading] = useState(true);
  const [isTesting, setIsTesting] = useState(false);
  const [isBackfillingThumbnails, setIsBackfillingThumbnails] = useState(false);
  const [thumbnailBackfillRemaining, setThumbnailBackfillRemaining] = useState<number | null>(null);

  const initialTab = (searchParams.get("tab") as ActiveTab) || (canManageSettings ? "general" : "data");
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);

  // Storage settings
  const [storageType, setStorageType] = useState<"local" | "minio">("local");
  const [minioEndpoint, setMinioEndpoint] = useState("");
  const [minioPort, setMinioPort] = useState<number | "">("");
  const [minioAccessKey, setMinioAccessKey] = useState("");
  const [minioSecretKey, setMinioSecretKey] = useState("");
  const [minioBucket, setMinioBucket] = useState("");
  const [minioUseSSL, setMinioUseSSL] = useState(true);
  const [minioPublicUrl, setMinioPublicUrl] = useState("");
  const [uploadConflictStrategy, setUploadConflictStrategy] = useState<"overwrite" | "rename" | "skip">("rename");
  const [shareExpireDuration, setShareExpireDuration] = useState<number | "">(1);
  const [shareExpireUnit, setShareExpireUnit] = useState<"minutes" | "hours" | "days">("hours");

  const lastSavedSettings = useRef<Record<string, unknown>>({});
  const isInitialized = useRef(false);

  const { showToast, updateToast, removeToast } = useToast();
  const { theme, setTheme } = useTheme();

  const testConnection = async () => {
    setIsTesting(true);
    try {
      const res = await fetch("/api/system/settings/test-storage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storageType,
          minioEndpoint,
          minioPort,
          minioAccessKey,
          minioSecretKey,
          minioBucket,
          minioUseSSL,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showToast(data.message || "连接测试成功", "success");
      } else {
        showToast(data.error || "连接测试失败", "error");
      }
    } catch {
      showToast("连接请求失败", "error");
    } finally {
      setIsTesting(false);
    }
  };

  const backfillGalleryThumbnails = useCallback(async () => {
    if (isBackfillingThumbnails) return;

    setIsBackfillingThumbnails(true);
    const toastId = showToast("开始补生成历史缩略图...", "info", 0);
    let totalGenerated = 0;
    let totalSkipped = 0;
    let totalFailed = 0;

    try {
      let remaining = 1;
      let lastRemaining = Number.POSITIVE_INFINITY;

      while (remaining > 0) {
        const res = await fetch("/api/gallery/thumbnails/backfill", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ limit: 60 }),
        });

        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "补生成失败");
        }

        const data = await res.json();
        totalGenerated += data.generated ?? 0;
        totalSkipped += data.skipped ?? 0;
        totalFailed += data.failed ?? 0;
        remaining = data.remaining ?? 0;
        setThumbnailBackfillRemaining(remaining);

        updateToast(
          toastId,
          `已处理 ${totalGenerated + totalSkipped + totalFailed} 张，新增缩略图 ${totalGenerated}，剩余 ${remaining}`,
          "info"
        );

        if ((data.processed ?? 0) === 0 || (remaining === lastRemaining && (data.generated ?? 0) === 0)) {
          break;
        }

        lastRemaining = remaining;
      }

      updateToast(
        toastId,
        `补齐完成，新增 ${totalGenerated} 张，跳过 ${totalSkipped} 张，失败 ${totalFailed} 张`,
        totalFailed > 0 ? "warning" : "success"
      );
      window.setTimeout(() => removeToast(toastId), 3000);
    } catch (error) {
      updateToast(
        toastId,
        error instanceof Error ? error.message : "历史缩略图补齐失败",
        "error"
      );
      window.setTimeout(() => removeToast(toastId), 4000);
    } finally {
      setIsBackfillingThumbnails(false);
    }
  }, [isBackfillingThumbnails, removeToast, showToast, updateToast]);

  const fetchThumbnailBackfillRemaining = useCallback(async () => {
    try {
      const res = await fetch("/api/gallery/thumbnails/backfill");
      if (!res.ok) {
        throw new Error("Failed to fetch thumbnail backfill count");
      }

      const data = await res.json();
      setThumbnailBackfillRemaining(data.remaining ?? 0);
    } catch {
      setThumbnailBackfillRemaining(null);
    }
  }, []);

  useEffect(() => {
    const initData = async () => {
      try {
        const [settingsRes, infoRes] = await Promise.all([
          fetch("/api/system/settings"),
          fetch("/api/system/info"),
        ]);

        if (settingsRes.ok) {
          const data = await settingsRes.json();
          setLowStockThreshold(data.lowStockThreshold);
          setTtlockClientId(data.ttlockClientId || "");
          setTtlockClientSecret(data.ttlockClientSecret || "");
          setMaxLoginDevices(data.maxLoginDevices ?? 2);
          setAllowGalleryUpload(data.allowGalleryUpload ?? true);
          setRequireLoginForLightbox(data.requireLoginForLightbox ?? false);
          setGallerySortDesc(data.gallerySortDesc ?? true);

          setStorageType(data.storageType || "local");
          setMinioEndpoint(data.minioEndpoint || "");
          setMinioPort(data.minioPort || "");
          setMinioAccessKey(data.minioAccessKey || "");
          setMinioSecretKey(data.minioSecretKey || "");
          setMinioBucket(data.minioBucket || "");
          setMinioUseSSL(data.minioUseSSL ?? true);
          setMinioPublicUrl(data.minioPublicUrl || "");
          setUploadConflictStrategy(data.uploadConflictStrategy || "rename");
          setShareExpireDuration(data.shareExpireDuration ?? 1);
          setShareExpireUnit(data.shareExpireUnit || "hours");

          lastSavedSettings.current = data;
        }

        if (infoRes.ok) {
          setSystemInfo(await infoRes.json());
        }
      } catch (error) {
        console.error("Failed to load settings:", error);
        showToast("加载配置失败", "error");
      } finally {
        setIsLoading(false);
        setTimeout(() => {
          isInitialized.current = true;
        }, 100);
      }
    };
    initData();
    void fetchThumbnailBackfillRemaining();
  }, [fetchThumbnailBackfillRemaining, showToast]);

  const saveSettings = useCallback(
    async (newSettings: Record<string, unknown>, options: { silent?: boolean } = {}) => {
      setSaveStatus("saving");

      const payload = {
        lowStockThreshold,
        ttlockRegion: "cn",
        ttlockClientId,
        ttlockClientSecret,
        maxLoginDevices,
        allowGalleryUpload,
        requireLoginForLightbox,
        gallerySortDesc,
        storageType,
        minioEndpoint,
        minioPort,
        minioAccessKey,
        minioSecretKey,
        minioBucket,
        minioUseSSL,
        minioPublicUrl,
        uploadConflictStrategy,
        shareExpireDuration,
        shareExpireUnit,
        ...newSettings,
      };

      try {
        const res = await fetch("/api/system/settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        if (res.ok) {
          setSaveStatus("saved");
          lastSavedSettings.current = { ...lastSavedSettings.current, ...payload };
          if (!options.silent) {
            showToast("系统设置已更新", "success");
          }
        } else {
          setSaveStatus("error");
          showToast("自动保存失败", "error");
        }
      } catch {
        setSaveStatus("error");
        showToast("自动保存失败", "error");
      }
    },
    [
      lowStockThreshold,
      ttlockClientId,
      ttlockClientSecret,
      maxLoginDevices,
      allowGalleryUpload,
      requireLoginForLightbox,
      gallerySortDesc,
      storageType,
      minioEndpoint,
      minioPort,
      minioAccessKey,
      minioSecretKey,
      minioBucket,
      minioUseSSL,
      minioPublicUrl,
      uploadConflictStrategy,
      shareExpireDuration,
      shareExpireUnit,
      showToast,
    ]
  );

  // Debounced save for text inputs
  useEffect(() => {
    if (!isInitialized.current) return;
    if (lowStockThreshold === lastSavedSettings.current.lowStockThreshold) return;

    const timer = setTimeout(() => {
      void saveSettings({ lowStockThreshold }, { silent: true });
    }, 800);

    return () => clearTimeout(timer);
  }, [lowStockThreshold, saveSettings]);

  useEffect(() => {
    if (!isInitialized.current) return;
    if (maxLoginDevices === lastSavedSettings.current.maxLoginDevices) return;

    const timer = setTimeout(() => {
      if (typeof maxLoginDevices === "number" && maxLoginDevices >= 1) {
        void saveSettings({ maxLoginDevices }, { silent: true });
      }
    }, 800);

    return () => clearTimeout(timer);
  }, [maxLoginDevices, saveSettings]);

  // Sync tab from URL if it changes while on page
  useEffect(() => {
    const tab = searchParams.get("tab") as ActiveTab | null;
    if (tab && ["general", "storage", "data", "system"].includes(tab)) {
      setActiveTab(tab);
    }
  }, [searchParams]);

  const tabs = useMemo<TabMeta[]>(() => {
    const nextTabs: TabMeta[] = [];

    if (canManageSettings) {
      nextTabs.push(
        { id: "general", label: "常规设置", icon: Zap, desc: "主题外观、门锁凭据与库存预警" },
        { id: "storage", label: "存储中心", icon: Database, desc: "文件驱动、对象存储与缩略图维护" }
      );
    }

    if (canManageBackups || canTransferData) {
      nextTabs.push({
        id: "data",
        label: canManageSettings ? "数据管理" : "备份与恢复",
        icon: ShieldCheck,
        desc: "访问趋势、业务策略与备份归档",
      });
    }

    if (canAccessSettingsPage) {
      nextTabs.push({
        id: "system",
        label: "关于系统",
        icon: Info,
        desc: "运行环境、技术底座与模块说明",
      });
    }

    return nextTabs;
  }, [canAccessSettingsPage, canManageBackups, canManageSettings, canTransferData]);

  useEffect(() => {
    if (tabs.length === 0) return;
    if (!tabs.some((tab) => tab.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [activeTab, tabs]);

  const toggleGalleryUpload = () => {
    const newValue = !allowGalleryUpload;
    setAllowGalleryUpload(newValue);
    void saveSettings({ allowGalleryUpload: newValue });
  };

  const toggleRequireLoginForLightbox = () => {
    const newValue = !requireLoginForLightbox;
    setRequireLoginForLightbox(newValue);
    void saveSettings({ requireLoginForLightbox: newValue });
  };

  if (isLoading) {
    return (
      <div className="flex h-[60dvh] items-center justify-center gap-2.5 text-sm font-medium text-muted-foreground">
        <Loader2 size={16} className="animate-spin" />
        <span>读取系统配置中...</span>
      </div>
    );
  }

  if (!canAccessSettingsPage || tabs.length === 0) {
    return (
      <div className="flex h-[60dvh] items-center justify-center">
        <div className="rounded-[28px] border border-black/[0.08] bg-white px-8 py-10 text-center dark:border-white/[0.08] dark:bg-[#111622]">
          <div className="text-lg font-black text-foreground">当前账号没有系统管理权限</div>
          <div className="mt-2 text-sm text-muted-foreground">
            需要被授予系统设置、备份管理或数据导入导出中的至少一项权限。
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 space-y-3.5 sm:space-y-5 overflow-x-hidden pb-12">
      {/* 1. 统一无图标大标题与状态操作栏 */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
              {canManageSettings ? "系统设置" : "系统工作台"}
            </h1>
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                saveStatus === "saving"
                  ? "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                  : saveStatus === "error"
                    ? "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    : "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              )}
            >
              {saveStatus === "saving" ? (
                <>
                  <Loader2 size={11} className="animate-spin" />
                  正在同步
                </>
              ) : saveStatus === "error" ? (
                <>
                  <AlertCircle size={11} />
                  同步异常
                </>
              ) : (
                <>
                  <ShieldCheck size={11} />
                  改动自动同步
                </>
              )}
            </span>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            {canManageSettings
              ? "集中管理外观主题、文件存储、备份归档与运行环境参数"
              : "仅展示当前账号已授权的系统备份与运维能力"}
          </p>
        </div>

        {canManageRoles && (
          <div
            className={cn(
              "grid gap-2 shrink-0 sm:flex sm:items-center",
              canManageMembers ? "grid-cols-2" : "grid-cols-1"
            )}
          >
            <Link
              href="/admin/roles"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10"
            >
              <ShieldAlert size={13} className="text-amber-500" />
              角色管理
            </Link>
            {canManageMembers && (
              <Link
                href="/admin/members"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10"
              >
                <Users size={13} className="text-sky-500" />
                成员管理
              </Link>
            )}
          </div>
        )}
      </div>

      {/* 2. 扁平直出单行圆胶囊分段页签栏 */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div
          className={cn(
            "grid gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] p-1 dark:border-white/[0.08] dark:bg-white/[0.04] sm:inline-flex",
            tabs.length === 1
              ? "grid-cols-1"
              : tabs.length === 2
                ? "grid-cols-2"
                : tabs.length === 3
                  ? "grid-cols-3"
                  : "grid-cols-4"
          )}
        >
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex h-8.5 sm:h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 sm:px-4 text-xs font-bold whitespace-nowrap transition-colors",
                  isActive
                    ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon size={14} className="hidden shrink-0 sm:block" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <span className="hidden text-xs text-muted-foreground lg:inline">
          {tabs.find((t) => t.id === activeTab)?.desc}
        </span>
      </div>

      {/* 3. 直出页签内容区（减少嵌套层级） */}
      <div className="min-w-0">
        {activeTab === "general" && (
          <GeneralTab
            theme={theme}
            setTheme={setTheme}
            lowStockThreshold={lowStockThreshold}
            setLowStockThreshold={setLowStockThreshold}
            ttlockClientId={ttlockClientId}
            setTtlockClientId={setTtlockClientId}
            ttlockClientSecret={ttlockClientSecret}
            setTtlockClientSecret={setTtlockClientSecret}
            saveSettings={saveSettings}
          />
        )}

        {activeTab === "storage" && (
          <StorageTab
            storageType={storageType}
            setStorageType={setStorageType}
            uploadConflictStrategy={uploadConflictStrategy}
            setUploadConflictStrategy={setUploadConflictStrategy}
            minioEndpoint={minioEndpoint}
            setMinioEndpoint={setMinioEndpoint}
            minioPort={minioPort}
            setMinioPort={setMinioPort}
            minioAccessKey={minioAccessKey}
            setMinioAccessKey={setMinioAccessKey}
            minioSecretKey={minioSecretKey}
            setMinioSecretKey={setMinioSecretKey}
            minioBucket={minioBucket}
            setMinioBucket={setMinioBucket}
            minioUseSSL={minioUseSSL}
            setMinioUseSSL={setMinioUseSSL}
            minioPublicUrl={minioPublicUrl}
            setMinioPublicUrl={setMinioPublicUrl}
            testConnection={testConnection}
            isTesting={isTesting}
            backfillGalleryThumbnails={backfillGalleryThumbnails}
            isBackfillingThumbnails={isBackfillingThumbnails}
            thumbnailBackfillRemaining={thumbnailBackfillRemaining}
            saveSettings={saveSettings}
          />
        )}

        {activeTab === "data" && (
          <DataTab
            allowGalleryUpload={allowGalleryUpload}
            maxLoginDevices={maxLoginDevices}
            setMaxLoginDevices={setMaxLoginDevices}
            toggleGalleryUpload={toggleGalleryUpload}
            requireLoginForLightbox={requireLoginForLightbox}
            toggleRequireLoginForLightbox={toggleRequireLoginForLightbox}
            gallerySortDesc={gallerySortDesc}
            setGallerySortDesc={setGallerySortDesc}
            shareExpireDuration={shareExpireDuration}
            setShareExpireDuration={setShareExpireDuration}
            shareExpireUnit={shareExpireUnit}
            setShareExpireUnit={setShareExpireUnit}
            saveSettings={saveSettings}
            mode={canManageSettings ? "full" : "backup_only"}
            canManageDangerZone={canManageBackups || canTransferData}
          />
        )}

        {activeTab === "system" && <SystemTab systemInfo={systemInfo} />}
      </div>
    </div>
  );
}
