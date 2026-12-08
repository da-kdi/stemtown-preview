/**
 * Lịch tour B2B – tầng QUY TẮC NGHIỆP VỤ và CHỈ SỐ (bản v2 đã ghép vào dashboard).
 * Giao diện không tự tính KPI: mọi tổng hợp đi qua các hàm thuần ở file này.
 * Ngày luôn là chuỗi "yyyy-MM-dd" (so sánh chuỗi = so sánh thời gian).
 */
import { addDays, mondayOf, weekdayIdx } from "@/features/stemtown/lib/tour-rules";
import type { RawRow } from "@/features/stemtown/lib/tour-b2b-raw";

/* ====================================================================== */
/* 1. QUY TẮC (business-rule layer)                                        */
/* ====================================================================== */

export const RULES = {
  capacity: {
    perSession: 300,
    tolerancePct: 10,
    /** Thứ trong tuần theo getDay(): 1 = T2 ... 6 = T7, 0 = CN. */
    openDays: [1, 2, 3, 4, 5, 6],
    sessions: {
      S: { from: 480, to: 720, label: "Sáng 08:00–12:00" },
      C: { from: 780, to: 1020, label: "Chiều 13:00–17:00" },
    },
    minOverlapMin: 60,
    defaultDurationMin: 180,
  },
  acceptance: { trackFrom: "2026-09-01" },
  freshness: { staleAfterDays: 7 },
  priceSegments: [
    { max: 149999, label: "Dưới 150.000" },
    { max: 199999, label: "150.000–199.000" },
    { max: 249999, label: "200.000–249.000" },
    { max: 299999, label: "250.000–299.000" },
    { max: Infinity, label: "Từ 300.000" },
  ],
  contractStatus: [
    { group: "Đã chốt", re: /done|đã cọc|đã chốt|confirm|xác nhận/ },
    { group: "Đang làm HĐ", re: /process|review|hợp đồng|hđ/ },
  ],
  levels: ["Mầm non", "Tiểu học", "THCS", "THPT", "Liên cấp", "Khác (SV, CBQL)", "Chưa rõ cấp học"],
  /** #6AAEF4 → #2C8FF9 → #1C4C97 → #0B2A5B rồi các mức xám (đã kiểm tra bảng màu). */
  levelColors: ["#6AAEF4", "#2C8FF9", "#1C4C97", "#0B2A5B", "#8C9199", "#A9B1BB", "#C5CBD3"],
  facilityBlock: /bảo trì|team ?building|pccc|khám|nghỉ/i,
  english: /tiếng anh|english|full ta/,
} as const;

export type Cfg = { cap: number; tol: number; track: string; days: number[] };
export const DEFAULT_CFG: Cfg = {
  cap: RULES.capacity.perSession,
  tol: RULES.capacity.tolerancePct,
  track: RULES.acceptance.trackFrom,
  days: [...RULES.capacity.openDays],
};

/* ---------- tiện ích ngày / số ---------- */
const pad = (n: number) => String(n).padStart(2, "0");
const nf1 = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat("vi-VN");
export const money = (v: number | null | undefined): string =>
  v == null || !isFinite(v) ? "—" : Math.abs(v) >= 1e9 ? `${nf2.format(v / 1e9)} tỷ` : Math.abs(v) >= 1e6 ? `${nf1.format(v / 1e6)} tr` : nf0.format(Math.round(v));
export const pct = (v: number | null | undefined): string => (v == null || !isFinite(v) ? "—" : `${Math.round(v * 100)}%`);

/** Thứ theo getDay(): 0 = CN. */
export const jsDay = (s: string) => (weekdayIdx(s) + 1) % 7;
export const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;
export const dmy = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
export const dmShort = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const mkDate = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
};
const msOf = (s: string) => {
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
};
export const dayDiff = (a: string, b: string) => Math.round((msOf(b) - msOf(a)) / 864e5);
export const lastDay = (y: number, m1: number) => mkDate(y, m1, new Date(Date.UTC(y, m1, 0)).getUTCDate());
export const fyOf = (s: string) => (Number(s.slice(5, 7)) >= 7 ? Number(s.slice(0, 4)) : Number(s.slice(0, 4)) - 1);
export const sum = <T,>(a: T[], f: (t: T) => number | null | undefined) => a.reduce((s, t) => s + (f(t) || 0), 0);

