import { Package } from "lucide-react";

export function GoodsCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded-[22px] border border-black/8 bg-white dark:border-white/10 dark:bg-[#111622] sm:rounded-[24px]">
      <div className="flex aspect-4/3 w-full items-center justify-center bg-black/[0.03] dark:bg-white/[0.04]">
        <Package size={28} className="text-muted-foreground/20" strokeWidth={1.5} />
      </div>

      <div className="flex flex-1 flex-col space-y-3 p-3 sm:p-4">
        <div className="h-4 w-3/4 rounded-full bg-black/[0.06] dark:bg-white/[0.08]" />

        <div className="flex gap-1.5">
          <div className="h-5 w-14 rounded-full bg-black/[0.05] dark:bg-white/[0.06]" />
          <div className="h-5 w-18 rounded-full bg-black/[0.05] dark:bg-white/[0.06]" />
        </div>

        <div className="min-h-3 flex-1" />

        <div className="flex items-end justify-between border-t border-black/[0.06] pt-3 dark:border-white/[0.06]">
          <div className="space-y-1.5">
            <div className="h-2.5 w-9 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
            <div className="h-4 w-10 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
          <div className="flex flex-col items-end space-y-1.5">
            <div className="h-2.5 w-11 rounded bg-black/[0.04] dark:bg-white/[0.05]" />
            <div className="h-4 w-16 rounded bg-black/[0.06] dark:bg-white/[0.08]" />
          </div>
        </div>
      </div>
    </div>
  );
}
