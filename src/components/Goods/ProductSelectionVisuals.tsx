import Image from "next/image";
import { Check, Package } from "lucide-react";
import { cn } from "@/lib/utils";

export function ProductSelectionIndicator({ selected, alreadySelected, className }: {
  selected: boolean;
  alreadySelected?: boolean;
  className?: string;
}) {
  return (
    <span aria-hidden="true" className={cn(
      "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
      selected
        ? "border-foreground bg-foreground text-background shadow-xs dark:border-white dark:bg-white dark:text-black"
        : alreadySelected
          ? "border-emerald-500 bg-emerald-500 text-white"
          : "border-black/20 bg-white/85 dark:border-white/25 dark:bg-black/35 group-hover:border-foreground/60 dark:group-hover:border-white/70",
      className,
    )}>
      {(selected || alreadySelected) && <Check size={11} strokeWidth={3.5} />}
    </span>
  );
}

export function ProductSelectionThumbnail({ image, name, grid = false }: {
  image?: string | null;
  name: string;
  grid?: boolean;
}) {
  const size = grid ? 240 : 44;
  return (
    <div
      className={cn(
        "relative overflow-hidden bg-black/[0.03] dark:bg-white/[0.04]",
        grid
          ? "aspect-square w-full border-b border-black/[0.05] dark:border-white/[0.06]"
          : "size-10.5 shrink-0 rounded-xl border border-black/[0.06] dark:border-white/[0.08]"
      )}
    >
      {image ? (
        <Image
          src={image}
          alt={name}
          width={size}
          height={size}
          className="h-full w-full object-cover"
          unoptimized
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-muted-foreground/45">
          <Package size={grid ? 24 : 17} strokeWidth={1.6} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
