import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { TOTAL_COLOR } from "@/features/stemtown/components/chart-kit";

export const EMPTY_TEXT = "Không có dữ liệu phù hợp với bộ lọc hiện tại.";
export const LOADING_TEXT = "Đang tải dữ liệu...";
export const ERROR_TEXT = "Không thể tải dữ liệu. Vui lòng thử lại.";
export const UNAVAILABLE_TEXT = "Chưa đủ dữ liệu để tính chỉ số này.";

export function Panel({
  title,
  subtitle,
  code,
  action,
  isEmpty,
  className,
  headerClassName,
  children,
}: {
  title: string;
  subtitle?: string;
  code?: string;
  action?: ReactNode;
  isEmpty?: boolean;
  className?: string;
  /** Dùng để cố định chiều cao tiêu đề khi nhiều panel nằm cùng hàng. */
  headerClassName?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("min-w-0 rounded-xl border border-border bg-card p-4 shadow-xs", className)}>
      <div className={cn("mb-3 flex flex-wrap items-start justify-between gap-2", headerClassName)}>
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold" title={title}>
            {title}
          </h2>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-2">
          {action}
          {code && (
            <span className="rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              {code}
            </span>
          )}
        </div>
      </div>
      {isEmpty ? (
        <p className="flex h-48 items-center justify-center text-sm text-muted-foreground">{EMPTY_TEXT}</p>
      ) : (
        children
      )}
    </section>
  );
}

export function InsightList({ items }: { items: string[] }) {
  return (
    <ul className="grid gap-2 md:grid-cols-2">
      {items.map((t) => (
        <li
          key={t}
          className="flex gap-2 rounded-lg border border-border bg-secondary/50 px-3 py-2 text-sm font-medium"
          style={{ color: TOTAL_COLOR }}
        >
          <span className="mt-1 size-1.5 shrink-0 rounded-full" style={{ background: TOTAL_COLOR }} aria-hidden />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

/** Tiêu đề khu vực lớn trong trang (vd "Doanh thu & sản phẩm", "Nhân viên") — chỉ để định hướng
 *  thị giác khi cuộn trang, KHÔNG phải tab (vẫn 1 trang cuộn dài). */
export function SectionHeader({
  title,
  subtitle,
  icon,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="mt-4 flex items-center gap-2.5 border-b border-border pb-2 first:mt-0">
      {icon && <span className="text-primary">{icon}</span>}
      <div className="min-w-0">
        <h2 className="text-base font-bold tracking-tight text-foreground">{title}</h2>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  );
}

/** Tiêu đề khu vực con (vd "Khách có thông tin" bên trong "Khách hàng"). */
export function SubSectionHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mt-1 flex items-baseline gap-2">
      <h3 className="text-sm font-semibold text-secondary-foreground">{title}</h3>
      {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
    </div>
  );
}
