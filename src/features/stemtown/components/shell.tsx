import { BarChart3, Table2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Section — bản rút gọn của DashboardShell gốc (Lovable).
 * Bỏ toàn bộ vỏ ngoài (sidebar / header app / footer / logo) vì layout xembaocao
 * (_authenticated/route.tsx) đã cung cấp AppSidebar + AppHeader. Ở đây chỉ giữ:
 * tiêu đề mục, badge trạng thái, và toggle Dashboard/Dạng bảng.
 * Giữ nguyên tên export "DashboardShell" để 3 view không phải sửa import.
 */
export function DashboardShell({
  title,
  description,
  children,
  tableView,
  badge,
  actions,
}: {
  title: string;
  description: string;
  children: ReactNode;
  tableView?: ReactNode;
  badge?: string;
  actions?: ReactNode;
}) {
  const [view, setView] = useState<"dashboard" | "table">("dashboard");

  return (
    <div className="space-y-3" data-shell-root>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <div data-shell-actions className="flex flex-wrap items-center gap-2" />
          {actions}
          {tableView && (
            <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1">
              {(
                [
                  { id: "dashboard", label: "Dashboard", icon: BarChart3 },
                  { id: "table", label: "Dạng bảng", icon: Table2 },
                ] as const
              ).map((t) => (
                <span key={t.id} className="group relative inline-flex">
                <button
                  type="button"
                  onClick={() => setView(t.id)}
                  aria-label={t.label}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-medium transition-colors",
                    view === t.id
                      ? "bg-secondary text-secondary-foreground"
                      : "text-muted-foreground hover:bg-secondary/60",
                  )}
                >
                  <t.icon className="size-4" />
                </button>
                <span role="tooltip" className="pointer-events-none absolute right-0 top-full z-50 mt-1.5 hidden whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-medium text-background shadow-md group-hover:block">{t.label}</span>
                </span>
              ))}
            </div>
          )}
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            <span className="size-1.5 rounded-full bg-success" aria-hidden />
            {badge ?? "Dữ liệu hợp lệ"}
          </span>
        </div>
      </div>

      {tableView && view === "table" ? tableView : children}
    </div>
  );
}
