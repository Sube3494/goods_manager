"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { AutoPickOrder } from "@/lib/types";
import {
  canShowRiderDistance,
  fetchSharedRiderTrail,
  getCachedRiderTrail,
  getCachedRiderTrailEntry,
  getRiderDistance,
  getRiderTrailKey,
  subscribeRiderTrail,
} from "@/lib/riderDistance";

const POLL_INTERVAL_MS = 30_000;
const FRESH_WINDOW_MS = 25_000;

export function RiderDistance({ order }: { order: AutoPickOrder }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const enabled = canShowRiderDistance(order);
  const key = getRiderTrailKey(order.id, order.deliveryId);

  const subscribe = useCallback(
    (onStoreChange: () => void) => subscribeRiderTrail(key, onStoreChange),
    [key],
  );
  const getSnapshot = useCallback(() => getCachedRiderTrail(key), [key]);
  const trail = useSyncExternalStore(subscribe, getSnapshot, () => null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !visible) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const scheduleNext = () => {
      if (disposed) return;
      const cached = getCachedRiderTrailEntry(key);
      const elapsed = cached ? Date.now() - cached.updatedAt : POLL_INTERVAL_MS;
      const delay = Math.max(5_000, POLL_INTERVAL_MS - Math.min(elapsed, POLL_INTERVAL_MS - 5_000));
      timer = setTimeout(() => void refresh(), cached && elapsed < FRESH_WINDOW_MS ? delay : POLL_INTERVAL_MS);
    };

    async function refresh() {
      if (document.visibilityState === "hidden") {
        timer = setTimeout(() => void refresh(), POLL_INTERVAL_MS);
        return;
      }
      try {
        await fetchSharedRiderTrail(order.id, order.deliveryId, {
          maxAgeMs: FRESH_WINDOW_MS,
          timeoutMs: 20_000,
        });
      } catch {
        // 偶发网络波动时保留上一次有效缓存，避免距离闪烁消失
      } finally {
        scheduleNext();
      }
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !disposed) {
        const cached = getCachedRiderTrailEntry(key);
        if (!cached || Date.now() - cached.updatedAt >= FRESH_WINDOW_MS) {
          clearTimeout(timer);
          void refresh();
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    void refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [enabled, visible, order.id, order.deliveryId, key]);

  const summary = getRiderDistance(order, trail);
  return (
    <span
      ref={ref}
      className={
        summary
          ? "inline-flex shrink-0 whitespace-nowrap"
          : "pointer-events-none absolute h-px w-px overflow-hidden"
      }
    >
      {summary ? (
        <span
          className={
            summary.phase === "pickup"
              ? "text-orange-600 dark:text-orange-400"
              : "text-emerald-600 dark:text-emerald-400"
          }
          title={`骑手距离${summary.phase === "pickup" ? "门店" : "顾客"}${summary.estimated ? "（直线估算）" : ""}，与地图实时同步`}
        >
          ({summary.label} {summary.distance})
        </span>
      ) : null}
    </span>
  );
}
