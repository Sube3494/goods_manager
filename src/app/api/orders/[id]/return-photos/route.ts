import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedUser, getAuthorizedUserAny } from "@/lib/auth";
import {
  getMaiyatianReturnPhotoAvailability,
  getMaiyatianReturnPhotos,
  getRecordedOrderReturnPhotos,
  saveMaiyatianReturnPhotos,
} from "@/lib/maiyatianReturnPhotos";
import { canAccessMemberOrderTab, hasAdminAccess } from "@/lib/permissions";
import { getMemberOrderReadScope } from "@/lib/memberOrderReadScope";
import { mayReadMemberData } from "@/lib/memberDataVisibilityServer";
import prisma from "@/lib/prisma";
import {
  isMeituanReturnPhotoPlatform,
  RETURN_PHOTO_MAX_BATCH_BYTES,
  RETURN_PHOTO_MAX_BATCH_LABEL,
  RETURN_PHOTO_TYPES,
  type OrderReturnPhotoEdit,
} from "@/lib/orderReturnPhotos";
import { MAX_UPLOAD_SIZE_BYTES } from "@/lib/uploadValidation";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const privateHeaders = { "Cache-Control": "private, no-store" };

function errorResponse(error: string, status: number, refresh = false) {
  return NextResponse.json({ error, refresh }, { status, headers: privateHeaders });
}

async function getOrder({ params }: Context, write: boolean, searchParams?: URLSearchParams) {
  const memberScope = !write && searchParams ? await getMemberOrderReadScope(searchParams) : null;
  if (memberScope instanceof NextResponse) return memberScope;
  const session = memberScope ? null : write
    ? await getAuthorizedUser("order:manage")
    : await getAuthorizedUserAny("order:manage", "members:orders");
  if (!memberScope && !session) return errorResponse("无权操作订单返图", 403);

  const { id } = await params;
  const canReadAll = write ? hasAdminAccess(session, "members:orders") : canAccessMemberOrderTab(session, "all");
  const order = await prisma.autoPickOrder.findFirst({
    where: { id, ...(memberScope ?? (canReadAll ? {} : { userId: session?.id })) },
    select: { userId: true, sourceId: true, platform: true, rawPayload: true },
  });
  if (!order) return errorResponse("订单不存在或无权查看", 404);
  if (!write && session && !await mayReadMemberData(session, order.userId)) {
    return errorResponse("该成员数据已隐藏", 403);
  }
  if (!isMeituanReturnPhotoPlatform(order.platform) || !order.sourceId.trim()) {
    return errorResponse("该订单不支持美团实拍返图", 409);
  }
  return order;
}

function isPhotoEdit(value: unknown): value is OrderReturnPhotoEdit {
  if (!value || typeof value !== "object") return false;
  const edit = value as Partial<OrderReturnPhotoEdit>;
  return Number.isSafeInteger(edit.slot) && Array.isArray(edit.keep)
    && edit.keep.every(Number.isSafeInteger) && new Set(edit.keep).size === edit.keep.length;
}

async function isPhoto(file: File) {
  if (!RETURN_PHOTO_TYPES.includes(file.type)) return false;
  const header = Buffer.from(await file.slice(0, 12).arrayBuffer());
  switch (file.type) {
    case "image/jpeg":
      return header.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    case "image/png":
      return header.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case "image/webp":
      return header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WEBP";
    default:
      return false;
  }
}

export async function GET(request: NextRequest, context: Context) {
  const availabilityOnly = request.nextUrl.searchParams.get("availability") === "1";
  const order = await getOrder(context, availabilityOnly, request.nextUrl.searchParams);
  if (order instanceof NextResponse) return order;

  if (availabilityOnly) {
    const availability = await getMaiyatianReturnPhotoAvailability(order.userId, order.sourceId)
      .catch(() => ({ editable: false }));
    return NextResponse.json(availability, { headers: privateHeaders });
  }

  try {
    const { view } = await getMaiyatianReturnPhotos(order.userId, order.sourceId);
    const recorded = !view.editable && !view.submitted ? getRecordedOrderReturnPhotos(order.rawPayload) : null;
    return NextResponse.json(recorded ?? view, { headers: privateHeaders });
  } catch (error) {
    const recorded = getRecordedOrderReturnPhotos(order.rawPayload);
    if (recorded) return NextResponse.json(recorded, { headers: privateHeaders });
    return errorResponse((error as Error).message || "读取实拍返图失败", 502);
  }
}

