"use client";

import { useEffect, useEffectEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Upload, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  isOpen: boolean;
  isImporting: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  className?: string;
  children: ReactNode;
  footer: ReactNode;
}

export const importCancelClassName =
  "h-10 px-5 rounded-full border border-black/10 dark:border-white/12 bg-white dark:bg-white/[0.04] text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer";
export const importConfirmClassName =
  "inline-flex items-center justify-center gap-1.5 h-10 px-6 rounded-full bg-foreground text-background dark:bg-white dark:text-black text-xs font-bold transition-opacity hover:opacity-90 disabled:opacity-45 shrink-0 disabled:cursor-not-allowed cursor-pointer";

export function ImportModalLayout({
  isOpen,
  isImporting,
  title,
  description,
  onClose,
  className,
  children,
  footer,
}: Props) {
  const handleEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.defaultPrevented && !isImporting) onClose();
  });

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => handleEscape(event);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  if (typeof document === "undefined" || !isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-60000 flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onClick={isImporting ? undefined : onClose}
    >
      <div
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "relative flex max-h-safe-modal w-full flex-col overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]",
          className
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Upload size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-black text-foreground truncate">{title}</h2>
              {description && (
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{description}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭"
            disabled={isImporting}
            onClick={onClose}
            className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35 dark:border-white/12 dark:hover:bg-white/10 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 custom-scrollbar sm:px-6">{children}</div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          {footer}
        </div>
      </div>
    </div>,
    document.body
  );
}
