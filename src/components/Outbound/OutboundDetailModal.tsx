"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Copy,
  Check,
  Store,
  Clock,
  FileText,
  MapPin,
  ShoppingBag,
  AlertCircle,
  User,
  Phone,
  CreditCard,
  Hash,
} from "lucide-react";
import { OutboundOrder, OutboundOrderItem } from "@/lib/types";
import { parseOutboundNote, copyToClipboard, getPlatformMeta, cn } from "@/lib/utils";
import { getOutboundReturnedQuantityMap, parseOutboundReturnMeta } from "@/lib/outboundReturnMeta";
import { useToast } from "@/components/ui/Toast";
import { format } from "date-fns";
import { zhCN } from "date-fns/locale/zh-CN";
import Image from "next/image";

interface OutboundDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: OutboundOrder | null;
}

function parseStructuredNote(noteText: string | null) {
  if (!noteText) return { structuredTags: [], freeText: "" };

  const tagRegex = /\[(收件人|电话|联系电话|货款|支付状态|付款|姓名|买家|客户):([^\]]+)\]/g;
  const structuredTags: Array<{ label: string; value: string; type: string }> = [];
  let remaining = noteText;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(noteText)) !== null) {
    const rawLabel = match[1];
    const rawValue = match[2].trim();
    let type = "default";
    if (rawLabel.includes("收件") || rawLabel.includes("姓名") || rawLabel.includes("买家") || rawLabel.includes("客户")) {
      type = "user";
    } else if (rawLabel.includes("电话")) {
      type = "phone";
    } else if (rawLabel.includes("货款") || rawLabel.includes("支付") || rawLabel.includes("付款")) {
      type = "payment";
    }
    structuredTags.push({ label: rawLabel, value: rawValue, type });
  }

  remaining = remaining.replace(tagRegex, "").trim();
  remaining = remaining.replace(/^\|\s*/, "").replace(/\|\s*$/, "").trim();

  return { structuredTags, freeText: remaining };
}