/* ====================================================================== */
/* 2. DOMAIN – chuẩn hóa từng dòng, ghi nhận vấn đề dữ liệu                */
/* ====================================================================== */

export type Group = "Đã chốt" | "Đang làm HĐ" | "Chưa cập nhật";
export type B2BTour = {
  row: number | string;
  ten: string;
  sk: string;
  date: string | null;
  ngayTxt: string;
  hint: [number, number, number] | null;
  gio: string;
  S: boolean;
  C: boolean;
  excl: boolean;
  kind: "tour" | "block" | "event";
  hs: number;
  tt: number | null;
  khoi: string;
  lv: string | null;
  an: boolean;
  xe: string;
  sale: string;
  ac: string;
  kv: string;
  yte: boolean;
  anh: boolean;
  tiendo: string;
  td: Group;
  gia: number | null;
  free: boolean;
  seg: string | null;
  dtdk: number | null;
  dtnt: number | null;
  notes: string[];
  en: boolean;
};
export type DQ = { row: number | string; t: string };

function num(v: unknown): number | null {
  if (v == null || v === "" || typeof v === "boolean") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  const s = String(v).trim().replace(/\s/g, "");
  if (!/^-?[\d.,]+$/.test(s)) return null;
  const n = /^\d{1,3}(\.\d{3})+$/.test(s) ? +s.replace(/\./g, "") : +s.replace(/,/g, "");
  return isFinite(n) ? n : null;
}
function ymd(v: unknown): [number, number, number] | null {
  if (typeof v !== "string") return null;
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return [+m[1]!, +m[2]!, +m[3]!];
  m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(v);
  return m ? [+m[3]!, +m[2]!, +m[1]!] : null;
}
function times(t: string): number[] {
  const o: number[] = [];
  const re = /(\d{1,2})\s*(?:[:h;]\s*(\d{2}))?(?::\d{2})?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    let h = +m[1]!;
    if (h > 23) continue;
    if (h < 7) h += 12;
    o.push(h * 60 + (m[2] ? +m[2] : 0));
  }
  return o;
}

/** Buổi mà một tour chiếm: ở trong buổi từ 60 phút trở lên; "Full" chiếm cả hai; chỉ có giờ bắt đầu -> 3 tiếng. */
export function sessionsOf(gio: unknown, ngayTxt: unknown): { S: boolean; C: boolean; block: boolean } {
  const g = String(gio ?? "").toLowerCase();
  const nt = String(ngayTxt ?? "").toLowerCase();
  const R = RULES.capacity;
  const block = /block|blolk/.test(`${g} ${nt}`);
  let S = false;
  let C = false;
  if (/full|cả ngày|sáng chiều|sáng\s*-\s*chiều/.test(g)) S = C = true;
  else {
    const ts = times(g);
    if (ts.length) {
      const st = ts[0]!;
      let en = ts.length > 1 ? Math.max(...ts.slice(1)) : st + R.defaultDurationMin;
      if (en <= st) en += 720;
      const ov = (s: "S" | "C") => Math.max(0, Math.min(en, R.sessions[s].to) - Math.max(st, R.sessions[s].from));
      S = st < 720 && (ov("S") >= R.minOverlapMin || en <= 720);
      C = st >= 720 || ov("C") >= R.minOverlapMin;
      if (!S && !C) {
        S = st < 720;
        C = !S;
      }
    } else if (/sáng/.test(g)) S = true;
    else if (/chiều/.test(g)) C = true;
    else S = C = true;
  }
  if (block && /sáng/.test(nt)) S = true;
  if (block && /chiều/.test(nt)) C = true;
  return { S, C, block };
}

export function contractGroup(s: unknown): Group {
  const t = String(s || "").toLowerCase();
  if (!t) return "Chưa cập nhật";
  for (const r of RULES.contractStatus) if (r.re.test(t)) return r.group as Group;
  return "Chưa cập nhật";
}

