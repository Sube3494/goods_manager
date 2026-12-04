"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { LogOut, LogIn, Crown, Shield, ChevronRight } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { useUser } from "@/hooks/useUser";
import md5 from "blueimp-md5";

import { getVisibleNavItems, NavItem, navSections } from "@/lib/navigation";
import { SessionUser } from "@/lib/permissions";

interface SidebarProps {
  onClose?: () => void;
  isOpen?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function Sidebar({ onClose, isOpen, isCollapsed, onToggleCollapse }: SidebarProps) {
  const pathname = usePathname();
  const { showToast } = useToast();
  const { user, isLoading } = useUser();
  const navContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [activeIndicator, setActiveIndicator] = useState<{ top: number; left: number; width: number; height: number; opacity: number }>({
    top: 0,
    left: 0,
    width: 0,
    height: 0,
    opacity: 0,
  });
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("sidebar-collapsed-sections");
        return saved ? JSON.parse(saved) : {};
      } catch {
        return {};
      }
    }
    return {};
  });
  const visibleNavItems = useMemo(
    () => getVisibleNavItems(user as SessionUser | null),
    [user]
  );
  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const activeNavItem = useMemo(() => {
    return visibleNavItems
      .filter((item) => pathname === item.href || pathname.startsWith(item.href + "/"))
      .sort((a, b) => b.href.length - a.href.length)[0] ?? null;
  }, [pathname, visibleNavItems]);

  const toggleSection = (key: string) => {
    setCollapsedSections((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem("sidebar-collapsed-sections", JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      showToast("已退出登录", "success");
      // Force hard refresh to clear state and re-run middleware/hooks
      window.location.href = "/gallery";
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  useEffect(() => {
    const updateIndicator = () => {
      const container = navContainerRef.current;
      if (!container) return;

      const activeItem = activeNavItem;
      if (!activeItem) {
        setActiveIndicator((prev) => ({ ...prev, opacity: 0 }));
        return;
      }

      const sectionKey = activeItem.section || "overview";
      if (!isCollapsed && collapsedSections[sectionKey]) {
        setActiveIndicator((prev) => ({ ...prev, opacity: 0 }));
        return;
      }

      const target = itemRefs.current[activeItem.href];
      if (!target) return;

      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      if (targetRect.height < 8) {
        setActiveIndicator((prev) => ({ ...prev, opacity: 0 }));
        return;
      }

      const nextIndicator = {
        top: targetRect.top - containerRect.top + container.scrollTop,
        left: targetRect.left - containerRect.left + container.scrollLeft,
        width: targetRect.width,
        height: targetRect.height,
        opacity: 1,
      };

      setActiveIndicator((prev) => {
        if (
          prev.top === nextIndicator.top &&
          prev.left === nextIndicator.left &&
          prev.width === nextIndicator.width &&
          prev.height === nextIndicator.height &&
          prev.opacity === nextIndicator.opacity
        ) {
          return prev;
        }
        return nextIndicator;
      });
    };

    updateIndicator();
    window.addEventListener("resize", updateIndicator);

    const frameId = window.requestAnimationFrame(updateIndicator);
    const settleTimer = window.setTimeout(updateIndicator, 260);
    const collapseSettleTimer = window.setTimeout(updateIndicator, 340);

    let resizeObserver: ResizeObserver | null = null;
    const container = navContainerRef.current;
    const activeHref = activeNavItem?.href;
    const activeTarget = activeHref ? itemRefs.current[activeHref] : null;

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => updateIndicator());
      if (container) resizeObserver.observe(container);
      if (activeTarget) resizeObserver.observe(activeTarget);
    }

    return () => {
      window.removeEventListener("resize", updateIndicator);
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(settleTimer);
      window.clearTimeout(collapseSettleTimer);
      resizeObserver?.disconnect();
    };
  }, [activeNavItem, isCollapsed, collapsedSections, visibleNavItems]);

  if (isLoading) return null; // Or a skeleton
  if (pathname === "/login") return null;

  return (
    <>
      {/* Mobile Backdrop - pure color, no blur for mobile perf */}
      <div 
        className={cn(
          "fixed inset-0 z-40 bg-background/70 lg:hidden transition-opacity duration-200",
          isOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
        onClick={onClose}
      />

      <aside className={cn(
        "fixed inset-y-0 left-0 z-50 h-dynamic-screen bg-sidebar/98 backdrop-blur-xl text-sidebar-foreground border-r border-sidebar-border transition-all duration-300 ease-in-out lg:translate-x-0 outline-none group/sidebar",
        isCollapsed ? "w-[68px]" : "w-[260px]",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex h-full flex-col relative">
          {/* Logo Header - 64px matching Zenith topbar */}
          <div 
            className={cn(
                "h-16 px-4 flex items-center shrink-0 border-b border-sidebar-border transition-all duration-300", 
                isCollapsed ? "justify-center px-2" : "justify-between"
            )}
          >
            <div
              onClick={onToggleCollapse}
              className="flex items-center gap-3 cursor-pointer hover:opacity-85 active:scale-[0.98] transition-all overflow-hidden"
              title={isCollapsed ? "展开侧边栏" : "收起侧边栏"}
            >
              <div className="h-9 w-9 shrink-0">
                <Image src="/picknote.png" alt="PickNote 图标" width={36} height={36} className="h-full w-full object-contain" />
              </div>
              {!isCollapsed && (
                <motion.div 
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.2, ease: "easeInOut" }}
                    className="flex flex-col whitespace-nowrap leading-none"
                >
                    <span className="text-[15px] font-bold tracking-tight text-sidebar-foreground">
                    PickNote
                    </span>
                    <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.16em] text-sidebar-foreground/45">
                    DASHBOARD
                    </span>
                </motion.div>
              )}
            </div>
          </div>
          

          <div ref={navContainerRef} className="flex-1 px-2.5 py-4 space-y-4 overflow-y-auto no-scrollbar scroll-smooth relative">
            <motion.div
              className="pointer-events-none absolute rounded-xl bg-primary shadow-lg shadow-primary/20"
              animate={activeIndicator}
              transition={{ type: "spring", stiffness: 380, damping: 30 }}
            />
              {navSections.map((section) => {
                const sectionItems = visibleNavItems.filter((item) => (item.section || "overview") === section.key);
                if (sectionItems.length === 0) return null;
                const isSectionOpen = isCollapsed || !collapsedSections[section.key];

                return (
                  <div key={section.key}>
                    {!isCollapsed && (
                      <button
                        type="button"
                        onClick={() => toggleSection(section.key)}
                        className="flex w-full items-center justify-between gap-2 rounded-md px-3 py-1.5 text-[10px] font-semibold tracking-widest text-sidebar-foreground/35 uppercase transition-colors hover:text-sidebar-foreground/60 cursor-pointer"
                      >
                        <span>{section.label}</span>
                        <ChevronRight
                          className={cn(
                            "size-3 transition-transform duration-200",
                            isSectionOpen && "rotate-90"
                          )}
                        />
                      </button>
                    )}

                    <div
                      className={cn(
                        "grid transition-all duration-200 ease-in-out",
                        isSectionOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                      )}
                    >
                      <div className="overflow-hidden">
                        <div className={cn("space-y-0.5", !isCollapsed && "mt-1")}>
                          {sectionItems.map((item: NavItem) => {
                            const isActive = activeNavItem?.href === item.href;
                            return (
                              <Link
                                key={item.name}
                                ref={(node) => {
                                  itemRefs.current[item.href] = node;
                                }}
                                href={item.href}
                                prefetch={false}
                                onClick={onClose}
                                aria-current={isActive ? "page" : undefined}
                                title={isCollapsed ? item.name : undefined}
                                className={cn(
                                  "relative z-10 group flex items-center rounded-xl text-sm font-medium transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                                  isCollapsed ? "justify-center h-10 w-10 mx-auto" : "gap-3 px-3 h-10",
                                  isActive
                                    ? "text-primary-foreground"
                                    : "text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                                )}
                              >
                                <item.icon
                                  className={cn(
                                    "relative z-10 h-[18px] w-[18px] shrink-0 transition-colors",
                                    isActive
                                      ? "text-primary-foreground"
                                      : "text-muted-foreground group-hover:text-foreground"
                                  )}
                                />
                                {!isCollapsed && (
                                  <span className="relative z-10 flex-1 truncate whitespace-nowrap">
                                    {item.name}
                                  </span>
                                )}
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
          
          <div className="mt-auto shrink-0 border-t border-sidebar-border p-3">
            <div className={cn("flex items-center", isCollapsed ? "flex-col gap-2" : "gap-1.5")}>
                {user ? (
                <>
                    <Link 
                        href="/profile"
                        prefetch={false}
                        onClick={onClose}
                        title={isCollapsed ? "个人中心" : undefined}
                        className={cn(
                            "flex items-center gap-2.5 p-1.5 rounded-lg hover:bg-sidebar-accent/70 transition-colors group relative min-w-0 flex-1",
                            isCollapsed ? "justify-center h-9 w-9 p-0" : ""
                        )}
                    >
                        <div className="relative h-8 w-8 rounded-full overflow-hidden border border-sidebar-border shrink-0 group-hover:border-sidebar-primary/60 transition-colors">
                            <Image 
                                src={`https://cravatar.cn/avatar/${md5(user.email || "")}?d=mp`} 
                                alt="当前用户头像"
                                fill
                                sizes="32px"
                                className="object-cover"
                            />
                        </div>
                        {!isCollapsed && (
                        <motion.div 
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            className="flex-1 flex flex-col overflow-hidden gap-0.5"
                        >
                            <p className="text-xs font-semibold text-sidebar-foreground truncate group-hover:text-sidebar-primary transition-colors">
                                {user.name || user.email}
                            </p>
                            <div className="flex items-center gap-1">
                              {isSuperAdmin ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                                  <Crown size={10} className="shrink-0 text-warning" />
                                  超级管理员
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                                  <Shield size={10} className="shrink-0 text-sidebar-primary" />
                                  {user.roleProfile?.name || "普通成员"}
                                </span>
                              )}
                            </div>
                        </motion.div>
                        )}
                    </Link>

                    <button 
                        onClick={(e) => { e.preventDefault(); handleLogout(); }}
                        title="退出登录"
                        className={cn(
                            "flex items-center justify-center transition-colors rounded-lg shrink-0 group/logout",
                            isCollapsed 
                                ? "h-9 w-9 text-sidebar-foreground/60 hover:bg-destructive/15 hover:text-destructive" 
                                : "h-8 w-8 text-sidebar-foreground/60 hover:bg-destructive/15 hover:text-destructive"
                        )}
                    >
                        <LogOut size={15} />
                    </button>
                </>
                ) : (
                <Link href="/login" prefetch={false} onClick={onClose} title={isCollapsed ? "登录" : undefined} className={cn(
                    "flex items-center gap-3 p-2 rounded-lg hover:bg-sidebar-accent/70 transition-colors group w-full",
                    isCollapsed ? "justify-center p-0 h-9 w-9" : ""
                )}>
                    <div className="h-8 w-8 rounded-full bg-sidebar-accent flex items-center justify-center text-sidebar-foreground/70 group-hover:bg-sidebar-primary group-hover:text-sidebar-primary-foreground transition-colors shrink-0">
                    <LogIn size={16} />
                    </div>
                    {!isCollapsed && (
                    <motion.div 
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="flex-1 overflow-hidden"
                    >
                        <p className="text-xs font-semibold text-sidebar-foreground">未登录</p>
                        <p className="text-[11px] text-muted-foreground whitespace-nowrap">点击登录管理员</p>
                    </motion.div>
                    )}
                </Link>
                )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
