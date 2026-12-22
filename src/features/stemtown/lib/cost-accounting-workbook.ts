import * as XLSX from "xlsx-js-style";

import type { AcctModel, AcctResult } from "./cost-accounting-import";

/* ================================================================== */
/* Dựng 2 sheet CÓ CÔNG THỨC từ file kế toán đã đọc:                     */
/*  - "Map code": mỗi tên kế toán → code (tra bảng K:L sheet Code) và     */
/*    số theo tháng của Data chi phí tổng, CCDC, CPTT, TSCĐ (SUMIFS).               */
/*  - "Cấu trúc CP": các dòng theo sheet Code, cộng theo code từ Map code. */
/* Mỗi ô ghi cả công thức (f) lẫn giá trị đã tính (v) để xem ngay như      */
/* Google Sheets và mở bằng Excel vẫn đúng.                               */
/* ================================================================== */

export const CS_NAME = "Cấu trúc CP";
export const MP_NAME = "Map code";
export const GUIDE_NAME = "Hướng dẫn";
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

type Cell = { t: "n" | "s"; v: number | string; f?: string; z?: string; F?: string };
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

/* ---------- định dạng (giống bảng form KH/TT của dashboard) ---------- */
const BLUE = "1C4C97";
const LBLUE = "E8F0FB";
const MBLUE = "DCEBFA";
const ORANGE = "E36511";
const FONT = "Segoe UI";
const thin = { style: "thin", color: { rgb: "D5DEEE" } };
const BORDER = { top: thin, bottom: thin, left: thin, right: thin };
const fillOf = (rgb: string) => ({ patternType: "solid", fgColor: { rgb } });
type St = Record<string, unknown>;
const font = (o: Record<string, unknown> = {}) => ({ name: FONT, sz: 10, ...o });
function paint(ws: XLSX.WorkSheet, r: number, c: number, st: St) {
  const a = XLSX.utils.encode_cell({ r: r - 1, c });
  const cell = (ws[a] as XLSX.CellObject | undefined) ?? ((ws[a] = { t: "s", v: "" }) as XLSX.CellObject);
  (cell as unknown as { s: St }).s = { ...((cell as unknown as { s?: St }).s ?? {}), ...st };
}
function paintRow(ws: XLSX.WorkSheet, r: number, c0: number, c1: number, st: St | ((c: number) => St)) {
  for (let c = c0; c <= c1; c++) paint(ws, r, c, typeof st === "function" ? st(c) : st);
}

