import { MAX_UPLOAD_SIZE_BYTES } from "@/lib/uploadValidation";
import { isAutoPickOrderTerminalStatus, isOrderFullyRefunded } from "@/lib/autoPickOrderStatus";

export const RETURN_PHOTO_MAX_BATCH_BYTES = MAX_UPLOAD_SIZE_BYTES - 1024 * 1024;
export const RETURN_PHOTO_MAX_BATCH_LABEL = `${RETURN_PHOTO_MAX_BATCH_BYTES / 1024 / 1024} MB`;
export const RETURN_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export function isMeituanReturnPhotoPlatform(platform?: string | null) {
  return /美团|meituan|^shangou$/i.test(platform?.trim() || "");
}

function asRecord(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function hasRecordedOrderReturnPhotos(value: unknown) {
  const raw = asRecord(value);
  const uploaded = asRecord(raw.media_button).has_uploaded;
  return uploaded === true || uploaded === 1 || uploaded === "1"
    || (Array.isArray(raw.media_images) && raw.media_images.some((photo) => typeof photo === "string" && photo.length > 0));
}

function hasPickupTimestamp(value: unknown) {
  if (typeof value !== "number" && typeof value !== "string") return false;
  const timestamp = String(value).trim();
  if (/^\d+$/.test(timestamp)) return Number(timestamp) > 0;
  return !timestamp.startsWith("0000-") && Number.isFinite(Date.parse(timestamp));
}

export function getOrderReturnPhotosUnavailableReason(order: {
  platform?: string | null;
  sourceId?: string | null;
  status?: string | null;
  rawPayload?: unknown;
  delivery?: unknown;
  refundAmount?: number | null;
  actualPaid?: number | null;
}) {
  if (!isMeituanReturnPhotoPlatform(order.platform) || !order.sourceId?.trim()) {
    return "该订单不支持美团实拍返图";
  }
  if (isAutoPickOrderTerminalStatus(order.status) || isOrderFullyRefunded(order)) {
    return "订单已结束，无法提交实拍图";
  }

  const raw = asRecord(order.rawPayload);
  const rawDelivery = asRecord(raw.delivery);
  const delivery = asRecord(order.delivery);
  const pickupStatus = /(?:^|骑手)已取[货餐件]/;
  // The normalized pickupTime also falls back to order-level warehouse picking times.
  const orderPickingTime = [raw.pickup_time, raw.pickupTime, raw.picker_time, raw.pickerTime,
    ...(Array.isArray(raw.goods) ? raw.goods.flatMap((value) => {
      const item = asRecord(value);
      return [item.pickup_time, item.pickupTime, item.picker_time, item.pickerTime];
    }) : []),
  ].some(hasPickupTimestamp);
  if ([order.status, rawDelivery.track, delivery.track].some((value) => pickupStatus.test(String(value ?? "").trim()))
    || [rawDelivery.pickup_time, rawDelivery.pickupTime, rawDelivery.pick_time, rawDelivery.pickTime,
      delivery.pickup_time, delivery.pick_time, delivery.pickTime].some(hasPickupTimestamp)
    || (!orderPickingTime && hasPickupTimestamp(delivery.pickupTime))) {
    return "骑手已取货，无法提交实拍图";
  }

  const rawButton = asRecord(raw.media_button);
  if ([false, 0, "0"].includes(raw.media_btn_show as string | number | boolean)
    || ["disabled", "readonly"].includes(String(rawButton.btn_status ?? ""))) {
    return "麦芽田当前未开放实拍返图";
  }
  return null;
}

export type OrderReturnPhotoSlot = {
  title: string;
  description: string;
  groupName: string;
  required: boolean;
  editable: boolean;
  maxCount: number;
  photos: string[];
};

export type OrderReturnPhotos = {
  label: string;
  message: string;
  editable: boolean;
  submitted: boolean;
  version: string;
  slots: OrderReturnPhotoSlot[];
  historyPhotos: string[];
};

export type OrderReturnPhotoEdit = {
  slot: number;
  keep: number[];
};
