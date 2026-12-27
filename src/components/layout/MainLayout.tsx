"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { Sidebar } from "./Sidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ToastProvider } from "@/components/ui/Toast";
import { cn } from "@/lib/utils";
import { useUser } from "@/hooks/useUser";
import { Bot, ChevronRight, LogIn, LogOut } from "lucide-react";
import { useState, useEffect, Suspense } from "react";
import { MobileHeader } from "./MobileHeader";
import { PageGuard } from "./PageGuard";
import { TopRouteLoader } from "./TopRouteLoader";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { getVisibleNavItems } from "@/lib/navigation";
import { SessionUser } from "@/lib/permissions";
import { OrderNotificationListener } from "@/components/Notifications/OrderNotificationListener";

export function MainLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, isLoading } = useUser();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("sidebar-collapsed") === "true";
    }
    return false;
  });

  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  const isLoginPage = pathname === "/login";
  const isSharePage =
    pathname?.startsWith("/media") ||
    pathname?.startsWith("/brush-plans/share") ||
    pathname?.startsWith("/brush-plans/preview");
  const isScanUnlockPage = pathname?.startsWith("/door-locks/scan-unlock");
  const isWideCanvasPage = pathname?.startsWith("/distance-calc");
  const isFullScreenPage = isLoginPage || isSharePage || isScanUnlockPage;
  
  // Sidebar is functional for guests too (login link, gallery), so we reserve space for it on desktop
  // If user is a guest ("基础访客"), we don't display the sidebar
  const visibleItems = getVisibleNavItems(user as SessionUser | null);
  const isGuest = user?.roleProfile?.name === "基础访客";
  const showSidebar = !isFullScreenPage && !!user && visibleItems.length > 0 && !isGuest;
  const activeNavItem = visibleItems
    .filter((item) => pathname === item.href || pathname.startsWith(item.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0] ?? null;

  useEffect(() => {
    if (typeof window !== "undefined") {
      const width = showSidebar ? (isCollapsed ? "68px" : "260px") : "0px";
      document.documentElement.style.setProperty("--sidebar-width", width);
    }
  }, [isCollapsed, showSidebar]);

  // Disable number input scrolling locally when focused to avoid global wheel passive-listener performance penalty
  useEffect(() => {
    const preventScroll = (e: Event) => {
      e.preventDefault();
    };

    const handleFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" && (target as HTMLInputElement).type === "number") {
        target.addEventListener("wheel", preventScroll, { passive: false });
      }
    };

    const handleFocusOut = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" && (target as HTMLInputElement).type === "number") {
        target.removeEventListener("wheel", preventScroll);
      }
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);

    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  const toggleCollapse = () => {
    const newValue = !isCollapsed;
    setIsCollapsed(newValue);
    localStorage.setItem("sidebar-collapsed", String(newValue));
  };

    return (
    <ToastProvider>
        {!isFullScreenPage && user ? <OrderNotificationListener /> : null}
        <Suspense fallback={null}>
            <TopRouteLoader />
        </Suspense>
        <div className="w-full min-h-dynamic-screen bg-background text-foreground relative flex font-sans overflow-x-hidden safe-x">
        {showSidebar && (
          <Sidebar 
            isOpen={isSidebarOpen} 
            onClose={() => setIsSidebarOpen(false)} 
            isCollapsed={isCollapsed}
            onToggleCollapse={toggleCollapse}
          />
        )}
        
        <div className={cn(
            "flex-1 flex flex-col min-w-0 min-h-dynamic-screen relative z-10 w-full bg-background transition-[padding] duration-200 ease-out",
            showSidebar ? (isCollapsed ? "lg:pl-[68px]" : "lg:pl-[260px]") : "pl-0"
        )}>
            {!isFullScreenPage && (
              <MobileHeader 
                isOpen={isSidebarOpen} 
                 onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)} 
                 showMenu={showSidebar}
                 showAi={pathname === "/"}
               />
            )}
            {!isFullScreenPage && (
                <header className="sticky top-0 z-30 hidden lg:flex h-16 px-6 items-center justify-between gap-4 border-b border-border bg-background/80 backdrop-blur-xl">
                    <div className="flex items-center gap-1.5 text-sm text-muted-foreground min-w-0">
                        <Link href="/" className="hover:text-foreground transition-colors font-medium">
                            工作台
                        </Link>
                        {activeNavItem && activeNavItem.href !== "/" && (
                            <>
                                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60 shrink-0" />
                                <span className="text-foreground font-medium truncate">
                                    {activeNavItem.name}
                                </span>
                            </>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {!user && !isLoading && (
                            <Link 
                                href="/login"
                                className="flex items-center gap-2 px-3.5 h-8 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors shadow-xs active:scale-95"
                            >
                                <LogIn size={14} />
                                登录
                            </Link>
                        )}
                        {user && !isLoading && !showSidebar && (
                            <button
                                onClick={() => setIsLogoutModalOpen(true)}
                                className="h-9 w-9 rounded-md text-destructive hover:bg-destructive/10 flex items-center justify-center transition-colors bg-background border border-border shadow-xs"
                                title="退出登录"
                            >
                                <LogOut size={16} />
                            </button>
                        )}
                        {pathname === "/" && (
                            <button
                                onClick={() => window.dispatchEvent(new Event("overview-ai-open"))}
                                className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background text-sidebar-primary hover:bg-accent shadow-xs transition-colors"
                                title="经营数据 AI 助手"
                            >
                                <Bot size={18} strokeWidth={2} />
                            </button>
                        )}
                        <ThemeToggle />
                    </div>
                </header>
            )}
            <ConfirmModal
                isOpen={isLogoutModalOpen}
                onClose={() => setIsLogoutModalOpen(false)}
                onConfirm={async () => {
                    await fetch("/api/auth/logout", { method: "POST" });
                    window.location.href = "/login";
                }}
                title="退出登录"
                message="确定要退出当前账号吗？"
                confirmLabel="退出"
                cancelLabel="取消"
            />
            <main className={cn(
                "flex-1 w-full",
                !isFullScreenPage && (
                  isWideCanvasPage
                    ? "flex min-h-0 flex-col pt-2 px-0 pb-0 safe-bottom"
                    : "pt-4 px-4 sm:px-6 lg:px-10 pb-10 safe-bottom"
                ),
            )}>
                <div className={cn(
                    "animate-fade-in",
                    isWideCanvasPage ? "flex min-h-0 flex-1 flex-col" : "w-full",
                    !isFullScreenPage && !isWideCanvasPage && "mx-auto max-w-7xl"
                )}>
                    {isLoading && !isFullScreenPage ? (
                        <div className="fixed inset-0 z-100 flex flex-col items-center justify-center gap-4 bg-background">
                            <div className="relative">
                                <div className="h-20 w-20 rounded-3xl bg-primary/5 flex items-center justify-center mb-2 animate-pulse" />
                                <div className="absolute inset-0 flex items-center justify-center">
                                    <div className="h-10 w-10 rounded-full border-2 border-primary/20 border-t-primary animate-spin" />
                                </div>
                            </div>
                            <p className="text-sm text-muted-foreground font-medium animate-pulse tracking-wide">
                                正在准备 PickNote 空间...
                            </p>
                        </div>
                    ) : (
                        <PageGuard>
                            {children}
                        </PageGuard>
                    )}
                </div>
            </main>
        </div>
        </div>
    </ToastProvider>
  );
}
