import * as XLSX from "xlsx";

import raw from "@/features/stemtown/data/chi-phi-mau.json";

/* ================================================================== */
/* Dữ liệu "Cấu trúc chi phí" FY26-27: kiểu, nạp/lưu, template, import,   */
/* export Excel. Phân cấp & tên khoản mục lấy theo form gốc.            */
/* ================================================================== */

export type CostRow = {
  thang: string; // "T07.26"
  thu_tu: number; // 1 = T07 … 12 = T06
  cap1: string;
  cap2: string;
  cap3: string | null;
  ghi_chu: string | null;
  /** Phân loại hành vi chi phí. Bản NHÁP do Claude đề xuất, chờ Tài chính duyệt. */
  phan_loai?: PhanLoai | null;
  ke_hoach: number | null;
  thuc_te: number | null;
};
export type PhanLoai = "Biến phí" | "Định phí" | "Bán biến đổi";
export const PHAN_LOAI: PhanLoai[] = ["Biến phí", "Định phí", "Bán biến đổi"];
export type RevRow = {
  thang: string;
  thu_tu: number;
  dt_ke_hoach: number | null;
  dt_thuc_te: number | null;
  /** Volume = số lượt khách (đơn B2C + học sinh B2B nghiệm thu). */
  vol_ke_hoach?: number | null;
  vol_thuc_te?: number | null;
};

/** BẢN NHÁP phân loại theo khoản mục (chờ Tài chính duyệt). Khóa: cấp 2 hoặc cấp 3. */
export function draftClass(cap1: string, cap2: string, cap3: string | null): PhanLoai {
  const k2 = cap2.toLowerCase();
  if (cap1 === "VẬN HÀNH GIẢNG DẠY") {
    if (k2.includes("vật tư giảng dạy") || k2.includes("vận chuyển vật tư")) return "Biến phí";
    if (k2.includes("sửa chữa")) return "Định phí";
    return "Bán biến đổi";
  }
  if (cap1 === "BÁN HÀNG") return k2.includes("theo %dt") ? "Biến phí" : "Bán biến đổi";
  if (cap1 === "R&D") return k2.includes("thuê ngoài") ? "Bán biến đổi" : "Định phí";
  if (cap1 === "HÀNH CHÍNH VĂN PHÒNG")
    return /vé máy bay|grab|hội nghị|gtgt|cp khác/.test(k2) ? "Bán biến đổi" : "Định phí";
  if (cap1 === "CHI PHÍ LƯƠNG VÀ PHÚC LỢI")
    return /part-time|trợ giảng|^kinh doanh$/.test(k2) ? "Bán biến đổi" : "Định phí";
  void cap3;
  return "Định phí"; // IT&CDS, khấu hao, tài chính
}
export type CostData = { chiPhi: CostRow[]; doanhThu: RevRow[] };

export const SAMPLE: CostData = {
  chiPhi: (raw.chiPhi as CostRow[]).map((r) => ({ ...r, phan_loai: draftClass(r.cap1, r.cap2, r.cap3) })),
  // Volume mẫu: ~ doanh thu / 520.000đ mỗi lượt khách (số mẫu để minh họa)
  doanhThu: (raw.doanhThu as RevRow[]).map((r) => ({
    ...r,
    vol_ke_hoach: r.dt_ke_hoach ? Math.round(r.dt_ke_hoach / 520000) : null,
    vol_thuc_te: r.dt_thuc_te ? Math.round((r.dt_thuc_te / 520000) * (0.97 + ((r.thu_tu * 7) % 5) / 100)) : null,
  })),
};

/** 12 tháng của năm tài chính FY26-27 (T07.26 … T06.27). */
export const FY_MONTHS = Array.from({ length: 12 }, (_, i) => {
  const m = ((6 + i) % 12) + 1;
  const y = 2026 + Math.floor((6 + i) / 12);
  return { thu_tu: i + 1, thang: `T${String(m).padStart(2, "0")}.${String(y % 100).padStart(2, "0")}`, year: y, month: m };
});

