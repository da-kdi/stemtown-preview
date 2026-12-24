import { useMemo, useState } from "react";
import * as XLSX from "xlsx-js-style";
import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

const vn = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const PAGE = 100;

type Sty = { font?: { bold?: boolean; italic?: boolean; sz?: number; color?: { rgb?: string } }; fill?: { fgColor?: { rgb?: string } }; alignment?: { horizontal?: string; indent?: number; wrapText?: boolean } };
/** Style của ô (cùng bộ style ghi ra file xlsx) → CSS, để xem trên web giống file xuất. */
function cssOf(c: XLSX.CellObject | undefined): CSSProperties {
  const st = (c as unknown as { s?: Sty } | undefined)?.s;
  if (!st) return {};
  const o: CSSProperties = {};
  if (st.font?.bold) o.fontWeight = 700;
  if (st.font?.italic) o.fontStyle = "italic";
  if (st.font?.sz) o.fontSize = st.font.sz >= 14 ? 15 : st.font.sz <= 8 ? 10 : 12;
  if (st.font?.color?.rgb) o.color = "#" + st.font.color.rgb;
  if (st.fill?.fgColor?.rgb) o.backgroundColor = "#" + st.fill.fgColor.rgb;
  if (st.alignment?.horizontal) o.textAlign = st.alignment.horizontal as CSSProperties["textAlign"];
  if (st.alignment?.indent) o.paddingLeft = 6 + st.alignment.indent * 14;
  if (st.alignment?.wrapText) Object.assign(o, { whiteSpace: "normal", maxWidth: 760, verticalAlign: "top" });
  return o;
}

type Arr = { f: string; origin: string };
function show(c: XLSX.CellObject | undefined, formulas: boolean, arr?: Arr): string {
  if (!c) return "";
  if (formulas && c.f) return arr && arr.origin ? "{=" + c.f + "}" : "=" + c.f;
  if (formulas && arr) return "↑ " + arr.origin;
  const v = c.v;
  if (v === undefined || v === null || v === "") return "";
  if (typeof v === "number") {
    const z = String(c.z ?? "");
    if (z.includes("mm") && z.includes("yy")) {
      const d = new Date(Math.round((v - 25569) * 86400000));
      return `T${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCFullYear()).slice(2)}`;
    }
    return vn.format(v);
  }
  return String(v);
}

