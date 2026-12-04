import { createHash, randomUUID } from "node:crypto";
import { fetchMaiyatianHtml, fetchMaiyatianJson, getMaiyatianCookiesForUser } from "@/lib/autoPickOrders";
import { hasRecordedOrderReturnPhotos, type OrderReturnPhotos, type OrderReturnPhotoSlot } from "@/lib/orderReturnPhotos";
import prisma from "@/lib/prisma";

type MediaResponse<T> = { errno?: number; message?: string; data?: T };
type RuleIdentifier = string | number;

type MediaRule = {
  title?: string;
  desc?: string;
  rule_id?: RuleIdentifier;
  rule_seq?: RuleIdentifier;
  is_required?: boolean | number;
  max_count?: number;
  images?: string[];
  can_edit?: boolean | number;
  is_readonly?: boolean | number;
  remark?: string;
};

type MediaGroup = {
  goods_id: string;
  seq: string;
  rule_seq?: RuleIdentifier;
  tab_title?: string;
  items?: MediaRule[];
};

type MediaDetails = {
  media_update_times?: number;
  media_images?: string[];
  remark?: string;
  media_components?: {
    header?: { title?: string; goods_list?: { goods_id: string; seq: string; name?: string }[] };
    upload_list?: Record<string, MediaGroup[]>;
    footer?: { buttons?: { action?: string; disabled?: boolean | number }[] };
  }[];
};

type MediaButton = {
  media_btn_show?: boolean | number | string;
  media_button?: {
    btn_text?: string;
    btn_status?: string;
    tips?: string;
    has_uploaded?: boolean | number | string;
    update_times?: number;
  };
};

type MediaSlot = OrderReturnPhotoSlot & {
  uploadedUrls: string[];
  goodsId: string;
  seq: string;
  ruleId: RuleIdentifier;
  ruleSeq: RuleIdentifier;
};

const ORIGIN = "https://saas.maiyatian.com";
const SAVE_ACTION = "order/saveOrderMediaMulti";
const ajaxHeaders = { "x-requested-with": "XMLHttpRequest", referer: `${ORIGIN}/order/` };

function isMediaButtonVisible(button?: MediaButton) {
  return button?.media_btn_show === true || button?.media_btn_show === 1 || button?.media_btn_show === "1";
}

function canEditReturnPhotos(button?: MediaButton) {
  return isMediaButtonVisible(button) && button?.media_button?.btn_status === "editable";
}

async function readMediaButton(cookie: string, sourceId: string) {
  const result = await fetchMaiyatianJson<MediaResponse<MediaButton>>(
    `/order/getMediaButton/?order_id=${encodeURIComponent(sourceId)}&f=json`,
    cookie,
    { headers: ajaxHeaders, signal: AbortSignal.timeout(8000), redirect: "error" },
  );
  return result.errno === 1 ? result.data : undefined;
}

export async function getMaiyatianReturnPhotoAvailability(userId: string, sourceId: string) {
  const accounts = await getMaiyatianCookiesForUser(userId);
  for (const { cookie } of accounts) {
    const button = await readMediaButton(cookie, sourceId).catch(() => undefined);
    if (canEditReturnPhotos(button)) {
      return { editable: true, label: button?.media_button?.btn_text || "去实拍" };
    }
  }
  return { editable: false };
}

function imageUrl(value: string, forPreview = false) {
  const url = new URL(value);
  if (url.hostname !== "cloud.maiyatian.com" || !["http:", "https:"].includes(url.protocol)
    || url.username || url.password || url.port) {
    throw new Error("麦芽田返回了无法识别的图片地址");
  }
  return forPreview ? value.replace(/^http:/, "https:") : value;
}

function readHistoryPhotos(details: MediaDetails, slots: MediaSlot[]) {
  const slotPhotos = new Set(slots.flatMap((slot) => slot.photos));
  const photos = new Set<string>();
  for (const photo of Array.isArray(details.media_images) ? details.media_images : []) {
    try {
      const url = imageUrl(photo, true);
      if (!slotPhotos.has(url)) photos.add(url);
    } catch {
      // Historical records may contain expired or unsupported image links.
    }
  }
  return [...photos];
}

function isRuleIdentifier(value: unknown): value is RuleIdentifier {
  return Number.isSafeInteger(value) || (typeof value === "string" && /^\d+$/.test(value));
}