/** Tháng (thu_tu) → khoảng ngày [from, to] yyyy-MM-dd. */
export function monthSpan(thu_tu: number) {
  const m = FY_MONTHS[thu_tu - 1];
  if (!m) return { from: "", to: "" };
  const p = (n: number) => String(n).padStart(2, "0");
  const last = new Date(m.year, m.month, 0).getDate();
  return { from: `${m.year}-${p(m.month)}-01`, to: `${m.year}-${p(m.month)}-${p(last)}` };
}

/* ---------------- Cấu trúc form (cấp 1 → 2 → 3, đúng thứ tự form) ---------------- */

export type FormLine = { cap: 1 | 2 | 3; ten: string; cap1: string; cap2: string; cap3: string | null; ghi_chu: string | null; phan_loai: PhanLoai | null };

export function buildStructure(rows: CostRow[]): FormLine[] {
  const first = rows.filter((r) => r.thu_tu === Math.min(...rows.map((x) => x.thu_tu)));
  const out: FormLine[] = [];
  const seen1 = new Set<string>();
  const seen2 = new Set<string>();
  for (const r of first) {
    if (!seen1.has(r.cap1)) {
      seen1.add(r.cap1);
      out.push({ cap: 1, ten: r.cap1, cap1: r.cap1, cap2: "", cap3: null, ghi_chu: null, phan_loai: null });
    }
    const k2 = `${r.cap1}||${r.cap2}`;
    if (!seen2.has(k2)) {
      seen2.add(k2);
      out.push({ cap: 2, ten: r.cap2, cap1: r.cap1, cap2: r.cap2, cap3: null, ghi_chu: r.cap3 ? null : r.ghi_chu, phan_loai: r.cap3 ? null : (r.phan_loai ?? null) });
    }
    if (r.cap3) out.push({ cap: 3, ten: r.cap3, cap1: r.cap1, cap2: r.cap2, cap3: r.cap3, ghi_chu: r.ghi_chu, phan_loai: r.phan_loai ?? null });
  }
  return out;
}

/* ---------------- Lưu cục bộ (tuỳ chọn, không bắt buộc) ---------------- */

const KEY = "stemtown.cost.v1";
export function loadSaved(): CostData | null {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const d = JSON.parse(s) as CostData;
    return Array.isArray(d?.chiPhi) && d.chiPhi.length ? d : null;
  } catch {
    return null;
  }
}
export function saveData(d: CostData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    /* bỏ qua */
  }
}
export function clearSaved() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* bỏ qua */
  }
}

/* ---------------- Excel: dựng workbook theo form ---------------- */

const COL0 = 4; // cột A=Cấp, B=Khoản mục, C=Ghi chú, D=Phân loại, E… = tháng
const FIRST_ROW = 5; // 0-based: dòng Excel 6 trở đi là dữ liệu

const colName = (c: number) => XLSX.utils.encode_col(c);
const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  const s = String(v).trim().replace(/\s/g, "");
  if (!s || s === "-") return null;
  // "1.234.567,5" (vi) hoặc "1,234,567.5" (en)
  const vi = /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^-?\d+,\d+$/.test(s);
  const n = Number(vi ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, ""));
  return isFinite(n) ? n : null;
};

