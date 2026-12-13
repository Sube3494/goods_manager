"use client";

import { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { motion } from "framer-motion";
import { X, Plus, Minus, Trash2, Loader2, MapPin, FileText, Store, ShoppingBag } from "lucide-react";
import { ProductSelectionModal } from "@/components/Purchases/ProductSelectionModal";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { DatePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/Toast";
import { formatLocalDate } from "@/lib/dateUtils";
import type { Product } from "@/lib/types";

type PickerProduct = Product & {
  productId?: string | null;
  shopProductId?: string | null;
  sourceProductId?: string | null;
  sourceType?: "product" | "shopProduct";
  productName?: string | null;
  productImage?: string | null;
  productNo?: string | null;
  thumb?: string | null;
};

interface SelectedItem {
  id: string;
  productId: string;
  shopProductId: string | null; // 店铺商品 ID (ShopProduct cuid)
  productName: string;
  productNo: string | null;
  thumb: string | null;
  quantity: number;
  sourceType: "product" | "shopProduct";
}

interface CreateOfflineOrderModalProps {
  shopOptions: Array<{ id: string; name: string; address?: string | null; libraryId?: string | null }>;
  onClose: () => void;
  onSuccess: () => void;
}

export function CreateOfflineOrderModal({ shopOptions, onClose, onSuccess }: CreateOfflineOrderModalProps) {
  const { showToast } = useToast();
  const [shopId, setShopId] = useState("");
  const [orderDate, setOrderDate] = useState(() => formatLocalDate(new Date()));
  const [orderNo, setOrderNo] = useState("");
  const [actualPaid, setActualPaid] = useState("");
  const [deliveryFee, setDeliveryFee] = useState("0");
  const [userAddress, setUserAddress] = useState("");
  const [note, setNote] = useState("");
  const [items, setItems] = useState<SelectedItem[]>([]);
  
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);

  const formattedShopOptions = useMemo(() => {
    return shopOptions.map((shop) => ({
      value: shop.id,
      label: shop.name,
    }));
  }, [shopOptions]);

  useEffect(() => {
    if (shopOptions && shopOptions.length > 0) {
      setShopId(shopOptions[0].id);
    }
  }, [shopOptions]);

  // 监听 ESC 键关闭弹窗（当商品挑选子弹窗未打开时）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isProductPickerOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, isProductPickerOpen]);

  const handleSelectProducts = (selectedProducts: PickerProduct[]) => {
    if (!selectedProducts || selectedProducts.length === 0) return;

    setItems((prevItems) => {
      const nextItems = [...prevItems];
      selectedProducts.forEach((prod) => {
        const resolvedProductId = String(prod.productId || prod.sourceProductId || prod.id || "").trim();
        const resolvedShopProductId = prod.sourceType === "shopProduct" ? prod.id : (prod.shopProductId || null);
        
        if (!resolvedProductId) return;

        const selectedId = resolvedShopProductId || resolvedProductId;
        const existingIndex = nextItems.findIndex((item) => item.id === selectedId);
        if (existingIndex > -1) {
          const existingItem = nextItems[existingIndex];
          nextItems[existingIndex] = { ...existingItem, quantity: existingItem.quantity + 1 };
        } else {
          nextItems.push({
            id: selectedId,
            productId: resolvedProductId,
            shopProductId: resolvedShopProductId,
            productName: prod.productName || prod.name || "未命名商品",
            productNo: prod.sku || prod.productNo || null,
            thumb: prod.productImage || prod.image || prod.thumb || null,
            quantity: 1,
            sourceType: prod.sourceType === "shopProduct" ? "shopProduct" : "product",
          });
        }
      });
      return nextItems;
    });

    setIsProductPickerOpen(false);
    showToast(`成功添加 ${selectedProducts.length} 个商品`, "success");
  };

  const handleUpdateQuantity = (productId: string, delta: number) => {
    setItems((prevItems) =>
      prevItems
        .map((item) => {
          if (item.id === productId) {
            const nextQty = item.quantity + delta;
            return { ...item, quantity: Math.max(1, nextQty) };
          }
          return item;
        })
    );
  };

  const handleQuantityInputChange = (productId: string, val: string) => {
    const parsed = parseInt(val, 10);
    const validQty = isNaN(parsed) || parsed <= 0 ? 1 : parsed;
    setItems((prevItems) =>
      prevItems.map((item) => {
        if (item.id === productId) {
          return { ...item, quantity: validQty };
        }
        return item;
      })
    );
  };

  const handleRemoveItem = (productId: string) => {
    setItems((prevItems) => prevItems.filter((item) => item.id !== productId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!shopId) {
      showToast("请选择归属店铺", "error");
      return;
    }
    if (!actualPaid || isNaN(Number(actualPaid)) || Number(actualPaid) < 0) {
      showToast("请输入有效的商品金额", "error");
      return;
    }
    if (isNaN(Number(deliveryFee)) || Number(deliveryFee) < 0) {
      showToast("配送费不能为负数", "error");
      return;
    }
    if (items.length === 0 && Number(actualPaid || 0) <= 0 && Number(deliveryFee || 0) <= 0) {
      showToast("请至少添加一个商品或填写商品金额/配送费", "error");
      return;
    }

    setIsSubmitting(true);

    try {
      const now = new Date();
      const timeString = now.toTimeString().split(" ")[0]; // 获取当前本地时分秒 "HH:mm:ss"
      const localDateTimeStr = `${orderDate}T${timeString}`;
      const resolvedOrderTime = new Date(localDateTimeStr).toISOString();

      const response = await fetch("/api/orders/import-offline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shopId,
          orderTime: resolvedOrderTime,
          orderNo: orderNo.trim() || undefined,
          actualPaid: Number(actualPaid),
          deliveryFee: Number(deliveryFee),
          userAddress: userAddress.trim() || undefined,
          note: note.trim() || undefined,
          autoOutbound: true,
          items: items.map((item) => ({
            productId: item.productId,
            shopProductId: item.shopProductId,
            productName: item.productName,
            productNo: item.productNo,
            thumb: item.thumb,
            quantity: item.quantity,
            sourceType: item.sourceType,
          })),
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || "录入线下订单失败");
      }

      if (data.outbound) {
        if (data.outbound.success) {
          showToast(`线下订单 ${data.orderNo} 录入成功，已一键出库扣减库存！`, "success");
        } else {
          const reasonMsg = data.outbound.reason === "no-items" 
            ? "商品匹配未成功" 
            : (data.outbound.error || "库存批次同步异常");
          showToast(`订单 ${data.orderNo} 录入成功，但自动出库扣库失败（原因：${reasonMsg}），请手动处理出库。`, "warning");
        }
      } else {
        showToast(`线下订单 ${data.orderNo} 录入成功！`, "success");
      }

      onSuccess();
      onClose();
    } catch (error) {
      console.error("Failed to submit offline order:", error);
      showToast(error instanceof Error ? error.message : "内部服务器错误，录入订单失败", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedShop = shopOptions.find((o) => o.id === shopId);
  const selectedShopName = selectedShop?.name || "";
  const selectedShopLibraryId = String(selectedShop?.libraryId || "").trim();

  const parsedPaid = Number(actualPaid);
  const safePaid = Number.isFinite(parsedPaid) && parsedPaid > 0 ? parsedPaid : 0;
  const parsedDelivery = Number(deliveryFee);
  const safeDelivery = Number.isFinite(parsedDelivery) && parsedDelivery > 0 ? parsedDelivery : 0;
  const netReceived = safePaid - safeDelivery;
  const totalItemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const formatCny = (val: number) =>
    `${val < 0 ? "-" : ""}¥${Math.abs(val).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const inputContainerClass =
    "flex h-10.5 w-full items-center gap-2.5 rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-sm transition-colors focus-within:border-foreground/30 focus-within:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus-within:border-white/25 dark:focus-within:bg-[#0d121c]";
  const inputElClass =
    "w-full border-0 bg-transparent p-0 text-xs font-semibold text-foreground outline-none placeholder:text-muted-foreground/60 focus:ring-0 sm:text-[13px]";
  const labelTextClass =
    "flex select-none items-center gap-1.5 text-[11.5px] font-bold text-muted-foreground";

  return createPortal(
    <div
      className="fixed inset-0 z-100000 flex items-center justify-center p-3 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* 遮罩背景 */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/55"
      />

      {/* Modal 容器卡片 */}
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="手动录入线下订单"
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.16, ease: "easeOut" }}
        className="relative z-10 flex max-h-[min(90dvh,780px)] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
      >
        {/* 顶栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
              <ShoppingBag size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-base font-black tracking-tight text-foreground sm:text-lg">
                手动录入线下订单
              </h2>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                快速记录线下交易，保存后自动核销并扣减门店库存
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

        {/* 滚动表单区域 */}
        <form id="create-offline-order-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          <div className="space-y-4.5">
            {/* 基本信息 */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className={labelTextClass}>
                  <Store size={12.5} />
                  <span>归属店铺</span>
                  <span className="text-rose-500">*</span>
                </label>
                <CustomSelect
                  value={shopId}
                  onChange={(val) => {
                    setShopId(val);
                    if (items.length > 0) {
                      setItems([]);
                      showToast("已切换归属店铺，为了保证出库库存精确，已清空商品列表", "warning");
                    }
                  }}
                  options={formattedShopOptions}
                  placeholder="请选择归属店铺"
                  className="h-10.5 w-full"
                  triggerClassName="h-full w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-white/[0.04]"
                />
              </div>

              <div className="space-y-1.5">
                <label className={labelTextClass}>
                  <span>下单日期</span>
                </label>
                <DatePicker
                  value={orderDate}
                  onChange={setOrderDate}
                  placeholder="选择下单日期"
                  className="h-10.5 w-full"
                  showClear={false}
                  triggerClassName="h-full w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-white/[0.04]"
                />
              </div>

              <div className="space-y-1.5">
                <label className={labelTextClass}>
                  <span>订单号</span>
                </label>
                <div className={inputContainerClass}>
                  <FileText size={13.5} className="shrink-0 text-muted-foreground/65" />
                  <input
                    type="text"
                    value={orderNo}
                    onChange={(e) => setOrderNo(e.target.value)}
                    placeholder="留空自动生成 OFFLINE- 单号"
                    className={inputElClass}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className={labelTextClass}>
                  <span>收货地址</span>
                </label>
                <div className={inputContainerClass}>
                  <MapPin size={13.5} className="shrink-0 text-muted-foreground/65" />
                  <input
                    type="text"
                    value={userAddress}
                    onChange={(e) => setUserAddress(e.target.value)}
                    placeholder="自提或送货上门地址（可选）"
                    className={inputElClass}
                  />
                </div>
              </div>
            </div>

            {/* 金额两栏 + 实时净收预览 */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={labelTextClass}>
                    <span>商品金额</span>
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className={inputContainerClass}>
                    <span className="shrink-0 font-mono text-xs font-bold text-emerald-600/80 dark:text-emerald-400/80">
                      ¥
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      required
                      value={actualPaid}
                      onChange={(e) => setActualPaid(e.target.value)}
                      placeholder="0.00"
                      className="w-full border-0 bg-transparent p-0 font-mono text-[13px] font-bold tabular-nums text-emerald-600 outline-none placeholder:text-muted-foreground/50 focus:ring-0 dark:text-emerald-400 [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground/75">顾客支付的商品金额，不含配送费</p>
                </div>

                <div className="space-y-1.5">
                  <label className={labelTextClass}>
                    <span>配送支出</span>
                  </label>
                  <div className={inputContainerClass}>
                    <span className="shrink-0 font-mono text-xs font-bold text-amber-600/80 dark:text-amber-400/80">
                      ¥
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      value={deliveryFee}
                      onChange={(e) => setDeliveryFee(e.target.value)}
                      placeholder="0.00"
                      className="w-full border-0 bg-transparent p-0 font-mono text-[13px] font-bold tabular-nums text-foreground outline-none placeholder:text-muted-foreground/50 focus:ring-0 [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground/75">商家承担的运费，计入利润扣减</p>
                </div>
              </div>

              {safePaid > 0 || safeDelivery > 0 ? (
                <div className="grid grid-cols-3 gap-2 rounded-2xl border border-black/[0.06] bg-black/[0.02] px-3.5 py-2.5 font-mono tabular-nums dark:border-white/[0.07] dark:bg-white/[0.03]">
                  <div className="min-w-0">
                    <div className="font-sans text-[10px] font-semibold text-muted-foreground">商品收款</div>
                    <div className="mt-0.5 truncate text-xs font-bold text-emerald-600 dark:text-emerald-400 sm:text-[13px]">
                      {formatCny(safePaid)}
                    </div>
                  </div>
                  <div className="min-w-0 border-l border-black/[0.06] pl-2.5 dark:border-white/[0.07] sm:pl-3">
                    <div className="font-sans text-[10px] font-semibold text-muted-foreground">配送支出</div>
                    <div className="mt-0.5 truncate text-xs font-bold text-amber-600 dark:text-amber-400 sm:text-[13px]">
                      {safeDelivery > 0 ? `-${formatCny(safeDelivery)}` : "¥0.00"}
                    </div>
                  </div>
                  <div className="min-w-0 border-l border-black/[0.06] pl-2.5 dark:border-white/[0.07] sm:pl-3">
                    <div className="font-sans text-[10px] font-semibold text-muted-foreground">扣运费净入</div>
                    <div className={cn("mt-0.5 truncate text-xs font-black sm:text-[13px]", netReceived < 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground")}>
                      {formatCny(netReceived)}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* 已购商品明细 */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-muted-foreground">
                  <ShoppingBag size={13} />
                  <span>
                    已购商品明细 <span className="text-rose-500">*</span>
                  </span>
                  {items.length > 0 ? (
                    <span className="rounded-full bg-black/[0.05] px-1.5 py-px font-mono text-[10px] font-bold tabular-nums text-foreground/80 dark:bg-white/[0.08]">
                      {items.length}
                    </span>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!shopId) {
                      showToast("请先选择归属店铺，以便筛选店内商品", "error");
                      return;
                    }
                    setIsProductPickerOpen(true);
                  }}
                  className="inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-full border border-black/10 bg-white px-3 text-[11px] font-bold text-foreground transition-colors hover:border-black/20 hover:bg-black/[0.025] dark:border-white/12 dark:bg-white/[0.05] dark:hover:bg-white/[0.1]"
                >
                  <Plus size={12.5} />
                  <span>选择商品</span>
                </button>
              </div>

              {items.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!shopId) {
                      showToast("请先选择归属店铺，以便筛选店内商品", "error");
                      return;
                    }
                    setIsProductPickerOpen(true);
                  }}
                  className="flex w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-black/12 bg-black/[0.015] py-7 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground dark:border-white/12 dark:bg-white/[0.02]"
                >
                  <ShoppingBag size={20} className="opacity-45" />
                  <span className="font-bold">点击选择线下交易商品</span>
                </button>
              ) : (
                <div className="max-h-[220px] divide-y divide-black/[0.05] overflow-y-auto rounded-2xl border border-black/[0.07] bg-black/[0.015] dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-white/[0.025]">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 px-3 py-2.5 sm:px-3.5"
                    >
                      <div className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-black/[0.06] bg-white dark:border-white/[0.08] dark:bg-white/[0.04]">
                        {item.thumb ? (
                          <Image
                            src={item.thumb}
                            alt={item.productName}
                            fill
                            unoptimized
                            sizes="40px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground/40">
                            <ShoppingBag size={15} />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12.5px] font-bold text-foreground" title={item.productName}>
                          {item.productName}
                        </p>
                        {item.productNo ? (
                          <p className="mt-0.5 truncate font-mono text-[10.5px] tabular-nums text-muted-foreground/75">
                            {item.productNo}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <div className="inline-flex h-8 items-center rounded-full border border-black/8 bg-white px-1 dark:border-white/10 dark:bg-[#0d121c]">
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.id, -1)}
                            disabled={item.quantity <= 1}
                            aria-label="减少数量"
                            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground disabled:opacity-30 dark:hover:bg-white/[0.08]"
                          >
                            <Minus size={11} />
                          </button>
                          <input
                            type="number"
                            min="1"
                            value={item.quantity}
                            onChange={(e) => handleQuantityInputChange(item.id, e.target.value)}
                            className="w-8 border-0 bg-transparent p-0 text-center font-mono text-xs font-bold tabular-nums text-foreground outline-none focus:ring-0 [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdateQuantity(item.id, 1)}
                            aria-label="增加数量"
                            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.05] hover:text-foreground dark:hover:bg-white/[0.08]"
                          >
                            <Plus size={11} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400"
                          title="移除商品"
                          aria-label="移除商品"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 订单备注 */}
            <div className="space-y-1.5">
              <label className={labelTextClass}>
                <span>订单备注</span>
              </label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="填写买单明细、联系方式等说明（可选）..."
                className="w-full resize-none rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 py-2.5 text-xs leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-foreground/30 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:border-white/25 dark:focus:bg-[#0d121c] sm:text-[13px]"
              />
            </div>
          </div>
        </form>

        {/* 固定底栏 */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="hidden font-mono text-[11px] tabular-nums text-muted-foreground sm:block">
            {items.length > 0 ? (
              <span>共 <strong className="font-bold text-foreground">{totalItemCount}</strong> 件 · 保存后自动扣减库存</span>
            ) : (
              <span>请先选择交易商品并填写金额</span>
            )}
          </div>

          <div className="ml-auto flex w-full items-center justify-end gap-2 sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] sm:flex-initial"
            >
              取消
            </button>
            <button
              type="submit"
              form="create-offline-order-form"
              disabled={isSubmitting || items.length === 0 || !actualPaid}
              className={cn(
                "inline-flex h-10 flex-[1.5] items-center justify-center gap-1.5 rounded-full px-6 text-xs font-black transition-opacity active:scale-[0.98] sm:flex-initial sm:px-7",
                items.length === 0 || !actualPaid || isSubmitting
                  ? "cursor-not-allowed bg-black/[0.06] text-muted-foreground/45 dark:bg-white/[0.08]"
                  : "cursor-pointer bg-foreground text-background shadow-sm hover:opacity-90 dark:bg-white dark:text-black"
              )}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>正在核销...</span>
                </>
              ) : (
                "确认录入"
              )}
            </button>
          </div>
        </div>
      </motion.div>

      {/* 内置商品选择弹出层 */}
      {isProductPickerOpen && (
        <ProductSelectionModal
          isOpen={isProductPickerOpen}
          onClose={() => setIsProductPickerOpen(false)}
          onSelect={handleSelectProducts}
          selectedIds={items.map((item) => item.id)}
          singleSelect={false}
          loadAllOnOpen
          showPlatformSelector={false}
          allowLibrarySwitch={false}
          showCategoryFilter
          showPrice={false}
          defaultViewMode="list"
          lockLibraryId={selectedShopLibraryId || undefined}
          title={`添加“${selectedShopName}”的交易商品`}
          fetchPath="/api/shop-products"
          query={{
            all: "true",
            shopId: shopId,
          }}
          emptyStateText={`当前店铺“${selectedShopName}”下没有候选商品，请先去店铺商品模块进行门店铺货。`}
        />
      )}
    </div>,
    document.body
  );
}
