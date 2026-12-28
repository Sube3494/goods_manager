import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { imReferenceKey, type ImAccount } from "./maiyatianIm";
import { ImError, imMediaSource, imProtectedMediaHosts, type ImMessage } from "./maiyatianImProtocol";

type Kind = "image" | "voice";
const references = new Map<string, { url: string; expires: number }>();

export async function prepareImMedia(userId: string, account: ImAccount, message: ImMessage): Promise<ImMessage> {
  if (![2, 6].includes(message.type)) return message;
  try {
    const source = imMediaSource(message.content);
    // JWT payloads are readable. Strip upstream credentials before signing anything.
    if (source.href.includes(account.token)) throw new ImError("媒体地址包含不受支持的授权信息");
    const kind: Kind = message.type === 2 ? "image" : "voice";
    const key = createHash("sha256").update(JSON.stringify([userId, account.id, account.fingerprint, kind, source.href])).digest("hex");
    const cached = references.get(key);
    let url = cached && cached.expires > Date.now() ? cached.url : "";
    if (!url) {
      const reference = await new SignJWT({ accountId: account.id, fingerprint: account.fingerprint, source: source.href, kind })
        .setProtectedHeader({ alg: "HS256" }).setIssuer("goods-customer-service").setAudience("im-media")
        .setSubject(userId).setIssuedAt().setExpirationTime("8h").sign(imReferenceKey());
      url = `/api/customer-service/media?${new URLSearchParams({ accountId: account.id, reference })}`;
      for (const [key, entry] of references) if (entry.expires < Date.now()) references.delete(key);
      if (references.size >= 1000) references.delete(references.keys().next().value!);
      references.set(key, { url, expires: Date.now() + 7 * 3600000 });
    }
    return { ...message, content: source.href, mediaUrl: url };
  } catch {
    return { ...message, content: "", mediaError: "此媒体地址暂不受支持，请在麦芽田查看" };
  }
}

export async function verifyImMedia(userId: string, account: ImAccount, reference: string) {
  try {
    const { payload } = await jwtVerify(reference, imReferenceKey(), { algorithms: ["HS256"], issuer: "goods-customer-service", audience: "im-media", subject: userId });
    if (payload.accountId !== account.id || payload.fingerprint !== account.fingerprint || typeof payload.source !== "string" || !["image", "voice"].includes(String(payload.kind))) throw new Error();
    return { source: imMediaSource(payload.source), kind: payload.kind as Kind };
  } catch { throw new ImError("媒体授权已失效，请重新打开会话", 403); }
}

export function imMediaMime(bytes: Uint8Array, kind: Kind): string {
  const text = (start: number, length: number) => String.fromCharCode(...bytes.slice(start, start + length));
  if (kind === "image") {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
    if (text(1, 3) === "PNG" && bytes[0] === 0x89) return "image/png";
    if (/^GIF8[79]a$/.test(text(0, 6))) return "image/gif";
    if (text(0, 2) === "BM") return "image/bmp";
    if (text(0, 4) === "RIFF" && text(8, 4) === "WEBP") return "image/webp";
    if (text(4, 4) === "ftyp" && /avif|avis/.test(text(8, 16))) return "image/avif";
  } else {
    if (text(0, 6) === "#!AMR\n") return "audio/amr";
    if (text(0, 9) === "#!AMR-WB\n") return "audio/amr-wb";
    if (text(0, 4) === "RIFF" && text(8, 4) === "WAVE") return "audio/wav";
    if (text(0, 3) === "ID3" || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return "audio/mpeg";
    if (text(0, 4) === "OggS") return "audio/ogg";
    if (text(4, 4) === "ftyp") return "audio/mp4";
  }
  throw new ImError("媒体内容不是支持的图片或语音格式", 415);
}

export async function fetchImMedia(account: ImAccount, source: URL, kind: Kind) {
  let current = source;
  for (let redirects = 0; redirects <= 3; redirects++) {
    const url = imMediaSource(current.href);
    const headers = new Headers();
    if (imProtectedMediaHosts.has(url.hostname)) {
      url.searchParams.set("token", account.token);
      if (url.hostname === "saas.maiyatian.com") headers.set("Cookie", account.cookie);
    }
    const response = await fetch(url, { headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!response) throw new ImError("媒体加载超时，请稍后重试");
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (!location || redirects === 3) throw new ImError("媒体重定向失败");
      current = imMediaSource(new URL(location, current).href); continue;
    }
    if ([401, 403].includes(response.status)) throw new ImError("麦芽田媒体登录授权已失效，请更新 Cookie", 401);
    if (!response.ok || !response.body) throw new ImError("媒体资源暂不可用");
    const limit = kind === "image" ? 8 * 1024 * 1024 : 10 * 1024 * 1024;
    if (Number(response.headers.get("content-length")) > limit) { await response.body.cancel(); throw new ImError("媒体文件过大", 413); }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) {
        const chunk = await reader.read(); if (chunk.done) break;
        size += chunk.value.length;
        if (size > limit) { await reader.cancel(); throw new ImError("媒体文件过大", 413); }
        chunks.push(chunk.value);
      }
    } catch (error) { if (error instanceof ImError) throw error; throw new ImError("媒体读取中断，请重试"); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return { bytes, mime: imMediaMime(bytes, kind) };
  }
  throw new ImError("媒体加载失败");
}
