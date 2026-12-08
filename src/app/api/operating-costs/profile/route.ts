import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthorizedUser } from "@/lib/auth";
import { normalizeOperatingCostShopName } from "@/lib/operatingCosts";
import { saveStoredOperatingCostProfile } from "@/lib/operatingCostsStore";

function getOperatingCostProfileClient() {
  return (prisma as unknown as Record<string, any>).operatingCostProfile;
}

function isOptionalDateKey(value: unknown): value is string | null | undefined {
  if (value == null) return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function POST(request: Request) {
  try {
    const user = await getAuthorizedUser("operating-costs:manage");
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const shopName = normalizeOperatingCostShopName(body?.shopName);
    const monthlyRent = Math.max(0, Number(body?.monthlyRent) || 0);
    const monthlyLabor = Math.max(0, Number(body?.monthlyLabor) || 0);
    if (!shopName) {
      return NextResponse.json({ error: "Missing shop name" }, { status: 400 });
    }
    const rentStartDate = body.rentStartDate === "" ? null : body.rentStartDate;
    if (!isOptionalDateKey(rentStartDate)) {
      return NextResponse.json({ error: "始租日期无效" }, { status: 400 });
    }
    const laborStartDate = body.laborStartDate === "" ? null : body.laborStartDate;
    if (!isOptionalDateKey(laborStartDate)) {
      return NextResponse.json({ error: "人工开始日期无效" }, { status: 400 });
    }

    const profileData = { shopName, monthlyRent, rentStartDate, monthlyLabor, laborStartDate, allocationBaseDays: 30 };
    const operatingCostProfileClient = getOperatingCostProfileClient();
    if (!operatingCostProfileClient) {
      const profile = await saveStoredOperatingCostProfile({
        userId: user.id,
        ...profileData,
      });
      return NextResponse.json(profile);
    }

    const profile = await operatingCostProfileClient.upsert({
      where: {
        userId_shopName: {
          userId: user.id,
          shopName,
        },
      },
      update: profileData,
      create: {
        userId: user.id,
        ...profileData,
      },
    });

    return NextResponse.json(profile);
  } catch (error) {
    console.error("Failed to save operating cost profile:", error);
    return NextResponse.json({ error: "Failed to save operating cost profile" }, { status: 500 });
  }
}
