import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Building2, Check, ChevronDown, FilterX, LayoutGrid, Loader2, Maximize, Minimize, RefreshCw, RotateCcw, ShieldCheck, ShoppingBag, Wallet } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { IconButton } from "@/features/stemtown/components/icon-button";
import { cn } from "@/lib/utils";

import { loadStemtownData } from "@/features/stemtown/lib/data-source";
import { OverviewPage } from "@/features/stemtown/views/overview";
import { B2CPage } from "@/features/stemtown/views/b2c";
import { B2BPage, type B2BSection } from "@/features/stemtown/views/b2b";
import { CostStructurePage } from "@/features/stemtown/views/cost-structure";
import { AdminPage } from "@/features/stemtown/views/admin";
import { PermScope, accessActions, useAccess, type ResourceKey } from "@/features/stemtown/lib/access";

type TabDef = {
  key: string;
  label: string;
  icon: typeof LayoutGrid;
  /** Có `items` → tab sổ xuống để chọn mục con (mỗi mục là 1 nguồn dữ liệu / 1 trang con). */
  items?: { key: string; label: string; hint: string }[];
  render: (sub: string) => React.ReactNode;
};

const TABS: TabDef[] = [
  { key: "overview", label: "Tổng quan", icon: LayoutGrid, render: () => <OverviewPage /> },
  { key: "b2c", label: "B2C - Khách lẻ", icon: ShoppingBag, render: () => <B2CPage /> },
  {
    key: "b2b",
    label: "B2B - Khách đoàn",
    icon: Building2,
    items: [
      { key: "acceptance", label: "Nghiệm thu", hint: "Doanh thu từ biên bản nghiệm thu" },
      { key: "tours", label: "Lịch tour", hint: "Lịch tham quan, slot, công suất" },
    ],
    render: (sub) => <B2BPage section={sub as B2BSection} />,
  },
  {
    key: "cost",
    label: "Cấu trúc chi phí",
    icon: Wallet,
    render: () => <CostStructurePage />,
  },
  { key: "admin", label: "Quản trị", icon: ShieldCheck, render: () => <AdminPage /> },
];

/**
 * Dashboard STEM TOWN — nạp dữ liệu từ Google Sheet rồi render 3 view.
 * Tối ưu: giữ tab đã mở trong DOM (không dựng lại mỗi lần đổi tab -> đổi tức thì);
 * gắn dataUpdatedAt vào key nên khi "Làm mới dữ liệu" thì tab đang xem tự cập nhật ngay.
 */
