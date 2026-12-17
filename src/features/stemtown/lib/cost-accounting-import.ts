import * as XLSX from "xlsx";

import { FY_MONTHS, num, type CostData, type CostRow, type PhanLoai, type RevRow } from "./cost-data";

/* ================================================================== */
/* Import file kế toán: sheet Code (từ điển tên kế toán → code tài chính) */
/* + Data chi phí tổng + CCDC + CPTT + TSCĐ  →  cấu trúc chi phí theo   */
/* sheet Code (nhóm 1…9). Chỉ có số THỰC HIỆN; chưa có kế hoạch.          */
/* Quy tắc (chị chốt 17/12/2026):                                        */
/*  - 7.1 / 7.2 chỉ lấy từ CCDC, CPTT, TSCĐ; dòng 7.x ở sổ cái bị loại.   */
/*  - TSCĐ chỉ dùng cột tháng (tiêu đề là ngày), bỏ các cột TK/Note.      */
/* ================================================================== */

export type AcctOptions = {
  /** Khớp cột "Tên công trình" (sổ cái) và "Chi nhánh" (CCDC, CPTT, TSCĐ). */
  khuVuc: string;
  /** Cột DATA của sổ cái: TC, QT hoặc ALL. */
  loaiData: "TC" | "QT" | "ALL";
  /** Cộng khoản không phải 7.x từ CCDC/CPTT/TSCĐ (có thể trùng sổ cái). */
  congNgoai7: boolean;
  /** Đảo dấu doanh thu trong sổ cái (khi Phát sinh ghi doanh thu là số âm). */
  daoDauDoanhThu: boolean;
};
export const ACCT_DEFAULTS: AcctOptions = { khuVuc: "TTTN", loaiData: "TC", congNgoai7: true, daoDauDoanhThu: false };

export type AcctUnmapped = { nguon: string; ten: string; so_tien: number; dong: number };
export type AcctResult = {
  data: CostData;
  leaves: number;
  months: number;
  warnings: string[];
  unmapped: AcctUnmapped[];
  /** Tổng chi phí từng tháng (kiểm tra nhanh). */
  tong: number[];
};

const nk = (s: unknown) => String(s ?? "").normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const CODE_COST = /^\d+(\.\d+){0,2}$/;
const CODE_REV = /^A\d$/;

/** Ngày (số serial Excel, Date, "dd/mm/yyyy", "yyyy-mm-dd", "T07.26") → chỉ số tháng FY (0..11) hoặc -1. */
function monthIdx(v: unknown): number {
  let y = 0;
  let m = 0;
  if (typeof v === "number" && v > 30000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400000));
    y = d.getUTCFullYear();
    m = d.getUTCMonth() + 1;
  } else if (v instanceof Date) {
    y = v.getFullYear();
    m = v.getMonth() + 1;
  } else if (typeof v === "string") {
    const s = v.trim();
    let r: RegExpExecArray | null;
    if ((r = /^T(\d{1,2})[./](\d{2,4})$/i.exec(s))) {
      m = Number(r[1]);
      y = Number(r[2]) < 100 ? 2000 + Number(r[2]) : Number(r[2]);
    } else if ((r = /^(\d{4})-(\d{1,2})/.exec(s))) {
      y = Number(r[1]);
      m = Number(r[2]);
    } else if ((r = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/.exec(s))) {
      m = Number(r[2]);
      y = Number(r[3]);
    }
  }
  if (!y || !m) return -1;
  const i = (y - 2026) * 12 + (m - 7);
  return i >= 0 && i < 12 ? i : -1;
}

type Grid = unknown[][];
const gridOf = (wb: XLSX.WorkBook, want: string): Grid | null => {
  const name = wb.SheetNames.find((n) => nk(n) === nk(want));
  const ws = name ? wb.Sheets[name] : undefined;
  return ws ? XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, range: 0 }) : null;
};
/** Dòng tiêu đề: dòng đầu (trong 12 dòng đầu) chứa đủ các nhãn. Trả về chỉ số cột theo từng nhãn. */
function findHeader(g: Grid, labels: string[]): { row: number; col: number[] } | null {
  for (let r = 0; r < Math.min(g.length, 12); r++) {
    const cells = (g[r] ?? []).map(nk);
    const col = labels.map((l) => cells.indexOf(nk(l)));
    if (col.every((c) => c >= 0)) return { row: r, col };
  }
  return null;
}

