/**
 * Adapter file Excel "STEM Town - Lịch tour B2B.xlsx" -> bản ghi theo tên cột của file Sales.
 * Nhận cột theo TÊN (không theo vị trí); hàng tiêu đề là hàng có ô "Ngày tham quan".
 */
import * as XLSX from "xlsx";

import { RAW_KEYS, REC_NAME, type Rec } from "@/features/stemtown/lib/tour-b2b-raw";

const HMAP: Record<string, (typeof RAW_KEYS)[number]> = {
  "tháng": "thang", "ngày tham quan": "ngay", "khung giờ": "gio", "sl hs": "hs", "sl tt điểm danh": "tt", "khối lớp": "khoi",
  "ăn trưa": "an", xe: "xe", "số lượng gv": "gv", "người phụ trách": "pt", "thông tin liên hệ": "lh", "tên trường": "ten",
  "khu vực": "kv", sale: "sale", "yêu cầu y tế": "yte", "được sử dụng hình ảnh": "anh", "tiến độ": "tiendo", "giá vé": "gia",
  "dt thực tế": "dttt", "doanh thu dự kiến": "dtdk", "ac vận hành": "ac",
};
const pad = (n: number) => String(n).padStart(2, "0");
const serial = (n: number) => {
  const d = new Date(Math.round((n - 25569) * 864e5));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
const tod = (n: number) => {
  const m = Math.round((((n % 1) + 1) % 1) * 1440);
  return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
};

export function adaptWorkbook(buf: ArrayBuffer): Rec[] {
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets["Lịch tour"] ?? wb.Sheets[wb.SheetNames[0]!];
  if (!ws) throw new Error("File không có sheet nào.");
  const A = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null });
  const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  const hi = A.findIndex((r) => r && r.some((c) => norm(c) === "ngày tham quan"));
  if (hi < 0) throw new Error('Không thấy cột "Ngày tham quan". Hãy dùng đúng form Lịch tour của Sales.');
  const idx: Partial<Record<(typeof RAW_KEYS)[number], number>> = { A: 0 };
  let nn = 0;
  (A[hi] as unknown[]).forEach((c, i) => {
    const n = norm(c);
    if (n === "note") idx[nn++ ? "note2" : "note1"] = i;
    else if (n === "sl tt điểm danh" || n === "sl tt") idx.tt ??= i;
    else {
      const k = HMAP[n];
      if (k && idx[k] == null) idx[k] = i;
    }
  });
  const miss = (["ngay", "ten", "hs", "gia", "sale"] as const).filter((k) => idx[k] == null);
  if (miss.length) throw new Error(`File thiếu cột: ${miss.map((k) => REC_NAME[k]).join(", ")}.`);
  const out: Rec[] = [];
  for (let r = hi + 1; r < A.length; r++) {
    const a = (A[r] ?? []) as unknown[];
    const o: Rec = {};
    RAW_KEYS.forEach((k) => {
      let v: unknown = k === "row" ? r + 1 : idx[k] == null ? null : (a[idx[k]!] ?? null);
      if (k === "thang" && typeof v === "number") v = serial(v).slice(0, 7);
      if (k === "ngay" && typeof v === "number") v = v > 1000 ? serial(v) : null;
      if (k === "gio" && typeof v === "number") v = tod(v);
      if ((k === "yte" || k === "anh") && typeof v === "boolean") v = v ? "TRUE" : "FALSE";
      o[REC_NAME[k]] = v;
    });
    if ([o["Ngày tham quan"], o["Khung giờ"], o["SL HS"], o["Tên trường"], o["Sale"], o["Giá vé"]].some((v) => v != null && v !== "" && v !== false)) out.push(o);
  }
  if (!out.length) throw new Error("File không có dòng tour nào.");
  return out;
}
