"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Image from "next/image";
import { createPortal } from "react-dom";
import md5 from "blueimp-md5";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  Ban,
  Check,
  ChevronDown,
  Crown,
  Eye,
  EyeOff,
  FolderLock,
  Loader2,
  Mail,
  MonitorSmartphone,
  NotebookPen,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  Trash2,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { Switch } from "@/components/ui/Switch";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { ActionBar } from "@/components/ui/ActionBar";
import { UserOrdersModal } from "@/components/Admin/UserOrdersModal";
import { ProfitLeaderboard } from "@/components/Admin/ProfitLeaderboard";
import { useUser } from "@/hooks/useUser";
import {
  hasAdminAccess,
  hasDirectPermission,
  canAccessMemberOrderTab,
  canViewProfitLeaderboard,
  getEffectivePermissions,
  SessionUser,
  calculateMemberPermissionWeight,
} from "@/lib/permissions";
import { pinyinMatch } from "@/lib/pinyin";
import { formatLocalDate, formatLocalDateTime } from "@/lib/dateUtils";
import { presetDashboardDateRange, type DashboardDateRange } from "@/lib/dashboardDateRange";
import { cn } from "@/lib/utils";

const SURFACE_CARD_CLASS =
  "rounded-[28px] border border-black/8 bg-white/80 shadow-xs dark:border-white/10 dark:bg-white/[0.035]";

interface RoleProfile {
  id: string;
  name: string;
  description: string | null;
  permissions: Record<string, boolean>;
  isSystem: boolean;
}

interface InviteRoleOption {
  id: string;
  name: string;
}

interface WhitelistEntry {
  id: string;
  email: string;
  remark?: string | null;
  roleProfileId?: string | null;
  roleProfile?: RoleProfile;
  invitationToken?: string | null;
  invitationExpiresAt?: string | null;
  createdAt?: string | Date;
  user?: {
    id: string;
    name: string;
    role?: string;
    status: string;
    createdAt?: string | Date;
    lastActiveAt?: string | null;
    permissions?: Record<string, unknown> | null;
    deviceSessions?: Array<{
      id: string;
      deviceType: string;
      deviceLabel: string;
      browser?: string | null;
      os?: string | null;
      lastSeenAt: string;
    }>;
    roleProfileId?: string | null;
    roleProfile?: RoleProfile;
    canManageAccount?: boolean;
    isInternal?: boolean;
    dataHidden?: boolean;
    canViewData?: boolean;
    hasMaiyatianCookie?: boolean;
    maiyatianCookieCount?: number;
    maiyatianCookieVersion?: string;
    accessibleLibraries?: Array<{ id: string; name: string }>;
  };
}

interface ProductLibraryOption {
  id: string;
  name: string;
}

type StatusFilter = "all" | "online" | "pending" | "disabled";

export function parsePermissions(raw: unknown): Record<string, boolean> {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed as Record<string, boolean>;
    } catch {
      return {};
    }
  }
  if (typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, boolean>;
  }
  return {};
}

export function getMemberPermissionCount(
  entry: WhitelistEntry,
  rolesList?: RoleProfile[]
): number {
  return calculateMemberPermissionWeight(entry, rolesList);
}

export function getRegisteredTime(entry: WhitelistEntry): number {
  const timeStr = entry.user?.createdAt || entry.createdAt;
  if (!timeStr) return 0;
  const time = new Date(timeStr).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function formatLastActiveAt(value?: string | null) {
  if (!value) return "暂无记录";
  return formatLocalDateTime(value);
}

function resolveRoleName(entry: WhitelistEntry): string | null {
  if (entry.user?.role === "SUPER_ADMIN") return "超级管理员";
  return (entry.user ? entry.user.roleProfile?.name : entry.roleProfile?.name) || null;
}

function useModalLifecycle(onClose: () => void) {
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);
}

function DeviceBadge({ deviceType, label }: { deviceType: string; label: string }) {
  const isMobile = deviceType === "mobile" || deviceType === "tablet";
  const Icon = isMobile ? Smartphone : MonitorSmartphone;

  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300">
      <Icon size={11} className="shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
}

function DevicePresence({
  devices,
  compact = false,
}: {
  devices?: NonNullable<WhitelistEntry["user"]>["deviceSessions"];
  compact?: boolean;
}) {
  if (!devices?.length) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground/75">
        <span className="h-1.5 w-1.5 rounded-full bg-zinc-400/60 dark:bg-zinc-600" />
        <span>离线</span>
      </span>
    );
  }

  if (compact && devices.length === 1) {
    const isMobile = devices[0].deviceType === "mobile" || devices[0].deviceType === "tablet";
    const Icon = isMobile ? Smartphone : MonitorSmartphone;
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300"
        title={devices[0].deviceLabel}
      >
        <Icon size={12.5} className="shrink-0" />
        <span>在线</span>
      </span>
    );
  }

  if (!compact && devices.length === 1) {
    return <DeviceBadge deviceType={devices[0].deviceType} label={devices[0].deviceLabel} />;
  }

  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1"
      title={devices.map((d) => d.deviceLabel).join(" / ")}
    >
      <div className="flex items-center -space-x-1">
        {devices.slice(0, 3).map((device, index) => {
          const isMobile = device.deviceType === "mobile" || device.deviceType === "tablet";
          const Icon = isMobile ? Smartphone : MonitorSmartphone;
          return (
            <span
              key={device.id}
              className="flex h-4.5 w-4.5 items-center justify-center rounded-full border border-emerald-500/25 bg-white text-emerald-700 dark:bg-[#111622] dark:text-emerald-300"
              style={{ zIndex: devices.length - index }}
            >
              <Icon size={9.5} />
            </span>
          );
        })}
      </div>
      <span className="whitespace-nowrap font-mono text-[10.5px] font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
        {devices.length} 台在线
      </span>
    </div>
  );
}

function RoleBadge({
  isSuperAdmin,
  roleName,
  size = "md",
}: {
  isSuperAdmin: boolean;
  roleName?: string | null;
  size?: "sm" | "md";
}) {
  const isSm = size === "sm";

  if (isSuperAdmin) {
    return (
      <span
        className={cn(
          "inline-flex items-center whitespace-nowrap rounded-full border border-amber-500/30 bg-amber-500/12 font-black text-amber-700 dark:text-amber-300",
          isSm ? "gap-1 px-2 py-0.5 text-[10px]" : "gap-1.5 px-2.5 py-1 text-[11px]"
        )}
      >
        <Crown size={isSm ? 10 : 11.5} className="shrink-0 text-amber-500 dark:text-amber-400" />
        超级管理员
      </span>
    );
  }

  if (roleName) {
    return (
      <span
        className={cn(
          "inline-flex items-center whitespace-nowrap rounded-full border border-sky-500/20 bg-sky-500/10 font-bold text-sky-700 dark:text-sky-300",
          isSm ? "gap-1 px-2 py-0.5 text-[10px]" : "gap-1.5 px-2.5 py-1 text-[11px]"
        )}
      >
        <Shield size={isSm ? 10 : 11} className="shrink-0 text-sky-600 dark:text-sky-400" />
        {roleName}
      </span>
    );
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-black/15 bg-black/[0.03] font-semibold text-muted-foreground dark:border-white/15 dark:bg-white/[0.04]",
        isSm ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-[10.5px]"
      )}
    >
      <ShieldAlert size={isSm ? 9.5 : 10.5} className="shrink-0 text-amber-500/80" />
      未分配角色
    </span>
  );
}

