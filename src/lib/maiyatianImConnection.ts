import { randomUUID } from "node:crypto";
import { getImSettings, type ImAccount } from "./maiyatianIm";
import { createLegacyImSocket } from "./maiyatianImLegacy";
import { ImError, decodeImPush, imageMessagePayload, imRecord, imString, textMessagePayload, type ImEvent, type ImIdentity, type ImConnectionStatus } from "./maiyatianImProtocol";

type Pending = { resolve: () => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> };
type SocketFactory = (url: string) => WebSocket;
type SendResult = { accepted: true; requestId: string };

// One upstream connection per system user/account, shared by tabs and send requests.
// This manager is designed for the repository's single-instance Docker deployment.
export class ImConnection {
  private socket?: WebSocket;
  private listeners = new Set<(event: ImEvent) => void>();
  private pending = new Map<string, Pending>();
  private requests = new Map<string, { key: string; promise: Promise<SendResult>; at: number }>();
  private readyWaiters = new Set<(error?: Error) => void>();
  private heartbeat?: ReturnType<typeof setInterval>;
  private retry?: ReturnType<typeof setTimeout>;
  private loginTimeout?: ReturnType<typeof setTimeout>;
  private idle?: ReturnType<typeof setTimeout>;
  private attempts = 0;
  private lastReceived = 0;
  private stopped = false;
  private fatal = false;
  private status: ImConnectionStatus = "connecting";
  private statusMessage = "正在连接麦芽田客服";

  constructor(
    readonly fingerprint: string,
    private token: string,
    private nickname: string,
    private makeSocket: SocketFactory = url => new WebSocket(url),
    private onIdle: () => void = () => {},
    private ackTimeoutMs = 15000,
  ) { this.scheduleIdle(); }

  private publish(event: ImEvent) {
    for (const listener of this.listeners) {
      try { listener(event); } catch { this.listeners.delete(listener); }
    }
  }
  private update(status: ImConnectionStatus, message: string) {
    this.status = status;
    this.statusMessage = message;
    this.publish({ type: "status", status, message });
  }

  subscribe(listener: (event: ImEvent) => void) {
    if (this.idle) clearTimeout(this.idle);
    this.listeners.add(listener);
    listener({ type: "status", status: this.status, message: this.statusMessage });
    this.start();
    return () => { this.listeners.delete(listener); this.scheduleIdle(); };
  }

  private scheduleIdle() {
    if (this.idle) clearTimeout(this.idle);
    if (!this.listeners.size && !this.pending.size && !this.readyWaiters.size) {
      this.idle = setTimeout(() => { this.dispose(); this.onIdle(); }, 60000);
      this.idle.unref?.();
    }
  }