export function buildOutputSheets(M: AcctModel, codeWs?: XLSX.WorkSheet): { cs: XLSX.WorkSheet; mp: XLSX.WorkSheet } {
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

  /* ---------- cấu trúc: đúng từng dòng của bảng trái sheet Code ---------- */
  const codeRowsAll = [...M.nodes.map((n) => n.row), ...M.rev.map((v) => v.row)];
  const rMin = Math.min(...codeRowsAll);
  const rMax = Math.max(...codeRowsAll);
  const csRow = (r: number) => CS_FIRST + r - rMin;
  const lastStruct = csRow(rMax);
  const cellStr = (col: string, r: number) => String((codeWs?.[`${col}${r}`] as XLSX.CellObject | undefined)?.v ?? "").trim();
  const srows = Array.from({ length: rMax - rMin + 1 }, (_, i) => {
    const r = rMin + i;
    return { r, code: cellStr(lay.codeCol, r), name: cellStr(lay.nameCol, r), own: cellStr(lay.clsCol, r) };
  });
  const ownBy = new Map(srows.filter((x) => x.code).map((x) => [x.code, x.own] as const));
  const parentOf = (c: string) => (c.includes(".") ? c.slice(0, c.lastIndexOf(".")) : "");
  const classOfCode = (c: string) => (!c || !ownBy.has(c) ? "" : ownBy.get(c) || ownBy.get(parentOf(c)) || ownBy.get(parentOf(parentOf(c))) || "");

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
  const rollup = (code: string, m: number) =>
    code ? names.reduce((sum, nm, i) => (nm.code === code || nm.code.startsWith(code + ".") ? sum + (useV[i]![m] ?? 0) : sum), 0) : 0;

  /* ================= Sheet Map code ================= */
  const AL = 64; // cột BM: bảng alias (tên lệch dạng Unicode → tên chuẩn)
  const aliasLast = 6 + Math.max(alias.length, 10) + 10;
  const mp = new Sheet();
  mp.txt(1, 0, "Map: tên kế toán (Mã thống kê / Mã phí) → code tài chính, và số theo tháng của từng nguồn");
  mp.txt(2, 0, "Cột Code TC và VC/FC dùng một công thức mảng ở dòng " + FIRST + " (tự chạy cả cột). Các cột số là công thức từng dòng (copy xuống nếu thêm dòng) vì Google Sheets không mở rộng SUMIFS trong ARRAYFORMULA. Dòng 4 phải bằng 0.");
  mp.txt(4, 0, "Chưa map (tổng nguồn − tổng đã map)");
  mp.txt(5, 0, "Tên kế toán (Mã thống kê / Mã phí)");
  mp.txt(5, 1, "Code TC");
  mp.txt(5, 2, "VC/FC");
  const titles: [number, string][] = [[blk.led, led.sheet + " (chi phí chi một lần) – cột Phát sinh"], [blk.ccdc, "CCDC (Công cụ dụng cụ) – phân bổ tháng"], [blk.cptt, "CPTT (Chi phí trả trước) – phân bổ tháng"], [blk.tscd, "TSCĐ (Tài sản cố định) – khấu hao tháng"], [blk.use, "SỐ DÙNG CHO CẤU TRÚC (7.x chỉ lấy từ CCDC + CPTT + TSCĐ)"]];
  for (const [c0, t] of titles) {
    mp.txt(3, c0, t);
    for (let m = 0; m < 12; m++) mp.n(5, c0 + m, serial(m), `${CS}${L(3 + m)}$8`, MON);
  }
  mp.txt(3, AL, "BẢNG ALIAS (tên kế toán viết lệch dạng Unicode / khoảng trắng)");
  mp.txt(5, AL, "Tên lệch");
  mp.txt(5, AL + 1, "Tên chuẩn trong Code!K");
  mp.txt(5, AL + 2, "Code");
  for (let i = 6; i <= aliasLast; i++) {
    const a = alias[i - 6];
    mp.txt(i, AL, a ? a.name : "");
    mp.txt(i, AL + 1, a ? a.canon : "");
    mp.txt(i, AL + 2, a ? a.code : "", `IF(${L(AL + 1)}${i}="","",IFERROR(""&VLOOKUP(${L(AL + 1)}${i},${CODE}$${lay.kCol}$${lay.r1}:$${lay.lCol}$${lay.r2},2,0),""))`);
  }
  const kvRef = `${CS}$C$3`;
  const loaiRef = `${CS}$C$4`;
  const aliasRng = `$${L(AL)}$6:$${L(AL + 2)}$${aliasLast}`;
  const A_ = `$A$${FIRST}:$A$${LAST}`;
  const B_ = `$B$${FIRST}:$B$${LAST}`;
  const colR = (c: number) => `${L(c)}$${FIRST}:${L(c)}$${LAST}`;
  const arr = (r: number, c: number, v: number | string, f: string, z?: string) => {
    // ô đầu của công thức mảng
    mp.set(r, c, { t: typeof v === "number" ? "n" : "s", v, f, ...(typeof v === "number" ? { z: z ?? NUM } : {}), F: `${L(c)}${FIRST}:${L(c)}${LAST}` } as Cell);
  };
  const fill = (r: number, c: number, v: number | string) => mp.set(r, c, { t: typeof v === "number" ? "n" : "s", v, ...(typeof v === "number" ? { z: NUM } : {}) });
  for (let i = FIRST; i <= LAST; i++) {
    const nm = names[i - FIRST];
    if (nm) mp.txt(i, 0, nm.name);
  }
  const putCol = (c: number, f: string, get: (k: number) => number | string) => {
    for (let i = FIRST; i <= LAST; i++) {
      const v = get(i - FIRST);
      if (i === FIRST) arr(i, c, v, f);
      else fill(i, c, v);
    }
  };
  putCol(1, `IF(${A_}="","",IFERROR(""&VLOOKUP(${A_},${CODE}$${lay.kCol}$${lay.r1}:$${lay.lCol}$${lay.r2},2,0),IFERROR(""&VLOOKUP(${A_},${aliasRng},3,0),"")))`, (k) => names[k]?.code ?? "");
  putCol(2, `IF(${B_}="","",IFERROR(VLOOKUP(${B_},${CS}$A$${CS_FIRST}:$C$${lastStruct},3,0),""))`, (k) => classOfCode(names[k]?.code ?? ""));
  // Cột số: công thức từng dòng (SUMIFS). Google Sheets không mở rộng SUMIFS trong ARRAYFORMULA nên không dùng công thức mảng ở các cột này.
  const putRows = (c: number, fx: (i: number) => string, get: (k: number) => number) => {
    for (let i = FIRST; i <= LAST; i++) mp.n(i, c, get(i - FIRST), fx(i));
  };
  for (let m = 0; m < 12; m++) {
    const dC = L(blk.led + m);
    putRows(
      blk.led + m,
      (i) => {
        const parts = [rng(led.sheet, led.amtCol!, led.r1, led.r2), rng(led.sheet, led.nameCol, led.r1, led.r2), `$A${i}`];
        if (led.siteCol) parts.push(rng(led.sheet, led.siteCol, led.r1, led.r2), kvRef);
        if (led.dataCol) parts.push(rng(led.sheet, led.dataCol, led.r1, led.r2), loaiRef);
        const per = rng(led.sheet, led.perCol!, led.r1, led.r2);
        parts.push(per, `">="&${dC}$5`, per, `"<="&EOMONTH(${dC}$5,0)`);
        return `IF($A${i}="",0,SUMIFS(${parts.join(",")}))`;
      },
      (k) => (names[k] ? (ledV[k]![m] ?? 0) : 0),
    );
    (["ccdc", "cptt", "tscd"] as const).forEach((key, si) => {
      const s = M.srcs.alloc[si];
      const c = L(blk[key] + m);
      if (!s) { putRows(blk[key] + m, () => "0", () => 0); return; }
      putRows(
        blk[key] + m,
        (i) => `IF($A${i}="",0,IFERROR(SUMIFS(INDEX(${q(s.sheet)}$A$${s.r1}:$${s.lastCol}$${s.r2},0,MATCH(${c}$5,${q(s.sheet)}$A$${s.hdr}:$${s.lastCol}$${s.hdr},0)),${rng(s.sheet, s.nameCol, s.r1, s.r2)},$A${i},${rng(s.sheet, s.branchCol, s.r1, s.r2)},${kvRef}),0))`,
        (k) => (names[k] ? (alV[si]![k]![m] ?? 0) : 0),
      );
    });
    const [p, qq, t, d] = [L(blk.ccdc + m), L(blk.cptt + m), L(blk.tscd + m), L(blk.led + m)];
    putRows(
      blk.use + m,
      (i) => `IF(OR($B${i}="",${CS}${L(3 + m)}$7=0),0,IF(LEFT($B${i},2)="7.",${p}${i}+${qq}${i}+${t}${i},${d}${i}+${CS}$C$5*(${p}${i}+${qq}${i}+${t}${i}))*IF(LEFT($B${i},1)="A",${CS}$C$6,1))`,
      (k) => (names[k] ? (useV[k]![m] ?? 0) : 0),
    );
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
  const mpWs = mp.done([62, 9, 7, ...Array.from({ length: 60 }, () => 13), 4, 40, 40, 10]);

  /* ================= Sheet Cấu trúc CP ================= */
  const cs = new Sheet();
  cs.txt(1, 0, "CẤU TRÚC CHI PHÍ " + opt.khuVuc + " – NIÊN KHÓA 2026-2027 (số thực hiện tính từ dữ liệu kế toán)");
  const params: [number, string, string | number, string][] = [
    [3, "Khu vực (khớp cột Tên công trình / Chi nhánh)", opt.khuVuc, "Đổi nếu chạy cho khu vực khác"],
    [4, "Loại dữ liệu Data chi phí tổng (cột DATA: TC, QT, hoặc * là lấy tất cả)", LOAI, "Mặc định chỉ lấy TC"],
    [5, "Cộng khoản ngoài 7.x từ CCDC / CPTT / TSCĐ (1 = có, 0 = không)", TOG, "7.1 và 7.2 luôn chỉ lấy từ 3 sheet này; Data chi phí tổng bị loại 7.x"],
    [6, "Dấu doanh thu Data chi phí tổng (1 = Phát sinh đã dương, -1 = đảo dấu)", SGN, "Chi phí lấy nguyên dấu cột Phát sinh"],
  ];
  for (const [r, lab, val, note] of params) {
    cs.txt(r, 1, lab);
    if (typeof val === "number") cs.n(r, 2, val, undefined, "0");
    else cs.txt(r, 2, val);
    cs.txt(r, 3, note);
  }
  cs.txt(2, 0, "Cột Code, Tên, VC/FC dùng công thức mảng ở dòng " + CS_FIRST + "; cột số là công thức từng dòng (SUMPRODUCT). Dòng khớp từng dòng bảng trái sheet Code.");
  cs.txt(7, 1, "Tháng có Data chi phí tổng (1 = đã chốt, 0 = chưa có dòng nào)");
  cs.txt(8, 0, "Code");
  cs.txt(8, 1, "Tên khoản mục");
  cs.txt(8, 2, "VC/FC");
  cs.txt(8, 16, "VC/FC riêng (Code!" + lay.clsCol + ")");
  cs.txt(8, 17, "Code cha");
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
  const S1 = CS_FIRST;
  const rangeA = `$A$${S1}:$A$${lastStruct}`;
  const csArr = (c: number, f: string, get: (i: number) => number | string, z?: string) => {
    srows.forEach((_, i) => {
      const r = S1 + i;
      const v = get(i);
      const cell = { t: typeof v === "number" ? "n" : "s", v, ...(typeof v === "number" ? { z: z ?? NUM } : {}), ...(i === 0 ? { f, F: `${L(c)}${S1}:${L(c)}${lastStruct}` } : {}) } as Cell;
      cs.set(r, c, cell);
    });
  };
  const codeRange = (col: string) => `${CODE}$${col}$${rMin}:$${col}$${rMax}`;
  csArr(0, `${codeRange(lay.codeCol)}&""`, (i) => srows[i]!.code);
  csArr(1, `${codeRange(lay.nameCol)}&""`, (i) => srows[i]!.name);
  csArr(16, `${codeRange(lay.clsCol)}&""`, (i) => srows[i]!.own);
  // Code cha = bỏ đoạn cuối sau dấu chấm cuối cùng
  const dots = `(LEN(${rangeA})-LEN(SUBSTITUTE(${rangeA},".","")))`;
  const lastDot = `FIND("§",SUBSTITUTE(${rangeA},".","§",${dots}))`;
  csArr(17, `IF(${dots}=0,"",LEFT(${rangeA},${lastDot}-1))`, (i) => parentOf(srows[i]!.code));
  const tabQ = `$A$${S1}:$R$${lastStruct}`;
  const ownOf = (key: string) => `IFERROR(VLOOKUP(${key},${tabQ},17,0),"")`;
  const parOf = `IFERROR(VLOOKUP($R$${S1}:$R$${lastStruct},${tabQ},18,0),"")`;
  csArr(
    2,
    `IF($Q$${S1}:$Q$${lastStruct}<>"",$Q$${S1}:$Q$${lastStruct},IF(${ownOf(`$R$${S1}:$R$${lastStruct}`)}<>"",${ownOf(`$R$${S1}:$R$${lastStruct}`)},${ownOf(parOf)}))`,
    (i) => classOfCode(srows[i]!.code),
  );
  const mpB = `${MP}$B$${FIRST}:$B$${LAST}`;
  const rowsVal = (i: number, m: number) => rollup(srows[i]!.code, m);
  for (let m = 0; m < 12; m++) {
    const ucol = L(blk.use + m);
    const U = `${MP}${ucol}$${FIRST}:${ucol}$${LAST}`;
    srows.forEach((_, i) => {
      const r = S1 + i;
      cs.n(r, 3 + m, rowsVal(i, m), `IF($A${r}="",0,SUMPRODUCT(((${mpB}=$A${r})+(LEFT(${mpB},LEN($A${r})+1)=$A${r}&"."))*${U}))`);
    });
  }
  srows.forEach((_, i) => {
    const r = S1 + i;
    cs.n(r, 15, Array.from({ length: 12 }, (_, m) => rowsVal(i, m)).reduce((a, v) => a + v, 0), `SUM(D${r}:O${r})`);
  });

  // tổng
  const t0 = lastStruct + 2;
  const useRng = (m: number) => `${MP}${L(blk.use + m)}$${FIRST}:${L(blk.use + m)}$${LAST}`;
  const revT = (m: number) => names.reduce((s, nm, i) => (nm.code.startsWith("A") ? s + (useV[i]![m] ?? 0) : s), 0);
  const costT = (m: number) => names.reduce((s, nm, i) => (/^\d/.test(nm.code) ? s + (useV[i]![m] ?? 0) : s), 0);
  cs.txt(t0, 1, "TỔNG DOANH THU (code bắt đầu bằng A)");
  cs.txt(t0 + 1, 1, "TỔNG CHI PHÍ (code bắt đầu bằng số)");
  cs.txt(t0 + 2, 1, "DOANH THU − CHI PHÍ");
  for (let m = 0; m < 12; m++) {
    const col = L(3 + m);
    cs.n(t0, 3 + m, revT(m), `SUMPRODUCT((LEFT(${mpB},1)="A")*${useRng(m)})`);
    cs.n(t0 + 1, 3 + m, costT(m), `SUMPRODUCT(ISNUMBER(--LEFT(${mpB},1))*${useRng(m)})`);
    cs.n(t0 + 2, 3 + m, revT(m) - costT(m), `${col}${t0}-${col}${t0 + 1}`);
  }
  for (let k = 0; k < 3; k++) {
    const vals = Array.from({ length: 12 }, (_, m) => (k === 0 ? revT(m) : k === 1 ? costT(m) : revT(m) - costT(m)));
    cs.n(t0 + k, 15, vals.reduce((a, v) => a + v, 0), `SUM(D${t0 + k}:O${t0 + k})`);
  }
  // phân loại VC / FC
  const r0 = t0 + 4;
  cs.txt(r0, 1, "PHÂN LOẠI BIẾN PHÍ / ĐỊNH PHÍ (theo cột VC/FC của sheet Code)");
  const clsRows: [string, string | null][] = [["Biến phí (VC)", "VC"], ["Định phí (FC)", "FC"], ["Chưa phân loại (mục chưa có VC/FC, ví dụ 6.2 chưa tách)", null]];
  const mpC = `${MP}$C$${FIRST}:$C$${LAST}`;
  clsRows.forEach(([lab, crit], k) => {
    const r = r0 + 1 + k;
    cs.txt(r, 1, lab);
    const vals: number[] = [];
    for (let m = 0; m < 12; m++) {
      const col = L(3 + m);
      const vc = names.reduce((s, nm, i) => (classOfCode(nm.code) === "VC" ? s + (useV[i]![m] ?? 0) : s), 0);
      const fc = names.reduce((s, nm, i) => (classOfCode(nm.code) === "FC" ? s + (useV[i]![m] ?? 0) : s), 0);
      const v = crit === "VC" ? vc : crit === "FC" ? fc : costT(m) - vc - fc;
      vals.push(v);
      cs.n(r, 3 + m, v, crit ? `SUMPRODUCT((${mpC}="${crit}")*${useRng(m)})` : `${col}${t0 + 1}-${col}${r0 + 1}-${col}${r0 + 2}`);
    }
    cs.n(r, 15, vals.reduce((a, v) => a + v, 0), `SUM(D${r}:O${r})`);
  });
  const csWs = cs.done([8, 62, 9, ...Array.from({ length: 13 }, () => 14), 12, 12]);
  // ---------- định dạng sheet Cấu trúc CP ----------
  const hasKid = (code: string) => srows.some((x) => x.code.startsWith(code + "."));
  paint(csWs, 1, 0, { font: font({ sz: 14, bold: true, color: { rgb: BLUE } }) });
  paint(csWs, 2, 0, { font: font({ italic: true, color: { rgb: "7A869A" } }) });
  for (let r = 3; r <= 6; r++) {
    paint(csWs, r, 1, { font: font({ color: { rgb: "334155" } }) });
    paint(csWs, r, 2, { font: font({ bold: true, color: { rgb: ORANGE } }), fill: fillOf("FDEBDD"), border: BORDER, alignment: { horizontal: "center" } });
    paint(csWs, r, 3, { font: font({ italic: true, color: { rgb: "7A869A" } }) });
  }
  paintRow(csWs, 7, 1, 14, (c) => ({ font: font({ italic: true, color: { rgb: "7A869A" } }), alignment: { horizontal: c === 1 ? "left" : "center" } }));
  paintRow(csWs, 8, 0, 17, (c) => ({ font: font({ bold: true, color: { rgb: "FFFFFF" } }), fill: fillOf(BLUE), border: { top: thin, bottom: thin, left: { style: "thin", color: { rgb: "FFFFFF" } }, right: { style: "thin", color: { rgb: "FFFFFF" } } }, alignment: { horizontal: c === 1 ? "left" : "center", vertical: "center" } }));
  srows.forEach((x, i) => {
    const r = S1 + i;
    const depth = x.code ? x.code.split(".").length : 0;
    const isTotalCode = /^[A-Z]$/.test(x.code);
    const section = /^\d+$/.test(x.code) || (/^A\d$/.test(x.code) && hasKid(x.code));
    const base = isTotalCode
      ? { font: font({ bold: true, color: { rgb: BLUE } }), fill: fillOf(MBLUE) }
      : section
        ? { font: font({ bold: true, color: { rgb: BLUE } }), fill: fillOf(LBLUE) }
        : { font: font({ color: { rgb: "1F2937" } }) };
    paintRow(csWs, r, 0, 15, (c) => ({
      ...base,
      border: BORDER,
      alignment: c === 1 ? { horizontal: "left", indent: Math.max(0, depth - 1) * (section || isTotalCode ? 0 : 1) + (section || isTotalCode ? 0 : 1) } : c === 0 || c === 2 ? { horizontal: "center" } : { horizontal: "right" },
      ...(c === 2 && !(section || isTotalCode) ? { font: font({ color: { rgb: ORANGE } }) } : {}),
    }));
    paintRow(csWs, r, 16, 17, { font: font({ sz: 8, color: { rgb: "9AA5B8" } }), alignment: { horizontal: "center" } });
  });
  paintRow(csWs, t0, 1, 15, (c) => ({ font: font({ bold: true, color: { rgb: BLUE } }), fill: fillOf(MBLUE), border: BORDER, alignment: { horizontal: c === 1 ? "left" : "right" } }));
  paintRow(csWs, t0 + 1, 1, 15, (c) => ({ font: font({ bold: true, color: { rgb: BLUE } }), fill: fillOf(MBLUE), border: BORDER, alignment: { horizontal: c === 1 ? "left" : "right" } }));
  paintRow(csWs, t0 + 2, 1, 15, (c) => ({ font: font({ bold: true, color: { rgb: "FFFFFF" } }), fill: fillOf(BLUE), border: BORDER, alignment: { horizontal: c === 1 ? "left" : "right" } }));
  paintRow(csWs, r0, 1, 15, { font: font({ bold: true, color: { rgb: BLUE } }), fill: fillOf(LBLUE), border: BORDER });
  for (let k = 1; k <= 3; k++) paintRow(csWs, r0 + k, 1, 15, (c) => ({ font: font({ color: { rgb: "1F2937" } }), border: BORDER, alignment: { horizontal: c === 1 ? "left" : "right" } }));
  csWs["!rows"] = [];
  (csWs["!rows"] as { hpt?: number }[])[7] = { hpt: 24 };

  // ---------- định dạng sheet Map code ----------
  paint(mpWs, 1, 0, { font: font({ sz: 14, bold: true, color: { rgb: BLUE } }) });
  paint(mpWs, 2, 0, { font: font({ italic: true, color: { rgb: "7A869A" } }) });
  for (const [c0] of [...titles, [AL, ""] as [number, string]]) {
    const w = c0 === AL ? 3 : 12;
    paintRow(mpWs, 3, c0, c0 + w - 1, { font: font({ bold: true, color: { rgb: BLUE } }), fill: fillOf(LBLUE) });
  }
  paintRow(mpWs, 4, 0, 62, (c) => ({ font: font({ italic: true, color: { rgb: "7A869A" } }), ...(c >= 3 ? { alignment: { horizontal: "right" } } : {}) }));
  paintRow(mpWs, 5, 0, AL + 2, (c) => (c === 63 ? {} : { font: font({ bold: true, color: { rgb: "FFFFFF" } }), fill: fillOf(BLUE), border: { top: thin, bottom: thin, left: { style: "thin", color: { rgb: "FFFFFF" } }, right: { style: "thin", color: { rgb: "FFFFFF" } } }, alignment: { horizontal: c === 0 ? "left" : "center", vertical: "center" } }));
  for (let r = FIRST; r <= LAST; r++) {
    paintRow(mpWs, r, 0, 62, (c) => ({ font: c === 2 ? font({ color: { rgb: ORANGE } }) : font({ color: { rgb: "1F2937" } }), border: BORDER, ...(c === 1 || c === 2 ? { alignment: { horizontal: "center" } } : c >= 3 ? { alignment: { horizontal: "right" } } : {}), ...(c >= blk.use && r % 2 === 0 ? { fill: fillOf("F6F9FE") } : {}) }));
  }
  return { cs: csWs, mp: mpWs };
}


/** Sheet cuối: giải thích logic mapping để người dùng tự kiểm tra. */
export function buildGuideSheet(M: AcctModel): XLSX.WorkSheet {
  const { opt } = M;
  const led = M.srcs.led;
  const ex = M.kNames.find((k) => /^\d+\.\d+$/.test(k.code)) ?? M.kNames[0];
  const exRev = M.kNames.find((k) => /^A\d$/.test(k.code));
  const loai = opt.loaiData === "ALL" ? "tất cả (không lọc)" : opt.loaiData;
  type Row = [string, string];
  const rows: (Row | "gap")[] = [
    ["MỤC ĐÍCH", "Đưa số của kế toán về đúng cấu trúc chi phí của Tài chính (các dòng trong bảng bên trái sheet Code) để dashboard dùng."],
    "gap",
    ["1. DỮ LIỆU ĐẦU VÀO", ""],
    [led.sheet, "Chi phí chi một lần. Mỗi dòng là một khoản phát sinh: tên kế toán (Mã thống kê / Mã phí), Phát sinh, kỳ kế toán, khu vực, cột DATA (TC/QT)."],
    ["CCDC", "Công cụ dụng cụ. Số phân bổ theo từng tháng (cột T07.26 đến T06.27), theo Mã phí và Chi nhánh."],
    ["CPTT", "Chi phí trả trước. Số phân bổ theo từng tháng, theo Mã chi phí và Chi nhánh."],
    ["TSCĐ", "Tài sản cố định. Khấu hao theo từng tháng; chỉ dùng các cột tháng, bỏ qua cột AN đến AW."],
    ["Code", "Bảng Tài chính đặt. Bên phải (K:L): tên của kế toán → Code plan. Bên trái: Code → tên trong cấu trúc chi phí, VC/FC."],
    "gap",
    ["2. LOGIC MAPPING (3 BƯỚC)", ""],
    ["Bước 1: tên → code", "Sheet Map code, cột A là tên kế toán. Cột B tra tên đó trong bảng K:L của sheet Code để ra Code TC" + (ex ? ` (ví dụ "${ex.name}" → ${ex.code})` : "") + ". Tên không có trong bảng K:L thì không có code và không được tính."],
    ["Bước 2: cộng số theo tháng", "Với mỗi tên, Map code cộng số của từng nguồn theo tháng: " + led.sheet + " (cột Phát sinh, lọc khu vực, DATA và kỳ kế toán), CCDC, CPTT, TSCĐ (lọc chi nhánh). Cột \"Số dùng\" là số cuối cùng được đưa vào cấu trúc."],
    ["Bước 3: gộp theo cấu trúc", "Sheet Cấu trúc CP lấy các dòng theo sheet Code. Mỗi dòng = tổng \"Số dùng\" của chính code đó + tất cả code con (ví dụ 1 = 1.1 + 1.2 + 1.3 + 1.4)."],
    "gap",
    ["3. QUY TẮC ĐANG ÁP DỤNG", ""],
    ["Khu vực", `${opt.khuVuc} (ô C3 sheet Cấu trúc CP). Khớp cột Tên công trình của ${led.sheet} và cột Chi nhánh của CCDC, CPTT, TSCĐ.`],
    ["Cột DATA", `Chỉ lấy DATA = ${loai} của ${led.sheet} (ô C4).`],
    ["Mục 7.1 và 7.2", `Chỉ lấy từ CCDC, CPTT, TSCĐ. Các dòng 7.x trong ${led.sheet} bị loại.`],
    ["Khoản ngoài 7.x", opt.congNgoai7 ? `Số của CCDC, CPTT, TSCĐ cho các code khác 7.x vẫn được cộng thêm vào ${led.sheet} (ô C5 = 1). Nếu nghi trùng số thì đổi C5 = 0.` : "Không cộng số của CCDC, CPTT, TSCĐ cho các code khác 7.x (ô C5 = 0)."],
    ["Dấu doanh thu", opt.daoDauDoanhThu ? "Đảo dấu (nhân -1) cho các code doanh thu A1 đến A6 (ô C6 = -1)." : "Giữ nguyên dấu cột Phát sinh (ô C6 = 1). Chi phí luôn lấy nguyên dấu."],
    ["Tháng chưa chốt", `Tháng chưa có dòng nào trong ${led.sheet} (cờ ở dòng 7 sheet Cấu trúc CP = 0) thì số tháng đó không tính, kể cả khi CCDC, CPTT, TSCĐ đã có số phân bổ.`],
    ["VC/FC", "Lấy theo cột VC/FC của sheet Code; dòng không có thì lấy theo dòng cha. Mục chưa có VC/FC nằm trong \"Chưa phân loại\" (ví dụ 6.2 chưa tách chi tiết)."],
    "gap",
    ["4. CÁCH KIỂM TRA ĐÚNG / SAI", ""],
    ["Kiểm 1: dòng 4 Map code", "Dòng 4 (Chưa map) phải bằng 0 ở mọi tháng. Khác 0 nghĩa là có số nhưng tên kế toán chưa có trong cột A của Map code (tên mới hoặc viết khác)."],
    ["Kiểm 2: tên chưa có code", "Ở Map code, lọc cột B trống: các tên đó có số nhưng chưa được Tài chính đặt code trong bảng K:L của sheet Code, cần bổ sung bảng."],
    ["Kiểm 3: đối chiếu một khoản", exRev || ex ? `Chọn một tên, ví dụ "${(exRev ?? ex)!.name}" (code ${(exRev ?? ex)!.code}): số ở cột "Số dùng" của Map code phải bằng số của dòng code ${(exRev ?? ex)!.code} ở Cấu trúc CP (nếu code đó không có code con).` : "Chọn một tên, so cột \"Số dùng\" của Map code với dòng code tương ứng ở Cấu trúc CP."],
    ["Kiểm 4: cha = tổng con", "Mỗi dòng cha ở Cấu trúc CP phải bằng tổng các dòng con của nó (cộng trực tiếp code cha nếu có)."],
    ["Kiểm 5: tổng", "TỔNG CHI PHÍ = Biến phí + Định phí + Chưa phân loại (3 dòng cuối sheet Cấu trúc CP)."],
    ["Xem công thức", "Trên web: bấm ô để xem công thức ở thanh fx, hoặc bật \"Hiện công thức trong ô\". Trong file Excel / Google Sheets: bấm vào ô như bình thường."],
    "gap",
    ["5. CẦN BIẾT", ""],
    ["Thêm tên kế toán mới", "Gõ tên vào ô trống tiếp theo ở cột A của Map code (có sẵn công thức); đồng thời nhờ Tài chính thêm tên đó vào bảng K:L sheet Code để có code."],
    ["Dòng nhập tay", "Giảm trừ doanh thu, Chi phí HO phân bổ, Thuế TNDN chưa có trong dữ liệu kế toán nên không tự tính."],
    ["Chưa có kế hoạch", "File kế toán chỉ có số thực hiện; cột kế hoạch (KH) của dashboard để trống."],
  ];
  const sh = new Sheet();
  let r = 1;
  sh.txt(r, 0, "HƯỚNG DẪN VÀ CHÚ THÍCH LOGIC MAPPING");
  r += 2;
  const sec: number[] = [];
  const body: number[] = [];
  for (const row of rows) {
    if (row === "gap") { r++; continue; }
    sh.txt(r, 0, row[0]);
    sh.txt(r, 1, row[1]);
    (row[1] === "" ? sec : body).push(r);
    r++;
  }
  const ws = sh.done([34, 120]);
  paint(ws, 1, 0, { font: font({ sz: 14, bold: true, color: { rgb: BLUE } }) });
  for (const x of sec) paintRow(ws, x, 0, 1, { font: font({ bold: true, color: { rgb: "FFFFFF" } }), fill: fillOf(BLUE) });
  for (const x of body) {
    paint(ws, x, 0, { font: font({ bold: true, color: { rgb: BLUE } }), fill: fillOf(LBLUE), border: BORDER, alignment: { vertical: "top", wrapText: true } });
    paint(ws, x, 1, { font: font({ color: { rgb: "1F2937" } }), border: BORDER, alignment: { vertical: "top", wrapText: true } });
  }
  return ws;
}

/** Workbook đủ tất cả sheet của file đã tải lên + 2 sheet công thức (Cấu trúc CP, Map code). */
export function buildFullWorkbook(res: AcctResult): XLSX.WorkBook {
  const wb = XLSX.read(res.buf, { type: "array", cellNF: true });
  const { cs, mp } = buildOutputSheets(res.model, wb.Sheets[res.model.codeSheet]);
  for (const n of [CS_NAME, MP_NAME]) {
    if (wb.Sheets[n]) { delete wb.Sheets[n]; wb.SheetNames = wb.SheetNames.filter((x) => x !== n); }
  }
  XLSX.utils.book_append_sheet(wb, cs, CS_NAME);
  XLSX.utils.book_append_sheet(wb, mp, MP_NAME);
  if (wb.Sheets[GUIDE_NAME]) { delete wb.Sheets[GUIDE_NAME]; wb.SheetNames = wb.SheetNames.filter((x) => x !== GUIDE_NAME); }
  XLSX.utils.book_append_sheet(wb, buildGuideSheet(res.model), GUIDE_NAME);
  const names = wb.SheetNames.filter((n) => n !== CS_NAME && n !== MP_NAME && n !== GUIDE_NAME);
  const at = Math.max(0, names.indexOf(res.model.codeSheet)) + 1;
  names.splice(at, 0, CS_NAME, MP_NAME);
  names.push(GUIDE_NAME);
  wb.SheetNames = names;
  return wb;
}

export function exportFullWorkbook(res: AcctResult, fileName = "STEMTOWN_Cau-truc-chi-phi_day-du-sheet.xlsx") {
  XLSX.writeFile(buildFullWorkbook(res), fileName);
}
