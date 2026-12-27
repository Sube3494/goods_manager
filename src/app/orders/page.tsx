"use client";

import { Component, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import {
  ArrowUp,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  Link,
  Loader2,
  MapPin,
  Package2,
  Layers,
  RefreshCw,
  Repeat2,
  Search,
  Settings2,
  ShoppingBag,
  Store,
  TimerReset,
  Truck,
  X,
  Plus,
  Paintbrush,
  Pencil,
  Trash2,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { EmptyState } from "@/components/ui/EmptyState";
import { TodayOrdersView } from "./TodayOrdersView";
import { AllOrdersView } from "./AllOrdersView";
import { PromotionCalendarModal } from "./PromotionCalendarModal";
import { OrderNotificationModal } from "@/components/Orders/OrderNotificationModal";
import { loadOrderNotificationSettings, ORDER_NOTIFICATION_CHANGE_EVENT } from "@/lib/orderNotifications";
import { ProductSelectionModal } from "@/components/Purchases/ProductSelectionModal";
import { PurchaseOrderModal } from "@/components/Purchases/PurchaseOrderModal";
import { CreateOfflineOrderModal } from "@/components/Orders/CreateOfflineOrderModal";
import { OrderDistributionModal } from "@/components/Orders/OrderDistributionModal";
import { OrderMatchingNotice } from "@/components/Orders/OrderMatchingNotice";
import CostBackfillModal from "@/components/Orders/CostBackfillModal";
import {
  getBaseAutoPickStatusDisplay,
  isAutoPickOrderAbnormalStatus,
  isAutoPickOrderCancelledStatus,
  isAutoPickOrderCompletedStatus,
  isAutoPickOrderDeliveringStatus,
  isAutoPickOrderTerminalStatus,
} from "@/lib/autoPickOrderStatus";
import {
  resolveShopBrushCommission,
  readShopIdFromRawPayload,
  readShopNameFromRawPayload,
  readShopAddressFromRawPayload,
} from "@/lib/shopCommission";
import { AutoPickIntegrationConfig, AutoPickMaiyatianShop, AutoPickMaiyatianShopMapping, AutoPickOrder, AutoPickOrderItem, AutoPickSelfDeliveryTimingConfig, MaiyatianCookieAccount, Product, PurchaseOrder, PurchaseOrderItem } from "@/lib/types";
import { cn, getPlatformMeta } from "@/lib/utils";
import { formatLocalDate, formatLocalDateTime } from "@/lib/dateUtils";
import { ORDER_SHORTAGE_PURCHASE_NOTE_KEYWORD } from "@/lib/purchaseOrderTypes";
import { simplifyShopName } from "@/lib/shopIdentity";
import { createOrderItemPurchaseDraft, createOrderShortagePurchaseDraft, OrderPurchaseDraft, OrderShortageItem } from "@/lib/orderShortagePurchase";
import { isManualDeliveryPlaceholderOrderItem, isOrderItemIgnoredOutbound } from "@/lib/orderItemMatch";
import { getOrderMatchRecommendation } from "@/lib/orderMatchRecommendation";
import { useUser } from "@/hooks/useUser";
import { hasPermission, type SessionUser } from "@/lib/permissions";
import type { OpenOrderItemPurchase } from "./OrderCard";

type OrderAction = "self-delivery" | "dispatch-delivery" | "complete-delivery" | "pickup-complete" | "sync" | "outbound";
type OrdersTab = "today" | "appointments" | "all";
type PurchaseDraftPayload = OrderPurchaseDraft;
const SHOW_APPOINTMENT_TAB = false;
const orderToolbarButtonClassName = "relative inline-flex h-9 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-foreground/8 bg-background/80 px-2 text-xs font-semibold text-foreground transition-colors hover:bg-foreground/6 focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:px-3 dark:bg-white/4 dark:hover:bg-white/8";
const SHOP_PROFIT_PLATFORMS = ["美团", "京东", "淘宝", "抖店", "线下交易"] as const;
const UNMATCHED_SHOP_FILTER = "__unmatched__";
const SHOP_PROFIT_PLATFORM_ICONS: Record<(typeof SHOP_PROFIT_PLATFORMS)[number], string> = {
  美团: "/platform/美团.svg",
  京东: "/platform/京东.svg",
  淘宝: "/platform/淘宝.svg",
  抖店: "/platform/doudian.svg",
  线下交易: "/platform/wechat.svg",
};
const SHOP_PROFIT_PLATFORM_COLORS: Record<(typeof SHOP_PROFIT_PLATFORMS)[number], string> = {
  美团: "#facc15",
  京东: "#ef4444",
  淘宝: "#f97316",
  抖店: "#38bdf8",
  线下交易: "#94a3b8",
};
type ShopProfitInfo = {
  id: string | null;
  name: string;
  amount: number;
  count: number;
  receivedAmount?: number;
  realReceivedAmount?: number;
  brushReceivedAmount?: number;
  brushPaidAmount?: number;
  realOrderCount?: number;
  brushOrderCount?: number;
  deliveryFee: number;
  productCost: number;
  platformCommission: number;
  platformProfit?: Record<string, number>;
  platformCount?: Record<string, number>;
  platformBrushCount?: Record<string, number>;
};

function normalizeDisplayPlatform(platform?: string | null) {
  const raw = String(platform || "").trim();
  const lower = raw.toLowerCase();
  if (lower === "other" || !raw) return "线下交易";
  if (lower === "ebai" || lower === "taobao" || raw.includes("淘宝")) return "淘宝";
  if (lower === "doudian" || lower === "douyin" || raw.includes("抖店") || raw.includes("抖音")) return "抖店";
  return raw;
}

type OrderResponse = {
  items: AutoPickOrder[];
  meta: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
  filters: {
    platforms: string[];
    statuses: string[];
  };
  summary?: {
    receivedAmount: number;
    realReceivedAmount?: number;
    brushReceivedAmount?: number;
    realPaidAmount?: number;
    brushPaidAmount?: number;
    platformCommission: number;
    validOrderCount: number;
    itemCount: number;
    totalDeliveryFee: number;
    platformReceived?: Record<string, { amount: number; count: number }>;
  };
  overview?: {
    totalCount: number;
    trueOrderCount: number;
    brushCount: number;
    cancelledCount: number;
    platformBreakdown?: {
      truePlatformCounts: Record<string, number>;
      brushPlatformCounts: Record<string, number>;
      cancelledPlatformCounts: Record<string, number>;
    };
  };
};

type LocalShopOption = {
  id: string;
  name: string;
  address: string;
  isDefault?: boolean;
  libraryId?: string | null;
};

type TimingFieldKey = keyof AutoPickIntegrationConfig["selfDeliveryTiming"];

function getMaiyatianShopIdentity(input: Pick<AutoPickMaiyatianShop, "id" | "name" | "address"> | Pick<AutoPickMaiyatianShopMapping, "maiyatianShopId" | "maiyatianShopName" | "maiyatianShopAddress">) {
  const record = input as Partial<AutoPickMaiyatianShop & AutoPickMaiyatianShopMapping>;
  const id = String(record.id || record.maiyatianShopId || "").trim();
  if (id) return `id:${id}`;
  return `text:${String(record.name || record.maiyatianShopName || "").trim()}|${String(record.address || record.maiyatianShopAddress || "").trim()}`;
}

function dedupeMaiyatianShops(shops: AutoPickMaiyatianShop[]) {
  const seen = new Set<string>();
  return shops.filter((shop) => {
    const key = getMaiyatianShopIdentity(shop);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function dedupeMaiyatianShopMappings(mappings: AutoPickMaiyatianShopMapping[]) {
  const map = new Map<string, AutoPickMaiyatianShopMapping>();
  for (const mapping of mappings) {
    const key = getMaiyatianShopIdentity(mapping);
    if (!map.has(key)) {
      map.set(key, mapping);
    } else {
      map.set(key, { ...mapping, ...map.get(key) });
    }
  }
  return Array.from(map.values());
}

import {
  OrderCard,
  OrderCardErrorBoundary,
  toCurrency,
  formatPercent,
  isCancelledStatus,
  isCompletedStatus,
  isTerminalStatus,
  isDeliveringStatus,
  isAbnormalStatus,
  getDeadlineDisplay,
  formatCompactDateTime,
  summarizeOrders,
  getOrderActionErrorMessage,
  getBrushSyncSkippedReasonText,
  getAutoPickSyncSkippedReasonText,
  getItemCount,
  serializeIntegrationConfig,
  serializeMaiyatianMappings,
  readIntegrationConfigResponse,
  createDefaultSelfDeliveryTiming,
  formatSelfDeliveryTimingLabel,
  formatTimingNumber,
  getFilterDateValue,
  getPlatformBadgeMeta
} from "./OrderCard";
function MappingSelect({
  value,
  options,
  onChange,
}: {
  value: string;
  options: Array<{ value: string; label: string; hint?: string }>;
  onChange: (value: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [menuRect, setMenuRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((item) => item.value === value);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        !containerRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const updateMenuRect = () => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setMenuRect({
        top: rect.bottom + 8,
        left: rect.left,
        width: rect.width,
      });
    };
    updateMenuRect();
    window.addEventListener("resize", updateMenuRect);
    window.addEventListener("scroll", updateMenuRect, true);
    return () => {
      window.removeEventListener("resize", updateMenuRect);
      window.removeEventListener("scroll", updateMenuRect, true);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative mt-2.5">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className={cn(
          "flex h-10 w-full items-center justify-between rounded-xl border px-3 text-left text-sm font-medium outline-none transition-all",
          "border-black/8 bg-white/90 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.5)] hover:bg-white focus:border-primary/30 focus:ring-2 focus:ring-primary/10",
          "dark:border-white/10 dark:bg-white/4 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] dark:hover:bg-white/6"
        )}
      >
        <span className={cn("truncate", !value && "text-muted-foreground")}>
          {selected?.label || "暂不映射"}
        </span>
        <ChevronDown size={15} className={cn("shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
      </button>

      {isOpen && menuRect && typeof document !== "undefined" ? createPortal(
        <div
          ref={menuRef}
          data-mapping-select-menu="true"
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          className="fixed z-100200 overflow-hidden rounded-2xl border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
          style={{ top: menuRect.top, left: menuRect.left, width: menuRect.width }}
        >
          <div className="custom-scrollbar max-h-64 overflow-y-auto p-1.5">
            {options.map((option) => {
                const active = option.value === value;
                return (
                  <button
                    key={option.value || "__empty__"}
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onChange(option.value);
                      setIsOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors",
                      active
                        ? "bg-primary/12 text-foreground"
                        : "text-foreground hover:bg-black/[0.035] dark:hover:bg-white/5"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{option.label}</div>
                      {option.hint ? (
                        <div className={cn("mt-1 line-clamp-2 text-[11px] leading-4", active ? "text-foreground/70" : "text-muted-foreground")}>
                          {option.hint}
                        </div>
                      ) : null}
                    </div>
                    {active ? <Check size={14} className="mt-0.5 shrink-0 text-primary" /> : null}
                  </button>
                );
              })}
          </div>
        </div>,
        document.body
      ) : null}
    </div>
  );
}

function ActionButton({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-black/8 bg-white/80 px-3 py-2.5 text-sm text-foreground transition-all hover:bg-white disabled:opacity-50 disabled:cursor-not-allowed sm:px-4 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/8"
    >
      {icon}
      {label}
    </button>
  );
}

function IntegrationModal({
  integrationConfig,
  maiyatianShops,
  localShops,
  isFetchingMaiyatianShops,
  isTestingPlugin,
  isTestingCookie,
  modalRef,
  onClose,
  onChange,
  onFetchMaiyatianShops,
  onTestPlugin,
  onTestCookie,
  onSaveConfig,
  libraries,
}: {
  integrationConfig: AutoPickIntegrationConfig;
  maiyatianShops: AutoPickMaiyatianShop[];
  localShops: LocalShopOption[];
  isFetchingMaiyatianShops: boolean;
  isTestingPlugin: boolean;
  isTestingCookie: boolean;
  modalRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onChange: (value: AutoPickIntegrationConfig) => void;
  onFetchMaiyatianShops: () => void;
  onTestPlugin: () => void;
  onTestCookie: () => void;
  onSaveConfig: (value: AutoPickIntegrationConfig) => Promise<void>;
  libraries: any[];
}) {
  const { showToast } = useToast();
  const [testingAccountId, setTestingAccountId] = useState<string | null>(null);
  const [editingAccountIds, setEditingAccountIds] = useState<Record<string, boolean>>({});

  const accounts: MaiyatianCookieAccount[] = useMemo(() => {
    if (integrationConfig.maiyatianCookies && integrationConfig.maiyatianCookies.length > 0) {
      return integrationConfig.maiyatianCookies;
    }
    if (integrationConfig.maiyatianCookie.trim()) {
      return [{
        id: "account-default",
        name: "账号A",
        cookie: integrationConfig.maiyatianCookie.trim(),
        enabled: true,
      }];
    }
    return [];
  }, [integrationConfig.maiyatianCookies, integrationConfig.maiyatianCookie]);

  const updateAccounts = (newAccounts: MaiyatianCookieAccount[]) => {
    const primaryCookie = newAccounts.find((a) => a.enabled && a.cookie.trim())?.cookie || "";
    onChange({
      ...integrationConfig,
      maiyatianCookies: newAccounts,
      maiyatianCookie: primaryCookie,
    });
  };

  const toggleAccountEditor = (accountId: string, currentHasCookie: boolean) => {
    setEditingAccountIds((prev) => {
      const currentExpanded = prev[accountId] !== undefined ? prev[accountId] : !currentHasCookie;
      return {
        ...prev,
        [accountId]: !currentExpanded,
      };
    });
  };

  const handleAddAccount = () => {
    const nextLetter = String.fromCharCode(65 + (accounts.length % 26));
    const newId = `account-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newAccount: MaiyatianCookieAccount = {
      id: newId,
      name: `账号${nextLetter}${accounts.length >= 26 ? Math.floor(accounts.length / 26) : ""}`,
      cookie: "",
      enabled: true,
    };
    setEditingAccountIds((prev) => ({ ...prev, [newId]: true }));
    updateAccounts([...accounts, newAccount]);
  };

  const handleUpdateAccount = (index: number, patch: Partial<MaiyatianCookieAccount>) => {
    const next = [...accounts];
    next[index] = { ...next[index], ...patch };
    updateAccounts(next);
  };

  const handleRemoveAccount = (index: number) => {
    const next = accounts.filter((_, i) => i !== index);
    updateAccounts(next);
  };

  const handleTestSingleAccount = async (account: MaiyatianCookieAccount) => {
    if (!account.cookie.trim()) return;
    setTestingAccountId(account.id);
    try {
      const response = await fetch("/api/orders/integration/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: "cookie",
          accountId: account.id,
          accountName: account.name,
          cookie: account.cookie.trim(),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || "测试失败");
      }
      const accResult = Array.isArray(data.maiyatian?.accounts) ? data.maiyatian.accounts[0] : null;
      const ok = accResult ? accResult.ok : Boolean(data.maiyatian?.ok);
      const shopCount = accResult ? accResult.shopCount : data.maiyatian?.shopCount;
      const message = accResult ? accResult.message : data.maiyatian?.message;

      const idx = accounts.findIndex((a) => a.id === account.id);
      if (idx !== -1) {
        handleUpdateAccount(idx, {
          lastTestedAt: new Date().toLocaleTimeString(),
          lastTestStatus: ok ? "success" : "error",
          lastTestMessage: message,
          shopCount: typeof shopCount === "number" ? shopCount : undefined,
        });
      }

      showToast(message || (ok ? "Cookie 测试通过" : "Cookie 不可用"), ok ? "success" : "error");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Cookie 测试失败", "error");
    } finally {
      setTestingAccountId(null);
    }
  };

  const [showInboundApiKey, setShowInboundApiKey] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [timingDraft, setTimingDraft] = useState<Record<TimingFieldKey, string>>({
    pickupMinutes: String(integrationConfig.selfDeliveryTiming.pickupMinutes),
    minutesPerKm: String(integrationConfig.selfDeliveryTiming.minutesPerKm),
    riderUpstairsMinutes: String(integrationConfig.selfDeliveryTiming.riderUpstairsMinutes),
    deadlineLeadMinutes: String(integrationConfig.selfDeliveryTiming.deadlineLeadMinutes),
  });
  const [isSavingTiming, setIsSavingTiming] = useState(false);
  const pillButtonClass = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-black/8 bg-white/85 px-3 py-2 text-[11px] text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] transition-all duration-150 hover:-translate-y-px hover:border-black/12 hover:bg-white hover:shadow-[0_8px_20px_rgba(15,23,42,0.08)] active:translate-y-0 active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15 sm:min-h-9 sm:rounded-full sm:px-3 sm:py-1.5 dark:border-white/10 dark:bg-white/5 dark:text-white/92 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] dark:hover:border-white/18 dark:hover:bg-white/[0.09] dark:hover:text-white dark:hover:shadow-[0_10px_24px_rgba(0,0,0,0.28)]";
  const localShopOptions = localShops.map((item) => ({
    value: item.name,
    label: `${item.name}${item.isDefault ? "（默认）" : ""}`,
    hint: item.address,
  }));
  const callbackBaseUrl = useMemo(() => {
    if (typeof window === "undefined") {
      return "";
    }
    return window.location.origin;
  }, []);
  const callbackOrderUrl = callbackBaseUrl ? `${callbackBaseUrl}/api/v1/api-key/listened-orders` : "/api/v1/api-key/listened-orders";
  const timing = integrationConfig.selfDeliveryTiming;
  const timingTotalLabel = `${formatTimingNumber(Number(timingDraft.pickupMinutes || 0))} + 距离 × ${formatTimingNumber(Number(timingDraft.minutesPerKm || 0))} + ${formatTimingNumber(Number(timingDraft.riderUpstairsMinutes || 0))}`;
  const visibleCommissionMappings = useMemo(() => {
    const deduped = dedupeMaiyatianShopMappings(integrationConfig.maiyatianShopMappings);
    if (maiyatianShops.length === 0) return deduped;

    const liveShopKeys = new Set(maiyatianShops.map((shop) => getMaiyatianShopIdentity(shop)));
    return deduped.filter((mapping) => liveShopKeys.has(getMaiyatianShopIdentity(mapping)));
  }, [integrationConfig.maiyatianShopMappings, maiyatianShops]);

  useEffect(() => {
    setTimingDraft({
      pickupMinutes: String(integrationConfig.selfDeliveryTiming.pickupMinutes),
      minutesPerKm: String(integrationConfig.selfDeliveryTiming.minutesPerKm),
      riderUpstairsMinutes: String(integrationConfig.selfDeliveryTiming.riderUpstairsMinutes),
      deadlineLeadMinutes: String(integrationConfig.selfDeliveryTiming.deadlineLeadMinutes),
    });
  }, [integrationConfig.selfDeliveryTiming]);

  const saveTimingConfig = useCallback(async () => {
    const nextTiming = {
      pickupMinutes: Number(timingDraft.pickupMinutes || 0),
      minutesPerKm: Number(timingDraft.minutesPerKm || 0),
      riderUpstairsMinutes: Number(timingDraft.riderUpstairsMinutes || 0),
      deadlineLeadMinutes: Number(timingDraft.deadlineLeadMinutes || 0),
    };
    const nextConfig = {
      ...integrationConfig,
      selfDeliveryTiming: nextTiming,
    };
    setIsSavingTiming(true);
    try {
      onChange(nextConfig);
      await onSaveConfig(nextConfig);
    } finally {
      setIsSavingTiming(false);
    }
  }, [integrationConfig, onChange, onSaveConfig, timingDraft]);

  const updateShopTiming = useCallback((shopId: string, timing: AutoPickSelfDeliveryTimingConfig | null) => {
    onChange({
      ...integrationConfig,
      maiyatianShopMappings: integrationConfig.maiyatianShopMappings.map((item) =>
        item.maiyatianShopId === shopId
          ? { ...item, selfDeliveryTiming: timing }
          : item
      ),
    });
  }, [integrationConfig, onChange]);

  const updateShopTimingField = useCallback((shopId: string, key: TimingFieldKey, value: string) => {
    const numeric = Number(value || 0);
    updateShopTiming(shopId, {
      ...(integrationConfig.maiyatianShopMappings.find((item) => item.maiyatianShopId === shopId)?.selfDeliveryTiming || integrationConfig.selfDeliveryTiming),
      [key]: Number.isFinite(numeric) ? numeric : 0,
    });
  }, [integrationConfig.maiyatianShopMappings, integrationConfig.selfDeliveryTiming, updateShopTiming]);

  const copyCallbackUrl = useCallback(async () => {
    if (!callbackOrderUrl || typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return;
    }
    await navigator.clipboard.writeText(callbackOrderUrl);
    setCopiedCallback(true);
    window.setTimeout(() => setCopiedCallback(false), 1500);
  }, [callbackOrderUrl]);

  return (
    <div className="fixed inset-0 z-100000 flex items-center justify-center p-3 sm:p-5">
      <div
        className="absolute inset-0 bg-black/55 animate-modal-overlay"
        onMouseDown={(event) => {
          const target = event.target as HTMLElement | null;
          if (target?.closest("[data-mapping-select-menu='true']")) return;
          onClose();
        }}
      />
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="订单对接配置"
        className="relative flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
              <Settings2 size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">订单对接配置</h2>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">脚本负责监听订单和执行动作，主系统管理回调配置与门店映射</p>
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

        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
            <div className="rounded-[20px] border border-black/8 bg-black/2 p-4 dark:border-white/10 dark:bg-white/3 sm:p-5">
              <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground font-bold">连接信息</div>
              <div className="mt-3 grid gap-3">
                <div className="min-w-0 rounded-xl border border-black/8 bg-white/72 px-4 py-3 dark:border-white/10 dark:bg-[#111827]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">系统回调地址</div>
                    <button type="button" onClick={() => void copyCallbackUrl()} className={cn(pillButtonClass, "h-8 shrink-0 px-3 text-[11px]")}>
                      <CheckCheck size={12} />
                      {copiedCallback ? "已复制" : "复制"}
                    </button>
                  </div>
                  <div className="mt-2 min-w-0 truncate font-mono text-xs leading-5 text-foreground" title={callbackOrderUrl}>{callbackOrderUrl}</div>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="min-w-0 rounded-xl border border-black/8 bg-white/72 px-4 py-3 dark:border-white/10 dark:bg-[#111827]">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">脚本地址</div>
                    <input
                      value={integrationConfig.pluginBaseUrl}
                      onChange={(event) => onChange({ ...integrationConfig, pluginBaseUrl: event.target.value })}
                      placeholder="例如 http://127.0.0.1:22800"
                      className="mt-2 h-9 min-w-0 w-full rounded-lg border border-black/8 bg-white/70 px-3 text-sm font-medium text-foreground outline-none focus:border-primary/30 focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-white/4"
                    />
                  </label>
                  <div className="min-w-0 rounded-xl border border-black/8 bg-white/72 px-4 py-3 dark:border-white/10 dark:bg-[#111827]">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-muted-foreground">回调密钥</div>
                    <div className="mt-2 flex min-w-0 items-center gap-2 rounded-lg border border-black/8 bg-white/70 px-3 dark:border-white/10 dark:bg-white/4">
                      <input
                        type={showInboundApiKey ? "text" : "password"}
                        value={integrationConfig.inboundApiKey}
                        onChange={(event) => onChange({ ...integrationConfig, inboundApiKey: event.target.value })}
                        placeholder="输入或粘贴回调密钥"
                        className="h-9 min-w-0 flex-1 bg-transparent font-mono text-sm font-medium text-foreground outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowInboundApiKey((current) => !current)}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-all hover:bg-black/5 hover:text-foreground dark:hover:bg-white/6"
                        title={showInboundApiKey ? "隐藏回调密钥" : "显示回调密钥"}
                      >
                        {showInboundApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-[20px] border border-black/8 bg-black/2 p-4 dark:border-white/10 dark:bg-white/3 sm:p-5">
              {/* 麦芽田多账号 Cookie 头部 */}
              <div className="flex flex-col gap-3 border-b border-black/8 pb-3 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground font-bold">麦芽田 Cookie 账号管理</span>
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                      {accounts.length} 个账号
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">支持配置多个麦芽田主账号，并发拉取各账号下的发货门店并处理订单。</p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-end">
                  <button
                    type="button"
                    onClick={handleAddAccount}
                    className={cn(pillButtonClass, "h-9 w-full sm:w-auto px-3.5 text-center leading-4 bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground border-transparent shadow-sm")}
                  >
                    <Plus size={13} />
                    添加账号
                  </button>
                  {accounts.length > 0 ? (
                    <button
                      type="button"
                      disabled={isTestingCookie}
                      onClick={() => onTestCookie()}
                      className={cn(pillButtonClass, "h-9 w-full sm:w-auto px-3.5 text-center leading-4 bg-white/88 dark:bg-white/5")}
                    >
                      {isTestingCookie ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                      测试全部
                    </button>
                  ) : null}
                </div>
              </div>

              {/* 账号卡片列表 */}
              <div className="mt-3.5 space-y-3">
                {accounts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/10 bg-white/40 py-8 text-center dark:border-white/10 dark:bg-white/2">
                    <div className="text-xs text-muted-foreground">暂未配置麦芽田账号</div>
                    <button
                      type="button"
                      onClick={handleAddAccount}
                      className={cn(pillButtonClass, "mt-3 px-4")}
                    >
                      <Plus size={13} />
                      立即添加第一个账号
                    </button>
                  </div>
                ) : (
                  accounts.map((acc, index) => {
                    const hasAccCookie = Boolean(acc.cookie.trim());
                    const isEnabled = acc.enabled !== false;
                    const isExpanded = editingAccountIds[acc.id] !== undefined ? editingAccountIds[acc.id] : !hasAccCookie;

                    return (
                      <div
                        key={acc.id}
                        className={cn(
                          "overflow-hidden rounded-2xl border transition-all duration-200",
                          isEnabled
                            ? "border-black/8 bg-white/85 shadow-[0_1px_3px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-[#111827]"
                            : "border-dashed border-black/8 bg-black/2 opacity-60 dark:border-white/6 dark:bg-white/2"
                        )}
                      >
                        {/* 顶部主信息栏 */}
                        <div className="flex items-center justify-between gap-3 p-3.5 sm:p-4">
                          {/* 左侧：头像 + 名称 + 状态 */}
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-bold text-xs select-none",
                              isEnabled
                                ? "bg-primary/12 text-primary dark:bg-primary/20"
                                : "bg-black/5 text-muted-foreground dark:bg-white/5"
                            )}>
                              {String.fromCharCode(65 + (index % 26))}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center min-w-0">
                                <input
                                  type="text"
                                  value={acc.name}
                                  onChange={(e) => handleUpdateAccount(index, { name: e.target.value })}
                                  placeholder={`账号${String.fromCharCode(65 + (index % 26))}`}
                                  className="w-full max-w-42.5 truncate bg-transparent px-1 py-0.5 text-sm font-bold text-foreground outline-none transition-colors hover:bg-black/5 focus:bg-black/5 focus:ring-1 focus:ring-primary/25 dark:hover:bg-white/5 dark:focus:bg-white/5 rounded-md -ml-1"
                                  title="点击可修改账号备注"
                                />
                              </div>

                              {/* 状态徽标与点 */}
                              <div className="mt-0.5 flex items-center gap-1.5">
                                {acc.lastTestStatus === "success" ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                    正常 {acc.shopCount !== undefined ? `(${acc.shopCount}个门店)` : ""}
                                  </span>
                                ) : acc.lastTestStatus === "error" ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-500" title={acc.lastTestMessage}>
                                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                                    {acc.lastTestMessage || "已失效"}
                                  </span>
                                ) : hasAccCookie ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground font-medium">
                                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                                    Cookie 就绪
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-500 font-semibold">
                                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                                    待填写 Cookie
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* 右侧：开关与删除 */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* 启用/停用按钮 */}
                            <button
                              type="button"
                              onClick={() => handleUpdateAccount(index, { enabled: !isEnabled })}
                              className={cn(
                                "inline-flex h-7 items-center rounded-full px-2.5 text-[10px] font-semibold transition-all",
                                isEnabled
                                  ? "bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/18 dark:bg-emerald-500/15 dark:text-emerald-400"
                                  : "bg-black/5 text-muted-foreground hover:bg-black/8 dark:bg-white/5"
                              )}
                            >
                              {isEnabled ? "已启用" : "已停用"}
                            </button>

                            {/* 删除按钮 */}
                            <button
                              type="button"
                              onClick={() => handleRemoveAccount(index)}
                              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground/45 transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                              title="删除该账号"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {/* 底部操作分栏：编辑与测试等宽排布 */}
                        <div className="grid grid-cols-2 gap-2 border-t border-black/5 bg-black/1.5 px-3.5 py-2 dark:border-white/5 dark:bg-white/1.5">
                          <button
                            type="button"
                            onClick={() => toggleAccountEditor(acc.id, hasAccCookie)}
                            className={cn(
                              pillButtonClass,
                              "h-7 min-h-7 w-full text-[11px] font-medium",
                              isExpanded
                                ? "bg-primary/10 text-primary border-primary/20 dark:bg-primary/20"
                                : hasAccCookie
                                ? "text-foreground"
                                : "text-amber-600 dark:text-amber-400 font-semibold"
                            )}
                          >
                            <Pencil size={11} />
                            {isExpanded ? "收起 Cookie" : hasAccCookie ? "编辑 Cookie" : "填写 Cookie"}
                          </button>

                          <button
                            type="button"
                            disabled={!hasAccCookie || testingAccountId === acc.id}
                            onClick={() => handleTestSingleAccount(acc)}
                            className={cn(
                              pillButtonClass,
                              "h-7 min-h-7 w-full text-[11px] font-medium",
                              (!hasAccCookie || testingAccountId === acc.id) && "opacity-40 cursor-not-allowed"
                            )}
                            title="单独测试该账号 Cookie 连通性"
                          >
                            {testingAccountId === acc.id ? <Loader2 size={11} className="animate-spin" /> : <RefreshCw size={11} />}
                            测试连通
                          </button>
                        </div>

                        {/* 展开的 Cookie 输入框 */}
                        {isExpanded && (
                          <div className="border-t border-black/5 bg-black/2 p-3 dark:border-white/5 dark:bg-white/2 animate-in fade-in duration-150">
                            <textarea
                              value={acc.cookie}
                              onChange={(event) => handleUpdateAccount(index, { cookie: event.target.value })}
                              placeholder={`请在此粘贴【${acc.name}】的麦芽田 Cookie`}
                              rows={3}
                              className="w-full rounded-xl border border-black/8 bg-white/95 px-3 py-2 text-xs font-mono outline-none transition-all focus:border-primary/40 focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-black/50"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* 麦芽田门店绑定区域 */}
              <div className="mt-4 flex flex-col gap-3 min-w-0 sm:flex-row sm:items-center sm:justify-between border-t border-black/6 pt-4 dark:border-white/6">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground font-bold">麦芽田门店绑定</div>
                  <p className="mt-1 text-xs text-muted-foreground">点击右侧按钮拉取已启用账号名下的发货门店，然后手动映射到系统门店。</p>
                </div>
                <button
                  type="button"
                  onClick={onFetchMaiyatianShops}
                  disabled={isFetchingMaiyatianShops}
                  className={cn(
                    pillButtonClass,
                    "shrink-0 px-3.5 text-center leading-4 bg-white/88 dark:bg-white/5",
                    "disabled:translate-y-0 disabled:cursor-not-allowed disabled:border-black/6 disabled:bg-black/4 disabled:text-muted-foreground disabled:shadow-none",
                    "dark:disabled:border-white/10 dark:disabled:bg-white/4 dark:disabled:text-white/45"
                  )}
                >
                  {isFetchingMaiyatianShops ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                  读取门店
                </button>
              </div>

              {localShops.length === 0 ? (
                <div className="mt-3 rounded-xl border border-dashed border-black/8 bg-white/65 px-3 py-2.5 text-xs text-muted-foreground dark:border-white/10 dark:bg-white/3">
                  还没有读取到系统发货地址，请先去个人资料里维护地址。
                </div>
              ) : null}

              <div className="mt-3 min-w-0 space-y-2">
                {maiyatianShops.length > 0 ? maiyatianShops.map((shop) => {
                  const mapped = integrationConfig.maiyatianShopMappings.find((item) => item.maiyatianShopId === shop.id);
                  const isMappingInvalid = mapped && !localShops.some(s => s.name === mapped.localShopName);
                  return (
                    <div key={shop.id} className="group rounded-2xl border border-black/8 bg-white/80 p-3 transition-all hover:bg-white dark:hover:bg-white/8 dark:border-white/10 dark:bg-white/4 min-w-0">
                      {/* 第一列：麦芽田门店信息 + 状态 */}
                      <div className="min-w-0 flex flex-col gap-1 text-left">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-foreground truncate" title={shop.name}>{shop.name}</span>
                          {shop.accountName ? (
                            <span className="inline-flex shrink-0 items-center rounded-md bg-blue-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-blue-600 dark:text-blue-400 border border-blue-500/20">
                              {shop.accountName}
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-muted-foreground truncate leading-normal" title={shop.address || undefined}>
                          {shop.address}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-muted-foreground/60 leading-none">
                          <span>{shop.cityName ? `${shop.cityName} · ` : ""}ID {shop.id}</span>
                          <span className={cn(
                            "inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.12em]",
                            isMappingInvalid
                              ? "bg-rose-500/10 border border-rose-500/20 text-rose-500 animate-pulse"
                              : mapped
                              ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-500"
                              : "bg-black/5 border border-black/8 text-muted-foreground dark:bg-white/5 dark:border-white/10"
                          )}>
                            {isMappingInvalid ? "已失效" : mapped ? "已映射" : "待映射"}
                          </span>
                        </div>
                      </div>

                      <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 md:grid-cols-[minmax(220px,1fr)_minmax(180px,220px)]">
                        {/* 第二列：系统门店 */}
                        <div className="min-w-0 text-left">
                          <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">系统门店</div>
                          <div className="min-w-0">
                            {(() => {
                              const finalOptions = [{ value: "", label: "暂不映射" }, ...localShopOptions];
                              if (mapped?.localShopName && !localShopOptions.some(opt => opt.value === mapped.localShopName)) {
                                finalOptions.push({
                                  value: mapped.localShopName,
                                  label: `已失效 (${mapped.localShopName})`,
                                  hint: "原绑定的系统门店在管理中已被删除或重命名。"
                                });
                              }
                              return (
                                <MappingSelect
                                  value={mapped?.localShopName || ""}
                                  options={finalOptions}
                                  onChange={(localShopName) => {
                                    const previousMapping = integrationConfig.maiyatianShopMappings.find((item) => item.maiyatianShopId === shop.id);
                                    const nextMappings = integrationConfig.maiyatianShopMappings.filter((item) => item.maiyatianShopId !== shop.id);
                                    if (localShopName) {
                                      const defaultLib = libraries[0] || null;
                                      nextMappings.push({
                                        maiyatianShopId: shop.id,
                                        maiyatianShopName: shop.name,
                                        maiyatianShopAddress: shop.address,
                                        localShopName,
                                        cityCode: shop.cityCode || undefined,
                                        cityName: shop.cityName || undefined,
                                        libraryId: defaultLib ? defaultLib.id : undefined,
                                        libraryName: defaultLib ? defaultLib.name : undefined,
                                        brushCommission: previousMapping?.brushCommission ?? undefined,
                                        selfDeliveryTiming: previousMapping?.selfDeliveryTiming || undefined,
                                        accountId: shop.accountId || previousMapping?.accountId || undefined,
                                        accountName: shop.accountName || previousMapping?.accountName || undefined,
                                      });
                                    }
                                    onChange({
                                      ...integrationConfig,
                                      maiyatianShopMappings: dedupeMaiyatianShopMappings(nextMappings),
                                    });
                                  }}
                                />
                              );
                            })()}
                            {isMappingInvalid && (
                              <div className="mt-1 text-[10px] text-rose-500">系统门店已被删除，请重新绑定</div>
                            )}
                          </div>
                        </div>

                        {/* 第三列：绑定商品库 */}
                        <div className="min-w-0 text-left">
                          <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">绑定商品库</div>
                          <div className="min-w-0">
                            {mapped?.localShopName && !isMappingInvalid ? (
                              (() => {
                                const currentLibId = mapped.libraryId || libraries[0]?.id || "";
                                return (
                                  <MappingSelect
                                    value={currentLibId}
                                    options={libraries.map(lib => ({ value: lib.id, label: lib.name }))}
                                    onChange={(libraryId) => {
                                      const nextMappings = integrationConfig.maiyatianShopMappings.map((item) => {
                                        if (item.maiyatianShopId === shop.id) {
                                          const selectedLib = libraries.find(l => l.id === libraryId);
                                          return {
                                            ...item,
                                            libraryId: libraryId,
                                            libraryName: selectedLib ? selectedLib.name : null,
                                          };
                                        }
                                        return item;
                                      });
                                      onChange({
                                        ...integrationConfig,
                                        maiyatianShopMappings: nextMappings,
                                      });
                                    }}
                                  />
                                );
                              })()
                            ) : (
                              <div className="mt-2.5 flex h-10 items-center justify-center rounded-xl border border-dashed border-black/5 bg-black/1 text-xs text-muted-foreground/30 dark:border-white/5 dark:bg-white/1 select-none">
                                请先绑定门店
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {mapped?.localShopName && !isMappingInvalid ? (
                        <div className="mt-3 rounded-xl border border-black/6 bg-black/[0.018] p-2.5 dark:border-white/8 dark:bg-white/2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">自配时间</div>
                              <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                {mapped.selfDeliveryTiming
                                  ? `独立: ${formatSelfDeliveryTimingLabel(mapped.selfDeliveryTiming)}`
                                  : `继承默认: ${formatSelfDeliveryTimingLabel(integrationConfig.selfDeliveryTiming)}`}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => updateShopTiming(
                                shop.id,
                                mapped.selfDeliveryTiming ? null : { ...integrationConfig.selfDeliveryTiming }
                              )}
                              className={cn(pillButtonClass, "min-h-8 px-2.5 py-1 text-[10px]")}
                            >
                              {mapped.selfDeliveryTiming ? "改为继承" : "设为独立"}
                            </button>
                          </div>

                          {mapped.selfDeliveryTiming ? (
                            <div className="mt-2 grid grid-cols-2 gap-1.5 xl:grid-cols-4">
                              {[
                                { key: "pickupMinutes", label: "取货", step: "1" },
                                { key: "minutesPerKm", label: "每公里", step: "0.5" },
                                { key: "riderUpstairsMinutes", label: "收尾", step: "1" },
                                { key: "deadlineLeadMinutes", label: "提前", step: "1" },
                              ].map((item) => (
                                <label key={item.key} className="min-w-0">
                                  <div className="mb-1 text-[10px] text-muted-foreground">{item.label}</div>
                                  <input
                                    type="number"
                                    min="0"
                                    step={item.step}
                                    value={mapped.selfDeliveryTiming?.[item.key as TimingFieldKey] ?? 0}
                                    onChange={(event) => updateShopTimingField(shop.id, item.key as TimingFieldKey, event.target.value)}
                                    className="h-8 w-full rounded-lg border border-black/8 bg-white/88 px-2 text-xs font-medium outline-none transition-all focus:border-primary/30 focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-[#111827]"
                                  />
                                </label>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                }) : (
                  <div className="rounded-[18px] border border-dashed border-black/8 bg-white/60 px-4 py-5 text-sm text-muted-foreground dark:border-white/10 dark:bg-white/2">
                    读取后会在这里列出麦芽田发货门店，你可以逐条绑定到系统门店。
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-[18px] border border-black/8 bg-black/2 p-3 dark:border-white/10 dark:bg-white/3">
              <div className="flex items-start justify-between gap-3 min-w-0">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">自配完成时间</div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">按环节输入分钟数。</p>
                </div>
                <button
                  type="button"
                  onClick={() => void saveTimingConfig()}
                  disabled={isSavingTiming}
                  className={cn(pillButtonClass, "h-8 shrink-0 px-3 text-[11px]")}
                >
                  {isSavingTiming ? <Loader2 size={12} className="animate-spin" /> : <CheckCheck size={12} />}
                  {isSavingTiming ? "保存中" : "保存"}
                </button>
              </div>

              <div className="mt-3 w-fit max-w-full rounded-full border border-black/8 bg-white/70 px-2.5 py-1 text-[10px] text-foreground dark:border-white/10 dark:bg-white/6">
                公式: {timingTotalLabel}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1.5 xl:grid-cols-4">
                {[
                  { key: "pickupMinutes", label: "到店取货", step: "1" },
                  { key: "minutesPerKm", label: "每公里配送", step: "0.5" },
                  { key: "riderUpstairsMinutes", label: "送达收尾", step: "1" },
                  { key: "deadlineLeadMinutes", label: "提前量", step: "1" },
                ].map((item) => (
                  <label key={item.key} className="rounded-xl border border-black/8 bg-white/78 px-2.5 py-2 dark:border-white/10 dark:bg-white/4">
                    <div className="grid grid-cols-[64px_minmax(0,1fr)_28px] items-center gap-2">
                      <div className="min-w-0 truncate text-xs font-medium text-foreground">{item.label}</div>
                      <div className="min-w-0">
                        <input
                          type="number"
                          min="0"
                          step={item.step}
                          value={timingDraft[item.key as TimingFieldKey]}
                          onChange={(event) => setTimingDraft((current) => ({ ...current, [item.key]: event.target.value }))}
                          className="h-8 w-full rounded-lg border border-black/8 bg-white/88 px-2.5 text-sm font-medium outline-none transition-all focus:border-primary/30 focus:ring-2 focus:ring-primary/10 dark:border-white/10 dark:bg-[#111827]"
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground">分钟</span>
                    </div>
                  </label>
                ))}
              </div>

              <div className="mt-2 text-[11px] leading-5 text-muted-foreground">
                自动完成 = 当前时间 + 到店取货 + 距离 × 每公里配送 + 送达收尾；若有预计送达时间，会减去提前量后截断。
              </div>
            </div>

            <div className="rounded-[18px] border border-black/8 bg-black/2 p-3.5 dark:border-white/10 dark:bg-white/3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">自动推送刷单佣金</div>
                  <p className="mt-1 text-[11px] text-muted-foreground">订单自动同步刷单时，系统将优先采用店铺独立设定的佣金金额。</p>
                </div>
              </div>

              <div className="mt-3">
                <div className="mb-1 text-xs font-semibold text-foreground">默认全局刷单佣金</div>
                <div className="flex items-center gap-2 rounded-xl border border-black/8 bg-white/80 px-3 dark:border-white/10 dark:bg-[#111827]">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={integrationConfig.defaultBrushCommission ?? 0}
                    onChange={(event) => onChange({ ...integrationConfig, defaultBrushCommission: parseFloat(event.target.value) || 0 })}
                    placeholder="例如 5.0"
                    className="h-10 w-full bg-transparent text-sm font-medium outline-none"
                  />
                  <span className="text-sm text-muted-foreground shrink-0 pr-1">元 / 单</span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-black/5 dark:border-white/5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-semibold text-foreground">各店铺独立刷单佣金</div>
                  <span className="text-[11px] text-muted-foreground">留空时自动继承全局默认佣金</span>
                </div>

                {visibleCommissionMappings.length > 0 ? (
                  <div className="space-y-2">
                    {visibleCommissionMappings.map((mapping) => {
                      const shopCommission = mapping.brushCommission ?? "";
                      return (
                        <div
                          key={mapping.maiyatianShopId}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-black/8 bg-white/70 p-2.5 dark:border-white/10 dark:bg-white/4"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-foreground truncate">
                              {mapping.maiyatianShopName}
                              {mapping.localShopName ? (
                                <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                                  (绑定系统门店: {mapping.localShopName})
                                </span>
                              ) : null}
                            </div>
                            <div className="text-[10px] text-muted-foreground truncate">
                              {mapping.maiyatianShopAddress}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={shopCommission}
                              onChange={(e) => {
                                const val = e.target.value;
                                const parsed = val === "" ? undefined : parseFloat(val);
                                const safeVal = typeof parsed === "number" && !isNaN(parsed) && parsed >= 0 ? parsed : undefined;
                                const nextMappings = dedupeMaiyatianShopMappings(integrationConfig.maiyatianShopMappings).map((m) =>
                                  m.maiyatianShopId === mapping.maiyatianShopId ? { ...m, brushCommission: safeVal } : m
                                );
                                onChange({ ...integrationConfig, maiyatianShopMappings: nextMappings });
                              }}
                              placeholder={`默认 (${integrationConfig.defaultBrushCommission ?? 0}元)`}
                              className="h-8 w-28 rounded-lg border border-black/8 bg-white px-2 text-xs font-medium outline-none focus:border-primary/30 dark:border-white/10 dark:bg-[#111827]"
                            />
                            <span className="text-xs text-muted-foreground">元/单</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-black/8 bg-white/50 px-3 py-3 text-xs text-muted-foreground text-center dark:border-white/10 dark:bg-white/2">
                    暂未绑定发货门店。请在上方绑定麦芽田发货门店后，在此设置各店铺的独立刷单佣金。
                  </div>
                )}
              </div>

              <p className="mt-3 text-xs leading-5 text-muted-foreground">同步时手动挑单的初始佣金也将读取对应店铺的设定金额。</p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
              <ActionButton
                label={isTestingPlugin ? "测试中..." : "测试脚本"}
                icon={isTestingPlugin ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                onClick={() => onTestPlugin()}
                disabled={isTestingPlugin}
              />
              </div>

              <div>
              <ActionButton
                label={isTestingCookie ? "测试中..." : "测试 Cookie"}
                icon={isTestingCookie ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                onClick={() => onTestCookie()}
                disabled={isTestingCookie}
              />
              </div>
            </div>


          </div>
        </div>
      </div>
    </div>
  );
}

function getOrderItemThumbnail(item: AutoPickOrderItem): string | null {
  if (item.thumb && typeof item.thumb === "string" && item.thumb.trim()) {
    return item.thumb.trim();
  }
  if (item.matchedProduct?.image && typeof item.matchedProduct.image === "string" && item.matchedProduct.image.trim()) {
    return item.matchedProduct.image.trim();
  }
  if (Array.isArray(item.displayItems) && item.displayItems.length > 0) {
    const dImg = item.displayItems.find((d) => typeof d.image === "string" && d.image.trim())?.image;
    if (dImg) return dImg.trim();
  }
  if (item.rawPayload && typeof item.rawPayload === "object") {
    const raw = item.rawPayload as Record<string, unknown>;
    const candidates = [
      raw.image, raw.thumb, raw.picture, raw.pic_url, raw.app_picture_url,
      raw.goods_image, raw.product_image, raw.productImage, raw.cover_image,
    ];
    for (const c of candidates) {
      if (typeof c === "string" && c.trim()) return c.trim();
    }
  }
  return null;
}

function getOrderThumbnails(order: AutoPickOrder): string[] {
  const list: string[] = [];
  for (const item of order.items || []) {
    const img = getOrderItemThumbnail(item);
    if (img && !list.includes(img)) {
      list.push(img);
    }
  }
  if (list.length === 0 && order.rawPayload && typeof order.rawPayload === "object") {
    const raw = order.rawPayload as Record<string, unknown>;
    const rawItems = Array.isArray(raw.goods) ? raw.goods : (Array.isArray(raw.items) ? raw.items : []);
    for (const ri of rawItems) {
      if (ri && typeof ri === "object") {
        const c = (ri as Record<string, unknown>).thumb || (ri as Record<string, unknown>).image || (ri as Record<string, unknown>).picture || (ri as Record<string, unknown>).pic_url;
        if (typeof c === "string" && c.trim() && !list.includes(c.trim())) {
          list.push(c.trim());
        }
      }
    }
  }
  return list;
}

function getOrderItemDisplayName(item: AutoPickOrderItem, order?: AutoPickOrder): string {
  const matchedName = String(item.matchedProduct?.name || "").trim();
  if (matchedName && matchedName !== "手工配送占位商品") {
    return matchedName;
  }

  if (Array.isArray(item.displayItems) && item.displayItems.length > 0) {
    const dName = item.displayItems
      .map((d) => String(d.name || "").trim())
      .filter((n) => n && n !== "手工配送占位商品")
      .join(" + ");
    if (dName) return dName;
  }

  const currentName = String(item.productName || "").trim();
  if (currentName && currentName !== "手工配送占位商品") {
    return currentName;
  }

  if (item.rawPayload && typeof item.rawPayload === "object") {
    const raw = item.rawPayload as Record<string, unknown>;
    const candidates = [
      raw.goods_name, raw.product_name, raw.productName, raw.title,
      raw.item_name, raw.food_name, raw.name, raw.sku_name, raw.skuName,
      raw.wareName, raw.item_title, raw.auction_title,
    ];
    for (const c of candidates) {
      if (typeof c === "string" && c.trim() && c.trim() !== "手工配送占位商品") {
        return c.trim();
      }
    }
    const nested = (raw.product || raw.goods || raw.item || raw.detail) as Record<string, unknown> | undefined;
    if (nested && typeof nested === "object") {
      const nestedCandidates = [nested.name, nested.goods_name, nested.product_name, nested.title, nested.food_name];
      for (const nc of nestedCandidates) {
        if (typeof nc === "string" && nc.trim() && nc.trim() !== "手工配送占位商品") {
          return nc.trim();
        }
      }
    }
  }

  if (order?.rawPayload && typeof order.rawPayload === "object") {
    const rawOrder = order.rawPayload as Record<string, unknown>;
    const rawGoodsList = Array.isArray(rawOrder.goods)
      ? rawOrder.goods
      : (Array.isArray(rawOrder.items) ? rawOrder.items : []);
    for (const rg of rawGoodsList) {
      if (rg && typeof rg === "object") {
        const g = rg as Record<string, unknown>;
        const gName = g.goods_name || g.product_name || g.title || g.food_name || g.name || g.item_name || g.sku_name;
        if (typeof gName === "string" && gName.trim() && gName.trim() !== "手工配送占位商品") {
          return gName.trim();
        }
      }
    }
  }

  return currentName || "未命名商品";
}

function BrushSyncPickerModal({
  orders,
  selectedIds,
  isSubmitting,
  modalRef,
  onClose,
  onToggle,
  onSetSelected,
  onConfirm,
  integrationConfig,
  scope,
  todayDate,
}: {
  orders: AutoPickOrder[];
  selectedIds: string[];
  isSubmitting: boolean;
  modalRef: React.RefObject<HTMLDivElement | null>;
  onClose: () => void;
  onToggle: (id: string) => void;
  onSetSelected: (ids: string[]) => void;
  onConfirm: (commission: number) => void;
  integrationConfig: AutoPickIntegrationConfig;
  scope: OrdersTab;
  todayDate: string;
}) {

  const initialCommission = useMemo(() => {
    if (selectedIds.length > 0) {
      const firstSelectedOrder = orders.find((o) => selectedIds.includes(o.id));
      if (firstSelectedOrder) {
        return resolveShopBrushCommission(integrationConfig, {
          maiyatianShopId: firstSelectedOrder.shopId,
          shopName: firstSelectedOrder.rawShopName || firstSelectedOrder.matchedShopName || firstSelectedOrder.shopId,
          shopAddress: firstSelectedOrder.rawShopAddress || firstSelectedOrder.shopAddress,
          localShopName: firstSelectedOrder.matchedShopName,
        });
      }
    }
    return integrationConfig.defaultBrushCommission > 0 ? integrationConfig.defaultBrushCommission : 0;
  }, [orders, selectedIds, integrationConfig]);

  const [commission, setCommission] = useState<string>(String(initialCommission));

  useEffect(() => {
    setCommission(String(initialCommission));
  }, [initialCommission]);
  const [query, setQuery] = useState("");
  const [selectedPlatform, setSelectedPlatform] = useState("all");
  const [selectedShop, setSelectedShop] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const platformOptions = useMemo(
    () => [
      { value: "all", label: "全部平台" },
      ...Array.from(new Set(orders.map((order) => normalizeDisplayPlatform(order.platform)).filter(Boolean)))
        .sort((a, b) => a.localeCompare(b, "zh-CN"))
        .map((item) => ({ value: item, label: item })),
    ],
    [orders]
  );
  const shopOptions = useMemo(() => {
    const shopSet = new Set<string>();
    for (const o of orders) {
      const name = String(o.matchedShopName || o.rawShopName || "").trim();
      if (name) shopSet.add(name);
    }
    return [
      { value: "all", label: "全部店铺" },
      ...Array.from(shopSet)
        .sort((a, b) => a.localeCompare(b, "zh-CN"))
        .map((name) => ({ value: name, label: name })),
    ];
  }, [orders]);
  const filteredOrders = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return orders.filter((order) => {
      if (selectedPlatform !== "all" && normalizeDisplayPlatform(order.platform) !== selectedPlatform) {
        return false;
      }

      if (selectedShop !== "all") {
        const shopName = String(order.matchedShopName || order.rawShopName || "").trim();
        if (shopName !== selectedShop) {
          return false;
        }
      }

      if (scope === "all") {
        const orderDate = getFilterDateValue(order.orderTime);
        if (startDate && (!orderDate || orderDate < startDate)) {
          return false;
        }
        if (endDate && (!orderDate || orderDate > endDate)) {
          return false;
        }
      }

      if (!keyword) {
        return true;
      }

      const haystacks = [
        String(order.dailyPlatformSequence || ""),
        order.orderNo,
        order.platform || "",
        order.matchedShopName || "",
        order.rawShopName || "",
        order.shopAddress || "",
        order.userAddress || "",
        ...order.items.map((item) => `${getOrderItemDisplayName(item, order)} ${item.productNo || ""}`),
      ];
      return haystacks.some((item) => item.toLowerCase().includes(keyword));
    });
  }, [endDate, orders, query, scope, selectedPlatform, selectedShop, startDate]);
  const selectedCount = selectedIds.length;
  const visibleIds = filteredOrders.map((order) => order.id);
  const allVisibleSelected = filteredOrders.length > 0 && filteredOrders.every((order) => selectedIds.includes(order.id));
  const toggleVisibleSelection = () => {
    if (visibleIds.length === 0) {
      return;
    }

    if (allVisibleSelected) {
      onSetSelected(selectedIds.filter((id) => !visibleIds.includes(id)));
      return;
    }

    onSetSelected(Array.from(new Set([...selectedIds, ...visibleIds])));
  };

  return (
    <div className="fixed inset-0 z-100000 flex items-center justify-center px-3 py-3 sm:p-4">
      <div className="absolute inset-0 bg-black/55 animate-modal-overlay" onClick={onClose} />
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label="选择要纳入刷单的订单"
        className="relative flex h-[88dvh] w-full max-w-220 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] sm:h-auto sm:max-h-[min(88dvh,820px)] animate-modal-content"
      >
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-400">
              <Paintbrush size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">同步刷单订单</h2>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">优先按流水号挑单，也支持搜订单号、店铺、地址或商品名</p>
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

        <div className="flex-1 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="w-full">
            <label className="flex h-10 w-full items-center gap-2.5 rounded-full border border-black/10 bg-black/[0.02] px-4 focus-within:border-foreground/30 focus-within:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus-within:border-white/25 dark:focus-within:bg-[#0d121c]">
              <Search size={15} className="shrink-0 text-muted-foreground" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索流水号、订单号、店铺、地址、商品"
                className="w-full bg-transparent text-sm outline-none"
              />
            </label>
          </div>

          <div className={cn(
            "mt-2.5 grid gap-2 sm:gap-2.5",
            scope === "all" ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2"
          )}>
            <CustomSelect
              value={selectedPlatform}
              onChange={setSelectedPlatform}
              options={platformOptions}
              align="center"
              matchTriggerWidth
              className="h-10 w-full"
              triggerClassName="h-full rounded-full border border-black/10 bg-black/[0.02] px-3.5 text-xs font-semibold sm:text-sm shadow-none dark:border-white/12 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
            />
            <CustomSelect
              value={selectedShop}
              onChange={setSelectedShop}
              options={shopOptions}
              align="center"
              matchTriggerWidth
              className="h-10 w-full"
              triggerClassName="h-full rounded-full border border-black/10 bg-black/[0.02] px-3.5 text-xs font-semibold sm:text-sm shadow-none dark:border-white/12 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
            />
            {scope === "all" ? (
              <>
                <DatePicker
                  value={startDate}
                  onChange={setStartDate}
                  placeholder="开始日期"
                  maxDate={endDate || todayDate}
                  className="h-10 w-full"
                  triggerClassName="h-full rounded-full border border-black/10 bg-black/[0.02] px-3.5 text-xs font-semibold sm:text-sm shadow-none dark:border-white/12 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
                />
                <DatePicker
                  value={endDate}
                  onChange={setEndDate}
                  placeholder="结束日期"
                  minDate={startDate || undefined}
                  maxDate={todayDate}
                  className="h-10 w-full"
                  triggerClassName="h-full rounded-full border border-black/10 bg-black/[0.02] px-3.5 text-xs font-semibold sm:text-sm shadow-none dark:border-white/12 dark:bg-white/[0.04] whitespace-nowrap text-center justify-center"
                />
              </>
            ) : null}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5 text-xs dark:border-white/[0.07] dark:bg-white/[0.03] sm:px-4">
            <div className="flex items-center gap-x-3 font-mono tabular-nums">
              <span className="text-muted-foreground">当前可选 <strong className="font-bold text-foreground">{filteredOrders.length}</strong> 单</span>
              <span className="text-foreground">已选 <strong className="font-bold">{selectedCount}</strong> 单</span>
            </div>
            <div className="text-[11px] text-muted-foreground">仅显示已完成且符合刷单同步条件的订单</div>
          </div>

          <div className="mt-3 space-y-2">
            {filteredOrders.length > 0 ? filteredOrders.map((order) => {
              const selected = selectedIds.includes(order.id);
              const platformMeta = getPlatformBadgeMeta(order.platform);
              const platformLabel = platformMeta.iconAlt;
              const thumbnails = getOrderThumbnails(order);
              const primaryThumb = thumbnails[0] || null;
              const totalCount = getItemCount(order.items);
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => onToggle(order.id)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 text-left transition-colors sm:px-4",
                    selected
                      ? "border-foreground bg-black/[0.03] ring-1 ring-inset ring-foreground/15 dark:border-white/80 dark:bg-[#1b2234] dark:ring-white/20"
                      : "border-black/[0.07] bg-white hover:border-black/20 dark:border-white/[0.08] dark:bg-[#161c2a] dark:hover:border-white/20"
                  )}
                >
                  <span className={cn(
                    "mt-2 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                    selected
                      ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                      : "border-black/20 bg-white dark:border-white/25 dark:bg-white/[0.04]"
                  )}>
                    {selected ? <Check size={11} strokeWidth={3.5} /> : null}
                  </span>

                  {/* 商品图片缩略图 */}
                  <div className="relative h-14 w-14 sm:h-15 sm:w-15 shrink-0 overflow-hidden rounded-xl border border-black/[0.07] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                    {primaryThumb ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={primaryThumb}
                        alt=""
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                          const fallback = e.currentTarget.parentElement?.querySelector(".thumb-fallback") as HTMLElement | null;
                          if (fallback) fallback.classList.remove("hidden");
                        }}
                      />
                    ) : null}
                    <div className={cn("thumb-fallback flex h-full w-full items-center justify-center text-muted-foreground/35", primaryThumb ? "hidden" : "")}>
                      <Package2 size={20} />
                    </div>
                    {totalCount > 1 ? (
                      <span className="absolute bottom-0 right-0 rounded-tl-md bg-black/75 px-1.5 py-0.5 font-mono text-[9.5px] font-bold tabular-nums text-white">
                        x{totalCount}
                      </span>
                    ) : null}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span
                        className="inline-flex h-6 items-center gap-1.5 rounded-full border border-black/8 bg-black/[0.03] px-2 font-mono text-[12px] font-bold tabular-nums text-foreground dark:border-white/10 dark:bg-white/[0.05] sm:h-6.5 sm:px-2.5 sm:text-xs"
                        title={`${platformLabel} 流水号 #${order.dailyPlatformSequence || 0}`}
                      >
                        <Image
                          src={platformMeta.iconSrc}
                          alt={platformMeta.iconAlt}
                          width={15}
                          height={15}
                          className="h-3.5 w-3.5 shrink-0 object-contain"
                          unoptimized
                        />
                        <span>#{order.dailyPlatformSequence || 0}</span>
                      </span>
                      {order.matchedShopName ? (
                        <span className="inline-flex h-6 max-w-full items-center rounded-full border border-sky-500/20 bg-sky-500/10 px-2 text-[11px] font-semibold text-sky-700 dark:text-sky-300 sm:h-6.5 sm:px-2.5">
                          {order.matchedShopName}
                        </span>
                      ) : null}
                      {order.isMainSystemSelfDelivery ? (
                        <span className="inline-flex h-6 items-center rounded-full border border-rose-500/20 bg-rose-500/10 px-2 text-[11px] font-semibold text-rose-600 dark:text-rose-400 sm:h-6.5 sm:px-2.5">
                          已标记刷单
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-1 line-clamp-2 text-[12.5px] font-semibold leading-snug text-foreground/90">
                      {order.items.slice(0, 2).map((item) => getOrderItemDisplayName(item, order)).join(" / ") || "暂无商品"}
                    </div>

                    {/* 多商品缩略图微缩排布 */}
                    {thumbnails.length > 1 ? (
                      <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto">
                        {thumbnails.map((img, idx) => (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            key={idx}
                            src={img}
                            alt=""
                            className="h-7 w-7 rounded-lg border border-black/6 object-cover dark:border-white/8"
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                          />
                        ))}
                      </div>
                    ) : null}

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                      <span>共 {totalCount} 件</span>
                      <span>{formatLocalDateTime(order.orderTime)}</span>
                    </div>
                  </div>
                </button>
              );
            }) : (
              <div className="rounded-2xl border border-dashed border-black/12 bg-black/[0.015] px-4 py-8 text-center text-sm text-muted-foreground dark:border-white/12 dark:bg-white/[0.02]">
                没有找到匹配的可刷单订单。
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 border-t border-black/[0.06] bg-black/[0.015] px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0))] dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 sm:py-3.5 sm:pb-3.5">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            {/* 第一行（桌面端左侧）：全选控制与佣金设置左右对齐，同行呈现 */}
            <div className="flex items-center justify-between sm:justify-start gap-2">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleVisibleSelection}
                  className="inline-flex h-8.5 items-center justify-center rounded-full border border-black/10 bg-black/[0.02] px-3 text-xs font-semibold text-foreground transition-colors hover:bg-black/[0.06] dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  {allVisibleSelected ? "取消全选" : "全选当前"}
                </button>
                {selectedCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => onSetSelected([])}
                    className="inline-flex h-8.5 items-center justify-center rounded-full border border-black/10 bg-transparent px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    清空
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5 rounded-full border border-black/10 bg-black/[0.02] px-3 py-1 dark:border-white/12 dark:bg-white/[0.04] shrink-0">
                <span className="text-xs font-medium text-muted-foreground shrink-0">佣金</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={commission}
                  onChange={(e) => setCommission(e.target.value)}
                  className="h-6 w-12 bg-transparent font-mono text-xs sm:text-sm font-bold outline-none text-center tabular-nums text-foreground"
                  placeholder="0"
                />
                <span className="text-xs text-muted-foreground shrink-0">元/单</span>
              </div>
            </div>

            {/* 第二行（桌面端右侧）：取消与同步主按钮 */}
            <div className="grid grid-cols-[1fr_2fr] sm:flex sm:items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-10 items-center justify-center rounded-full border border-black/10 bg-transparent px-4 text-sm font-semibold text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/12 dark:hover:bg-white/[0.06] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => onConfirm(parseFloat(commission) || 0)}
                disabled={selectedCount === 0 || isSubmitting}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black cursor-pointer"
              >
                {isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                <span>同步所选{selectedCount > 0 ? ` (${selectedCount}单)` : ""}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint: string;
}) {
  return (
    <div className="flex flex-col justify-between rounded-[28px] border border-black/8 bg-white/80 px-4 py-3.5 shadow-xs dark:border-white/10 dark:bg-white/[0.035] sm:px-5 sm:py-4">
      <div className="text-[11px] font-bold text-muted-foreground">{label}</div>
      <div className="mt-2 font-mono text-[24px] font-black leading-none tracking-tight tabular-nums text-foreground sm:text-[28px]">
        {value}
      </div>
      <p className="mt-2 truncate text-[11.5px] text-muted-foreground">{hint}</p>
    </div>
  );
}

type PromotionPlatformAmounts = {
  amountMeituan: number;
  amountJingdong: number;
  amountTaobao: number;
  amountOther: number;
};

function PromotionMetricCard({
  amount,
  date,
  localShops,
  onRefresh,
  isToday,
}: {
  amount: number;
  date: string;
  localShops: LocalShopOption[];
  onRefresh?: () => void;
  isToday?: boolean;
}) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setIsMounted(true), 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsModalOpen(true)}
        className="group flex w-full cursor-pointer flex-col justify-between rounded-[28px] border border-black/8 bg-white/80 px-4 py-3.5 text-left shadow-xs transition-colors hover:border-black/18 dark:border-white/10 dark:bg-white/[0.035] dark:hover:border-white/20 sm:px-5 sm:py-4"
      >
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-muted-foreground">推广费</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
            <Pencil size={10} />
            <span>录入</span>
          </span>
        </div>
        <div className="mt-2 font-mono text-[24px] font-black leading-none tracking-tight tabular-nums text-amber-600 dark:text-amber-400 sm:text-[28px]">
          {toCurrency(amount)}
        </div>
        <p className="mt-2 truncate text-[11.5px] text-muted-foreground">
          {isToday ? "点击录入或编辑今日推广费" : `${date} 推广费录入`}
        </p>
      </button>

      {isMounted && isModalOpen && (
        <PromotionCalendarModal
          initialDate={date}
          localShops={localShops}
          onClose={() => {
            setIsModalOpen(false);
            onRefresh?.();
          }}
        />
      )}
    </>
  );
}

export default function OrdersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams ? searchParams.get("tab") : null;
  const { showToast } = useToast();
  const { user } = useUser();
  const [isNotificationModalOpen, setIsNotificationModalOpen] = useState(false);
  const [isNotificationEnabled, setIsNotificationEnabled] = useState(false);

  useEffect(() => {
    if (!user?.id) {
      setIsNotificationEnabled(false);
      return;
    }
    const sync = () => {
      setIsNotificationEnabled(loadOrderNotificationSettings(user.id).enabled);
    };
    sync();
    window.addEventListener(ORDER_NOTIFICATION_CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ORDER_NOTIFICATION_CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [user?.id]);
  const canPurchase = hasPermission(user as SessionUser | null, "purchase:manage");
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    
    const showGlobalErrorDOM = (msg: string) => {
      if (typeof document === "undefined" || !document.body) return;
      
      const oldEl = document.getElementById("native-global-error-popup");
      if (oldEl) oldEl.remove();

      const el = document.createElement("div");
      el.id = "native-global-error-popup";
      el.style.cssText = "position: fixed; top: 12px; left: 12px; right: 12px; z-index: 2147483647; background: #fff5f5; border: 2px solid #f87171; border-radius: 16px; padding: 16px; color: #991b1b; font-family: monospace; font-size: 12px; box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04); pointer-events: auto;";
      el.innerHTML = `
        <h4 style="margin: 0 0 8px 0; font-size: 14px; font-weight: bold; display: flex; align-items: center; gap: 6px;">
          🚨 系统致命运行错误 (原生捕获)
        </h4>
        <p style="margin: 0 0 12px 0; word-break: break-all; line-height: 1.5; background: #fee2e2; padding: 8px; border-radius: 8px;">${msg}</p>
        <button onclick="document.getElementById('native-global-error-popup').remove()" style="background: #991b1b; color: #fff; border: none; padding: 6px 12px; border-radius: 6px; font-weight: bold; cursor: pointer;">关闭提示</button>
      `;
      document.body.appendChild(el);
    };

    const handleError = (event: ErrorEvent) => {
      if (!event.message || event.message === "Script error." || (!event.filename && event.lineno === 0)) {
        console.warn("全局错误监听忽略跨域第三方脚本错误:", event);
        return;
      }
      const errMsg = `JavaScript 错误: ${event.message} 在 ${event.filename}:${event.lineno}`;
      setPageError(errMsg);
      showGlobalErrorDOM(errMsg);
    };
    
    const handleRejection = (event: PromiseRejectionEvent) => {
      const reasonStr = String(event.reason || "");
      if (reasonStr.includes("Script error") || reasonStr.includes("AMap script load failed")) {
        console.warn("全局错误监听忽略第三方Promise异常:", event.reason);
        return;
      }
      const errMsg = `未捕获的 Promise 错误: ${event.reason}`;
      setPageError(errMsg);
      showGlobalErrorDOM(errMsg);
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);
    
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  const modalRef = useRef<HTMLDivElement | null>(null);
  const hasLoadedIntegrationRef = useRef(false);

  const [activeTab, setActiveTab] = useState<OrdersTab>("today");

  useEffect(() => {
    if (tabParam === "all") {
      setActiveTab("all");
    } else if (SHOW_APPOINTMENT_TAB && tabParam === "appointments") {
      setActiveTab("appointments");
    } else if (tabParam === "today") {
      setActiveTab("today");
    }
  }, [tabParam]);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  useEffect(() => {
    if (searchParams && searchParams.get("calendar") === "open") {
      setIsCalendarOpen(true);
    }
  }, [searchParams]);

  const todayDate = useMemo(() => formatLocalDate(new Date()), []);

  // 数据上报接收的状态（区分今日和全部Tab以支持缓存和秒切）
  const [tabData, setTabData] = useState<Record<OrdersTab, {
    summary: {
      receivedAmount: number;
      realReceivedAmount?: number;
      brushReceivedAmount?: number;
      realPaidAmount?: number;
      brushPaidAmount?: number;
      platformCommission: number;
      validOrderCount: number;
      itemCount: number;
      totalDeliveryFee: number;
      platformReceived?: Record<string, { amount: number; count: number }>;
      platformDelivery?: Record<string, number>;
      pureProfit: number;
      platformProfit?: Record<string, { amount: number; count: number }>;
      shopProfit?: Record<string, ShopProfitInfo>;
    };
    overview: {
      totalCount: number;
      trueOrderCount: number;
      brushCount: number;
      cancelledCount: number;
      platformBreakdown?: {
        truePlatformCounts: Record<string, number>;
        brushPlatformCounts: Record<string, number>;
        cancelledPlatformCounts: Record<string, number>;
      };
    };
    total: number;
    eligibleBrushSyncOrders: AutoPickOrder[];
    isLoading: boolean;
  }>>({
    today: {
      summary: {
        receivedAmount: 0,
        platformCommission: 0,
        validOrderCount: 0,
        itemCount: 0,
        totalDeliveryFee: 0,
        platformReceived: {},
        platformDelivery: {},
        pureProfit: 0,
        platformProfit: {},
        shopProfit: {},
      },
      overview: {
        totalCount: 0,
        trueOrderCount: 0,
        brushCount: 0,
        cancelledCount: 0,
        platformBreakdown: {
          truePlatformCounts: {},
          brushPlatformCounts: {},
          cancelledPlatformCounts: {},
        },
      },
      total: 0,
      eligibleBrushSyncOrders: [],
      isLoading: false,
    },
    appointments: {
      summary: {
        receivedAmount: 0,
        platformCommission: 0,
        validOrderCount: 0,
        itemCount: 0,
        totalDeliveryFee: 0,
        platformReceived: {},
        platformDelivery: {},
        pureProfit: 0,
        platformProfit: {},
        shopProfit: {},
      },
      overview: {
        totalCount: 0,
        trueOrderCount: 0,
        brushCount: 0,
        cancelledCount: 0,
        platformBreakdown: {
          truePlatformCounts: {},
          brushPlatformCounts: {},
          cancelledPlatformCounts: {},
        },
      },
      total: 0,
      eligibleBrushSyncOrders: [],
      isLoading: false,
    },
    all: {
      summary: {
        receivedAmount: 0,
        platformCommission: 0,
        validOrderCount: 0,
        itemCount: 0,
        totalDeliveryFee: 0,
        platformReceived: {},
        platformDelivery: {},
        pureProfit: 0,
        platformProfit: {},
        shopProfit: {},
      },
      overview: {
        totalCount: 0,
        trueOrderCount: 0,
        brushCount: 0,
        cancelledCount: 0,
        platformBreakdown: {
          truePlatformCounts: {},
          brushPlatformCounts: {},
          cancelledPlatformCounts: {},
        },
      },
      total: 0,
      eligibleBrushSyncOrders: [],
      isLoading: false,
    }
  });

  const activeSummary = tabData[activeTab].summary;
  const activeOverview = tabData[activeTab].overview;
  const activeTotal = tabData[activeTab].total;
  const activeEligibleBrushSyncOrders = tabData[activeTab].eligibleBrushSyncOrders;
  const isSubComponentLoading = tabData[activeTab].isLoading;
  const [isShopProfitOpen, setIsShopProfitOpen] = useState(false);
  const [shopFilterSignal, setShopFilterSignal] = useState<{ value: string; nonce: number } | null>(null);
  const [currentSelectedShop, setCurrentSelectedShop] = useState<string>("all");
  const shopProfitEntries = useMemo(() => {
    return Object.entries(activeSummary.shopProfit || {})
      .map(([key, info]) => ({ key, ...info }))
      .filter((info) => info.amount !== 0 || info.count > 0 || info.deliveryFee > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [activeSummary.shopProfit]);

  const shopReceivedEntries = useMemo(() => {
    return Object.entries(activeSummary.shopProfit || {})
      .map(([key, info]) => ({ key, ...info }))
      .filter((info) => (info.receivedAmount || 0) > 0 || (info.realReceivedAmount || 0) > 0 || (info.brushReceivedAmount || 0) > 0 || info.count > 0 || (info.realOrderCount || 0) > 0 || (info.brushOrderCount || 0) > 0 || info.amount !== 0)
      .sort((a, b) => {
        const aReceived = a.receivedAmount ?? a.amount ?? 0;
        const bReceived = b.receivedAmount ?? b.amount ?? 0;
        return bReceived - aReceived;
      });
  }, [activeSummary.shopProfit]);

  const [allOrdersMounted, setAllOrdersMounted] = useState(false);
  const [appointmentOrdersMounted, setAppointmentOrdersMounted] = useState(false);
  const [isIncomeDetailsOpen, setIsIncomeDetailsOpen] = useState(false);
  const incomeContainerRef = useRef<HTMLDivElement>(null);
  const incomeModalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isIncomeDetailsOpen) return;
    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (incomeContainerRef.current && incomeContainerRef.current.contains(target)) {
        return;
      }
      if (incomeModalRef.current && incomeModalRef.current.contains(target)) {
        return;
      }
      setIsIncomeDetailsOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("touchstart", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("touchstart", handleOutsideClick);
    };
  }, [isIncomeDetailsOpen]);

  const handleFilterUnmatchedShopOrders = useCallback(() => {
    setShopFilterSignal({ value: UNMATCHED_SHOP_FILTER, nonce: Date.now() });
    setIsShopProfitOpen(false);
  }, []);

  useEffect(() => {
    if (activeTab === "all" && !allOrdersMounted) {
      setAllOrdersMounted(true);
    }
    if (activeTab === "appointments" && !appointmentOrdersMounted) {
      setAppointmentOrdersMounted(true);
    }
  }, [activeTab, allOrdersMounted, appointmentOrdersMounted]);

  // 推广费相关
  const [promotionAmount, setPromotionAmount] = useState(0);
  const [promotionPlatforms, setPromotionPlatforms] = useState<PromotionPlatformAmounts>({
    amountMeituan: 0,
    amountJingdong: 0,
    amountTaobao: 0,
    amountOther: 0,
  });
  const [promotionDate, setPromotionDate] = useState("");

  // 同步状态
  const [isBulkSyncing, setIsBulkSyncing] = useState(false);

  const [integrationConfig, setIntegrationConfig] = useState<AutoPickIntegrationConfig>({
    pluginBaseUrl: "",
    inboundApiKey: "",
    maiyatianCookie: "",
    maiyatianShopMappings: [],
    selfDeliveryTiming: createDefaultSelfDeliveryTiming(),
    defaultBrushCommission: 0,
  });
  const [maiyatianShops, setMaiyatianShops] = useState<AutoPickMaiyatianShop[]>([]);
  const [localShops, setLocalShops] = useState<LocalShopOption[]>([]);
  const [isIntegrationOpen, setIsIntegrationOpen] = useState(false);
  const [hasUnresolvedShops, setHasUnresolvedShops] = useState(false);
  const [isBrushSyncPickerOpen, setIsBrushSyncPickerOpen] = useState(false);
  const [isTestingPlugin, setIsTestingPlugin] = useState(false);
  const [isTestingCookie, setIsTestingCookie] = useState(false);
  const [isFetchingMaiyatianShops, setIsFetchingMaiyatianShops] = useState(false);
  
  const [libraries, setLibraries] = useState<any[]>([]);

  useEffect(() => {
    fetch("/api/product-libraries")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setLibraries(data);
      })
      .catch(() => {});
  }, []);

  const [isCreateOfflineOpen, setIsCreateOfflineOpen] = useState(false);
  const [isDistributionModalOpen, setIsDistributionModalOpen] = useState(false);
  const [backfillTarget, setBackfillTarget] = useState<AutoPickOrder | null>(null);
  const [purchaseDraft, setPurchaseDraft] = useState<PurchaseDraftPayload | null>(null);
  const [profitUpdatingOrderIds, setProfitUpdatingOrderIds] = useState<string[]>([]);
  
  const [isMatchPickerOpen, setIsMatchPickerOpen] = useState(false);
  const [isSavingMatch, setIsSavingMatch] = useState(false);
  const [matchEditorTarget, setMatchEditorTarget] = useState<{
    orderId: string;
    itemId: string;
    itemName: string;
    sku?: string;
    platformSkuId?: string;
    thumb?: string;
    quantity?: number;
    shopName: string;
    shopId: string;
    libraryId: string;
    currentMatchedProductId: string;
    canRecommend: boolean;
    currentMatchedProduct?: any;
    order?: AutoPickOrder;
    autoOutbound?: boolean;
    componentIndex?: number;
    componentDisplay?: any;
    currentBundleItems?: any[];
    isAddingBundleItem?: boolean;
    orderOnlyReplacement?: boolean;
  } | null>(null);

  const [brushSyncPool, setBrushSyncPool] = useState<AutoPickOrder[]>([]);
  const [selectedBrushOrderIds, setSelectedBrushOrderIds] = useState<string[]>([]);
  const [isBulkBrushSyncing, setIsBulkBrushSyncing] = useState(false);

  const [savedIntegrationDigest, setSavedIntegrationDigest] = useState(() => serializeIntegrationConfig({
    pluginBaseUrl: "",
    inboundApiKey: "",
    maiyatianCookie: "",
    maiyatianShopMappings: [],
    selfDeliveryTiming: createDefaultSelfDeliveryTiming(),
    defaultBrushCommission: 0,
  }));
  const [savedMappingsDigest, setSavedMappingsDigest] = useState(() => serializeMaiyatianMappings({
    maiyatianShopMappings: [],
  }));

  const triggerParentRefresh = useCallback(() => {
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  const [targetRefreshOrder, setTargetRefreshOrder] = useState<{ id: string; timestamp: number } | null>(null);

  const triggerSingleOrderRefresh = useCallback((orderId: string) => {
    if (!orderId) return;
    setTargetRefreshOrder({ id: orderId, timestamp: Date.now() });
  }, []);

  const markProfitUpdating = useCallback((orderId: string) => {
    if (!orderId) return;
    setProfitUpdatingOrderIds((current) => (
      current.includes(orderId) ? current : [...current, orderId]
    ));
    window.setTimeout(() => {
      setProfitUpdatingOrderIds((current) => current.filter((id) => id !== orderId));
    }, 15000);
  }, []);

  const clearProfitUpdating = useCallback((orderId: string) => {
    if (!orderId) return;
    setProfitUpdatingOrderIds((current) => current.filter((id) => id !== orderId));
  }, []);

  const handleDataLoad = useCallback((tab: OrdersTab, data: {
    summary: typeof tabData.today.summary;
    overview: typeof tabData.today.overview;
    total: number;
    eligibleBrushSyncOrders: AutoPickOrder[];
    isLoading: boolean;
    promotionDate?: string;
  }) => {
    setTabData((prev) => ({
      ...prev,
      [tab]: {
        summary: data.summary,
        overview: {
          totalCount: data.overview?.totalCount || 0,
          trueOrderCount: data.overview?.trueOrderCount || 0,
          brushCount: data.overview?.brushCount || 0,
          cancelledCount: data.overview?.cancelledCount || 0,
          platformBreakdown: {
            truePlatformCounts: data.overview?.platformBreakdown?.truePlatformCounts || {},
            brushPlatformCounts: data.overview?.platformBreakdown?.brushPlatformCounts || {},
            cancelledPlatformCounts: data.overview?.platformBreakdown?.cancelledPlatformCounts || {},
          },
        },
        total: data.total,
        eligibleBrushSyncOrders: data.eligibleBrushSyncOrders,
        isLoading: data.isLoading,
      }
    }));
    
    if (data.promotionDate && tab === "today") {
      setPromotionDate(data.promotionDate);
    }
  }, []);

  const handleTodayDataLoad = useCallback((data: Parameters<typeof handleDataLoad>[1]) => {
    handleDataLoad("today", data);
  }, [handleDataLoad]);

  const handleAllDataLoad = useCallback((data: Parameters<typeof handleDataLoad>[1]) => {
    handleDataLoad("all", data);
  }, [handleDataLoad]);

  const handleAppointmentDataLoad = useCallback((data: Parameters<typeof handleDataLoad>[1]) => {
    handleDataLoad("appointments", data);
  }, [handleDataLoad]);

  const fetchPromotionExpense = useCallback(async () => {
    if (!promotionDate) return;
    try {
      const res = await fetch(`/api/promotion?date=${promotionDate}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const meituan = data.amountMeituan ?? 0;
        const jingdong = data.amountJingdong ?? 0;
        const taobao = data.amountTaobao ?? 0;
        const other = data.amountOther ?? 0;
        setPromotionPlatforms({ amountMeituan: meituan, amountJingdong: jingdong, amountTaobao: taobao, amountOther: other });
        setPromotionAmount(data.amount ?? (meituan + jingdong + taobao + other));
      }
    } catch (error) {
      console.error("Failed to fetch promotion amount:", error);
    }
  }, [promotionDate]);

  useEffect(() => {
    fetchPromotionExpense();
  }, [fetchPromotionExpense]);

  const handleSavePromotionExpense = async (vals: PromotionPlatformAmounts) => {
    if (!promotionDate) return false;
    try {
      const res = await fetch("/api/promotion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: promotionDate,
          amountMeituan: vals.amountMeituan,
          amountJingdong: vals.amountJingdong,
          amountTaobao: vals.amountTaobao,
          amountOther: vals.amountOther,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const meituan = data.amountMeituan ?? vals.amountMeituan;
        const jingdong = data.amountJingdong ?? vals.amountJingdong;
        const taobao = data.amountTaobao ?? vals.amountTaobao;
        const other = data.amountOther ?? vals.amountOther;
        setPromotionPlatforms({ amountMeituan: meituan, amountJingdong: jingdong, amountTaobao: taobao, amountOther: other });
        setPromotionAmount(data.amount ?? (meituan + jingdong + taobao + other));
        showToast(`${promotionDate} 推广费已保存`, "success");
        return true;
      } else {
        showToast("保存失败，请重试", "error");
        return false;
      }
    } catch (error) {
      console.error("Failed to save promotion expense:", error);
      showToast("网络请求失败", "error");
      return false;
    }
  };

  const syncOrders = async () => {
    setIsBulkSyncing(true);
    try {
      const currentIntegrationDigest = serializeIntegrationConfig(integrationConfig);
      if (currentIntegrationDigest !== savedIntegrationDigest) {
        await saveIntegrationConfig(integrationConfig, { silent: true });
      }

      const response = await fetch("/api/orders/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "date",
          date: promotionDate || todayDate,
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "批量同步失败");
      }

      const syncedCount = Number(data?.synced || 0);
      const skippedCount = Number(data?.skipped || 0);
      const backfilledCount = Number(data?.backfilled || 0);
      const skippedOrders = Array.isArray(data?.skippedOrders) ? data.skippedOrders : [];
      const firstSkippedReason = skippedOrders[0] && typeof skippedOrders[0] === "object"
        ? getAutoPickSyncSkippedReasonText((skippedOrders[0] as { reason?: unknown }).reason)
        : "";
      showToast(
        backfilledCount > 0
          ? skippedCount > 0
            ? `已同步 ${syncedCount} 单，补齐 ${backfilledCount} 单，跳过 ${skippedCount} 单${firstSkippedReason ? `：${firstSkippedReason}` : ""}`
            : `已同步 ${syncedCount} 单，补齐 ${backfilledCount} 单`
          : skippedCount > 0
            ? `已同步 ${syncedCount} 单，跳过 ${skippedCount} 单${firstSkippedReason ? `：${firstSkippedReason}` : ""}`
            : `已同步 ${syncedCount} 单`,
        "success"
      );
      triggerParentRefresh();
    } catch (error) {
      console.error("Failed to sync orders:", error);
      showToast(error instanceof Error ? error.message : "批量同步失败", "error");
    } finally {
      setIsBulkSyncing(false);
    }
  };

  const openBrushSyncPicker = useCallback(() => {
    if (activeEligibleBrushSyncOrders.length === 0) {
      showToast("当前筛选范围没有可同步刷单的已完成配送单", "error");
      return;
    }
    setBrushSyncPool(activeEligibleBrushSyncOrders);
    setSelectedBrushOrderIds([]);
    setIsBrushSyncPickerOpen(true);
  }, [activeEligibleBrushSyncOrders, showToast]);

  useEffect(() => {
    if (!isIntegrationOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!modalRef.current?.contains(target)) {
        setIsIntegrationOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isIntegrationOpen]);

  useEffect(() => {
    if (!isIntegrationOpen && !isBrushSyncPickerOpen && !isShopProfitOpen) {
      return;
    }

    const { body, documentElement } = document;
    const previousBodyOverflow = body.style.overflow;
    const previousHtmlOverflow = documentElement.style.overflow;

    body.style.overflow = "hidden";
    documentElement.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (isShopProfitOpen) setIsShopProfitOpen(false);
      else if (isBrushSyncPickerOpen) setIsBrushSyncPickerOpen(false);
      else if (isIntegrationOpen) setIsIntegrationOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      body.style.overflow = previousBodyOverflow;
      documentElement.style.overflow = previousHtmlOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isBrushSyncPickerOpen, isIntegrationOpen, isShopProfitOpen]);

  const fetchLocalShops = useCallback(async (options?: { silent?: boolean }) => {
    try {
      const response = await fetch("/api/orders/integration/local-shops", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "读取系统地址失败");
      }

      const nextLocalShops = Array.isArray(data?.shops)
        ? data.shops
            .map((item: Record<string, unknown>) => ({
              id: String(item?.id || ""),
              name: String(item?.name || "").trim(),
              address: String(item?.address || "").trim(),
              isDefault: Boolean(item?.isDefault),
              libraryId: item?.libraryId ? String(item.libraryId) : null,
            }))
            .filter((item: LocalShopOption) => item.id && item.name)
        : [];

      setLocalShops(nextLocalShops);

      if (!options?.silent && nextLocalShops.length === 0) {
        showToast("还没有读取到系统发货地址，请先去个人资料里维护地址", "error");
      }
    } catch (error) {
      console.error("Failed to fetch local shops:", error);
      if (!options?.silent) {
        showToast(error instanceof Error ? error.message : "读取系统地址失败", "error");
      }
    }
  }, [showToast]);

  const fetchIntegrationConfig = useCallback(async () => {
    try {
      const response = await fetch("/api/orders/integration", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || "加载对接配置失败");
      }

      const loadedConfig = readIntegrationConfigResponse(data);
      const nextConfig = {
        ...loadedConfig,
        maiyatianShopMappings: dedupeMaiyatianShopMappings(loadedConfig.maiyatianShopMappings),
      };
      setIntegrationConfig(nextConfig);
      setHasUnresolvedShops(Boolean(data?.hasUnresolvedShops));
      setSavedIntegrationDigest(serializeIntegrationConfig({
        pluginBaseUrl: nextConfig.pluginBaseUrl,
        inboundApiKey: nextConfig.inboundApiKey,
        maiyatianCookie: nextConfig.maiyatianCookie,
        maiyatianShopMappings: nextConfig.maiyatianShopMappings,
        selfDeliveryTiming: nextConfig.selfDeliveryTiming,
        defaultBrushCommission: nextConfig.defaultBrushCommission,
      }));
      setSavedMappingsDigest(serializeMaiyatianMappings({
        maiyatianShopMappings: nextConfig.maiyatianShopMappings,
      }));
      hasLoadedIntegrationRef.current = true;
    } catch (error) {
      console.error("Failed to fetch order integration config:", error);
      showToast(error instanceof Error ? error.message : "加载对接配置失败", "error");
    }
  }, [showToast]);

  useEffect(() => {
    void fetchLocalShops({ silent: true });
    void fetchIntegrationConfig();
  }, [fetchLocalShops, fetchIntegrationConfig]);

  const fetchMaiyatianShops = useCallback(async () => {
    const cookie = integrationConfig.maiyatianCookie.trim();
    const accounts = integrationConfig.maiyatianCookies || [];
    const enabledAccounts = accounts.filter((a) => a.enabled !== false && a.cookie.trim());
    if (enabledAccounts.length === 0 && !cookie) {
      showToast("请先填写并启用至少一个麦芽田 Cookie", "error");
      return;
    }

    setIsFetchingMaiyatianShops(true);
    try {
      const response = await fetch("/api/orders/integration/maiyatian-shops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          maiyatianCookie: cookie,
          maiyatianCookies: enabledAccounts.length > 0 ? enabledAccounts : undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "读取麦芽田门店失败");
      }

      setMaiyatianShops(Array.isArray(data.shops) ? dedupeMaiyatianShops(data.shops) : []);
      if (Array.isArray(data.localShops)) {
        setLocalShops(
          data.localShops
            .map((item: Record<string, unknown>) => ({
              id: String(item?.id || ""),
              name: String(item?.name || "").trim(),
              address: String(item?.address || "").trim(),
              isDefault: Boolean(item?.isDefault),
              libraryId: item?.libraryId ? String(item.libraryId) : null,
            }))
            .filter((item: LocalShopOption) => item.id && item.name)
        );
      }
      showToast(`已读取 ${Array.isArray(data.shops) ? data.shops.length : 0} 家麦芽田门店`, "success");
    } catch (error) {
      console.error("Failed to fetch Maiyatian shops:", error);
      showToast(error instanceof Error ? error.message : "读取麦芽田门店失败", "error");
    } finally {
      setIsFetchingMaiyatianShops(false);
    }
  }, [integrationConfig.maiyatianCookie, integrationConfig.maiyatianCookies, showToast]);

  useEffect(() => {
    const hasAnyCookie = Boolean(
      integrationConfig.maiyatianCookie.trim() ||
      (integrationConfig.maiyatianCookies || []).some((a) => a.enabled !== false && a.cookie.trim())
    );
    if (!hasAnyCookie) {
      setMaiyatianShops([]);
    }
  }, [integrationConfig.maiyatianCookie, integrationConfig.maiyatianCookies]);

  const saveIntegrationConfig = useCallback(async (
    nextConfig?: AutoPickIntegrationConfig,
    options?: { silent?: boolean }
  ) => {
    try {
      const payload = nextConfig && typeof nextConfig === "object" && !("nativeEvent" in (nextConfig as object))
        ? { ...nextConfig, maiyatianShopMappings: dedupeMaiyatianShopMappings(nextConfig.maiyatianShopMappings) }
        : { ...integrationConfig, maiyatianShopMappings: dedupeMaiyatianShopMappings(integrationConfig.maiyatianShopMappings) };
      const shouldRefreshOrders = serializeMaiyatianMappings(payload) !== savedMappingsDigest;
      const response = await fetch("/api/orders/integration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "保存对接配置失败");
      }
      const savedConfig = readIntegrationConfigResponse(data);
      setIntegrationConfig(savedConfig);
      setHasUnresolvedShops(Boolean(data?.hasUnresolvedShops));
      setSavedIntegrationDigest(serializeIntegrationConfig({
        pluginBaseUrl: payload.pluginBaseUrl,
        inboundApiKey: payload.inboundApiKey,
        maiyatianCookie: payload.maiyatianCookie,
        maiyatianCookies: payload.maiyatianCookies,
        maiyatianShopMappings: payload.maiyatianShopMappings,
        selfDeliveryTiming: payload.selfDeliveryTiming,
        defaultBrushCommission: payload.defaultBrushCommission,
      }));
      setSavedMappingsDigest(serializeMaiyatianMappings({
        maiyatianShopMappings: savedConfig.maiyatianShopMappings,
      }));
      if (!options?.silent) {
        showToast("对接配置已保存", "success");
      }
      if (shouldRefreshOrders) {
        triggerParentRefresh();
      }
    } catch (error) {
      console.error("Failed to save order integration config:", error);
      if (!options?.silent) {
        showToast(error instanceof Error ? error.message : "保存对接配置失败", "error");
      }
    }
  }, [integrationConfig, savedMappingsDigest, showToast, triggerParentRefresh]);

  const testIntegrationConfig = async (target: "plugin" | "cookie") => {
    if (target === "plugin") {
      setIsTestingPlugin(true);
    } else {
      setIsTestingCookie(true);
    }
    try {
      const response = await fetch("/api/orders/integration/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...integrationConfig, target }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || `${target === "plugin" ? "脚本" : "Cookie"} 测试失败`);
      }

      if (target === "cookie" && Array.isArray(data.maiyatian?.accounts)) {
        setIntegrationConfig((prev) => {
          const currentAccs = prev.maiyatianCookies && prev.maiyatianCookies.length > 0
            ? prev.maiyatianCookies
            : (prev.maiyatianCookie ? [{ id: "account-default", name: "账号A", cookie: prev.maiyatianCookie, enabled: true }] : []);
          const updated = currentAccs.map((acc) => {
            const res = data.maiyatian.accounts.find((item: { id: string }) => item.id === acc.id);
            if (res) {
              return {
                ...acc,
                lastTestedAt: new Date().toLocaleTimeString(),
                lastTestStatus: res.ok ? ("success" as const) : ("error" as const),
                lastTestMessage: res.message,
                shopCount: res.shopCount,
              };
            }
            return acc;
          });
          return {
            ...prev,
            maiyatianCookies: updated,
          };
        });
      }

      const resultMessage = target === "plugin"
        ? data.legacyPlugin?.message
        : data.maiyatian?.message;
      showToast(resultMessage || (data.ok ? `${target === "plugin" ? "脚本" : "Cookie"} 测试通过` : `${target === "plugin" ? "脚本" : "Cookie"} 测试未通过`), data.ok ? "success" : "error");
    } catch (error) {
      console.error("Failed to test order integration config:", error);
      showToast(error instanceof Error ? error.message : `${target === "plugin" ? "脚本" : "Cookie"} 测试失败`, "error");
    } finally {
      if (target === "plugin") {
        setIsTestingPlugin(false);
      } else {
        setIsTestingCookie(false);
      }
    }
  };

  useEffect(() => {
    if (!hasLoadedIntegrationRef.current) return;
    if (!isIntegrationOpen) return;

    const currentDigest = serializeIntegrationConfig(integrationConfig);
    if (currentDigest === savedIntegrationDigest) return;

    const timer = window.setTimeout(() => {
      void saveIntegrationConfig(integrationConfig, { silent: true });
    }, 700);

    return () => window.clearTimeout(timer);
  }, [integrationConfig, isIntegrationOpen, saveIntegrationConfig, savedIntegrationDigest]);

  useEffect(() => {
    if (!isIntegrationOpen) return;
    void fetchLocalShops();
  }, [fetchLocalShops, isIntegrationOpen]);

  useEffect(() => {
    if (!isIntegrationOpen) return;
    if (!integrationConfig.maiyatianCookie.trim()) return;
    if (maiyatianShops.length > 0) return;
    void fetchMaiyatianShops();
  }, [fetchMaiyatianShops, integrationConfig.maiyatianCookie, isIntegrationOpen, maiyatianShops.length]);

  // 商品匹配逻辑
  const openMatchEditor = useCallback((order: AutoPickOrder, item: AutoPickOrderItem, options?: {
    autoOutbound?: boolean;
    componentIndex?: number;
    componentDisplay?: any;
    currentBundleItems?: any[];
    isAddingBundleItem?: boolean;
    orderOnlyReplacement?: boolean;
  }) => {
    const resolvedShopName = order.matchedShopName || "";
    const resolvedShop = localShops.find((s) => s.name === resolvedShopName);
    const resolvedShopId = order.matchedShopId || resolvedShop?.id || "";
    const mappedLibraryId = integrationConfig.maiyatianShopMappings.find(
      (mapping) => mapping.localShopName === resolvedShopName
    )?.libraryId || "";
    const resolvedLibraryId = resolvedShop?.libraryId || mappedLibraryId || "";
    const replacement = item.matchedProduct?.orderOnlyReplacement ? item.matchedProduct : null;
    const isEditingAccessory = options?.isAddingBundleItem || options?.componentIndex !== undefined;
    const accessoryMain = isEditingAccessory ? replacement : null;
    setMatchEditorTarget({
      orderId: order.id,
      itemId: String(item.id || "").trim(),
      itemName: accessoryMain?.name || item.productName || "未命名商品",
      sku: accessoryMain ? accessoryMain.sku || "" : item.productNo || "",
      platformSkuId: item.platformSkuId || "",
      thumb: accessoryMain ? accessoryMain.image || "" : item.thumb || "",
      quantity: (accessoryMain || (options?.orderOnlyReplacement ? replacement : null))?.quantity || item.quantity || 1,
      shopName: resolvedShopName,
      shopId: resolvedShopId,
      libraryId: options?.orderOnlyReplacement ? "" : resolvedLibraryId,
      currentMatchedProductId: options?.isAddingBundleItem
        ? ""
        : options?.componentIndex !== undefined
        ? (options.componentDisplay?.shopProductId || options.componentDisplay?.id || "")
        : (item.matchedProduct?.shopProductId || item.matchedProduct?.id || ""),
      currentMatchedProduct: item.matchedProduct || null,
      canRecommend: Boolean(item.id && !item.matchedProduct && !item.displayItems?.length
        && !isEditingAccessory && !options?.orderOnlyReplacement
        && !isManualDeliveryPlaceholderOrderItem(item) && !isOrderItemIgnoredOutbound(item)),
      order,
      autoOutbound: Boolean(options?.autoOutbound),
      componentIndex: options?.componentIndex,
      componentDisplay: options?.componentDisplay,
      currentBundleItems: Array.isArray(item.matchedProduct?.bundleItems)
        ? item.matchedProduct.bundleItems
        : options?.currentBundleItems,
      isAddingBundleItem: options?.isAddingBundleItem,
      orderOnlyReplacement: options?.orderOnlyReplacement,
    });
    setIsMatchPickerOpen(true);
  }, [integrationConfig.maiyatianShopMappings, localShops]);

  const getMatchRecommendation = useCallback((products: Product[]) => {
    if (!matchEditorTarget?.canRecommend) return null;
    return getOrderMatchRecommendation({
      ...matchEditorTarget,
      platform: getPlatformMeta(matchEditorTarget.order?.platform)?.name,
    }, products);
  }, [matchEditorTarget]);

  const closeMatchEditor = useCallback(() => {
    if (isSavingMatch) return;
    setIsMatchPickerOpen(false);
    setMatchEditorTarget(null);
  }, [isSavingMatch]);

  const saveManualMatch = useCallback(async (
    productId: string,
    items?: Array<{ id: string; quantity: number }>,
    options?: { componentIndex?: number; currentBundleItems?: any[]; isAddingComponent?: boolean }
  ) => {
    if (isSavingMatch || !matchEditorTarget?.orderId || !matchEditorTarget.itemId) return;

    setIsSavingMatch(true);
    try {
      const isAddingComponent = Boolean(options?.isAddingComponent || matchEditorTarget.isAddingBundleItem);
      const componentIndex = options?.componentIndex ?? matchEditorTarget.componentIndex;
      const currentBundleItems = options?.currentBundleItems ?? matchEditorTarget.currentBundleItems;
      const response = await fetch(`/api/orders/${matchEditorTarget.orderId}/items/${matchEditorTarget.itemId}/match`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          items,
          componentIndex,
          currentBundleItems,
          isAddingComponent,
          shopId: matchEditorTarget.shopId,
          autoMatchedProduct: matchEditorTarget.currentMatchedProduct,
          orderOnlyReplacement: matchEditorTarget.orderOnlyReplacement,
        }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "更新商品匹配失败");
      }

      if (matchEditorTarget.orderOnlyReplacement) {
        setIsMatchPickerOpen(false);
        setMatchEditorTarget(null);
        triggerParentRefresh();
        showToast(data.outboundUpdated ? "本单换货成功，已更正出库并重新计算成本" : "已保存本单换货", "success");
        return;
      }

      const targetOrder = matchEditorTarget.order;
      const currentItemId = matchEditorTarget.itemId;
      const willAutoOutbound = Boolean(matchEditorTarget.autoOutbound);

      if (isAddingComponent || componentIndex !== undefined) {
        setIsMatchPickerOpen(false);
        setMatchEditorTarget(null);
        if (targetOrder?.id) {
          setProfitUpdatingOrderIds((prev) => Array.from(new Set([...prev, targetOrder.id])));
          setTargetRefreshOrder({ id: targetOrder.id, timestamp: Date.now() });
        }
        triggerParentRefresh();
        showToast(isAddingComponent ? "配件添加成功！已自动重新计算出库与成本" : "配件更换成功！已自动重新计算出库与成本", "success");
        return;
      }

      // 检查当前订单是否还有其他未匹配且未显式忽略的商品
      const otherUnmatchedItems = (targetOrder?.items || []).filter((it) => {
        if (it.id === currentItemId) return false;
        const rawPayload = it.rawPayload && typeof it.rawPayload === "object" && !Array.isArray(it.rawPayload)
          ? it.rawPayload as Record<string, unknown>
          : {};
        const isIgnored = rawPayload.ignoreOutbound === true
          || rawPayload.isManualIgnored === true
          || (it.matchedProduct as any)?.ignoreOutbound === true;
        if (isIgnored) return false;
        return !it.matchedProduct;
      });

      // 如果还有其他商品未配对，提示并自动打开下一个商品的配对弹窗
      if (otherUnmatchedItems.length > 0) {
        showToast("当前商品已配对，请继续配对下一件商品", "info");
        const nextOrder: AutoPickOrder = {
          ...targetOrder!,
          items: (targetOrder?.items || []).map((it) =>
            it.id === currentItemId ? { ...it, matchedProduct: data.matchedProduct || { id: productId, name: "" } } : it
          ),
        };
        openMatchEditor(nextOrder, otherUnmatchedItems[0], { autoOutbound: willAutoOutbound });
        triggerParentRefresh();
        return;
      }

      // 所有商品都已匹配就绪，关闭匹配弹窗
      setIsMatchPickerOpen(false);
      setMatchEditorTarget(null);

      // 仅在出库拦截联动（willAutoOutbound=true）且订单尚未出库时，才自动触发进入下一个环节：出库与采购草稿检查
      const shouldAutoOutbound = willAutoOutbound && targetOrder && !targetOrder.hasOutbound && targetOrder.status !== "已删除" && targetOrder.status !== "已取消";
      if (shouldAutoOutbound) {
        try {
          const outboundRes = await fetch(`/api/orders/${matchEditorTarget.orderId}/outbound`, {
            method: "POST",
          });
          const outboundData = await outboundRes.json().catch(() => ({}));

          if (outboundRes.ok) {
            showToast("商品匹配已更新，并已成功完成出库！", "success");
          } else if (outboundRes.status === 409 && outboundData.reason === "insufficient-stock" && Array.isArray(outboundData.insufficientItems)) {
            const uncoveredItems = outboundData.insufficientItems.filter((item: any) => (
              Number(item.uncoveredMissingQuantity ?? item.missingQuantity) > 0
            ));
            if (uncoveredItems.length === 0) {
              const newPurchaseDraft = createOrderShortagePurchaseDraft(
                outboundData.insufficientItems as OrderShortageItem[],
                matchEditorTarget.orderId,
                localShops,
                "missing",
              );
              const pendingPurchaseOrderId = outboundData.insufficientItems
                .flatMap((item: { pendingPurchaseOrderIds?: string[] }) => item.pendingPurchaseOrderIds || [])
                .find(Boolean);
              if (pendingPurchaseOrderId) {
                const purchaseResponse = await fetch(`/api/purchases?orderId=${encodeURIComponent(pendingPurchaseOrderId)}&pageSize=1`);
                const purchasePayload = await purchaseResponse.json().catch(() => ({}));
                const pendingPurchase = Array.isArray(purchasePayload?.items) ? purchasePayload.items[0] : null;
                if (purchaseResponse.ok && pendingPurchase) {
                  setPurchaseDraft({
                    ...pendingPurchase,
                    sourceOrderId: matchEditorTarget.orderId,
                    isExistingPurchase: true,
                    newPurchaseDraft,
                  });
                  showToast("商品匹配已更新，并已打开覆盖缺口的待入库采购单", "warning");
                  triggerParentRefresh();
                  return;
                }
              }
              showToast("商品匹配已更新；已有待入库采购覆盖缺口，但采购单读取失败", "warning");
              triggerParentRefresh();
              return;
            }
            const draft = createOrderShortagePurchaseDraft(
              uncoveredItems as OrderShortageItem[],
              matchEditorTarget.orderId,
              localShops,
            );
            setPurchaseDraft(draft);
          } else {
            const errMsg = outboundData.error || "";
            showToast(errMsg ? `商品匹配已更新，出库提示：${errMsg}` : "商品匹配已更新", "success");
          }
        } catch (e) {
          showToast("商品匹配已更新", "success");
        }
      } else {
        showToast("商品匹配已更新", "success");
      }

      triggerParentRefresh();
    } catch (error) {
      console.error("Failed to save manual product match:", error);
      showToast(error instanceof Error ? error.message : "更新商品匹配失败", "error");
    } finally {
      setIsSavingMatch(false);
    }
  }, [isSavingMatch, matchEditorTarget, openMatchEditor, localShops, showToast, triggerParentRefresh]);

  const handleRemoveBundleComponent = useCallback(async (
    order: AutoPickOrder,
    item: AutoPickOrderItem,
    componentIndex: number,
    componentName?: string,
    currentBundleItems?: any[],
  ) => {
    if (!order?.id || !item?.id) return;
    try {
      const response = await fetch(`/api/orders/${order.id}/items/${item.id}/match`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          removeComponentIndex: componentIndex,
          autoMatchedProduct: item.matchedProduct,
          currentBundleItems: Array.isArray(item.matchedProduct?.bundleItems)
            ? item.matchedProduct.bundleItems
            : currentBundleItems,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data?.error || "移除配件失败");
      }
      setProfitUpdatingOrderIds((prev) => Array.from(new Set([...prev, order.id])));
      setTargetRefreshOrder({ id: order.id, timestamp: Date.now() });
      triggerParentRefresh();
      showToast(`已移除配件${componentName ? `【${componentName}】` : ""}，已自动重新核算出库与成本`, "success");
    } catch (err: any) {
      showToast(err.message || "移除配件失败", "error");
    }
  }, [showToast, triggerParentRefresh]);

  // 刷单同步确认
  const syncBrushOrders = async (targetIds?: string[], commission?: number) => {
    const scopedIds = Array.isArray(targetIds) ? targetIds.filter(Boolean) : [];
    if (scopedIds.length === 0) {
      showToast("请先选择要同步刷单的订单", "error");
      return;
    }

    const sourceOrders = brushSyncPool.filter((item) => scopedIds.includes(item.id));
    const targetOrders = sourceOrders
      .map((item) => ({
        id: item.id,
        matchedShopName: item.matchedShopName || null,
      }))
      .filter((item) => item.id);
    if (targetOrders.length === 0) {
      showToast("当前筛选范围没有可同步刷单的已完成配送单", "error");
      return;
    }

    setIsBulkBrushSyncing(true);
    try {
      const response = await fetch("/api/orders/sync-brush", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orders: targetOrders, commission: commission ?? 0 }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data?.error || "批量同步刷单失败");
      }

      const syncedCount = Number(data?.synced || 0);
      const updatedCount = Number(data?.updated || 0);
      const skippedCount = Number(data?.skipped || 0);
      const skippedOrders = Array.isArray(data?.skippedOrders) ? data.skippedOrders : [];
      const skippedReasonCounts = new Map<string, number>();
      for (const item of skippedOrders) {
        const reason = item && typeof item === "object"
          ? getBrushSyncSkippedReasonText((item as { reason?: unknown }).reason)
          : "";
        if (!reason) continue;
        skippedReasonCounts.set(reason, (skippedReasonCounts.get(reason) || 0) + 1);
      }
      const skippedReasonSummary = Array.from(skippedReasonCounts.entries())
        .slice(0, 2)
        .map(([reason, count]) => `${reason} ${count} 单`)
        .join("，");

      showToast(
        skippedCount > 0
          ? `已同步 ${syncedCount} 单，已更新 ${updatedCount} 单，不符合条件 ${skippedCount} 单${skippedReasonSummary ? `（${skippedReasonSummary}）` : ""}`
          : `已同步 ${syncedCount} 单，已更新 ${updatedCount} 单`,
        "success"
      );
      setSelectedBrushOrderIds([]);
      setIsBrushSyncPickerOpen(false);
      triggerParentRefresh();
    } catch (error) {
      console.error("Failed to sync brush orders:", error);
      showToast(error instanceof Error ? error.message : "批量同步刷单失败", "error");
    } finally {
      setIsBulkBrushSyncing(false);
    }
  };

  const handleOpenBrushSync = (pool: AutoPickOrder[]) => {
    setBrushSyncPool(pool);
    setSelectedBrushOrderIds([]);
    setIsBrushSyncPickerOpen(true);
  };

  const toggleBrushSyncSelection = useCallback((orderId: string) => {
    setSelectedBrushOrderIds((current) => (
      current.includes(orderId)
        ? current.filter((id) => id !== orderId)
        : [...current, orderId]
    ));
  }, []);

  const openItemPurchase = useCallback<OpenOrderItemPurchase>((order, target) => {
    const shopName = target.shopName || localShops.find((shop) => shop.id === order.matchedShopId)?.name;
    setPurchaseDraft(createOrderItemPurchaseDraft({ ...target, shopName }, localShops));
  }, [localShops]);

  const savePurchaseDraft = useCallback(async (data: PurchaseDraftPayload) => {
    const isExistingPurchase = data.isExistingPurchase === true;
    const sourceOrderId = String(data.sourceOrderId || "").trim();
    const receiveShortagePurchase = isExistingPurchase || Boolean(sourceOrderId);
    const existingNote = String(data.note || "").trim();
    const taggedNote = !receiveShortagePurchase || isExistingPurchase || existingNote.includes(ORDER_SHORTAGE_PURCHASE_NOTE_KEYWORD)
      ? existingNote
      : [ORDER_SHORTAGE_PURCHASE_NOTE_KEYWORD, existingNote].filter(Boolean).join(" | ");
    const response = await fetch(isExistingPurchase ? `/api/purchases/${encodeURIComponent(data.id)}` : "/api/purchases", {
      method: isExistingPurchase ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...data,
        status: receiveShortagePurchase || data.status === "Received" ? "Received" : "Confirmed",
        note: taggedNote,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload?.error || (isExistingPurchase ? "采购单入库失败" : "创建采购单失败"));
    }

    if (sourceOrderId) {
      markProfitUpdating(sourceOrderId);
      try {
        const outboundResponse = await fetch(`/api/orders/${sourceOrderId}/outbound`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            matchedShopName: data.shopName || "",
          }),
        });
        const outboundPayload = await outboundResponse.json().catch(() => ({}));

        if (!outboundResponse.ok) {
          clearProfitUpdating(sourceOrderId);
          const outboundMessage = getOrderActionErrorMessage(
            outboundPayload?.error || outboundPayload?.message || "自动出库失败"
          );
          showToast(`${isExistingPurchase ? "采购单已入库" : "采购单已创建并入库"}，请手动重试出库：${outboundMessage}`, "warning");
          setPurchaseDraft(null);
          triggerParentRefresh();
          return;
        }

        showToast(`${isExistingPurchase ? "现有采购单已入库" : "采购单已创建入库"}，并已自动出库`, "success");
        setPurchaseDraft(null);
        triggerSingleOrderRefresh(sourceOrderId);
        return;
      } catch {
        clearProfitUpdating(sourceOrderId);
        setPurchaseDraft(null);
        triggerParentRefresh();
        return;
      }
    }

    showToast(receiveShortagePurchase ? "现有采购单已确认入库" : data.status === "Received" ? "采购完成，已入库" : "采购单已创建", "success");
    setPurchaseDraft(null);
    triggerParentRefresh();
  }, [clearProfitUpdating, markProfitUpdating, showToast, triggerParentRefresh, triggerSingleOrderRefresh]);

  return (
    <div className="relative px-2 sm:px-1">
      {pageError && (
        <div className="fixed top-4 left-4 right-4 z-999999 rounded-2xl border border-rose-500 bg-rose-50 p-4 text-xs text-rose-700 shadow-[0_20px_50px_rgba(0,0,0,0.15)] dark:bg-rose-950/90 dark:text-rose-200 flex items-start gap-3">
          <span className="text-base shrink-0">🚨</span>
          <div className="min-w-0 flex-1">
            <h4>页面运行出错</h4>
            <p className="mt-1 font-mono break-all leading-relaxed">{pageError}</p>
            <button onClick={() => setPageError(null)} className="mt-2 text-[10px] text-rose-900 underline hover:no-underline dark:text-rose-100">关闭提示</button>
          </div>
        </div>
      )}

      <div className="space-y-5">
        <section className="space-y-5">
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex w-full items-center justify-between gap-2.5 min-w-0 sm:gap-4 lg:w-auto lg:justify-start">
                <div className="min-w-0 flex-1 sm:flex-none sm:min-w-[204px]">
                  <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
                    订单管理
                  </h1>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground sm:text-[13px]">
                    {activeTab === "today"
                      ? "聚焦今日处理中订单与实时履约"
                      : activeTab === "appointments"
                        ? "集中处理尚未完成的预约订单"
                        : "按时间与状态回看全量订单"}
                  </p>
                </div>

                {/* 紧凑型一级视图胶囊切换 */}
                <div className="relative inline-flex shrink-0 rounded-full border border-black/8 bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/[0.04]">
                  <div
                    className={cn(
                      "pointer-events-none absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-full bg-foreground shadow-xs transition-transform duration-200 ease-out dark:bg-white",
                      activeTab === "all" ? "translate-x-full" : "translate-x-0"
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setActiveTab("today")}
                    className={cn(
                      "relative z-10 min-w-[70px] cursor-pointer select-none whitespace-nowrap rounded-full px-2.5 py-1.5 text-center text-[11.5px] font-bold transition-colors sm:min-w-[84px] sm:px-3.5 sm:text-xs",
                      activeTab === "today"
                        ? "text-background dark:text-black"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    今日推单
                  </button>
                  {SHOW_APPOINTMENT_TAB ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab("appointments")}
                      className={cn(
                        "relative z-10 min-w-[70px] cursor-pointer select-none whitespace-nowrap rounded-full px-2.5 py-1.5 text-center text-[11.5px] font-bold transition-colors sm:min-w-[84px] sm:px-3.5 sm:text-xs",
                        activeTab === "appointments"
                          ? "text-background dark:text-black"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      预约单
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setActiveTab("all")}
                    className={cn(
                      "relative z-10 min-w-[70px] cursor-pointer select-none whitespace-nowrap rounded-full px-2.5 py-1.5 text-center text-[11.5px] font-bold transition-colors sm:min-w-[84px] sm:px-3.5 sm:text-xs",
                      activeTab === "all"
                        ? "text-background dark:text-black"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    全部订单
                  </button>
                </div>
              </div>

              <div className="flex min-w-0 items-center gap-2 sm:flex-wrap lg:justify-end">
                <div role="group" aria-label="订单工具" className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none sm:gap-2">
                  <button
                    type="button"
                    onClick={openBrushSyncPicker}
                    disabled={isBulkBrushSyncing || isSubComponentLoading}
                    className={orderToolbarButtonClassName}
                    title="同步刷单"
                    aria-label="同步刷单"
                  >
                    {isBulkBrushSyncing ? <Loader2 size={14} className="shrink-0 animate-spin" /> : <Paintbrush size={14} className="shrink-0 text-rose-500 dark:text-rose-400" />}
                    <span className="hidden sm:inline">同步刷单</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsDistributionModalOpen(true)}
                    className={orderToolbarButtonClassName}
                    title="订单分布"
                    aria-label="订单分布"
                  >
                    <MapPin size={14} className="shrink-0 text-sky-600 dark:text-sky-400" />
                    <span className="hidden sm:inline">订单分布</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsIntegrationOpen(true)}
                    className={orderToolbarButtonClassName}
                    title="对接配置"
                    aria-label="对接配置"
                  >
                    <Settings2 size={14} className="shrink-0 text-muted-foreground" />
                    <span className="hidden sm:inline">对接配置</span>
                    {hasUnresolvedShops && (
                      <span className="absolute right-1 top-1 size-1.5 rounded-full bg-rose-500" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsCreateOfflineOpen(true)}
                    className={orderToolbarButtonClassName}
                    title="录入线下"
                    aria-label="录入线下"
                  >
                    <Plus size={14} className="shrink-0 text-muted-foreground" />
                    <span className="hidden sm:inline">录入线下</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNotificationModalOpen(true)}
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-black/10 bg-white px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10"
                  title="订单提醒"
                  aria-label="订单提醒"
                >
                  <Bell size={14} className={isNotificationEnabled ? "shrink-0 text-emerald-500" : "shrink-0 text-muted-foreground"} />
                  <span>订单提醒</span>
                  {isNotificationEnabled ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={syncOrders}
                  disabled={isBulkSyncing || isSubComponentLoading}
                  className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-foreground px-3.5 text-xs font-semibold text-background transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
                  title="一键同步"
                  aria-label="一键同步"
                >
                  {isBulkSyncing ? <Loader2 size={14} className="shrink-0 animate-spin" /> : <RefreshCw size={14} className="shrink-0" />}
                  <span>一键同步</span>
                </button>
              </div>
            </div>

            <div className="grid items-stretch gap-3 md:grid-cols-2 lg:grid-cols-4">
              {/* 总订单 / 商家实收 旗舰合并卡片 */}
              <div className="relative min-w-0 rounded-[28px] border border-black/8 bg-white/80 px-4 py-4 shadow-xs dark:border-white/10 dark:bg-white/[0.035] sm:px-5 sm:py-4.5 md:col-span-2 lg:col-span-2">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden rounded-[28px] opacity-70 dark:opacity-100"
                  style={{
                    background:
                      "radial-gradient(360px 150px at 0% 0%, rgba(14,165,233,0.07), transparent 72%), radial-gradient(340px 150px at 100% 0%, rgba(16,185,129,0.07), transparent 72%)",
                  }}
                />
                <div className="relative z-10 flex flex-col gap-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="shrink-0">
                      <div className="whitespace-nowrap text-[11px] font-bold text-muted-foreground">总订单</div>
                      <div className="mt-1.5 flex items-baseline gap-1 font-mono tabular-nums">
                        <span className="text-[28px] font-black leading-none tracking-[-0.03em] text-foreground sm:text-[34px]">
                          {activeOverview.totalCount.toLocaleString("zh-CN")}
                        </span>
                        <span className="font-sans text-xs font-bold text-muted-foreground">单</span>
                      </div>
                    </div>
                    <div
                      ref={incomeContainerRef}
                      onClick={() => setIsIncomeDetailsOpen((prev) => !prev)}
                      className="group/income relative min-w-0 cursor-pointer select-none text-right"
                    >
                      <div className="flex items-center justify-end gap-1.5 text-[11px] font-bold text-muted-foreground">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                        <span className="leading-none">商家实收</span>
                      </div>
                      <div className="mt-1.5 font-mono text-[26px] font-black leading-none tracking-[-0.03em] tabular-nums text-emerald-600 decoration-dotted underline-offset-4 group-hover/income:underline dark:text-emerald-400 sm:text-[34px]">
                        {toCurrency(activeSummary.receivedAmount - (activeTab === "today" ? promotionAmount : 0))}
                      </div>

                      {/* 桌面端：实底收入明细气泡浮窗（零 backdrop-blur 卡顿） */}
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={cn(
                          "absolute right-0 top-full z-50 mt-2 hidden w-92 transition-opacity duration-150 sm:block",
                          isIncomeDetailsOpen
                            ? "pointer-events-auto opacity-100"
                            : "pointer-events-none opacity-0 group-hover/income:pointer-events-auto group-hover/income:opacity-100"
                        )}
                      >
                        <div className="flex flex-col gap-2.5 rounded-[24px] border border-black/10 bg-white p-3.5 text-left shadow-2xl dark:border-white/12 dark:bg-[#111622]">
                          {/* 标题栏 */}
                          <div className="flex items-center justify-between border-b border-black/[0.06] pb-2 text-xs text-muted-foreground dark:border-white/[0.07]">
                            <span className="flex items-center gap-1.5 font-bold text-foreground dark:text-white">
                              <Store size={14} className="shrink-0 text-emerald-500" />
                              <span>各店铺实收明细</span>
                            </span>
                            <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                              共 {shopReceivedEntries.length} 店
                            </span>
                          </div>

                          {/* 分店铺列表区域 */}
                          <div className="flex max-h-57.5 flex-col gap-1.5 overflow-y-auto pr-0.5">
                            {shopReceivedEntries.length > 0 ? (
                              shopReceivedEntries.map((shop, idx) => {
                                const displayShopName = shop.name === "未匹配店铺" ? shop.name : simplifyShopName(shop.name) || shop.name;
                                const shopReceived = shop.receivedAmount ?? shop.amount ?? 0;
                                const totalShopOrders = (shop.realOrderCount || 0) + (shop.brushOrderCount || 0) || shop.count;
                                const hasBrush = (shop.brushOrderCount || 0) > 0 || (shop.brushReceivedAmount || 0) > 0;

                                return (
                                  <div
                                    key={shop.key || idx}
                                    className="flex items-center justify-between gap-3 rounded-2xl border border-black/[0.05] bg-black/[0.02] px-3 py-2 text-xs dark:border-white/[0.06] dark:bg-white/[0.03]"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5">
                                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                                        <span className="truncate text-[13px] font-bold text-foreground dark:text-white" title={shop.name}>
                                          {displayShopName}
                                        </span>
                                      </div>
                                      <div className="mt-0.5 flex items-center gap-1.5 pl-3 font-mono text-[11px] tabular-nums text-muted-foreground">
                                        <span>{totalShopOrders}单</span>
                                        {hasBrush ? (
                                          <>
                                            <span className="opacity-40">·</span>
                                            <span className="font-semibold text-sky-600 dark:text-sky-400">真{shop.realOrderCount || 0}</span>
                                            <span className="opacity-40">·</span>
                                            <span className="font-semibold text-rose-500 dark:text-rose-400">刷{shop.brushOrderCount || 0}</span>
                                          </>
                                        ) : null}
                                      </div>
                                    </div>

                                    <div className="shrink-0 text-right font-mono tabular-nums">
                                      <div className="text-[13px] font-bold text-foreground dark:text-white">
                                        {toCurrency(shopReceived)}
                                      </div>
                                      {hasBrush ? (
                                        <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[10.5px]">
                                          {(shop.brushReceivedAmount || 0) > 0 && (
                                            <span className="font-semibold text-rose-500 dark:text-rose-400">
                                              刷收 {toCurrency(shop.brushReceivedAmount || 0)}
                                            </span>
                                          )}
                                          {(shop.brushPaidAmount || 0) > 0 && (
                                            <span className="text-muted-foreground">
                                              实付 {toCurrency(shop.brushPaidAmount || 0)}
                                            </span>
                                          )}
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <div className="py-4 text-center text-xs text-muted-foreground/60">
                                暂无分店铺实收数据
                              </div>
                            )}
                          </div>

                          {/* 底部汇总 */}
                          <div className="flex flex-col gap-2 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.07]">
                            <div className="flex items-baseline justify-between px-0.5">
                              <span className="text-xs font-bold text-foreground dark:text-white">实收总计</span>
                              <span className="font-mono text-base font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                                {toCurrency(activeSummary.receivedAmount - (activeTab === "today" ? promotionAmount : 0))}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-0.5">
                              {/* 真单实收卡片 */}
                              <div className="flex flex-col justify-between rounded-xl border border-sky-500/15 bg-sky-500/[0.07] px-3 py-2 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-semibold">真单实收</span>
                                  <span className="font-mono font-bold tabular-nums">{toCurrency(activeSummary.realReceivedAmount || 0)}</span>
                                </div>
                                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                                  {activeOverview.trueOrderCount} 笔真单
                                </div>
                              </div>

                              {/* 刷单实收与实付卡片 */}
                              <div className="flex flex-col justify-between rounded-xl border border-rose-500/15 bg-rose-500/[0.07] px-3 py-2 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-semibold">刷单实收</span>
                                  <span className="font-mono font-bold tabular-nums">{toCurrency(activeSummary.brushReceivedAmount || 0)}</span>
                                </div>
                                <div className="mt-0.5 flex items-center justify-between text-[11px] font-medium text-rose-600/80 dark:text-rose-300/80">
                                  <span>实付支出</span>
                                  <span className="font-mono tabular-nums">{toCurrency(activeSummary.brushPaidAmount || 0)}</span>
                                </div>
                              </div>
                            </div>

                            {activeTab === "today" && promotionAmount > 0 && (
                              <div className="flex items-center justify-between rounded-xl border border-amber-500/15 bg-amber-500/[0.08] px-3 py-1.5 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                                <span className="font-semibold">已扣推广费</span>
                                <span className="font-mono font-bold tabular-nums">-{toCurrency(promotionAmount)}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 移动端：极净实底居中弹窗 */}
                      {typeof document !== "undefined" && isIncomeDetailsOpen && createPortal(
                        <div
                          className="fixed inset-0 z-100 flex items-center justify-center bg-black/55 p-4 sm:hidden animate-modal-overlay"
                          onClick={(e) => {
                            e.stopPropagation();
                            setIsIncomeDetailsOpen(false);
                          }}
                        >
                          <div
                            ref={incomeModalRef}
                            role="dialog"
                            aria-modal="true"
                            aria-label="各店铺实收明细"
                            onClick={(e) => e.stopPropagation()}
                            className="relative flex max-h-[85dvh] w-full max-w-88 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white text-left shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content"
                          >
                            {/* 弹窗顶部栏 */}
                            <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07]">
                              <div className="flex items-center gap-2 font-bold text-foreground dark:text-white">
                                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                                  <Store size={15} />
                                </div>
                                <span className="text-sm font-black">各店铺实收明细</span>
                                <span className="rounded-full bg-black/[0.05] px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.08]">
                                  {shopReceivedEntries.length} 店
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsIncomeDetailsOpen(false);
                                }}
                                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
                                aria-label="关闭"
                              >
                                <X size={15} />
                              </button>
                            </div>

                            {/* 弹窗主体：分店铺列表 */}
                            <div className="flex max-h-[42vh] flex-1 flex-col gap-1.5 overflow-y-auto p-3.5">
                              {shopReceivedEntries.length > 0 ? (
                                shopReceivedEntries.map((shop, idx) => {
                                  const displayShopName = shop.name === "未匹配店铺" ? shop.name : simplifyShopName(shop.name) || shop.name;
                                  const shopReceived = shop.receivedAmount ?? shop.amount ?? 0;
                                  const totalShopOrders = (shop.realOrderCount || 0) + (shop.brushOrderCount || 0) || shop.count;
                                  const hasBrush = (shop.brushOrderCount || 0) > 0 || (shop.brushReceivedAmount || 0) > 0;

                                  return (
                                    <div
                                      key={shop.key || idx}
                                      className="flex items-center justify-between gap-3 rounded-2xl border border-black/[0.05] bg-black/[0.02] px-3 py-2 text-xs dark:border-white/[0.06] dark:bg-white/[0.03]"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5">
                                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                                          <span className="truncate text-[13px] font-bold text-foreground dark:text-white" title={shop.name}>
                                            {displayShopName}
                                          </span>
                                        </div>
                                        <div className="mt-0.5 flex items-center gap-1.5 pl-3 font-mono text-[11px] tabular-nums text-muted-foreground">
                                          <span>{totalShopOrders}单</span>
                                          {hasBrush ? (
                                            <>
                                              <span className="opacity-40">·</span>
                                              <span className="font-semibold text-sky-600 dark:text-sky-400">真{shop.realOrderCount || 0}</span>
                                              <span className="opacity-40">·</span>
                                              <span className="font-semibold text-rose-500 dark:text-rose-400">刷{shop.brushOrderCount || 0}</span>
                                            </>
                                          ) : null}
                                        </div>
                                      </div>

                                      <div className="shrink-0 text-right font-mono tabular-nums">
                                        <div className="text-[13px] font-bold text-foreground dark:text-white">
                                          {toCurrency(shopReceived)}
                                        </div>
                                        {hasBrush ? (
                                          <div className="mt-0.5 flex items-center justify-end gap-1.5 text-[10.5px]">
                                            {(shop.brushReceivedAmount || 0) > 0 && (
                                              <span className="font-semibold text-rose-500 dark:text-rose-400">
                                                刷收 {toCurrency(shop.brushReceivedAmount || 0)}
                                              </span>
                                            )}
                                            {(shop.brushPaidAmount || 0) > 0 && (
                                              <span className="text-muted-foreground">
                                                实付 {toCurrency(shop.brushPaidAmount || 0)}
                                              </span>
                                            )}
                                          </div>
                                        ) : null}
                                      </div>
                                    </div>
                                  );
                                })
                              ) : (
                                <div className="py-6 text-center text-xs text-muted-foreground/60">
                                  暂无分店铺实收数据
                                </div>
                              )}
                            </div>

                            {/* 弹窗底部汇总 */}
                            <div className="flex flex-col gap-2.5 border-t border-black/[0.06] bg-black/[0.015] p-3.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
                              <div className="flex items-baseline justify-between px-0.5">
                                <span className="text-xs font-bold text-foreground dark:text-white">实收总计</span>
                                <span className="font-mono text-base font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                                  {toCurrency(activeSummary.receivedAmount - (activeTab === "today" ? promotionAmount : 0))}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-2 pt-0.5">
                                <div className="flex flex-col justify-between rounded-xl border border-sky-500/15 bg-sky-500/[0.07] px-3 py-2 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold">真单实收</span>
                                    <span className="font-mono font-bold tabular-nums">{toCurrency(activeSummary.realReceivedAmount || 0)}</span>
                                  </div>
                                  <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                                    {activeOverview.trueOrderCount} 笔真单
                                  </div>
                                </div>

                                <div className="flex flex-col justify-between rounded-xl border border-rose-500/15 bg-rose-500/[0.07] px-3 py-2 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-semibold">刷单实收</span>
                                    <span className="font-mono font-bold tabular-nums">{toCurrency(activeSummary.brushReceivedAmount || 0)}</span>
                                  </div>
                                  <div className="mt-0.5 flex items-center justify-between text-[11px] font-medium text-rose-600/80 dark:text-rose-300/80">
                                    <span>实付支出</span>
                                    <span className="font-mono tabular-nums">{toCurrency(activeSummary.brushPaidAmount || 0)}</span>
                                  </div>
                                </div>
                              </div>

                              {activeTab === "today" && promotionAmount > 0 && (
                                <div className="flex items-center justify-between rounded-xl border border-amber-500/15 bg-amber-500/[0.08] px-3 py-1.5 text-xs text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                                  <span className="font-semibold">已扣推广费</span>
                                  <span className="font-mono font-bold tabular-nums">-{toCurrency(promotionAmount)}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>,
                        document.body
                      )}
                    </div>
                  </div>

                  {/* 通透渐变三栏拆解面板（告别框套框） */}
                  <div className="flex flex-col gap-2.5 rounded-2xl border border-black/6 bg-gradient-to-b from-black/[0.015] to-black/[0.03] p-3 dark:border-white/8 dark:from-white/[0.028] dark:to-white/[0.01] sm:grid sm:grid-cols-3 sm:gap-0 sm:p-3.5">
                    {/* 第一列：真单 */}
                    <div className={cn(
                      "flex min-w-0 flex-col gap-1.5 sm:pr-3.5",
                      activeOverview.trueOrderCount === 0 && (activeOverview.brushCount > 0 || activeOverview.cancelledCount > 0) && "hidden sm:flex"
                    )}>
                      <div className="flex items-baseline justify-between border-b border-black/[0.05] pb-1.5 dark:border-white/[0.06]">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-600 dark:text-sky-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                          <span>真单</span>
                        </span>
                        <span className="font-mono text-xs font-black tabular-nums text-foreground">
                          {activeOverview.trueOrderCount}单
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 sm:flex-col sm:items-stretch sm:gap-1">
                        {activeOverview.platformBreakdown?.truePlatformCounts && Object.keys(activeOverview.platformBreakdown.truePlatformCounts).length > 0 ? (
                          Object.entries(activeOverview.platformBreakdown.truePlatformCounts)
                            .sort((a, b) => b[1] - a[1])
                            .map(([platform, count]) => {
                              const meta = getPlatformBadgeMeta(platform);
                              return (
                                <div key={platform} className="inline-flex items-center justify-between gap-1.5 rounded-lg bg-black/[0.03] px-2 py-0.5 text-[11px] text-foreground/90 dark:bg-white/[0.04] sm:flex sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:dark:bg-transparent">
                                  <span className="flex min-w-0 items-center gap-1">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                    <span className="truncate font-medium">{platform}</span>
                                  </span>
                                  <span className="shrink-0 font-mono font-bold tabular-nums">{count}单</span>
                                </div>
                              );
                            })
                        ) : (
                          <span className="py-0.5 text-[11px] text-muted-foreground/45 sm:text-center">-</span>
                        )}
                      </div>
                    </div>

                    {/* 第二列：刷单 */}
                    <div className={cn(
                      "flex min-w-0 flex-col gap-1.5 border-t border-black/[0.05] pt-2 dark:border-white/[0.06] sm:border-l sm:border-t-0 sm:px-3.5 sm:pt-0",
                      activeOverview.brushCount === 0 && "hidden sm:flex"
                    )}>
                      <div className="flex items-baseline justify-between border-b border-black/[0.05] pb-1.5 dark:border-white/[0.06]">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                          <span>刷单</span>
                        </span>
                        <span className="font-mono text-xs font-black tabular-nums text-foreground">
                          {activeOverview.brushCount}单
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 sm:flex-col sm:items-stretch sm:gap-1">
                        {activeOverview.platformBreakdown?.brushPlatformCounts && Object.keys(activeOverview.platformBreakdown.brushPlatformCounts).length > 0 ? (
                          Object.entries(activeOverview.platformBreakdown.brushPlatformCounts)
                            .sort((a, b) => b[1] - a[1])
                            .map(([platform, count]) => {
                              const meta = getPlatformBadgeMeta(platform);
                              return (
                                <div key={platform} className="inline-flex items-center justify-between gap-1.5 rounded-lg bg-black/[0.03] px-2 py-0.5 text-[11px] text-foreground/90 dark:bg-white/[0.04] sm:flex sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:dark:bg-transparent">
                                  <span className="flex min-w-0 items-center gap-1">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                    <span className="truncate font-medium">{platform}</span>
                                  </span>
                                  <span className="shrink-0 font-mono font-bold tabular-nums">{count}单</span>
                                </div>
                              );
                            })
                        ) : (
                          <span className="py-0.5 text-[11px] text-muted-foreground/45 sm:text-center">-</span>
                        )}
                      </div>
                    </div>

                    {/* 第三列：取消 */}
                    <div className={cn(
                      "flex min-w-0 flex-col gap-1.5 border-t border-black/[0.05] pt-2 dark:border-white/[0.06] sm:border-l sm:border-t-0 sm:pl-3.5 sm:pt-0",
                      activeOverview.cancelledCount === 0 && "hidden sm:flex"
                    )}>
                      <div className="flex items-baseline justify-between border-b border-black/[0.05] pb-1.5 dark:border-white/[0.06]">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                          <span>取消</span>
                        </span>
                        <span className="font-mono text-xs font-black tabular-nums text-foreground">
                          {activeOverview.cancelledCount}单
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5 sm:flex-col sm:items-stretch sm:gap-1">
                        {activeOverview.platformBreakdown?.cancelledPlatformCounts && Object.keys(activeOverview.platformBreakdown.cancelledPlatformCounts).length > 0 ? (
                          Object.entries(activeOverview.platformBreakdown.cancelledPlatformCounts)
                            .sort((a, b) => b[1] - a[1])
                            .map(([platform, count]) => {
                              const meta = getPlatformBadgeMeta(platform);
                              return (
                                <div key={platform} className="inline-flex items-center justify-between gap-1.5 rounded-lg bg-black/[0.03] px-2 py-0.5 text-[11px] text-foreground/90 dark:bg-white/[0.04] sm:flex sm:rounded-none sm:bg-transparent sm:px-0 sm:py-0 sm:dark:bg-transparent">
                                  <span className="flex min-w-0 items-center gap-1">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                    <span className="truncate font-medium">{platform}</span>
                                  </span>
                                  <span className="shrink-0 font-mono font-bold tabular-nums">{count}单</span>
                                </div>
                              );
                            })
                        ) : (
                          <span className="py-0.5 text-[11px] text-muted-foreground/45 sm:text-center">-</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 平台纯利润分布卡片（去整卡换色，改极净微抬边框） */}
              <button
                type="button"
                onClick={() => setIsShopProfitOpen(true)}
                className="group flex h-full min-w-0 cursor-pointer flex-col justify-start gap-2 rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white/80 px-4 py-3.5 text-left shadow-xs transition-colors hover:border-black/18 focus:outline-none dark:border-white/10 dark:bg-white/[0.035] dark:hover:border-white/20 sm:gap-3 sm:px-5 sm:py-4.5"
              >
                <div className="flex w-full flex-col">
                  <div className="flex h-5 items-center justify-between gap-2">
                    <span className="text-[11px] font-bold leading-none text-muted-foreground">纯利润</span>
                    <span className="inline-flex h-5 items-center gap-1 rounded-full bg-emerald-500/10 px-2 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                      <Store size={10.5} />
                      <span>分店</span>
                    </span>
                  </div>
                  <div className={cn(
                    "mt-2 font-mono text-[26px] font-black leading-none tracking-[-0.03em] tabular-nums sm:text-[30px]",
                    activeSummary.pureProfit < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                  )}>
                    {toCurrency(activeSummary.pureProfit)}
                  </div>
                  <div className="mt-1.5 text-[11.5px] text-muted-foreground">
                    {activeTab === "today" ? "点击查看今日各店利润明细" : "点击查看当前筛选各店利润"}
                  </div>
                </div>
                {activeSummary.platformProfit && Object.entries(activeSummary.platformProfit).some(([, info]) => info.amount !== 0) ? (
                  <div className="flex w-full flex-col gap-0.5 sm:gap-1 border-t border-black/[0.06] pt-2 dark:border-white/[0.07] sm:pt-2.5">
                    {Object.entries(activeSummary.platformProfit)
                      .sort((a, b) => b[1].amount - a[1].amount)
                      .map(([platform, info]) => {
                      if (info.amount === 0) return null;
                      const meta = getPlatformBadgeMeta(platform);
                      return (
                        <div key={platform} className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 sm:py-1 text-[11px] sm:text-[11.5px] text-foreground/85 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                            <span className="truncate font-medium">{platform}</span>
                          </span>
                          <span className={cn(
                            "shrink-0 font-mono font-bold tabular-nums",
                            info.amount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"
                          )}>
                            {toCurrency(info.amount)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </button>

              {/* 最右侧：配送费和推广费垂直列 */}
              <div className={cn(
                "h-full lg:col-span-1",
                activeTab === "today" ? "grid grid-cols-2 gap-3 sm:flex sm:flex-col" : "flex flex-col gap-3"
              )}>
                {activeTab === "today" ? (
                  <>
                    <div className="flex flex-1 flex-col [&>div]:flex-1">
                      <MetricCard
                        label="总配送费"
                        value={toCurrency(activeSummary.totalDeliveryFee)}
                        hint="今日订单配送费汇总"
                      />
                    </div>
                    <div className="flex flex-1 flex-col [&>button]:flex-1">
                      <PromotionMetricCard
                        amount={promotionAmount}
                        date={promotionDate || todayDate}
                        localShops={localShops}
                        onRefresh={fetchPromotionExpense}
                        isToday={true}
                      />
                    </div>
                  </>
                ) : (
                  <div className="flex h-full min-w-0 flex-col gap-2 rounded-[24px] sm:rounded-[28px] border border-black/8 bg-white/80 px-4 py-3.5 shadow-xs dark:border-white/10 dark:bg-white/[0.035] sm:gap-3 sm:px-5 sm:py-4.5">
                    <div className="flex w-full flex-col">
                      <div className="flex h-5 items-center text-[11px] font-bold leading-none text-muted-foreground">总配送费</div>
                      <div className="mt-2 font-mono text-[26px] font-black leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[30px]">
                        {toCurrency(activeSummary.totalDeliveryFee)}
                      </div>
                      <div className="mt-1.5 text-[11.5px] text-muted-foreground">当前筛选各平台汇总</div>
                    </div>
                    <div className="flex w-full flex-col gap-0.5 sm:gap-1 border-t border-black/[0.06] pt-2 dark:border-white/[0.07] sm:pt-2.5">
                      {activeSummary.platformDelivery && Object.keys(activeSummary.platformDelivery).length > 0 ? (
                        Object.entries(activeSummary.platformDelivery)
                          .sort(([, a], [, b]) => b - a)
                          .map(([platform, fee]) => {
                            const meta = getPlatformBadgeMeta(platform);
                            return (
                              <div key={platform} className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 sm:py-1 text-[11px] sm:text-[11.5px] text-foreground/85 transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04]">
                                <span className="inline-flex min-w-0 items-center gap-1.5">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img src={meta.iconSrc} alt={meta.iconAlt} className="h-3.5 w-3.5 shrink-0 object-contain" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                                  <span className="truncate font-medium">{platform}</span>
                                </span>
                                <span className="shrink-0 font-mono font-bold tabular-nums text-sky-600 dark:text-sky-400">{toCurrency(fee)}</span>
                              </div>
                            );
                          })
                      ) : (
                        <div className="py-1.5 text-center text-[11px] text-muted-foreground/40">-</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <div className={activeTab === "today" ? "block" : "hidden"}>
          <TodayOrdersView
            refreshTrigger={refreshTrigger}
            targetRefreshOrder={targetRefreshOrder}
            onClearProfitUpdating={clearProfitUpdating}
            onOpenCostBackfill={setBackfillTarget}
            onOpenMatchEditor={openMatchEditor}
            onRemoveBundleComponent={handleRemoveBundleComponent}
            onOpenPurchaseDraft={setPurchaseDraft}
            onOpenItemPurchase={canPurchase ? openItemPurchase : undefined}
            profitUpdatingOrderIds={profitUpdatingOrderIds}
            onDataLoad={handleTodayDataLoad}
            localShops={localShops}
            shopFilterSignal={shopFilterSignal}
            onShopChange={setCurrentSelectedShop}
          />
        </div>
        {SHOW_APPOINTMENT_TAB && appointmentOrdersMounted && (
          <div className={activeTab === "appointments" ? "block" : "hidden"}>
            <AllOrdersView
              key="appointment-orders"
              mode="appointments"
              refreshTrigger={refreshTrigger}
              targetRefreshOrder={targetRefreshOrder}
              onClearProfitUpdating={clearProfitUpdating}
              onOpenCostBackfill={setBackfillTarget}
              onOpenMatchEditor={openMatchEditor}
              onRemoveBundleComponent={handleRemoveBundleComponent}
              onOpenPurchaseDraft={setPurchaseDraft}
              onOpenItemPurchase={canPurchase ? openItemPurchase : undefined}
              profitUpdatingOrderIds={profitUpdatingOrderIds}
              onDataLoad={handleAppointmentDataLoad}
              localShops={localShops}
              shopFilterSignal={shopFilterSignal}
              onShopChange={setCurrentSelectedShop}
            />
          </div>
        )}
        {allOrdersMounted && (
          <div className={activeTab === "all" ? "block" : "hidden"}>
            <AllOrdersView
              key="all-orders"
              refreshTrigger={refreshTrigger}
              targetRefreshOrder={targetRefreshOrder}
              onClearProfitUpdating={clearProfitUpdating}
              onOpenCostBackfill={setBackfillTarget}
              onOpenMatchEditor={openMatchEditor}
              onRemoveBundleComponent={handleRemoveBundleComponent}
              onOpenPurchaseDraft={setPurchaseDraft}
              onOpenItemPurchase={canPurchase ? openItemPurchase : undefined}
              profitUpdatingOrderIds={profitUpdatingOrderIds}
              onDataLoad={handleAllDataLoad}
              localShops={localShops}
              shopFilterSignal={shopFilterSignal}
              onShopChange={setCurrentSelectedShop}
            />
          </div>
        )}
      </div>

      {isShopProfitOpen
        ? createPortal(
            <div className="fixed inset-0 z-80 flex items-center justify-center bg-black/55 p-2 sm:p-4 animate-modal-overlay" onMouseDown={() => setIsShopProfitOpen(false)}>
              <div
                role="dialog"
                aria-modal="true"
                aria-label="店铺利润"
                className="flex max-h-[92dvh] w-full max-w-[1320px] flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white text-foreground shadow-2xl dark:border-white/12 dark:bg-[#111622] sm:max-h-[88dvh] animate-modal-content"
                onMouseDown={(event) => event.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                      <Store size={17} />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-base font-black tracking-tight sm:text-lg">店铺利润</h2>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {activeTab === "today" ? "今日订单纯利润按店铺汇总" : "当前筛选订单纯利润按店铺汇总"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsShopProfitOpen(false)}
                    className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
                    aria-label="关闭"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.07] sm:grid-cols-4 sm:gap-2.5 sm:px-6">
                  {[
                    {
                      label: "总纯利润",
                      value: toCurrency(activeSummary.pureProfit),
                      sub: (() => {
                        const realReceived = shopProfitEntries.reduce((sum, s) => sum + (s.realReceivedAmount || 0), 0) || activeSummary.receivedAmount;
                        return activeSummary.validOrderCount > 0
                          ? `均 ${toCurrency(activeSummary.pureProfit / activeSummary.validOrderCount)}${realReceived > 0 ? ` · ${((activeSummary.pureProfit / realReceived) * 100).toFixed(1)}%` : ""}`
                          : "";
                      })(),
                      tone: activeSummary.pureProfit < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400",
                      highlight: activeSummary.pureProfit < 0
                        ? "border-rose-500/20 bg-rose-500/[0.06]"
                        : "border-emerald-500/20 bg-emerald-500/[0.06]",
                    },
                    {
                      label: "店铺",
                      value: `${shopProfitEntries.length} 家`,
                      sub: activeSummary.receivedAmount > 0 ? `实收 ${toCurrency(activeSummary.receivedAmount)}` : "",
                      tone: "text-foreground",
                      highlight: "",
                    },
                    {
                      label: "订单（真单 + 刷单）",
                      value: `${activeSummary.validOrderCount} 单`,
                      isOrderCard: true,
                      brushTotal: shopProfitEntries.reduce((sum, s) => sum + (s.brushOrderCount || 0), 0),
                      sub: "",
                      tone: "text-emerald-600 dark:text-emerald-400",
                      highlight: "",
                    },
                    {
                      label: "配送费",
                      value: toCurrency(activeSummary.totalDeliveryFee),
                      sub: activeSummary.validOrderCount > 0
                        ? `单均 ${toCurrency(activeSummary.totalDeliveryFee / activeSummary.validOrderCount)}`
                        : "",
                      tone: "text-foreground",
                      highlight: "",
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={cn(
                        "rounded-2xl border px-3.5 py-2.5",
                        item.highlight || "border-black/[0.06] bg-black/[0.02] dark:border-white/[0.07] dark:bg-white/[0.03]"
                      )}
                    >
                      <div className="text-[10.5px] font-bold text-muted-foreground">{item.label}</div>
                      <div className={cn("mt-0.5 font-mono text-base font-black tabular-nums leading-tight sm:text-lg", item.tone)}>
                        {"isOrderCard" in item && item.isOrderCard ? (
                          <span className="inline-flex items-baseline gap-1.5">
                            <span className="text-emerald-600 dark:text-emerald-400">{activeSummary.validOrderCount}</span>
                            {item.brushTotal ? (
                              <>
                                <span className="text-xs font-bold text-muted-foreground">+</span>
                                <span className="text-rose-500 dark:text-rose-400">{item.brushTotal}</span>
                              </>
                            ) : null}
                            <span className="font-sans text-xs font-bold text-muted-foreground">单</span>
                          </span>
                        ) : item.value}
                      </div>
                      {item.sub ? (
                        <div className="mt-1 truncate font-mono text-[10.5px] tabular-nums text-muted-foreground">
                          {item.sub}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>

                <div className="overflow-y-auto px-3 py-3 sm:px-6 sm:py-4">
                  {shopProfitEntries.length > 0 ? (
                    <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white text-sm dark:border-white/[0.08] dark:bg-[#111622]">
                      <div className="overflow-x-auto">
                        <div className="hidden min-w-[1160px] grid-cols-[3rem_7.25rem_5.75rem_9.25rem_6.25rem_6.25rem_6.25rem_repeat(5,1fr)] border-b border-black/[0.06] bg-black/[0.025] px-4 py-2.5 text-[11px] font-bold text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.03] xl:grid">
                          <div className="text-center">#</div>
                          <div className="text-center">店铺</div>
                          <div className="text-center">订单</div>
                          <div className="text-center">纯利润</div>
                          <div className="text-center">货品</div>
                          <div className="text-center">配送</div>
                          <div className="text-center">佣金</div>
                          {SHOP_PROFIT_PLATFORMS.map((platform) => (
                            <div key={platform} className="flex items-center justify-center gap-1.5">
                              <Image
                                src={SHOP_PROFIT_PLATFORM_ICONS[platform]}
                                alt=""
                                width={16}
                                height={16}
                                className="h-3.5 w-3.5 shrink-0 rounded"
                              />
                              <span>{platform}</span>
                            </div>
                          ))}
                        </div>
                      {shopProfitEntries.map((shop, index) => {
                        const isUnmatchedShop = shop.name === "未匹配店铺";
                        const displayShopName = shop.name === "未匹配店铺" ? shop.name : simplifyShopName(shop.name) || shop.name;
                        const averageProfit = shop.count > 0 ? shop.amount / shop.count : 0;

                        return (
                          <div key={shop.key} className="border-b border-black/[0.05] px-4 py-2.5 transition-colors last:border-b-0 hover:bg-black/[0.02] dark:border-white/[0.06] dark:hover:bg-white/[0.025] xl:grid xl:min-w-[1160px] xl:grid-cols-[3rem_7.25rem_5.75rem_9.25rem_6.25rem_6.25rem_6.25rem_repeat(5,1fr)] xl:items-center xl:px-4 xl:py-2.5">
                            <div className="hidden text-center font-mono text-xs font-bold tabular-nums text-muted-foreground xl:block">
                              #{index + 1}
                            </div>

                            <div className="flex min-w-0 items-center gap-2 xl:justify-center xl:px-2">
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-black tabular-nums text-slate-600 dark:bg-white/10 dark:text-slate-300 xl:hidden">
                                {index + 1}
                              </span>
                              <div className="min-w-0 flex-1">
                                <div className="flex min-w-0 items-center gap-2 xl:justify-center">
                                  <div className="truncate text-base font-black leading-5 xl:text-center xl:text-sm" title={shop.name}>{displayShopName}</div>
                                  {isUnmatchedShop ? (
                                    <button
                                      type="button"
                                      onClick={handleFilterUnmatchedShopOrders}
                                      className="shrink-0 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-bold text-amber-600 transition hover:bg-amber-500/15 dark:text-amber-300"
                                    >
                                      查看
                                    </button>
                                  ) : null}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] text-muted-foreground xl:hidden">
                                  <span className="inline-flex items-baseline gap-0.5 font-bold">
                                    <span className="text-emerald-600 dark:text-emerald-400">{shop.count}</span>
                                    {(shop.brushOrderCount || 0) > 0 ? (
                                      <>
                                        <span className="text-muted-foreground/70">+</span>
                                        <span className="text-rose-500 dark:text-rose-400">{shop.brushOrderCount}</span>
                                      </>
                                    ) : null}
                                    <span className="ml-0.5 font-sans font-medium text-muted-foreground">单</span>
                                  </span>
                                  {(shop.realReceivedAmount || shop.receivedAmount || 0) > 0 ? (
                                    <span>· {((shop.amount / (shop.realReceivedAmount || shop.receivedAmount || 1)) * 100).toFixed(1)}%</span>
                                  ) : null}
                                </div>
                              </div>
                              <div className={cn("shrink-0 text-lg font-black tabular-nums leading-none xl:hidden", shop.amount < 0 ? "text-rose-500" : "text-emerald-500")}>
                                {toCurrency(shop.amount)}
                              </div>
                            </div>

                            <div className="hidden text-center font-mono xl:block">
                              <div className="inline-flex items-baseline justify-center gap-1 whitespace-nowrap font-bold tabular-nums">
                                <span className="text-emerald-600 dark:text-emerald-400">{shop.count}</span>
                                {(shop.brushOrderCount || 0) > 0 ? (
                                  <>
                                    <span className="text-[10px] font-semibold text-muted-foreground">+</span>
                                    <span className="text-rose-500 dark:text-rose-400">{shop.brushOrderCount}</span>
                                  </>
                                ) : null}
                              </div>
                            </div>
                            <div className="hidden text-center font-mono xl:block">
                              <div className={cn("whitespace-nowrap text-[15px] font-black tabular-nums", shop.amount < 0 ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400")}>
                                {toCurrency(shop.amount)}
                              </div>
                              <div className="mt-0.5 whitespace-nowrap text-[10px] font-medium tabular-nums text-muted-foreground">
                                均利 {toCurrency(averageProfit)}
                                {(shop.realReceivedAmount || shop.receivedAmount || 0) > 0 ? ` · ${((shop.amount / (shop.realReceivedAmount || shop.receivedAmount || 1)) * 100).toFixed(1)}%` : ""}
                              </div>
                            </div>
                            <div className="hidden text-center font-mono text-[13px] font-semibold tabular-nums text-foreground/85 xl:block">{toCurrency(shop.productCost)}</div>
                            <div className="hidden text-center font-mono xl:block">
                              <div className="text-[13px] font-semibold tabular-nums text-foreground/85">{toCurrency(shop.deliveryFee)}</div>
                              {shop.count > 0 ? (
                                <div className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
                                  均 {toCurrency(shop.deliveryFee / shop.count)}
                                </div>
                              ) : null}
                            </div>
                            <div className="hidden text-center font-mono text-[13px] font-semibold tabular-nums text-foreground/85 xl:block">{toCurrency(shop.platformCommission)}</div>
                            {SHOP_PROFIT_PLATFORMS.map((platform) => {
                              const amount = shop.platformProfit?.[platform] || 0;
                              const count = shop.platformCount?.[platform] || 0;
                              const brushCount = shop.platformBrushCount?.[platform] || 0;
                              return (
                                <div
                                  key={platform}
                                  className={cn(
                                    "hidden text-center font-mono text-xs font-bold tabular-nums leading-tight xl:block",
                                    amount < 0 ? "text-rose-600 dark:text-rose-400" : amount > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground/25"
                                  )}
                                >
                                  {amount !== 0 || count > 0 || brushCount > 0 ? (
                                    <>
                                      <div className="truncate">{toCurrency(amount)}</div>
                                      <div className="mt-0.5 inline-flex items-baseline justify-center gap-0.5 text-[10px] font-semibold">
                                        <span className="text-emerald-600/90 dark:text-emerald-400/90">{count}</span>
                                        {brushCount > 0 ? (
                                          <>
                                            <span className="text-muted-foreground/70">+</span>
                                            <span className="text-rose-500 dark:text-rose-400">{brushCount}</span>
                                          </>
                                        ) : null}
                                        <span className="ml-0.5 font-sans font-medium text-muted-foreground">单</span>
                                      </div>
                                    </>
                                  ) : (
                                    <span className="text-muted-foreground/25">-</span>
                                  )}
                                </div>
                              );
                            })}

                            <div className="mt-2 grid grid-cols-4 gap-1.5 text-xs xl:hidden">
                              <div className="rounded-lg bg-slate-200/50 px-2 py-1.5 dark:bg-white/6">
                                <div className="text-muted-foreground">货品</div>
                                <div className="font-bold tabular-nums">{toCurrency(shop.productCost)}</div>
                              </div>
                              <div className="rounded-lg bg-slate-200/50 px-2 py-1.5 dark:bg-white/6">
                                <div className="text-muted-foreground">配送</div>
                                <div className="font-bold tabular-nums">{toCurrency(shop.deliveryFee)}</div>
                              </div>
                              <div className="rounded-lg bg-slate-200/50 px-2 py-1.5 dark:bg-white/6">
                                <div className="text-muted-foreground">佣金</div>
                                <div className="font-bold tabular-nums">{toCurrency(shop.platformCommission)}</div>
                              </div>
                              <div className="rounded-lg bg-slate-200/50 px-2 py-1.5 dark:bg-white/6">
                                <div className="text-muted-foreground">均利</div>
                                <div className={cn("font-bold tabular-nums", averageProfit < 0 ? "text-rose-500" : "text-emerald-500")}>{toCurrency(averageProfit)}</div>
                              </div>
                            </div>

                            <div className="mt-2 divide-y divide-black/[0.05] overflow-hidden rounded-xl border border-black/[0.05] bg-black/[0.02] text-xs dark:divide-white/[0.06] dark:border-white/[0.06] dark:bg-white/[0.03] xl:hidden">
                              {SHOP_PROFIT_PLATFORMS.map((platform) => {
                                const amount = shop.platformProfit?.[platform] || 0;
                                const count = shop.platformCount?.[platform] || 0;
                                const brushCount = shop.platformBrushCount?.[platform] || 0;
                                return (
                                  <div key={platform} className="flex min-w-0 items-center justify-between gap-2 px-3 py-1.5">
                                    <span className="flex min-w-0 items-center gap-1.5 text-foreground/85">
                                      <Image
                                        src={SHOP_PROFIT_PLATFORM_ICONS[platform]}
                                        alt=""
                                        width={16}
                                        height={16}
                                        className="h-3.5 w-3.5 shrink-0 rounded"
                                      />
                                      <span className="truncate font-medium">{platform}</span>
                                    </span>
                                    <span className="flex shrink-0 items-center gap-2 font-mono tabular-nums">
                                      <span className={cn("font-bold", amount < 0 ? "text-rose-600 dark:text-rose-400" : amount > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground/35")}>
                                        {toCurrency(amount)}
                                      </span>
                                      <span className="inline-flex min-w-[3.75rem] items-baseline justify-end gap-0.5 rounded-md bg-black/[0.04] px-1.5 py-0.5 text-[10px] font-semibold dark:bg-white/[0.07]">
                                        <span className="text-emerald-600 dark:text-emerald-400">{count}</span>
                                        {brushCount > 0 ? (
                                          <>
                                            <span className="text-muted-foreground/70">+</span>
                                            <span className="text-rose-500 dark:text-rose-400">{brushCount}</span>
                                          </>
                                        ) : null}
                                        <span className="ml-0.5 font-sans font-medium text-muted-foreground">单</span>
                                      </span>
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-black/12 py-12 text-center text-sm text-muted-foreground dark:border-white/12">
                      暂无店铺利润明细
                    </div>
                  )}
                </div>
              </div>
            </div>,
            document.body
          )
        : null}

      {isIntegrationOpen
        ? createPortal(
              <IntegrationModal
                integrationConfig={integrationConfig}
                maiyatianShops={maiyatianShops}
                localShops={localShops}
                isFetchingMaiyatianShops={isFetchingMaiyatianShops}
                isTestingPlugin={isTestingPlugin}
                isTestingCookie={isTestingCookie}
                modalRef={modalRef}
                onClose={() => setIsIntegrationOpen(false)}
                onChange={setIntegrationConfig}
                onFetchMaiyatianShops={fetchMaiyatianShops}
                onTestPlugin={() => void testIntegrationConfig("plugin")}
                onTestCookie={() => void testIntegrationConfig("cookie")}
                onSaveConfig={async (nextConfig) => { await saveIntegrationConfig(nextConfig); }}
                libraries={libraries}
              />,
            document.body
          )
        : null}

      {isCreateOfflineOpen ? (
        <CreateOfflineOrderModal
          shopOptions={localShops}
          onClose={() => setIsCreateOfflineOpen(false)}
          onSuccess={() => triggerParentRefresh()}
        />
      ) : null}

      {isDistributionModalOpen ? (
        <OrderDistributionModal
          onClose={() => setIsDistributionModalOpen(false)}
          localShops={localShops}
          initialShopName={
            currentSelectedShop && currentSelectedShop !== "all" && currentSelectedShop !== UNMATCHED_SHOP_FILTER
              ? currentSelectedShop
              : (shopFilterSignal?.value && shopFilterSignal.value !== UNMATCHED_SHOP_FILTER ? shopFilterSignal.value : undefined)
          }
        />
      ) : null}

      {purchaseDraft ? (
        <PurchaseOrderModal
          isOpen={Boolean(purchaseDraft)}
          initialData={purchaseDraft}
          allowDirectReceipt={Boolean(purchaseDraft.isDraft)}
          lockShop={Boolean(purchaseDraft.isDraft && purchaseDraft.shopName && purchaseDraft.items.some((item) => item.shopProductId))}
          notice={purchaseDraft.sourceOrderId && !purchaseDraft.isExistingPurchase
            ? "库存不够。已经买了但还没入库的数量已算在内，这张采购单只列出还需要再买的数量。"
            : undefined}
          onClose={() => setPurchaseDraft(null)}
          onCreateNew={purchaseDraft.isExistingPurchase && purchaseDraft.newPurchaseDraft
            ? () => setPurchaseDraft(purchaseDraft.newPurchaseDraft || null)
            : undefined}
          onSubmit={async (data) => {
            await savePurchaseDraft(data).catch((error) => {
              console.error("Failed to create purchase draft:", error);
              showToast(error instanceof Error ? error.message : "创建采购单失败", "error");
            });
          }}
        />
      ) : null}

      {isBrushSyncPickerOpen
        ? createPortal(
            <BrushSyncPickerModal
              orders={brushSyncPool}
              selectedIds={selectedBrushOrderIds}
              isSubmitting={isBulkBrushSyncing}
              modalRef={modalRef}
              onClose={() => setIsBrushSyncPickerOpen(false)}
              onToggle={toggleBrushSyncSelection}
              onSetSelected={setSelectedBrushOrderIds}
              integrationConfig={integrationConfig}
              scope={activeTab}
              todayDate={todayDate}
              onConfirm={(commission) => void syncBrushOrders(selectedBrushOrderIds, commission)}
            />,
            document.body
          )
        : null}

      <ProductSelectionModal
        isOpen={isMatchPickerOpen}
        onClose={closeMatchEditor}
        showQuantityControls={true}
        defaultProductQuantity={matchEditorTarget?.orderOnlyReplacement ? matchEditorTarget.quantity || 1 : undefined}
        closeOnSelect={false}
        getRecommendation={matchEditorTarget?.canRecommend ? getMatchRecommendation : undefined}
        orderSelectionMode={matchEditorTarget?.isAddingBundleItem || matchEditorTarget?.componentIndex !== undefined ? "accessory" : "match"}
        isSubmitting={isSavingMatch}
        confirmLabel={
          matchEditorTarget?.orderOnlyReplacement
            ? "确认本单换货"
            : matchEditorTarget?.isAddingBundleItem
            ? "确认添加配件"
            : matchEditorTarget?.componentIndex !== undefined
            ? "确认更换配件"
            : "确认匹配"
        }
        onSelect={(products) => {
          const items = products.map((p) => {
            const id = String(p.shopProductId || p.id || p.sourceProductId || p.productId || "").trim();
            const quantity = Math.max(1, (p as any).matchQuantity || 1);
            return { id, quantity };
          }).filter((item) => Boolean(item.id));

          const resolvedIds = items.map((item) => item.id);
          if (resolvedIds.length === 0) return;
          const shouldSendItemQuantities = matchEditorTarget?.orderOnlyReplacement || matchEditorTarget?.isAddingBundleItem || matchEditorTarget?.componentIndex !== undefined || items.length > 1 || items.some((item) => item.quantity > 1);
          void saveManualMatch(
            resolvedIds.join("+"),
            shouldSendItemQuantities ? items : undefined,
            {
              isAddingComponent: Boolean(matchEditorTarget?.isAddingBundleItem),
              componentIndex: matchEditorTarget?.componentIndex,
              currentBundleItems: matchEditorTarget?.currentBundleItems,
            }
          );
        }}
        selectedIds={matchEditorTarget?.isAddingBundleItem || matchEditorTarget?.orderOnlyReplacement ? [] : (matchEditorTarget?.currentMatchedProductId ? matchEditorTarget.currentMatchedProductId.split("+").filter(Boolean) : [])}
        pinSelected={false}
        singleSelect={true}
        disableAlreadySelected={false}
        allowMultipleToggle={matchEditorTarget?.componentIndex === undefined && !matchEditorTarget?.isAddingBundleItem}
        multipleToggleLabel={matchEditorTarget?.orderOnlyReplacement ? "组合换货" : undefined}
        multipleToggleDescription={matchEditorTarget?.orderOnlyReplacement ? "可选择多款替代商品并分别设置数量" : undefined}
        loadAllOnOpen
        showPlatformSelector={false}
        showCategoryFilter={true}
        preferredCategoryPattern={
          matchEditorTarget?.isAddingBundleItem || matchEditorTarget?.componentIndex !== undefined
            ? /礼袋|礼盒|配件|包装/
            : undefined
        }
        showPrice={false}
        allowLibrarySwitch={false}
        titleIcon={matchEditorTarget?.orderOnlyReplacement
          ? Repeat2
          : matchEditorTarget?.isAddingBundleItem || matchEditorTarget?.componentIndex !== undefined
            ? ShoppingBag
            : Link}
        title={
          matchEditorTarget?.orderOnlyReplacement
            ? `仅本单换货 · ${matchEditorTarget.itemName}`
            : matchEditorTarget?.isAddingBundleItem
            ? "添加配件"
            : matchEditorTarget?.componentIndex !== undefined
            ? `更换配件 · ${matchEditorTarget.componentDisplay?.name || "当前配件"}`
            : matchEditorTarget?.shopName
            ? `修改商品匹配 · ${matchEditorTarget.shopName}`
            : "修改商品匹配"
        }
        headerBanner={
          matchEditorTarget ? (
            <div className="shrink-0 space-y-2 rounded-2xl border border-black/[0.07] bg-black/[0.02] p-2.5 text-left dark:border-white/[0.08] dark:bg-white/[0.03] sm:p-3">
              {matchEditorTarget.orderOnlyReplacement && (
                <p className="text-xs text-muted-foreground">
                  {matchEditorTarget.order?.hasOutbound
                    ? "客户同意替换后，选择实际发出的商品。确认将恢复原商品库存、扣减替代商品库存并重算成本，订单金额和状态保持不变。"
                    : "仅替换本单实际出库商品，保留原下单信息和订单金额。"}
                </p>
              )}
              {matchEditorTarget.isAddingBundleItem ? (
                /* 添加配件专用卡片：展示所属主商品信息及操作提示 */
                <div className="flex min-w-0 items-center gap-3">
                  <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl sm:size-14">
                    {matchEditorTarget.thumb ? (
                      <Image
                        src={matchEditorTarget.thumb}
                        alt={matchEditorTarget.itemName}
                        width={64}
                        height={64}
                        className="h-full w-full object-cover"
                        unoptimized
                      />
                    ) : (
                      <Layers className="text-amber-600/70 dark:text-amber-400/70" size={24} />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <h3
                        className="text-xs sm:text-[13.5px] font-bold text-foreground leading-snug truncate text-left"
                        title={matchEditorTarget.itemName}
                      >
                        {matchEditorTarget.itemName}
                      </h3>
                    <div className="text-xs text-muted-foreground">
                      配件数量为本单总数：选 1 就只发 1 个，不随商品件数翻倍，并计入订单成本。
                    </div>
                  </div>
                </div>
              ) : matchEditorTarget.componentIndex !== undefined ? (
                /* 配件更换专用卡片：聚焦展示待替换的原配件信息，避免误导 */
                <div className="flex items-center gap-3.5 sm:gap-4 h-16 shrink-0">
                  {/* 左侧原配件缩略图 */}
                  <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-amber-500/25 bg-amber-500/8 dark:bg-white/5 flex items-center justify-center shadow-xs">
                    {matchEditorTarget.componentDisplay?.image ? (
                      <Image
                        src={matchEditorTarget.componentDisplay.image}
                        alt={matchEditorTarget.componentDisplay.name || "原配件"}
                        width={64}
                        height={64}
                        className="h-full w-full object-cover"
                        unoptimized
                      />
                    ) : (
                      <Layers className="text-amber-600/50 dark:text-amber-400/50" size={24} />
                    )}
                    <span className="absolute bottom-1 right-1 rounded-md bg-black/75 px-1.5 py-0.2 font-mono text-[10px] font-bold text-white/95">
                      x{matchEditorTarget.componentDisplay?.quantity || 1}
                    </span>
                  </div>

                  {/* 右侧原配件信息 */}
                  <div className="min-w-0 flex-1 flex flex-col justify-center gap-1.5 h-full">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex shrink-0 items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
                        待替换原配件
                      </span>
                      <h3
                        className="text-xs sm:text-[13.5px] font-bold text-foreground leading-snug truncate text-left"
                        title={matchEditorTarget.componentDisplay?.name}
                      >
                        {matchEditorTarget.componentDisplay?.name || "未命名配件"}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-muted-foreground overflow-hidden">
                      <span className="text-[11px] truncate text-muted-foreground/80">
                        所属主商品：{matchEditorTarget.itemName}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* 普通主商品匹配原有视图 */
                <>
              {!matchEditorTarget.orderOnlyReplacement && matchEditorTarget.order?.items && matchEditorTarget.order.items.length > 1 && (() => {
                const items = matchEditorTarget.order.items;
                const currentIndex = items.findIndex((it) => String(it.id || "") === matchEditorTarget.itemId);
                const hasPrev = currentIndex > 0;
                const hasNext = currentIndex >= 0 && currentIndex < items.length - 1;

                return (
                  <div className="flex items-center justify-between gap-1.5 p-1 rounded-full bg-zinc-100 dark:bg-white/10 border border-border/50 shrink-0 h-9 box-border">
                    {/* Tab 区域：完全复刻系统内置的 rounded-full 胶囊药丸风格（与下方的列表/大图控件一致） */}
                    <div
                      className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-nowrap flex-1 h-full"
                      onWheel={(e) => {
                        if (e.deltaY !== 0) {
                          e.currentTarget.scrollLeft += e.deltaY;
                        }
                      }}
                    >
                      {items.map((it, idx) => {
                        const isCurrent = String(it.id || "") === matchEditorTarget.itemId;
                        const isMatched = Boolean(it.matchedProduct);
                        return (
                          <button
                            key={it.id || idx}
                            type="button"
                            onClick={() => openMatchEditor(matchEditorTarget.order!, it, { autoOutbound: matchEditorTarget.autoOutbound })}
                            title={`商品 ${idx + 1}：${it.productName || "未命名商品"}`}
                            className={cn(
                              "p-1.5 rounded-full transition-colors duration-150 text-xs flex items-center gap-1.5 font-bold px-2.5 sm:px-3 shrink-0 whitespace-nowrap cursor-pointer",
                              isCurrent
                                ? "bg-white dark:bg-gray-800 text-foreground dark:text-white shadow-xs"
                                : "text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/5"
                            )}
                          >
                            <span className={cn(
                              "h-1.5 w-1.5 rounded-full shrink-0",
                              isMatched ? "bg-emerald-500" : "bg-rose-500"
                            )} />
                            <span>#{idx + 1} 项</span>
                            <span className={cn(
                              "text-[10px] shrink-0 font-normal",
                              isMatched
                                ? (isCurrent ? "text-emerald-600 dark:text-emerald-400 font-medium" : "text-emerald-600/80 dark:text-emerald-400/80")
                                : (isCurrent ? "text-rose-500 dark:text-rose-400 font-medium" : "text-rose-500/70 dark:text-rose-400/70")
                            )}>
                              {isMatched ? "已匹配" : "待匹配"}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* PC 端快捷翻页按钮：同样采用 rounded-full 风格 */}
                    <div className="flex items-center gap-0.5 shrink-0 pl-1 pr-0.5 border-l border-border/40 text-muted-foreground h-full">
                      <button
                        type="button"
                        onClick={() => hasPrev && openMatchEditor(matchEditorTarget.order!, items[currentIndex - 1], { autoOutbound: matchEditorTarget.autoOutbound })}
                        disabled={!hasPrev}
                        className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 hover:text-foreground disabled:opacity-20 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        title="切换到上一件商品"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => hasNext && openMatchEditor(matchEditorTarget.order!, items[currentIndex + 1], { autoOutbound: matchEditorTarget.autoOutbound })}
                        disabled={!hasNext}
                        className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 hover:text-foreground disabled:opacity-20 disabled:cursor-not-allowed transition-colors cursor-pointer"
                        title="切换到下一件商品"
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                );
              })()}

              <div className="flex min-w-0 items-center gap-3">
                {/* 左侧商品缩略图 */}
                <div className="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-xl sm:size-14">
                  {matchEditorTarget.thumb ? (
                    <Image
                      src={matchEditorTarget.thumb}
                      alt={matchEditorTarget.itemName}
                      width={64}
                      height={64}
                      className="h-full w-full object-cover"
                      unoptimized
                    />
                  ) : (
                    <Package2 className="text-muted-foreground/35" size={24} />
                  )}
                </div>

                {/* 右侧商品详细信息：固定两行结构 */}
                <div className="min-w-0 flex-1 flex flex-col justify-center gap-1.5 h-full">
                  {/* 商品名称单行截断，超出省略号 */}
                  <h3
                    className="text-xs sm:text-[13.5px] font-semibold text-foreground leading-snug truncate text-left"
                    title={matchEditorTarget.itemName}
                  >
                    {matchEditorTarget.itemName}
                  </h3>

                  <div className="h-5 flex items-center gap-2 text-xs text-muted-foreground overflow-hidden">
                    {matchEditorTarget.sku && !/^\d{7,}$/.test(String(matchEditorTarget.sku).trim()) ? (
                      <span className="truncate rounded-full bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-700 dark:text-sky-300">
                        {matchEditorTarget.sku}
                      </span>
                    ) : (
                      null
                    )}
                    <span className="shrink-0 rounded-full bg-violet-500/10 px-2 py-0.5 text-[11px] font-bold tabular-nums text-violet-700 dark:text-violet-300">
                      x{matchEditorTarget.quantity || 1}
                    </span>
                  </div>
                </div>
              </div>
              {!matchEditorTarget.orderOnlyReplacement ? <OrderMatchingNotice /> : null}
                </>
              )}
            </div>
          ) : null
        }
        fetchPath="/api/shop-products"
        query={{
          all: "true",
          ...(matchEditorTarget?.canRecommend ? { excludeDeleted: "true" } : {}),
          ...(matchEditorTarget?.shopId ? { shopId: matchEditorTarget.shopId } : {}),
          ...(matchEditorTarget?.shopName ? { shopName: matchEditorTarget.shopName } : {}),
          ...(matchEditorTarget?.libraryId ? { libraryId: matchEditorTarget.libraryId } : {}),
        }}
        lockLibraryId={matchEditorTarget?.libraryId || undefined}
        emptyStateText={matchEditorTarget?.shopName ? `当前店铺“${matchEditorTarget.shopName}”下没有找到候选商品` : "未找到相关商品"}
      />

      {backfillTarget && (
        <CostBackfillModal
          order={backfillTarget}
          onClose={() => setBackfillTarget(null)}
          onSuccess={() => {
            setBackfillTarget(null);
            showToast("成本回填成功！净利润已重新计算", "success");
            triggerParentRefresh();
          }}
        />
      )}

      {isCalendarOpen && (
        <PromotionCalendarModal
          initialDate={todayDate}
          localShops={localShops}
          onClose={() => {
            setIsCalendarOpen(false);
            const params = new URLSearchParams(window.location.search);
            params.delete("calendar");
            const newSearch = params.toString();
            router.replace(`/orders${newSearch ? `?${newSearch}` : ""}`);
          }}
        />
      )}

      <OrderNotificationModal
        isOpen={isNotificationModalOpen}
        onClose={() => setIsNotificationModalOpen(false)}
        availableShops={localShops.map((shop) => shop.name)}
      />
    </div>
  );
}
