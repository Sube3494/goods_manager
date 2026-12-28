import { NextRequest } from "next/server";
import { getAuthorizedUser } from "@/lib/auth";
import { getImAccount } from "@/lib/maiyatianIm";
import { closeImConnection, getImConnection } from "@/lib/maiyatianImConnection";
import { imApiContext, imApiError } from "@/lib/maiyatianImApi";
import { ImError, type ImEvent } from "@/lib/maiyatianImProtocol";
import { prepareImMedia } from "@/lib/maiyatianImMedia";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const { user, account } = await imApiContext(request);
    const encoder = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;
        let unsubscribe = () => {};
        let validating = false;
        const send = (event: ImEvent) => {
          if (closed) return;
          if ((controller.desiredSize ?? 0) < -64) { finish(); return; }
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        };
        const finish = () => {
          if (closed) return;
          closed = true;
          clearInterval(timer);
          clearTimeout(lifetime);
          unsubscribe();
          request.signal.removeEventListener("abort", finish);
          // A reader cancellation has already closed the stream before cancel() runs.
          try { controller.close(); } catch { /* Reader already disconnected. */ }
        };
        const timer = setInterval(() => {
          if (closed || validating) return;
          validating = true;
          void (async () => {
            let accountInvalid = false;
            try {
              const current = await getAuthorizedUser("customer-service:read");
              if (closed) return;
              if (!current || current.id !== user.id) throw new ImError("客服权限或系统登录已失效", 403);
              accountInvalid = true;
              const next = await getImAccount(user.id, account.id);
              if (closed) return;
              if (next.fingerprint !== account.fingerprint) throw new ImError("麦芽田账号配置已更新，请刷新客服页面", 403);
              accountInvalid = false;
              controller.enqueue(encoder.encode(": heartbeat\n\n"));
            } catch {
              if (closed) return;
              send({ type: "status", status: "error", message: "客服权限或账号配置已变更，请刷新页面" });
              // A revoked device session must not disconnect the user's other authorized tabs/devices.
              if (accountInvalid) closeImConnection(user.id, account.id);
              finish();
            } finally { validating = false; }
          })();
        }, 25000);
        // Periodic reconnect re-enters the normal request authentication path.
        const lifetime = setTimeout(finish, 4 * 60000);
        cleanup = finish;
        request.signal.addEventListener("abort", finish, { once: true });
        if (request.signal.aborted) { finish(); return; }
        void getImConnection(user.id, account).then(connection => {
          if (closed) return;
          let queued = Promise.resolve();
          unsubscribe = connection.subscribe(event => {
            queued = queued.then(async () => {
              if (closed) return;
              send(event.type === "message" ? { ...event, message: await prepareImMedia(user.id, account, event.message) } : event);
            }).catch(() => { send({ type: "refresh" }); });
          });
        }).catch(error => {
          send({ type: "status", status: "error", message: error instanceof ImError ? error.message : "麦芽田客服连接失败，请稍后重试" });
          finish();
        });
      },
      cancel() { cleanup(); },
    });
    return new Response(stream, { headers: {
      "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-store, no-transform",
      "Connection": "keep-alive", "X-Accel-Buffering": "no",
    } });
  } catch (error) { return imApiError(error); }
}
