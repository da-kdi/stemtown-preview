import { Bell, Bot, ChevronDown, GraduationCap, LifeBuoy, Moon, PanelLeft, Presentation, Sun } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import kdiLogo from "@/standalone/kdi-logo.png";

/** Vỏ ngoài mô phỏng hệ thống báo cáo nội bộ: sidebar + header. Chỉ dùng cho bản HTML standalone. */
export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const [dark, setDark] = useState(false);
  const [groups, setGroups] = useState({ report: true, system: true });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const Group = ({ k, label, children: c }: { k: "report" | "system"; label: string; children: ReactNode }) => (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setGroups((g) => ({ ...g, [k]: !g[k] }))}
        className="flex w-full items-center justify-between px-3 py-2 text-xs font-bold tracking-wide text-[#F5A524]"
      >
        {label}
        <ChevronDown className={cn("size-4 transition-transform", !groups[k] && "-rotate-90")} />
      </button>
      {groups[k] && <div className="space-y-1 px-1">{c}</div>}
    </div>
  );

  return (
    <div className="stemtown-scope flex min-h-screen bg-background text-foreground" style={{ fontFamily: "'Segoe UI', Inter, system-ui, sans-serif", ["--stem-top" as string]: "3.5rem" }}>
      <aside
        data-app-chrome
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col overflow-hidden bg-[#10275C] text-white transition-[width] md:flex",
          open ? "w-60" : "w-14",
        )}
      >
        {open ? (
          <>
            <div className="flex-1 overflow-y-auto pt-4">
              <Group k="report" label="BÁO CÁO">
                <div className="flex items-center gap-2 rounded-md bg-white/10 px-3 py-2 text-sm font-semibold">
                  <Presentation className="size-4" /> STEM TOWN
                </div>
              </Group>
              <Group k="system" label="HỆ THỐNG">
                <div className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-white/90 hover:bg-white/10">
                  <LifeBuoy className="size-4" /> Liên hệ hỗ trợ
                </div>
              </Group>
            </div>
            <div className="p-3 text-[11px] text-white/80">
              @Phòng Công Nghệ · KDI Education
              <br />
              Ver 2.3
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center gap-2 pt-4">
            <div title="STEM TOWN" className="grid size-9 place-items-center rounded-lg bg-[#1C4C97]">
              <GraduationCap className="size-4" />
            </div>
            <div title="Liên hệ hỗ trợ" className="grid size-9 place-items-center rounded-lg text-white/90 hover:bg-white/10">
              <LifeBuoy className="size-4" />
            </div>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header data-app-chrome className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-card px-4">
          <button type="button" onClick={() => setOpen((o) => !o)} aria-label="Ẩn/hiện menu" className="rounded-md p-1.5 hover:bg-secondary">
            <PanelLeft className="size-5" />
          </button>
          <img src={kdiLogo} alt="KDI education" className="h-9 rounded bg-white px-1" />
          <span className="ml-1 hidden text-sm text-muted-foreground sm:inline">Hệ thống báo cáo nội bộ</span>
          <div className="ml-auto flex items-center gap-3">
            <Bell className="size-4 text-muted-foreground" />
            <div className="inline-flex rounded-full border border-border p-0.5">
              <button type="button" onClick={() => setDark(false)} aria-label="Sáng" className={cn("rounded-full p-1.5", !dark && "bg-[#1C4C97] text-white")}>
                <Sun className="size-4" />
              </button>
              <button type="button" onClick={() => setDark(true)} aria-label="Tối" className={cn("rounded-full p-1.5", dark && "bg-[#1C4C97] text-white")}>
                <Moon className="size-4" />
              </button>
            </div>
            <div className="flex items-center gap-2 text-sm font-medium">
              <span className="grid size-7 place-items-center rounded-full bg-secondary text-xs">T</span>
              <span className="hidden sm:inline">Thái Thị Ngọc Tuyền</span>
              <ChevronDown className="size-4 text-muted-foreground" />
            </div>
          </div>
        </header>
        <main className="min-w-0 flex-1 p-4">{children}</main>
        <button type="button" aria-label="Trợ lý" className="fixed bottom-4 right-4 z-40 grid size-11 place-items-center rounded-full bg-[#2C8FF9] text-white shadow-lg">
          <Bot className="size-5" />
        </button>
      </div>
    </div>
  );
}
