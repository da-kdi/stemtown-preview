import { useAccess, useCan } from "@/features/stemtown/lib/access";
import { clearAcct, loadAcct, saveAcct } from "@/features/stemtown/lib/acct-store";
import { exportFullWorkbook } from "@/features/stemtown/lib/cost-accounting-workbook";
import * as XLSX from "xlsx";
import { ArrowUpToLine, Database, Download, FileSpreadsheet, Gauge, Percent, RotateCcw, Trash2, Upload, Wallet } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { CHART_COLORS, TooltipBox, TooltipRow, axisProps, shortLabel } from "@/features/stemtown/components/chart-kit";
import { Button } from "@/components/ui/button";
import { FilterBar } from "@/features/stemtown/components/filters";
import { KpiCard } from "@/features/stemtown/components/kpi";
import { Panel } from "@/features/stemtown/components/panel";
import { DashboardShell } from "@/features/stemtown/components/shell";
import { b2bRows, b2cRows, defaultFilters, isValidB2B, type Filters } from "@/features/stemtown/lib/dashboard-data";
import {
  clearSaved,
  downloadCostTemplate,
  exportCostExcel,
  loadSaved,
  FY_MONTHS,
  monthSpan,
  parseCostFile,
  saveData,
  SAMPLE,
  type CostData,
  type CostRow,
  type RevRow,
  draftClass,
} from "@/features/stemtown/lib/cost-data";
import { ACCT_DEFAULTS, parseAccountingFile, type AcctOptions, type AcctResult } from "@/features/stemtown/lib/cost-accounting-import";
import { AccountingTables } from "@/features/stemtown/views/cost-accounting-tables";
import { CostFormTable } from "@/features/stemtown/views/cost-form-table";
import { cn } from "@/lib/utils";

/* ================================================================== */
/* Tab "Cấu trúc chi phí" — FY26-27 (T07.26 – T06.27)                  */
/* Phân cấp & tên khoản mục giữ ĐÚNG form gốc:                         */
/*   cấp 1 = nhóm chữ xanh · cấp 2 = mục trực thuộc · cấp 3 = dòng     */
/*   chi tiết trong vùng SUBTOTAL của cấp 2. Không tự đặt phân loại.   */
/* Dữ liệu hiện là DỮ LIỆU MẪU (form gốc chưa có số) — data/chi-phi-mau.json */
/* ================================================================== */

const COLOR: Record<string, string> = {
  "VẬN HÀNH GIẢNG DẠY": "#2C8FF9",
  "BÁN HÀNG": "#E36511",
  "R&D": "#5C7FB3",
  "IT&CDS": "#B8D9F7",
  "HÀNH CHÍNH VĂN PHÒNG": "#88CBF1",
  "CHI PHÍ LƯƠNG VÀ PHÚC LỢI": "#1C4C97",
  "CHI PHÍ KHẤU HAO PHÂN BỔ": "#F2A774",
  "CHI PHÍ TÀI CHÍNH": "#8C9199",
  // Cấu trúc theo sheet Code của Tài chính (import file kế toán)
  "HOẠT ĐỘNG BÁN HÀNG": "#E36511",
  "NGHIÊN CỨU PHÁT TRIỂN": "#5C7FB3",
  "CÔNG NGHỆ": "#B8D9F7",
  "LƯƠNG PHÚC LỢI & NHÂN SỰ": "#1C4C97",
  "KHẤU HAO VÀ PHÂN BỔ": "#F2A774",
  "CHI PHÍ KHÁC": "#6B7280",
};
const col = (n: string) => COLOR[n] ?? "#2C8FF9";
const GOOD = "#1E8E5A";

/** Nhãn số gọn cho data label: 1,25 tỷ / 890 tr / 45k */
const lblV = (v: number) => {
  const a = Math.abs(v);
  return a >= 1e9 ? `${nf(2).format(v / 1e9)}\u00A0tỷ` : a >= 1e6 ? `${Math.round(v / 1e6)}\u00A0tr` : a >= 1e3 ? `${Math.round(v / 1e3)}k` : "";
};
const lblD = (v: number) => (v > 0 ? "+" : "−") + lblV(Math.abs(v));
const nf = (d: number) => new Intl.NumberFormat("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d });
const ty = (v: number | null | undefined) =>
  v == null || !isFinite(v) ? "—" : Math.abs(v) >= 1e9 ? `${nf(2).format(v / 1e9)} tỷ` : `${nf(0).format(v / 1e6)} tr`;
const sty = (v: number | null | undefined) =>
  v == null || !isFinite(v) ? "—" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${ty(Math.abs(v))}`;
const pct = (r: number | null | undefined) => (r == null || !isFinite(r) ? "—" : `${nf(1).format(r * 100)}%`);

type Agg = {
  ma: string;
  cap: 1 | 2 | 3;
  ten: string;
  cha: string;
  nhom: string;
  muc: string;
  la: boolean;
  kh_ck: number;
  tt: number;
  chenh_lech: number;
  pct_th: number | null;
  ty_trong: number | null;
  kh_nam: number;
  pct_ns_nam: number | null;
  ghi_chu: string;
  phan_loai: string;
  cpl: number | null;
};

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

function groupBy<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const a = m.get(k);
    if (a) a.push(r);
    else m.set(k, [r]);
  }
  return m;
}

const H3 = "pt-2 text-xs font-bold uppercase tracking-wider text-[var(--brand-dark)]";
const TH = "whitespace-nowrap px-2.5 py-2 font-semibold";
type TipProps = {
  active?: boolean;
  payload?: readonly { dataKey?: unknown; name?: unknown; value?: unknown; color?: string }[];
  label?: unknown;
};
/** Tooltip chung: mỗi đường/cột một dòng, định dạng theo dataKey. */
const mkTip =
  (fmt: Record<string, (v: number) => string> = {}, def: (v: number) => string = ty) =>
  ({ active, payload, label }: TipProps) =>
    active && payload?.length ? (
      <TooltipBox label={String(label)}>
        {payload
          .filter((p) => p.value != null)
          .map((p) => {
            const k = String(p.dataKey);
            return (
              <p key={k} style={{ color: p.color }}>
                {String(p.name)}: {(fmt[k] ?? def)(Number(p.value))}
              </p>
            );
          })}
      </TooltipBox>
    ) : null;
type BridgeDatum = { ten?: string; nhom?: string; muc?: string; cap?: number; payload?: BridgeDatum };

/** Nút chuyển nhanh (segmented toggle) */
/** Gauge bán nguyệt: phần tô = % ngân sách năm đã dùng; vạch cam = % thời gian đã qua. Vượt vạch là chi nhanh hơn thời gian. */
function BudgetGauge({ used, elapsed, budget }: { used: number | null | undefined; elapsed: number | null | undefined; budget: number }) {
  const u = Math.max(0, Math.min(1, used ?? 0));
  const e = elapsed == null ? null : Math.max(0, Math.min(1, elapsed));
  const R = 52;
  const pt = (f: number, r: number) => [60 + r * Math.cos(Math.PI * (1 - f)), 62 - r * Math.sin(Math.PI * (1 - f))] as const;
  const arc = (f: number) => {
    const [x, y] = pt(f, R);
    return `M${60 - R} 62 A${R} ${R} 0 0 1 ${x} ${y}`;
  };
  const over = e != null && u > e;
  return (
    <div className="mt-auto pt-2"><div className="flex h-[84px] items-center gap-3 border-t border-dashed border-border pt-2">
      <svg viewBox="0 0 120 70" className="h-16 w-28 shrink-0" role="img" aria-label="Gauge tiến độ dùng ngân sách">
        <path d={arc(1)} fill="none" stroke="var(--secondary)" strokeWidth="10" strokeLinecap="round" />
        {u > 0 && <path d={arc(u)} fill="none" stroke={over ? "#E36511" : "#2C8FF9"} strokeWidth="10" strokeLinecap="round" />}
        {e != null && (
          <line x1={pt(e, R - 9)[0]} y1={pt(e, R - 9)[1]} x2={pt(e, R + 9)[0]} y2={pt(e, R + 9)[1]} stroke="#1C4C97" strokeWidth="2.5" />
        )}
        <text x="60" y="58" textAnchor="middle" fontSize="14" fontWeight="700" fill="currentColor">{pct(used ?? null)}</text>
      </svg>
      <div className="text-[11px] leading-snug text-muted-foreground">
        <p><i className="mr-1 inline-block h-2 w-3 rounded-sm" style={{ background: over ? "#E36511" : "#2C8FF9" }} />Đã dùng</p>
        <p><i className="mr-1 inline-block h-2.5 w-0.5 bg-[#1C4C97] align-middle" />Mốc {elapsed != null ? `${Math.round(elapsed * 12)}/12 tháng` : "—"}</p>
        {e != null && (
          <p className={over ? "font-semibold text-[#E36511]" : undefined}>
            {over ? "Nhanh hơn tiến độ" : "Trong tiến độ"}{" "}
            {nf(1).format(Math.abs((used ?? 0) - e) * 100)} điểm % ≈ {ty(Math.abs((used ?? 0) - e) * budget)}
          </p>
        )}
      </div>
    </div></div>
  );
}

/** Gauge bán nguyệt tổng quát: phần tô = value/max; vạch = mốc so sánh (vd 100% KH). Vượt mốc là tô cam. */
function RatioGauge({ value, max, mark, text, lines }: { value: number | null | undefined; max: number; mark: number | null | undefined; text: string; lines: { label: string; strong?: boolean }[] }) {
  const f = value == null ? 0 : Math.max(0, Math.min(1, value / max));
  const m = mark == null ? null : Math.max(0, Math.min(1, mark / max));
  const R = 52;
  const pt = (g: number, r: number) => [60 + r * Math.cos(Math.PI * (1 - g)), 62 - r * Math.sin(Math.PI * (1 - g))] as const;
  const arc = (g: number) => {
    const [x, y] = pt(g, R);
    return `M${60 - R} 62 A${R} ${R} 0 0 1 ${x} ${y}`;
  };
  const over = value != null && mark != null && value > mark;
  return (
    <div className="mt-auto pt-2"><div className="flex h-[84px] items-center gap-3 border-t border-dashed border-border pt-2">
      <svg viewBox="0 0 120 70" className="h-16 w-28 shrink-0" role="img" aria-label={text}>
        <path d={arc(1)} fill="none" stroke="var(--secondary)" strokeWidth="10" strokeLinecap="round" />
        {f > 0 && <path d={arc(f)} fill="none" stroke={over ? "#E36511" : "#2C8FF9"} strokeWidth="10" strokeLinecap="round" />}
        {m != null && <line x1={pt(m, R - 9)[0]} y1={pt(m, R - 9)[1]} x2={pt(m, R + 9)[0]} y2={pt(m, R + 9)[1]} stroke="#1C4C97" strokeWidth="2.5" />}
        <text x="60" y="58" textAnchor="middle" fontSize="14" fontWeight="700" fill="currentColor">{text}</text>
      </svg>
      <div className="text-[11px] leading-snug text-muted-foreground">
        {lines.map((l) => (
          <p key={l.label} className={l.strong && over ? "font-semibold text-[#E36511]" : undefined}>{l.label}</p>
        ))}
      </div>
    </div></div>
  );
}

/** Một card gộp: Chi phí thực tế so với Doanh thu thực hiện (số tiền + % tương ứng + thanh so sánh). */
function CostVsRevenueCard({ tt, kh, chenh, dt, pct: ratio, pctKh, ky }: { tt: number; kh: number; chenh: number; dt: number; pct: number | null; pctKh: number | null; ky: string }) {
  const mx = Math.max(tt, dt, 1);
  const over = ratio != null && pctKh != null && ratio > pctKh;
  const col = over ? "#E36511" : "#2C8FF9";
  const markPos = pctKh != null && dt > 0 ? Math.min(100, ((pctKh * dt) / mx) * 100) : null;
  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-xs md:col-span-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-muted-foreground">Chi phí thực hiện so với doanh thu thực hiện</p>
          <p className="text-[11px] text-muted-foreground">Kỳ: {ky}</p>
        </div>
        <span className="rounded-md bg-secondary p-1.5 text-secondary-foreground"><Wallet className="size-4" /></span>
      </div>
      <div className="mt-3 grid grid-cols-2 divide-x divide-border">
        <div className="pr-4">
          <p className="text-xs text-muted-foreground">Chi phí thực hiện</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight text-primary">{ty(tt)}</p>
          <div className="mt-2 grid gap-1 text-[11px]">
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">Kế hoạch cùng kỳ</span><span className="font-semibold text-primary">{ty(kh)}</span></div>
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">Chênh lệch</span><span className="font-semibold" style={{ color: chenh > 0 ? "var(--brand-accent)" : chenh < 0 ? GOOD : undefined }}>{sty(chenh)}</span></div>
          </div>
        </div>
        <div className="pl-4">
          <p className="text-xs text-muted-foreground">% tương ứng (CPTH / DTTH)</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight" style={{ color: col }}>{pct(ratio)}</p>
          <div className="mt-2 grid gap-1 text-[11px]">
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">Kế hoạch</span><span className="font-semibold text-primary">{pct(pctKh)}</span></div>
            <div className="flex justify-between gap-2"><span className="text-muted-foreground">Doanh thu thực hiện</span><span className="font-semibold text-primary">{ty(dt)}</span></div>
          </div>
        </div>
      </div>
      <div className="mt-auto grid gap-1.5 border-t border-dashed border-border pt-3 text-[11px]">
        <div className="grid grid-cols-[88px_1fr_auto] items-center gap-2">
          <span className="text-muted-foreground">Doanh thu</span>
          <span className="group/bar relative h-3 rounded-sm bg-secondary">
            <span role="tooltip" className="pointer-events-none invisible absolute bottom-full left-0 z-50 mb-1.5 w-max group-hover/bar:visible">
              <TooltipBox label={ky}>
                <p style={{ color: "#2C8FF9" }}>Doanh thu thực hiện: {ty(dt)}</p>
              </TooltipBox>
            </span><i className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${(dt / mx) * 100}%`, background: "#88CBF1" }} /></span>
          <span className="w-16 text-right font-semibold tabular-nums">{ty(dt)}</span>
        </div>
        <div className="grid grid-cols-[88px_1fr_auto] items-center gap-2">
          <span className="text-muted-foreground">Chi phí</span>
          <span className="group/bar relative h-3 rounded-sm bg-secondary">
            <span role="tooltip" className="pointer-events-none invisible absolute bottom-full left-0 z-50 mb-1.5 w-max group-hover/bar:visible">
              <TooltipBox label={ky}>
                <p style={{ color: col }}>Chi phí thực hiện: {ty(tt)}</p>
                <p style={{ color: col }}>CPTH / DTTH: {pct(ratio)}</p>
                <p style={{ color: "#1C4C97" }}>Kế hoạch: {pct(pctKh)}</p>
                <p style={{ color: "#1C4C97" }}>% thực hiện KH: {pct(kh ? tt / kh : null)}</p>
              </TooltipBox>
            </span>
            <i className="absolute inset-y-0 left-0 rounded-sm" style={{ width: `${(tt / mx) * 100}%`, background: col }} />
            {markPos != null && <i className="absolute -inset-y-0.5 w-0.5 bg-[#1C4C97]" style={{ left: `${markPos}%` }} />}
          </span>
          <span className="w-16 text-right font-semibold tabular-nums">{ty(tt)}</span>
        </div>
      </div>
    </div>
  );
}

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

