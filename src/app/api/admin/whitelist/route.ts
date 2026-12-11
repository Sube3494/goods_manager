import { canViewMemberData, isMemberDataHidden } from "@/lib/memberDataVisibility";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import prisma from "@/lib/prisma";
import { getAuthorizedAdmin, getAuthorizedAdminAny, getOnlineDeviceCutoff } from "@/lib/auth";
import { sendInvitationEmail } from "@/lib/email";
import { getRequestOrigin } from "@/lib/utils";
import { normalizeAutoPickIntegrationConfig } from "@/lib/autoPickOrders";
import { calculateMemberPermissionWeight, hasAdminAccess, ROLE_TEMPLATES, TEMPLATE_LABELS } from "@/lib/permissions";

/**
 * GET /api/admin/whitelist - List all whitelisted emails and invitations
 */
export async function GET() {
  const session = await getAuthorizedAdminAny(
    "members:read",
    "whitelist:manage",
    "members:manage",
    "members:status",
    "members:orders:leaderboard",
    "members:libraries"
  );
  
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const canViewRoleInfo = hasAdminAccess(session, "roles:manage");

  try {
    const onlineCutoff = getOnlineDeviceCutoff();
    const whitelist = canViewRoleInfo
      ? await prisma.emailWhitelist.findMany({
          orderBy: { createdAt: "desc" },
          include: { roleProfile: true },
        })
      : await prisma.emailWhitelist.findMany({
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            email: true,
            remark: true,
            createdAt: true,
            updatedAt: true,
          },
        });

    const invitations = await prisma.invitation.findMany({
        where: { usedAt: null, expiresAt: { gt: new Date() } }
    });

    const users = await prisma.user.findMany({
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          createdAt: true,
          lastActiveAt: true,
          permissions: true,
          ...(canViewRoleInfo ? { roleProfileId: true, roleProfile: true } : {}),
          isInternal: true,
          accessibleLibraries: { select: { id: true, name: true } },
          deviceSessions: {
            where: { endedAt: null, lastSeenAt: { gte: onlineCutoff } },
            orderBy: { lastSeenAt: "desc" },
            take: 5,
            select: {
              id: true,
              deviceType: true,
              deviceLabel: true,
              browser: true,
              os: true,
              lastSeenAt: true,
            },
          },
        },
    });

    const buildUserWithConfig = (userRecord: typeof users[number] | undefined) => {
        let userWithConfig = null;
        if (userRecord) {
            const {
              role: memberRole,
              permissions: memberPermissions,
              roleProfileId: memberRoleProfileId,
              roleProfile: memberRoleProfile,
              ...visibleUser
            } = userRecord;
            const rawPermissions = memberPermissions && typeof memberPermissions === "object" ? memberPermissions as Record<string, unknown> : {};
            const autoPickConfig = normalizeAutoPickIntegrationConfig(rawPermissions.autoPickIntegration);
            const activeCookies = (autoPickConfig.maiyatianCookies || []).filter((c) => c.enabled && c.cookie.trim());
            const hasMaiyatianCookie = activeCookies.length > 0 || Boolean(String(autoPickConfig.maiyatianCookie || "").trim());
            const maiyatianCookieCount = activeCookies.length > 0 ? activeCookies.length : (hasMaiyatianCookie ? 1 : 0);
            // Bind browser detection results to the credentials that were checked.
            const maiyatianCookieVersion = createHash("sha256")
                .update(JSON.stringify(activeCookies.length > 0
                    ? activeCookies.map((account) => account.cookie)
                    : hasMaiyatianCookie ? [autoPickConfig.maiyatianCookie] : []))
                .digest("hex");
            userWithConfig = {
                ...visibleUser,
                ...(canViewRoleInfo
                  ? {
                      role: memberRole,
                      roleProfileId: memberRoleProfileId,
                      roleProfile: memberRoleProfile,
                      permissions: Object.fromEntries(Object.entries(rawPermissions).filter(([key]) => key !== "autoPickIntegration")),
                    }
                  : { canManageAccount: memberRole !== "SUPER_ADMIN" }),
                dataHidden: isMemberDataHidden(userRecord.permissions),
                canViewData: canViewMemberData(session, userRecord.id, userRecord.permissions),
                hasMaiyatianCookie,
                maiyatianCookieCount,
                maiyatianCookieVersion,
            };
        }
        return userWithConfig;
    };

    const whitelistEmails = new Set(whitelist.map((entry) => entry.email.toLowerCase()));

    // Join data in-memory
    const combined = whitelist.map(entry => {
        const entryEmail = entry.email.toLowerCase();
        const invitation = invitations.find(i => i.email.toLowerCase() === entryEmail);
        const userRecord = users.find(u => u.email.toLowerCase() === entryEmail);

        return {
            ...entry,
            remark: !canViewRoleInfo && entry.remark === "系统超级管理员" ? null : entry.remark,
            invitationToken: invitation?.token || null,
            invitationExpiresAt: invitation?.expiresAt || null,
            user: buildUserWithConfig(userRecord)
        };
    });

    const userOnlyEntries = users
      .filter((user) => !whitelistEmails.has(user.email.toLowerCase()))
      .map((user) => ({
        id: `user:${user.id}`,
        email: user.email,
        remark: null,
        ...(canViewRoleInfo ? { roleProfileId: user.roleProfileId, roleProfile: user.roleProfile } : {}),
        invitationToken: null,
        invitationExpiresAt: null,
        user: buildUserWithConfig(user),
        createdAt: user.createdAt,
      }));

    const allRoles = canViewRoleInfo ? await prisma.roleProfile.findMany() : [];

    const getRegisteredTime = (entry: (typeof combined)[number] | (typeof userOnlyEntries)[number]) => {
      const timeStr = entry.user?.createdAt || entry.createdAt;
      if (!timeStr) return 0;
      const time = new Date(timeStr).getTime();
      return Number.isNaN(time) ? 0 : time;
    };

    const sortedEntries = [...userOnlyEntries, ...combined].sort((a, b) => {
      if (canViewRoleInfo) {
        const weightDiff =
          calculateMemberPermissionWeight(b, allRoles) -
          calculateMemberPermissionWeight(a, allRoles);
        if (weightDiff !== 0) return weightDiff;
      }
      const timeDiff = getRegisteredTime(b) - getRegisteredTime(a);
      if (timeDiff !== 0) return timeDiff;
      return a.email.localeCompare(b.email);
    });

    const visibleEntries = sortedEntries
      .filter((entry) => entry.user?.canViewData !== false);
    return NextResponse.json(visibleEntries, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to fetch whitelist:", error);
    return NextResponse.json({ error: "Failed to fetch whitelist" }, { status: 500 });
  }
}

