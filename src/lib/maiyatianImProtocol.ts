export type ImIdentity = {
  channelId: string;
  shopId: string;
  sourceId: string;
  openReceiveId: string;
  sessionId: string;
  orderSourceId: string;
  orderId?: string;
  userId?: string;
};

export type ImMessage = {
  id: string;
  conversationId: string;
  content: string;
  type: number;
  mine: boolean;
  name: string;
  time: string;
  timestamp: number;
  read: boolean;
  mediaUrl?: string;
  mediaError?: string;
};

export type ImConversation = {
  id: string;
  reference: string;
  name: string;
  shopName: string;
  channelId: string;
  platform: string;
  unread: boolean;
  unreplied: boolean;
  pinned?: boolean;
  canReply?: boolean;
  preview: string;
  time: string;
};

export type ImPage<T> = { items: T[]; page: number; total: number; hasMore: boolean };
export type ImChannel = { id: string; name: string; platform: string; platformName: string };
export type ImQuickReply = { id: string; content: string; editable: boolean };
export type ImSettings = {
  protocol?: "native" | "legacy";
  nickname: string;
  quickReplies: ImQuickReply[];
  preferences: Record<string, string>;
};
export type ImUploadedImage = { reference: string; url: string; name: string };
export type ImRelatedOrder = { id: string; orderNo: string; platform: string; status: string; amount: number; sequence: number; items: { name: string; quantity: number }[] };
export type ImConnectionStatus = "connecting" | "connected" | "reconnecting" | "error";
export type ImEvent =
  | { type: "status"; status: ImConnectionStatus; message: string }
  | { type: "message"; message: ImMessage }
  | { type: "refresh" };

export class ImError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export function imRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function imString(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}

export function extractImToken(cookie: string): string {
  const value = cookie.match(/(?:^|;\s*)token=([^;]+)/)?.[1]?.trim();
  if (!value) throw new ImError("麦芽田 Cookie 缺少客服 token，请在订单接入配置中更新完整 Cookie", 400);
  try { return decodeURIComponent(value); } catch { throw new ImError("麦芽田客服 token 格式不正确，请更新 Cookie", 400); }
}

export function conversationId(identity: Pick<ImIdentity, "channelId" | "shopId" | "sourceId">): string {
  return JSON.stringify([identity.channelId, identity.shopId, identity.sourceId]);
}

export function identityFromConversation(row: Record<string, unknown>): ImIdentity {
  return {
    channelId: imString(row.channel_id) || "0",
    shopId: imString(row.shop_id) || "0",
    sourceId: imString(row.source_id),
    openReceiveId: imString(row.open_receive_id),
    sessionId: imString(row.session_id),
    orderSourceId: imString(row.order_source_id) || "0",
    orderId: imString(imRecord(row.msg).order_id) || "0",
    userId: imString(row.id),
  };
}

export function normalizeImMessage(value: unknown): ImMessage {
  const row = imRecord(value);
  const channelId = imString(row.channel_id) || "0";
  const shopId = imString(row.shop_id) || "0";
  const sourceId = imString(row.user_source_id);
  const time = imString(row.send_time) || imString(row.ctime);
  const fallbackTime = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time) ? `${time.replace(" ", "T")}+08:00` : time;
  const timestamp = Number(row.cts) || Date.parse(fallbackTime) / 1000;
  return {
    id: imString(row.id) || imString(row.msg_id),
    conversationId: conversationId({ channelId, shopId, sourceId }),
    content: typeof row.msg_content === "object" && row.msg_content !== null ? JSON.stringify(row.msg_content) : imString(row.msg_content),
    type: Number(row.msg_type) || 0,
    mine: Number(row.msg_source) === 1,
    name: imString(row.real_name) || (Number(row.msg_source) === 1 ? "商家" : "顾客"),
    time,
    timestamp: Number.isFinite(timestamp) ? timestamp : 0,
    read: Number(row.read_status) === 1,
  };
}

export function imPreview(message: ImMessage): string {
  if (message.type === 1) return message.content;
  return ({ 2: "[图片]", 3: "[订单卡片]", 4: "[商品卡片]", 5: "[卡片消息]", 6: "[语音]", 99: "[系统消息]" } as Record<number, string>)[message.type] || "[其他消息]";
}

export const imProtectedMediaHosts = new Set(["api-im.maiyatian.com", "api.im.maiyatian.com", "saas.maiyatian.com"]);

export function imMediaSource(value: string): URL {
  let url: URL;
  try { url = new URL(value); } catch { throw new ImError("媒体地址无效", 400); }
  const host = url.hostname.toLowerCase();
  const trusted = imProtectedMediaHosts.has(host) || host === "cloud.maiyatian.com" || host === "saas-upload.maiyatian.com"
    || host.endsWith(".meituan.net") || host === "waimaie.meituan.com";
  if (!trusted || !["http:", "https:"].includes(url.protocol) || url.username || url.password || (url.port && url.port !== "443")) throw new ImError("媒体地址不受支持", 400);
  if (imProtectedMediaHosts.has(host) && !/(?:image|img|pic|voice|audio|media|download|file|amr)/i.test(url.pathname)) throw new ImError("媒体资源路径不受支持", 400);
  url.protocol = "https:"; url.hash = "";
  for (const name of [...url.searchParams.keys()]) if (/token|cookie|authorization|phpsessid/i.test(name)) url.searchParams.delete(name);
  return url;
}

