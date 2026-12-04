import { MAX_UPLOAD_SIZE_BYTES } from "@/lib/uploadValidation";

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
