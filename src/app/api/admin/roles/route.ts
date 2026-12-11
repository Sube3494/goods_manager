import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getAuthorizedUserAny } from "@/lib/auth";
import { hasPermission, normalizePermissionMap, ROLE_TEMPLATES, TEMPLATE_LABELS } from "@/lib/permissions";

// 获取所有角色
export async function GET() {
  try {
    const session = await getAuthorizedUserAny("roles:manage");
    if (!session) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const templateNames = Object.keys(ROLE_TEMPLATES).map((key) => TEMPLATE_LABELS[key] || key);

    // 只补齐缺失的内置角色。不要在读取角色列表时覆盖已保存权限，
    // 否则用户刚调整过的系统角色会在下一次拉取时被模板重写。
    for (const [key, permissions] of Object.entries(ROLE_TEMPLATES)) {
      const name = TEMPLATE_LABELS[key] || key;
      await prisma.roleProfile.upsert({
        where: { name },
        update: {},
        create: {
          name,
          description: `内置系统角色: ${name}`,
          permissions,
          isSystem: true
        }
      });
    }

    // 清理已经从代码中移除、且未绑定成员的旧系统角色
    await prisma.roleProfile.deleteMany({
      where: {
        isSystem: true,
        name: { notIn: templateNames },
        users: { none: {} },
      },
    });

    const roles = await prisma.roleProfile.findMany({
      orderBy: { createdAt: "asc" },
      include: {
        _count: {
          select: { users: true }
        }
      }
    });

    return NextResponse.json(roles);
  } catch (error) {
    console.error("Failed to fetch roles:", error);
    return NextResponse.json({ error: "Failed to fetch roles" }, { status: 500 });
  }
}

// 创建新角色
export async function POST(request: Request) {
  try {
    const session = await getAuthorizedUserAny("roles:manage", "roles:create");
    if (!session) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { name, description, permissions } = body;

    if (!name) {
      return NextResponse.json({ error: "Role name is required" }, { status: 400 });
    }

    // 检查名称是否冲突
    const existing = await prisma.roleProfile.findUnique({ where: { name } });
    if (existing) {
      return NextResponse.json({ error: `角色名称 "${name}" 已存在` }, { status: 400 });
    }

    const role = await prisma.roleProfile.create({
      data: {
        name,
        description,
        permissions: normalizePermissionMap(permissions),
        isSystem: false
      }
    });

    return NextResponse.json(role);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
       return NextResponse.json({ error: "角色名称已存在" }, { status: 400 });
    }
    console.error("Failed to create role:", error);
    return NextResponse.json({ error: "Failed to create role" }, { status: 500 });
  }
}

// 更新角色
export async function PUT(request: Request) {
  try {
    const session = await getAuthorizedUserAny("roles:manage", "roles:update");
    if (!session) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await request.json();
    const { id, name, description, permissions } = body;

    if (!id) {
       return NextResponse.json({ error: "Role ID is required" }, { status: 400 });
    }

    const current = await prisma.roleProfile.findUnique({ where: { id } });
    if (!current) {
       return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    // 如果修改了名称，检查新名称是否冲突
    if (name && name !== current.name) {
      const existing = await prisma.roleProfile.findUnique({ where: { name } });
      if (existing) {
        return NextResponse.json({ error: `角色名称 "${name}" 已被占用` }, { status: 400 });
      }
    }

    const role = await prisma.roleProfile.update({
      where: { id },
      data: {
        name: name || undefined,
        description,
        permissions: permissions ? normalizePermissionMap(permissions) : undefined,
      }
    });

    return NextResponse.json(role);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
       return NextResponse.json({ error: "角色名称已存在" }, { status: 400 });
    }
    console.error("Failed to update role:", error);
    return NextResponse.json({ error: "Failed to update role" }, { status: 500 });
  }
}

// 删除角色
export async function DELETE(request: Request) {
  try {
    const session = await getAuthorizedUserAny("roles:manage", "roles:delete");
    if (!session) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!hasPermission(session, "roles:delete")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Role ID is required" }, { status: 400 });
    }

    const role = await prisma.roleProfile.findUnique({
        where: { id },
        include: { _count: { select: { users: true } } }
    });

    if (!role) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }


    if (role._count.users > 0) {
      return NextResponse.json({ error: "Cannot delete role while it has active users" }, { status: 400 });
    }

    await prisma.roleProfile.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete role:", error);
    return NextResponse.json({ error: "Failed to delete role" }, { status: 500 });
  }
}
