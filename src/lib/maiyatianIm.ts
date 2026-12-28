import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { fetchMaiyatianHtml, getAutoPickIntegrationConfigByUserId, getMaiyatianCookiesForUser } from "@/lib/autoPickOrders";
import {
  ImError, conversationId, extractImToken, identityFromConversation, imPreview, imRecord, imString,
  normalizeImMessage, normalizeImPage, type ImChannel, type ImConversation, type ImIdentity, type ImQuickReply, type ImSettings,
} from "./maiyatianImProtocol";

export type ImAccount = { id: string; name: string; token: string; fingerprint: string; cookie: string };

export function imFingerprint(cookie: string) { return createHash("sha256").update(cookie).digest("hex"); }

async function enabledImAccounts(userId: string) {
  const config = await getAutoPickIntegrationConfigByUserId(userId);
  // Explicitly disabled accounts must not reappear through the legacy-cookie fallback.
  if (config.maiyatianCookies?.length) return config.maiyatianCookies.filter(a => a.enabled !== false && a.cookie.trim());
  return getMaiyatianCookiesForUser(userId);
}

export async function listImAccounts(userId: string) {
  return (await enabledImAccounts(userId)).filter(a => a.enabled !== false).map(a => {
    let ready = true;
    try { extractImToken(a.cookie); } catch { ready = false; }
    return { id: a.id, name: a.name, ready };
  });
}

export async function getImAccount(userId: string, accountId: string): Promise<ImAccount> {
  const account = (await enabledImAccounts(userId)).find(a => a.id === accountId && a.enabled !== false);
  if (!account) throw new ImError("麦芽田账号不存在或已停用，请检查订单接入配置", 404);
  return { id: account.id, name: account.name, token: extractImToken(account.cookie), fingerprint: imFingerprint(account.cookie), cookie: account.cookie };
}

export async function imRequest(account: ImAccount, path: string, params: Record<string, string> | URLSearchParams = {}): Promise<unknown> {
  // Only internal constant paths may be passed here; upstream URL never comes from the client.
  const url = new URL(path, "https://api-im.maiyatian.com/");
  url.searchParams.set("f", "json");
  url.searchParams.set("token", account.token);
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(params), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000),
    });
  } catch { throw new ImError("麦芽田客服请求超时或连接失败，请稍后重试"); }
  if (response.status === 401 || response.status === 403) throw new ImError("麦芽田客服登录已失效，请更新 Cookie", 401);
  if (!response.ok) throw new ImError(`麦芽田客服服务异常（${response.status}）`);
  const data = imRecord(await response.json().catch(() => null));
  if (Number(data.status) !== 1) {
    const expired = /登录|token|unauthorized|过期/i.test(imString(data.msg));
    throw new ImError(expired ? "麦芽田客服登录已失效，请更新 Cookie" : "麦芽田客服接口未成功返回，请稍后重试", expired ? 401 : 502);
  }
  return data.data;
}

export async function getImSettings(account: ImAccount): Promise<ImSettings> {
  const result = imRecord(await imRequest(account, "im/getSetting/"));
  const connection = imRecord(result.im_setting);
  const flag = connection.is_default;
  if (![true, false, 0, 1, "0", "1"].includes(flag as boolean | number | string)) throw new ImError("无法识别麦芽田客服连接配置，请刷新或更新 Cookie");
  if (connection.is_open === 0 || connection.status === 0) throw new ImError("该账号尚未开通麦芽田客服功能", 400);
  const setting = imRecord(result.setting);
  const ordered = Array.isArray(result.custom_reply_seq) && result.custom_reply_seq.length ? result.custom_reply_seq : result.custom_reply;
  const custom = (Array.isArray(ordered) ? ordered : []).map((value, index): ImQuickReply => {
    const row = imRecord(value);
    return { id: imString(row.id) || `custom-${index}`, content: imString(row.content) || imString(value), editable: Boolean(imString(row.id)) };
  }).filter(row => row.content);
  const defaults = (Array.isArray(result.default_reply) ? result.default_reply : []).map((value, index): ImQuickReply => ({ id: `default-${index}`, content: imString(value), editable: false }));
  return {
    protocol: flag === true || flag === 1 || flag === "1" ? "legacy" : "native",
    nickname: imString(setting.account_nickname) || "客服",
    quickReplies: custom.length ? custom : defaults,
    preferences: Object.fromEntries(["new_user_msg_remind", "no_reply_remind_1", "no_reply_remind_3", "first_auto_reply", "auto_reply", "auto_reply_tpl", "scene_auto_reply", "scene_auto_reply_tpl"].map(key => [key, imString(setting[key])])),
  };
}

type WebConfig = { channels: ImChannel[]; directUpload: boolean };
const webConfigs = new Map<string, { expires: number; value: Promise<WebConfig> }>();

