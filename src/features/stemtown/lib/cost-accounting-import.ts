import * as XLSX from "xlsx";

import { FY_MONTHS, num, type CostData, type CostRow, type PhanLoai, type RevRow } from "./cost-data";

/* ================================================================== */
/* Import file kế toán: sheet Code (từ điển tên kế toán → code tài chính) */
/* + Data chi phí tổng + CCDC + CPTT + TSCĐ  →  cấu trúc chi phí theo   */
/* sheet Code (nhóm 1…9). Chỉ có số THỰC HIỆN; chưa có kế hoạch.          */
/* Quy tắc (chị chốt 17/12/2026):                                        */
/*  - 7.1 / 7.2 chỉ lấy từ CCDC, CPTT, TSCĐ; dòng 7.x ở Data chi phí tổng bị loại.   */
/*  - TSCĐ chỉ dùng cột tháng (tiêu đề là ngày), bỏ các cột TK/Note.      */
/* ================================================================== */

export type AcctOptions = {
  /** Khớp cột "Tên công trình" (Data chi phí tổng) và "Chi nhánh" (CCDC, CPTT, TSCĐ). */
  khuVuc: string;
  /** Cột DATA của Data chi phí tổng: TC, QT hoặc ALL. */
  loaiData: "TC" | "QT" | "ALL";
  /** Cộng khoản không phải 7.x từ CCDC/CPTT/TSCĐ (có thể trùng Data chi phí tổng). */
  congNgoai7: boolean;
  /** Đảo dấu doanh thu trong Data chi phí tổng (khi Phát sinh ghi doanh thu là số âm). */
  daoDauDoanhThu: boolean;
};
export const ACCT_DEFAULTS: AcctOptions = { khuVuc: "TTTN", loaiData: "TC", congNgoai7: true, daoDauDoanhThu: false };