export function StemtownDashboard() {
  const { isLoading, isError, error, isSuccess, refetch, isFetching, dataUpdatedAt } = useQuery({
    queryKey: ["stemtown-data"],
    queryFn: loadStemtownData,
    // Giữ dữ liệu trong bộ nhớ suốt phiên làm việc: không tự hết hạn (staleTime) và
    // không bị dọn khỏi cache (gcTime) khi rời tab rồi quay lại — chỉ tải lại thật sự
    // khi F5 (QueryClient được tạo mới hoàn toàn) hoặc khi bấm nút "Làm mới dữ liệu".
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const [resetKey, setResetKey] = useState(0);
  /** Chế độ trình chiếu: ẩn sidebar/header của app, bật toàn màn hình (nếu trình duyệt cho phép). */
  const [present, setPresent] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("stem-present", present);
    return () => document.documentElement.classList.remove("stem-present");
  }, [present]);
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setPresent(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPresent(false);
    };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  const togglePresent = () => {
    if (present) {
      setPresent(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      return;
    }
    setPresent(true);
    // Trong khung nhúng có thể bị chặn: vẫn giữ chế độ trình chiếu (ẩn menu) dù không vào được toàn màn hình.
    void document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const updatedAt = dataUpdatedAt
    ? (() => {
        const d = new Date(dataUpdatedAt);
        const z = (n: number) => String(n).padStart(2, "0");
        return `${z(d.getHours())}:${z(d.getMinutes())} ${z(d.getDate())}/${z(d.getMonth() + 1)}`;
      })()
    : "—";
  const { can, acting } = useAccess();
  const [active, setActive] = useState<string>("overview");
  const [sub, setSub] = useState<Record<string, string>>({ b2b: "acceptance" });
  // Chỉ hiện tab / mục con mà tài khoản đang dùng có quyền Xem
  const tabsVisible = TABS.map((t) => {
    if (!t.items) return can(t.key, "view") ? t : null;
    const items = t.items.filter((i) => can(`${t.key}.${i.key}`, "view"));
    return items.length ? { ...t, items } : null;
  }).filter((t): t is TabDef => t !== null);
  const scopeOf = (k: string): ResourceKey => {
    const t = TABS.find((x) => x.key === k);
    return (t?.items ? `${k}.${sub[k] ?? t.items[0]!.key}` : k) as ResourceKey;
  };
  useEffect(() => {
    // Đổi quyền / đổi "xem thử" làm tab hiện tại mất quyền → chuyển sang tab đầu tiên còn xem được
    if (!tabsVisible.some((t) => t.key === active) && tabsVisible[0]) {
      setActive(tabsVisible[0].key);
      setVisited((v) => ({ ...v, [tabsVisible[0]!.key]: true }));
    }
    const b = tabsVisible.find((t) => t.key === "b2b");
    if (b?.items && !b.items.some((i) => i.key === sub["b2b"])) setSub((v) => ({ ...v, b2b: b.items![0]!.key }));
  });
  const [menu, setMenu] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const off = (e: MouseEvent) => {
      if (!barRef.current?.contains(e.target as Node)) setMenu(null);
    };
    document.addEventListener("mousedown", off);
    return () => document.removeEventListener("mousedown", off);
  }, [menu]);
  const [visited, setVisited] = useState<Record<string, boolean>>({ overview: true });

  const show = (k: string) => {
    setActive(k);
    setVisited((v) => (v[k] ? v : { ...v, [k]: true }));
  };

  return (
    <div className="stemtown-scope space-y-3">
      {present && (
        <button
          type="button"
          onClick={togglePresent}
          className="fixed right-3 top-2 z-50 inline-flex items-center gap-1.5 rounded-full border border-border bg-card/90 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm backdrop-blur hover:text-foreground"
        >
          <Minimize className="h-3.5 w-3.5" /> Thoát (Esc)
        </button>
      )}
      <div data-stem-bar className="sticky top-[var(--stem-top,0px)] z-20 -mx-1 flex flex-wrap items-center gap-3 bg-background/95 px-1 py-2 backdrop-blur">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-2xl font-bold">STEM TOWN</h1>
          {isSuccess && <div ref={barRef} className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-muted p-1 text-muted-foreground">
            {tabsVisible.map((t) => {
              const isActive = active === t.key;
              const cls = cn(
                "inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                isActive ? "bg-background text-foreground shadow-sm" : "hover:text-foreground",
              );
              if (!t.items) {
                return (
                  <button key={t.key} type="button" onClick={() => (setMenu(null), show(t.key))} className={cls}>
                    <t.icon className="h-4 w-4" /> {t.label}
                  </button>
                );
              }
              const cur = t.items.find((i) => i.key === sub[t.key]) ?? t.items[0]!;
              return (
                <div key={t.key} className="relative">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={menu === t.key}
                    onClick={() => setMenu((m) => (m === t.key ? null : t.key))}
                    className={cls}
                  >
                    <t.icon className="h-4 w-4" /> {t.label}
                    {isActive && <span className="font-normal text-muted-foreground">· {cur.label}</span>}
                    <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", menu === t.key && "rotate-180")} />
                  </button>
                  {menu === t.key && (
                    <div role="menu" className="absolute left-0 top-full z-30 mt-1 min-w-56 rounded-lg border border-border bg-card p-1 text-foreground shadow-lg">
                      {t.items.map((it) => {
                        const on = isActive && cur.key === it.key;
                        return (
                          <button
                            key={it.key}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setSub((v) => ({ ...v, [t.key]: it.key }));
                              setMenu(null);
                              show(t.key);
                            }}
                            className={cn("flex w-full items-start gap-2 rounded-md px-3 py-2 text-left hover:bg-secondary", on && "bg-secondary")}
                          >
                            <Check className={cn("mt-0.5 h-4 w-4 shrink-0 text-primary", !on && "invisible")} />
                            <span>
                              <span className="block text-sm font-medium">{it.label}</span>
                              <span className="block text-xs text-muted-foreground">{it.hint}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>}
        </div>
        {isSuccess && (
          <div className="ml-auto flex items-center gap-1.5">
            {can(scopeOf(active), "refresh") && (
              <>
                <IconButton label="Làm mới dữ liệu" tip={`Làm mới dữ liệu · cập nhật lúc ${updatedAt}`} icon={RotateCcw} onClick={() => void refetch()} disabled={isFetching} spin={isFetching} />
                <IconButton label="Đồng bộ ngay" icon={RefreshCw} onClick={() => void refetch()} disabled={isFetching} spin={isFetching} />
              </>
            )}
            <IconButton label="Đặt lại tất cả" icon={FilterX} onClick={() => setResetKey((k) => k + 1)} />
            <IconButton label={present ? "Thoát trình chiếu" : "Trình chiếu (toàn màn hình)"} icon={present ? Minimize : Maximize} onClick={togglePresent} active={present} />
          </div>
        )}
      </div>

      {acting && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E36511]/40 bg-[#E36511]/10 px-3 py-2 text-sm">
          <span className="font-medium text-[#E36511]">Đang xem thử với quyền của {acting.name}</span>
          <button type="button" onClick={() => accessActions.actAs(null)} className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium hover:bg-secondary">
            Thoát xem thử
          </button>
        </div>
      )}

      {isLoading && (
        <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Đang đồng bộ dữ liệu từ các nguồn..
        </div>
      )}

      {isError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6">
          <div className="flex items-center gap-2 font-semibold text-destructive">
            <AlertTriangle className="h-5 w-5" /> Không tải được dữ liệu từ Google Sheet
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {error instanceof Error ? error.message : "Lỗi không xác định."}
          </p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => void refetch()}>
            <RotateCcw className="mr-2 h-4 w-4" /> Thử lại
          </Button>
        </div>
      )}

      {isSuccess && (
        <>
          <div className="mt-4">
            {TABS.map((t) =>
              visited[t.key] ? (
                // key kèm dataUpdatedAt: refetch -> remount -> tính lại số mới ngay trên tab đang xem
                <div key={`${t.key}-${dataUpdatedAt}-${resetKey}`} hidden={active !== t.key}>
                  {tabsVisible.some((v) => v.key === t.key) && (
                    <PermScope.Provider value={scopeOf(t.key)}>{t.render(sub[t.key] ?? "")}</PermScope.Provider>
                  )}
                </div>
              ) : null,
            )}
          </div>
        </>
      )}
    </div>
  );
}