export function parseImWebConfig(html: string): WebConfig {
  let config: Record<string, unknown> = {};
  for (const match of html.matchAll(/\bvar\s+imConfig\s*=\s*(\{[^\r\n]+?\})\s*;/g)) {
    try { const candidate = imRecord(JSON.parse(match[1])); if (candidate.channel) config = candidate; } catch { /* Ignore unrelated inline declarations. */ }
  }
  const channels = Object.values(imRecord(config.channel)).flatMap(value => {
    const group = imRecord(value);
    return (Array.isArray(group.channel) ? group.channel : []).map(value => {
      const row = imRecord(value);
      return { id: imString(row.id), name: imString(row.name), platform: imString(row.tag) || imString(group.tag), platformName: imString(group.name) };
    }).filter(row => row.id && row.name);
  });
  return { channels, directUpload: /\b(?:var\s+)?isSaasUpload\s*=\s*["']?1\b/.test(html) };
}

export async function getImWebConfig(account: ImAccount) {
  const key = account.fingerprint;
  const cached = webConfigs.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  for (const [key, value] of webConfigs) if (value.expires < Date.now()) webConfigs.delete(key);
  if (webConfigs.size > 100) webConfigs.clear();
  const value = fetchMaiyatianHtml("/im/", account.cookie).then(parseImWebConfig).catch(() => {
    webConfigs.delete(key); throw new ImError("无法读取麦芽田店铺和上传配置，请检查账号登录状态");
  });
  webConfigs.set(key, { expires: Date.now() + 60000, value });
  return value;
}

export async function assertImChannel(account: ImAccount, channelId: string) {
  if (channelId !== "0" && !(await getImWebConfig(account)).channels.some(channel => channel.id === channelId)) throw new ImError("该店铺不属于当前麦芽田账号", 404);
}

export async function signImImage(userId: string, account: ImAccount, identity: ImIdentity, url: string) {
  return new SignJWT({ accountId: account.id, fingerprint: account.fingerprint, conversationId: conversationId(identity), url })
    .setProtectedHeader({ alg: "HS256" }).setIssuer("goods-customer-service").setAudience("im-image")
    .setSubject(userId).setIssuedAt().setExpirationTime("20m").sign(imReferenceKey());
}

export async function verifyImImage(userId: string, account: ImAccount, identity: ImIdentity, reference: string) {
  try {
    const { payload } = await jwtVerify(reference, imReferenceKey(), { algorithms: ["HS256"], issuer: "goods-customer-service", audience: "im-image", subject: userId });
    if (payload.accountId !== account.id || payload.fingerprint !== account.fingerprint || payload.conversationId !== conversationId(identity) || typeof payload.url !== "string") throw new Error();
    return payload.url;
  } catch { throw new ImError("图片授权已失效，请重新选择图片", 403); }
}

export function imReferenceKey() {
  if (!process.env.JWT_SECRET) throw new ImError("系统尚未配置登录密钥", 500);
  return new TextEncoder().encode(process.env.JWT_SECRET);
}

export async function signImReference(userId: string, account: ImAccount, identity: ImIdentity) {
  return new SignJWT({ accountId: account.id, fingerprint: account.fingerprint, identity })
    .setProtectedHeader({ alg: "HS256" }).setIssuer("goods-customer-service").setAudience("im-conversation")
    .setSubject(userId).setIssuedAt().setExpirationTime("8h").sign(imReferenceKey());
}

export async function verifyImReference(userId: string, account: ImAccount, reference: string): Promise<ImIdentity> {
  try {
    const { payload } = await jwtVerify(reference, imReferenceKey(), {
      algorithms: ["HS256"], issuer: "goods-customer-service", audience: "im-conversation", subject: userId,
    });
    if (payload.accountId !== account.id || payload.fingerprint !== account.fingerprint) throw new Error();
    const identity = imRecord(payload.identity);
    const fields = ["channelId", "shopId", "sourceId", "openReceiveId", "sessionId", "orderSourceId"];
    if (!fields.every(key => typeof identity[key] === "string") || !identity.sourceId) throw new Error();
    return identity as ImIdentity;
  } catch { throw new ImError("会话已失效，请刷新会话列表后重试", 403); }
}

export async function getImConversations(userId: string, account: ImAccount, params: Record<string, string>) {
  const raw = await imRequest(account, "im/getUserList/", {
    channel_id: "0", keyword: "", flag: "", page: "1", page_size: "20", ...params, channel_tag: "im",
  });
  const page = normalizeImPage(raw, row => imRecord(row));
  page.items = page.items.filter(row => imString(row.channel_tag) !== "system" && imString(row.channel_id) !== "0");
  const items: ImConversation[] = await Promise.all(page.items.map(async row => {
    const identity = identityFromConversation(row);
    const message = normalizeImMessage(row.msg);
    return {
      id: conversationId(identity), reference: await signImReference(userId, account, identity),
      name: imString(row.real_name) || "匿名顾客", shopName: imString(row.channel_name),
      channelId: identity.channelId, platform: imString(row.channel_tag),
      unread: Number(row.read_status) === 0, unreplied: Number(row.is_reply) === 0,
      pinned: Number(row.is_top) === 1, canReply: identity.channelId !== "0" && imString(row.channel_tag) !== "system",
      preview: imPreview(message), time: imString(row.send_time),
    };
  }));
  return { ...page, items };
}