export function OutboundDetailModal({ isOpen, onClose, order }: OutboundDetailModalProps) {
  const { showToast } = useToast();
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (typeof document === "undefined" || !isOpen || !order) return null;

  const parsed = parseOutboundNote(order.note);
  const platformMeta = getPlatformMeta(parsed.platform);
  const isReturned = order.status === "Returned";
  const isPartialReturned = order.status === "PartialReturned";
  const returnMeta = parseOutboundReturnMeta(order.note);
  const returnedQuantityMap = getOutboundReturnedQuantityMap(returnMeta.returns);
  const returnedItemDetailsMap = returnMeta.returns.reduce((acc, entry) => {
    for (const item of entry.items || []) {
      const key = String(item.outboundOrderItemId || "").trim();
      if (!key) continue;
      const list = acc.get(key) || [];
      list.push({
        createdAt: String(entry.createdAt || ""),
        reason: String(entry.reason || "").trim() || "退货",
        quantity: Math.max(0, Number(item.quantity || 0)),
      });
      acc.set(key, list);
    }
    return acc;
  }, new Map<string, Array<{ createdAt: string; reason: string; quantity: number }>>());

  const handleCopy = async (text: string, field: string) => {
    const success = await copyToClipboard(text);
    if (success) {
      setCopiedField(field);
      showToast("已成功复制到剪贴板", "success");
      setTimeout(() => setCopiedField(null), 2000);
    } else {
      showToast("复制失败，请手动选择复制", "error");
    }
  };

  const totalQuantity = order.items.reduce((acc, item) => acc + item.quantity, 0);
  const totalSkuCount = order.items.length;

  const typeConfig: Record<string, { label: string; color: string; dot: string }> = {
    Sale: {
      label: "销售出库",
      color: "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25",
      dot: "bg-sky-500",
    },
    Transfer: {
      label: "调拨出库",
      color: "bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/25",
      dot: "bg-teal-500",
    },
    Sample: {
      label: "领用出库",
      color: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
      dot: "bg-emerald-500",
    },
    Return: {
      label: "退货出库",
      color: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25",
      dot: "bg-rose-500",
    },
    Loss: {
      label: "损耗出库",
      color: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25",
      dot: "bg-amber-500",
    },
  };
  const activeType = typeConfig[order.type as keyof typeof typeConfig] || {
    label: "其他出库",
    color: "bg-black/[0.04] text-muted-foreground border-black/10 dark:bg-white/[0.06] dark:border-white/10",
    dot: "bg-muted-foreground",
  };

  const displayOrderNo = parsed.serialNum ? `#${parsed.serialNum}` : `#${order.id.slice(-6).toUpperCase()}`;
  const resolvedShop = parsed.shopName || order.shopName || "未分配门店";
  const { structuredTags, freeText } = parseStructuredNote(parsed.userNote);

  return createPortal(
    <div
      className="fixed inset-0 z-60000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h2 className="text-base font-black tracking-tight text-foreground whitespace-nowrap">
              出库单详情
            </h2>

            {platformMeta ? (
              <span
                className={cn(
                  "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-bold whitespace-nowrap",
                  platformMeta.className
                )}
              >
                <Image
                  src={platformMeta.iconSrc}
                  alt={platformMeta.name}
                  width={13}
                  height={13}
                  className="h-3.5 w-3.5 shrink-0 object-cover"
                  unoptimized
                />
                <span className="font-mono">
                  {platformMeta.name} {displayOrderNo}
                </span>
              </span>
            ) : (
              <span className="inline-flex h-6 items-center rounded-full border border-black/10 bg-black/[0.03] px-2.5 font-mono text-[11px] font-bold text-foreground whitespace-nowrap dark:border-white/12 dark:bg-white/[0.05]">
                {displayOrderNo}
              </span>
            )}

            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold",
                activeType.color
              )}
            >
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", activeType.dot)} />
              {activeType.label}
            </span>

            {(isReturned || isPartialReturned) && (
              <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-[10.5px] font-bold text-rose-600 dark:text-rose-400">
                <AlertCircle size={11} />
                {isReturned ? "已对冲退货" : "部分退回"}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>

        {/* 内容区 */}
        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5 space-y-4 custom-scrollbar">
          {/* 基础信息卡 */}
          <div className="space-y-3.5 rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                  <Store size={12} className="text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>出库门店</span>
                </div>
                <div className="font-bold text-foreground text-xs sm:text-sm truncate" title={resolvedShop}>
                  {resolvedShop}
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                  <Clock size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>出库时间</span>
                </div>
                <div className="font-mono text-xs font-semibold tabular-nums text-foreground">
                  {format(new Date(order.date), "yyyy-MM-dd HH:mm:ss", { locale: zhCN })}
                </div>
              </div>

              <div className="space-y-1 col-span-2 sm:col-span-1">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                  <Hash size={12} className="text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>平台订单号</span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="truncate font-mono text-xs font-bold text-foreground select-all">
                    {parsed.platformId || "—"}
                  </span>
                  {parsed.platformId && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(parsed.platformId!, "platformId")}
                      className="shrink-0 cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
                      title="复制平台订单号"
                    >
                      {copiedField === "platformId" ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {parsed.address && (
              <div className="flex items-start justify-between gap-3 border-t border-black/[0.06] pt-3 dark:border-white/[0.06]">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <MapPin size={14} className="text-rose-500 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="block text-[10.5px] font-bold text-muted-foreground mb-0.5">配送地址</span>
                    <p className="text-xs font-bold text-foreground leading-relaxed select-all break-all">
                      {parsed.address}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(parsed.address!, "address")}
                  className="flex h-7.5 w-7.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:text-foreground dark:border-white/12 dark:bg-white/[0.05]"
                  title="复制配送地址"
                >
                  {copiedField === "address" ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                </button>
              </div>
            )}
          </div>

          {/* 订单备注与履约信息 */}
          {(structuredTags.length > 0 || freeText) && (
            <div className="space-y-2.5 rounded-2xl border border-sky-500/20 bg-sky-500/[0.05] p-4">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-300">
                <FileText size={12} />
                <span>订单备注与履约信息</span>
              </div>

              {structuredTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {structuredTags.map((tag, idx) => (
                    <div
                      key={idx}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold",
                        tag.type === "payment"
                          ? tag.value.includes("未")
                            ? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            : "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : tag.type === "phone"
                            ? "border-teal-500/25 bg-teal-500/10 text-teal-700 dark:text-teal-300"
                            : "border-black/10 bg-white text-foreground dark:border-white/12 dark:bg-white/[0.05]"
                      )}
                    >
                      {tag.type === "user" && <User size={12} className="opacity-70" />}
                      {tag.type === "phone" && <Phone size={12} className="opacity-70" />}
                      {tag.type === "payment" && <CreditCard size={12} className="opacity-70" />}
                      <span className="text-[11px] font-medium text-muted-foreground">{tag.label}:</span>
                      <span className="font-mono">{tag.value}</span>
                      {tag.type === "phone" && (
                        <button
                          type="button"
                          onClick={() => void handleCopy(tag.value, `phone-${idx}`)}
                          className="cursor-pointer p-0.5 text-muted-foreground hover:text-foreground"
                          title="复制电话"
                        >
                          {copiedField === `phone-${idx}` ? <Check size={10} className="text-emerald-500" /> : <Copy size={10} />}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {freeText && (
                <p className="rounded-xl border border-sky-500/15 bg-white p-2.5 text-xs font-medium leading-relaxed text-foreground break-words dark:bg-[#111622]">
                  {freeText}
                </p>
              )}
            </div>
          )}

          {/* 出库商品清单 */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-black text-foreground">
                <ShoppingBag size={14} className="text-sky-600 dark:text-sky-400" />
                出库商品明细
              </h3>
              <span className="rounded-full border border-black/[0.08] bg-black/[0.025] px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.04]">
                {totalSkuCount} 种 · 共 {totalQuantity} 件
              </span>
            </div>

            <div className="space-y-2">
              {order.items.map((item: OutboundOrderItem) => {
                const itemId = String(item.id || "");
                const name = item.shopProduct?.name || item.product?.name || "未知商品";
                const img = item.shopProduct?.image || item.product?.image;
                const sku = item.shopProductId ? item.shopProduct?.sku || "—" : item.product?.sku || "—";
                const returnedQuantity = itemId ? Math.max(0, returnedQuantityMap.get(itemId) || 0) : 0;
                const returnedDetails = itemId ? returnedItemDetailsMap.get(itemId) || [] : [];
                const remainingQuantity = Math.max(0, item.quantity - returnedQuantity);
                const isItemReturned = returnedQuantity > 0;

                return (
                  <div
                    key={item.id}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-2xl border p-3 transition-colors",
                      isItemReturned
                        ? "border-rose-500/25 bg-rose-500/[0.05]"
                        : "border-black/[0.07] bg-black/[0.015] dark:border-white/[0.07] dark:bg-white/[0.025]"
                    )}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-black/[0.08] bg-black/[0.03] dark:border-white/[0.08] dark:bg-white/[0.05]">
                        {img ? (
                          <Image src={img} className="object-cover" alt="" fill sizes="44px" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
                            <ShoppingBag size={16} />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-xs sm:text-sm font-bold text-foreground" title={name}>
                          {name}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.shopProduct?.shopName && (
                            <span className="inline-flex items-center rounded-full border border-sky-500/20 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                              {item.shopProduct.shopName}
                            </span>
                          )}
                          <span className="rounded-full border border-black/[0.06] bg-white px-2 py-0.5 font-mono text-[10px] text-muted-foreground dark:border-white/[0.08] dark:bg-white/[0.05]">
                            SKU: {sku}
                          </span>
                          {isItemReturned &&
                            returnedDetails.map((detail, detailIndex) => (
                              <span
                                key={`${itemId}-return-${detailIndex}`}
                                className="inline-flex items-center rounded-full border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-300"
                                title={`${format(new Date(detail.createdAt), "yyyy-MM-dd HH:mm", { locale: zhCN })} · ${detail.reason} · ×${detail.quantity}`}
                              >
                                {detail.reason}
                                {detail.quantity > 1 ? ` ×${detail.quantity}` : ""}
                              </span>
                            ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pl-2 shrink-0">
                      {isItemReturned && (
                        <div className="hidden sm:flex flex-col items-end font-mono text-[10.5px] font-bold leading-4 tabular-nums">
                          <span className="text-rose-600 dark:text-rose-400">退 ×{returnedQuantity}</span>
                          <span className="text-muted-foreground">原 ×{item.quantity}</span>
                        </div>
                      )}
                      <div
                        className={cn(
                          "rounded-full border px-3 py-1 font-mono text-xs sm:text-sm font-black tabular-nums",
                          isItemReturned
                            ? "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                            : "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                        )}
                      >
                        {isItemReturned ? `剩 ×${remainingQuantity}` : `×${item.quantity}`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 分区底栏 */}
        <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopy(order.id, "orderId")}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-white px-4 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
          >
            {copiedField === "orderId" ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
            <span>复制单据ID</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-10 cursor-pointer rounded-full bg-foreground px-6 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
          >
            关闭详情
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
