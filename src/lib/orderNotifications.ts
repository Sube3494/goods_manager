"use client";

import type { AutoPickOrderEvent } from "@/lib/autoPickOrderEvents";
import {
  isAutoPickOrderCancelledStatus,
  isAutoPickOrderCompletedStatus,
  isAutoPickOrderDeletedStatus,
  isAutoPickOrderDeliveringStatus,
} from "@/lib/autoPickOrderStatus";

export type OrderNotificationEventKey =
  | "new_order"
  | "order_cancelled"
  | "order_delivering"
  | "order_completed"
  | "order_deleted";

export type CustomAudioMeta = {
  fileName: string;
  size: number;
  updatedAt: string;
};

export type OrderNotificationSettings = {
  enabled: boolean;
  desktopEnabled: boolean;
  soundEnabled: boolean;
  soundVolume: number; // 0-100
  onlyWhenBackground: boolean;
  onlyRealOrders: boolean;
  events: Record<OrderNotificationEventKey, boolean>;
  platforms: string[]; // 空数组表示全部平台
  shops: string[]; // 空数组表示全部门店
  customAudioMeta: Partial<Record<OrderNotificationEventKey, CustomAudioMeta>>;
};

export const ORDER_NOTIFICATION_EVENT_OPTIONS: Array<{
  key: OrderNotificationEventKey;
  label: string;
  desc: string;
  tone: string;
}> = [
  { key: "new_order", label: "新订单", desc: "平台推送新的待处理订单时提醒", tone: "emerald" },
  { key: "order_cancelled", label: "订单取消", desc: "订单被取消或全额退款时提醒", tone: "rose" },
  { key: "order_delivering", label: "配送中", desc: "骑手接单或开始配送时提醒", tone: "sky" },
  { key: "order_completed", label: "订单完成", desc: "订单已送达/已完成时提醒", tone: "violet" },
  { key: "order_deleted", label: "订单删除", desc: "平台订单被删除时提醒", tone: "amber" },
];

export const ORDER_NOTIFICATION_PLATFORMS = ["美团", "京东", "淘宝", "抖店", "线下交易"] as const;

export const DEFAULT_ORDER_NOTIFICATION_SETTINGS: OrderNotificationSettings = {
  enabled: false,
  desktopEnabled: true,
  soundEnabled: true,
  soundVolume: 80,
  onlyWhenBackground: false,
  onlyRealOrders: false,
  events: {
    new_order: true,
    order_cancelled: true,
    order_delivering: false,
    order_completed: false,
    order_deleted: false,
  },
  platforms: [],
  shops: [],
  customAudioMeta: {},
};

const STORAGE_PREFIX = "picknote:order-notification-settings:v1:";
export const ORDER_NOTIFICATION_CHANGE_EVENT = "picknote:order-notification-settings-changed";

function getStorageKey(userId: string) {
  return `${STORAGE_PREFIX}${userId}`;
}

export function loadOrderNotificationSettings(userId?: string | null): OrderNotificationSettings {
  if (typeof window === "undefined" || !userId) {
    return DEFAULT_ORDER_NOTIFICATION_SETTINGS;
  }
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return DEFAULT_ORDER_NOTIFICATION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<OrderNotificationSettings>;
    return {
      ...DEFAULT_ORDER_NOTIFICATION_SETTINGS,
      ...parsed,
      soundVolume:
        typeof parsed.soundVolume === "number" && Number.isFinite(parsed.soundVolume)
          ? Math.max(0, Math.min(100, Math.round(parsed.soundVolume)))
          : DEFAULT_ORDER_NOTIFICATION_SETTINGS.soundVolume,
      events: {
        ...DEFAULT_ORDER_NOTIFICATION_SETTINGS.events,
        ...(parsed.events || {}),
      },
      platforms: Array.isArray(parsed.platforms) ? parsed.platforms.filter(Boolean) : [],
      shops: Array.isArray(parsed.shops) ? parsed.shops.filter(Boolean) : [],
      customAudioMeta:
        parsed.customAudioMeta && typeof parsed.customAudioMeta === "object"
          ? parsed.customAudioMeta
          : {},
    };
  } catch {
    return DEFAULT_ORDER_NOTIFICATION_SETTINGS;
  }
}

export function saveOrderNotificationSettings(userId: string, settings: OrderNotificationSettings) {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(getStorageKey(userId), JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent(ORDER_NOTIFICATION_CHANGE_EVENT, { detail: { userId, settings } }));
  } catch (error) {
    console.error("Failed to save order notification settings:", error);
  }
}

