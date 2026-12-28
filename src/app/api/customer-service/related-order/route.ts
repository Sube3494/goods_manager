import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { verifyImReference } from "@/lib/maiyatianIm";
import { imApiContext, imApiError, imJson, imReference } from "@/lib/maiyatianImApi";
import { ImError } from "@/lib/maiyatianImProtocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { user, account } = await imApiContext(request);
    if (!hasPermission(user, "order:manage")) throw new ImError("没有订单查看权限", 403);
    const identity = await verifyImReference(user.id, account, imReference(request.nextUrl.searchParams.get("conversation")));
    if (!identity.orderId || identity.orderId === "0") return imJson({ order: null });
    const order = await prisma.autoPickOrder.findFirst({
      where: { userId: user.id, sourceId: identity.orderId },
      select: { id: true, orderNo: true, platform: true, status: true, actualPaid: true, dailyPlatformSequence: true, items: { select: { productName: true, quantity: true } } },
    });
    return imJson({ order: order ? { id: order.id, orderNo: order.orderNo, platform: order.platform, status: order.status || "", amount: order.actualPaid, sequence: order.dailyPlatformSequence, items: order.items.map(item => ({ name: item.productName, quantity: item.quantity })) } : null });
  } catch (error) { return imApiError(error); }
}
