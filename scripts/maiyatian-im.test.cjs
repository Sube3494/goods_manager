// Run: node --test scripts/maiyatian-im.test.cjs
// All accounts, tokens, conversations, HTTP responses and sockets here are synthetic.
const assert = require("node:assert/strict");
const { test, beforeEach, afterEach } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const { setTimeout: delay } = require("node:timers/promises");

const root = path.resolve(__dirname, "..");
const modules = new Map();
let user;
let configs;
let fetchHandler;
let orderQueries;
const originalFetch = global.fetch;
const originalSocket = global.WebSocket;
const originalSecret = process.env.JWT_SECRET;
process.env.JWT_SECRET = "synthetic-customer-service-test-secret-32-bytes";

const stubs = {
  "@/lib/auth": {
    getAuthorizedUser: async permission => user && (!permission || permissions.hasPermission(user, permission)) ? user : null,
  },
  "@/lib/autoPickOrders": {
    fetchMaiyatianHtml: async (_path, cookie) => `var isSaasUpload = ${cookie.includes("legacy-upload") ? 0 : 1};\nvar imConfig = {"channel":{"shangou":{"tag":"shangou","name":"测试平台","channel":[{"id":"1","name":"测试店铺","tag":"shangou"}]}}};`,
    getAutoPickIntegrationConfigByUserId: async id => configs[id] || { maiyatianCookie: "", maiyatianCookies: [] },
    getMaiyatianCookiesForUser: async id => {
      const config = configs[id];
      return config?.maiyatianCookie ? [{ id: "account-default", name: "旧账号", cookie: config.maiyatianCookie, enabled: true }] : [];
    },
  },
  "@/lib/prisma": { autoPickOrder: { findFirst: async query => { orderQueries.push(query); return null; } } },
};

function load(relative) {
  const filename = path.resolve(root, relative);
  if (modules.has(filename)) return modules.get(filename).exports;
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const normalRequire = mod.require.bind(mod);
  mod.require = name => {
    if (stubs[name]) return stubs[name];
    if (name.startsWith("@/") || name.startsWith(".")) {
      const target = name.startsWith("@/") ? path.join(root, "src", name.slice(2)) : path.resolve(path.dirname(filename), name);
      const alias = `@/${path.relative(path.join(root, "src"), target).replaceAll(path.sep, "/")}`;
      if (stubs[alias]) return stubs[alias];
      if (fs.existsSync(`${target}.ts`)) return load(`${target}.ts`);
    }
    return normalRequire(name);
  };
  modules.set(filename, mod);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }, fileName: filename,
  }).outputText, filename);
  return mod.exports;
}

const protocol = load("src/lib/maiyatianImProtocol.ts");
const emoji = load("src/lib/maiyatianImEmoji.ts");
const im = load("src/lib/maiyatianIm.ts");
const connectionModule = load("src/lib/maiyatianImConnection.ts");
const permissions = load("src/lib/permissions.ts");
const messagesRoute = load("src/app/api/customer-service/messages/route.ts");
const accountsRoute = load("src/app/api/customer-service/accounts/route.ts");
const conversationsRoute = load("src/app/api/customer-service/conversations/route.ts");
const readRoute = load("src/app/api/customer-service/read/route.ts");
const eventsRoute = load("src/app/api/customer-service/events/route.ts");
const settingsRoute = load("src/app/api/customer-service/settings/route.ts");
const quickRepliesRoute = load("src/app/api/customer-service/quick-replies/route.ts");
const imagesRoute = load("src/app/api/customer-service/images/route.ts");
const orderRoute = load("src/app/api/customer-service/related-order/route.ts");
const uploadModule = load("src/lib/maiyatianImUpload.ts");
const mediaModule = load("src/lib/maiyatianImMedia.ts");
const mediaRoute = load("src/app/api/customer-service/media/route.ts");
const legacyModule = load("src/lib/maiyatianImLegacy.ts");
const reportModule = load("src/lib/maiyatianImReports.ts");
const reportRoute = load("src/app/api/customer-service/reports/route.ts");
const voiceModule = load("src/lib/maiyatianImVoice.ts");
const receipts = load("src/lib/maiyatianImReadReceipts.ts");
const { NextRequest } = require("next/server");
const identity = { channelId: "channel-a", shopId: "0", sourceId: "90071992547409930", openReceiveId: "receive-a", sessionId: "session-a", orderSourceId: "0" };
const connections = [];
const settings = { setting: { account_nickname: "测试客服" }, im_setting: { status: 1, is_open: 1, is_default: false } };
const upstreamMessage = { id: "m1", channel_id: identity.channelId, shop_id: 0, user_source_id: identity.sourceId, msg_content: "测试文字", msg_type: 1, msg_source: 2, cts: 100, send_time: "2026-12-27 10:00:00" };

class FakeSocket {
  static instances = [];
  static acknowledge = true;
  static loginCode = 200;
  readyState = 0;
  sent = [];
  constructor() {
    FakeSocket.instances.push(this);
    queueMicrotask(() => { if (this.readyState !== 3) { this.readyState = 1; this.onopen?.({}); } });
  }
  send(text) {
    const frame = JSON.parse(text);
    this.sent.push(frame);
    if (frame.cmd === "login") queueMicrotask(() => this.receive({ cmd: "login", seq: frame.seq, code: FakeSocket.loginCode }));
    if (frame.cmd === "send_msg" && FakeSocket.acknowledge) queueMicrotask(() => this.receive({ cmd: "send_msg", seq: frame.seq, code: 200 }));
  }
  receive(frame) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  close() { this.readyState = 3; queueMicrotask(() => this.onclose?.({})); }
}