export function normalizeNotificationPlatform(platform?: string | null) {
  const raw = String(platform || "").trim();
  const lower = raw.toLowerCase();
  if (!raw || lower === "other" || raw === "其它" || raw === "其他") return "线下交易";
  if (lower.includes("meituan") || raw.includes("美团") || lower.includes("shangou")) return "美团";
  if (lower.includes("jd") || raw.includes("京东") || lower.includes("daojia")) return "京东";
  if (lower.includes("taobao") || raw.includes("淘宝") || lower.includes("ebai")) return "淘宝";
  if (lower.includes("douyin") || lower.includes("doudian") || raw.includes("抖店") || raw.includes("抖音")) return "抖店";
  return raw;
}

export function classifyOrderNotificationEvent(event: AutoPickOrderEvent): OrderNotificationEventKey | null {
  if (event.type === "delete" || isAutoPickOrderDeletedStatus(event.status)) {
    return "order_deleted";
  }

  if (event.isNew) {
    if (isAutoPickOrderCancelledStatus(event.status)) return "order_cancelled";
    return "new_order";
  }

  const prev = event.previousStatus;
  const curr = event.status;
  if (!curr) return null;

  if (isAutoPickOrderCancelledStatus(curr) && !isAutoPickOrderCancelledStatus(prev)) {
    return "order_cancelled";
  }
  if (isAutoPickOrderDeliveringStatus(curr) && !isAutoPickOrderDeliveringStatus(prev)) {
    return "order_delivering";
  }
  if (isAutoPickOrderCompletedStatus(curr) && !isAutoPickOrderCompletedStatus(prev)) {
    return "order_completed";
  }

  return null;
}

export function getPlatformNotificationIconPath(platform?: string | null) {
  const normalized = normalizeNotificationPlatform(platform);
  switch (normalized) {
    case "美团":
      return "/platform/美团.svg";
    case "京东":
      return "/platform/京东.svg";
    case "淘宝":
      return "/platform/淘宝.svg";
    case "抖店":
      return "/platform/doudian.svg";
    case "线下交易":
      return "/platform/线下交易.svg";
    default:
      return "/picknote.png";
  }
}

const platformIconPngCache = new Map<string, string>();

// Windows / macOS 原生通知中心对 SVG 图标支持不一致，渲染前转为 128x128 PNG DataURL 并缓存
async function resolvePlatformNotificationIcon(platform?: string | null): Promise<string> {
  const path = getPlatformNotificationIconPath(platform);
  if (!path.endsWith(".svg")) return path;
  const cached = platformIconPngCache.get(path);
  if (cached) return cached;
  if (typeof window === "undefined") return "/picknote.png";

  try {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    const loaded = await new Promise<boolean>((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = encodeURI(path);
    });
    if (!loaded) return "/picknote.png";

    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "/picknote.png";
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const dataUrl = canvas.toDataURL("image/png");
    platformIconPngCache.set(path, dataUrl);
    return dataUrl;
  } catch {
    return "/picknote.png";
  }
}

export function buildNotificationContent(eventKey: OrderNotificationEventKey, event: AutoPickOrderEvent) {
  const platform = normalizeNotificationPlatform(event.platform);
  const seqText = event.dailySequence && event.dailySequence > 0 ? ` #${event.dailySequence}` : "";
  const shopText = event.shopName || "";
  const amountText =
    typeof event.actualPaid === "number" && event.actualPaid > 0
      ? `¥${(event.actualPaid / 100).toFixed(2)}`
      : "";
  const productLine = String(event.productSummary || "").trim();

  const eventLabels: Record<OrderNotificationEventKey, string> = {
    new_order: "新订单",
    order_cancelled: "已取消",
    order_delivering: "配送中",
    order_completed: "已完成",
    order_deleted: "已删除",
  };

  const title = shopText
    ? `${shopText} · ${eventLabels[eventKey]}${seqText}`
    : `${eventLabels[eventKey]}${seqText}`;

  const addressLine = String(event.userAddress || "").trim();
  const productWithPrice = [productLine, amountText].filter(Boolean).join("  ·  ");
  const body = [productWithPrice, addressLine].filter(Boolean).join("\n") || "点击查看订单详情";

  return {
    title,
    body,
    platform,
    image: event.productImage || undefined,
    canQuickSelfDelivery: eventKey === "new_order" && !event.isBrush && Boolean(event.orderId),
  };
}

