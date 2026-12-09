"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Loader2, Plus, Trash2, Pencil, Check, ReceiptText, Sparkles, TrendingDown, TrendingUp, ArrowDownRight, ArrowUpRight, Coins } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

export interface OrderExtraExpenseItem {
  id: string;
  name: string;
  amount: number; // 单位：分 (cents)
  type?: "expense" | "income";
  createdAt?: string;
}

interface OrderExtraExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderId: string;
  orderNo?: string;
  initialExpenses?: OrderExtraExpenseItem[];
  onSaved?: () => void;
}

const EXPENSE_TAGS = [
  "骑手加价",
  "商品破损赔付",
  "二次配送费",
  "包装耗材",
  "跑腿打赏",
  "其他杂费",
];

const INCOME_TAGS = [
  "客户补差",
  "平台赔偿",
  "加急补费",
  "运费补贴",
  "红包打赏",
  "线下补款",
];

export function OrderExtraExpenseModal({
  isOpen,
  onClose,
  orderId,
  orderNo,
  initialExpenses = [],
  onSaved,
}: OrderExtraExpenseModalProps) {
  const { showToast } = useToast();
  const [mounted, setMounted] = useState(false);
  const [expenses, setExpenses] = useState<OrderExtraExpenseItem[]>([]);
  const [itemType, setItemType] = useState<"expense" | "income">("expense");
  const [nameInput, setNameInput] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const amountInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setExpenses(
        Array.isArray(initialExpenses)
          ? initialExpenses.map((item) => ({
              ...item,
              type: item.type === "income" ? "income" : "expense",
            }))
          : []
      );
      setItemType("expense");
      setNameInput("");
      setAmountInput("");
      setEditingId(null);
    }
  }, [isOpen, initialExpenses]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !mounted) return null;

  const totalExpenseCents = expenses
    .filter((item) => item.type !== "income")
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const totalIncomeCents = expenses
    .filter((item) => item.type === "income")
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const netDifferenceCents = totalIncomeCents - totalExpenseCents;

  const handleSelectTag = (tag: string, type: "expense" | "income") => {
    setItemType(type);
    setNameInput(tag);
    if (amountInputRef.current) {
      amountInputRef.current.focus();
    }
  };

  const handleAddOrUpdateItem = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const isIncome = itemType === "income";
    const defaultName = isIncome ? "额外收入" : "意外花费";
    const trimmedName = nameInput.trim() || defaultName;
    const parsedYuan = parseFloat(amountInput);

    if (isNaN(parsedYuan) || parsedYuan <= 0) {
      showToast(`请输入有效的${isIncome ? "收入" : "支出"}金额（大于0元）`, "error");
      return;
    }

    const amountInCents = Math.round(parsedYuan * 100);

    if (editingId) {
      setExpenses((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? { ...item, name: trimmedName, amount: amountInCents, type: itemType }
            : item
        )
      );
      setEditingId(null);
    } else {
      const newItem: OrderExtraExpenseItem = {
        id: `exp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        amount: amountInCents,
        type: itemType,
        createdAt: new Date().toISOString(),
      };
      setExpenses((prev) => [...prev, newItem]);
    }

    setNameInput("");
    setAmountInput("");
  };

  const handleStartEdit = (item: OrderExtraExpenseItem) => {
    setEditingId(item.id);
    setItemType(item.type === "income" ? "income" : "expense");
    setNameInput(item.name);
    setAmountInput((item.amount / 100).toFixed(2));
    if (amountInputRef.current) {
      amountInputRef.current.focus();
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setItemType("expense");
    setNameInput("");
    setAmountInput("");
  };

  const handleDeleteItem = (id: string) => {
    setExpenses((prev) => prev.filter((item) => item.id !== id));
    if (editingId === id) {
      handleCancelEdit();
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/extra-expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extraExpenses: expenses }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "保存额外收支失败");
      }

      showToast("额外收支记录已保存，纯利润已重新核算", "success");
      onSaved?.();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "保存失败", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 animate-modal-overlay"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="管理额外收支与意外花费"
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
              <ReceiptText size={17} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-base font-black tracking-tight text-foreground">
                  额外收支管理
                </h3>
                {orderNo ? (
                  <span className="shrink-0 rounded-full bg-black/[0.05] px-2 py-0.5 font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.08]">
                    #{orderNo.slice(-6)}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                意外支出或补差收入将直接计入本单纯利润核算
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
          {/* 快捷标签区 */}
          <div className="space-y-2.5 rounded-2xl border border-black/[0.06] bg-black/[0.02] p-3.5 dark:border-white/[0.07] dark:bg-white/[0.025]">
            <div className="flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1.5 font-bold text-foreground/85">
                <Sparkles size={12} className="text-amber-500" />
                <span>常用场景快捷填入</span>
              </span>
              <span className="text-[10.5px] text-muted-foreground">点击标签快速填充</span>
            </div>

            {/* 支出快捷标签 */}
            <div className="flex items-start gap-2">
              <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-600 dark:text-rose-400">
                <TrendingDown size={10} />
                <span>支出</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {EXPENSE_TAGS.map((tag) => {
                  const isSelected = nameInput === tag && itemType === "expense";
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleSelectTag(tag, "expense")}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        isSelected
                          ? "border-rose-500/60 bg-rose-500/14 text-rose-700 dark:text-rose-300"
                          : "border-black/8 bg-white text-foreground/80 hover:border-rose-500/40 hover:text-rose-600 dark:border-white/10 dark:bg-white/[0.04] dark:hover:text-rose-300"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 收入快捷标签 */}
            <div className="flex items-start gap-2">
              <span className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                <TrendingUp size={10} />
                <span>收入</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {INCOME_TAGS.map((tag) => {
                  const isSelected = nameInput === tag && itemType === "income";
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleSelectTag(tag, "income")}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        isSelected
                          ? "border-emerald-500/60 bg-emerald-500/14 text-emerald-700 dark:text-emerald-300"
                          : "border-black/8 bg-white text-foreground/80 hover:border-emerald-500/40 hover:text-emerald-600 dark:border-white/10 dark:bg-white/[0.04] dark:hover:text-emerald-300"
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 录入表单 */}
          <form
            onSubmit={handleAddOrUpdateItem}
            className={`space-y-3 rounded-2xl border p-3.5 transition-colors ${
              itemType === "income"
                ? "border-emerald-500/25 bg-emerald-500/[0.04]"
                : "border-rose-500/25 bg-rose-500/[0.04]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-full border border-black/8 bg-black/[0.03] p-0.5 dark:border-white/10 dark:bg-white/[0.04]">
                <button
                  type="button"
                  onClick={() => setItemType("expense")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-bold transition-colors ${
                    itemType === "expense"
                      ? "bg-rose-500 text-white"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <TrendingDown size={11.5} />
                  <span>意外支出</span>
                </button>
                <button
                  type="button"
                  onClick={() => setItemType("income")}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-bold transition-colors ${
                    itemType === "income"
                      ? "bg-emerald-500 text-white"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <TrendingUp size={11.5} />
                  <span>额外收入</span>
                </button>
              </div>

              {editingId ? (
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                    <Pencil size={11} />
                    <span>编辑中</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="cursor-pointer text-[11px] font-semibold text-muted-foreground underline hover:text-foreground"
                  >
                    取消
                  </button>
                </div>
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder={itemType === "income" ? "原因（如：客户补差、平台赔偿）" : "原因（如：骑手加价、破损赔付）"}
                  className="h-10 w-full rounded-2xl border border-black/10 bg-white px-3.5 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-foreground/30 dark:border-white/12 dark:bg-[#0d121c] dark:focus:border-white/25"
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-6">
                <div className="relative flex-1">
                  <span className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-bold ${
                    itemType === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                  }`}>
                    {itemType === "income" ? "+¥" : "-¥"}
                  </span>
                  <input
                    ref={amountInputRef}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0.00"
                    className={`h-10 w-full rounded-2xl border border-black/10 bg-white pl-8.5 pr-3 font-mono text-xs font-bold tabular-nums outline-none transition-colors focus:border-foreground/30 dark:border-white/12 dark:bg-[#0d121c] dark:focus:border-white/25 [&::-webkit-inner-spin-button]:appearance-none ${
                      itemType === "income"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  />
                </div>
                <button
                  type="submit"
                  className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-full px-4 text-xs font-black text-white transition-opacity hover:opacity-90 ${
                    editingId
                      ? "bg-amber-500"
                      : itemType === "income"
                        ? "bg-emerald-600"
                        : "bg-rose-600"
                  }`}
                >
                  {editingId ? (
                    <>
                      <Check size={13} />
                      <span>更新</span>
                    </>
                  ) : (
                    <>
                      <Plus size={13} />
                      <span>加入</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>

          {/* 已记录明细列表 */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-bold text-foreground">已记录明细</span>
                <span className="rounded-full bg-black/[0.05] px-2 py-px font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground dark:bg-white/[0.08]">
                  {expenses.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5 font-mono text-[11px] tabular-nums">
                {totalExpenseCents > 0 ? (
                  <span className="rounded-full bg-rose-500/10 px-2 py-0.5 font-semibold text-rose-600 dark:text-rose-400">
                    支 -¥{(totalExpenseCents / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                ) : null}
                {totalIncomeCents > 0 ? (
                  <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                    收 +¥{(totalIncomeCents / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                ) : null}
              </div>
            </div>

            {expenses.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-black/12 bg-black/[0.015] py-7 text-center dark:border-white/12 dark:bg-white/[0.02]">
                <Coins size={20} className="text-muted-foreground/45" />
                <div className="text-xs font-bold text-foreground/75">暂无额外收支记录</div>
                <p className="text-[11px] text-muted-foreground">可在上方点击快捷标签或手动录入</p>
              </div>
            ) : (
              <div className="max-h-48 divide-y divide-black/[0.05] overflow-y-auto rounded-2xl border border-black/[0.07] bg-black/[0.015] dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-white/[0.025]">
                {expenses.map((item, index) => {
                  const isIncome = item.type === "income";
                  const isEditing = editingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs transition-colors ${
                        isEditing ? "bg-amber-500/10" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="font-mono text-[10.5px] font-bold tabular-nums text-muted-foreground/70">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isIncome
                            ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                        }`}>
                          {isIncome ? <ArrowUpRight size={10} /> : <ArrowDownRight size={10} />}
                          <span>{isIncome ? "收入" : "支出"}</span>
                        </span>
                        <span className="truncate font-bold text-foreground">{item.name}</span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className={`font-mono text-xs font-bold tabular-nums ${
                          isIncome ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                        }`}>
                          {isIncome ? "+" : "-"}¥{(item.amount / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(item)}
                          title="编辑"
                          aria-label="编辑"
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-sky-500/12 hover:text-sky-600 dark:hover:text-sky-400"
                        >
                          <Pencil size={12.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          title="删除"
                          aria-label="删除"
                          className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400"
                        >
                          <Trash2 size={12.5} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <div className="min-w-0 text-xs text-muted-foreground">
            {expenses.length > 0 ? (
              <span className="truncate font-mono tabular-nums">
                净影响{" "}
                <strong className={netDifferenceCents > 0 ? "font-black text-emerald-600 dark:text-emerald-400" : netDifferenceCents < 0 ? "font-black text-rose-600 dark:text-rose-400" : "font-black text-foreground"}>
                  {netDifferenceCents > 0 ? `+¥${(netDifferenceCents / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : netDifferenceCents < 0 ? `-¥${(Math.abs(netDifferenceCents) / 100).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "¥0.00"}
                </strong>
              </span>
            ) : (
              <span>暂无收支改动</span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="inline-flex h-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/[0.08]"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="inline-flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-black text-background transition-opacity hover:opacity-90 disabled:opacity-45 dark:bg-white dark:text-black"
            >
              {isSaving ? <Loader2 size={13} className="animate-spin" /> : null}
              <span>保存并重算利润</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
