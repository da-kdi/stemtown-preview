import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, RotateCcw } from "lucide-react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS, TooltipBox, TooltipRow, YCategoryTick, axisProps } from "@/features/stemtown/components/chart-kit";
import { type Column } from "@/features/stemtown/components/fact-table";
import { DataTableView } from "@/features/stemtown/components/data-table-view";
import { ImportDataBar } from "@/features/stemtown/components/import-data";
import { KpiCard, type SubMetric } from "@/features/stemtown/components/kpi";
import { customerOf } from "@/features/stemtown/lib/khach-hang-tour";
import { SlotFinder } from "@/features/stemtown/views/slot-finder";
import { custKeyOf, custNameOf, unitKeyOf, type NodeSel } from "@/features/stemtown/views/tour-sankey";
import { TourReconcile } from "@/features/stemtown/views/tour-reconcile";
import { EMPTY_TEXT, Panel } from "@/features/stemtown/components/panel";
import { bucketLabel, bucketOf, replaceTourRows, sortBuckets, targetFor, targetForBucket, tourRawRecords, tourRows, type TimeUnit } from "@/features/stemtown/lib/dashboard-data";
import { DEFAULT_CFG, buildCap, normalize, sesInfo } from "@/features/stemtown/lib/tour-b2b";
import { recordsToRaw } from "@/features/stemtown/lib/tour-b2b-raw";
import { TourInsights, type B2BModel } from "@/features/stemtown/views/tour-insights";
import { CAP_LEGEND, DayDetail, FreeSlotList, SesBars } from "@/features/stemtown/views/tour-capacity";
import { formatNumber, formatPercent, formatShort } from "@/features/stemtown/lib/format";
import {
  clearImportedTours,
  downloadTourTemplate,
  loadImportedTours,
  parseTourFile,
  saveImportedTours,
} from "@/features/stemtown/lib/tour-import";
import {
  TOUR_RULES,
  QUICK_RANGES,
  WEEKDAYS,
  addDays,
  addMonths,
  buoiLoad,
  commercialTours,
  dayInfo,
  daySlots,
  dm,
  enrichTours,
  hhmm,
  monthLabel,
  mondayOf,
  quickRange,
  reconcileStatus,
  todayVN,
  weekdayIdx,
  weeksOfMonth,
  type DayInfo,
  type DateRange,
  type RecStatus,
  type TourItem,
  type TourKind,
} from "@/features/stemtown/lib/tour-rules";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Màu cố định theo CHỈ SỐ (giữ nguyên ở mọi chart của trang này)       */
/* ------------------------------------------------------------------ */
/** Cam = chú ý / vượt ngưỡng sức chứa — chỉ dùng cho cảnh báo. */
const WARN = CHART_COLORS.accent;
const mix = (c: string, pct: number) => `color-mix(in oklab, ${c} ${pct}%, transparent)`;
const KIND_LABEL: Record<TourKind, string> = { tour: "Tour", guest: "Khách mời, CBQL", block: "Sự kiện chặn lịch" };
const fTr = (v: number) => `${formatNumber(v / 1_000_000, v < 100_000_000 ? 1 : 0)}tr`;
const fK = (v: number) => `${formatNumber(Math.round(v / 1000))}k`;
const toDMY = (s: string) => `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(2, 4)}`;
const selectCls = "h-9 min-w-40 rounded-md border border-input bg-card px-3 text-sm";

/* ================================================================== */
/* Trang Lịch tour B2B: 2 tab con Tổng quan / Lịch tour                */
/* ================================================================== */

