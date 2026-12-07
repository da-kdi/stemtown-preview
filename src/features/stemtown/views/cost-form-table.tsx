import { useMemo, useState } from "react";

import { FY_MONTHS, buildStructure, type CostRow, type PhanLoai } from "@/features/stemtown/lib/cost-data";
import { cn } from "@/lib/utils";

type Line = {
  cap: 0 | 1 | 2 | 3;
  ten: string;
  ghiChu: string | null;
  pl: PhanLoai | null;
  kh: (number | null)[];
  tt: (number | null)[];
};

const add = (a: number | null, b: number | null) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));
const sumArr = (xs: (number | null)[]) => xs.reduce<number | null>((s, v) => add(s, v), null);

/** Dạng bảng đúng form gốc: Cấp | Khoản mục | Ghi chú | Phân loại | mỗi tháng KH + TT | Cả năm. */
export function CostFormTable({ rows }: { rows: CostRow[] }) {
  const [unit, setUnit] = useState<"vnd" | "tr">("vnd");

  const lines = useMemo<Line[]>(() => {
    const N = FY_MONTHS.length;
    const empty = () => Array<number | null>(N).fill(null);
    const leaf = new Map<string, { kh: (number | null)[]; tt: (number | null)[] }>();
    for (const r of rows) {
      const k = `${r.cap1}||${r.cap2}||${r.cap3 ?? ""}`;
      const e = leaf.get(k) ?? { kh: empty(), tt: empty() };
      const i = r.thu_tu - 1;
      if (i >= 0 && i < N) {
        e.kh[i] = add(e.kh[i], r.ke_hoach);
        e.tt[i] = add(e.tt[i], r.thuc_te);
      }
      leaf.set(k, e);
    }
    const struct = buildStructure(rows);
    const sumOf = (pred: (f: (typeof struct)[number]) => boolean) => {
      const kh = empty(), tt = empty();
      for (const f of struct) {
        if (f.cap === 1 || !pred(f)) continue;
        // chỉ cộng dòng lá: cấp 3, hoặc cấp 2 không có cấp 3
        const hasChild = f.cap === 2 && struct.some((x) => x.cap === 3 && x.cap1 === f.cap1 && x.cap2 === f.cap2);
        if (hasChild) continue;
        const e = leaf.get(`${f.cap1}||${f.cap2}||${f.cap3 ?? ""}`);
        if (!e) continue;
        for (let i = 0; i < N; i++) { kh[i] = add(kh[i], e.kh[i]); tt[i] = add(tt[i], e.tt[i]); }
      }
      return { kh, tt };
    };
    const out: Line[] = [];
    for (const f of struct) {
      if (f.cap === 1) {
        const s = sumOf((x) => x.cap1 === f.cap1);
        out.push({ cap: 1, ten: f.ten, ghiChu: null, pl: null, ...s });
      } else if (f.cap === 2) {
        const hasChild = struct.some((x) => x.cap === 3 && x.cap1 === f.cap1 && x.cap2 === f.cap2);
        const s = hasChild ? sumOf((x) => x.cap1 === f.cap1 && x.cap2 === f.cap2) : (leaf.get(`${f.cap1}||${f.cap2}||`) ?? { kh: empty(), tt: empty() });
        out.push({ cap: 2, ten: f.ten, ghiChu: f.ghi_chu, pl: f.phan_loai, ...s });
      } else {
        const s = leaf.get(`${f.cap1}||${f.cap2}||${f.cap3 ?? ""}`) ?? { kh: empty(), tt: empty() };
        out.push({ cap: 3, ten: f.ten, ghiChu: f.ghi_chu, pl: f.phan_loai, ...s });
      }
    }
    const tot = sumOf(() => true);
    out.push({ cap: 0, ten: "Tổng chi phí", ghiChu: null, pl: null, ...tot });
    return out;
  }, [rows]);

  const fmt = (v: number | null) =>
    v == null ? "" : unit === "tr" ? new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(v / 1e6) : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(v);

  const lastTT = Math.max(0, ...rows.filter((r) => r.thuc_te != null).map((r) => r.thu_tu));
  const H = "border border-border/60 bg-[#1C4C97] px-2 py-1.5 text-center text-xs font-semibold text-white";

  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          Form gốc: KH = kế hoạch, TT = thực tế. Dòng nhóm / mục tự cộng từ dòng chi tiết. Tháng chưa chốt để trống TT.
        </p>
        <div className="inline-flex overflow-hidden rounded-md border border-input text-xs">
          {(["vnd", "tr"] as const).map((u) => (
            <button key={u} type="button" onClick={() => setUnit(u)}
              className={cn("px-2.5 py-1 font-semibold transition-colors", unit === u ? "bg-[#1C4C97] text-white" : "bg-background text-muted-foreground hover:bg-secondary")}>
              {u === "vnd" ? "VNĐ" : "Triệu đồng"}
            </button>
          ))}
        </div>
      </div>
      <div className="max-h-[70vh] overflow-auto rounded-lg border border-border/60">
        <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
          <thead className="sticky top-0 z-20">
            <tr>
              <th rowSpan={2} className={cn(H, "sticky left-0 z-30 min-w-[300px] text-left")}>Khoản mục</th>
              <th rowSpan={2} className={cn(H, "min-w-[96px]")}>Phân loại</th>
              <th rowSpan={2} className={cn(H, "min-w-[170px]")}>Ghi chú</th>
              {FY_MONTHS.map((m) => (
                <th key={m.thu_tu} colSpan={2} className={H}>{m.thang}</th>
              ))}
              <th colSpan={2} className={cn(H, "bg-[#E36511]")}>Cả năm</th>
            </tr>
            <tr>
              {[...FY_MONTHS.map((m) => m.thu_tu), 0].flatMap((k) => [
                <th key={`k${k}`} className={cn(H, "top-8 bg-[#2C8FF9] min-w-[92px]", k === 0 && "bg-[#E36511]")}>KH</th>,
                <th key={`t${k}`} className={cn(H, "top-8 bg-[#1C4C97] min-w-[92px]", k === 0 && "bg-[#E36511]")}>TT</th>,
              ])}
            </tr>
          </thead>
          <tbody>
            {lines.map((l, ri) => {
              const bg = l.cap === 0 ? "bg-[#DCEBFB]" : l.cap === 1 ? "bg-[#EAF3FD]" : l.cap === 2 ? "bg-card" : "bg-card";
              const bold = l.cap <= 1;
              const cell = "border-b border-r border-border/50 px-2 py-1 text-right tabular-nums";
              const yKh = sumArr(l.kh), yTt = sumArr(l.tt.map((v, i) => (i + 1 <= lastTT ? v : null)));
              return (
                <tr key={ri} className={cn(bg, bold && "font-semibold")}>
                  <td className={cn("sticky left-0 z-10 border-b border-r border-border/50 px-2 py-1", bg, l.cap === 1 && "text-[#1C4C97]")}
                    style={{ paddingLeft: l.cap === 3 ? 34 : l.cap === 2 ? 20 : 8 }}>
                    {l.ten}
                  </td>
                  <td className={cn("border-b border-r border-border/50 px-2 py-1 text-center", l.pl === "Biến phí" ? "text-[#E36511]" : "text-[#1C4C97]")}>{l.pl ?? ""}</td>
                  <td className="border-b border-r border-border/50 px-2 py-1 text-muted-foreground">{l.ghiChu ?? ""}</td>
                  {l.kh.flatMap((kh, i) => {
                    const tt = l.tt[i];
                    const over = kh != null && tt != null && kh > 0 && tt > kh * 1.05;
                    return [
                      <td key={`k${i}`} className={cell}>{fmt(kh)}</td>,
                      <td key={`t${i}`} className={cn(cell, over && "text-[#E36511]")}>{fmt(tt)}</td>,
                    ];
                  })}
                  <td className={cn(cell, "bg-[#FFF3EA]")}>{fmt(yKh)}</td>
                  <td className={cn(cell, "bg-[#FFF3EA]")}>{fmt(yTt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">Cả năm: KH = cộng 12 tháng; TT = cộng các tháng đã chốt (đến {FY_MONTHS[Math.max(lastTT, 1) - 1]?.thang}). Chữ cam: TT vượt KH trên 5%.</p>
    </div>
  );
}
