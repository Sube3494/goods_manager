"use client";

import { Copy, ExternalLink, Truck } from "lucide-react";
import { PurchaseOrder } from "@/lib/types";
import { getTrackingUrl } from "@/lib/purchases";

interface PurchaseTrackingListProps {
  trackingData?: PurchaseOrder["trackingData"];
  status?: PurchaseOrder["status"];
  compact?: boolean;
  onCopy: (trackingNumber: string, compact?: boolean) => void;
}

export function PurchaseTrackingList({
  trackingData,
  compact = false,
  onCopy,
}: PurchaseTrackingListProps) {
  if (!trackingData || trackingData.length === 0) {
    if (!compact) {
      return <span className="text-[11px] text-muted-foreground/60">暂由仓库处理中</span>;
    }

    return null;
  }

  if (compact) {
    return (
      <div className="grid grid-cols-1 gap-1.5">
        {trackingData.map((tracking, idx) => {
          const trackingUrl = getTrackingUrl(tracking.number, tracking.courier);

          return (
            <div
              key={`${tracking.courier}-${tracking.number}-${idx}`}
              className="group/mob-item flex cursor-pointer items-center justify-between rounded-xl border border-amber-500/20 bg-amber-500/[0.06] px-3 py-2 transition-colors hover:bg-amber-500/[0.1]"
              onClick={(event) => {
                event.stopPropagation();
                onCopy(tracking.number, true);
              }}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2 font-mono text-[11px] text-amber-700 dark:text-amber-400">
                <Truck size={12} className="shrink-0" />
                <span className="shrink-0 whitespace-nowrap font-sans font-semibold">
                  {tracking.courier}
                </span>
                <span className="truncate font-bold tabular-nums">{tracking.number}</span>
              </div>
              <div className="flex items-center gap-1 text-amber-600/75 dark:text-amber-400/75">
                {trackingUrl ? (
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      window.open(trackingUrl, "_blank");
                    }}
                    className="cursor-pointer rounded-full p-1 transition-colors hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300"
                    title="追踪查询"
                  >
                    <ExternalLink size={12} />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    onCopy(tracking.number);
                  }}
                  className="cursor-pointer rounded-full p-1 transition-colors hover:bg-amber-500/15 hover:text-amber-700 dark:hover:text-amber-300"
                  title="复制单号"
                >
                  <Copy size={12} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-w-[140px] max-w-[210px] flex-col gap-1.5">
      {trackingData.map((tracking, idx) => {
        const trackingUrl = getTrackingUrl(tracking.number, tracking.courier);

        return (
          <div
            key={`${tracking.courier}-${tracking.number}-${idx}`}
            className="flex items-center gap-1.5 overflow-hidden rounded-full border border-amber-500/20 bg-amber-500/[0.07] px-2.5 py-1 font-mono text-[11px] text-amber-700 dark:text-amber-400"
          >
            <Truck size={11} className="shrink-0" />
            <span className="shrink-0 whitespace-nowrap font-sans font-semibold opacity-80">
              {tracking.courier}
            </span>
            <span className="min-w-0 truncate font-bold tabular-nums">{tracking.number}</span>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onCopy(tracking.number);
              }}
              className="cursor-pointer rounded-full p-0.5 transition-colors hover:bg-amber-500/20"
              title="复制单号"
            >
              <Copy size={10.5} />
            </button>
            {trackingUrl ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  window.open(trackingUrl, "_blank");
                }}
                className="cursor-pointer rounded-full p-0.5 transition-colors hover:bg-amber-500/20"
                title="追踪查询"
              >
                <ExternalLink size={10.5} />
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