function newConnection(timeout = 100) {
  const c = new connectionModule.ImConnection("fingerprint", "synthetic-token", "测试客服", () => new FakeSocket(), undefined, timeout);
  connections.push(c);
  return c;
}

function request(pathname, body, query = {}) {
  return new NextRequest(`http://localhost/api/customer-service/${pathname}?${new URLSearchParams(query)}`, body ? {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  } : undefined);
}

beforeEach(() => {
  user = { id: "owner-a", email: "test@example.invalid", role: "USER", permissions: { "customer-service:read": true, "customer-service:send": true } };
  configs = {
    "owner-a": { maiyatianCookies: [{ id: "a", name: "测试账号", enabled: true, cookie: "PHPSESSID=synthetic-session; token=synthetic-token" }] },
    "owner-b": { maiyatianCookies: [{ id: "b", name: "其他账号", enabled: true, cookie: "token=other-synthetic-token" }] },
  };
  fetchHandler = async () => ({ status: 1, data: settings });
  orderQueries = [];
  global.fetch = async (url, options) => {
    const result = await fetchHandler(new URL(url), options);
    return result instanceof Response ? result : new Response(JSON.stringify(result), { status: 200, headers: { "content-type": "application/json" } });
  };
  global.WebSocket = FakeSocket;
  FakeSocket.instances = []; FakeSocket.acknowledge = true; FakeSocket.loginCode = 200;
});

afterEach(async () => {
  for (const c of connections.splice(0)) c.dispose();
  for (const entry of global.maiyatianImConnections?.values() || []) (await entry.connection).dispose();
  global.maiyatianImConnections?.clear();
  global.fetch = originalFetch; global.WebSocket = originalSocket;
});

test("Cookie token extraction handles encoding, missing and malformed values", () => {
  assert.equal(protocol.extractImToken("PHPSESSID=x; token=a%2Bb; other=x"), "a+b");
  assert.throws(() => protocol.extractImToken("not_token=x"), /缺少客服 token/);
  assert.throws(() => protocol.extractImToken("token=%ZZ"), /格式不正确/);
});

test("read receipt parsing does not treat arbitrary truthy data as customer acknowledgement", () => {
  for (const value of [false, 0, "0", null, {}, [], "unknown", { status: 200 }, { read_time: "0000-00-00 00:00:00" }]) assert.equal(receipts.hasImReadReceipt(value), false);
  for (const value of [true, 1, "2026-12-28 10:00:00", { read_status: 1 }]) assert.equal(receipts.hasImReadReceipt(value), true);
});

test("supported-channel receipt queries confirm only the exact selected merchant message", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const selected = { ...identity, userId: "im-user" };
  const row = { ...upstreamMessage, id: "receipt-newest", user_id: "im-user", channel_tag: "meituan", msg_source: 1, read_status: 0 };
  fetchHandler = async (url, init) => {
    assert.equal(url.pathname, "/im/getUserReadTime/");
    assert.equal(new URLSearchParams(init.body).get("merchant_msg_id"), "receipt-newest");
    assert.equal(new URLSearchParams(init.body).get("user_id"), "im-user");
    return { status: 1, data: true };
  };
  const result = await receipts.refreshImReadReceipts("owner-a", account, selected, { data: [row, { ...row, id: "receipt-older" }] });
  assert.equal(result.data[0].read_status, 1); assert.equal(result.data[1].read_status, 0);
});

test("unsupported channels and mismatched conversations do not query receipts; confirmed reads do not regress", async () => {
  const account = await im.getImAccount("owner-a", "a");
  let calls = 0; fetchHandler = async () => { calls++; return { status: 1, data: true }; };
  const row = { ...upstreamMessage, user_id: "im-user", channel_tag: "shangou", msg_source: 1, read_status: 0 };
  const page = { data: [row] };
  assert.equal(await receipts.refreshImReadReceipts("owner-a", account, { ...identity, userId: "im-user" }, page), page);
  await receipts.refreshImReadReceipts("owner-a", account, { ...identity, userId: "other-user" }, { data: [{ ...row, channel_tag: "meituan" }] });
  assert.equal(calls, 0);
  const message = protocol.normalizeImMessage(row);
  assert.equal(protocol.mergeImMessages([{ ...message, read: true }], [{ ...message, read: false }])[0].read, true);
});

test("product cards preserve thumbnail, description and numeric-string prices", () => {
  const item = { goods_name: "礼盒商品", thumb: "https://img.meituan.net/test.png", desc: "含礼盒礼袋", price: "239.00" };
  assert.deepEqual(protocol.imProductCards(JSON.stringify({ payload: [item] })), [{ name: "礼盒商品", image: item.thumb, description: item.desc, price: 239 }]);
  assert.equal(protocol.imProductCards(JSON.stringify({ payload: item }))[0].image, item.thumb);
  assert.equal(protocol.imProductCards(JSON.stringify({ payload: [{ goods_name: "测试", price: null }] }))[0].price, undefined);
});

