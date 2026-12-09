"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, FileText, PenSquare, ShoppingBag, Store, X } from "lucide-react";
import { cn, getPlatformMeta } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/CustomSelect";

interface BatchEditOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: { commission?: number; note?: string; type?: string; shopName?: string }) => void;
  selectedCount: number;
  shopOptions: string[];
}

const PLATFORMS = ["美团", "淘宝", "京东", "抖店"] as const;

function getPlatformIcon(platform: string): string {
  return getPlatformMeta(platform)?.iconSrc || "/platform/其他.svg";
}

function BatchEditOrderForm({
  onClose,
  onConfirm,
  selectedCount,
  shopOptions,
}: Omit<BatchEditOrderModalProps, "isOpen">) {
  const [commission, setCommission] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [type, setType] = useState<string>("");
  const [shopName, setShopName] = useState<string>("");
  const [clearNote, setClearNote] = useState(false);

  useEffect(() => {
    const originalStyle = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = originalStyle;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const data: { commission?: number; note?: string; type?: string; shopName?: string } = {};
    if (commission.trim() !== "") {
      data.commission = Number(commission);
    }
    if (type !== "") {
      data.type = type;
    }
    if (shopName !== "") {
      data.shopName = shopName;
    }
    if (clearNote) {
      data.note = "";
    } else if (note.trim() !== "") {
      data.note = note.trim();
    }

    onConfirm(data);
    onClose();
  };

  const hasChanges =
    commission.trim() !== "" || note.trim() !== "" || clearNote || type !== "" || shopName !== "";

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="批量修改刷单订单"
      initial={{ opacity: 0, scale: 0.97, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97, y: 10 }}
      transition={{ duration: 0.16, ease: "easeOut" }}
      className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07]">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
            <PenSquare size={16} />
          </span>
          <div>
            <h3 className="text-base font-black tracking-tight text-foreground">批量修改订单</h3>
            <p className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
              已选中 {selectedCount} 笔 · 留空项保持不变
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭"
          className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-black/8 text-muted-foreground transition-colors hover:bg-black/[0.04] hover:text-foreground dark:border-white/10 dark:hover:bg-white/[0.08]"
        >
          <X size={16} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div className="space-y-1.5">
          <label className="text-[11.5px] font-bold text-muted-foreground">统一佣金</label>
          <div className="relative flex items-center">
            <span className="pointer-events-none absolute left-3.5 font-mono text-xs font-bold text-amber-600/80 dark:text-amber-400/80">
              ¥
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={commission}
              onChange={(e) => setCommission(e.target.value)}
              placeholder="留空则保持原佣金"
              className="h-10.5 w-full rounded-2xl border border-black/10 bg-black/[0.02] pl-8 pr-3.5 font-mono text-[13px] font-bold tabular-nums text-foreground outline-none transition-colors focus:border-amber-500/50 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:bg-[#0d121c] [&::-webkit-inner-spin-button]:appearance-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-muted-foreground">
            <ShoppingBag size={12.5} />
            <span>批量修改平台</span>
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {PLATFORMS.map((p) => {
              const active = type === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setType(active ? "" : p)}
                  className={cn(
                    "inline-flex h-10 cursor-pointer items-center justify-center gap-1 rounded-2xl border px-2 text-xs font-bold transition-colors",
                    active
                      ? "border-foreground/25 bg-foreground/[0.07] text-foreground ring-1 ring-inset ring-foreground/15 dark:border-white/25 dark:bg-white/[0.11] dark:text-white"
                      : "border-black/8 bg-black/[0.015] text-muted-foreground hover:border-black/15 hover:text-foreground dark:border-white/10 dark:bg-white/[0.025]"
                  )}
                >
                  <Image
                    src={getPlatformIcon(p)}
                    alt={p}
                    width={14}
                    height={14}
                    unoptimized
                    className="shrink-0 rounded-[3px] object-contain"
                  />
                  <span>{p}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-muted-foreground">
            <Store size={12.5} />
            <span>批量修改店铺</span>
          </label>
          <CustomSelect
            value={shopName}
            onChange={setShopName}
            options={[
              { value: "", label: "保持原店铺不变" },
              ...shopOptions.map((name) => ({ value: name, label: name })),
            ]}
            placeholder="保持原店铺不变"
            className="h-10.5 w-full"
            triggerClassName="h-full w-full rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 text-xs font-bold shadow-none dark:border-white/12 dark:bg-white/[0.04]"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-muted-foreground">
              <FileText size={12.5} />
              <span>统一备注内容</span>
            </label>

            <button
              type="button"
              onClick={() => setClearNote((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1.5"
            >
              <span
                className={cn(
                  "flex size-4.5 items-center justify-center rounded-full border-2 transition-colors",
                  clearNote
                    ? "border-foreground bg-foreground text-background"
                    : "border-muted-foreground/35"
                )}
              >
                {clearNote ? <Check size={10} strokeWidth={3.5} /> : null}
              </span>
              <span
                className={cn(
                  "text-[11px] font-bold transition-colors",
                  clearNote ? "text-foreground" : "text-muted-foreground"
                )}
              >
                清空备注
              </span>
            </button>
          </div>

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={clearNote ? "已开启清空现有备注模式" : "留空则保持原备注不变..."}
            rows={2}
            disabled={clearNote}
            className={cn(
              "w-full resize-none rounded-2xl border border-black/10 bg-black/[0.02] px-3.5 py-2.5 text-xs leading-relaxed text-foreground outline-none transition-colors focus:border-primary/45 focus:bg-white dark:border-white/12 dark:bg-white/[0.04] dark:focus:bg-[#0d121c]",
              clearNote && "cursor-not-allowed border-dashed opacity-45"
            )}
          />
        </div>

        <div className="flex items-center gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-xs font-bold text-muted-foreground transition-colors hover:bg-black/[0.03] hover:text-foreground dark:border-white/12 dark:bg-white/[0.04]"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={!hasChanges}
            className="inline-flex h-10 flex-[1.4] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-primary text-xs font-black text-primary-foreground shadow-sm shadow-primary/20 transition-opacity hover:opacity-92 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Check size={14} strokeWidth={3} />
            <span>确认批量修改</span>
          </button>
        </div>
      </form>
    </motion.div>
  );
}

export function BatchEditOrderModal({
  isOpen,
  onClose,
  onConfirm,
  selectedCount,
  shopOptions,
}: BatchEditOrderModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const handle = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(handle);
  }, []);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence mode="wait">
      {isOpen ? (
        <div
          key="batch-edit-modal-wrapper"
          className="fixed inset-0 z-70000 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 bg-black/55"
            onClick={onClose}
          />
          <BatchEditOrderForm
            onClose={onClose}
            onConfirm={onConfirm}
            selectedCount={selectedCount}
            shopOptions={shopOptions}
          />
        </div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
