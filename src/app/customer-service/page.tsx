import { getAuthorizedUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import CustomerService from "./CustomerService";

export const dynamic = "force-dynamic";

export default async function CustomerServicePage() {
  const user = await getAuthorizedUser("customer-service:read");
  if (!user) return <div className="p-8 text-sm text-muted-foreground">暂无客服中心查看权限，请联系管理员授权。</div>;
  return <CustomerService canSend={hasPermission(user, "customer-service:send")} canManage={hasPermission(user, "customer-service:manage")} canViewReports={hasPermission(user, "customer-service:reports")} canViewOrders={hasPermission(user, "order:manage")} />;
}