/** Cấp học: từ cột Khối lớp; nếu trống thì suy từ tên trường (inf = true). */
export function levelOf(khoi: unknown, ten: string): { lv: string; inf: boolean } {
  const L = new Set<string>();
  const k = String(khoi ?? "").toLowerCase();
  const g = (n: number) => (n <= 5 ? "Tiểu học" : n <= 9 ? "THCS" : n <= 12 ? "THPT" : null);
  if (typeof khoi === "number" && khoi >= 1 && khoi <= 12) L.add(g(khoi)!);
  if (/lá|mầm|\bmn\b|chồi|nhà trẻ/.test(k)) L.add("Mầm non");
  if (/tih|tiểu học/.test(k)) L.add("Tiểu học");
  if (/thcs/.test(k)) L.add("THCS");
  if (/thpt/.test(k)) L.add("THPT");
  for (const m of k.matchAll(/(?:k|lớp)\s*(\d{1,2})(?:\s*[-–]\s*k?\s*(\d{1,2}))?/g)) {
    const a = +m[1]!;
    const b = m[2] ? +m[2] : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b); n++) {
      const x = g(n);
      if (x) L.add(x);
    }
  }
  if (L.size) return { lv: L.size > 1 ? "Liên cấp" : [...L][0]!, inf: false };
  const n = ten.toLowerCase();
  if (/\bsv\b|cbql|cao đẳng|đại học/.test(`${k} ${n}`)) return { lv: "Khác (SV, CBQL)", inf: !/\bsv\b|cbql/.test(k) };
  if (/primary/.test(n) && /secondary/.test(n)) return { lv: "Liên cấp", inf: true };
  if (/primary/.test(n)) return { lv: "Tiểu học", inf: true };
  if (/secondary/.test(n)) return { lv: "THCS", inf: true };
  if (/high school/.test(n)) return { lv: "THPT", inf: true };
  if (/mầm non|preschool|kinder|montessori|\bmn\b|kid/.test(n)) return { lv: "Mầm non", inf: true };
  if (/tiểu học|\btih\b/.test(n) && /thcs|trung học/.test(n)) return { lv: "Liên cấp", inf: true };
  if (/tiểu học|\btih\b/.test(n)) return { lv: "Tiểu học", inf: true };
  if (/thcs/.test(n)) return { lv: "THCS", inf: true };
  if (/thpt/.test(n)) return { lv: "THPT", inf: true };
  return { lv: "Chưa rõ cấp học", inf: true };
}

