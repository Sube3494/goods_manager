import { NextResponse } from "next/server";
import { getAuthorizedUser } from "@/lib/auth";
import { formatLocalDate, parseAsShanghaiTime } from "@/lib/dateUtils";
import { mayReadMemberData } from "@/lib/memberDataVisibilityServer";
import { canAccessMemberOrderTab } from "@/lib/permissions";

export async function getMemberOrderReadScope(searchParams: URLSearchParams) {
  const memberView = searchParams.get("memberView");
  if (memberView === null) return null;
  if (memberView !== "today" && memberView !== "all") {
    return NextResponse.json({ error: "无效的麦芽田订单页面" }, { status: 400 });
  }

  const user = await getAuthorizedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canAccessMemberOrderTab(user, memberView)) {
    return NextResponse.json({ error: "无权查看该麦芽田页面" }, { status: 403 });
  }

  const userId = searchParams.get("userId")?.trim() || user.id;
  if (!await mayReadMemberData(user, userId)) {
    return NextResponse.json({ error: "该成员数据已隐藏" }, { status: 403 });
  }

  if (memberView === "all") return { userId };

  const today = formatLocalDate(new Date());
  return {
    userId,
    orderTime: { gte: parseAsShanghaiTime(today), lte: parseAsShanghaiTime(`${today} 23:59:59.999`) },
  };
}
