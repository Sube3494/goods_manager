import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthorizedUser } from "@/lib/auth";
import { botStatus, enqueueBotTest, ensureOrderBotCapture, hashBotToken, newBotToken } from "@/lib/orderBot";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getAuthorizedUser("order:manage");
  if (!user) return NextResponse.json({ error: "无权管理订单通知" }, { status: 403 });
  try {
    await ensureOrderBotCapture();
    const connection = await prisma.orderBotConnection.findUnique({ where: { userId: user.id } });
    return NextResponse.json(connection ? {
      configured: true, enabled: connection.enabled, lastSeenAt: connection.lastSeenAt,
      ...await botStatus(connection.id),
    } : { configured: false, enabled: false, targets: [], pending: 0, sent: 0, retrying: 0 }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Order bot settings unavailable:", error);
    return NextResponse.json({ error: "机器人通知尚未就绪，请先执行订单通知数据库迁移" }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const user = await getAuthorizedUser("order:manage");
  if (!user) return NextResponse.json({ error: "无权管理订单通知" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "无效请求" }, { status: 400 });
  try {
    await ensureOrderBotCapture();
    if (body.action === "rotate") {
      const token = newBotToken();
      await prisma.orderBotConnection.upsert({ where: { userId: user.id },
        create: { userId: user.id, tokenHash: hashBotToken(token) },
        update: { tokenHash: hashBotToken(token), lastSeenAt: null },
      });
      return NextResponse.json({ token }, { headers: { "Cache-Control": "no-store" } });
    }
    const connection = await prisma.orderBotConnection.findUnique({ where: { userId: user.id } });
    if (!connection) return NextResponse.json({ error: "请先生成连接密钥" }, { status: 400 });
    if (body.action === "toggle" && typeof body.enabled === "boolean") {
      await prisma.orderBotConnection.update({ where: { id: connection.id }, data: { enabled: body.enabled } });
    } else if (body.action === "remove" && typeof body.targetId === "string") {
      await prisma.orderBotTarget.deleteMany({ where: { id: body.targetId, connectionId: connection.id } });
    } else if (body.action === "test") {
      await enqueueBotTest(connection.id);
    } else return NextResponse.json({ error: "无效操作" }, { status: 400 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Order bot configuration failed:", error);
    return NextResponse.json({ error: body.action === "test" ? "发送测试失败，请确认已绑定会话且数据库迁移已执行" : "保存失败，请确认数据库迁移已执行" }, { status: 503 });
  }
}
