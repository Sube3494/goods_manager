"use client";

import { useState, useRef } from "react";
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, EyeOff, Ban, Trash2, Loader2 } from "lucide-react";
import * as XLSX from "xlsx";
import { ImportModalLayout, importCancelClassName, importConfirmClassName } from "./ImportModalLayout";
import { cn } from "@/lib/utils";

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (data: Record<string, unknown>[] | Record<string, unknown[]>) => Promise<void> | void;
  title?: string;
  description?: string;
  dropzoneText?: string;
  templateData?: Record<string, unknown>[];
  templateFileName?: string;
  multiSheet?: boolean;
  importStatus?: { progress: number | null; title: string; description: string };
}

export function ImportModal({
  isOpen,
  onClose,
  onImport,
  title = "导入数据",
  description,
  dropzoneText = "点击上传或拖拽 Excel 文件",
  templateData,
  templateFileName = "导入模版.xlsx",
  multiSheet = false,
  importStatus,
}: ImportModalProps) {
  const [dragActive, setDragActive] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewData, setPreviewData] = useState<Record<string, unknown>[]>([]);
  const [ignoredColumns, setIgnoredColumns] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const displayProgress = importStatus ? importStatus.progress : progress;

  const isRequiredColumn = (key: string) => {
    const norm = key.trim().toLowerCase();
    return norm.startsWith("*") || norm === "商品名称" || norm === "name" || norm === "名称";
  };

  const toggleIgnoreColumn = (colKey: string) => {
    if (isRequiredColumn(colKey)) return;
    setIgnoredColumns((prev) => {
      const next = new Set(prev);
      if (next.has(colKey)) {
        next.delete(colKey);
      } else {
        next.add(colKey);
      }
      return next;
    });
  };

  const handleDownloadTemplate = () => {
    if (!templateData) return;
    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
    XLSX.writeFile(wb, templateFileName);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const processFile = async (selectedFile: File) => {
    setError(null);
    setIgnoredColumns(new Set());
    if (!selectedFile.name.match(/\.(xlsx|xls|csv)$/)) {
      setError("请上传有效的 Excel 或 CSV 文件");
      return;
    }

    setFile(selectedFile);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: "binary" });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { raw: false, defval: "" });
        setPreviewData(json.slice(0, 5));
      } catch (err) {
        console.error(err);
        setError("文件解析失败");
      }
    };
    reader.readAsBinaryString(selectedFile);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      void processFile(e.dataTransfer.files[0]);
    }
  };

  const handleConfirm = () => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (e) => {
      const data = e.target?.result;
      const workbook = XLSX.read(data, { type: "binary" });

      const filterRow = (row: Record<string, unknown>) => {
        if (ignoredColumns.size === 0) return row;
        const clean: Record<string, unknown> = {};
        Object.keys(row).forEach((key) => {
          if (!ignoredColumns.has(key)) {
            clean[key] = row[key];
          }
        });
        return clean;
      };

      let importData: Record<string, unknown>[] | Record<string, unknown[]>;
      if (multiSheet) {
        const result: Record<string, unknown[]> = {};
        workbook.SheetNames.forEach((name) => {
          const sheet = workbook.Sheets[name];
          const rawData = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { raw: false, defval: "" });
          result[name] = rawData.map(filterRow);
        });
        importData = result;
      } else {
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rawData = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { raw: false, defval: "" });
        importData = rawData.map((row) => ({
          ...filterRow(row),
          __sheetName: sheetName,
        }));
      }

      setIsImporting(true);
      setProgress(0);

      const progressTimer = importStatus
        ? undefined
        : setInterval(() => {
            setProgress((prev) => {
              if (prev >= 95) {
                clearInterval(progressTimer);
                return 95;
              }
              const step = Math.max(1, Math.floor((98 - prev) * 0.15));
              return prev + step;
            });
          }, 100);

      try {
        await onImport(importData);
        clearInterval(progressTimer);
        setProgress(100);
        setTimeout(() => {
          setIsImporting(false);
          setPreviewData([]);
          setFile(null);
          onClose();
        }, 300);
      } catch (err) {
        clearInterval(progressTimer);
        setIsImporting(false);
        setError(err instanceof Error ? err.message : "导入失败");
      }
    };
    reader.readAsBinaryString(file);
  };

  const colCount = previewData.length > 0 ? Object.keys(previewData[0] || {}).length : 0;
  const dynamicMaxWidth =
    colCount >= 7
      ? "max-w-5xl md:max-w-5xl lg:max-w-6xl"
      : colCount >= 4
        ? "max-w-3xl md:max-w-4xl"
        : "max-w-2xl";

  return (
    <ImportModalLayout
      isOpen={isOpen}
      isImporting={isImporting}
      title={title}
      description={description}
      onClose={onClose}
      className={dynamicMaxWidth}
      footer={
        <>
          <button
            type="button"
            disabled={isImporting}
            onClick={onClose}
            className={importCancelClassName}
          >
            取消
          </button>
          <button
            type="button"
            disabled={!file || isImporting}
            onClick={handleConfirm}
            className={importConfirmClassName}
          >
            {isImporting ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                正在导入...
              </>
            ) : (
              <>
                <CheckCircle size={15} />
                确认导入
              </>
            )}
          </button>
        </>
      }
    >
      {isImporting ? (
        <div className="flex flex-col items-center justify-center py-10 px-4 space-y-5">
          <div className="relative flex h-28 w-28 items-center justify-center rounded-full border border-black/10 bg-black/[0.015] dark:border-white/12 dark:bg-white/[0.03]">
            <svg className="h-24 w-24 -rotate-90 transform">
              <circle
                cx="48"
                cy="48"
                r="40"
                stroke="currentColor"
                strokeWidth="6"
                fill="transparent"
                className="text-black/[0.08] dark:text-white/[0.08]"
              />
              <circle
                cx="48"
                cy="48"
                r="40"
                stroke="currentColor"
                strokeWidth="6"
                fill="transparent"
                strokeDasharray={251.2}
                strokeDashoffset={251.2 - (251.2 * (displayProgress ?? 0)) / 100}
                className={cn(
                  "transition-[stroke-dashoffset] duration-300 ease-out",
                  displayProgress === 100 ? "text-emerald-500" : "text-sky-500"
                )}
                strokeLinecap="round"
              />
            </svg>
            <span className="absolute font-mono text-2xl font-black tabular-nums text-foreground">
              {displayProgress === null ? (
                <Loader2 size={28} className="animate-spin text-sky-500" aria-label="正在处理" />
              ) : (
                `${displayProgress}%`
              )}
            </span>
          </div>

          <div className="text-center space-y-1.5">
            <p className="text-base font-black text-foreground">
              {importStatus?.title || "正在安全导入商品数据..."}
            </p>
            <p className="text-xs text-muted-foreground" role="status">
              {importStatus?.description || "正在写入库并生成关联关系，请勿关闭窗口"}
            </p>
          </div>

          <div className="h-2 w-full max-w-md overflow-hidden rounded-full border border-black/[0.06] bg-black/[0.05] dark:border-white/[0.08] dark:bg-white/[0.06]">
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-300 ease-out",
                displayProgress === 100 ? "bg-emerald-500" : "bg-sky-500"
              )}
              style={{ width: displayProgress === null ? "60%" : `${displayProgress}%` }}
            />
          </div>
        </div>
      ) : !previewData.length ? (
        <div
          className={cn(
            "group relative flex h-68 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 transition-colors",
            dragActive
              ? "border-sky-500 bg-sky-500/[0.06]"
              : "border-black/12 bg-black/[0.015] hover:border-sky-500/45 hover:bg-sky-500/[0.03] dark:border-white/15 dark:bg-white/[0.02]"
          )}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
        >
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => e.target.files?.[0] && void processFile(e.target.files[0])}
          />
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Upload size={26} />
          </div>
          <p className="text-sm sm:text-base font-bold text-foreground text-center">{dropzoneText}</p>
          <p className="mt-1.5 text-xs text-muted-foreground">支持 .xlsx、.xls、.csv 格式</p>

          {templateData && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleDownloadTemplate();
              }}
              className="mt-6 inline-flex h-9.5 items-center gap-1.5 rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.05] dark:hover:bg-white/10 cursor-pointer"
            >
              <FileSpreadsheet size={15} className="text-emerald-600 dark:text-emerald-400" />
              下载模板文件
            </button>
          )}
          {error && (
            <div className="mt-5 flex items-center rounded-full border border-rose-500/20 bg-rose-500/10 px-4 py-1.5 text-xs font-bold text-rose-600 dark:text-rose-400">
              <AlertCircle size={14} className="mr-1.5 shrink-0" />
              {error}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <FileSpreadsheet size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-foreground">{file?.name}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">文件解析完成，准备导入系统</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setPreviewData([]);
                setIgnoredColumns(new Set());
              }}
              className="inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full border border-rose-500/25 bg-rose-500/10 px-3.5 text-xs font-bold text-rose-600 transition-colors hover:bg-rose-500 hover:text-white dark:text-rose-400 cursor-pointer"
              title="移除已上传文件并重新选择"
            >
              <Trash2 size={13} />
              <span>移除文件</span>
            </button>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-white/[0.02]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] bg-black/[0.02] px-4 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.03]">
              <div className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                数据预览 (前 5 条)
              </div>

              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="hidden sm:inline text-[11px] text-muted-foreground/80">
                  拖动底部滚动条可查看更多列
                </span>
                <span>
                  点击表头可 <strong className="font-bold text-amber-600 dark:text-amber-400">忽略/恢复</strong> 列
                </span>
                {ignoredColumns.size > 0 && (
                  <span className="rounded-full bg-amber-500/12 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums text-amber-600 dark:text-amber-400">
                    已忽略 {ignoredColumns.size} 列
                  </span>
                )}
              </div>
            </div>

            <div className="relative">
              <div
                onWheel={(e) => {
                  if (e.deltaY !== 0) {
                    e.currentTarget.scrollLeft += e.deltaY;
                  }
                }}
                onMouseDown={(e) => {
                  const ele = e.currentTarget;
                  const startX = e.pageX - ele.offsetLeft;
                  const scrollLeft = ele.scrollLeft;
                  const onMouseMove = (me: MouseEvent) => {
                    const x = me.pageX - ele.offsetLeft;
                    const walk = (x - startX) * 1.5;
                    ele.scrollLeft = scrollLeft - walk;
                  };
                  const onMouseUp = () => {
                    window.removeEventListener("mousemove", onMouseMove);
                    window.removeEventListener("mouseup", onMouseUp);
                  };
                  window.addEventListener("mousemove", onMouseMove);
                  window.addEventListener("mouseup", onMouseUp);
                }}
                className="max-h-72 overflow-x-auto overflow-y-auto pb-3 touch-pan-x touch-pan-y cursor-grab active:cursor-grabbing [&::-webkit-scrollbar]:h-2.5 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-black/[0.06] dark:[&::-webkit-scrollbar-track]:bg-white/[0.06] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-black/20 dark:[&::-webkit-scrollbar-thumb]:bg-white/25 hover:[&::-webkit-scrollbar-thumb]:bg-sky-500"
              >
                {(() => {
                  const colKeys = Object.keys(previewData[0] || {});
                  const minWidthPx = Math.max(900, colKeys.length * 190);
                  return (
                    <table
                      className="text-xs sm:text-sm text-left border-collapse"
                      style={{ minWidth: `${minWidthPx}px`, width: "100%" }}
                    >
                      <thead className="sticky top-0 z-10 border-b border-black/[0.08] bg-slate-50 text-muted-foreground dark:border-white/[0.08] dark:bg-[#182032]">
                        <tr>
                          {colKeys.map((key) => {
                            const isIgnored = ignoredColumns.has(key);
                            const isReq = isRequiredColumn(key);
                            return (
                              <th
                                key={key}
                                onClick={() => !isReq && toggleIgnoreColumn(key)}
                                className={cn(
                                  "min-w-[150px] whitespace-nowrap border-b border-black/[0.06] px-4 py-2.5 font-semibold select-none transition-colors group dark:border-white/[0.06]",
                                  isReq ? "cursor-default" : "cursor-pointer",
                                  !isReq &&
                                    (isIgnored
                                      ? "bg-amber-500/12 text-amber-600 dark:text-amber-400"
                                      : "hover:bg-sky-500/10 hover:text-sky-600 dark:hover:text-sky-400")
                                )}
                                title={
                                  isReq
                                    ? "核心必填项目，不可忽略"
                                    : isIgnored
                                      ? "点击取消忽略，恢复导入此列"
                                      : "点击忽略此列，不导入系统"
                                }
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={cn(
                                      "font-semibold",
                                      isIgnored && "line-through opacity-65 text-amber-600 dark:text-amber-400"
                                    )}
                                  >
                                    {key.startsWith("*") ? (
                                      <span className="inline-flex items-center gap-0.5">
                                        <span className="text-rose-500 text-xs">*</span>
                                        {key.slice(1)}
                                      </span>
                                    ) : (
                                      key
                                    )}
                                  </span>
                                  {isReq ? (
                                    <span className="text-[10px] font-medium text-muted-foreground/65 shrink-0">
                                      必填
                                    </span>
                                  ) : isIgnored ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300 shrink-0">
                                      <Ban size={10} />
                                      已忽略
                                    </span>
                                  ) : (
                                    <span className="opacity-0 transition-opacity group-hover:opacity-100 text-muted-foreground hover:text-amber-500 text-xs shrink-0">
                                      <EyeOff size={13} />
                                    </span>
                                  )}
                                </div>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
                        {previewData.map((row, i) => (
                          <tr
                            key={i}
                            className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.03]"
                          >
                            {Object.entries(row).map(([colKey, val], j) => {
                              const isIgnored = ignoredColumns.has(colKey);
                              return (
                                <td
                                  key={j}
                                  className={cn(
                                    "max-w-[240px] truncate px-4 py-2.5 font-normal text-foreground/85 transition-colors",
                                    isIgnored &&
                                      "bg-amber-500/5 text-amber-700/60 line-through opacity-40 dark:text-amber-300/60"
                                  )}
                                >
                                  {String(val ?? "-")}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>
      )}
    </ImportModalLayout>
  );
}