test("customer-service lists and live messages exclude standalone system notifications", async () => {
  assert.equal((await conversationsRoute.GET(request("conversations", null, { accountId: "a", type: "system" }))).status, 400);
  fetchHandler = async (_url, options) => {
    assert.equal(new URLSearchParams(options.body).get("channel_tag"), "im");
    return { status: 1, data: { data: [
      { channel_id: 0, channel_tag: "system", source_id: "99", real_name: "配送通知", msg: upstreamMessage },
      { channel_id: "channel-a", channel_tag: "shangou", source_id: identity.sourceId, real_name: "顾客", msg: upstreamMessage },
    ], page: 1, total: 2, totalPage: 1, isLast: true } };
  };
  const account = await im.getImAccount("owner-a", "a");
  const page = await im.getImConversations("owner-a", account, { channel_tag: "system" });
  assert.equal(page.items.length, 1); assert.equal(page.items[0].name, "顾客");
  assert.equal(protocol.decodeImPush({ type: "msg", data: { ...upstreamMessage, channel_tag: "system" } }), null);
  assert.equal(protocol.decodeImPush({ type: "msg", data: { ...upstreamMessage, channel_id: 0 } }), null);
  assert.equal(protocol.decodeImPush({ type: "msg", data: { ...upstreamMessage, msg_type: 99 } }).type, "message");
});

test("platform emoji matches official image indices and preserves Unicode, unknown codes and text", () => {
  const parts = emoji.splitImEmoji("谢谢[玫瑰][微笑] 😊 [未知表情]\n<script>text</script>");
  assert.equal(parts.filter(part => part.type === "emoji").length, 2);
  assert.ok(parts[1].url.endsWith("smiley_58.png"));
  assert.ok(parts[2].url.endsWith("smiley_0.png"));
  assert.equal(parts.map(part => part.text).join(""), "谢谢[玫瑰][微笑] 😊 [未知表情]\n<script>text</script>");
  assert.equal(emoji.imEmojiOptions.length, 94);
  assert.deepEqual(emoji.splitImEmoji(""), []);
});

test("enabled account selection never falls back to an explicitly disabled legacy account", async () => {
  configs["owner-a"] = { maiyatianCookie: "token=old", maiyatianCookies: [{ id: "a", cookie: "token=old", enabled: false }] };
  assert.deepEqual(await im.listImAccounts("owner-a"), []);
  await assert.rejects(im.getImAccount("owner-a", "a"), /不存在或已停用/);
});

test("account responses expose readiness, without cookie or IM credentials", async () => {
  const response = await accountsRoute.GET();
  assert.deepEqual(await response.json(), { accounts: [{ id: "a", name: "测试账号", ready: true }] });
  await assert.rejects(im.getImAccount("owner-a", "b"), /不存在或已停用/);
});

test("conversation references cannot be reused across owners, accounts or rotated credentials", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const reference = await im.signImReference("owner-a", account, identity);
  assert.deepEqual(await im.verifyImReference("owner-a", account, reference), identity);
  await assert.rejects(im.verifyImReference("owner-b", account, reference), /会话已失效/);
  await assert.rejects(im.verifyImReference("owner-a", { ...account, id: "b" }, reference), /会话已失效/);
  await assert.rejects(im.verifyImReference("owner-a", { ...account, fingerprint: "changed" }, reference), /会话已失效/);
  await assert.rejects(im.verifyImReference("owner-a", account, `${reference}x`), /会话已失效/);
});

test("listing conversations does not mark them read and preserves independent channel identity", async () => {
  const calls = [];
  fetchHandler = async (url, options) => {
    calls.push(url.pathname);
    assert.equal(options.method, "POST");
    return { status: 1, data: { data: [{ channel_id: "channel-a", shop_id: 0, source_id: identity.sourceId, real_name: "测试顾客", channel_name: "测试店铺", read_status: 0, is_reply: 0, msg: upstreamMessage }], page: 1, total: 21, totalPage: 2, isLast: false } };
  };
  const response = await conversationsRoute.GET(request("conversations", null, { accountId: "a" }));
  const result = await response.json();
  assert.equal(result.hasMore, true); assert.equal(result.items[0].unread, true);
  assert.equal(result.items[0].id, protocol.conversationId(identity));
  assert.deepEqual(calls, ["/im/getUserList/"]);
});

test("history identity comes from the signed reference and messages display oldest first", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const reference = await im.signImReference("owner-a", account, identity);
  fetchHandler = async (url, options) => {
    const params = new URLSearchParams(options.body);
    assert.equal(params.get("user_source_id"), identity.sourceId);
    assert.equal(params.get("open_receive_id"), "receive-a");
    assert.equal(params.get("page"), "2");
    return { status: 1, data: { data: [{ ...upstreamMessage, id: "m2", cts: 200 }, upstreamMessage], page: 2, total: 2, totalPage: 2, isLast: true } };
  };
  const response = await messagesRoute.GET(request("messages", null, { accountId: "a", conversation: reference, page: "2", user_source_id: "attacker-supplied" }));
  const result = await response.json();
  assert.deepEqual(result.items.map(m => m.id), ["m1", "m2"]);
  assert.equal(result.hasMore, false);
});

test("untrusted reference is rejected before upstream message access", async () => {
  let calls = 0; fetchHandler = async () => { calls++; return {}; };
  const response = await messagesRoute.GET(request("messages", null, { accountId: "a", conversation: "invalid" }));
  assert.equal(response.status, 403); assert.equal(calls, 0);
});