// ---------- IndexedDB 自定义提示音存储 ----------
const AUDIO_DB_NAME = "picknote_notification_audio";
const AUDIO_STORE_NAME = "custom_sounds";

function openAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(AUDIO_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(AUDIO_STORE_NAME)) {
        db.createObjectStore(AUDIO_STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function getAudioDbKey(userId: string, eventKey: OrderNotificationEventKey) {
  return `${userId}:${eventKey}`;
}

export async function saveCustomAudio(userId: string, eventKey: OrderNotificationEventKey, file: File): Promise<CustomAudioMeta> {
  const db = await openAudioDb();
  const key = getAudioDbKey(userId, eventKey);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(AUDIO_STORE_NAME, "readwrite");
    tx.objectStore(AUDIO_STORE_NAME).put(file, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return {
    fileName: file.name,
    size: file.size,
    updatedAt: new Date().toISOString(),
  };
}

export async function getCustomAudioBlob(userId: string, eventKey: OrderNotificationEventKey): Promise<Blob | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return null;
  try {
    const db = await openAudioDb();
    const key = getAudioDbKey(userId, eventKey);
    const result = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, "readonly");
      const req = tx.objectStore(AUDIO_STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteCustomAudio(userId: string, eventKey: OrderNotificationEventKey): Promise<void> {
  if (typeof window === "undefined" || !("indexedDB" in window)) return;
  try {
    const db = await openAudioDb();
    const key = getAudioDbKey(userId, eventKey);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUDIO_STORE_NAME, "readwrite");
      tx.objectStore(AUDIO_STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

// ---------- 默认 Web Audio API 合成提示音 ----------
let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playToneSequence(notes: Array<{ freq: number; start: number; duration: number; type?: OscillatorType }>, volume: number) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const gainScale = Math.max(0.02, Math.min(1, volume / 100)) * 0.28;
  const now = ctx.currentTime;

  for (const note of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = note.type || "sine";
    osc.frequency.setValueAtTime(note.freq, now + note.start);
    gain.gain.setValueAtTime(0.001, now + note.start);
    gain.gain.exponentialRampToValueAtTime(gainScale, now + note.start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + note.start + note.duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + note.start);
    osc.stop(now + note.start + note.duration + 0.04);
  }
}

export function playDefaultNotificationSound(eventKey: OrderNotificationEventKey, volume = 80) {
  switch (eventKey) {
    case "new_order":
      // 清脆明亮的上升三连音
      playToneSequence([
        { freq: 587.33, start: 0, duration: 0.16, type: "triangle" },
        { freq: 783.99, start: 0.12, duration: 0.16, type: "triangle" },
        { freq: 1046.5, start: 0.24, duration: 0.34, type: "triangle" },
      ], volume);
      break;
    case "order_cancelled":
      // 低沉双下沉警示音
      playToneSequence([
        { freq: 440, start: 0, duration: 0.18, type: "sawtooth" },
        { freq: 311.13, start: 0.2, duration: 0.32, type: "sawtooth" },
      ], volume);
      break;
    case "order_delivering":
      playToneSequence([
        { freq: 523.25, start: 0, duration: 0.14, type: "sine" },
        { freq: 659.25, start: 0.14, duration: 0.22, type: "sine" },
      ], volume);
      break;
    case "order_completed":
      playToneSequence([
        { freq: 523.25, start: 0, duration: 0.22, type: "sine" },
        { freq: 659.25, start: 0.08, duration: 0.26, type: "sine" },
        { freq: 783.99, start: 0.16, duration: 0.32, type: "sine" },
      ], volume);
      break;
    case "order_deleted":
      playToneSequence([
        { freq: 330, start: 0, duration: 0.22, type: "triangle" },
      ], volume);
      break;
  }
}

export async function playOrderNotificationSound(
  userId: string,
  eventKey: OrderNotificationEventKey,
  settings: Pick<OrderNotificationSettings, "soundVolume" | "customAudioMeta">
) {
  const hasCustom = Boolean(settings.customAudioMeta?.[eventKey]);
  if (hasCustom) {
    const blob = await getCustomAudioBlob(userId, eventKey);
    if (blob) {
      const url = URL.createObjectURL(blob);
      try {
        const audio = new Audio(url);
        audio.volume = Math.max(0, Math.min(1, settings.soundVolume / 100));
        audio.onended = () => URL.revokeObjectURL(url);
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          playDefaultNotificationSound(eventKey, settings.soundVolume);
        };
        await audio.play();
        return;
      } catch {
        URL.revokeObjectURL(url);
      }
    }
  }
  playDefaultNotificationSound(eventKey, settings.soundVolume);
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

async function waitForActiveSw(reg: ServiceWorkerRegistration, timeoutMs = 2500): Promise<ServiceWorkerRegistration | null> {
  if (reg.active) return reg;
  const worker = reg.installing || reg.waiting;
  if (!worker) return null;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: ServiceWorkerRegistration | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.removeEventListener("statechange", onStateChange);
      resolve(value);
    };
    const onStateChange = () => {
      if (worker.state === "activated" || reg.active) {
        finish(reg);
      } else if (worker.state === "redundant") {
        finish(null);
      }
    };
    const timer = window.setTimeout(() => finish(reg.active ? reg : null), timeoutMs);
    worker.addEventListener("statechange", onStateChange);
  });
}

async function getNotificationSwRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register("/sw-notifications.js", { scope: "/" })
      .then((reg) => waitForActiveSw(reg))
      .catch((error) => {
        console.warn("[OrderNotification] Service Worker 注册失败，将降级使用普通桌面通知:", error);
        swRegistrationPromise = null;
        return null;
      });
  }
  const reg = await swRegistrationPromise;
  if (reg && !reg.active) {
    return waitForActiveSw(reg);
  }
  return reg;
}

