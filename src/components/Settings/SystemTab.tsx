"use client";

import { AlertTriangle, BookOpen, Clock, Code2, Database, GitBranch, Globe, Server, Shield, Zap } from "lucide-react";
import { cn } from "@/lib/utils";

interface SystemInfo {
  version: string;
  dbType: string;
  nodeVersion: string;
  lastBackup: string;
}

interface SystemTabProps {
  systemInfo: SystemInfo | null;
}

export function SystemTab({ systemInfo }: SystemTabProps) {
  const overview = [
    {
      label: "核心版本",
      value: systemInfo?.version || "v1.2.4-stable",
      icon: Code2,
      tone: "text-sky-600 dark:text-sky-400",
      badge: "border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400",
    },
    {
      label: "数据库",
      value: systemInfo?.dbType || "PostgreSQL",
      icon: Database,
      tone: "text-foreground",
      badge: "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "运行环境",
      value: `Node ${systemInfo?.nodeVersion || "v20.x"}`,
      icon: Server,
      tone: "text-foreground",
      badge: "border-teal-500/20 bg-teal-500/10 text-teal-600 dark:text-teal-400",
    },
    {
      label: "最后全备",
      value: systemInfo?.lastBackup || "未执行",
      icon: Clock,
      tone: "text-muted-foreground",
      badge: "border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
  ];

  const techStack = [
    { name: "Next.js 16", desc: "React 全栈应用框架", color: "text-foreground" },
    { name: "React 19", desc: "并发渲染与现代组件体系", color: "text-cyan-600 dark:text-cyan-400" },
    { name: "TypeScript", desc: "端到端静态类型安全保障", color: "text-sky-600 dark:text-sky-400" },
    { name: "Prisma ORM", desc: "声明式数据库模型管理", color: "text-emerald-600 dark:text-emerald-400" },
    { name: "Tailwind CSS", desc: "原子化响应式样式系统", color: "text-teal-600 dark:text-teal-400" },
    { name: "Lucide Icons", desc: "统一线性矢量图标体系", color: "text-rose-600 dark:text-rose-400" },
    { name: "MinIO / S3", desc: "兼容 S3 协议的对象存储", color: "text-amber-600 dark:text-amber-400" },
    { name: "WebDAV", desc: "多端自动异地归档同步", color: "text-sky-600 dark:text-sky-400" },
  ];

  const modules = [
    { name: "商品与店铺库", desc: "主库 SKU、店内码排序与价格维护", icon: Database },
    { name: "分类与供应商", desc: "多级分类树与供应链伙伴管理", icon: GitBranch },
    { name: "采购与出入库", desc: "采购入库、出库核销与批次追踪", icon: Zap },
    { name: "订单与营销", desc: "多平台推单、盈亏看板与营销分析", icon: Code2 },
    { name: "实物相册", desc: "商品图库、缩略图加速与时效分享", icon: Globe },
    { name: "刷单与门锁", desc: "刷单计划协同与 TTLock 智能门锁", icon: Server },
    { name: "权限与安全", desc: "RBAC 细粒度权限与并发会话限制", icon: Shield },
    { name: "备份与归档", desc: "全量加密导出、快照恢复与定时同步", icon: BookOpen },
  ];

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* 1. 系统运行概览与诊断 */}
      <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
        <div className="flex items-center gap-3 border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
          <div className="flex h-8 w-8 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-full border border-sky-500/20 bg-sky-500/10 text-sky-600 dark:text-sky-400">
            <Code2 size={15} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-black text-foreground">运行环境与诊断</h3>
            <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">当前部署版本、数据库引擎与最近一次全量备份状态</p>
          </div>
        </div>

        <div className="space-y-3.5 p-4 sm:space-y-4 sm:p-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {overview.map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-4 dark:border-white/[0.07] dark:bg-white/[0.02]"
              >
                <div className="flex items-center gap-2">
                  <div className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full border", item.badge)}>
                    <item.icon size={13} />
                  </div>
                  <span className="text-xs font-bold text-muted-foreground">{item.label}</span>
                </div>
                <div className={cn("mt-3 truncate font-mono text-sm sm:text-base font-black tabular-nums", item.tone)}>
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-start gap-3 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] px-4 py-3">
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-500" />
            <div className="text-xs leading-relaxed text-muted-foreground">
              <span className="font-bold text-amber-600 dark:text-amber-400">运行建议：</span>
              系统服务运行正常，建议在「数据管理」页签开启定时备份与 WebDAV 异地同步，确保生产数据可随时回溯。
            </div>
          </div>
        </div>
      </section>

      {/* 2. 技术底座与功能模块 */}
      <div className="grid grid-cols-1 gap-3.5 sm:gap-5 xl:grid-cols-2">
        <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
          <div className="border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
            <h3 className="text-sm sm:text-base font-black text-foreground">技术底座</h3>
            <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">核心全栈工程框架与持久化基础设施</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 p-4 sm:p-6">
            {techStack.map((tech) => (
              <div
                key={tech.name}
                className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3.5 dark:border-white/[0.07] dark:bg-white/[0.02]"
              >
                <div className={cn("text-xs font-black", tech.color)}>{tech.name}</div>
                <div className="mt-1 text-[11px] leading-snug text-muted-foreground">{tech.desc}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="overflow-hidden rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white dark:border-white/[0.08] dark:bg-[#111622]">
          <div className="border-b border-black/[0.06] px-4 py-3.5 dark:border-white/[0.07] sm:px-6 sm:py-4">
            <h3 className="text-sm sm:text-base font-black text-foreground">业务模块</h3>
            <p className="mt-0.5 text-[11px] sm:text-xs text-muted-foreground">系统当前覆盖的核心业务与控制能力</p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 p-4 sm:p-6">
            {modules.map((mod) => (
              <div
                key={mod.name}
                className="rounded-2xl border border-black/[0.07] bg-black/[0.015] p-3.5 dark:border-white/[0.07] dark:bg-white/[0.02]"
              >
                <div className="flex items-center gap-2">
                  <mod.icon size={13} className="shrink-0 text-sky-500" />
                  <span className="text-xs font-black text-foreground">{mod.name}</span>
                </div>
                <div className="mt-1 pl-5 text-[11px] leading-snug text-muted-foreground">{mod.desc}</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 3. 版权与系统说明 */}
      <section className="rounded-[22px] sm:rounded-[28px] border border-black/[0.08] bg-white p-4 dark:border-white/[0.08] dark:bg-[#111622] sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Shield size={17} />
            </div>
            <div>
              <div className="text-sm font-black text-foreground">Goods Manager 供应链管理系统</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                面向精细化商品主库、多平台推单协同、库存批次回溯与物联网门锁联动的一体化后台。
              </div>
            </div>
          </div>
          <div className="shrink-0 font-mono text-[11px] text-muted-foreground">
            © {new Date().getFullYear()} All rights reserved.
          </div>
        </div>
      </section>
    </div>
  );
}