test("view-only grants cannot send; send-only grants cannot obtain conversation access", async () => {
  user.permissions = { "customer-service:read": true };
  let response = await messagesRoute.POST(request("messages", { accountId: "a", conversation: "invalid", content: "test", requestId: "synthetic-request-id" }));
  assert.equal(response.status, 403);
  user.permissions = { "customer-service:send": true };
  response = await messagesRoute.POST(request("messages", { accountId: "a", conversation: "invalid", content: "test", requestId: "synthetic-request-id" }));
  assert.equal(response.status, 403); assert.equal(FakeSocket.instances.length, 0);
});

test("explicit read action uses the selected signed conversation only", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const reference = await im.signImReference("owner-a", account, identity);
  fetchHandler = async (url, options) => {
    assert.equal(url.pathname, "/im/readMsg/");
    assert.equal(new URLSearchParams(options.body).get("shop_id"), "0");
    return { status: 1, data: true };
  };
  assert.equal((await readRoute.POST(request("read", { accountId: "a", conversation: reference }))).status, 200);
});

test("HTTP business errors are rejected without echoing provider strings containing tokens", async () => {
  fetchHandler = async () => ({ status: 0, msg: "synthetic-token upstream error" });
  const account = await im.getImAccount("owner-a", "a");
  await assert.rejects(im.imRequest(account, "im/getUserList/"), error => !error.message.includes("synthetic-token"));
  fetchHandler = async () => ({ status: 0, msg: "token expired" });
  await assert.rejects(im.imRequest(account, "im/getUserList/"), error => error.status === 401);
});

test("settings choose the matching connection protocol without rejecting legacy accounts", async () => {
  fetchHandler = async () => ({ status: 1, data: { ...settings, im_setting: { is_default: true } } });
  assert.equal((await im.getImSettings(await im.getImAccount("owner-a", "a"))).protocol, "legacy");
});

test("socket login precedes send; acknowledgement settles a single idempotent request", async () => {
  const connection = newConnection();
  const first = connection.send(identity, "测试回复", "synthetic-request-1");
  assert.equal(connection.send(identity, "测试回复", "synthetic-request-1"), first);
  await first;
  const frames = FakeSocket.instances[0].sent;
  assert.deepEqual(frames.map(f => f.cmd), ["login", "send_msg"]);
  assert.equal(frames[1].data.msg_source, 1);
  assert.equal(frames[1].data.user_source_id, identity.sourceId);
  assert.equal(frames[1].data.session_id, "session-a");
  await assert.rejects(connection.send(identity, "不同回复", "synthetic-request-1"), /标识重复/);
});

test("socket pushes decode nested IM envelopes and unknown event types stay harmless", async () => {
  const connection = newConnection();
  const received = [];
  const off = connection.subscribe(event => received.push(event));
  await delay(5);
  FakeSocket.instances[0].receive({ cmd: "msg", msg: JSON.stringify({ type: "msg", data: upstreamMessage }) });
  assert.equal(received.find(e => e.type === "message").message.content, "测试文字");
  assert.equal(protocol.decodeImPush("not-json"), null);
  off();
});

test("acknowledgement timeout is uncertain and does not automatically resend", async () => {
  FakeSocket.acknowledge = false;
  const connection = newConnection(20);
  const requestId = "synthetic-timeout-request";
  await assert.rejects(connection.send(identity, "测试回复", requestId), error => error.status === 504 && /待确认/.test(error.message));
  await assert.rejects(connection.send(identity, "测试回复", requestId), /待确认/);
  assert.equal(FakeSocket.instances[0].sent.filter(f => f.cmd === "send_msg").length, 1);
});

test("negative acknowledgements reject and login failures cannot send", async () => {
  FakeSocket.acknowledge = false;
  const connection = newConnection();
  const sending = connection.send(identity, "测试回复", "synthetic-negative-request");
  await delay(5);
  FakeSocket.instances[0].receive({ cmd: "send_msg", seq: "synthetic-negative-request", code: 400 });
  await assert.rejects(sending, /拒绝发送/);
  FakeSocket.loginCode = 401;
  await assert.rejects(newConnection().send(identity, "测试回复", "synthetic-login-request"), /登录失败/);
  assert.equal(FakeSocket.instances[1].sent.some(f => f.cmd === "send_msg"), false);
});

test("disconnect marks an in-flight send uncertain and reconnection requests history reconciliation", async () => {
  FakeSocket.acknowledge = false;
  const connection = newConnection(10000);
  const events = [];
  connection.subscribe(event => events.push(event));
  const sending = connection.send(identity, "测试回复", "synthetic-disconnect-request");
  await delay(5);
  const rejected = assert.rejects(sending, /待确认/);
  FakeSocket.instances[0].close();
  await rejected;
  await delay(2100);
  assert.equal(FakeSocket.instances.length, 2);
  assert.ok(events.filter(e => e.type === "refresh").length >= 2);
  assert.equal(FakeSocket.instances[1].sent.some(f => f.cmd === "send_msg"), false);
});

test("message merge de-duplicates HTTP/push overlap and handles unknown cards safely", () => {
  const message = protocol.normalizeImMessage(upstreamMessage);
  assert.equal(protocol.mergeImMessages([message], [{ ...message, read: true }]).length, 1);
  assert.equal(protocol.mergeImMessages([message], [{ ...message, read: true }])[0].read, true);
  assert.deepEqual(protocol.imProductCards("null"), []);
  assert.deepEqual(protocol.imProductCards('{"payload":[null,{"goods_name":"测试商品","price":19}]}'), [{ name: "商品信息", price: undefined }, { name: "测试商品", price: 19 }]);
  assert.equal(protocol.imPreview({ ...message, type: 999 }), "[其他消息]");
});

