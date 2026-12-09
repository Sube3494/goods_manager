"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  Battery,
  BatteryLow,
  Check,
  ChevronDown,
  Copy,
  Cpu,
  DoorOpen,
  ExternalLink,
  Fingerprint,
  KeyRound,
  Layers,
  Loader2,
  LockKeyhole,
  LockKeyholeOpen,
  QrCode,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Timer,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { format } from "date-fns";
import { useToast } from "@/components/ui/Toast";
import { DatePicker } from "@/components/ui/DatePicker";
import { TimePicker } from "@/components/ui/TimePicker";
import { useUser } from "@/hooks/useUser";
import { hasPermission, type SessionUser } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import type {
  TTLockIntegrationConfigPublic,
  TTLockLockDetail,
  TTLockLockSummary,
  TTLockRegion,
} from "@/lib/types";

type ConfigForm = {
  region: TTLockRegion;
  clientId: string;
  clientSecret: string;
  username: string;
  password: string;
  defaultLockId: string;
};

type LocksResponse = {
  locks: TTLockLockSummary[];
  config: TTLockIntegrationConfigPublic;
};

type LockStatusFilter = "all" | "online" | "offline" | "lowBattery";

const SURFACE_CARD_CLASS =
  "rounded-[28px] border border-black/8 bg-white shadow-xs dark:border-white/10 dark:bg-[#111622]";

function isTTLockAuthExpiredMessage(message: string) {
  return /授权已失效|refresh[_ ]token|invalid refresh/i.test(message);
}

function getDefaultForm(): ConfigForm {
  return {
    region: "cn",
    clientId: "",
    clientSecret: "",
    username: "",
    password: "",
    defaultLockId: "",
  };
}

function toForm(config: TTLockIntegrationConfigPublic): ConfigForm {
  return {
    region: config.region,
    clientId: config.clientId || "",
    clientSecret: config.clientSecret || "",
    username: config.username || "",
    password: "",
    defaultLockId: config.defaultLockId ? String(config.defaultLockId) : "",
  };
}

function formatTime(value?: string | null) {
  if (!value) return "未记录";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "未记录";
  return date.toLocaleString("zh-CN", { hour12: false });
}

function formatBattery(value?: number | null) {
  if (!Number.isFinite(Number(value))) return "--";
  return `${Number(value)}%`;
}

function isLowBattery(value?: number | null) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 && numeric <= 20;
}

function testBitFromHex(hexStr: string | null | undefined, bitIndex: number): boolean {
  if (!hexStr) return false;
  try {
    const bigNum = BigInt(`0x${hexStr}`);
    const mask = BigInt(1) << BigInt(bitIndex);
    return (bigNum & mask) !== BigInt(0);
  } catch {
    return false;
  }
}

function getLockConnectionStatus(
  lock?: { featureValue?: string | null; hasGateway?: boolean | null; isOnline?: boolean | null } | null
) {
  if (!lock) {
    return {
      type: "未知",
      online: false,
      label: "未知",
      colorClass: "text-muted-foreground",
    };
  }
  const isWifiSupported = testBitFromHex(lock.featureValue, 56);
  if (isWifiSupported) {
    const isOnline = Boolean(lock.hasGateway) || lock.isOnline === true;
    return {
      type: "WiFi锁",
      online: isOnline,
      label: isOnline ? "WiFi在线" : "WiFi离线",
      colorClass: isOnline
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-muted-foreground",
    };
  }
  const isOnline = Boolean(lock.hasGateway) || lock.isOnline === true;
  return {
    type: lock.hasGateway ? "网关锁" : "蓝牙锁",
    online: isOnline,
    label: lock.hasGateway ? "网关在线" : "仅蓝牙",
    colorClass: lock.hasGateway
      ? "text-emerald-600 dark:text-emerald-400"
      : "text-muted-foreground",
  };
}

