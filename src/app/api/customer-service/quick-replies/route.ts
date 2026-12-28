import { NextRequest } from "next/server";
import { getImSettings, imRequest } from "@/lib/maiyatianIm";
import { imApiContext, imApiError, imJson, imJsonBody } from "@/lib/maiyatianImApi";
import { ImError } from "@/lib/maiyatianImProtocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await imJsonBody(request);
    const { account } = await imApiContext(request, "customer-service:manage", body);
    if (typeof body.content !== "string" || !body.content.trim() || body.content.length > 200) throw new ImError("快捷回复需为 1 至 200 字", 400);
    const settings = await getImSettings(account);
    if (settings.quickReplies.filter(row => row.editable).length >= 100) throw new ImError("快捷回复已达 100 条，请先清理后再添加", 400);
    await imRequest(account, "im/saveCustomReply/", { content: body.content.trim(), seq: String(settings.quickReplies.filter(row => row.editable).length + 1) });
    return imJson({ ok: true });
  } catch (error) { return imApiError(error); }
}

export async function DELETE(request: NextRequest) {
  try {
    const body = await imJsonBody(request);
    const { account } = await imApiContext(request, "customer-service:manage", body);
    const settings = await getImSettings(account);
    if (!settings.quickReplies.some(row => row.editable && row.id === body.id)) throw new ImError("快捷回复不存在或不可删除", 404);
    await imRequest(account, "im/delCustomReply/", { id: String(body.id) });
    return imJson({ ok: true });
  } catch (error) { return imApiError(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await imJsonBody(request);
    const { account } = await imApiContext(request, "customer-service:manage", body);
    const ids = (await getImSettings(account)).quickReplies.filter(row => row.editable).map(row => row.id);
    if (!Array.isArray(body.ids) || body.ids.length !== ids.length || new Set(body.ids).size !== ids.length || !body.ids.every(id => typeof id === "string" && ids.includes(id))) throw new ImError("快捷回复顺序已变化，请刷新后重试", 409);
    const params = new URLSearchParams();
    for (const id of body.ids) params.append("seq_ids[]", id);
    await imRequest(account, "im/SaveCustomReplySeq/", params);
    return imJson({ ok: true });
  } catch (error) { return imApiError(error); }
}