test("SSE emits safe events and disconnecting its reader releases the subscription", async () => {
  const response = await eventsRoute.GET(request("events", null, { accountId: "a" }));
  assert.equal(response.headers.get("content-type"), "text/event-stream; charset=utf-8");
  const reader = response.body.getReader();
  const first = new TextDecoder().decode((await reader.read()).value);
  assert.ok(first.includes('"type":"status"'));
  assert.equal(first.includes("synthetic-token"), false);
  await reader.cancel();
});

test("text constraints and malformed pagination fail before upstream send", async () => {
  assert.throws(() => protocol.textMessagePayload(identity, " ", "客服"), /1 至 2000/);
  assert.throws(() => protocol.textMessagePayload(identity, "a".repeat(2001), "客服"), /1 至 2000/);
  assert.throws(() => protocol.textMessagePayload({ ...identity, channelId: "0" }, "测试", "客服"), /不支持回复/);
  assert.equal((await conversationsRoute.GET(request("conversations", null, { accountId: "a", page: "-1" }))).status, 400);
});

test("web configuration selects the detailed channel declaration and upload flag without executing HTML", () => {
  const parsed = im.parseImWebConfig('var imConfig = {"status":1};\nvar isSaasUpload = "1";\nvar imConfig = {"channel":{"x":{"tag":"x","name":"测试平台","channel":[{"id":123,"name":"测试店铺"}]}}};');
  assert.deepEqual(parsed.channels, [{ id: "123", name: "测试店铺", platform: "x", platformName: "测试平台" }]);
  assert.equal(parsed.directUpload, true);
  assert.deepEqual(im.parseImWebConfig('<script>throw Error("never execute")</script>').channels, []);
});

test("settings read returns safe channel and quick-reply metadata", async () => {
  fetchHandler = async () => ({ status: 1, data: { ...settings, custom_reply_seq: [{ id: 5, content: "测试快捷回复" }] } });
  const response = await settingsRoute.GET(request("settings", null, { accountId: "a" }));
  const data = await response.json();
  assert.equal(response.status, 200); assert.equal(data.channels.length, 1);
  assert.deepEqual(data.quickReplies, [{ id: "5", content: "测试快捷回复", editable: true }]);
  assert.equal(JSON.stringify(data).includes("synthetic-token"), false);
});

test("settings changes require management and allow only validated fields", async () => {
  let response = await settingsRoute.PATCH(request("settings", { accountId: "a", field: "auto_reply", content: "0" }));
  assert.equal(response.status, 403);
  user.permissions["customer-service:manage"] = true;
  response = await settingsRoute.PATCH(request("settings", { accountId: "a", field: "arbitrary", content: "0" }));
  assert.equal(response.status, 400);
  response = await settingsRoute.PATCH(request("settings", { accountId: "a", field: "auto_reply", content: "unvalidated" }));
  assert.equal(response.status, 400);
  fetchHandler = async (url, init) => { assert.equal(url.pathname, "/im/saveSetting/"); assert.equal(new URLSearchParams(init.body).get("content"), "0"); return { status: 1, data: true }; };
  response = await settingsRoute.PATCH(request("settings", { accountId: "a", field: "auto_reply", content: "0" }));
  assert.equal(response.status, 200);
});

test("custom reply deletion and sorting are constrained to the current account's entries", async () => {
  user.permissions["customer-service:manage"] = true;
  const calls = [];
  fetchHandler = async (url, init) => {
    calls.push(url.pathname);
    if (url.pathname === "/im/getSetting/") return { status: 1, data: { ...settings, custom_reply_seq: [{ id: 1, content: "一" }, { id: 2, content: "二" }] } };
    if (url.pathname === "/im/SaveCustomReplySeq/") assert.deepEqual(new URLSearchParams(init.body).getAll("seq_ids[]"), ["2", "1"]);
    return { status: 1, data: true };
  };
  assert.equal((await quickRepliesRoute.DELETE(request("quick-replies", { accountId: "a", id: "other-account-id" }))).status, 404);
  assert.equal(calls.includes("/im/delCustomReply/"), false);
  assert.equal((await quickRepliesRoute.PATCH(request("quick-replies", { accountId: "a", ids: ["1", "1"] }))).status, 409);
  assert.equal((await quickRepliesRoute.PATCH(request("quick-replies", { accountId: "a", ids: ["2", "1"] }))).status, 200);
});

