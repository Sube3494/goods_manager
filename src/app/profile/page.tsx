"use client";

import { useState, useEffect, useRef } from "react";
import {
  User,
  Mail,
  Loader2,
  ExternalLink,
  Plus,
  Trash2,
  KeyRound,
  Send,
  Eye,
  EyeOff,
  ShieldCheck,
  Home,
  ChevronDown,
  CheckCircle2,
  Power,
  Truck,
  Store,
  Unplug,
  MapPin,
} from "lucide-react";
import { useUser } from "@/hooks/useUser";
import { useToast } from "@/components/ui/Toast";
import { Switch } from "@/components/ui/Switch";
import { motion } from "framer-motion";
import Image from "next/image";
import md5 from "blueimp-md5";
import { User as UserType, AddressItem } from "@/lib/types";
import { hasPermission, SessionUser } from "@/lib/permissions";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DeviceSessionManager } from "@/components/Profile/DeviceSessionManager";

type ShansongAccountStatus = {
  authorized: boolean;
  shopId: string | null;
  expiresAt: string | null;
  authorizedAt: string | null;
  boundShopId: string | null;
  boundShopName: string | null;
};

type ShansongProfileStatus = ShansongAccountStatus & {
  appConfigured: boolean;
  authUrl: string | null;
  accounts: ShansongAccountStatus[];
};

type ProfileShop = {
  id: string;
  name: string;
  address?: string | null;
};

type ProfileLibrary = {
  id: string;
  name: string;
};

