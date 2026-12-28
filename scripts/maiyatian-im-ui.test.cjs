// Run: node scripts/maiyatian-im-ui.test.cjs
// Renders the real client component against an isolated synthetic HTTP/SSE server.
// No production account, database or customer is accessed by this test.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");
const { webpack } = require("next/dist/compiled/webpack/webpack");
const root = path.resolve(__dirname, "..");
const output = path.join(root, "tmp/im-verification/ui");
fs.mkdirSync(output, { recursive: true });

fs.writeFileSync(path.join(output, "loader.cjs"), `module.exports=function(source){return require(${JSON.stringify(require.resolve("typescript"))}).transpileModule(source,{compilerOptions:{target:7,module:99,jsx:4,esModuleInterop:true},fileName:this.resourcePath}).outputText}`);
fs.writeFileSync(path.join(output, "entry.tsx"), `import React from 'react';import {createRoot} from 'react-dom/client';import CustomerService from ${JSON.stringify(path.join(root, "src/app/customer-service/CustomerService").replaceAll("\\", "/"))};(window as any).makeSyntheticVoice=async()=>{const {default:Codec}=await import('benz-amr-recorder');const codec=new Codec();return Array.from(await codec.encodeAMRAsync(new Float32Array(8000),8000))};createRoot(document.getElementById('root')!).render(<React.StrictMode><CustomerService canSend={!location.search.includes('readonly')} canManage={!location.search.includes('readonly')} canViewReports={!location.search.includes('readonly')} canViewOrders={true}/></React.StrictMode>);`);
fs.writeFileSync(path.join(output, "link.js"), "const React=require('react');module.exports=function Link(props){return React.createElement('a',props,props.children)}");
// Framework image rendering is irrelevant to the shared selection indicator; the
// standalone harness has no Next runtime. Application image widgets stay real.
fs.writeFileSync(path.join(output, "image.js"), "const React=require('react');module.exports=function Image({fill,priority,unoptimized,...props}){return React.createElement('img',props)}");

const c1 = { id: '["1","0","1"]', reference: "reference-1", name: "测试顾客甲", shopName: "测试礼品店", channelId: "1", platform: "shangou", unread: true, unreplied: true, preview: "请问还有库存吗？", time: "2026-12-27 10:00:00" };
const c2 = { ...c1, id: '["2","0","2"]', reference: "reference-2", name: "测试顾客乙", shopName: "测试玩具店", channelId: "2" };
const cb = { ...c1, id: '["3","0","3"]', reference: "reference-b", name: "账号乙顾客", channelId: "3" };
const system = { ...c1, id: '["0","0","99"]', reference: "reference-system", name: "系统通知测试", shopName: "", canReply: false };
const fixtureSettings = { nickname: "测试客服", preferences: { auto_reply: "0", first_auto_reply: "1", scene_auto_reply: "0", auto_reply_tpl: "您好，有什么可以帮助您？", scene_auto_reply_tpl: "如有紧急情况请联系店铺" }, quickReplies: [{ id: "reply-1", content: "您好，欢迎咨询", editable: true }, { id: "reply-2", content: "好的，为您安排", editable: true }], channels: [{ id: "1", name: "测试礼品店", platformName: "测试平台" }, { id: "2", name: "测试玩具店", platformName: "测试平台" }] };
const mutations = [];
let uploads = 0;
let failUpload = false;
let historyGap = null;
let testAmr = null;
let voiceRequests = 0;
let testPng;
let failImageSendAt = -1;
let albumDenied = false;
const uploadedSizes = [];
const baseMessage = { id: "m1", conversationId: c1.id, content: "请问还有库存吗？", type: 1, mine: false, name: "测试顾客甲", time: "2026-12-27 10:00:00", timestamp: 100, read: true };
let history = [baseMessage, { ...baseMessage, id: "m2", content: JSON.stringify({payload:[{goods_name:"礼盒商品展示测试",thumb:"https://cloud.maiyatian.com/product.png",desc:"精美礼盒礼袋",price:"239.00"}]}), type: 4, timestamp: 101 }];
const clients = new Set();
const reads = [];
const sends = [];
let apiRequests = 0;
let accountMode = "ready";
const sendEvent = event => { for (const response of clients) response.write(`data: ${JSON.stringify(event)}\n\n`); };
const json = (res, data, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };

