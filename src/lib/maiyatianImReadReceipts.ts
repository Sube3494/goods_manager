import { imRequest, type ImAccount } from "./maiyatianIm";
import { imRecord, imString, type ImIdentity } from "./maiyatianImProtocol";

const checks = new Map<string, { expires: number; result: Promise<boolean> }>();

export function hasImReadReceipt(value: unknown): boolean {
  if (value === true || value === 1 || value === "1") return true;
  if (typeof value === "number") return Number.isFinite(value) && value > 1000000000;
  if (typeof value === "string") {
    if (/^\d{10,13}$/.test(value)) return Number(value) > 1000000000;
    return /^\d{4}-\d{2}-\d{2}[ T]/.test(value) && Number.isFinite(Date.parse(value)) && Date.parse(value) > 0;
  }
  const row = imRecord(value);
  return row.read_status === 1 || row.read_status === "1" || (row.read_time !== undefined && hasImReadReceipt(row.read_time));
}

export async function refreshImReadReceipts(userId: string, account: ImAccount, identity: ImIdentity, value: unknown): Promise<unknown> {
  const page = imRecord(value);
  if (!Array.isArray(page.data) || !identity.userId) return value;
  const rows = page.data.map(imRecord);
  const latest = rows.find(row => Number(row.msg_source) === 1);
  if (!latest || !["meituan", "meituanka"].includes(imString(latest.channel_tag)) || Number(latest.read_status) === 1
    || imString(latest.user_id) !== identity.userId || imString(latest.channel_id) !== identity.channelId
    || imString(latest.user_source_id) !== identity.sourceId || !imString(latest.id)) return value;
  const key = JSON.stringify([userId, account.id, account.fingerprint, identity.userId, imString(latest.id)]);
  let entry = checks.get(key);
  if (!entry || entry.expires <= Date.now()) {
    for (const [key, entry] of checks) if (entry.expires <= Date.now()) checks.delete(key);
    if (checks.size >= 1000) checks.delete(checks.keys().next().value!);
    entry = { expires: Date.now() + 10000, result: imRequest(account, "im/getUserReadTime/", { merchant_msg_id: imString(latest.id), user_id: identity.userId }).then(hasImReadReceipt).catch(() => false) };
    checks.set(key, entry);
  }
  if (!await entry.result) return value;
  // The upstream endpoint confirms the queried message. Do not infer the status of other messages.
  return { ...page, data: rows.map(row => imString(row.id) === imString(latest.id) ? { ...row, read_status: 1 } : row) };
}
