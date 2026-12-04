"use client";

import { Menu, X, LogIn, LogOut, Bot } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useUser } from "@/hooks/useUser";
import Link from "next/link";
import { useState } from "react";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

interface MobileHeaderProps {
  onToggleSidebar: () => void;
  isOpen: boolean;
  showMenu?: boolean;
  showAi?: boolean;
}

export function MobileHeader({ onToggleSidebar, isOpen, showMenu = true, showAi = false }: MobileHeaderProps) {
  const { user, isLoading } = useUser();
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  return (
    <header className="lg:hidden sticky top-0 z-30 h-14 px-4 safe-top flex items-center justify-between border-b border-border bg-background/85 backdrop-blur-xl">
      <div className="flex items-center gap-3 pointer-events-auto">
        {showMenu && (
          <button
            onClick={onToggleSidebar}
            className="h-9 w-9 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors active:scale-95 bg-background hover:bg-accent rounded-md border border-border shadow-xs"
            aria-label={isOpen ? "Close menu" : "Open menu"}
          >
            {isOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        )}
      </div>
      
      <div className="flex items-center gap-2 pointer-events-auto">
        {!user && !isLoading && (
            <Link 
                href="/login"
                className="flex items-center gap-2 px-3.5 h-9 rounded-md bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors shadow-xs active:scale-95"
            >
                <LogIn size={15} />
                登录
            </Link>
        )}
        {user && !isLoading && !showMenu && (
            <button
                onClick={() => setIsLogoutModalOpen(true)}
                className="h-9 w-9 rounded-md text-destructive hover:bg-destructive/10 flex items-center justify-center transition-colors bg-background border border-border shadow-xs"
                title="退出登录"
            >
                <LogOut size={16} />
            </button>
        )}
        {showAi && <button onClick={() => window.dispatchEvent(new Event("overview-ai-open"))} className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-background text-sidebar-primary hover:bg-accent shadow-xs transition-colors" title="经营数据 AI 助手" aria-label="打开经营数据 AI 助手"><Bot size={18} /></button>}
        <ThemeToggle />
      </div>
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
    </header>
  );
}
