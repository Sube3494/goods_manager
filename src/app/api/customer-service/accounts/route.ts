import { getAuthorizedUser } from "@/lib/auth";
import { listImAccounts } from "@/lib/maiyatianIm";
import { imApiError, imJson } from "@/lib/maiyatianImApi";
import { ImError } from "@/lib/maiyatianImProtocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const user = await getAuthorizedUser("customer-service:read");
    if (!user) throw new ImError("没有客服查看权限或登录已失效", 403);
    return imJson({ accounts: await listImAccounts(user.id) });
  } catch (error) { return imApiError(error); }
}