export const segOf = (g: number | null): string | null => (g == null ? null : RULES.priceSegments.find((s) => g <= s.max)!.label);
const schoolKey = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Chuẩn hóa từng dòng; mọi chỗ tự sửa đều ghi vào `dq` (file gốc không bị sửa). */
export function normalize(rows: RawRow[], today: string): { tours: B2BTour[]; dq: DQ[] } {
  const out: B2BTour[] = [];
  const dq: DQ[] = [];
  let prev: string | null = null;
  let inferred = 0;
  let unknown = 0;
  for (const a of rows) {
    const o: Record<string, unknown> = {};
    ["row", "A", "thang", "ngay", "gio", "hs", "tt", "khoi", "an", "xe", "note1", "gv", "pt", "lh", "ten", "kv", "sale", "yte", "anh", "tiendo", "gia", "dttt", "dtdk", "note2", "ac"].forEach((k, i) => (o[k] = a[i] ?? null));
    const rowNo = (o.row as number | string) ?? "—";
    const flag = (t: string) => dq.push({ row: rowNo, t });
    const ten = String(o.ten ?? "").trim();
    const hint = ymd(typeof o.thang === "string" ? o.thang : null);
    let d = ymd(typeof o.ngay === "string" ? o.ngay : null);
    const ngayTxt = typeof o.ngay === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(o.ngay) ? o.ngay : "";
    if (d) {
      const orig = d.slice() as [number, number, number];
      if (d[0] < 2020 || d[0] > 2030) d[0] = hint ? hint[0] : prev ? +prev.slice(0, 4) : +today.slice(0, 4);
      else if (hint && d[1] === hint[1] && d[0] !== hint[0]) {
        const c1 = msOf(mkDate(d[0], d[1], d[2]));
        const c2 = msOf(mkDate(hint[0], d[1], d[2]));
        const ref = prev ? msOf(prev) : msOf(mkDate(hint[0], hint[1], 15));
        if (Math.abs(c2 - ref) < Math.abs(c1 - ref)) d = [hint[0], d[1], d[2]];
        else flag(`Cột Tháng (${pad(hint[1])}/${hint[0]}) lệch năm với ngày ${pad(orig[2])}/${pad(orig[1])}/${orig[0]}; dashboard giữ theo ngày tham quan.`);
      }
      if (d[0] !== orig[0]) flag(`Ngày ghi ${pad(orig[2])}/${pad(orig[1])}/${orig[0]} lệch năm so với cột Tháng; dashboard dùng ${pad(d[2])}/${pad(d[1])}/${d[0]}.`);
    }
    const date = d ? mkDate(d[0], d[1], d[2]) : null;
    if (date) prev = date;
    const sl = sessionsOf(o.gio, ngayTxt);
    let hs = num(o.hs);
    const hsTxt = hs == null && o.hs != null ? String(o.hs) : "";
    if (hs == null && num(o.A) != null) {
      hs = num(o.A);
      flag(`SL HS nằm ở cột A (${hs}) thay vì cột "SL HS"; dashboard dùng ${hs}.`);
    }
    const kind: B2BTour["kind"] = hs != null ? "tour" : sl.block || RULES.facilityBlock.test(`${ten} ${o.gio ?? ""} ${hsTxt}`) ? "block" : "event";
    const free = /miễn phí|free/i.test(String(o.gia ?? ""));
    const gia = free ? 0 : num(o.gia);
    let dtdk = num(o.dtdk);
    if (kind === "tour") {
      if (!((dtdk ?? 0) > 0) && (gia ?? 0) > 0 && (hs ?? 0) > 0) {
        dtdk = gia! * hs!;
        flag(`${ten}: ô "Doanh thu dự kiến" trống; dashboard tính Giá vé × SL HS = ${money(dtdk)}.`);
      }
      if (gia == null && !free) flag(`${ten}: chưa có giá vé.`);
    }
    const tt = num(o.tt);
    let dtnt: number | null = null;
    if (tt != null && kind === "tour") {
      const u = num(o.dttt);
      dtnt = (u ?? 0) > 0 ? u : gia != null ? gia * tt : null;
      if (!((u ?? 0) > 0) && (gia ?? 0) > 0) flag(`${ten}: có ${tt} HS điểm danh nhưng ô "DT THỰC TẾ" trống; dashboard tính ${tt} × ${nf0.format(gia!)} = ${money(dtnt)}.`);
    }
    if (!date && (ten || hs)) flag(`${ten || "(không tên)"}: ngày tham quan "${String(o.ngay ?? "trống").replace(/\n/g, " ")}" chưa chốt.`);
    const lv = kind === "tour" ? levelOf(o.khoi, ten) : { lv: null as string | null, inf: false };
    if (kind === "tour") {
      if (lv.inf && lv.lv !== "Chưa rõ cấp học") inferred++;
      if (lv.lv === "Chưa rõ cấp học") unknown++;
    }
    const notes = [o.note1, o.note2].filter((x) => x != null && String(x).trim() && String(x).trim() !== String(o.gio ?? "").trim()).map((x) => String(x).trim());
    const all = `${ten} ${notes.join(" ")}`.toLowerCase();
    out.push({
      row: rowNo,
      ten: ten || (kind === "block" ? hsTxt || "Block vận hành" : "(không tên)"),
      sk: schoolKey(ten),
      date,
      ngayTxt,
      hint,
      gio: String(o.gio ?? "").replace(/\n/g, " ").trim(),
      S: sl.S,
      C: sl.C,
      excl: sl.block,
      kind,
      hs: kind === "tour" ? hs! : 0,
      tt,
      khoi: o.khoi == null ? "" : typeof o.khoi === "number" ? `Khối ${o.khoi}` : String(o.khoi),
      lv: lv.lv,
      an: !!(o.an && String(o.an).trim()) || /ăn trưa/.test(all),
      xe: o.xe ? String(o.xe) : "",
      sale: String(o.sale ?? "").trim() || "(Chưa gán)",
      ac: String(o.ac ?? "").trim(),
      kv: o.kv == null ? "" : typeof o.kv === "number" ? `Q${o.kv}` : String(o.kv),
      yte: o.yte === true,
      anh: o.anh === true,
      tiendo: String(o.tiendo ?? "").trim(),
      td: contractGroup(o.tiendo),
      gia,
      free,
      seg: kind === "tour" && !free ? segOf(gia) : null,
      dtdk: kind === "tour" ? dtdk : null,
      dtnt,
      notes,
      en: RULES.english.test(all),
    });
  }
  if (inferred) dq.push({ row: "—", t: `${inferred} tour không ghi "Khối lớp"; cấp học được suy ra từ tên trường.` });
  if (unknown) dq.push({ row: "—", t: `${unknown} tour không ghi Khối lớp và tên không cho biết cấp học (thường là đoàn qua công ty du lịch), xếp vào "Chưa rõ cấp học". Sales nên bổ sung cột Khối lớp.` });
  return { tours: out, dq };
}