export function getRecordedOrderReturnPhotos(rawPayload: unknown): OrderReturnPhotos | null {
  if (!hasRecordedOrderReturnPhotos(rawPayload)) return null;
  return {
    label: "查看实拍",
    message: "麦芽田当前未返回完整记录，以下为订单已同步的返图记录。",
    editable: false,
    submitted: true,
    version: "",
    slots: [],
    historyPhotos: readHistoryPhotos(rawPayload as MediaDetails, []),
  };
}

function readSlots(details: MediaDetails, editable: boolean): MediaSlot[] {
  return (details.media_components ?? []).flatMap((component) =>
    Object.values(component.upload_list ?? {}).flatMap((groups) => groups.flatMap((group) => {
      const goods = component.header?.goods_list?.find((item) =>
        String(item.goods_id) === String(group.goods_id) && String(item.seq) === String(group.seq));
      return (group.items ?? []).map((rule) => {
        const ruleSeq = rule.rule_seq ?? group.rule_seq;
        if (!isRuleIdentifier(rule.rule_id) || !isRuleIdentifier(ruleSeq)
          || group.goods_id == null || group.seq == null) {
          throw new Error("麦芽田返回的拍摄规则不完整");
        }
        const uploadedUrls = rule.images ?? [];
        return {
          title: rule.title || "实拍图",
          description: [rule.desc, rule.remark].filter(Boolean).join("。"),
          groupName: goods?.name || group.tab_title || component.header?.title || "",
          required: Boolean(rule.is_required),
          editable: editable && Boolean(rule.can_edit) && !rule.is_readonly,
          maxCount: Number.isSafeInteger(rule.max_count) ? Math.max(0, Number(rule.max_count)) : 0,
          photos: uploadedUrls.map((url) => imageUrl(url, true)),
          uploadedUrls,
          goodsId: String(group.goods_id),
          seq: String(group.seq),
          ruleId: rule.rule_id,
          ruleSeq,
        };
      });
    })));
}

async function readReturnPhotos(cookie: string, sourceId: string) {
  const query = `order_id=${encodeURIComponent(sourceId)}&f=json`;
  const init = { headers: ajaxHeaders, signal: AbortSignal.timeout(8000), redirect: "error" } as const;
  const [media, buttonDetails] = await Promise.all([
    fetchMaiyatianJson<MediaResponse<MediaDetails>>(`/order/getOrderMedia/?${query}`, cookie, init),
    readMediaButton(cookie, sourceId).catch(() => undefined),
  ]);
  if (media.errno !== 1 || !media.data) return null;

  const state = buttonDetails?.media_button;
  const canSave = media.data.media_components?.some((component) =>
    component.footer?.buttons?.some((item) => item.action === SAVE_ACTION && !item.disabled));
  const editable = canEditReturnPhotos(buttonDetails) && Boolean(canSave);
  const slots = readSlots(media.data, editable);
  const historyPhotos = readHistoryPhotos(media.data, slots);
  const view: OrderReturnPhotos = {
    label: isMediaButtonVisible(buttonDetails) ? state?.btn_text || "实拍返图" : "实拍返图",
    message: state?.tips || media.data.remark || (!slots.length ? "这笔订单暂无实拍返图要求。" : ""),
    editable: slots.some((slot) => slot.editable),
    submitted: hasRecordedOrderReturnPhotos({ media_button: state, media_images: historyPhotos })
      || slots.some((slot) => slot.photos.length > 0),
    version: createHash("sha256")
      .update(JSON.stringify([state, media.data.media_update_times, slots]))
      .digest("hex"),
    slots: slots.map(({ title, description, groupName, required, editable, maxCount, photos }) => ({
      title, description, groupName, required, editable, maxCount, photos,
    })),
    historyPhotos,
  };
  return { cookie, slots, view };
}

export async function getMaiyatianReturnPhotos(userId: string, sourceId: string, options?: { forEditing?: boolean }) {
  const accounts = await getMaiyatianCookiesForUser(userId);
  if (!accounts.length) throw new Error("请先配置并启用麦芽田账号");

  let available: Awaited<ReturnType<typeof readReturnPhotos>> = null;
  for (const { cookie } of accounts) {
    const result = await readReturnPhotos(cookie, sourceId).catch(() => null);
    if (result?.view.editable) return result;
    if (result?.slots.length || result?.view.submitted) {
      if (!options?.forEditing) return result;
      available = result;
    }
    available ??= result;
  }
  if (available) return available;
  throw new Error("无法读取返图规则，请检查订单所属的麦芽田账号和登录状态");
}

