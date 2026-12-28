import io from "socket.io-client";
import { imRecord, imString } from "./maiyatianImProtocol";

type IoFactory = typeof io;
type PendingLegacy = { payload: Record<string, unknown>; at: number };

function parse(value: unknown): Record<string, unknown> {
  if (typeof value === "string") { try { return imRecord(JSON.parse(value)); } catch { return {}; } }
  return imRecord(value);
}

export function matchesLegacyReceipt(value: unknown, sent: Record<string, unknown>) {
  const event = parse(value);
  const row = imRecord(event.data);
  return event.type === "msg" && Number(row.msg_source) === 1 && Boolean(imString(row.id) || imString(row.msg_id))
    && imString(row.channel_id) === imString(sent.channel_id)
    && imString(row.user_source_id) === imString(sent.user_source_id)
    && Number(row.msg_type) === Number(sent.msg_type)
    && imString(row.msg_content) === imString(sent.msg_content)
    && (!row.session_id || !sent.session_id || row.session_id === sent.session_id);
}

// Adapt the webpage's Socket.IO v2 protocol to the same lifecycle as the new socket.
// A legacy send is confirmed only by a matching persisted merchant-message echo,
// never merely because emit() returned. The native manager keeps the timeout/unknown state.
export function createLegacyImSocket(token: string, makeIo: IoFactory = io): WebSocket {
  let state = 0;
  let closed = false;
  const pending = new Map<string, PendingLegacy>();
  const seen = new Set<string>();
  const dispatch = (data: unknown) => bridge.onmessage?.call(bridge, new MessageEvent("message", { data: JSON.stringify(data) }));
  const finish = () => {
    if (closed) return;
    closed = true; state = 3; pending.clear();
    socket.removeAllListeners(); socket.disconnect();
    bridge.onclose?.call(bridge, new Event("close") as CloseEvent);
  };
  const bridge = {
    get readyState() { return state; },
    onopen: null, onmessage: null, onerror: null, onclose: null,
    send(raw: string) {
      if (state !== 1) throw new Error("Legacy connection is not open");
      const data = parse(raw);
      if (data.cmd === "login") {
        socket.emit("login", token);
        // The old webpage has no separate login acknowledgement. HTTP settings already
        // validated the token; connection errors still terminate this transport.
        dispatch({ cmd: "login", code: 200 });
      } else if (data.cmd === "heartbeat") {
        // Engine.IO owns ping/pong and closes a transport that misses its heartbeat.
        if (socket.connected) dispatch({ cmd: "heartbeat", code: 200 });
        else finish();
      } else if (data.cmd === "send_msg") {
        for (const [seq, item] of pending) if (Date.now() - item.at > 60000) pending.delete(seq);
        pending.set(imString(data.seq), { payload: imRecord(data.data), at: Date.now() });
        socket.emit("msg", JSON.stringify(data.data));
      }
    },
    close: finish,
  } as unknown as WebSocket;
  const socket = makeIo("https://io-im.maiyatian.com/", {
    autoConnect: false, reconnection: false, forceNew: true, transports: ["websocket"],
    timeout: 12000, query: { token },
  });
  socket.on("connect", () => { if (!closed) { state = 1; bridge.onopen?.call(bridge, new Event("open")); } });
  socket.on("msg", message => {
    if (closed) return;
    const event = parse(message);
    const row = imRecord(event.data);
    const id = imString(row.id) || imString(row.msg_id);
    if (id && !seen.has(id)) {
      seen.add(id);
      if (seen.size > 1000) seen.delete(seen.values().next().value!);
      for (const [seq, item] of pending) {
        if (matchesLegacyReceipt(event, item.payload)) {
          pending.delete(seq); dispatch({ cmd: "send_msg", seq, code: 200 }); break;
        }
      }
    }
    dispatch({ cmd: "msg", msg: message });
  });
  const fail = (error: unknown) => {
    if (closed) return;
    const message = error instanceof Error ? error.message : imString(error);
    if (/unauthorized|authentication|invalid.token|未登录|登录失效/i.test(message)) dispatch({ cmd: "login", code: 401 });
    finish();
  };
  socket.on("connect_error", fail);
  socket.on("connect_timeout", finish);
  socket.on("error", fail);
  socket.on("disconnect", finish);
  queueMicrotask(() => { if (!closed) socket.connect(); });
  return bridge;
}