function ConfigModal({
  config,
  form,
  setForm,
  isEditingPassword,
  setIsEditingPassword,
  isConnecting,
  hasSystemCredentials,
  onConnect,
  onClose,
}: {
  config: TTLockIntegrationConfigPublic | null;
  form: ConfigForm;
  setForm: React.Dispatch<React.SetStateAction<ConfigForm>>;
  isEditingPassword: boolean;
  setIsEditingPassword: (next: boolean) => void;
  isConnecting: boolean;
  hasSystemCredentials: boolean;
  onConnect: () => Promise<boolean>;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isConnecting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isConnecting, onClose]);

  if (typeof document === "undefined") return null;

  const passwordDisplayValue = isEditingPassword
    ? form.password
    : form.password || (config?.hasPassword ? "********" : "");

  return createPortal(
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-4">
      <div
        className="absolute inset-0 bg-black/55 animate-modal-overlay"
        onClick={() => {
          if (!isConnecting) onClose();
        }}
      />
      <div className="relative flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        {/* 顶栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <KeyRound size={17} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-[16px] font-bold tracking-tight text-foreground">TTLock 账号授权</h2>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold",
                    config?.linked
                      ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "border-black/10 bg-black/[0.03] text-muted-foreground dark:border-white/12 dark:bg-white/[0.05]"
                  )}
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      config?.linked ? "bg-emerald-500" : "bg-muted-foreground/60"
                    )}
                  />
                  {config?.linked ? "已连接" : "未连接"}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                配置云端接口账号密码以同步门锁设备与远程指令权限
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isConnecting}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
          >
            <X size={16} />
          </button>
        </div>

        {/* 内容区 */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 custom-scrollbar sm:px-6">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground">TTLock App 账号</span>
              <input
                value={form.username}
                onChange={(event) =>
                  setForm((current) => ({ ...current, username: event.target.value }))
                }
                placeholder="请输入手机号或邮箱"
                className="h-11 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-sky-500/45 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground">TTLock App 密码</span>
              <input
                type={isEditingPassword || !config?.hasPassword ? "password" : "text"}
                value={passwordDisplayValue}
                onFocus={() => {
                  if (!isEditingPassword) {
                    setIsEditingPassword(true);
                    if (!form.password) {
                      setForm((current) => ({ ...current, password: "" }));
                    }
                  }
                }}
                onBlur={() => {
                  if (!form.password && config?.hasPassword) {
                    setIsEditingPassword(false);
                  }
                }}
                onChange={(event) => {
                  if (!isEditingPassword) {
                    setIsEditingPassword(true);
                  }
                  setForm((current) => ({ ...current, password: event.target.value }));
                }}
                placeholder={config?.hasPassword ? "保持空值则沿用原密码" : "请输入密码"}
                className="h-11 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-sky-500/45 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
              />
            </label>
          </div>

          <p className="rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5 text-xs leading-5 text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03]">
            {!hasSystemCredentials
              ? "TTLock 接口区域、应用 ID 和应用密钥由系统统一配置，请先在系统设置中完善后再登录。"
              : config?.linked
                ? "当前已授权连接 TTLock 账号；如需拉取最新绑定的门锁设备，可直接点击下方刷新授权。"
                : "填写账号密码后点击登录，密码将在服务端加密并转换为 MD5 安全保存。"}
          </p>

          {config?.lastTokenError ? (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold leading-5 text-rose-600 dark:text-rose-400">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>上次授权失败：{config.lastTokenError}</span>
            </div>
          ) : null}

          {/* 授权元信息三列轻参条 */}
          <div className="grid grid-cols-1 divide-y divide-black/[0.06] rounded-2xl border border-black/[0.07] bg-black/[0.02] dark:divide-white/[0.07] dark:border-white/[0.08] dark:bg-white/[0.03] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="px-3.5 py-3">
              <div className="text-[11px] font-medium text-muted-foreground">TTLock 用户 ID</div>
              <div className="mt-1 truncate font-mono text-xs font-bold tabular-nums text-foreground">
                {config?.ttlockUserId || "未获取"}
              </div>
            </div>
            <div className="px-3.5 py-3">
              <div className="text-[11px] font-medium text-muted-foreground">令牌到期</div>
              <div className="mt-1 truncate font-mono text-xs font-bold tabular-nums text-foreground">
                {formatTime(config?.accessTokenExpiresAt)}
              </div>
            </div>
            <div className="px-3.5 py-3">
              <div className="text-[11px] font-medium text-muted-foreground">最近授权</div>
              <div className="mt-1 truncate font-mono text-xs font-bold tabular-nums text-foreground">
                {formatTime(config?.lastAuthorizedAt)}
              </div>
            </div>
          </div>
        </div>

        {/* 底栏 */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isConnecting}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/12 dark:hover:bg-white/[0.06]"
          >
            关闭
          </button>
          <button
            type="button"
            onClick={async () => {
              if (isConnecting || !hasSystemCredentials) return;
              const ok = await onConnect();
              if (ok) onClose();
            }}
            disabled={isConnecting || !hasSystemCredentials}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black"
          >
            {isConnecting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            <span>
              {!hasSystemCredentials
                ? "请先配置系统参数"
                : config?.linked
                  ? "刷新授权并同步"
                  : "登录并获取门锁"}
            </span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function QrPreviewModal({
  lock,
  scanUrl,
  onCopyUrl,
  onClose,
}: {
  lock: TTLockLockSummary;
  scanUrl: string;
  onCopyUrl: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-4">
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={onClose} />
      <div className="relative w-full max-w-sm overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content">
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <QrCode size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-[16px] font-bold tracking-tight text-foreground">
                {lock.lockAlias || lock.lockName}
              </h3>
              <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
                ID {lock.lockId} · 扫码极速开门
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-black/[0.02] text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
          >
            <X size={16} />
          </button>
        </div>

        {/* 二维码主体 */}
        <div className="px-5 py-5 sm:px-6">
          <div className="mx-auto flex aspect-square max-w-[260px] items-center justify-center rounded-2xl border border-black/10 bg-white p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${encodeURIComponent(scanUrl)}`}
              alt="扫码开锁二维码"
              className="h-full w-full rounded-lg object-contain"
            />
          </div>

          <p className="mt-4 text-center text-xs leading-5 text-muted-foreground">
            支持微信或手机扫码进入安全验证页，输入订单号或手机号后四位即可远程开门。
          </p>
        </div>

        {/* 底栏 */}
        <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <a
            href={scanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-foreground transition-colors hover:bg-black/[0.04] dark:border-white/12 dark:hover:bg-white/[0.06]"
          >
            <ExternalLink size={14} />
            <span>打开预览</span>
          </a>
          <button
            type="button"
            onClick={onCopyUrl}
            className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
          >
            <Copy size={14} />
            <span>复制链接</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function DoorLocksPage() {
  const { user, isLoading: userLoading } = useUser();
  const { showToast } = useToast();
  const canManage = hasPermission(user as SessionUser | null, "door-locks:manage");
  const hasAutoLoadedLocksRef = useRef(false);

  const [config, setConfig] = useState<TTLockIntegrationConfigPublic | null>(null);
  const [form, setForm] = useState<ConfigForm>(getDefaultForm);
  const [isLoadingConfig, setIsLoadingConfig] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);

  const [isLoadingLocks, setIsLoadingLocks] = useState(false);
  const [locks, setLocks] = useState<TTLockLockSummary[]>([]);
  const [lockAliasFilter, setLockAliasFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<LockStatusFilter>("all");

  const [selectedLockId, setSelectedLockId] = useState<number | null>(null);
  const [lockDetail, setLockDetail] = useState<TTLockLockDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [isConfiguringPassageMode, setIsConfiguringPassageMode] = useState(false);
  const [isSyncingBattery, setIsSyncingBattery] = useState(false);
  const [isSettingAutoLock, setIsSettingAutoLock] = useState(false);
  const [showAutoLockSelector, setShowAutoLockSelector] = useState(false);
  const [isCustomAutoLock, setIsCustomAutoLock] = useState(false);
  const [customAutoLockSec, setCustomAutoLockSec] = useState("");

  const [isGeneratingPwd, setIsGeneratingPwd] = useState(false);
  const [generatedPwd, setGeneratedPwd] = useState("");
  const [pwdDurationType, setPwdDurationType] = useState<"1h" | "24h" | "3d" | "custom">("1h");
  const [pwdCustomStartDate, setPwdCustomStartDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [pwdCustomStartTime, setPwdCustomStartTime] = useState("14:00");
  const [pwdCustomEndDate, setPwdCustomEndDate] = useState(() =>
    format(new Date(Date.now() + 24 * 60 * 60 * 1000), "yyyy-MM-dd")
  );
  const [pwdCustomEndTime, setPwdCustomEndTime] = useState("12:00");
  const [pwdMode, setPwdMode] = useState<"offline" | "custom">("offline");
  const [customPwdVal, setCustomPwdVal] = useState("");
  const [customPwdName, setCustomPwdName] = useState("");
  const [customPwdIsPermanent, setCustomPwdIsPermanent] = useState(true);
  const [customPwdStartDate, setCustomPwdStartDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [customPwdStartTime, setCustomPwdStartTime] = useState("14:00");
  const [customPwdEndDate, setCustomPwdEndDate] = useState(() =>
    format(new Date(Date.now() + 24 * 60 * 60 * 1000), "yyyy-MM-dd")
  );
  const [customPwdEndTime, setCustomPwdEndTime] = useState("12:00");
  const [isAddingCustomPwd, setIsAddingCustomPwd] = useState(false);
  const [isEditingPassword, setIsEditingPassword] = useState(false);
  const [qrPreviewLock, setQrPreviewLock] = useState<TTLockLockSummary | null>(null);

  const hasSystemCredentials = Boolean(config?.usesSystemCredentials);

  const getScanUnlockUrl = useCallback((lock: Pick<TTLockLockSummary, "lockId" | "scanUnlockToken">) => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/door-locks/scan-unlock?lockId=${lock.lockId}&token=${lock.scanUnlockToken || ""}`;
  }, []);

  const syncConfig = useCallback((next: TTLockIntegrationConfigPublic) => {
    setConfig(next);
    setForm((current) => ({
      ...current,
      ...toForm(next),
      password: "",
    }));
    setIsEditingPassword(false);
  }, []);

  const loadConfig = useCallback(async () => {
    setIsLoadingConfig(true);
    try {
      const response = await fetch("/api/ttlock/config", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error || "加载 TTLock 配置失败");
      }
      syncConfig(data as TTLockIntegrationConfigPublic);
    } catch (error) {
      console.error("Failed to load TTLock config:", error);
      showToast(error instanceof Error ? error.message : "加载 TTLock 配置失败", "error");
    } finally {
      setIsLoadingConfig(false);
    }
  }, [showToast, syncConfig]);

  const loadLockDetail = useCallback(
    async (lockId: number) => {
      setIsLoadingDetail(true);
      try {
        const response = await fetch(`/api/ttlock/locks/${lockId}`, { cache: "no-store" });
        const data = (await response.json()) as { lock?: TTLockLockDetail; error?: string };
        if (!response.ok) {
          throw new Error(data?.error || "加载门锁详情失败");
        }
        setSelectedLockId(lockId);
        setLockDetail(data.lock || null);
      } catch (error) {
        console.error("Failed to load TTLock lock detail:", error);
        showToast(error instanceof Error ? error.message : "加载门锁详情失败", "error");
      } finally {
        setIsLoadingDetail(false);
      }
    },
    [showToast]
  );

  const loadLocks = useCallback(
    async (lockIdToKeep?: number | null) => {
      setIsLoadingLocks(true);
      try {
        const response = await fetch("/api/ttlock/locks", { cache: "no-store" });
        const data = (await response.json()) as LocksResponse & { error?: string };
        if (!response.ok) {
          if (data.config) {
            syncConfig(data.config);
          }
          throw new Error(data?.error || "加载门锁列表失败");
        }

        const nextLocks = Array.isArray(data.locks) ? data.locks : [];
        setLocks(nextLocks);
        syncConfig(data.config);

        const nextSelected =
          lockIdToKeep ||
          selectedLockId ||
          data.config.defaultLockId ||
          nextLocks[0]?.lockId ||
          null;

        setSelectedLockId(nextSelected);
        if (nextSelected) {
          void loadLockDetail(nextSelected);
        } else {
          setLockDetail(null);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "加载门锁列表失败";
        if (!isTTLockAuthExpiredMessage(message)) {
          console.error("Failed to load TTLock locks:", error);
        }
        showToast(message, "error");
      } finally {
        setIsLoadingLocks(false);
      }
    },
    [loadLockDetail, selectedLockId, showToast, syncConfig]
  );

  useEffect(() => {
    if (!canManage) {
      setIsLoadingConfig(false);
      return;
    }
    void loadConfig();
  }, [canManage, loadConfig]);

  useEffect(() => {
    if (!canManage || isLoadingConfig || !config?.linked || hasAutoLoadedLocksRef.current) {
      return;
    }
    hasAutoLoadedLocksRef.current = true;
    void loadLocks(config.defaultLockId || null);
  }, [canManage, config?.defaultLockId, config?.linked, isLoadingConfig, loadLocks]);

  const handleConnect = async (): Promise<boolean> => {
    setIsConnecting(true);
    try {
      const saveResponse = await fetch("/api/ttlock/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          region: form.region,
          clientId: form.clientId,
          clientSecret: form.clientSecret,
          username: form.username,
          password: form.password,
          defaultLockId: Number(form.defaultLockId || 0) || null,
        }),
      });
      const saveData = await saveResponse.json();
      if (!saveResponse.ok) {
        throw new Error(saveData?.error || "保存 TTLock 配置失败");
      }
      syncConfig(saveData as TTLockIntegrationConfigPublic);

      const response = await fetch("/api/ttlock/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "authorize" }),
      });
      const data = (await response.json()) as {
        config?: TTLockIntegrationConfigPublic;
        error?: string;
      };
      if (!response.ok || !data.config) {
        throw new Error(data?.error || "TTLock 登录失败");
      }
      syncConfig(data.config);
      showToast("TTLock 登录成功并获取门锁", "success");
      await loadLocks(data.config.defaultLockId || selectedLockId);
      return true;
    } catch (error) {
      console.error("Failed to connect TTLock:", error);
      showToast(error instanceof Error ? error.message : "TTLock 登录失败", "error");
      return false;
    } finally {
      setIsConnecting(false);
    }
  };

  const handleToggleExpandLock = (lockId: number) => {
    if (selectedLockId === lockId) {
      setSelectedLockId(null);
      setLockDetail(null);
      setGeneratedPwd("");
      setShowAutoLockSelector(false);
      setIsCustomAutoLock(false);
      return;
    }
    setGeneratedPwd("");
    setShowAutoLockSelector(false);
    setIsCustomAutoLock(false);
    setCustomAutoLockSec("");
    void loadLockDetail(lockId);
  };

  const handleUnlock = async (lockId: number) => {
    setIsUnlocking(true);
    try {
      const response = await fetch(`/api/ttlock/locks/${lockId}/unlock`, {
        method: "POST",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data?.error || "远程开锁失败");
      }
      showToast("远程开锁指令已发送", "success");
      await loadLockDetail(lockId);
    } catch (error) {
      console.error("Failed to unlock TTLock lock:", error);
      showToast(error instanceof Error ? error.message : "远程开锁失败", "error");
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleTogglePassageMode = async (
    lockId: number,
    currentMode: number | null | undefined
  ) => {
    setIsConfiguringPassageMode(true);
    const nextMode = currentMode === 1 ? 2 : 1;
    try {
      const response = await fetch(`/api/ttlock/locks/${lockId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passageMode: nextMode }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data?.error || "配置常开模式失败");
      }
      showToast(
        nextMode === 1 ? "常开模式已开启（全天生效）" : "常开模式已关闭（已恢复自动关锁）",
        "success"
      );
      await loadLockDetail(lockId);
    } catch (error) {
      console.error("Failed to config TTLock passage mode:", error);
      showToast(error instanceof Error ? error.message : "配置常开模式失败", "error");
    } finally {
      setIsConfiguringPassageMode(false);
    }
  };

  const handleSyncBattery = async (lockId: number) => {
    setIsSyncingBattery(true);
    try {
      const response = await fetch(`/api/ttlock/locks/${lockId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "syncBattery" }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data?.error || "同步电量失败");
      }
      showToast("门锁电量已校准并同步", "success");
      await loadLockDetail(lockId);
    } catch (error) {
      console.error("Failed to sync TTLock battery:", error);
      showToast(error instanceof Error ? error.message : "同步电量失败", "error");
    } finally {
      setIsSyncingBattery(false);
    }
  };

  const handleSetAutoLockTime = async (lockId: number, seconds: number) => {
    setIsSettingAutoLock(true);
    try {
      const response = await fetch(`/api/ttlock/locks/${lockId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "setAutoLockTime", seconds }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data?.error || "设置自动锁门时间失败");
      }
      showToast(
        seconds === 0 ? "已成功禁用自动锁门" : `自动锁门时间已设为 ${seconds} 秒`,
        "success"
      );
      setShowAutoLockSelector(false);
      setIsCustomAutoLock(false);
      await loadLockDetail(lockId);
    } catch (error) {
      console.error("Failed to set TTLock auto lock time:", error);
      showToast(error instanceof Error ? error.message : "设置自动锁门时间失败", "error");
    } finally {
      setIsSettingAutoLock(false);
    }
  };

  const handleGeneratePwd = async (lockId: number, keyboardPwdVersion: number) => {
    setIsGeneratingPwd(true);
    setGeneratedPwd("");

    let startDate = Date.now();
    let endDate = startDate;

    if (pwdDurationType === "1h") {
      endDate = startDate + 60 * 60 * 1000;
    } else if (pwdDurationType === "24h") {
      endDate = startDate + 24 * 60 * 60 * 1000;
    } else if (pwdDurationType === "3d") {
      endDate = startDate + 3 * 24 * 60 * 60 * 1000;
    } else {
      const startMs =
        pwdCustomStartDate && pwdCustomStartTime
          ? new Date(`${pwdCustomStartDate}T${pwdCustomStartTime}:00`).getTime()
          : 0;
      const endMs =
        pwdCustomEndDate && pwdCustomEndTime
          ? new Date(`${pwdCustomEndDate}T${pwdCustomEndTime}:00`).getTime()
          : 0;
      if (!startMs || !endMs || startMs >= endMs) {
        showToast("自定义起止时间无效", "error");
        setIsGeneratingPwd(false);
        return;
      }
      startDate = startMs;
      endDate = endMs;
    }

    try {
      const response = await fetch(`/api/ttlock/locks/${lockId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "getKeyboardPwd",
          keyboardPwdVersion,
          keyboardPwdType: 3,
          startDate,
          endDate,
        }),
      });
      const data = (await response.json()) as { error?: string; keyboardPwd?: string };
      if (!response.ok) {
        throw new Error(data?.error || "生成临时密码失败");
      }
      if (data.keyboardPwd) {
        setGeneratedPwd(data.keyboardPwd);
        showToast("临时开锁密码生成成功", "success");
      }
    } catch (error) {
      console.error("Failed to generate keyboard pwd:", error);
      showToast(error instanceof Error ? error.message : "生成临时密码失败", "error");
    } finally {
      setIsGeneratingPwd(false);
    }
  };

  const handleSendCustomPwd = async (lockId: number) => {
    if (!/^\d{4,9}$/.test(customPwdVal)) {
      showToast("自定义密码必须为 4 到 9 位纯数字", "error");
      return;
    }

    setIsAddingCustomPwd(true);

    let startDate = Date.now();
    let endDate = startDate;

    if (!customPwdIsPermanent) {
      const startMs =
        customPwdStartDate && customPwdStartTime
          ? new Date(`${customPwdStartDate}T${customPwdStartTime}:00`).getTime()
          : 0;
      const endMs =
        customPwdEndDate && customPwdEndTime
          ? new Date(`${customPwdEndDate}T${customPwdEndTime}:00`).getTime()
          : 0;
      if (!startMs || !endMs || startMs >= endMs) {
        showToast("自定义起止时间无效", "error");
        setIsAddingCustomPwd(false);
        return;
      }
      startDate = startMs;
      endDate = endMs;
    }

    try {
      const response = await fetch(`/api/ttlock/locks/${lockId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "addCustomKeyboardPwd",
          keyboardPwd: customPwdVal,
          keyboardPwdName: customPwdName || "自定义下发密码",
          isPermanent: customPwdIsPermanent,
          startDate,
          endDate,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data?.error || "远程下发自定义密码失败");
      }
      showToast("自定义密码已成功通过网关写入门锁", "success");
      setCustomPwdVal("");
      setCustomPwdName("");
    } catch (error) {
      console.error("Failed to add custom keyboard pwd:", error);
      showToast(error instanceof Error ? error.message : "远程下发自定义密码失败", "error");
    } finally {
      setIsAddingCustomPwd(false);
    }
  };

  const stats = useMemo(() => {
    const total = locks.length;
    let onlineCount = 0;
    let lowBatteryCount = 0;
    let batterySum = 0;
    let batteryValidCount = 0;

    for (const lock of locks) {
      if (getLockConnectionStatus(lock).online) {
        onlineCount += 1;
      }
      if (isLowBattery(lock.electricQuantity)) {
        lowBatteryCount += 1;
      }
      const numericBattery = Number(lock.electricQuantity);
      if (Number.isFinite(numericBattery) && numericBattery >= 0) {
        batterySum += numericBattery;
        batteryValidCount += 1;
      }
    }

    const offlineCount = Math.max(0, total - onlineCount);
    const onlineRate = total > 0 ? Math.round((onlineCount / total) * 100) : 0;
    const avgBattery = batteryValidCount > 0 ? Math.round(batterySum / batteryValidCount) : null;

    return {
      total,
      onlineCount,
      offlineCount,
      lowBatteryCount,
      onlineRate,
      avgBattery,
    };
  }, [locks]);

  const statusTabs = useMemo(
    () => [
      { id: "all" as const, label: "全部", count: stats.total },
      { id: "online" as const, label: "在线", count: stats.onlineCount },
      { id: "offline" as const, label: "离线", count: stats.offlineCount },
      { id: "lowBattery" as const, label: "低电量", count: stats.lowBatteryCount },
    ],
    [stats]
  );

  const filteredLocks = useMemo(() => {
    const query = lockAliasFilter.trim().toLowerCase();
    return locks.filter((lock) => {
      const status = getLockConnectionStatus(lock);
      if (statusFilter === "online" && !status.online) return false;
      if (statusFilter === "offline" && status.online) return false;
      if (statusFilter === "lowBattery" && !isLowBattery(lock.electricQuantity)) return false;

      if (!query) return true;
      const haystack = `${lock.lockAlias || ""} ${lock.lockName || ""} ${lock.lockId}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [lockAliasFilter, locks, statusFilter]);

  if (userLoading || isLoadingConfig) {
    return (
      <div className="flex h-[60dvh] items-center justify-center text-sm text-muted-foreground">
        <Loader2 size={18} className="mr-2 animate-spin" />
        读取门锁配置中...
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="flex h-[60dvh] items-center justify-center">
        <div className="text-center">
          <div className="text-lg font-black text-foreground">当前账号没有门锁管理权限</div>
          <div className="mt-2 text-sm text-muted-foreground">
            需要系统设置权限后才能配置 TTLock 与执行远程开锁。
          </div>
        </div>
      </div>
    );
  }

  const hasAuthAttention = !config?.linked || Boolean(config?.lastTokenError) || !hasSystemCredentials;

  return (
    <div className="space-y-4 pb-20 sm:space-y-5">
      {/* 1. 统一无图标大标题 + 操作栏（移动端同排紧凑呈现） */}
      <div className="flex items-center justify-between gap-2.5 sm:gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
            门锁管理
          </h1>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-[13px]">
            监测 TTLock 智能门锁在线状态、离线密码与远程开门
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setIsConfigModalOpen(true)}
            title="账号配置"
            aria-label="账号配置"
            className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white text-xs font-bold text-foreground transition-colors hover:bg-black/[0.03] dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] sm:h-10 sm:w-auto sm:px-4"
          >
            <Settings2 size={15} className="shrink-0 text-muted-foreground sm:h-3.5 sm:w-3.5" />
            <span className="hidden sm:inline">账号配置</span>
            {hasAuthAttention ? (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-background" />
            ) : null}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!config?.linked) {
                setIsConfigModalOpen(true);
                return;
              }
              void loadLocks();
            }}
            disabled={isLoadingLocks}
            className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-3.5 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black sm:h-10 sm:px-4.5"
          >
            {isLoadingLocks ? (
              <Loader2 size={13.5} className="shrink-0 animate-spin" />
            ) : (
              <RefreshCw size={13.5} className="shrink-0" />
            )}
            <span>{config?.linked ? "同步门锁" : "授权连接"}</span>
          </button>
        </div>
      </div>

      {/* 2. 旗舰门锁概况 Hero 卡片（移动端紧凑高密度排版） */}
      <section className={cn(SURFACE_CARD_CLASS, "p-4 sm:p-6")}>
        <div className="flex items-center justify-between gap-2 pb-3 sm:pb-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-foreground">设备概况</span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              在线 {stats.onlineCount} / {stats.total}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsConfigModalOpen(true)}
            className={cn(
              "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors sm:px-3",
              config?.linked && !config?.lastTokenError
                ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"
                : "border-rose-500/20 bg-rose-500/10 text-rose-600 hover:bg-rose-500/15 dark:text-rose-400"
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                config?.linked && !config?.lastTokenError ? "bg-emerald-500" : "bg-rose-500"
              )}
            />
            <span>
              {config?.lastTokenError
                ? "授权异常"
                : config?.linked
                  ? "TTLock 已连接"
                  : "未授权连接"}
            </span>
          </button>
        </div>

        <div className="grid gap-3 lg:grid-cols-[240px_1fr] lg:items-center lg:gap-4">
          {/* 左侧主指标 + 在线率进度条（移动端横向并排省高度） */}
          <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-stretch lg:justify-between lg:gap-0">
            <div className="shrink-0">
              <div className="text-[11px] font-medium text-muted-foreground sm:text-xs">接入智能门锁</div>
              <div className="mt-1 flex items-baseline gap-1 sm:mt-1.5 sm:gap-1.5">
                <span className="font-mono text-3xl font-black leading-none tracking-tight tabular-nums text-foreground sm:text-4xl">
                  {stats.total}
                </span>
                <span className="text-xs font-semibold text-muted-foreground">台</span>
              </div>
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:mt-4 lg:flex-row lg:items-center lg:gap-3">
              <div className="flex items-center justify-between lg:hidden">
                <span className="text-[10.5px] text-muted-foreground">设备在线率</span>
                <span className="font-mono text-[11px] font-bold tabular-nums text-sky-600 dark:text-sky-400">
                  {stats.onlineRate}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08] lg:flex-1">
                <div
                  className="h-full rounded-full bg-sky-500 transition-[width] duration-300"
                  style={{ width: `${stats.onlineRate}%` }}
                />
              </div>
              <span className="hidden shrink-0 font-mono text-[11px] font-bold tabular-nums text-sky-600 dark:text-sky-400 lg:inline">
                在线 {stats.onlineRate}%
              </span>
            </div>
          </div>

          {/* 右侧三栏细线分割数据带 */}
          <div className="grid grid-cols-2 divide-y divide-black/[0.06] rounded-2xl border border-black/[0.06] bg-black/[0.015] dark:divide-white/[0.06] dark:border-white/[0.07] dark:bg-white/[0.02] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="px-3 py-2.5 sm:px-5 sm:py-4">
              <div className="text-[11px] font-medium text-muted-foreground sm:text-xs">在线 / 离线</div>
              <div className="mt-1 flex items-baseline gap-1 font-mono text-xl font-black leading-none tabular-nums sm:mt-1.5 sm:gap-1.5 sm:text-2xl">
                <span className="text-emerald-600 dark:text-emerald-400">{stats.onlineCount}</span>
                <span className="text-xs font-semibold text-muted-foreground/50 sm:text-sm">/</span>
                <span className="text-muted-foreground">{stats.offlineCount}</span>
              </div>
              <div className="mt-1.5 hidden text-[11px] text-muted-foreground sm:block">
                {stats.onlineCount > 0 ? "支持实时远程开锁与下发密码" : "离线设备仍可用离线键盘密码"}
              </div>
            </div>

            <div className="border-l border-black/[0.06] px-3 py-2.5 dark:border-white/[0.06] sm:border-l-0 sm:px-5 sm:py-4">
              <div className="text-[11px] font-medium text-muted-foreground sm:text-xs">低电量预警</div>
              <div className="mt-1 flex items-baseline gap-1 font-mono text-xl font-black leading-none tabular-nums sm:mt-1.5 sm:text-2xl">
                <span
                  className={
                    stats.lowBatteryCount > 0
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-foreground"
                  }
                >
                  {stats.lowBatteryCount}
                </span>
                <span className="text-[11px] font-semibold text-muted-foreground sm:text-xs">台</span>
                {stats.avgBattery !== null ? (
                  <span className="ml-auto font-mono text-[10.5px] font-medium text-muted-foreground sm:hidden">
                    均值 {stats.avgBattery}%
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 hidden font-mono text-[11px] tabular-nums text-muted-foreground sm:block">
                {stats.avgBattery !== null
                  ? `平均电量 ${stats.avgBattery}% · 阈值 ≤20%`
                  : "暂无电量采样数据"}
              </div>
            </div>

            <div className="col-span-2 flex items-center justify-between gap-2 px-3 py-2.5 sm:col-span-1 sm:block sm:px-5 sm:py-4">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-muted-foreground sm:text-xs">云端授权账号</div>
                <div className="mt-0.5 truncate font-mono text-sm font-black leading-snug text-foreground sm:mt-1.5 sm:text-base">
                  {config?.username || "未绑定账号"}
                </div>
              </div>
              <div className="shrink-0 truncate font-mono text-[10.5px] tabular-nums text-muted-foreground sm:mt-1.5 sm:text-[11px]">
                {config?.linked
                  ? `到期 ${formatTime(config?.accessTokenExpiresAt)}`
                  : !hasSystemCredentials
                    ? "待配系统参数"
                    : "点击配置授权"}
              </div>
            </div>
          </div>
        </div>

        {/* 授权错误单行紧凑提醒（整行点击直达配置弹窗） */}
        {config?.lastTokenError ? (
          <button
            type="button"
            onClick={() => setIsConfigModalOpen(true)}
            className="mt-3 flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-2xl border border-rose-500/20 bg-rose-500/[0.07] px-3.5 py-2.5 text-left text-[11.5px] text-rose-600 transition-colors hover:bg-rose-500/[0.11] dark:text-rose-400 sm:mt-4 sm:px-4 sm:text-xs"
          >
            <div className="flex min-w-0 items-center gap-2 font-semibold">
              <AlertTriangle size={14} className="shrink-0" />
              <span className="line-clamp-2 sm:line-clamp-1">{config.lastTokenError}</span>
            </div>
            <span className="shrink-0 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-bold">
              去处理
            </span>
          </button>
        ) : null}
      </section>

      {/* 3. 搜索与状态筛选栏（移动端 4 等分铺满，无多余重置按钮） */}
      <section className={cn(SURFACE_CARD_CLASS, "p-2.5 sm:p-3.5")}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5">
          <div className="relative min-w-0 flex-1">
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <input
              value={lockAliasFilter}
              onChange={(event) => setLockAliasFilter(event.target.value)}
              placeholder="搜索门锁别名、设备名称或 ID..."
              aria-label="搜索门锁"
              className="h-9.5 w-full rounded-full border border-black/8 bg-white pl-9.5 pr-9 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-foreground/30 dark:border-white/10 dark:bg-white/[0.04] dark:focus:border-white/25 sm:h-10 sm:text-[13px]"
            />
            {lockAliasFilter ? (
              <button
                type="button"
                onClick={() => setLockAliasFilter("")}
                aria-label="清空搜索"
                className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:text-foreground"
              >
                <X size={13} />
              </button>
            ) : null}
          </div>

          <div className="grid h-9.5 w-full shrink-0 grid-cols-4 items-center gap-0.5 rounded-full border border-black/8 bg-black/[0.03] p-[3px] dark:border-white/10 dark:bg-white/[0.04] sm:inline-flex sm:h-10 sm:w-auto">
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    "inline-flex h-full min-w-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full px-1.5 text-[11.5px] font-bold leading-none transition-colors sm:shrink-0 sm:gap-1.5 sm:px-3 sm:text-xs",
                    active
                      ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                      : "text-muted-foreground hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06] dark:hover:text-white"
                  )}
                >
                  <span className="truncate">{tab.label}</span>
                  <span
                    className={cn(
                      "inline-flex h-[17px] min-w-[17px] shrink-0 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold leading-none tabular-nums transition-colors sm:h-[18px] sm:min-w-[18px] sm:px-1.5 sm:text-[10.5px]",
                      active
                        ? "bg-background/16 text-background dark:bg-black/10 dark:text-black/80"
                        : "bg-black/[0.05] text-muted-foreground/85 dark:bg-white/[0.07] dark:text-white/55"
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. 门锁设备列表 */}
      <section className="space-y-3">
        {isLoadingLocks && locks.length === 0 ? (
          <div className={cn(SURFACE_CARD_CLASS, "flex min-h-[220px] flex-col items-center justify-center gap-2.5 p-8 text-xs text-muted-foreground")}>
            <Loader2 size={22} className="animate-spin text-foreground/60" />
            <span className="font-semibold">正在同步门锁设备列表...</span>
          </div>
        ) : filteredLocks.length > 0 ? (
          filteredLocks.map((lock) => {
            const isActive = selectedLockId === lock.lockId;
            const status = getLockConnectionStatus(lock);
            const lowBat = isLowBattery(lock.electricQuantity);
            const batteryNum = Number(lock.electricQuantity);

            return (
              <div
                key={lock.lockId}
                className={cn(
                  "overflow-hidden rounded-[26px] border bg-white transition-colors dark:bg-[#111622]",
                  isActive
                    ? "border-foreground/25 shadow-sm dark:border-white/22"
                    : "border-black/8 hover:border-black/16 dark:border-white/10 dark:hover:border-white/18"
                )}
              >
                {/* 行首：非嵌套 button 布局 */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isActive}
                  onClick={() => handleToggleExpandLock(lock.lockId)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      handleToggleExpandLock(lock.lockId);
                    }
                  }}
                  className="flex cursor-pointer flex-col gap-3 px-4 py-4 outline-none sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-4.5"
                >
                  {/* 左侧设备图标 + 名称 + ID */}
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <div
                      className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border",
                        status.online
                          ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "border-black/8 bg-black/[0.03] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]"
                      )}
                    >
                      <LockKeyhole size={19} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-bold tracking-tight text-foreground sm:text-base">
                          {lock.lockAlias || lock.lockName}
                        </span>
                        <span className="hidden shrink-0 rounded-full border border-black/8 bg-black/[0.025] px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground dark:border-white/10 dark:bg-white/[0.04] sm:inline-flex">
                          {status.type}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            void navigator.clipboard.writeText(String(lock.lockId));
                            showToast("门锁 ID 已复制", "success");
                          }}
                          title="点击复制门锁 ID"
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 font-mono tabular-nums text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                        >
                          <span>ID {lock.lockId}</span>
                          <Copy size={10.5} />
                        </button>
                        <span className="sm:hidden">· {status.type}</span>
                      </div>
                    </div>
                  </div>

                  {/* 右侧状态胶囊 + 扫码开门 + 展开箭头 */}
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* 在线状态 */}
                      <span
                        className={cn(
                          "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold whitespace-nowrap",
                          status.online
                            ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                            : "border-black/8 bg-black/[0.03] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]"
                        )}
                      >
                        {status.online ? <Wifi size={11.5} /> : <WifiOff size={11.5} />}
                        <span>{status.label}</span>
                      </span>

                      {/* 电量 */}
                      <span
                        className={cn(
                          "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 font-mono text-[11px] font-bold tabular-nums whitespace-nowrap",
                          lowBat
                            ? "border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            : Number.isFinite(batteryNum) && batteryNum <= 50
                              ? "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                              : "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        )}
                      >
                        {lowBat ? <BatteryLow size={12} /> : <Battery size={12} />}
                        <span>{formatBattery(lock.electricQuantity)}</span>
                      </span>

                      {/* 扫码开门 */}
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          setQrPreviewLock(lock);
                        }}
                        className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 text-[11px] font-bold text-sky-600 transition-colors hover:bg-sky-500/16 dark:text-sky-400"
                        title="查看扫码开锁二维码"
                      >
                        <QrCode size={11.5} />
                        <span>扫码开门</span>
                      </button>
                    </div>

                    <span
                      className={cn(
                        "ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/[0.07] bg-black/[0.02] text-muted-foreground transition-colors dark:border-white/[0.08] dark:bg-white/[0.04]",
                        isActive && "border-foreground/20 text-foreground dark:border-white/25"
                      )}
                    >
                      <ChevronDown
                        size={16}
                        className={cn("transition-transform duration-200", isActive && "rotate-180")}
                      />
                    </span>
                  </div>
                </div>

                {/* 展开控制面板 */}
                {isActive ? (
                  <div className="border-t border-black/[0.06] bg-black/[0.015] px-4 py-5 dark:border-white/[0.07] dark:bg-white/[0.015] sm:px-6">
                    {isLoadingDetail ? (
                      <div className="flex items-center justify-center gap-2 py-10 text-xs font-medium text-muted-foreground">
                        <Loader2 size={16} className="animate-spin text-sky-500" />
                        <span>正在拉取门锁实时控制参数...</span>
                      </div>
                    ) : lockDetail ? (
                      <div className="space-y-4">
                        {/* A. 高频控制动作卡片（4 格：远程开锁 / 常开通道 / 自动关锁 / 电量校准） */}
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          {/* 1. 远程开锁 */}
                          <button
                            type="button"
                            onClick={() => void handleUnlock(lockDetail.lockId)}
                            disabled={isUnlocking || !status.online}
                            title={!status.online ? "设备离线，无法远程开锁" : "点击发送远程开锁指令"}
                            className={cn(
                              "flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors",
                              !status.online
                                ? "cursor-not-allowed border-black/[0.06] bg-black/[0.02] opacity-60 dark:border-white/[0.06] dark:bg-white/[0.02]"
                                : "cursor-pointer border-emerald-500/30 bg-emerald-500/[0.09] hover:bg-emerald-500/[0.15]"
                            )}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                                {isUnlocking ? (
                                  <Loader2 size={14} className="animate-spin text-emerald-500" />
                                ) : (
                                  <LockKeyholeOpen
                                    size={14}
                                    className={
                                      status.online
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : "text-muted-foreground"
                                    }
                                  />
                                )}
                                <span>远程开锁</span>
                              </span>
                              <span
                                className={cn(
                                  "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                                  status.online
                                    ? "border-emerald-500/25 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                    : "border-black/10 bg-black/[0.03] text-muted-foreground dark:border-white/10"
                                )}
                              >
                                {status.online ? "即时" : "离线"}
                              </span>
                            </div>
                            <div
                              className={cn(
                                "mt-3 text-sm font-black",
                                status.online
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-muted-foreground"
                              )}
                            >
                              {!status.online
                                ? "离线不可远程开门"
                                : isUnlocking
                                  ? "正在发送开锁指令..."
                                  : "点击立即远程开门"}
                            </div>
                          </button>

                          {/* 2. 常开通道 */}
                          <button
                            type="button"
                            onClick={() =>
                              void handleTogglePassageMode(lockDetail.lockId, lockDetail.passageMode)
                            }
                            disabled={isConfiguringPassageMode || !status.online}
                            title={
                              !status.online
                                ? "设备离线，无法配置"
                                : lockDetail.passageMode === 1
                                  ? "点击关闭常开模式"
                                  : "点击开启常开模式"
                            }
                            className={cn(
                              "flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors",
                              !status.online
                                ? "cursor-not-allowed border-black/[0.06] bg-black/[0.02] opacity-60 dark:border-white/[0.06] dark:bg-white/[0.02]"
                                : lockDetail.passageMode === 1
                                  ? "cursor-pointer border-teal-500/30 bg-teal-500/[0.09] hover:bg-teal-500/[0.15]"
                                  : "cursor-pointer border-black/8 bg-white hover:border-black/18 dark:border-white/10 dark:bg-[#151c2b] dark:hover:border-white/20"
                            )}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                                {isConfiguringPassageMode ? (
                                  <Loader2 size={14} className="animate-spin text-teal-500" />
                                ) : (
                                  <DoorOpen
                                    size={14}
                                    className={
                                      lockDetail.passageMode === 1
                                        ? "text-teal-600 dark:text-teal-400"
                                        : "text-muted-foreground"
                                    }
                                  />
                                )}
                                <span>常开通道</span>
                              </span>
                              <span
                                className={cn(
                                  "rounded-full border px-2 py-0.5 text-[10px] font-bold",
                                  lockDetail.passageMode === 1
                                    ? "border-teal-500/25 bg-teal-500/15 text-teal-700 dark:text-teal-300"
                                    : "border-black/10 bg-black/[0.03] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]"
                                )}
                              >
                                {lockDetail.passageMode === 1 ? "开启中" : "已关闭"}
                              </span>
                            </div>
                            <div
                              className={cn(
                                "mt-3 text-sm font-bold",
                                lockDetail.passageMode === 1
                                  ? "text-teal-700 dark:text-teal-400"
                                  : "text-foreground"
                              )}
                            >
                              {isConfiguringPassageMode
                                ? "正在更新配置..."
                                : lockDetail.passageMode === 1
                                  ? "全天常开 · 点击关闭"
                                  : "点击切换全天常开"}
                            </div>
                          </button>

                          {/* 3. 自动关锁 */}
                          <div
                            className={cn(
                              "flex flex-col justify-between rounded-2xl border p-4 transition-colors",
                              !status.online
                                ? "border-black/[0.06] bg-black/[0.02] opacity-60 dark:border-white/[0.06] dark:bg-white/[0.02]"
                                : "border-black/8 bg-white dark:border-white/10 dark:bg-[#151c2b]"
                            )}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                                {isSettingAutoLock ? (
                                  <Loader2 size={14} className="animate-spin text-sky-500" />
                                ) : (
                                  <Timer size={14} className="text-sky-600 dark:text-sky-400" />
                                )}
                                <span>自动关锁</span>
                              </span>
                              {status.online && !isSettingAutoLock ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowAutoLockSelector((prev) => !prev);
                                    setIsCustomAutoLock(false);
                                    setCustomAutoLockSec("");
                                  }}
                                  className="cursor-pointer rounded-full border border-sky-500/25 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-600 transition-colors hover:bg-sky-500/18 dark:text-sky-400"
                                >
                                  {showAutoLockSelector ? "收起" : "修改"}
                                </button>
                              ) : null}
                            </div>

                            {showAutoLockSelector && status.online && !isSettingAutoLock ? (
                              isCustomAutoLock ? (
                                <form
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    const sec = parseInt(customAutoLockSec, 10);
                                    if (!Number.isNaN(sec) && sec >= 0) {
                                      void handleSetAutoLockTime(lockDetail.lockId, sec);
                                    }
                                  }}
                                  className="mt-2.5 flex items-center gap-1.5"
                                >
                                  <input
                                    type="number"
                                    min="0"
                                    max="900"
                                    value={customAutoLockSec}
                                    onChange={(event) => setCustomAutoLockSec(event.target.value)}
                                    placeholder="0-900秒"
                                    className="h-7.5 w-20 rounded-full border border-black/10 bg-black/[0.02] px-2.5 font-mono text-xs font-bold text-foreground outline-none focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.05]"
                                    autoFocus
                                  />
                                  <button
                                    type="submit"
                                    disabled={!customAutoLockSec}
                                    className="inline-flex h-7.5 cursor-pointer items-center rounded-full bg-foreground px-2.5 text-[11px] font-bold text-background disabled:opacity-45 dark:bg-white dark:text-black"
                                  >
                                    确定
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setIsCustomAutoLock(false)}
                                    className="inline-flex h-7.5 cursor-pointer items-center rounded-full border border-black/10 px-2 text-[11px] font-semibold text-muted-foreground dark:border-white/12"
                                  >
                                    返回
                                  </button>
                                </form>
                              ) : (
                                <div className="mt-2.5 flex flex-wrap gap-1">
                                  {[0, 5, 10, 30].map((sec) => (
                                    <button
                                      key={sec}
                                      type="button"
                                      onClick={() => void handleSetAutoLockTime(lockDetail.lockId, sec)}
                                      className="h-7 flex-1 cursor-pointer rounded-full border border-black/10 bg-black/[0.02] px-2 font-mono text-[11px] font-bold text-foreground transition-colors hover:border-sky-500/40 hover:bg-sky-500/10 hover:text-sky-600 dark:border-white/10 dark:bg-white/[0.04] dark:hover:text-sky-400"
                                    >
                                      {sec === 0 ? "禁用" : `${sec}s`}
                                    </button>
                                  ))}
                                  <button
                                    type="button"
                                    onClick={() => setIsCustomAutoLock(true)}
                                    className="h-7 cursor-pointer rounded-full border border-black/10 bg-black/[0.02] px-2.5 text-[11px] font-bold text-muted-foreground transition-colors hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
                                  >
                                    自定义
                                  </button>
                                </div>
                              )
                            ) : (
                              <div className="mt-3 font-mono text-sm font-black tabular-nums text-foreground">
                                {isSettingAutoLock
                                  ? "下发中..."
                                  : Number(lockDetail.autoLockTime) > 0
                                    ? `${lockDetail.autoLockTime} 秒后锁门`
                                    : "已禁用自动关锁"}
                              </div>
                            )}
                          </div>

                          {/* 4. 电量校准 */}
                          <button
                            type="button"
                            onClick={() => void handleSyncBattery(lockDetail.lockId)}
                            disabled={isSyncingBattery || !status.online}
                            title={!status.online ? "设备离线，无法校准" : "点击校准并同步最新电量"}
                            className={cn(
                              "flex flex-col justify-between rounded-2xl border p-4 text-left transition-colors",
                              !status.online
                                ? "cursor-not-allowed border-black/[0.06] bg-black/[0.02] opacity-60 dark:border-white/[0.06] dark:bg-white/[0.02]"
                                : "cursor-pointer border-black/8 bg-white hover:border-emerald-500/35 dark:border-white/10 dark:bg-[#151c2b]"
                            )}
                          >
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                                {isSyncingBattery ? (
                                  <Loader2 size={14} className="animate-spin text-emerald-500" />
                                ) : (
                                  <Battery size={14} className="text-emerald-600 dark:text-emerald-400" />
                                )}
                                <span>电量校准</span>
                              </span>
                              {status.online && !isSyncingBattery ? (
                                <span className="text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  点击校准
                                </span>
                              ) : null}
                            </div>
                            <div className="mt-3 font-mono text-sm font-black tabular-nums text-foreground">
                              {isSyncingBattery
                                ? "正在校准电量..."
                                : `当前电量 ${formatBattery(lockDetail.electricQuantity)}`}
                            </div>
                          </button>
                        </div>

                        {/* B. 设备硬件参数轻条（无紫色，单容器细线分割） */}
                        <div className="grid grid-cols-2 divide-y divide-black/[0.06] rounded-2xl border border-black/[0.07] bg-white dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#151c2b] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                          <div className="px-4 py-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                              <Cpu size={12} className="text-sky-500" />
                              <span>设备类型</span>
                            </div>
                            <div className="mt-1 truncate text-xs font-bold text-foreground">
                              {status.type}
                            </div>
                          </div>

                          <div className="border-l border-black/[0.06] px-4 py-3 dark:border-white/[0.06] sm:border-l-0">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                              {status.online ? (
                                <Wifi size={12} className="text-emerald-500" />
                              ) : (
                                <WifiOff size={12} className="text-muted-foreground" />
                              )}
                              <span>网络通道</span>
                            </div>
                            <div className={cn("mt-1 truncate text-xs font-bold", status.colorClass)}>
                              {status.label}
                            </div>
                          </div>

                          <div className="px-4 py-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                              <Fingerprint size={12} className="text-amber-500" />
                              <span>产品型号</span>
                            </div>
                            <div
                              className="mt-1 truncate font-mono text-xs font-bold text-foreground"
                              title={lockDetail.modelNum || ""}
                            >
                              {lockDetail.modelNum || "--"}
                            </div>
                          </div>

                          <div className="border-l border-black/[0.06] px-4 py-3 dark:border-white/[0.06] sm:border-l-0">
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                              <Layers size={12} className="text-teal-500" />
                              <span>固件版本</span>
                            </div>
                            <div className="mt-1 truncate font-mono text-xs font-bold text-foreground">
                              {lockDetail.firmwareRevision || "--"}
                            </div>
                          </div>
                        </div>

                        {/* C. 键盘密码生成与下发专区 */}
                        <div className="rounded-2xl border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#151c2b] sm:p-5">
                          <div className="flex flex-col gap-3 border-b border-black/[0.06] pb-4 dark:border-white/[0.07] sm:flex-row sm:items-center sm:justify-between">
                            <div>
                              <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                                <KeyRound size={14} className="text-sky-600 dark:text-sky-400" />
                                <span>
                                  {pwdMode === "offline"
                                    ? "随机离线键盘密码"
                                    : "远程下发自定义密码"}
                                </span>
                              </h3>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                {pwdMode === "offline"
                                  ? "离线算法生成限时开锁码，门锁无网/无网关时同样可直接按键开门"
                                  : "指定个性化数字密码并经网关实时写入门锁（需门锁联网在线）"}
                              </p>
                            </div>

                            {/* 模式高对比分段胶囊 */}
                            <div className="inline-flex h-9 w-fit shrink-0 items-center gap-0.5 rounded-full border border-black/8 bg-black/[0.03] p-[3px] dark:border-white/10 dark:bg-white/[0.04]">
                              <button
                                type="button"
                                onClick={() => {
                                  setPwdMode("offline");
                                  setGeneratedPwd("");
                                }}
                                className={cn(
                                  "h-full cursor-pointer rounded-full px-3.5 text-xs font-bold leading-none transition-colors",
                                  pwdMode === "offline"
                                    ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                随机离线密码
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPwdMode("custom");
                                  setGeneratedPwd("");
                                }}
                                className={cn(
                                  "h-full cursor-pointer rounded-full px-3.5 text-xs font-bold leading-none transition-colors",
                                  pwdMode === "custom"
                                    ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                                    : "text-muted-foreground hover:text-foreground"
                                )}
                              >
                                自定义下发
                              </button>
                            </div>
                          </div>

                          {pwdMode === "offline" ? (
                            <div className="mt-4 space-y-4">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                                <div className="space-y-1.5">
                                  <span className="block text-xs font-semibold text-muted-foreground">
                                    有效时长
                                  </span>
                                  <div className="flex flex-wrap gap-1.5">
                                    {(["1h", "24h", "3d", "custom"] as const).map((type) => {
                                      const active = pwdDurationType === type;
                                      return (
                                        <button
                                          key={type}
                                          type="button"
                                          onClick={() => {
                                            setPwdDurationType(type);
                                            setGeneratedPwd("");
                                          }}
                                          className={cn(
                                            "h-8.5 cursor-pointer rounded-full border px-3.5 text-xs font-bold transition-colors",
                                            active
                                              ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                                              : "border-black/10 bg-black/[0.02] text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
                                          )}
                                        >
                                          {type === "1h"
                                            ? "1 小时"
                                            : type === "24h"
                                              ? "24 小时"
                                              : type === "3d"
                                                ? "3 天"
                                                : "自定义时段"}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleGeneratePwd(
                                      lockDetail.lockId,
                                      lockDetail.keyboardPwdVersion || 4
                                    )
                                  }
                                  disabled={isGeneratingPwd}
                                  className="inline-flex h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black sm:w-auto"
                                >
                                  {isGeneratingPwd ? (
                                    <Loader2 size={13} className="animate-spin" />
                                  ) : (
                                    <KeyRound size={13} />
                                  )}
                                  <span>生成临时密码</span>
                                </button>
                              </div>

                              {pwdDurationType === "custom" ? (
                                <div className="grid gap-3 rounded-2xl border border-black/[0.06] bg-black/[0.015] p-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:grid-cols-2">
                                  <div className="space-y-1.5">
                                    <span className="block text-xs font-semibold text-muted-foreground">
                                      生效时间
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <DatePicker
                                        value={pwdCustomStartDate}
                                        onChange={(val) => {
                                          setPwdCustomStartDate(val);
                                          setGeneratedPwd("");
                                        }}
                                        triggerClassName="h-9 flex-1 rounded-full px-3 text-xs"
                                      />
                                      <TimePicker
                                        value={pwdCustomStartTime}
                                        onChange={(val) => {
                                          setPwdCustomStartTime(val);
                                          setGeneratedPwd("");
                                        }}
                                        triggerClassName="h-9 min-w-[84px] rounded-full px-3 text-xs"
                                      />
                                    </div>
                                  </div>
                                  <div className="space-y-1.5">
                                    <span className="block text-xs font-semibold text-muted-foreground">
                                      失效时间
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <DatePicker
                                        value={pwdCustomEndDate}
                                        onChange={(val) => {
                                          setPwdCustomEndDate(val);
                                          setGeneratedPwd("");
                                        }}
                                        triggerClassName="h-9 flex-1 rounded-full px-3 text-xs"
                                      />
                                      <TimePicker
                                        value={pwdCustomEndTime}
                                        onChange={(val) => {
                                          setPwdCustomEndTime(val);
                                          setGeneratedPwd("");
                                        }}
                                        triggerClassName="h-9 min-w-[84px] rounded-full px-3 text-xs"
                                      />
                                    </div>
                                  </div>
                                </div>
                              ) : null}

                              {generatedPwd ? (
                                <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] p-4 sm:flex-row sm:items-center">
                                  <div className="min-w-0 space-y-1">
                                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                      已生成的限时键盘开锁密码
                                    </div>
                                    <div className="select-all font-mono text-2xl font-black tracking-[0.2em] tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-3xl">
                                      {generatedPwd}
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                      请在门锁按键面板输入上方数字，再按{" "}
                                      <kbd className="rounded-md border border-black/15 bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-foreground dark:border-white/20 dark:bg-white/10">
                                        #
                                      </kbd>{" "}
                                      键解锁开门。
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard.writeText(generatedPwd);
                                      showToast("开锁密码已复制", "success");
                                    }}
                                    className="inline-flex h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-emerald-600 px-5 text-xs font-bold text-white transition-opacity hover:opacity-90 sm:w-auto"
                                  >
                                    <Copy size={13} />
                                    <span>复制密码</span>
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <div className="mt-4 space-y-3.5">
                              {!status.online ? (
                                <div className="flex items-start gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs font-semibold leading-5 text-amber-700 dark:text-amber-300">
                                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                                  <span>
                                    门锁当前处于离线状态，自定义密码需经网关实时写入，请确认设备在线后再操作。
                                  </span>
                                </div>
                              ) : null}

                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <label className="block space-y-1.5">
                                  <span className="text-xs font-semibold text-muted-foreground">
                                    自定义密码（4–9 位纯数字）
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="\d*"
                                    maxLength={9}
                                    placeholder="例如 668822"
                                    value={customPwdVal}
                                    onChange={(event) =>
                                      setCustomPwdVal(event.target.value.replace(/\D/g, ""))
                                    }
                                    className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 font-mono text-sm font-bold tracking-wider text-foreground outline-none transition-colors placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-muted-foreground/45 focus:border-sky-500/45 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
                                  />
                                </label>
                                <label className="block space-y-1.5">
                                  <span className="text-xs font-semibold text-muted-foreground">
                                    密码名称 / 备注
                                  </span>
                                  <input
                                    type="text"
                                    placeholder="例如 保洁定期密码 / 员工小张"
                                    value={customPwdName}
                                    onChange={(event) => setCustomPwdName(event.target.value)}
                                    className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/45 focus:border-sky-500/45 focus:bg-white dark:border-white/10 dark:bg-white/[0.04] dark:focus:bg-[#0e131e]"
                                  />
                                </label>
                              </div>

                              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                                <div className="space-y-1.5">
                                  <span className="block text-xs font-semibold text-muted-foreground">
                                    有效期限
                                  </span>
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setCustomPwdIsPermanent(true)}
                                      className={cn(
                                        "h-8.5 cursor-pointer rounded-full border px-3.5 text-xs font-bold transition-colors",
                                        customPwdIsPermanent
                                          ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                                          : "border-black/10 bg-black/[0.02] text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
                                      )}
                                    >
                                      永久有效
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setCustomPwdIsPermanent(false)}
                                      className={cn(
                                        "h-8.5 cursor-pointer rounded-full border px-3.5 text-xs font-bold transition-colors",
                                        !customPwdIsPermanent
                                          ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                                          : "border-black/10 bg-black/[0.02] text-muted-foreground hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
                                      )}
                                    >
                                      限时有效
                                    </button>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => void handleSendCustomPwd(lockDetail.lockId)}
                                  disabled={isAddingCustomPwd || !status.online || !customPwdVal}
                                  className="inline-flex h-10 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black sm:w-auto"
                                >
                                  {isAddingCustomPwd ? (
                                    <Loader2 size={13} className="animate-spin" />
                                  ) : (
                                    <ShieldCheck size={13} />
                                  )}
                                  <span>立即远程下发</span>
                                </button>
                              </div>

                              {!customPwdIsPermanent ? (
                                <div className="grid gap-3 rounded-2xl border border-black/[0.06] bg-black/[0.015] p-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:grid-cols-2">
                                  <div className="space-y-1.5">
                                    <span className="block text-xs font-semibold text-muted-foreground">
                                      生效时间
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <DatePicker
                                        value={customPwdStartDate}
                                        onChange={setCustomPwdStartDate}
                                        triggerClassName="h-9 flex-1 rounded-full px-3 text-xs"
                                      />
                                      <TimePicker
                                        value={customPwdStartTime}
                                        onChange={setCustomPwdStartTime}
                                        triggerClassName="h-9 min-w-[84px] rounded-full px-3 text-xs"
                                      />
                                    </div>
                                  </div>
                                  <div className="space-y-1.5">
                                    <span className="block text-xs font-semibold text-muted-foreground">
                                      失效时间
                                    </span>
                                    <div className="flex items-center gap-2">
                                      <DatePicker
                                        value={customPwdEndDate}
                                        onChange={setCustomPwdEndDate}
                                        triggerClassName="h-9 flex-1 rounded-full px-3 text-xs"
                                      />
                                      <TimePicker
                                        value={customPwdEndTime}
                                        onChange={setCustomPwdEndTime}
                                        triggerClassName="h-9 min-w-[84px] rounded-full px-3 text-xs"
                                      />
                                    </div>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="py-6 text-center text-xs text-muted-foreground">
                        拉取门锁详情失败，请点击右上角「同步门锁」重试。
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        ) : (
          <div className={cn(SURFACE_CARD_CLASS, "flex min-h-[210px] flex-col items-center justify-center p-8 text-center")}>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-black/8 bg-black/[0.025] text-muted-foreground dark:border-white/10 dark:bg-white/[0.04]">
              <DoorOpen size={22} />
            </div>
            <p className="mt-3 text-sm font-bold text-foreground">
              {locks.length > 0 ? "未找到符合条件的门锁" : "暂无门锁设备"}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-5 text-muted-foreground">
              {locks.length > 0
                ? "可尝试清空搜索词或切换上方状态筛选查看其他门锁"
                : config?.linked
                  ? "当前账号下暂无绑定的门锁设备，可点击右上角「同步门锁」刷新"
                  : "请先完成 TTLock 账号授权绑定，系统将自动拉取账号下全部门锁"}
            </p>
            {!config?.linked ? (
              <button
                type="button"
                onClick={() => setIsConfigModalOpen(true)}
                className="mt-4 inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
              >
                <KeyRound size={13.5} />
                <span>立即配置 TTLock 授权</span>
              </button>
            ) : null}
          </div>
        )}
      </section>

      {/* TTLock 账号授权弹窗 */}
      {isConfigModalOpen ? (
        <ConfigModal
          config={config}
          form={form}
          setForm={setForm}
          isEditingPassword={isEditingPassword}
          setIsEditingPassword={setIsEditingPassword}
          isConnecting={isConnecting}
          hasSystemCredentials={hasSystemCredentials}
          onConnect={handleConnect}
          onClose={() => setIsConfigModalOpen(false)}
        />
      ) : null}

      {/* 扫码开锁二维码弹窗 */}
      {qrPreviewLock ? (
        <QrPreviewModal
          lock={qrPreviewLock}
          scanUrl={getScanUnlockUrl(qrPreviewLock)}
          onCopyUrl={() => {
            const url = getScanUnlockUrl(qrPreviewLock);
            if (!url) return;
            void navigator.clipboard.writeText(url);
            showToast("扫码开锁链接已复制", "success");
          }}
          onClose={() => setQrPreviewLock(null)}
        />
      ) : null}
    </div>
  );
}
