"use client";

import { createContext, useContext } from "react";
import type { AllOrdersViewProps } from "@/app/orders/AllOrdersView";

export type OrderListContextValue = Pick<AllOrdersViewProps,
  "refreshTrigger" | "targetRefreshOrder" | "onClearProfitUpdating" | "onOpenCostBackfill"
  | "onOpenMatchEditor" | "onRemoveBundleComponent" | "onOpenPurchaseDraft"
  | "profitUpdatingOrderIds" | "localShops" | "userId" | "readOnly"
  | "canExpandDetails" | "canViewProductCosts"
  | "memberView"
>;

export const OrderListContext = createContext<OrderListContextValue | null>(null);

export function useMemberOrderQuery() {
  const context = useContext(OrderListContext);
  if (!context?.memberView || !context.userId) return "";
  return `?${new URLSearchParams({ memberView: context.memberView, userId: context.userId })}`;
}
