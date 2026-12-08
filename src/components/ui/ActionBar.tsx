"use client";

import type { ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, Pencil, Trash2 } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

interface ActionBarProps {
  selectedCount: number;
  totalCount: number;
  onToggleSelectAll: () => void;
  onClear: () => void;
  onDelete?: () => void;
  onEdit?: () => void;
  label?: string;
  extraActions?: Array<{
    label: string;
    icon?: ReactNode;
    onClick: () => void;
    title?: string;
    variant?: "default" | "danger";
  }>;
}

const BAR_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function ActionBar({
  selectedCount,
  totalCount,
  onToggleSelectAll,
  onClear,
  onDelete,
  onEdit,
  label = "项",
  extraActions = [],
}: ActionBarProps) {
  const isAllSelected = selectedCount === totalCount && totalCount > 0;
  const actionCount = (onEdit ? 1 : 0) + (onDelete ? 1 : 0) + extraActions.length;
  const compactMobileButtons = actionCount >= 3;
  const hasActions = actionCount > 0;

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {selectedCount > 0 ? (
        <motion.div
          role="region"
          aria-label="批量操作栏"
          initial={{ y: 24, opacity: 0, x: "-50%" }}
          animate={{ y: 0, opacity: 1, x: "-50%" }}
          exit={{ y: 24, opacity: 0, x: "-50%" }}
          transition={{ duration: 0.2, ease: BAR_EASE }}
          style={{ willChange: "transform, opacity" }}
          className="pointer-events-none fixed bottom-[max(1rem,calc(env(safe-area-inset-bottom)+0.75rem))] left-1/2 z-50000 w-[calc(100%-1.5rem)] max-w-md sm:w-max sm:max-w-[calc(100%-2rem)] lg:bottom-8 lg:left-[calc(50%+(var(--sidebar-width,0px)/2))] lg:max-w-[calc(100%-var(--sidebar-width,0px)-2rem)]"
        >
          <div className="pointer-events-auto flex min-h-12 min-w-0 flex-nowrap items-center gap-2 rounded-full border border-black/10 bg-white/96 py-1.5 pl-3 pr-2 text-foreground shadow-[0_20px_50px_-14px_rgba(15,23,42,0.28)] ring-1 ring-black/[0.03] backdrop-blur-md dark:border-white/12 dark:bg-[#131824]/96 dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.75)] dark:ring-white/[0.04] sm:gap-3 sm:py-2 sm:pl-4 sm:pr-2.5">
            {/* 全选切换 + 选中数量 */}
            <button
              type="button"
              onClick={onToggleSelectAll}
              aria-pressed={isAllSelected}
              aria-label={isAllSelected ? "取消全选" : "全选当前列表"}
              title={isAllSelected ? "取消全选" : "全选"}
              className="group inline-flex min-w-0 shrink-0 cursor-pointer items-center gap-2 rounded-full py-1 pr-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:gap-2.5"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-[18px] shrink-0 items-center justify-center rounded-full border-[1.75px] transition-colors",
                  isAllSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-black/22 bg-transparent group-hover:border-foreground/60 dark:border-white/28 dark:group-hover:border-white/60",
                )}
              >
                {isAllSelected ? <Check size={11} strokeWidth={3.25} /> : null}
              </span>
              <span className="max-w-[44vw] truncate whitespace-nowrap text-[13px] font-bold tracking-tight tabular-nums sm:max-w-none sm:text-sm">
                已选 <span className="font-mono font-black">{selectedCount}</span> {label}
              </span>
            </button>

            {hasActions ? (
              <>
                <span aria-hidden="true" className="hidden h-4 w-px shrink-0 bg-black/10 sm:block dark:bg-white/12" />

                {/* 操作按钮区：外层支持横向滚动，内层 ml-auto 在未溢出时贴右且溢出时不裁切左侧 */}
                <div className="-my-1 flex min-w-0 flex-1 flex-nowrap items-center overflow-x-auto overscroll-x-contain py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:flex-initial">
                  <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:ml-0 sm:gap-2">
                    {onEdit ? (
                      <button
                        type="button"
                        onClick={onEdit}
                        title="批量修改"
                        aria-label="批量修改"
                        className={cn(
                          "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-foreground text-xs font-bold text-background shadow-xs transition-colors hover:bg-foreground/90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          compactMobileButtons ? "w-8 sm:w-auto sm:px-3.5" : "px-3 sm:px-3.5",
                        )}
                      >
                        <Pencil size={13} aria-hidden="true" className="shrink-0" />
                        <span className={compactMobileButtons ? "hidden sm:inline" : "inline"}>
                          <span className="sm:hidden">修改</span>
                          <span className="hidden sm:inline">批量修改</span>
                        </span>
                      </button>
                    ) : null}

                    {extraActions.map((action) => {
                      const iconOnlyMobile = compactMobileButtons && Boolean(action.icon);
                      return (
                        <button
                          key={action.label}
                          type="button"
                          onClick={action.onClick}
                          title={action.title || action.label}
                          aria-label={action.title || action.label}
                          className={cn(
                            "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-xs font-bold shadow-xs transition-colors active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                            iconOnlyMobile ? "w-8 sm:w-auto sm:px-3.5" : "px-3 sm:px-3.5",
                            action.variant === "danger"
                              ? "bg-rose-500 text-white hover:bg-rose-600"
                              : "bg-primary text-primary-foreground hover:bg-primary/90",
                          )}
                        >
                          {action.icon ? (
                            <span aria-hidden="true" className="inline-flex shrink-0 items-center [&>svg]:size-3.5">
                              {action.icon}
                            </span>
                          ) : null}
                          <span className={iconOnlyMobile ? "hidden sm:inline" : "inline"}>
                            {action.label}
                          </span>
                        </button>
                      );
                    })}

                    {onDelete ? (
                      <button
                        type="button"
                        onClick={onDelete}
                        title="删除所选"
                        aria-label="删除所选"
                        className={cn(
                          "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-rose-500 text-xs font-bold text-white shadow-xs shadow-rose-500/20 transition-colors hover:bg-rose-600 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          compactMobileButtons ? "w-8 sm:w-auto sm:px-3.5" : "px-3 sm:px-3.5",
                        )}
                      >
                        <Trash2 size={13} aria-hidden="true" className="shrink-0" />
                        <span className={compactMobileButtons ? "hidden sm:inline" : "inline"}>
                          删除
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 sm:hidden" />
            )}

            <span aria-hidden="true" className="h-4 w-px shrink-0 bg-black/10 dark:bg-white/12" />

            <button
              type="button"
              onClick={onClear}
              title="取消选择"
              aria-label="取消选择"
              className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-black/[0.06] hover:text-foreground active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring dark:hover:bg-white/10"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