export default function ProfilePage() {
  const { user, isLoading: isUserLoading } = useUser();
  const typedUser = user as unknown as UserType;
  const { showToast } = useToast();
  const canUseBrushSimulation = hasPermission(user as SessionUser | null, "brush:simulate");
  const [name, setName] = useState("");
  const [addressList, setAddressList] = useState<AddressItem[]>([]);
  const [libraries, setLibraries] = useState<ProfileLibrary[]>([]);
  const [shansongStatus, setShansongStatus] = useState<ShansongProfileStatus | null>(null);
  const [profileShops, setProfileShops] = useState<ProfileShop[]>([]);
  const [selectedShansongShopId, setSelectedShansongShopId] = useState("");
  const [isLoadingShansong, setIsLoadingShansong] = useState(true);
  const [isAuthorizingShansong, setIsAuthorizingShansong] = useState(false);
  const [isDisconnectingShansong, setIsDisconnectingShansong] = useState(false);
  const [confirmDisconnectShansong, setConfirmDisconnectShansong] = useState(false);
  const shansongAccounts = shansongStatus?.accounts || [];
  const selectedShansongAccount = shansongAccounts.find((account) => account.boundShopId === selectedShansongShopId) || null;
  const authorizedShansongCount = shansongAccounts.filter((account) => account.authorized).length;

  useEffect(() => {
    fetch("/api/product-libraries")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        const libs = Array.isArray(data) ? data : (data.libraries || []);
        setLibraries(Array.isArray(libs) ? libs as ProfileLibrary[] : []);
      })
      .catch((err) => console.error("Failed to load libraries:", err));
  }, []);

  const loadShansongSettings = async () => {
    setIsLoadingShansong(true);
    try {
      const [statusResponse, shopsResponse] = await Promise.all([
        fetch("/api/integrations/shansong", { cache: "no-store" }),
        fetch("/api/shops?source=shipping-addresses", { cache: "no-store" }),
      ]);
      const statusData = await statusResponse.json().catch(() => ({}));
      const shopsData = await shopsResponse.json().catch(() => ({}));
      if (!statusResponse.ok) throw new Error(statusData.error || "读取闪送配置失败");
      setShansongStatus(statusData as ShansongProfileStatus);
      const nextShops = Array.isArray(shopsData.shops) ? shopsData.shops as ProfileShop[] : [];
      setProfileShops(nextShops);
      setSelectedShansongShopId((current) => (
        nextShops.some((shop) => shop.id === current)
          ? current
          : String(statusData.boundShopId || nextShops[0]?.id || "")
      ));
    } catch (error) {
      showToast(error instanceof Error ? error.message : "读取闪送配置失败", "error");
    } finally {
      setIsLoadingShansong(false);
    }
  };

  useEffect(() => {
    void loadShansongSettings();
    const params = new URLSearchParams(window.location.search);
    const result = params.get("shansong");
    if (result === "connected") showToast("当前门店的闪送商户账号授权成功", "success");
    if (result === "error") showToast(params.get("message") || "闪送商户账号授权失败", "error");
    if (result) {
      params.delete("shansong");
      params.delete("message");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
      setActiveTab("delivery");
    }
    const hash = window.location.hash;
    if (hash === "#security-center") setActiveTab("security");
    else if (hash === "#delivery-integrations") setActiveTab("delivery");
    else if (hash === "#address-library") setActiveTab("addresses");
    else if (hash === "#profile-core") setActiveTab("profile");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const authorizeShansong = async () => {
    if (!selectedShansongShopId) {
      showToast("请先选择要授权的门店", "error");
      return;
    }
    setIsAuthorizingShansong(true);
    try {
      const response = await fetch(`/api/integrations/shansong?shopId=${encodeURIComponent(selectedShansongShopId)}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.authUrl) throw new Error(data.error || "生成闪送授权地址失败");
      window.location.href = data.authUrl;
    } catch (error) {
      showToast(error instanceof Error ? error.message : "发起闪送授权失败", "error");
      setIsAuthorizingShansong(false);
    }
  };

  const disconnectShansong = async () => {
    if (!selectedShansongShopId) {
      showToast("请选择要解除授权的门店", "error");
      return;
    }
    setIsDisconnectingShansong(true);
    try {
      const response = await fetch("/api/integrations/shansong", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId: selectedShansongShopId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "取消闪送授权失败");
      await loadShansongSettings();
      showToast("闪送商户账号已解除授权", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "取消闪送授权失败", "error");
    } finally {
      setIsDisconnectingShansong(false);
    }
  };

  useEffect(() => {
    if (libraries.length > 0 && addressList.length > 0) {
      let changed = false;
      const newList = addressList.map((item) => {
        if (!item.libraryId) {
          changed = true;
          return { ...item, libraryId: libraries[0].id };
        }
        return item;
      });
      if (changed) {
        setAddressList(newList);
      }
    }
  }, [libraries]);

  const [brushCommissionBoostEnabled, setBrushCommissionBoostEnabled] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [verificationCode, setVerificationCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [codeCooldown, setCodeCooldown] = useState(0);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "invalid" | "error">("idle");
  const [expandedAddressId, setExpandedAddressId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"profile" | "security" | "delivery" | "addresses">("profile");
  const [pendingDeleteAddress, setPendingDeleteAddress] = useState<{ id: string; label: string; index: number } | null>(null);
  const [addressCheckResult, setAddressCheckResult] = useState<{
    canDelete: boolean;
    shopProductCount: number;
    orderCount: number;
    shopName?: string;
    isLoading: boolean;
  } | null>(null);
  const initializedRef = useRef(false);
  const lastSavedSnapshotRef = useRef("");

  const buildProfileSnapshot = (
    nextName: string,
    nextAddressList: AddressItem[],
    nextBrushCommissionBoostEnabled: boolean,
    nextCanUseBrushSimulation: boolean
  ) =>
    JSON.stringify({
      name: nextName,
      shippingAddresses: nextAddressList,
      ...(nextCanUseBrushSimulation ? { brushCommissionBoostEnabled: nextBrushCommissionBoostEnabled } : {}),
    });

  const normalizeAddressDefaults = (list: AddressItem[]) => {
    let defaultAssigned = false;
    const normalized = list.map((item) => {
      const disabled = Boolean(item.disabled || item.isDisabled);
      const shouldBeDefault = !disabled && Boolean(item.isDefault) && !defaultAssigned;
      if (shouldBeDefault) {
        defaultAssigned = true;
      }
      return { ...item, disabled, isDisabled: undefined, isDefault: shouldBeDefault, serviceFeeRate: item.serviceFeeRate !== undefined && Number.isFinite(item.serviceFeeRate) ? item.serviceFeeRate : 0.06 };
    });
    if (!defaultAssigned) {
      const firstEnabledIndex = normalized.findIndex((item) => !item.disabled);
      if (firstEnabledIndex >= 0) {
        normalized[firstEnabledIndex] = { ...normalized[firstEnabledIndex], isDefault: true };
      }
    }
    return normalized;
  };

  useEffect(() => {
    if (!typedUser) {
      return;
    }

    const nextName = typedUser.name || "";
    setName(nextName);

    let nextAddressList: AddressItem[] = [];
    const addresses = typedUser?.shippingAddresses;
    if (Array.isArray(addresses)) {
      nextAddressList = normalizeAddressDefaults(addresses.map((item) => ({
          ...item,
          address: item.detailAddress || item.address || "",
          detailAddress: item.detailAddress || item.address || "",
          contactName: "",
          contactPhone: "",
          disabled: Boolean(item.disabled || item.isDisabled),
          isDisabled: undefined,
        })));
    } else if (typeof typedUser?.shippingAddress === "string" && typedUser.shippingAddress) {
      nextAddressList = [
        {
          id: "legacy",
          label: "常用地址",
          address: typedUser.shippingAddress,
          detailAddress: typedUser.shippingAddress,
          contactName: "",
          contactPhone: "",
          isDefault: true,
        },
      ];
    }
    setAddressList(nextAddressList);
    const nextBrushCommissionBoostEnabled = canUseBrushSimulation && Boolean(typedUser.brushCommissionBoostEnabled);
    setBrushCommissionBoostEnabled(nextBrushCommissionBoostEnabled);
    setExpandedAddressId((current) => current && nextAddressList.some((item) => item.id === current) ? current : null);
    lastSavedSnapshotRef.current = buildProfileSnapshot(nextName, nextAddressList, nextBrushCommissionBoostEnabled, canUseBrushSimulation);
    initializedRef.current = true;
    setSaveState("idle");
  }, [typedUser?.name, typedUser?.shippingAddress, typedUser?.shippingAddresses, typedUser?.brushCommissionBoostEnabled]);

  const saveProfile = async (nextName: string, nextAddressList: AddressItem[], nextBrushCommissionBoostEnabled: boolean, silent = true) => {
    const normalizedAddressList = normalizeAddressDefaults(nextAddressList);
    const snapshot = buildProfileSnapshot(nextName, normalizedAddressList, nextBrushCommissionBoostEnabled, canUseBrushSimulation);
    if (snapshot === lastSavedSnapshotRef.current) {
      setSaveState("saved");
      return true;
    }

    const lastSaved = JSON.parse(lastSavedSnapshotRef.current || "{}") as {
      name?: string;
      shippingAddresses?: AddressItem[];
      brushCommissionBoostEnabled?: boolean;
    };
    const hasNameChanged = nextName !== (lastSaved.name || "");
    const hasAddressesChanged = JSON.stringify(normalizedAddressList) !== JSON.stringify(lastSaved.shippingAddresses || []);
    const hasBrushSimulationChanged = nextBrushCommissionBoostEnabled !== Boolean(lastSaved.brushCommissionBoostEnabled);

    if (hasAddressesChanged) {
      const missingLabel = normalizedAddressList.find((item) => !String(item.label || "").trim());
      if (missingLabel) {
        setSaveState("invalid");
        if (!silent) {
          showToast("有门店缺少门店简称", "error");
        }
        return false;
      }

      const missingAddress = normalizedAddressList.find((item) => !String(item.detailAddress || "").trim());
      if (missingAddress) {
        setSaveState("invalid");
        if (!silent) {
          showToast("有门店缺少详细地址", "error");
        }
        return false;
      }
    }

    setSaveState("saving");
    setIsSaving(true);
    try {
      const payload: Record<string, unknown> = {};
      if (hasNameChanged) {
        payload.name = nextName;
      }
      if (hasAddressesChanged) {
        payload.shippingAddresses = normalizedAddressList;
      }
      if (canUseBrushSimulation && hasBrushSimulationChanged) {
        payload.brushCommissionBoostEnabled = nextBrushCommissionBoostEnabled;
      }

      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        lastSavedSnapshotRef.current = snapshot;
        setSaveState("saved");
        return true;
      } else {
        const data = await res.json().catch(() => null);
        setSaveState("error");
        showToast(data?.error || "更新失败", "error");
      }
    } catch (error) {
      console.error("Save profile failed:", error);
      setSaveState("error");
      showToast("网络错误", "error");
    } finally {
      setIsSaving(false);
    }
    return false;
  };

  const saveProfileRef = useRef(saveProfile);
  saveProfileRef.current = saveProfile;

  useEffect(() => {
    if (!initializedRef.current) {
      return;
    }

    const normalized = normalizeAddressDefaults(addressList);
    const snapshot = buildProfileSnapshot(name, normalized, brushCommissionBoostEnabled, canUseBrushSimulation);
    if (snapshot === lastSavedSnapshotRef.current) {
      setSaveState("saved");
      return;
    }

    const hasInvalidAddress = normalized.some((item) => !String(item.label || "").trim() || !String(item.detailAddress || "").trim());
    if (hasInvalidAddress) {
      setSaveState("invalid");
      return;
    }

    setSaveState("saving");
    const timer = window.setTimeout(() => {
      void saveProfileRef.current(name, addressList, brushCommissionBoostEnabled, true);
    }, 600);

    return () => window.clearTimeout(timer);
  }, [name, addressList, brushCommissionBoostEnabled, canUseBrushSimulation]);

  useEffect(() => {
    if (codeCooldown <= 0) {
      return;
    }

    const timer = setTimeout(() => {
      setCodeCooldown((current) => Math.max(0, current - 1));
    }, 1000);

    return () => clearTimeout(timer);
  }, [codeCooldown]);

  const getPasswordStrength = (value: string) => {
    if (!value) {
      return { label: "未设置", tone: "text-muted-foreground", bar: "bg-muted", score: 0 };
    }

    let score = 0;
    if (value.length >= 8) score += 1;
    if (/[A-Za-z]/.test(value)) score += 1;
    if (/\d/.test(value)) score += 1;
    if (/[^A-Za-z0-9]/.test(value) || value.length >= 12) score += 1;

    if (score <= 1) {
      return { label: "较弱", tone: "text-red-500", bar: "bg-red-500", score };
    }
    if (score <= 3) {
      return { label: "中等", tone: "text-amber-500", bar: "bg-amber-500", score };
    }

    return { label: "较强", tone: "text-emerald-500", bar: "bg-emerald-500", score };
  };

  const passwordStrength = getPasswordStrength(newPassword);
  const identityLabel = user?.role === "SUPER_ADMIN" ? "超级管理员" : (user?.roleProfile?.name || "普通成员");

  const handleSendVerificationCode = async () => {
    if (!user?.email || isSendingCode || codeCooldown > 0) {
      return;
    }

    if (!newPassword || !confirmPassword) {
      showToast("请先输入并确认新密码", "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      showToast("两次输入的新密码不一致", "error");
      return;
    }

    setIsSendingCode(true);
    try {
      const res = await fetch("/api/auth/forgot-password/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: user.email }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok) {
        setCodeCooldown(60);
        showToast("验证码已发送到当前登录邮箱", "success");
      } else {
        showToast(data?.error || "验证码发送失败", "error");
      }
    } catch (error) {
      console.error("Send verification code failed:", error);
      showToast("网络错误", "error");
    } finally {
      setIsSendingCode(false);
    }
  };

  const handleChangePassword = async () => {
    if (!user?.email || !verificationCode || !newPassword || !confirmPassword) {
      showToast("请完整填写验证码和新密码", "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      showToast("两次输入的新密码不一致", "error");
      return;
    }

    setIsChangingPassword(true);
    try {
      const verifyRes = await fetch("/api/auth/forgot-password/verify-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: user.email,
          code: verificationCode,
        }),
      });

      const verifyData = await verifyRes.json().catch(() => null);
      if (!verifyRes.ok || !verifyData?.resetToken) {
        showToast(verifyData?.error || "验证码校验失败", "error");
        return;
      }

      const resetRes = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: verifyData.resetToken,
          password: newPassword,
          confirmPassword,
        }),
      });

      const resetData = await resetRes.json().catch(() => null);
      if (resetRes.ok) {
        showToast("密码修改成功", "success");
        setVerificationCode("");
        setNewPassword("");
        setConfirmPassword("");
        setShowNewPassword(false);
        setShowConfirmPassword(false);
        setCodeCooldown(0);
      } else {
        showToast(resetData?.error || "修改密码失败", "error");
      }
    } catch (error) {
      console.error("Change password failed:", error);
      showToast("网络错误", "error");
    } finally {
      setIsChangingPassword(false);
    }
  };

  if (isUserLoading) {
    return (
      <div className="flex h-[60dvh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const tabs: Array<{
    id: "profile" | "security" | "delivery" | "addresses";
    label: string;
    mobileLabel: string;
    desc: string;
    icon: typeof User;
    badge?: number;
  }> = [
    { id: "profile", label: "基本资料", mobileLabel: "资料", desc: "管理头像、显示名称与个人偏好", icon: User },
    { id: "security", label: "账号安全", mobileLabel: "安全", desc: "修改登录密码并管理在线设备", icon: ShieldCheck },
    {
      id: "delivery",
      label: "配送授权",
      mobileLabel: "配送",
      desc: "按门店绑定闪送商户账号",
      icon: Truck,
      badge: authorizedShansongCount > 0 ? authorizedShansongCount : undefined,
    },
    {
      id: "addresses",
      label: "收货地址",
      mobileLabel: "地址",
      desc: "维护常用门店简称、抽出率与地址",
      icon: MapPin,
      badge: addressList.length > 0 ? addressList.length : undefined,
    },
  ];

  const handleTabChange = (tab: "profile" | "security" | "delivery" | "addresses") => {
    setActiveTab(tab);
    const hashMap = {
      profile: "#profile-core",
      security: "#security-center",
      delivery: "#delivery-integrations",
      addresses: "#address-library",
    };
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${hashMap[tab]}`);
  };

  return (
    <div className="w-full min-w-0 space-y-3.5 sm:space-y-5 overflow-x-hidden pb-12">
      {/* 1. 与系统设置一致的顶部无框大标题与状态操作栏 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <a
            href="https://cravatar.cn/"
            target="_blank"
            rel="noopener noreferrer"
            title="前往 Cravatar 更换头像"
            className="group relative flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-black/10 bg-black/[0.03] shadow-xs dark:border-white/15 dark:bg-white/[0.06]"
          >
            {user?.email ? (
              <Image
                src={`https://cravatar.cn/avatar/${md5(user.email)}?d=mp&s=200`}
                alt="当前用户头像"
                fill
                className="object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <User size={22} className="text-muted-foreground" />
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
              <ExternalLink size={14} className="text-white" />
            </span>
          </a>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                个人中心
              </h1>
              <span className="inline-flex shrink-0 items-center rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-0.5 text-[11px] font-bold text-foreground dark:border-white/[0.12] dark:bg-white/[0.06]">
                {identityLabel}
              </span>
              {saveState === "saving" ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-600 dark:text-sky-400">
                  <Loader2 size={11} className="animate-spin" />
                  正在保存
                </span>
              ) : saveState === "invalid" ? (
                <span className="inline-flex shrink-0 items-center rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                  待补全地址信息
                </span>
              ) : saveState === "error" ? (
                <span className="inline-flex shrink-0 items-center rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                  保存失败
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 size={11} />
                  改动自动保存
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-xs sm:text-sm text-muted-foreground">
              {user?.email || "未绑定邮箱"}{name.trim() ? ` · ${name.trim()}` : ""}
            </p>
          </div>
        </div>
      </div>

      {/* 2. 与系统设置一致的单行圆胶囊分段页签栏 */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="grid grid-cols-4 gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] p-1 dark:border-white/[0.08] dark:bg-white/[0.04] sm:inline-flex">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={`relative z-0 inline-flex h-8.5 sm:h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 sm:px-4 text-xs font-bold whitespace-nowrap transition-colors ${
                  isActive
                    ? "text-background dark:text-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="profile-active-tab"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 -z-10 rounded-full bg-foreground shadow-xs dark:bg-white"
                  />
                )}
                <Icon size={14} className="hidden shrink-0 sm:block" />
                <span className="sm:hidden">{tab.mobileLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`hidden rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none sm:inline-flex ${
                      isActive
                        ? "bg-background/20 text-background dark:bg-black/15 dark:text-black"
                        : "bg-black/[0.06] text-muted-foreground dark:bg-white/[0.08]"
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <span className="hidden text-xs text-muted-foreground lg:inline">
          {tabs.find((t) => t.id === activeTab)?.desc}
        </span>
      </div>

      {/* 3. 直出页签内容区（统一 #111622 / white 圆角卡片语言） */}
      <div className="min-w-0">
        {activeTab === "profile" && (
          <motion.div
            key="profile"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3.5 sm:space-y-5"
          >
            <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
              <div className="flex items-center gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
                <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                  <User size={15} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-foreground">账号资料</h3>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">用于系统内展示的昵称与登录账号信息</p>
                </div>
              </div>

              <div className="grid gap-4 p-4 sm:grid-cols-2 sm:gap-5 sm:p-6">
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    显示名称
                  </label>
                  <input
                    type="text"
                    placeholder="请输入您的真实姓名或昵称"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-11 w-full rounded-2xl border border-black/[0.1] bg-black/[0.02] px-4 text-sm outline-none transition-colors focus:border-foreground/30 focus:bg-white dark:border-white/[0.1] dark:bg-white/[0.04] dark:focus:border-white/30 dark:focus:bg-white/[0.06]"
                  />
                </div>

                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    登录邮箱
                  </label>
                  <input
                    type="email"
                    value={user?.email || ""}
                    disabled
                    className="h-11 w-full cursor-not-allowed rounded-2xl border border-black/[0.06] bg-black/[0.03] px-4 text-sm text-muted-foreground dark:border-white/[0.06] dark:bg-white/[0.03]"
                  />
                </div>
              </div>
            </section>

            {canUseBrushSimulation ? (
              <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
                <div className="flex items-center justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-violet-500/20 bg-violet-500/10 text-violet-600 dark:text-violet-400">
                      <Power size={15} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-base font-black text-foreground">刷单模拟显示</h3>
                      <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">只影响刷单页看到的模拟金额，不会改动订单原始数据</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className={`hidden text-xs font-bold sm:inline ${brushCommissionBoostEnabled ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                      {brushCommissionBoostEnabled ? "已开启" : "已关闭"}
                    </span>
                    <Switch checked={brushCommissionBoostEnabled} onChange={setBrushCommissionBoostEnabled} />
                  </div>
                </div>
              </section>
            ) : null}
          </motion.div>
        )}

        {activeTab === "security" && (
          <motion.div
            key="security"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-3.5 sm:space-y-5"
          >
            <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
              <div className="flex flex-col gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
                    <KeyRound size={15} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-black text-foreground">修改登录密码</h3>
                    <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">设置新密码并通过当前登录邮箱验证码确认</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleChangePassword}
                  disabled={isChangingPassword || !verificationCode || !newPassword || !confirmPassword}
                  className="inline-flex h-9 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-bold text-background shadow-xs transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-35 dark:bg-white dark:text-black sm:w-auto sm:self-auto"
                >
                  {isChangingPassword ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />}
                  确认更新密码
                </button>
              </div>

              <div className="space-y-4 p-4 sm:p-6">
                <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
                  {[
                    {
                      label: "新密码",
                      value: newPassword,
                      setValue: setNewPassword,
                      show: showNewPassword,
                      setShow: setShowNewPassword,
                      placeholder: "请输入新密码",
                    },
                    {
                      label: "确认新密码",
                      value: confirmPassword,
                      setValue: setConfirmPassword,
                      show: showConfirmPassword,
                      setShow: setShowConfirmPassword,
                      placeholder: "请再次输入新密码",
                    },
                  ].map((field) => (
                    <div key={field.label} className="space-y-2">
                      <label className="text-xs font-bold text-foreground">{field.label}</label>
                      <div className="relative">
                        <input
                          type={field.show ? "text" : "password"}
                          value={field.value}
                          onChange={(e) => field.setValue(e.target.value)}
                          placeholder={field.placeholder}
                          className="h-11 w-full rounded-2xl border border-black/[0.1] bg-black/[0.02] px-4 pr-11 text-sm outline-none transition-colors focus:border-foreground/30 focus:bg-white dark:border-white/[0.1] dark:bg-white/[0.04] dark:focus:border-white/30 dark:focus:bg-white/[0.06]"
                        />
                        <button
                          type="button"
                          onClick={() => field.setShow((prev: boolean) => !prev)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          aria-label={field.show ? "隐藏密码" : "显示密码"}
                        >
                          {field.show ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {newPassword ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-4 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
                    <span className="shrink-0 text-[11px] font-medium text-muted-foreground">密码强度</span>
                    <div className="grid flex-1 grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((level) => (
                        <div key={level} className={`h-1.5 rounded-full transition-colors ${passwordStrength.score >= level ? passwordStrength.bar : "bg-black/10 dark:bg-white/10"}`} />
                      ))}
                    </div>
                    <span className={`shrink-0 text-[11px] font-bold ${passwordStrength.tone}`}>{passwordStrength.label}</span>
                  </div>
                ) : null}

                <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_auto]">
                  <input
                    type="text"
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value)}
                    placeholder="请输入 6 位邮箱验证码"
                    className="h-11 w-full rounded-2xl border border-black/[0.1] bg-black/[0.02] px-4 text-sm outline-none transition-colors focus:border-foreground/30 focus:bg-white dark:border-white/[0.1] dark:bg-white/[0.04] dark:focus:border-white/30 dark:focus:bg-white/[0.06]"
                  />
                  <button
                    type="button"
                    onClick={handleSendVerificationCode}
                    disabled={isSendingCode || codeCooldown > 0 || !user?.email || !newPassword || !confirmPassword || newPassword !== confirmPassword}
                    className="inline-flex h-11 min-w-[148px] cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-black/10 bg-white px-5 text-xs font-bold text-foreground transition-colors hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/12 dark:bg-white/[0.05] dark:hover:bg-white/10"
                  >
                    {isSendingCode ? <Loader2 size={14} className="animate-spin" /> : <Send size={13} />}
                    <span>{codeCooldown > 0 ? `${codeCooldown}s 后重试` : "发送验证码"}</span>
                  </button>
                </div>
              </div>
            </section>

            <DeviceSessionManager />
          </motion.div>
        )}

        {activeTab === "delivery" && (
          <motion.section
            key="delivery"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]"
          >
            <div className="flex flex-col gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-blue-500/20 bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  <Truck size={15} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-black text-foreground">闪送商户账号</h3>
                    {shansongStatus ? (
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        authorizedShansongCount > 0
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : "border-black/[0.08] bg-black/[0.03] text-muted-foreground dark:border-white/[0.1] dark:bg-white/[0.05]"
                      }`}>
                        {authorizedShansongCount > 0 ? `已授权 ${authorizedShansongCount} 家门店` : "未授权"}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">每家门店可分别授权自己的闪送商户账号，询价下单自动匹配</p>
                </div>
              </div>

              {!isLoadingShansong && (
                <div className="flex w-full shrink-0 flex-wrap gap-2 sm:w-auto">
                  {shansongStatus?.appConfigured && selectedShansongShopId ? (
                    <button
                      type="button"
                      onClick={() => void authorizeShansong()}
                      disabled={isAuthorizingShansong}
                      className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-blue-600 px-4 text-xs font-bold text-white transition-colors hover:bg-blue-500 disabled:opacity-50 sm:flex-none"
                    >
                      {isAuthorizingShansong ? <Loader2 size={13} className="animate-spin" /> : <ExternalLink size={13} />}
                      {selectedShansongAccount?.authorized ? "重新授权此门店" : "授权此门店"}
                    </button>
                  ) : null}
                  {selectedShansongAccount?.authorized ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnectShansong(true)}
                      disabled={isDisconnectingShansong}
                      className="inline-flex h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-rose-500/20 bg-rose-500/10 px-4 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-500/15 disabled:opacity-50 dark:text-rose-400 sm:flex-none"
                    >
                      {isDisconnectingShansong ? <Loader2 size={13} className="animate-spin" /> : <Unplug size={13} />}
                      解除授权
                    </button>
                  ) : null}
                </div>
              )}
            </div>

            <div className="p-4 sm:p-6">
              {isLoadingShansong ? (
                <div className="flex min-h-32 items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 size={16} className="animate-spin" />
                  正在读取闪送配置…
                </div>
              ) : !shansongStatus?.appConfigured ? (
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/[0.07] px-4 py-3 text-xs text-amber-700 dark:text-amber-300">
                  服务端尚未配置闪送开放平台 appKey、appSecret 和 redirectUrl，配置完成后即可发起商户授权。
                </div>
              ) : (
                <div className="space-y-2.5">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Store size={13} className="text-blue-600 dark:text-blue-400" />
                    选择要管理授权的门店
                  </label>
                  <CustomSelect
                    options={profileShops.map((shop) => ({ value: shop.id, label: `${shop.name}${shop.address ? ` · ${shop.address}` : ""}` }))}
                    value={selectedShansongShopId}
                    onChange={setSelectedShansongShopId}
                    placeholder={profileShops.length ? "请选择要授权闪送账号的门店" : "请先在收货地址中创建门店"}
                    triggerClassName="h-11 w-full rounded-2xl border border-black/[0.1] bg-black/[0.02] px-4 text-sm font-medium text-foreground dark:border-white/[0.1] dark:bg-white/[0.04]"
                    searchable
                    searchPlaceholder="搜索门店名称或地址…"
                  />
                  {selectedShansongAccount?.authorizedAt ? (
                    <p className="text-xs text-muted-foreground">
                      当前门店：{selectedShansongAccount.boundShopName || "未知门店"} · 闪送商户 ID：{selectedShansongAccount.shopId || "未返回"}
                    </p>
                  ) : selectedShansongShopId ? (
                    <p className="text-xs text-muted-foreground">当前门店尚未授权闪送商户账号。</p>
                  ) : null}
                </div>
              )}
            </div>
          </motion.section>
        )}

        {activeTab === "addresses" && (
          <motion.section
            key="addresses"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]"
          >
            <div className="flex flex-col gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <MapPin size={15} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-foreground">收货地址库</h3>
                  <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">共 {addressList.length} 个门店地址，采购时可直接复用</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const incomplete = addressList.find(
                    (item) => !String(item.label || "").trim() || !String(item.detailAddress || "").trim()
                  );
                  if (incomplete) {
                    setExpandedAddressId(incomplete.id);
                    showToast("请先补全当前未完成的门店地址", "warning");
                    return;
                  }
                  const newAddress = { id: Math.random().toString(36).slice(2, 11), label: "", address: "", detailAddress: "", contactName: "", contactPhone: "", isDefault: addressList.every((item) => item.disabled), disabled: false, serviceFeeRate: 0.06, libraryId: libraries[0]?.id || "" };
                  setAddressList([newAddress, ...addressList]);
                  setExpandedAddressId(newAddress.id);
                }}
                className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 self-start rounded-full bg-foreground px-4 text-xs font-bold text-background shadow-xs transition-opacity hover:opacity-90 dark:bg-white dark:text-black sm:self-auto"
              >
                <Plus size={14} />
                添加地址
              </button>
            </div>

            {addressList.length === 0 ? (
              <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                <Home size={26} className="text-muted-foreground/45" />
                <p className="text-sm font-bold text-foreground">地址库还是空的</p>
                <p className="text-xs text-muted-foreground">点击右上角「添加地址」创建第一个门店地址</p>
              </div>
            ) : (
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                {addressList.map((item, index) => {
                  const isExpanded = expandedAddressId === item.id;
                  const matchedLib = libraries.length > 1 ? libraries.find((lib) => lib.id === item.libraryId) : null;
                  return (
                    <div key={item.id} className={item.disabled ? "bg-black/[0.015] opacity-75 dark:bg-white/[0.02]" : ""}>
                      <div className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                        <button
                          type="button"
                          onClick={() => setExpandedAddressId(isExpanded ? null : item.id)}
                          className="flex min-w-0 flex-1 items-start gap-3 text-left"
                        >
                          <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.03] text-xs font-black text-foreground dark:border-white/[0.1] dark:bg-white/[0.05]">
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-black text-foreground">
                                {String(item.label || "").trim() || "未命名门店"}
                              </span>
                              {item.isDefault && (
                                <span className="rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                  默认
                                </span>
                              )}
                              {item.disabled && (
                                <span className="rounded-full border border-black/[0.08] bg-black/[0.04] px-2 py-0.5 text-[10px] font-bold text-muted-foreground dark:border-white/[0.1] dark:bg-white/[0.06]">
                                  已禁用
                                </span>
                              )}
                              {matchedLib && (
                                <span className="rounded-full border border-violet-500/20 bg-violet-500/10 px-2 py-0.5 text-[10px] font-bold text-violet-600 dark:text-violet-400">
                                  {matchedLib.name}
                                </span>
                              )}
                              {item.serviceFeeRate !== undefined && (
                                <span className="rounded-full border border-black/[0.08] bg-black/[0.03] px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground dark:border-white/[0.1] dark:bg-white/[0.05]">
                                  {(item.serviceFeeRate * 100).toFixed(1).replace(/\.0$/, "")}%
                                </span>
                              )}
                            </div>
                            <div className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                              {item.detailAddress || "请补全详细地址"}
                            </div>
                          </div>
                        </button>

                        <div className="flex w-full shrink-0 items-center justify-end gap-1.5 border-t border-black/[0.05] pt-2.5 dark:border-white/[0.05] sm:w-auto sm:border-0 sm:pt-0 sm:self-center">
                          <button
                            type="button"
                            onClick={() => {
                              const newList = normalizeAddressDefaults(addressList.map((address, addressIndex) =>
                                addressIndex === index
                                  ? { ...address, disabled: !address.disabled, isDisabled: undefined, isDefault: address.disabled ? address.isDefault : false }
                                  : address
                              ));
                              setAddressList(newList);
                            }}
                            className={`inline-flex h-8.5 cursor-pointer items-center gap-1 rounded-full border px-3 text-xs font-bold transition-colors ${
                              item.disabled
                                ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"
                                : "border-black/[0.1] bg-white text-muted-foreground hover:bg-black/5 hover:text-foreground dark:border-white/[0.12] dark:bg-white/[0.04] dark:hover:bg-white/10"
                            }`}
                          >
                            <Power size={12} />
                            {item.disabled ? "启用" : "禁用"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const newList = normalizeAddressDefaults(addressList.map((address, addressIndex) => ({
                                ...address,
                                isDefault: addressIndex === index,
                              })));
                              setAddressList(newList);
                            }}
                            disabled={Boolean(item.isDefault) || Boolean(item.disabled)}
                            className={`inline-flex h-8.5 cursor-pointer items-center gap-1 rounded-full border px-3 text-xs font-bold transition-colors ${
                              item.isDefault
                                ? "cursor-default border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                : item.disabled
                                ? "cursor-not-allowed border-black/[0.06] text-muted-foreground/40 dark:border-white/[0.06]"
                                : "border-black/[0.1] bg-white text-muted-foreground hover:bg-black/5 hover:text-foreground dark:border-white/[0.12] dark:bg-white/[0.04] dark:hover:bg-white/10"
                            }`}
                          >
                            <CheckCircle2 size={12} />
                            {item.isDefault ? "默认" : "设默认"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedAddressId(isExpanded ? null : item.id)}
                            className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-black/[0.1] bg-white text-muted-foreground hover:bg-black/5 hover:text-foreground dark:border-white/[0.12] dark:bg-white/[0.04] dark:hover:bg-white/10"
                            aria-label="展开编辑"
                          >
                            <ChevronDown size={14} className={`transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              const pendingInfo = {
                                id: item.id,
                                label: String(item.label || "").trim() || `地址 #${index + 1}`,
                                index,
                              };
                              setPendingDeleteAddress(pendingInfo);
                              setAddressCheckResult({ canDelete: false, shopProductCount: 0, orderCount: 0, isLoading: true });
                              try {
                                const res = await fetch(`/api/user/address-check?addressId=${encodeURIComponent(item.id)}`);
                                if (res.ok) {
                                  const data = await res.json();
                                  setAddressCheckResult({ ...data, isLoading: false });
                                } else {
                                  setAddressCheckResult({ canDelete: true, shopProductCount: 0, orderCount: 0, isLoading: false });
                                }
                              } catch {
                                setAddressCheckResult({ canDelete: true, shopProductCount: 0, orderCount: 0, isLoading: false });
                              }
                            }}
                            className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-600 transition-colors hover:bg-rose-500/15 dark:text-rose-400"
                            title="删除此地址"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {isExpanded ? (
                        <div className="space-y-3.5 border-t border-black/[0.06] bg-black/[0.015] px-4 py-4 dark:border-white/[0.06] dark:bg-white/[0.02] sm:px-6">
                          <div className="grid gap-3.5 sm:grid-cols-[minmax(0,1fr)_160px]">
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-foreground">
                                门店简称<span className="ml-0.5 text-rose-500">*</span>
                              </label>
                              <input
                                type="text"
                                placeholder="例如：遵义店"
                                value={item.label}
                                onChange={(e) => {
                                  const newList = [...addressList];
                                  newList[index] = { ...newList[index], label: e.target.value };
                                  setAddressList(newList);
                                }}
                                className={`h-10 w-full rounded-2xl border bg-white px-4 text-sm outline-none transition-colors focus:border-foreground/30 dark:bg-white/[0.04] dark:focus:border-white/30 ${
                                  String(item.label || "").trim() ? "border-black/[0.1] dark:border-white/[0.1]" : "border-rose-500/40"
                                }`}
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-foreground">抽出率</label>
                              <div className="relative">
                                <input
                                  type="number"
                                  placeholder="6"
                                  step="0.1"
                                  value={item.serviceFeeRate !== undefined ? (item.serviceFeeRate * 100).toString() : ""}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value);
                                    const newList = [...addressList];
                                    newList[index] = { ...newList[index], serviceFeeRate: isNaN(val) ? undefined : val / 100 };
                                    setAddressList(newList);
                                  }}
                                  className="h-10 w-full rounded-2xl border border-black/[0.1] bg-white px-4 pr-8 font-mono text-sm outline-none transition-colors focus:border-foreground/30 dark:border-white/[0.1] dark:bg-white/[0.04] dark:focus:border-white/30"
                                />
                                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-foreground">
                              详细地址<span className="ml-0.5 text-rose-500">*</span>
                            </label>
                            <textarea
                              placeholder="请输入门店详细收货地址"
                              value={item.detailAddress || ""}
                              onChange={(e) => {
                                const newList = [...addressList];
                                newList[index] = { ...newList[index], detailAddress: e.target.value, address: e.target.value, contactName: "", contactPhone: "" };
                                setAddressList(newList);
                              }}
                              rows={2}
                              className="w-full rounded-2xl border border-black/[0.1] bg-white px-4 py-2.5 text-sm leading-relaxed outline-none transition-colors focus:border-foreground/30 dark:border-white/[0.1] dark:bg-white/[0.04] dark:focus:border-white/30"
                            />
                          </div>

                          {libraries.length > 1 && (
                            <div className="space-y-1.5">
                              <label className="text-xs font-bold text-foreground">绑定商品库</label>
                              <CustomSelect
                                options={libraries.map((lib) => ({ value: lib.id, label: lib.name }))}
                                value={item.libraryId || libraries[0]?.id || ""}
                                onChange={(val) => {
                                  const newList = [...addressList];
                                  newList[index] = { ...newList[index], libraryId: val };
                                  setAddressList(newList);
                                }}
                                triggerClassName="h-10 w-full rounded-2xl border border-black/[0.1] bg-white px-4 text-sm font-medium text-foreground dark:border-white/[0.1] dark:bg-white/[0.04]"
                                searchable={true}
                                searchPlaceholder="选择或搜索商品库..."
                              />
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.section>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmDisconnectShansong}
        onClose={() => setConfirmDisconnectShansong(false)}
        onConfirm={() => {
          setConfirmDisconnectShansong(false);
          void disconnectShansong();
        }}
        title="解除当前门店闪送授权"
        message={`解除后，“${selectedShansongAccount?.boundShopName || "当前门店"}”的订单将不再显示个人闪送报价，其他门店授权不受影响；已产生的闪送订单不会自动取消。`}
        confirmLabel="确认解除"
        cancelLabel="保留授权"
        variant="danger"
      />

      {/* 门店收货地址删除二次确认弹窗 */}
      <ConfirmModal
        isOpen={Boolean(pendingDeleteAddress)}
        onClose={() => { setPendingDeleteAddress(null); setAddressCheckResult(null); }}
        onConfirm={() => {
          if (!pendingDeleteAddress) return;
          if (!addressCheckResult?.canDelete) return;
          const { id, index } = pendingDeleteAddress;
          const targetItem = addressList[index];
          const remaining = addressList.filter((_, i) => i !== index);
          const updatedList = normalizeAddressDefaults(
            targetItem?.isDefault && remaining.length > 0
              ? remaining.map((address, addressIndex) => ({ ...address, isDefault: addressIndex === 0 }))
              : remaining
          );
          setAddressList(updatedList);
          if (expandedAddressId === id) {
            setExpandedAddressId(null);
          }
          setPendingDeleteAddress(null);
          setAddressCheckResult(null);
          showToast("地址已从列表中移除，将自动保存生效", "info");
        }}
        title={addressCheckResult?.canDelete === false && !addressCheckResult?.isLoading ? "无法删除此地址" : "确认删除收货地址"}
        message={
          <div className="space-y-3 text-left">
            {addressCheckResult?.isLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 size={14} className="animate-spin" />
                <span>正在检查关联数据...</span>
              </div>
            ) : addressCheckResult?.canDelete === false ? (
              <>
                <p className="text-sm font-medium text-foreground">
                  门店“<span className="font-bold text-destructive">{pendingDeleteAddress?.label}</span>”存在关联业务数据，无法删除。
                </p>
                <div className="rounded-xl border border-amber-200/60 bg-amber-50/60 px-4 py-3 dark:border-amber-900/40 dark:bg-amber-950/20">
                  <p className="text-xs font-bold text-amber-700 dark:text-amber-400 mb-1.5">关联数据</p>
                  <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-400">
                    {(addressCheckResult.orderCount ?? 0) > 0 && (
                      <li className="flex justify-between"><span>外卖订单</span><span className="font-bold">{addressCheckResult.orderCount} 笔</span></li>
                    )}
                    {(addressCheckResult.shopProductCount ?? 0) > 0 && (
                      <li className="flex justify-between"><span>门店商品</span><span className="font-bold">{addressCheckResult.shopProductCount} 件</span></li>
                    )}
                  </ul>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed border-l-2 border-muted-foreground/20 pl-3">
                  展开该地址修改昵称或地址内容，保存后系统自动同步全部关联数据。
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground">
                  确定要删除门店“<span className="font-bold text-destructive">{pendingDeleteAddress?.label}</span>”的收货地址吗？
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed border-l-2 border-destructive/30 pl-3">
                  该地址关联系统中的门店简称、采购订单、刷单计划及外卖订单分布，删除后将无法恢复。
                </p>
              </>
            )}
          </div>
        }
        confirmLabel={addressCheckResult?.canDelete === false ? "无法删除" : "确认删除"}
        cancelLabel="取消"
        variant={addressCheckResult?.canDelete === false ? "warning" : "danger"}
        confirmDisabled={addressCheckResult?.isLoading || addressCheckResult?.canDelete === false}
      />

    </div>
  );
}
