import type { AutoPickOrder } from "./types";
import {
  isAutoPickOrderTerminalStatus,
  isDeliveryCancelledOrEmpty,
  isAutoPickOrderSelfDeliveryActive,
  isAutoPickOrderRiderAssigned,
  isAutoPickPickupOrder,
} from "./autoPickOrderStatus";

export type GeoPoint = { lng: number; lat: number };

export type RiderTrail = {
  distance?: string | number;
  statusName?: string;
  orderStatus?: string;
  isTakeGoods?: boolean;
  dispatcher?: GeoPoint | null;
  sender?: GeoPoint | null;
  receiver?: GeoPoint | null;
  fetchedAt?: string;
  skipped?: boolean;
  phase?: string;
  message?: string;
};

type TrailCacheEntry = {
  trail: RiderTrail;
  updatedAt: number;
};

const MAX_CACHE_ENTRIES = 200;
const trailCache = new Map<string, TrailCacheEntry>();
const trailListeners = new Map<string, Set<() => void>>();
const inFlightRequests = new Map<string, Promise<RiderTrail>>();

export function getRiderTrailKey(orderId: string, deliveryId?: string | null): string {
  return `${orderId}:${deliveryId || ""}`;
}

export function getCachedRiderTrail(key: string): RiderTrail | null {
  return trailCache.get(key)?.trail ?? null;
}

export function getCachedRiderTrailEntry(key: string): TrailCacheEntry | null {
  return trailCache.get(key) ?? null;
}

function notifyTrailListeners(key: string) {
  const listeners = trailListeners.get(key);
  if (!listeners) return;
  listeners.forEach((listener) => listener());
}

export function setCachedRiderTrail(key: string, trail: RiderTrail) {
  if (trailCache.has(key)) {
    trailCache.delete(key);
  }
  trailCache.set(key, { trail, updatedAt: Date.now() });
  while (trailCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = trailCache.keys().next().value;
    if (oldestKey === undefined) break;
    trailCache.delete(oldestKey);
  }
  notifyTrailListeners(key);
}

export function subscribeRiderTrail(key: string, listener: () => void): () => void {
  let listeners = trailListeners.get(key);
  if (!listeners) {
    listeners = new Set();
    trailListeners.set(key, listeners);
  }
  listeners.add(listener);
  return () => {
    const current = trailListeners.get(key);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) {
      trailListeners.delete(key);
    }
  };
}

/**
 * 共享拉取骑手轨迹：
 * - 同一 orderId:deliveryId 的并发请求自动合并去重；
 * - 任意入口（订单列表、今日订单、轨迹地图弹窗）刷新成功后，立即广播同步所有订阅视图；
 * - 不因单个订阅组件卸载而中止在途请求，确保关闭弹窗后列表也能同步到最新位置。
 */
export async function fetchSharedRiderTrail(
  orderId: string,
  deliveryId?: string | null,
  options?: { force?: boolean; maxAgeMs?: number; timeoutMs?: number },
): Promise<RiderTrail> {
  const key = getRiderTrailKey(orderId, deliveryId);
  const force = options?.force ?? false;
  const maxAgeMs = options?.maxAgeMs ?? 0;
  const timeoutMs = options?.timeoutMs ?? 20_000;

  if (!force && maxAgeMs > 0) {
    const cached = trailCache.get(key);
    if (cached && Date.now() - cached.updatedAt < maxAgeMs) {
      return cached.trail;
    }
  }

  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing;
  }

  const execute = async (): Promise<RiderTrail> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/trail`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof (data as { error?: unknown })?.error === "string"
            ? (data as { error: string }).error
            : "获取骑手位置失败",
        );
      }
      const trail = data as RiderTrail;
      setCachedRiderTrail(key, trail);
      return trail;
    } finally {
      clearTimeout(timeout);
    }
  };

  const requestPromise = execute();
  inFlightRequests.set(key, requestPromise);
  const cleanup = () => {
    if (inFlightRequests.get(key) === requestPromise) {
      inFlightRequests.delete(key);
    }
  };
  void requestPromise.then(cleanup, cleanup);
  return requestPromise;
}

export function calculateDistanceMeters(p1: GeoPoint, p2: GeoPoint): number {
  const rad = Math.PI / 180;
  const dLat = (p2.lat - p1.lat) * rad;
  const dLng = (p2.lng - p1.lng) * rad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(p1.lat * rad) * Math.cos(p2.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function canShowRiderDistance(order: AutoPickOrder) {
  return (
    Boolean(order.deliveryId) &&
    !(order.isPickup ?? isAutoPickPickupOrder(order)) &&
    !isAutoPickOrderTerminalStatus(order.status) &&
    !isDeliveryCancelledOrEmpty(order) &&
    !isAutoPickOrderSelfDeliveryActive(order)
  );
}

function formatMeters(meters: number) {
  return meters < 1000 ? `${Math.round(meters)}m` : `${(meters / 1000).toFixed(1)}km`;
}

function getOrderCustomerCoord(order: AutoPickOrder): GeoPoint | null {
  if (
    typeof order.longitude === "number" &&
    typeof order.latitude === "number" &&
    Number.isFinite(order.longitude) &&
    Number.isFinite(order.latitude) &&
    Math.abs(order.longitude) <= 180 &&
    Math.abs(order.latitude) <= 90 &&
    (order.longitude !== 0 || order.latitude !== 0)
  ) {
    return { lng: order.longitude, lat: order.latitude };
  }
  return null;
}

export function getRiderDistance(order: AutoPickOrder, trail: RiderTrail | null) {
  if (!trail || trail.skipped || !canShowRiderDistance(order)) return null;
  const status = `${trail.statusName || ""} ${trail.orderStatus || ""} ${order.delivery?.track || ""}`;
  if (/已完成|已送达|配送完成|取消|cancel|done|finished|completed/i.test(status)) return null;
  if (
    /待分配|待接单|未接单|unassigned|unaccepted/i.test(
      `${trail.statusName || ""} ${trail.orderStatus || ""}`,
    )
  ) {
    return null;
  }
  const delivering =
    trail.isTakeGoods === true ||
    /配送中|送货中|送件中|已取货|派送中|delivering|shipping|\bsend\b|\bdelivery\b/i.test(status);
  const pickingUp =
    /待取货|已接单|取货中|已到店|到店|pickup|accepted|assign|arrival|arrived/i.test(status) ||
    isAutoPickOrderRiderAssigned(order);
  if (!delivering && !pickingUp) return null;

  const raw = String(trail.distance ?? "").trim();
  let distance = "";
  let estimated = false;

  if (/^\d+(\.\d+)?$/.test(raw)) {
    distance = formatMeters(Number(raw));
  } else {
    const match = raw.match(/^(\d+(\.\d+)?)\s*(米|公里|千米|km|m)$/i);
    if (match) {
      distance = `${match[1]}${/^(公里|千米|km)$/i.test(match[3]) ? "km" : "m"}`;
    }
  }

  // 与地图弹窗保持一致：平台未返回 distance 文本时，用骑手与门店/顾客坐标计算直线距离兜底
  if (!distance && trail.dispatcher) {
    const target = delivering
      ? (trail.receiver ?? getOrderCustomerCoord(order))
      : (trail.sender ?? null);
    if (target) {
      distance = formatMeters(calculateDistanceMeters(trail.dispatcher, target));
      estimated = true;
    }
  }

  if (!distance) return null;
  return {
    phase: delivering ? "delivery" : "pickup",
    label: delivering ? "送货" : "取货",
    distance,
    estimated,
  };
}