type Node = { code: string; name: string; level: number; own: "VC" | "FC" | null; parent: string | null; kids: string[] };

export async function parseAccountingFile(file: File, opt: AcctOptions, prevRev: RevRow[] = []): Promise<AcctResult> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const warnings: string[] = [];

  /* ---------- Sheet Code ---------- */
  const gc = gridOf(wb, "Code");
  if (!gc) throw new Error('File không có sheet "Code" (bảng mã tài chính).');
  // Từ điển: cột "CODE PLAN" (L) và cột tên kế toán ngay bên trái (K)
  let planR = -1;
  let planC = -1;
  gc.forEach((row, r) => row.forEach((c, i) => { if (planR < 0 && nk(c) === "code plan") (planR = r, (planC = i)); }));
  if (planC < 1) throw new Error('Sheet Code không có cột "CODE PLAN" (bảng mapping bên phải).');
  const name2code = new Map<string, string>();
  for (let r = planR + 1; r < gc.length; r++) {
    const n = nk(gc[r]?.[planC - 1]);
    const c = gc[r]?.[planC];
    if (n && c !== null && c !== undefined && String(c).trim() !== "") name2code.set(n, String(c).trim());
  }
  if (!name2code.size) throw new Error("Bảng CODE PLAN trống.");

  // Cấu trúc tài chính (bảng bên trái): cột STT (mã), Tên khoản mục, VC/FC
  let hr = -1;
  let nameC = -1;
  gc.forEach((row, r) => row.forEach((c, i) => { if (hr < 0 && nk(c) === "tên khoản mục") (hr = r, (nameC = i)); }));
  if (nameC < 1) throw new Error('Sheet Code không có cột "Tên khoản mục".');
  const nodes = new Map<string, Node>();
  const order: string[] = [];
  const revNames = new Map<string, string>();
  for (let r = hr + 1; r < gc.length; r++) {
    const row = gc[r] ?? [];
    const code = String(row[nameC - 1] ?? "").trim();
    const name = String(row[nameC] ?? "").trim();
    if (!code || !name) continue;
    if (CODE_REV.test(code)) { revNames.set(code, name); continue; }
    if (!CODE_COST.test(code)) continue;
    if (nodes.has(code)) continue;
    const e = String(row[nameC + 1] ?? "").trim().toUpperCase();
    const dot = code.lastIndexOf(".");
    nodes.set(code, { code, name, level: code.split(".").length, own: e === "VC" || e === "FC" ? e : null, parent: dot > 0 ? code.slice(0, dot) : null, kids: [] });
    order.push(code);
  }
  for (const c of order) {
    const n = nodes.get(c)!;
    if (n.parent && nodes.has(n.parent)) nodes.get(n.parent)!.kids.push(c);
  }
  const effCls = (c: string): "VC" | "FC" | null => {
    const n = nodes.get(c);
    return !n ? null : n.own ?? (n.parent ? effCls(n.parent) : null);
  };

  /* ---------- Cộng số theo (code, tháng) ---------- */
  const sum = new Map<string, number[]>();
  const add = (code: string, m: number, v: number) => {
    const a = sum.get(code) ?? Array.from({ length: 12 }, () => 0);
    a[m] = (a[m] ?? 0) + v;
    sum.set(code, a);
  };
  const hasLedger = Array.from({ length: 12 }, () => false);
  const unmapped: AcctUnmapped[] = [];
  const kv = nk(opt.khuVuc);
  let loai7 = 0;
  let noLedgerMonth = 0;

  // Sổ cái
  const gl = gridOf(wb, "Data chi phí tổng");
  if (!gl) throw new Error('File không có sheet "Data chi phí tổng".');
  const hl = findHeader(gl, ["Mã thống kê/doanh thu", "Phát sinh", "Kỳ kế toán"]);
  if (!hl) throw new Error('Sheet "Data chi phí tổng" thiếu cột "Mã thống kê/doanh thu", "Phát sinh" hoặc "Kỳ kế toán".');
  const [cName, cAmt, cPer] = hl.col as [number, number, number];
  const cSite = (gl[hl.row] ?? []).map(nk).indexOf("tên công trình");
  const cData = (gl[hl.row] ?? []).map(nk).indexOf("data");
  let ledgerRows = 0;
  for (let r = hl.row + 1; r < gl.length; r++) {
    const row = gl[r] ?? [];
    const m = monthIdx(row[cPer]);
    if (m < 0) continue;
    if (cSite >= 0 && kv && nk(row[cSite]) !== kv) continue;
    if (cData >= 0 && opt.loaiData !== "ALL" && nk(row[cData]) !== nk(opt.loaiData)) continue;
    hasLedger[m] = true;
    ledgerRows++;
    const amt = num(row[cAmt]) ?? 0;
    const nm = String(row[cName] ?? "").trim();
    const code = nm ? name2code.get(nk(nm)) : undefined;
    if (!code) {
      if (amt) unmapped.push({ nguon: "Sổ cái", ten: nm || "(trống)", so_tien: amt, dong: r + 1 });
      continue;
    }
    if (code.startsWith("7.")) { loai7 += amt; continue; } // 7.x chỉ lấy từ 3 sheet còn lại
    add(code, m, CODE_REV.test(code) && opt.daoDauDoanhThu ? -amt : amt);
  }
  if (!ledgerRows) throw new Error(`Sổ cái không có dòng nào của khu vực "${opt.khuVuc}" (DATA = ${opt.loaiData === "ALL" ? "tất cả" : opt.loaiData}) trong T07.26–T06.27.`);

  // CCDC / CPTT / TSCĐ: tên ở cột "Mã phí" (CPTT: "Mã chi phí"), chi nhánh, các cột có tiêu đề là ngày
  const alloc: [string, string][] = [["CCDC", "Mã phí"], ["CPTT", "Mã chi phí"], ["TSCĐ", "Mã phí"]];
  for (const [sheet, nameLabel] of alloc) {
    const g = gridOf(wb, sheet);
    if (!g) { warnings.push(`Không có sheet ${sheet} – bỏ qua.`); continue; }
    const h = findHeader(g, [nameLabel, "Chi nhánh"]);
    if (!h) { warnings.push(`Sheet ${sheet} thiếu cột "${nameLabel}" hoặc "Chi nhánh" – bỏ qua.`); continue; }
    const [cN, cB] = h.col as [number, number];
    const mcols = new Map<number, number>(); // tháng FY → cột
    (g[h.row] ?? []).forEach((cell, c) => {
      if (typeof cell !== "number") return; // chỉ tiêu đề dạng ngày; bỏ cột TK, Note, Mapping…
      const m = monthIdx(cell);
      if (m >= 0 && !mcols.has(m)) mcols.set(m, c);
    });
    for (let r = h.row + 1; r < g.length; r++) {
      const row = g[r] ?? [];
      const nm = String(row[cN] ?? "").trim();
      if (!nm || (kv && nk(row[cB]) !== kv)) continue;
      const code = name2code.get(nk(nm));
      for (const [m, c] of mcols) {
        const v = num(row[c]);
        if (!v) continue;
        if (!code) { unmapped.push({ nguon: sheet, ten: nm, so_tien: v, dong: r + 1 }); continue; }
        if (!hasLedger[m]) { noLedgerMonth++; continue; } // tháng chưa có sổ cái = chưa chốt
        if (code.startsWith("7.") || opt.congNgoai7) add(code, m, v);
      }
    }
  }

  /* ---------- Dựng CostRow theo cấu trúc sheet Code ---------- */
  const monthsOn = hasLedger.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  const direct = (code: string, m: number) => sum.get(code)?.[m] ?? 0;
  const hasDirect = (code: string) => monthsOn.some((m) => direct(code, m) !== 0);
  const cap1Name = (n: string) => n.replace(/^CHI PHÍ\s*\|\s*/i, "").trim();
  const sentence = (n: string) => n.charAt(0) + n.slice(1).toLowerCase();
  const cls = (code: string): PhanLoai | null => (effCls(code) === "VC" ? "Biến phí" : effCls(code) === "FC" ? "Định phí" : null);

  type Leaf = { cap1: string; cap2: string; cap3: string | null; cls: PhanLoai | null; codes: string[] };
  const leaves: Leaf[] = [];
  const label = (code: string) => `${code} ${nodes.get(code)!.name}`;
  for (const c1 of order.filter((c) => nodes.get(c)!.level === 1)) {
    const n1 = nodes.get(c1)!;
    const g = cap1Name(n1.name);
    if (!n1.kids.length) {
      leaves.push({ cap1: g, cap2: `${c1} ${sentence(g)}`, cap3: null, cls: cls(c1), codes: [c1] });
      continue;
    }
    if (hasDirect(c1)) leaves.push({ cap1: g, cap2: `${c1} Chưa phân loại chi tiết`, cap3: null, cls: cls(c1), codes: [c1] });
    for (const c2 of n1.kids) {
      const n2 = nodes.get(c2)!;
      if (!n2.kids.length) { leaves.push({ cap1: g, cap2: label(c2), cap3: null, cls: cls(c2), codes: [c2] }); continue; }
      if (hasDirect(c2)) leaves.push({ cap1: g, cap2: label(c2), cap3: `${c2} Chưa tách chi tiết`, cls: cls(c2), codes: [c2] });
      for (const c3 of n2.kids) leaves.push({ cap1: g, cap2: label(c2), cap3: label(c3), cls: cls(c3), codes: [c3] });
    }
  }
  if (!leaves.length) throw new Error("Không dựng được cấu trúc chi phí từ sheet Code.");

  const chiPhi: CostRow[] = [];
  const tong = Array.from({ length: 12 }, () => 0);
  for (const m of monthsOn) {
    const fm = FY_MONTHS[m]!;
    for (const lf of leaves) {
      const v = lf.codes.reduce((s, c) => s + direct(c, m), 0);
      tong[m] = (tong[m] ?? 0) + v;
      chiPhi.push({ thang: fm.thang, thu_tu: fm.thu_tu, cap1: lf.cap1, cap2: lf.cap2, cap3: lf.cap3, ghi_chu: null, phan_loai: lf.cls, ke_hoach: null, thuc_te: v });
    }
  }
  const old = new Map(prevRev.map((r) => [r.thu_tu, r]));
  const revCodes = [...revNames.keys()];
  const doanhThu: RevRow[] = FY_MONTHS.map((fm, i) => {
    const o = old.get(fm.thu_tu);
    const dt = hasLedger[i] ? revCodes.reduce((s, c) => s + direct(c, i), 0) : null;
    return { thang: fm.thang, thu_tu: fm.thu_tu, dt_ke_hoach: o?.dt_ke_hoach ?? null, dt_thuc_te: dt, vol_ke_hoach: o?.vol_ke_hoach ?? null, vol_thuc_te: o?.vol_thuc_te ?? null };
  });

  if (unmapped.length) {
    const byName = new Map<string, number>();
    for (const u of unmapped) byName.set(`${u.nguon}: ${u.ten}`, (byName.get(`${u.nguon}: ${u.ten}`) ?? 0) + u.so_tien);
    const top = [...byName.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 4).map(([k]) => `"${k}"`);
    warnings.push(`${byName.size} tên chưa có trong bảng CODE PLAN (có số nhưng không tính): ${top.join(", ")}${byName.size > 4 ? "…" : ""}.`);
  }
  if (loai7) warnings.push("Đã loại các dòng 7.x trong sổ cái (7.1 và 7.2 chỉ lấy từ CCDC, CPTT, TSCĐ).");
  if (noLedgerMonth) warnings.push(`${noLedgerMonth} ô phân bổ thuộc tháng chưa có sổ cái nên chưa tính.`);
  warnings.push("File này chưa có kế hoạch: cột Kế hoạch để trống.");
  return { data: { chiPhi, doanhThu }, leaves: leaves.length, months: monthsOn.length, warnings, unmapped, tong };
}
