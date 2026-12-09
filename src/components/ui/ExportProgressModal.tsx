"use client";

import { createPortal } from "react-dom";
import { Loader2, FileSpreadsheet } from "lucide-react";

interface ExportProgressModalProps {
  isOpen: boolean;
  current: number;
  total: number;
  title?: string;
  subtitle?: string;
  onCancel?: () => void;
}

export function ExportProgressModal({
  isOpen,
  current,
  total,
  title = "正在生成 Excel 数据表格",
  subtitle = "正在处理商品数据与图片嵌入，请稍候...",
  onCancel,
}: ExportProgressModalProps) {
  if (typeof document === "undefined" || !isOpen) return null;

  const validTotal = total > 0 ? total : 1;
  const percentage = Math.min(100, Math.max(0, Math.round((current / validTotal) * 100)));

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center bg-black/55 p-4">
      <div
        role="dialog"
        aria-label={title}
        className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-black/10 bg-white p-6 shadow-2xl dark:border-white/12 dark:bg-[#111622]"
      >
        {/* 顶栏 */}
        <div className="mb-5 flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <FileSpreadsheet size={20} />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-black text-foreground">{title}</h3>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">{subtitle}</p>
          </div>
        </div>

        {/* 进度显示数字 */}
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-xs font-bold text-muted-foreground">处理进度</span>
          <div className="flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-black tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
              {percentage}%
            </span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              ({current} / {total} 条)
            </span>
          </div>
        </div>

        {/* 百分比进度条轨道 */}
        <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-black/[0.06] bg-black/[0.05] dark:border-white/[0.08] dark:bg-white/[0.06]">
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width] duration-150 ease-out"
            style={{ width: `${percentage}%` }}
          />
        </div>

        {/* 底部状态与取消 */}
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-black/[0.06] pt-4 dark:border-white/[0.07]">
          <span className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <Loader2 size={13} className="shrink-0 animate-spin text-emerald-600 dark:text-emerald-400" />
            正在并发抓取图片并整合工作表...
          </span>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="shrink-0 rounded-full border border-rose-500/25 bg-rose-500/10 px-4 py-1.5 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-500 hover:text-white dark:text-rose-400 cursor-pointer"
            >
              取消导出
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
