const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const ts = require('typescript');
const { PrismaClient } = require('../prisma/generated-client');
const { NextRequest } = require('next/server');

process.loadEnvFile();
const schema = 'order_bot_test_' + randomUUID().replaceAll('-', '');
const databaseUrl = new URL(process.env.DATABASE_URL);
databaseUrl.searchParams.set('schema', schema);
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl.toString() } } });
const db = new Client({ connectionString: process.env.DATABASE_URL });
let connected = false;
let created = false;

function loadTs(relative, overrides = {}) {
  const filename = path.resolve(relative);
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (name) => {
    if (name in overrides) return overrides[name];
    if (name.startsWith('@/')) return loadTs('src/' + name.slice(2) + '.ts', overrides);
    return nativeRequire(name);
  };
  mod._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText, filename);
  return mod.exports;
}

async function main() {
  await db.connect();
  connected = true;
  await db.query(`CREATE SCHEMA "${schema}"`);
  created = true;
  await db.query(`SET search_path TO "${schema}", public`);
  await db.query('CREATE TABLE "User" (LIKE public."User" INCLUDING ALL)');
  await db.query('CREATE TABLE "RoleProfile" (LIKE public."RoleProfile" INCLUDING ALL)');
  await db.query(`CREATE TYPE "Role" AS ENUM ('SUPER_ADMIN', 'USER');
    ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
    ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role" USING "role"::text::"Role";
    ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'USER'::"Role"`);
  await db.query(`CREATE TABLE "AutoPickOrder" (
    "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "orderNo" TEXT NOT NULL,
    "status" TEXT, "platform" TEXT NOT NULL, "actualPaid" INTEGER DEFAULT 8850,
    "dailyPlatformSequence" INTEGER DEFAULT 88, "orderTime" TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    "rawPayload" JSONB DEFAULT '{}'
  )`);
  await db.query(`CREATE TABLE "AutoPickOrderItem" (
    "id" TEXT PRIMARY KEY, "orderId" TEXT NOT NULL, "productName" TEXT NOT NULL,
    "quantity" INTEGER DEFAULT 1, "createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP
  )`);
  await db.query(fs.readFileSync('prisma/manual-migrations/20270102_add_order_bot.sql', 'utf8'));
  // Running the migration twice must not lose bindings or recreate queued messages.
  await db.query(fs.readFileSync('prisma/manual-migrations/20270102_add_order_bot.sql', 'utf8'));
  const service = loadTs('src/lib/orderBot.ts', { '@/lib/prisma': { default: prisma, __esModule: true } });
  const owner = await prisma.user.create({ data: { email: `${schema}@example.test`, role: 'SUPER_ADMIN' } });
  const other = await prisma.user.create({ data: { email: `${schema}_other@example.test`, role: 'SUPER_ADMIN' } });
  const token = service.newBotToken();
  const secondToken = service.newBotToken();
  const connection = await prisma.orderBotConnection.create({ data: { userId: owner.id, tokenHash: service.hashBotToken(token) } });
  const second = await prisma.orderBotConnection.create({ data: { userId: other.id, tokenHash: service.hashBotToken(secondToken) } });
  const target = await prisma.orderBotTarget.create({ data: { connectionId: connection.id, sessionId: 'test:GroupMessage:one', shops: ['南山店'], platforms: ['美团'], events: service.ORDER_BOT_EVENTS } });
  await prisma.orderBotTarget.create({ data: { connectionId: second.id, sessionId: 'test:GroupMessage:other' } });
  const payload = { systemMeta: { resolvedShop: { name: '南山店' } }, phone: '13800000000', userAddress: '秘密地址' };
  async function insert(id, userId = owner.id, status = 'confirm', raw = payload, platform = '美团') {
    await db.query('INSERT INTO "AutoPickOrder" ("id", "userId", "orderNo", "status", "rawPayload", "platform") VALUES ($1,$2,$1,$3,$4,$5)', [id, userId, status, raw, platform]);
  }
  const count = () => prisma.orderBotDelivery.count();
  const clear = () => prisma.orderBotDelivery.deleteMany();
  await insert('new');
  assert.equal(await count(), 1);
  let snapshot = await prisma.orderBotDelivery.findFirst();
  assert.equal(snapshot.kind, 'new_order');
  assert.equal(JSON.stringify(snapshot.payload).includes('13800000000'), false);
  assert.equal(JSON.stringify(snapshot.payload).includes('秘密地址'), false);
  await db.query('UPDATE "AutoPickOrder" SET "actualPaid" = 9000 WHERE "id" = $1', ['new']);
  await db.query('UPDATE "AutoPickOrder" SET "status" = $1 WHERE "id" = $2', ['confirm', 'new']);
  assert.equal(await count(), 1, 'identical status sync must not duplicate');
  await db.query('UPDATE "AutoPickOrder" SET "status" = $1 WHERE "id" = $2', ['cancel', 'new']);
  assert.equal(await count(), 2);
  await db.query('UPDATE "AutoPickOrder" SET "status" = $1 WHERE "id" = $2', ['已取消', 'new']);
  assert.equal(await count(), 2, 'status aliases must not duplicate');
  await db.query('DELETE FROM "AutoPickOrder" WHERE "id" = $1', ['new']);
  assert.equal(await count(), 3, 'hard delete must retain a delivery snapshot');
  await insert('historical', owner.id, 'completed');
  await insert('partial', owner.id, '部分退款');
  assert.equal(await count(), 4, 'partial refund must not be treated as cancellation');
  await insert('wrong-shop', owner.id, 'confirm', { shopName: '天河店' });
  await insert('wrong-platform', owner.id, 'confirm', payload, '京东');
  await insert('brush', owner.id, 'confirm', { ...payload, systemMeta: { ...payload.systemMeta, mainSystemSelfDelivery: { triggered: true } } });
  assert.equal(await count(), 4, 'shop, platform and brush filters must apply');
  await db.query('BEGIN');
  await insert('rolled-back');
  await db.query('ROLLBACK');
  assert.equal(await count(), 4, 'rolled back orders must not notify');
  await prisma.orderBotConnection.update({ where: { id: connection.id }, data: { enabled: false } });
  await insert('disabled');
  assert.equal(await count(), 4);
  await prisma.orderBotConnection.update({ where: { id: connection.id }, data: { enabled: true } });
  await db.query('BEGIN');
  await insert('with-items');
  await db.query('INSERT INTO "AutoPickOrderItem" ("id", "orderId", "productName", "quantity") VALUES ($1,$2,$3,$4)', ['item-one', 'with-items', '测试商品', 2]);
  await db.query('COMMIT');
  snapshot = await prisma.orderBotDelivery.findFirst({ where: { payload: { path: ['orderId'], equals: 'with-items' } } });
  assert.equal(snapshot.payload.productSummary, '测试商品 ×2', 'deferred trigger must see nested item creation');
  console.log('PASS: transactional capture, privacy, filtering, status aliases, rollback, pause');

  await clear();
  await insert('lease-one');
  await insert('lease-two');
  const [a, b] = await Promise.all([service.claimBotDelivery(connection.id), service.claimBotDelivery(connection.id)]);
  assert.ok(a && b && a.id !== b.id, 'concurrent claims must be distinct');
  assert.equal(await service.claimBotDelivery(second.id), null, 'other tenant cannot claim');
  assert.equal(await service.settleBotDelivery(second.id, { ...a, action: 'ack' }), 0, 'other tenant cannot ack');
  assert.equal(await service.settleBotDelivery(connection.id, { ...a, leaseToken: 'wrong', action: 'ack' }), 0);
  assert.equal(await service.settleBotDelivery(connection.id, { ...a, action: 'nack' }), 1);
  assert.equal(await service.claimBotDelivery(connection.id), null, 'backoff and active lease respected');
  await prisma.orderBotDelivery.update({ where: { id: a.id }, data: { availableAt: new Date(0) } });
  const retry = await service.claimBotDelivery(connection.id);
  assert.equal(retry.id, a.id);
  assert.equal(retry.attempts, 2);
  assert.equal(await service.settleBotDelivery(connection.id, { ...a, action: 'ack' }), 0, 'stale token cannot settle reclaimed lease');
  assert.equal(await service.settleBotDelivery(connection.id, { ...retry, action: 'ack' }), 1);
  await prisma.orderBotDelivery.update({ where: { id: b.id }, data: { leaseUntil: new Date(0) } });
  const recovered = await service.claimBotDelivery(connection.id);
  assert.equal(recovered.id, b.id, 'crashed worker lease must be recovered');
  assert.equal(await service.settleBotDelivery(connection.id, { ...recovered, action: 'ack' }), 1);
  assert.equal(await service.claimBotDelivery(connection.id), null);
  console.log('PASS: concurrent leases, tenant isolation, retry backoff, stale leases, crash recovery');

  const overrides = { '@/lib/prisma': { default: prisma, __esModule: true }, '@/lib/orderBot': service };
  const api = loadTs('src/app/api/integrations/order-bot/route.ts', overrides);
  const request = (body, key = token) => new NextRequest('http://localhost/api/integrations/order-bot', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.equal((await api.POST(request({ action: 'status' }, 'invalid'))).status, 401);
  assert.equal((await api.POST(request({ action: 'bind', sessionId: 'malformed' }))).status, 400);
  assert.equal((await api.POST(request({ action: 'bind', sessionId: 'test:GroupMessage:new', shops: ['南山店'], events: ['unknown'] }))).status, 400);
  const bound = await api.POST(request({ action: 'bind', sessionId: 'test:GroupMessage:new', shops: ['南山店'] }));
  assert.equal(bound.status, 200);
  const testResponse = await api.POST(request({ action: 'test', sessionId: 'test:GroupMessage:new' }));
  assert.equal(testResponse.status, 200);
  const before = await count();
  assert.equal((await api.POST(request({ action: 'unbind', sessionId: 'test:GroupMessage:new' }))).status, 200);
  assert.equal(await count(), before - 1, 'unbind must clear that target backlog');
  await prisma.user.update({ where: { id: owner.id }, data: { status: 'DISABLED' } });
  assert.equal((await api.POST(request({ action: 'status' }))).status, 401);
  await prisma.user.update({ where: { id: owner.id }, data: { status: 'ACTIVE' } });
  const settings = loadTs('src/app/api/orders/bot/route.ts', { ...overrides, '@/lib/auth': { getAuthorizedUser: async () => owner } });
  const read = await (await settings.GET()).json();
  assert.equal(read.configured, true);
  assert.equal('tokenHash' in read || 'token' in read, false);
  const rotated = await settings.POST(new NextRequest('http://localhost/api/orders/bot', {
    method: 'POST', body: JSON.stringify({ action: 'rotate' }),
  }));
  assert.equal(rotated.status, 200);
  const newToken = (await rotated.json()).token;
  assert.equal((await api.POST(request({ action: 'status' }))).status, 401);
  assert.equal((await api.POST(request({ action: 'status' }, newToken))).status, 200);
  const denied = loadTs('src/app/api/orders/bot/route.ts', { ...overrides, '@/lib/auth': { getAuthorizedUser: async () => null } });
  assert.equal((await denied.GET()).status, 403);
  assert.equal(await prisma.orderBotTarget.count({ where: { id: target.id } }), 1, 'rotation preserves bindings');
  console.log('PASS: API auth, validation, bind/test/unbind, disabled accounts, secret rotation, permission denial');
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  await prisma.$disconnect();
  try {
    // The generated identifier can only name this test's schema.
    assert.match(schema, /^order_bot_test_[a-f0-9]{32}$/);
    if (created && connected) await db.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  } finally { if (connected) await db.end(); }
});
