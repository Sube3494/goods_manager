import { imRequest, type ImAccount } from "./maiyatianIm";
import { ImError, imRecord, imString } from "./maiyatianImProtocol";

export type ImReport = {
  startDate: string; endDate: string;
  summary: { label: string; value: number | null; unit: string }[];
  daily: { date: string; total: number; replies: number; users: number; automatic: number; urgent: number }[];
  staff: { name: string; replies: number; users: number; responseSeconds: number }[];
  warnings: string[];
};

export function validateImReportDates(start: string, end: string) {
  const valid = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;
  if (!valid(start) || !valid(end) || start > end || Date.parse(end) - Date.parse(start) > 92 * 86400000) throw new ImError("请选择不超过 93 天的有效日期范围", 400);
}

function number(value: unknown) { const parsed = Number(value); return Number.isFinite(parsed) ? Math.max(0, parsed) : 0; }
function rows(value: unknown) { return (Array.isArray(value) ? value : Array.isArray(imRecord(value).data) ? imRecord(value).data as unknown[] : []).map(imRecord); }

export async function getImReport(account: ImAccount, startDate: string, endDate: string, channelId: string): Promise<ImReport> {
  validateImReportDates(startDate, endDate);
  const params = { channel_id: channelId, start_date: startDate, end_date: endDate, account_id: "0", channel_tag: "" };
  const [overview, daily, staff] = await Promise.allSettled([
    imRequest(account, "report/Merchant/", { channel_id: channelId, shop_id: "0" }),
    imRequest(account, "report/MerchantChart/", { ...params, shop_id: "0" }),
    imRequest(account, "report/MerchantAccount/", params),
  ]);
  if ([overview, daily, staff].every(result => result.status === "rejected")) {
    if (overview.status === "rejected" && overview.reason instanceof ImError && overview.reason.status === 401) throw overview.reason;
    throw new ImError("麦芽田客服报表暂时无法读取，请确认账号报表权限后重试");
  }
  const overviewData = overview.status === "fulfilled" ? imRecord(imRecord(overview.value).result) : null;
  const definitions = [["total_msg_num", "消息总数", "条"], ["urgent_msg_num", "紧急消息", "条"], ["user_join_num", "接入顾客", "人"], ["first_reply_second", "首次响应", "秒"]];
  return {
    startDate, endDate,
    summary: definitions.map(([key, label, unit]) => ({ label, unit, value: overviewData && overviewData[key] != null ? number(overviewData[key]) : null })),
    daily: daily.status === "fulfilled" ? rows(daily.value).slice(0, 93).map(row => ({ date: imString(row.cdate), total: number(row.total_msg_num), replies: number(row.reply_msg_num), users: number(row.user_join_num), automatic: number(row.auto_msg_num), urgent: number(row.urgent_msg_num) })).filter(row => row.date >= startDate && row.date <= endDate).sort((a, b) => a.date.localeCompare(b.date)) : [],
    staff: staff.status === "fulfilled" ? rows(staff.value).slice(0, 1000).map(row => ({ name: imString(row.account_name) || "未命名客服", replies: number(row.reply_msg_num), users: number(row.user_join_num), responseSeconds: number(row.first_reply_second) })) : [],
    warnings: [overview.status === "rejected" ? "平台概况读取失败" : "", daily.status === "rejected" ? "每日统计读取失败" : "", staff.status === "rejected" ? "客服统计读取失败" : ""].filter(Boolean),
  };
}

export { imReportCsv } from "./maiyatianImReportFormat";
