import { randomUUID } from "node:crypto";
import { getImWebConfig, signImImage, type ImAccount } from "./maiyatianIm";
import { ImError, imageMessagePayload, imMediaSource, imRecord, imString, type ImIdentity } from "./maiyatianImProtocol";

export async function uploadImImage(userId: string, account: ImAccount, identity: ImIdentity, file: File) {
  if (!file.size || file.size > 5 * 1024 * 1024) throw new ImError("请选择不超过 5 MB 的图片", 400);
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const type = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "jpeg"
    : bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 ? "png"
    : String.fromCharCode(...bytes.slice(0, 6)).match(/^GIF8[79]a$/) ? "gif"
    : bytes[0] === 0x42 && bytes[1] === 0x4d ? "bmp" : "";
  if (!type) throw new ImError("支持 JPG、PNG、GIF 和 BMP 图片，请重新选择", 400);
  const config = await getImWebConfig(account);
  const form = new FormData();
  const name = `im-${randomUUID()}.${type}`;
  form.set("file", file, name);
  form.set("name", name);
  form.set("size", String(file.size));
  form.set("lastModifiedDate", new Date(file.lastModified || Date.now()).toString());
  if (config.directUpload) {
    form.set("module", "im"); form.set("guid", randomUUID().replaceAll("-", ""));
  } else {
    form.set("token", account.token); form.set("type", `image/${type}`);
  }
  const url = new URL(config.directUpload ? "https://saas-upload.maiyatian.com/upload/image/" : "https://api-im.maiyatian.com/upload/image");
  url.searchParams.set("f", "json"); url.searchParams.set("token", account.token);
  if (config.directUpload) url.searchParams.set("type", "1");
  const response = await fetch(url, { method: "POST", body: form, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(30000) }).catch(() => null);
  const result = imRecord(await response?.json().catch(() => null));
  if (!response?.ok || (config.directUpload ? Number(result.code) !== 200 : Number(result.errno ?? result.status) !== 1)) throw new ImError("麦芽田图片上传失败，请稍后重试");
  let data = result.data;
  if (typeof data === "string") { try { data = JSON.parse(data); } catch { data = null; } }
  const imageUrl = imMediaSource(imString(imRecord(data).url)).href;
  if (imageUrl.includes(account.token)) throw new ImError("图片上传返回了不受支持的授权地址");
  imageMessagePayload(identity, imageUrl, "客服");
  return { reference: await signImImage(userId, account, identity, imageUrl), url: imageUrl, name: file.name };
}
