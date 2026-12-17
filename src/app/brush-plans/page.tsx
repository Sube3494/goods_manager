"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  CalendarCheck,
  Check,
  Copy,
  Edit2,
  Eye,
  Package,
  PenSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShieldAlert,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { BackButton } from "@/components/ui/BackButton";
import { useToast } from "@/components/ui/Toast";
import { cn, copyToClipboard, getPlatformMeta } from "@/lib/utils";
import { PlanModal } from "@/components/BrushPlans/PlanModal";
import { ClonePlanModal } from "@/components/BrushPlans/ClonePlanModal";
import { BrushOrderPlan, BrushOrderPlanItem } from "@/lib/types";
import { formatLocalDate } from "@/lib/dateUtils";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { useUser } from "@/hooks/useUser";
import { hasPermission, SessionUser } from "@/lib/permissions";
import { isAddressDisabled } from "@/lib/addressBook";

type StatusFilter = "all" | "active" | "done";
type PlanListUpdate = (plans: BrushOrderPlan[]) => BrushOrderPlan[];

const CARD_CLASS =
  "rounded-[28px] border border-black/8 bg-white/75 shadow-xs dark:border-white/10 dark:bg-white/4";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;
const PLATFORM_ORDER = ["美团", "京东", "淘宝", "抖店", "线下交易", "其他"] as const;

function normalizePlatform(raw?: string | null): string {
  const text = String(raw || "").trim();
  if (!text) return "其他";
  if (text.includes("美团")) return "美团";
  if (text.includes("京东")) return "京东";
  if (text.includes("淘宝") || text.includes("天猫")) return "淘宝";
  if (text.includes("抖")) return "抖店";
  if (text.includes("线下")) return "线下交易";
  return text;
}

function comparePlatform(a: string, b: string): number {
  const ia = PLATFORM_ORDER.indexOf(a as (typeof PLATFORM_ORDER)[number]);
  const ib = PLATFORM_ORDER.indexOf(b as (typeof PLATFORM_ORDER)[number]);
  if (ia !== -1 && ib !== -1) return ia - ib;
  if (ia !== -1) return -1;
  if (ib !== -1) return 1;
  return a.localeCompare(b, "zh-CN");
}

function getPlatformIcon(platform?: string | null): string {
  return getPlatformMeta(normalizePlatform(platform))?.iconSrc || "/platform/其他.svg";
}

function formatInt(value: number): string {
  return Math.round(Number(value || 0)).toLocaleString("zh-CN");
}

