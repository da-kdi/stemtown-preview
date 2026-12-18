import * as XLSX from "xlsx";

import type { AcctModel, AcctResult } from "./cost-accounting-import";

/* ================================================================== */
/* Dựng 2 sheet CÓ CÔNG THỨC từ file kế toán đã đọc:                     */
/*  - "Map code": mỗi tên kế toán → code (tra bảng K:L sheet Code) và     */
/*    số theo tháng của sổ cái, CCDC, CPTT, TSCĐ (SUMIFS).               */
/*  - "Cấu trúc CP": các dòng theo sheet Code, cộng theo code từ Map code. */
/* Mỗi ô ghi cả công thức (f) lẫn giá trị đã tính (v) để xem ngay như      */
/* Google Sheets và mở bằng Excel vẫn đúng.                               */
/* ================================================================== */

export const CS_NAME = "Cấu trúc CP";
export const MP_NAME = "Map code";
const NUM = '#,##0;-#,##0;"-"';
const MON = '"T"mm.yy';
const FIRST = 6; // dòng đầu tiên của danh sách tên ở Map code
const CS_FIRST = 9; // dòng đầu tiên của bảng cấu trúc
const L = (i: number) => XLSX.utils.encode_col(i);
const q = (s: string) => `'${s.replace(/'/g, "''")}'!`;
const lc = (s: string) => s.toLowerCase();
const nkk = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();
const serial = (m: number) => Date.UTC(2026, 6 + m, 1) / 86400000 + 25569;
const zeros = () => Array.from({ length: 12 }, () => 0);

type Cell = { t: "n" | "s"; v: number | string; f?: string; z?: string };
class Sheet {
  ws: XLSX.WorkSheet = {};
  maxR = 0;
  maxC = 0;
  set(r: number, c: number, cell: Cell) {
    this.ws[XLSX.utils.encode_cell({ r: r - 1, c })] = cell as XLSX.CellObject;
    this.maxR = Math.max(this.maxR, r);
    this.maxC = Math.max(this.maxC, c);
  }
  txt(r: number, c: number, v: string, f?: string) { this.set(r, c, { t: "s", v, ...(f ? { f } : {}) }); }
  n(r: number, c: number, v: number, f?: string, z = NUM) { this.set(r, c, { t: "n", v, z, ...(f ? { f } : {}) }); }
  done(widths: number[]): XLSX.WorkSheet {
    this.ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: this.maxR - 1, c: this.maxC } });
    this.ws["!cols"] = widths.map((wch) => ({ wch }));
    return this.ws;
  }
}