/* ====================================================================== */
/* 3. METRICS – sức chứa, KPI, xu hướng, hợp tác                           */
/* ====================================================================== */

export type Status = "nodate" | "up" | "nt" | "chont" | "old";
export const statusOf = (t: B2BTour, today: string, cfg: Cfg): Status =>
  !t.date ? "nodate" : t.date < today ? (t.tt != null ? "nt" : t.date >= cfg.track ? "chont" : "old") : "up";

type SesRaw = { hs: number; excl: boolean; it: B2BTour[] };
export type CapMap = Map<string, { S: SesRaw; C: SesRaw }>;
export type SesLevel = "empty" | "low" | "mid" | "full" | "over" | "blk";
export type SesInfo = SesRaw & { open: boolean; used: number; left: number; lvl: SesLevel; conf: boolean };

/** Sức chứa dùng chung: luôn tính MỌI tour, không lọc theo Sale / cấp học. */
export function buildCap(tours: B2BTour[]): CapMap {
  const C: CapMap = new Map();
  const get = (k: string) => {
    let c = C.get(k);
    if (!c) {
      c = { S: { hs: 0, excl: false, it: [] }, C: { hs: 0, excl: false, it: [] } };
      C.set(k, c);
    }
    return c;
  };
  for (const t of tours) {
    if (!t.date) continue;
    const c = get(t.date);
    for (const s of ["S", "C"] as const)
      if (t[s]) {
        c[s].it.push(t);
        if (t.kind === "tour") c[s].hs += t.hs || 0;
        if (t.excl) c[s].excl = true;
      }
  }
  return C;
}

export function sesInfo(cap: CapMap, cfg: Cfg, date: string, s: "S" | "C"): SesInfo {
  const x = cap.get(date)?.[s] ?? { hs: 0, excl: false, it: [] };
  const open = cfg.days.includes(jsDay(date));
  const used = x.excl ? cfg.cap : x.hs;
  const left = Math.max(0, cfg.cap - used);
  const lvl: SesLevel = x.excl ? "blk" : x.hs > cfg.cap * (1 + cfg.tol / 100) ? "over" : x.hs >= cfg.cap ? "full" : x.hs >= cfg.cap / 2 ? "mid" : x.hs > 0 ? "low" : "empty";
  const conf = x.excl && x.it.length > 1 && x.it.some((i) => i.kind === "tour");
  return { ...x, open: open || x.it.length > 0, used, left, lvl, conf };
}

export type CapSum = { n: number; util: number | null; empty: number; part: number; full: number; over: number; conf: number };
export function capSummary(cap: CapMap, cfg: Cfg, P: [string, string], today: string): CapSum {
  let n = 0;
  let used = 0;
  let empty = 0;
  let part = 0;
  let full = 0;
  let over = 0;
  let conf = 0;
  for (let d = P[0]; d <= P[1]; d = addDays(d, 1))
    for (const s of ["S", "C"] as const) {
      const x = sesInfo(cap, cfg, d, s);
      if (!x.open) continue;
      n++;
      used += Math.min(x.used, cfg.cap);
      if (x.lvl === "over") over++;
      if (x.conf) conf++;
      if (d >= today) {
        if (x.lvl === "empty") empty++;
        else if (x.left > 0) part++;
        else full++;
      }
    }
  return { n, util: n ? used / (n * cfg.cap) : null, empty, part, full, over, conf };
}

export type Kpi = { n: number; schools: number; hs: number; dk: number; ntN: number; nt: number; ntDk: number; tt: number; ttHs: number };
export function kpi(rows: B2BTour[]): Kpi {
  const nt = rows.filter((t) => t.tt != null);
  return {
    n: rows.length,
    schools: new Set(rows.map((t) => t.sk)).size,
    hs: sum(rows, (t) => t.hs),
    dk: sum(rows, (t) => t.dtdk),
    ntN: nt.length,
    nt: sum(nt, (t) => t.dtnt),
    ntDk: sum(nt, (t) => t.dtdk),
    tt: sum(nt, (t) => t.tt),
    ttHs: sum(nt, (t) => t.hs),
  };
}