/** Xem một sheet như Google Sheets: tiêu đề cột A, B, C…, số dòng, bật/tắt công thức, thanh fx khi bấm ô. */
export function SheetGrid({ ws, name, defaultFormulas = false, freezeCols = 0 }: { ws: XLSX.WorkSheet; name: string; defaultFormulas?: boolean; freezeCols?: number }) {
  const [formulas, setFormulas] = useState(defaultFormulas);
  const [sel, setSel] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const range = useMemo(() => XLSX.utils.decode_range(ws["!ref"] ?? "A1:A1"), [ws]);
  const cols = Array.from({ length: Math.min(range.e.c + 1, 120) }, (_, i) => i);
  const nRows = range.e.r + 1;
  const pages = Math.max(1, Math.ceil(nRows / PAGE));
  const r0 = page * PAGE;
  const rows = Array.from({ length: Math.min(PAGE, nRows - r0) }, (_, i) => r0 + i);
  const widths = (ws["!cols"] ?? []) as { wch?: number }[];
  const colW = (c: number) => Math.max(56, Math.min(380, Math.round((widths[c]?.wch ?? 10) * 7.5)));
  const selCell = sel ? (ws[sel] as XLSX.CellObject | undefined) : undefined;
  // công thức mảng (ARRAYFORMULA): ô đầu giữ công thức, các ô còn lại thuộc vùng của nó
  const arrays = useMemo(() => {
    const m = new Map<string, Arr>();
    for (const k of Object.keys(ws)) {
      const c = ws[k] as XLSX.CellObject & { F?: string };
      if (k[0] === "!" || !c.F || !c.f) continue;
      const rg = XLSX.utils.decode_range(c.F);
      for (let r = rg.s.r; r <= rg.e.r; r++) for (let cc = rg.s.c; cc <= rg.e.c; cc++) m.set(XLSX.utils.encode_cell({ r, c: cc }), { f: c.f, origin: k });
    }
    return m;
  }, [ws]);
  const selArr = sel ? arrays.get(sel) : undefined;
  const hasF = useMemo(() => Object.keys(ws).some((k) => k[0] !== "!" && (ws[k] as XLSX.CellObject).f), [ws]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-foreground">{name}</span>
        {hasF && (
          <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-input bg-card px-2 py-1">
            <input type="checkbox" checked={formulas} onChange={(e) => setFormulas(e.target.checked)} />
            Hiện công thức trong ô (ARRAYFORMULA)
          </label>
        )}
        <span className="text-muted-foreground">{nRows} dòng × {range.e.c + 1} cột</span>
        {pages > 1 && (
          <span className="ml-auto flex items-center gap-1">
            <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded border border-input px-2 py-0.5 disabled:opacity-40">‹</button>
            <span>Dòng {r0 + 1}–{r0 + rows.length}</span>
            <button type="button" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="rounded border border-input px-2 py-0.5 disabled:opacity-40">›</button>
          </span>
        )}
      </div>
      <div className="flex items-start gap-2 rounded-md border border-input bg-card px-2 py-1 font-mono text-xs" style={{ minHeight: 28 }}>
        <span className="shrink-0 font-semibold text-[#1C4C97]">{sel ?? "—"}</span>
        <span className="shrink-0 italic text-muted-foreground">fx</span>
        <span className="min-w-0 break-all">{selArr ? `=ARRAYFORMULA(${selArr.f})` : selCell ? (selCell.f ? "=" + selCell.f : String(selCell.v ?? "")) : ""}</span>
        {selArr && <span className="ml-auto shrink-0 text-muted-foreground">công thức ở {selArr.origin}, chạy cả cột → {show({ ...(selCell ?? { t: "z" }), f: undefined } as XLSX.CellObject, false)}</span>}
      </div>
      <div className="max-h-[70vh] overflow-auto rounded-md border border-input">
        <table className="border-collapse text-xs" style={{ fontFamily: "Segoe UI, sans-serif", tableLayout: "fixed", width: 36 + cols.reduce((t, c) => t + colW(c), 0) }}>
          <colgroup>
            <col style={{ width: 36 }} />
            {cols.map((c) => <col key={c} style={{ width: colW(c) }} />)}
          </colgroup>
          <thead className="sticky top-0 z-10">
            <tr>
              <th className="sticky left-0 z-20 border border-input bg-secondary px-1" style={{ minWidth: 36 }} />
              {cols.map((c) => (
                <th key={c} className="border border-input bg-secondary px-2 py-0.5 font-medium text-muted-foreground" >
                  {XLSX.utils.encode_col(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r}>
                <th className="sticky left-0 z-10 border border-input bg-secondary px-1 text-right font-normal text-muted-foreground">{r + 1}</th>
                {cols.map((c) => {
                  const addr = XLSX.utils.encode_cell({ r, c });
                  const cell = ws[addr] as XLSX.CellObject | undefined;
                  const ar = arrays.get(addr);
                  const txt = show(cell, formulas, ar ? { ...ar, origin: ar.origin === addr ? "" : ar.origin } : undefined);
                  const nextCell = ws[XLSX.utils.encode_cell({ r, c: c + 1 })] as XLSX.CellObject | undefined;
                  const spill = typeof cell?.v === "string" && cell.v !== "" && !cell.f && (nextCell === undefined || nextCell.v === "" || nextCell.v === undefined) && !(cell as unknown as { s?: { alignment?: { wrapText?: boolean } } }).s?.alignment?.wrapText;
                  const isNum = cell?.t === "n" && !(formulas && (cell.f || ar));
                  return (
                    <td
                      key={c}
                      onClick={() => setSel(addr)}
                      title={ar ? `ARRAYFORMULA ở ${ar.origin}` : cell?.f ? "=" + cell.f : undefined}
                      className={cn("cursor-cell border border-input px-1.5 py-0.5", isNum && "text-right tabular-nums", sel === addr && "outline outline-2 outline-[#2C8FF9]")}
                      style={{ maxWidth: formulas && cell?.f ? 380 : 420, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", ...cssOf(cell), ...(spill ? { overflow: "visible", textOverflow: "clip", position: "relative", zIndex: 1 } : {}) }}
                    >
                      {txt}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
