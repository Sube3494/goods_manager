"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarCheck,
  Check,
  ChevronDown,
  Download,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Tags,
  Upload,
  Wallet,
  X as ClearIcon,
} from "lucide-react";
import { endOfDay, isWithinInterval, parseISO, startOfDay } from "date-fns";
import { BackButton } from "@/components/ui/BackButton";
import { useToast } from "@/components/ui/Toast";
import { BrushOrderModal } from "@/components/BrushOrders/BrushOrderModal";
import { ImportModal } from "@/components/Goods/ImportModal";
import { BatchEditOrderModal } from "@/components/BrushOrders/BatchEditOrderModal";
import { BrushOrder, User as UserType } from "@/lib/types";
import { formatLocalDate, formatLocalDateTime, formatLocalMonth } from "@/lib/dateUtils";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { cn, getPlatformMeta } from "@/lib/utils";
import { ActionBar } from "@/components/ui/ActionBar";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { pinyinMatch } from "@/lib/pinyin";
import { useUser } from "@/hooks/useUser";
import { hasPermission, SessionUser } from "@/lib/permissions";
import { BrushDisplaySettings, getDisplayedMetrics } from "@/lib/brushDisplay";
import { isAddressDisabled } from "@/lib/addressBook";

const CARD_CLASS =
  "rounded-[28px] border border-black/8 bg-white/75 shadow-xs dark:border-white/10 dark:bg-white/4";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;
const PLATFORM_ORDER = ["美团", "京东", "淘宝", "抖店", "线下交易", "其他"] as const;

function normalizeZero(value: number): number {
  return Object.is(value, -0) || Math.abs(value) < 0.005 ? 0 : value;
}

function formatInt(value: number): string {
  return Math.round(Number(value || 0)).toLocaleString("zh-CN");
}