/* ---------- kỳ xem & bộ lọc ---------- */
export type PeriodKey = "next30" | "thisM" | "nextM" | "next90" | "last30" | "fy" | "custom" | "all";
export const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: "next30", label: "30 ngày tới" },
  { key: "thisM", label: "Tháng này" },
  { key: "nextM", label: "Tháng sau" },
  { key: "next90", label: "90 ngày tới" },
  { key: "last30", label: "30 ngày qua" },
  { key: "fy", label: "Năm tài chính hiện tại" },
  { key: "all", label: "Toàn bộ dữ liệu" },
  { key: "custom", label: "Tùy chọn" },
];
export function periodOf(p: PeriodKey, today: string, tours: B2BTour[], custom?: { from: string; to: string }): [string, string] {
  const y = +today.slice(0, 4);
  const m = +today.slice(5, 7);
  switch (p) {
    case "next30": return [today, addDays(today, 29)];
    case "next90": return [today, addDays(today, 89)];
    case "last30": return [addDays(today, -30), addDays(today, -1)];
    case "thisM": return [mkDate(y, m, 1), lastDay(y, m)];
    case "nextM": return [mkDate(y, m + 1, 1), lastDay(y, m + 1)];
    case "fy": { const f = fyOf(today); return [`${f}-07-01`, `${f + 1}-06-30`]; }
    case "all": {
      const ds = tours.filter((t) => t.date).map((t) => t.date!).sort();
      return ds.length ? [ds[0]!, ds[ds.length - 1]!] : [today, today];
    }
    default: return [custom?.from || today, custom?.to || addDays(today, 29)];
  }
}
export function prevPeriod(P: [string, string]): [string, string] {
  const days = dayDiff(P[0], P[1]) + 1;
  return [addDays(P[0], -days), addDays(P[0], -1)];
}
export const inP = (t: B2BTour, P: [string, string]) => !!t.date && t.date >= P[0] && t.date <= P[1];

export type Filters = { sale: string; level: string; school: string; seg: string; q: string };
export const EMPTY_FILTERS: Filters = { sale: "", level: "", school: "", seg: "", q: "" };
export const dimOk = (t: B2BTour, f: Filters) => (!f.sale || t.sale === f.sale) && (!f.level || t.lv === f.level) && (!f.school || t.sk === f.school) && (!f.seg || t.seg === f.seg) && qOk(t, f.q);
/** Chuẩn hoá để tìm kiếm: không phân biệt hoa/thường, dấu tiếng Việt, khoảng trắng thừa. */
const fold = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().replace(/\s+/g, " ").trim();
export const qOk = (t: B2BTour, q: string) => {
  const k = fold(q);
  return !k || fold(`${t.ten} ${t.sale} ${t.ac} ${t.notes.join(" ")} ${t.khoi}`).includes(k);
};
export const onlyTours = (tours: B2BTour[]) => tours.filter((t) => t.kind === "tour");

/* ---------- việc cần xử lý ---------- */
export type TodoCounts = { chont: number; upnc: number; nodate: number; over: number; conf: number };
export function todoOf(tours: B2BTour[], rows: B2BTour[], cs: CapSum, f: Filters, today: string, cfg: Cfg): TodoCounts {
  const T = tours.filter((t) => t.kind === "tour" && dimOk(t, f));
  return {
    chont: T.filter((t) => statusOf(t, today, cfg) === "chont").length,
    upnc: rows.filter((t) => statusOf(t, today, cfg) === "up" && t.td !== "Đã chốt").length,
    nodate: T.filter((t) => !t.date).length,
    over: cs.over,
    conf: cs.conf,
  };
}