test("upload uses the IM-specific direct route and returns a conversation-bound image receipt", async () => {
  const account = { ...await im.getImAccount("owner-a", "a"), fingerprint: "synthetic-direct-upload" };
  const png = new File([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==", "base64")], "test.png", { type: "image/png" });
  fetchHandler = async (url, init) => {
    assert.equal(url.origin, "https://saas-upload.maiyatian.com");
    assert.equal(url.searchParams.get("type"), "1");
    assert.equal(init.body.get("module"), "im");
    assert.ok(init.body.get("guid"));
    assert.equal(init.body.has("type"), false, "MIME form field must not override type=1 query");
    return { code: 200, data: JSON.stringify({ url: "https://cloud.maiyatian.com/synthetic.png" }) };
  };
  const uploaded = await uploadModule.uploadImImage("owner-a", account, identity, png);
  assert.equal(await im.verifyImImage("owner-a", account, identity, uploaded.reference), uploaded.url);
  await assert.rejects(im.verifyImImage("owner-a", account, { ...identity, sourceId: "other-customer" }, uploaded.reference), /图片授权已失效/);
  await assert.rejects(im.verifyImImage("owner-b", account, identity, uploaded.reference), /图片授权已失效/);
});

test("invalid images are rejected before upload and arbitrary image URLs cannot be sent", async () => {
  let calls = 0; fetchHandler = async () => { calls++; return {}; };
  const account = await im.getImAccount("owner-a", "a");
  await assert.rejects(uploadModule.uploadImImage("owner-a", account, identity, new File(["<svg>untrusted</svg>"], "fake.png", { type: "image/png" })), /支持 JPG/);
  assert.equal(calls, 0);
  assert.throws(() => protocol.imageMessagePayload(identity, "http://127.0.0.1/private", "客服"), /图片地址无效/);
  const reference = await im.signImReference("owner-a", account, identity);
  assert.equal((await messagesRoute.POST(request("messages", { accountId: "a", conversation: reference, imageReference: "arbitrary", requestId: "synthetic-image-request" }))).status, 403);
});

test("non-direct upload accounts use the legacy IM endpoint and legacy response envelope", async () => {
  const account = { ...await im.getImAccount("owner-a", "a"), cookie: "token=legacy-upload", token: "legacy-upload", fingerprint: "synthetic-legacy-upload" };
  const png = new File([Buffer.from("89504e470d0a1a0a", "hex")], "test.png", { type: "image/png" });
  fetchHandler = async (url, init) => {
    assert.equal(url.origin, "https://api-im.maiyatian.com");
    assert.equal(url.pathname, "/upload/image");
    assert.equal(init.body.get("type"), "image/png");
    assert.equal(init.body.get("token"), "legacy-upload");
    return { errno: 1, data: { url: "https://cloud.maiyatian.com/synthetic-legacy.png" } };
  };
  assert.equal((await uploadModule.uploadImImage("owner-a", account, identity, png)).url, "https://cloud.maiyatian.com/synthetic-legacy.png");
});

test("view-only access cannot upload even a valid multipart file", async () => {
  user.permissions = { "customer-service:read": true };
  const form = new FormData(); form.set("file", new File(["synthetic"], "test.png", { type: "image/png" }));
  const req = new NextRequest("http://localhost/api/customer-service/images?accountId=a&conversation=invalid", { method: "POST", body: form });
  assert.equal((await imagesRoute.POST(req)).status, 403);
});

test("image message sends use a verified receipt and the existing acknowledgement path", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const reference = await im.signImReference("owner-a", account, identity);
  const imageReference = await im.signImImage("owner-a", account, identity, "https://cloud.maiyatian.com/synthetic.png");
  const response = await messagesRoute.POST(request("messages", { accountId: "a", conversation: reference, imageReference, requestId: "synthetic-image-message" }));
  assert.equal(response.status, 200);
  const sent = FakeSocket.instances[0].sent.find(frame => frame.cmd === "send_msg");
  assert.equal(sent.data.msg_type, 2); assert.equal(sent.data.msg_content, "https://cloud.maiyatian.com/synthetic.png");
});

test("related orders require order access and are always restricted to the authenticated owner", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const reference = await im.signImReference("owner-a", account, { ...identity, orderId: "linked-order" });
  const req = () => request("related-order", null, { accountId: "a", conversation: reference });
  assert.equal((await orderRoute.GET(req())).status, 403); assert.equal(orderQueries.length, 0);
  user.permissions["order:manage"] = true;
  assert.equal((await orderRoute.GET(req())).status, 200);
  assert.deepEqual(orderQueries[0].where, { userId: "owner-a", sourceId: "linked-order" });
});

test("pinning uses a signed conversation's IM user id instead of client-supplied ids", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const reference = await im.signImReference("owner-a", account, { ...identity, userId: "im-user-a" });
  fetchHandler = async (url, init) => { assert.equal(url.pathname, "/im/SetTop/"); assert.equal(new URLSearchParams(init.body).get("user_id"), "im-user-a"); return { status: 1, data: true }; };
  const response = await conversationsRoute.PATCH(request("conversations", { accountId: "a", conversation: reference, userId: "another-user", pinned: true }));
  assert.equal(response.status, 200);
});

