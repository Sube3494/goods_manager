import { readFile, realpath, stat } from "node:fs/promises";
import { resolve, relative, isAbsolute } from "node:path";
import { getStorageStrategy } from "./storage";
import prisma from "./prisma";
import { Client } from "minio";
import { Agent as HttpAgent } from "node:http";
import { Agent as HttpsAgent } from "node:https";
import { ImError } from "./maiyatianImProtocol";

const MAX = 20 * 1024 * 1024;
const httpAgent = new HttpAgent({ keepAlive: true, timeout: 20000 });
const httpsAgent = new HttpsAgent({ keepAlive: true, timeout: 20000 });
// Only database-selected media from the configured storage can be read. No client URL input.
export async function readCustomerGalleryFile(stored: string): Promise<Buffer> {
  const storage = await getStorageStrategy();
  const source = storage.resolveUrl(stored);
  if (source.startsWith("/uploads/") || source.startsWith("/api/uploads/")) {
    const name = decodeURIComponent(source.replace(/^\/(?:api\/)?uploads\//, ""));
    if (/[\\\0?#]/.test(name)) throw new ImError("相册图片路径不正确", 400);
    let base: string;
    try { base = await realpath(resolve(process.cwd(), "public/uploads")); }
    catch { base = await realpath(resolve(process.cwd(), ".next/standalone/public/uploads")); }
    const file = await realpath(resolve(base, name)).catch(() => { throw new ImError("相册原图不存在", 404); });
    const rel = relative(base, file);
    if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new ImError("相册图片路径不正确", 400);
    const info = await stat(file);
    if (!info.isFile() || info.size > MAX) throw new ImError("相册原图过大，最多支持 20 MB", 413);
    const bytes = await readFile(file);
    if (bytes.length > MAX) throw new ImError("相册原图过大", 413);
    return bytes;
  }
  const settings = await prisma.systemSetting.findUnique({ where: { id: "system" } });
  if (settings?.storageType !== "minio" || !settings.minioEndpoint || !settings.minioAccessKey || !settings.minioSecretKey) throw new ImError("此图片不在系统存储中，请下载后使用本地上传", 400);
  const rawHost = settings.minioEndpoint.replace(/^\[|\]$/g, "");
  const host = rawHost.includes(":") ? `[${rawHost}]` : rawHost;
  const bucket = settings.minioBucket || "goods-manager";
  const endpointBase = `${settings.minioUseSSL ? "https" : "http"}://${host}${settings.minioPort ? `:${settings.minioPort}` : ""}/${bucket}/`;
  const objectName = galleryStorageObject(source, [storage.resolveUrl("customer-service-storage-probe.jpg").replace(/[^/]+$/, ""), endpointBase]);
  const client = new Client({ endPoint: rawHost, port: settings.minioPort ? Number(settings.minioPort) : undefined, useSSL: settings.minioUseSSL, accessKey: settings.minioAccessKey, secretKey: settings.minioSecretKey });
  // Use the configured storage credentials, never the Maiyatian token, even for private buckets.
  client.setRequestOptions({ agent: settings.minioUseSSL ? httpsAgent : httpAgent });
  const info = await client.statObject(bucket, objectName);
  if (info.size > MAX) throw new ImError("相册原图过大，最多支持 20 MB", 413);
  const stream = await client.getObject(bucket, objectName);
  const timer = setTimeout(() => stream.destroy(new Error("相册原图读取超时")), 20000);
  const chunks: Buffer[] = []; let size = 0;
  try { for await (const chunk of stream) {
    size += chunk.length;
    if (size > MAX) throw new ImError("相册原图过大，最多支持 20 MB", 413);
    chunks.push(Buffer.from(chunk));
  } } finally { clearTimeout(timer); stream.destroy(); }
  return Buffer.concat(chunks);
}

export function galleryStorageObject(source: string, bases: string[]): string {
  const url = new URL(source);
  for (const candidate of bases) {
    const base = new URL(candidate);
    if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash && url.origin === base.origin && url.pathname.startsWith(base.pathname)) {
      const name = decodeURIComponent(url.pathname.slice(base.pathname.length));
      if (name && !/[\\\0]/.test(name) && !name.split("/").some(part => part === "." || part === "..")) return name;
    }
  }
  throw new ImError("此图片不在系统存储中，请下载后使用本地上传", 400);
}