export async function showDesktopNotification(
  title: string,
  body: string,
  tag?: string,
  onClickUrl = "/orders",
  platform?: string | null,
  options?: {
    orderId?: string | null;
    orderNo?: string | null;
    canQuickSelfDelivery?: boolean;
    isTest?: boolean;
    image?: string | null;
  }
) {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const icon = platform
    ? await resolvePlatformNotificationIcon(platform).catch(() => "/picknote.png")
    : "/picknote.png";

  // 1) 优先通过已激活的 Service Worker 弹出（支持「拣货后自配」快捷按钮与商品大图）
  try {
    const reg = await getNotificationSwRegistration();
    if (reg && reg.active && typeof reg.showNotification === "function") {
      const actions = options?.canQuickSelfDelivery
        ? [
            { action: "self_delivery", title: "拣货后自配" },
            { action: "open", title: "查看订单" },
          ]
        : [{ action: "open", title: "查看订单" }];

      const baseOptions: NotificationOptions & { actions?: Array<{ action: string; title: string }> } = {
        body,
        icon,
        tag,
        requireInteraction: false,
        data: {
          url: onClickUrl,
          orderId: options?.orderId || "",
          orderNo: options?.orderNo || "",
          isTest: Boolean(options?.isTest),
        },
        actions,
      };

      const scheduleSwClose = () => {
        if (!tag || typeof reg.getNotifications !== "function") return;
        window.setTimeout(() => {
          void reg
            .getNotifications({ tag })
            .then((list) => {
              list.forEach((n) => n.close());
            })
            .catch(() => {});
        }, 5000);
      };

      if (options?.image) {
        try {
          await reg.showNotification(title, { ...baseOptions, image: options.image } as NotificationOptions);
          scheduleSwClose();
          return true;
        } catch (imgError) {
          console.warn("[OrderNotification] 带商品图弹窗失败，去掉图片重试:", imgError);
        }
      }

      await reg.showNotification(title, baseOptions as NotificationOptions);
      scheduleSwClose();
      return true;
    }
  } catch (swError) {
    console.warn("[OrderNotification] Service Worker 弹窗失败，降级使用普通桌面通知:", swError);
  }

  // 2) 降级使用普通 Notification API，确保线上不丢弹窗
  try {
    const n = new Notification(title, {
      body,
      icon,
      tag,
      requireInteraction: false,
    });
    const timer = window.setTimeout(() => {
      try {
        n.close();
      } catch {
        // ignore
      }
    }, 5000);
    n.onclose = () => window.clearTimeout(timer);
    n.onclick = () => {
      window.clearTimeout(timer);
      try {
        window.focus();
        if (onClickUrl && window.location.pathname !== onClickUrl) {
          window.location.href = onClickUrl;
        }
      } finally {
        n.close();
      }
    };
    return true;
  } catch (fallbackError) {
    console.warn("[OrderNotification] 普通桌面通知也失败:", fallbackError);
    return false;
  }
}
