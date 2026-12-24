import { useMemo, useState } from "react";

import { DataTableView } from "@/features/stemtown/components/data-table-view";
import type { Column } from "@/features/stemtown/components/fact-table";
import type { AcctResult, AcctSheetView } from "@/features/stemtown/lib/cost-accounting-import";
import type { CostRow } from "@/features/stemtown/lib/cost-data";
import { buildFullWorkbook, CS_NAME, GUIDE_NAME, MP_NAME } from "@/features/stemtown/lib/cost-accounting-workbook";
import { SheetGrid } from "@/features/stemtown/views/sheet-grid";
import { CostFormTable } from "@/features/stemtown/views/cost-form-table";
import { cn } from "@/lib/utils";

function SheetTable({ v }: { v: AcctSheetView }) {
  const columns = useMemo<Column<string[]>[]>(
    () => v.headers.map((h, i) => ({ key: `c${i}`, header: h, align: v.right[i] ? ("right" as const) : undefined, noTruncate: ["Code TC", "Tính vào", "Công thức mapping"].includes(h), render: (r: string[]) => r[i] ?? "" })),
    [v],
  );
  return <DataTableView columns={columns} rows={v.rows} fileName={v.key} pageSize={50} showFilterRow={false} />;
}

const MEANING: Record<string, string> = {
  led: "Data chi phí tổng: chi phí chi một lần.",
  ccdc: "CCDC: Công cụ dụng cụ.",
  cptt: "CPTT: Chi phí trả trước.",
  tscd: "TSCĐ: Tài sản cố định.",
};

/** "Dạng bảng" khi đã import file kế toán: các sheet của template + sheet output có công thức, xuất 1 file xlsx đủ sheet. */
export function AccountingTables({ res, rows }: { res: AcctResult; rows: CostRow[] }) {
  const wb = useMemo(() => buildFullWorkbook(res), [res]);
  const grids = [CS_NAME, MP_NAME, res.model.codeSheet];
  const tabs = [
    { key: "g:" + CS_NAME, title: "Cấu trúc CP (output)" },
    { key: "g:" + MP_NAME, title: "Map code" },
    { key: "g:" + res.model.codeSheet, title: "Code" },
    ...res.views.filter((v) => v.key !== "map").map((v) => ({ key: v.key, title: v.title })),
    { key: "form", title: "Dạng form (KH / TH)" },
    { key: "g:" + GUIDE_NAME, title: GUIDE_NAME },
  ];
  const [tab, setTab] = useState("g:" + CS_NAME);
  const view = res.views.find((v) => v.key === tab);
  const gname = tab.startsWith("g:") ? tab.slice(2) : null;
  void grids;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-x-2 gap-y-2 border-b border-border pb-2 sm:pb-3">
        <div className="flex min-w-0 flex-1 flex-nowrap items-end gap-x-1 overflow-x-auto sm:flex-wrap sm:overflow-visible" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                "shrink-0 whitespace-nowrap border-b-[3px] px-3 pb-2 pt-1 text-sm font-medium transition-colors sm:px-4",
                tab === t.key ? "border-[#2C8FF9] font-semibold text-[#2C8FF9]" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.title}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {gname === GUIDE_NAME
          ? "Giải thích logic mapping và cách kiểm tra số."
          : gname === CS_NAME
          ? "Sheet output: công thức cộng theo code từ Map code, cha = trực tiếp + các con. Bấm ô để xem công thức ở thanh fx hoặc bật “Hiện công thức trong ô”."
          : gname === MP_NAME
            ? "Tên kế toán → code (tra bảng K:L sheet Code) và SUMIFS theo tháng từ 4 sheet dữ liệu. Dòng 4 phải bằng 0."
            : gname
              ? "Sheet Code của template (định nghĩa code và cấu trúc của Tài chính)."
              : tab === "form"
                ? "Dạng form gốc: KH để trống vì file kế toán chưa có kế hoạch."
                : (MEANING[view?.key ?? ""] ? MEANING[view!.key] + " " : "") + (view?.note ?? "") + " Các cột Code TC / Tính vào / Công thức mapping chỉ để xem trên web, không có trong file xuất."}
      </p>
      {gname && wb.Sheets[gname] && <SheetGrid key={gname} ws={wb.Sheets[gname]!} name={gname} defaultFormulas={gname !== res.model.codeSheet} />}
      {tab === "form" && <CostFormTable rows={rows} />}
      {view && <SheetTable key={view.key} v={view} />}
    </div>
  );
}