export function normalizeImPage<T>(value: unknown, convert: (row: unknown) => T): ImPage<T> {
  const data = imRecord(value);
  return {
    items: Array.isArray(data.data) ? data.data.map(convert) : [],
    page: Math.max(1, Number(data.page) || 1),
    total: Math.max(0, Number(data.total) || 0),
    hasMore: data.isLast !== true && Number(data.page) < Number(data.totalPage),
  };
}

export function historyParams(identity: ImIdentity, page: number) {
  return {
    channel_id: identity.channelId, shop_id: identity.shopId, user_source_id: identity.sourceId,
    open_receive_id: identity.openReceiveId, session_id: identity.sessionId,
    order_source_id: identity.orderSourceId, page: String(page), page_size: "20",
  };
}

export function textMessagePayload(identity: ImIdentity, content: string, nickname: string) {
  if (!identity.sourceId || identity.channelId === "0") throw new ImError("该会话不支持回复", 400);
  if (!content.trim() || content.length > 2000) throw new ImError("请输入 1 至 2000 字的回复", 400);
  return {
    channel_id: identity.channelId, user_source_id: identity.sourceId,
    open_receive_id: identity.openReceiveId, session_id: identity.sessionId,
    order_source_id: identity.orderSourceId, msg_content: content,
    msg_type: 1, msg_source: 1, read_status: 0, real_name: nickname,
  };
}

export function imageMessagePayload(identity: ImIdentity, url: string, nickname: string) {
  const result = textMessagePayload(identity, "image", nickname);
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new ImError("图片地址无效", 400); }
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password
    || !(parsed.hostname.endsWith(".maiyatian.com") || parsed.hostname.endsWith(".meituan.net"))) {
    throw new ImError("图片地址无效", 400);
  }
  return { ...result, msg_content: url, msg_type: 2 };
}

// The new socket wraps the original IM event JSON in its `msg` field.
export function decodeImPush(value: unknown): ImEvent | null {
  let parsed = value;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed); } catch { return null; }
  }
  const event = imRecord(parsed);
  if (event.type === "msg") {
    const row = imRecord(event.data);
    if (imString(row.channel_tag) === "system" || imString(row.channel_id) === "0") return null;
    const message = normalizeImMessage(event.data);
    if (!message.id || !imRecord(event.data).user_source_id) return { type: "refresh" };
    return { type: "message", message };
  }
  if (["notify", "read_msg", "remind"].includes(imString(event.type))) return { type: "refresh" };
  return null;
}

export function mergeImMessages(...groups: ImMessage[][]): ImMessage[] {
  const rows = new Map<string, ImMessage>();
  for (const group of groups) for (const message of group) {
    const previous = rows.get(message.id);
    rows.set(message.id, { ...previous, ...message, read: message.read || Boolean(message.mine && previous?.mine && previous.read) });
  }
  return [...rows.values()].sort((a, b) => a.timestamp - b.timestamp || a.time.localeCompare(b.time) || a.id.localeCompare(b.id, "en", { numeric: true }));
}

export function imProductCards(content: string): { name: string; price?: number; image?: string; description?: string }[] {
  let card: Record<string, unknown>;
  try { card = imRecord(JSON.parse(content)); } catch { return []; }
  const payload = Array.isArray(card.payload) ? card.payload : card.payload && typeof card.payload === "object" ? [card.payload] : card.goods_name ? [card] : [];
  return payload.slice(0, 5).map(value => {
    const product = imRecord(value);
    const rawPrice = product.price;
    const price = typeof rawPrice === "number" ? rawPrice : typeof rawPrice === "string" && /^\d+(?:\.\d+)?$/.test(rawPrice.trim()) ? Number(rawPrice) : undefined;
    const image = imString(product.thumb) || imString(product.image_url) || imString(product.image);
    const description = imString(product.desc);
    return {
      name: imString(product.goods_name) || "商品信息",
      price: price !== undefined && Number.isFinite(price) && price >= 0 ? price : undefined,
      ...(image ? { image } : {}), ...(description ? { description } : {}),
    };
  });
}

export function imRichCard(content: string) {
  let card: Record<string, unknown>;
  try { card = imRecord(JSON.parse(content)); } catch { return { title: "卡片消息", description: content, items: [] as { name: string; detail: string }[] }; }
  const payload = card.payload;
  const row = imRecord(payload);
  const descriptions = [imString(card.desc), imString(card.content), imString(row.desc), imString(row.order_no), imString(row.status_name)].filter(Boolean);
  return {
    title: imString(card.title) || "卡片消息",
    description: descriptions.join(" · "),
    items: (Array.isArray(payload) ? payload : []).slice(0, 20).map(value => {
      const item = imRecord(value);
      return { name: imString(item.goods_name) || imString(item.title) || imString(item.name), detail: imString(item.desc) || imString(item.content) };
    }).filter(item => item.name || item.detail),
  };
}