async function main() {
  testPng = await require("sharp")({ create: { width: 800, height: 600, channels: 3, background: "#2590dc" } }).png().toBuffer();
  await new Promise((resolve, reject) => {
    webpack({ mode: "development", devtool: false, context: root, entry: path.join(output, "entry.tsx"), output: { path: output, filename: "bundle.js" },
      resolve: { extensions: [".tsx", ".ts", ".js"], alias: { "@": path.join(root, "src"), "next/link$": path.join(output, "link.js"), "next/image$": path.join(output, "image.js") } },
      module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: path.join(output, "loader.cjs") }] },
    }, (error, stats) => { if (error) reject(error); else if (stats.hasErrors()) reject(new Error(stats.toString({ all: false, errors: true }))); else resolve(); });
  });
  const css = await require("postcss")([require("@tailwindcss/postcss")({ optimize: false })]).process(fs.readFileSync(path.join(root, "src/app/globals.css"), "utf8"), { from: path.join(root, "src/app/globals.css") });
  fs.writeFileSync(path.join(output, "style.css"), css.css);
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if ((/^\/[\w.-]+\.js$/.test(url.pathname) || url.pathname === "/style.css") && fs.existsSync(path.join(output, url.pathname.slice(1)))) { res.setHeader("content-type", url.pathname.endsWith(".js") ? "text/javascript" : "text/css"); res.end(fs.readFileSync(path.join(output, url.pathname.slice(1)))); return; }
    if (!url.pathname.startsWith("/api/customer-service/")) { res.setHeader("content-type", "text/html; charset=utf-8"); res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link href="/style.css" rel="stylesheet"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>'); return; }
    apiRequests++;
    const endpoint = url.pathname.split("/").pop();
    if (endpoint === "accounts") return json(res, { accounts: accountMode === "empty" ? [] : [{ id: "a", name: "测试账号甲", ready: accountMode !== "incomplete" }, { id: "b", name: "测试账号乙", ready: accountMode !== "incomplete" }] });
    if (endpoint === "gallery") {
      if (albumDenied) return json(res, { error: "使用实物相册发图需要相册下载权限，本地上传仍可使用" }, 403);
      if (url.searchParams.has("imageId")) { res.writeHead(200, { "content-type": "image/png" }); res.end(testPng); return; }
      const keyword = url.searchParams.get("query") || "";
      return json(res, { products: keyword && !"实拍礼盒SKU-001".includes(keyword) ? [] : [{ id: "album-product", name: "实拍礼盒", sku: "SKU-001", gallery: [{ id: "album-1" }, { id: "album-2" }, { id: "album-3" }] }, ...(keyword ? [] : [{ id: "album-other", name: "其他商品", sku: "SKU-002", gallery: [{ id: "other-1" }] }])], libraries: [{ id: "library-1", name: "礼品库" }], categories: [{ name: "礼盒" }], page: 1, total: 1, hasMore: false });
    }
    if (endpoint === "settings" && req.method === "GET") return json(res, fixtureSettings);
    if (endpoint === "media") {
      if (url.searchParams.get("fixture") === "voice") { voiceRequests++; res.writeHead(200, { "content-type": "audio/amr" }); res.end(testAmr); return; }
      res.writeHead(200, { "content-type": "image/png" }); res.end(testPng); return;
    }
    if (endpoint === "reports") return json(res, { startDate: url.searchParams.get("startDate"), endDate: url.searchParams.get("endDate"), summary: [{ label: "消息总数", value: 12, unit: "条" }], daily: [{ date: url.searchParams.get("endDate"), total: 12, replies: 8, users: 4, automatic: 2, urgent: 0 }], staff: [{ name: "统计测试客服", replies: 8, users: 4, responseSeconds: 3 }], warnings: [] });
    if (endpoint === "related-order") return json(res, { order: { id: "order-test", orderNo: "TEST-ORDER-001", platform: "测试平台", sequence: 8, status: "配送中", amount: 19800, items: [{ name: "测试商品", quantity: 2 }] } });
    if (endpoint === "events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      clients.add(res); res.write('data: {"type":"status","status":"connected","message":"实时消息已连接"}\n\n');
      req.on("close", () => clients.delete(res)); return;
    }
    if (endpoint === "conversations" && req.method === "GET") {
      let items = url.searchParams.get("type") === "system" ? [system] : url.searchParams.get("accountId") === "b" ? [cb] : [c1, c2];
      const channelId = url.searchParams.get("channelId");
      if (channelId && channelId !== "0") items = items.filter(row => row.channelId === channelId);
      const keyword = url.searchParams.get("keyword");
      if (keyword) items = items.filter(row => row.name.includes(keyword));
      return json(res, { items, page: 1, total: items.length, hasMore: false });
    }
    if (endpoint === "messages" && req.method === "GET") {
      const reference = url.searchParams.get("conversation");
      if (reference === "reference-1" && historyGap) {
        return json(res, { items: url.searchParams.get("page") === "2" ? [baseMessage, ...historyGap.slice(0, 20)] : historyGap.slice(20), page: url.searchParams.get("page") === "2" ? 2 : 1, hasMore: url.searchParams.get("page") !== "2" });
      }
      if (reference === "reference-system") return json(res, { items: [{ ...baseMessage, id: "system-message", conversationId: system.id, content: "系统通知内容测试" }], page: 1, hasMore: false });
      if (reference === "reference-2") { await new Promise(resolve => setTimeout(resolve, 350)); return json(res, { items: [{ ...baseMessage, id: "other-message", conversationId: c2.id, content: "乙顾客专属内容" }], page: 1, hasMore: false }); }
      if (url.searchParams.get("page") === "2") return json(res, { items: [{ ...baseMessage, id: "older-message", content: "更早的咨询记录", timestamp: 1 }], page: 2, hasMore: false });
      return json(res, { items: history, page: 1, hasMore: true });
    }
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const rawBody = Buffer.concat(chunks); const body = rawBody.toString("utf8");
    if (endpoint === "images") {
      uploads++;
      assert.ok(req.headers["content-type"].includes("multipart/form-data"));
      // Decode the actual binary submitted by the browser, including pasted screenshots.
      const form = await new Request(url, { method: "POST", headers: { "content-type": req.headers["content-type"] }, body: rawBody }).formData();
      uploadedSizes.push(await require("sharp")(Buffer.from(await form.get("file").arrayBuffer())).metadata());
      if (failUpload) return json(res, { error: "麦芽田图片上传失败，请稍后重试" }, 502);
      return json(res, { reference: "test-upload-receipt", url: "https://cloud.maiyatian.com/synthetic.png", name: "test.png" });
    }
    const data = JSON.parse(body || "{}");
    if (endpoint === "settings") { mutations.push({ endpoint, ...data }); if (data.field === "account_nickname") fixtureSettings.nickname = data.content; else fixtureSettings.preferences[data.field] = data.content; return json(res, { ok: true }); }
    if (endpoint === "quick-replies") {
      mutations.push({ endpoint, method: req.method, ...data });
      if (req.method === "POST") fixtureSettings.quickReplies.push({ id: "reply-3", content: data.content, editable: true });
      if (req.method === "DELETE") fixtureSettings.quickReplies = fixtureSettings.quickReplies.filter(reply => reply.id !== data.id);
      if (req.method === "PATCH") fixtureSettings.quickReplies.sort((a, b) => data.ids.indexOf(a.id) - data.ids.indexOf(b.id));
      return json(res, { ok: true });
    }
    if (endpoint === "conversations") { c1.pinned = data.pinned; return json(res, { ok: true }); }
    if (endpoint === "read") { reads.push(data.conversation); return json(res, { ok: true }); }
    if (endpoint === "messages") {
      if (data.imageReference && sends.filter(item => item.imageReference).length === failImageSendAt) { failImageSendAt = -1; return json(res, { error: "模拟图片发送失败" }, 503); }
      sends.push(data);
      if (data.content === "超时测试") return json(res, { error: "发送结果待确认，请核对聊天记录后再决定是否重发" }, 504);
      const message = { ...baseMessage, id: `sent-${sends.length}`, content: data.imageReference ? "https://cloud.maiyatian.com/synthetic.png" : data.content, type: data.imageReference ? 2 : 1, mine: true, name: "测试客服", timestamp: 300, time: "2026-12-27 10:05:00" };
      history.push(message); sendEvent({ type: "message", message });
      return json(res, { accepted: true, requestId: data.requestId });
    }
    json(res, { error: "unknown test endpoint" }, 404);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.route("https://waimaie.meituan.com/**", route => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><text y="20" font-size="20">🌹</text></svg>' }));
  await page.route("https://cloud.maiyatian.com/**", route => route.fulfill({ contentType: "image/png", body: testPng }));
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(origin);
    await page.getByText("实时消息已连接").waitFor();
    await page.getByRole("button", { name: /测试顾客甲/ }).waitFor();
    assert.equal(await page.getByRole("link", { name: "订单接入配置" }).count(), 0);
    assert.equal(reads.length, 0, "Listing must not mark conversations read");
    await page.getByRole("button", { name: /测试顾客甲/ }).click();
    await page.getByRole("main").getByText("请问还有库存吗？", { exact: true }).waitFor();
    await page.getByRole("img", { name: "商品图片", exact: true }).waitFor();
    await page.getByText("礼盒商品展示测试", { exact: true }).waitFor();
    await page.getByText("精美礼盒礼袋", { exact: true }).waitFor();
    await page.getByRole("button", { name: "预览商品图片", exact: true }).click();
    await page.getByRole("img", { name: "图片原图", exact: true }).waitFor();
    await page.getByRole("button", { name: "关闭图片预览", exact: true }).click();
    const rose = { ...baseMessage, id: "rose-only", content: "[玫瑰]", timestamp: 102, mine: true };
    history.push(rose); sendEvent({ type: "message", message: rose });
    await page.getByRole("main").getByRole("img", { name: "[玫瑰]", exact: true }).waitFor();
    const bubbleHeights = await page.locator("[data-message-bubble]").evaluateAll(elements => elements.filter(el => el.textContent === "请问还有库存吗？" || el.querySelector('img[alt="[玫瑰]"]')).map(el => el.getBoundingClientRect().height));
    assert.equal(bubbleHeights.length, 2); assert.ok(Math.abs(bubbleHeights[0] - bubbleHeights[1]) <= 1, "Text and emoji bubbles should have consistent heights");
    const emojiBubble = page.locator('[data-message-bubble]').filter({ has: page.locator('img[alt="[玫瑰]"]') });
    const emojiWidth = await emojiBubble.evaluate(element => element.getBoundingClientRect().width);
    assert.ok(emojiWidth < 60, "A single emoji must not stretch to the sender/timestamp width");
    await page.getByRole("button", { name: "查看更早消息" }).click();
    await page.getByText("更早的咨询记录", { exact: true }).waitFor();
    await page.waitForTimeout(100);
    assert.ok(reads.every(reference => reference === "reference-1"));

    const pushed = { ...baseMessage, id: "new-push", content: "实时推送验证", timestamp: 200 };
    history.push(pushed); sendEvent({ type: "message", message: pushed });
    await page.getByRole("main").getByText("实时推送验证", { exact: true }).waitFor();
    sendEvent({ type: "refresh" });
    await page.waitForTimeout(300);
    assert.equal(await page.getByRole("main").getByText("实时推送验证", { exact: true }).count(), 1, "Push/history overlap must not duplicate messages");

    await page.getByRole("textbox", { name: "回复内容" }).fill("测试文字回复");
    await page.getByRole("textbox", { name: "回复内容" }).press("Enter");
    await page.locator("[data-message-bubble]").getByText("测试文字回复", { exact: true }).waitFor();
    await page.getByText("麦芽田已接受发送，正在同步聊天记录", { exact: true }).waitFor();
    assert.equal(sends.length, 1);
    assert.equal(await page.getByRole("textbox", { name: "回复内容" }).inputValue(), "");
    const editor = page.getByRole("textbox", { name: "回复内容" });
    await editor.fill("前后");
    await editor.evaluate(element => { element.focus(); element.setSelectionRange(1, 1); element.dispatchEvent(new Event("select", { bubbles: true })); });
    await page.getByRole("button", { name: "选择表情", exact: true }).click();
    await page.getByRole("button", { name: "插入玫瑰表情", exact: true }).click();
    assert.equal(await editor.inputValue(), "前[玫瑰]后");
    assert.equal(sends.length, 1, "Picking an emoji must not send it");
    assert.equal(await editor.evaluate(element => element.selectionStart), 5);
    await editor.fill("");
    await page.getByRole("button", { name: "快捷回复", exact: true }).click();
    await page.getByRole("button", { name: "您好，欢迎咨询", exact: true }).click();
    assert.equal(await editor.inputValue(), "您好，欢迎咨询");
    assert.equal(sends.length, 1);
    await editor.fill("");
    await page.getByRole("button", { name: "关联订单", exact: true }).click();
    await page.getByRole("region", { name: "关联订单详情" }).getByText(/TEST-ORDER-001/).waitFor();
    await page.getByRole("button", { name: "关联订单", exact: true }).click();
    await page.getByRole("button", { name: "置顶会话", exact: true }).click();
    await page.getByRole("button", { name: "取消置顶会话", exact: true }).waitFor();

    await page.getByRole("button", { name: "客服设置", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("checkbox", { name: "启用自动回复", exact: true }).focus();
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.querySelector('[aria-label="启用自动回复"]')?.disabled === false);
    assert.equal(mutations.some(row => row.field === "auto_reply" && row.content === "1"), true);
    await dialog.getByRole("textbox", { name: "新增快捷回复内容" }).fill("新增测试快捷回复");
    await dialog.getByRole("button", { name: "添加快捷回复", exact: true }).click();
    await dialog.getByText("新增测试快捷回复", { exact: true }).waitFor();
    const customRow = dialog.getByText("新增测试快捷回复", { exact: true }).locator("..");
    await customRow.getByRole("button", { name: "上移快捷回复" }).click();
    await page.waitForTimeout(100);
    await customRow.getByRole("button", { name: "删除快捷回复", exact: true }).click();
    await customRow.getByRole("button", { name: "确认删除快捷回复", exact: true }).click();
    await dialog.getByText("新增测试快捷回复", { exact: true }).waitFor({ state: "detached" });
    await page.getByRole("button", { name: "关闭客服设置", exact: true }).click();

    const beforeImages = sends.length;
    await page.getByRole("textbox", { name: "回复内容" }).fill("图片发送保留草稿");
    failUpload = true;
    await page.getByLabel("选择聊天图片").setInputFiles({ name: "test.png", mimeType: "image/png", buffer: testPng });
    await page.getByText("麦芽田图片上传失败，请稍后重试", { exact: true }).waitFor();
    assert.equal(sends.length, beforeImages, "Failed uploads must never send a message");
    assert.equal(await page.getByLabel("待发送图片列表").count(), 0);
    failUpload = false;
    await page.getByRole("button", { name: /重试失败图片/ }).click();
    await page.getByRole("main").getByRole("img", { name: "聊天图片", exact: true }).waitFor();
    assert.equal(sends.length, beforeImages + 1, "Local uploads send without a composer staging step");
    assert.equal(await page.getByRole("textbox", { name: "回复内容" }).inputValue(), "图片发送保留草稿", "Image actions must not send or clear a text draft");
    await page.getByRole("button", { name: "预览聊天图片", exact: true }).click();
    await page.getByRole("img", { name: "图片原图", exact: true }).waitFor();
    await page.getByRole("button", { name: "关闭图片预览", exact: true }).click();
    await page.screenshot({ path: path.join(output, "desktop.png"), fullPage: true });

    const beforeAlbum = sends.length; const beforeAlbumUploads = uploads;
    await page.getByRole("button", { name: "实物相册", exact: true }).click();
    await page.getByRole("dialog").getByLabel("搜索相册商品").fill("不存在的商品");
    await page.getByText("没有找到可用的实物图片，试试其他关键词或分类。").waitFor();
    await page.getByRole("dialog").getByLabel("搜索相册商品").fill("");
    await page.getByRole("dialog").getByRole("button", { name: /实拍礼盒/ }).click();
    await page.getByRole("button", { name: "选择实拍图 1", exact: true }).click();
    await page.getByRole("button", { name: "返回商品", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "发送图片", exact: true }).isDisabled(), true);
    await page.getByRole("dialog").getByRole("button", { name: /其他商品/ }).click();
    assert.equal(await page.getByRole("button", { name: "选择实拍图 1", exact: true }).getAttribute("aria-pressed"), "false", "Switching goods must clear prior selection");
    await page.getByRole("button", { name: "选择实拍图 1", exact: true }).click();
    await page.getByRole("button", { name: "返回商品", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: /实拍礼盒/ }).click();
    assert.equal(await page.getByRole("button", { name: "选择实拍图 1", exact: true }).getAttribute("aria-pressed"), "false");
    await page.getByRole("button", { name: "预览实拍图 1", exact: true }).click();
    await page.getByRole("img", { name: "相册图片原图", exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('img[alt="相册图片原图"]')?.naturalWidth === 800);
    assert.equal(sends.length, beforeAlbum); assert.equal(uploads, beforeAlbumUploads, "Album previews never upload or send");
    await page.screenshot({ path: path.join(output, "album-image-preview.png"), fullPage: true });
    await page.getByRole("button", { name: "关闭相册图片预览", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "选择实拍图 1", exact: true }).getAttribute("aria-pressed"), "false", "Preview does not select an image");
    await page.getByRole("button", { name: "选择实拍图 1", exact: true }).click();
    await page.getByRole("button", { name: "选择实拍图 2", exact: true }).click();
    failImageSendAt = sends.filter(item => item.imageReference).length + 1;
    await page.getByRole("button", { name: "发送图片", exact: true }).click();
    await page.getByRole("dialog").getByRole("alert").filter({ hasText: "模拟图片发送失败" }).waitFor();
    assert.equal(sends.length, beforeAlbum + 1);
    assert.equal(await page.getByRole("button", { name: "选择实拍图 1", exact: true }).getAttribute("aria-pressed"), "false");
    assert.equal(await page.getByRole("button", { name: "选择实拍图 2", exact: true }).getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: "发送图片", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(sends.length, beforeAlbum + 2, "Retry sends only the remaining image");
    assert.equal(uploads, beforeAlbumUploads + 2, "Retry reuses the already uploaded image");
    assert.equal(await page.getByLabel("待发送图片列表").count(), 0);
    assert.deepEqual([uploadedSizes.at(-2).width, uploadedSizes.at(-2).height], [800, 600]);
    albumDenied = true;
    await page.getByRole("button", { name: "实物相册", exact: true }).click();
    await page.getByRole("dialog").getByRole("alert").getByText(/需要相册下载权限/).waitFor();
    await page.getByRole("button", { name: "关闭相册选图" }).click();
    albumDenied = false;

    await page.getByRole("textbox", { name: "回复内容" }).fill("超时测试");
    await page.getByRole("button", { name: "发送", exact: true }).click();
    await page.getByText(/发送结果待确认/).waitFor();
    assert.equal(await page.getByRole("textbox", { name: "回复内容" }).inputValue(), "超时测试");
    const afterUncertain = sends.length;
    await page.waitForTimeout(500); assert.equal(sends.length, afterUncertain, "Uncertain sends must not retry automatically");

    await page.getByRole("button", { name: /测试顾客乙/ }).click();
    await page.getByRole("button", { name: /测试顾客甲/ }).click();
    await page.getByRole("main").getByText("请问还有库存吗？", { exact: true }).waitFor();
    await page.waitForTimeout(450);
    assert.equal(await page.getByText("乙顾客专属内容", { exact: true }).count(), 0, "A stale history request must not replace the selected chat");
    await page.getByRole("combobox", { name: "筛选店铺" }).click();
    await page.getByRole("option", { name: /测试玩具店/ }).click();
    await page.getByRole("button", { name: /测试顾客甲/ }).waitFor({ state: "detached" });
    assert.equal(await page.getByRole("button", { name: "系统通知", exact: true }).count(), 0);

    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.getByRole("combobox", { name: "麦芽田账号" }).click();
    await page.getByRole("option", { name: /测试账号乙/ }).waitFor();
    await page.screenshot({ path: path.join(output, "dark-account-menu.png"), fullPage: true });
    await page.getByRole("option", { name: /测试账号乙/ }).click();
    await page.getByRole("button", { name: /账号乙顾客/ }).waitFor();
    assert.equal(await page.getByRole("button", { name: /测试顾客甲/ }).count(), 0, "Account switch must clear old conversations");

    await page.goto(`${origin}/?readonly`);
    await page.getByRole("button", { name: /测试顾客甲/ }).click();
    assert.equal(await page.getByRole("textbox", { name: "回复内容" }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "发送", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "选择表情", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "实物相册", exact: true }).isDisabled(), true);
    assert.equal(await page.getByRole("button", { name: "添加图片", exact: true }).isDisabled(), true);

    accountMode = "empty";
    await page.goto(origin);
    await page.getByRole("heading", { name: "连接麦芽田，开始接待顾客" }).waitFor();
    assert.equal(await page.getByRole("link", { name: "前往配置账号" }).getAttribute("href"), "/orders?integration=open");
    assert.equal(await page.getByRole("combobox", { name: "麦芽田账号" }).count(), 0);
    await page.screenshot({ path: path.join(output, "onboarding.png"), fullPage: true });
    accountMode = "incomplete";
    await page.getByRole("button", { name: "我已配置，重新检测" }).click();
    await page.getByRole("heading", { name: "完成账号连接，开始接待顾客" }).waitFor();
    accountMode = "ready";
    await page.getByRole("button", { name: "我已配置，重新检测" }).click();
    await page.getByRole("button", { name: /测试顾客甲/ }).waitFor();

    await page.getByRole("button", { name: /测试顾客甲/ }).click();
    await page.locator("[data-message-bubble]").getByText("请问还有库存吗？", { exact: true }).waitFor();
    historyGap = Array.from({ length: 40 }, (_, index) => ({ ...baseMessage, id: `missed-${index}`, content: `断线期间消息 ${index + 1}`, timestamp: 400 + index }));
    sendEvent({ type: "status", status: "connected", message: "实时消息已连接" });
    sendEvent({ type: "refresh" });
    await page.locator("[data-message-bubble]").getByText("断线期间消息 1", { exact: true }).waitFor();
    await page.locator("[data-message-bubble]").getByText("断线期间消息 40", { exact: true }).waitFor();
    history.push(...historyGap); historyGap = null;

    await page.getByRole("button", { name: "客服报表", exact: true }).click();
    const report = page.getByRole("dialog");
    await report.getByRole("cell", { name: "12", exact: true }).waitFor();
    await report.getByRole("button", { name: "客服统计", exact: true }).click();
    await report.getByRole("cell", { name: "统计测试客服", exact: true }).waitFor();
    const downloadEvent = page.waitForEvent("download");
    await report.getByRole("button", { name: "导出客服报表" }).click();
    assert.ok((await downloadEvent).suggestedFilename().endsWith(".csv"));
    await report.getByLabel("报表开始日期").fill("2020-01-01");
    await report.getByRole("button", { name: "查询", exact: true }).click();
    await report.getByRole("alert").getByText(/不超过 93 天/).waitFor();
    assert.equal(await report.getByRole("button", { name: "导出客服报表" }).isDisabled(), true);
    await page.getByRole("button", { name: "关闭客服报表" }).click();

    const card = { ...baseMessage, id: "structured-card", type: 99, content: JSON.stringify({ title: "售后进度通知", desc: "测试通知已更新", payload: [{ title: "处理状态", content: "已完成" }] }), timestamp: 500 };
    const protectedImage = { ...baseMessage, id: "protected-image", type: 2, content: "https://api-im.maiyatian.com/im/image/?id=synthetic", mediaUrl: "/api/customer-service/media?accountId=a&fixture=image", timestamp: 501 };
    history.push(card, protectedImage);
    sendEvent({ type: "message", message: card }); sendEvent({ type: "message", message: protectedImage });
    await page.locator("[data-message-bubble]").getByText("售后进度通知", { exact: true }).waitFor();
    const protectedNode = page.locator('img[alt="聊天图片"][src*="fixture=image"]');
    await protectedNode.waitFor();
    await protectedNode.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('img[alt="聊天图片"]')).some(image => image.src.includes("fixture=image") && image.complete && image.naturalWidth > 0));
    assert.equal((await protectedNode.getAttribute("src")).includes("token="), false);

    const bytes = await page.evaluate(() => window.makeSyntheticVoice());
    testAmr = Buffer.from(bytes);
    const voice = { ...baseMessage, id: "voice-1", type: 6, content: "", mediaUrl: "/api/customer-service/media?accountId=a&fixture=voice", timestamp: 502 };
    history.push(voice); sendEvent({ type: "message", message: voice });
    await page.getByRole("button", { name: "语音 · 点击加载", exact: true }).waitFor();
    assert.equal(voiceRequests, 0, "Voice must not download or play automatically");
    await page.getByRole("button", { name: "语音 · 点击加载", exact: true }).click();
    await page.getByLabel("播放语音").waitFor();
    await page.waitForFunction(() => Number.isFinite(document.querySelector('audio[aria-label="播放语音"]')?.duration));
    assert.equal(voiceRequests, 1);
    assert.ok(await page.getByLabel("播放语音").evaluate(element => element.duration > 0));
    const secondVoice = { ...voice, id: "voice-2", timestamp: 503 };
    history.push(secondVoice); sendEvent({ type: "message", message: secondVoice });
    await page.getByRole("button", { name: "语音 · 点击加载", exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('audio[aria-label="播放语音"]').length === 2);
    const players = page.getByLabel("播放语音");
    await players.nth(0).evaluate(element => element.play());
    await players.nth(1).evaluate(element => element.play());
    assert.equal(await players.nth(0).evaluate(element => element.paused), true, "Starting a second voice must pause the first");
    await players.nth(1).evaluate(element => element.pause());
    await page.screenshot({ path: path.join(output, "media-and-cards.png"), fullPage: true });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin);
    await page.getByRole("button", { name: /测试顾客甲/ }).click();
    await page.getByRole("textbox", { name: "回复内容" }).waitFor();
    await page.screenshot({ path: path.join(output, "mobile.png"), fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Mobile page must not overflow horizontally");
    await page.getByLabel("选择聊天图片").setInputFiles(Array.from({ length: 11 }, (_, index) => ({ name: `limit-${index}.png`, mimeType: "image/png", buffer: testPng })));
    await page.getByText("每次最多发送 10 张图片", { exact: true }).waitFor();
    assert.equal(await page.getByRole("img", { name: "待发送图片", exact: true }).count(), 0);
    const beforeMobileImages = sends.length;
    await page.getByRole("button", { name: "实物相册", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: /实拍礼盒/ }).click();
    await page.getByRole("button", { name: "预览实拍图 1", exact: true }).click();
    await page.getByRole("img", { name: "相册图片原图", exact: true }).waitFor();
    await page.screenshot({ path: path.join(output, "mobile-image-preview.png"), fullPage: true });
    await page.getByRole("button", { name: "关闭相册图片预览", exact: true }).click();
    await page.getByRole("button", { name: "关闭相册选图", exact: true }).click();
    assert.equal(sends.length, beforeMobileImages);
    await page.getByRole("textbox", { name: "回复内容" }).evaluate((element, bytes) => {
      const data = new DataTransfer(); data.items.add(new File([new Uint8Array(bytes)], "paste.png", { type: "image/png" }));
      element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true }));
    }, [...testPng]);
    await page.getByText("图片已发送，正在同步聊天记录", { exact: true }).waitFor();
    assert.equal(sends.length, beforeMobileImages + 1, "Pasted screenshots send directly");
    assert.equal(await page.getByLabel("待发送图片列表").count(), 0);
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.getByRole("button", { name: "选择表情", exact: true }).click();
    await page.getByRole("button", { name: "插入玫瑰表情", exact: true }).waitFor();
    await page.screenshot({ path: path.join(output, "mobile-emoji.png"), fullPage: true });
    await page.getByRole("button", { name: "关闭表情选择", exact: true }).click();
    await page.getByRole("button", { name: "返回会话列表" }).click();
    assert.equal(await page.getByRole("button", { name: /测试顾客甲/ }).isVisible(), true);
    assert.deepEqual(errors, []);
    assert.ok(apiRequests < 180, `Unexpected request loop (${apiRequests} requests)`);
    console.log("PASS: desktop/mobile single-product gallery selection, original previews, direct image sending, partial-send retry, paste and batch limits; protected images, AMR, cards, reports and existing messaging/account/permission regressions");
    console.log(`Screenshots: ${path.relative(root, output)}`);
  } finally {
    await browser.close();
    for (const response of clients) response.end();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
