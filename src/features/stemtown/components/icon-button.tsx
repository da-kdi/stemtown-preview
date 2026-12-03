import type { ComponentType, ReactNode } from "react";

import { cn } from "@/lib/utils";

/** Nút chỉ có icon; tên hiện ở tooltip khi hover/focus (và là aria-label). */
export function IconButton({
  label,
  icon: Icon,
  onClick,
  disabled,
  active,
  primary,
  spin,
  tip,
}: {
  label: string;
  icon: ComponentType<{ className?: string }>;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
  primary?: boolean;
  spin?: boolean;
  /** Nội dung tooltip khác với nhãn (ví dụ thêm giờ cập nhật). */
  tip?: ReactNode;
}) {
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        disabled={disabled}
        className={cn(
          "inline-flex size-8 items-center justify-center rounded-md border text-foreground transition-colors disabled:opacity-60",
          primary || active
            ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90"
            : "border-border bg-card hover:bg-secondary",
        )}
      >
        <Icon className={cn("size-4", spin && "animate-spin")} />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-50 mt-1.5 hidden whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md group-hover:block group-focus-within:block"
      >
        {tip ?? label}
      </span>
    </span>
  );
}