function buildWorkbook(data: CostData | null, forReport?: { rows: unknown[][]; title: string }) {
  const structure = buildStructure(data ? data.chiPhi : SAMPLE.chiPhi);
  const wb = XLSX.utils.book_new();

  // Chỉ mục (tháng, khoản mục lá) -> giá trị
  const val = new Map<string, { kh: number | null; tt: number | null }>();
  if (data)
    for (const r of data.chiPhi) val.set(`${r.thu_tu}|${r.cap1}|${r.cap2}|${r.cap3 ?? ""}`, { kh: r.ke_hoach, tt: r.thuc_te });

  const aoa: unknown[][] = [];
  aoa.push(["STEMTOWN – CẤU TRÚC CHI PHÍ DASHBOARD FY26-27"]);
  aoa.push(["Điền số vào các dòng chi tiết (cấp lá); dòng tổng cấp 1/cấp 2 tự cộng. KH = kế hoạch, TT = thực tế (để trống nếu tháng chưa chốt). Đơn vị: VNĐ. Giữ nguyên cột Cấp và tên khoản mục."]);
  aoa.push([]);
  const h1: unknown[] = ["", "", "", ""];
  const h2: unknown[] = ["Cấp", "Khoản mục", "Ghi chú", "Phân loại"];
  for (const m of FY_MONTHS) {
    h1.push(m.thang, "");
    h2.push("KH", "TT");
  }
  h1.push("Cả năm", "");
  h2.push("KH", "TT");
  aoa.push(h1, h2);

  const rowOf: number[] = []; // chỉ số dòng 0-based theo structure
  structure.forEach((_, i) => rowOf.push(FIRST_ROW + i));
  const isLeaf = (i: number) => {
    const s = structure[i]!;
    const nx = structure[i + 1];
    return !nx || nx.cap <= s.cap;
  };
  const cells: Record<string, XLSX.CellObject> = {};
  const ncol = COL0 + 24 + 2;

  structure.forEach((s, i) => {
    const row: unknown[] = [s.cap, (s.cap === 3 ? "      " : s.cap === 2 ? "   " : "") + s.ten, s.ghi_chu ? `PL ${s.ghi_chu.replace(/^PL\s*/i, "")}` : "", s.phan_loai ?? ""];
    aoa.push(row);
    const r = rowOf[i]!;
    for (let c = COL0; c < ncol; c++) {
      const k = c - COL0;
      const isTotalCol = k >= 24;
      const monthIdx = Math.floor(k / 2) + 1;
      const isTT = k % 2 === 1;
      const ref = XLSX.utils.encode_cell({ r, c });
      if (isTotalCol) continue; // cột Cả năm điền công thức ở bước sau
      if (isLeaf(i)) {
        const x = val.get(`${monthIdx}|${s.cap1}|${s.cap2}|${s.cap3 ?? ""}`);
        const v = isTT ? x?.tt : x?.kh;
        if (v !== null && v !== undefined) cells[ref] = { t: "n", v };
      }
    }
  });

  // Dòng tổng: công thức cho cấp cha (sau khi biết toàn bộ hàng con)
  const colSum = (i: number, c: number): { f: string; v: number } => {
    const s = structure[i]!;
    const kids: number[] = [];
    for (let j = i + 1; j < structure.length && structure[j]!.cap > s.cap; j++) if (structure[j]!.cap === s.cap + 1) kids.push(j);
    return { f: kids.map((j) => `${colName(c)}${rowOf[j]! + 1}`).join("+"), v: 0 };
  };
  const calc = new Map<string, number>();
  const valueAt = (i: number, c: number): number => {
    const key = `${i}|${c}`;
    if (calc.has(key)) return calc.get(key)!;
    const ref = XLSX.utils.encode_cell({ r: rowOf[i]!, c });
    let v = 0;
    if (isLeaf(i)) v = (cells[ref]?.v as number | undefined) ?? 0;
    else {
      const s = structure[i]!;
      for (let j = i + 1; j < structure.length && structure[j]!.cap > s.cap; j++) if (structure[j]!.cap === s.cap + 1) v += valueAt(j, c);
    }
    calc.set(key, v);
    return v;
  };
  structure.forEach((_, i) => {
    if (isLeaf(i)) return;
    for (let c = COL0; c < COL0 + 24; c++) {
      const { f } = colSum(i, c);
      cells[XLSX.utils.encode_cell({ r: rowOf[i]!, c })] = { t: "n", f, v: valueAt(i, c) };
    }
  });
  // Cả năm cho dòng cha (cộng các tháng của chính dòng đó)
  structure.forEach((_, i) => {
    for (const isTT of [false, true]) {
      const c = COL0 + 24 + (isTT ? 1 : 0);
      let v = 0;
      for (let j = 0; j < 12; j++) v += valueAt(i, COL0 + j * 2 + (isTT ? 1 : 0));
      const r = rowOf[i]!;
      cells[XLSX.utils.encode_cell({ r, c })] = {
        t: "n",
        f: `SUM(${colName(COL0 + (isTT ? 1 : 0))}${r + 1}:${colName(COL0 + 22 + (isTT ? 1 : 0))}${r + 1})`,
        v,
      };
    }
  });
  // Dòng tổng chi phí
  const totalR = FIRST_ROW + structure.length;
  aoa.push(["", "TỔNG CHI PHÍ", ""]);
  const cap1Idx = structure.map((s, i) => (s.cap === 1 ? i : -1)).filter((i) => i >= 0);
  for (let c = COL0; c < ncol; c++) {
    let v = 0;
    for (const i of cap1Idx) v += (cells[XLSX.utils.encode_cell({ r: rowOf[i]!, c })]?.v as number) ?? 0;
    cells[XLSX.utils.encode_cell({ r: totalR, c })] = {
      t: "n",
      f: cap1Idx.map((i) => `${colName(c)}${rowOf[i]! + 1}`).join("+"),
      v,
    };
  }

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  Object.assign(ws, cells);
  ws["!ref"] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: totalR, c: ncol - 1 } });
  ws["!cols"] = [{ wch: 5 }, { wch: 46 }, { wch: 24 }, { wch: 14 }, ...Array.from({ length: 26 }, () => ({ wch: 14 }))];
  ws["!merges"] = [
    ...FY_MONTHS.map((_, j) => ({ s: { r: 3, c: COL0 + j * 2 }, e: { r: 3, c: COL0 + j * 2 + 1 } })),
    { s: { r: 3, c: COL0 + 24 }, e: { r: 3, c: COL0 + 25 } },
  ];
  XLSX.utils.book_append_sheet(wb, ws, "Chi phí");

  // Doanh thu
  const rev = new Map<number, RevRow>();
  (data?.doanhThu ?? []).forEach((r) => rev.set(r.thu_tu, r));
  const rAoa: unknown[][] = [["Tháng", "Doanh thu kế hoạch", "Doanh thu thực tế", "Volume kế hoạch (lượt khách)", "Volume thực tế (lượt khách)"]];
  for (const m of FY_MONTHS) {
    const r = rev.get(m.thu_tu);
    rAoa.push([m.thang, r?.dt_ke_hoach ?? "", r?.dt_thuc_te ?? "", r?.vol_ke_hoach ?? "", r?.vol_thuc_te ?? ""]);
  }
  const wr = XLSX.utils.aoa_to_sheet(rAoa);
  wr["!cols"] = [{ wch: 10 }, { wch: 22 }, { wch: 22 }, { wch: 28 }, { wch: 28 }];
  XLSX.utils.book_append_sheet(wb, wr, "Doanh thu & Volume");

  if (forReport) {
    const wp = XLSX.utils.aoa_to_sheet(forReport.rows);
    wp["!cols"] = [{ wch: 48 }, ...Array.from({ length: 7 }, () => ({ wch: 16 }))];
    XLSX.utils.book_append_sheet(wb, wp, forReport.title);
  }

  const guide = [
    ["HƯỚNG DẪN NHẬP LIỆU – CẤU TRÚC CHI PHÍ FY26-27"],
    [""],
    ["1. Sheet \"Chi phí\": điền KH (kế hoạch) và TT (thực tế) theo từng tháng T07.26 … T06.27 vào các dòng chi tiết. Dòng có công thức (cấp 1, cấp 2 có cấp 3 bên dưới, Tổng) tự cộng, không điền."],
    ["2. Cột Cấp: 1 = nhóm chi phí, 2 = mục trực thuộc, 3 = dòng chi tiết trong vùng SUBTOTAL của cấp 2. Giữ nguyên cột này và tên khoản mục."],
    ["3. Tháng chưa chốt: để trống ô TT. Tháng gần nhất có TT được xem là tháng chốt số."],
    ["4. Cột Ghi chú \"PL Kế toán chưa tách\": dashboard gắn dấu ⚠ cho các khoản mục này."],
    ["5. Sheet \"Doanh thu & Volume\": doanh thu và volume (số lượt khách = đơn B2C + học sinh B2B nghiệm thu) kế hoạch / thực tế theo tháng, dùng cho tỷ lệ Chi phí / Doanh thu, ngân sách linh hoạt và chi phí trên mỗi lượt khách."],
    ["5b. Cột Phân loại (Biến phí / Định phí / Bán biến đổi): hiện là BẢN NHÁP do Claude đề xuất, chờ Tài chính duyệt. Tài chính sửa trực tiếp cột này rồi import lại."],
    ["6. Đơn vị: VNĐ. Sau khi điền xong dùng nút Import Excel trên dashboard."],
  ];
  const wg = XLSX.utils.aoa_to_sheet(guide);
  wg["!cols"] = [{ wch: 140 }];
  XLSX.utils.book_append_sheet(wb, wg, "Hướng dẫn");
  return wb;
}