export type AcctUnmapped = { nguon: string; ten: string; so_tien: number; dong: number };
/** Một sheet của file kế toán để xem ở "Dạng bảng": nguyên các cột của file + Code TC + trạng thái tính vào. */
export type AcctSheetView = { key: string; title: string; note: string; headers: string[]; right: boolean[]; rows: string[][] };
/** Một dòng của bảng kết quả cấu trúc (Code, tên, VC/FC, 12 tháng) kèm công thức mapping dạng chữ. */
export type AcctLine = { code: string; ten: string; level: number; cls: string; vals: (number | null)[]; formula: string };
export type AcctResult = {
  model: AcctModel;
  buf: ArrayBuffer;
  views: AcctSheetView[];
  lines: AcctLine[];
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

const serialLabel = (v: number) => {
  const d = new Date(Math.round((v - 25569) * 86400000));
  return `T${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCFullYear()).slice(2)}`;
};
const serialDate = (v: number) => {
  const d = new Date(Math.round((v - 25569) * 86400000));
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
};
const AMOUNT_HDR = /phát sinh|giá trị|nguyên giá|tiền|còn lại|hao mòn|phân bổ|khấu hao|số dư/i;
const DATE_HDR = /ngày|kỳ|date/i;
const fmtN = (v: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(v);

/** Chuyển một sheet của file thành bảng chữ: tiêu đề ngày → T07.26, ô ngày → dd/mm/yyyy, ô tiền có dấu chấm nghìn. */
function sheetView(key: string, title: string, note: string, g: Grid, hdrRow: number, extraHead: string[], extra: (r: number) => string[]): AcctSheetView {
  const hrow = g[hdrRow] ?? [];
  const cols: number[] = [];
  const headers: string[] = [];
  const kind: ("amt" | "date" | "txt")[] = [];
  hrow.forEach((h, c) => {
    const isSerial = typeof h === "number" && h > 30000 && h < 80000;
    const label = isSerial ? serialLabel(h) : String(h ?? "").replace(/\s+/g, " ").trim();
    if (!label) return;
    cols.push(c);
    headers.push(label);
    kind.push(isSerial || AMOUNT_HDR.test(label) ? "amt" : DATE_HDR.test(label) ? "date" : "txt");
  });
  const dates = (g as unknown as { dates?: Set<string> }).dates;
  // cột có ô định dạng ngày trong file gốc thì coi là cột ngày (trừ cột tiền / tiêu đề tháng)
  cols.forEach((c, k) => {
    if (kind[k] === "txt" && dates && g.some((_, r) => r > hdrRow && dates.has(`${r},${c}`))) kind[k] = "date";
  });
  headers.push(...extraHead); // cột thêm của dashboard đặt SAU các cột gốc để giữ nguyên thứ tự như Google Sheets
  const right = [...kind.map((k) => k === "amt"), ...extraHead.map(() => false)];
  const rows: string[][] = [];
  for (let r = hdrRow + 1; r < g.length; r++) {
    const row = g[r] ?? [];
    if (!cols.some((c) => row[c] !== null && row[c] !== undefined && row[c] !== "")) continue;
    rows.push([
      ...cols.map((c, k) => {
        const v = row[c];
        if (v === null || v === undefined || v === "") return "";
        if (typeof v === "number") {
          if ((kind[k] === "date" || dates?.has(`${r},${c}`)) && v > 20000 && v < 80000) return serialDate(v);
          return kind[k] === "amt" ? fmtN(v) : String(Math.round(v * 100) / 100);
        }
        return String(v).replace(/\s+/g, " ").trim();
      }),
      ...extra(r),
    ]);
  }
  return { key, title, note, headers, right, rows };
}

type Grid = unknown[][];
const gridOf = (wb: XLSX.WorkBook, want: string): Grid | null => {
  const name = wb.SheetNames.find((n) => nk(n) === nk(want));
  const ws = name ? wb.Sheets[name] : undefined;
  if (!ws) return null;
  const g = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, range: 0 });
  // sheet bắt đầu ở cột B trở đi: đệm để chỉ số cột trùng chữ cột Excel (A = 0)
  const c0 = ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).s.c : 0;
  const grid: Grid = c0 > 0 ? g.map((r) => [...Array.from({ length: c0 }, () => null), ...(r ?? [])]) : g;
  // ô có định dạng ngày trong file gốc (để hiển thị dd/mm/yyyy thay vì số)
  const dates = new Set<string>();
  for (const k of Object.keys(ws)) {
    if (k[0] === "!") continue;
    const c = ws[k] as XLSX.CellObject;
    if (c.t === "n" && c.z && XLSX.SSF.is_date(String(c.z))) {
      const a = XLSX.utils.decode_cell(k);
      dates.add(`${a.r},${a.c}`);
    }
  }
  (grid as unknown as { dates: Set<string> }).dates = dates;
  return grid;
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

type Node = { code: string; name: string; level: number; own: "VC" | "FC" | null; parent: string | null; kids: string[]; row: number };
const sheetNameOf = (wb: XLSX.WorkBook, want: string) => wb.SheetNames.find((n) => nk(n) === nk(want)) ?? want;
const colLetter = (i: number) => XLSX.utils.encode_col(i);
const maxCols = (g: Grid) => g.reduce((m, r) => Math.max(m, r?.length ?? 0), 1);

/* ---- Dữ liệu gốc đủ để dựng 2 sheet công thức (Cấu trúc CP, Map code) ---- */
export type SrcInfo = { sheet: string; hdr: number; nameCol: string; branchCol: string; lastCol: string; r1: number; r2: number; amtCol?: string; perCol?: string; dataCol?: string; siteCol?: string };
export type LedFact = { name: string; site: string; data: string; m: number; amt: number };
export type AllocFact = { src: 0 | 1 | 2; name: string; branch: string; vals: number[] };
export type AcctModel = {
  opt: AcctOptions;
  codeSheet: string;
  codeLay: { codeCol: string; nameCol: string; clsCol: string; kCol: string; lCol: string; r1: number; r2: number };
  nodes: Node[]; // theo thứ tự trong sheet Code
  rev: { code: string; name: string; row: number }[];
  kNames: { name: string; code: string }[];
  srcs: { led: SrcInfo; alloc: (SrcInfo | null)[] };
  led: LedFact[];
  alloc: AllocFact[];
};

