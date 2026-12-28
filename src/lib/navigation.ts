import { LayoutDashboard, Package, Settings, PlusCircle, Layers, Truck, ShoppingCart, Camera, Users, CreditCard, ArrowUpRight, ShieldAlert, LucideIcon, Store, PanelsTopLeft, Navigation2, Clock, WalletCards, KeyRound, ChartNoAxesCombined, MessagesSquare } from "lucide-react";
import { AdminCapability, Permission, hasAdminAccess } from "./permissions";

export type NavSectionKey =
  | "overview"
  | "catalog"
  | "orders"
  | "supply"
  | "finance"
  | "management";

export const navSections: ReadonlyArray<{ key: NavSectionKey; label: string }> = [
  { key: "overview", label: "概览洞察" },
  { key: "catalog", label: "商品货盘" },
  { key: "orders", label: "订单履约" },
  { key: "supply", label: "采购仓储" },
  { key: "finance", label: "财务门店" },
  { key: "management", label: "系统管理" },
];

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  adminOnly?: boolean;
  superAdminOnly?: boolean;
  permission?: Permission | Permission[];
  adminCapability?: AdminCapability | AdminCapability[];
  public?: boolean;
  description?: string;
  section?: NavSectionKey;
}

export const navItems: NavItem[] = [
  // 概览洞察
  { name: "概览", href: "/", icon: LayoutDashboard, adminOnly: true, permission: "dashboard:read", description: "仓储总览与快捷入口", section: "overview" },
  { name: "营销分析", href: "/marketing-analysis", icon: ChartNoAxesCombined, adminOnly: true, permission: "marketing:read", description: "渠道、店铺与客户营销洞察", section: "overview" },

  // 商品货盘
  { name: "商品管理", href: "/goods", icon: Package, adminOnly: true, superAdminOnly: true, permission: "product:read", description: "商品档案与库存查询", section: "catalog" },
  { name: "店铺商品", href: "/shop-goods", icon: Store, adminOnly: true, permission: "product:read", description: "按店铺管理经营商品清单", section: "catalog" },
  { name: "保质期管理", href: "/shelf-life", icon: Clock, adminOnly: true, permission: "shelf_life:read", description: "批次台账与临期预警", section: "catalog" },
  { name: "分类管理", href: "/categories", icon: Layers, adminOnly: true, permission: "category:manage", description: "维护商品分类结构", section: "catalog" },
  { name: "实物相册", href: "/gallery", icon: Camera, permission: ["gallery:upload", "gallery:download", "gallery:share", "gallery:copy"], description: "商品实拍与公共素材", section: "catalog" },

  // 订单履约
  { name: "订单管理", href: "/orders", icon: ShoppingCart, adminOnly: true, permission: "order:manage", description: "接收自动推单并处理配送动作", section: "orders" },
  { name: "客服中心", href: "/customer-service", icon: MessagesSquare, permission: "customer-service:read", description: "麦芽田顾客会话与实时回复", section: "orders" },
  {
    name: "刷单中心",
    href: "/brush",
    icon: PanelsTopLeft,
    adminOnly: true,
    permission: "brush:manage",
    description: "整合刷单商品库、任务与订单",
    section: "orders",
  },
  { name: "智能调货", href: "/distance-calc", icon: Navigation2, permission: "logistics:manage", description: "地图测距与最优配送方案", section: "orders" },

  // 采购仓储
  { name: "采购管理", href: "/purchases", icon: ShoppingCart, adminOnly: true, permission: "purchase:manage", description: "日常采购与到货记录", section: "supply" },
  { name: "开店筹备", href: "/setup-purchases", icon: Store, adminOnly: true, permission: "setup_purchase:manage", description: "开店选址分析与进货准备", section: "supply" },
  { name: "供应商管理", href: "/suppliers", icon: Truck, adminOnly: true, permission: "supplier:manage", description: "供应商资料与联络信息", section: "supply" },
  { name: "入库管理", href: "/inbound", icon: PlusCircle, adminOnly: true, permission: "inbound:manage", description: "入库登记与批量导入", section: "supply" },
  { name: "出库管理", href: "/outbound", icon: ArrowUpRight, adminOnly: true, permission: "outbound:manage", description: "销售、领用与损耗出库", section: "supply" },

  // 财务门店
  { name: "结算对账", href: "/settlement", icon: CreditCard, adminOnly: true, permission: "settlement:manage", description: "对账与结算记录", section: "finance" },
  { name: "经营成本", href: "/operating-costs", icon: WalletCards, adminOnly: true, permission: "operating-costs:manage", description: "管理房租人工与水电物业等经营成本", section: "finance" },
  { name: "门锁管理", href: "/door-locks", icon: KeyRound, permission: "door-locks:manage", description: "配置 TTLock 并管理门锁远程控制", section: "finance" },

  // 系统管理
  { name: "成员管理", href: "/admin/members", icon: Users, permission: "members:read", description: "成员、白名单与邀请控制", section: "management" },
  { name: "角色管理", href: "/admin/roles", icon: ShieldAlert, adminCapability: "roles:manage", description: "角色模板与权限矩阵", section: "management" },
  { name: "系统设置", href: "/settings", icon: Settings, adminOnly: true, permission: ["settings:manage", "backup:manage", "data:transfer", "system:manage"], description: "系统参数、存储与备份", section: "management" },
];

import { hasPermission, SessionUser } from "./permissions";

export function getVisibleNavItems(user: SessionUser | null) {
  return navItems.filter((item) => {
    if (item.superAdminOnly && user?.role !== "SUPER_ADMIN") return false;
    if (item.permission) {
      const permissions = Array.isArray(item.permission) ? item.permission : [item.permission];
      if (!permissions.some((permission) => hasPermission(user, permission))) return false;
    }
    if (item.adminCapability) {
      const capabilities = Array.isArray(item.adminCapability) ? item.adminCapability : [item.adminCapability];
      if (!capabilities.some((capability) => hasAdminAccess(user, capability))) return false;
    }
    // adminOnly items require at least 'USER' role
    if (item.adminOnly && !item.permission && !user) return false;
    return true;
  });
}

