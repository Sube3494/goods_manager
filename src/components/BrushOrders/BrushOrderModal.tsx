"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Calendar,
  Minus,
  Package,
  PenSquare,
  Plus,
  Store,
  Trash2,
  X,
} from "lucide-react";
import { BrushOrder, BrushOrderItem, Product, User as UserType } from "@/lib/types";
import { DatePicker } from "@/components/ui/DatePicker";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { ProductSelectionModal } from "../Purchases/ProductSelectionModal";
import { useToast } from "@/components/ui/Toast";
import { useUser } from "@/hooks/useUser";
import { isAddressDisabled } from "@/lib/addressBook";
import { formatLocalDate, formatLocalDateTime } from "@/lib/dateUtils";
import { cn, getPlatformMeta } from "@/lib/utils";

interface BrushOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: Partial<BrushOrder>) => void;
  initialData?: BrushOrder | null;
  readOnly?: boolean;
}

const STANDARD_PLATFORMS = ["美团", "淘宝", "京东", "抖店"] as const;

function cleanSku(raw?: string | null): string {
  return String(raw || "").replace(/\(自编\)|（自编）/gi, "").trim();
}

function getPlatformIcon(platform: string): string {
  return getPlatformMeta(platform)?.iconSrc || "/platform/其他.svg";
}

