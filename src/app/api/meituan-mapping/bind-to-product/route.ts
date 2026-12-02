import { NextRequest, NextResponse } from "next/server";
import { getAuthorizedUser } from "@/lib/auth";
import { MeituanMappingService } from "@/services/meituanMappingService";

export async function POST(req: NextRequest) {
  try {
    const user = await getAuthorizedUser("product:read");
    if (!user) {
      return NextResponse.json({ error: "未授权或权限不足" }, { status: 401 });
    }

    const body = await req.json();
    const { batchId, productId, meituanSkuId, meituanSpuId, meituanName, meituanSpec } = body;
    if (typeof batchId !== "string" || !batchId.trim() || batchId.trim() === "ALL") {
      return NextResponse.json({ error: "请选择一份美团导入文件" }, { status: 400 });
    }

    if (!productId || typeof meituanSkuId !== "string" || !meituanSkuId) {
      return NextResponse.json(
        { error: "缺少必要参数 productId 或 meituanSkuId" },
        { status: 400 }
      );
    }

    const mapping = await MeituanMappingService.bindMeituanToProduct({
      userId: user.id,
      batchId: batchId.trim(),
      productId,
      meituanSkuId,
      meituanSpuId,
      meituanName,
      meituanSpec,
    });

    if (!mapping) {
      return NextResponse.json({ error: "只能配对当前导入文件中的美团商品 ID" }, { status: 400 });
    }
    return NextResponse.json({ success: true, mapping });
  } catch (error: any) {
    console.error("POST /api/meituan-mapping/bind-to-product 失败:", error);
    return NextResponse.json(
      { error: error.message || "关联美团商品失败" },
      { status: 500 }
    );
  }
}