process.on("exit", () => { if (originalSecret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = originalSecret; });

class FakeIo {
  connected = false;
  handlers = new Map();
  sent = [];
  on(name, callback) { this.handlers.set(name, callback); return this; }
  emit(name, value) { this.sent.push({ name, value }); return this; }
  fire(name, value) { this.handlers.get(name)?.(value); }
  connect() { this.connected = true; this.fire("connect"); return this; }
  disconnect() { this.connected = false; this.fire("disconnect"); return this; }
  removeAllListeners() { this.handlers.clear(); return this; }
}

test("legacy sends wait for a matching merchant echo instead of treating emit as success", async () => {
  const io = new FakeIo();
  const connection = new connectionModule.ImConnection("legacy-fingerprint", "legacy-token", "测试客服", () => legacyModule.createLegacyImSocket("legacy-token", (url, options) => {
    assert.equal(url, "https://io-im.maiyatian.com/"); assert.equal(options.forceNew, true); assert.equal(options.reconnection, false); return io;
  }), undefined, 200);
  connections.push(connection);
  let settled = false;
  const sent = connection.send(identity, "兼容回复", "legacy-request-123").then(() => { settled = true; });
  await delay(5);
  assert.equal(settled, false);
  assert.deepEqual(io.sent.map(item => item.name), ["login", "msg"]);
  io.fire("msg", JSON.stringify({ type: "msg", data: { ...upstreamMessage, msg_content: "兼容回复", msg_source: 2 } }));
  await delay(5); assert.equal(settled, false);
  io.fire("msg", JSON.stringify({ type: "msg", data: { ...upstreamMessage, id: "merchant-echo", msg_content: "兼容回复", msg_source: 1 } }));
  await sent; assert.equal(settled, true);
  let nextSettled = false;
  const next = connection.send(identity, "兼容回复", "legacy-request-456").then(() => { nextSettled = true; });
  await delay(5);
  io.fire("msg", { type: "msg", data: { ...upstreamMessage, id: "merchant-echo", msg_content: "兼容回复", msg_source: 1 } });
  await delay(5); assert.equal(nextSettled, false, "A duplicate echo cannot acknowledge a second request");
  io.fire("msg", { type: "msg", data: { ...upstreamMessage, id: "merchant-echo-2", msg_content: "兼容回复", msg_source: 1 } });
  await next;
});

test("legacy silence remains an uncertain timeout and does not repeat the message", async () => {
  const io = new FakeIo();
  const connection = new connectionModule.ImConnection("legacy-timeout", "legacy-token", "测试客服", () => legacyModule.createLegacyImSocket("legacy-token", () => io), undefined, 20);
  connections.push(connection);
  await assert.rejects(connection.send(identity, "测试", "legacy-timeout-123"), /待确认/);
  assert.equal(io.sent.filter(item => item.name === "msg").length, 1);
});

test("media references strip account tokens, are stable, and cannot cross accounts or owners", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const raw = { ...protocol.normalizeImMessage(upstreamMessage), type: 6, content: "https://api-im.maiyatian.com/im/voice/?id=123&token=synthetic-token" };
  const prepared = await mediaModule.prepareImMedia("owner-a", account, raw);
  assert.ok(prepared.mediaUrl.startsWith("/api/customer-service/media?"));
  assert.equal(prepared.content.includes("synthetic-token"), false);
  const reference = new URL(prepared.mediaUrl, "http://localhost").searchParams.get("reference");
  assert.equal(Buffer.from(reference.split(".")[1], "base64url").toString().includes("synthetic-token"), false);
  assert.equal((await mediaModule.prepareImMedia("owner-a", account, raw)).mediaUrl, prepared.mediaUrl);
  assert.equal((await mediaModule.verifyImMedia("owner-a", account, reference)).kind, "voice");
  await assert.rejects(mediaModule.verifyImMedia("owner-b", account, reference), /授权已失效/);
  await assert.rejects(mediaModule.verifyImMedia("owner-a", { ...account, fingerprint: "rotated" }, reference), /授权已失效/);
});

test("protected media injects credentials only on approved origins and validates binary content", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const png = Buffer.from("89504e470d0a1a0a", "hex");
  fetchHandler = async url => { assert.equal(url.searchParams.get("token"), "synthetic-token"); return new Response(png); };
  assert.equal((await mediaModule.fetchImMedia(account, new URL("https://api-im.maiyatian.com/im/image/?id=1"), "image")).mime, "image/png");
  fetchHandler = async (url, init) => { assert.equal(url.searchParams.has("token"), false); assert.equal(init.headers.has("Cookie"), false); return new Response(png); };
  await mediaModule.fetchImMedia(account, new URL("https://cloud.maiyatian.com/photo.png"), "image");
  fetchHandler = async () => new Response("<html>not an image</html>");
  await assert.rejects(mediaModule.fetchImMedia(account, new URL("https://cloud.maiyatian.com/photo.png"), "image"), error => error.status === 415);
});

test("media proxy blocks private destinations, mutation paths and unsafe redirects", async () => {
  assert.throws(() => protocol.imMediaSource("http://127.0.0.1/private"), /不受支持/);
  assert.throws(() => protocol.imMediaSource("https://api-im.maiyatian.com/im/clearMsg/"), /路径不受支持/);
  const account = await im.getImAccount("owner-a", "a");
  let calls = 0;
  fetchHandler = async () => { calls++; return new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } }); };
  await assert.rejects(mediaModule.fetchImMedia(account, new URL("https://cloud.maiyatian.com/photo.png"), "image"), /不受支持/);
  assert.equal(calls, 1);
});

test("media route rechecks read permission and never forwards upstream response headers", async () => {
  const account = await im.getImAccount("owner-a", "a");
  const media = await mediaModule.prepareImMedia("owner-a", account, { ...protocol.normalizeImMessage(upstreamMessage), type: 2, content: "https://cloud.maiyatian.com/test.png" });
  fetchHandler = async () => new Response(Buffer.from("89504e470d0a1a0a", "hex"), { headers: { "set-cookie": "sensitive", "content-type": "text/html" } });
  let response = await mediaRoute.GET(new NextRequest(new URL(media.mediaUrl, "http://localhost")));
  assert.equal(response.status, 200); assert.equal(response.headers.get("content-type"), "image/png"); assert.equal(response.headers.has("set-cookie"), false);
  user.permissions = {};
  response = await mediaRoute.GET(new NextRequest(new URL(media.mediaUrl, "http://localhost")));
  assert.equal(response.status, 403);
});