function formatMoney(value: number): string {
  const safe = Object.is(value, -0) || Math.abs(value) < 0.005 ? 0 : value;
  const formatted = Math.abs(safe).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${safe < 0 ? "-" : ""}¥${formatted}`;
}

function formatExpense(value: number): string {
  const safe = Object.is(value, -0) || Math.abs(value) < 0.005 ? 0 : value;
  if (safe === 0) return "¥0.00";
  const formatted = Math.abs(safe).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe > 0 ? `-¥${formatted}` : `+¥${formatted}`;
}

function toNumericString(val: number | undefined | null): string {
  if (val === undefined || val === null || val === 0 || !Number.isFinite(val)) return "";
  return String(val);
}

function parseAmount(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function BrushOrderForm({
  onClose,
  onSubmit,
  initialData,
  readOnly = false,
}: Omit<BrushOrderModalProps, "isOpen">) {
  const { showToast } = useToast();
  const { user } = useUser();
  const typedUser = user as unknown as UserType;

  const shopList = useMemo(
    () =>
      typedUser?.shippingAddresses
        ?.filter((addr) => !isAddressDisabled(addr))
        .map((addr) => ({ id: addr.id, name: addr.label, isDefault: addr.isDefault })) || [],
    [typedUser?.shippingAddresses]
  );

  const initialRawDate = initialData?.date;
  const initialDateKey = formatLocalDate(initialRawDate || new Date());
  const initialFormattedDateTime = initialRawDate ? formatLocalDateTime(initialRawDate) : "";
  const initialTimePart =
    initialFormattedDateTime.length >= 16 ? initialFormattedDateTime.slice(11, 16) : "";

  const initialType = initialData?.type?.trim() || "美团";
  const isInitialStandardPlatform = STANDARD_PLATFORMS.includes(
    initialType as (typeof STANDARD_PLATFORMS)[number]
  );

  const [dateKey, setDateKey] = useState<string>(initialDateKey);
  const [platformType, setPlatformType] = useState<string>(initialType);
  const [isCustomPlatform, setIsCustomPlatform] = useState<boolean>(!isInitialStandardPlatform);
  const [shopName, setShopName] = useState<string>(
    initialData ? initialData.shopName || "" : shopList.find((s) => s.isDefault)?.name || ""
  );
  const [isManualShop, setIsManualShop] = useState<boolean>(false);

  // 字符串受控输入，避免输入小数点或尾随 0 时跳动
  const [paymentText, setPaymentText] = useState<string>(
    toNumericString(initialData?.paymentAmount)
  );
  const [receivedText, setReceivedText] = useState<string>(
    toNumericString(initialData?.receivedAmount)
  );
  const [commissionText, setCommissionText] = useState<string>(
    toNumericString(initialData?.commission)
  );
  const [items, setItems] = useState<BrushOrderItem[]>(initialData?.items || []);
  const [note, setNote] = useState<string>(initialData?.note || "");

  const [isSelectionModalOpen, setIsSelectionModalOpen] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);

  // 若用户打开新建弹窗时地址库刚异步加载完且尚未手选店铺，自动补默认店铺
  const effectiveShopName = useMemo(() => {
    if (shopName || initialData || isManualShop) return shopName;
    return shopList.find((s) => s.isDefault)?.name || "";
  }, [initialData, isManualShop, shopList, shopName]);

  const shopSelectOptions = useMemo(() => {
    const names = new Set<string>(shopList.map((s) => s.name));
    if (effectiveShopName && !names.has(effectiveShopName)) {
      names.add(effectiveShopName);
    }
    return [
      { value: "", label: "不指定店铺" },
      ...Array.from(names)
        .sort((a, b) => a.localeCompare(b, "zh-CN"))
        .map((name) => ({ value: name, label: name })),
      { value: "__custom__", label: "+ 手动输入店铺..." },
    ];
  }, [effectiveShopName, shopList]);

  useEffect(() => {
    const query = new URLSearchParams({
      pageSize: "1000",
      aggregateSource: "true",
      ...(effectiveShopName ? { shopName: effectiveShopName } : {}),
    });

    const controller = new AbortController();
    fetch(`/api/purchase-products?${query.toString()}`, { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.items)) {
          setProducts(data.items);
        } else if (Array.isArray(data)) {
          setProducts(data);
        } else {
          setProducts([]);
        }
      })
      .catch((err) => {
        if ((err as { name?: string })?.name !== "AbortError") {
          console.error(err);
        }
      });

    return () => controller.abort();
  }, [effectiveShopName]);

  useEffect(() => {
    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSelectionModalOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSelectionModalOpen, onClose]);

  const paymentAmount = parseAmount(paymentText);
  const receivedAmount = parseAmount(receivedText);
  const commission = parseAmount(commissionText);
  const isReceivedInvalid = paymentAmount > 0 && receivedAmount > paymentAmount;
  const platformDiff = paymentAmount - receivedAmount;
  const totalExpense = platformDiff + commission;
  const lossRate = paymentAmount > 0 ? (totalExpense / paymentAmount) * 100 : 0;

  const handleBatchAdd = (selectedProducts: Product[]) => {
    const currentProductIds = new Set(items.map((item) => item.productId));
    const nextItems = [...items];

    selectedProducts.forEach((product) => {
      const resolvedProductId = product.sourceProductId || product.id;
      if (!currentProductIds.has(resolvedProductId)) {
        currentProductIds.add(resolvedProductId);
        nextItems.push({
          productId: resolvedProductId,
          product,
          quantity: 1,
        });
      }
    });
    setItems(nextItems);
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const updateItemQuantity = (index: number, nextQty: number) => {
    const clamped = Math.max(1, Math.min(999, Math.round(nextQty || 1)));
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, quantity: clamped } : item))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;

    if (!platformType.trim()) {
      showToast("请选择或输入平台名称", "error");
      return;
    }
    if (!paymentAmount || paymentAmount <= 0) {
      showToast("请输入有效的实付金额", "error");
      return;
    }
    if (!receivedAmount || receivedAmount <= 0) {
      showToast("请输入有效的到手金额", "error");
      return;
    }
    if (receivedAmount > paymentAmount) {
      showToast("到手金额不能大于实付金额", "error");
      return;
    }
    if (items.length === 0) {
      showToast("请关联至少一个商品", "error");
      return;
    }

    // 日期提交逻辑：编辑且未改日期保留原时间戳；新建今天用当前时刻；更改日期则拼接原时分或中午
    let resolvedDate: string | Date;
    if (initialData && dateKey === initialDateKey) {
      resolvedDate = initialData.date;
    } else if (!initialData && dateKey === formatLocalDate(new Date())) {
      resolvedDate = new Date().toISOString();
    } else if (dateKey) {
      resolvedDate = initialTimePart
        ? `${dateKey}T${initialTimePart}:00+08:00`
        : `${dateKey}T12:00:00+08:00`;
    } else {
      resolvedDate = new Date().toISOString();
    }

    onSubmit({
      ...(initialData ? { id: initialData.id } : {}),
      status: "Completed",
      date: resolvedDate,
      type: platformType.trim(),
      shopName: effectiveShopName.trim(),
      paymentAmount,
      receivedAmount,
      commission,
      items: items.map((item) => ({
        ...item,
        quantity: Math.max(1, item.quantity || 1),
      })),
      note: note.trim(),
    });
  };

  const isEdit = Boolean(initialData);

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.14 }}
        className="fixed inset-0 z-50 bg-black/55"
        onClick={onClose}
      />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={readOnly ? "刷单详情" : isEdit ? "编辑刷单" : "新建刷单"}
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
        className="fixed left-1/2 top-1/2 z-60 flex max-h-[min(90dvh,780px)] w-[calc(100%-24px)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                isEdit
                  ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
                  : "bg-sky-500/12 text-sky-600 dark:text-sky-400"
              )}
            >
              <PenSquare size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                {readOnly ? "刷单详情" : isEdit ? "编辑刷单" : "新建刷单"}
              </h2>
              <p className="mt-0.5 truncate font-mono text-[11px] tabular-nums text-muted-foreground">
                {isEdit && initialData
                  ? [
                      formatLocalDateTime(initialData.date).slice(0, 16),
                      initialData.platformOrderId || null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : "录入实付、到手与佣金，实时核算综合支出"}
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

        {/* 表单滚动体 */}
        <form id="brush-order-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4.5 sm:px-6 sm:py-5">
          {/* 1. 平台直选芯片（带平台 SVG Logo） */}
          <div className="space-y-2">
            <label className="text-[11.5px] font-bold text-muted-foreground">
              来源平台 <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {STANDARD_PLATFORMS.map((plat) => {
                const active = !isCustomPlatform && platformType === plat;
                return (
                  <button
                    key={plat}
                    type="button"
                    disabled={readOnly}
                    onClick={() => {
                      setIsCustomPlatform(false);
                      setPlatformType(plat);
                    }}
                    className={cn(
                      "inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border px-2 text-xs font-bold transition-colors disabled:cursor-default",
                      active
                        ? "border-foreground/25 bg-foreground/[0.07] text-foreground ring-1 ring-inset ring-foreground/15 dark:border-white/25 dark:bg-white/[0.11] dark:text-white"
                        : "border-black/8 bg-black/[0.015] text-muted-foreground hover:border-black/15 hover:text-foreground dark:border-white/10 dark:bg-white/[0.025] dark:hover:border-white/18"
                    )}
                  >
                    <Image
                      src={getPlatformIcon(plat)}
                      alt={plat}
                      width={15}
                      height={15}
                      unoptimized
                      className="shrink-0 rounded-[3px] object-contain"
                    />
                    <span className="truncate">{plat}</span>
                  </button>
                );
              })}

              <button
                type="button"
                disabled={readOnly}
                onClick={() => {
                  setIsCustomPlatform(true);
                  if (
                    STANDARD_PLATFORMS.includes(
                      platformType as (typeof STANDARD_PLATFORMS)[number]
                    )
                  ) {
                    setPlatformType("");
                  }
                }}
                className={cn(
                  "inline-flex h-10 cursor-pointer items-center justify-center rounded-2xl border px-2 text-xs font-bold transition-colors disabled:cursor-default",
                  isCustomPlatform
                    ? "border-foreground/25 bg-foreground/[0.07] text-foreground ring-1 ring-inset ring-foreground/15 dark:border-white/25 dark:bg-white/[0.11] dark:text-white"
                    : "border-black/8 bg-black/[0.015] text-muted-foreground hover:border-black/15 hover:text-foreground dark:border-white/10 dark:bg-white/[0.025] dark:hover:border-white/18"
                )}
              >
                其他
              </button>
            </div>

            {isCustomPlatform ? (
              <div className="relative">
                <input
                  type="text"
                  autoFocus={!readOnly}
                  disabled={readOnly}
                  value={platformType}
                  onChange={(e) => setPlatformType(e.target.value)}
                  placeholder="请输入自定义平台名称..."
                  className="h-10 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 pr-9 text-xs font-semibold text-foreground outline-none transition-colors focus:border-primary/45 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:bg-[#0d121c]"
                />
                {!readOnly ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomPlatform(false);
                      setPlatformType("美团");
                    }}
                    aria-label="切回预设平台"
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:text-foreground"
                  >
                    <X size={14} />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* 2. 日期 + 店铺 并排 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-muted-foreground">
                <Calendar size={12.5} />
                <span>刷单日期</span>
              </label>
              <DatePicker
                value={dateKey}
                onChange={(val) => setDateKey(val)}
                placeholder="选择日期"
                showClear={false}
                className="h-10.5 w-full"
                triggerClassName="h-full w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-white/[0.04]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-muted-foreground">
                <Store size={12.5} />
                <span>所属店铺</span>
              </label>
              {shopList.length > 0 && !isManualShop ? (
                <CustomSelect
                  options={shopSelectOptions}
                  value={effectiveShopName}
                  onChange={(val) => {
                    if (val === "__custom__") {
                      setIsManualShop(true);
                      setShopName("");
                    } else {
                      setShopName(val);
                    }
                  }}
                  placeholder="不指定店铺"
                  className="h-10.5 w-full"
                  triggerClassName="h-full w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-white/[0.04]"
                />
              ) : (
                <div className="relative">
                  <input
                    type="text"
                    placeholder="输入店铺名称（可选）"
                    value={effectiveShopName}
                    disabled={readOnly}
                    onChange={(e) => setShopName(e.target.value)}
                    className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 pr-9 text-xs font-semibold text-foreground outline-none transition-colors focus:border-primary/45 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:bg-[#0d121c]"
                  />
                  {!readOnly && shopList.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsManualShop(false);
                        setShopName(shopList.find((s) => s.isDefault)?.name || "");
                      }}
                      title="返回店铺列表选择"
                      aria-label="返回店铺列表"
                      className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground hover:text-foreground"
                    >
                      <X size={14} />
                    </button>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          {/* 3. 资金三要素（实付 / 到手 / 佣金）+ 实时成本预览条 */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="space-y-1.5">
                <label className="text-[11.5px] font-bold text-muted-foreground">
                  实付 <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <span className="pointer-events-none absolute left-3 font-mono text-xs font-bold text-muted-foreground">
                    ¥
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={paymentText}
                    onChange={(e) => setPaymentText(e.target.value)}
                    disabled={readOnly}
                    className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] pl-7 pr-2.5 font-mono text-[13px] font-bold tabular-nums text-foreground outline-none transition-colors focus:border-sky-500/50 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:bg-[#0d121c] [&::-webkit-inner-spin-button]:appearance-none sm:pl-7.5 sm:pr-3"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11.5px] font-bold text-muted-foreground">
                  到手 <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <span
                    className={cn(
                      "pointer-events-none absolute left-3 font-mono text-xs font-bold",
                      isReceivedInvalid
                        ? "text-rose-500"
                        : "text-emerald-600/80 dark:text-emerald-400/80"
                    )}
                  >
                    ¥
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={receivedText}
                    onChange={(e) => setReceivedText(e.target.value)}
                    disabled={readOnly}
                    className={cn(
                      "h-10.5 w-full rounded-2xl border bg-black/[0.02] pl-7 pr-2.5 font-mono text-[13px] font-bold tabular-nums outline-none transition-colors focus:bg-white dark:bg-white/[0.04] dark:focus:bg-[#0d121c] [&::-webkit-inner-spin-button]:appearance-none sm:pl-7.5 sm:pr-3",
                      isReceivedInvalid
                        ? "border-rose-500/70 text-rose-600 dark:text-rose-400"
                        : "border-black/10 text-emerald-600 focus:border-emerald-500/50 dark:border-white/12 dark:text-emerald-400"
                    )}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11.5px] font-bold text-muted-foreground">佣金</label>
                <div className="relative flex items-center">
                  <span className="pointer-events-none absolute left-3 font-mono text-xs font-bold text-amber-600/80 dark:text-amber-400/80">
                    ¥
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={commissionText}
                    onChange={(e) => setCommissionText(e.target.value)}
                    disabled={readOnly}
                    className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] pl-7 pr-2.5 font-mono text-[13px] font-bold tabular-nums text-amber-600 outline-none transition-colors focus:border-amber-500/50 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:text-amber-400 dark:focus:bg-[#0d121c] [&::-webkit-inner-spin-button]:appearance-none sm:pl-7.5 sm:pr-3"
                  />
                </div>
              </div>
            </div>

            {isReceivedInvalid ? (
              <div className="flex items-center gap-1.5 rounded-xl bg-rose-500/10 px-3 py-1.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                <AlertTriangle size={13} className="shrink-0" />
                <span>到手金额不能大于实付金额，请检查输入</span>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5 font-mono tabular-nums dark:border-white/[0.07] dark:bg-white/[0.03]">
                <div className="min-w-0">
                  <div className="font-sans text-[10px] font-semibold text-muted-foreground">
                    平台差额
                  </div>
                  <div className="mt-0.5 truncate text-xs font-bold text-teal-600 dark:text-teal-400 sm:text-[13px]">
                    {formatMoney(platformDiff)}
                  </div>
                </div>
                <div className="min-w-0 border-l border-black/[0.06] pl-2.5 dark:border-white/[0.07] sm:pl-3">
                  <div className="font-sans text-[10px] font-semibold text-muted-foreground">
                    本单综合支出
                  </div>
                  <div
                    className={cn(
                      "mt-0.5 truncate text-xs font-black sm:text-[13px]",
                      totalExpense > 0
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-foreground"
                    )}
                  >
                    {formatExpense(totalExpense)}
                  </div>
                </div>
                <div className="min-w-0 border-l border-black/[0.06] pl-2.5 dark:border-white/[0.07] sm:pl-3">
                  <div className="font-sans text-[10px] font-semibold text-muted-foreground">
                    综合损耗率
                  </div>
                  <div className="mt-0.5 truncate text-xs font-bold text-foreground sm:text-[13px]">
                    {paymentAmount > 0 ? `${lossRate.toFixed(1)}%` : "—"}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 4. 关联商品 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-muted-foreground">
                <Package size={13} />
                <span>
                  关联商品 <span className="text-rose-500">*</span>
                </span>
                {items.length > 0 ? (
                  <span className="rounded-full bg-black/[0.05] px-1.5 py-px font-mono text-[10px] font-bold tabular-nums text-foreground/80 dark:bg-white/[0.08]">
                    {items.length}
                  </span>
                ) : null}
              </div>

              {!readOnly ? (
                <button
                  type="button"
                  onClick={() => setIsSelectionModalOpen(true)}
                  className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-3 text-[11px] font-bold text-foreground transition-colors hover:border-black/20 hover:bg-black/[0.025] dark:border-white/12 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                >
                  <Plus size={12.5} />
                  <span>添加商品</span>
                </button>
              ) : null}
            </div>

            {items.length === 0 ? (
              <button
                type="button"
                disabled={readOnly}
                onClick={() => !readOnly && setIsSelectionModalOpen(true)}
                className="flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-black/12 bg-black/[0.015] py-7 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:cursor-default dark:border-white/12 dark:bg-white/[0.02]"
              >
                <Package size={20} className="opacity-40" />
                <span className="font-semibold">
                  {readOnly ? "暂无关联商品" : "点击选择关联商品"}
                </span>
              </button>
            ) : (
              <div className="overflow-hidden rounded-2xl border border-black/[0.07] bg-black/[0.015] divide-y divide-black/[0.05] dark:border-white/[0.08] dark:bg-white/[0.025] dark:divide-white/[0.06]">
                {items.map((item, index) => {
                  const product = item.product || products.find((p) => p.id === item.productId);
                  const sku = cleanSku(product?.sku);
                  const qty = Math.max(1, item.quantity || 1);

                  return (
                    <div
                      key={`${item.productId}-${index}`}
                      className="flex items-center gap-3 px-3 py-2.5 sm:px-3.5"
                    >
                      <div className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-white dark:border-white/[0.08] dark:bg-white/[0.04]">
                        {product?.image ? (
                          <Image
                            src={product.image}
                            alt={product.name || "商品"}
                            fill
                            unoptimized
                            sizes="40px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground/35">
                            <Package size={15} />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p
                          title={product?.name}
                          className="truncate text-[12.5px] font-bold text-foreground"
                        >
                          {product?.name || "商品信息加载中..."}
                        </p>
                        {sku ? (
                          <p className="mt-0.5 truncate font-mono text-[10.5px] tabular-nums text-muted-foreground/75">
                            {sku}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {/* 胶囊步进器 */}
                        <div className="inline-flex h-8 items-center rounded-full border border-black/8 bg-white px-1 dark:border-white/10 dark:bg-[#0d121c]">
                          {!readOnly ? (
                            <button
                              type="button"
                              onClick={() => updateItemQuantity(index, qty - 1)}
                              disabled={qty <= 1}
                              aria-label="减少数量"
                              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground disabled:opacity-30 dark:hover:bg-white/[0.08]"
                            >
                              <Minus size={11} />
                            </button>
                          ) : null}
                          <input
                            type="number"
                            min="1"
                            max="999"
                            disabled={readOnly}
                            value={item.quantity === 0 ? "" : item.quantity}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setItems((prev) =>
                                prev.map((cur, idx) =>
                                  idx === index
                                    ? { ...cur, quantity: raw === "" ? 0 : parseInt(raw, 10) || 1 }
                                    : cur
                                )
                              );
                            }}
                            onBlur={() => {
                              if (!item.quantity || item.quantity < 1) {
                                updateItemQuantity(index, 1);
                              }
                            }}
                            className="w-8 bg-transparent text-center font-mono text-xs font-bold tabular-nums text-foreground outline-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          {!readOnly ? (
                            <button
                              type="button"
                              onClick={() => updateItemQuantity(index, qty + 1)}
                              aria-label="增加数量"
                              className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                            >
                              <Plus size={11} />
                            </button>
                          ) : null}
                        </div>

                        {!readOnly ? (
                          <button
                            type="button"
                            onClick={() => removeItem(index)}
                            title="移除商品"
                            aria-label="移除商品"
                            className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <Trash2 size={14} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 5. 备注 */}
          <div className="space-y-1.5">
            <label className="text-[11.5px] font-bold text-muted-foreground">备注</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={readOnly}
              placeholder="填写单号、返款备注或其他说明（可选）..."
              className="w-full resize-none rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 py-2.5 text-xs leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary/45 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:bg-[#0d121c] sm:text-[13px]"
            />
          </div>
        </form>

        {/* 固定底栏 */}
        <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="hidden font-mono text-[11px] tabular-nums text-muted-foreground sm:block">
            {items.length > 0 ? (
              <span>
                共 {items.reduce((s, i) => s + Math.max(1, i.quantity || 1), 0)} 件 · 支出{" "}
                <strong
                  className={cn(
                    "font-bold",
                    totalExpense > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground"
                  )}
                >
                  {formatExpense(totalExpense)}
                </strong>
              </span>
            ) : (
              <span>请先添加关联商品</span>
            )}
          </div>

          <div className="ml-auto flex w-full items-center justify-end gap-2 sm:w-auto">
            {!readOnly ? (
              <>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] sm:flex-initial"
                >
                  取消
                </button>
                <button
                  type="submit"
                  form="brush-order-form"
                  disabled={isReceivedInvalid}
                  className="inline-flex h-10 flex-[1.4] cursor-pointer items-center justify-center rounded-full bg-primary px-6 text-xs font-black text-primary-foreground shadow-sm shadow-primary/20 transition-opacity hover:opacity-92 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 sm:flex-initial sm:px-7"
                >
                  {isEdit ? "保存修改" : "确认录单"}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-6 text-xs font-bold text-foreground hover:bg-black/[0.03] dark:border-white/12 dark:bg-white/[0.05]"
              >
                关闭详情
              </button>
            )}
          </div>
        </div>
      </motion.div>

      <ProductSelectionModal
        isOpen={isSelectionModalOpen}
        onClose={() => setIsSelectionModalOpen(false)}
        onSelect={handleBatchAdd}
        selectedIds={items.map((i) => i.productId)}
        title={effectiveShopName ? `选择 ${effectiveShopName} 商品` : "选择关联商品"}
        pinSelected={false}
        showPrice={false}
        showSku
        showPlatformSelector={false}
        allowLibrarySwitch={false}
        fetchPath="/api/purchase-products"
        query={{
          aggregateSource: "true",
          ...(effectiveShopName ? { shopName: effectiveShopName } : {}),
        }}
      />
    </>
  );
}

export function BrushOrderModal({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  readOnly = false,
}: BrushOrderModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(handle);
  }, []);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen ? (
        <BrushOrderForm
          key={initialData?.id || "new-brush-order"}
          onClose={onClose}
          onSubmit={onSubmit}
          initialData={initialData}
          readOnly={readOnly}
        />
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
