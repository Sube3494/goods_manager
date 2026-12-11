"use client";

import Link from "next/link";
import { Loader2, ShieldAlert } from "lucide-react";
import { UserManager } from "@/components/Admin/UserManager";
import { useUser } from "@/hooks/useUser";
import { canAccessAnyMemberOrderTab, hasAdminAccess, SessionUser } from "@/lib/permissions";

export default function MembersPage() {
  const { user, isLoading: isUserLoading } = useUser();
  const sessionUser = user as SessionUser | null;
  const canAccessMembersCenter =
    hasAdminAccess(sessionUser, "members:read") ||
    hasAdminAccess(sessionUser, "members:manage") ||
    hasAdminAccess(sessionUser, "members:status") ||
    canAccessAnyMemberOrderTab(sessionUser) ||
    hasAdminAccess(sessionUser, "members:libraries") ||
    hasAdminAccess(sessionUser, "whitelist:manage");

  if (isUserLoading) {
    return (
      <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-3 text-muted-foreground">
        <Loader2 className="animate-spin text-foreground/70" size={30} />
        <p className="text-xs font-semibold">正在核验访问权限...</p>
      </div>
    );
  }

  if (!canAccessMembersCenter) {
    return (
      <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-5 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-500/10 text-rose-500">
          <ShieldAlert size={30} />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-black tracking-tight text-foreground">访问受限</h2>
          <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
            当前账号暂无成员与准入管理权限，无法进入该页面。
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-6 text-xs font-black text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
        >
          返回概览
        </Link>
      </div>
    );
  }

  return (
    <div className="text-foreground">
      <UserManager />
    </div>
  );
}