test("AMR inspection bounds frames before decode and WAV conversion preserves PCM samples", () => {
  const frames = new Uint8Array([...Buffer.from("#!AMR\n"), 0x7c, 0x7c]);
  assert.equal(voiceModule.amrNbDuration(frames), 0.04);
  assert.throws(() => voiceModule.amrNbDuration(new Uint8Array([...Buffer.from("#!AMR\n"), 0])), /不完整/);
  assert.throws(() => voiceModule.amrNbDuration(new Uint8Array([...Buffer.from("#!AMR\n"), ...new Uint8Array(9001).fill(0x7c)])), /超过 3 分钟/);
  const buffer = voiceModule.voicePcmToWav(new Float32Array([0, 1, -1]));
  assert.equal(Buffer.from(buffer).subarray(0, 4).toString(), "RIFF");
  assert.equal(new DataView(buffer).getInt16(46, true), 32767);
  assert.equal(new DataView(buffer).getInt16(48, true), -32768);
});

test("report access is separate from conversation access and dates are bounded", async () => {
  const req = () => request("reports", null, { accountId: "a", startDate: "2026-12-01", endDate: "2026-12-07" });
  assert.equal((await reportRoute.GET(req())).status, 403);
  assert.throws(() => reportModule.validateImReportDates("2026-02-30", "2026-03-01"), /有效日期/);
  assert.throws(() => reportModule.validateImReportDates("2026-01-01", "2026-12-01"), /不超过 93 天/);
  user.permissions["customer-service:reports"] = true;
  fetchHandler = async url => ({ status: 1, data: url.pathname === "/report/Merchant/" ? { result: { total_msg_num: 12 } } : [] });
  const result = await (await reportRoute.GET(req())).json();
  assert.equal(result.summary[0].value, 12); assert.equal(result.summary[1].value, null);
});

test("report sections retain available data on partial failure and CSV neutralizes formulas", async () => {
  const account = await im.getImAccount("owner-a", "a");
  fetchHandler = async url => {
    if (url.pathname.includes("MerchantAccount")) throw new Error("synthetic failure");
    if (url.pathname.includes("MerchantChart")) return { status: 1, data: [{ cdate: "2026-12-02", total_msg_num: 5 }, { cdate: "2026-01-01", total_msg_num: 1000 }] };
    return { status: 1, data: { result: { total_msg_num: 20 } } };
  };
  const result = await reportModule.getImReport(account, "2026-12-01", "2026-12-07", "0");
  assert.equal(result.daily.length, 1); assert.ok(result.warnings.includes("客服统计读取失败"));
  result.staff = [{ name: '=HYPERLINK("bad")', replies: 1, users: 1, responseSeconds: 1 }];
  assert.ok(reportModule.imReportCsv(result, "staff").includes("'=HYPERLINK"));
});

test("store filters reject channel ids outside the current account before upstream access", async () => {
  let calls = 0; fetchHandler = async () => { calls++; return { status: 1, data: {} }; };
  const response = await conversationsRoute.GET(request("conversations", null, { accountId: "a", channelId: "999" }));
  assert.equal(response.status, 404); assert.equal(calls, 0);
});

test("official legacy client completes an Engine.IO v3 / Socket.IO v2 loopback exchange", { timeout: 5000 }, async () => {
  const { once } = require("node:events");
  const fromClient = Module.createRequire(require.resolve("socket.io-client"));
  const fromEngine = Module.createRequire(fromClient.resolve("engine.io-client"));
  const Server = fromEngine("ws").Server;
  const server = new Server({ host: "127.0.0.1", port: 0 });
  await once(server, "listening");
  let wireMessages = 0;
  server.on("connection", (socket, incoming) => {
    const query = new URL(incoming.url, "http://localhost").searchParams;
    assert.equal(query.get("EIO"), "3");
    assert.equal(query.get("token"), "wire-synthetic-token");
    socket.send('0{"sid":"synthetic-session","upgrades":[],"pingInterval":25000,"pingTimeout":5000}');
    socket.send("40");
    socket.on("message", raw => {
      const packet = String(raw);
      if (packet === "2") { socket.send("3"); return; }
      if (!packet.startsWith("42")) return;
      const [event, value] = JSON.parse(packet.slice(2));
      if (event === "login") assert.equal(value, "wire-synthetic-token");
      if (event === "msg") {
        wireMessages++;
        const data = JSON.parse(value);
        socket.send("42" + JSON.stringify(["msg", JSON.stringify({ type: "msg", data: { ...data, id: "wire-merchant-message", shop_id: 0 } })]));
      }
    });
  });
  const actualIo = require("socket.io-client");
  const connection = new connectionModule.ImConnection("wire-fingerprint", "wire-synthetic-token", "测试客服", () => legacyModule.createLegacyImSocket("wire-synthetic-token", (_url, options) => actualIo(`http://127.0.0.1:${server.address().port}`, options)), undefined, 1000);
  connections.push(connection);
  try {
    const result = await connection.send(identity, "本地协议测试", "wire-request-1234");
    assert.equal(result.accepted, true); assert.equal(wireMessages, 1);
  } finally {
    connection.dispose();
    for (const client of server.clients) client.terminate();
    await new Promise(resolve => server.close(resolve));
  }
});
