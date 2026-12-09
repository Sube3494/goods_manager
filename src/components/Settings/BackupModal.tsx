"use client";

import { useEffect, useState } from "react";
import { Download, Upload, X, Loader2, CheckCircle2, AlertCircle, KeyRound } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

interface BackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: "export" | "import";
  file?: File;
  requirePassword?: boolean;
  onAction: (password: string, onProgress: (p: number) => void) => Promise<void>;
}

type ModalState = "password" | "processing" | "success" | "error";

function BackupModalContent({
  onClose,
  type,
  file,
  requirePassword = true,
  onAction,
}: Omit<BackupModalProps, "isOpen">) {
  const [state, setState] = useState<ModalState>("password");
  const [password, setPassword] = useState("");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const isExportWithOptionalPassword = type === "export" && !requirePassword;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && state !== "processing") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, state]);

  const handleConfirm = async () => {
    if (requirePassword && password.length < 6) {
      setError("密码至少需要 6 位字符");
      return;
    }

    if (isExportWithOptionalPassword && password.length > 0 && password.length < 6) {
      setError("密码至少需要 6 位字符");
      return;
    }

    setError("");
    setProgress(0);
    setState("processing");

    try {
      await onAction(password, (p) => setProgress(p));
      setState("success");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "操作执行失败");
      setState("error");
    }
  };

  return (
    <div className="fixed inset-0 z-9999 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/55"
        onClick={() => {
          if (state !== "processing") onClose();
        }}
      />
      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-[28px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622]">
        {/* 顶栏 */}
        <div className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.07]">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border",
                type === "export"
                  ? "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                  : "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              )}
            >
              {type === "export" ? <Download size={18} /> : <Upload size={18} />}
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-black text-foreground">
                {type === "export" ? "数据加密备份" : "系统数据恢复"}
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {type === "export" ? "打包并加密所有业务数据" : "解密并全量覆盖现有数据"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={state === "processing"}
            aria-label="关闭"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/12 dark:hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>

        {/* 内容区 */}
        <div className="p-6">
          {state === "password" && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.02]">
                <div className="mb-3 flex items-center gap-2 text-xs font-bold text-foreground">
                  <KeyRound size={15} className="text-sky-500" />
                  <span>
                    {type === "export"
                      ? requirePassword
                        ? "设置备份加密密码"
                        : "设置备份密码（可留空）"
                      : requirePassword
                        ? "输入备份解密密码"
                        : "确认执行备份恢复"}
                  </span>
                </div>

                {requirePassword || type === "export" ? (
                  <>
                    <input
                      type="password"
                      autoFocus
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        type === "export"
                          ? requirePassword
                            ? "设置 6 位以上安全密码"
                            : "留空使用内置密钥，或填 6 位以上自定义密码"
                          : "输入备份时的加密密码"
                      }
                      className="h-10 w-full rounded-full border border-black/10 bg-white px-4 font-mono text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-[#111622]"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void handleConfirm();
                      }}
                    />
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      {type === "export"
                        ? requirePassword
                          ? "要求：至少 6 位，支持字母、数字及符号"
                          : "可留空直接导出；如需单独加密，填写至少 6 位密码"
                        : "请输入备份导出时设置的对应密码"}
                    </p>
                  </>
                ) : (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
                    系统将自动使用内置备份密钥完成服务器归档解密恢复；若为自定义加密包，请确保使用导出时的对应方式恢复。
                  </div>
                )}

                {error && (
                  <p className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-rose-500">
                    <AlertCircle size={13} />
                    <span>{error}</span>
                  </p>
                )}

                <p className="mt-3.5 text-[11px] leading-relaxed text-muted-foreground">
                  {type === "export"
                    ? requirePassword
                      ? "请务必牢记此密码，丢失后备份文件将无法解密恢复。"
                      : "留空导出时使用内置备份密钥；自定义密码请妥善保管。"
                    : `即将恢复备份文件：${file?.name || "未知"}`}
                </p>
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 cursor-pointer rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-white/[0.04] dark:hover:bg-white/10"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => { void handleConfirm(); }}
                  className={cn(
                    "h-10 flex-1 cursor-pointer rounded-full px-5 text-xs font-bold transition-opacity hover:opacity-90",
                    type === "export"
                      ? "bg-foreground text-background dark:bg-white dark:text-black"
                      : "bg-emerald-600 text-white"
                  )}
                >
                  {type === "export" ? "开始加密导出" : "校验并开始恢复"}
                </button>
              </div>
            </div>
          )}

          {state === "processing" && (
            <div className="flex flex-col items-center py-6 text-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <Loader2 size={28} className="animate-spin" />
              </div>
              <h4 className="text-base font-black text-foreground">
                正在{type === "export" ? "聚合数据并处理加密" : "解密并同步数据库"}...
              </h4>
              <p className="mt-1.5 text-xs text-muted-foreground">请勿关闭窗口或断开网络连接</p>

              <div className="mt-6 h-2 w-full overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-sky-500 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                />
              </div>
              <div className="mt-2 font-mono text-xs font-bold tabular-nums text-muted-foreground">{progress}%</div>
            </div>
          )}

          {state === "success" && (
            <div className="flex flex-col items-center py-6 text-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 size={30} />
              </div>
              <h4 className="text-base font-black text-foreground">
                {type === "export" ? "导出准备就绪" : "系统恢复成功"}
              </h4>
              <p className="mt-1.5 max-w-xs text-xs leading-relaxed text-muted-foreground">
                {type === "export"
                  ? "加密备份包已生成并开始下载。"
                  : "所有核心数据已同步完成，页面将自动刷新。"}
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 h-10 cursor-pointer rounded-full bg-foreground px-8 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
              >
                关闭窗口
              </button>
            </div>
          )}

          {state === "error" && (
            <div className="flex flex-col items-center py-6 text-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-500">
                <AlertCircle size={30} />
              </div>
              <h4 className="text-base font-black text-foreground">操作发生错误</h4>
              <p className="mt-1.5 text-xs text-rose-500">{error}</p>
              <button
                type="button"
                onClick={() => setState("password")}
                className="mt-6 h-10 cursor-pointer rounded-full bg-foreground px-8 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
              >
                返回重试
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function BackupModal({ isOpen, ...rest }: BackupModalProps) {
  if (!isOpen || typeof document === "undefined") return null;
  return createPortal(<BackupModalContent {...rest} />, document.body);
}
