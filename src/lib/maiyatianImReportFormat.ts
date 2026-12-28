import type { ImReport } from "./maiyatianImReports";

export function imReportCsv(report: ImReport, tab: "daily" | "staff") {
  const cells: (string | number)[][] = tab === "daily"
    ? [["日期", "消息总数", "客服回复", "接入人数", "自动回复", "紧急消息"], ...report.daily.map(row => [row.date, row.total, row.replies, row.users, row.automatic, row.urgent])]
    : [["客服", "回复消息", "接入人数", "首次响应（秒）"], ...report.staff.map(row => [row.name, row.replies, row.users, row.responseSeconds])];
  return "\ufeff" + cells.map(row => row.map(value => {
    const text = String(value);
    const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  }).join(",")).join("\r\n");
}