export async function parseAccountingFile(file: File, opt: AcctOptions, prevRev: RevRow[] = []): Promise<AcctResult> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellNF: true });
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
  const revRows: { code: string; name: string; row: number }[] = [];
  for (let r = hr + 1; r < gc.length; r++) {
    const row = gc[r] ?? [];
    const code = String(row[nameC - 1] ?? "").trim();
    const name = String(row[nameC] ?? "").trim();
    if (!code || !name) continue;
    if (CODE_REV.test(code)) { revNames.set(code, name); revRows.push({ code, name, row: r + 1 }); continue; }
    if (!CODE_COST.test(code)) continue;
    if (nodes.has(code)) continue;
    const e = String(row[nameC + 1] ?? "").trim().toUpperCase();
    const dot = code.lastIndexOf(".");
    nodes.set(code, { code, name, level: code.split(".").length, own: e === "VC" || e === "FC" ? e : null, parent: dot > 0 ? code.slice(0, dot) : null, kids: [], row: r + 1 });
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

  // Nhãn / công thức mapping dạng chữ cho từng dòng (hiện ở "Dạng bảng")
  const nodeLabel = (c: string) => (nodes.has(c) ? `${c} ${nodes.get(c)!.name}` : revNames.has(c) ? `${c} ${revNames.get(c)}` : c);
  const ruleText = (nm: string, code?: string) =>
    !nm ? "(tên trống, không map được)" : code ? `CODE PLAN["${nm}"] → ${nodeLabel(code)}` : `CODE PLAN["${nm}"] → không có trong bảng`;
  const cnt = new Map<string, number[]>(); // tên chuẩn hóa → số dòng [Data chi phí tổng, CCDC, CPTT, TSCĐ]
  const bump = (nm: string, k: number) => {
    if (!nm) return;
    const a = cnt.get(nk(nm)) ?? [0, 0, 0, 0];
    a[k] = (a[k] ?? 0) + 1;
    cnt.set(nk(nm), a);
  };
  const seenNames = new Map<string, string>(); // tên chuẩn hóa → tên gốc
  const views: AcctSheetView[] = [];

  // Data chi phí tổng
  const gl = gridOf(wb, "Data chi phí tổng");
  if (!gl) throw new Error('File không có sheet "Data chi phí tổng".');
  const hl = findHeader(gl, ["Mã thống kê/doanh thu", "Phát sinh", "Kỳ kế toán"]);
  if (!hl) throw new Error('Sheet "Data chi phí tổng" thiếu cột "Mã thống kê/doanh thu", "Phát sinh" hoặc "Kỳ kế toán".');
  const [cName, cAmt, cPer] = hl.col as [number, number, number];
  const cSite = (gl[hl.row] ?? []).map(nk).indexOf("tên công trình");
  const cData = (gl[hl.row] ?? []).map(nk).indexOf("data");
  let ledgerRows = 0;
  const ledInfo = new Map<number, string[]>();
  const ledFacts: LedFact[] = [];
  for (let r = hl.row + 1; r < gl.length; r++) {
    const row = gl[r] ?? [];
    const nm = String(row[cName] ?? "").trim();
    const code = nm ? name2code.get(nk(nm)) : undefined;
    const m = monthIdx(row[cPer]);
    if (m >= 0) ledFacts.push({ name: String(row[cName] ?? ""), site: cSite >= 0 ? String(row[cSite] ?? "") : "", data: cData >= 0 ? String(row[cData] ?? "") : "", m, amt: num(row[cAmt]) ?? 0 });
    let status = "";
    if (m < 0) status = "Ngoài T07.26–T06.27";
    else if (cSite >= 0 && kv && nk(row[cSite]) !== kv) status = "Ngoài khu vực";
    else if (cData >= 0 && (opt.loaiData === "ALL" ? !String(row[cData] ?? "").trim() : nk(row[cData]) !== nk(opt.loaiData))) status = `Ngoài bộ lọc DATA (${opt.loaiData})`;
    else {
      hasLedger[m] = true;
      ledgerRows++;
      bump(nm, 0);
      if (nm) seenNames.set(nk(nm), nm);
      const amt = num(row[cAmt]) ?? 0;
      if (!code) {
        status = "Chưa map code";
        if (amt) unmapped.push({ nguon: "Data chi phí tổng", ten: nm || "(trống)", so_tien: amt, dong: r + 1 });
      } else if (code.startsWith("7.")) {
        status = "Loại (7.x chỉ lấy từ CCDC, CPTT, TSCĐ)";
        loai7 += amt;
      } else {
        status = "Có";
        add(code, m, CODE_REV.test(code) && opt.daoDauDoanhThu ? -amt : amt);
      }
    }
    ledInfo.set(r, [code ?? "", status, ruleText(nm, code)]);
  }
  if (!ledgerRows) throw new Error(`Data chi phí tổng không có dòng nào của khu vực "${opt.khuVuc}" (DATA = ${opt.loaiData === "ALL" ? "tất cả" : opt.loaiData}) trong T07.26–T06.27.`);
  views.push(
    sheetView("led", "Data chi phí tổng", "Nguyên sheet kế toán + Code TC, Tính vào, Công thức mapping (tra bảng CODE PLAN theo cột Mã thống kê/doanh thu).", gl, hl.row, ["Dòng", "Code TC", "Tính vào", "Công thức mapping"], (r) => [String(r + 1), ...(ledInfo.get(r) ?? ["", "", ""])]),
  );

  // CCDC / CPTT / TSCĐ: tên ở cột "Mã phí" (CPTT: "Mã chi phí"), chi nhánh, các cột có tiêu đề là ngày
  const alloc: [string, string, string][] = [["CCDC", "Mã phí", "ccdc"], ["CPTT", "Mã chi phí", "cptt"], ["TSCĐ", "Mã phí", "tscd"]];
  const allocFacts: AllocFact[] = [];
  const allocInfo: (SrcInfo | null)[] = [null, null, null];
  const allocPending: { sheet: string; key: string; g: Grid; hdr: number; info: Map<number, string[]> }[] = [];
  alloc.forEach(([sheet, nameLabel, key], si) => {
    const g = gridOf(wb, sheet);
    if (!g) { warnings.push(`Không có sheet ${sheet} – bỏ qua.`); return; }
    const h = findHeader(g, [nameLabel, "Chi nhánh"]);
    if (!h) { warnings.push(`Sheet ${sheet} thiếu cột "${nameLabel}" hoặc "Chi nhánh" – bỏ qua.`); return; }
    const [cN, cB] = h.col as [number, number];
    const mcols = new Map<number, number>(); // tháng FY → cột
    (g[h.row] ?? []).forEach((cell, c) => {
      if (typeof cell !== "number") return; // chỉ tiêu đề dạng ngày; bỏ cột TK, Note, Mapping…
      const m = monthIdx(cell);
      if (m >= 0 && !mcols.has(m)) mcols.set(m, c);
    });
    allocInfo[si] = { sheet: sheetNameOf(wb, sheet), hdr: h.row + 1, nameCol: colLetter(cN), branchCol: colLetter(cB), lastCol: colLetter(maxCols(g) - 1), r1: h.row + 2, r2: Math.max(g.length + 300, 1000) };
    const info = new Map<number, string[]>();
    for (let r = h.row + 1; r < g.length; r++) {
      const row = g[r] ?? [];
      const nm = String(row[cN] ?? "").trim();
      if (!nm) { info.set(r, ["", "", ""]); continue; }
      allocFacts.push({ src: si as 0 | 1 | 2, name: String(row[cN] ?? ""), branch: String(row[cB] ?? ""), vals: Array.from({ length: 12 }, (_, m) => (mcols.has(m) ? (num(row[mcols.get(m)!]) ?? 0) : 0)) });
      const code = name2code.get(nk(nm));
      if (kv && nk(row[cB]) !== kv) { info.set(r, [code ?? "", "Ngoài khu vực", ruleText(nm, code)]); continue; }
      bump(nm, si + 1);
      seenNames.set(nk(nm), nm);
      const st = !code ? "Chưa map code" : code.startsWith("7.") ? "Có (7.x)" : opt.congNgoai7 ? "Có" : "Không (đang tắt cộng khoản ngoài 7.x)";
      info.set(r, [code ?? "", st, ruleText(nm, code)]);
      for (const [m, c] of mcols) {
        const v = num(row[c]);
        if (!v) continue;
        if (!code) { unmapped.push({ nguon: sheet, ten: nm, so_tien: v, dong: r + 1 }); continue; }
        if (!hasLedger[m]) { noLedgerMonth++; continue; } // tháng chưa có Data chi phí tổng = chưa chốt
        if (code.startsWith("7.") || opt.congNgoai7) add(code, m, v);
      }
    }
    allocPending.push({ sheet, key, g, hdr: h.row, info });
  });
  for (const { sheet, key, g, hdr, info } of allocPending)
    views.push(sheetView(key, sheet, `Nguyên sheet kế toán + Code TC, Tính vào, Công thức mapping (tra bảng CODE PLAN theo cột "${sheet === "CPTT" ? "Mã chi phí" : "Mã phí"}"). Chỉ các cột tháng T07.26–T06.27 được cộng.`, g, hdr, ["Dòng", "Code TC", "Tính vào", "Công thức mapping"], (r) => [String(r + 1), ...(info.get(r) ?? ["", "", ""])]));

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

  /* ---------- Bảng kết quả (Code, tên, VC/FC, 12 tháng) + công thức mapping dạng chữ ---------- */
  const namesOf = (code: string) => [...name2code.entries()].filter(([, c]) => c === code).map(([n]) => seenNames.get(n) ?? n);
  const monthsArr = (f: (m: number) => number): (number | null)[] => Array.from({ length: 12 }, (_, m) => (hasLedger[m] ? f(m) : null));
  const totalOf = (code: string, m: number): number => direct(code, m) + (nodes.get(code)?.kids ?? []).reduce((s, k) => s + totalOf(k, m), 0);
  const lines: AcctLine[] = [];
  const src = (code: string) => (code.startsWith("7.") ? "chỉ CCDC + CPTT + TSCĐ" : "Data chi phí tổng + CCDC/CPTT/TSCĐ");
  const revList = [...revNames.entries()];
  for (const [c, n] of revList) {
    const nm = namesOf(c);
    lines.push({ code: c, ten: n, level: 1, cls: "", vals: monthsArr((m) => direct(c, m)), formula: nm.length ? `= Σ ${nm.join(" + ")} (Data chi phí tổng)` : "= (chưa có tên kế toán nào map về code này)" });
  }
  lines.push({ code: "", ten: "TỔNG DOANH THU", level: 0, cls: "", vals: monthsArr((m) => revCodes.reduce((t, c) => t + direct(c, m), 0)), formula: `= ${revCodes.join(" + ")}` });
  for (const c of order) {
    const n = nodes.get(c)!;
    const nm = namesOf(c);
    const own = nm.length ? `Σ ${nm.join(" + ")} (${src(c)})` : "";
    const kids = n.kids.length ? `${n.kids.join(" + ")}` : "";
    const formula = n.kids.length ? `= ${[kids, own && `trực tiếp: ${own}`].filter(Boolean).join(" + ")}` : own ? `= ${own}` : "= (chưa có tên kế toán nào map về code này)";
    lines.push({ code: c, ten: n.level === 1 ? cap1Name(n.name) : n.name, level: n.level, cls: effCls(c) ?? "", vals: monthsArr((m) => totalOf(c, m)), formula });
  }
  const top = order.filter((c) => nodes.get(c)!.level === 1);
  lines.push({ code: "", ten: "TỔNG CHI PHÍ", level: 0, cls: "", vals: monthsArr((m) => top.reduce((t, c) => t + totalOf(c, m), 0)), formula: `= ${top.join(" + ")}` });
  lines.push({ code: "", ten: "DOANH THU − CHI PHÍ", level: 0, cls: "", vals: monthsArr((m) => revCodes.reduce((t, c) => t + direct(c, m), 0) - top.reduce((t, c) => t + totalOf(c, m), 0)), formula: "= TỔNG DOANH THU − TỔNG CHI PHÍ" });

  // Bảng mapping: từng tên kế toán → code + số dòng xuất hiện ở mỗi nguồn
  const mapRows: string[][] = [];
  const done = new Set<string>();
  const pushMap = (key: string, nm: string) => {
    const c = name2code.get(key);
    const k = cnt.get(key) ?? [0, 0, 0, 0];
    const label = c ? nodeLabel(c) : "";
    mapRows.push([nm, c ?? "", label.slice((c ?? "").length).trim(), c ? (nodes.has(c) ? (effCls(c) ?? "") : "") : "", c ? (c.startsWith("7.") ? "Chỉ CCDC, CPTT, TSCĐ" : "Data chi phí tổng + CCDC/CPTT/TSCĐ") : "Chưa có trong bảng CODE PLAN", ...k.map(String)]);
    done.add(key);
  };
  for (let r = planR + 1; r < gc.length; r++) {
    const raw = String(gc[r]?.[planC - 1] ?? "").trim();
    const key = nk(raw);
    if (raw && name2code.has(key) && !done.has(key)) pushMap(key, raw);
  }
  for (const [key, nm] of seenNames) if (!done.has(key)) pushMap(key, nm);
  views.push({
    key: "map", title: "Mapping tên kế toán → code",
    note: "Bảng CODE PLAN do Tài chính đặt (sheet Code, cột K:L) và số dòng dữ liệu đang dùng từng tên. Dòng 'Chưa có trong bảng' là tên kế toán có trong dữ liệu nhưng chưa có code.",
    headers: ["Tên kế toán (Mã thống kê / Mã phí)", "Code TC", "Tên theo Tài chính", "VC/FC", "Nguồn được tính", "Dòng Data chi phí tổng", "Dòng CCDC", "Dòng CPTT", "Dòng TSCĐ"],
    right: [false, false, false, false, false, true, true, true, true], rows: mapRows,
  });

  if (unmapped.length) {
    const byName = new Map<string, number>();
    for (const u of unmapped) byName.set(`${u.nguon}: ${u.ten}`, (byName.get(`${u.nguon}: ${u.ten}`) ?? 0) + u.so_tien);
    const top = [...byName.entries()].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 4).map(([k]) => `"${k}"`);
    warnings.push(`${byName.size} tên chưa có trong bảng CODE PLAN (có số nhưng không tính): ${top.join(", ")}${byName.size > 4 ? "…" : ""}.`);
  }
  if (loai7) warnings.push("Đã loại các dòng 7.x trong Data chi phí tổng (7.1 và 7.2 chỉ lấy từ CCDC, CPTT, TSCĐ).");
  if (noLedgerMonth) warnings.push(`${noLedgerMonth} ô phân bổ thuộc tháng chưa có Data chi phí tổng nên chưa tính.`);
  warnings.push("File này chưa có kế hoạch: cột Kế hoạch để trống.");
  const kNames: { name: string; code: string }[] = [];
  const kSeen = new Set<string>();
  for (let r = planR + 1; r < gc.length; r++) {
    const raw = String(gc[r]?.[planC - 1] ?? "").trim();
    const code = gc[r]?.[planC];
    if (raw && code !== null && code !== undefined && String(code).trim() !== "" && !kSeen.has(raw.toLowerCase())) {
      kSeen.add(raw.toLowerCase());
      kNames.push({ name: raw, code: String(code).trim() });
    }
  }
  const model: AcctModel = {
    opt,
    codeSheet: sheetNameOf(wb, "Code"),
    codeLay: { codeCol: colLetter(nameC - 1), nameCol: colLetter(nameC), clsCol: colLetter(nameC + 1), kCol: colLetter(planC - 1), lCol: colLetter(planC), r1: planR + 2, r2: gc.length },
    nodes: order.map((c) => nodes.get(c)!),
    rev: revRows,
    kNames,
    srcs: {
      led: { sheet: sheetNameOf(wb, "Data chi phí tổng"), hdr: hl.row + 1, nameCol: colLetter(cName), branchCol: cSite >= 0 ? colLetter(cSite) : "", lastCol: colLetter(maxCols(gl) - 1), r1: hl.row + 2, r2: Math.max(gl.length + 1500, 3000), amtCol: colLetter(cAmt), perCol: colLetter(cPer), dataCol: cData >= 0 ? colLetter(cData) : "", siteCol: cSite >= 0 ? colLetter(cSite) : "" },
      alloc: allocInfo,
    },
    led: ledFacts,
    alloc: allocFacts,
  };
  return { model, buf, views, lines, data: { chiPhi, doanhThu }, leaves: leaves.length, months: monthsOn.length, warnings, unmapped, tong };
}