export function buildOutputSheets(M: AcctModel): { cs: XLSX.WorkSheet; mp: XLSX.WorkSheet } {
  const { opt } = M;
  const LOAI = opt.loaiData === "ALL" ? "*" : opt.loaiData;
  const TOG = opt.congNgoai7 ? 1 : 0;
  const SGN = opt.daoDauDoanhThu ? -1 : 1;
  const kv = lc(opt.khuVuc);
  const CS = q(CS_NAME);
  const MP = q(MP_NAME);
  const CODE = q(M.codeSheet);
  const lay = M.codeLay;
  const led = M.srcs.led;
  const LED = q(led.sheet);
  const rng = (s: string, col: string, r1: number, r2: number) => `${q(s)}$${col}$${r1}:$${col}$${r2}`;
  const dataOk = (d: string) => (LOAI === "*" ? d.trim() !== "" : lc(d) === lc(LOAI));

  /* ---------- danh sách tên: bảng K:L + alias (khác dạng Unicode / khoảng trắng) ---------- */
  const kLower = new Map(M.kNames.map((k) => [lc(k.name), k] as const));
  const kNk = new Map(M.kNames.map((k) => [nkk(k.name), k] as const));
  const alias: { name: string; code: string; canon: string }[] = [];
  const aliasSeen = new Set<string>();
  for (const raw of [...M.led.map((f) => f.name), ...M.alloc.map((f) => f.name)]) {
    if (!raw.trim() || kLower.has(lc(raw)) || aliasSeen.has(lc(raw))) continue;
    const k = kNk.get(nkk(raw));
    if (k) { aliasSeen.add(lc(raw)); alias.push({ name: raw, code: k.code, canon: k.name }); }
  }
  type NameRow = { name: string; code: string; canon?: string };
  const names: NameRow[] = [...M.kNames.map((k) => ({ name: k.name, code: k.code })), ...alias.map((a) => ({ name: a.name, code: a.code, canon: a.canon }))];
  const LAST = FIRST + Math.max(100, names.length + 30) - 1;
  const canonRow = new Map(M.kNames.map((k, i) => [lc(k.name), FIRST + i] as const));

  /* ---------- số theo tên ---------- */
  const siteOk = (s: string) => !led.siteCol || lc(s) === kv;
  const flag = Array.from({ length: 12 }, (_, m) => (M.led.some((f) => f.m === m && siteOk(f.site) && (!led.dataCol || dataOk(f.data))) ? 1 : 0));
  const ledBy = new Map<string, number[]>();
  const totLed = zeros();
  for (const f of M.led) {
    if (!siteOk(f.site) || (led.dataCol && !dataOk(f.data))) continue;
    totLed[f.m] = (totLed[f.m] ?? 0) + f.amt;
    const a = ledBy.get(lc(f.name)) ?? zeros();
    a[f.m] = (a[f.m] ?? 0) + f.amt;
    ledBy.set(lc(f.name), a);
  }
  const alBy = [new Map<string, number[]>(), new Map<string, number[]>(), new Map<string, number[]>()];
  const totAl = [zeros(), zeros(), zeros()];
  for (const f of M.alloc) {
    if (lc(f.branch) !== kv) continue;
    const a = alBy[f.src]!.get(lc(f.name)) ?? zeros();
    f.vals.forEach((v, m) => { a[m] = (a[m] ?? 0) + v; totAl[f.src]![m] = (totAl[f.src]![m] ?? 0) + v; });
    alBy[f.src]!.set(lc(f.name), a);
  }

  /* ---------- cấu trúc ---------- */
  const nodeBy = new Map(M.nodes.map((n) => [n.code, n] as const));
  const effCls = (c: string): string => {
    const n = nodeBy.get(c);
    return !n ? "" : (n.own ?? (n.parent ? effCls(n.parent) : "")) || "";
  };
  type CRow = { code: string; name: string; srcRow: number | null; kind: "rev" | "node" | "totRev" | "totCost" | "net"; r: number };
  const crows: CRow[] = [];
  let rr = CS_FIRST;
  for (const v of M.rev) crows.push({ code: v.code, name: v.name, srcRow: v.row, kind: "rev", r: rr++ });
  const revFirst = CS_FIRST;
  const revLast = rr - 1;
  crows.push({ code: "", name: "TỔNG DOANH THU", srcRow: null, kind: "totRev", r: rr++ });
  for (const n of M.nodes) crows.push({ code: n.code, name: n.name, srcRow: n.row, kind: "node", r: rr++ });
  crows.push({ code: "", name: "TỔNG CHI PHÍ", srcRow: null, kind: "totCost", r: rr++ });
  crows.push({ code: "", name: "DOANH THU − CHI PHÍ", srcRow: null, kind: "net", r: rr++ });
  const lastStruct = rr - 1;
  const rowOf = new Map(crows.filter((c) => c.code).map((c) => [c.code, c.r] as const));
  const classOfCode = (c: string) => (nodeBy.has(c) ? effCls(c) : "");

  /* ---------- Map code: giá trị ---------- */
  const blk = { led: 3, ccdc: 15, cptt: 27, tscd: 39, use: 51 };
  const ledV: number[][] = [];
  const alV: number[][][] = [[], [], []];
  const useV: number[][] = [];
  names.forEach((nm) => {
    const key = lc(nm.name);
    const lv = ledBy.get(key) ?? zeros();
    const av = [0, 1, 2].map((k) => alBy[k]!.get(key) ?? zeros());
    ledV.push(lv);
    av.forEach((a, k) => alV[k]!.push(a));
    useV.push(
      lv.map((d, m) => {
        if (!nm.code || !flag[m]) return 0;
        const s3 = av[0]![m]! + av[1]![m]! + av[2]![m]!;
        const base = nm.code.startsWith("7.") ? s3 : d + TOG * s3;
        return base * (nm.code.startsWith("A") ? SGN : 1);
      }),
    );
  });
  const direct = (code: string, m: number) => names.reduce((s, nm, i) => (nm.code === code ? s + (useV[i]![m] ?? 0) : s), 0);
  const total = (code: string, m: number): number => direct(code, m) + (nodeBy.get(code)?.kids ?? []).reduce((s, k) => s + total(k, m), 0);

  /* ================= Sheet Map code ================= */
  const mp = new Sheet();
  mp.txt(1, 0, "Map: tên kế toán (Mã thống kê / Mã phí) → code tài chính, và số theo tháng của từng nguồn");
  mp.txt(2, 0, "Code lấy từ bảng K:L của sheet Code. Tên kế toán mới: thêm một dòng ở cột A rồi copy công thức các cột B→BK xuống. Dòng 4 phải bằng 0; khác 0 nghĩa là có số nhưng tên chưa có trong cột A.");
  mp.txt(4, 0, "Chưa map (tổng nguồn − tổng đã map)");
  mp.txt(5, 0, "Tên kế toán (Mã thống kê / Mã phí)");
  mp.txt(5, 1, "Code TC");
  mp.txt(5, 2, "VC/FC");
  const titles: [number, string][] = [[blk.led, "SỔ CÁI – " + led.sheet + " (cột Phát sinh)"], [blk.ccdc, "CCDC – phân bổ tháng"], [blk.cptt, "CPTT – phân bổ tháng"], [blk.tscd, "TSCĐ – khấu hao tháng"], [blk.use, "SỐ DÙNG CHO CẤU TRÚC (7.x chỉ lấy từ CCDC + CPTT + TSCĐ)"]];
  for (const [c0, t] of titles) {
    mp.txt(3, c0, t);
    for (let m = 0; m < 12; m++) mp.n(5, c0 + m, serial(m), `${CS}${L(3 + m)}$8`, MON);
  }
  const kvRef = `${CS}$C$3`;
  const loaiRef = `${CS}$C$4`;
  const csClsRng = `${CS}$C$${CS_FIRST}:$C$${lastStruct}`;
  const csCodeRng = `${CS}$A$${CS_FIRST}:$A$${lastStruct}`;
  const codeIdx = (i: number) => `IFERROR(INDEX(${CODE}$${lay.lCol}$${lay.r1}:$${lay.lCol}$${lay.r2},MATCH($A${i},${CODE}$${lay.kCol}$${lay.r1}:$${lay.kCol}$${lay.r2},0)),"")`;
  for (let i = FIRST; i <= LAST; i++) {
    const k = i - FIRST;
    const nm = names[k];
    if (nm) mp.txt(i, 0, nm.name);
    mp.txt(i, 1, nm ? nm.code : "", nm ? (nm.canon ? `B${canonRow.get(lc(nm.canon))}` : codeIdx(i)) : `IF($A${i}="","",${codeIdx(i)})`);
    mp.txt(i, 2, nm ? classOfCode(nm.code) : "", `IFERROR(INDEX(${csClsRng},MATCH($B${i},${csCodeRng},0)),"")`);
    for (let m = 0; m < 12; m++) {
      const dC = L(blk.led + m);
      const parts = [rng(led.sheet, led.amtCol!, led.r1, led.r2), rng(led.sheet, led.nameCol, led.r1, led.r2), `$A${i}`];
      if (led.siteCol) parts.push(rng(led.sheet, led.siteCol, led.r1, led.r2), kvRef);
      if (led.dataCol) parts.push(rng(led.sheet, led.dataCol, led.r1, led.r2), loaiRef);
      const per = rng(led.sheet, led.perCol!, led.r1, led.r2);
      parts.push(per, `">="&${dC}$5`, per, `"<="&EOMONTH(${dC}$5,0)`);
      mp.n(i, blk.led + m, nm ? (ledV[k]![m] ?? 0) : 0, `IF($A${i}="",0,SUMIFS(${parts.join(",")}))`);
      (["ccdc", "cptt", "tscd"] as const).forEach((key, si) => {
        const s = M.srcs.alloc[si];
        const c = L(blk[key] + m);
        if (!s) { mp.n(i, blk[key] + m, 0); return; }
        const body = `SUMIFS(INDEX(${q(s.sheet)}$A$${s.r1}:$${s.lastCol}$${s.r2},0,MATCH(${c}$5,${q(s.sheet)}$A$${s.hdr}:$${s.lastCol}$${s.hdr},0)),${rng(s.sheet, s.nameCol, s.r1, s.r2)},$A${i},${rng(s.sheet, s.branchCol, s.r1, s.r2)},${kvRef})`;
        mp.n(i, blk[key] + m, nm ? (alV[si]![k]![m] ?? 0) : 0, `IF($A${i}="",0,IFERROR(${body},0))`);
      });
      const [d, p, qq, t] = [L(blk.led + m), L(blk.ccdc + m), L(blk.cptt + m), L(blk.tscd + m)];
      mp.n(
        i, blk.use + m, nm ? (useV[k]![m] ?? 0) : 0,
        `IF(OR($B${i}="",${CS}${L(3 + m)}$7=0),0,IF(LEFT($B${i},2)="7.",${p}${i}+${qq}${i}+${t}${i},${d}${i}+${CS}$C$5*(${p}${i}+${qq}${i}+${t}${i}))*IF(LEFT($B${i},1)="A",${CS}$C$6,1))`,
      );
    }
  }
  // dòng 4: kiểm tra chưa map
  for (let m = 0; m < 12; m++) {
    const dC = L(blk.led + m);
    const parts = [rng(led.sheet, led.amtCol!, led.r1, led.r2)];
    if (led.siteCol) parts.push(rng(led.sheet, led.siteCol, led.r1, led.r2), kvRef);
    if (led.dataCol) parts.push(rng(led.sheet, led.dataCol, led.r1, led.r2), loaiRef);
    const per = rng(led.sheet, led.perCol!, led.r1, led.r2);
    parts.push(per, `">="&${dC}$5`, per, `"<="&EOMONTH(${dC}$5,0)`);
    const sumL = ledV.reduce((s, a) => s + (a[m] ?? 0), 0);
    mp.n(4, blk.led + m, (totLed[m] ?? 0) - sumL, `SUMIFS(${parts.join(",")})-SUM(${dC}${FIRST}:${dC}${LAST})`);
    (["ccdc", "cptt", "tscd"] as const).forEach((key, si) => {
      const s = M.srcs.alloc[si];
      const c = L(blk[key] + m);
      if (!s) { mp.n(4, blk[key] + m, 0); return; }
      const sumA = alV[si]!.reduce((t, a) => t + (a[m] ?? 0), 0);
      mp.n(4, blk[key] + m, (totAl[si]![m] ?? 0) - sumA, `IFERROR(SUMIFS(INDEX(${q(s.sheet)}$A$${s.r1}:$${s.lastCol}$${s.r2},0,MATCH(${c}$5,${q(s.sheet)}$A$${s.hdr}:$${s.lastCol}$${s.hdr},0)),${rng(s.sheet, s.branchCol, s.r1, s.r2)},${kvRef}),0)-SUM(${c}${FIRST}:${c}${LAST})`);
    });
  }
  const mpWidths = [62, 9, 7, ...Array.from({ length: 60 }, () => 13)];
  const mpWs = mp.done(mpWidths);

  /* ================= Sheet Cấu trúc CP ================= */
  const cs = new Sheet();
  cs.txt(1, 0, "CẤU TRÚC CHI PHÍ " + opt.khuVuc + " – NIÊN KHÓA 2026-2027 (số thực hiện tính từ dữ liệu kế toán)");
  const params: [number, string, string | number, string][] = [
    [3, "Khu vực (khớp cột Tên công trình / Chi nhánh)", opt.khuVuc, "Đổi nếu chạy cho khu vực khác"],
    [4, "Loại dữ liệu sổ cái (cột DATA: TC, QT, hoặc * là lấy tất cả)", LOAI, "Mặc định chỉ lấy TC"],
    [5, "Cộng khoản ngoài 7.x từ CCDC / CPTT / TSCĐ (1 = có, 0 = không)", TOG, "7.1 và 7.2 luôn chỉ lấy từ 3 sheet này; sổ cái bị loại 7.x"],
    [6, "Dấu doanh thu sổ cái (1 = Phát sinh đã dương, -1 = đảo dấu)", SGN, "Chi phí lấy nguyên dấu cột Phát sinh"],
  ];
  for (const [r, lab, val, note] of params) {
    cs.txt(r, 1, lab);
    if (typeof val === "number") cs.n(r, 2, val, undefined, "0");
    else cs.txt(r, 2, val);
    cs.txt(r, 3, note);
  }
  cs.txt(7, 1, "Tháng có sổ cái (1 = đã chốt, 0 = chưa có dòng nào)");
  cs.txt(8, 0, "Code");
  cs.txt(8, 1, "Tên khoản mục");
  cs.txt(8, 2, "VC/FC");
  for (let m = 0; m < 12; m++) {
    const c = L(3 + m);
    cs.n(8, 3 + m, serial(m), m === 0 ? undefined : `EDATE(${L(2 + m)}8,1)`, MON);
    const parts = [] as string[];
    const per = rng(led.sheet, led.perCol!, led.r1, led.r2);
    parts.push(per, `">="&${c}$8`, per, `"<="&EOMONTH(${c}$8,0)`);
    if (led.siteCol) parts.push(rng(led.sheet, led.siteCol, led.r1, led.r2), "$C$3");
    if (led.dataCol) parts.push(rng(led.sheet, led.dataCol, led.r1, led.r2), "$C$4");
    cs.n(7, 3 + m, flag[m] ?? 0, `IF(COUNTIFS(${parts.join(",")})>0,1,0)`, "0");
  }
  cs.txt(8, 15, "Cả năm");
  const val = (c: CRow, m: number): number => {
    if (c.kind === "rev") return direct(c.code, m);
    if (c.kind === "node") return total(c.code, m);
    if (c.kind === "totRev") return M.rev.reduce((s, v) => s + direct(v.code, m), 0);
    const top = M.nodes.filter((n) => n.level === 1);
    const cost = top.reduce((s, n) => s + total(n.code, m), 0);
    return c.kind === "totCost" ? cost : M.rev.reduce((s, v) => s + direct(v.code, m), 0) - cost;
  };
  const topRows = crows.filter((c) => c.kind === "node" && nodeBy.get(c.code)!.level === 1).map((c) => c.r);
  const totRevRow = crows.find((c) => c.kind === "totRev")!.r;
  const totCostRow = crows.find((c) => c.kind === "totCost")!.r;
  const mapB = `${MP}$B$${FIRST}:$B$${LAST}`;
  for (const c of crows) {
    const r = c.r;
    if (c.srcRow) {
      cs.txt(r, 0, c.code, `IF(${CODE}${lay.codeCol}${c.srcRow}="","",${CODE}${lay.codeCol}${c.srcRow})`);
      cs.txt(r, 1, c.name, `${CODE}${lay.nameCol}${c.srcRow}`);
      const par = c.kind === "node" ? nodeBy.get(c.code)!.parent : null;
      const parRow = par ? rowOf.get(par) : undefined;
      cs.txt(r, 2, c.kind === "node" ? effCls(c.code) : "", parRow ? `IF(${CODE}${lay.clsCol}${c.srcRow}<>"",${CODE}${lay.clsCol}${c.srcRow},C${parRow})` : `IF(${CODE}${lay.clsCol}${c.srcRow}="","",${CODE}${lay.clsCol}${c.srcRow})`);
    } else {
      cs.txt(r, 1, c.name);
    }
    for (let m = 0; m < 12; m++) {
      const col = L(3 + m);
      const ucol = L(blk.use + m);
      const dir = `SUMPRODUCT((${mapB}&""=$A${r}&"")*${MP}${ucol}$${FIRST}:${ucol}$${LAST})`;
      let f: string;
      if (c.kind === "rev") f = dir;
      else if (c.kind === "node") {
        const kids = nodeBy.get(c.code)!.kids;
        f = kids.length ? `${dir}+${kids.map((k) => `${col}${rowOf.get(k)}`).join("+")}` : dir;
      } else if (c.kind === "totRev") f = `SUM(${col}${revFirst}:${col}${revLast})`;
      else if (c.kind === "totCost") f = topRows.map((x) => `${col}${x}`).join("+");
      else f = `${col}${totRevRow}-${col}${totCostRow}`;
      cs.n(r, 3 + m, val(c, m), f);
    }
    const yr = Array.from({ length: 12 }, (_, m) => val(c, m)).reduce((s, v) => s + v, 0);
    cs.n(r, 15, yr, `SUM(D${r}:O${r})`);
  }
  // phân loại VC / FC
  const r0 = lastStruct + 2;
  cs.txt(r0, 1, "PHÂN LOẠI BIẾN PHÍ / ĐỊNH PHÍ (theo cột VC/FC của sheet Code)");
  const clsRows: [string, string | null][] = [["Biến phí (VC)", "VC"], ["Định phí (FC)", "FC"], ["Chưa phân loại (mục chưa có VC/FC, ví dụ 6.2 chưa tách)", null]];
  const mpC = `${MP}$C$${FIRST}:$C$${LAST}`;
  clsRows.forEach(([lab, crit], k) => {
    const r = r0 + 1 + k;
    cs.txt(r, 1, lab);
    const vals: number[] = [];
    for (let m = 0; m < 12; m++) {
      const col = L(3 + m);
      const ucol = L(blk.use + m);
      const costTot = M.nodes.filter((n) => n.level === 1).reduce((s, n) => s + total(n.code, m), 0);
      const vc = names.reduce((s, nm, i) => (classOfCode(nm.code) === "VC" ? s + (useV[i]![m] ?? 0) : s), 0);
      const fc = names.reduce((s, nm, i) => (classOfCode(nm.code) === "FC" ? s + (useV[i]![m] ?? 0) : s), 0);
      const v = crit === "VC" ? vc : crit === "FC" ? fc : costTot - vc - fc;
      vals.push(v);
      cs.n(r, 3 + m, v, crit ? `SUMPRODUCT((${mpC}="${crit}")*${MP}${ucol}$${FIRST}:${ucol}$${LAST})` : `${col}${totCostRow}-${col}${r0 + 1}-${col}${r0 + 2}`);
    }
    cs.n(r, 15, vals.reduce((s, v) => s + v, 0), `SUM(D${r}:O${r})`);
  });
  const csWs = cs.done([8, 62, 9, ...Array.from({ length: 13 }, () => 14)]);
  return { cs: csWs, mp: mpWs };
}

/** Workbook đủ tất cả sheet của file đã tải lên + 2 sheet công thức (Cấu trúc CP, Map code). */
export function buildFullWorkbook(res: AcctResult): XLSX.WorkBook {
  const wb = XLSX.read(res.buf, { type: "array" });
  const { cs, mp } = buildOutputSheets(res.model);
  for (const n of [CS_NAME, MP_NAME]) {
    if (wb.Sheets[n]) { delete wb.Sheets[n]; wb.SheetNames = wb.SheetNames.filter((x) => x !== n); }
  }
  XLSX.utils.book_append_sheet(wb, cs, CS_NAME);
  XLSX.utils.book_append_sheet(wb, mp, MP_NAME);
  const names = wb.SheetNames.filter((n) => n !== CS_NAME && n !== MP_NAME);
  const at = Math.max(0, names.indexOf(res.model.codeSheet)) + 1;
  names.splice(at, 0, CS_NAME, MP_NAME);
  wb.SheetNames = names;
  return wb;
}

export function exportFullWorkbook(res: AcctResult, fileName = "STEMTOWN_Cau-truc-chi-phi_day-du-sheet.xlsx") {
  XLSX.writeFile(buildFullWorkbook(res), fileName);
}
