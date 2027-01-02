import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { Prisma } from "../../prisma/generated-client";
import prisma from "@/lib/prisma";
import { hasPermission, type SessionUser } from "@/lib/permissions";

export const ORDER_BOT_EVENTS = ["new_order", "order_cancelled", "order_delivering", "order_completed", "order_deleted"];
export const hashBotToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newBotToken = () => `goods_bot_${randomBytes(32).toString("base64url")}`;

export async function ensureOrderBotCapture() {
  const [result] = await prisma.$queryRaw<Array<{ ready: boolean }>>`
    SELECT EXISTS (SELECT 1 FROM pg_trigger
      WHERE tgrelid = to_regclass('"AutoPickOrder"') AND tgname = 'goods_order_bot_notify'
        AND NOT tgisinternal AND tgenabled <> 'D') AS ready
  `;
  if (!result?.ready) throw new Error("Order bot capture migration is missing");
}

export function stringList(value: unknown, max = 50): string[] {
  if (!Array.isArray(value) || value.length > max || value.some((v) => typeof v !== "string" || !v.trim() || v.length > 200)) {
    throw new Error("筛选条件必须是非空字符串列表，最多 50 项");
  }
  return [...new Set(value.map((v: string) => v.trim()))];
}

export async function authenticateOrderBot(request: NextRequest) {
  const header = request.headers.get("authorization") || "";
  const token = /^Bearer (goods_bot_[A-Za-z0-9_-]{43})$/.exec(header)?.[1];
  if (!token) return null;
  const connection = await prisma.orderBotConnection.findUnique({
    where: { tokenHash: hashBotToken(token) }, include: { user: { include: { roleProfile: true } } },
  });
  if (!connection || !connection.enabled || connection.user.status !== "ACTIVE"
    || !hasPermission(connection.user as unknown as SessionUser, "order:manage")) return null;
  await prisma.orderBotConnection.update({ where: { id: connection.id }, data: { lastSeenAt: new Date() } });
  return connection;
}

export async function claimBotDelivery(connectionId: string) {
  const leaseToken = randomUUID();
  // SKIP LOCKED allows overlapping workers without claiming the same delivery.
  const rows = await prisma.$queryRaw<Array<{
    id: string; kind: string; payload: Prisma.JsonValue; sessionId: string;
    leaseToken: string; attempts: number; createdAt: Date;
  }>>(Prisma.sql`
    WITH candidate AS (
      SELECT d."id" FROM "OrderBotDelivery" d
      JOIN "OrderBotTarget" t ON t."id" = d."targetId"
      WHERE t."connectionId" = ${connectionId} AND d."sentAt" IS NULL
        AND d."availableAt" <= timezone('UTC', CURRENT_TIMESTAMP)
        AND (d."leaseUntil" IS NULL OR d."leaseUntil" <= timezone('UTC', CURRENT_TIMESTAMP))
      ORDER BY d."createdAt", d."id" LIMIT 1 FOR UPDATE OF d SKIP LOCKED
    ), claimed AS (
      UPDATE "OrderBotDelivery" d SET "leaseToken" = ${leaseToken},
        "leaseUntil" = timezone('UTC', CURRENT_TIMESTAMP) + INTERVAL '120 seconds', "attempts" = d."attempts" + 1
      FROM candidate WHERE d."id" = candidate."id" RETURNING d.*
    ) SELECT c."id", c."kind", c."payload", c."leaseToken", c."attempts", c."createdAt", t."sessionId"
      FROM claimed c JOIN "OrderBotTarget" t ON t."id" = c."targetId"
  `);
  return rows[0] || null;
}

export async function settleBotDelivery(connectionId: string, body: Record<string, unknown>) {
  if (typeof body.id !== "string" || typeof body.leaseToken !== "string") throw new Error("缺少消息凭据");
  const assignment = body.action === "ack" ? Prisma.sql`
    "sentAt" = timezone('UTC', CURRENT_TIMESTAMP), "lastError" = NULL
  ` : Prisma.sql`
    "availableAt" = timezone('UTC', CURRENT_TIMESTAMP)
      + LEAST(3600, 5 * power(2, LEAST(10, d."attempts" - 1))) * INTERVAL '1 second',
    "lastError" = '机器人发送失败，等待自动重试'
  `;
  return prisma.$executeRaw(Prisma.sql`
    UPDATE "OrderBotDelivery" d SET ${assignment}, "leaseToken" = NULL, "leaseUntil" = NULL
    FROM "OrderBotTarget" t WHERE t."id" = d."targetId" AND t."connectionId" = ${connectionId}
      AND d."id" = ${body.id} AND d."leaseToken" = ${body.leaseToken} AND d."sentAt" IS NULL
      AND d."leaseUntil" > timezone('UTC', CURRENT_TIMESTAMP)
  `);
}

export async function botStatus(connectionId: string) {
  const targets = await prisma.orderBotTarget.findMany({
    where: { connectionId }, orderBy: { createdAt: "asc" },
    select: { id: true, sessionId: true, shops: true, platforms: true, events: true, onlyReal: true },
  });
  const scope = { target: { connectionId } };
  const [pending, sent, retrying] = await Promise.all([
    prisma.orderBotDelivery.count({ where: { ...scope, sentAt: null } }),
    prisma.orderBotDelivery.count({ where: { ...scope, sentAt: { not: null } } }),
    prisma.orderBotDelivery.count({ where: { ...scope, sentAt: null, attempts: { gt: 0 } } }),
  ]);
  return { targets, pending, sent, retrying };
}

export async function enqueueBotTest(connectionId: string, sessionId?: string) {
  const targets = await prisma.orderBotTarget.findMany({ where: { connectionId, ...(sessionId ? { sessionId } : {}) } });
  if (!targets.length) throw new Error("请先在目标群聊或私聊中执行 /goods bind");
  await prisma.orderBotDelivery.createMany({ data: targets.map((target) => ({
    targetId: target.id, kind: "test", payload: { orderNo: "TEST", shopName: "测试门店", platform: "测试", actualPaid: 8850 },
  })) });
  return targets.length;
}
