import { NextRequest } from "next/server";
import { imRequest, verifyImReference } from "@/lib/maiyatianIm";
import { imApiContext, imApiError, imJson, imJsonBody, imReference } from "@/lib/maiyatianImApi";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = await imJsonBody(request);
    const { user, account } = await imApiContext(request, "customer-service:read", body);
    const identity = await verifyImReference(user.id, account, imReference(body.conversation));
    await imRequest(account, "im/readMsg/", { channel_id: identity.channelId, shop_id: identity.shopId, user_source_id: identity.sourceId });
    return imJson({ ok: true });
  } catch (error) { return imApiError(error); }
}
