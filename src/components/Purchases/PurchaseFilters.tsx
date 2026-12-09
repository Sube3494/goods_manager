"use client";

import { Search, X } from "lucide-react";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { cn } from "@/lib/utils";
import { PURCHASE_STATUS_OPTIONS, PurchaseStatusFilter } from "@/lib/purchases";

interface PurchaseFiltersProps {
  shops: string[];
  searchQuery: string;
  statusFilter: PurchaseStatusFilter;
  shopFilter: string;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: PurchaseStatusFilter) => void;
  onShopChange: (value: string) => void;
}

export function PurchaseFilters({
  shops,
  searchQuery,
  statusFilter,
  shopFilter,
  onSearchChange,
  onStatusChange,
  onShopChange,
}: PurchaseFiltersProps) {
  const shopOptions = [
    { value: "All", label: "全部店铺" },
    ...shops.map((shop) => ({ value: shop, label: shop })),
  ];

  return (
    <section className="rounded-[28px] border border-black/8 bg-white p-2.5 shadow-xs dark:border-white/10 dark:bg-[#111622] sm:p-3.5">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between lg:gap-2.5">
        {/* 搜索框 */}
        <div className="relative min-w-0 flex-1">
          <Search
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            placeholder="搜索单号、商品名称、货号或店铺..."
            aria-label="搜索采购记录"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            className="h-9.5 w-full rounded-full border border-black/8 bg-white pl-9.5 pr-9 text-xs font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground/75 focus:border-foreground/30 dark:border-white/10 dark:bg-white/[0.04] dark:focus:border-white/25 sm:h-10 sm:text-[13px]"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="清空搜索"
              className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-full p-1 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X size={13} />
            </button>
          ) : null}
        </div>

        {/* 状态高对比分段胶囊 + 店铺下拉（移动端同排不换行） */}
        <div className="flex items-center gap-2">
          <div className="inline-flex h-9.5 shrink-0 items-center gap-0.5 rounded-full border border-black/8 bg-black/[0.03] p-[3px] dark:border-white/10 dark:bg-white/[0.04] sm:h-10">
            {PURCHASE_STATUS_OPTIONS.map((option) => {
              const active = statusFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => onStatusChange(option.value as PurchaseStatusFilter)}
                  className={cn(
                    "inline-flex h-full shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-bold leading-none transition-colors sm:px-3.5 sm:text-xs",
                    active
                      ? "bg-foreground text-background shadow-xs dark:bg-white dark:text-black"
                      : "text-muted-foreground hover:bg-black/[0.04] hover:text-foreground dark:hover:bg-white/[0.06] dark:hover:text-white"
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
            <CustomSelect
              value={shopFilter}
              onChange={onShopChange}
              options={shopOptions}
              placeholder="全部店铺"
              className="h-9.5 sm:h-10"
              triggerClassName={cn(
                "h-9.5 rounded-full border px-3 text-xs font-bold shadow-none transition-colors sm:h-10 sm:px-3.5",
                shopFilter !== "All"
                  ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                  : "border-black/8 bg-white text-foreground hover:border-black/18 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-white/20"
              )}
            />
          </div>
        </div>
      </div>
    </section>
  );
}