/**
 * POST /api/admin/whitelist - Add to whitelist and create Invitation
 */
export async function POST(request: Request) {
  const session = await getAuthorizedAdmin("whitelist:manage");
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { email: rawEmail, roleProfileId, remark } = await request.json();
    const canAssignRoles = hasAdminAccess(session, "roles:manage");
    if (!canAssignRoles && roleProfileId !== undefined) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const email = rawEmail?.toLowerCase().trim();

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    // Use transaction to create both whitelist entry and an invitation token
    const result = await prisma.$transaction(async (tx) => {
        let assignedRoleProfileId = roleProfileId || null;
        if (!canAssignRoles) {
            const roleName = TEMPLATE_LABELS.BASIC_VISITOR;
            const defaultRole = await tx.roleProfile.upsert({
                where: { name: roleName },
                update: {},
                create: {
                    name: roleName,
                    description: `内置系统角色: ${roleName}`,
                    permissions: ROLE_TEMPLATES.BASIC_VISITOR,
                    isSystem: true,
                },
                select: { id: true },
            });
            assignedRoleProfileId = defaultRole.id;
        }

        // Find existing user first
        const existingUser = await tx.user.findUnique({
            where: { email },
            select: { status: true }
        });

        const entry = await tx.emailWhitelist.upsert({
            where: { email },
            update: {
                roleProfileId: canAssignRoles ? assignedRoleProfileId : undefined,
                remark: remark !== undefined ? (String(remark).trim() || null) : undefined,
            },
            create: {
                email,
                roleProfileId: assignedRoleProfileId,
                remark: remark ? String(remark).trim() : null,
            },
        });

        // If user is already registered and active, we don't need a new invitation token
        if (existingUser && existingUser.status === 'ACTIVE') {
            return { ...entry, alreadyActive: true };
        }

        // Create or refresh an Invitation
        await tx.invitation.deleteMany({
            where: { email, usedAt: null }
        });

        const invitation = await tx.invitation.create({
            data: {
                email,
                roleProfileId: entry.roleProfileId,
                inviterId: session.id,
                expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
            }
        });

        return { ...entry, invitationToken: invitation.token };
    });

    // 只有非活跃用户才发送邮件通知
    const { alreadyActive, invitationToken } = result as { alreadyActive?: boolean; invitationToken?: string };

    if (!alreadyActive && invitationToken) {
        const origin = getRequestOrigin(request);
        const safeEmail = email || "";
        const encodedEmail = encodeURIComponent(safeEmail);
        const inviteUrl = `${origin}/login?email=${encodedEmail}&token=${invitationToken}`;
        
        sendInvitationEmail(email, inviteUrl).catch(err => {
            console.error("Failed to send invitation email background:", err);
        });
    }

    return NextResponse.json(canAssignRoles ? result : { success: true, alreadyActive: Boolean(alreadyActive) });
  } catch (error) {
    console.error("Failed to update whitelist and invitation:", error);
    return NextResponse.json({ error: "Failed to update whitelist" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await getAuthorizedAdminAny("whitelist:manage", "members:manage", "roles:manage");
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { email: rawEmail, emails, roleProfileId, remark } = await request.json();
    if (
      (roleProfileId !== undefined && !hasAdminAccess(session, "roles:manage")) ||
      (remark !== undefined && !hasAdminAccess(session, "members:manage") && !hasAdminAccess(session, "whitelist:manage"))
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const email = rawEmail?.toLowerCase().trim();
    const targetEmails = Array.from(new Set(
      [
        ...(email ? [email] : []),
        ...(Array.isArray(emails) ? emails : []),
      ]
        .map((item) => String(item || "").trim().toLowerCase())
        .filter(Boolean)
    ));

    if (targetEmails.length === 0) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    if (roleProfileId !== undefined) {
      const protectedUser = await prisma.user.findFirst({
        where: { email: { in: targetEmails }, role: "SUPER_ADMIN" },
        select: { id: true },
      });
      if (protectedUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (targetEmails.length === 1 && remark !== undefined && roleProfileId === undefined) {
      const updated = await prisma.emailWhitelist.update({
        where: { email: targetEmails[0] },
        data: {
          remark: String(remark).trim() || null,
        },
      });

      return NextResponse.json({
        email: updated.email,
        remark: updated.remark,
        updatedAt: updated.updatedAt,
      });
    }

    await prisma.$transaction(async (tx) => {
      if (roleProfileId !== undefined || remark !== undefined) {
        await tx.emailWhitelist.updateMany({
          where: { email: { in: targetEmails } },
          data: {
            roleProfileId: roleProfileId !== undefined ? (roleProfileId || null) : undefined,
            remark: remark !== undefined ? (String(remark).trim() || null) : undefined,
          },
        });
      }

      if (roleProfileId !== undefined) {
        await tx.invitation.updateMany({
          where: { email: { in: targetEmails }, usedAt: null },
          data: { roleProfileId: roleProfileId || null },
        });
        await tx.user.updateMany({
          where: { email: { in: targetEmails }, role: { not: "SUPER_ADMIN" } },
          data: {
            roleProfileId: roleProfileId || null,
          },
        });
      }
    });

    return NextResponse.json({ success: true, count: targetEmails.length });
  } catch (error) {
    console.error("Failed to update whitelist entry:", error);
    return NextResponse.json({ error: "Failed to update whitelist entry" }, { status: 500 });
  }
}


/**
 * DELETE /api/admin/whitelist?email=...
 */
export async function DELETE(request: Request) {
  const session = await getAuthorizedAdmin("whitelist:manage");
  if (!session) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawEmail = searchParams.get("email");
    const email = rawEmail?.toLowerCase().trim();
    const body = request.headers.get("content-length") ? await request.json().catch(() => ({})) : {};
    const targetEmails = Array.from(new Set(
      [
        ...(email ? [email] : []),
        ...(Array.isArray((body as { emails?: unknown }).emails) ? (body as { emails: unknown[] }).emails : []),
      ]
        .map((item) => String(item || "").trim().toLowerCase())
        .filter(Boolean)
    ));

    if (targetEmails.length === 0) {
       return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const protectedUser = await prisma.user.findFirst({
      where: { email: { in: targetEmails }, role: "SUPER_ADMIN" },
      select: { id: true },
    });
    if (protectedUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // Transaction to ensure consistency
    await prisma.$transaction(async (tx) => {
        // 1. Delete whitelist entry
        await tx.emailWhitelist.deleteMany({
            where: { email: { in: targetEmails } }
        });

        // 2. Delete invitations
        await tx.invitation.deleteMany({
            where: { email: { in: targetEmails } }
        });

        // 3. Always try to delete matching user account to ensure complete removal
        await tx.user.deleteMany({
            where: {
              email: { in: targetEmails },
              role: { not: "SUPER_ADMIN" },
            }
        });
    });

    return NextResponse.json({ success: true, count: targetEmails.length });
  } catch (error) {
    console.error("Delete failed:", error);
    return NextResponse.json({ error: "Failed to delete" }, { status: 500 });
  }
}