export function TourSection({
  beforeDetail,
  linkIds,
  linkLabel,
  onClearLink,
}: {
  beforeDetail?: ReactNode;
  /** SchoolIDCon (HOA) của các biên bản nghiệm thu đang được lọc chéo ở phần trên; null = không lọc. */
  linkIds?: Set<string> | null;
  linkLabel?: string;
  onClearLink?: () => void;
} = {}) {
  const [version, setVersion] = useState(0);
  const [imported, setImported] = useState(false);
  const scheduleRef = useRef<HTMLDivElement>(null);
  const [dayFocus, setDayFocus] = useState<string | null>(null);
  const [listHost, setListHost] = useState<HTMLDivElement | null>(null);
  /** Drill-through: trường đang xem toàn bộ lịch (key = unitKeyOf) — dùng chung cho cả 2 tab con. */
  const [school, setSchool] = useState<{ key: string; name: string } | null>(null);
  const [actionsHost, setActionsHost] = useState<HTMLElement | null>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    setActionsHost(anchorRef.current?.closest("[data-shell-root]")?.querySelector<HTMLElement>("[data-shell-actions]") ?? null);
  }, []);
  const drill = useCallback((key: string, name: string) => {
    setSchool({ key, name });
    setTimeout(() => scheduleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, []);
  const today = useMemo(() => todayVN(), []);

  const apply = useCallback((raw: Record<string, unknown>[] | null) => {
    replaceTourRows(raw);
    setImported(Boolean(raw));
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    const stored = loadImportedTours();
    if (stored) apply(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allItems = useMemo(() => enrichTours(tourRows, today), [version, today]);
  /** Lịch chỉ giữ tour đã Done hoặc chưa tới hạn. Tour quá ngày mà chưa đi (chưa Done) bị loại, không list vào lịch. */
  const linkedItems = useMemo(
    () => (linkIds ? allItems.filter((r) => linkIds.has(customerOf(r).id)) : allItems),
    [allItems, linkIds],
  );
  const items = linkedItems;
  const scheduleItems = useMemo(
    () => linkedItems.filter((r) => r.status === "Done" || (r.date ? r.date >= today : r.month >= today.slice(0, 7))),
    [linkedItems, today],
  );

  /** Mô hình v2 (quy tắc + chỉ số) dựng từ CÙNG bản ghi thô với lịch cũ — một nguồn dữ liệu duy nhất. */
  const model = useMemo<B2BModel>(() => {
    const { tours, dq } = normalize(recordsToRaw(tourRawRecords), today);
    return {
      tours,
      dq,
      cap: buildCap(tours),
      cfg: DEFAULT_CFG,
      today,
      srcLabel: imported ? "File Lịch tour Sales đã import" : 'File "STEM Town - Lịch tour B2B.xlsx" của Sales',
      srcAt: imported ? today : "2026-12-02",
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, today, imported]);
  const goCalendar = useCallback(() => scheduleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), []);
  const [pickedDay, setPickedDay] = useState<{ d: string; n: number } | null>(null);
  const pickDay = useCallback((d: string) => {
    setPickedDay((p) => ({ d, n: (p?.n ?? 0) + 1 }));
    scheduleRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <>
      <span ref={anchorRef} hidden />
      {linkIds && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs">
          <span className="font-medium text-primary">Đang lọc theo phần Nghiệm thu:</span>
          <span>{linkLabel}</span>
          <span className="text-muted-foreground">
            · {formatNumber(items.length)}/{formatNumber(allItems.length)} tour thuộc {formatNumber(linkIds.size)} khách hàng
          </span>
          {onClearLink && (
            <button type="button" onClick={onClearLink} className="ml-auto text-primary hover:underline">
              Bỏ lọc
            </button>
          )}
        </div>
      )}
      {actionsHost &&
        createPortal(
          <ImportDataBar
            inline
            onImported={apply}
            imported={imported}
            parseFile={parseTourFile}
            saveRows={saveImportedTours}
            clearRows={clearImportedTours}
            downloadTemplate={downloadTourTemplate}
            templateLabel="Template Lịch tour"
            accept=".xlsx,.xls,.csv,.json,text/csv,application/json"
          />,
          actionsHost,
        )}

      {/* Một trang: tổng quan rồi lịch tour */}
      <SectionNav
        items={[
          { id: "tour-sec-stats", label: "Thống kê" },
          { id: "tour-sec-schedule", label: "Tra lịch tour" },
          { id: "tour-sec-list", label: "Danh sách tour" },
        ]}
      />
      <div id="tour-sec-stats">
        <TourInsights key={`o-${version}`} model={model} onGoCalendar={goCalendar} onPickDay={pickDay} listHost={listHost} dayFocus={dayFocus} onClearDay={() => setDayFocus(null)} />
      </div>
      <h3 className="pt-2 text-xs font-bold uppercase tracking-wider text-[var(--brand-dark)]">Lịch tour</h3>
      <div ref={scheduleRef} id="tour-sec-schedule">
        <TourSchedule key={`s-${version}`} items={scheduleItems} allItems={allItems} today={today} active school={school} onSchool={setSchool} model={model} pickedDay={pickedDay} onFocusDay={(d) => setDayFocus((p) => (p === d ? null : d))} />
      </div>
      <div ref={setListHost} id="tour-sec-list" className="min-w-0" />
    </>
  );
}

/** Thanh nút cố định: bấm để cuộn tới đúng phần; tự đánh dấu phần đang xem. */
function SectionNav({ items }: { items: { id: string; label: string }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(96);
  const [cur, setCur] = useState(items[0]?.id ?? "");
  /** Chiều cao vùng dính ở đầu trang (header + thanh tiêu đề) khi đã cuộn — để nav và điểm cuộn không bị che. */
  const offset = () => {
    let t = 0;
    document.querySelectorAll<HTMLElement>("header.sticky, .stemtown-scope > .sticky.top-0").forEach((el) => {
      if (el === ref.current || el.tagName === "ASIDE") return;
      t = Math.max(t, el.offsetHeight);
    });
    return t;
  };
  useEffect(() => {
    const upd = () => {
      setTop(offset());
      const line = offset() + (ref.current?.offsetHeight ?? 40) + 24;
      let c = items[0]?.id ?? "";
      for (const it of items) {
        const el = document.getElementById(it.id);
        if (el && el.getBoundingClientRect().top <= line) c = it.id;
      }
      setCur(c);
    };
    upd();
    window.addEventListener("scroll", upd, { passive: true });
    window.addEventListener("resize", upd);
    return () => {
      window.removeEventListener("scroll", upd);
      window.removeEventListener("resize", upd);
    };
  }, [items]);
  const go = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const y = el.getBoundingClientRect().top + window.scrollY - offset() - (ref.current?.offsetHeight ?? 40) - 8;
    window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  };
  return (
    <div ref={ref} style={{ top }} className="sticky z-10 -mx-1 flex flex-wrap items-center gap-1.5 bg-background/95 px-1 py-1.5 backdrop-blur">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          onClick={() => go(it.id)}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
            cur === it.id ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-secondary",
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/* ================================================================== */
/* TAB 1 — Tổng quan                                                   */
/* ================================================================== */

/** Bộ lọc khoảng thời gian Từ ngày/Đến ngày + lọc nhanh + đặt lại — cùng style FilterBar B2B/B2C. */
function TourRangeFilter({
  range,
  setRange,
  today,
  resetTo,
  onReset,
  extra,
}: {
  range: DateRange;
  setRange: (r: DateRange) => void;
  today: string;
  resetTo: DateRange;
  onReset?: () => void;
  extra?: ReactNode;
}) {
  const allActive = range.from === resetTo.from && range.to === resetTo.to;
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4 shadow-xs">
      <label className="grid gap-1 text-xs text-muted-foreground">
        Từ ngày
        <input type="date" className={selectCls} value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
      </label>
      <label className="grid gap-1 text-xs text-muted-foreground">
        Đến ngày
        <input type="date" className={selectCls} value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
      </label>
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Lọc nhanh</span>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setRange(resetTo)}
            className={cn(
              "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
              allActive ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-secondary",
            )}
          >
            Toàn bộ thời gian
          </button>
          {QUICK_RANGES.map((r) => {
            const rr = quickRange(r.key, today);
            const active = range.from === rr.from && range.to === rr.to;
            return (
              <button
                key={r.key}
                type="button"
                onClick={() => setRange(rr)}
                className={cn(
                  "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-secondary",
                )}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </div>
      {extra}
      <button
        type="button"
        onClick={() => {
          setRange(resetTo);
          onReset?.();
        }}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-secondary"
      >
        <RotateCcw className="size-3.5" /> Đặt lại tất cả
      </button>
    </div>
  );
}

/* Màu cố định theo chỉ số ở tab Tổng quan */
const OC = { dt: CHART_COLORS.primary, tour: CHART_COLORS.dark, hs: CHART_COLORS.support } as const;
const SALE_NONE = "(Chưa có sale)";

type Grp = { name: string; n: number; hs: number; dt: number };
type Tot = { n: number; hs: number; dt: number };
function groupTours(rs: TourItem[], keyFn: (r: TourItem) => string | null): Grp[] {
  const m = new Map<string, Grp>();
  rs.forEach((r) => {
    const k = keyFn(r);
    if (k === null) return;
    const g = m.get(k) ?? { name: k, n: 0, hs: 0, dt: 0 };
    g.n += 1;
    g.hs += r.students;
    g.dt += r.revenue;
    m.set(k, g);
  });
  return Array.from(m.values());
}
const totalOf = (rs: TourItem[]): Tot => ({ n: rs.length, hs: rs.reduce((a, r) => a + r.students, 0), dt: rs.reduce((a, r) => a + r.revenue, 0) });

/** Tooltip chung: số lượt tour, số học sinh, doanh thu dự kiến — mỗi chỉ số kèm % trên tổng và số tổng. */
function GroupTooltip({ g, tot, label }: { g: { n: number; hs: number; dt: number }; tot: Tot; label: string }) {
  return (
    <TooltipBox label={label}>
      <TooltipRow color={OC.tour} name="Số lượt tour" value={g.n} unit="tour" share={tot.n ? (g.n / tot.n) * 100 : undefined} />
      <TooltipRow color={OC.hs} name="Số học sinh" value={g.hs} unit="HS" share={tot.hs ? (g.hs / tot.hs) * 100 : undefined} />
      <TooltipRow color={OC.dt} name="Doanh thu dự kiến" value={g.dt} share={tot.dt ? (g.dt / tot.dt) * 100 : undefined} />
      <p className="mt-1 border-t border-dashed border-border pt-1 text-muted-foreground">
        Tổng: {formatNumber(tot.n)} tour, {formatNumber(tot.hs)} HS, {fTr(tot.dt)}
      </p>
    </TooltipBox>
  );
}

type DimMetric = "sale";
const DIM_CFG: Record<DimMetric, { label: string; keyFn: (r: TourItem) => string | null; top?: number; order?: string[] }> = {
  sale: { label: "Sales", keyFn: (r) => r.sale ?? SALE_NONE, top: 10 },
};
type TimeMetric = "dt" | "n" | "hs";
const TIME_CFG: Record<TimeMetric, { label: string; color: string; fmt: (v: number) => string }> = {
  dt: { label: "Doanh thu dự kiến", color: OC.dt, fmt: (v) => fTr(v) },
  n: { label: "Số tour dự kiến", color: OC.tour, fmt: (v) => `${formatNumber(v)} tour` },
  hs: { label: "Tổng số học sinh dự kiến", color: OC.hs, fmt: (v) => `${formatNumber(v)} HS` },
};
const REC_ORDER: RecStatus[] = ["Chưa đi", "Chưa nghiệm thu", "Đã nghiệm thu"];

type OvSel = { month?: string; weekday?: number; dimKey?: DimMetric; dimVal?: string; rec?: RecStatus; timeBucket?: string; cust?: NodeSel; unit?: NodeSel };
const CHART_H = 250;
const WEEKDAY_FULL = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const mmYYYY = (m: string) => `${m.slice(5, 7)}-${m.slice(0, 4)}`;
const TIME_UNITS: { key: TimeUnit; label: string }[] = [
  { key: "day", label: "Ngày" },
  { key: "weekday", label: "Thứ" },
  { key: "week", label: "Tuần" },
  { key: "month", label: "Tháng" },
  { key: "quarter", label: "Quý" },
  { key: "year", label: "Năm" },
];

const dmy = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "Chưa chốt ngày");
const DETAIL_COLS: Column<TourItem>[] = [
  { key: "date", header: "Ngày tour", render: (r) => dmy(r.date) },
  { key: "time", header: "Khung giờ", render: (r) => r.timeRaw ?? "—" },
  { key: "school", header: "Tên trường / đơn vị", render: (r) => r.schoolName, noTruncate: true },
  { key: "cust", header: "Khách hàng nghiệm thu", render: (r) => (custKeyOf(r) === "__unlinked" ? "—" : custNameOf(r)), noTruncate: true },
  { key: "grade", header: "Khối lớp", render: (r) => r.grade ?? "—" },
  { key: "sale", header: "Sale", render: (r) => r.sale ?? "—" },
  { key: "hs", header: "SL HS", render: (r) => formatNumber(r.students), align: "right" },
  { key: "tt", header: "SL TT", render: (r) => (r.actualStudents === null ? "—" : formatNumber(r.actualStudents)), align: "right" },
  { key: "price", header: "Giá vé", render: (r) => formatNumber(r.price), align: "right" },
  { key: "rev", header: "DT dự kiến", render: (r) => formatNumber(r.revenue), align: "right" },
  { key: "status", header: "Tiến độ", render: (r) => r.status },
  { key: "rec", header: "Nghiệm thu", render: (r) => reconcileStatus(r) },
  { key: "bb", header: "BienBanID", render: (r) => r.bienBanId ?? "—", noTruncate: true },
  { key: "note", header: "Ghi chú", render: (r) => r.note ?? "—" },
];

function TourOverview({ items, today, onDrill, beforeDetail }: { items: TourItem[]; today: string; onDrill: (key: string, name: string) => void; beforeDetail?: ReactNode }) {
  const defaultRange = useMemo<DateRange>(() => {
    const ds = items.filter((r) => r.date).map((r) => r.date as string).sort();
    return ds.length ? { from: ds[0] as string, to: ds[ds.length - 1] as string } : quickRange("fyThis", today);
  }, [items, today]);
  const [range, setRange] = useState<DateRange>(defaultRange);
  const [statuses, setStatuses] = useState<Set<RecStatus>>(() => new Set());
  const [sel, setSel] = useState<OvSel>({});
  const [timeMetric, setTimeMetric] = useState<TimeMetric>("dt");
  const [timeUnit, setTimeUnit] = useState<TimeUnit>("month");
  const toggle = <K extends keyof OvSel>(k: K, v: OvSel[K]) => setSel((s) => (s[k] === v ? { ...s, [k]: undefined } : { ...s, [k]: v }));
  const toggleNode = (k: "cust" | "unit", v: NodeSel) =>
    setSel((s) => (s[k]?.keys.join("|") === v.keys.join("|") ? { ...s, [k]: undefined } : { ...s, [k]: v }));

  const base = useMemo(
    () =>
      commercialTours(items, "").filter(
        (r) => r.date && r.date >= range.from && r.date <= range.to && (statuses.size === 0 || statuses.has(reconcileStatus(r))),
      ),
    [items, range, statuses],
  );

  const rowsExcept = useCallback(
    (...skip: (keyof OvSel)[]) =>
      base.filter(
        (r) =>
          (skip.includes("month") || !sel.month || r.month === sel.month) &&
          (skip.includes("weekday") || sel.weekday === undefined || weekdayIdx(r.date as string) === sel.weekday) &&
          (skip.includes("dimVal") || !sel.dimKey || DIM_CFG[sel.dimKey].keyFn(r) === sel.dimVal) &&
          (skip.includes("rec") || !sel.rec || reconcileStatus(r) === sel.rec) &&
          (skip.includes("cust") || !sel.cust || sel.cust.keys.includes(custKeyOf(r))) &&
          (skip.includes("unit") || !sel.unit || sel.unit.keys.includes(unitKeyOf(r))) &&
          (skip.includes("timeBucket") || !sel.timeBucket || (r.date && bucketOf(r.date, timeUnit) === sel.timeBucket)),
      ),
    [base, sel, timeUnit],
  );

  const rows = useMemo(() => rowsExcept(), [rowsExcept]);
  const tot = useMemo(() => totalOf(rows), [rows]);
  const saleCount = useMemo(() => new Set(rows.filter((r) => r.sale).map((r) => r.sale)).size, [rows]);

  /** Danh sách bucket theo Đơn vị thời gian đang chọn (Ngày/Thứ/Tuần/Tháng/Quý/Năm) — mặc định Tháng. */
  const timeBuckets = useMemo(() => {
    const rs = rowsExcept("timeBucket");
    return sortBuckets(Array.from(new Set(rs.filter((r) => r.date).map((r) => bucketOf(r.date as string, timeUnit)))), timeUnit);
  }, [rowsExcept, timeUnit]);

  /** 1 chart theo thời gian cho cả 3 chỉ số — toggle đổi dataKey, không đổi trục/loại chart.
   *  Bấm "Đơn vị thời gian" đổi cách gộp cột (break) mà không đổi loại chart. */
  const timeData = useMemo(() => {
    const rs = rowsExcept("timeBucket");
    return timeBuckets.map((b) => {
      const l = rs.filter((r) => r.date && bucketOf(r.date, timeUnit) === b);
      const t = totalOf(l);
      return {
        m: b,
        label: bucketLabel(b, timeUnit),
        dt: t.dt,
        n: t.n,
        hs: t.hs,
        dtTarget: targetForBucket("B2B", b, timeUnit, "revenue"),
        hsTarget: targetForBucket("B2B", b, timeUnit, "students"),
      };
    });
  }, [rowsExcept, timeBuckets, timeUnit]);
  const timeTot = useMemo(() => timeData.reduce((a, r) => ({ dt: a.dt + r.dt, n: a.n + r.n, hs: a.hs + r.hs }), { dt: 0, n: 0, hs: 0 }), [timeData]);

  /** 4 chart cơ cấu RIÊNG BIỆT — Sales/Cấp học/Phân khúc giá/Trường là 4 trường dữ liệu khác nhau,
   *  không phải các mức của cùng 1 phân cấp, nên không gộp chung 1 toggle mà tách rõ 4 chart. */
  const dimRows = rowsExcept("dimVal");
  const dimDataByKey = useMemo(() => {
    const out = {} as Record<DimMetric, Grp[]>;
    (Object.keys(DIM_CFG) as DimMetric[]).forEach((k) => {
      const cfg = DIM_CFG[k];
      const g = groupTours(dimRows, cfg.keyFn);
      let list = cfg.order ? cfg.order.map((name) => g.find((x) => x.name === name) ?? { name, n: 0, hs: 0, dt: 0 }) : [...g].sort((a, b) => b.n - a.n);
      if (cfg.top) list = list.slice(0, cfg.top);
      out[k] = list;
    });
    return out;
  }, [dimRows]);
  const dimTotByKey = useMemo(() => {
    const out = {} as Record<DimMetric, Tot>;
    (Object.keys(DIM_CFG) as DimMetric[]).forEach((k) => {
      out[k] = totalOf(dimRows.filter((r) => DIM_CFG[k].keyFn(r) !== null));
    });
    return out;
  }, [dimRows]);

  /** Heatmap Số tour theo Tháng (hàng) × Thứ (cột). */
  const heat = useMemo(() => {
    const rs = rowsExcept("month", "weekday");
    const cnt = new Map<string, number[]>();
    rs.forEach((r) => {
      const a = cnt.get(r.month) ?? [0, 0, 0, 0, 0, 0, 0];
      const i = weekdayIdx(r.date as string);
      a[i] = (a[i] ?? 0) + 1;
      cnt.set(r.month, a);
    });
    const ms = Array.from(cnt.keys()).sort();
    const max = Math.max(1, ...ms.flatMap((m) => cnt.get(m) as number[]));
    return { ms, cnt, max };
  }, [rowsExcept]);

  /* ---------------- Đối chiếu vận hành: Tiến độ × Nghiệm thu ---------------- */
  const recRows = useMemo(() => rowsExcept("rec"), [rowsExcept]);
  const recCounts = useMemo(() => {
    const m: Record<RecStatus, number> = { "Chưa đi": 0, "Đã nghiệm thu": 0, "Chưa nghiệm thu": 0 };
    recRows.forEach((r) => {
      m[reconcileStatus(r)] += 1;
    });
    return m;
  }, [recRows]);
  const doneTotal = recCounts["Đã nghiệm thu"] + recCounts["Chưa nghiệm thu"];
  const recSplit = useMemo(() => {
    const dt: Record<RecStatus, number> = { "Chưa đi": 0, "Đã nghiệm thu": 0, "Chưa nghiệm thu": 0 };
    const hs: Record<RecStatus, number> = { "Chưa đi": 0, "Đã nghiệm thu": 0, "Chưa nghiệm thu": 0 };
    recRows.forEach((r) => {
      const s = reconcileStatus(r);
      dt[s] += r.revenue;
      hs[s] += r.students;
    });
    return { dt, hs };
  }, [recRows]);
  /** % đạt Target + Còn lại — Target B2B lấy từ sheet KPI (data/kpi.json), theo đúng khoảng ngày đang lọc. */
  const targetDT = useMemo(() => targetFor("B2B", range.from, range.to, "revenue"), [range]);
  const targetHS = useMemo(() => targetFor("B2B", range.from, range.to, "students"), [range]);
  /** 1 dòng subMetric kèm "(X% tổng)" ngay sau giá trị — dùng cho mọi phân rã Đã đi/Chưa đi, Đã/Chưa nghiệm thu. */
  const withShare = (label: string, display: string, part: number, total: number, warn = false): SubMetric => ({
    label,
    value: total ? `${display} (${formatPercent((part / total) * 100)})` : display,
    valueStyle: warn ? { color: WARN } : undefined,
  });
  const targetSub = (actual: number, target: number | null, fmt: (n: number) => string): SubMetric => {
    if (target === null || target <= 0) return { label: "% đạt Target", value: "Chưa đủ dữ liệu" };
    const pct = (actual / target) * 100;
    const remain = Math.max(0, target - actual);
    return { label: "% đạt Target", value: formatPercent(pct), belowText: `Target ${fmt(target)} · Còn ${fmt(remain)}` };
  };
  const detailCols = useMemo<Column<TourItem>[]>(
    () => DETAIL_COLS.map((c) => (c.key === "school" ? { ...c, onCellClick: (r: TourItem) => onDrill(unitKeyOf(r), r.schoolName) } : c)),
    [onDrill],
  );
  const detail = useMemo(() => [...rows].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.id - b.id), [rows]);

  const chips = (
    [
      sel.month ? ["month", `Tháng: ${mmYYYY(sel.month)}`] : null,
      sel.weekday !== undefined ? ["weekday", sel.weekday === 6 ? "Chủ nhật" : `Thứ ${sel.weekday + 2}`] : null,
      sel.dimKey ? ["dimVal", `${DIM_CFG[sel.dimKey].label}: ${sel.dimVal}`] : null,
      sel.rec ? ["rec", `Trạng thái: ${sel.rec}`] : null,
      sel.cust ? ["cust", `Khách hàng: ${sel.cust.label}`] : null,
      sel.unit ? ["unit", `Đơn vị: ${sel.unit.label}`] : null,
      sel.timeBucket ? ["timeBucket", `${TIME_UNITS.find((u) => u.key === timeUnit)?.label}: ${bucketLabel(sel.timeBucket, timeUnit)}`] : null,
    ] as ([keyof OvSel, string] | null)[]
  ).filter((x): x is [keyof OvSel, string] => x !== null);

  const empty = (v: number) => (v === 0 ? "" : formatNumber(v));

  const unitFilter = (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Đơn vị thời gian</span>
      <div className="flex flex-wrap gap-1">
        {TIME_UNITS.map((u) => (
          <button
            key={u.key}
            type="button"
            aria-pressed={timeUnit === u.key}
            onClick={() => {
              setTimeUnit(u.key);
              setSel((cur) => ({ ...cur, timeBucket: undefined }));
            }}
            className={cn(
              "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
              timeUnit === u.key ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-secondary",
            )}
          >
            {u.label}
          </button>
        ))}
      </div>
    </div>
  );

  const statusFilter = (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Tiến độ (chọn nhiều)</span>
      <div className="flex flex-wrap gap-1">
        {REC_ORDER.map((s) => {
          const on = statuses.has(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setStatuses((cur) => {
                  const n = new Set(cur);
                  if (n.has(s)) n.delete(s);
                  else n.add(s);
                  return n;
                })
              }
              className={cn(
                "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                on ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-secondary",
              )}
            >
              {s}
            </button>
          );
        })}
      </div>
    </div>
  );
  const extraFilter = (
    <>
      {unitFilter}
      {statusFilter}
    </>
  );

  return (
    <div className="space-y-4">
      <TourRangeFilter
        range={range}
        setRange={setRange}
        today={today}
        resetTo={defaultRange}
        onReset={() => {
          setStatuses(new Set());
          setSel({});
          setTimeUnit("month");
        }}
        extra={extraFilter}
      />
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground">Đang lọc chéo:</span>
          {chips.map(([k, l]) => (
            <button key={k} type="button" onClick={() => setSel((s) => ({ ...s, [k]: undefined }))} className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 font-medium text-primary">
              {l} ✕
            </button>
          ))}
          <button type="button" onClick={() => setSel({})} className="text-muted-foreground underline">
            Bỏ lọc chéo
          </button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1.35fr]">
        <KpiCard
          subSide
          label="Doanh thu dự kiến"
          value={tot.n ? formatNumber(tot.dt / 1_000_000, tot.dt < 100_000_000 ? 1 : 0) : "—"}
          unit="tr"
          change={null}
          subMetrics={[
            withShare("Đã nghiệm thu", fTr(recSplit.dt["Đã nghiệm thu"]), recSplit.dt["Đã nghiệm thu"], tot.dt),
            withShare("Chưa nghiệm thu", fTr(recSplit.dt["Chưa nghiệm thu"]), recSplit.dt["Chưa nghiệm thu"], tot.dt, recSplit.dt["Chưa nghiệm thu"] > 0),
            withShare("Chưa đi", fTr(recSplit.dt["Chưa đi"]), recSplit.dt["Chưa đi"], tot.dt),
            targetSub(tot.dt, targetDT, fTr),
          ]}
        />
        <KpiCard
          subSide
          label="Số lượt tour dự kiến"
          value={formatNumber(tot.n)}
          unit="tour"
          change={null}
          subMetrics={[
            withShare("Đã đi", formatNumber(doneTotal), doneTotal, tot.n),
            withShare("Chưa đi", formatNumber(recCounts["Chưa đi"]), recCounts["Chưa đi"], tot.n),
            { label: "Sales phụ trách", value: formatNumber(saleCount) },
          ]}
        />
        <KpiCard
          subSide
          label="Tổng số học sinh dự kiến"
          value={tot.n ? formatNumber(tot.hs) : "—"}
          unit="HS"
          change={null}
          subMetrics={[
            withShare("Đã nghiệm thu", formatNumber(recSplit.hs["Đã nghiệm thu"]), recSplit.hs["Đã nghiệm thu"], tot.hs),
            withShare("Chưa nghiệm thu", formatNumber(recSplit.hs["Chưa nghiệm thu"]), recSplit.hs["Chưa nghiệm thu"], tot.hs, recSplit.hs["Chưa nghiệm thu"] > 0),
            withShare("Chưa đi", formatNumber(recSplit.hs["Chưa đi"]), recSplit.hs["Chưa đi"], tot.hs),
            targetSub(tot.hs, targetHS, (n) => `${formatNumber(Math.round(n))} HS`),
          ]}
        />
      </div>

      {/* Hàng 1: Xu hướng theo thời gian (toggle 3 chỉ số) + Số tour theo Sales (trạng thái nghiệm thu xem ở cột cuối Sankey) */}
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`${TIME_CFG[timeMetric].label} theo thời gian`} code="CH-TOUR-O1" isEmpty={timeData.every((r) => r[timeMetric] === 0)}>
          <div className="mb-2 inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1">
            {(Object.keys(TIME_CFG) as TimeMetric[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTimeMetric(k)}
                className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition-colors", timeMetric === k ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-secondary/60")}
              >
                {TIME_CFG[k].label.replace(" theo thời gian", "").replace(" dự kiến", "")}
              </button>
            ))}
          </div>
          <ResponsiveContainer width="100%" height={CHART_H}>
            <ComposedChart data={timeData} margin={{ top: 16, right: 8, left: -6, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} tickFormatter={(v: number) => (timeMetric === "dt" ? formatShort(v) : formatNumber(v))} width={46} />
              <Tooltip
                cursor={{ fill: "var(--secondary)" }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0]?.payload as (typeof timeData)[number];
                  const v = row[timeMetric];
                  const sum = timeTot[timeMetric];
                  const target = timeMetric === "dt" ? row.dtTarget : timeMetric === "hs" ? row.hsTarget : null;
                  return (
                    <TooltipBox label={row.label}>
                      <TooltipRow color={TIME_CFG[timeMetric].color} name={TIME_CFG[timeMetric].label} value={v} unit={timeMetric === "dt" ? undefined : timeMetric === "n" ? "tour" : "HS"} share={sum ? (v / sum) * 100 : undefined} />
                      {target !== null && (
                        <TooltipRow color={CHART_COLORS.accent} name="Target tháng" value={target} unit={timeMetric === "dt" ? undefined : "HS"} share={target ? (v / target) * 100 : undefined} />
                      )}
                      <p className="mt-1 border-t border-dashed border-border pt-1 text-muted-foreground">Tổng các tháng: {TIME_CFG[timeMetric].fmt(sum)}</p>
                    </TooltipBox>
                  );
                }}
              />
              <Bar dataKey={timeMetric} fill={TIME_CFG[timeMetric].color} radius={[4, 4, 0, 0]} cursor="pointer" onClick={(d: { m?: string }) => toggle("timeBucket", d?.m)}>
                {timeData.map((r) => (
                  <Cell key={r.m} fill={TIME_CFG[timeMetric].color} fillOpacity={sel.timeBucket && sel.timeBucket !== r.m ? 0.3 : 1} />
                ))}
                <LabelList dataKey={timeMetric} position="top" formatter={(v: number) => (v === 0 ? "" : TIME_CFG[timeMetric].fmt(v))} style={{ fontSize: 10, fill: CHART_COLORS.axis }} />
              </Bar>
              {timeMetric !== "n" && (
                <Line
                  type="monotone"
                  dataKey={timeMetric === "dt" ? "dtTarget" : "hsTarget"}
                  name="Target"
                  stroke={CHART_COLORS.accent}
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls={false}
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </Panel>

        {(Object.keys(DIM_CFG) as DimMetric[]).map((k) => {
          const data = dimDataByKey[k];
          const tot2 = dimTotByKey[k];
          return (
            <Panel key={k} title={`Số tour dự kiến theo ${DIM_CFG[k].label}`} code={`CH-TOUR-O3-${k}`} isEmpty={data.every((d) => d.n === 0)}>
              <ResponsiveContainer width="100%" height={Math.max(180, data.length * 32 + 24)}>
                <BarChart data={data} layout="vertical" margin={{ top: 4, right: 36, left: 8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} horizontal={false} />
                  <XAxis type="number" {...axisProps} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" {...axisProps} width={110} tick={YCategoryTick} />
                  <Tooltip
                    cursor={{ fill: "var(--secondary)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const g = payload[0]?.payload as Grp;
                      return <GroupTooltip g={g} tot={tot2} label={g.name} />;
                    }}
                  />
                  <Bar dataKey="n" radius={[0, 4, 4, 0]} cursor="pointer" onClick={(d: { name?: string }) => { toggle("dimVal", d?.name); setSel((s) => ({ ...s, dimKey: k })); }}>
                    {data.map((r) => (
                      <Cell key={r.name} fill={OC.tour} fillOpacity={sel.dimKey === k && sel.dimVal && sel.dimVal !== r.name ? 0.3 : 1} />
                    ))}
                    <LabelList dataKey="n" position="right" formatter={(v: number) => empty(v)} style={{ fontSize: 10, fill: CHART_COLORS.axis }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Panel>
          );
        })}
      </div>

      {/* Hàng 3: Đối chiếu Lịch tour ↔ Nghiệm thu theo tháng + loại khách hàng (suy ra từ tên) */}
      <TourReconcile tours={commercialTours(items, "")} range={range} />
    </div>
  );
}

/* ================================================================== */
/* TAB 2 — Lịch tour (heatmap tháng → tuần  ⇄  timeline trong tuần)    */
/* ================================================================== */

/** Ngày lễ / nghỉ tập trung (tham khảo, đối chiếu thông báo chính thức mỗi năm). */
const HOLIDAYS: Record<string, string> = (() => {
  const h: Record<string, string> = {
    "2026-01-01": "Tết Dương lịch",
    "2026-04-26": "Giỗ Tổ Hùng Vương",
    "2026-04-27": "Nghỉ bù Giỗ Tổ",
    "2026-04-30": "Giải phóng miền Nam",
    "2026-05-01": "Quốc tế Lao động",
    "2026-09-01": "Nghỉ Quốc khánh",
    "2026-09-02": "Quốc khánh",
    "2027-01-01": "Tết Dương lịch",
    "2027-04-16": "Giỗ Tổ Hùng Vương",
    "2027-04-30": "Giải phóng miền Nam",
    "2027-05-01": "Quốc tế Lao động",
  };
  for (let d = 14; d <= 22; d++) h[`2026-02-${String(d).padStart(2, "0")}`] = "Nghỉ Tết Nguyên đán";
  return h;
})();
const EMPTY_DAY: DayInfo = { items: [], load: 0, tours: 0, hasOther: false, peak: 0 };
const HOUR_H = 44;
const heatPct = (v: number) => (v <= 0 ? 0 : v <= 100 ? 18 : v <= 200 ? 40 : v <= 300 ? 70 : 100);
type HeatMetric = "dt" | "tour" | "hs";
const HEAT_METRICS: { key: HeatMetric; label: string }[] = [
  { key: "dt", label: "Doanh thu" },
  { key: "tour", label: "Số tour" },
  { key: "hs", label: "Số học sinh" },
];
const dayMetricValue = (inf: DayInfo, metric: HeatMetric): number =>
  metric === "hs" ? inf.load : metric === "tour" ? inf.tours : inf.items.filter((r) => r.kind === "tour").reduce((a, r) => a + r.revenue, 0);
const fmtMetric = (v: number, metric: HeatMetric): string => (metric === "dt" ? (v ? fTr(v) : "") : v ? formatNumber(v) : "");

function TourSchedule({
  items,
  allItems,
  today,
  active,
  school,
  onSchool,
  model,
  pickedDay,
  onFocusDay,
}: {
  model: B2BModel;
  /** Người dùng bấm một ngày trên lịch: báo lên để các chart phía trên chạy số theo ngày đó. */
  onFocusDay?: (d: string) => void;
  /** Ngày được chọn từ danh sách tour / buổi trống: nhảy về lịch tháng tại ngày đó. */
  pickedDay: { d: string; n: number } | null;
  items: TourItem[];
  /** Toàn bộ lượt trong file (không áp bộ lọc liên kết / quá hạn) — dùng cho "Tìm khung giờ nhận đoàn mới". */
  allItems: TourItem[];
  today: string;
  active: boolean;
  school: { key: string; name: string } | null;
  onSchool: (s: { key: string; name: string } | null) => void;
}) {
  const curMonth = today.slice(0, 7);
  /** "Đã đi" = ngày tour < hôm nay; "Chưa đi" = từ hôm nay trở đi hoặc chưa có ngày cụ thể. */
  const [statuses, setStatuses] = useState<Set<"Đã đi" | "Chưa đi">>(() => new Set());
  const passStatus = useCallback(
    (r: TourItem) => statuses.size === 0 || statuses.has(r.hasDate && r.date && r.date < today ? "Đã đi" : "Chưa đi"),
    [statuses, today],
  );
  const dated = useMemo(() => items.filter((r) => r.hasDate && r.date && passStatus(r)), [items, passStatus]);
  const undated = useMemo(() => items.filter((r) => !r.hasDate && passStatus(r)).sort((a, b) => a.month.localeCompare(b.month)), [items, passStatus]);
  /** Toàn bộ khoảng ngày có dữ liệu — mặc định hiển thị đầy đủ các tháng (cuộn dọc trong khung heatmap). */
  const fullRange = useMemo<DateRange>(() => {
    const ds = items.filter((r) => r.date).map((r) => r.date as string).sort();
    return ds.length ? { from: ds[0] as string, to: ds[ds.length - 1] as string } : quickRange("fyThis", today);
  }, [items, today]);
  const [range, setRange] = useState<DateRange>(fullRange);
  /** Phạm vi số liệu cho card + chart Số lượt tour theo sale: mặc định toàn bộ thời gian; bấm tháng -> tháng đó; bấm tuần/ngày -> tuần đó. */
  const [mScope, setMScope] = useState<"all" | "month" | "week">("all");
  const [mMonth, setMMonth] = useState<string>(curMonth);
  const heatMonths = useMemo(() => {
    const all = Array.from(new Set([...dated.map((r) => r.month), curMonth])).sort();
    const windowed = all.filter((m) => m >= range.from.slice(0, 7) && m <= range.to.slice(0, 7));
    return windowed.length ? windowed : all;
  }, [dated, curMonth, range]);

  const [week, setWeek] = useState(mondayOf(today));
  const [focusDay, setFocusDay] = useState<string | null>(today);
  const [open, setOpen] = useState<Set<string>>(() => new Set([curMonth]));
  const [kinds] = useState<Set<TourKind>>(() => new Set<TourKind>(["tour", "guest", "block"]));
  const [selId, setSelId] = useState<number | null>(null);
  const [detailOpen, setDetailOpen] = useState(true);
  const [scope, setScope] = useState<"week" | "month" | "all">("all");
  const [hmMetric, setHmMetric] = useState<HeatMetric>("hs");
  const [q, setQ] = useState("");
  const [onlyTT, setOnlyTT] = useState(false);

  const [view, setView] = useState<"day" | "week" | "month" | "year">("month");
  /** Quy mô đoàn cần xếp (HS): tô viền những buổi đủ chỗ và lọc danh sách "Buổi còn trống". */
  const [groupSize, setGroupSize] = useState<number | null>(null);
  const monthTop = useRef<HTMLDivElement>(null);
  const cursor = focusDay ?? week;
  const cursorMonth = cursor.slice(0, 7);
  const [miniMonth, setMiniMonth] = useState(cursorMonth);
  useEffect(() => setMiniMonth(cursorMonth), [cursorMonth]);
  const hmScroll = useRef<HTMLDivElement>(null);
  const hmCard = useRef<HTMLDivElement>(null);
  const tlCard = useRef<HTMLDivElement>(null);

  /** Tải theo ngày tính sẵn một lần cho mọi ngày có dữ liệu; ngày trống dùng EMPTY_DAY. */
  const infoByDay = useMemo(() => {
    const m = new Map<string, DayInfo>();
    new Set(dated.map((r) => r.date as string)).forEach((d) => m.set(d, dayInfo(dated, d)));
    return m;
  }, [dated]);
  const infoCache = useCallback((d: string): DayInfo => infoByDay.get(d) ?? EMPTY_DAY, [infoByDay]);
  const dayMetricMax = useMemo(() => {
    let max = 1;
    infoByDay.forEach((inf) => {
      max = Math.max(max, dayMetricValue(inf, hmMetric));
    });
    return max;
  }, [infoByDay, hmMetric]);
  const metricPct = useCallback(
    (v: number) => (hmMetric === "hs" ? heatPct(v) : v <= 0 ? 0 : Math.min(100, Math.round((v / dayMetricMax) * 100))),
    [hmMetric, dayMetricMax],
  );

  const selectWeek = useCallback((w: string, d: string | null) => {
    setMScope("week");
    setWeek(w);
    setFocusDay(d);
    setOpen((s) => new Set([...s, w.slice(0, 7), addDays(w, 6).slice(0, 7)]));
  }, []);

  const goTo = useCallback(
    (d: string) => {
      selectWeek(mondayOf(d), d);
    },
    [selectWeek],
  );
  useEffect(() => {
    if (!pickedDay) return;
    setView("month");
    goTo(pickedDay.d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedDay]);
  const step = (dir: 1 | -1) => {
    if (view === "day") goTo(addDays(cursor, dir));
    else if (view === "week") selectWeek(addDays(week, 7 * dir), null);
    else if (view === "month") goTo(`${addMonths(cursorMonth, dir)}-01`);
    else goTo(`${Number(cursorMonth.slice(0, 4)) + dir}-01-01`);
  };
  const calTitle =
    view === "day"
      ? `${["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"][weekdayIdx(cursor)]}, ${toDMY(cursor)}`
      : view === "week"
        ? `Tuần ${dm(week)} – ${dm(addDays(week, 6))}/${addDays(week, 6).slice(0, 4)}`
        : view === "month"
          ? monthLabel(cursorMonth)
          : `Năm ${cursorMonth.slice(0, 4)}`;
  const tlDays = useMemo(() => (view === "day" ? [cursor] : Array.from({ length: 7 }, (_, i) => addDays(week, i))), [view, cursor, week]);
  /* Phạm vi số liệu của chart "Số lượt tour theo sale" đi theo chế độ xem. */
  useEffect(() => {
    if (view === "month") {
      setMScope("month");
      setMMonth(cursorMonth);
    } else if (view === "year") setMScope("all");
    else setMScope("week");
  }, [view, cursorMonth, week]);

  /* Giữ heatmap cao bằng timeline, và tự cuộn tới tuần đang chọn (không bắt người dùng tự tìm). */
  useLayoutEffect(() => {
    if (!active) return;
    const sc = hmScroll.current;
    const tl = tlCard.current;
    const hm = hmCard.current;
    if (!sc || !tl || !hm) return;
    const wide = window.matchMedia("(min-width: 1280px)").matches;
    const other = hm.offsetHeight - sc.offsetHeight;
    sc.style.maxHeight = wide ? `${Math.max(320, tl.offsetHeight - other)}px` : "420px";
    const row = sc.querySelector<HTMLElement>(`tr[data-w="${week}"]`);
    if (row) {
      const head = sc.querySelector("thead")?.getBoundingClientRect().height ?? 0;
      const top = row.offsetTop - head - 4;
      const bottom = row.offsetTop + row.offsetHeight;
      if (top < sc.scrollTop || bottom > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, top - sc.clientHeight / 3);
    }
  }, [active, week, open, selId, kinds]);

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week, i)), [week]);
  const weekInfos = useMemo(() => weekDays.map((d) => infoCache(d)), [weekDays, infoCache]);

  const wk = useMemo(() => {
    const tours = weekInfos.reduce((a, d) => a + d.tours, 0);
    const hs = weekInfos.reduce((a, d) => a + d.load, 0);
    let pk = -1;
    let pi = 0;
    weekInfos.forEach((d, i) => {
      if (d.load > pk) {
        pk = d.load;
        pi = i;
      }
    });
    const list = dated.filter((r) => r.kind === "tour" && (r.date as string) >= week && (r.date as string) <= addDays(week, 6));
    return {
      tours,
      hs,
      peak: pk,
      peakDay: weekDays[pi] as string,
      noStatus: list.filter((r) => r.status === "Chưa xác định").length,
      bySale: Object.entries(
        list.reduce<Record<string, { hs: number; n: number }>>((a, r) => {
          const k = r.sale ?? "(Chưa có sale)";
          a[k] = a[k] ?? { hs: 0, n: 0 };
          (a[k] as { hs: number; n: number }).hs += r.students;
          (a[k] as { hs: number; n: number }).n += 1;
          return a;
        }, {}),
      ).sort((a, b) => b[1].hs - a[1].hs),
    };
  }, [weekInfos, weekDays, dated, week]);

  const schoolTours = useMemo(
    () =>
      school
        ? items
            .filter((r) => unitKeyOf(r) === school.key)
            .sort((a, b) => (a.date ?? `${a.month}-99`).localeCompare(b.date ?? `${b.month}-99`) || (a.start ?? 0) - (b.start ?? 0))
        : [],
    [items, school],
  );
  const schoolDays = useMemo(() => new Set(schoolTours.filter((r) => r.date).map((r) => r.date as string)), [schoolTours]);
  const schoolTot = useMemo(() => totalOf(schoolTours), [schoolTours]);
  const schoolPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (active && school) schoolPanel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [active, school]);
  const undatedInRange = useMemo(() => undated.filter((r) => r.month >= range.from.slice(0, 7) && r.month <= range.to.slice(0, 7)), [undated, range]);
  const mList = useMemo(() => {
    let l = dated.filter((r) => r.kind === "tour" && (r.date as string) >= range.from && (r.date as string) <= range.to);
    if (mScope === "month") l = l.filter((r) => r.month === mMonth);
    if (mScope === "week") l = l.filter((r) => (r.date as string) >= week && (r.date as string) <= addDays(week, 6));
    return l;
  }, [dated, range, mScope, mMonth, week]);
  const mTot = useMemo(() => totalOf(mList), [mList]);
  const mAct = useMemo(() => {
    const w = mList.filter((r) => r.actualStudents !== null);
    return { n: w.length, act: w.reduce((a, r) => a + (r.actualStudents ?? 0), 0), plan: w.reduce((a, r) => a + r.students, 0) };
  }, [mList]);
  const mSales = useMemo(() => Array.from(new Set(mList.filter((r) => r.sale).map((r) => r.sale as string))).sort(), [mList]);
  const bySale = useMemo(() => groupTours(mList, (r) => r.sale ?? SALE_NONE).sort((a, b) => b.n - a.n), [mList]);
  const bySaleTop = useMemo(() => {
    const top = bySale.slice(0, 7);
    const rest = bySale.slice(7);
    if (!rest.length) return top;
    const restRow: Grp & { members?: Grp[] } = {
      name: "Các sales còn lại",
      n: rest.reduce((a, g) => a + g.n, 0),
      hs: rest.reduce((a, g) => a + g.hs, 0),
      dt: rest.reduce((a, g) => a + g.dt, 0),
      members: rest,
    };
    return [...top, restRow];
  }, [bySale]);
  const scopeLabel = mScope === "all" ? "toàn bộ thời gian" : mScope === "month" ? monthLabel(mMonth) : `tuần ${dm(week)} – ${dm(addDays(week, 6))}`;

  const sel = selId === null ? null : (items.find((r) => r.id === selId) ?? null);

  const tableRows = useMemo(() => {
    const we = addDays(week, 6);
    const refMonth = (focusDay ?? week).slice(0, 7);
    let l = items.slice();
    if (scope === "week") l = l.filter((r) => r.date && r.date >= week && r.date <= we);
    if (scope === "month") l = l.filter((r) => r.date && r.date.slice(0, 7) === refMonth);
    l = l.filter((r) => kinds.has(r.kind));
    if (onlyTT) l = l.filter((r) => r.actualStudents !== null);
    if (q) {
      const s = q.toLowerCase();
      l = l.filter((r) => `${r.schoolName} ${r.sale ?? ""}`.toLowerCase().includes(s));
    }
    return l.sort((a, b) => (a.date ?? `${a.month}-99`).localeCompare(b.date ?? `${b.month}-99`) || (a.start ?? 0) - (b.start ?? 0));
  }, [items, week, focusDay, scope, kinds, onlyTT, q]);

  const scopeText = scope === "week" ? `tuần ${dm(week)} – ${dm(addDays(week, 6))}` : scope === "month" ? monthLabel((focusDay ?? week).slice(0, 7)) : "toàn bộ lịch";

  const monthHolidays = (m: string) => {
    const ds = Object.keys(HOLIDAYS).filter((d) => d.startsWith(m)).sort();
    const out: string[] = [];
    for (let i = 0; i < ds.length; ) {
      let j = i;
      while (j + 1 < ds.length && HOLIDAYS[ds[j + 1] as string] === HOLIDAYS[ds[i] as string] && addDays(ds[j] as string, 1) === ds[j + 1]) j++;
      const a = ds[i] as string;
      const b = ds[j] as string;
      out.push(`${i === j ? Number(a.slice(8)) : `${Number(a.slice(8))}–${Number(b.slice(8))}`}/${Number(a.slice(5, 7))} ${HOLIDAYS[a]}`);
      i = j + 1;
    }
    return out;
  };
  /** Lịch tháng thu nhỏ: ô sm cho xem Năm, md cho cột trái. Bấm một ngày để nhảy tới ngày đó. */
  const MiniMonth = ({ m, size }: { m: string; size: "sm" | "md" }) => (
    <div>
      <div className="grid grid-cols-7 text-center text-[10px] font-semibold text-muted-foreground">
        {WEEKDAYS.map((w, i) => (
          <span key={w} className={i === 6 ? "text-destructive" : undefined}>
            {w}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-px">
        {weeksOfMonth(m).flatMap((w) =>
          Array.from({ length: 7 }, (_, i) => {
            const d = addDays(w, i);
            if (d.slice(0, 7) !== m) return <span key={d} />;
            const v = dayMetricValue(infoCache(d), hmMetric);
            const pp = metricPct(v);
            const inWeek = view === "week" && d >= week && d <= addDays(week, 6);
            const holiday = HOLIDAYS[d];
            return (
              <button
                key={d}
                type="button"
                title={`${WEEKDAYS[i]} ${dm(d)}${holiday ? ` · ${holiday}` : ""}${v ? ` — ${fmtMetric(v, hmMetric)}` : ""}`}
                onClick={() => {
                  goTo(d);
                  onFocusDay?.(d);
                  if (view === "year") setView("day");
                }}
                className={cn(
                  "flex items-center justify-center rounded-full text-[11px] tabular-nums hover:ring-1 hover:ring-primary",
                  size === "md" ? "h-7" : "h-6",
                  d === focusDay && view !== "year" && "ring-2 ring-primary",
                  inWeek && "bg-primary/10",
                )}
                style={{
                  background: pp ? mix(CHART_COLORS.primary, Math.max(pp, 25)) : undefined,
                  color: d === today ? undefined : pp >= 70 ? "#fff" : holiday || i === 6 ? "var(--destructive)" : undefined,
                  fontWeight: d === today || holiday ? 700 : undefined,
                  ...(d === today ? { background: "var(--brand-accent)", color: "#fff" } : {}),
                }}
              >
                {Number(d.slice(8))}
              </button>
            );
          }),
        )}
      </div>
    </div>
  );

  const [a0, a1] = TOUR_RULES.axis;
  const span = a1 - a0;

  return (
    <div className="space-y-4">
      <TourRangeFilter
        range={range}
        setRange={setRange}
        today={today}
        resetTo={fullRange}
        onReset={() => {
          setMScope("all");
          setStatuses(new Set());
          onSchool(null);
        }}
        extra={
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Tiến độ</span>
            <div className="flex flex-wrap gap-1">
              {(["Đã đi", "Chưa đi"] as const).map((s) => {
                const on = statuses.has(s);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setStatuses((cur) => {
                        const n = new Set(cur);
                        if (n.has(s)) n.delete(s);
                        else n.add(s);
                        return n;
                      })
                    }
                    className={cn(
                      "rounded-md border px-2 py-1.5 text-xs font-medium transition-colors",
                      on ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-secondary",
                    )}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>
        }
      />

      {school && (
        <section ref={schoolPanel} className="rounded-xl border border-primary/40 bg-card p-4 shadow-xs">
          <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">
                Lịch tour của <span className="text-[var(--brand-dark)]">{school.name}</span>
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatNumber(schoolTours.length)} tour · {formatNumber(schoolTot.hs)} HS · {fTr(schoolTot.dt)} dự kiến ·{" "}
                {formatNumber(schoolTours.filter((r) => r.date && r.date < today).length)} đã đi / {formatNumber(schoolTours.filter((r) => !r.date || r.date >= today).length)} sắp tới.
                Các ngày có tour của trường được viền cam trên lịch tháng; bấm một dòng để tới tuần đó.
              </p>
            </div>
            <button type="button" onClick={() => onSchool(null)} className="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-secondary">
              Bỏ chọn trường ✕
            </button>
          </div>
          <div className="max-h-72 overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-card text-muted-foreground">
                <tr>
                  {["Ngày", "Khung giờ", "Sale", "SL HS", "SL TT", "DT dự kiến", "Tiến độ", "Nghiệm thu"].map((h, i) => (
                    <th key={h} className={cn("whitespace-nowrap border-b border-border px-1.5 py-2 font-medium", i >= 3 && i <= 5 ? "text-right" : "text-left")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {schoolTours.map((r) => (
                  <tr
                    key={r.id}
                    className={cn("border-b border-border hover:bg-secondary/60", r.date && "cursor-pointer")}
                    onClick={() => {
                      if (!r.date) return;
                      setSelId(r.id);
                      selectWeek(mondayOf(r.date), r.date);
                      tlCard.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                    }}
                  >
                    <td className="whitespace-nowrap px-1.5 py-1.5">{r.date ? `${WEEKDAYS[weekdayIdx(r.date)]} ${toDMY(r.date)}` : <span style={{ color: WARN }}>Chưa có ngày ({r.month.slice(5, 7)}/{r.month.slice(0, 4)})</span>}</td>
                    <td className="whitespace-nowrap px-1.5 py-1.5">{r.start !== null && r.end !== null ? `${hhmm(r.start)}–${hhmm(r.end)}` : (r.timeRaw ?? "—")}</td>
                    <td className="px-1.5 py-1.5">{r.sale ?? ""}</td>
                    <td className="px-1.5 py-1.5 text-right tabular-nums">{formatNumber(r.students)}</td>
                    <td className="px-1.5 py-1.5 text-right tabular-nums">{r.actualStudents !== null ? formatNumber(r.actualStudents) : ""}</td>
                    <td className="px-1.5 py-1.5 text-right tabular-nums">{fTr(r.revenue)}</td>
                    <td className="px-1.5 py-1.5">{r.status}</td>
                    <td className="px-1.5 py-1.5">{reconcileStatus(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-border bg-card p-4 shadow-xs">
        {/* ---------------- Thanh công cụ kiểu Google Calendar ---------------- */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" className="rounded-full border border-border px-4 py-1.5 text-sm font-medium hover:bg-secondary" onClick={() => goTo(today)}>
            Hôm nay
          </button>
          <div className="flex items-center">
            <button type="button" aria-label="Trước" className="rounded-full p-1.5 hover:bg-secondary" onClick={() => step(-1)}>
              <ChevronLeft className="size-5" />
            </button>
            <button type="button" aria-label="Sau" className="rounded-full p-1.5 hover:bg-secondary" onClick={() => step(1)}>
              <ChevronRight className="size-5" />
            </button>
          </div>
          <h2 className="text-lg font-semibold text-[var(--brand-dark)]">{calTitle}</h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1">
              {HEAT_METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setHmMetric(m.key)}
                  className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition-colors", hmMetric === m.key ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-secondary/60")}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1" role="tablist" aria-label="Chế độ xem">
              {(
                [
                  { k: "day", l: "Ngày" },
                  { k: "week", l: "Tuần" },
                  { k: "month", l: "Tháng" },
                  { k: "year", l: "Năm" },
                ] as const
              ).map((v) => (
                <button
                  key={v.k}
                  type="button"
                  role="tab"
                  aria-selected={view === v.k}
                  onClick={() => setView(v.k)}
                  className={cn("rounded-md px-3 py-1 text-xs font-semibold transition-colors", view === v.k ? "bg-[var(--brand-dark)] text-white" : "text-muted-foreground hover:bg-secondary/60")}
                >
                  {v.l}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[236px_minmax(0,1fr)]">
          {/* ---------------- Cột trái: tháng nhỏ + chú thích ---------------- */}
          <aside className="space-y-3 lg:border-r lg:border-border lg:pr-4">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <b className="text-sm">{monthLabel(miniMonth)}</b>
                <div className="flex">
                  <button type="button" aria-label="Tháng trước" className="rounded-full p-1 hover:bg-secondary" onClick={() => setMiniMonth(addMonths(miniMonth, -1))}>
                    <ChevronLeft className="size-4" />
                  </button>
                  <button type="button" aria-label="Tháng sau" className="rounded-full p-1 hover:bg-secondary" onClick={() => setMiniMonth(addMonths(miniMonth, 1))}>
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>
              <MiniMonth m={miniMonth} size="md" />
            </div>
            <div className="space-y-1.5 text-[11px] text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <i className="size-2 rounded-full bg-[#2e9e5b]" /> Còn 2 buổi
                <i className="ml-1 size-2 rounded-full" style={{ background: WARN }} /> Còn 1 buổi
                <i className="ml-1 size-2 rounded-full bg-destructive" /> Full
              </div>
              <div className="font-semibold text-destructive">CN / Lễ</div>
            </div>
            {monthHolidays(miniMonth).length > 0 && (
              <p className="text-[11px] text-muted-foreground">
                <b className="text-destructive">Lễ {monthLabel(miniMonth).toLowerCase()}:</b> {monthHolidays(miniMonth).join(" · ")}
              </p>
            )}
          </aside>

          {/* ---------------- Vùng chính ---------------- */}
          <div className="min-w-0">
            {view === "month" && (
              <div ref={monthTop} className="scroll-mt-4">
                <div className="grid grid-cols-7 border-b border-border pb-1 text-center text-[11px] font-semibold text-muted-foreground">
                  {WEEKDAYS.map((w, i) => (
                    <span key={w} className={i === 6 ? "text-destructive" : undefined}>
                      {w}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-[3px] pt-1">
                  {weeksOfMonth(cursorMonth).flatMap((w) =>
                    Array.from({ length: 7 }, (_, i) => {
                      const d = addDays(w, i);
                      const out = d.slice(0, 7) !== cursorMonth;
                      const inf = infoCache(d);
                      const v = dayMetricValue(inf, hmMetric);
                      const pp = metricPct(v);
                      const cap = TOUR_RULES.capacityWarn;
                      const { sang, chieu } = buoiLoad(dated, d);
                      const hasTour = sang > 0 || chieu > 0;
                      const fullCount = (sang >= cap ? 1 : 0) + (chieu >= cap ? 1 : 0);
                      const dotColor = fullCount === 2 ? "var(--destructive)" : fullCount === 1 ? WARN : "#2e9e5b";
                      const holiday = HOLIDAYS[d];
                      const blocked = sesInfo(model.cap, model.cfg, d, "S").excl || sesInfo(model.cap, model.cfg, d, "C").excl;
                      const freeDay = !hasTour && !blocked && !holiday && !out && d >= today && i < 6;
                      const slotLabel = fullCount === 2 ? "Full chỗ 2 buổi" : fullCount === 1 ? "Còn chỗ 1 buổi" : "Còn chỗ 2 buổi";
                      const red = holiday || i === 6;
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => {
                            goTo(d);
                            onFocusDay?.(d);
                          }}
                          title={`${WEEKDAYS[i]} ${dm(d)}${holiday ? ` · ${holiday}` : ""} — ${slotLabel}${hasTour ? `. Sáng ${formatNumber(sang)}/${cap}, chiều ${formatNumber(chieu)}/${cap} HS` : " (chưa có tour)"}`}
                          className={cn("relative flex h-[98px] flex-col items-center justify-center rounded-md border text-center transition-colors hover:border-primary", d === focusDay ? "border-2 border-primary shadow-[0_0_0_3px_var(--brand-support)]" : "border-border", d === today && d !== focusDay && "border-primary/60", out && "opacity-35")}
                          style={{
                                                        boxShadow: schoolDays.has(d) ? "inset 0 0 0 2px #E36511" : undefined,
                          }}
                        >
                          {!out && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full" style={{ background: dotColor }} />}
                          <span
                            className={cn("flex size-7 items-center justify-center rounded-full text-[15px] font-semibold leading-none", d === today && "text-white")}
                            style={d === today ? { background: "var(--brand-accent)" } : red ? { color: "var(--destructive)" } : undefined}
                          >
                            {Number(d.slice(8))}
                          </span>
                          <span className="mt-0.5 h-3.5 text-[11px] leading-none tabular-nums opacity-80">{fmtMetric(v, hmMetric)}</span>
                          {!out && <SesBars model={model} date={d} size={groupSize} light={false} />}
                        </button>
                      );
                    }),
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                  <span>S = buổi sáng, C = buổi chiều; thanh là số HS đã xếp trên sức chứa {model.cfg.cap} HS.</span>
                  {CAP_LEGEND.map((l) => (
                    <span key={l.label} className="inline-flex items-center gap-1.5">
                      <i className="inline-block h-2.5 w-3.5 rounded-[3px]" style={l.style} />
                      {l.label}
                    </span>
                  ))}
                  {groupSize ? (
                    <span className="inline-flex items-center gap-1.5">
                      <i className="inline-block h-2.5 w-3.5 rounded-[3px] outline-dashed outline-2 outline-[#1E8E5A]" />
                      Đủ chỗ cho đoàn
                    </span>
                  ) : null}
                </div>
                {monthHolidays(cursorMonth).length > 0 && (
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    <b className="text-destructive">Ngày lễ:</b> {monthHolidays(cursorMonth).join(" · ")}
                  </p>
                )}
                <DayDetail model={model} date={focusDay ?? today} />
                <FreeSlotList
                  model={model}
                  size={groupSize}
                  setSize={setGroupSize}
                  onPick={(d) => {
                    goTo(d);
                    onFocusDay?.(d);
                    monthTop.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                />
              </div>
            )}

            {view === "year" && (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 12 }, (_, k) => `${cursorMonth.slice(0, 4)}-${String(k + 1).padStart(2, "0")}`).map((m) => {
                  const ms = dated.filter((r) => r.month === m && r.kind === "tour");
                  return (
                    <div key={m}>
                      <button
                        type="button"
                        className="mb-1 flex w-full items-baseline justify-between text-left hover:text-primary"
                        onClick={() => {
                          goTo(`${m}-01`);
                          setView("month");
                        }}
                      >
                        <b className="text-sm">{monthLabel(m)}</b>
                        <span className="text-[11px] text-muted-foreground">{ms.length ? `${ms.length} tour · ${formatNumber(ms.reduce((a, r) => a + r.students, 0))} HS` : ""}</span>
                      </button>
                      <MiniMonth m={m} size="sm" />
                    </div>
                  );
                })}
              </div>
            )}

            {(view === "week" || view === "day") && (
              <div ref={tlCard}>
                <p className="mb-2 text-xs text-muted-foreground">
                  {view === "week"
                    ? `${formatNumber(wk.tours)} tour, ${formatNumber(wk.hs)} HS trong tuần.`
                    : `${formatNumber(infoCache(cursor).tours)} tour, ${formatNumber(infoCache(cursor).load)} HS trong ngày.`}{" "}
                  Cạnh dưới nét đứt: giờ kết thúc tự suy ra theo rule.
                  <button
                    type="button"
                    className={cn("ml-2 rounded-md border px-2 py-0.5 hover:bg-secondary", detailOpen ? "border-[var(--brand-accent)] text-[var(--brand-accent)]" : "border-border")}
                    onClick={() => setDetailOpen((v) => !v)}
                  >
                    Chi tiết tour {detailOpen ? "▸ ẩn" : "▸ hiện"}
                  </button>
                </p>
          {focusDay && (
            <div className="mb-3 rounded-lg border border-border bg-secondary/30 p-3">
              <p className="mb-2 text-xs font-semibold">
                Slot trống {WEEKDAYS[weekdayIdx(focusDay)]} {dm(focusDay)}
              </p>
              {(() => {
                const cap = TOUR_RULES.capacityWarn;
                const slots = daySlots(dated, focusDay);
                const dayStart = TOUR_RULES.fullDay[0];
                const dayEnd = TOUR_RULES.fullDay[1];
                const rows: { start: number; end: number; load: number }[] = [];
                let cursor: number = dayStart;
                for (const s of slots) {
                  if (s.start > cursor) rows.push({ start: cursor, end: s.start, load: 0 });
                  rows.push({ start: s.start, end: s.end, load: s.load });
                  cursor = s.end;
                }
                if (cursor < dayEnd) rows.push({ start: cursor, end: dayEnd, load: 0 });
                return (
                  <div className="grid gap-1.5">
                    {rows.map((r, i) => {
                      const pct = Math.min(100, Math.round((r.load / cap) * 100));
                      const full = r.load >= cap;
                      return (
                        <div key={i} className="grid grid-cols-[92px_1fr_auto] items-center gap-2 text-xs">
                          <span className="tabular-nums text-muted-foreground">
                            {hhmm(r.start)}–{hhmm(r.end)}
                          </span>
                          <div className="h-3 overflow-hidden bg-secondary">
                            <div className="h-full" style={{ width: `${pct}%`, background: full ? "var(--destructive)" : r.load > 0 ? WARN : "transparent" }} />
                          </div>
                          <span className={cn("whitespace-nowrap font-medium", full && "text-destructive")}>
                            {r.load === 0 ? `Trống · còn ${formatNumber(cap)} HS` : full ? `${formatNumber(r.load)}/${cap} · FULL` : `${formatNumber(r.load)}/${cap} · còn ${formatNumber(cap - r.load)} HS`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}


          <div className={cn("grid gap-3", detailOpen ? "lg:grid-cols-[minmax(0,1fr)_200px]" : "grid-cols-1")}>
            <div className="min-w-0">
              {/* Cột = thứ, hàng = giờ */}
              <div className="grid text-[11px]" style={{ gridTemplateColumns: `40px repeat(${tlDays.length}, minmax(0,1fr))` }}>
                <span />
                {tlDays.map((d) => {
                  const inf = infoCache(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setFocusDay(d)}
                      className={cn("border-l border-border px-1 pb-1 text-left leading-tight", d === focusDay && "bg-primary/5")}
                    >
                      <b className="text-[12px]">
                        {WEEKDAYS[weekdayIdx(d)]} {dm(d)}
                      </b>
                      {d === today && (
                        <span className="ml-1 inline-block rounded-full border px-1 text-[9px]" style={{ borderColor: WARN, color: WARN }}>
                          Nay
                        </span>
                      )}
                      <span className="block text-muted-foreground">{inf.load ? `${formatNumber(inf.load)} HS, ${inf.tours} tour` : "Trống"}</span>
                    </button>
                  );
                })}
              </div>
              <div className="relative grid border-t border-border" style={{ gridTemplateColumns: `40px repeat(${tlDays.length}, minmax(0,1fr))` }}>
                {a0 < 12 && a1 > 12 && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-dashed"
                    style={{ top: (12 - a0) * HOUR_H, left: 40, right: 0, borderColor: "var(--brand-accent)" }}
                    title="12:00 — ranh giới Sáng/Chiều"
                  />
                )}
                <div className="relative text-[11px] text-muted-foreground" style={{ height: HOUR_H * span }}>
                  {Array.from({ length: span + 1 }, (_, i) => (
                    <span key={i} className={cn("absolute right-1 -translate-y-1/2", a0 + i === 12 && "font-bold text-[var(--brand-accent)]")} style={{ top: i * HOUR_H }}>
                      {a0 + i}h
                    </span>
                  ))}
                </div>
                {tlDays.map((d) => {
                  const inf = infoCache(d);
                  const bars = inf.items
                    .filter((r) => kinds.has(r.kind) && r.start !== null && r.end !== null)
                    .sort((x, y) => (x.start as number) - (y.start as number) || (y.end as number) - (x.end as number));
                  const ends: number[] = [];
                  const lane = new Map<number, number>();
                  bars.forEach((r) => {
                    let l = ends.findIndex((e) => e <= (r.start as number) + 1e-6);
                    if (l < 0) {
                      l = ends.length;
                      ends.push(0);
                    }
                    ends[l] = r.end as number;
                    lane.set(r.id, l);
                  });
                  const lanes = Math.max(1, ends.length);
                  return (
                    <div
                      key={d}
                      className={cn("relative border-l border-border", d === focusDay && "bg-primary/5")}
                      style={{
                        height: HOUR_H * span,
                        backgroundImage: "linear-gradient(to bottom, var(--border) 1px, transparent 1px)",
                        backgroundSize: `100% ${HOUR_H}px`,
                      }}
                    >
                      {bars.map((r) => {
                        const st = Math.max(r.start as number, a0);
                        const en = Math.min(r.end as number, a1);
                        const l = lane.get(r.id) ?? 0;
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setSelId((cur) => (cur === r.id ? null : r.id))}
                            title={`${r.schoolName}\n${hhmm(r.start as number)}–${hhmm(r.end as number)}${r.endAssumed ? " (kết thúc theo rule)" : ""}\n${formatNumber(r.students)} HS${r.sale ? `, sale ${r.sale}` : ""}${r.grade ? `, ${r.grade}` : ""}\n${r.status}`}
                            className={cn(
                              "absolute overflow-hidden rounded px-1 py-0.5 text-left text-[10px] leading-tight",
                              BAR_CLS[r.kind],
                              selId === r.id && "ring-2 ring-foreground",
                            )}
                            style={{
                              top: (st - a0) * HOUR_H + 1,
                              height: Math.max(18, (en - st) * HOUR_H - 2),
                              left: `calc(${(l / lanes) * 100}% + 1px)`,
                              width: `calc(${100 / lanes}% - 2px)`,
                              borderBottomStyle: r.endAssumed ? "dashed" : undefined,
                            }}
                          >
                            <b className="block truncate">{r.schoolName}</b>
                            <span className="block">
                              {hhmm(r.start as number)}–{hhmm(r.end as number)} · {formatNumber(r.students)} HS
                            </span>
                            {r.sale && <span className="block truncate opacity-90">Sale: {r.sale}</span>}
                            <span className="block truncate opacity-90">{r.status}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>

            {detailOpen && (
              <aside
                className="min-w-0 self-start break-words rounded-lg border border-[var(--brand-accent)]/40 p-3 text-sm"
                style={{ background: "color-mix(in oklab, var(--brand-accent) 12%, transparent)" }}
              >
                {!sel ? <p className="text-xs text-muted-foreground">Bấm vào một tour trên lịch để xem đầy đủ thông tin.</p> : <TourDetail r={sel} onSchool={() => onSchool({ key: unitKeyOf(sel), name: sel.schoolName })} />}
              </aside>
            )}
          </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <SlotFinder items={allItems} today={today} onPickDay={(d) => selectWeek(mondayOf(d), d)} />
    </div>
  );
}

const BAR_CLS: Record<TourKind, string> = {
  tour: "border border-primary/60 border-l-[3px] border-l-primary bg-primary/15 text-foreground",
  guest: "border border-dashed border-[var(--brand-support)] bg-[color-mix(in_oklab,var(--brand-support)_25%,transparent)] text-foreground",
  block: "border border-border bg-[repeating-linear-gradient(135deg,var(--secondary)_0_6px,var(--border)_6px_8px)] text-muted-foreground",
};

function F({ k, v, hot }: { k: string; v: ReactNode; hot?: boolean }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{k}</dt>
      <dd className={cn("font-semibold", hot && "inline-block rounded bg-card/80 px-1.5 py-0.5 text-[13px] text-[var(--brand-dark)] shadow-xs")}>{v}</dd>
    </div>
  );
}

function TourDetail({ r, onSchool }: { r: TourItem; onSchool: () => void }) {
  const diff = r.actualStudents !== null ? r.actualStudents - r.students : null;
  return (
    <div>
      <b className="block text-base leading-snug text-[var(--brand-dark)]">{r.schoolName}</b>
      <button type="button" onClick={onSchool} className="mb-2 mt-0.5 text-xs font-medium text-primary underline-offset-2 hover:underline">
        Xem tất cả lịch tour của trường →
      </button>
      <dl className="grid grid-cols-1 gap-y-2 text-xs">
        <F
          k="Ngày, giờ"
          v={`${r.date ? `${WEEKDAYS[weekdayIdx(r.date)]} ${dm(r.date)}/${r.date.slice(0, 4)}` : "Chưa có ngày"}, ${r.start !== null && r.end !== null ? `${hhmm(r.start)}–${hhmm(r.end)}` : (r.timeRaw ?? "—")}${r.endAssumed ? " (kết thúc theo rule)" : ""}`}
        />
        <F k="Doanh thu dự kiến" v={r.revenue ? fTr(r.revenue) : "—"} hot />
        <F k="Sale" v={r.sale ?? "—"} hot />
        <F k="Tiến độ" v={r.status} hot />
        <F k="Giá vé" v={r.price ? fK(r.price) : "—"} />
        <F k="Khối lớp" v={r.grade ?? "—"} />
        <F k="SL HS dự kiến" v={formatNumber(r.students)} />
        <F k="SL TT" v={r.actualStudents !== null ? `${formatNumber(r.actualStudents)}${diff !== null ? ` (${diff > 0 ? "+" : ""}${formatNumber(diff)})` : ""}` : "—"} />
        <F k="Khu vực" v={r.region ?? "—"} />
        <F k="Nghiệm thu" v={r.bienBanId ? `Đã nghiệm thu (${r.bienBanId})` : "Chưa nghiệm thu"} />
      </dl>
      {(r.note || r.note2) && <p className="mt-2 text-xs text-muted-foreground">Ghi chú: {[r.note, r.note2].filter(Boolean).join(" | ")}</p>}
      {r.flags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {r.flags.map((f) => (
            <span key={f} className="inline-flex items-center gap-1 rounded-full border px-1.5 text-[10px]" style={{ borderColor: WARN, color: WARN }}>
              <AlertTriangle className="size-3" /> {f}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

const FULL_COLUMNS: Column<TourItem>[] = [
  { key: "month", header: "Tháng", render: (r) => bucketLabel(r.month, "month") },
  { key: "date", header: "Ngày tham quan", render: (r) => (r.date ? toDMY(r.date) : "Chưa xác định ngày") },
  { key: "kind", header: "Loại dòng", render: (r) => KIND_LABEL[r.kind] },
  { key: "timeRaw", header: "Khung giờ", render: (r) => r.timeRaw ?? "—" },
  { key: "students", header: "SL HS", render: (r) => formatNumber(r.students), align: "right" },
  { key: "actualStudents", header: "SL TT", render: (r) => (r.actualStudents !== null ? formatNumber(r.actualStudents) : "—"), align: "right" },
  { key: "grade", header: "Khối lớp", render: (r) => r.grade ?? "—" },
  { key: "anTrua", header: "Ăn trưa", render: (r) => r.anTrua ?? "—" },
  { key: "xe", header: "Xe", render: (r) => r.xe ?? "—" },
  { key: "note", header: "Note", render: (r) => r.note ?? "—" },
  { key: "soLuongGV", header: "Số lượng GV", render: (r) => (r.soLuongGV !== null ? formatNumber(r.soLuongGV) : "—"), align: "right" },
  { key: "nguoiPhuTrach", header: "Người phụ trách", render: (r) => r.nguoiPhuTrach ?? "—" },
  { key: "thongTinLienHe", header: "Thông tin liên hệ", render: (r) => r.thongTinLienHe ?? "—" },
  { key: "schoolName", header: "Tên trường", render: (r) => r.schoolName, noTruncate: true },
  { key: "region", header: "Khu vực", render: (r) => r.region ?? "—" },
  { key: "sale", header: "Sale", render: (r) => r.sale ?? "—" },
  { key: "yeuCauYTe", header: "Yêu cầu y tế", render: (r) => r.yeuCauYTe ?? "—" },
  { key: "duocSuDungHinhAnh", header: "Được sử dụng hình ảnh", render: (r) => r.duocSuDungHinhAnh ?? "—" },
  { key: "status", header: "Tiến độ", render: (r) => r.status },
  { key: "price", header: "Giá vé (đ)", render: (r) => formatNumber(r.price), align: "right" },
  { key: "revenue", header: "Doanh thu dự kiến (đ)", render: (r) => formatNumber(r.revenue), align: "right" },
  { key: "note2", header: "Note 2", render: (r) => r.note2 ?? "—" },
  { key: "bienBanId", header: "BienBanID", render: (r) => r.bienBanId ?? "—" },
  { key: "tenKhachHang", header: "TenKhachHang", render: (r) => r.tenKhachHang ?? "—" },
  { key: "flags", header: "Lưu ý dữ liệu", render: (r) => r.flags.join("; ") },
];

/** Trang dạng bảng của Lịch tour: toàn bộ cột gốc, có tìm kiếm, lọc cột, sắp xếp, ẩn/hiện cột, xuất file. */
export function TourTableView({ linkIds }: { linkIds?: Set<string> | null }) {
  const today = useMemo(() => todayVN(), []);
  const rows = useMemo(() => {
    const all = enrichTours(tourRows, today);
    const l = linkIds ? all.filter((r) => linkIds.has(customerOf(r).id)) : all;
    return l.slice().sort((a, b) => (a.date ?? `${a.month}-99`).localeCompare(b.date ?? `${b.month}-99`) || (a.start ?? 0) - (b.start ?? 0));
  }, [today, linkIds]);
  return <DataTableView columns={FULL_COLUMNS} rows={rows} fileName="b2b-lich-tour-chi-tiet" />;
}
