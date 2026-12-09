"use client";

import { PurchaseStatus } from "@/lib/types";
import { getPurchaseStatusColor, getPurchaseStatusLabel } from "@/lib/purchases";
import { cn } from "@/lib/utils";

export function PurchaseStatusBadge({ status }: { status: PurchaseStatus }) {
  const isReceived = status === "Received";
  return (
    <span
      className={cn(
        "inline-flex h-6.5 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-bold leading-none whitespace-nowrap",
        getPurchaseStatusColor(status)
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 shrink-0 rounded-full",
          isReceived ? "bg-emerald-500" : "bg-sky-500"
        )}
      />
      <span>{getPurchaseStatusLabel(status)}</span>
    </span>
  );
}
