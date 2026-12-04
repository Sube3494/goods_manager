"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Zenith Dashboard 1:1 顶部路由加载进度条（NProgress 风格）
 * - 高度 2px，颜色跟随 var(--primary)
 * - 右端自带双层发光 .peg，无右上角 spinner
 * - 拦截站内链接点击自动启动，路由完成时冲刺到 100% 并平滑淡出
 */
export function TopRouteLoader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [visible, setVisible] = useState(false);
  const [progress, setProgress] = useState(0);
  const [fadingOut, setFadingOut] = useState(false);

  const trickleTimerRef = useRef<number | null>(null);
  const completeTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const isNavigatingRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (trickleTimerRef.current !== null) {
      window.clearInterval(trickleTimerRef.current);
      trickleTimerRef.current = null;
    }
    if (completeTimerRef.current !== null) {
      window.clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  }, []);

  const finish = useCallback(() => {
    if (!isNavigatingRef.current) return;
    isNavigatingRef.current = false;
    clearTimers();
    setProgress(100);
    setFadingOut(false);

    completeTimerRef.current = window.setTimeout(() => {
      setFadingOut(true);
      completeTimerRef.current = window.setTimeout(() => {
        setVisible(false);
        setFadingOut(false);
        setProgress(0);
      }, 220);
    }, 120);
  }, [clearTimers]);

  const start = useCallback(() => {
    clearTimers();
    isNavigatingRef.current = true;
    setFadingOut(false);
    setVisible(true);
    setProgress(15);

    trickleTimerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) return prev;
        const step = prev < 45 ? 12 : prev < 75 ? 6 : 2;
        return Math.min(90, prev + step);
      });
    }, 180);

    // 兜底超时保护，避免极端情况下进度条悬停
    safetyTimerRef.current = window.setTimeout(() => {
      finish();
    }, 8000);
  }, [clearTimers, finish]);

  // 路由路径或查询参数变化时，结束进度条
  useEffect(() => {
    finish();
  }, [pathname, searchParams, finish]);

  // 监听站内链接点击（包括侧边栏菜单切换）触发顶部进度条
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }

      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        const currentUrl = new URL(window.location.href);
        if (nextUrl.origin !== currentUrl.origin) return;
        if (nextUrl.pathname === currentUrl.pathname && nextUrl.search === currentUrl.search) {
          return;
        }
        start();
      } catch {
        // 忽略非法 URL
      }
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      clearTimers();
    };
  }, [start, clearTimers]);

  if (!visible) return null;

  return (
    <div id="zenith-nprogress" aria-hidden="true">
      <div
        className="bar"
        style={{
          transform: `translate3d(${progress - 100}%, 0, 0)`,
          opacity: fadingOut ? 0 : 1,
        }}
      >
        <div className="peg" />
      </div>
    </div>
  );
}
