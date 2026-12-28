import { NextRequest } from "next/server";
import { getImSettings, getImWebConfig, imRequest } from "@/lib/maiyatianIm";
import { closeImConnection } from "@/lib/maiyatianImConnection";
import { imApiContext, imApiError, imJson, imJsonBody } from "@/lib/maiyatianImApi";
import { ImError } from "@/lib/maiyatianImProtocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { account } = await imApiContext(request);
    const [settings, web] = await Promise.all([getImSettings(account), getImWebConfig(account).catch(() => null)]);
    return imJson({ ...settings, channels: web?.channels || [], channelsError: web ? "" : "店铺列表加载失败，可刷新重试" });
  } catch (error) { return imApiError(error); }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await imJsonBody(request);
    const { user, account } = await imApiContext(request, "customer-service:manage", body);
    const toggles = ["new_user_msg_remind", "no_reply_remind_1", "no_reply_remind_3", "first_auto_reply", "auto_reply", "scene_auto_reply"];
    const fields = ["account_nickname", "auto_reply_tpl", "scene_auto_reply_tpl", ...toggles];
    if (typeof body.field !== "string" || !fields.includes(body.field) || typeof body.content !== "string") throw new ImError("不支持的客服设置", 400);
    if (toggles.includes(body.field) ? !["0", "1"].includes(body.content) : !body.content.trim() || body.content.length > (body.field === "account_nickname" ? 20 : 200)) throw new ImError("客服设置内容不正确", 400);
    await imRequest(account, "im/saveSetting/", { field: body.field, content: body.content });
    if (body.field === "account_nickname") closeImConnection(user.id, account.id);
    return imJson({ ok: true });
  } catch (error) { return imApiError(error); }
}