function formatMoney(value: number): string {
  const safe = Number(value || 0);
  return `¥${Math.abs(safe).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getWeekdayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAYS[dt.getUTCDay()] || "";
}

function resolveImageUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("http") || raw.startsWith("/")) return raw;
  return `/api/uploads/${raw.replace(/^\/?uploads\//, "")}`;
}

function groupPlanItemsByOrder(items: BrushOrderPlanItem[]) {
  const groups = new Map<number, BrushOrderPlanItem[]>();
  items.forEach((item, index) => {
    const group = item.orderGroup || index + 1;
    const current = groups.get(group) || [];
    current.push(item);
    groups.set(group, current);
  });
  return Array.from(groups.entries()).map(([group, groupItems]) => ({ group, items: groupItems }));
}

function PlansSkeleton() {
  return (
    <div className="space-y-4 animate-pulse motion-reduce:animate-none">
      {Array.from({ length: 2 }, (_, gIdx) => (
        <div key={gIdx} className="space-y-3">
          <div className="h-14 rounded-[22px] border border-black/8 bg-white/75 dark:border-white/10 dark:bg-white/4" />
          <div className="space-y-3">
            {Array.from({ length: 2 }, (_, cIdx) => (
              <div
                key={cIdx}
                className="h-36 rounded-[24px] border border-black/8 bg-white/75 dark:border-white/10 dark:bg-white/4"
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function BrushPlansPage() {
  const { user, isLoading: userLoading } = useUser();
  const canManage = hasPermission(user as SessionUser | null, "brush:manage");
  const { showToast } = useToast();

  const [plans, setPlans] = useState<BrushOrderPlan[]>([]);
  const updatesDuringFetchRef = useRef<PlanListUpdate[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<BrushOrderPlan | null>(null);
  const [cloningPlan, setCloningPlan] = useState<BrushOrderPlan | null>(null);
  const [isCloneModalOpen, setIsCloneModalOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterDateRange, setFilterDateRange] = useState({ startDate: "", endDate: "" });
  const [filterShop, setFilterShop] = useState("");
  const [filterPlatform, setFilterPlatform] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const activeShippingAddresses = useMemo(
    () => (user?.shippingAddresses || []).filter((address) => !isAddressDisabled(address)),
    [user?.shippingAddresses]
  );

  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    variant?: "danger" | "warning" | "info";
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const fetchPlans = useCallback(async () => {
    if (updatesDuringFetchRef.current) return;
    const updatesDuringFetch: PlanListUpdate[] = [];
    updatesDuringFetchRef.current = updatesDuringFetch;
    setIsLoading(true);
    try {
      const res = await fetch("/api/brush-plans?limit=1000", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const fetchedPlans: BrushOrderPlan[] = Array.isArray(data.items) ? data.items : [];
        // 保留刷新请求进行期间已保存的改动，避免旧列表覆盖它们。
        setPlans(updatesDuringFetch.reduce((current, update) => update(current), fetchedPlans));
      } else {
        showToast("加载排单计划失败", "error");
      }
    } catch (error) {
      console.error("Failed to fetch plans:", error);
      showToast("加载排单计划失败", "error");
    } finally {
      updatesDuringFetchRef.current = null;
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (userLoading) return;
    if (!canManage) {
      setIsLoading(false);
      return;
    }
    void fetchPlans();
  }, [canManage, fetchPlans, userLoading]);

  const todayKey = useMemo(() => formatLocalDate(new Date().toISOString()), []);

  // 合并地址簿店铺与历史计划里出现过的店铺
  const shopOptions = useMemo(() => {
    const set = new Set<string>();
    activeShippingAddresses.forEach((addr) => {
      if (addr.label?.trim()) set.add(addr.label.trim());
    });
    plans.forEach((plan) => {
      if (plan.shopName?.trim()) set.add(plan.shopName.trim());
    });
    return [
      { value: "", label: "全部店铺" },
      ...Array.from(set)
        .sort((a, b) => a.localeCompare(b, "zh-CN"))
        .map((name) => ({ value: name, label: name })),
    ];
  }, [activeShippingAddresses, plans]);

  const platformOptions = useMemo(() => {
    const set = new Set<string>(["美团", "淘宝", "京东", "抖店"]);
    plans.forEach((plan) => {
      plan.items.forEach((item) => {
        if (item.platform?.trim()) set.add(normalizePlatform(item.platform));
      });
    });
    return [
      { value: "", label: "全部平台" },
      ...Array.from(set)
        .sort(comparePlatform)
        .map((p) => ({ value: p, label: p })),
    ];
  }, [plans]);

  const resetFilters = () => {
    setSearchQuery("");
    setFilterDateRange({ startDate: "", endDate: "" });
    setFilterShop("");
    setFilterPlatform("");
    setStatusFilter("all");
  };

  const hasActiveFilters = Boolean(
    searchQuery ||
      filterDateRange.startDate ||
      filterDateRange.endDate ||
      filterShop ||
      filterPlatform ||
      statusFilter !== "all"
  );

  const handleCreate = () => {
    setEditingPlan(null);
    setIsModalOpen(true);
  };

  const handleEdit = (plan: BrushOrderPlan) => {
    setEditingPlan(plan);
    setIsModalOpen(true);
  };

  const handleCloneClick = (plan: BrushOrderPlan) => {
    setCloningPlan(plan);
    setIsCloneModalOpen(true);
  };

  const updatePlans = (update: PlanListUpdate) => {
    updatesDuringFetchRef.current?.push(update);
    setPlans(update);
  };

  const applySavedPlan = (savedPlan: BrushOrderPlan) => {
    updatePlans((current) => {
      if (!current.some((plan) => plan.id === savedPlan.id)) {
        return [...current, savedPlan];
      }
      return current.map((plan) => (plan.id === savedPlan.id ? savedPlan : plan));
    });
  };

  const handleSave = async (data: Partial<BrushOrderPlan>) => {
    try {
      const isEdit = Boolean(editingPlan);
      const url = isEdit ? `/api/brush-plans/${editingPlan!.id}` : "/api/brush-plans";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (res.ok) {
        applySavedPlan(await res.json());
        showToast(isEdit ? "计划已更新" : "计划已创建", "success");
        setIsModalOpen(false);
      } else {
        showToast("保存失败", "error");
      }
    } catch {
      showToast("保存失败", "error");
    }
  };

  const handleDelete = (id: string) => {
    setConfirmConfig({
      isOpen: true,
      title: "确认删除计划",
      message: "确定要删除这条刷单安排吗？删除后不可恢复。",
      variant: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch(`/api/brush-plans/${id}`, { method: "DELETE" });
          if (res.ok) {
            updatePlans((current) => current.filter((plan) => plan.id !== id));
            showToast("删除成功", "success");
          } else {
            showToast("删除失败", "error");
          }
        } catch {
          showToast("删除失败", "error");
        }
        setConfirmConfig((prev) => ({ ...prev, isOpen: false }));
      },
    });
  };

  const isPlanCompleted = useCallback((plan: BrushOrderPlan) => {
    if (plan.items.length === 0) return plan.status === "Completed";
    return plan.items.every((item) => Boolean(item.done));
  }, []);

  const filteredPlans = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return plans
      .filter((p) => {
        const matchesSearch =
          !query ||
          Boolean(p.title?.toLowerCase().includes(query)) ||
          Boolean(p.shopName?.toLowerCase().includes(query)) ||
          Boolean(p.note?.toLowerCase().includes(query)) ||
          p.items.some(
            (i) =>
              i.productName?.toLowerCase().includes(query) ||
              i.product?.name?.toLowerCase().includes(query) ||
              i.searchKeyword?.toLowerCase().includes(query)
          );
        const planDate = formatLocalDate(p.date);
        const matchesDate =
          (!filterDateRange.startDate || planDate >= filterDateRange.startDate) &&
          (!filterDateRange.endDate || planDate <= filterDateRange.endDate);
        const matchesShop = !filterShop || p.shopName === filterShop;
        const matchesPlatform =
          !filterPlatform ||
          p.items.some((item) => normalizePlatform(item.platform) === filterPlatform);
        const completed = isPlanCompleted(p);
        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "done" && completed) ||
          (statusFilter === "active" && !completed);

        return matchesSearch && matchesDate && matchesShop && matchesPlatform && matchesStatus;
      })
      .sort((a, b) => new Date(String(b.date)).getTime() - new Date(String(a.date)).getTime());
  }, [
    filterDateRange.endDate,
    filterDateRange.startDate,
    filterPlatform,
    filterShop,
    isPlanCompleted,
    plans,
    searchQuery,
    statusFilter,
  ]);

  const planStats = useMemo(() => {
    const shopSet = new Set<string>();
    const platformQtyMap = new Map<string, number>();
    let totalQuantity = 0;
    let doneQuantity = 0;
    let totalOrders = 0;
    let totalPrincipal = 0;
    let todayPlanCount = 0;
    let todayQuantity = 0;
    let todayDoneQuantity = 0;
    let completedPlans = 0;

    filteredPlans.forEach((plan) => {
      shopSet.add(plan.shopName?.trim() || "通用店铺");
      const orderGroups = groupPlanItemsByOrder(plan.items);
      totalOrders += orderGroups.length;
      if (isPlanCompleted(plan)) completedPlans += 1;

      const isToday = formatLocalDate(plan.date) === todayKey;
      if (isToday) todayPlanCount += 1;

      plan.items.forEach((item) => {
        const qty = Math.max(1, item.quantity || 1);
        totalQuantity += qty;
        if (item.done) doneQuantity += qty;
        if (typeof item.principal === "number" && Number.isFinite(item.principal)) {
          totalPrincipal += item.principal * qty;
        }
        const plat = normalizePlatform(item.platform);
        platformQtyMap.set(plat, (platformQtyMap.get(plat) || 0) + qty);

        if (isToday) {
          todayQuantity += qty;
          if (item.done) todayDoneQuantity += qty;
        }
      });
    });

    const completionPct =
      totalQuantity > 0 ? Math.min(100, Math.round((doneQuantity / totalQuantity) * 100)) : 0;

    const platformBreakdown = Array.from(platformQtyMap.entries())
      .map(([platform, quantity]) => ({ platform, quantity }))
      .sort((a, b) => b.quantity - a.quantity || comparePlatform(a.platform, b.platform));

    return {
      planCount: filteredPlans.length,
      completedPlans,
      shopCount: shopSet.size,
      totalOrders,
      totalQuantity,
      doneQuantity,
      completionPct,
      totalPrincipal,
      todayPlanCount,
      todayQuantity,
      todayDoneQuantity,
      platformBreakdown,
    };
  }, [filteredPlans, isPlanCompleted, todayKey]);

  const groupedPlans = useMemo(() => {
    const groups = new Map<string, BrushOrderPlan[]>();

    filteredPlans.forEach((plan) => {
      const dateKey = formatLocalDate(plan.date);
      const current = groups.get(dateKey) || [];
      current.push(plan);
      groups.set(dateKey, current);
    });

    return Array.from(groups.entries()).map(([date, items]) => {
      let totalOrders = 0;
      let totalQuantity = 0;
      let doneQuantity = 0;
      let totalPrincipal = 0;

      items.forEach((plan) => {
        totalOrders += groupPlanItemsByOrder(plan.items).length;
        plan.items.forEach((item) => {
          const qty = Math.max(1, item.quantity || 1);
          totalQuantity += qty;
          if (item.done) doneQuantity += qty;
          if (typeof item.principal === "number" && Number.isFinite(item.principal)) {
            totalPrincipal += item.principal * qty;
          }
        });
      });

      const pct =
        totalQuantity > 0 ? Math.min(100, Math.round((doneQuantity / totalQuantity) * 100)) : 0;

      return {
        date,
        weekday: getWeekdayLabel(date),
        isToday: date === todayKey,
        items,
        totalOrders,
        totalQuantity,
        doneQuantity,
        totalPrincipal,
        pct,
      };
    });
  }, [filteredPlans, todayKey]);

  if (userLoading) {
    return (
      <div className="space-y-4 sm:space-y-5">
        <div className="h-18 w-56 animate-pulse rounded-2xl bg-muted/35" />
        <div className={cn(CARD_CLASS, "h-34 animate-pulse")} />
        <PlansSkeleton />
      </div>
    );
  }

  if (!canManage) {
    return (
      <div className="py-24 text-center">
        <div className="mx-auto mb-5 flex h-18 w-18 items-center justify-center rounded-full bg-rose-500/10 text-rose-500">
          <ShieldAlert size={34} />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">暂无访问权限</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          您没有管理刷单安排的权限，请联系管理员分配权限。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-16 sm:space-y-5">
      {/* 1. 顶部导航与操作栏 */}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <BackButton
            fallbackHref="/brush"
            className="group inline-flex h-8.5 items-center gap-1.5 rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold text-muted-foreground transition-colors hover:border-black/15 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20"
          >
            <ArrowLeft size={14} className="transition-transform group-hover:-translate-x-0.5" />
            <span>返回刷单中心</span>
          </BackButton>

          <div className="hidden items-center gap-1.5 sm:flex">
            <Link
              href="/brush-products"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-[11.5px] font-bold text-muted-foreground transition-colors hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
            >
              <Tags size={12.5} className="text-sky-500" />
              <span>商品池</span>
            </Link>
            <Link
              href="/brush-orders"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-[11.5px] font-bold text-muted-foreground transition-colors hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
            >
              <PenSquare size={12.5} className="text-emerald-500" />
              <span>刷单订单</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
                刷单安排表
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-[13px]">
                按日期统筹各店补单任务、进度追踪与对外分享
              </p>
            </div>

            <button
              type="button"
              onClick={() => void fetchPlans()}
              disabled={isLoading}
              aria-label="刷新计划"
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:text-foreground disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] sm:hidden"
            >
              <RefreshCw size={14} className={cn(isLoading && "animate-spin")} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Link
              href="/brush-products"
              className="inline-flex h-9.5 items-center justify-center gap-1.5 rounded-full border border-black/8 bg-white px-4 text-xs font-bold text-foreground transition-colors hover:border-black/15 hover:bg-black/[0.02] dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 sm:hidden"
            >
              <Tags size={13.5} className="text-sky-500" />
              <span>商品池</span>
            </Link>
            <button
              type="button"
              onClick={handleCreate}
              className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary px-4.5 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/20 transition-opacity hover:opacity-92 active:scale-[0.98]"
            >
              <Plus size={14.5} />
              <span>新建计划</span>
            </button>
            <button
              type="button"
              onClick={() => void fetchPlans()}
              disabled={isLoading}
              title="刷新计划"
              aria-label="刷新计划"
              className="hidden h-9.5 w-9.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:border-black/15 hover:text-foreground disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 sm:inline-flex"
            >
              <RefreshCw size={14} className={cn(isLoading && "animate-spin")} />
            </button>
          </div>
        </div>
      </header>

      {/* 2. 旗舰「排单概况」Hero 卡片 */}
      <section className={cn(CARD_CLASS, "relative overflow-hidden p-4.5 sm:p-5 lg:p-6")}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-clip rounded-[inherit]"
        >
          <div className="absolute -left-16 -top-16 h-48 w-68 rounded-full bg-amber-500/[0.055] blur-3xl dark:bg-amber-400/[0.08]" />
          <div className="absolute -right-20 -top-20 h-48 w-60 rounded-full bg-emerald-500/[0.045] blur-3xl dark:bg-emerald-400/[0.075]" />
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-5.5 w-5.5 items-center justify-center rounded-md bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <CalendarCheck className="h-3.5 w-3.5" />
            </span>
            <span className="text-[11px] font-black tracking-[0.14em] text-muted-foreground">
              排单概况
            </span>
            <span className="rounded-full border border-black/6 bg-black/[0.025] px-2.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground dark:border-white/8 dark:bg-white/[0.045]">
              {formatInt(planStats.planCount)} 份计划 · {formatInt(planStats.shopCount)} 家店铺
            </span>
          </div>

          {planStats.totalQuantity > 0 ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums",
                planStats.completionPct === 100
                  ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                  : "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  planStats.completionPct === 100 ? "bg-emerald-500" : "animate-pulse bg-sky-500"
                )}
              />
              已完成 {formatInt(planStats.doneQuantity)} / {formatInt(planStats.totalQuantity)} 份
            </span>
          ) : null}
        </div>

        <div className="relative z-10 mt-3.5 grid gap-4 lg:grid-cols-[minmax(250px,auto)_minmax(0,1fr)] lg:items-center lg:gap-6">
          {/* 左侧主值 + 总体完成进度 */}
          <div className="min-w-0 lg:min-w-[260px] lg:border-r lg:border-black/6 lg:pr-6 dark:lg:border-white/8">
            <div className="text-[11px] font-semibold text-muted-foreground/85">任务总份数</div>
            <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-[36px] leading-none font-black tracking-[-0.03em] text-foreground sm:text-[42px]">
                {formatInt(planStats.totalQuantity)}
              </span>
              <span className="font-sans text-sm font-bold text-muted-foreground">份</span>
              <span className="ml-1 text-xs font-semibold text-muted-foreground/75">
                ({formatInt(planStats.totalOrders)} 单)
              </span>
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className={cn(
                    "h-full rounded-full transition-[width] duration-300",
                    planStats.completionPct === 100 && planStats.totalQuantity > 0
                      ? "bg-emerald-500"
                      : "bg-sky-500"
                  )}
                  style={{ width: `${planStats.completionPct}%` }}
                />
              </div>
              <span
                className={cn(
                  "shrink-0 font-mono text-xs font-black tabular-nums",
                  planStats.completionPct === 100 && planStats.totalQuantity > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-sky-600 dark:text-sky-400"
                )}
              >
                {planStats.completionPct}%
              </span>
            </div>
          </div>

          {/* 右侧三要素通透渐变面板 */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-black/6 bg-gradient-to-b from-black/[0.015] to-black/[0.03] p-3.5 dark:border-white/8 dark:from-white/[0.028] dark:to-white/[0.01] sm:grid-cols-3 sm:gap-4 sm:p-4">
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-muted-foreground">今日排单</div>
              <div className="mt-1.5 flex items-baseline gap-1 font-mono tabular-nums">
                <span className="text-xl leading-none font-black text-foreground sm:text-2xl">
                  {formatInt(planStats.todayQuantity)}
                </span>
                <span className="font-sans text-[11px] font-semibold text-muted-foreground">
                  份
                </span>
              </div>
              <div className="mt-1.5 truncate text-[10.5px] text-muted-foreground/80">
                {planStats.todayPlanCount > 0
                  ? `${planStats.todayPlanCount} 份计划 · 已勾 ${formatInt(planStats.todayDoneQuantity)}`
                  : "今日暂无排单"}
              </div>
            </div>

            <div className="min-w-0 border-l border-black/6 pl-3 dark:border-white/7 sm:pl-4">
              <div className="text-[11px] font-bold text-muted-foreground">预计总本金</div>
              <div className="mt-1.5 truncate font-mono text-xl leading-none font-black tabular-nums text-foreground sm:text-2xl">
                {formatMoney(planStats.totalPrincipal)}
              </div>
              <div className="mt-1.5 truncate font-mono text-[10.5px] tabular-nums text-muted-foreground/80">
                {planStats.totalQuantity > 0 && planStats.totalPrincipal > 0
                  ? `均价 ${formatMoney(planStats.totalPrincipal / planStats.totalQuantity)}/份`
                  : "未填写本金"}
              </div>
            </div>

            <div className="col-span-2 min-w-0 border-t border-black/6 pt-2.5 dark:border-white/7 sm:col-span-1 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
              <div className="text-[11px] font-bold text-muted-foreground">平台分布</div>
              {planStats.platformBreakdown.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {planStats.platformBreakdown.map((item) => (
                    <span
                      key={item.platform}
                      className="inline-flex items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[10.5px] font-bold text-foreground shadow-2xs ring-1 ring-black/[0.05] dark:bg-white/[0.06] dark:ring-white/[0.08]"
                    >
                      <Image
                        src={getPlatformIcon(item.platform)}
                        alt={item.platform}
                        width={13}
                        height={13}
                        unoptimized
                        className="rounded-[3px] object-contain"
                      />
                      <span className="font-mono tabular-nums">{formatInt(item.quantity)}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <div className="mt-1.5 text-xs text-muted-foreground/70">暂无数据</div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. 紧凑筛选控制栏 */}
      <section className={cn(CARD_CLASS, "p-3 sm:px-4 sm:py-3.5")}>
        <div className="grid grid-cols-2 gap-2 sm:gap-2.5 xl:grid-cols-[minmax(0,1.35fr)_minmax(210px,0.95fr)_150px_136px_auto]">
          {/* 搜索 */}
          <div className="col-span-2 flex h-9.5 items-center gap-2.5 rounded-full border border-black/8 bg-white px-4 focus-within:border-primary/35 dark:border-white/10 dark:bg-white/[0.04] xl:col-span-1">
            <Search size={15} className="shrink-0 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索标题、店铺、商品或关键词..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-full w-full border-none bg-transparent text-xs font-medium text-foreground outline-none placeholder:text-muted-foreground sm:text-[13px]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="清空搜索"
                className="cursor-pointer rounded-full p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          {/* 日期范围 */}
          <div className="col-span-2 h-9.5 min-w-0 xl:col-span-1">
            <DateRangePicker
              startDate={filterDateRange.startDate}
              endDate={filterDateRange.endDate}
              onChange={setFilterDateRange}
              placeholder="全部日期"
              className="h-full w-full"
              triggerClassName="h-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
            />
          </div>

          {/* 店铺 */}
          <CustomSelect
            options={shopOptions}
            value={filterShop}
            onChange={setFilterShop}
            matchTriggerWidth={false}
            className="h-9.5 w-full"
            triggerClassName="h-full w-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
          />

          {/* 平台 */}
          <CustomSelect
            options={platformOptions}
            value={filterPlatform}
            onChange={setFilterPlatform}
            matchTriggerWidth={false}
            className="h-9.5 w-full"
            triggerClassName="h-full w-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
          />

          {/* 完成状态三态分段胶囊 */}
          <div className="col-span-2 grid h-9.5 grid-cols-3 items-center rounded-full border border-black/8 bg-black/[0.025] p-0.5 dark:border-white/10 dark:bg-white/[0.04] xl:col-span-1 xl:inline-flex">
            {(
              [
                { value: "all", label: "全部" },
                { value: "active", label: "进行中" },
                { value: "done", label: "已完成" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center justify-center rounded-full px-3 text-[11.5px] font-bold whitespace-nowrap transition-colors",
                  statusFilter === opt.value
                    ? "bg-white text-foreground shadow-2xs dark:bg-white/14 dark:text-white"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. 按日期分组日程列表 */}
      {isLoading ? (
        <PlansSkeleton />
      ) : groupedPlans.length === 0 ? (
        <div
          className={cn(
            CARD_CLASS,
            "flex flex-col items-center justify-center gap-3 px-6 py-20 text-center"
          )}
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted/30 text-muted-foreground/40">
            <Calendar size={28} />
          </div>
          <h3 className="text-base font-black text-foreground">
            {plans.length === 0 ? "暂无刷单安排" : "没有找到匹配的排单计划"}
          </h3>
          <p className="max-w-sm text-xs text-muted-foreground">
            {plans.length === 0
              ? "点击「新建计划」按店铺与平台编排今天的补单任务，并一键生成分享页给刷单员。"
              : "试试放宽日期、店铺、平台或状态筛选条件。"}
          </p>
          {plans.length === 0 ? (
            <button
              type="button"
              onClick={handleCreate}
              className="mt-1 inline-flex h-9.5 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground"
            >
              <Plus size={14} />
              <span>新建计划</span>
            </button>
          ) : hasActiveFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-1 inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-4 text-xs font-bold text-foreground hover:bg-black/[0.03] dark:border-white/12 dark:bg-white/[0.05]"
            >
              <RotateCcw size={13} />
              <span>清除筛选条件</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-5">
          {groupedPlans.map((group) => (
            <section key={group.date} className="space-y-2.5 sm:space-y-3">
              {/* 日期分组头 */}
              <div className="flex flex-col gap-2.5 rounded-[22px] border border-black/8 bg-white/85 px-4 py-3 shadow-2xs dark:border-white/10 dark:bg-white/[0.045] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                      group.isToday
                        ? "bg-sky-500/14 text-sky-600 dark:text-sky-400"
                        : "bg-black/[0.04] text-muted-foreground dark:bg-white/[0.06]"
                    )}
                  >
                    <Calendar size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-black tracking-tight tabular-nums text-foreground sm:text-lg">
                        {group.date}
                      </span>
                      {group.weekday ? (
                        <span className="text-xs font-semibold text-muted-foreground">
                          {group.weekday}
                        </span>
                      ) : null}
                      {group.isToday ? (
                        <span className="rounded-full bg-sky-500/14 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                          今天
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                      <span>{group.items.length} 店计划</span>
                      <span className="opacity-35">·</span>
                      <span>{group.totalOrders} 单</span>
                      <span className="opacity-35">·</span>
                      <span>{group.totalQuantity} 份</span>
                      {group.totalPrincipal > 0 ? (
                        <>
                          <span className="opacity-35">·</span>
                          <span>本金 {formatMoney(group.totalPrincipal)}</span>
                        </>
                      ) : null}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 sm:justify-end">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          group.pct === 100 && group.totalQuantity > 0
                            ? "bg-emerald-500"
                            : "bg-sky-500"
                        )}
                        style={{ width: `${group.pct}%` }}
                      />
                    </div>
                    <span
                      className={cn(
                        "font-mono text-[11px] font-bold tabular-nums",
                        group.pct === 100 && group.totalQuantity > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-muted-foreground"
                      )}
                    >
                      {group.doneQuantity}/{group.totalQuantity}
                    </span>
                  </div>

                  <Link
                    href={`/brush-plans/preview?date=${encodeURIComponent(group.date)}`}
                    className="inline-flex h-8.5 shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/10 bg-white px-3.5 text-[11.5px] font-bold text-foreground transition-colors hover:border-black/20 hover:bg-black/[0.025] dark:border-white/12 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                  >
                    <Eye size={13} className="text-muted-foreground" />
                    <span>预览当天全部</span>
                  </Link>
                </div>
              </div>

              {/* 各店计划卡片 */}
              <div className="space-y-3">
                {group.items.map((plan) => {
                  const orderGroups = groupPlanItemsByOrder(plan.items);
                  const totalQuantity = plan.items.reduce(
                    (sum, item) => sum + Math.max(1, item.quantity || 1),
                    0
                  );
                  const doneQuantity = plan.items.reduce(
                    (sum, item) => sum + (item.done ? Math.max(1, item.quantity || 1) : 0),
                    0
                  );
                  const principal = plan.items.reduce(
                    (sum, item) =>
                      sum +
                      (typeof item.principal === "number" && Number.isFinite(item.principal)
                        ? item.principal * Math.max(1, item.quantity || 1)
                        : 0),
                    0
                  );
                  const pct =
                    totalQuantity > 0
                      ? Math.min(100, Math.round((doneQuantity / totalQuantity) * 100))
                      : 0;
                  const completed = isPlanCompleted(plan);

                  const platCounts = new Map<string, number>();
                  plan.items.forEach((item) => {
                    const plat = normalizePlatform(item.platform);
                    platCounts.set(plat, (platCounts.get(plat) || 0) + Math.max(1, item.quantity || 1));
                  });
                  const platformChips = Array.from(platCounts.entries())
                    .map(([platform, qty]) => ({ platform, qty }))
                    .sort((a, b) => comparePlatform(a.platform, b.platform));

                  const cleanNote = plan.note?.replace(/^\[DEMO_BRUSH\]\s*/i, "").trim();

                  return (
                    <article
                      key={plan.id}
                      className="flex flex-col overflow-hidden rounded-[24px] border border-black/8 bg-white/75 shadow-2xs transition-colors hover:border-black/14 dark:border-white/10 dark:bg-white/4 dark:hover:border-white/16 xl:flex-row"
                    >
                      {/* 左侧：店铺摘要 + 进度 + 操作栏 */}
                      <div className="flex w-full shrink-0 flex-col justify-between gap-3 border-b border-black/[0.055] p-4 dark:border-white/[0.065] sm:p-5 xl:w-[300px] xl:border-b-0 xl:border-r">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="truncate text-base font-black tracking-tight text-foreground sm:text-[17px]">
                                {plan.shopName || "通用店铺"}
                              </h3>
                              {plan.title && plan.title !== plan.shopName ? (
                                <p className="mt-0.5 truncate text-[11px] text-muted-foreground/80">
                                  {plan.title}
                                </p>
                              ) : null}
                            </div>
                            <span
                              className={cn(
                                "shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums",
                                completed
                                  ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                                  : doneQuantity > 0
                                    ? "bg-sky-500/12 text-sky-700 dark:text-sky-300"
                                    : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
                              )}
                            >
                              {completed
                                ? "已完成"
                                : doneQuantity > 0
                                  ? `${doneQuantity}/${totalQuantity}`
                                  : "待开始"}
                            </span>
                          </div>

                          <div className="mt-2.5 h-[3px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                            <div
                              className={cn(
                                "h-full rounded-full",
                                completed
                                  ? "bg-emerald-500"
                                  : doneQuantity > 0
                                    ? "bg-sky-500"
                                    : "bg-amber-500/50"
                              )}
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                            <span>
                              <strong className="font-bold text-foreground">
                                {orderGroups.length}
                              </strong>{" "}
                              <span className="font-sans">单</span>
                            </span>
                            <span className="opacity-35">·</span>
                            <span>
                              <strong className="font-bold text-foreground">{totalQuantity}</strong>{" "}
                              <span className="font-sans">份</span>
                            </span>
                            {principal > 0 ? (
                              <>
                                <span className="opacity-35">·</span>
                                <span>
                                  <span className="font-sans">本金</span> {formatMoney(principal)}
                                </span>
                              </>
                            ) : null}
                          </div>

                          {cleanNote ? (
                            <div className="mt-2.5 max-h-[84px] overflow-y-auto rounded-xl bg-amber-500/[0.08] px-2.5 py-2 text-[11px] leading-relaxed text-amber-700 no-scrollbar dark:text-amber-300">
                              {cleanNote}
                            </div>
                          ) : null}
                        </div>

                        {/* 统一极净操作栏 */}
                        <div className="flex items-center gap-1 pt-0.5">
                          <Link
                            href={`/brush-plans/share/${plan.id}`}
                            target="_blank"
                            title="预览对外分享页"
                            aria-label="预览对外分享页"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:border-black/16 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20"
                          >
                            <Eye size={13.5} />
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              const shareUrl = `${window.location.origin}/brush-plans/share/${plan.id}`;
                              void copyToClipboard(shareUrl).then((success) => {
                                if (success) showToast("分享链接已复制", "success");
                                else showToast("复制失败，请手动复制", "error");
                              });
                            }}
                            title="复制分享链接"
                            aria-label="复制分享链接"
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:border-black/16 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20"
                          >
                            <Share2 size={13.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCloneClick(plan)}
                            title="克隆计划到指定日期"
                            aria-label="克隆计划"
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:border-black/16 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20"
                          >
                            <Copy size={13.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEdit(plan)}
                            title="编辑计划"
                            aria-label="编辑计划"
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:border-black/16 hover:text-foreground dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20"
                          >
                            <Edit2 size={13.5} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(plan.id)}
                            title="删除计划"
                            aria-label="删除计划"
                            className="ml-auto inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-600 dark:border-white/10 dark:bg-white/[0.04] dark:hover:text-rose-400"
                          >
                            <Trash2 size={13.5} />
                          </button>
                        </div>
                      </div>

                      {/* 右侧：平台徽标 + 商品单组矩阵 */}
                      <div className="min-w-0 flex-1 p-4 sm:p-5">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-muted-foreground">
                            商品排单明细
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {platformChips.map((chip) => (
                              <span
                                key={chip.platform}
                                className="inline-flex items-center gap-1 rounded-full bg-black/[0.035] px-2 py-0.5 text-[10.5px] font-semibold text-foreground/85 dark:bg-white/[0.06]"
                              >
                                <Image
                                  src={getPlatformIcon(chip.platform)}
                                  alt={chip.platform}
                                  width={13}
                                  height={13}
                                  unoptimized
                                  className="rounded-[3px] object-contain"
                                />
                                <span>{chip.platform}</span>
                                <span className="font-mono text-[10px] font-bold tabular-nums text-muted-foreground">
                                  {chip.qty}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {orderGroups.map((orderGroup, index) => {
                            const leadItem = orderGroup.items[0];
                            const imageUrl = resolveImageUrl(leadItem.product?.image);
                            const orderQuantity = orderGroup.items.reduce(
                              (sum, item) => sum + Math.max(1, item.quantity || 1),
                              0
                            );
                            const groupPrincipal = orderGroup.items.reduce(
                              (sum, item) =>
                                sum +
                                (typeof item.principal === "number" &&
                                Number.isFinite(item.principal)
                                  ? item.principal * Math.max(1, item.quantity || 1)
                                  : 0),
                              0
                            );
                            const groupDone = orderGroup.items.every((item) => Boolean(item.done));
                            const leadPlat = normalizePlatform(leadItem.platform);
                            const displayLabel =
                              orderGroup.items.length > 1
                                ? `${orderGroup.items.length} 种物品`
                                : leadItem.searchKeyword ||
                                  leadItem.productName ||
                                  leadItem.product?.name ||
                                  "未设置";
                            const orderTitle = orderGroup.items
                              .map(
                                (item) =>
                                  `${item.productName || item.product?.name || "未命名"} ×${item.quantity || 1}`
                              )
                              .join(" / ");

                            return (
                              <div
                                key={`${plan.id}-order-${orderGroup.group}-${index}`}
                                title={`第 ${index + 1} 单：${orderTitle}\n关键词：${orderGroup.items.map((item) => item.searchKeyword || "无").join(" / ")}\n平台：${leadPlat}${groupPrincipal > 0 ? `\n预计本金：${formatMoney(groupPrincipal)}` : ""}${groupDone ? "\n状态：已完成" : ""}`}
                                className={cn(
                                  "inline-flex max-w-full items-center gap-2 rounded-full border p-1 pr-3 transition-colors",
                                  groupDone
                                    ? "border-emerald-500/25 bg-emerald-500/[0.06] dark:bg-emerald-500/[0.09]"
                                    : "border-black/[0.07] bg-white/85 hover:border-black/15 dark:border-white/10 dark:bg-white/[0.045] dark:hover:border-white/18"
                                )}
                              >
                                <div className="relative size-8 shrink-0 overflow-hidden rounded-full border border-black/[0.05] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                                  {imageUrl ? (
                                    <Image
                                      src={imageUrl}
                                      alt={displayLabel}
                                      fill
                                      unoptimized
                                      sizes="32px"
                                      className="object-cover"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-muted-foreground/35">
                                      <Package size={13} />
                                    </div>
                                  )}
                                </div>

                                <div className="min-w-0 max-w-[140px] sm:max-w-[168px]">
                                  <div className="flex items-center gap-1">
                                    <span className="truncate text-[11px] leading-tight font-bold text-foreground">
                                      {displayLabel}
                                    </span>
                                    {groupDone ? (
                                      <span className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                                        <Check size={9} strokeWidth={3.5} />
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[9.5px] leading-none tabular-nums text-muted-foreground">
                                    <Image
                                      src={getPlatformIcon(leadPlat)}
                                      alt={leadPlat}
                                      title={leadPlat}
                                      width={11}
                                      height={11}
                                      unoptimized
                                      className="shrink-0 rounded-[2px] object-contain"
                                    />
                                    <span className="font-sans">第{index + 1}单</span>
                                    <span className="font-bold text-sky-600 dark:text-sky-400">
                                      ×{orderQuantity}
                                    </span>
                                    {groupPrincipal > 0 ? (
                                      <span className="opacity-75">
                                        ¥{Math.round(groupPrincipal)}
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <PlanModal
        key={isModalOpen ? editingPlan?.id || "new" : "closed"}
        isOpen={isModalOpen}
        initialData={editingPlan}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSave}
      />

      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        message={confirmConfig.message}
        variant={confirmConfig.variant}
        onConfirm={confirmConfig.onConfirm}
        onClose={() => setConfirmConfig((prev) => ({ ...prev, isOpen: false }))}
      />

      <ClonePlanModal
        isOpen={isCloneModalOpen}
        plan={cloningPlan}
        availableShops={activeShippingAddresses}
        onClose={() => {
          setIsCloneModalOpen(false);
          setCloningPlan(null);
        }}
        onSuccess={applySavedPlan}
      />
    </div>
  );
}