  private failPending() {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new ImError("连接中断，发送结果待确认，请核对聊天记录后再决定是否重发", 504));
    }
    this.pending.clear();
  }

  private finishReady(error?: Error) {
    for (const finish of this.readyWaiters) finish(error);
    this.readyWaiters.clear();
  }

  start() {
    if (this.socket || this.retry || this.stopped || this.fatal) return;
    this.update(this.attempts ? "reconnecting" : "connecting", this.attempts ? "连接中断，正在重连" : "正在连接麦芽田客服");
    let ws: WebSocket;
    try { ws = this.makeSocket("wss://im-ws.maiyatian.com/acc"); }
    catch { this.scheduleReconnect(); return; }
    this.socket = ws;
    this.lastReceived = Date.now();
    this.loginTimeout = setTimeout(() => ws.close(), 12000);
    ws.onopen = () => {
      if (this.socket !== ws) return;
      ws.send(JSON.stringify({ cmd: "login", seq: randomUUID(), data: { token: this.token } }));
    };
    ws.onmessage = event => {
      if (this.socket !== ws || typeof event.data !== "string") return;
      this.lastReceived = Date.now();
      let data: Record<string, unknown>;
      try { data = imRecord(JSON.parse(event.data)); } catch { return; }
      if (data.cmd === "login") {
        if (this.loginTimeout) clearTimeout(this.loginTimeout);
        if (Number(data.code) !== 200) {
          if (![401, 403].includes(Number(data.code))) { ws.close(); return; }
          this.fatal = true;
          const error = new ImError("麦芽田客服登录失败，请更新 Cookie", 401);
          this.update("error", error.message);
          this.finishReady(error);
          ws.close();
          return;
        }
        this.attempts = 0;
        if (this.heartbeat) clearInterval(this.heartbeat);
        this.update("connected", "实时消息已连接");
        this.finishReady();
        this.publish({ type: "refresh" }); // Reconcile history after every reconnect.
        this.heartbeat = setInterval(() => {
          if (Date.now() - this.lastReceived > 90000) { ws.close(); return; }
          if (ws.readyState === 1) ws.send(JSON.stringify({ cmd: "heartbeat", seq: randomUUID(), data: {} }));
        }, 30000);
      } else if (data.cmd === "send_msg") {
        const seq = imString(data.seq);
        const pending = this.pending.get(seq);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(seq);
        if (Number(data.code) === 200) pending.resolve();
        else pending.reject(new ImError("麦芽田拒绝发送该消息，请检查平台限制或登录状态", 502));
        this.scheduleIdle();
      } else if (data.cmd === "msg") {
        const decoded = decodeImPush(data.msg ?? data.data);
        if (decoded) this.publish(decoded);
      }
    };
    ws.onerror = () => { ws.close(); };
    ws.onclose = () => {
      if (this.socket !== ws) return;
      this.socket = undefined;
      if (this.loginTimeout) clearTimeout(this.loginTimeout);
      if (this.heartbeat) clearInterval(this.heartbeat);
      this.failPending();
      if (!this.stopped && !this.fatal) this.scheduleReconnect();
    };
  }

  private scheduleReconnect() {
    if (this.stopped || this.fatal || this.retry) return;
    this.update("reconnecting", "连接中断，正在重连");
    const delay = Math.min(30000, 1000 * 2 ** Math.min(this.attempts++, 5)) + Math.random() * 1000;
    this.retry = setTimeout(() => { this.retry = undefined; this.start(); }, delay);
    this.scheduleIdle();
  }

  private async ready() {
    if (this.status === "connected" && this.socket?.readyState === 1) return;
    if (this.stopped || this.fatal) throw new ImError(this.statusMessage || "客服连接已关闭", 503);
    if (this.idle) clearTimeout(this.idle);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { this.readyWaiters.delete(finish); reject(new ImError("客服连接尚未就绪，请稍后重试", 503)); this.scheduleIdle(); }, 13000);
      const finish = (error?: Error) => { clearTimeout(timer); if (error) reject(error); else resolve(); };
      this.readyWaiters.add(finish);
      this.start();
    });
  }

  send(identity: ImIdentity, content: string, requestId: string, type: 1 | 2 = 1): Promise<SendResult> {
    const payload = type === 2 ? imageMessagePayload(identity, content, this.nickname) : textMessagePayload(identity, content, this.nickname);
    const key = JSON.stringify(payload);
    const existing = this.requests.get(requestId);
    if (existing) {
      if (existing.key !== key) return Promise.reject(new ImError("发送请求标识重复，请刷新后重试", 409));
      return existing.promise;
    }
    for (const [id, request] of this.requests) if (Date.now() - request.at > 10 * 60000) this.requests.delete(id);
    if (this.requests.size >= 1000) return Promise.reject(new ImError("发送过于频繁，请稍后重试", 429));
    const promise = (async (): Promise<SendResult> => {
      await this.ready();
      const ws = this.socket;
      if (!ws || ws.readyState !== 1) throw new ImError("客服连接已断开，请稍后重试", 503);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(requestId);
          reject(new ImError("发送结果待确认，请核对聊天记录后再决定是否重发", 504));
          this.scheduleIdle();
        }, this.ackTimeoutMs);
        this.pending.set(requestId, { resolve, reject, timer });
        try { ws.send(JSON.stringify({ cmd: "send_msg", seq: requestId, data: payload })); }
        catch { clearTimeout(timer); this.pending.delete(requestId); reject(new ImError("连接中断，发送结果待确认，请核对聊天记录", 504)); }
      });
      return { accepted: true, requestId };
    })();
    this.requests.set(requestId, { key, promise, at: Date.now() });
    void promise.then(() => this.scheduleIdle(), () => this.scheduleIdle());
    return promise;
  }

  dispose(message = "客服连接已关闭") {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.loginTimeout) clearTimeout(this.loginTimeout);
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.idle) clearTimeout(this.idle);
    this.update("error", message);
    this.finishReady(new ImError(message, 503));
    this.failPending();
    const ws = this.socket;
    this.socket = undefined;
    ws?.close();
    this.listeners.clear();
  }
}

type Entry = { fingerprint: string; connection: Promise<ImConnection> };
const scope = globalThis as typeof globalThis & { maiyatianImConnections?: Map<string, Entry> };
const connections = scope.maiyatianImConnections ??= new Map<string, Entry>();
function connectionKey(userId: string, accountId: string) { return JSON.stringify([userId, accountId]); }

export async function getImConnection(userId: string, account: ImAccount) {
  const key = connectionKey(userId, account.id);
  const existing = connections.get(key);
  if (existing?.fingerprint === account.fingerprint) return existing.connection;
  if (existing) void existing.connection.then(c => c.dispose("账号配置已更新，请重新连接"), () => {});
  const entry: Entry = {
    fingerprint: account.fingerprint,
    connection: getImSettings(account).then(settings => new ImConnection(account.fingerprint, account.token, settings.nickname,
      settings.protocol === "legacy" ? () => createLegacyImSocket(account.token) : undefined, () => {
      if (connections.get(key) === entry) connections.delete(key);
    })),
  };
  connections.set(key, entry);
  try { return await entry.connection; }
  catch (error) { if (connections.get(key) === entry) connections.delete(key); throw error; }
}

export function closeImConnection(userId: string, accountId: string) {
  const key = connectionKey(userId, accountId);
  const entry = connections.get(key);
  connections.delete(key);
  if (entry) void entry.connection.then(c => c.dispose("账号停用、权限或登录配置已变更，请刷新页面"), () => {});
}
