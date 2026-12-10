import type { ComponentPropsWithRef, ReactNode } from "react";
import { cn } from "@/lib/utils";

type OrderActionButtonProps = ComponentPropsWithRef<"button"> & {
  label: string;
  icon: ReactNode;
  variant?: "default" | "primary" | "accent";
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
        "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-[11px] font-semibold leading-none transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed sm:text-xs",
        iconOnly
          ? "size-7 cursor-pointer bg-foreground/5 p-0 text-muted-foreground enabled:hover:bg-foreground/10 enabled:hover:text-foreground disabled:opacity-45"
          : "h-7 shrink-0 cursor-pointer px-2.5 sm:h-8 sm:px-3",
        !iconOnly && mobileIconOnly && "aspect-square px-0 sm:aspect-auto sm:px-3",
        !iconOnly && (variant === "primary"
          ? "bg-emerald-600 text-white enabled:hover:bg-emerald-700 disabled:bg-foreground/5 disabled:text-muted-foreground/65 dark:bg-emerald-500 dark:text-emerald-950 dark:enabled:hover:bg-emerald-400 dark:disabled:bg-foreground/5 dark:disabled:text-muted-foreground/65"
          : variant === "accent"
            ? "bg-sky-500/10 text-sky-800 enabled:hover:bg-sky-500/20 disabled:opacity-45 dark:text-sky-300"
            : "bg-foreground/6 text-foreground enabled:hover:bg-foreground/10 aria-expanded:bg-foreground/10 disabled:opacity-45"),
        className,
      )}
    >
      {icon}
      <span className={cn(iconOnly ? "sr-only" : mobileIconOnly ? "sr-only sm:not-sr-only sm:inline" : "")}>{label}</span>
    </button>
  );
}
