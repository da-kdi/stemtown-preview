import { useAccess } from "@/features/stemtown/lib/access";
import { createPortal } from "react-dom";
import { useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { TooltipBox, axisProps } from "@/features/stemtown/components/chart-kit";
import { Panel } from "@/features/stemtown/components/panel";
import { formatNumber } from "@/features/stemtown/lib/format";
import {
  DOW,
  PERIODS,
  RULES,
  EMPTY_FILTERS,
  buckets,
  byLevel,
  bySale,
  bySegment,
  capSummary,
  coop,
  cva,
  dimOk,
  dmShort,
  dmy,
  inP,
  jsDay,
  kpi,
  money,
  onlyTours,
  pct,
  periodOf,
  prevPeriod,
  qOk,
  statusOf,
  sum,
  todoOf,
  topSchools,
  trend,
  fyOf,
  type B2BTour,
  type Status,
  type CapMap,
  type Cfg,
  type CoopGran,
  type DQ,
  type Filters,
  type Gran,
  type Kpi,
  type PeriodKey,
} from "@/features/stemtown/lib/tour-b2b";
import { cn } from "@/lib/utils";

/* Màu đã kiểm tra: dự kiến #2C8FF9, nghiệm thu #1C4C97, cam chỉ cho cảnh báo. */
const C_PLAN = "#2C8FF9";
const C_DONE = "#1C4C97";
const C_WARN = "#E36511";
const C_OK = "#1E8E5A";

export type B2BModel = {
  tours: B2BTour[];
  dq: DQ[];
  cap: CapMap;
  cfg: Cfg;
  today: string;
  srcLabel: string;
  srcAt: string;
};

/* ------------------------------ phần dùng chung ------------------------------ */

function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { k: T; l: string }[] }) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-input text-xs">
      {options.map((o) => (
        <button
          key={o.k}
          type="button"
          onClick={() => onChange(o.k)}
          className={cn("px-2.5 py-1 font-semibold transition-colors", value === o.k ? "bg-[var(--brand-dark)] text-white" : "bg-background text-muted-foreground hover:bg-secondary")}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

const sel = "h-9 rounded-md border border-input bg-card px-2.5 text-sm";

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground", className)}>
      {label}
      {children}
    </label>
  );
}

function HBars({
  items,
  fmt,
  onPick,
  selected,
  color = C_PLAN,
}: {
  items: { key: string; label: string; v: number; color?: string; tip: string }[];
  fmt: (v: number) => string;
  onPick?: (key: string) => void;
  selected?: string;
  color?: string;
}) {
  const mx = Math.max(1, ...items.map((i) => i.v));
  if (!items.length) return <p className="py-8 text-center text-sm text-muted-foreground">Không có dữ liệu phù hợp với bộ lọc hiện tại.</p>;
  return (
    <div className="flex flex-col gap-0">
      {items.map((it) => (
        <button
          key={it.key}
          type="button"
          title={it.tip}
          onClick={() => onPick?.(it.key)}
          className={cn("grid grid-cols-[minmax(0,38%)_minmax(0,1fr)_auto] items-center gap-2 rounded px-1 py-1 text-left text-xs hover:bg-secondary", selected === it.key && "bg-secondary")}
        >
          <span className="truncate">{it.label}</span>
          <span className="relative h-4">
            <i className="absolute inset-y-0 left-0 " style={{ width: `${(it.v / mx) * 100}%`, background: it.color ?? color }} />
          </span>
          <span className="whitespace-nowrap text-right text-[11px] font-medium tabular-nums text-foreground">{fmt(it.v)}</span>
        </button>
      ))}
    </div>
  );
}

const ST_LABEL: Record<Status, string> = { nodate: "Chưa chốt ngày", up: "Sắp tới", nt: "Đã nghiệm thu", chont: "Chờ nghiệm thu", old: "Đã đi (trước kỳ theo dõi)" };

/** Hồ sơ một trường: gom số tour, HS, doanh thu, Sale phụ trách và danh sách tour vào một khối dễ đọc. */
function SchoolProfile({ rows, k, today, cfg, detail, onToggle, onBack }: { rows: B2BTour[]; k: Kpi; today: string; cfg: Cfg; detail: boolean; onToggle: () => void; onBack: () => void }) {
  const tours = [...rows].filter((t) => t.kind === "tour").sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
  const name = tours[0]?.ten ?? "";
  const levels = [...new Set(tours.map((t) => t.lv).filter(Boolean))].join(", ");
  const sales = [...new Set(tours.map((t) => t.sale).filter(Boolean))].join(", ");
  const kv = [...new Set(tours.map((t) => t.kv).filter(Boolean))].join(", ");
  const cnt = (st: Status) => tours.filter((t) => statusOf(t, today, cfg) === st).length;
  const next = tours.find((t) => t.date && t.date >= today);
  const last = [...tours].reverse().find((t) => t.date && t.date < today);
  const tile = (label: string, value: ReactNode, sub?: ReactNode) => (
    <div className="rounded-lg border border-border bg-card px-3 py-2.5">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-xl font-bold tabular-nums text-primary">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
  return (
    <section className="rounded-xl border border-primary/40 bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Hồ sơ trường</p>
          <h2 className="truncate text-lg font-bold text-[var(--brand-dark)]" title={name}>{name}</h2>
          <p className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
            {levels && <span>Cấp học: <b className="text-foreground">{levels}</b></span>}
            {sales && <span>Sale phụ trách: <b className="text-foreground">{sales}</b></span>}
            {kv && <span>Khu vực: <b className="text-foreground">{kv}</b></span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onToggle} className="rounded-md border border-input px-2.5 py-1 text-xs font-semibold hover:bg-secondary">
            {detail ? "Ẩn thống kê chi tiết ▴" : "Xem thống kê chi tiết ▾"}
          </button>
          <button type="button" onClick={onBack} className="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
            Xem tất cả trường
          </button>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {tile("Số tour", k.n, [cnt("nt") && `${cnt("nt")} đã nghiệm thu`, cnt("up") && `${cnt("up")} sắp tới`, cnt("chont") && `${cnt("chont")} chờ nghiệm thu`, cnt("nodate") && `${cnt("nodate")} chưa chốt ngày`].filter(Boolean).join(" · ") || undefined)}
        {tile("HS theo hợp đồng", <>{formatNumber(k.hs)} <span className="text-xs font-medium text-muted-foreground">HS</span></>, k.ttHs ? `Nghiệm thu ${formatNumber(k.tt)}/${formatNumber(k.ttHs)}` : "Chưa có điểm danh")}
        {tile("Doanh thu dự kiến", money(k.dk))}
        {tile("Doanh thu nghiệm thu", k.ntN ? money(k.nt) : "—", k.ntN ? `${k.ntN} tour · dự kiến ${money(k.ntDk)}` : "Chưa có tour nghiệm thu")}
        {tile("Tour gần nhất", last?.date ? dmy(last.date) : "—", last ? ST_LABEL[statusOf(last, today, cfg)] : undefined)}
        {tile("Tour sắp tới", next?.date ? dmy(next.date) : "—", next ? `${next.gio || ""} · ${formatNumber(next.hs)} HS`.replace(/^ · /, "") : undefined)}
      </div>
      <div className="mt-3 overflow-x-auto rounded-lg border border-border/60">
        <table className="w-full min-w-[760px] text-xs">
          <thead>
            <tr className="bg-secondary text-left text-muted-foreground">
              {["Ngày", "Khung giờ", "Khối / cấp", "HS HĐ", "HS nghiệm thu", "Giá vé", "DT dự kiến", "DT nghiệm thu", "Sale", "Tiến độ", "Trạng thái"].map((h, i) => (
                <th key={h} className={cn("px-2 py-1.5 font-semibold", i >= 3 && i <= 7 && "text-right")}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tours.map((t, i) => (
              <tr key={i} className="border-t border-border/60">
                <td className="whitespace-nowrap px-2 py-1.5 font-semibold">{t.date ? dmy(t.date) : t.ngayTxt || "—"}</td>
                <td className="whitespace-nowrap px-2 py-1.5">{t.gio || "—"}</td>
                <td className="px-2 py-1.5">{[t.khoi, t.lv].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatNumber(t.hs)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{t.tt != null ? formatNumber(t.tt) : "—"}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{t.free ? "Miễn phí" : t.gia != null ? formatNumber(t.gia) : "—"}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{t.dtdk != null ? money(t.dtdk) : "—"}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{t.dtnt != null && t.tt != null ? money(t.dtnt) : "—"}</td>
                <td className="whitespace-nowrap px-2 py-1.5">{t.sale || "—"}</td>
                <td className="px-2 py-1.5">{t.tiendo || "—"}</td>
                <td className="whitespace-nowrap px-2 py-1.5 font-medium">{ST_LABEL[statusOf(t, today, cfg)]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function Info({ text }: { text: string }) {
  return (
    <span title={text} className="inline-grid size-4 shrink-0 cursor-help place-items-center rounded-full border border-muted-foreground/60 text-[10px] font-bold text-muted-foreground">
      i
    </span>
  );
}

function TourKpi({ label, def, value, unit, delta, sub }: { label: string; def: string; value: string; unit?: string; delta?: ReactNode; sub: ReactNode }) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        {label}
        <Info text={def} />
      </div>
      <p className="mt-2 flex items-baseline gap-1 text-2xl font-semibold tracking-tight text-primary">
        {value}
        {unit && <span className="text-sm font-normal text-muted-foreground">{unit}</span>}
      </p>
      {delta && <div className="mt-1 text-xs">{delta}</div>}
      <div className="mt-1 text-xs text-muted-foreground">{sub}</div>
    </div>
  );
}

function Delta({ a, b, label }: { a: number; b: number; label: string }) {
  if (!b) return <span className="text-muted-foreground" title={`Kỳ trước (${label}) chưa có số`}>Kỳ trước: —</span>;
  const d = a / b - 1;
  return (
    <>
      <b style={{ color: d === 0 ? undefined : d > 0 ? C_OK : C_WARN }}>
        {d > 0 ? "▲" : d < 0 ? "▼" : "■"} {Math.abs(Math.round(d * 100))}%
      </b>
      <span className="text-muted-foreground" title={`So với kỳ trước (${label})`}> vs kỳ trước</span>
    </>
  );
}

/* ------------------------------ trang chính ------------------------------ */

type ListTab = "up" | "upnc" | "nodate" | "chont" | "past" | "all";
const TAB_LABEL: Record<ListTab, string> = {
  up: "Sắp tới",
  upnc: "Sắp tới chưa chốt HĐ",
  nodate: "Chưa chốt ngày",
  chont: "Chờ nghiệm thu (mọi kỳ)",
  past: "Đã đi",
  all: "Tất cả",
};

export function TourInsights({ model, onGoCalendar, onPickDay, listHost, dayFocus, onClearDay }: { model: B2BModel; onGoCalendar: () => void; onPickDay: (d: string) => void; listHost?: HTMLElement | null; dayFocus?: string | null; onClearDay?: () => void }) {
  const { tours: all, dq, cap, cfg, today } = model;
  const T = useMemo(() => onlyTours(all), [all]);

  /** null = không chọn khoảng nào → tự lấy toàn bộ dữ liệu. */
  const [customSel, setCustomSel] = useState<{ from: string; to: string } | null>(null);
  const allR = useMemo(() => periodOf("all", today, all), [today, all]);
  const custom = customSel ?? { from: allR[0], to: allR[1] };
  const setCustom = (v: { from: string; to: string } | ((c: { from: string; to: string }) => { from: string; to: string })) =>
    setCustomSel(typeof v === "function" ? v(custom) : v);
  const per: PeriodKey = "custom";
  const [f, setF] = useState<Filters>(EMPTY_FILTERS);
  const setFilter = (k: keyof Filters, v: string) => setF((s) => ({ ...s, [k]: s[k] === v && k !== "q" ? "" : v }));
  const [fy, setFy] = useState<number | null>(null);
  const [met, setMet] = useState<"dt" | "hs" | "ut">("dt");
  const [gr, setGr] = useState<Gran>("m");
  const [segM, setSegM] = useState<"n" | "hs">("n");
  const [top, setTop] = useState<10 | 20>(10);
  const [hg, setHg] = useState<CoopGran>("y");
  const [hn, setHn] = useState<20 | 0>(20);
  const [tab, setTab] = useState<ListTab>("up");
  const [sort, setSort] = useState<{ k: string; d: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [copied, setCopied] = useState("");
  const [detail, setDetail] = useState(false);

  /** Lọc chéo theo khoảng ngày: bấm tháng trên chart, hoặc bấm ngày trên lịch. Ngày trên lịch ưu tiên hơn. */
  const [chartFocus, setChartFocus] = useState<{ a: string; b: string; l: string } | null>(null);
  const pickBucket = (b: { a: string; b: string; l: string }) => setChartFocus((c) => (c && c.a === b.a && c.b === b.b ? null : b));
  const searching = f.q.trim() !== "";
  // Đang tìm kiếm: quét toàn bộ dữ liệu, không giới hạn trong khoảng ngày đang chọn.
  const P0 = useMemo(() => periodOf(searching ? "all" : per, today, all, custom), [searching, per, today, all, custom]);
  const P: [string, string] = dayFocus ? [dayFocus, dayFocus] : chartFocus ? [chartFocus.a, chartFocus.b] : P0;
  const PP = prevPeriod(P);
  const rows = useMemo(() => T.filter((t) => inP(t, P) && dimOk(t, f)), [T, P, f]);
  const prow = useMemo(() => T.filter((t) => inP(t, PP) && dimOk(t, f)), [T, PP, f]);
  const k = useMemo(() => kpi(rows), [rows]);
  const kp = useMemo(() => kpi(prow), [prow]);
  // Chỉ còn đúng một trường (do chọn trường hoặc tìm kiếm): hiện hồ sơ trường thay cho các chart so sánh.
  const profile = (!!f.school || f.q.trim() !== "") && new Set(rows.filter((t) => t.kind === "tour").map((t) => t.sk)).size === 1;
  const showStats = !profile || detail;
  const cs = useMemo(() => capSummary(cap, cfg, P, today), [cap, cfg, P, today]);
  const upRows = rows.filter((t) => statusOf(t, today, cfg) === "up");
  const todo = useMemo(() => todoOf(all, rows, cs, f, today, cfg), [all, rows, cs, f, today, cfg]);
  const lbPrev = `${dmShort(PP[0])}–${dmShort(PP[1])}`;

  const sales = useMemo(() => [...new Set(T.map((t) => t.sale))].sort((a, b) => a.localeCompare(b, "vi")), [T]);
  const fys = useMemo(() => [...new Set(all.filter((t) => t.date).map((t) => fyOf(t.date!)))].sort(), [all]);
  const fyV = fy != null && fys.includes(fy) ? fy : fys.includes(fyOf(today)) ? fyOf(today) : (fys[fys.length - 1] ?? fyOf(today));

  const age = Math.floor((Date.parse(today) - Date.parse(model.srcAt)) / 864e5);
  const xfList = [
    dayFocus && ["day", `Ngày: ${dmy(dayFocus)}`],
    !dayFocus && chartFocus && ["bucket", `Kỳ: ${chartFocus.l} (${dmShort(chartFocus.a)}–${dmShort(chartFocus.b)})`],
    f.level && ["level", `Cấp học: ${f.level}`],
    f.school && ["school", `Trường: ${T.find((t) => t.sk === f.school)?.ten ?? f.school}`],
    f.seg && ["seg", `Giá vé: ${f.seg}`],
    f.sale && ["sale", `Sale: ${f.sale}`],
    f.q.trim() && ["q", `Tìm: ${f.q.trim()} (toàn bộ thời gian)`],
  ].filter(Boolean) as [string, string][];

  const goTab = (t: ListTab) => {
    setTab(t);
    setPage(0);
    document.getElementById("tour-list-anchor")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const quick = useMemo(() => {
    const y = +today.slice(0, 4);
    const m = +today.slice(5, 7);
    const ymdOf = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
    const mon = (off: number): [string, string] => {
      const d = new Date(Date.UTC(y, m - 1 + off, 1));
      return [ymdOf(d.getUTCFullYear(), d.getUTCMonth() + 1, 1), ymdOf(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)];
    };
    const fy0 = fyOf(today);
    const fyR = (off: number): [string, string] => [`${fy0 + off}-07-01`, `${fy0 + off + 1}-06-30`];
    const monthsIn = (y - fy0) * 12 + (m - 7);
    const qR = (off: number): [string, string] => {
      const st = Math.floor(monthsIn / 3) * 3 + off * 3;
      const a = new Date(Date.UTC(fy0, 6 + st, 1));
      return [ymdOf(a.getUTCFullYear(), a.getUTCMonth() + 1, 1), ymdOf(a.getUTCFullYear(), a.getUTCMonth() + 4, 0)];
    };
    return [
      { label: "Tháng này", r: mon(0) },
      { label: "Tháng sau", r: mon(1) },
      { label: "Tháng trước", r: mon(-1) },
      { label: "Quý TC này", r: qR(0) },
      { label: "Quý TC trước", r: qR(-1) },
      { label: "Năm TC này", r: fyR(0) },
      { label: "Năm TC trước", r: fyR(-1) },
    ];
  }, [today, all]);

  return (
    <div className="grid min-w-0 gap-2.5 [&>*]:min-w-0">
      {age > RULES.freshness.staleAfterDays && (
        <p className="text-xs">
          <span className="rounded px-1.5 py-0.5 font-semibold text-white" style={{ background: C_WARN }}>
            Dữ liệu đã {age} ngày, hãy import file mới
          </span>
        </p>
      )}

      {/* Bộ lọc */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-3">
        <Field label="Từ ngày">
          <input type="date" className={sel} value={custom.from} onChange={(e) => (setCustom((c) => ({ ...c, from: e.target.value })), setChartFocus(null), onClearDay?.())} />
        </Field>
        <Field label="Đến ngày">
          <input type="date" className={sel} value={custom.to} onChange={(e) => (setCustom((c) => ({ ...c, to: e.target.value })), setChartFocus(null), onClearDay?.())} />
        </Field>
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Chọn nhanh</span>
          <div className="flex flex-wrap gap-1">
            {quick.map((q) => {
              const active = customSel !== null && customSel.from === q.r[0] && customSel.to === q.r[1];
              return (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => (setCustomSel(active ? null : { from: q.r[0], to: q.r[1] }), setChartFocus(null), onClearDay?.())}
                  className={cn("rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors", active ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-secondary")}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Xem theo</span>
          <Seg value={gr} onChange={setGr} options={[{ k: "d", l: "Ngày" }, { k: "w", l: "Tuần" }, { k: "m", l: "Tháng" }, { k: "q", l: "Quý" }]} />
        </div>
        <Field label="Sale">
          <select className={sel} value={f.sale} onChange={(e) => setF((s) => ({ ...s, sale: e.target.value }))}>
            <option value="">Tất cả</option>
            {sales.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Cấp học">
          <select className={sel} value={f.level} onChange={(e) => setF((s) => ({ ...s, level: e.target.value }))}>
            <option value="">Tất cả</option>
            {RULES.levels.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Tìm trường, đơn vị, ghi chú" className="min-w-48 flex-1">
          <input type="text" autoComplete="off" className={sel} placeholder="Nhập tên trường" value={f.q} onChange={(e) => { setF((s) => ({ ...s, q: e.target.value })); setPage(0); }} onKeyDown={(e) => e.stopPropagation()} />
        </Field>
        {xfList.length > 0 && (
          <div className="flex basis-full flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            Đang lọc:
            {xfList.map(([key, label]) => (
              <button key={key} type="button" className="rounded-full border border-primary bg-primary/10 px-2.5 py-0.5 font-semibold text-[var(--brand-dark)]" onClick={() => (key === "day" ? onClearDay?.() : key === "bucket" ? setChartFocus(null) : setF((s) => ({ ...s, [key]: "" })))}>
                {label} ✕
              </button>
            ))}
            <button type="button" className="rounded-full border border-primary bg-primary/10 px-2.5 py-0.5 font-semibold text-[var(--brand-dark)]" onClick={() => (setF(() => ({ ...EMPTY_FILTERS })), setChartFocus(null), onClearDay?.())}>
              Bỏ tất cả
            </button>
          </div>
        )}
      </div>

      {profile && <SchoolProfile rows={rows} k={k} today={today} cfg={cfg} detail={detail} onToggle={() => setDetail((v) => !v)} onBack={() => (setF(() => ({ ...EMPTY_FILTERS })), setChartFocus(null), onClearDay?.())} />}
      {showStats && (
        <>
      {/* KPI */}
      <KpiRow k={k} kp={kp} cs={cs} rows={rows} lbPrev={lbPrev} cfg={cfg} today={today} />

      {/* Việc cần xử lý */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["Đã đi nhưng chưa có số điểm danh", todo.chont, () => goTab("chont")],
            ["Sắp tới chưa chốt hợp đồng", todo.upnc, () => goTab("upnc")],
            ["Chưa chốt ngày", todo.nodate, () => goTab("nodate")],
            ["Buổi vượt sức chứa", todo.over, onGoCalendar],
            ["Tour xếp trùng buổi đã block", todo.conf, onGoCalendar],
          ] as [string, number, () => void][]
        ).map(([l, n, fn]) => (
          <button key={l} type="button" onClick={fn} className={cn("flex items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm hover:bg-secondary", n ? "border-[#F3C2A0]" : "border-border")}>
            {n > 0 && <span className="font-extrabold" style={{ color: C_WARN }}>!</span>}
            {l}
            <b className={cn("rounded px-1.5", n ? "text-white" : "bg-secondary text-[var(--brand-dark)]")} style={n ? { background: C_WARN } : undefined}>
              {n}
            </b>
          </button>
        ))}
      </div>

      {/* Hàng 1: xu hướng + HĐ vs nghiệm thu */}
      <div className="grid items-stretch gap-2.5 xl:grid-cols-2 [&>*]:min-w-0">
        <Panel title={`Xu hướng theo ${{ d: "ngày", w: "tuần", m: "tháng", q: "quý" }[gr]}`} code="CH-B2B-01" className="flex h-full flex-col">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Seg value={met} onChange={setMet} options={[{ k: "dt", l: "Doanh thu" }, { k: "hs", l: "Học sinh" }, { k: "ut", l: "Lấp đầy" }]} />
            <select hidden={!searching && customSel !== null} className="h-7 rounded-md border border-input bg-card px-1.5 text-xs" value={fyV} onChange={(e) => setFy(+e.target.value)}>
              {fys.map((y) => (
                <option key={y} value={y}>
                  NTC {String(y).slice(2)}-{String(y + 1).slice(2)}
                </option>
              ))}
            </select>
          </div>
          <TrendChart range={!searching && customSel ? P0 : null} all={all} T={T} f={f} fy={fyV} gr={gr} met={met} cap={cap} cfg={cfg} today={today} focus={dayFocus ? [dayFocus, dayFocus] : chartFocus ? [chartFocus.a, chartFocus.b] : null} onPick={pickBucket} />
        </Panel>
        <Panel title="Học sinh theo hợp đồng và theo nghiệm thu" code="CH-B2B-06" className="flex h-full flex-col">
          <CvaChart rows={T.filter((t) => dimOk(t, f))} fy={fyV} gr={gr} range={!searching && customSel ? P0 : null} today={today} cfg={cfg} focus={dayFocus ? [dayFocus, dayFocus] : chartFocus ? [chartFocus.a, chartFocus.b] : null} onPick={pickBucket} />
        </Panel>
      </div>

      {/* Hàng 2: cơ cấu */}
      <div className="grid items-stretch gap-2.5 xl:grid-cols-3 [&>*]:min-w-0">
        <LevelPanels rows={rows} f={f} onPick={(v) => setFilter("level", v)} />
        <SegPanel rows={rows} f={f} segM={segM} setSegM={setSegM} onPick={(v) => setFilter("seg", v)} />
      </div>

      {/* Hàng 3: Top trường + Số lần hợp tác */}
      <div className="grid items-stretch gap-2.5 xl:grid-cols-2 [&>*]:min-w-0">
        {/* Cột trái cao bằng cột phải (heatmap); bảng Theo Sale trượt dọc trong khung riêng */}
        <div className="relative min-h-[460px] min-w-0">
        <div className="flex flex-col gap-2.5 xl:absolute xl:inset-0">
        <Panel
          title="Trường / đơn vị có doanh thu dự kiến cao nhất"
          code="CH-B2B-04"
          action={<Seg value={String(top) as "10" | "20"} onChange={(v) => setTop(+v as 10 | 20)} options={[{ k: "10", l: "Top 10" }, { k: "20", l: "Top 20" }]} />}
        >
          <HBars
            items={topSchools(rows, top).map((s) => ({ key: s.key, label: s.name, v: s.dk, tip: `${s.name}: ${money(s.dk)}, ${formatNumber(s.hs)} HS, ${s.n} tour` }))}
            fmt={money}
            onPick={(key) => setFilter("school", key)}
            selected={f.school}
          />
        </Panel>
        <Panel title="Theo Sale" className="flex min-h-[150px] flex-1 flex-col overflow-hidden">
        <SaleTable rows={rows} today={today} cfg={cfg} selected={f.sale} onPick={(v) => setFilter("sale", v)} />
      </Panel>
        </div>
        </div>
    <Panel
        className="flex h-full flex-col"
      title="Số lần hợp tác của từng trường"
      code="CH-B2B-07"
      action={
        <div className="flex flex-wrap gap-2">
          <Seg value={hg} onChange={setHg} options={[{ k: "y", l: "Năm" }, { k: "q", l: "Quý" }, { k: "m", l: "Tháng" }]} />
          <Seg value={String(hn) as "20" | "0"} onChange={(v) => setHn(+v as 20 | 0)} options={[{ k: "20", l: "20 trường" }, { k: "0", l: "Tất cả" }]} />
        </div>
      }
    >
      <CoopHeat rows={T.filter((t) => inP(t, P) && dimOk(t, { ...f, school: "" }))} gr={hg} n={hn} selected={f.school} onPick={(v) => setFilter("school", v)} />
    </Panel>
      </div>

        </>
      )}

      {/* Dữ liệu */}
      <Panel title="Dữ liệu" subtitle="Những điểm trong file cần Sales kiểm tra lại. Dashboard đã xử lý như mô tả, file gốc không bị sửa.">
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-[var(--brand-dark)]">{dq.length} điểm trong file cần Sales kiểm tra lại</summary>
          <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs">
            {dq.map((x, i) => (
              <li key={i}>
                Dòng {x.row}: {x.t}
              </li>
            ))}
          </ul>
        </details>
      </Panel>
      {listHost ? createPortal(<>
      <div id="tour-list-anchor" />
      <TourList
        all={all}
        f={f}
        P={P}
        today={today}
        cfg={cfg}
        tab={tab}
        setTab={(t) => { setTab(t); setPage(0); }}
        sort={sort}
        setSort={setSort}
        page={page}
        setPage={setPage}
        onPickDay={onPickDay}
        copied={copied}
        setCopied={setCopied}
      />

      </>, listHost) : <>
      <div id="tour-list-anchor" />
      <TourList
        all={all}
        f={f}
        P={P}
        today={today}
        cfg={cfg}
        tab={tab}
        setTab={(t) => { setTab(t); setPage(0); }}
        sort={sort}
        setSort={setSort}
        page={page}
        setPage={setPage}
        onPickDay={onPickDay}
        copied={copied}
        setCopied={setCopied}
      />

      </>}
    </div>
  );
}

/* ------------------------------ KPI ------------------------------ */

function KpiRow({ k, kp, cs, rows, lbPrev, cfg, today }: { k: Kpi; kp: Kpi; cs: ReturnType<typeof capSummary>; rows: B2BTour[]; lbPrev: string; cfg: Cfg; today: string }) {
  const upDk = sum(rows.filter((t) => statusOf(t, today, cfg) === "up"), (t) => t.dtdk);
  return (
    <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5 [&>*]:min-w-0">
      <TourKpi
        label="Số tour"
        def="Đơn hàng B2B = mỗi dòng tour có SL HS trong file Sales. Khách hàng = số trường / đơn vị khác nhau."
        value={formatNumber(k.n)}
        unit="tour"
        delta={<Delta a={k.n} b={kp.n} label={lbPrev} />}
        sub={<><b>{k.schools}</b> trường</>}
      />
      <TourKpi
        label="Học sinh theo hợp đồng"
        def='Tổng cột "SL HS" (đăng ký). Học sinh nghiệm thu là cột "SL TT điểm danh", chỉ có ở tour đã đi.'
        value={formatNumber(k.hs)}
        unit="HS"
        delta={<Delta a={k.hs} b={kp.hs} label={lbPrev} />}
        sub={k.ntN ? <>Nghiệm thu <b>{formatNumber(k.tt)}</b>/{formatNumber(k.ttHs)} · {pct(k.tt / k.ttHs)}</> : "Nghiệm thu: —"}
      />
      <TourKpi
        label="Doanh thu dự kiến"
        def='Cột "Doanh thu dự kiến"; ô trống thì = Giá vé × SL HS. Là doanh thu theo hợp đồng, chưa phải doanh thu ghi nhận.'
        value={money(k.dk)}
        delta={<Delta a={k.dk} b={kp.dk} label={lbPrev} />}
        sub={<>Sắp tới <b>{money(upDk)}</b></>}
      />
      <TourKpi
        label="Doanh thu nghiệm thu"
        def='Cột "DT THỰC TẾ" (SL TT điểm danh × Giá vé) của tour đã có số điểm danh. Chưa đối chiếu với biên bản nghiệm thu và sổ Kế toán. Thực thu cần dữ liệu ngân hàng nên chưa hiển thị.'
        value={k.ntN ? money(k.nt) : "—"}
        delta={k.ntN ? <span className="text-muted-foreground">{k.ntN} tour · dự kiến {money(k.ntDk)}</span> : undefined}
        sub={<span title="Chưa đủ dữ liệu để tính thực thu (cần dữ liệu ngân hàng)">Thực thu: —</span>}
      />
      <TourKpi
        label="Công suất lấp đầy"
        def={`HS đã xếp ÷ (số buổi mở × ${cfg.cap}). Buổi block tính là đầy. Phần vượt sức chứa không cộng thêm.`}
        value={pct(cs.util)}
        delta={
          <div className="h-2 overflow-hidden rounded bg-secondary">
            <i className="block h-full rounded" style={{ width: `${Math.min(100, (cs.util || 0) * 100)}%`, background: C_PLAN }} />
          </div>
        }
        sub={<span title="Buổi mở · buổi trống · buổi còn chỗ phía trước">{cs.n} mở · <b>{cs.empty}</b> trống · {cs.part} còn chỗ</span>}
      />
    </div>
  );
}

/* ------------------------------ biểu đồ ------------------------------ */

function TrendChart({ range, all, T, f, fy, gr, met, cap, cfg, today, focus, onPick }: { all: B2BTour[]; T: B2BTour[]; f: Filters; fy: number; range: [string, string] | null; gr: Gran; met: "dt" | "hs" | "ut"; cap: CapMap; cfg: Cfg; today: string; focus: [string, string] | null; onPick: (b: { a: string; b: string; l: string }) => void }) {
  void all;
  const pts = useMemo(() => trend(T.filter((t) => dimOk(t, f)), fy, gr, cap, cfg, today, range), [T, f, fy, gr, cap, cfg, today, range]);
  const series =
    met === "dt"
      ? [{ k: "dk", name: "Doanh thu dự kiến", color: C_PLAN }, { k: "nt", name: "Doanh thu nghiệm thu", color: C_DONE }]
      : met === "hs"
        ? [{ k: "hs", name: "HS theo hợp đồng", color: C_PLAN }, { k: "tt", name: "HS nghiệm thu", color: C_DONE }]
        : [{ k: "ut", name: "Lấp đầy công suất (mọi tour)", color: C_PLAN }];
  const fmt = (v: number) => (met === "dt" ? money(v) : met === "hs" ? `${formatNumber(v)} HS` : pct(v));
  const ax = (v: number) => (met === "dt" ? (v >= 1e9 ? `${formatNumber(v / 1e9, 1)} tỷ` : `${Math.round(v / 1e6)} tr`) : met === "hs" ? formatNumber(Math.round(v)) : `${Math.round(v * 100)}%`);
  const cut = pts.find((p) => p.a <= today && p.b >= today)?.l;
  const lab = (v: number) => (met === "dt" ? (v >= 1e9 ? `${formatNumber(v / 1e9, 1)} tỷ` : `${Math.round(v / 1e6)} tr`) : met === "hs" ? formatNumber(Math.round(v)) : `${Math.round(v * 100)}%`);
  const sel = focus ? pts.find((p) => p.a <= focus[0] && p.b >= focus[1]) : undefined;
  const data = pts.map((p) => ({ ...p }));
  if (!pts.some((p) => p.n) && met !== "ut") return <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">Không có dữ liệu phù hợp với bộ lọc hiện tại.</p>;
  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground">
        {series.map((s) => (
          <span key={s.k} className="inline-flex items-center gap-1.5">
            <i className="inline-block h-[3px] w-3.5 rounded" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
        <span className="text-muted-foreground">{met === "ut" ? "Không lọc theo Sale / cấp học vì sức chứa dùng chung." : `Nghiệm thu chỉ có từ ${dmy(cfg.track)}`}</span>
      </div>
      <div className="h-[340px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 20, right: 16, left: 0, bottom: 0 }} style={{ cursor: "pointer" }} onClick={(e) => { const p = (e as { activePayload?: { payload: { a: string; b: string; l: string } }[] } | null)?.activePayload?.[0]?.payload; if (p) onPick({ a: p.a, b: p.b, l: p.l }); }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="l" {...axisProps} interval={gr === "d" ? Math.max(0, Math.ceil(pts.length / 12) - 1) : gr === "w" ? (pts.length > 14 ? 3 : 0) : 0} />
            <YAxis {...axisProps} width={50} tickFormatter={ax} />
            {cut && <ReferenceLine x={cut} stroke="#C5CBD3" label={{ value: "hôm nay", fontSize: 10, fill: "var(--muted-foreground)", position: "insideTopRight" }} />}
            <Tooltip
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipBox label={String(label)}>
                    {series.map((s) => {
                      const v = (payload[0]!.payload as Record<string, number | null>)[s.k];
                      return (
                        <div key={s.k} className="flex items-center gap-2 py-0.5">
                          <i className="size-2 rounded-full" style={{ background: s.color }} />
                          <span className="text-muted-foreground">{s.name}</span>
                          <b className="ml-auto tabular-nums">{v == null ? "—" : fmt(v)}</b>
                        </div>
                      );
                    })}
                  </TooltipBox>
                ) : null
              }
            />
            {sel && <ReferenceLine x={sel.l} stroke="#2C8FF9" strokeWidth={14} strokeOpacity={0.15} />}
            {series.map((s) => (
              <Line key={s.k} dataKey={s.k} stroke={s.color} strokeWidth={2} dot={pts.length <= 40 && gr !== "w"} connectNulls={false} isAnimationActive={false}>
                {(pts.length <= 14 || gr === "d") && (
                  <LabelList dataKey={s.k} position={s.k === "nt" || s.k === "tt" ? "bottom" : "top"} offset={6} fontSize={10} fill="var(--foreground)" formatter={(v: unknown) => (typeof v === "number" && v > 0 ? lab(v) : "")} />
                )}
              </Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function CvaChart({ rows, fy, gr, range, today, cfg, focus, onPick }: { rows: B2BTour[]; fy: number; gr: Gran; range: [string, string] | null; today: string; cfg: Cfg; focus: [string, string] | null; onPick: (b: { a: string; b: string; l: string }) => void }) {
  const c = useMemo(() => cva(rows, fy, gr, range), [rows, fy, gr, range]);
  const bk = c.pts;
  const sel = focus ? bk.find((b) => b.a <= focus[0] && b.b >= focus[1])?.l : undefined;
  const miss = rows.filter((t) => statusOf(t, today, cfg) === "chont").length;
  if (!c.pts.some((x) => x.hc > 0)) return <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">Chưa có tour nào trong khoảng thời gian này.</p>;
  return (
    <div>
      <div className="h-[340px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={c.pts} margin={{ top: 18, right: 8, left: 0, bottom: 0 }} barGap={gr === "d" ? 0 : 3} barCategoryGap="14%" style={{ cursor: "pointer" }} onClick={(e) => { const l = (e as { activeLabel?: string } | null)?.activeLabel; const b = bk.find((x) => x.l === l); if (b) onPick({ a: b.a, b: b.b, l: b.l }); }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
            <XAxis dataKey="l" {...axisProps} interval={gr === "d" ? Math.max(0, Math.ceil(c.pts.length / 12) - 1) : gr === "w" ? (c.pts.length > 14 ? 3 : 0) : 0} />
            <YAxis {...axisProps} width={44} tickFormatter={(v: number) => formatNumber(v)} />
            <Tooltip
              cursor={{ fill: "var(--secondary)" }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipBox label={String(label)}>
                    {(() => {
                      const p = payload[0]!.payload as { hc: number; hn: number; hcNt: number };
                      return (
                        <>
                          <div className="flex gap-2 py-0.5"><i className="mt-1 size-2 rounded-full" style={{ background: C_PLAN }} />SL HS hợp đồng<b className="ml-auto tabular-nums">{formatNumber(p.hc)} HS</b></div>
                          <div className="flex gap-2 py-0.5"><i className="mt-1 size-2 rounded-full" style={{ background: C_DONE }} />SL HS nghiệm thu<b className="ml-auto tabular-nums">{formatNumber(p.hn)} HS</b></div>
                          {p.hcNt > 0 && <div className="mt-1 border-t border-dashed border-border pt-1 text-muted-foreground">Tỷ lệ nghiệm thu (tour đã nghiệm thu) <b className="text-foreground">{pct(p.hn / p.hcNt)}</b></div>}{p.hc > p.hcNt && <div className="text-muted-foreground">Chưa nghiệm thu: <b className="text-foreground">{formatNumber(p.hc - p.hcNt)} HS</b></div>}
                        </>
                      );
                    })()}
                  </TooltipBox>
                ) : null
              }
            />
            <Bar dataKey="hc" name="SL HS hợp đồng" fill={C_PLAN} radius={0} maxBarSize={28} isAnimationActive={false}>
              {c.pts.map((x) => <Cell key={x.l} fillOpacity={sel && sel !== x.l ? 0.3 : 1} />)}
              <LabelList dataKey="hc" position="top" fontSize={10} fill="var(--foreground)" formatter={(v: unknown) => (typeof v === "number" && v > 0 && (c.pts.length <= 14 || gr === "d") ? formatNumber(v) : "")} />
            </Bar>
            <Bar dataKey="hn" name="SL HS nghiệm thu" fill={C_DONE} radius={0} maxBarSize={28} isAnimationActive={false}>
              {c.pts.map((x) => <Cell key={x.l} fillOpacity={sel && sel !== x.l ? 0.3 : 1} />)}
              <LabelList dataKey="hn" position="top" fontSize={10} fill="var(--foreground)" formatter={(v: unknown) => (typeof v === "number" && v > 0 && (c.pts.length <= 14 || gr === "d") ? formatNumber(v) : "")} />
            </Bar>
            <Legend wrapperStyle={{ fontSize: 12 }} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function LevelPanels({ rows, f, onPick }: { rows: B2BTour[]; f: Filters; onPick: (l: string) => void }) {
  const { list, total } = useMemo(() => byLevel(rows), [rows]);
  const empty = !list.length || !total;
  return (
    <>
      <Panel title="Doanh thu dự kiến theo cấp học" code="CH-B2B-02" isEmpty={empty} className="flex h-full flex-col">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative h-[150px] w-[150px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={list.filter((x) => x.dk > 0)} dataKey="dk" nameKey="l" innerRadius={32} outerRadius={54} paddingAngle={1} stroke="none" isAnimationActive={false} onClick={(d: { l?: string }) => d?.l && onPick(d.l)} cursor="pointer">
                  {list.filter((x) => x.dk > 0).map((x) => (
                    <Cell key={x.l} fill={x.c} fillOpacity={f.level && f.level !== x.l ? 0.35 : 1} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    const d = payload?.[0]?.payload as { l: string; dk: number; n: number } | undefined;
                    return active && d ? (
                      <TooltipBox label={d.l}>
                        <p>Doanh thu dự kiến <b>{money(d.dk)}</b></p>
                        <p>Tỷ trọng <b>{pct(d.dk / total)}</b> · {d.n} tour</p>
                      </TooltipBox>
                    ) : null;
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <b className="text-xs">{money(total)}</b>
            </div>
          </div>
          <div className="flex min-w-40 flex-1 flex-col text-[11px]">
            {list.map((x) => (
              <button key={x.l} type="button" onClick={() => onPick(x.l)} className={cn("grid grid-cols-[12px_1fr_auto] items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-secondary", f.level === x.l && "bg-secondary")}>
                <i className="size-3 rounded-sm" style={{ background: x.c }} />
                <span className="truncate" title={`${x.l}: ${money(x.dk)}`}>{x.l}</span>
                <span className="tabular-nums text-muted-foreground">{money(x.dk)} · {pct(x.dk / total)}</span>
              </button>
            ))}
          </div>
        </div>
      </Panel>
      <Panel title="Số học sinh theo cấp học" code="CH-B2B-03" isEmpty={empty} className="flex h-full flex-col">
        <HBars
          items={list.map((x) => ({ key: x.l, label: x.l, v: x.hs, color: x.c, tip: `${x.l}: ${formatNumber(x.hs)} HS theo hợp đồng, ${x.n} tour, bình quân ${formatNumber(Math.round(x.hs / x.n))} HS / tour` }))}
          fmt={(v) => `${formatNumber(v)} HS`}
          onPick={onPick}
          selected={f.level}
        />
      </Panel>
    </>
  );
}

function SegPanel({ rows, f, segM, setSegM, onPick }: { rows: B2BTour[]; f: Filters; segM: "n" | "hs"; setSegM: (v: "n" | "hs") => void; onPick: (l: string) => void }) {
  const { list, free } = useMemo(() => bySegment(rows), [rows]);
  return (
    <Panel
      title="Tour theo mức giá vé / HS"
      code="CH-B2B-05"
      className="flex h-full flex-col"
      action={<Seg value={segM} onChange={setSegM} options={[{ k: "n", l: "Số tour" }, { k: "hs", l: "Học sinh" }]} />}
    >
      <HBars
        items={list.map((s) => ({ key: s.label, label: s.label, v: segM === "n" ? s.n : s.hs, tip: `Giá vé ${s.label}: ${s.n} tour, ${formatNumber(s.hs)} HS, doanh thu dự kiến ${money(s.dk)}` }))}
        fmt={(v) => (segM === "n" ? `${v} tour` : `${formatNumber(v)} HS`)}
        onPick={onPick}
        selected={f.seg}
      />
      {free > 0 && list.length > 0 && <p className="mt-2 text-xs text-muted-foreground">{free} tour miễn phí không xếp mức giá.</p>}
    </Panel>
  );
}

function SaleTable({ rows, today, cfg, selected, onPick }: { rows: B2BTour[]; today: string; cfg: Cfg; selected: string; onPick: (s: string) => void }) {
  const L = useMemo(() => bySale(rows, today, cfg), [rows, today, cfg]);
  if (!L.length) return <p className="py-8 text-center text-sm text-muted-foreground">Không có dữ liệu phù hợp với bộ lọc hiện tại.</p>;
  const warn = (n: number) => (n ? <b style={{ color: C_WARN }}>{n}</b> : "—");
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-card">
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="px-2 py-1.5">Sale</th>
            {["Tour", "HS", "DT dự kiến", "DT nghiệm thu", "Chưa chốt HĐ", "Chờ nghiệm thu"].map((h) => (
              <th key={h} className="whitespace-nowrap px-2 py-1.5 text-right">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {L.map((x) => (
            <tr key={x.sale} onClick={() => onPick(x.sale)} className={cn("cursor-pointer border-b border-border/60 hover:bg-secondary", selected === x.sale && "bg-secondary")}>
              <td className="px-2 py-1.5 font-semibold">{x.sale}{selected === x.sale ? " ✓" : ""}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{x.n}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{formatNumber(x.hs)}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{money(x.dk)}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{x.nt ? money(x.nt) : "—"}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{warn(x.nc)}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{warn(x.ch)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CoopHeat({ rows, gr, n, selected, onPick }: { rows: B2BTour[]; gr: CoopGran; n: number; selected: string; onPick: (k: string) => void }) {
  const { C, R } = useMemo(() => coop(rows, gr), [rows, gr]);
  if (!R.length) return <p className="py-8 text-center text-sm text-muted-foreground">Không có dữ liệu phù hợp với bộ lọc hiện tại.</p>;
  const list = n ? R.slice(0, n) : R;
  const mx = Math.max(1, ...list.flatMap((r) => r.v));
  const shade = (v: number): { background: string; color: string } =>
    v ? { background: `color-mix(in srgb, ${C_DONE} ${Math.round(18 + (82 * v) / mx)}%, #EAF2FB)`, color: v / mx > 0.45 ? "#fff" : C_DONE } : { background: "#F4F7FB", color: "inherit" };
  const cw = gr === "m" ? "minmax(30px,48px)" : "minmax(48px,84px)";
  return (
    <div>
      <div className="overflow-x-auto">
        <div className="grid gap-0.5 text-[11px]" style={{ gridTemplateColumns: `minmax(110px,200px) repeat(${C.length},${cw}) 52px`, justifyContent: "start" }}>
          <div />
          {C.map((c) => (
            <div key={c} className="text-center font-semibold text-muted-foreground">{c}</div>
          ))}
          <div className="text-right font-semibold text-muted-foreground">Tổng</div>
          {list.map((r) => (
            <HeatRow key={r.k} r={r} C={C} shade={shade} active={selected === r.k} onPick={onPick} />
          ))}
        </div>
      </div>
      <p className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
        Ít
        {[1, Math.ceil(mx / 2), mx].map((v, i) => (
          <i key={i} className="inline-block h-2.5 w-5 rounded-sm" style={shade(v)} />
        ))}
        Nhiều (tối đa {mx} lần / ô). {R.length} trường / đơn vị; {R.filter((r) => r.tot > 1).length} đã quay lại từ 2 lần.
      </p>
    </div>
  );
}

function HeatRow({ r, C, shade, active, onPick }: { r: { k: string; name: string; tot: number; v: number[] }; C: string[]; shade: (v: number) => { background: string; color: string }; active: boolean; onPick: (k: string) => void }) {
  return (
    <>
      <button type="button" title={r.name} onClick={() => onPick(r.k)} className={cn("truncate pr-1.5 text-left", active && "font-bold text-primary")}>
        {r.name}
      </button>
      {r.v.map((v, i) => (
        <div key={i} title={v ? `${r.name}, ${C[i]}: ${v} lần hợp tác` : undefined} className="grid h-[18px] place-items-center rounded-sm text-[10px] font-semibold tabular-nums" style={shade(v)}>
          {v || ""}
        </div>
      ))}
      <div className="self-center pl-1.5 text-right font-bold tabular-nums">{r.tot}</div>
    </>
  );
}

/* ------------------------------ danh sách tour ------------------------------ */

const COLS: { k: string; l: string; r?: boolean }[] = [
  { k: "date", l: "Ngày" },
  { k: "buoi", l: "Buổi, giờ" },
  { k: "ten", l: "Trường / đơn vị" },
  { k: "hs", l: "HS hợp đồng", r: true },
  { k: "tt", l: "HS nghiệm thu", r: true },
  { k: "sale", l: "Sale, AC vận hành" },
  { k: "gia", l: "Giá vé", r: true },
  { k: "dtdk", l: "DT dự kiến", r: true },
  { k: "dtnt", l: "DT nghiệm thu", r: true },
  { k: "td", l: "Tiến độ HĐ" },
  { k: "note", l: "Lưu ý, yêu cầu" },
];

export function TourChips({ t }: { t: B2BTour }) {
  const chip = (txt: string, cls = "bg-secondary text-[var(--brand-dark)]") => (
    <span key={txt} className={cn("mb-0.5 mr-1 inline-block whitespace-nowrap rounded-full px-2 py-px text-[11px] font-semibold", cls)}>
      {txt}
    </span>
  );
  return (
    <>
      {t.excl && chip("Block buổi", "bg-[#ECEEF1] text-[#4A5563]")}
      {t.yte && chip("Yêu cầu y tế", "bg-[#FDEBDD] text-[#8F3A06]")}
      {t.en && chip("Tiếng Anh")}
      {t.an && chip("Ăn trưa")}
      {t.anh && chip("Được dùng hình ảnh", "bg-[#E3F4EC] text-[#16603F]")}
      {t.free && chip("Miễn phí", "bg-[#ECEEF1] text-[#4A5563]")}
      {t.xe && chip(`Xe: ${t.xe}`)}
    </>
  );
}

function TourList({
  all,
  f,
  P,
  today,
  cfg,
  tab,
  setTab,
  sort,
  setSort,
  page,
  setPage,
  onPickDay,
  copied,
  setCopied,
}: {
  all: B2BTour[];
  f: Filters;
  P: [string, string];
  today: string;
  cfg: Cfg;
  tab: ListTab;
  setTab: (t: ListTab) => void;
  sort: { k: string; d: 1 | -1 } | null;
  setSort: (s: { k: string; d: 1 | -1 }) => void;
  page: number;
  setPage: (n: number) => void;
  onPickDay: (d: string) => void;
  copied: string;
  setCopied: (s: string) => void;
}) {
  const canDl = useAccess().can("b2b.tours", "download");
  const T = useMemo(() => onlyTours(all).filter((t) => dimOk(t, f) && qOk(t, f.q)), [all, f]);
  const S = useMemo(() => {
    const st = (t: B2BTour) => statusOf(t, today, cfg);
    const s = {
      up: T.filter((t) => inP(t, P) && st(t) === "up"),
      upnc: T.filter((t) => inP(t, P) && st(t) === "up" && t.td !== "Đã chốt"),
      nodate: T.filter((t) => !t.date),
      chont: T.filter((t) => st(t) === "chont"),
      past: T.filter((t) => inP(t, P) && t.date! < today),
      all: [] as B2BTour[],
    };
    s.all = [...T.filter((t) => inP(t, P)), ...s.nodate];
    return s;
  }, [T, P, today, cfg]);

  const val: Record<string, (t: B2BTour) => string | number> = {
    date: (t) => (t.date ? Date.parse(t.date) : 9e15),
    buoi: (t) => (t.S ? 0 : 1) + (t.C ? 0.5 : 0),
    ten: (t) => t.ten,
    hs: (t) => t.hs ?? -1,
    tt: (t) => t.tt ?? -1,
    sale: (t) => t.sale,
    gia: (t) => t.gia ?? -1,
    dtdk: (t) => t.dtdk ?? -1,
    dtnt: (t) => t.dtnt ?? -1,
    td: (t) => t.td,
    note: (t) => t.notes.length,
  };
  const s = sort ?? { k: "date", d: (tab === "past" ? -1 : 1) as 1 | -1 };
  const list = useMemo(() => {
    const cmp = (a: B2BTour, b: B2BTour) => {
      const x = val[s.k]!(a);
      const y = val[s.k]!(b);
      const c = typeof x === "string" ? x.localeCompare(String(y), "vi") : (x as number) - (y as number);
      return c * s.d || (val.date!(a) as number) - (val.date!(b) as number) || (val.buoi!(a) as number) - (val.buoi!(b) as number);
    };
    return S[tab].slice().sort(cmp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [S, tab, s.k, s.d]);

  const PS = 40;
  const pages = Math.max(1, Math.ceil(list.length / PS));
  const pg = Math.min(page, pages - 1);
  const slice = list.slice(pg * PS, pg * PS + PS);
  const buoi = (t: B2BTour) => (t.S && t.C ? "Cả ngày" : t.S ? "Sáng" : t.C ? "Chiều" : "—");

  const copy = () => {
    const H = ["Ngày", "Buổi", "Khung giờ", "Trường/đơn vị", "Cấp học", "Khối", "HS hợp đồng", "HS nghiệm thu", "Sale", "AC vận hành", "Giá vé", "DT dự kiến", "DT nghiệm thu", "Tiến độ", "Lưu ý"];
    const R = list.map((t) => [t.date ? dmy(t.date) : "Chưa chốt", buoi(t), t.gio, t.ten, t.lv ?? "", t.khoi, t.hs ?? "", t.tt ?? "", t.sale, t.ac, t.free ? 0 : (t.gia ?? ""), t.dtdk ?? "", t.dtnt ?? "", t.tiendo, [t.yte ? "Y tế" : "", t.en ? "Tiếng Anh" : "", t.an ? "Ăn trưa" : "", ...t.notes].filter(Boolean).join("; ")]);
    const txt = [H, ...R].map((r) => r.map((c) => String(c).replace(/[\t\n\r]+/g, " ")).join("\t")).join("\n");
    navigator.clipboard.writeText(txt).then(
      () => setCopied(`Đã sao chép ${R.length} tour, dán vào Excel`),
      () => setCopied("Trình duyệt không cho sao chép. Hãy thử lại."),
    );
    setTimeout(() => setCopied(""), 3200);
  };

  return (
    <Panel
      title="Danh sách tour"
      subtitle="Bấm tiêu đề cột để sắp xếp, bấm một dòng để mở ngày đó trên lịch."
      action={
        canDl ? (
          <button type="button" onClick={copy} className="rounded-md border border-input px-2.5 py-1 text-xs font-semibold hover:bg-secondary">
            {copied || "Sao chép bảng để dán vào Excel"}
          </button>
        ) : undefined
      }
    >
      <div className="mb-3 flex flex-wrap gap-1.5">
        {(Object.keys(TAB_LABEL) as ListTab[]).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", tab === t ? "border-[var(--brand-dark)] bg-[var(--brand-dark)] text-white" : "border-border bg-card hover:bg-secondary")}>
            {TAB_LABEL[t]}
            <em className="ml-1.5 not-italic opacity-75">{S[t].length}</em>
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              {COLS.map((c) => (
                <th key={c.k} onClick={() => { setSort({ k: c.k, d: s.k === c.k ? ((-s.d) as 1 | -1) : 1 }); }} className={cn("cursor-pointer whitespace-nowrap px-2 py-1.5 font-bold hover:text-[var(--brand-dark)]", c.r ? "text-right" : "text-left")}>
                  {c.l}
                  {s.k === c.k && <span className="ml-1 text-[10px]">{s.d > 0 ? "▲" : "▼"}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((t, i) => {
              const st = statusOf(t, today, cfg);
              const day = t.date;
              return (
                <tr key={`${t.row}-${i}`} className={cn("border-b border-border/60 align-top", day && "cursor-pointer hover:bg-secondary/60")} onClick={() => day && onPickDay(day)}>
                  <td className="whitespace-nowrap px-2 py-1.5">
                    <b>{day ? `${DOW[jsDay(day)]} ${dmShort(day)}` : "Chưa chốt"}</b>
                    <div className="text-[11px] text-muted-foreground">{day ? day.slice(0, 4) : `${t.ngayTxt.replace(/\n/g, " ")}${t.hint ? ` (dự kiến T${t.hint[1]}/${t.hint[0]})` : ""}`}</div>
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5">
                    {buoi(t)}
                    <div className="text-[11px] text-muted-foreground">{t.gio}</div>
                  </td>
                  <td className="min-w-44 px-2 py-1.5">
                    <b>{t.ten}</b>
                    <div className="text-[11px] text-muted-foreground">{[t.lv, t.khoi, t.kv].filter(Boolean).join(", ")}</div>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{t.hs != null ? formatNumber(t.hs) : "—"}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {t.tt != null ? (
                      <>
                        {formatNumber(t.tt)}
                        <div className="text-[11px] text-muted-foreground">{pct(t.tt / t.hs)}</div>
                      </>
                    ) : st === "chont" ? (
                      <span className="rounded-full bg-[#FDEBDD] px-2 py-px text-[11px] font-semibold text-[#8F3A06]">Chưa có</span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-2 py-1.5">
                    {t.sale}
                    {t.ac && <div className="text-[11px] text-muted-foreground">AC {t.ac}</div>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{t.free ? "Miễn phí" : t.gia != null ? formatNumber(t.gia) : "—"}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{money(t.dtdk)}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{t.dtnt != null ? money(t.dtnt) : "—"}</td>
                  <td className="px-2 py-1.5">
                    <span className={cn("whitespace-nowrap rounded-full px-2 py-px text-[11px] font-semibold", t.td === "Đã chốt" ? "bg-[#E3F4EC] text-[#16603F]" : t.td === "Đang làm HĐ" ? "bg-secondary text-[var(--brand-dark)]" : "bg-[#FDEBDD] text-[#8F3A06]")}>{t.tiendo || "Chưa cập nhật"}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    <TourChips t={t} />
                    {t.notes.length > 0 && <div className="max-w-xs whitespace-pre-line text-[11px] text-muted-foreground">{t.notes.join("\n")}</div>}
                  </td>
                </tr>
              );
            })}
            {!slice.length && (
              <tr>
                <td colSpan={COLS.length} className="py-8 text-center text-sm text-muted-foreground">Không có dữ liệu phù hợp với bộ lọc hiện tại.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center justify-end gap-2 text-xs text-muted-foreground">
        {pages > 1 ? (
          <>
            <span>
              {pg * PS + 1}–{Math.min(list.length, (pg + 1) * PS)} / {list.length} tour
            </span>
            <button type="button" disabled={!pg} onClick={() => setPage(pg - 1)} className="rounded-md border border-input px-2.5 py-1 font-semibold enabled:hover:bg-secondary disabled:opacity-40">Trước</button>
            <button type="button" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)} className="rounded-md border border-input px-2.5 py-1 font-semibold enabled:hover:bg-secondary disabled:opacity-40">Sau</button>
          </>
        ) : (
          <span>{list.length} tour</span>
        )}
      </div>
    </Panel>
  );
}
