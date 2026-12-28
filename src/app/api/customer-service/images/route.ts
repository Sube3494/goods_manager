import { NextRequest } from "next/server";
import { verifyImReference } from "@/lib/maiyatianIm";
import { uploadImImage } from "@/lib/maiyatianImUpload";
import { imApiContext, imApiError, imJson, imReference } from "@/lib/maiyatianImApi";
import { ImError } from "@/lib/maiyatianImProtocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const { user, account } = await imApiContext(request, "customer-service:send");
    const identity = await verifyImReference(user.id, account, imReference(request.nextUrl.searchParams.get("conversation")));
    if (identity.channelId === "0") throw new ImError("系统通知不支持图片回复", 400);
    if (Number(request.headers.get("content-length")) > 6 * 1024 * 1024) throw new ImError("请选择不超过 5 MB 的图片", 413);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new ImError("请选择图片文件", 400);
    return imJson(await uploadImImage(user.id, account, identity, file));
  } catch (error) { return imApiError(error); }
}
