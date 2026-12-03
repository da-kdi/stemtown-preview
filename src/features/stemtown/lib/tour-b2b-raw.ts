/**
 * Lớp dữ liệu thô của Lịch tour B2B: một nguồn duy nhất là "bản ghi" theo tên cột của file Sales.
 * - `expandCompact`: đọc data/lich-tour-v2.json (dạng gọn cols + rows) thành bản ghi.
 * - `recordsToRaw`: bản ghi -> dòng thô theo thứ tự cột RAW_KEYS để `normalize` (tour-b2b.ts) xử lý.
 * Không import module nào khác của dashboard để tránh vòng phụ thuộc.
 */

export type Rec = Record<string, unknown>;
export type RawRow = unknown[];

/** Thứ tự cột thô mà normalize() đọc. */
export const RAW_KEYS = [
  "row", "A", "thang", "ngay", "gio", "hs", "tt", "khoi", "an", "xe", "note1", "gv", "pt", "lh", "ten", "kv", "sale",
  "yte", "anh", "tiendo", "gia", "dttt", "dtdk", "note2", "ac",
] as const;

/** Tên cột trong bản ghi (khớp TOUR_COLUMNS của dashboard + vài cột thêm của bản v2). */
const REC_NAME: Record<(typeof RAW_KEYS)[number], string> = {
  row: "_row", A: "Cột A", thang: "Tháng", ngay: "Ngày tham quan", gio: "Khung giờ", hs: "SL HS", tt: "SL TT", khoi: "Khối lớp",
  an: "Ăn trưa", xe: "Xe", note1: "Note", gv: "Số lượng GV", pt: "Người phụ trách", lh: "Thông tin liên hệ", ten: "Tên trường",
  kv: "Khu vực", sale: "Sale", yte: "Yêu cầu y tế", anh: "Được sử dụng hình ảnh", tiendo: "Tiến độ", gia: "Giá vé",
  dttt: "DT THỰC TẾ", dtdk: "Doanh thu dự kiến", note2: "Note 2", ac: "AC Vận hành",
};

type Compact = { source: string; received: string; cols: string[]; rows: unknown[][] };

/** Cột kiểu cờ 0/1 trong file gọn, lưu thành "TRUE"/"FALSE" như file Sales xuất ra. */
const FLAG_COLS = new Set(["Yêu cầu y tế", "Được sử dụng hình ảnh"]);

export function expandCompact(c: Compact): Rec[] {
  return c.rows.map((r) => {
    const o: Rec = {};
    c.cols.forEach((name, i) => {
      const v = r[i] ?? null;
      o[name] = FLAG_COLS.has(name) && (v === 0 || v === 1) ? (v === 1 ? "TRUE" : "FALSE") : v;
    });
    return o;
  });
}

const truthy = (v: unknown) => v === true || (typeof v === "string" && /^(true|1|có|x)$/i.test(v.trim()));
const pick = (o: Rec, ...names: string[]) => {
  for (const n of names) if (o[n] !== undefined) return o[n];
  return null;
};

/** "2026-05" hoặc "05/2026" hoặc "Tháng 5/2026" -> "2026-05-01"; không hiểu thì giữ nguyên. */
function monthToDate(v: unknown): unknown {
  if (typeof v !== "string") return v ?? null;
  const s = v.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s;
  let m = /^(\d{4})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, "0")}-01`;
  m = /(\d{1,2})[/-](\d{4})/.exec(s);
  if (m) return `${m[2]}-${String(m[1]).padStart(2, "0")}-01`;
  return s;
}

export function recordsToRaw(recs: Rec[]): RawRow[] {
  return recs.map((o, i) => {
    const out: unknown[] = RAW_KEYS.map((k) => {
      const names = k === "tt" ? [REC_NAME.tt, "SL TT điểm danh", "SL TT\nđiểm danh"] : k === "ac" ? [REC_NAME.ac, "AC Vận hành"] : [REC_NAME[k]];
      return pick(o, ...names);
    });
    const ix = (k: (typeof RAW_KEYS)[number]) => RAW_KEYS.indexOf(k);
    out[ix("row")] = typeof o._row === "number" ? o._row : i + 2;
    out[ix("thang")] = monthToDate(out[ix("thang")]);
    out[ix("yte")] = truthy(out[ix("yte")]);
    out[ix("anh")] = truthy(out[ix("anh")]);
    // File CSV cũ đổi ô trống thành 0: SL HS = 0 mà không có giá và doanh thu thì coi là dòng không có học sinh.
    if (out[ix("hs")] === 0 && !out[ix("gia")] && !out[ix("dtdk")]) out[ix("hs")] = null;
    return out;
  });
}

export { REC_NAME };