function MemberAvatar({
  isRegistered,
  isOnline = false,
  email,
  name,
  size = "md",
}: {
  isRegistered: boolean;
  isOnline?: boolean;
  email: string;
  name?: string | null;
  size?: "md" | "lg";
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const isLg = size === "lg";
  const avatarSize = isLg ? 42 : 38;
  const normalizedEmail = email.trim().toLowerCase();
  const initialChar = Array.from((name || email || "成").trim())[0]?.toUpperCase() || "成";

  return (
    <div className="relative shrink-0">
      <div
        className={cn(
          "relative flex items-center justify-center overflow-hidden rounded-full",
          isLg ? "h-10.5 w-10.5" : "h-9.5 w-9.5",
          isRegistered
            ? "border border-black/8 bg-sky-500/12 font-bold text-sky-700 dark:border-white/12 dark:bg-sky-500/15 dark:text-sky-300"
            : "border border-dashed border-black/15 bg-black/[0.03] text-muted-foreground dark:border-white/18 dark:bg-white/[0.04]"
        )}
      >
        {isRegistered ? (
          <>
            <span className="text-xs font-black select-none" aria-hidden="true">
              {initialChar}
            </span>
            {!imgFailed ? (
              <Image
                src={`https://cravatar.cn/avatar/${md5(normalizedEmail)}?d=mp&s=${avatarSize * 2}`}
                alt={`${name || email} 的头像`}
                fill
                unoptimized
                sizes={`${avatarSize}px`}
                className="object-cover"
                onError={() => setImgFailed(true)}
              />
            ) : null}
          </>
        ) : (
          <Mail size={isLg ? 16 : 14.5} />
        )}
      </div>

      {isRegistered && isOnline ? (
        <span
          title="当前在线"
          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#141a28]"
        />
      ) : null}
    </div>
  );
}

function SelectionCircleButton({
  checked,
  onClick,
  disabled = false,
  title,
  className = "",
}: {
  checked: boolean;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      aria-label={title || (checked ? "取消勾选" : "勾选")}
      onClick={disabled ? undefined : onClick}
      className={cn(
        "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
        disabled
          ? "cursor-not-allowed border-black/10 bg-black/[0.03] opacity-45 dark:border-white/10 dark:bg-white/[0.04]"
          : checked
            ? "cursor-pointer border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
            : "cursor-pointer border-black/22 bg-white hover:border-foreground/60 dark:border-white/25 dark:bg-white/[0.04] dark:hover:border-white/65",
        className
      )}
    >
      {checked ? <Check size={11} strokeWidth={3.5} /> : null}
    </button>
  );
}

function InviteMemberModal({
  roles,
  defaultRoleId,
  canChooseRole,
  onClose,
  onSubmit,
  isInviting,
}: {
  roles: InviteRoleOption[];
  defaultRoleId: string;
  canChooseRole: boolean;
  onClose: () => void;
  onSubmit: (payload: { email: string; roleProfileId?: string; remark: string }) => Promise<boolean>;
  isInviting: boolean;
}) {
  const [email, setEmail] = useState("");
  const [roleProfileId, setRoleProfileId] = useState(defaultRoleId);
  const [remark, setRemark] = useState("");

  useModalLifecycle(onClose);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onSubmit({
      email: email.trim(),
      ...(canChooseRole ? { roleProfileId } : {}),
      remark: remark.trim(),
    });
    if (ok) {
      onClose();
    }
  };

  return createPortal(
    <>
      <div className="fixed inset-0 z-110000 bg-black/55 animate-modal-overlay" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="邀请新成员"
        className="fixed left-1/2 top-1/2 z-110001 flex max-h-[min(90dvh,640px)] w-[calc(100%-24px)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
              <UserPlus size={17} />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-black tracking-tight text-foreground sm:text-lg">
                邀请新成员
              </h3>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                添加至准入白名单并发送邀请
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
          >
            <X size={16} />
          </button>
        </div>

        <form id="invite-member-form" onSubmit={handleFormSubmit} className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-bold text-muted-foreground">
              受邀邮箱 <span className="text-rose-500">*</span>
            </label>
            <input
              type="email"
              autoFocus
              required
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-foreground/30 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:border-white/25 dark:focus:bg-[#0d121c]"
            />
          </div>

          {canChooseRole ? <div className="space-y-1.5">
            <label className="text-[11.5px] font-bold text-muted-foreground">
              初始角色 <span className="text-rose-500">*</span>
            </label>
            <CustomSelect
              value={roleProfileId}
              onChange={setRoleProfileId}
              options={roles.map((r) => ({ value: r.id, label: r.name }))}
              placeholder="选择初始角色..."
              searchable={false}
              className="h-10.5 w-full"
              triggerClassName="h-full w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-white/[0.04]"
            />
          </div> : null}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11.5px] font-bold text-muted-foreground">成员备注</label>
              <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground/75">
                {remark.length}/60
              </span>
            </div>
            <input
              type="text"
              placeholder="填写昵称、门店或协作说明（可选）"
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              maxLength={60}
              className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-foreground/30 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:border-white/25 dark:focus:bg-[#0d121c]"
            />
          </div>

          <div className="flex items-start gap-2 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03]">
            <AlertCircle size={14} className="mt-0.5 shrink-0 text-sky-600 dark:text-sky-400" />
            <span>
              受邀邮箱可通过邀请链接完成注册。
            </span>
          </div>
        </form>

        <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
          >
            取消
          </button>
          <button
            type="submit"
            form="invite-member-form"
            disabled={isInviting || !email.trim() || (canChooseRole && !roleProfileId)}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-6 text-xs font-black text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black"
          >
            {isInviting ? <Loader2 className="animate-spin" size={14} /> : <Plus size={14} />}
            <span>发送邀请</span>
          </button>
        </div>
      </div>
    </>,
    document.body
  );
}

function RemarkModal({
  email,
  initialRemark,
  onClose,
  onSave,
  isSaving,
}: {
  email: string;
  initialRemark?: string | null;
  onClose: () => void;
  onSave: (remark: string) => void;
  isSaving: boolean;
}) {
  const [remark, setRemark] = useState(initialRemark || "");

  useModalLifecycle(onClose);

  return createPortal(
    <>
      <div className="fixed inset-0 z-110000 bg-black/55 animate-modal-overlay" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="编辑成员备注"
        className="fixed left-1/2 top-1/2 z-110001 flex w-[calc(100%-24px)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <NotebookPen size={17} />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-black tracking-tight text-foreground sm:text-lg">
                成员备注
              </h3>
              <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 sm:p-6">
          <textarea
            value={remark}
            autoFocus
            onChange={(e) => setRemark(e.target.value)}
            placeholder="写点方便识别的备注，比如客户昵称、团队名或来源渠道"
            rows={4}
            maxLength={60}
            className="w-full resize-none rounded-2xl border border-black/10 bg-black/[0.02] px-4 py-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-foreground/30 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:border-white/25 dark:focus:bg-[#0d121c]"
          />
          <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
            <span>清空并保存可移除备注</span>
            <span className="font-mono tabular-nums">{remark.length}/60</span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => onSave(remark)}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full bg-foreground px-6 text-xs font-black text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black"
          >
            {isSaving ? <Loader2 className="animate-spin" size={15} /> : "保存备注"}
          </button>
        </div>
      </div>
    </>,
    document.body
  );
}