function formatMoney(value: number): string {
  const safe = normalizeZero(Number(value || 0));
  const formatted = Math.abs(safe).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${safe < 0 ? "-" : ""}¥${formatted}`;
}

function formatExpense(value: number): string {
  const safe = normalizeZero(Number(value || 0));
  if (safe === 0) return "¥0.00";
  const formatted = Math.abs(safe).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe > 0 ? `-¥${formatted}` : `+¥${formatted}`;
}

function splitMoneyParts(value: number): { intPart: string; decPart: string } {
  const safe = Math.abs(normalizeZero(Number(value || 0)));
  const [intPart, decPart] = safe
    .toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .split(".");
  return { intPart, decPart };
}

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

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-");
  if (!y || !m) return monthKey;
  return `${y}年${Number(m)}月`;
}

function getWeekdayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAYS[dt.getUTCDay()] || "";
}

function formatCleanNote(raw?: string | null): string {
  return String(raw || "").replace(/^\[DEMO_BRUSH\]\s*/i, "").trim();
}

function OrdersSkeleton() {
  return (
    <div
      className={cn(
        CARD_CLASS,
        "overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06] animate-pulse motion-reduce:animate-none"
      )}
    >
      <div className="h-12 bg-black/[0.025] dark:bg-white/[0.03]" />
      <div className="h-10 bg-black/[0.012] dark:bg-white/[0.015]" />
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3.5 px-5 py-3.5">
          <div className="size-5 rounded-full bg-muted/40" />
          <div className="size-10 rounded-xl bg-muted/40" />
          <div className="flex-1 space-y-2">
            <div className="h-3.5 w-52 max-w-[65%] rounded bg-muted/45" />
            <div className="h-2.5 w-32 rounded bg-muted/30" />
          </div>
          <div className="hidden h-4 w-20 rounded bg-muted/30 md:block" />
          <div className="hidden h-4 w-20 rounded bg-muted/30 md:block" />
          <div className="h-4 w-20 rounded bg-muted/40" />
        </div>
      ))}
    </div>
  );
}

export default function BrushOrdersPage() {
  const { showToast } = useToast();
  const { user, isLoading: userLoading } = useUser();
  const typedUser = user as unknown as UserType;
  const canBrush = hasPermission(user as SessionUser | null, "brush:manage");
  const canUseBrushSimulation = hasPermission(user as SessionUser | null, "brush:simulate");

  const [orders, setOrders] = useState<BrushOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<BrushOrder | null>(null);
  const [readOnly, setReadOnly] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState({ startDate: "", endDate: "" });
  const [selectedType, setSelectedType] = useState("全部");
  const [selectedShop, setSelectedShop] = useState("全部");

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isBatchEditModalOpen, setIsBatchEditModalOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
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

  const [displaySettings, setDisplaySettings] = useState<BrushDisplaySettings>({
    brushCommissionBoostEnabled: false,
  });
  const [expandedMonths, setExpandedMonths] = useState<string[]>([]);
  const [expandedDates, setExpandedDates] = useState<string[]>([]);
  const hasAutoExpandedRef = useRef(false);

  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [isErrorModalOpen, setIsErrorModalOpen] = useState(false);

  const todayKey = useMemo(() => formatLocalDate(new Date()), []);

  const toggleMonthExpansion = (month: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedMonths((prev) =>
      prev.includes(month) ? prev.filter((m) => m !== month) : [...prev, month]
    );
  };

  const toggleDateExpansion = (date: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setExpandedDates((prev) =>
      prev.includes(date) ? prev.filter((d) => d !== date) : [...prev, date]
    );
  };

  const hasActiveFilters = Boolean(
    searchQuery !== "" ||
      selectedType !== "全部" ||
      selectedShop !== "全部" ||
      dateRange.startDate !== "" ||
      dateRange.endDate !== ""
  );
  const showSimulatedValues =
    canUseBrushSimulation && Boolean(displaySettings.brushCommissionBoostEnabled);

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedType("全部");
    setSelectedShop("全部");
    setDateRange({ startDate: "", endDate: "" });
  };

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim();
    return orders
      .filter((o) => {
        const matchesSearch =
          !query ||
          pinyinMatch(o.id, query) ||
          pinyinMatch(o.type, query) ||
          pinyinMatch(o.note || "", query) ||
          pinyinMatch(o.platformOrderId || "", query) ||
          pinyinMatch(o.shopName || "", query) ||
          o.items.some((i) => i.product?.name && pinyinMatch(i.product.name, query));

        const matchesType =
          selectedType === "全部" || normalizePlatform(o.type) === selectedType || o.type === selectedType;

        const matchesShop = selectedShop === "全部" || o.shopName === selectedShop;

        let matchesDate = true;
        if (dateRange.startDate || dateRange.endDate) {
          const orderDate = typeof o.date === "string" ? parseISO(o.date) : o.date;
          const start = dateRange.startDate ? startOfDay(parseISO(dateRange.startDate)) : new Date(0);
          const end = dateRange.endDate
            ? endOfDay(parseISO(dateRange.endDate))
            : new Date(8640000000000000);
          matchesDate = isWithinInterval(orderDate, { start, end });
        }

        return matchesSearch && matchesType && matchesShop && matchesDate;
      })
      .sort((a, b) => {
        const timeA = typeof a.date === "string" ? new Date(a.date).getTime() : a.date.getTime();
        const timeB = typeof b.date === "string" ? new Date(b.date).getTime() : b.date.getTime();
        return timeB - timeA;
      });
  }, [dateRange.endDate, dateRange.startDate, orders, searchQuery, selectedShop, selectedType]);

  const allShopNames = useMemo(() => {
    const addressLabels =
      typedUser?.shippingAddresses?.filter((a) => !isAddressDisabled(a)).map((a) => a.label) || [];
    const existingOrderShops = orders.map((o) => o.shopName).filter(Boolean) as string[];
    return Array.from(new Set([...addressLabels, ...existingOrderShops])).sort((a, b) =>
      a.localeCompare(b, "zh-CN")
    );
  }, [orders, typedUser?.shippingAddresses]);

  const platformOptions = useMemo(() => {
    const set = new Set<string>(["美团", "淘宝", "京东", "抖店"]);
    orders.forEach((o) => {
      if (o.type?.trim()) set.add(normalizePlatform(o.type));
    });
    return [
      { value: "全部", label: "全部平台" },
      ...Array.from(set)
        .sort(comparePlatform)
        .map((p) => ({ value: p, label: p })),
    ];
  }, [orders]);

  const groupedOrders = useMemo(() => {
    const groups: {
      month: string;
      periodStats: {
        count: number;
        payment: number;
        received: number;
        diff: number;
        commission: number;
        expense: number;
      };
      days: {
        date: string;
        orders: (BrushOrder & { globalIndex: number })[];
        dailyStats: {
          count: number;
          payment: number;
          received: number;
          diff: number;
          commission: number;
          expense: number;
        };
      }[];
    }[] = [];

    const monthMap = new Map<string, (typeof groups)[number]>();

    filteredOrders.forEach((order) => {
      const monthStr = formatLocalMonth(order.date);
      const dateStr = formatLocalDate(order.date);

      let monthGroup = monthMap.get(monthStr);
      if (!monthGroup) {
        monthGroup = {
          month: monthStr,
          periodStats: { count: 0, payment: 0, received: 0, diff: 0, commission: 0, expense: 0 },
          days: [],
        };
        monthMap.set(monthStr, monthGroup);
        groups.push(monthGroup);
      }

      const displayed = getDisplayedMetrics(order, displaySettings, showSimulatedValues);
      const diff = displayed.payment - displayed.received;
      const expense = diff + displayed.commission;

      monthGroup.periodStats.count += 1;
      monthGroup.periodStats.payment += displayed.payment;
      monthGroup.periodStats.received += displayed.received;
      monthGroup.periodStats.diff += diff;
      monthGroup.periodStats.commission += displayed.commission;
      monthGroup.periodStats.expense += expense;

      let dayGroup = monthGroup.days.find((d) => d.date === dateStr);
      if (!dayGroup) {
        dayGroup = {
          date: dateStr,
          orders: [],
          dailyStats: { count: 0, payment: 0, received: 0, diff: 0, commission: 0, expense: 0 },
        };
        monthGroup.days.push(dayGroup);
      }

      dayGroup.orders.push(order as BrushOrder & { globalIndex: number });
      dayGroup.dailyStats.count += 1;
      dayGroup.dailyStats.payment += displayed.payment;
      dayGroup.dailyStats.received += displayed.received;
      dayGroup.dailyStats.diff += diff;
      dayGroup.dailyStats.commission += displayed.commission;
      dayGroup.dailyStats.expense += expense;
    });

    groups.forEach((monthGroup) => {
      monthGroup.days.sort((a, b) => b.date.localeCompare(a.date));
      monthGroup.days.forEach((dayGroup) => {
        dayGroup.orders.sort((a, b) => {
          const timeA = typeof a.date === "string" ? new Date(a.date).getTime() : a.date.getTime();
          const timeB = typeof b.date === "string" ? new Date(b.date).getTime() : b.date.getTime();
          return timeA - timeB;
        });
        dayGroup.orders.forEach((order, index) => {
          order.globalIndex = index + 1;
        });
      });
    });

    groups.sort((a, b) => b.month.localeCompare(a.month));
    return groups;
  }, [displaySettings, filteredOrders, showSimulatedValues]);

  // 首次加载完自动展开最新月份与最新一天（用户手动折叠后不干扰）
  useEffect(() => {
    if (hasAutoExpandedRef.current || groupedOrders.length === 0) return;
    hasAutoExpandedRef.current = true;
    const latestMonth = groupedOrders[0];
    setExpandedMonths([latestMonth.month]);
    if (latestMonth.days[0]) {
      setExpandedDates([latestMonth.days[0].date]);
    }
  }, [groupedOrders]);

  const stats = useMemo(() => {
    const totals = filteredOrders.reduce(
      (acc, curr) => {
        const displayed = getDisplayedMetrics(curr, displaySettings, showSimulatedValues);
        const diff = displayed.payment - displayed.received;
        return {
          count: acc.count + 1,
          payment: acc.payment + displayed.payment,
          received: acc.received + displayed.received,
          diff: acc.diff + diff,
          commission: acc.commission + displayed.commission,
          expense: acc.expense + diff + displayed.commission,
        };
      },
      { count: 0, payment: 0, received: 0, diff: 0, commission: 0, expense: 0 }
    );

    const recoveryRate = totals.payment > 0 ? (totals.received / totals.payment) * 100 : 0;
    const lossRate = totals.payment > 0 ? (totals.expense / totals.payment) * 100 : 0;
    const avgCost = totals.count > 0 ? totals.expense / totals.count : 0;
    const avgPayment = totals.count > 0 ? totals.payment / totals.count : 0;
    const avgCommission = totals.count > 0 ? totals.commission / totals.count : 0;
    const posDenom = Math.max(0, totals.diff) + Math.max(0, totals.commission);
    const diffShare = posDenom > 0 ? (Math.max(0, totals.diff) / posDenom) * 100 : 0;
    const commShare = posDenom > 0 ? (Math.max(0, totals.commission) / posDenom) * 100 : 0;

    return {
      ...totals,
      recoveryRate,
      lossRate,
      avgCost,
      avgPayment,
      avgCommission,
      diffShare,
      commShare,
    };
  }, [displaySettings, filteredOrders, showSimulatedValues]);

  const showToastRef = useRef(showToast);
  useEffect(() => {
    showToastRef.current = showToast;
  }, [showToast]);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/brush-orders?limit=100000", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setOrders(Array.isArray(data.data) ? data.data : []);
        if (data.displaySettings) {
          setDisplaySettings(data.displaySettings);
        }
      } else {
        showToastRef.current("加载刷单订单失败", "error");
      }
    } catch (error) {
      console.error("Failed to fetch brush orders:", error);
      showToastRef.current("加载失败", "error");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (userLoading) return;
    void fetchData();
  }, [fetchData, userLoading]);

  const handleCreate = () => {
    setEditingOrder(null);
    setReadOnly(false);
    setIsModalOpen(true);
  };

  const handleEdit = (order: BrushOrder) => {
    setEditingOrder(order);
    setReadOnly(!canBrush);
    setIsModalOpen(true);
  };

  const handleSave = async (data: Partial<BrushOrder>) => {
    try {
      const isEdit = Boolean(editingOrder);
      const url = isEdit ? `/api/brush-orders/${editingOrder!.id}` : "/api/brush-orders";
      const method = isEdit ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (res.ok) {
        void fetchData();
        showToast(isEdit ? "订单已更新" : "订单已创建", "success");
        setIsModalOpen(false);
      } else {
        const errorData = await res.json().catch(() => ({}));
        showToast(errorData.error || "保存失败", "error");
      }
    } catch (error) {
      console.error("Save failed:", error);
      showToast("网络错误", "error");
    }
  };

  const handleBatchDelete = async () => {
    const count = selectedIds.length;
    setConfirmConfig({
      isOpen: true,
      title: "批量删除订单",
      message: `确定要删除选中的 ${count} 个刷单订单吗？此操作不可恢复。`,
      variant: "danger",
      onConfirm: async () => {
        try {
          const res = await fetch("/api/brush-orders/batch", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids: selectedIds }),
          });
          if (res.ok) {
            showToast(`成功删除 ${count} 个记录`, "success");
            setSelectedIds([]);
            void fetchData();
            setConfirmConfig((prev) => ({ ...prev, isOpen: false }));
          } else {
            const errorData = await res.json().catch(() => ({}));
            showToast(errorData.error || "批量删除失败", "error");
          }
        } catch (error) {
          console.error("Batch delete failed:", error);
          showToast("网络错误", "error");
        }
      },
    });
  };

  const handleBatchEdit = async (data: {
    commission?: number;
    note?: string;
    type?: string;
    shopName?: string;
  }) => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/brush-orders/batch", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedIds, updates: data }),
      });
      if (res.ok) {
        showToast("批量修改成功", "success");
        setSelectedIds([]);
        void fetchData();
      } else {
        const errorData = await res.json().catch(() => ({}));
        showToast(errorData.error || "批量修改失败", "error");
      }
    } catch (error) {
      console.error("Batch edit failed:", error);
      showToast("网络错误", "error");
    } finally {
      setIsLoading(false);
      setIsBatchEditModalOpen(false);
    }
  };

  const toggleSelect = useCallback((id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  }, []);

  const toggleGroupSelect = useCallback((groupIds: string[], e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedIds((prev) => {
      const allSelected = groupIds.length > 0 && groupIds.every((id) => prev.includes(id));
      if (allSelected) {
        return prev.filter((id) => !groupIds.includes(id));
      }
      return Array.from(new Set([...prev, ...groupIds]));
    });
  }, []);

  const handleExport = useCallback(() => {
    if (filteredOrders.length === 0) {
      showToast("暂无数据可导出", "info");
      return;
    }

    const dataToExport = filteredOrders.map((o, index) => {
      const date = typeof o.date === "string" ? parseISO(o.date) : o.date;
      const formattedDate =
        date instanceof Date && !isNaN(date.getTime())
          ? formatLocalDate(date)
          : String(o.date);

      return {
        序号: index + 1,
        日期: formattedDate,
        类型: o.type,
        商品: o.items.map((i) => i.product?.name).join(", "),
        实付: o.paymentAmount,
        到手金额: o.receivedAmount,
        佣金: o.commission,
        备注: o.note,
      };
    });

    const runExport = async () => {
      try {
        const ExcelJS = (await import("exceljs")).default;
        const { saveAs } = await import("file-saver");

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet("刷单记录");

        if (dataToExport.length > 0) {
          const headers = Object.keys(dataToExport[0]);
          const headerRow = worksheet.addRow(headers);
          headerRow.font = { bold: true };

          dataToExport.forEach((data) => {
            worksheet.addRow(headers.map((h) => data[h as keyof typeof data]));
          });

          worksheet.eachRow((row) => {
            row.eachCell((cell) => {
              cell.font = { ...cell.font, name: "微软雅黑" };
            });
          });
        }

        const buffer = await workbook.xlsx.writeBuffer();
        const timestamp = formatLocalDate(new Date());
        saveAs(
          new Blob([buffer], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          }),
          `刷单记录_${timestamp}.xlsx`
        );
        showToast("导出成功", "success");
      } catch (error) {
        console.error("Export failed:", error);
        showToast("导出失败", "error");
      }
    };

    void runExport();
  }, [filteredOrders, showToast]);

  const handleImport = async (data: Record<string, unknown>[] | Record<string, unknown[]>) => {
    const rows = Array.isArray(data) ? data : [];
    const sheetName =
      rows.length > 0 && typeof rows[0]?.__sheetName === "string"
        ? String(rows[0].__sheetName)
        : "";

    if (rows.length === 0) {
      showToast("导入文件里没有可用数据", "info");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch("/api/brush-orders/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows, sheetName }),
      });
      const result = await res.json();
      if (res.ok) {
        if (result.failed > 0 && result.errors?.length > 0) {
          setImportErrors(result.errors);
          setIsErrorModalOpen(true);
        }
        const overwriteText =
          result.overwrittenCount > 0 ? `, 覆盖 ${result.overwrittenCount} 条` : "";
        showToast(
          `导入完成: 成功 ${result.success} 条, 失败 ${result.failed} 条${overwriteText}`
        );
        void fetchData();
      } else {
        showToast(result.error || "导入失败", "error");
      }
    } catch {
      showToast("系统错误", "error");
    } finally {
      setIsLoading(false);
    }
  };

  const heroExpenseParts = splitMoneyParts(stats.expense);

  if (userLoading) {
    return (
      <div className="space-y-4 sm:space-y-5">
        <div className="h-18 w-56 animate-pulse rounded-2xl bg-muted/35" />
        <div className={cn(CARD_CLASS, "h-36 animate-pulse")} />
        <OrdersSkeleton />
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24 sm:space-y-5">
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
              href="/brush-plans"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-[11.5px] font-bold text-muted-foreground transition-colors hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
            >
              <CalendarCheck size={12.5} className="text-amber-500" />
              <span>安排表</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-[30px]">
                  刷单订单
                </h1>
                {showSimulatedValues ? (
                  <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-700 dark:text-amber-300">
                    模拟展示口径
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-[13px]">
                按月与按日归档刷单流水、回款核对及佣金支出
              </p>
            </div>

            <button
              type="button"
              onClick={() => void fetchData()}
              disabled={isLoading}
              aria-label="刷新刷单订单"
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:text-foreground disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] sm:hidden"
            >
              <RefreshCw size={14} className={cn(isLoading && "animate-spin")} />
            </button>
          </div>

          {canBrush ? (
            <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-2">
              <button
                type="button"
                onClick={() => setIsImportModalOpen(true)}
                className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:border-black/15 hover:bg-black/[0.02] active:scale-[0.98] dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] sm:px-4"
              >
                <Upload size={13.5} className="shrink-0 text-muted-foreground" />
                <span className="truncate">导入</span>
              </button>
              <button
                type="button"
                onClick={handleExport}
                disabled={filteredOrders.length === 0}
                className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-black/8 bg-white px-3 text-xs font-bold text-foreground transition-colors hover:border-black/15 hover:bg-black/[0.02] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 dark:hover:bg-white/[0.07] sm:px-4"
              >
                <Download size={13.5} className="shrink-0 text-muted-foreground" />
                <span className="truncate">导出</span>
              </button>
              <button
                type="button"
                onClick={handleCreate}
                className="inline-flex h-9.5 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground shadow-sm shadow-primary/20 transition-opacity hover:opacity-92 active:scale-[0.98] sm:px-4.5"
              >
                <Plus size={14.5} className="shrink-0" />
                <span className="truncate sm:hidden">录单</span>
                <span className="hidden truncate sm:inline">新建刷单</span>
              </button>
              <button
                type="button"
                onClick={() => void fetchData()}
                disabled={isLoading}
                title="刷新数据"
                aria-label="刷新刷单订单"
                className="hidden h-9.5 w-9.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 bg-white text-muted-foreground transition-colors hover:border-black/15 hover:text-foreground disabled:opacity-45 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20 sm:inline-flex"
              >
                <RefreshCw size={14} className={cn(isLoading && "animate-spin")} />
              </button>
            </div>
          ) : null}
        </div>
      </header>

      {/* 2. 旗舰「流水概况」Hero 卡片 */}
      <section className={cn(CARD_CLASS, "relative overflow-hidden p-4.5 sm:p-5 lg:p-6")}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-clip rounded-[inherit]"
        >
          <div className="absolute -left-16 -top-16 h-48 w-72 rounded-full bg-rose-500/[0.055] blur-3xl dark:bg-rose-500/[0.10]" />
          <div className="absolute -right-20 -top-20 h-48 w-60 rounded-full bg-sky-500/[0.045] blur-3xl dark:bg-sky-400/[0.075]" />
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-5.5 w-5.5 items-center justify-center rounded-md bg-rose-500/12 text-rose-600 dark:text-rose-400">
              <Wallet className="h-3.5 w-3.5" />
            </span>
            <span className="text-[11px] font-black tracking-[0.14em] text-muted-foreground">
              流水概况
            </span>
            <span className="rounded-full border border-black/6 bg-black/[0.025] px-2.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground dark:border-white/8 dark:bg-white/[0.045]">
              {hasActiveFilters
                ? `已筛出 ${formatInt(stats.count)} / ${formatInt(orders.length)} 单`
                : `共 ${formatInt(stats.count)} 单 · ${groupedOrders.length} 个月`}
            </span>
          </div>
        </div>

        <div className="relative z-10 mt-3.5 grid gap-4 xl:grid-cols-[minmax(280px,auto)_minmax(0,1fr)] xl:items-center xl:gap-6">
          {/* 左侧超大综合支出主值 */}
          <div className="min-w-0 xl:min-w-[290px] xl:border-r xl:border-black/6 xl:pr-6 dark:xl:border-white/8">
            <div className="text-[11px] font-semibold text-muted-foreground/85">
              {hasActiveFilters ? "当前筛选综合支出" : "累计综合支出"}
            </div>
            <div className="mt-1 flex items-baseline font-mono tabular-nums">
              <span
                className={cn(
                  "mr-1 text-xl font-bold sm:text-2xl",
                  stats.expense > 0
                    ? "text-rose-500 dark:text-rose-400"
                    : stats.expense < 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-muted-foreground/70"
                )}
              >
                {stats.expense > 0 ? "-¥" : stats.expense < 0 ? "+¥" : "¥"}
              </span>
              <span
                className={cn(
                  "text-[34px] leading-none font-black tracking-[-0.03em] sm:text-[42px]",
                  stats.expense > 0
                    ? "text-rose-600 dark:text-rose-400"
                    : stats.expense < 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-foreground"
                )}
              >
                {heroExpenseParts.intPart}
              </span>
              <span
                className={cn(
                  "text-xl font-bold sm:text-2xl",
                  stats.expense > 0
                    ? "text-rose-500/70 dark:text-rose-400/70"
                    : "text-muted-foreground/60"
                )}
              >
                .{heroExpenseParts.decPart}
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 font-bold text-rose-600 dark:text-rose-400">
                <span className="font-sans text-[10px] font-medium opacity-85">损耗率</span>
                {stats.lossRate.toFixed(1)}%
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-black/6 bg-black/[0.025] px-2 py-0.5 text-muted-foreground dark:border-white/8 dark:bg-white/[0.04]">
                <span className="font-sans text-[10px]">单均</span>
                <strong className="font-bold text-foreground">{formatMoney(stats.avgCost)}</strong>
              </span>
            </div>
          </div>

          {/* 右侧 4 要素通透渐变流水面板 */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-black/6 bg-gradient-to-b from-black/[0.015] to-black/[0.03] p-3.5 dark:border-white/8 dark:from-white/[0.028] dark:to-white/[0.01] sm:grid-cols-4 sm:gap-4 sm:p-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-muted-foreground">
                <span className="truncate">总实付</span>
                <span className="hidden rounded-md bg-sky-500/12 px-1.5 py-px font-mono text-[9px] font-bold text-sky-700 dark:text-sky-300 2xl:inline-flex">
                  {formatInt(stats.count)}单
                </span>
              </div>
              <div className="mt-1.5 truncate font-mono text-base leading-tight font-black tabular-nums text-foreground sm:text-lg lg:text-xl">
                {formatMoney(stats.payment)}
              </div>
              <div className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8">
                <div
                  className={cn(
                    "h-full rounded-full bg-sky-500/75",
                    stats.payment > 0 ? "w-full" : "w-0"
                  )}
                />
              </div>
              <div className="mt-1.5 truncate font-mono text-[10px] tabular-nums text-muted-foreground/80">
                笔均 {formatMoney(stats.avgPayment)}
              </div>
            </div>

            <div className="min-w-0 border-l border-black/6 pl-3 dark:border-white/7 sm:pl-4">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-muted-foreground">
                <span className="truncate">总到手</span>
                {stats.payment > 0 ? (
                  <span className="rounded-md bg-emerald-500/12 px-1 py-px font-mono text-[9px] font-bold text-emerald-700 dark:text-emerald-400">
                    {stats.recoveryRate.toFixed(1)}%
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 truncate font-mono text-base leading-tight font-black tabular-nums text-emerald-600 dark:text-emerald-400 sm:text-lg lg:text-xl">
                {formatMoney(stats.received)}
              </div>
              <div className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8">
                <div
                  className="h-full rounded-full bg-emerald-500/75"
                  style={{ width: `${Math.min(100, Math.max(0, stats.recoveryRate))}%` }}
                />
              </div>
              <div className="mt-1.5 truncate text-[10px] text-muted-foreground/80">
                平台结算回款
              </div>
            </div>

            <div className="min-w-0 border-t border-black/6 pt-2.5 dark:border-white/7 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-muted-foreground">
                <span className="truncate">平台差额</span>
                {stats.count > 0 ? (
                  <span className="rounded-md bg-teal-500/12 px-1 py-px font-mono text-[9px] font-bold text-teal-700 dark:text-teal-300">
                    {stats.diffShare.toFixed(0)}%
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 truncate font-mono text-base leading-tight font-black tabular-nums text-teal-600 dark:text-teal-400 sm:text-lg lg:text-xl">
                {formatMoney(stats.diff)}
              </div>
              <div className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8">
                <div
                  className="h-full rounded-full bg-teal-500/80"
                  style={{ width: `${Math.min(100, stats.diffShare)}%` }}
                />
              </div>
              <div className="mt-1.5 truncate text-[10px] text-muted-foreground/80">
                实付减到手
              </div>
            </div>

            <div className="min-w-0 border-l border-t border-black/6 pl-3 pt-2.5 dark:border-white/7 sm:border-t-0 sm:pl-4 sm:pt-0">
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-muted-foreground">
                <span className="truncate">总佣金</span>
                {stats.count > 0 ? (
                  <span className="rounded-md bg-amber-500/12 px-1 py-px font-mono text-[9px] font-bold text-amber-700 dark:text-amber-300">
                    {stats.commShare.toFixed(0)}%
                  </span>
                ) : null}
              </div>
              <div className="mt-1.5 truncate font-mono text-base leading-tight font-black tabular-nums text-amber-600 dark:text-amber-400 sm:text-lg lg:text-xl">
                {formatMoney(stats.commission)}
              </div>
              <div className="mt-2 h-[2px] w-full overflow-hidden rounded-full bg-black/6 dark:bg-white/8">
                <div
                  className="h-full rounded-full bg-amber-500/80"
                  style={{ width: `${Math.min(100, stats.commShare)}%` }}
                />
              </div>
              <div className="mt-1.5 truncate font-mono text-[10px] tabular-nums text-muted-foreground/80">
                单均 {formatMoney(stats.avgCommission)}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. 紧凑筛选控制栏 */}
      <section className={cn(CARD_CLASS, "p-3 sm:px-4 sm:py-3.5")}>
        <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:grid-cols-[minmax(0,1.45fr)_minmax(220px,1fr)_144px_156px]">
          {/* 搜索框（支持拼音） */}
          <div className="col-span-2 flex h-9.5 items-center gap-2.5 rounded-full border border-black/8 bg-white px-4 focus-within:border-primary/35 dark:border-white/10 dark:bg-white/[0.04] lg:col-span-1">
            <Search size={15} className="shrink-0 text-muted-foreground" />
            <input
              type="text"
              placeholder="搜索商品、店铺、单号、备注（支持拼音）..."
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
                <ClearIcon size={14} />
              </button>
            ) : null}
          </div>

          {/* 日期范围选择器 */}
          <div className="col-span-2 h-9.5 min-w-0 lg:col-span-1">
            <DateRangePicker
              startDate={dateRange.startDate}
              endDate={dateRange.endDate}
              onChange={setDateRange}
              placeholder="全部日期"
              className="h-full w-full"
              triggerClassName="h-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
            />
          </div>

          {/* 平台筛选 */}
          <CustomSelect
            value={selectedType}
            onChange={setSelectedType}
            options={platformOptions}
            matchTriggerWidth={false}
            className="h-9.5 w-full"
            triggerClassName="h-full w-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
          />

          {/* 店铺筛选 */}
          <CustomSelect
            value={selectedShop}
            onChange={setSelectedShop}
            options={[
              { value: "全部", label: "全部店铺" },
              ...allShopNames.map((name) => ({ value: name, label: name })),
            ]}
            matchTriggerWidth={false}
            className="h-9.5 w-full"
            triggerClassName="h-full w-full rounded-full border border-black/8 bg-white px-3.5 text-xs font-bold shadow-none dark:border-white/10 dark:bg-white/[0.04]"
          />
        </div>
      </section>

      {/* 4. 订单分组列表（PC 表格 / 移动端卡片） */}
      {isLoading ? (
        <OrdersSkeleton />
      ) : filteredOrders.length === 0 ? (
        <div
          className={cn(
            CARD_CLASS,
            "flex flex-col items-center justify-center gap-3 px-6 py-20 text-center"
          )}
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted/30 text-muted-foreground/40">
            <ShoppingBag size={28} />
          </div>
          <h3 className="text-base font-black text-foreground">
            {orders.length === 0 ? "暂无刷单记录" : "没有找到匹配的刷单订单"}
          </h3>
          <p className="max-w-sm text-xs text-muted-foreground">
            {orders.length === 0
              ? "点击「新建刷单」录入第一笔补单记录，或通过右上角「导入」批量导入。"
              : "试试更换关键词、日期范围、平台、店铺或状态筛选。"}
          </p>
          {orders.length === 0 && canBrush ? (
            <button
              type="button"
              onClick={handleCreate}
              className="mt-1 inline-flex h-9.5 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground"
            >
              <Plus size={14} />
              <span>新建刷单</span>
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
        <>
          {/* PC 端极净实底分组表格（isolate overflow-hidden 防圆角阴影溢出） */}
          <section className={cn(CARD_CLASS, "isolate hidden overflow-hidden md:block")}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] border-collapse text-left">
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {groupedOrders.map((monthGroup) => {
                    const monthIds = monthGroup.days.flatMap((d) => d.orders.map((o) => o.id));
                    const isMonthAllSelected =
                      monthIds.length > 0 && monthIds.every((id) => selectedIds.includes(id));
                    const isMonthExpanded = expandedMonths.includes(monthGroup.month);

                    return (
                      <Fragment key={monthGroup.month}>
                        {/* 月份头（纯实底无 backdrop-blur） */}
                        <tr
                          onClick={(e) => toggleMonthExpansion(monthGroup.month, e)}
                          className="cursor-pointer bg-slate-50/95 transition-colors hover:bg-slate-100/90 dark:bg-[#141a26] dark:hover:bg-[#192130]"
                        >
                          <td className="w-12 px-4 py-3" onClick={(e) => e.stopPropagation()}>
                            <div className="flex justify-center">
                              <button
                                type="button"
                                onClick={(e) => toggleGroupSelect(monthIds, e)}
                                title="全选本月订单"
                                aria-label={`全选 ${monthGroup.month} 订单`}
                                className={cn(
                                  "flex size-5 cursor-pointer items-center justify-center rounded-full border-2 transition-colors",
                                  isMonthAllSelected
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-muted-foreground/35 bg-white hover:border-foreground/60 dark:bg-[#0d121c]"
                                )}
                              >
                                {isMonthAllSelected ? <Check size={11} strokeWidth={3.5} /> : null}
                              </button>
                            </div>
                          </td>
                          <td colSpan={3} className="px-3 py-3">
                            <div className="flex items-center gap-2.5">
                              <span
                                className={cn(
                                  "inline-flex size-6 items-center justify-center rounded-lg border border-black/8 bg-white text-muted-foreground transition-transform duration-150 dark:border-white/10 dark:bg-white/[0.06]",
                                  !isMonthExpanded && "-rotate-90"
                                )}
                              >
                                <ChevronDown size={13} />
                              </span>
                              <span className="font-mono text-sm font-black tracking-tight tabular-nums text-foreground">
                                {formatMonthLabel(monthGroup.month)}
                              </span>
                              <span className="rounded-full bg-sky-500/12 px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-sky-700 dark:text-sky-300">
                                {formatInt(monthGroup.periodStats.count)} 单
                              </span>
                              <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
                                {monthGroup.days.length} 天
                              </span>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-bold tabular-nums text-foreground">
                            <span className="mr-1.5 font-sans text-[10px] font-medium text-muted-foreground">
                              实付
                            </span>
                            {formatMoney(monthGroup.periodStats.payment)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                            <span className="mr-1.5 font-sans text-[10px] font-medium opacity-75">
                              到手
                            </span>
                            {formatMoney(monthGroup.periodStats.received)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-bold tabular-nums text-teal-600 dark:text-teal-400">
                            <span className="mr-1.5 font-sans text-[10px] font-medium opacity-75">
                              差额
                            </span>
                            {formatMoney(monthGroup.periodStats.diff)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-bold tabular-nums text-amber-600 dark:text-amber-400">
                            <span className="mr-1.5 font-sans text-[10px] font-medium opacity-75">
                              佣金
                            </span>
                            {formatMoney(monthGroup.periodStats.commission)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-xs font-black tabular-nums text-rose-600 dark:text-rose-400">
                            {formatExpense(monthGroup.periodStats.expense)}
                          </td>
                          <td className="px-4 py-3" />
                        </tr>

                        {isMonthExpanded &&
                          monthGroup.days.map((dayGroup) => {
                            const dayIds = dayGroup.orders.map((o) => o.id);
                            const isDayAllSelected =
                              dayIds.length > 0 && dayIds.every((id) => selectedIds.includes(id));
                            const isDayExpanded = expandedDates.includes(dayGroup.date);
                            const isToday = dayGroup.date === todayKey;
                            const weekday = getWeekdayLabel(dayGroup.date);

                            return (
                              <Fragment key={dayGroup.date}>
                                {/* 日期分组头 */}
                                <tr
                                  onClick={(e) => toggleDateExpansion(dayGroup.date, e)}
                                  className="cursor-pointer bg-white transition-colors hover:bg-black/[0.02] dark:bg-[#0f141f] dark:hover:bg-white/[0.03]"
                                >
                                  <td
                                    className="w-12 px-4 py-2.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="flex justify-center">
                                      <button
                                        type="button"
                                        onClick={(e) => toggleGroupSelect(dayIds, e)}
                                        title="全选本日订单"
                                        aria-label={`全选 ${dayGroup.date} 订单`}
                                        className={cn(
                                          "flex size-4.5 cursor-pointer items-center justify-center rounded-full border-2 transition-colors",
                                          isDayAllSelected
                                            ? "border-foreground bg-foreground text-background"
                                            : "border-muted-foreground/30 hover:border-foreground/60"
                                        )}
                                      >
                                        {isDayAllSelected ? (
                                          <Check size={10} strokeWidth={3.5} />
                                        ) : null}
                                      </button>
                                    </div>
                                  </td>
                                  <td colSpan={3} className="py-2.5 pl-7 pr-3">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={cn(
                                          "inline-flex size-5 items-center justify-center rounded-md border border-black/8 bg-black/[0.02] text-muted-foreground transition-transform duration-150 dark:border-white/10 dark:bg-white/[0.04]",
                                          !isDayExpanded && "-rotate-90"
                                        )}
                                      >
                                        <ChevronDown size={11} />
                                      </span>
                                      <span className="font-mono text-xs font-bold tabular-nums text-foreground">
                                        {dayGroup.date}
                                      </span>
                                      {weekday ? (
                                        <span className="text-[11px] text-muted-foreground">
                                          {weekday}
                                        </span>
                                      ) : null}
                                      {isToday ? (
                                        <span className="rounded-full bg-sky-500/14 px-2 py-px text-[9.5px] font-bold text-sky-700 dark:text-sky-300">
                                          今天
                                        </span>
                                      ) : null}
                                      <span className="rounded-full bg-black/[0.045] px-2 py-px font-mono text-[10px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.07]">
                                        {formatInt(dayGroup.dailyStats.count)} 单
                                      </span>
                                    </div>
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11.5px] font-semibold tabular-nums text-foreground/90">
                                    {formatMoney(dayGroup.dailyStats.payment)}
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11.5px] font-semibold tabular-nums text-emerald-600/90 dark:text-emerald-400/90">
                                    {formatMoney(dayGroup.dailyStats.received)}
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11.5px] font-semibold tabular-nums text-teal-600/90 dark:text-teal-400/90">
                                    {formatMoney(dayGroup.dailyStats.diff)}
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11.5px] font-semibold tabular-nums text-amber-600/90 dark:text-amber-400/90">
                                    {formatMoney(dayGroup.dailyStats.commission)}
                                  </td>
                                  <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11.5px] font-bold tabular-nums text-rose-600 dark:text-rose-400">
                                    {formatExpense(dayGroup.dailyStats.expense)}
                                  </td>
                                  <td className="px-4 py-2.5" />
                                </tr>

                                {isDayExpanded ? (
                                  <>
                                    <tr className="bg-black/[0.018] text-[10.5px] font-bold text-muted-foreground dark:bg-white/[0.022]">
                                      <th className="w-12 px-4 py-2" />
                                      <th className="w-11 px-2 py-2 text-center">#</th>
                                      <th className="px-3 py-2 text-left">商品 / 平台与店铺</th>
                                      <th className="w-18 whitespace-nowrap px-3 py-2 text-center">
                                        时间
                                      </th>
                                      <th className="w-26 whitespace-nowrap px-4 py-2 text-right">
                                        实付
                                      </th>
                                      <th className="w-26 whitespace-nowrap px-4 py-2 text-right text-emerald-600 dark:text-emerald-400">
                                        到手
                                      </th>
                                      <th className="w-24 whitespace-nowrap px-4 py-2 text-right text-teal-600 dark:text-teal-400">
                                        差额
                                      </th>
                                      <th className="w-24 whitespace-nowrap px-4 py-2 text-right text-amber-600 dark:text-amber-400">
                                        佣金
                                      </th>
                                      <th className="w-26 whitespace-nowrap px-4 py-2 text-right text-rose-600 dark:text-rose-400">
                                        支出
                                      </th>
                                      <th className="w-36 whitespace-nowrap px-4 py-2 text-left">
                                        备注
                                      </th>
                                    </tr>
                                    {dayGroup.orders.map((order) => {
                                      const displayed = getDisplayedMetrics(
                                        order,
                                        displaySettings,
                                        showSimulatedValues
                                      );
                                      const diff = displayed.payment - displayed.received;
                                      const expense = diff + displayed.commission;
                                      const isSelected = selectedIds.includes(order.id);
                                      const plat = normalizePlatform(order.type);
                                      const cleanNote = formatCleanNote(order.note);
                                      const primaryProduct = order.items[0]?.product;

                                      return (
                                        <tr
                                          key={order.id}
                                          onClick={() => handleEdit(order)}
                                          className={cn(
                                            "cursor-pointer transition-colors",
                                            isSelected
                                              ? "bg-black/[0.045] dark:bg-white/[0.075]"
                                              : "hover:bg-black/[0.02] dark:hover:bg-white/[0.028]"
                                          )}
                                        >
                                          <td
                                            className="px-4 py-3"
                                            onClick={(e) => e.stopPropagation()}
                                          >
                                            <div className="flex justify-center">
                                              <button
                                                type="button"
                                                onClick={() => toggleSelect(order.id)}
                                                aria-label="选择订单"
                                                className={cn(
                                                  "flex size-4.5 cursor-pointer items-center justify-center rounded-full border-2 transition-colors",
                                                  isSelected
                                                    ? "border-foreground bg-foreground text-background"
                                                    : "border-muted-foreground/30 hover:border-foreground/60"
                                                )}
                                              >
                                                {isSelected ? (
                                                  <Check size={10} strokeWidth={3.5} />
                                                ) : null}
                                              </button>
                                            </div>
                                          </td>
                                          <td className="px-2 py-3 text-center font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground/55">
                                            {String(order.globalIndex).padStart(2, "0")}
                                          </td>
                                          <td className="max-w-[340px] px-3 py-3">
                                            <div className="flex min-w-0 items-center gap-3">
                                              {/* 纯净商品缩略图（不叠加角标遮挡） */}
                                              <div className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                                                {primaryProduct?.image ? (
                                                  <Image
                                                    src={primaryProduct.image}
                                                    alt={primaryProduct.name || "商品"}
                                                    fill
                                                    unoptimized
                                                    sizes="40px"
                                                    className="object-cover"
                                                  />
                                                ) : (
                                                  <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
                                                    <ShoppingBag size={15} />
                                                  </div>
                                                )}
                                              </div>

                                              <div className="min-w-0 flex-1">
                                                <p
                                                  title={order.items
                                                    .map(
                                                      (i) =>
                                                        `${i.product?.name || "未命名"} ×${i.quantity || 1}`
                                                    )
                                                    .join("\n")}
                                                  className="truncate text-[13px] font-semibold text-foreground"
                                                >
                                                  {primaryProduct?.name || "未绑定商品"}
                                                  {order.items.length > 1 ? (
                                                    <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                                                      等{order.items.length}款
                                                    </span>
                                                  ) : order.items[0]?.quantity > 1 ? (
                                                    <span className="ml-1 font-mono text-[11px] font-semibold text-muted-foreground">
                                                      ×{order.items[0].quantity}
                                                    </span>
                                                  ) : null}
                                                </p>

                                                {/* 次行：平台 Logo 在店铺前面 */}
                                                <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-muted-foreground">
                                                  <Image
                                                    src={getPlatformIcon(plat)}
                                                    alt={plat}
                                                    title={plat}
                                                    width={14}
                                                    height={14}
                                                    unoptimized
                                                    className="shrink-0 rounded-[3px] object-contain"
                                                  />
                                                  {order.shopName ? (
                                                    <span className="max-w-[112px] truncate rounded-md bg-black/[0.045] px-1.5 py-px font-medium text-foreground/80 dark:bg-white/[0.065]">
                                                      {order.shopName}
                                                    </span>
                                                  ) : (
                                                    <span className="text-muted-foreground/60">
                                                      {plat}
                                                    </span>
                                                  )}
                                                  {order.platformOrderId ? (
                                                    <span className="hidden truncate font-mono text-[10px] opacity-65 tabular-nums lg:inline">
                                                      {order.platformOrderId}
                                                    </span>
                                                  ) : null}
                                                </div>
                                              </div>
                                            </div>
                                          </td>
                                          <td className="whitespace-nowrap px-3 py-3 text-center font-mono text-xs tabular-nums text-muted-foreground">
                                            {formatLocalDateTime(order.date).substring(11, 16)}
                                          </td>
                                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[12.5px] font-semibold tabular-nums text-foreground">
                                            {formatMoney(displayed.payment)}
                                          </td>
                                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[12.5px] font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                                            {formatMoney(displayed.received)}
                                          </td>
                                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[12px] font-medium tabular-nums text-teal-600 dark:text-teal-400">
                                            {formatMoney(diff)}
                                          </td>
                                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[12px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                                            {formatMoney(displayed.commission)}
                                          </td>
                                          <td
                                            className={cn(
                                              "whitespace-nowrap px-4 py-3 text-right font-mono text-[12.5px] font-black tabular-nums",
                                              expense > 0
                                                ? "text-rose-600 dark:text-rose-400"
                                                : expense < 0
                                                  ? "text-emerald-600 dark:text-emerald-400"
                                                  : "text-foreground"
                                            )}
                                          >
                                            {formatExpense(expense)}
                                          </td>
                                          <td className="max-w-[160px] px-4 py-3 text-left">
                                            <p
                                              title={cleanNote || undefined}
                                              className="truncate text-[11px] text-muted-foreground"
                                            >
                                              {cleanNote || "—"}
                                            </p>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </>
                                ) : null}
                              </Fragment>
                            );
                          })}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* 移动端精修卡片分组（实底无 backdrop-blur 卡顿、无 scale-90 发虚） */}
          <div className="space-y-3 md:hidden">
            {groupedOrders.map((monthGroup) => {
              const monthIds = monthGroup.days.flatMap((d) => d.orders.map((o) => o.id));
              const isMonthAllSelected =
                monthIds.length > 0 && monthIds.every((id) => selectedIds.includes(id));
              const isMonthExpanded = expandedMonths.includes(monthGroup.month);

              return (
                <section key={monthGroup.month} className={cn(CARD_CLASS, "overflow-hidden")}>
                  {/* 月份头 */}
                  <div
                    onClick={(e) => toggleMonthExpansion(monthGroup.month, e)}
                    className="flex cursor-pointer items-center justify-between gap-2 bg-slate-50/90 px-3.5 py-3 dark:bg-[#141a26]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => toggleGroupSelect(monthIds, e)}
                        aria-label={`全选 ${monthGroup.month}`}
                        className={cn(
                          "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition-colors",
                          isMonthAllSelected
                            ? "border-foreground bg-foreground text-background"
                            : "border-muted-foreground/35 bg-white dark:bg-[#0d121c]"
                        )}
                      >
                        {isMonthAllSelected ? <Check size={11} strokeWidth={3.5} /> : null}
                      </button>
                      <ChevronDown
                        size={15}
                        className={cn(
                          "shrink-0 text-muted-foreground transition-transform duration-150",
                          !isMonthExpanded && "-rotate-90"
                        )}
                      />
                      <span className="truncate font-mono text-[13px] font-black tabular-nums text-foreground">
                        {formatMonthLabel(monthGroup.month)}
                      </span>
                      <span className="shrink-0 rounded-full bg-sky-500/12 px-1.5 py-px font-mono text-[10px] font-bold tabular-nums text-sky-700 dark:text-sky-300">
                        {formatInt(monthGroup.periodStats.count)}单
                      </span>
                    </div>

                    <div className="shrink-0 text-right font-mono leading-tight tabular-nums">
                      <div className="text-[12px] font-black text-rose-600 dark:text-rose-400">
                        {formatExpense(monthGroup.periodStats.expense)}
                      </div>
                      <div className="mt-0.5 text-[10px] text-muted-foreground">
                        实付 {formatMoney(monthGroup.periodStats.payment)}
                      </div>
                    </div>
                  </div>

                  {isMonthExpanded ? (
                    <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                      {monthGroup.days.map((dayGroup) => {
                        const dayIds = dayGroup.orders.map((o) => o.id);
                        const isDayAllSelected =
                          dayIds.length > 0 && dayIds.every((id) => selectedIds.includes(id));
                        const isDayExpanded = expandedDates.includes(dayGroup.date);
                        const isToday = dayGroup.date === todayKey;

                        return (
                          <div key={dayGroup.date}>
                            <div
                              onClick={(e) => toggleDateExpansion(dayGroup.date, e)}
                              className="flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <button
                                  type="button"
                                  onClick={(e) => toggleGroupSelect(dayIds, e)}
                                  aria-label={`全选 ${dayGroup.date}`}
                                  className={cn(
                                    "flex size-4.5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition-colors",
                                    isDayAllSelected
                                      ? "border-foreground bg-foreground text-background"
                                      : "border-muted-foreground/30"
                                  )}
                                >
                                  {isDayAllSelected ? <Check size={10} strokeWidth={3.5} /> : null}
                                </button>
                                <ChevronDown
                                  size={13}
                                  className={cn(
                                    "shrink-0 text-muted-foreground transition-transform duration-150",
                                    !isDayExpanded && "-rotate-90"
                                  )}
                                />
                                <span className="font-mono text-xs font-bold tabular-nums text-foreground">
                                  {dayGroup.date.slice(5)}
                                </span>
                                <span className="text-[10.5px] text-muted-foreground">
                                  {getWeekdayLabel(dayGroup.date)}
                                </span>
                                {isToday ? (
                                  <span className="rounded-full bg-sky-500/14 px-1.5 py-px text-[9px] font-bold text-sky-700 dark:text-sky-300">
                                    今
                                  </span>
                                ) : null}
                                <span className="rounded-full bg-black/[0.045] px-1.5 py-px font-mono text-[10px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.07]">
                                  {formatInt(dayGroup.dailyStats.count)}
                                </span>
                              </div>

                              <div className="flex shrink-0 items-baseline gap-2 font-mono text-[11px] tabular-nums">
                                <span className="text-muted-foreground">
                                  {formatMoney(dayGroup.dailyStats.payment)}
                                </span>
                                <span className="font-bold text-rose-600 dark:text-rose-400">
                                  {formatExpense(dayGroup.dailyStats.expense)}
                                </span>
                              </div>
                            </div>

                            {isDayExpanded ? (
                              <div className="divide-y divide-black/[0.04] bg-black/[0.012] dark:divide-white/[0.045] dark:bg-white/[0.015]">
                                {dayGroup.orders.map((order) => {
                                  const displayed = getDisplayedMetrics(
                                    order,
                                    displaySettings,
                                    showSimulatedValues
                                  );
                                  const diff = displayed.payment - displayed.received;
                                  const expense = diff + displayed.commission;
                                  const isSelected = selectedIds.includes(order.id);
                                  const plat = normalizePlatform(order.type);
                                  const cleanNote = formatCleanNote(order.note);
                                  const primaryProduct = order.items[0]?.product;

                                  return (
                                    <div
                                      key={order.id}
                                      onClick={() => handleEdit(order)}
                                      className={cn(
                                        "cursor-pointer px-3.5 py-3 transition-colors active:bg-black/[0.03] dark:active:bg-white/[0.04]",
                                        isSelected && "bg-black/[0.04] dark:bg-white/[0.07]"
                                      )}
                                    >
                                      <div className="flex items-start gap-2.5">
                                        <button
                                          type="button"
                                          onClick={(e) => toggleSelect(order.id, e)}
                                          aria-label="选择订单"
                                          className={cn(
                                            "mt-2.5 flex size-4.5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 transition-colors",
                                            isSelected
                                              ? "border-foreground bg-foreground text-background"
                                              : "border-muted-foreground/30"
                                          )}
                                        >
                                          {isSelected ? (
                                            <Check size={10} strokeWidth={3.5} />
                                          ) : null}
                                        </button>

                                        <div className="relative size-10.5 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.04]">
                                          {primaryProduct?.image ? (
                                            <Image
                                              src={primaryProduct.image}
                                              alt={primaryProduct.name || "商品"}
                                              fill
                                              unoptimized
                                              sizes="42px"
                                              className="object-cover"
                                            />
                                          ) : (
                                            <div className="flex h-full w-full items-center justify-center text-muted-foreground/30">
                                              <ShoppingBag size={15} />
                                            </div>
                                          )}
                                        </div>

                                        <div className="min-w-0 flex-1">
                                          <p className="truncate text-[12.5px] font-bold text-foreground">
                                            {primaryProduct?.name || "未绑定商品"}
                                            {order.items.length > 1 ? (
                                              <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                                                等{order.items.length}款
                                              </span>
                                            ) : null}
                                          </p>

                                          {/* 平台 Logo 放在店铺前面 */}
                                          <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
                                            <div className="flex min-w-0 items-center gap-1.5">
                                              <Image
                                                src={getPlatformIcon(plat)}
                                                alt={plat}
                                                width={13}
                                                height={13}
                                                unoptimized
                                                className="shrink-0 rounded-[3px] object-contain"
                                              />
                                              {order.shopName ? (
                                                <span className="max-w-[110px] truncate rounded-md bg-black/[0.045] px-1.5 py-px font-medium text-foreground/80 dark:bg-white/[0.065]">
                                                  {order.shopName}
                                                </span>
                                              ) : (
                                                <span>{plat}</span>
                                              )}
                                            </div>
                                            <span className="shrink-0 font-mono text-[10px] tabular-nums opacity-75">
                                              #{String(order.globalIndex).padStart(2, "0")} ·{" "}
                                              {formatLocalDateTime(order.date).substring(11, 16)}
                                            </span>
                                          </div>

                                          {/* 4 列等宽数字带 */}
                                          <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl bg-black/[0.028] px-2 py-1.5 text-center font-mono tabular-nums dark:bg-white/[0.035]">
                                            <div className="min-w-0">
                                              <div className="font-sans text-[9px] text-muted-foreground">
                                                实付
                                              </div>
                                              <div className="truncate text-[10.5px] font-bold text-foreground">
                                                {formatMoney(displayed.payment)}
                                              </div>
                                            </div>
                                            <div className="min-w-0">
                                              <div className="font-sans text-[9px] text-muted-foreground">
                                                到手
                                              </div>
                                              <div className="truncate text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">
                                                {formatMoney(displayed.received)}
                                              </div>
                                            </div>
                                            <div className="min-w-0">
                                              <div className="font-sans text-[9px] text-muted-foreground">
                                                佣金
                                              </div>
                                              <div className="truncate text-[10.5px] font-bold text-amber-600 dark:text-amber-400">
                                                {formatMoney(displayed.commission)}
                                              </div>
                                            </div>
                                            <div className="min-w-0">
                                              <div className="font-sans text-[9px] text-muted-foreground">
                                                支出
                                              </div>
                                              <div className="truncate text-[10.5px] font-black text-rose-600 dark:text-rose-400">
                                                {formatExpense(expense)}
                                              </div>
                                            </div>
                                          </div>

                                          {cleanNote ? (
                                            <p className="mt-1.5 truncate text-[10px] text-muted-foreground">
                                              备注：{cleanNote}
                                            </p>
                                          ) : null}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </section>
              );
            })}
          </div>
        </>
      )}

      <BrushOrderModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSave}
        initialData={editingOrder}
        readOnly={readOnly}
      />

      <ConfirmModal
        isOpen={confirmConfig.isOpen}
        onClose={() => setConfirmConfig((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmConfig.onConfirm}
        title={confirmConfig.title}
        message={confirmConfig.message}
        variant={confirmConfig.variant}
        confirmLabel="确认删除"
      />

      <BatchEditOrderModal
        isOpen={isBatchEditModalOpen}
        onClose={() => setIsBatchEditModalOpen(false)}
        onConfirm={handleBatchEdit}
        selectedCount={selectedIds.length}
        shopOptions={allShopNames}
      />

      <ActionBar
        selectedCount={selectedIds.length}
        totalCount={filteredOrders.length}
        onToggleSelectAll={() => {
          if (selectedIds.length === filteredOrders.length) {
            setSelectedIds([]);
          } else {
            setSelectedIds(filteredOrders.map((o) => o.id));
          }
        }}
        onClear={() => setSelectedIds([])}
        onEdit={canBrush ? () => setIsBatchEditModalOpen(true) : undefined}
        onDelete={canBrush ? handleBatchDelete : undefined}
        label="个订单"
      />

      <ImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImport={handleImport}
        title="导入全部订单 (智能分流)"
        description="支持混合导入：系统将自动根据商品名称智能匹配库存，并根据【配送平台】自动分流为真实出库单或刷单记录。缺货的真实订单将自动补偿入库。"
        templateFileName="订单导入说明.txt"
        templateData={[
          {
            下单日期: "2024-01-01 12:00:00",
            来源平台: "美团",
            商品: "示例商品名x1+搭配礼盒x1",
            配送平台: "闪送 / 自配送",
            用户实付金额: 95.0,
            商家实收金额: 100.0,
            佣金: 5.0,
            备注: "示例：只要配送平台是自配送，即判定为刷单",
          },
        ]}
      />

      <ConfirmModal
        isOpen={isErrorModalOpen}
        onClose={() => setIsErrorModalOpen(false)}
        onConfirm={() => setIsErrorModalOpen(false)}
        title="导入结果详情"
        message={
          <div className="mt-2 max-h-60 overflow-y-auto">
            <p className="mb-4 text-sm text-muted-foreground">
              以下数据导入失败，请检查文件后重试：
            </p>
            <ul className="space-y-2">
              {importErrors.map((err, idx) => (
                <li
                  key={idx}
                  className="rounded border border-destructive/10 bg-destructive/5 p-2 text-xs text-destructive"
                >
                  {err}
                </li>
              ))}
            </ul>
          </div>
        }
        variant="info"
        confirmLabel="知道了"
      />
    </div>
  );
}