const CLS_LIST = ["Biến phí", "Định phí", "Chưa phân loại"] as const;
const CLS_COLOR: Record<string, string> = {
  "Biến phí": "#E36511",
  "Định phí": "#1C4C97",
  "Chưa phân loại": "#8C9199",
};
// Dữ liệu cũ đã lưu có thể còn nhãn "Bán biến đổi" (đã bỏ): tính lại theo bản nháp mới.
const clsOf = (r: CostRow) => {
  const v = r.phan_loai as string | null | undefined;
  if (v === "Biến phí" || v === "Định phí") return v;
  if (v === "Bán biến đổi") return draftClass(r.cap1, r.cap2, r.cap3);
  return "Chưa phân loại";
};
const vnd = (v: number | null | undefined) =>
  v == null || !isFinite(v) ? "—" : Math.abs(v) >= 1e6 ? `${nf(2).format(v / 1e6)} tr` : `${nf(0).format(v / 1e3)} nghìn`;
const warn = (r: number | null) => (r == null ? undefined : r > 0.1 ? "#E36511" : r > 0.05 ? "#C98A00" : r < -0.05 ? GOOD : undefined);

export function CostStructurePage() {
  const canDl = useCan("download");
  const canImp = useCan("import");
  const [saved] = useState(loadSaved);
  const [data, setData] = useState<CostData>(saved ?? SAMPLE);
  const [imported, setImported] = useState(Boolean(saved));
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string; more?: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [acct, setAcct] = useState<{ file: File; opt: AcctOptions; res: AcctResult | null } | null>(null);
  const { eff } = useAccess();
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [askDel, setAskDel] = useState(false);
  const COST = data.chiPhi;
  const REV = data.doanhThu;
  const [nhom, setNhom] = useState("");
  const [muc, setMuc] = useState("");
  const [thang, setThang] = useState("");
  const [splitBy, setSplitBy] = useState<"total" | "group" | "class">("class");
  const [unitMode, setUnitMode] = useState<"value" | "dt" | "vol">("value");
  const [bridgeMode, setBridgeMode] = useState<"struct" | "behav">("struct");
  const [clsUnit, setClsUnit] = useState<"value" | "pct">("value");
  const [clsPick, setClsPick] = useState<"Biến phí" | "Định phí" | null>(null);
  const [tableA, setTableA] = useState<"proj" | "month">("proj");
  const [topPick, setTopPick] = useState<"vuot" | "duoi">("vuot");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [closed, setClosed] = useState<Set<string>>(new Set());

  const toggleNhom = (v: string) => {
    if (nhom === v) {
      setNhom("");
      setMuc("");
    } else {
      setNhom(v);
      setMuc("");
    }
  };
  const toggleMuc = (n: string, m: string) => {
    if (muc === m) setMuc("");
    else {
      setNhom(n);
      setMuc(m);
    }
  };
  const toggleThang = (t: string) => setThang((cur) => (cur === t ? "" : t));

  const d = useMemo(() => {
    const lastM = Math.max(0, ...COST.filter((r) => r.thuc_te != null).map((r) => r.thu_tu));
    const inRange = (m: number) => {
      const sp = monthSpan(m);
      return sp.from <= filters.to && sp.to >= filters.from;
    };
    const rangeMonths = Array.from({ length: 12 }, (_, i) => i + 1).filter(inRange);
    const mSel = thang ? (COST.find((r) => r.thang === thang)?.thu_tu ?? 0) : 0;
    const inK = (m: number) => (mSel ? m === mSel : m <= lastM && inRange(m));
    const lbl = (m: number) => FY_MONTHS[m - 1]?.thang ?? "";
    const actMonths = rangeMonths.filter((m) => m <= lastM);
    const scope = COST.filter((r) => (!nhom || r.cap1 === nhom) && (!muc || r.cap2 === muc));
    const tt = (rows: CostRow[]) => sum(rows.map((r) => r.thuc_te ?? 0));

    // --- KPI
    const ck = scope.filter((r) => inK(r.thu_tu));
    const tong_tt = tt(ck);
    const tong_kh_ck = sum(ck.map((r) => r.ke_hoach ?? 0));
    const kh_nam = sum(scope.map((r) => r.ke_hoach ?? 0));
    const dtk = REV.filter((r) => inK(r.thu_tu));
    const dt_tt = sum(dtk.map((r) => r.dt_thuc_te ?? 0));
    const dt_kh = sum(dtk.map((r) => r.dt_ke_hoach ?? 0));
    const endM = mSel || Math.max(0, ...actMonths);
    const startM = mSel || Math.min(...actMonths, 13);
    const mth = (m: number) => tt(scope.filter((r) => r.thu_tu === m));
    const cuoi = mth(endM);
    const truoc = endM > 1 && endM - 1 <= lastM ? mth(endM - 1) : null;
    const kpi = {
      ky: !actMonths.length && !mSel ? "không có tháng chốt số trong khoảng lọc" : mSel || startM === endM ? lbl(endM) : `${lbl(startM)} – ${lbl(endM)}`,
      tong_tt,
      tong_kh_ck,
      chenh_lech: tong_tt - tong_kh_ck,
      pct_th: tong_kh_ck ? tong_tt / tong_kh_ck : null,
      kh_nam,
      pct_ns_nam: kh_nam ? tong_tt / kh_nam : null,
      pct_thoi_gian: endM / 12,
      dt_tt,
      ty_le: dt_tt ? tong_tt / dt_tt : null,
      ty_le_kh: dt_kh ? tong_kh_ck / dt_kh : null,
      cuoi,
      mom: truoc ? cuoi / truoc - 1 : null,
    };

    // --- Chi tiết theo phân cấp form (cấp 1 → 2 → 3, đúng thứ tự form)
    const tong = tt(COST.filter((r) => inK(r.thu_tu)));
    const volTt = sum(REV.filter((r) => inK(r.thu_tu)).map((r) => r.vol_thuc_te ?? 0));
    // Kỳ trước = cùng số tháng, liền ngay trước kỳ đang xem (1 tháng thì là tháng trước)
    const nK = mSel ? 1 : actMonths.length;
    const prevMonths = new Set<number>();
    if (nK && startM <= 12) for (let m = startM - nK; m < startM; m++) if (m >= 1) prevMonths.add(m);
    const pm = [...prevMonths];
    const prevLabel = pm.length ? `${nK > 1 ? "Kỳ trước" : "Tháng trước"} (${pm.length > 1 ? `${lbl(pm[0]!)} – ${lbl(pm[pm.length - 1]!)}` : lbl(pm[0]!)})` : "";
    const agg = (rows: CostRow[]) => {
      const c = rows.filter((r) => inK(r.thu_tu));
      const tp = prevMonths.size ? sum(rows.filter((r) => prevMonths.has(r.thu_tu) && r.thu_tu <= lastM).map((r) => r.thuc_te ?? 0)) : null;
      const t = tt(c);
      const k = sum(c.map((r) => r.ke_hoach ?? 0));
      const kn = sum(rows.map((r) => r.ke_hoach ?? 0));
      return {
        kh_ck: k,
        tt: t,
        tt_truoc: tp,
        chenh_lech: t - k,
        pct_th: k ? t / k : null,
        ty_trong: tong ? t / tong : null,
        kh_nam: kn,
        pct_ns_nam: kn ? t / kn : null,
        ghi_chu: rows.find((r) => r.ghi_chu)?.ghi_chu ?? "",
        phan_loai: rows[0]?.phan_loai ?? "",
        cpl: volTt ? t / volTt : null,
      };
    };
    const chiTiet: Agg[] = [];
    let i1 = 0;
    for (const [c1, r1] of groupBy(COST, (r) => r.cap1)) {
      i1++;
      chiTiet.push({ ma: `${i1}`, cap: 1, ten: c1, cha: "", nhom: c1, muc: "", la: false, ...agg(r1), ghi_chu: "", phan_loai: "" });
      let i2 = 0;
      for (const [c2, r2] of groupBy(r1, (r) => r.cap2)) {
        i2++;
        const kids = groupBy(
          r2.filter((r) => r.cap3),
          (r) => r.cap3 as string,
        );
        chiTiet.push({
          ma: `${i1}.${i2}`,
          cap: 2,
          ten: c2,
          cha: c1,
          nhom: c1,
          muc: c2,
          la: kids.size === 0,
          ...agg(r2),
          ...(kids.size ? { ghi_chu: "", phan_loai: "" } : {}),
        });
        let i3 = 0;
        for (const [c3, r3] of kids) {
          i3++;
          chiTiet.push({ ma: `${i1}.${i2}.${i3}`, cap: 3, ten: c3, cha: c2, nhom: c1, muc: c2, la: true, ...agg(r3) });
        }
      }
    }
    const theoNhom = chiTiet.filter((r) => r.cap === 1).slice().sort((a, b) => b.tt - a.tt);
    const nhomList = chiTiet.filter((r) => r.cap === 1).map((r) => r.ten);

    // --- Theo tháng
    const revBy = new Map(REV.map((r) => [r.thu_tu, r]));
    const theoThang = rangeMonths.map((m) => {
      const r = revBy.get(m) ?? { thu_tu: m, thang: lbl(m), dt_ke_hoach: null, dt_thuc_te: null };
      const rows = scope.filter((x) => x.thu_tu === r.thu_tu);
      const kh = sum(rows.map((x) => x.ke_hoach ?? 0));
      const t = r.thu_tu <= lastM ? tt(rows) : null;
      return {
        thang: r.thang,
        kh,
        tt: t,
        ty_le: t != null && r.dt_thuc_te ? t / r.dt_thuc_te : null,
        ty_le_kh: r.dt_ke_hoach ? kh / r.dt_ke_hoach : null,
      };
    });
    const thangNhom = rangeMonths.map((m) => {
      const r = revBy.get(m) ?? { thu_tu: m, thang: lbl(m) };
      const rows = scope.filter((x) => x.thu_tu === r.thu_tu && x.thuc_te != null);
      const o: Record<string, number | string | null> = { thang: r.thang };
      for (const n of nhomList) o[n] = r.thu_tu <= lastM ? sum(rows.filter((x) => x.cap1 === n).map((x) => x.thuc_te ?? 0)) : null;
      o.kh = sum(scope.filter((x) => x.thu_tu === r.thu_tu).map((x) => x.ke_hoach ?? 0));
      return o;
    });

    const leaves = chiTiet.filter((r) => r.la && (r.tt > 0 || r.kh_ck > 0));
    const topVuot = leaves.slice().sort((a, b) => b.chenh_lech - a.chenh_lech).slice(0, 5);
    const topDuoi = leaves.slice().sort((a, b) => a.chenh_lech - b.chenh_lech).slice(0, 5);

    // --- Chuỗi tháng đầy đủ: KH, TT, lũy kế, theo phân loại, volume
    let cumKh = 0;
    let cumTt = 0;
    const series = rangeMonths.map((m) => {
      const rv = revBy.get(m);
      const rows = scope.filter((x) => x.thu_tu === m);
      const act = m <= lastM;
      const kh = sum(rows.map((x) => x.ke_hoach ?? 0));
      const t = act ? tt(rows) : null;
      cumKh += kh;
      if (t != null) cumTt += t;
      const ratio = rv?.dt_thuc_te && rv?.dt_ke_hoach ? rv.dt_thuc_te / rv.dt_ke_hoach : 1;
      const o: Record<string, number | string | null> = {
        m,
        thang: lbl(m),
        kh,
        tt: t,
        cumKh,
        cumTt: t != null ? cumTt : null,
        dt_kh: rv?.dt_ke_hoach ?? null,
        dt_tt: rv?.dt_thuc_te ?? null,
        vol_kh: rv?.vol_ke_hoach ?? null,
        vol_tt: rv?.vol_thuc_te ?? null,
        ratio,
        ty_le: t != null && rv?.dt_thuc_te ? t / rv.dt_thuc_te : null,
      };
      for (const n of nhomList) o[`g_${n}`] = act ? tt(rows.filter((x) => x.cap1 === n)) : null;
      for (const c of CLS_LIST) {
        const rc = rows.filter((x) => clsOf(x) === c);
        const k = sum(rc.map((x) => x.ke_hoach ?? 0));
        o[`kh_${c}`] = k;
        o[`tt_${c}`] = act ? tt(rc) : null;
      }
      return o;
    });
    const num = (v: unknown) => (typeof v === "number" ? v : 0);
    const per = series.filter((o) => inK(num(o.m)) && num(o.m) <= lastM);
    const cls = CLS_LIST.map((c) => {
      const kh = sum(per.map((o) => num(o[`kh_${c}`])));
      const t = sum(per.map((o) => num(o[`tt_${c}`])));
      const dtT = sum(per.map((o) => num(o.dt_tt)));
      const dtK = sum(per.map((o) => num(o.dt_kh)));
      const khNam = sum(scope.filter((x) => clsOf(x) === c).map((x) => x.ke_hoach ?? 0));
      return {
        c,
        kh,
        tt: t,
        pctDtTt: dtT ? t / dtT : null,
        pctDtKh: dtK ? kh / dtK : null,
        vsKh: kh ? t / kh - 1 : null,
        khNam,
        pctNs: khNam ? t / khNam : null,
        n: new Set(scope.filter((x) => clsOf(x) === c).map((x) => `${x.cap1}|${x.cap2}|${x.cap3 ?? ""}`)).size,
      };
    }).filter((x) => x.n > 0 || x.tt || x.kh);
    const effects = cls.map((x) => ({ name: `${x.c} · so KH`, v: x.tt - x.kh }));

    // --- Dự phóng cả năm theo run-rate (T07 → tháng chốt gần nhất)
    const fy = (rows: CostRow[]) => ({
      tt: sum(rows.filter((x) => x.thu_tu <= lastM).map((x) => x.thuc_te ?? 0)),
      kh: sum(rows.map((x) => x.ke_hoach ?? 0)),
    });
    const projOf = (name: string, rows: CostRow[]) => {
      const f = fy(rows);
      const du = lastM ? (f.tt / lastM) * 12 : 0;
      return { name, tt: f.tt, kh: f.kh, pctNs: f.kh ? f.tt / f.kh : null, du, vs: f.kh ? du / f.kh - 1 : null };
    };
    const proj = [...groupBy(scope, (r) => r.cap1)].map(([n, rows]) => projOf(n, rows));
    const projAll = projOf("Tổng", scope);

    // --- Volume: chi phí trên mỗi lượt khách
    const vTt = sum(per.map((o) => num(o.vol_tt)));
    const vKh = sum(per.map((o) => num(o.vol_kh)));
    const unit = chiTiet
      .filter((r) => r.cap === 1)
      .map((r) => ({ ten: r.ten, tt: vTt ? r.tt / vTt : null, kh: vKh ? r.kh_ck / vKh : null }));
    const unitAll = { tt: vTt ? tong_tt / vTt : null, kh: vKh ? tong_kh_ck / vKh : null, vTt, vKh };

    // --- Cầu nối KH → TT theo cấp đang drill
    const lvl = muc && chiTiet.some((r) => r.cap === 3 && r.muc === muc && r.nhom === nhom) ? 3 : nhom ? 2 : 1;
    const items = chiTiet.filter((r) => r.cap === lvl && (lvl === 1 || r.nhom === nhom) && (lvl !== 3 || r.muc === muc));
    const sorted = items.filter((r) => r.tt || r.kh_ck).sort((a, b) => Math.abs(b.chenh_lech) - Math.abs(a.chenh_lech));
    const top = sorted.slice(0, 8);
    const rest = sorted.slice(8);
    const steps: { ten: string; v: number; nhom: string; muc: string; cap: number }[] = top.map((r) => ({ ten: r.ten, v: r.chenh_lech, nhom: r.nhom, muc: r.muc, cap: r.cap as number }));
    if (rest.length) steps.push({ ten: `Khác (${rest.length})`, v: sum(rest.map((r) => r.chenh_lech)), nhom: "", muc: "", cap: 0 });
    const baseKh = sum(items.map((r) => r.kh_ck));
    let run = baseKh;
    const bridge: { ten: string; base: number; up: number; down: number; total: number; v: number; nhom: string; muc: string; cap: number }[] = [
      { ten: "KH cùng kỳ", base: 0, up: 0, down: 0, total: baseKh, v: baseKh, nhom: "", muc: "", cap: -1 },
    ];
    for (const st of steps) {
      const a = run;
      run += st.v;
      bridge.push({ ten: st.ten, base: Math.min(a, run), up: st.v > 0 ? st.v : 0, down: st.v < 0 ? -st.v : 0, total: 0, v: st.v, nhom: st.nhom, muc: st.muc, cap: st.cap });
    }
    bridge.push({ ten: "Thực hiện", base: 0, up: 0, down: 0, total: run, v: run, nhom: "", muc: "", cap: -1 });

    const khCls = sum(cls.map((x) => x.kh));
    let runB = khCls;
    const bridgeB: typeof bridge = [{ ten: "KH cùng kỳ", base: 0, up: 0, down: 0, total: khCls, v: khCls, nhom: "", muc: "", cap: -1 }];
    for (const e of effects) {
      const a = runB;
      runB += e.v;
      bridgeB.push({ ten: e.name, base: Math.min(a, runB), up: e.v > 0 ? e.v : 0, down: e.v < 0 ? -e.v : 0, total: 0, v: e.v, nhom: "", muc: "", cap: -2 });
    }
    bridgeB.push({ ten: "Thực hiện", base: 0, up: 0, down: 0, total: runB, v: runB, nhom: "", muc: "", cap: -1 });
    const itemTot = sum(items.map((r) => r.tt));
    const itemsList = items
      .filter((r) => r.tt || r.kh_ck)
      .sort((a, b) => b.tt - a.tt)
      .map((r) => ({ ten: r.ten, tt: r.tt, tt_truoc: (r as { tt_truoc?: number | null }).tt_truoc ?? null, kh_ck: r.kh_ck, share: itemTot ? r.tt / itemTot : null, cap: r.cap as number, nhom: r.nhom, muc: r.muc, ghi_chu: r.ghi_chu }));

    return { prevLabel, kpi, chiTiet, theoNhom, nhomList, theoThang, thangNhom, topVuot, topDuoi, series, cls, effects, proj, projAll, unit, unitAll, bridge, bridgeB, itemsList, lvl, lastM };
  }, [COST, REV, nhom, muc, thang, filters.from, filters.to]);

  const { kpi } = d;
  const kpiBien = d.cls.find((x) => x.c === "Biến phí");
  const kpiDinh = d.cls.find((x) => x.c === "Định phí");
  const scopeLabel = muc || nhom;
  const over = kpi.chenh_lech > 0;

  // --- bảng chi tiết: mở/thu gọn
  const isOpen = (ma: string) => (open.has(ma) ? true : closed.has(ma) ? false : ma.split(".").length === 1);
  const tableRows = d.chiTiet
    .filter((r) => (!nhom || r.nhom === nhom) && (!muc || r.cap === 1 || r.muc === muc))
    .filter((r) => {
      if (r.cap === 1) return true;
      const parts = r.ma.split(".");
      if (!isOpen(parts[0] as string)) return false;
      return r.cap === 2 || isOpen(`${parts[0]}.${parts[1]}`);
    });
  const openAll = () => {
    setOpen(new Set(d.chiTiet.filter((r) => !r.la && r.cap < 3).map((r) => r.ma)));
    setClosed(new Set());
  };
  const collapse = () => {
    setOpen(new Set());
    setClosed(new Set(d.chiTiet.filter((r) => r.cap === 1).map((r) => r.ma)));
  };
  const totalRow = {
    kh_ck: kpi.tong_kh_ck,
    tt: kpi.tong_tt,
    chenh_lech: kpi.chenh_lech,
    pct_th: kpi.pct_th,
    kh_nam: kpi.kh_nam,
    pct_ns_nam: kpi.pct_ns_nam,
  };

  const lechColor = (v: number) => (v > 0 ? "var(--brand-accent)" : v < 0 ? GOOD : undefined);

  const drill = (e: BridgeDatum) => {
    const x = e?.payload ?? e;
    if (x?.cap === 1 && x.ten) toggleNhom(x.ten);
    else if (x?.cap === 2 && x.nhom) toggleMuc(x.nhom, x.muc ?? "");
  };
  const bridgeLo = (() => {
    const lows = d.bridge.map((b) => (b.cap === -1 ? b.total : b.base)).filter((v) => v > 0);
    const lo = lows.length ? Math.min(...lows) : 0;
    return Math.max(0, Math.floor((lo * 0.9) / 1e6) * 1e6);
  })();
  const classList = useMemo(() => {
    const o: Record<string, string[]> = { "Biến phí": [], "Định phí": [] };
    const seen = new Set<string>();
    for (const r of COST) {
      const k = `${r.cap1}|${r.cap2}|${r.cap3 ?? ""}`;
      if (seen.has(k)) continue;
      seen.add(k);
      o[clsOf(r)]?.push(r.cap3 ?? r.cap2);
    }
    return o;
  }, [COST]);
  const bridgeData = bridgeMode === "struct" ? d.bridge : d.bridgeB;
  const topRows = topPick === "vuot" ? d.topVuot : d.topDuoi;
  const chartA = (() => {
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const dtMode = unitMode === "dt";
    const denKh = (o: Record<string, unknown>) => (unitMode === "value" ? 1 : num(dtMode ? o.dt_kh : o.vol_kh));
    const denTt = (o: Record<string, unknown>) => (unitMode === "value" ? 1 : num(dtMode ? o.dt_tt : o.vol_tt));
    const keys =
      splitBy === "total"
        ? [{ k: "tt", name: "Thực hiện", color: "#2C8FF9" }]
        : splitBy === "group"
          ? d.nhomList.map((n) => ({ k: `g_${n}`, name: n, color: col(n) }))
          : (["Biến phí", "Định phí"] as const).map((c) => ({ k: `tt_${c}`, name: c, color: CLS_COLOR[c] as string }));
    let cK = 0, cT = 0, dK = 0, dT = 0;
    const rows = d.series.map((o) => {
      const dk = denKh(o), dtt = denTt(o);
      if (dk) dK += dk;
      const act = o.tt != null;
      if (act) { cT += num(o.tt) ?? 0; if (dtt) dT += dtt; }
      cK += num(o.kh) ?? 0;
      const r: Record<string, unknown> = { thang: o.thang };
      for (const k of keys) { const v = num(o[k.k]); r[k.k] = v != null && dtt ? v / dtt : null; }
      r.kh = dk ? (num(o.kh) ?? 0) / dk : null;
      r.cumKh = dK ? cK / dK : null;
      r.cumTt = act && dT ? cT / dT : null;
      // Đường so sánh: tổng chi phí thực hiện từng tháng (Biến phí + Định phí + …) và kế hoạch từng tháng; tháng chưa có kế hoạch thì lấy lũy kế kế hoạch chia theo số tháng.
      r.tong = act && dtt ? (num(o.tt) ?? 0) / dtt : null;
      r.khLine = (num(o.kh) ?? 0) > 0 ? r.kh : r.cumKh;
      return r;
    });
    const axis = unitMode === "value" ? shortLabel : dtMode ? (v: number) => `${Math.round(v * 100)}%` : (v: number) => (v >= 1e6 ? `${nf(1).format(v / 1e6)} tr` : `${Math.round(v / 1e3)}k`);
    const fmt = unitMode === "value" ? ty : dtMode ? pct : vnd;
    const lab = unitMode === "value" ? lblV : dtMode ? (v: number) => pct(v) : axis;
    const maxStack = Math.max(0, ...rows.map((r) => keys.reduce((a, k) => a + (typeof r[k.k] === "number" ? (r[k.k] as number) : 0), 0)));
    return { rows, keys, axis, fmt, lab, maxStack };
  })();
  /** Chart riêng cho 1 loại chi phí: so thực hiện với kế hoạch. */
  const clsChart = (c: "Biến phí" | "Định phí") => {
    const isVar = c === "Biến phí";
    const pctMode = clsUnit === "pct";
    const data = d.series.map((o) => {
      const dtK = o.dt_kh as number | null;
      const dtT = o.dt_tt as number | null;
      const tt = o[`tt_${c}`] as number | null;
      const kh = o[`kh_${c}`] as number;
      return {
        thang: o.thang as string,
        dtK,
        dtT,
        rtt: tt,
        rkh: kh,
        tt: pctMode ? (tt != null && dtT ? tt / dtT : null) : tt,
        kh: pctMode ? (dtK ? kh / dtK : null) : kh,
      };
    });
    const f = pctMode ? (v: number) => pct(v) : ty;
    return (
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={data} margin={{ top: 20, right: 8, left: 0, bottom: 0 }} onClick={(e: { activeLabel?: string }) => e?.activeLabel && toggleThang(e.activeLabel)} style={{ cursor: "pointer" }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
          <XAxis dataKey="thang" {...axisProps} />
          <YAxis {...axisProps} width={52} tickFormatter={pctMode ? (v: number) => `${Math.round(v * 100)}%` : shortLabel} />
          <Tooltip
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
              if (!active || !p) return null;
              const hasAct = p.rtt != null;
              return (
                <TooltipBox label={`${p.thang} · ${c}`}>
                  <p>Kế hoạch: <b>{ty(p.rkh)}</b>{p.dtK ? ` (${pct(p.rkh / p.dtK)} DT KH)` : ""}</p>
                  {hasAct && <p>Thực hiện: <b>{ty(p.rtt)}</b>{p.dtT ? ` (${pct((p.rtt as number) / p.dtT)} DT TH)` : ""}</p>}
                  <p className="text-muted-foreground">Doanh thu: KH {ty(p.dtK)} · TH {ty(p.dtT)}</p>
                  {hasAct && (
                    <p className="mt-1 border-t border-dashed border-border pt-1">
                      Chênh so KH: <b>{sty((p.rtt as number) - p.rkh)}</b>
                    </p>
                  )}
                </TooltipBox>
              );
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="tt" name="Thực hiện" fill={CLS_COLOR[c]} maxBarSize={28}>
            {data.map((r) => (
              <Cell key={r.thang} fillOpacity={thang && r.thang !== thang ? 0.3 : 1} />
            ))}
            <LabelList dataKey="tt" position="insideBottom" fontSize={9} fontWeight={600} fill="#fff" formatter={(v: unknown) => (typeof v === "number" ? (pctMode ? pct(v) : lblV(v)) : "")} />
          </Bar>
          <Line
            dataKey="kh"
            name="Kế hoạch"
            stroke="#8C9199"
            strokeDasharray="5 4"
            strokeWidth={2}
            dot={{ r: 3, fill: "#fff", stroke: "#8C9199", strokeWidth: 2, strokeDasharray: "0" }}
            connectNulls={false}
            label={(q: { x?: number; y?: number; value?: unknown; index?: number }) =>
              typeof q.value === "number" && q.x != null && q.y != null ? (
                <text key={q.index} x={q.x} y={q.y - 9} textAnchor="middle" fontSize={9} fontWeight={600} fill="#6B7280" stroke="var(--card)" strokeWidth={3} paintOrder="stroke">
                  {pctMode ? pct(q.value) : lblV(q.value)}
                </text>
              ) : (
                <g key={q.index} />
              )
            }
          />
        </ComposedChart>
      </ResponsiveContainer>
    );
  };
  const clsUnitSeg = <Seg value={clsUnit} onChange={setClsUnit} options={[{ k: "value", l: "Giá trị" }, { k: "pct", l: "% doanh thu" }]} />;
  const behSeries = d.series.map((o) => {
    const dt = o.dt_tt as number | null;
    const f = (k: string) => (o[k] != null && dt ? (o[k] as number) / dt : null);
    return { ...o, bienPct: f("tt_Biến phí"), dinhPct: f("tt_Định phí") };
  });
  const volSeries = d.series.map((o) => {
    const vt = o.vol_tt as number | null;
    const vk = o.vol_kh as number | null;
    const u = (k: string) => (o[k] != null && vt ? (o[k] as number) / vt : null);
    return {
      ...o,
      cpu_tt: o.tt != null && vt ? (o.tt as number) / vt : null,
      cpu_kh: vk ? (o.kh as number) / vk : null,
      bien_u: u("tt_Biến phí"),
      dinh_u: u("tt_Định phí"),
    };
  });
  function fillFromTabs() {
    const agg = new Map<string, { dt: number; vol: number }>();
    const add = (date: string, dt: number, vol: number) => {
      const k = date.slice(0, 7);
      const a = agg.get(k) ?? { dt: 0, vol: 0 };
      a.dt += dt;
      a.vol += vol;
      agg.set(k, a);
    };
    for (const r of b2cRows) add(r.date, r.revenue, r.orderCount);
    for (const r of b2bRows) if (isValidB2B(r)) add(r.date, r.revenueNet, r.students);
    const old = new Map(REV.map((r) => [r.thu_tu, r]));
    let n = 0;
    const next: RevRow[] = FY_MONTHS.map((m) => {
      const o = old.get(m.thu_tu);
      const a = agg.get(`${m.year}-${String(m.month).padStart(2, "0")}`);
      if (a && (a.dt || a.vol)) {
        n++;
        return { thang: m.thang, thu_tu: m.thu_tu, dt_ke_hoach: o?.dt_ke_hoach ?? null, dt_thuc_te: a.dt, vol_ke_hoach: o?.vol_ke_hoach ?? null, vol_thuc_te: a.vol };
      }
      return o ?? { thang: m.thang, thu_tu: m.thu_tu, dt_ke_hoach: null, dt_thuc_te: null, vol_ke_hoach: null, vol_thuc_te: null };
    });
    const nd = { ...data, doanhThu: next };
    setData(nd);
    saveData(nd);
    setImported(true);
    setStatus({
      kind: "ok",
      text: n
        ? `Đã điền doanh thu thực hiện và volume của ${n} tháng từ dữ liệu B2C/B2B (các tháng còn lại giữ nguyên).`
        : "Dữ liệu B2C/B2B chưa có tháng nào thuộc FY26-27 để điền.",
    });
  }

  /** Một nút Import: file có sheet Code + Data chi phí tổng thì map theo kế toán, ngược lại là template cấu trúc chi phí. */
  async function onPick(file: File) {
    try {
      const names = XLSX.read(await file.arrayBuffer(), { type: "array", bookSheets: true }).SheetNames.map((n) => n.normalize("NFC").trim().toLowerCase());
      if (names.includes("code") && names.includes("data chi phí tổng")) return void runAcct(file, acct?.opt ?? ACCT_DEFAULTS);
    } catch {
      /* để handleFile báo lỗi */
    }
    await handleFile(file);
  }
  async function handleFile(file: File) {
    try {
      const res = await parseCostFile(file);
      setData(res.data);
      saveData(res.data);
      setImported(true);
      setNhom("");
      setMuc("");
      setThang("");
      setStatus({
        kind: "ok",
        text: `Đã nhập ${res.leaves} dòng chi tiết từ "${file.name}".${res.warnings.length ? ` Lưu ý: ${res.warnings.slice(0, 3).join(" ")}` : ""}`,
      });
    } catch (err) {
      setStatus({ kind: "error", text: err instanceof Error ? err.message : "Không đọc được file." });
    }
  }
  /** Import file kế toán (sheet Code + Data chi phí tổng + CCDC + CPTT + TSCĐ). */
  async function runAcct(file: File, opt: AcctOptions, opts?: { restored?: number }) {
    try {
      const prev = imported ? data.doanhThu : [];
      const res = await parseAccountingFile(file, opt, prev);
      setAcct({ file, opt, res });
      setAskDel(false);
      if (opts?.restored) setSavedAt(opts.restored);
      else {
        const at = Date.now();
        void saveAcct(eff.id, { name: file.name, savedAt: at, opt, buf: res.buf }).then((ok) => setSavedAt(ok ? at : null));
      }
      setData(res.data);
      saveData(res.data);
      setImported(true);
      setNhom("");
      setMuc("");
      setThang("");
      setStatus({
        kind: "ok",
        text: `${opts?.restored ? "Đã mở lại file kế toán lần trước" : "Đã map file kế toán"}: ${res.months} tháng có Data chi phí tổng, ${res.leaves} khoản mục theo sheet Code.`,
        more: res.warnings,
      });
    } catch (err) {
      setAcct((a) => (a ? { ...a, res: null } : a));
      setStatus({ kind: "error", text: err instanceof Error ? err.message : "Không đọc được file kế toán." });
    }
  }
  const setAcctOpt = (patch: Partial<AcctOptions>) => {
    if (!acct) return;
    const opt = { ...acct.opt, ...patch };
    setAcct({ ...acct, opt });
    void runAcct(acct.file, opt);
  };
  /** Mở lại file kế toán lưu gần nhất của tài khoản đang dùng. */
  useEffect(() => {
    let live = true;
    void loadAcct(eff.id).then((v) => {
      if (!live || !v) return;
      void runAcct(new File([v.buf], v.name), { ...ACCT_DEFAULTS, ...v.opt }, { restored: v.savedAt });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eff.id]);
  async function deleteAcct() {
    await clearAcct(eff.id);
    clearSaved();
    setData(SAMPLE);
    setAcct(null);
    setImported(false);
    setSavedAt(null);
    setAskDel(false);
    setStatus({ kind: "ok", text: "Đã xóa file kế toán đã lưu và dữ liệu đã nhập. Dashboard về dữ liệu mẫu." });
  }
  function resetSample() {
    clearSaved();
    setData(SAMPLE);
    setAcct(null);
    setImported(false);
    setStatus({ kind: "ok", text: "Đã quay về dữ liệu mẫu." });
  }
  function exportExcel() {
    const head = ["Khoản mục", "KH cùng kỳ", "Thực hiện", "Chênh lệch", "% TH", "Tỷ trọng", "KH năm", "% NS năm"];
    const rows: unknown[][] = [
      [`Kỳ: ${kpi.ky}${scopeLabel ? ` · ${scopeLabel}` : ""}`],
      head,
      ...d.chiTiet
        .filter((r) => (!nhom || r.nhom === nhom) && (!muc || r.cap === 1 || r.muc === muc))
        .map((r) => [
          `${r.cap === 3 ? "      " : r.cap === 2 ? "   " : ""}${r.ten}${r.ghi_chu ? " ⚠" : ""}`,
          r.kh_ck,
          r.tt,
          r.chenh_lech,
          r.pct_th,
          r.ty_trong,
          r.kh_nam,
          r.pct_ns_nam,
        ]),
      ["Tổng chi phí", kpi.tong_kh_ck, kpi.tong_tt, kpi.chenh_lech, kpi.pct_th, null, kpi.kh_nam, kpi.pct_ns_nam],
    ];
    exportCostExcel(data, rows);
  }

  const chips = [
    nhom && { dim: "nhom", label: nhom },
    muc && { dim: "muc", label: muc },
    thang && { dim: "thang", label: thang },
  ].filter((c): c is { dim: string; label: string } => Boolean(c));
  const removeChip = (dim: string) => {
    if (dim === "nhom") (setNhom(""), setMuc(""));
    else if (dim === "muc") setMuc("");
    else setThang("");
  };

  return (
    <DashboardShell
      title="Cấu trúc chi phí"
      description=""
      tableView={acct?.res ? <AccountingTables res={acct.res} rows={COST} /> : <CostFormTable rows={COST} />}
      badge={acct?.res ? "Dữ liệu kế toán đã map theo sheet Code" : imported ? "Dữ liệu đã nhập" : "Dữ liệu mẫu – form gốc chưa có số liệu"}
      actions={
        <>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onPick(f);
            e.target.value = "";
          }}
        />
        {canDl && (
          <Button variant="outline" size="sm" onClick={() => downloadCostTemplate()}>
            <FileSpreadsheet className="size-4" /> Template Excel
          </Button>
        )}
        {canImp && (
          <Button size="sm" onClick={() => fileRef.current?.click()}>
            <Upload className="size-4" /> Import Excel
          </Button>
        )}
        {canDl && (
          <Button variant="outline" size="sm" onClick={() => (acct?.res ? exportFullWorkbook(acct.res) : exportExcel())}>
            <Download className="size-4" /> Xuất Excel
          </Button>
        )}
        {imported && canImp && (
          <Button variant="ghost" size="sm" onClick={resetSample}>
            <RotateCcw className="size-4" /> Về dữ liệu mẫu
          </Button>
        )}
        </>
      }
    >
      <FilterBar
        filters={filters}
        onChange={setFilters}
        show={{ model: false, branch: false, category: false, source: false, timeUnit: false }}
        crossFilters={chips}
        onRemoveCrossFilter={removeChip}
        onClearCrossFilter={() => (setNhom(""), setMuc(""), setThang(""))}
      />

      {acct && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <FileSpreadsheet className="size-3.5" />
            <span className="max-w-[320px] truncate text-foreground" title={acct.file.name}>{acct.file.name}</span>
            {savedAt && <span>· lưu {new Date(savedAt).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</span>}
            {savedAt && canImp && !askDel && (
              <button type="button" className="flex items-center gap-1 text-[#E36511] hover:underline" onClick={() => setAskDel(true)}>
                <Trash2 className="size-3.5" /> Xóa
              </button>
            )}
            {askDel && (
              <span className="flex items-center gap-2">
                <span className="text-foreground">Xóa file và số liệu đã nhập?</span>
                <button type="button" className="font-semibold text-[#E36511] hover:underline" onClick={() => void deleteAcct()}>Xóa</button>
                <button type="button" className="hover:underline" onClick={() => setAskDel(false)}>Giữ lại</button>
              </span>
            )}
          </span>
          <label className="flex items-center gap-1.5">
            Khu vực
            <input
              className="h-7 w-16 rounded border border-input bg-background px-1.5 text-foreground"
              defaultValue={acct.opt.khuVuc}
              onBlur={(e) => e.target.value.trim() !== acct.opt.khuVuc && setAcctOpt({ khuVuc: e.target.value.trim() })}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            />
          </label>
          <label className="flex items-center gap-1.5" title="Cột DATA của sheet Data chi phí tổng">
            DATA
            <select
              className="h-7 rounded border border-input bg-background px-1 text-foreground"
              value={acct.opt.loaiData}
              onChange={(e) => setAcctOpt({ loaiData: e.target.value as AcctOptions["loaiData"] })}
            >
              <option value="TC">TC</option>
              <option value="QT">QT</option>
              <option value="ALL">Tất cả</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5" title="Cộng khoản không phải 7.x từ CCDC / CPTT / TSCĐ">
            <input type="checkbox" checked={acct.opt.congNgoai7} onChange={(e) => setAcctOpt({ congNgoai7: e.target.checked })} />
            Cộng khoản ngoài 7.x
          </label>
          <label className="flex items-center gap-1.5" title="Dùng khi Phát sinh ghi doanh thu là số âm">
            <input type="checkbox" checked={acct.opt.daoDauDoanhThu} onChange={(e) => setAcctOpt({ daoDauDoanhThu: e.target.checked })} />
            Đảo dấu doanh thu
          </label>
          {acct.res && acct.res.unmapped.length > 0 && (
            <details className="w-full">
              <summary className="cursor-pointer text-[var(--brand-accent)]">
                ⚠ {acct.res.unmapped.length} dòng có số nhưng chưa map được code (không tính vào cấu trúc)
              </summary>
              <ul className="mt-1 max-h-40 overflow-auto pl-4">
                {acct.res.unmapped.slice(0, 60).map((u, i) => (
                  <li key={i}>
                    {u.nguon} · dòng {u.dong} · {u.ten} · {u.so_tien.toLocaleString("vi-VN")}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}

      {status && (
        <div className={cn("text-xs", status.kind === "ok" ? "text-muted-foreground" : "text-destructive")}>
          {status.text}
          {status.more && status.more.length > 0 && (
            <details className="mt-0.5 inline-block align-top">
              <summary className="ml-1 inline cursor-pointer text-[var(--brand-accent)]">Lưu ý ({status.more.length})</summary>
              <ul className="mt-1 list-disc pl-4">{status.more.map((w, i) => <li key={i}>{w}</li>)}</ul>
            </details>
          )}
        </div>
      )}

      {/* KPI */}
      <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
        <CostVsRevenueCard
          tt={kpi.tong_tt}
          kh={kpi.tong_kh_ck}
          chenh={kpi.chenh_lech}
          dt={kpi.dt_tt}
          pct={kpi.ty_le}
          pctKh={kpi.ty_le_kh}
          ky={kpi.ky}
        />
        <KpiCard
          subSide
          stack
          label="Tiến độ ngân sách năm"
          numeric={(kpi.pct_ns_nam ?? 0) * 100}
          format={(n) => `${nf(1).format(n)}%`}
          change={null}
          icon={<Gauge className="size-4" />}
          extra={<BudgetGauge used={kpi.pct_ns_nam} elapsed={kpi.pct_thoi_gian} budget={kpi.kh_nam} />}
          subMetrics={[
            { label: "Số tháng lũy kế", value: `${Math.round(kpi.pct_thoi_gian * 12)}/12 tháng (${pct(kpi.pct_thoi_gian)})` },
            { label: "Ngân sách năm", value: ty(kpi.kh_nam) },
            {
              label: "Dự phóng cả năm",
              value: `${ty(d.projAll.du)} (${d.projAll.vs == null ? "—" : `${d.projAll.vs > 0 ? "+" : ""}${pct(d.projAll.vs)} so NS`})`,
              valueStyle: { color: warn(d.projAll.vs) },
            },
          ]}
        />
        <KpiCard
          subSide
          stack
          label="Biến phí so với kế hoạch"
          numeric={(kpiBien?.vsKh ?? 0) * 100}
          format={(n) => `${n > 0 ? "+" : ""}${nf(1).format(n)}%`}
          change={null}
          icon={<Gauge className="size-4" />}
          extra={
            <RatioGauge
              value={kpiBien?.vsKh == null ? null : 1 + kpiBien.vsKh}
              max={1.5}
              mark={1}
              text={kpiBien?.vsKh == null ? "—" : pct(1 + kpiBien.vsKh)}
              lines={[{ label: "TH so kế hoạch" }, { label: kpiBien?.vsKh != null && kpiBien.vsKh > 0 ? "Vượt KH" : "Trong KH", strong: true }]}
            />
          }
          subMetrics={[
            { label: "TH / KH", value: kpiBien ? `${ty(kpiBien.tt)} / ${ty(kpiBien.kh)}` : "—" },
            { label: "Biến phí / DTTH", value: kpiBien ? pct(kpiBien.pctDtTt) : "—" },
            { label: "Định phí so với KH", value: kpiDinh?.vsKh == null ? "—" : `${kpiDinh.vsKh > 0 ? "+" : ""}${pct(kpiDinh.vsKh)}`, valueStyle: { color: warn(kpiDinh?.vsKh ?? null) } },
          ]}
        />
      </div>


      {/* ===== 1. Diễn biến theo thời gian: 1 chart, đổi đối tượng và đơn vị bằng toggle ===== */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted-foreground">Đang xem:</span>
        <button type="button" className={cn("font-semibold", !nhom ? "text-[var(--brand-dark)]" : "text-primary hover:underline")} onClick={() => (setNhom(""), setMuc(""))}>
          Tất cả nhóm
        </button>
        {nhom && (
          <>
            <span>›</span>
            <button type="button" className={cn("font-semibold", !muc ? "text-[var(--brand-dark)]" : "text-primary hover:underline")} onClick={() => setMuc("")}>
              {nhom}
            </button>
          </>
        )}
        {muc && (
          <>
            <span>›</span>
            <b className="text-[var(--brand-dark)]">{muc}</b>
          </>
        )}
        {(nhom || muc) && (
          <button type="button" className="ml-2 inline-flex items-center gap-1 rounded-md border border-input px-2 py-0.5 font-semibold text-[var(--brand-dark)] hover:bg-secondary" onClick={() => (muc ? setMuc("") : (setNhom(""), setMuc("")))}>
            <ArrowUpToLine className="size-3.5" /> Lên cấp trên
          </button>
        )}
      </div>
      <div className="grid gap-2.5 xl:grid-cols-[1.35fr_1fr] [&>*]:min-w-0">
      <div className="flex min-w-0 flex-col gap-2.5">
      <Panel
        className="flex flex-col"
        title="Chi phí theo tháng: thực hiện so với kế hoạch"
        code="CP-01"
        isEmpty={chartA.rows.length === 0}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Seg value={unitMode} onChange={setUnitMode} options={[{ k: "value", l: "Giá trị" }, { k: "dt", l: "% doanh thu" }, { k: "vol", l: "Mỗi lượt khách" }]} />
          </div>
        }
      >
        <ResponsiveContainer width="100%" height={360}>
          <ComposedChart
            data={chartA.rows}
            margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            onClick={(e: { activeLabel?: string }) => e?.activeLabel && toggleThang(e.activeLabel)}
            style={{ cursor: "pointer" }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis dataKey="thang" {...axisProps} />
            <YAxis {...axisProps} width={64} tickFormatter={chartA.axis} />
            <Tooltip
              content={({ active, payload, label }: TipProps) => {
                if (!active || !payload?.length) return null;
                const row = (payload[0] as { payload?: Record<string, unknown> }).payload ?? {};
                const tong = typeof row.tong === "number" ? row.tong : null;
                const kh = typeof row.khLine === "number" ? row.khLine : null;
                const diff = tong != null && kh != null ? tong - kh : null;
                const sgn = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "");
                const diffTxt =
                  diff == null
                    ? "—"
                    : unitMode === "value"
                      ? sty(diff)
                      : unitMode === "dt"
                        ? `${sgn(diff)}${nf(1).format(Math.abs(diff) * 100)} điểm %`
                        : `${sgn(diff)}${chartA.fmt(Math.abs(diff))}`;
                return (
                  <TooltipBox label={String(label)}>
                    {payload
                      .filter((q) => q.value != null)
                      .map((q) => (
                        <p key={String(q.dataKey)} style={{ color: q.color }}>
                          {String(q.name)}: {chartA.fmt(Number(q.value))}
                        </p>
                      ))}
                    {diff != null && (
                      <p className="mt-1 border-t border-dashed border-border pt-1" style={{ color: lechColor(diff) }}>
                        Chênh lệch: {diffTxt}
                        <br />% thực hiện KH: {pct(kh ? (tong as number) / kh : null)}
                      </p>
                    )}
                  </TooltipBox>
                );
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: 12, cursor: "pointer" }}
              onClick={(e: { value?: string }) => {
                const v = String(e?.value ?? "");
                if (splitBy === "group" && d.nhomList.includes(v)) toggleNhom(v);
                else if (splitBy === "class" && (v === "Biến phí" || v === "Định phí")) setClsPick((c) => (c === v ? null : v));
              }}
            />
            {chartA.keys.map((k) => (
              <Bar key={k.k} dataKey={k.k} name={k.name} stackId="s" fill={k.color} fillOpacity={splitBy === "group" && nhom && k.name !== nhom ? 0.3 : splitBy === "class" && clsPick && k.name !== clsPick ? 0.55 : 1}>
                {chartA.rows.map((r: { thang?: unknown }) => (
                  <Cell key={String(r.thang)} fillOpacity={thang && String(r.thang) !== thang ? 0.3 : splitBy === "group" && nhom && k.name !== nhom ? 0.3 : splitBy === "class" && clsPick && k.name !== clsPick ? 0.55 : 1} />
                ))}
                <LabelList
                  dataKey={k.k}
                  position="center"
                  fontSize={10}
                  fontWeight={600}
                  fill="#fff"
                  formatter={(v: unknown) => (typeof v === "number" && v >= chartA.maxStack * 0.07 ? chartA.lab(v) : "")}
                />
              </Bar>
            ))}
            <Line
              dataKey="khLine"
              name="Kế hoạch"
              stroke="#E36511"
              strokeDasharray="5 4"
              strokeWidth={2}
              dot={{ r: 3, fill: "#fff", stroke: "#E36511", strokeWidth: 2, strokeDasharray: "0" }}
              connectNulls
              label={(q: { x?: number; y?: number; value?: unknown; index?: number }) =>
                typeof q.value === "number" && q.x != null && q.y != null ? (
                  <text key={q.index} x={q.x} y={q.y + 15} textAnchor="middle" fontSize={10} fontWeight={700} fill="#E36511" stroke="var(--card)" strokeWidth={3} paintOrder="stroke">
                    {chartA.lab(q.value)}
                  </text>
                ) : (
                  <g key={q.index} />
                )
              }
            />
            <Line
              dataKey="tong"
              name="Tổng chi phí thực hiện"
              stroke="#1C4C97"
              strokeWidth={2.5}
              dot={{ r: 3 }}
              connectNulls={false}
              label={(q: { x?: number; y?: number; value?: unknown; index?: number }) =>
                typeof q.value === "number" && q.x != null && q.y != null ? (
                  <text key={q.index} x={q.x} y={q.y - 9} textAnchor="middle" fontSize={10} fontWeight={700} fill="#1C4C97" stroke="var(--card)" strokeWidth={3} paintOrder="stroke">
                    {chartA.lab(q.value)}
                  </text>
                ) : (
                  <g key={q.index} />
                )
              }
            />
          </ComposedChart>
        </ResponsiveContainer>
      </Panel>
      <Panel
        title="Cầu nối kế hoạch cùng kỳ → thực hiện"
        code="CP-02"
        isEmpty={bridgeData.length <= 2}
        action={<Seg value={bridgeMode} onChange={setBridgeMode} options={[{ k: "struct", l: "Theo khoản mục" }, { k: "behav", l: "Theo hành vi" }]} />}
      >
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={bridgeData} margin={{ top: 22, right: 8, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis dataKey="ten" {...axisProps} interval={0} height={72} angle={-25} textAnchor="end" tickFormatter={(v: string) => (v.length > 18 ? `${v.slice(0, 18)}…` : v)} />
            <YAxis {...axisProps} width={52} tickFormatter={shortLabel} domain={[bridgeLo, "auto"]} allowDataOverflow />
            <Tooltip
              cursor={{ fill: "var(--secondary)" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof d.bridge)[number] | undefined;
                return active && p ? (
                  <TooltipBox label={p.ten}>
                    <p>{p.cap === -1 ? ty(p.v) : `Chênh lệch: ${sty(p.v)}`}</p>
                  </TooltipBox>
                ) : null;
              }}
            />
            <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
            <Bar dataKey="total" stackId="w" fill="#1C4C97">
              <LabelList dataKey="total" position="top" fontSize={10} fontWeight={600} fill="var(--foreground)" formatter={(v: unknown) => (typeof v === "number" && v > 0 ? lblV(v) : "")} />
            </Bar>
            <Bar dataKey="up" stackId="w" fill="#E36511" cursor="pointer" onClick={(e: BridgeDatum) => drill(e)}>
              <LabelList dataKey="up" position="top" fontSize={9} fill="var(--foreground)" formatter={(v: unknown) => (typeof v === "number" && v >= 1e5 ? lblD(v) : "")} />
            </Bar>
            <Bar dataKey="down" stackId="w" fill={GOOD} cursor="pointer" onClick={(e: BridgeDatum) => drill(e)}>
              <LabelList dataKey="down" position="top" fontSize={9} fill="var(--foreground)" formatter={(v: unknown) => (typeof v === "number" && v >= 1e5 ? lblD(-v) : "")} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </Panel>
      </div>
      <div className="flex min-w-0 flex-col gap-2.5">
      <Panel
        title={`Cơ cấu chi phí, cấp ${d.lvl}`}
        code="CP-03"
        isEmpty={d.itemsList.length === 0}
      >
        <ResponsiveContainer width="100%" height={360}>
          <BarChart data={d.itemsList.slice(0, 6)} barGap={1} barCategoryGap="8%" margin={{ top: 20, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis
              dataKey="ten"
              interval={0}
              height={64}
              {...axisProps}
              tick={(tp: { x?: number; y?: number; payload?: { value?: string } }) => {
                const words = String(tp.payload?.value ?? "").split(" ");
                const lines: string[] = [];
                for (const w of words) {
                  const last = lines[lines.length - 1];
                  if (last !== undefined && (last + " " + w).length <= 10) lines[lines.length - 1] = last + " " + w;
                  else lines.push(w);
                }
                const shown = lines.slice(0, 4);
                if (lines.length > 4) shown[3] = shown[3] + "…";
                return (
                  <text x={tp.x} y={Number(tp.y) + 10} textAnchor="middle" fontSize={10} fill="var(--muted-foreground)">
                    {shown.map((l, i) => (
                      <tspan key={i} x={tp.x} dy={i === 0 ? 0 : 11}>{l}</tspan>
                    ))}
                  </text>
                );
              }}
            />
            <YAxis {...axisProps} width={64} tickFormatter={chartA.axis} />
            <Tooltip
              cursor={{ fill: "var(--secondary)" }}
              content={({ active, payload }) => {
                const r = payload?.[0]?.payload as (typeof d.itemsList)[number] | undefined;
                return active && r ? (
                  <TooltipBox label={r.ten}>
                    <p>Thực hiện: {ty(r.tt)} · {pct(r.share)}</p>
                    <p>{d.prevLabel || "Kỳ trước"}: {r.tt_truoc == null ? "—" : ty(r.tt_truoc)}{r.tt_truoc ? ` (${sty(r.tt - r.tt_truoc)}, ${r.tt / r.tt_truoc - 1 > 0 ? "+" : ""}${pct(r.tt / r.tt_truoc - 1)})` : ""}</p>
                    <p>KH cùng kỳ: {ty(r.kh_ck)}</p>
                    {r.ghi_chu && <p>⚠ {r.ghi_chu}</p>}
                  </TooltipBox>
                ) : null;
              }}
            />
            <Bar dataKey="tt" name="Chi phí kỳ này" fill="#1C4C97" cursor="pointer" radius={0} maxBarSize={44} onClick={(e: BridgeDatum) => drill(e)}>
              <LabelList dataKey="tt" position="top" fontSize={9} fill="var(--foreground)" formatter={(v: unknown) => (typeof v === "number" ? lblV(v) : "")} />
            </Bar>
            <Bar dataKey="tt_truoc" name={d.prevLabel || "Kỳ trước"} hide={!d.prevLabel} legendType={d.prevLabel ? "square" : "none"} fill="#BFD9F2" cursor="pointer" radius={0} maxBarSize={44} onClick={(e: BridgeDatum) => drill(e)}>
              <LabelList dataKey="tt_truoc" position="top" fontSize={9} fill="var(--muted-foreground)" formatter={(v: unknown) => (typeof v === "number" ? lblV(v) : "")} />
            </Bar>
            <Legend wrapperStyle={{ fontSize: 12 }} />
          </BarChart>
        </ResponsiveContainer>
      </Panel>
      <Panel className="flex flex-1 flex-col" title="Chi phí theo nhóm" code="CP-08" isEmpty={d.theoNhom.length === 0}>
        <div className="my-auto flex flex-wrap items-center gap-2.5">
          <div className="relative h-[210px] w-[210px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={d.theoNhom.filter((x) => x.tt > 0)} dataKey="tt" nameKey="ten" innerRadius={52} outerRadius={84} paddingAngle={1} stroke="none" isAnimationActive={false} cursor="pointer" onClick={(e: { ten?: string }) => e?.ten && toggleNhom(e.ten)}>
                  {d.theoNhom.filter((x) => x.tt > 0).map((x) => (
                    <Cell key={x.ten} fill={col(x.ten)} fillOpacity={nhom && nhom !== x.ten ? 0.3 : 1} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    const r = payload?.[0]?.payload as { ten: string; tt: number } | undefined;
                    return active && r ? (
                      <TooltipBox label={r.ten}>
                        <p>{ty(r.tt)} · {pct(d.kpi.tong_tt ? r.tt / sum(d.theoNhom.map((x) => x.tt)) : null)}</p>
                      </TooltipBox>
                    ) : null;
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="text-[11px] text-muted-foreground">Tổng</span>
              <b className="text-sm">{ty(sum(d.theoNhom.map((x) => x.tt)))}</b>
            </div>
          </div>
          <div className="flex min-w-40 flex-1 flex-col gap-1 text-xs">
            {d.theoNhom.filter((x) => x.tt > 0).map((x) => {
              const tot = sum(d.theoNhom.map((y) => y.tt));
              return (
                <button key={x.ten} type="button" onClick={() => toggleNhom(x.ten)} className={cn("grid grid-cols-[10px_1fr_auto] items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-secondary", nhom === x.ten && "bg-secondary font-semibold")}>
                  <i className="size-2.5 rounded-sm" style={{ background: col(x.ten) }} />
                  <span className="truncate" title={x.ten}>{x.ten}</span>
                  <span className="tabular-nums text-muted-foreground">{ty(x.tt)} · {pct(tot ? x.tt / tot : null)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Panel>
      </div>
      </div>

      {/* ===== 2. Chênh lệch và cơ cấu theo cấp (cùng một trạng thái khoan sâu) ===== */}

      {/* ===== 3. Biến phí / Định phí ===== */}
      <div className="grid gap-2.5 xl:grid-cols-2 [&>*]:min-w-0">
      <div className="grid gap-2.5 md:grid-cols-2 xl:col-span-2 xl:grid-cols-[1.35fr_1fr] [&>*]:min-w-0">
      <Panel
        title="Biến phí: thực hiện so với kế hoạch"
        code="CP-04a"
        isEmpty={d.series.length === 0}
        action={clsUnitSeg}
      >
        {clsChart("Biến phí")}
      </Panel>
      <Panel
        title="Định phí: thực hiện so với kế hoạch"
        code="CP-04b"
        isEmpty={d.series.length === 0}
        action={clsUnitSeg}
      >
        {clsChart("Định phí")}
      </Panel>
      </div>
        <Panel
          className="xl:col-span-2"
          title="So sánh 3 loại chi phí trong kỳ"
          code="CP-05"
          isEmpty={d.cls.length === 0}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="bg-[var(--brand-dark)] text-white">
                  {["Phân loại", "KH cùng kỳ", "Thực hiện", "So KH", "% DT (TH)", "% DT (KH)", "% NS năm"].map((h, i) => (
                    <th key={h} className={cn(TH, i === 0 ? "text-left" : "text-right")}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.cls.map((r) => (
                  <tr
                    key={r.c}
                    onClick={() => r.c !== "Chưa phân loại" && setClsPick((c) => (c === r.c ? null : (r.c as "Biến phí" | "Định phí")))}
                    className={cn("cursor-pointer border-b border-border hover:bg-secondary/60", clsPick === r.c && "bg-secondary")}
                  >
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-left font-semibold">
                      <i className="mr-1.5 inline-block size-2.5 rounded-sm" style={{ background: CLS_COLOR[r.c] }} />
                      {r.c}
                    </td>
                    <td className="px-2.5 py-1.5 text-right">{ty(r.kh)}</td>
                    <td className="px-2.5 py-1.5 text-right">{ty(r.tt)}</td>
                    <td className="px-2.5 py-1.5 text-right font-semibold" style={{ color: warn(r.vsKh) }}>
                      {r.vsKh == null ? "—" : `${r.vsKh > 0 ? "+" : ""}${pct(r.vsKh)}`}
                    </td>
                    <td className="px-2.5 py-1.5 text-right">{pct(r.pctDtTt)}</td>
                    <td className="px-2.5 py-1.5 text-right">{pct(r.pctDtKh)}</td>
                    <td className="px-2.5 py-1.5 text-right" style={{ color: r.pctNs != null && r.pctNs > kpi.pct_thoi_gian * 1.05 ? "var(--brand-accent)" : undefined }}>
                      {pct(r.pctNs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      {/* ===== 4. Bảng: dự phóng / theo tháng, và khoản mục cần lưu ý ===== */}
      <div className="grid gap-2.5 xl:grid-cols-2">
        <Panel
          title={tableA === "proj" ? "Dự phóng cả năm theo run-rate" : "Bảng theo tháng"}
          code="CP-06"
          action={<Seg value={tableA} onChange={setTableA} options={[{ k: "proj", l: "Dự phóng" }, { k: "month", l: "Theo tháng" }]} />}
        >
          <div className="overflow-x-auto">
            {tableA === "proj" ? (
              <table className="w-full text-[13px] tabular-nums">
                <thead>
                  <tr className="bg-[var(--brand-dark)] text-white">
                    {["Nhóm chi phí", "TH lũy kế", "NS năm", "% NS", "Dự phóng", "So NS"].map((h, i) => (
                      <th key={h} className={cn(TH, i === 0 ? "text-left" : "text-right")}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...d.proj, d.projAll].map((r, i, a) => (
                    <tr key={r.name} className={cn("border-b border-border", i === a.length - 1 && "border-t-2 border-t-[var(--brand-dark)] font-bold")}>
                      <td className="px-2.5 py-1.5 text-left">{r.name === "Tổng" ? "Tổng chi phí" : r.name}</td>
                      <td className="px-2.5 py-1.5 text-right">{ty(r.tt)}</td>
                      <td className="px-2.5 py-1.5 text-right">{ty(r.kh)}</td>
                      <td className="px-2.5 py-1.5 text-right">{pct(r.pctNs)}</td>
                      <td className="px-2.5 py-1.5 text-right">{ty(r.du)}</td>
                      <td className="px-2.5 py-1.5 text-right font-semibold" style={{ color: warn(r.vs) }}>
                        {r.vs == null ? "—" : `${r.vs > 0 ? "+" : ""}${pct(r.vs)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-[13px] tabular-nums">
                <thead>
                  <tr className="bg-[var(--brand-dark)] text-white">
                    {["Tháng", "KH", "Thực hiện", "Lệch", "Lũy kế KH", "Lũy kế TH", "CPTH / DTTH"].map((h, i) => (
                      <th key={h} className={cn(TH, i === 0 ? "text-left" : "text-right")}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.series.map((o) => {
                    const t = o.tt as number | null;
                    const lech = t == null ? null : t - (o.kh as number);
                    return (
                      <tr key={String(o.thang)} onClick={() => toggleThang(String(o.thang))} className={cn("cursor-pointer border-b border-border hover:bg-secondary/60", thang === o.thang && "bg-secondary")}>
                        <td className="px-2.5 py-1.5 text-left font-medium">{String(o.thang)}</td>
                        <td className="px-2.5 py-1.5 text-right">{ty(o.kh as number)}</td>
                        <td className="px-2.5 py-1.5 text-right">{ty(t)}</td>
                        <td className="px-2.5 py-1.5 text-right" style={{ color: lech == null ? undefined : lechColor(lech) }}>{lech == null ? "—" : sty(lech)}</td>
                        <td className="px-2.5 py-1.5 text-right">{ty(o.cumKh as number)}</td>
                        <td className="px-2.5 py-1.5 text-right">{ty(o.cumTt as number | null)}</td>
                        <td className="px-2.5 py-1.5 text-right">{pct(o.ty_le as number | null)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Panel>

        <Panel
          title={topPick === "vuot" ? "Khoản mục vượt kế hoạch nhiều nhất" : "Khoản mục dưới kế hoạch nhiều nhất"}
          subtitle="Dòng cuối cùng (lá) trong kỳ. Bấm dòng để khoan vào mục."
          code="CP-07"
          isEmpty={topRows.length === 0}
          action={<Seg value={topPick} onChange={setTopPick} options={[{ k: "vuot", l: "Vượt KH" }, { k: "duoi", l: "Dưới KH" }]} />}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="bg-[var(--brand-dark)] text-white">
                  <th className="px-2 py-1.5 text-left font-semibold">Khoản mục</th>
                  <th className="px-2 py-1.5 text-left font-semibold">Thuộc</th>
                  <th className="px-2 py-1.5 text-right font-semibold">Chênh lệch</th>
                  <th className="px-2 py-1.5 text-right font-semibold">% TH</th>
                </tr>
              </thead>
              <tbody>
                {topRows.map((r) => (
                  <tr key={r.ma} onClick={() => toggleMuc(r.nhom, r.muc)} className="cursor-pointer border-b border-border hover:bg-secondary">
                    <td className="px-2 py-1.5">{r.ten}</td>
                    <td className="px-2 py-1.5 text-muted-foreground">{r.cha}</td>
                    <td className="px-2 py-1.5 text-right font-semibold" style={{ color: lechColor(r.chenh_lech) }}>{sty(r.chenh_lech)}</td>
                    <td className="px-2 py-1.5 text-right">{pct(r.pct_th)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <Panel title="Bảng chi tiết" subtitle="Bấm ▸ để sổ / thu chi tiết; bấm dòng để lọc. Cấp 1 tô nền, cấp 2 thụt lề, cấp 3 in nghiêng — đúng thứ tự và tên trong form." code="CP-06"
        action={
          <div className="flex gap-1.5">
            <button type="button" onClick={openAll} className="rounded-md border border-input px-2.5 py-1 text-xs font-semibold text-[var(--brand-dark)] hover:bg-secondary">
              Mở tất cả
            </button>
            <button type="button" onClick={collapse} className="rounded-md border border-input px-2.5 py-1 text-xs font-semibold text-[var(--brand-dark)] hover:bg-secondary">
              Thu gọn
            </button>
          </div>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] tabular-nums">
            <thead>
              <tr className="bg-[var(--brand-dark)] text-white">
                {["Khoản mục", "Phân loại", "KH cùng kỳ", "Thực hiện", "Chênh lệch", "% TH", "Tỷ trọng", "CP / lượt", "KH năm", "% NS năm"].map((h, i) => (
                  <th key={h} className={cn("whitespace-nowrap px-2.5 py-2 font-semibold", i <= 1 ? "text-left" : "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((r) => {
                const opened = isOpen(r.ma);
                const selected = (r.cap === 1 && nhom === r.ten) || (r.cap === 2 && muc === r.muc);
                return (
                  <Fragment key={r.ma}>
                    <tr
                      onClick={() => (r.cap === 1 ? toggleNhom(r.ten) : toggleMuc(r.nhom, r.muc))}
                      className={cn(
                        "cursor-pointer border-b border-border hover:bg-secondary/60",
                        r.cap === 1 && "bg-[color-mix(in_srgb,var(--brand-support)_22%,transparent)] font-bold text-[var(--brand-dark)]",
                        r.cap === 2 && !r.la && "font-semibold",
                        selected && "shadow-[inset_0_-2px_0_var(--brand-accent)]",
                      )}
                    >
                      <td className={cn("px-2.5 py-1.5 text-left", r.cap === 2 && "pl-6", r.cap === 3 && "pl-10 italic")}>
                        {r.cap < 3 && (
                          <button
                            type="button"
                            aria-label={`${opened ? "Thu" : "Sổ"} ${r.ten}`}
                            aria-expanded={opened}
                            className={cn("mr-1 w-4 text-[11px]", r.la && "invisible")}
                            onClick={(e) => {
                              e.stopPropagation();
                              const o = new Set(open);
                              const c = new Set(closed);
                              if (opened) (o.delete(r.ma), c.add(r.ma));
                              else (c.delete(r.ma), o.add(r.ma));
                              setOpen(o);
                              setClosed(c);
                            }}
                          >
                            {opened ? "▾" : "▸"}
                          </button>
                        )}
                        {r.ten}
                        {r.ghi_chu && (
                          <span className="ml-1.5 text-[11px] font-semibold not-italic text-[var(--brand-accent)]" title={r.ghi_chu}>
                            ⚠ {r.ghi_chu}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-left text-xs font-semibold not-italic" style={{ color: CLS_COLOR[r.phan_loai] }}>{r.phan_loai}</td>
                      <td className="px-2.5 py-1.5 text-right">{ty(r.kh_ck)}</td>
                      <td className="px-2.5 py-1.5 text-right">{ty(r.tt)}</td>
                      <td className="px-2.5 py-1.5 text-right" style={{ color: lechColor(r.chenh_lech) }}>
                        {sty(r.chenh_lech)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right">{pct(r.pct_th)}</td>
                      <td className="px-2.5 py-1.5 text-right">{pct(r.ty_trong)}</td>
                      <td className="px-2.5 py-1.5 text-right">{vnd(r.cpl)}</td>
                      <td className="px-2.5 py-1.5 text-right">{ty(r.kh_nam)}</td>
                      <td className="px-2.5 py-1.5 text-right">{pct(r.pct_ns_nam)}</td>
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--brand-dark)] font-bold">
                <td className="px-2.5 py-2 text-left">Tổng chi phí{scopeLabel ? ` (${scopeLabel})` : ""}</td>
                <td className="px-2.5 py-2" />
                <td className="px-2.5 py-2 text-right">{ty(totalRow.kh_ck)}</td>
                <td className="px-2.5 py-2 text-right">{ty(totalRow.tt)}</td>
                <td className="px-2.5 py-2 text-right" style={{ color: lechColor(totalRow.chenh_lech) }}>
                  {sty(totalRow.chenh_lech)}
                </td>
                <td className="px-2.5 py-2 text-right">{pct(totalRow.pct_th)}</td>
                <td className="px-2.5 py-2 text-right">—</td>
                <td className="px-2.5 py-2 text-right">{vnd(d.unitAll.tt)}</td>
                <td className="px-2.5 py-2 text-right">{ty(totalRow.kh_nam)}</td>
                <td className="px-2.5 py-2 text-right">{pct(totalRow.pct_ns_nam)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <details className="rounded-xl border border-border bg-card px-4 py-3 text-sm leading-relaxed">
        <summary className="cursor-pointer font-semibold text-[var(--brand-dark)]">Định nghĩa chỉ số</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          <li><b>Phân cấp:</b> giữ nguyên form STEMTOWN_CAU_TRUC_CHI_PHI_DASHBOARD_FY26-27 — cấp 1 là các nhóm chữ xanh, cấp 2 là mục trực thuộc, cấp 3 là dòng chi tiết nằm trong tổng con của cấp 2.</li>
          <li><b>Lũy kế / cùng kỳ:</b> từ T07.26 đến tháng gần nhất có số thực hiện; kế hoạch cùng kỳ chỉ cộng các tháng đó.</li>
          <li><b>% thực hiện KH</b> = Thực hiện / Kế hoạch cùng kỳ. Với chi phí, dưới 100% là tốt (nếu không phải do chậm giải ngân).</li>
          <li><b>Tiến độ dùng ngân sách năm</b> = Thực hiện lũy kế / Kế hoạch cả năm, so với số tháng đã chốt / 12.</li>
          <li><b>Tỷ trọng</b> = Thực hiện của dòng / Tổng chi phí thực hiện lũy kế.</li>
          <li><b>Tỷ lệ CPTH / DTTH</b> = Tổng chi phí thực hiện / Doanh thu thực hiện cùng kỳ. Doanh thu ở đây là số mẫu; khi ghép hệ thống thật sẽ lấy chỉ số Doanh thu chuẩn.</li>
          <li><b>Phân loại (Biến phí / Định phí):</b> BẢN NHÁP do Claude đề xuất, chờ Tài chính duyệt; sửa trong cột "Phân loại" của template rồi Import lại.</li>
          <li><b>Dự phóng cả năm</b> = thực hiện lũy kế / số tháng đã chốt × 12. Cảnh báo vàng: vượt ngân sách trên 5%; cam: trên 10%.</li>
          <li><b>Chi phí / lượt khách</b> = chi phí / (đơn B2C + học sinh B2B nghiệm thu).</li>
          <li><b>Lọc chéo:</b> bấm thanh nhóm (cấp 1), dòng breakdown hoặc dòng bảng (cấp 2), cột tháng để lọc toàn trang; bấm lại hoặc nút × để bỏ.</li>
          <li><b>Dữ liệu:</b> toàn bộ số trên trang là dữ liệu mẫu vì form FY26-27 chưa có số liệu. Dòng có ⚠ là khoản mục kế toán chưa tách.</li>
        </ul>
      </details>
    </DashboardShell>
  );
}
