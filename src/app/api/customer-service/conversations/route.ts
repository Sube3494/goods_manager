import { NextRequest } from "next/server";
import { assertImChannel, getImConversations, imRequest, verifyImReference } from "@/lib/maiyatianIm";
import { imApiContext, imApiError, imJson, imJsonBody, imPageNumber, imReference } from "@/lib/maiyatianImApi";
import { ImError } from "@/lib/maiyatianImProtocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { user, account } = await imApiContext(request);
    const query = request.nextUrl.searchParams;
    const keyword = query.get("keyword") || "";
    const flag = query.get("flag") || "";
    const channelId = query.get("channelId") || "0";
    const type = query.get("type") || "im";
    if (keyword.length > 100 || !["", "unread", "unreply"].includes(flag)) throw new ImError("筛选参数不正确", 400);
    if (!/^\d{1,30}$/.test(channelId) || type !== "im") throw new ImError("仅支持顾客客服会话", 400);
    await assertImChannel(account, channelId);
    return imJson(await getImConversations(user.id, account, {
      page: String(imPageNumber(query.get("page"))), keyword, flag,
      channel_id: channelId === "0" ? "0" : JSON.stringify([channelId]), channel_tag: "im",
    }));
  } catch (error) { return imApiError(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await imJsonBody(request);
    const { user, account } = await imApiContext(request, "customer-service:send", body);
    const identity = await verifyImReference(user.id, account, imReference(body.conversation));
    if (!identity.userId || typeof body.pinned !== "boolean") throw new ImError("置顶参数不正确", 400);
    await imRequest(account, "im/SetTop/", { user_id: identity.userId, is_top: body.pinned ? "1" : "0" });
    return imJson({ ok: true });
  } catch (error) { return imApiError(error); }
}
