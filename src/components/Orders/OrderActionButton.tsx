import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/utils";

type OrderActionButtonProps = ComponentPropsWithRef<"button"> & {
  label: string;
  icon: ReactNode;
  variant?: "default" | "primary";
  mobileIconOnly?: boolean;
  iconOnly?: boolean;
};

export function OrderActionButton({
  label,
  icon,
  variant = "default",
  title,
  mobileIconOnly = false,
  iconOnly = false,
  className,
  ...props
}: OrderActionButtonProps) {
  return (
    <button
      type="button"
      title={title || label}
      aria-label={label}
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-[11px] font-medium transition-all disabled:cursor-not-allowed sm:text-[13px]",
        iconOnly
          ? "h-7 w-7 cursor-pointer border border-transparent bg-black/[0.025] p-0 text-muted-foreground hover:bg-black/[0.06] hover:text-foreground disabled:opacity-40 dark:bg-white/[0.035] dark:hover:bg-white/[0.08]"
          : "h-7 cursor-pointer px-2.5 sm:h-8 sm:px-3.5",
        !iconOnly && mobileIconOnly && "aspect-square px-0 sm:aspect-auto sm:px-3.5",
        !iconOnly && (variant === "primary"
          ? "bg-foreground text-background shadow-xs hover:opacity-90 disabled:border disabled:border-black/8 disabled:bg-black/[0.035] disabled:text-muted-foreground/55 disabled:shadow-none dark:bg-white dark:text-black dark:disabled:border-white/10 dark:disabled:bg-white/[0.04] dark:disabled:text-white/35"
          : "border border-black/8 bg-white/85 text-foreground shadow-xs hover:bg-white disabled:opacity-45 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/8"),
        className,
      )}
    >
      {icon}
      <span className={cn(iconOnly ? "sr-only" : mobileIconOnly ? "sr-only sm:not-sr-only sm:inline" : "")}>{label}</span>
    </button>
  );
}
