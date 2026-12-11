"use client";

import { useState, useEffect, useCallback, useMemo, forwardRef, useImperativeHandle } from "react";
import {
  BadgeCheck,
  Check,
  ChevronRight,
  Copy,
  Edit2,
  Eye,
  Info,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/CustomSelect";
import {
  PAGE_PERMISSION_TREE,
  PagePermissionGroup,
  PagePermissionNode,
  expandSetupPurchasePermissions,
} from "@/lib/permissions";
import { useToast } from "@/components/ui/Toast";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

export interface RoleManagerHandle {
  openCreateModal: () => void;
}

interface RoleProfile {
  id: string;
  name: string;
  description: string | null;
  permissions: Record<string, boolean>;
  isSystem: boolean;
  _count?: { users: number };
}

type PermissionStats = {
  enabledPages: number;
  totalPages: number;
  enabledActions: number;
  totalActions: number;
};

type RoleFilterType = "all" | "system" | "custom";

const firstGroup = PAGE_PERMISSION_TREE[0];
const firstPage = firstGroup.pages[0];

function getPageKeys(page: PagePermissionNode) {
  return [page.accessKey, ...page.actions.map((action) => action.key)];
}

function formatPageAccessSummary(enabled: boolean, actionCount: number, totalActions: number) {
  const accessText = enabled ? "可访问" : "未开放";
  if (totalActions === 0) {
    return `${accessText} · 仅页面访问`;
  }
  return `${accessText} · ${actionCount}/${totalActions} 项操作`;
}

function getPermissionStats(permissions: Record<string, boolean> | undefined): PermissionStats {
  return PAGE_PERMISSION_TREE.reduce<PermissionStats>(
    (stats, group) => {
      group.pages.forEach((page) => {
        stats.totalPages += 1;
        stats.totalActions += page.actions.length;
        if (permissions?.[page.accessKey]) stats.enabledPages += 1;
        stats.enabledActions += page.actions.filter((action) => permissions?.[action.key]).length;
      });
      return stats;
    },
    { enabledPages: 0, totalPages: 0, enabledActions: 0, totalActions: 0 }
  );
}

function getGroupStats(group: PagePermissionGroup, permissions: Record<string, boolean> | undefined): PermissionStats {
  return group.pages.reduce<PermissionStats>(
    (stats, page) => {
      stats.totalPages += 1;
      stats.totalActions += page.actions.length;
      if (permissions?.[page.accessKey]) stats.enabledPages += 1;
      stats.enabledActions += page.actions.filter((action) => permissions?.[action.key]).length;
      return stats;
    },
    { enabledPages: 0, totalPages: 0, enabledActions: 0, totalActions: 0 }
  );
}

function findPage(groupKey: string, pageKey: string) {
  const group = PAGE_PERMISSION_TREE.find((item) => item.key === groupKey) || firstGroup;
  const page = group.pages.find((item) => item.key === pageKey) || group.pages[0] || firstPage;
  return { group, page };
}

function SwitchMark({ checked }: { checked: boolean }) {
  return (
    <span
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 rounded-full border transition-colors",
        checked
          ? "border-foreground bg-foreground dark:border-white dark:bg-white"
          : "border-black/15 bg-black/[0.07] dark:border-white/15 dark:bg-white/[0.08]"
      )}
    >
      <span
        className={cn(
          "absolute left-0.5 top-0.5 h-4.5 w-4.5 rounded-full transition-transform",
          checked ? "translate-x-4 bg-background dark:bg-black" : "bg-muted-foreground/70"
        )}
      />
    </span>
  );
}

