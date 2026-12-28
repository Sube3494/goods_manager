import { NextRequest } from "next/server";
import { imApiContext, imApiError, imJson } from "@/lib/maiyatianImApi";
import { ImError } from "@/lib/maiyatianImProtocol";
import { getImReport } from "@/lib/maiyatianImReports";
import { assertImChannel } from "@/lib/maiyatianIm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { account } = await imApiContext(request, "customer-service:reports");
    const query = request.nextUrl.searchParams;
    const channelId = query.get("channelId") || "0";
    if (!/^\d{1,30}$/.test(channelId)) throw new ImError("店铺参数不正确", 400);
    await assertImChannel(account, channelId);
    return imJson(await getImReport(account, query.get("startDate") || "", query.get("endDate") || "", channelId));
  } catch (error) { return imApiError(error); }
}