function RoleAssignmentModal({
  title = "设置成员角色",
  subtitle = "选择一个角色模板以更新访问权限集",
  roles,
  currentRoleId,
  onClose,
  onSave,
  isSaving,
}: {
  title?: string;
  subtitle?: string;
  roles: RoleProfile[];
  currentRoleId: string | null;
  onClose: () => void;
  onSave: (roleId: string) => void;
  isSaving: boolean;
}) {
  const [selectedId, setSelectedId] = useState(currentRoleId || "");

  useModalLifecycle(onClose);

  return createPortal(
    <>
      <div className="fixed inset-0 z-110000 bg-black/55 animate-modal-overlay" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="fixed left-1/2 top-1/2 z-110001 flex max-h-[min(86dvh,640px)] w-[calc(100%-24px)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
              <Shield size={17} />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                {title}
              </h3>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4 sm:px-6">
          {roles.length > 0 ? (
            roles.map((role) => {
              const isSelected = selectedId === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => setSelectedId(role.id)}
                  className={cn(
                    "flex w-full cursor-pointer items-start justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors",
                    isSelected
                      ? "border-foreground bg-black/[0.03] ring-1 ring-inset ring-foreground/20 dark:border-white/85 dark:bg-white/[0.07] dark:ring-white/25"
                      : "border-black/[0.07] bg-black/[0.015] hover:border-black/20 dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-white/20"
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-black text-foreground">
                      <span>{role.name}</span>
                      {role.isSystem ? (
                        <span className="rounded-full bg-black/[0.06] px-2 py-0.5 text-[10px] font-bold text-muted-foreground dark:bg-white/[0.09] dark:text-zinc-300">
                          系统模板
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {role.description || "无具体权限描述"}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                      isSelected
                        ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                        : "border-black/20 bg-white dark:border-white/25 dark:bg-white/[0.04]"
                    )}
                  >
                    {isSelected ? <Check size={11} strokeWidth={3.5} /> : null}
                  </span>
                </button>
              );
            })
          ) : (
            <div className="rounded-2xl border border-dashed border-black/12 bg-black/[0.015] px-4 py-10 text-center dark:border-white/12 dark:bg-white/[0.02]">
              <p className="text-sm font-bold text-foreground/80">当前没有可分配的角色</p>
              <p className="mt-1 text-xs text-muted-foreground">
                请先到「角色管理」中创建或启用角色模板。
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isSaving || !selectedId}
            onClick={() => onSave(selectedId)}
            className={cn(
              "inline-flex h-10 items-center justify-center rounded-full px-6 text-xs font-black transition-opacity",
              selectedId && !isSaving
                ? "cursor-pointer bg-foreground text-background hover:opacity-90 dark:bg-white dark:text-black"
                : "cursor-not-allowed bg-black/[0.06] text-muted-foreground/45 dark:bg-white/[0.08]"
            )}
          >
            {isSaving ? <Loader2 className="animate-spin" size={15} /> : "确认分配"}
          </button>
        </div>
      </div>
    </>,
    document.body
  );
}

function LibraryAuthModal({
  memberLabel,
  libraries,
  selectedLibraryIds,
  onChangeSelected,
  onClose,
  onSave,
  isSaving,
}: {
  memberLabel: string;
  libraries: ProductLibraryOption[];
  selectedLibraryIds: string[];
  onChangeSelected: (next: string[]) => void;
  onClose: () => void;
  onSave: () => void;
  isSaving: boolean;
}) {
  useModalLifecycle(onClose);

  const allSelected =
    libraries.length > 0 && libraries.every((lib) => selectedLibraryIds.includes(lib.id));

  const toggleOne = (id: string) => {
    if (selectedLibraryIds.includes(id)) {
      onChangeSelected(selectedLibraryIds.filter((item) => item !== id));
    } else {
      onChangeSelected([...selectedLibraryIds, id]);
    }
  };

  return createPortal(
    <>
      <div className="fixed inset-0 z-110000 bg-black/55 animate-modal-overlay" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="商品库访问授权"
        className="fixed left-1/2 top-1/2 z-110001 flex max-h-[min(86dvh,600px)] w-[calc(100%-24px)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/12 text-teal-600 dark:text-teal-400">
              <FolderLock size={17} />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                商品库访问授权
              </h3>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{memberLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4 sm:px-6">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>勾选该成员可访问的商品模板库</span>
            {libraries.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  onChangeSelected(allSelected ? [] : libraries.map((lib) => lib.id))
                }
                className="shrink-0 cursor-pointer font-bold text-foreground/80 transition-colors hover:text-foreground"
              >
                {allSelected ? "清空" : "全选"}
              </button>
            ) : null}
          </div>

          {libraries.length > 0 ? (
            <div className="space-y-2">
              {libraries.map((lib) => {
                const isChecked = selectedLibraryIds.includes(lib.id);
                return (
                  <button
                    key={lib.id}
                    type="button"
                    onClick={() => toggleOne(lib.id)}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-3 rounded-2xl border px-3.5 py-3 text-left text-sm transition-colors",
                      isChecked
                        ? "border-teal-500/45 bg-teal-500/[0.07] text-foreground dark:border-teal-400/45 dark:bg-teal-500/12"
                        : "border-black/[0.07] bg-black/[0.015] text-muted-foreground hover:border-black/18 hover:text-foreground dark:border-white/[0.08] dark:bg-white/[0.025] dark:hover:border-white/20"
                    )}
                  >
                    <span className="truncate font-bold">{lib.name}</span>
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                        isChecked
                          ? "border-teal-600 bg-teal-600 text-white dark:border-teal-400 dark:bg-teal-400 dark:text-black"
                          : "border-black/20 bg-white dark:border-white/25 dark:bg-white/[0.04]"
                      )}
                    >
                      {isChecked ? <Check size={11} strokeWidth={3.5} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-black/12 px-4 py-8 text-center text-xs text-muted-foreground dark:border-white/12">
              暂无可授权的商品模板库
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <span className="font-mono text-xs font-semibold tabular-nums text-muted-foreground">
            已授权 {selectedLibraryIds.length} 个
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
            >
              取消
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={onSave}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full bg-foreground px-6 text-xs font-black text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black"
            >
              {isSaving ? <Loader2 className="animate-spin" size={15} /> : "保存授权"}
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}

export function UserManager() {
  const reducedMotion = useReducedMotion();
  const { showToast } = useToast();
  const { user } = useUser();
  const sessionUser = user as SessionUser | null;

  const canReadMembers = hasAdminAccess(sessionUser, "members:read");
  const canManageMembers = hasAdminAccess(sessionUser, "members:manage");
  const canManageRoleAssignments = hasAdminAccess(sessionUser, "roles:manage");
  const canViewRoleInfo = canManageRoleAssignments;
  const canManageMemberStatus = hasAdminAccess(sessionUser, "members:status");
  const canViewMemberOrdersToday = canAccessMemberOrderTab(sessionUser, "today");
  const canViewMemberOrdersAll = canAccessMemberOrderTab(sessionUser, "all");
  const canViewMemberOrdersTrend = canAccessMemberOrderTab(sessionUser, "trend");
  const canViewMemberOrders = canViewMemberOrdersToday || canViewMemberOrdersAll || canViewMemberOrdersTrend;
  const canViewLeaderboard = canViewProfitLeaderboard(sessionUser);
  const canManageMemberLibraries = hasAdminAccess(sessionUser, "members:libraries");
  const canManageWhitelist = hasDirectPermission(sessionUser, "whitelist:manage");
  const canViewEntries =
    canReadMembers ||
    canManageWhitelist ||
    canManageMembers ||
    canManageMemberStatus ||
    canViewMemberOrders ||
    canViewLeaderboard ||
    canManageMemberLibraries;

  const [entries, setEntries] = useState<WhitelistEntry[]>([]);
  const [roles, setRoles] = useState<RoleProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [expandedMemberActions, setExpandedMemberActions] = useState<Record<string, boolean>>({});
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [activeSection, setActiveSection] = useState<"members" | "leaderboard">("members");
  const showLeaderboard = canViewLeaderboard && activeSection === "leaderboard";
  const todayDateKey = formatLocalDate(new Date());
  const [leaderboardDateRange, setLeaderboardDateRange] = useState<DashboardDateRange>(() =>
    presetDashboardDateRange("today", formatLocalDate(new Date()))
  );
  const [leaderboardRefreshToken, setLeaderboardRefreshToken] = useState(0);
  const [isLeaderboardPending, setIsLeaderboardPending] = useState(false);
  const resolvedLeaderboardRange =
    !canViewMemberOrdersAll
      ? presetDashboardDateRange("today", todayDateKey)
      : leaderboardDateRange.rangePreset === "custom"
      ? leaderboardDateRange
      : presetDashboardDateRange(leaderboardDateRange.rangePreset, todayDateKey);

  // 邀请与删除
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [isInviting, setIsInviting] = useState(false);
  const [deleteEmail, setDeleteEmail] = useState<string | null>(null);

  // 编辑角色 / 备注 / 商品库 / 筛选
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [currentRoleId, setCurrentRoleId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [editingRemarkEntry, setEditingRemarkEntry] = useState<WhitelistEntry | null>(null);
  const [isSavingRemark, setIsSavingRemark] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");

  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [isBatchRoleOpen, setIsBatchRoleOpen] = useState(false);

  // 查看成员订单数据
  const [viewOrdersUser, setViewOrdersUser] = useState<{
    id: string;
    name: string;
    email: string;
    roleName?: string;
  } | null>(null);

  // 商品库授权状态
  const [authLibraryUserId, setAuthLibraryUserId] = useState<string | null>(null);
  const [selectedLibraryIds, setSelectedLibraryIds] = useState<string[]>([]);
  const [allLibraries, setAllLibraries] = useState<ProductLibraryOption[]>([]);

  // 麦芽田 Cookie 检测状态
  const [cookieStatuses, setCookieStatuses] = useState<Record<string, string>>({});

  const cookieLabel = (id: string) =>
    ({
      valid: "可用",
      partial: "部分账号不可用",
      invalid: "Cookie 不可用，请更新或重试",
      missing: "未配置",
      checking: "检测中",
      error: "检测失败，请重试",
    })[cookieStatuses[id]] || "未检测";

  const cookieShortLabel = (id: string) =>
    ({
      valid: "可用",
      partial: "部分异常",
      invalid: "不可用",
      missing: "未配置",
      checking: "检测中",
      error: "失败",
    })[cookieStatuses[id]] || "未检测";

  const isMaiyatianConfigured = (member?: WhitelistEntry["user"]) => {
    return Boolean(member?.hasMaiyatianCookie && member.canViewData !== false);
  };

  const cookieTone = (id: string) =>
    cookieStatuses[id] === "valid"
      ? "text-emerald-600 dark:text-emerald-400 bg-emerald-500/12"
      : cookieStatuses[id] === "invalid"
        ? "text-rose-600 dark:text-rose-400 bg-rose-500/12"
        : cookieStatuses[id] === "partial" || cookieStatuses[id] === "error"
          ? "text-amber-600 dark:text-amber-400 bg-amber-500/12"
          : "text-muted-foreground bg-black/[0.04] dark:bg-white/[0.06]";

  const cookieDotTone = (id: string) =>
    cookieStatuses[id] === "valid"
      ? "bg-emerald-500"
      : cookieStatuses[id] === "invalid"
        ? "bg-rose-500"
        : cookieStatuses[id] === "partial" || cookieStatuses[id] === "error"
          ? "bg-amber-500"
          : "bg-zinc-400";

  useEffect(() => {
    if (!canViewMemberOrders || !entries.length) return;
    const controller = new AbortController();
    const ids = [
      ...new Set(
        entries.flatMap((entry) =>
          entry.user && entry.user.canViewData !== false ? [entry.user.id] : []
        )
      ),
    ];
    const versions = new Map(
      entries.flatMap((entry) =>
        entry.user ? [[entry.user.id, entry.user.maiyatianCookieVersion] as const] : []
      )
    );
    const dayMs = 24 * 60 * 60 * 1000;
    const cache = new Map<string, { status: string; checkedAt: number }>();

    for (const id of ids) {
      try {
        const value = JSON.parse(localStorage.getItem(`member-cookie-status:${id}`) || "null");
        if (
          value &&
          versions.get(id) &&
          value.version === versions.get(id) &&
          ["valid", "partial", "invalid", "missing", "error"].includes(value.status) &&
          Number.isFinite(value.checkedAt) &&
          value.checkedAt <= Date.now()
        ) {
          cache.set(id, value);
        }
      } catch {
        /* 存储不可用时仅使用内存缓存 */
      }
    }

    const saveStatus = (id: string, status: string) => {
      if (controller.signal.aborted) return;
      const value = { status, checkedAt: Date.now(), version: versions.get(id) };
      cache.set(id, value);
      try {
        localStorage.setItem(`member-cookie-status:${id}`, JSON.stringify(value));
      } catch {
        /* 仅使用内存结果 */
      }
      setCookieStatuses((prev) => ({ ...prev, [id]: status }));
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    let running = false;

    const checkAll = async () => {
      if (running || controller.signal.aborted || document.hidden) return;
      running = true;
      clearTimeout(timer);
      let cursor = 0;
      const worker = async () => {
        while (cursor < ids.length && !controller.signal.aborted) {
          const id = ids[cursor++];
          const cached = cache.get(id);
          if (cached && Date.now() - cached.checkedAt < dayMs) {
            setCookieStatuses((prev) => ({ ...prev, [id]: cached.status }));
            continue;
          }
          setCookieStatuses((prev) => ({ ...prev, [id]: "checking" }));
          try {
            const res = await fetch(`/api/admin/users/${id}/cookie-status`, {
              cache: "no-store",
              signal: controller.signal,
            });
            if (!res.ok) throw new Error("Cookie status check failed");
            const data = await res.json();
            saveStatus(id, data.status);
          } catch {
            saveStatus(id, "error");
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker));
      running = false;
      if (!controller.signal.aborted) {
        const nextCheckIn = Math.min(
          dayMs,
          ...ids.map((id) =>
            Math.max(1000, (cache.get(id)?.checkedAt || Date.now()) + dayMs - Date.now())
          )
        );
        timer = setTimeout(() => void checkAll(), nextCheckIn);
      }
    };

    const onVisible = () => {
      if (!document.hidden) void checkAll();
    };
    document.addEventListener("visibilitychange", onVisible);
    void checkAll();

    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [canViewMemberOrders, entries]);

  useEffect(() => {
    if (authLibraryUserId) {
      fetch("/api/product-libraries")
        .then((r) => (r.ok ? r.json() : []))
        .then((data) => {
          if (Array.isArray(data)) {
            setAllLibraries(data);
          }
        })
        .catch(() => {});
    }
  }, [authLibraryUserId]);

  const memberStats = useMemo(() => {
    let activeCount = 0;
    let pendingCount = 0;
    let disabledCount = 0;
    let onlineCount = 0;
    let onlineDeviceCount = 0;
    let cookieConfiguredCount = 0;
    let cookieValidCount = 0;
    let cookieAlertCount = 0;
    let assignedRoleCount = 0;

    for (const entry of entries) {
      if (canViewRoleInfo && resolveRoleName(entry)) assignedRoleCount += 1;

      if (!entry.user) {
        pendingCount += 1;
        continue;
      }

      if (entry.user.status === "DISABLED") {
        disabledCount += 1;
      } else {
        activeCount += 1;
      }

      const sessions = entry.user.deviceSessions?.length || 0;
      if (sessions > 0) {
        onlineCount += 1;
        onlineDeviceCount += sessions;
      }

      if (entry.user.hasMaiyatianCookie && entry.user.canViewData !== false) {
        cookieConfiguredCount += 1;
        const st = cookieStatuses[entry.user.id];
        if (st === "valid") cookieValidCount += 1;
        else if (st === "invalid" || st === "partial" || st === "error") cookieAlertCount += 1;
      }
    }

    const total = entries.length;
    const activationRate = total > 0 ? Math.round((activeCount / total) * 100) : 0;

    return {
      total,
      activeCount,
      pendingCount,
      disabledCount,
      onlineCount,
      onlineDeviceCount,
      cookieConfiguredCount,
      cookieValidCount,
      cookieAlertCount,
      assignedRoleCount,
      activationRate,
    };
  }, [canViewRoleInfo, cookieStatuses, entries]);

  const roleFilterOptions = useMemo(() => {
    if (!canViewRoleInfo) return [];
    const names = new Set<string>();
    let hasSuperAdmin = false;
    let hasUnassigned = false;

    for (const entry of entries) {
      if (entry.user?.role === "SUPER_ADMIN") {
        hasSuperAdmin = true;
      } else {
        const roleName = resolveRoleName(entry);
        if (roleName) names.add(roleName);
        else hasUnassigned = true;
      }
    }

    return [
      { value: "all", label: "全部角色" },
      ...(hasSuperAdmin ? [{ value: "__SUPER_ADMIN__", label: "超级管理员" }] : []),
      ...Array.from(names)
        .sort((a, b) => a.localeCompare(b, "zh-CN"))
        .map((name) => ({ value: name, label: name })),
      ...(hasUnassigned ? [{ value: "__UNASSIGNED__", label: "未分配角色" }] : []),
    ];
  }, [canViewRoleInfo, entries]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || statusFilter !== "all" || (canViewRoleInfo && roleFilter !== "all")
  );

  const filteredEntries = useMemo(() => {
    let result = entries;

    if (statusFilter === "online") {
      result = result.filter((entry) => Boolean(entry.user?.deviceSessions?.length));
    } else if (statusFilter === "pending") {
      result = result.filter((entry) => !entry.user);
    } else if (statusFilter === "disabled") {
      result = result.filter((entry) => entry.user?.status === "DISABLED");
    }

    if (canViewRoleInfo && roleFilter !== "all") {
      result = result.filter((entry) => {
        if (roleFilter === "__SUPER_ADMIN__") return entry.user?.role === "SUPER_ADMIN";
        if (roleFilter === "__UNASSIGNED__") return entry.user?.role !== "SUPER_ADMIN" && !resolveRoleName(entry);
        return entry.user?.role !== "SUPER_ADMIN" && resolveRoleName(entry) === roleFilter;
      });
    }

    const keyword = searchQuery.trim();
    if (keyword) {
      const normalizedKeyword = keyword.toLowerCase();
      result = result.filter((entry) => {
        return (
          entry.email.toLowerCase().includes(normalizedKeyword) ||
          pinyinMatch(entry.remark || "", keyword) ||
          pinyinMatch(entry.user?.name || "", keyword)
        );
      });
    }

    return [...result].sort((a, b) => {
      if (canViewRoleInfo) {
        const weightDiff = getMemberPermissionCount(b, roles) - getMemberPermissionCount(a, roles);
        if (weightDiff !== 0) return weightDiff;
      }

      const timeDiff = getRegisteredTime(b) - getRegisteredTime(a);
      if (timeDiff !== 0) return timeDiff;

      return a.email.localeCompare(b.email);
    });
  }, [canViewRoleInfo, entries, roleFilter, roles, searchQuery, statusFilter]);

  const selectedEntries = useMemo(
    () => filteredEntries.filter(
      (entry) =>
        selectedEmails.includes(entry.email) &&
        entry.user?.canManageAccount !== false &&
        entry.user?.role !== "SUPER_ADMIN"
    ),
    [filteredEntries, selectedEmails]
  );
  const selectedRegisteredEntries = useMemo(
    () => selectedEntries.filter((entry) => Boolean(entry.user)),
    [selectedEntries]
  );
  const selectableFilteredEntries = useMemo(
    () => filteredEntries.filter(
      (entry) => entry.user?.canManageAccount !== false && entry.user?.role !== "SUPER_ADMIN"
    ),
    [filteredEntries]
  );
  const allFilteredSelected =
    selectableFilteredEntries.length > 0 &&
    selectableFilteredEntries.every((entry) => selectedEmails.includes(entry.email));

  const shouldHideActionBar = Boolean(
    editingUserId ||
      isBatchRoleOpen ||
      editingRemarkEntry ||
      deleteEmail ||
      viewOrdersUser ||
      authLibraryUserId ||
      isInviteOpen
  );

  const fetchData = useCallback(
    async (silent = false) => {
      if (!canViewEntries) {
        setEntries([]);
        setRoles([]);
        setIsLoading(false);
        return;
      }

      if (silent) setIsRefreshing(true);
      try {
        const rolesRequest = canViewRoleInfo ? fetch("/api/admin/roles") : null;
        const [entriesRes, rolesRes] = await Promise.all([
          fetch("/api/admin/whitelist"),
          rolesRequest,
        ]);

        if (entriesRes.ok) setEntries(await entriesRes.json());
        else setEntries([]);

        setRoles(rolesRes?.ok ? await rolesRes.json() : []);
      } catch {
        showToast("数据加载失败", "error");
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [canViewEntries, canViewRoleInfo, showToast]
  );

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (!canViewRoleInfo) setRoleFilter("all");
  }, [canViewRoleInfo]);

  useEffect(() => {
    setSelectedEmails((current) =>
      current.filter((email) => entries.some((entry) => entry.email === email))
    );
  }, [entries]);

  const defaultInviteRoleId = useMemo(() => {
    const guestRole = roles.find((r) => r.name === "基础访客");
    return guestRole?.id || roles[0]?.id || "";
  }, [roles]);

  const handleInviteSubmit = async (payload: {
    email: string;
    roleProfileId?: string;
    remark: string;
  }): Promise<boolean> => {
    if (!canManageWhitelist) {
      showToast("当前账号不能发起邀请", "error");
      return false;
    }
    if (!payload.email || (canManageRoleAssignments && !payload.roleProfileId)) {
      showToast("请填写完整信息", "error");
      return false;
    }

    setIsInviting(true);
    try {
      const res = await fetch("/api/admin/whitelist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        showToast("邀请已发送", "success");
        void fetchData(true);
        return true;
      }
      const err = await res.json();
      showToast(err.error || "邀请失败", "error");
      return false;
    } catch {
      showToast("网络请求失败", "error");
      return false;
    } finally {
      setIsInviting(false);
    }
  };

  const handleStatusToggle = async (email: string, currentStatus: string) => {
    if (!canManageMemberStatus) {
      showToast("当前账号不能修改成员状态", "error");
      return;
    }
    const newStatus = currentStatus === "ACTIVE" ? "DISABLED" : "ACTIVE";
    try {
      const res = await fetch("/api/admin/users/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, status: newStatus }),
      });

      if (res.ok) {
        showToast(`账号已${newStatus === "ACTIVE" ? "启用" : "禁用"}`, "success");
        void fetchData(true);
      } else {
        showToast("状态更新失败", "error");
      }
    } catch {
      showToast("网络请求失败", "error");
    }
  };

  const handleRoleSave = async (roleId: string) => {
    if (!editingUserId || !canManageRoleAssignments) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${editingUserId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleProfileId: roleId, resetPermissionOverrides: true }),
      });

      if (res.ok) {
        showToast("角色已更新", "success");
        setEditingUserId(null);
        void fetchData(true);
      } else {
        showToast("更新失败", "error");
      }
    } catch {
      showToast("网络错误", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const [visibilitySavingId, setVisibilitySavingId] = useState<string | null>(null);
  const handleDataVisibilityToggle = async (member: NonNullable<WhitelistEntry["user"]>) => {
    if (visibilitySavingId) return;
    setVisibilitySavingId(member.id);
    try {
      const response = await fetch(`/api/admin/users/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataHidden: !member.dataHidden }),
      });
      if (!response.ok) throw new Error("更新失败");
      setEntries((current) =>
        current.map((entry) =>
          entry.user?.id === member.id
            ? { ...entry, user: { ...entry.user, dataHidden: !member.dataHidden } }
            : entry
        )
      );
      showToast(
        member.dataHidden ? "已恢复数据可见" : "已隐藏数据，仅本人和超级管理员可见",
        "success"
      );
    } catch {
      showToast("更新数据可见性失败，请重试", "error");
    } finally {
      setVisibilitySavingId(null);
    }
  };

  const renderDataVisibilityToggle = (entry: WhitelistEntry, compact = false) =>
    sessionUser?.role === "SUPER_ADMIN" && entry.user ? (
      <button
        type="button"
        disabled={visibilitySavingId !== null}
        onClick={() => void handleDataVisibilityToggle(entry.user!)}
        title={entry.user.dataHidden ? "取消隐藏数据" : "隐藏数据，仅本人和超级管理员可见"}
        aria-label={entry.user.dataHidden ? "取消隐藏数据" : "隐藏数据"}
        aria-pressed={Boolean(entry.user.dataHidden)}
        className={cn(
          "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-45",
          compact
            ? "h-8 w-8 rounded-full"
            : "h-8.5 w-full rounded-xl border px-3 text-xs font-bold",
          entry.user.dataHidden
            ? "border-amber-500/25 bg-amber-500/12 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
            : compact
              ? "text-muted-foreground hover:bg-black/[0.06] hover:text-foreground dark:hover:bg-white/[0.1]"
              : "border-black/8 bg-black/[0.02] text-foreground/85 hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
        )}
      >
        {visibilitySavingId === entry.user.id ? (
          <Loader2 size={compact ? 14.5 : 13} className="animate-spin" />
        ) : entry.user.dataHidden ? (
          <EyeOff size={compact ? 14.5 : 13} />
        ) : (
          <Eye size={compact ? 14.5 : 13} />
        )}
        {!compact ? (entry.user.dataHidden ? "取消隐藏" : "隐藏数据") : null}
      </button>
    ) : null;

  const handleSaveUserLibraries = async () => {
    if (!authLibraryUserId) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${authLibraryUserId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ libraryIds: selectedLibraryIds }),
      });
      if (res.ok) {
        showToast("商品库授权已更新", "success");
        setAuthLibraryUserId(null);
        void fetchData(true);
      } else {
        showToast("更新失败", "error");
      }
    } catch {
      showToast("网络错误", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemarkSave = async (remark: string) => {
    if (!editingRemarkEntry || !canManageWhitelist) return;
    setIsSavingRemark(true);
    try {
      const res = await fetch("/api/admin/whitelist", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: editingRemarkEntry.email,
          remark,
        }),
      });

      if (res.ok) {
        showToast("备注已更新", "success");
        setEditingRemarkEntry(null);
        void fetchData(true);
      } else {
        showToast("备注更新失败", "error");
      }
    } catch {
      showToast("网络错误", "error");
    } finally {
      setIsSavingRemark(false);
    }
  };

  const toggleSelectEmail = (email: string) => {
    setSelectedEmails((current) =>
      current.includes(email) ? current.filter((item) => item !== email) : [...current, email]
    );
  };

  const toggleSelectAllFiltered = () => {
    const selectableEmails = selectableFilteredEntries.map((entry) => entry.email);
    setSelectedEmails((current) => {
      if (allFilteredSelected) {
        return current.filter((email) => !selectableEmails.includes(email));
      }
      return Array.from(new Set([...current, ...selectableEmails]));
    });
  };

  const runBatchStatusChange = async (status: "ACTIVE" | "DISABLED") => {
    if (!canManageMemberStatus || selectedRegisteredEntries.length === 0) return;

    setIsBatchRunning(true);
    try {
      const res = await fetch("/api/admin/users/status", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emails: selectedRegisteredEntries.map((entry) => entry.email),
          status,
        }),
      });
      if (!res.ok) throw new Error("状态更新失败");
      showToast(
        `已批量${status === "ACTIVE" ? "启用" : "禁用"} ${selectedRegisteredEntries.length} 个成员`,
        "success"
      );
      setSelectedEmails([]);
      void fetchData(true);
    } catch (error) {
      console.error("Batch status update failed:", error);
      showToast("批量状态更新失败", "error");
    } finally {
      setIsBatchRunning(false);
    }
  };

  const runBatchRoleSave = async (roleId: string) => {
    if (!canManageRoleAssignments || selectedEntries.length === 0) return;

    setIsSaving(true);
    try {
      const res = await fetch("/api/admin/whitelist", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emails: selectedEntries.map((entry) => entry.email),
          roleProfileId: roleId,
        }),
      });
      if (!res.ok) throw new Error("角色更新失败");
      showToast(`已批量更新 ${selectedEntries.length} 个成员角色`, "success");
      setIsBatchRoleOpen(false);
      setSelectedEmails([]);
      void fetchData(true);
    } catch (error) {
      console.error("Batch role update failed:", error);
      showToast("批量角色更新失败", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const runBatchDelete = async () => {
    if (!canManageWhitelist || selectedEntries.length === 0) return;

    setIsBatchRunning(true);
    try {
      const res = await fetch("/api/admin/whitelist", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          emails: selectedEntries.map((entry) => entry.email),
        }),
      });
      if (!res.ok) throw new Error("批量移除失败");
      showToast(`已批量移除 ${selectedEntries.length} 个成员/邀请`, "success");
      setSelectedEmails([]);
      void fetchData(true);
    } catch (error) {
      console.error("Batch delete failed:", error);
      showToast("批量移除失败", "error");
    } finally {
      setIsBatchRunning(false);
    }
  };

  const editingUserEntry = editingUserId
    ? entries.find((entry) => entry.user?.id === editingUserId)
    : null;
  const authLibraryEntry = authLibraryUserId
    ? entries.find((entry) => entry.user?.id === authLibraryUserId)
    : null;

  const statusTabs: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: "all", label: "全部", count: memberStats.total },
    { id: "online", label: "在线", count: memberStats.onlineCount },
    { id: "pending", label: "待加入", count: memberStats.pendingCount },
    { id: "disabled", label: "已禁用", count: memberStats.disabledCount },
  ];

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* 1. 统一单行极净顶栏 */}
      <header className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-2 sm:block">
            <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
              成员管理
            </h1>
            {/* 移动端与标题同行右上角核心操作 */}
            <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
              {showLeaderboard ? (
                <button
                  type="button"
                  onClick={() => setLeaderboardRefreshToken((value) => value + 1)}
                  disabled={isLeaderboardPending}
                  title="刷新利润排行榜"
                  aria-label="刷新利润排行榜"
                  className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-50 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10"
                >
                  <RefreshCw size={14} className={cn(isLeaderboardPending && "animate-spin")} />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => void fetchData(true)}
                    disabled={isRefreshing}
                    title="刷新成员列表"
                    aria-label="刷新成员列表"
                    className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-50 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10"
                  >
                    <RefreshCw size={14} className={cn(isRefreshing && "animate-spin")} />
                  </button>
                  {canManageWhitelist ? (
                    <button
                      type="button"
                      onClick={() => setIsInviteOpen(true)}
                      className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-foreground px-3.5 text-xs font-black text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
                    >
                      <UserPlus size={13.5} />
                      <span>邀请成员</span>
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground sm:text-[13px]">
            {canViewRoleInfo
              ? "统一维护团队账号、准入白名单、角色权限与数据可见性"
              : "查看团队成员和账号状态"}
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {canViewLeaderboard ? (
            <nav
              aria-label="成员管理栏目"
              className="relative inline-flex h-9.5 w-full items-center rounded-full border border-black/8 bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/[0.04] sm:w-auto"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-full bg-foreground shadow-xs transition-transform duration-200 ease-out dark:bg-white",
                  activeSection === "leaderboard" ? "translate-x-full" : "translate-x-0"
                )}
              />
              {(
                [
                  { id: "members", label: "成员列表", icon: Users },
                  { id: "leaderboard", label: "利润排行榜", icon: Trophy },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={activeSection === id}
                  onClick={() => setActiveSection(id)}
                  className={cn(
                    "relative z-10 flex h-full flex-1 cursor-pointer select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-bold transition-colors sm:min-w-[116px]",
                    activeSection === id
                      ? "text-background dark:text-black"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icon size={13.5} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          ) : null}

          {/* 移动端排行榜日期选择单独成行 */}
          {showLeaderboard ? (
            <div className="flex w-full items-center gap-2 sm:w-auto">
              {canViewMemberOrdersAll ? (
              <DateRangePicker
                startDate={
                  resolvedLeaderboardRange.rangePreset === "all"
                    ? ""
                    : resolvedLeaderboardRange.startDate
                }
                endDate={
                  resolvedLeaderboardRange.rangePreset === "all"
                    ? ""
                    : resolvedLeaderboardRange.endDate
                }
                onPresetChange={(preset) =>
                  setLeaderboardDateRange(presetDashboardDateRange(preset, todayDateKey))
                }
                onChange={(range) =>
                  setLeaderboardDateRange(
                    range.startDate && range.endDate
                      ? { rangePreset: "custom", ...range }
                      : presetDashboardDateRange("all", todayDateKey)
                  )
                }
                maxDate={todayDateKey}
                includeToday
                hasAllPreset
                className="h-9.5 min-w-0 flex-1 sm:flex-none"
                triggerClassName="h-full w-full [&>div>span]:truncate rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-[#111622]"
              />
              ) : (
                <span className="text-xs font-bold text-muted-foreground">今日排行</span>
              )}
              <button
                type="button"
                onClick={() => setLeaderboardRefreshToken((value) => value + 1)}
                disabled={isLeaderboardPending}
                title="刷新利润排行榜"
                aria-label="刷新利润排行榜"
                className="hidden h-9.5 w-9.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground disabled:opacity-50 dark:border-white/10 dark:bg-[#111622] dark:hover:bg-white/[0.08] sm:inline-flex"
              >
                <RefreshCw size={14.5} className={cn(isLeaderboardPending && "animate-spin")} />
              </button>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={() => void fetchData(true)}
                disabled={isRefreshing}
                title="刷新成员列表"
                aria-label="刷新成员列表"
                className="inline-flex h-9.5 w-9.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground disabled:opacity-50 dark:border-white/10 dark:bg-[#111622] dark:hover:bg-white/[0.08]"
              >
                <RefreshCw size={14.5} className={cn(isRefreshing && "animate-spin")} />
              </button>

              {canManageWhitelist ? (
                <button
                  type="button"
                  onClick={() => setIsInviteOpen(true)}
                  className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-foreground px-4.5 text-xs font-black text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
                >
                  <UserPlus size={14} />
                  <span>邀请成员</span>
                </button>
              ) : null}
            </div>
          )}
        </div>
      </header>

      {showLeaderboard ? (
        isLoading ? (
          <div role="status" className={cn(SURFACE_CARD_CLASS, "py-20 text-center text-muted-foreground")}>
            <Loader2 className="mx-auto mb-3 animate-spin text-foreground/60" size={28} />
            <p className="text-xs font-semibold">正在整理成员数据...</p>
          </div>
        ) : (
          <ProfitLeaderboard
            cacheScope={JSON.stringify([sessionUser?.id, getEffectivePermissions(sessionUser)])}
            dateRange={resolvedLeaderboardRange}
            refreshToken={leaderboardRefreshToken}
            onRefresh={() => setLeaderboardRefreshToken((value) => value + 1)}
            onPendingChange={setIsLeaderboardPending}
            members={entries.flatMap((entry) =>
              entry.user && entry.user.canViewData !== false
                ? [
                    {
                      id: entry.user.id,
                      name: entry.user.name?.trim() || entry.email.split("@")[0],
                      email: entry.email,
                      credentialVersion: entry.user.maiyatianCookieVersion,
                    },
                  ]
                : []
            )}
            onSelect={(id) => {
              const entry = entries.find((item) => item.user?.id === id);
              if (entry?.user) {
                setViewOrdersUser({
                  id,
                  name: entry.user.name || entry.email,
                  email: entry.email,
                  roleName: canViewRoleInfo
                    ? entry.user.roleProfile?.name || entry.roleProfile?.name
                    : undefined,
                });
              }
            }}
          />
        )
      ) : (
        <>
          {/* 2. 旗舰「团队概况」Hero 卡 */}
          <section className={cn(SURFACE_CARD_CLASS, "relative overflow-hidden p-4 sm:px-6 sm:py-5")}>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-70 dark:opacity-100"
              style={{
                background:
                  "radial-gradient(420px 180px at 0% 0%, rgba(14,165,233,0.08), transparent 70%), radial-gradient(380px 180px at 100% 0%, rgba(16,185,129,0.07), transparent 70%)",
              }}
            />

            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="text-xs font-black tracking-wide text-foreground/90">
                  团队概况
                </span>
                <span className="truncate font-mono text-[11px] tabular-nums text-muted-foreground">
                  已激活 {memberStats.activeCount} / {memberStats.total}
                </span>
              </div>
              {memberStats.onlineCount > 0 ? (
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span>{memberStats.onlineCount} 人在线</span>
                </span>
              ) : (
                <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                  当前无人在线
                </span>
              )}
            </div>

            <div className="relative z-10 mt-3 grid gap-3 sm:mt-3.5 sm:gap-4 lg:grid-cols-[minmax(230px,auto)_minmax(0,1fr)] lg:items-center lg:gap-6">
              {/* 左侧主指标（移动端紧凑横排，桌面端经典竖排） */}
              <div className="min-w-0 lg:min-w-[230px] lg:border-r lg:border-black/6 lg:pr-6 dark:lg:border-white/8">
                <div className="hidden text-[11px] font-semibold text-muted-foreground/85 sm:block">
                  白名单总成员
                </div>
                <div className="flex items-center gap-3 sm:mt-1 sm:block">
                  <div className="flex shrink-0 items-baseline gap-1 font-mono tabular-nums">
                    <span className="text-[32px] leading-none font-black tracking-[-0.03em] text-foreground sm:text-[42px]">
                      {memberStats.total}
                    </span>
                    <span className="font-sans text-xs sm:text-sm font-bold text-muted-foreground">人</span>
                  </div>
                  <div className="min-w-0 flex-1 sm:mt-2.5">
                    <div className="mb-1 flex items-center justify-between text-[10.5px] sm:hidden">
                      <span className="font-semibold text-muted-foreground">白名单总成员</span>
                      <span className="font-mono font-black tabular-nums text-sky-600 dark:text-sky-400">
                        激活 {memberStats.activationRate}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-sky-500 transition-[width] duration-300"
                          style={{ width: `${memberStats.activationRate}%` }}
                        />
                      </div>
                      <span className="hidden shrink-0 font-mono text-[11px] font-black tabular-nums text-sky-600 dark:text-sky-400 sm:inline">
                        激活 {memberStats.activationRate}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 右侧通透三要素微面板（移动端 3 列齐平零空洞） */}
              <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-black/6 bg-black/[0.015] p-3 dark:border-white/8 dark:bg-white/[0.02] sm:gap-4 sm:p-4">
                <button
                  type="button"
                  onClick={() =>
                    setStatusFilter((prev) => (prev === "online" ? "all" : "online"))
                  }
                  className="min-w-0 cursor-pointer text-left transition-opacity hover:opacity-80"
                >
                  <div className="truncate text-[10.5px] sm:text-[11px] font-bold text-muted-foreground">当前在线</div>
                  <div className="mt-1 sm:mt-1.5 flex items-baseline gap-0.5 sm:gap-1 font-mono tabular-nums">
                    <span className="text-lg sm:text-2xl leading-none font-black text-emerald-600 dark:text-emerald-400">
                      {memberStats.onlineCount}
                    </span>
                    <span className="font-sans text-[10px] sm:text-[11px] font-semibold text-muted-foreground">
                      人
                    </span>
                  </div>
                  <div className="mt-1 sm:mt-1.5 truncate font-mono text-[10px] sm:text-[10.5px] tabular-nums text-muted-foreground/80">
                    {memberStats.onlineDeviceCount > 0
                      ? `设备 ${memberStats.onlineDeviceCount} 台`
                      : "无活跃设备"}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setStatusFilter((prev) =>
                      prev === "pending"
                        ? memberStats.disabledCount > 0
                          ? "disabled"
                          : "all"
                        : memberStats.pendingCount > 0
                          ? "pending"
                          : memberStats.disabledCount > 0
                            ? "disabled"
                            : "all"
                    )
                  }
                  className="min-w-0 cursor-pointer border-l border-black/6 pl-2.5 text-left transition-opacity hover:opacity-80 dark:border-white/7 sm:pl-4"
                >
                  <div className="truncate text-[10.5px] sm:text-[11px] font-bold text-muted-foreground">待入 / 禁用</div>
                  <div className="mt-1 sm:mt-1.5 flex items-baseline gap-1 font-mono tabular-nums">
                    <span className="text-lg sm:text-2xl leading-none font-black text-amber-600 dark:text-amber-400">
                      {memberStats.pendingCount}
                    </span>
                    <span className="text-xs font-bold text-muted-foreground/50">/</span>
                    <span className="text-lg sm:text-2xl leading-none font-black text-rose-600 dark:text-rose-400">
                      {memberStats.disabledCount}
                    </span>
                  </div>
                  <div className="mt-1 sm:mt-1.5 truncate text-[10px] sm:text-[10.5px] text-muted-foreground/80">
                    待 {memberStats.pendingCount} · 禁 {memberStats.disabledCount}
                  </div>
                </button>

                <div className="min-w-0 border-l border-black/6 pl-2.5 dark:border-white/7 sm:pl-4">
                  {canViewMemberOrders ? (
                    <>
                      <div className="truncate text-[10.5px] sm:text-[11px] font-bold text-muted-foreground">麦芽田</div>
                      <div className="mt-1 sm:mt-1.5 flex items-baseline gap-0.5 sm:gap-1 font-mono tabular-nums">
                        <span className="text-lg sm:text-2xl leading-none font-black text-sky-600 dark:text-sky-400">
                          {memberStats.cookieConfiguredCount}
                        </span>
                        <span className="font-sans text-[10px] sm:text-[11px] font-semibold text-muted-foreground">
                          <span className="sm:hidden">接入</span>
                          <span className="hidden sm:inline">人已接入</span>
                        </span>
                      </div>
                      <div className="mt-1 sm:mt-1.5 truncate font-mono text-[10px] sm:text-[10.5px] tabular-nums text-muted-foreground/80">
                        可用 {memberStats.cookieValidCount}
                        {memberStats.cookieAlertCount > 0
                          ? ` · 异常 ${memberStats.cookieAlertCount}`
                          : " · 正常"}
                      </div>
                    </>
                  ) : canViewRoleInfo ? (
                    <>
                      <div className="truncate text-[10.5px] sm:text-[11px] font-bold text-muted-foreground">角色覆盖</div>
                      <div className="mt-1 sm:mt-1.5 flex items-baseline gap-0.5 sm:gap-1 font-mono tabular-nums">
                        <span className="text-lg sm:text-2xl leading-none font-black text-sky-600 dark:text-sky-400">
                          {memberStats.assignedRoleCount}
                        </span>
                        <span className="font-sans text-[10px] sm:text-[11px] font-semibold text-muted-foreground">
                          / {memberStats.total}
                        </span>
                      </div>
                      <div className="mt-1 sm:mt-1.5 truncate text-[10px] sm:text-[10.5px] text-muted-foreground/80">
                        {roles.length} 套模板
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="truncate text-[10.5px] sm:text-[11px] font-bold text-muted-foreground">成员</div>
                      <div className="mt-1 sm:mt-1.5 flex items-baseline gap-0.5 sm:gap-1 font-mono tabular-nums">
                        <span className="text-lg sm:text-2xl leading-none font-black text-sky-600 dark:text-sky-400">
                          {memberStats.activeCount}
                        </span>
                        <span className="font-sans text-[10px] sm:text-[11px] font-semibold text-muted-foreground">
                          / {memberStats.total}
                        </span>
                      </div>
                      <div className="mt-1 sm:mt-1.5 truncate text-[10px] sm:text-[10.5px] text-muted-foreground/80">
                        已注册成员
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 3. 扁平直出筛选控制栏（不套外框，彻底杜绝角色下拉溢出） */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            {/* 搜索输入框 */}
            <div className="relative min-w-0 flex-1">
              <Search
                size={15}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="搜索成员姓名、邮箱或备注（支持拼音）..."
                aria-label="搜索成员姓名、邮箱或备注"
                className="h-10 w-full rounded-full border border-black/10 bg-white pl-9.5 pr-9 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-sky-500/50 dark:border-white/12 dark:bg-[#111622] sm:text-[13px]"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="清空搜索"
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:text-foreground"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              {/* 状态分段胶囊（移动端 4 列等分绝不溢出） */}
              <LayoutGroup>
              <div className="grid h-10 w-full grid-cols-4 items-center gap-0.5 rounded-full border border-black/10 bg-black/[0.03] p-[3px] dark:border-white/12 dark:bg-white/[0.04] sm:inline-flex sm:w-auto">
                {statusTabs.map((tab) => {
                  const active = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(tab.id)}
                      className={cn(
                        "relative isolate inline-flex h-full cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full px-1.5 text-[11.5px] font-bold leading-none transition-colors sm:shrink-0 sm:gap-1.5 sm:px-3 sm:text-xs",
                        active
                          ? "text-background dark:text-black"
                          : "text-muted-foreground hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06] dark:hover:text-white"
                      )}
                    >
                      {active ? (
                        <motion.span
                          layoutId="member-status-indicator"
                          aria-hidden="true"
                          className="absolute inset-0 -z-10 rounded-full bg-foreground shadow-xs dark:bg-white"
                          transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }}
                        />
                      ) : null}
                      <span>{tab.label}</span>
                      <span
                        className={cn(
                          "inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold leading-none tabular-nums transition-colors sm:h-[18px] sm:min-w-[18px] sm:px-1.5 sm:text-[10.5px]",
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
              </LayoutGroup>

              {/* 角色下拉筛选 */}
              {canViewRoleInfo && roleFilterOptions.length > 2 ? (
                <div className="w-full sm:w-36 sm:shrink-0">
                  <CustomSelect
                    options={roleFilterOptions}
                    value={roleFilter}
                    onChange={setRoleFilter}
                    searchable={false}
                    placeholder="全部角色"
                    triggerClassName="h-10 w-full rounded-full border border-black/10 bg-white px-3.5 text-xs font-bold text-foreground shadow-none dark:border-white/12 dark:bg-[#111622]"
                  />
                </div>
              ) : null}
            </div>
          </div>

          {/* 4. 桌面端成员表格 */}
          <div className={cn(SURFACE_CARD_CLASS, "hidden overflow-hidden md:block")}>
            <div className="w-full overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-black/[0.06] bg-black/[0.025] dark:border-white/[0.07] dark:bg-white/[0.03]">
                    <th className="w-12 px-4 py-3.5 text-center">
                      <div className="flex justify-center">
                        <SelectionCircleButton
                          checked={allFilteredSelected}
                          onClick={toggleSelectAllFiltered}
                          disabled={selectableFilteredEntries.length === 0}
                          title={allFilteredSelected ? "取消全选" : "全选当前列表"}
                        />
                      </div>
                    </th>
                    <th className="px-4 py-3.5 text-xs font-black text-foreground/85">成员信息</th>
                    <th className="px-4 py-3.5 text-center text-xs font-black text-foreground/85">
                      最后活动
                    </th>
                    <th className="px-4 py-3.5 text-center text-xs font-black text-foreground/85">
                      在线设备
                    </th>
                    {canViewRoleInfo ? (
                      <th className="px-4 py-3.5 text-center text-xs font-black text-foreground/85">
                        系统角色
                      </th>
                    ) : null}
                    <th className="px-4 py-3.5 text-center text-xs font-black text-foreground/85">
                      状态
                    </th>
                    <th className="px-5 py-3.5 text-center text-xs font-black text-foreground/85">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {isLoading ? (
                    <tr>
                      <td colSpan={canViewRoleInfo ? 7 : 6} className="py-20 text-center text-muted-foreground">
                        <Loader2 className="mx-auto mb-3 animate-spin text-foreground/60" size={28} />
                        <p className="text-xs font-semibold">正在整理成员目录...</p>
                      </td>
                    </tr>
                  ) : filteredEntries.length === 0 ? (
                    <tr>
                      <td colSpan={canViewRoleInfo ? 7 : 6} className="py-18 text-center">
                        <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl border border-black/8 bg-black/[0.025] text-muted-foreground/50 dark:border-white/10 dark:bg-white/[0.04]">
                          <Users size={20} />
                        </div>
                        <p className="text-sm font-bold text-foreground/85">未找到匹配的成员</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {hasActiveFilters ? "可尝试清空搜索词或切换状态筛选" : "点击右上角「邀请成员」添加团队账号"}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredEntries.map((entry) => {
                      const isRegistered = Boolean(entry.user);
                      const isSuperAdmin = entry.user?.role === "SUPER_ADMIN";
                      const canManageAccount = entry.user?.canManageAccount !== false && !isSuperAdmin;
                      const isSelected = selectedEmails.includes(entry.email);
                      const isOnline = Boolean(entry.user?.deviceSessions?.length);
                      const roleName = resolveRoleName(entry);

                      return (
                        <tr
                          key={entry.id}
                          className={cn(
                            "transition-colors",
                            isSelected
                              ? "bg-black/[0.035] dark:bg-white/[0.05]"
                              : "hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
                          )}
                        >
                          <td className="px-4 py-3 text-center">
                            <div className="flex justify-center">
                              {!canManageAccount ? (
                                <SelectionCircleButton checked={false} disabled title="不可勾选" />
                              ) : (
                                <SelectionCircleButton
                                  checked={isSelected}
                                  onClick={() => toggleSelectEmail(entry.email)}
                                />
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <MemberAvatar
                                isRegistered={isRegistered}
                                isOnline={isOnline}
                                email={entry.email}
                                name={entry.user?.name}
                                size="md"
                              />
                              <div className="flex min-w-0 flex-col">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-[13.5px] font-bold text-foreground">
                                    {isRegistered ? entry.user?.name || entry.email.split("@")[0] : "待邀请成员"}
                                  </span>
                                  {entry.remark && entry.remark !== "系统超级管理员" ? (
                                    <span className="inline-flex max-w-[160px] items-center truncate rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-px text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                      {entry.remark}
                                    </span>
                                  ) : null}
                                  {entry.user?.dataHidden ? (
                                    <span
                                      title="数据已隐藏，仅本人和超级管理员可见"
                                      className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/12 px-1.5 py-px text-[10px] font-bold text-amber-700 dark:text-amber-300"
                                    >
                                      <EyeOff size={10} />
                                      <span>已隐藏</span>
                                    </span>
                                  ) : null}
                                </div>
                                <span className="mt-0.5 truncate font-mono text-[11.5px] text-muted-foreground">
                                  {entry.email}
                                </span>
                              </div>
                            </div>
                          </td>

                          <td className="px-4 py-3 text-center">
                            <span className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
                              {isRegistered ? formatLastActiveAt(entry.user?.lastActiveAt) : "暂无记录"}
                            </span>
                          </td>

                          <td className="px-4 py-3 text-center">
                            <DevicePresence devices={entry.user?.deviceSessions} compact />
                          </td>

                          {canViewRoleInfo ? (
                            <td className="px-4 py-3 text-center">
                              <RoleBadge isSuperAdmin={isSuperAdmin} roleName={roleName} />
                            </td>
                          ) : null}

                          <td className="px-4 py-3 text-center">
                            {isRegistered ? (
                              <div className="flex shrink-0 justify-center">
                                <Switch
                                  checked={entry.user?.status === "ACTIVE"}
                                  onChange={() =>
                                    handleStatusToggle(entry.email, entry.user?.status || "ACTIVE")
                                  }
                                  disabled={!canManageMemberStatus || !canManageAccount}
                                />
                              </div>
                            ) : (
                              <span className="whitespace-nowrap rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-[10.5px] font-bold text-amber-700 dark:text-amber-300">
                                等待加入
                              </span>
                            )}
                          </td>

                          <td className="px-5 py-3 text-center">
                            <div className="flex justify-center">
                              <div className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-black/[0.07] bg-black/[0.02] p-1 dark:border-white/[0.08] dark:bg-white/[0.03]">
                                {renderDataVisibilityToggle(entry, true)}

                                {isRegistered &&
                                canViewMemberOrders &&
                                entry.user?.canViewData !== false
                                  ? (() => {
                                      const isConfigured = isMaiyatianConfigured(entry.user);
                                      return (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (!isConfigured) {
                                              showToast("该成员未配置麦芽田账号凭证", "info");
                                              return;
                                            }
                                            setViewOrdersUser({
                                              id: entry.user!.id,
                                              name: entry.user?.name || entry.email,
                                              email: entry.email,
                                              roleName: canViewRoleInfo
                                                ? entry.user?.roleProfile?.name || entry.roleProfile?.name
                                                : undefined,
                                            });
                                          }}
                                          disabled={!isConfigured}
                                          className={cn(
                                            "relative flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                                            isConfigured
                                              ? cn(cookieTone(entry.user!.id), "cursor-pointer hover:opacity-85")
                                              : "cursor-not-allowed text-muted-foreground/30 opacity-45"
                                          )}
                                          title={
                                            isConfigured
                                              ? `查看麦芽田订单数据（${cookieLabel(entry.user!.id)}）`
                                              : "该成员未配置麦芽田账号凭证"
                                          }
                                        >
                                          <ShoppingBag size={14.5} />
                                          {entry.user?.hasMaiyatianCookie &&
                                          entry.user?.maiyatianCookieCount &&
                                          entry.user.maiyatianCookieCount > 1 ? (
                                            <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-foreground px-0.5 font-mono text-[8.5px] font-black leading-none text-background ring-2 ring-white dark:bg-white dark:text-black dark:ring-[#111622]">
                                              {entry.user.maiyatianCookieCount}
                                            </span>
                                          ) : null}
                                        </button>
                                      );
                                    })()
                                  : null}

                                {isRegistered && canViewRoleInfo && canManageAccount ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingUserId(entry.user!.id);
                                      setCurrentRoleId(entry.user!.roleProfileId ?? null);
                                    }}
                                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-sky-500/14 hover:text-sky-600 dark:hover:text-sky-400"
                                    title="分配角色"
                                    aria-label="分配角色"
                                  >
                                    <Settings2 size={14.5} />
                                  </button>
                                ) : null}

                                {isRegistered && canManageMemberLibraries && canManageAccount ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAuthLibraryUserId(entry.user!.id);
                                      setSelectedLibraryIds(
                                        entry.user!.accessibleLibraries?.map((l) => l.id) || []
                                      );
                                    }}
                                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-teal-500/14 hover:text-teal-600 dark:hover:text-teal-400"
                                    title="商品库授权"
                                    aria-label="商品库授权"
                                  >
                                    <FolderLock size={14.5} />
                                  </button>
                                ) : null}

                                {canManageWhitelist ? (
                                  <button
                                    type="button"
                                    onClick={() => setEditingRemarkEntry(entry)}
                                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-amber-500/14 hover:text-amber-600 dark:hover:text-amber-400"
                                    title="编辑备注"
                                    aria-label="编辑备注"
                                  >
                                    <NotebookPen size={14.5} />
                                  </button>
                                ) : null}

                                {canManageWhitelist && canManageAccount ? (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteEmail(entry.email)}
                                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/14 hover:text-rose-600 dark:hover:text-rose-400"
                                    title={isRegistered ? "移除成员" : "撤销邀请"}
                                    aria-label={isRegistered ? "移除成员" : "撤销邀请"}
                                  >
                                    <Trash2 size={14.5} />
                                  </button>
                                ) : null}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 5. 移动端成员卡片列表（独立卡片，零嵌套框套框） */}
          <div className="space-y-2.5 md:hidden">
            {!isLoading && filteredEntries.length > 0 ? (
              <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
                <span className="font-mono tabular-nums">
                  共 {filteredEntries.length} 位成员
                </span>
                {selectableFilteredEntries.length > 0 ? (
                  <button
                    type="button"
                    onClick={toggleSelectAllFiltered}
                    className="inline-flex cursor-pointer items-center gap-1.5 font-bold text-foreground/85"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "inline-flex h-4.5 w-4.5 items-center justify-center rounded-full border transition-colors",
                        allFilteredSelected
                          ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                          : "border-black/22 bg-white dark:border-white/25 dark:bg-white/[0.04]"
                      )}
                    >
                      {allFilteredSelected ? <Check size={10} strokeWidth={3.5} /> : null}
                    </span>
                    <span>{allFilteredSelected ? "取消全选" : "全选"}</span>
                  </button>
                ) : null}
              </div>
            ) : null}

            {isLoading ? (
              <div className={cn(SURFACE_CARD_CLASS, "py-16 text-center text-muted-foreground")}>
                <Loader2 className="mx-auto mb-3 animate-spin text-foreground/60" size={26} />
                <p className="text-xs font-semibold">正在整理成员目录...</p>
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className={cn(SURFACE_CARD_CLASS, "py-16 text-center")}>
                <p className="text-sm font-bold text-foreground/85">未找到匹配的成员</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {hasActiveFilters ? "可尝试清空搜索词或切换状态筛选" : "暂无成员数据"}
                </p>
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const isRegistered = Boolean(entry.user);
                const isSuperAdmin = entry.user?.role === "SUPER_ADMIN";
                const canManageAccount = entry.user?.canManageAccount !== false && !isSuperAdmin;
                const isSelected = selectedEmails.includes(entry.email);
                const isOnline = Boolean(entry.user?.deviceSessions?.length);
                const roleName = resolveRoleName(entry);
                const actionsExpanded = Boolean(expandedMemberActions[entry.id]);

                return (
                  <div
                    key={entry.id}
                    className={cn(
                      "rounded-[22px] border bg-white p-3.5 transition-colors dark:bg-[#111622]",
                      isSelected
                        ? "border-foreground/50 dark:border-white/50"
                        : "border-black/8 dark:border-white/10"
                    )}
                  >
                    {/* 顶部：头像 + 信息 + 开关/勾选 */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <MemberAvatar
                          isRegistered={isRegistered}
                          isOnline={isOnline}
                          email={entry.email}
                          name={entry.user?.name}
                          size="md"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-bold text-foreground">
                              {isRegistered
                                ? entry.user?.name || entry.email.split("@")[0]
                                : "待邀请成员"}
                            </span>
                            {canViewRoleInfo ? (
                              <RoleBadge isSuperAdmin={isSuperAdmin} roleName={roleName} size="sm" />
                            ) : null}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className="max-w-[180px] truncate font-mono text-[11px] text-muted-foreground">
                              {entry.email}
                            </span>
                            {entry.remark && entry.remark !== "系统超级管理员" ? (
                              <span className="inline-flex max-w-[120px] items-center truncate rounded-full border border-amber-500/20 bg-amber-500/10 px-1.5 py-px text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                {entry.remark}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 pt-0.5">
                        {isRegistered ? (
                          <Switch
                            checked={entry.user?.status === "ACTIVE"}
                            onChange={() =>
                              handleStatusToggle(entry.email, entry.user?.status || "ACTIVE")
                            }
                            disabled={!canManageMemberStatus || !canManageAccount}
                          />
                        ) : (
                          <span className="shrink-0 rounded-full border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            等待加入
                          </span>
                        )}
                        {!canManageAccount ? (
                          <SelectionCircleButton checked={false} disabled title="不可勾选" />
                        ) : (
                          <SelectionCircleButton
                            checked={isSelected}
                            onClick={() => toggleSelectEmail(entry.email)}
                          />
                        )}
                      </div>
                    </div>

                    {/* 中部元数据双列 */}
                    <div className="mt-3 grid grid-cols-2 gap-2.5 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.03]">
                      <div className="min-w-0">
                        <div className="text-[10px] font-semibold text-muted-foreground">
                          最后活动
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11.5px] font-semibold tabular-nums text-foreground">
                          {isRegistered ? formatLastActiveAt(entry.user?.lastActiveAt) : "暂无记录"}
                        </div>
                      </div>
                      <div className="min-w-0 border-l border-black/[0.06] pl-2.5 dark:border-white/[0.07]">
                        <div className="text-[10px] font-semibold text-muted-foreground">
                          在线设备
                        </div>
                        <div className="mt-0.5 flex items-center truncate">
                          <DevicePresence devices={entry.user?.deviceSessions} />
                        </div>
                      </div>
                    </div>

                    {entry.user?.dataHidden ? (
                      <div className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        <EyeOff size={12} className="shrink-0" />
                        <span>数据已隐藏 · 仅本人和超级管理员可见</span>
                      </div>
                    ) : null}

                    {/* 移动端操作默认折叠，按成员单独展开 */}
                    <button
                      type="button"
                      onClick={() => setExpandedMemberActions((expanded) => ({ ...expanded, [entry.id]: !expanded[entry.id] }))}
                      aria-expanded={actionsExpanded}
                      className="mt-2.5 flex h-8.5 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-black/8 bg-black/[0.02] text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
                    >
                      <span>{actionsExpanded ? "收起操作" : "操作"}</span>
                      <ChevronDown size={14} className={cn("transition-transform", actionsExpanded && "rotate-180")} />
                    </button>
                    {actionsExpanded ? <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {renderDataVisibilityToggle(entry)}

                      {canManageWhitelist ? (
                        <button
                          type="button"
                          onClick={() => setEditingRemarkEntry(entry)}
                          className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-black/8 bg-black/[0.02] text-xs font-bold text-foreground/85 transition-colors hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
                        >
                          <NotebookPen size={13} className="text-amber-600 dark:text-amber-400" />
                          <span>备注</span>
                        </button>
                      ) : null}

                      {isRegistered && canViewRoleInfo && canManageAccount ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUserId(entry.user!.id);
                            setCurrentRoleId(entry.user!.roleProfileId ?? null);
                          }}
                          className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-black/8 bg-black/[0.02] text-xs font-bold text-foreground/85 transition-colors hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
                        >
                          <Settings2 size={13} className="text-sky-600 dark:text-sky-400" />
                          <span>分配角色</span>
                        </button>
                      ) : null}

                      {isRegistered &&
                      canViewMemberOrders &&
                      entry.user?.canViewData !== false
                        ? (() => {
                            const isConfigured = isMaiyatianConfigured(entry.user);
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isConfigured) {
                                    showToast("该成员未配置麦芽田账号凭证", "info");
                                    return;
                                  }
                                  setViewOrdersUser({
                                    id: entry.user!.id,
                                    name: entry.user?.name || entry.email,
                                    email: entry.email,
                                      roleName: canViewRoleInfo
                                        ? entry.user?.roleProfile?.name || entry.roleProfile?.name
                                        : undefined,
                                  });
                                }}
                                disabled={!isConfigured}
                                className={cn(
                                  "inline-flex h-8.5 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold transition-colors",
                                  isConfigured
                                    ? "cursor-pointer border-black/8 bg-black/[0.02] text-foreground/90 hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
                                    : "cursor-not-allowed border-black/[0.05] bg-black/[0.01] text-muted-foreground/45 dark:border-white/[0.06]"
                                )}
                              >
                                <ShoppingBag size={13} className="shrink-0" />
                                <span className="truncate">订单</span>
                                {isConfigured ? (
                                  <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-muted-foreground">
                                    <span
                                      className={cn(
                                        "h-1.5 w-1.5 rounded-full",
                                        cookieDotTone(entry.user!.id)
                                      )}
                                    />
                                    <span>{cookieShortLabel(entry.user!.id)}</span>
                                  </span>
                                ) : null}
                              </button>
                            );
                          })()
                        : null}

                      {isRegistered && canManageMemberLibraries && canManageAccount ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthLibraryUserId(entry.user!.id);
                            setSelectedLibraryIds(
                              entry.user!.accessibleLibraries?.map((l) => l.id) || []
                            );
                          }}
                          className="inline-flex h-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-black/8 bg-black/[0.02] text-xs font-bold text-foreground/85 transition-colors hover:bg-black/[0.05] dark:border-white/10 dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
                        >
                          <FolderLock size={13} className="shrink-0 text-teal-600 dark:text-teal-400" />
                          <span>商品库授权</span>
                        </button>
                      ) : null}

                      {canManageWhitelist && canManageAccount ? (
                        <button
                          type="button"
                          onClick={() => setDeleteEmail(entry.email)}
                          className={cn(
                            "inline-flex h-8.5 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-500/20 bg-rose-500/[0.07] text-xs font-bold text-rose-600 transition-colors hover:bg-rose-500/14 dark:text-rose-400",
                            isRegistered ? "col-span-2" : "col-span-1"
                          )}
                        >
                          <Trash2 size={13} className="shrink-0" />
                          <span>{isRegistered ? "移除成员" : "撤销邀请"}</span>
                        </button>
                      ) : null}
                    </div> : null}
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* 邀请新成员弹窗 */}
      {isInviteOpen && canManageWhitelist ? (
        <InviteMemberModal
          roles={canManageRoleAssignments ? roles : []}
          defaultRoleId={defaultInviteRoleId}
          canChooseRole={canManageRoleAssignments}
          onClose={() => setIsInviteOpen(false)}
          onSubmit={handleInviteSubmit}
          isInviting={isInviting}
        />
      ) : null}

      {/* 单个角色分配弹窗 */}
      {editingUserId && canManageRoleAssignments ? (
        <RoleAssignmentModal
          title="设置成员角色"
          subtitle={
            editingUserEntry
              ? `${editingUserEntry.user?.name || editingUserEntry.email} · 选择角色模板更新权限`
              : "选择一个角色模板以更新访问权限集"
          }
          roles={roles}
          currentRoleId={currentRoleId}
          onClose={() => setEditingUserId(null)}
          onSave={handleRoleSave}
          isSaving={isSaving}
        />
      ) : null}

      {/* 批量角色分配弹窗 */}
      {isBatchRoleOpen && canManageRoleAssignments ? (
        <RoleAssignmentModal
          title={`批量分配角色 (${selectedEntries.length} 人)`}
          subtitle="将为选中的成员统一更新角色模板"
          roles={roles}
          currentRoleId={null}
          onClose={() => setIsBatchRoleOpen(false)}
          onSave={runBatchRoleSave}
          isSaving={isSaving}
        />
      ) : null}

      {/* 编辑备注弹窗 */}
      {editingRemarkEntry && canManageWhitelist ? (
        <RemarkModal
          email={editingRemarkEntry.email}
          initialRemark={editingRemarkEntry.remark}
          onClose={() => setEditingRemarkEntry(null)}
          onSave={handleRemarkSave}
          isSaving={isSavingRemark}
        />
      ) : null}

      {/* 商品库访问授权弹窗 */}
      {authLibraryUserId ? (
        <LibraryAuthModal
          memberLabel={
            authLibraryEntry
              ? `${authLibraryEntry.user?.name || "成员"} (${authLibraryEntry.email})`
              : "配置可访问的商品模板库"
          }
          libraries={allLibraries}
          selectedLibraryIds={selectedLibraryIds}
          onChangeSelected={setSelectedLibraryIds}
          onClose={() => setAuthLibraryUserId(null)}
          onSave={handleSaveUserLibraries}
          isSaving={isSaving}
        />
      ) : null}

      {/* 移除确认弹窗 */}
      {canManageWhitelist ? (
        <ConfirmModal
          isOpen={Boolean(deleteEmail)}
          onClose={() => setDeleteEmail(null)}
          onConfirm={async () => {
            if (!deleteEmail) return;
            if (deleteEmail === "__BATCH__") {
              await runBatchDelete();
              setDeleteEmail(null);
              return;
            }
            const res = await fetch(`/api/admin/whitelist?email=${encodeURIComponent(deleteEmail)}`, {
              method: "DELETE",
            });
            if (res.ok) {
              showToast("已成功移除", "success");
              void fetchData(true);
            } else {
              showToast("操作失败", "error");
            }
            setDeleteEmail(null);
          }}
          title={(() => {
            if (deleteEmail === "__BATCH__") return "批量移除";
            const entry = entries.find((e) => e.email === deleteEmail);
            return entry?.user ? "移除成员" : "撤销邀请";
          })()}
          message={(() => {
            if (deleteEmail === "__BATCH__") {
              return `确定要批量移除选中的 ${selectedEntries.length} 个成员或邀请吗？`;
            }
            const entry = entries.find((e) => e.email === deleteEmail);
            return entry?.user
              ? `确定要移除成员 ${entry.user.name || deleteEmail} 吗？移除后该账号将无法登录且所有权限将被收回。`
              : `确定要撤销对 ${deleteEmail} 的入驻邀请吗？`;
          })()}
          variant="danger"
        />
      ) : null}

      {/* 底部批量操作栏 */}
      <ActionBar
        selectedCount={shouldHideActionBar || showLeaderboard ? 0 : selectedEntries.length}
        totalCount={selectableFilteredEntries.length}
        onToggleSelectAll={toggleSelectAllFiltered}
        onClear={() => setSelectedEmails([])}
        label="项"
        extraActions={[
          ...(canManageMemberStatus
            ? [
                {
                  label: "批量启用",
                  icon: <UserCheck size={14} />,
                  onClick: () => void runBatchStatusChange("ACTIVE"),
                  title: "批量启用",
                },
                {
                  label: "批量禁用",
                  icon: <Ban size={14} />,
                  onClick: () => void runBatchStatusChange("DISABLED"),
                  title: "批量禁用",
                },
              ]
            : []),
          ...(canManageRoleAssignments
            ? [
                {
                  label: "批量分配角色",
                  icon: <Settings2 size={14} />,
                  onClick: () => setIsBatchRoleOpen(true),
                  title: "批量分配角色",
                },
              ]
            : []),
          ...(canManageWhitelist
            ? [
                {
                  label: "批量移除",
                  icon: <Trash2 size={14} />,
                  onClick: () => setDeleteEmail("__BATCH__"),
                  title: "批量移除",
                  variant: "danger" as const,
                },
              ]
            : []),
        ].filter((action) => {
          if (
            (action.label === "批量启用" || action.label === "批量禁用") &&
            (isBatchRunning || selectedRegisteredEntries.length === 0)
          ) {
            return false;
          }
          if (action.label === "批量分配角色" && isSaving) return false;
          if (action.label === "批量移除" && isBatchRunning) return false;
          return true;
        })}
      />

      {/* 成员订单数据弹窗 */}
      <UserOrdersModal
        key={viewOrdersUser?.id || "closed"}
        isOpen={Boolean(viewOrdersUser)}
        onClose={() => setViewOrdersUser(null)}
        userId={viewOrdersUser?.id || null}
        userName={viewOrdersUser?.name}
        userEmail={viewOrdersUser?.email}
        roleName={canViewRoleInfo ? viewOrdersUser?.roleName : undefined}
        canViewProductCosts={
          sessionUser?.role === "SUPER_ADMIN" || sessionUser?.id === viewOrdersUser?.id
        }
        canManageOrders={sessionUser?.role === "SUPER_ADMIN"}
        canViewTodayOrders={canViewMemberOrdersToday}
        canViewAllOrders={canViewMemberOrdersAll}
        canViewProfitTrend={canViewMemberOrdersTrend}
      />
    </div>
  );
}
