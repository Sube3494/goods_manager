"use client";

import { useEffect, useRef } from "react";
import { useUser } from "@/hooks/useUser";
import { useToast } from "@/components/ui/Toast";
import type { AutoPickOrderEvent } from "@/lib/autoPickOrderEvents";
import {
  buildNotificationContent,
  classifyOrderNotificationEvent,
  loadOrderNotificationSettings,
  normalizeNotificationPlatform,
  ORDER_NOTIFICATION_CHANGE_EVENT,
  playOrderNotificationSound,
  showDesktopNotification,
  type OrderNotificationSettings,
} from "@/lib/orderNotifications";

export function OrderNotificationListener() {
  const { user } = useUser();
  const { showToast } = useToast();
  const userId = user?.id;
  const settingsRef = useRef<OrderNotificationSettings | null>(null);
  const recentKeysRef = useRef<Map<string, number>>(new Map());

  // 监听 Service Worker 通知快捷按钮（如“一键自配”）
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; orderId?: string; orderNo?: string; isTest?: boolean } | null;
      if (!data || data.type !== "PICKNOTE_SELF_DELIVERY" || !data.orderId) return;

      if (data.isTest) {
        showToast("已收到「拣货后自配」快捷按钮点击（测试订单未实际操作）", "success");
        return;
      }

      void (async () => {
        try {
          const res = await fetch(`/api/orders/${encodeURIComponent(data.orderId!)}/queue-self-delivery`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ enabled: true }),
          });
          const body = await res.json().catch(() => null);
          if (!res.ok) {
            throw new Error(body?.error || "设置拣货后自配失败");
          }
          showToast(body?.message || "已标记，拣货完成后自动自配", "success");
        } catch (error) {
          showToast(error instanceof Error ? error.message : "设置拣货后自配失败", "error");
        }
      })();
    };

    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", handleSwMessage);
    };
  }, [showToast]);

  useEffect(() => {
    if (!userId) {
      settingsRef.current = null;
      return;
    }

    const syncSettings = () => {
      settingsRef.current = loadOrderNotificationSettings(userId);
    };
    syncSettings();

    const handleChange = (e: Event) => {
      const detail = (e as CustomEvent<{ userId?: string; settings?: OrderNotificationSettings }>).detail;
      if (detail?.userId === userId && detail.settings) {
        settingsRef.current = detail.settings;
      } else {
        syncSettings();
      }
    };

    const handleStorage = () => syncSettings();
    window.addEventListener(ORDER_NOTIFICATION_CHANGE_EVENT, handleChange);
    window.addEventListener("storage", handleStorage);

    const source = new EventSource("/api/orders/events");

    const onOrderUpdate = (event: MessageEvent) => {
      const settings = settingsRef.current;
      if (!settings || !settings.enabled) return;
      if (!settings.desktopEnabled && !settings.soundEnabled) return;

      let payload: AutoPickOrderEvent;
      try {
        payload = JSON.parse(event.data) as AutoPickOrderEvent;
      } catch {
        return;
      }

      const eventKey = classifyOrderNotificationEvent(payload);
      if (!eventKey || !settings.events[eventKey]) return;

      if (settings.onlyRealOrders && payload.isBrush) return;

      if (settings.platforms.length > 0) {
        const normalizedPlatform = normalizeNotificationPlatform(payload.platform);
        if (!settings.platforms.includes(normalizedPlatform)) return;
      }

      if (settings.shops.length > 0) {
        const shopName = String(payload.shopName || "").trim();
        if (!shopName || !settings.shops.includes(shopName)) return;
      }

      // 15 秒内同单同类型去重
      const now = Date.now();
      const dedupeKey = `${payload.orderId || payload.orderNo || "unknown"}:${eventKey}`;
      const lastAt = recentKeysRef.current.get(dedupeKey) || 0;
      if (now - lastAt < 15_000) return;
      recentKeysRef.current.set(dedupeKey, now);

      // 清理过期去重记录
      if (recentKeysRef.current.size > 200) {
        for (const [k, t] of recentKeysRef.current.entries()) {
          if (now - t > 60_000) recentKeysRef.current.delete(k);
        }
      }

      const shouldShowDesktop =
        settings.desktopEnabled &&
        (!settings.onlyWhenBackground || document.hidden || !document.hasFocus());

      if (shouldShowDesktop) {
        const { title, body, platform, image, canQuickSelfDelivery } = buildNotificationContent(eventKey, payload);
        void showDesktopNotification(title, body, dedupeKey, "/orders", platform, {
          orderId: payload.orderId,
          orderNo: payload.orderNo,
          image,
          canQuickSelfDelivery,
        });
      }

      if (settings.soundEnabled) {
        void playOrderNotificationSound(userId, eventKey, settings);
      }
    };

    source.addEventListener("order-update", onOrderUpdate);

    return () => {
      source.removeEventListener("order-update", onOrderUpdate);
      source.close();
      window.removeEventListener(ORDER_NOTIFICATION_CHANGE_EVENT, handleChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [userId]);

  return null;
}
