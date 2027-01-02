import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { authenticateOrderBot, botStatus, claimBotDelivery, enqueueBotTest, ORDER_BOT_EVENTS, settleBotDelivery, stringList } from "@/lib/orderBot";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const connection = await authenticateOrderBot(request);
    if (!connection) return NextResponse.json({ error: "连接密钥无效、已停用或订单权限已撤销" }, { status: 401 });
    if (Number(request.headers.get("content-length")) > 16000) return NextResponse.json({ error: "请求过大" }, { status: 413 });
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ error: "无效请求" }, { status: 400 });
    switch (body.action) {
      case "claim": {
        const delivery = await claimBotDelivery(connection.id);
        // Keep successful delivery receipts for 30 days; never discard pending messages.
        await prisma.$executeRaw`DELETE FROM "OrderBotDelivery" WHERE "id" IN (
          SELECT d."id" FROM "OrderBotDelivery" d JOIN "OrderBotTarget" t ON t."id" = d."targetId"
          WHERE t."connectionId" = ${connection.id} AND d."sentAt" < timezone('UTC', CURRENT_TIMESTAMP) - INTERVAL '30 days' LIMIT 100
        )`;
        return NextResponse.json({ delivery });
      }
      case "ack":
      case "nack": {
        const count = await settleBotDelivery(connection.id, body);
        return NextResponse.json({ ok: Boolean(count) }, { status: count ? 200 : 409 });
      }
      case "bind": {
        const sessionId = readSession(body.sessionId);
        const shops = stringList(body.shops ?? []);
        const platforms = stringList(body.platforms ?? []);
        const events = stringList(body.events ?? ["new_order", "order_cancelled"]);
        if (!events.length || events.some((v) => !ORDER_BOT_EVENTS.includes(v))) throw new Error("无效的订单事件");
        if (body.onlyReal !== undefined && typeof body.onlyReal !== "boolean") throw new Error("无效的真实订单筛选");
        const data = { shops, platforms, events, onlyReal: body.onlyReal !== false };
        await prisma.orderBotTarget.upsert({
          where: { connectionId_sessionId: { connectionId: connection.id, sessionId } },
          create: { connectionId: connection.id, sessionId, ...data }, update: data,
        });
        return NextResponse.json({ ok: true });
      }
      case "unbind":
        await prisma.orderBotTarget.deleteMany({ where: { connectionId: connection.id, sessionId: readSession(body.sessionId) } });
        return NextResponse.json({ ok: true });
      case "test":
        return NextResponse.json({ count: await enqueueBotTest(connection.id, readSession(body.sessionId)) });
      case "status":
        return NextResponse.json(await botStatus(connection.id));
      default:
        return NextResponse.json({ error: "不支持的操作" }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof Error && !("code" in error)) {
      // Validation errors are safe; do not expose database details or credentials.
      const allowed = ["筛选条件", "会话标识", "无效的", "请先在"];
      if (allowed.some((prefix) => error.message.startsWith(prefix))) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
    }
    console.error("Order bot request failed:", error);
    return NextResponse.json({ error: "订单通知服务暂时不可用" }, { status: 503 });
  }
}

function readSession(value: unknown) {
  if (typeof value !== "string" || value.length > 500 || !/^[^:\s]+:[^:\s]+:.+$/.test(value) || /[\r\n]/.test(value)) {
    throw new Error("会话标识无效");
  }
  return value;
}
