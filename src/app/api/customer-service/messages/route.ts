import { NextRequest } from "next/server";
import { imRequest, verifyImImage, verifyImReference } from "@/lib/maiyatianIm";
import { getImConnection } from "@/lib/maiyatianImConnection";
import { imApiContext, imApiError, imJson, imJsonBody, imPageNumber, imReference } from "@/lib/maiyatianImApi";
import { ImError, historyParams, mergeImMessages, normalizeImMessage, normalizeImPage } from "@/lib/maiyatianImProtocol";
import { prepareImMedia } from "@/lib/maiyatianImMedia";
import { refreshImReadReceipts } from "@/lib/maiyatianImReadReceipts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { user, account } = await imApiContext(request);
    const query = request.nextUrl.searchParams;
    const identity = await verifyImReference(user.id, account, imReference(query.get("conversation")));
    const number = imPageNumber(query.get("page"));
    const raw = await imRequest(account, "im/getMsgList/", historyParams(identity, number));
    const page = normalizeImPage(number === 1 ? await refreshImReadReceipts(user.id, account, identity, raw) : raw, normalizeImMessage);
    return imJson({ ...page, items: await Promise.all(mergeImMessages(page.items).map(message => prepareImMedia(user.id, account, message))) });
  } catch (error) { return imApiError(error); }
}

export async function POST(request: NextRequest) {
  try {
    const body = await imJsonBody(request);
    const { user, account } = await imApiContext(request, "customer-service:send", body);
    const identity = await verifyImReference(user.id, account, imReference(body.conversation));
    if (typeof body.requestId !== "string" || !/^[\w-]{16,80}$/.test(body.requestId)) throw new ImError("发送请求标识不正确", 400);
    if (body.imageReference !== undefined) {
      const url = await verifyImImage(user.id, account, identity, imReference(body.imageReference));
      return imJson(await (await getImConnection(user.id, account)).send(identity, url, body.requestId, 2));
    }
    if (typeof body.content !== "string" || !body.content.trim() || body.content.length > 2000) throw new ImError("请输入 1 至 2000 字的回复", 400);
    return imJson(await (await getImConnection(user.id, account)).send(identity, body.content, body.requestId));
  } catch (error) { return imApiError(error); }
}
