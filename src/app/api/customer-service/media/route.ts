import { NextRequest } from "next/server";
import { fetchImMedia, verifyImMedia } from "@/lib/maiyatianImMedia";
import { imApiContext, imApiError, imReference } from "@/lib/maiyatianImApi";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { user, account } = await imApiContext(request);
    const media = await verifyImMedia(user.id, account, imReference(request.nextUrl.searchParams.get("reference")));
    const { bytes, mime } = await fetchImMedia(account, media.source, media.kind);
    return new Response(bytes.buffer as ArrayBuffer, { headers: {
      "Content-Type": mime, "Content-Length": String(bytes.length), "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox",
    } });
  } catch (error) { return imApiError(error); }
}