async function readUploadConfig(cookie: string) {
  const html = await fetchMaiyatianHtml("/order/", cookie);
  const config = html.match(/\bvar\s+printCardButton\s*=\s*(\{[^\r\n]+\})\s*;/)?.[1];
  const merchantId = html.match(/\bvar\s+gMerchantId\s*=\s*['"](\d+)['"]/)?.[1];
  const token: unknown = config ? JSON.parse(config).token : undefined;
  if (typeof token !== "string" || !token || !merchantId) {
    throw new Error("无法读取麦芽田的图片上传授权，请检查登录状态");
  }
  return { token, merchantId };
}

async function uploadReturnPhoto(file: File, config: Awaited<ReturnType<typeof readUploadConfig>>) {
  const form = new FormData();
  form.set("guid", `rt_${randomUUID().replaceAll("-", "")}`);
  form.set("module", "order_media");
  form.set("merchant_id", config.merchantId);
  form.set("platform", "pc");
  form.set("id", "WU_FILE_0");
  form.set("name", file.name);
  form.set("type", file.type);
  form.set("lastModifiedDate", new Date(file.lastModified || Date.now()).toString());
  form.set("size", String(file.size));
  form.set("file", file);

  const query = new URLSearchParams({ f: "json", token: config.token });
  const response = await fetch(`https://saas-upload.maiyatian.com/upload/image/?${query}`, {
    method: "POST",
    headers: { origin: ORIGIN, referer: `${ORIGIN}/` },
    body: form,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok || result?.code !== 200 || typeof result.data !== "string") {
    throw new Error("麦芽田图片上传失败，请稍后重试");
  }
  const data = JSON.parse(result.data) as { url?: string };
  return imageUrl(data.url || "");
}

export async function saveMaiyatianReturnPhotos(
  current: NonNullable<Awaited<ReturnType<typeof readReturnPhotos>>>,
  sourceId: string,
  updates: { slot: number; keep: number[]; files: File[] }[],
) {
  const config = updates.some((update) => update.files.length) ? await readUploadConfig(current.cookie) : null;
  const groups = new Map<string, {
    order_id: string;
    good_id: string;
    seq: string;
    images: { url: string; rule_id: RuleIdentifier; rule_seq: RuleIdentifier }[];
  }>();

  for (const [index, slot] of current.slots.entries()) {
    const update = updates.find((entry) => entry.slot === index);
    const kept = update ? update.keep.map((photo) => slot.uploadedUrls[photo]) : slot.uploadedUrls;
    const urls = [...kept];
    if (config && update) {
      for (const file of update.files) urls.push(await uploadReturnPhoto(file, config));
    }

    const key = JSON.stringify([slot.goodsId, slot.seq]);
    const group = groups.get(key) ?? { order_id: sourceId, good_id: slot.goodsId, seq: slot.seq, images: [] };
    group.images.push(...urls.map((url) => ({ url, rule_id: slot.ruleId, rule_seq: slot.ruleSeq })));
    groups.set(key, group);
  }

  const body = new URLSearchParams({ order_id: sourceId, upload_list: JSON.stringify([...groups.values()]) });
  // Serialize the final status check and write across server instances.
  const result = await prisma.$transaction(async (tx) => {
    const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${`maiyatian-return-photos:${sourceId}`}, 0)) AS acquired
    `;
    if (!lock?.acquired) return { status: "busy" } as const;

    const latest = await readReturnPhotos(current.cookie, sourceId).catch(() => null);
    if (!latest || latest.view.version !== current.view.version) return { status: "stale" } as const;

    const response = await fetchMaiyatianJson<MediaResponse<unknown>>(`/${SAVE_ACTION}/?f=json`, current.cookie, {
      method: "POST",
      headers: { ...ajaxHeaders, "content-type": "application/x-www-form-urlencoded; charset=UTF-8", origin: ORIGIN },
      body,
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    }).catch(() => null);
    return { status: "responded", response } as const;
  }, { timeout: 30000 }).catch(() => ({ status: "responded", response: null }) as const);
  if (result.status !== "responded") return result;
  if (!result.response) return { status: "unconfirmed" } as const;
  if (result.response.errno !== 1) {
    throw new Error(result.response.message || "麦芽田拒绝了本次返图，请刷新规则后重试");
  }

  const refreshed = await readReturnPhotos(current.cookie, sourceId).catch(() => null);
  return { status: "submitted", view: refreshed?.view } as const;
}
