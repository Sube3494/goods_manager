"use client";

import { useEffect, useRef, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, LockKeyhole, LockKeyholeOpen, ShieldAlert, ShieldCheck, Wifi, WifiOff } from "lucide-react";
import { useTheme } from "next-themes";
import { useToast } from "@/components/ui/Toast";
import type { TTLockLockDetail } from "@/lib/types";

function ScanUnlockInner() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { theme, setTheme } = useTheme();
  const lockIdParam = searchParams.get("lockId");
  const lockId = lockIdParam ? Number(lockIdParam) : null;
  const token = searchParams.get("token") || "";

  const [lock, setLock] = useState<TTLockLockDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [unlockSuccess, setUnlockSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const previousThemeRef = useRef<string | null>(null);
  const hasForcedSystemThemeRef = useRef(false);

  useEffect(() => {
    if (hasForcedSystemThemeRef.current) {
      return;
    }
    previousThemeRef.current = theme ?? null;
    hasForcedSystemThemeRef.current = true;
    setTheme("system");

    return () => {
      if (previousThemeRef.current) {
        setTheme(previousThemeRef.current);
      }
    };
  }, [setTheme, theme]);

  useEffect(() => {
    if (!lockId) {
      setErrorMsg("无效的门锁 ID");
      setIsLoading(false);
      return;
    }
    if (!token) {
      setErrorMsg("缺少开锁授权凭证 (Token)");
      setIsLoading(false);
      return;
    }

    const loadDetail = async () => {
      try {
        const response = await fetch(
          `/api/ttlock/locks/${lockId}/public-detail?token=${encodeURIComponent(token)}`,
          { cache: "no-store" }
        );
        const data = (await response.json()) as { lock?: TTLockLockDetail; error?: string };
        if (!response.ok) {
          throw new Error(data?.error || "加载安全直达页失败");
        }
        setLock(data.lock || null);
      } catch (error) {
        console.error("Failed to load lock detail:", error);
        setErrorMsg(error instanceof Error ? error.message : "获取门锁详情失败，请检查链接或网络。");
      } finally {
        setIsLoading(false);
      }
    };

    void loadDetail();
  }, [lockId, token]);

  const handleUnlock = async () => {
    if (!lockId || !token) return;
    const normalizedCode = verificationCode.replace(/\D/g, "").slice(-4);
    if (normalizedCode.length !== 4) {
      showToast("请输入订单号后四位或顾客手机号后四位", "error");
      return;
    }
    setIsUnlocking(true);
    try {
      const response = await fetch(
        `/api/ttlock/locks/${lockId}/public-unlock?token=${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            verificationCode: normalizedCode,
          }),
        }
      );
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data?.error || "开锁失败");
      }
      setUnlockSuccess(true);
      showToast("开锁指令已发送", "success");
      setTimeout(() => setUnlockSuccess(false), 5000);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "开锁失败", "error");
    } finally {
      setIsUnlocking(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[85dvh] flex-col items-center justify-center bg-white p-6 text-slate-900 dark:bg-[#0b0f19] dark:text-slate-100">
        <Loader2 size={30} className="animate-spin text-sky-500" />
        <span className="mt-4 text-sm font-medium text-slate-500 dark:text-slate-400">
          正在建立安全通道...
        </span>
      </div>
    );
  }

  if (errorMsg || !lock) {
    return (
      <div className="flex min-h-[85dvh] flex-col items-center justify-center bg-white p-6 text-center text-slate-900 dark:bg-[#0b0f19] dark:text-slate-100">
        <div className="flex h-16 w-16 items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-500">
          <ShieldAlert size={32} />
        </div>
        <h1 className="mt-4 text-xl font-black tracking-tight">安全校验失败</h1>
        <p className="mt-2 max-w-xs text-xs leading-5 text-slate-500 dark:text-slate-400">
          {errorMsg || "无法识别此二维码链接，或开锁授权已失效。"}
        </p>
        <p className="mt-4 max-w-xs text-[11px] leading-5 text-slate-400 dark:text-slate-500">
          非系统生成的合法二维码无法访问此页面，请联系商家重新获取。
        </p>
      </div>
    );
  }

  const isOnline = Boolean(lock.hasGateway) || lock.isOnline === true;
  const normalizedVerificationCode = verificationCode.replace(/\D/g, "").slice(-4);
  const hasValidVerificationCode = normalizedVerificationCode.length === 4;

  return (
    <div className="flex min-h-[85dvh] flex-col justify-between bg-white p-4 text-slate-900 dark:bg-[#0b0f19] dark:text-slate-100 sm:p-6">
      {/* 顶栏 */}
      <div className="mx-auto flex w-full max-w-sm items-center justify-between border-b border-black/[0.06] pb-3.5 dark:border-white/[0.08]">
        <div className="flex items-center gap-2">
          <ShieldCheck size={17} className="text-emerald-600 dark:text-emerald-400" />
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            扫码安全远程开锁
          </span>
        </div>
        <span
          className={
            isOnline
              ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400"
              : "inline-flex items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400"
          }
        >
          {isOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
          <span>{isOnline ? "设备在线" : "设备离线"}</span>
        </span>
      </div>

      {/* 主操作区 */}
      <div className="mx-auto my-8 flex w-full max-w-sm flex-1 flex-col items-center justify-center text-center">
        <h1 className="text-3xl font-black tracking-tight text-slate-900 dark:text-white">
          扫码开锁
        </h1>
        {lock.lockAlias || lock.lockName ? (
          <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            {lock.lockAlias || lock.lockName}
          </p>
        ) : null}

        <div className="mt-5 w-full rounded-2xl border border-rose-500/20 bg-rose-500/[0.07] px-4 py-3.5 text-left">
          <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">开锁前身份验证</div>
          <p className="mt-1.5 text-[15px] font-black leading-7 text-rose-950 dark:text-rose-50 sm:text-base">
            请输入{" "}
            <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-amber-950">
              订单号后四位
            </span>{" "}
            或{" "}
            <span className="rounded-md bg-amber-300 px-1.5 py-0.5 text-amber-950">
              顾客手机后四位
            </span>
          </p>
        </div>

        <input
          inputMode="numeric"
          maxLength={4}
          value={verificationCode}
          onChange={(event) => {
            setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 4));
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && isOnline && hasValidVerificationCode && !isUnlocking) {
              void handleUnlock();
            }
          }}
          placeholder="请输入 4 位数字"
          className="mt-5 h-13 w-full rounded-2xl border border-black/12 bg-black/[0.02] px-4 text-center font-mono text-xl font-black tracking-[0.4em] text-slate-900 outline-none transition-colors placeholder:font-sans placeholder:text-sm placeholder:font-medium placeholder:tracking-normal focus:border-rose-500/50 focus:bg-white dark:border-white/12 dark:bg-[#111622] dark:text-white dark:focus:bg-[#151c2b]"
        />

        <div className="mt-8 flex w-full flex-col items-center justify-center">
          <button
            type="button"
            onClick={() => void handleUnlock()}
            disabled={isUnlocking || !isOnline || !hasValidVerificationCode}
            className={`relative flex h-36 w-36 flex-col items-center justify-center rounded-full transition-colors ${
              unlockSuccess
                ? "bg-emerald-600 text-white shadow-lg shadow-emerald-600/25"
                : !isOnline || !hasValidVerificationCode
                  ? "cursor-not-allowed border border-black/10 bg-black/[0.04] text-slate-400 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-500"
                  : "cursor-pointer bg-rose-600 text-white shadow-lg shadow-rose-600/25 hover:bg-rose-500"
            }`}
          >
            {isUnlocking ? (
              <Loader2 size={36} className="animate-spin" />
            ) : unlockSuccess ? (
              <LockKeyholeOpen size={36} />
            ) : (
              <LockKeyhole size={36} />
            )}

            <span className="mt-2 text-sm font-black">
              {isUnlocking
                ? "开锁中..."
                : unlockSuccess
                  ? "已成功开锁"
                  : !isOnline
                    ? "设备已离线"
                    : !hasValidVerificationCode
                      ? "先输入后四位"
                      : "验证并开锁"}
            </span>
          </button>

          {!isOnline ? (
            <p className="mt-6 w-full rounded-2xl border border-rose-500/20 bg-rose-500/[0.07] px-4 py-3 text-xs font-semibold leading-5 text-rose-700 dark:text-rose-300">
              当前门锁已离线，无法通过云端远程开启，请联系商家或使用现场方式开门。
            </p>
          ) : !hasValidVerificationCode ? (
            <p className="mt-6 w-full rounded-2xl border border-amber-500/20 bg-amber-500/[0.08] px-4 py-3 text-xs font-semibold leading-5 text-amber-800 dark:text-amber-300">
              输入上方 4 位数字后即可点击开锁按钮
            </p>
          ) : null}
        </div>

        <p className="mt-10 text-center text-xs font-medium leading-5 text-slate-500 dark:text-slate-400">
          如果还是打不开，请直接联系商家处理
        </p>
      </div>
    </div>
  );
}

export default function ScanUnlockPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[85dvh] flex-col items-center justify-center bg-white p-6 text-slate-900 dark:bg-[#0b0f19] dark:text-slate-100">
          <Loader2 size={30} className="animate-spin text-sky-500" />
          <span className="mt-4 text-sm font-medium text-slate-500 dark:text-slate-400">
            正在初始化页面...
          </span>
        </div>
      }
    >
      <ScanUnlockInner />
    </Suspense>
  );
}