export async function POST(request: NextRequest, context: Context) {
  const order = await getOrder(context, true);
  if (order instanceof NextResponse) return order;
  if (Number(request.headers.get("content-length")) > MAX_UPLOAD_SIZE_BYTES) {
    return errorResponse(`本次上传图片不能超过 ${RETURN_PHOTO_MAX_BATCH_LABEL}`, 413);
  }

  const form = await request.formData().catch(() => null);
  if (!form) return errorResponse("无法读取返图内容", 400);
  let edits: unknown;
  try {
    const value = form.get("edits");
    edits = typeof value === "string" ? JSON.parse(value) : null;
  } catch {
    return errorResponse("返图内容格式不正确", 400);
  }
  if (!Array.isArray(edits) || !edits.length || !edits.every(isPhotoEdit)
    || new Set(edits.map((edit) => edit.slot)).size !== edits.length) {
    return errorResponse("请先选择需要修改的实拍图", 400);
  }

  try {
    const current = await getMaiyatianReturnPhotos(order.userId, order.sourceId, { forEditing: true });
    if (!current.view.editable) {
      return errorResponse("麦芽田当前未开放实拍返图", 409, true);
    }
    if (current.view.version !== form.get("version")) {
      return errorResponse("返图规则或状态已更新，请刷新后重新选择图片", 409, true);
    }

    const updates = [];
    let bytes = 0;
    for (const edit of edits) {
      const slot = current.slots[edit.slot];
      if (!slot?.editable || edit.keep.some((index) => index < 0 || index >= slot.photos.length)) {
        return errorResponse("选中的实拍项已不可编辑，请刷新后重试", 409, true);
      }

      const values = form.getAll(`photo:${edit.slot}`);
      if (values.some((value) => typeof value === "string")) {
        return errorResponse("图片上传内容不正确", 400);
      }
      const files = values as File[];
      if (edit.keep.length + files.length > slot.maxCount) {
        return errorResponse(`${slot.title}最多可添加 ${slot.maxCount} 张`, 400);
      }
      for (const file of files) {
        bytes += file.size;
        if (bytes > RETURN_PHOTO_MAX_BATCH_BYTES) {
          return errorResponse(`本次上传图片不能超过 ${RETURN_PHOTO_MAX_BATCH_LABEL}`, 413);
        }
        if (file.size === 0 || !await isPhoto(file)) {
          return errorResponse("请选择有效的 JPG、PNG 或 WebP 图片", 400);
        }
      }
      updates.push({ ...edit, files });
    }
    const updatedCounts = new Map(updates.map((update) => [update.slot, update.keep.length + update.files.length]));
    const counts = current.slots.map((slot, index) => updatedCounts.get(index) ?? slot.photos.length);
    const missing = current.slots.find((slot, index) => slot.required && slot.editable && counts[index] === 0);
    if (missing) return errorResponse(`请添加必传项「${missing.title}」的照片`, 400);
    if (!counts.some(Boolean)) return errorResponse("请至少保留或添加一张实拍图", 400);

    const result = await saveMaiyatianReturnPhotos(current, order.sourceId, updates);
    if (result.status === "busy") return errorResponse("这笔订单正在提交返图，请稍后刷新状态", 409, true);
    if (result.status === "stale") return errorResponse("返图状态已变化，请刷新后重试", 409, true);
    if (result.status === "unconfirmed") {
      return errorResponse("暂时无法确认麦芽田是否已收图，请先刷新查看返图状态", 502, true);
    }
    return NextResponse.json({ submitted: true, view: result.view }, { headers: privateHeaders });
  } catch (error) {
    return errorResponse((error as Error).message || "提交实拍返图失败", 502);
  }
}
