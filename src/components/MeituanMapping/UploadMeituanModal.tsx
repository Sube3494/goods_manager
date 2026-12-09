"use client";

import { useState, useRef, useEffect } from "react";
import { UploadCloud, FileSpreadsheet, X, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";

interface UploadMeituanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (batchId: string) => void;
  platform?: string;
  platformLabel?: string;
}

export function UploadMeituanModal({
  isOpen,
  onClose,
  onSuccess,
  platform = "meituan",
  platformLabel = "美团",
}: UploadMeituanModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isUploading) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isUploading, onClose]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0];
      if (!selected.name.match(/\.(xlsx|xls|csv)$/i)) {
        showToast("请上传 .xlsx / .xls / .csv 格式的文件", "error");
        return;
      }
      setFile(selected);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 1) {
      showToast("每次只能导入一份商品文件", "error");
      return;
    }
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const dropped = e.dataTransfer.files[0];
      if (!dropped.name.match(/\.(xlsx|xls|csv)$/i)) {
        showToast("请上传 .xlsx / .xls / .csv 格式的文件", "error");
        return;
      }
      setFile(dropped);
    }
  };

  const handleUpload = async () => {
    if (!file) return;

    try {
      setIsUploading(true);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("platform", platform);

      const res = await fetch("/api/meituan-mapping/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "上传失败");
      }

      showToast(data.message || "导入成功", "success");
      onSuccess(data.batchId);
      onClose();
    } catch (err: unknown) {
      console.error(err);
      showToast(err instanceof Error ? err.message : "导入失败，请检查文件", "error");
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10020] flex items-center justify-center bg-black/55 p-3 sm:p-4"
      onClick={() => {
        if (!isUploading) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]"
      >
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <FileSpreadsheet className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-black text-foreground truncate">导入{platformLabel}商品表格</h3>
              <p className="mt-0.5 text-[11px] text-muted-foreground truncate">
                支持油猴脚本导出的 Excel 表格或{platformLabel}商品表
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            aria-label="关闭弹窗"
            className="flex h-8.5 w-8.5 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-40 dark:border-white/12 dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-5 sm:px-6 space-y-4">
          {/* 拖拽区域 */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "relative flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-7 text-center transition-colors",
              dragOver
                ? "border-sky-500 bg-sky-500/[0.06]"
                : file
                  ? "border-emerald-500/45 bg-emerald-500/[0.05]"
                  : "border-black/12 bg-black/[0.015] hover:border-sky-500/45 hover:bg-sky-500/[0.03] dark:border-white/15 dark:bg-white/[0.02]"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="hidden"
            />

            {file ? (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="text-center">
                  <p className="max-w-[300px] truncate text-sm font-bold text-foreground">
                    {file.name}
                  </p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground">
                    {(file.size / 1024).toFixed(1)} KB · 点击可重新选择
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <div className="space-y-1 text-center">
                  <p className="text-sm font-bold text-foreground">
                    点击选择文件 或 将表格拖拽至此处
                  </p>
                  <p className="text-xs text-muted-foreground">
                    支持格式：.xlsx、.xls、.csv（自动嗅探商品ID、商品名称等列）
                  </p>
                </div>
              </>
            )}
          </div>

          {/* 提示信息 */}
          <div className="space-y-1.5 rounded-2xl border border-black/[0.07] bg-black/[0.02] p-4 text-xs text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.025]">
            <div className="flex items-center gap-1.5 font-bold text-foreground">
              <AlertCircle className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              <span>智能处理说明</span>
            </div>
            <p>1. 上传后系统会自动建立待配对池，支持随时断点继续配对。</p>
            <p>2. 系统将自动初筛相同品名或条形码的商品并打上推荐标记。</p>
          </div>
        </div>

        {/* 分区底栏 */}
        <div className="flex items-center justify-end gap-2.5 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isUploading}
            className="h-10 cursor-pointer rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-45 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleUpload()}
            disabled={!file || isUploading}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-6 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-white dark:text-black"
          >
            {isUploading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>正在解析中...</span>
              </>
            ) : (
              <span>开始解析与建档</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
