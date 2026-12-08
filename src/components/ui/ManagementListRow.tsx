import type { ReactNode } from "react";
import { Check, Package, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ManagementListRowProps {
  name: string;
  label: string;
  icon: ReactNode;
  productCount: number;
  details?: ReactNode;
  actions?: {
    selected: boolean;
    onSelect: () => void;
    onEdit: () => void;
    onDelete: () => void;
  };
}

const numberFormatter = new Intl.NumberFormat("zh-CN");

export function ManagementListRow({ name, label, icon, productCount, details, actions }: ManagementListRowProps) {
  return (
    <li className={cn(
      "glass-card flex min-h-16 min-w-0 items-center gap-2.5 rounded-2xl border px-2.5 py-2.5 transition-colors sm:gap-4 sm:px-4",
      actions?.selected ? "border-primary/60 bg-primary/5" : "border-border hover:border-blue-500/35",
    )}>
      {actions && (
        <button
          type="button"
          aria-label={`选择${label}：${name}`}
          aria-pressed={actions.selected}
          className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"
          onClick={actions.onSelect}
        >
          <span className={cn(
            "grid size-[18px] place-items-center rounded-full border transition-colors",
            actions.selected ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40 hover:border-foreground",
          )}>
            {actions.selected && <Check size={12} strokeWidth={3} aria-hidden="true" />}
          </span>
        </button>
      )}

      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-blue-500/10 text-blue-600 sm:size-9 dark:text-blue-400" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="wrap-anywhere text-sm leading-snug font-bold sm:text-base">{name}</h2>
        {details}
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-4">
        <span className={cn(
          "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-0.5 text-xs font-semibold tabular-nums sm:gap-1.5 sm:px-2.5 sm:py-1",
          productCount > 0 ? "border-blue-500/15 bg-blue-500/10 text-blue-700 dark:text-blue-300" : "border-border bg-muted/60 text-muted-foreground",
        )}>
          <Package aria-hidden="true" className="hidden size-3 shrink-0 sm:block" />
          <span>{numberFormatter.format(productCount)} 件<span className="sr-only sm:not-sr-only">商品</span></span>
        </span>
        {actions && (
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1 sm:border-l sm:border-border sm:pl-3">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 rounded-full text-muted-foreground"
              aria-label={`编辑${label}：${name}`}
              title="编辑"
              onClick={actions.onEdit}
            >
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
              aria-label={`删除${label}：${name}`}
              title="删除"
              onClick={actions.onDelete}
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