export function downloadCostTemplate() {
  // Template trống: cùng form, số liệu để trống
  XLSX.writeFile(buildWorkbook({ chiPhi: SAMPLE.chiPhi.map((r) => ({ ...r, ke_hoach: null, thuc_te: null })), doanhThu: [] }), "STEMTOWN_CAU_TRUC_CHI_PHI_FY26-27_template.xlsx");
}

export function exportCostExcel(data: CostData, report: unknown[][]) {
  XLSX.writeFile(buildWorkbook(data, { rows: report, title: "Báo cáo theo bộ lọc" }), "STEMTOWN_CAU_TRUC_CHI_PHI_FY26-27.xlsx");
}

/* ---------------- Excel: đọc file import ---------------- */

export type CostImportResult = { data: CostData; warnings: string[]; leaves: number };

export async function parseCostFile(file: File): Promise<CostImportResult> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheet = wb.Sheets["Chi phí"] ?? wb.Sheets[wb.SheetNames[0]!];
  if (!sheet) throw new Error("File không có sheet nào.");
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: null });

  // Tìm dòng tiêu đề tháng (chứa các nhãn Txx.yy)
  const re = /^T(\d{1,2})\.(\d{2})$/;
  let hdr = -1;
  for (let i = 0; i < Math.min(grid.length, 15); i++) if ((grid[i] ?? []).some((c) => typeof c === "string" && re.test(c.trim()))) { hdr = i; break; }
  if (hdr < 0) throw new Error("Không tìm thấy dòng tháng (T07.26, T08.26…). Hãy dùng đúng template.");
  const monthCols: { c: number; thu_tu: number; thang: string; tt: boolean }[] = [];
  const sub = grid[hdr + 1] ?? [];
  (grid[hdr] ?? []).forEach((cell, c) => {
    const m = typeof cell === "string" ? re.exec(cell.trim()) : null;
    if (!m) return;
    const mm = Number(m[1]);
    const thu_tu = ((mm - 7 + 12) % 12) + 1;
    const thang = `T${String(mm).padStart(2, "0")}.${m[2]}`;
    const a = String(sub[c] ?? "").trim().toUpperCase();
    const b = String(sub[c + 1] ?? "").trim().toUpperCase();
    // KH ở cột c, TT ở cột c+1 (nếu tiêu đề phụ nói ngược lại thì đảo)
    if (a === "TT" && b === "KH") {
      monthCols.push({ c, thu_tu, thang, tt: true }, { c: c + 1, thu_tu, thang, tt: false });
    } else monthCols.push({ c, thu_tu, thang, tt: false }, { c: c + 1, thu_tu, thang, tt: true });
  });
  if (!monthCols.length) throw new Error("Không đọc được cột tháng.");

  // Cột Cấp / Khoản mục / Ghi chú: tìm theo tiêu đề, mặc định A/B/C
  const head = grid[hdr + 1] ?? [];
  const find = (name: string, def: number) => {
    const i = head.findIndex((x) => typeof x === "string" && x.trim().toLowerCase() === name);
    return i >= 0 ? i : def;
  };
  const cCap = find("cấp", 0);
  const cTen = find("khoản mục", 1);
  const cNote = find("ghi chú", 2);
  const cPL = head.findIndex((x) => typeof x === "string" && x.trim().toLowerCase().startsWith("phân loại"));

  type L = { cap: number; ten: string; note: string; pl: PhanLoai | null; r: number };
  const lines: L[] = [];
  for (let r = hdr + 2; r < grid.length; r++) {
    const g = grid[r] ?? [];
    const cap = Number(g[cCap]);
    const ten = String(g[cTen] ?? "").trim();
    if (!ten || ![1, 2, 3].includes(cap)) continue; // bỏ dòng tổng / dòng trống
    const plRaw = cPL >= 0 ? String(g[cPL] ?? "").trim().toLowerCase() : "";
    const pl = PHAN_LOAI.find((x) => x.toLowerCase() === plRaw) ?? null;
    lines.push({ cap, ten, note: String(g[cNote] ?? "").trim(), pl, r });
  }
  if (!lines.length) throw new Error("Không có dòng khoản mục nào (cột Cấp = 1/2/3).");

  const warnings: string[] = [];
  const chiPhi: CostRow[] = [];
  let c1 = "";
  let c2 = "";
  let leaves = 0;
  lines.forEach((l, i) => {
    if (l.cap === 1) { c1 = l.ten; c2 = ""; }
    if (l.cap === 2) c2 = l.ten;
    const nx = lines[i + 1];
    const leaf = !nx || nx.cap <= l.cap;
    if (!leaf) return;
    if (l.cap === 1) { warnings.push(`Nhóm "${l.ten}" không có mục con – bỏ qua.`); return; }
    if (!c1 || (l.cap === 3 && !c2)) { warnings.push(`Dòng ${l.r + 1}: thiếu cấp cha – bỏ qua.`); return; }
    leaves++;
    const g = grid[l.r] ?? [];
    const byMonth = new Map<number, { thang: string; kh: number | null; tt: number | null }>();
    for (const mc of monthCols) {
      const cur = byMonth.get(mc.thu_tu) ?? { thang: mc.thang, kh: null, tt: null };
      const v = num(g[mc.c]);
      if (mc.tt) cur.tt = v; else cur.kh = v;
      byMonth.set(mc.thu_tu, cur);
    }
    for (const [thu_tu, v] of [...byMonth.entries()].sort((a, b) => a[0] - b[0]))
      chiPhi.push({
        thang: v.thang,
        thu_tu,
        cap1: c1,
        cap2: l.cap === 2 ? l.ten : c2,
        cap3: l.cap === 3 ? l.ten : null,
        ghi_chu: l.note || null,
        phan_loai: l.pl ?? draftClass(c1, l.cap === 2 ? l.ten : c2, l.cap === 3 ? l.ten : null),
        ke_hoach: v.kh,
        thuc_te: v.tt,
      });
  });
  if (!chiPhi.length) throw new Error("Không có dòng chi tiết nào để nhập.");

  // Doanh thu
  const doanhThu: RevRow[] = [];
  const sr = wb.Sheets["Doanh thu & Volume"] ?? wb.Sheets["Doanh thu"];
  if (sr) {
    for (const g of XLSX.utils.sheet_to_json<unknown[]>(sr, { header: 1, raw: true, defval: null }).slice(1)) {
      const m = typeof g[0] === "string" ? re.exec(g[0].trim()) : null;
      if (!m) continue;
      doanhThu.push({
        thang: `T${String(Number(m[1])).padStart(2, "0")}.${m[2]}`,
        thu_tu: ((Number(m[1]) - 7 + 12) % 12) + 1,
        dt_ke_hoach: num(g[1]),
        dt_thuc_te: num(g[2]),
        vol_ke_hoach: num(g[3]),
        vol_thuc_te: num(g[4]),
      });
    }
  } else warnings.push('Không có sheet "Doanh thu" – tỷ lệ Chi phí/Doanh thu sẽ trống.');
  return { data: { chiPhi, doanhThu: doanhThu.sort((a, b) => a.thu_tu - b.thu_tu) }, warnings, leaves };
}
