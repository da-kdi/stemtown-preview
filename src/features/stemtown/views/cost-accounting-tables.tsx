import { useMemo, useState } from "react";

import { DataTableView } from "@/features/stemtown/components/data-table-view";
import type { Column } from "@/features/stemtown/components/fact-table";
import type { AcctLine, AcctResult, AcctSheetView } from "@/features/stemtown/lib/cost-accounting-import";
import { FY_MONTHS, type CostRow } from "@/features/stemtown/lib/cost-data";
import { CostFormTable } from "@/features/stemtown/views/cost-form-table";
import { cn } from "@/lib/utils";

const vn = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });
const fmt = (v: number | null) => (v == null ? "" : vn.format(v));

/** Bảng kết quả cấu trúc: Code | Khoản mục | VC/FC | 12 tháng | Cả năm | Công thức mapping. */
function ResultTable({ lines }: { lines: AcctLine[] }) {
  const columns = useMemo<Column<AcctLine>[]>(
    () => [
      { key: "code", header: "Code", render: (r) => r.code },
      {
        key: "ten",
        header: "Khoản mục",
        noTruncate: true,
        render: (r) => `${"\u00A0\u00A0\u00A0".repeat(Math.max(0, r.level - 1))}${r.ten}`,
        cellStyle: (r) => (r.level <= 1 ? { fontWeight: 700 } : undefined),
      },
      { key: "cls", header: "VC/FC", render: (r) => r.cls },
      ...FY_MONTHS.map((m, i) => ({ key: `m${i}`, header: m.thang, align: "right" as const, render: (r: AcctLine) => fmt(r.vals[i] ?? null) })),
      {
        key: "year",
        header: "Cả năm (các tháng đã có sổ cái)",
        align: "right" as const,
        render: (r) => fmt(r.vals.reduce<number | null>((s, v) => (v == null ? s : (s ?? 0) + v), null)),
      },
      { key: "formula", header: "Công thức mapping", noTruncate: true, render: (r) => r.formula },
    ],
    [],
  );
  return <DataTableView columns={columns} rows={lines} fileName="cau-truc-chi-phi-ket-qua" pageSize={100} showFilterRow={false} />;
}

function SheetTable({ v }: { v: AcctSheetView }) {
  const columns = useMemo<Column<string[]>[]>(
    () => v.headers.map((h, i) => ({ key: `c${i}`, header: h, align: v.right[i] ? ("right" as const) : undefined, noTruncate: i < 4 && h !== "Dòng", render: (r: string[]) => r[i] ?? "" })),
    [v],
  );
  return <DataTableView columns={columns} rows={v.rows} fileName={v.key} pageSize={50} showFilterRow={false} />;
}

/** "Dạng bảng" khi đã import file kế toán: kết quả, mapping, nguyên các sheet dữ liệu (có thêm Code TC và công thức mapping). */
export function AccountingTables({ res, rows }: { res: AcctResult; rows: CostRow[] }) {
  const tabs = [
    { key: "result", title: "Kết quả cấu trúc" },
    ...res.views.map((v) => ({ key: v.key, title: v.title })).filter((t) => t.key === "map"),
    ...res.views.map((v) => ({ key: v.key, title: v.title })).filter((t) => t.key !== "map"),
    { key: "form", title: "Dạng form (KH / TH)" },
  ];
  const [tab, setTab] = useState("result");
  const view = res.views.find((v) => v.key === tab);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
              tab === t.key ? "border-[#1C4C97] bg-[#1C4C97] text-white" : "border-input bg-card text-muted-foreground hover:bg-secondary",
            )}
          >
            {t.title}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {tab === "result"
          ? "Số thực hiện theo cấu trúc sheet Code. Cột Công thức mapping ghi các tên kế toán được cộng vào từng code. Số của file trên trình duyệt, không gửi đi đâu."
          : tab === "form"
            ? "Dạng form gốc: KH để trống vì file kế toán chưa có kế hoạch."
            : (view?.note ?? "")}
      </p>
      {tab === "result" && <ResultTable lines={res.lines} />}
      {tab === "form" && <CostFormTable rows={rows} />}
      {view && <SheetTable key={view.key} v={view} />}
    </div>
  );
}