/* ---------- nhóm & biểu đồ cơ cấu ---------- */
export function group<T>(rows: T[], f: (t: T) => string | null, val: (t: T) => number): Map<string, number> {
  const g = new Map<string, number>();
  for (const t of rows) {
    const k = f(t);
    if (k == null) continue;
    g.set(k, (g.get(k) || 0) + val(t));
  }
  return g;
}
export type LevelRow = { l: string; c: string; dk: number; hs: number; n: number };
export function byLevel(rows: B2BTour[]): { list: LevelRow[]; total: number } {
  const dk = group(rows, (t) => t.lv, (t) => t.dtdk || 0);
  const hs = group(rows, (t) => t.lv, (t) => t.hs);
  const n = group(rows, (t) => t.lv, () => 1);
  const list = RULES.levels.map((l, i) => ({ l, c: RULES.levelColors[i]!, dk: dk.get(l) || 0, hs: hs.get(l) || 0, n: n.get(l) || 0 })).filter((x) => x.n);
  return { list, total: [...dk.values()].reduce((a, b) => a + b, 0) };
}
export type SegRow = { label: string; n: number; hs: number; dk: number };
export function bySegment(rows: B2BTour[]): { list: SegRow[]; free: number } {
  const r = rows.filter((t) => t.seg);
  const n = group(r, (t) => t.seg, () => 1);
  const hs = group(r, (t) => t.seg, (t) => t.hs);
  const dk = group(r, (t) => t.seg, (t) => t.dtdk || 0);
  const list = RULES.priceSegments.map((s) => s.label).filter((l) => n.get(l)).map((label) => ({ label, n: n.get(label)!, hs: hs.get(label) || 0, dk: dk.get(label) || 0 }));
  return { list, free: rows.filter((t) => t.free).length };
}
export type SchoolRow = { key: string; name: string; dk: number; hs: number; n: number };
export function topSchools(rows: B2BTour[], top: number): SchoolRow[] {
  const g = new Map<string, SchoolRow>();
  for (const t of rows) {
    const s = g.get(t.sk) || { key: t.sk, name: t.ten, dk: 0, hs: 0, n: 0 };
    s.dk += t.dtdk || 0;
    s.hs += t.hs || 0;
    s.n++;
    g.set(t.sk, s);
  }
  return [...g.values()].sort((a, b) => b.dk - a.dk || a.name.localeCompare(b.name, "vi")).slice(0, top);
}
export type SaleRow = { sale: string; n: number; hs: number; dk: number; nt: number; nc: number; ch: number };
export function bySale(rows: B2BTour[], today: string, cfg: Cfg): SaleRow[] {
  const g = new Map<string, B2BTour[]>();
  for (const t of rows) {
    const a = g.get(t.sale);
    if (a) a.push(t);
    else g.set(t.sale, [t]);
  }
  return [...g.entries()]
    .map(([sale, a]) => ({
      sale,
      n: a.length,
      hs: sum(a, (t) => t.hs),
      dk: sum(a, (t) => t.dtdk),
      nt: sum(a.filter((t) => t.tt != null), (t) => t.dtnt),
      nc: a.filter((t) => statusOf(t, today, cfg) === "up" && t.td !== "Đã chốt").length,
      ch: a.filter((t) => statusOf(t, today, cfg) === "chont").length,
    }))
    .sort((a, b) => b.dk - a.dk);
}

/* ---------- xu hướng theo năm tài chính ---------- */
export type Gran = "d" | "w" | "m" | "q";
export type Bucket = { a: string; b: string; l: string };
export function buckets(fy: number, gr: Gran): Bucket[] {
  const out: Bucket[] = [];
  if (gr === "q") {
    for (let i = 0; i < 4; i++) {
      const m0 = 6 + 3 * i;
      out.push({ a: mkDate(fy, m0 + 1, 1), b: lastDay(fy, m0 + 3), l: `Q${i + 1}` });
    }
  } else if (gr === "m") {
    for (let i = 0; i < 12; i++) {
      const m0 = 6 + i;
      const y = fy + Math.floor(m0 / 12);
      const m1 = (m0 % 12) + 1;
      out.push({ a: mkDate(y, m1, 1), b: lastDay(y, m1), l: `T${m1}` });
    }
  } else if (gr === "d") {
    let a = `${fy}-07-01`;
    const end = `${fy + 1}-06-30`;
    while (a <= end) {
      out.push({ a, b: a, l: dmShort(a) });
      a = addDays(a, 1);
    }
  } else {
    let a = mondayOf(`${fy}-07-01`);
    const end = `${fy + 1}-06-30`;
    while (a <= end) {
      out.push({ a, b: addDays(a, 6), l: dmShort(a) });
      a = addDays(a, 7);
    }
  }
  return out;
}
/** Các kỳ (ngày/tuần/tháng/quý) giao với khoảng ngày đang lọc, có thể trải nhiều năm tài chính. */
export function bucketsIn(range: [string, string], gr: Gran): Bucket[] {
  const out: Bucket[] = [];
  for (let y = fyOf(range[0]); y <= fyOf(range[1]); y++) out.push(...buckets(y, gr));
  return out.filter((b) => b.b >= range[0] && b.a <= range[1]);
}
export type TrendPoint = Bucket & { dk: number; nt: number | null; hs: number; tt: number | null; ut: number | null; n: number };
export function trend(rows: B2BTour[], fy: number, gr: Gran, cap: CapMap, cfg: Cfg, today: string, range?: [string, string] | null): TrendPoint[] {
  return (range ? bucketsIn(range, gr) : buckets(fy, gr)).map((b) => {
    const r = rows.filter((t) => t.date && t.date >= b.a && t.date <= b.b);
    const nt = r.filter((t) => t.tt != null);
    const past = b.a <= today && b.b >= cfg.track;
    return { ...b, dk: sum(r, (t) => t.dtdk), nt: past ? sum(nt, (t) => t.dtnt) : null, hs: sum(r, (t) => t.hs), tt: past ? sum(nt, (t) => t.tt) : null, ut: capSummary(cap, cfg, [b.a, b.b], today).util, n: r.length };
  });
}
export type CvaPoint = { l: string; hc: number; hn: number; hcNt: number };
export function cva(rows: B2BTour[], fy: number, gr: Gran = "m", range?: [string, string] | null): { pts: (CvaPoint & { a: string; b: string })[]; nT: number; tt: number; hs: number } {
  const T = rows.filter((t) => t.tt != null);
  const D = rows.filter((t) => t.date);
  const pts = (range ? bucketsIn(range, gr) : buckets(fy, gr)).map((b) => {
    const all = D.filter((t) => t.date! >= b.a && t.date! <= b.b);
    const nt = all.filter((t) => t.tt != null);
    // hc: mọi tour trong kỳ (kể cả chưa nghiệm thu); hcNt: chỉ tour đã nghiệm thu, để tính tỷ lệ nghiệm thu đúng mẫu.
    return { l: b.l, a: b.a, b: b.b, hc: sum(all, (t) => t.hs), hn: sum(nt, (t) => t.tt), hcNt: sum(nt, (t) => t.hs) };
  });
  return { pts, nT: T.length, tt: sum(T, (t) => t.tt), hs: sum(T, (t) => t.hs) };
}

