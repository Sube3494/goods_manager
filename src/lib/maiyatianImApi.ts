import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedUser } from "./auth";
import { getImAccount } from "./maiyatianIm";
import { ImError } from "./maiyatianImProtocol";
import { hasPermission, type Permission } from "./permissions";

export function imApiError(error: unknown) {
  return NextResponse.json({ error: error instanceof ImError ? error.message : "客服服务暂时不可用，请稍后重试" }, {
    status: error instanceof ImError ? error.status : 500, headers: { "Cache-Control": "no-store" },
  });
}

export async function imApiContext(request: NextRequest, permission: Permission = "customer-service:read", body?: Record<string, unknown>) {
  const user = await getAuthorizedUser(permission);
  if (!user) throw new ImError("没有客服操作权限或登录已失效", 403);
  if (!hasPermission(user, "customer-service:read")) throw new ImError("没有客服查看权限", 403);
  const accountId = body ? body.accountId : request.nextUrl.searchParams.get("accountId");
  if (typeof accountId !== "string" || !accountId || accountId.length > 150) throw new ImError("请选择麦芽田账号", 400);
  const account = await getImAccount(user.id, accountId);
  return { user, account };
}

export function imPageNumber(value: string | null) {
  if (value === null) return 1;
  if (!/^\d{1,6}$/.test(value) || Number(value) < 1) throw new ImError("分页参数不正确", 400);
  return Number(value);
}

export function imReference(value: unknown): string {
  if (typeof value !== "string" || !value || value.length > 8000) throw new ImError("请选择有效会话", 400);
  return value;
}

export async function imJsonBody(request: NextRequest) {
  if (Number(request.headers.get("content-length")) > 20000) throw new ImError("请求内容过大", 413);
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ImError("请求内容不正确", 400);
  return body as Record<string, unknown>;
}

export function imJson(data: unknown) { return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } }); }