export const RoleManager = forwardRef<RoleManagerHandle>((_props, ref) => {
  const [roles, setRoles] = useState<RoleProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [roleToDelete, setRoleToDelete] = useState<string | null>(null);
  const [editingRole, setEditingRole] = useState<Partial<RoleProfile> | null>(null);
  const [templateRoleId, setTemplateRoleId] = useState("");
  const [activeGroupKey, setActiveGroupKey] = useState(firstGroup.key);
  const [activePageKey, setActivePageKey] = useState(firstPage.key);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<RoleFilterType>("all");
  const [permSearch, setPermSearch] = useState("");
  const { showToast } = useToast();

  const resetEditorPosition = () => {
    setActiveGroupKey(firstGroup.key);
    setActivePageKey(firstPage.key);
    setPermSearch("");
  };

  const openCreateModal = () => {
    setEditingRole({ name: "", description: "", permissions: {} });
    setTemplateRoleId("");
    resetEditorPosition();
  };

  const cloneRoleAsNew = (role: RoleProfile) => {
    setTemplateRoleId(role.id);
    setEditingRole({
      name: `${role.name} 副本`,
      description: role.description || "",
      permissions: { ...role.permissions },
      isSystem: false,
    });
    resetEditorPosition();
  };

  useImperativeHandle(ref, () => ({ openCreateModal }));

  const fetchRoles = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      try {
        const res = await fetch("/api/admin/roles");
        if (res.ok) {
          const data: RoleProfile[] = await res.json();
          setRoles(data.map((role) => ({ ...role, permissions: expandSetupPurchasePermissions(role.permissions) })));
        }
      } catch {
        showToast("获取角色列表失败", "error");
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void fetchRoles(false);
  }, [fetchRoles]);

  useEffect(() => {
    if (!editingRole) return;

    const originalOverflow = document.body.style.overflow;
    const originalOverscrollBehavior = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSaving) {
        setEditingRole(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.overscrollBehavior = originalOverscrollBehavior;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [editingRole, isSaving]);

  const handleSave = async () => {
    if (!editingRole?.name?.trim()) {
      showToast("角色名称不能为空", "error");
      return;
    }

    setIsSaving(true);
    try {
      const method = editingRole.id ? "PUT" : "POST";
      const res = await fetch("/api/admin/roles", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...editingRole,
          name: editingRole.name.trim(),
          description: editingRole.description?.trim() || "",
        }),
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        showToast(error.error || "操作失败", "error");
        return;
      }

      showToast(editingRole.id ? "角色权限已更新" : "新角色创建成功", "success");
      setEditingRole(null);
      await fetchRoles(true);
    } catch {
      showToast("请求失败", "error");
    } finally {
      setIsSaving(false);
    }
  };

  const openRole = (role: RoleProfile) => {
    setTemplateRoleId("");
    setEditingRole(role);
    resetEditorPosition();
  };

  const selectRoleTemplate = (roleId: string) => {
    const role = roles.find((item) => item.id === roleId);
    if (role) cloneRoleAsNew(role);
  };

  const updatePermissions = (updater: (permissions: Record<string, boolean>) => Record<string, boolean>) => {
    if (!editingRole || editingRole.isSystem) return;
    setEditingRole({
      ...editingRole,
      permissions: updater({ ...(editingRole.permissions || {}) }),
    });
  };

  const togglePageAccess = (page: PagePermissionNode) => {
    updatePermissions((permissions) => {
      const nextValue = !permissions[page.accessKey];
      permissions[page.accessKey] = nextValue;
      if (nextValue && page.key === "setup_purchases") {
        page.actions.forEach((action) => {
          if (permissions[action.key] === undefined) permissions[action.key] = false;
        });
      }
      if (!nextValue) {
        page.actions.forEach((action) => {
          permissions[action.key] = false;
        });
      }
      return permissions;
    });
  };

  const toggleAction = (page: PagePermissionNode, actionKey: string) => {
    updatePermissions((permissions) => {
      const nextValue = !permissions[actionKey];
      if (page.key === "setup_purchases") {
        page.actions.forEach((action) => {
          if (permissions[action.key] === undefined) permissions[action.key] = false;
        });
      }
      permissions[actionKey] = nextValue;
      if (nextValue) {
        permissions[page.accessKey] = true;
      }
      return permissions;
    });
  };

  const setPageAll = (page: PagePermissionNode, nextValue: boolean) => {
    updatePermissions((permissions) => {
      getPageKeys(page).forEach((key) => {
        permissions[key] = nextValue;
      });
      return permissions;
    });
  };

  const setGroupAll = (group: PagePermissionGroup, nextValue: boolean) => {
    updatePermissions((permissions) => {
      group.pages.forEach((page) => {
        getPageKeys(page).forEach((key) => {
          permissions[key] = nextValue;
        });
      });
      return permissions;
    });
  };

  const confirmDelete = async () => {
    if (!roleToDelete) return;

    try {
      const res = await fetch(`/api/admin/roles?id=${roleToDelete}`, { method: "DELETE" });
      if (res.ok) {
        showToast("角色已移除", "success");
        await fetchRoles(true);
      } else {
        showToast("删除失败", "error");
      }
    } catch {
      showToast("删除失败", "error");
    } finally {
      setRoleToDelete(null);
    }
  };

  const summary = useMemo(() => {
    let systemCount = 0;
    let customCount = 0;
    let assignedUsers = 0;
    for (const role of roles) {
      if (role.isSystem) systemCount += 1;
      else customCount += 1;
      assignedUsers += role._count?.users || 0;
    }
    return {
      total: roles.length,
      systemCount,
      customCount,
      assignedUsers,
    };
  }, [roles]);

  const filteredRoles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roles.filter((role) => {
      if (filterType === "system" && !role.isSystem) return false;
      if (filterType === "custom" && role.isSystem) return false;
      if (!q) return true;
      return (
        role.name.toLowerCase().includes(q) ||
        (role.description || "").toLowerCase().includes(q)
      );
    });
  }, [roles, filterType, searchQuery]);

  const { group: activeGroup, page: activePage } = findPage(activeGroupKey, activePageKey);
  const displayedPermissions = editingRole?.permissions || {};
  const activeStats = getPermissionStats(displayedPermissions);
  const activeGroupStats = getGroupStats(activeGroup, displayedPermissions);
  const activeGroupAllEnabled =
    activeGroupStats.totalPages > 0 &&
    activeGroupStats.enabledPages === activeGroupStats.totalPages &&
    activeGroupStats.enabledActions === activeGroupStats.totalActions;
  const activePageEnabled = !!editingRole?.permissions?.[activePage.accessKey];
  const activePageActionCount = activePage.actions.filter((action) => displayedPermissions[action.key]).length;
  const activePageTotal = getPageKeys(activePage).length;
  const activePageSelected = Number(activePageEnabled) + activePageActionCount;

  const displayedPages = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    if (!q) {
      return activeGroup.pages.map((page) => ({ groupKey: activeGroup.key, groupLabel: activeGroup.label, page }));
    }
    const matched: { groupKey: string; groupLabel: string; page: PagePermissionNode }[] = [];
    for (const group of PAGE_PERMISSION_TREE) {
      for (const page of group.pages) {
        const hitPage =
          page.label.toLowerCase().includes(q) ||
          page.description.toLowerCase().includes(q) ||
          page.accessKey.toLowerCase().includes(q) ||
          group.label.toLowerCase().includes(q);
        const hitAction = page.actions.some(
          (a) => a.label.toLowerCase().includes(q) || a.key.toLowerCase().includes(q)
        );
        if (hitPage || hitAction) {
          matched.push({ groupKey: group.key, groupLabel: group.label, page });
        }
      }
    }
    return matched;
  }, [activeGroup, permSearch]);

  return (
    <div className="w-full min-w-0 space-y-5 pb-12">
      {/* 1. 统一无图标大标题与操作区 */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center justify-between gap-3 sm:block">
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">角色管理</h1>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black sm:hidden"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>新建角色</span>
            </button>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
            定义岗位权限模板并细分页面访问与操作颗粒度，绑定成员后即时生效
          </p>
        </div>

        <div className="hidden items-center gap-2 shrink-0 sm:flex">
          <button
            type="button"
            onClick={() => { void fetchRoles(true); }}
            disabled={isRefreshing}
            title="刷新角色列表"
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-black/10 bg-white text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground disabled:opacity-50 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10"
          >
            <RefreshCw size={15} className={cn(isRefreshing && "animate-spin")} />
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
          >
            <Plus size={16} strokeWidth={2.5} />
            <span>创建新角色</span>
          </button>
        </div>
      </div>

      {/* 2. 紧凑角色概况条（支持一键联动筛选） */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => setFilterType("all")}
          className={cn(
            "rounded-[22px] border p-4 text-left transition-colors cursor-pointer",
            filterType === "all"
              ? "border-foreground/25 bg-white dark:border-white/25 dark:bg-[#111622]"
              : "border-black/[0.08] bg-white hover:bg-black/[0.015] dark:border-white/[0.08] dark:bg-[#111622] dark:hover:bg-white/[0.03]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted-foreground">全部角色</span>
            <Shield size={14} className="text-muted-foreground/70" />
          </div>
          <div className="mt-2 font-mono text-2xl font-black tabular-nums text-foreground">{summary.total}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">系统模板与自定义岗位总计</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterType(filterType === "system" ? "all" : "system")}
          className={cn(
            "rounded-[22px] border p-4 text-left transition-colors cursor-pointer",
            filterType === "system"
              ? "border-amber-500/45 bg-amber-500/[0.06] dark:bg-amber-500/[0.09]"
              : "border-black/[0.08] bg-white hover:bg-black/[0.015] dark:border-white/[0.08] dark:bg-[#111622] dark:hover:bg-white/[0.03]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted-foreground">系统内置</span>
            <span className="h-2 w-2 rounded-full bg-amber-500" />
          </div>
          <div className="mt-2 font-mono text-2xl font-black tabular-nums text-amber-600 dark:text-amber-400">
            {summary.systemCount}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">安全只读 · 可克隆定制</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterType(filterType === "custom" ? "all" : "custom")}
          className={cn(
            "rounded-[22px] border p-4 text-left transition-colors cursor-pointer",
            filterType === "custom"
              ? "border-sky-500/45 bg-sky-500/[0.06] dark:bg-sky-500/[0.09]"
              : "border-black/[0.08] bg-white hover:bg-black/[0.015] dark:border-white/[0.08] dark:bg-[#111622] dark:hover:bg-white/[0.03]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted-foreground">自定义角色</span>
            <span className="h-2 w-2 rounded-full bg-sky-500" />
          </div>
          <div className="mt-2 font-mono text-2xl font-black tabular-nums text-sky-600 dark:text-sky-400">
            {summary.customCount}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">按需增删与颗粒度微调</div>
        </button>

        <div className="rounded-[22px] border border-black/[0.08] bg-white p-4 dark:border-white/[0.08] dark:bg-[#111622]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-muted-foreground">已绑成员</span>
            <Users size={14} className="text-emerald-500" />
          </div>
          <div className="mt-2 font-mono text-2xl font-black tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.assignedUsers}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">当前已关联角色的账号数</div>
        </div>
      </div>

      {/* 3. 扁平直出搜索与类型分段栏（不套外框，无多余重置按钮） */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索角色名称或职能描述..."
            className="h-10 w-full rounded-full border border-black/10 bg-white pl-9.5 pr-9 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground/75 outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-[#111622]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="清空搜索"
              className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] p-1 dark:border-white/[0.08] dark:bg-white/[0.04] sm:inline-flex">
          {(
            [
              { id: "all", label: "全部", count: summary.total },
              { id: "system", label: "系统内置", count: summary.systemCount },
              { id: "custom", label: "自定义", count: summary.customCount },
            ] as const
          ).map((item) => {
            const isActive = filterType === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilterType(item.id)}
                className={cn(
                  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition-colors",
                  isActive
                    ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>{item.label}</span>
                <span
                  className={cn(
                    "font-mono text-[11px] tabular-nums",
                    isActive ? "opacity-80" : "text-muted-foreground/70"
                  )}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. 角色看板列表 */}
      {isLoading && roles.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-48 rounded-[24px] border border-black/[0.08] bg-white p-5 dark:border-white/[0.08] dark:bg-[#111622]"
            >
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-black/[0.05] dark:bg-white/[0.06]" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-28 rounded-full bg-black/[0.06] dark:bg-white/[0.07]" />
                  <div className="h-3 w-44 rounded-full bg-black/[0.04] dark:bg-white/[0.05]" />
                </div>
              </div>
              <div className="mt-6 h-1.5 w-full rounded-full bg-black/[0.05] dark:bg-white/[0.06]" />
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="h-14 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
                <div className="h-14 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
                <div className="h-14 rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredRoles.length === 0 ? (
        <div className="rounded-[24px] border border-black/[0.08] bg-white px-6 py-16 text-center dark:border-white/[0.08] dark:bg-[#111622]">
          <Shield size={28} className="mx-auto text-muted-foreground/35" />
          <div className="mt-3 text-sm font-black text-foreground">未找到匹配的角色</div>
          <div className="mt-1 text-xs text-muted-foreground">
            尝试切换筛选条件，或直接点击右上角创建新的岗位角色
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {filteredRoles.map((role) => {
            const stats = getPermissionStats(role.permissions);
            const coveragePct =
              stats.totalPages > 0 ? Math.round((stats.enabledPages / stats.totalPages) * 100) : 0;

            return (
              <div
                key={role.id}
                className="flex flex-col justify-between rounded-[24px] border border-black/[0.08] bg-white p-5 transition-colors hover:border-black/15 dark:border-white/[0.08] dark:bg-[#111622] dark:hover:border-white/15"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div
                        className={cn(
                          "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border",
                          role.isSystem
                            ? "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                        )}
                      >
                        <Shield size={17} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="truncate text-base font-black tracking-tight text-foreground">
                            {role.name}
                          </h3>
                          <span
                            className={cn(
                              "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-bold",
                              role.isSystem
                                ? "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                                : "border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                            )}
                          >
                            {role.isSystem ? "系统内置" : "自定义"}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 min-h-[32px] text-xs leading-relaxed text-muted-foreground">
                          {role.description || "暂无职能说明，可点击编辑补充适用岗位与权限边界。"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openRole(role)}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"
                        title={role.isSystem ? "查看内置角色权限" : "编辑角色权限"}
                        aria-label={role.isSystem ? "查看内置角色权限" : "编辑角色权限"}
                      >
                        {role.isSystem ? <Eye size={14} /> : <Edit2 size={14} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => cloneRoleAsNew(role)}
                        className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"
                        title="复制为新角色"
                        aria-label="复制为新角色"
                      >
                        <Copy size={14} />
                      </button>
                      {!role.isSystem && (
                        <button
                          type="button"
                          onClick={() => setRoleToDelete(role.id)}
                          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-rose-500/20 bg-rose-500/10 text-rose-500 transition-colors hover:bg-rose-500/20"
                          title="删除角色"
                          aria-label="删除角色"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 权限覆盖率条 */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span className="text-muted-foreground">页面覆盖率</span>
                      <span className="font-mono tabular-nums text-foreground">{coveragePct}%</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                      <div
                        className={cn(
                          "h-full rounded-full transition-[width] duration-300",
                          role.isSystem ? "bg-amber-500" : "bg-sky-500"
                        )}
                        style={{ width: `${coveragePct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* 紧凑三项统计槽 */}
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-2xl border border-black/[0.06] bg-black/[0.015] px-3 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
                    <div className="text-[10px] font-bold text-muted-foreground">成员</div>
                    <div className="mt-0.5 font-mono text-lg font-black tabular-nums text-foreground">
                      {role._count?.users || 0}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-black/[0.06] bg-black/[0.015] px-3 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
                    <div className="text-[10px] font-bold text-muted-foreground">页面</div>
                    <div className="mt-0.5 font-mono text-lg font-black tabular-nums text-foreground">
                      {stats.enabledPages}
                      <span className="text-xs font-semibold text-muted-foreground/70">/{stats.totalPages}</span>
                    </div>
                  </div>
                  <div className="rounded-2xl border border-black/[0.06] bg-black/[0.015] px-3 py-2.5 dark:border-white/[0.06] dark:bg-white/[0.02]">
                    <div className="text-[10px] font-bold text-muted-foreground">操作</div>
                    <div className="mt-0.5 font-mono text-lg font-black tabular-nums text-foreground">
                      {stats.enabledActions}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. 轻量单行说明提示 */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-black/[0.06] bg-black/[0.015] px-4 py-3 text-xs leading-relaxed text-muted-foreground dark:border-white/[0.07] dark:bg-white/[0.02]">
        <Info size={14} className="mt-0.5 shrink-0 text-sky-500" />
        <span>
          系统内置角色为只读标准模板，可点击卡片右上角“复制”快速克隆微调；修改自定义角色权限后，已绑定成员将立即按最新权限生效。
        </span>
      </div>

      {/* 6. 角色权限配置子弹窗 */}
      {typeof document !== "undefined" &&
        editingRole &&
        createPortal(
          <div className="fixed inset-0 z-99999 flex items-end justify-center p-2 sm:items-center sm:p-4 overscroll-none">
            <div
              className="absolute inset-0 bg-black/55"
              onClick={() => {
                if (!isSaving) setEditingRole(null);
              }}
            />
            <div className="relative z-10 flex h-[92dvh] max-h-[92dvh] min-h-0 w-full max-w-6xl flex-col overflow-hidden rounded-[24px] border border-black/10 bg-white shadow-2xl dark:border-white/12 dark:bg-[#111622] sm:h-[88dvh] sm:max-h-[88dvh] sm:rounded-[28px]">
              {/* 顶栏 */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.07] sm:px-6">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "hidden h-9 w-9 shrink-0 items-center justify-center rounded-full border sm:flex",
                      editingRole.isSystem
                        ? "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        : "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400"
                    )}
                  >
                    <Shield size={16} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-base sm:text-lg font-black tracking-tight text-foreground">
                        {editingRole.id
                          ? editingRole.isSystem
                            ? "查看系统角色"
                            : "编辑角色权限"
                          : "创建新角色"}
                      </h2>
                      {editingRole.isSystem && (
                        <span className="rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                          只读模板
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 hidden text-xs text-muted-foreground sm:block">
                      先决定角色可访问的功能页面，再按需勾选页面内具体操作权限
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!isSaving) setEditingRole(null);
                  }}
                  aria-label="关闭"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/10 text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"
                >
                  <X size={16} />
                </button>
              </div>

              {/* 三栏内容体 */}
              <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[270px_300px_minmax(0,1fr)] lg:overflow-hidden">
                {/* 桌面左栏：基础信息 + 分组导航 */}
                <aside className="hidden min-h-0 border-r border-black/[0.06] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.015] lg:flex lg:flex-col">
                  <div className="space-y-3 shrink-0">
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-muted-foreground">角色名称</span>
                      <input
                        value={editingRole.name || ""}
                        onChange={(e) => setEditingRole({ ...editingRole, name: e.target.value })}
                        disabled={editingRole.isSystem}
                        className="h-10 w-full rounded-full border border-black/10 bg-white px-4 text-sm font-bold text-foreground outline-none transition-colors focus:border-sky-500/50 disabled:opacity-55 dark:border-white/12 dark:bg-[#111622]"
                        placeholder="输入角色名称"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs font-bold text-muted-foreground">职能定位</span>
                      <input
                        value={editingRole.description || ""}
                        onChange={(e) => setEditingRole({ ...editingRole, description: e.target.value })}
                        disabled={editingRole.isSystem}
                        className="h-10 w-full rounded-full border border-black/10 bg-white px-4 text-xs sm:text-sm text-foreground outline-none transition-colors focus:border-sky-500/50 disabled:opacity-55 dark:border-white/12 dark:bg-[#111622]"
                        placeholder="适合哪类成员使用"
                      />
                    </label>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 shrink-0">
                    <div className="rounded-2xl border border-black/[0.07] bg-white px-3 py-2.5 dark:border-white/[0.07] dark:bg-[#111622]">
                      <div className="text-[10px] font-bold text-muted-foreground">开放页面</div>
                      <div className="mt-0.5 font-mono text-base font-black tabular-nums text-foreground">
                        {activeStats.enabledPages}/{activeStats.totalPages}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-black/[0.07] bg-white px-3 py-2.5 dark:border-white/[0.07] dark:bg-[#111622]">
                      <div className="text-[10px] font-bold text-muted-foreground">开放操作</div>
                      <div className="mt-0.5 font-mono text-base font-black tabular-nums text-foreground">
                        {activeStats.enabledActions}/{activeStats.totalActions}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 flex-1 space-y-1.5 overflow-y-auto custom-scrollbar pr-0.5">
                    {PAGE_PERMISSION_TREE.map((group) => {
                      const stats = getGroupStats(group, displayedPermissions);
                      const isActive = !permSearch.trim() && group.key === activeGroup.key;
                      return (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => {
                            setPermSearch("");
                            setActiveGroupKey(group.key);
                            setActivePageKey(group.pages[0]?.key || firstPage.key);
                          }}
                          className={cn(
                            "flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left transition-colors",
                            isActive
                              ? "border-foreground/25 bg-foreground text-background dark:border-white/25 dark:bg-white dark:text-black"
                              : "border-black/[0.07] bg-white text-foreground hover:bg-black/[0.03] dark:border-white/[0.07] dark:bg-[#111622] dark:hover:bg-white/[0.04]"
                          )}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-black">{group.label}</div>
                            <div
                              className={cn(
                                "mt-0.5 font-mono text-[11px] tabular-nums",
                                isActive ? "opacity-75" : "text-muted-foreground"
                              )}
                            >
                              {stats.enabledPages}/{stats.totalPages} 页面
                            </div>
                          </div>
                          <ChevronRight
                            size={14}
                            className={cn("shrink-0", isActive ? "opacity-90" : "text-muted-foreground/60")}
                          />
                        </button>
                      );
                    })}
                  </div>
                </aside>

                {/* 中栏：页面列表（移动端内嵌基础输入与操作开关） */}
                <section className="min-h-0 border-black/[0.06] p-4 dark:border-white/[0.07] lg:border-r lg:overflow-y-auto lg:custom-scrollbar">
                  {!editingRole.id && roles.length > 0 && (
                    <div className="mb-3.5 space-y-1.5">
                      <label className="block text-xs font-bold text-muted-foreground">
                        复制已有角色权限（可选）
                      </label>
                      <CustomSelect
                        value={templateRoleId}
                        onChange={selectRoleTemplate}
                        options={roles.map((role) => ({
                          value: role.id,
                          label: `${role.name}${role.isSystem ? " · 系统角色" : ""}`,
                        }))}
                        placeholder="选择角色模板"
                        searchable={roles.length >= 12}
                        className="h-10 w-full"
                        triggerClassName="h-full w-full rounded-xl border border-black/10 bg-white px-3 text-xs font-medium dark:border-white/12 dark:bg-[#111622]"
                      />
                      <p className="text-[11px] text-muted-foreground">
                        复制后可修改角色名称、职能定位和权限
                      </p>
                    </div>
                  )}

                  {/* 移动端基础信息与分组切换 */}
                  <div className="mb-3.5 space-y-2.5 lg:hidden">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <input
                        value={editingRole.name || ""}
                        onChange={(e) => setEditingRole({ ...editingRole, name: e.target.value })}
                        disabled={editingRole.isSystem}
                        className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 text-sm font-bold text-foreground outline-none focus:border-sky-500/50 disabled:opacity-55 dark:border-white/12 dark:bg-white/[0.04]"
                        placeholder="输入角色名称"
                      />
                      <input
                        value={editingRole.description || ""}
                        onChange={(e) => setEditingRole({ ...editingRole, description: e.target.value })}
                        disabled={editingRole.isSystem}
                        className="h-10 w-full rounded-full border border-black/10 bg-black/[0.02] px-4 text-xs sm:text-sm text-foreground outline-none focus:border-sky-500/50 disabled:opacity-55 dark:border-white/12 dark:bg-white/[0.04]"
                        placeholder="职能定位（可选）"
                      />
                    </div>
                    <div className="flex gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
                      {PAGE_PERMISSION_TREE.map((group) => {
                        const isActive = !permSearch.trim() && group.key === activeGroup.key;
                        return (
                          <button
                            key={group.key}
                            type="button"
                            onClick={() => {
                              setPermSearch("");
                              setActiveGroupKey(group.key);
                              setActivePageKey(group.pages[0]?.key || firstPage.key);
                            }}
                            className={cn(
                              "h-8 shrink-0 cursor-pointer rounded-full border px-3.5 text-xs font-bold transition-colors",
                              isActive
                                ? "border-foreground bg-foreground text-background dark:border-white dark:bg-white dark:text-black"
                                : "border-black/10 bg-white text-muted-foreground dark:border-white/12 dark:bg-white/[0.04]"
                            )}
                          >
                            {group.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 页面快捷检索 */}
                  <div className="relative mb-3">
                    <Search
                      size={13}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                      type="text"
                      value={permSearch}
                      onChange={(e) => setPermSearch(e.target.value)}
                      placeholder="快速搜索页面或操作权限..."
                      className="h-9 w-full rounded-full border border-black/10 bg-black/[0.02] pl-8.5 pr-8 text-xs text-foreground placeholder:text-muted-foreground/75 outline-none transition-colors focus:border-sky-500/50 dark:border-white/12 dark:bg-white/[0.04]"
                    />
                    {permSearch && (
                      <button
                        type="button"
                        onClick={() => setPermSearch("")}
                        aria-label="清空搜索"
                        className="absolute right-2 top-1/2 flex h-5 w-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground">
                      <LayoutGrid size={12} />
                      <span>{permSearch.trim() ? `搜索结果 (${displayedPages.length})` : activeGroup.label}</span>
                    </div>
                    {!editingRole.isSystem && !permSearch.trim() && (
                      <button
                        type="button"
                        onClick={() => setGroupAll(activeGroup, !activeGroupAllEnabled)}
                        className="cursor-pointer rounded-full border border-black/10 px-2.5 py-0.5 text-[11px] font-bold text-muted-foreground transition-colors hover:bg-black/5 hover:text-foreground dark:border-white/12 dark:hover:bg-white/10"
                      >
                        {activeGroupAllEnabled ? "本组全关" : "本组全开"}
                      </button>
                    )}
                  </div>

                  {displayedPages.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-black/10 px-4 py-10 text-center text-xs text-muted-foreground dark:border-white/10">
                      未找到匹配的页面或操作权限
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
                      {displayedPages.map(({ groupKey, groupLabel, page }) => {
                        const enabled = !!editingRole.permissions?.[page.accessKey];
                        const actionCount = page.actions.filter((action) => displayedPermissions[action.key]).length;
                        const isActive = page.key === activePage.key;
                        return (
                          <div key={`${groupKey}-${page.key}`} className={cn(isActive && "col-span-2 lg:col-span-1")}>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveGroupKey(groupKey);
                                setActivePageKey(page.key);
                              }}
                              className={cn(
                                "w-full cursor-pointer rounded-2xl border px-3.5 py-2.5 text-left transition-colors",
                                isActive
                                  ? "border-sky-500/40 bg-sky-500/[0.07] dark:bg-sky-500/[0.1]"
                                  : "border-black/[0.07] bg-white hover:bg-black/[0.02] dark:border-white/[0.07] dark:bg-white/[0.02] dark:hover:bg-white/[0.04]"
                              )}
                            >
                              <div className="flex items-center justify-between gap-2.5">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate text-xs sm:text-sm font-black text-foreground">
                                      {page.label}
                                    </span>
                                    {permSearch.trim() && (
                                      <span className="shrink-0 rounded-full bg-black/[0.05] px-1.5 py-0.5 text-[10px] font-bold text-muted-foreground dark:bg-white/[0.08]">
                                        {groupLabel}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                                    {formatPageAccessSummary(enabled, actionCount, page.actions.length)}
                                  </div>
                                </div>
                                <span
                                  className={cn(
                                    "h-2 w-2 shrink-0 rounded-full",
                                    enabled ? "bg-emerald-500" : "bg-black/15 dark:bg-white/20"
                                  )}
                                />
                              </div>
                            </button>

                            {/* 移动端直接内联展开当前页面的操作开关 */}
                            {isActive && (
                              <div className="mt-2 space-y-2 rounded-2xl border border-black/[0.08] bg-black/[0.015] p-3 dark:border-white/[0.08] dark:bg-white/[0.02] lg:hidden">
                                <div className="flex items-center justify-between gap-3">
                                  <div className="min-w-0">
                                    <div className="truncate text-sm font-black text-foreground">{page.label}</div>
                                    <div className="mt-0.5 text-[11px] text-muted-foreground">{page.description}</div>
                                  </div>
                                  {!editingRole.isSystem && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPageAll(page, Number(enabled) + actionCount !== getPageKeys(page).length)
                                      }
                                      className="h-7.5 shrink-0 cursor-pointer rounded-full border border-black/10 bg-white px-3 text-[11px] font-bold text-foreground dark:border-white/12 dark:bg-[#111622]"
                                    >
                                      {Number(enabled) + actionCount === getPageKeys(page).length ? "全关" : "全开"}
                                    </button>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  disabled={editingRole.isSystem}
                                  onClick={() => togglePageAccess(page)}
                                  className={cn(
                                    "flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border bg-white p-3 text-left transition-colors dark:bg-[#111622]",
                                    enabled
                                      ? "border-sky-500/35"
                                      : "border-black/[0.07] dark:border-white/[0.07]",
                                    editingRole.isSystem && "cursor-not-allowed opacity-70"
                                  )}
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-black text-foreground">允许访问此页面</div>
                                    <div className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground">
                                      {page.accessKey}
                                    </div>
                                  </div>
                                  <SwitchMark checked={enabled} />
                                </button>

                                {page.actions.length > 0 ? (
                                  page.actions.map((action) => {
                                    const checked = !!displayedPermissions[action.key];
                                    return (
                                      <button
                                        key={action.key}
                                        type="button"
                                        disabled={editingRole.isSystem || !enabled}
                                        onClick={() => toggleAction(page, action.key)}
                                        className={cn(
                                          "flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border bg-white p-3 text-left transition-colors dark:bg-[#111622]",
                                          checked
                                            ? "border-emerald-500/35"
                                            : "border-black/[0.07] dark:border-white/[0.07]",
                                          (!enabled || editingRole.isSystem) && "cursor-not-allowed opacity-50"
                                        )}
                                      >
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-foreground">{action.label}</div>
                                          <div className="mt-0.5 break-all font-mono text-[10px] text-muted-foreground">
                                            {action.key}
                                          </div>
                                        </div>
                                        <SwitchMark checked={checked} />
                                      </button>
                                    );
                                  })
                                ) : (
                                  <div className="rounded-xl border border-dashed border-black/10 p-3 text-center text-[11px] text-muted-foreground dark:border-white/10">
                                    此页面仅包含页面访问控制，无额外细分操作。
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* 桌面右栏：当前页面权限详情与开关矩阵 */}
                <section className="hidden min-h-0 p-6 lg:block lg:overflow-y-auto lg:custom-scrollbar">
                  <div className="rounded-2xl border border-black/[0.08] bg-black/[0.015] p-5 dark:border-white/[0.08] dark:bg-white/[0.02]">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="truncate text-lg font-black tracking-tight text-foreground">
                          {activePage.label}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {activePage.description}
                        </p>
                      </div>
                      {!editingRole.isSystem && (
                        <button
                          type="button"
                          onClick={() => setPageAll(activePage, activePageSelected !== activePageTotal)}
                          className="h-9 shrink-0 cursor-pointer rounded-full border border-black/10 bg-white px-4 text-xs font-bold text-foreground transition-colors hover:bg-black/5 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10"
                        >
                          {activePageSelected === activePageTotal ? "全部关闭" : "全部开启"}
                        </button>
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-sky-500 transition-[width] duration-200"
                          style={{ width: `${(activePageSelected / activePageTotal) * 100}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px] font-bold tabular-nums text-muted-foreground">
                        {activePageSelected}/{activePageTotal}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    <button
                      type="button"
                      disabled={editingRole.isSystem}
                      onClick={() => togglePageAccess(activePage)}
                      className={cn(
                        "flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-colors",
                        activePageEnabled
                          ? "border-sky-500/35 bg-sky-500/[0.06] dark:bg-sky-500/[0.09]"
                          : "border-black/[0.08] bg-white hover:bg-black/[0.02] dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:bg-white/[0.04]",
                        editingRole.isSystem && "cursor-not-allowed opacity-70"
                      )}
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-black text-foreground">允许访问此页面</div>
                        <div className="mt-0.5 break-all font-mono text-xs text-muted-foreground">
                          {activePage.accessKey}
                        </div>
                      </div>
                      <SwitchMark checked={activePageEnabled} />
                    </button>

                    {activePage.actions.length > 0 ? (
                      activePage.actions.map((action) => {
                        const checked = !!displayedPermissions[action.key];
                        return (
                          <button
                            key={action.key}
                            type="button"
                            disabled={editingRole.isSystem || !activePageEnabled}
                            onClick={() => toggleAction(activePage, action.key)}
                            className={cn(
                              "flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-colors",
                              checked
                                ? "border-emerald-500/30 bg-emerald-500/[0.05] dark:bg-emerald-500/[0.08]"
                                : "border-black/[0.08] bg-white hover:bg-black/[0.02] dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:bg-white/[0.04]",
                              (!activePageEnabled || editingRole.isSystem) && "cursor-not-allowed opacity-50"
                            )}
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-foreground">{action.label}</div>
                              <div className="mt-0.5 break-all font-mono text-xs text-muted-foreground">
                                {action.key}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2.5">
                              {checked && <Check size={14} className="text-emerald-500" />}
                              <SwitchMark checked={checked} />
                            </div>
                          </button>
                        );
                      })
                    ) : (
                      <div className="rounded-2xl border border-dashed border-black/10 p-8 text-center text-xs text-muted-foreground dark:border-white/10">
                        该页面仅包含页面访问控制，没有额外细分操作权限。
                      </div>
                    )}
                  </div>
                </section>
              </div>

              {/* 底栏 */}
              <div className="flex shrink-0 items-center justify-between gap-4 border-t border-black/[0.06] bg-black/[0.015] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02] sm:px-6">
                <div className="hidden items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3.5 py-1.5 text-xs font-bold text-muted-foreground dark:border-white/[0.08] dark:bg-[#111622] sm:inline-flex">
                  <BadgeCheck size={14} className="text-emerald-500" />
                  <span className="font-mono tabular-nums">
                    已启用 {activeStats.enabledPages} 个页面 · {activeStats.enabledActions} 项操作
                  </span>
                </div>
                <div className="ml-auto flex w-full items-center gap-2.5 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setEditingRole(null)}
                    disabled={isSaving}
                    className="h-10 flex-1 cursor-pointer rounded-full border border-black/10 bg-white px-5 text-xs font-bold text-foreground transition-colors hover:bg-black/5 disabled:opacity-45 dark:border-white/12 dark:bg-[#111622] dark:hover:bg-white/10 sm:flex-none"
                  >
                    {editingRole.isSystem ? "关闭" : "取消"}
                  </button>
                  {!editingRole.isSystem && (
                    <button
                      type="button"
                      onClick={() => { void handleSave(); }}
                      disabled={isSaving}
                      className="inline-flex h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-foreground px-6 text-xs font-bold text-background transition-opacity hover:opacity-90 disabled:opacity-45 dark:bg-white dark:text-black sm:flex-none"
                    >
                      {isSaving ? <Loader2 className="animate-spin" size={15} /> : <Check size={15} strokeWidth={2.5} />}
                      <span>保存角色</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      <ConfirmModal
        isOpen={!!roleToDelete}
        onClose={() => setRoleToDelete(null)}
        onConfirm={confirmDelete}
        title="确认删除角色"
        message="确定要删除该角色吗？与之关联的用户将失去对应权限。"
        variant="danger"
        confirmLabel="确认删除"
      />
    </div>
  );
});

RoleManager.displayName = "RoleManager";