/* ---------- số lần hợp tác (số ngày tour khác nhau của mỗi trường) ---------- */
export type CoopGran = "y" | "q" | "m";
export function coop(rows: B2BTour[], gr: CoopGran): { C: string[]; R: { k: string; name: string; tot: number; v: number[] }[] } {
  const lab = (d: string) => (gr === "y" ? d.slice(0, 4) : gr === "q" ? `${d.slice(0, 4)} Q${Math.floor((+d.slice(5, 7) - 1) / 3) + 1}` : `${+d.slice(5, 7)}/${d.slice(2, 4)}`);
  const ord = (d: string) => (gr === "y" ? +d.slice(0, 4) : gr === "q" ? +d.slice(0, 4) * 10 + Math.floor((+d.slice(5, 7) - 1) / 3) : +d.slice(0, 4) * 100 + +d.slice(5, 7));
  const cols = new Map<string, number>();
  const S = new Map<string, { name: string; ev: Map<string, Set<string>>; tot: Set<string> }>();
  for (const t of rows) {
    if (!t.date) continue;
    const c = lab(t.date);
    cols.set(c, ord(t.date));
    const s = S.get(t.sk) || { name: t.ten, ev: new Map(), tot: new Set() };
    const ev = s.ev.get(c) || new Set();
    ev.add(t.date);
    s.ev.set(c, ev);
    s.tot.add(t.date);
    S.set(t.sk, s);
  }
  const C = [...cols.entries()].sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  const R = [...S.entries()].map(([k, s]) => ({ k, name: s.name, tot: s.tot.size, v: C.map((c) => s.ev.get(c)?.size || 0) })).sort((a, b) => b.tot - a.tot || a.name.localeCompare(b.name, "vi"));
  return { C, R };
}

/* ---------- buổi còn trống ---------- */
export type FreeSlot = { d: string; s: "S" | "C"; left: number; hs: number };
export function freeSlots(cap: CapMap, cfg: Cfg, today: string, size: number | null, limit = 16): FreeSlot[] {
  const o: FreeSlot[] = [];
  const end = addDays(today, 120);
  for (let d = today; o.length < limit && d < end; d = addDays(d, 1))
    for (const s of ["S", "C"] as const) {
      const x = sesInfo(cap, cfg, d, s);
      if (!cfg.days.includes(jsDay(d)) || x.excl) continue;
      if (size ? x.left >= size : x.left >= cfg.cap / 2) o.push({ d, s, left: x.left, hs: x.hs });
    }
  return o.slice(0, limit);
}
