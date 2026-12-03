import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { CHART_COLORS, TooltipBox, YCategoryTick, axisProps } from "@/features/stemtown/components/chart-kit";
import { Panel } from "@/features/stemtown/components/panel";
import { b2bRows, isValidB2B } from "@/features/stemtown/lib/dashboard-data";
import { formatNumber, formatPercent, formatShort } from "@/features/stemtown/lib/format";
import { isCompanyName } from "@/features/stemtown/lib/khach-hang";
import { UNLINKED_CUSTOMER, customerOf, schoolConName } from "@/features/stemtown/lib/khach-hang-tour";
import { monthShort, type TourItem } from "@/features/stemtown/lib/tour-rules";
import { cn } from "@/lib/utils";

type Loai = "Công ty" | "Trường" | "Chưa rõ";
type Metric = "dt" | "hs";
type LoaiFilter = "all" | Loai;
/** Nghiệm thu (đậm) và phần dự kiến còn lại chưa được nghiệm thu (nhạt) cùng nằm trong một cột. */
const C_DONE = "#1C4C97";
const C_PLAN = "#88CBF1";

/** Phân loại chỉ dựa vào TÊN khách hàng (từ khóa công ty / cty / TNHH / cổ phần / tập đoàn / JSC). */
const loaiOfName = (name: string | null | undefined): Loai => (name && name.trim() ? (isCompanyName(name) ? "Công ty" : "Trường") : "Chưa rõ");

function Seg<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { k: T; l: string }[] }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-card p-1">
      {options.map((o) => (
        <button
          key={o.k}
          type="button"
          onClick={() => onChange(o.k)}
          className={cn("rounded-md px-2.5 py-1 text-xs font-medium transition-colors", value === o.k ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-secondary/60")}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

type Row = { key: string; label: string; plan: number; done: number; rest: number; rate: number | null; linked?: boolean };
const mk = (key: string, label: string, plan: number, done: number, linked?: boolean): Row => ({
  key,
  label,
  plan,
  done,
  rest: Math.max(plan - done, 0),
  rate: plan > 0 ? done / plan : null,
  linked,
});

/** Đối chiếu Lịch tour (dự kiến) và Nghiệm thu (thực tế): theo THÁNG và theo TÊN TRƯỜNG / KHÁCH HÀNG. */
export function TourReconcile({ tours, range }: { tours: TourItem[]; range: { from: string; to: string } }) {
  const [metric, setMetric] = useState<Metric>("dt");
  const [loai, setLoai] = useState<LoaiFilter>("all");
  const [topN, setTopN] = useState<"10" | "20">("10");

  const { months, schools } = useMemo(() => {
    const val = (dt: number, hs: number) => (metric === "dt" ? dt : hs);
    const okLoai = (name: string | null | undefined) => loai === "all" || loaiOfName(name) === loai;
    const mp = new Map<string, { plan: number; done: number }>();
    const sp = new Map<string, { label: string; plan: number; done: number; linked: boolean }>();
    const addM = (k: string, plan: number, done: number) => {
      const o = mp.get(k) ?? { plan: 0, done: 0 };
      o.plan += plan;
      o.done += done;
      mp.set(k, o);
    };
    const addS = (k: string, label: string, plan: number, done: number, linked: boolean) => {
      const o = sp.get(k) ?? { label, plan: 0, done: 0, linked };
      o.plan += plan;
      o.done += done;
      o.linked = o.linked || linked;
      sp.set(k, o);
    };
    for (const r of tours) {
      if (!r.date || r.date < range.from || r.date > range.to) continue;
      if (!okLoai(r.tenKhachHang)) continue;
      const v = val(r.revenue, r.students);
      addM(r.month, v, 0);
      const c = customerOf(r);
      if (c.id !== UNLINKED_CUSTOMER) addS(c.id, c.name, v, 0, true);
      else addS(`t:${r.schoolName}`, r.schoolName || "(không rõ tên)", v, 0, false);
    }
    for (const r of b2bRows) {
      if (!isValidB2B(r) || !r.date || r.date < range.from || r.date > range.to) continue;
      if (!okLoai(r.customerName ?? r.schoolName)) continue;
      const v = val(r.revenueNet, r.students);
      addM(r.date.slice(0, 7), 0, v);
      addS(r.schoolIdCon.toUpperCase(), schoolConName(r.schoolIdCon), 0, v, true);
    }
    const months = Array.from(mp.keys())
      .sort()
      .map((k) => ({ ...mk(k, monthShort(k), (mp.get(k) as { plan: number; done: number }).plan, (mp.get(k) as { plan: number; done: number }).done) }));
    const schools = Array.from(sp.entries())
      .map(([k, o]) => mk(k, o.label, o.plan, o.done, o.linked))
      .sort((a, b) => b.plan + b.done - (a.plan + a.done));
    return { months, schools };
  }, [tours, range, metric, loai]);

  const tot = useMemo(() => {
    const plan = months.reduce((a, r) => a + r.plan, 0);
    const done = months.reduce((a, r) => a + r.done, 0);
    return { plan, done, rate: plan > 0 ? done / plan : null };
  }, [months]);

  const fmt = (v: number) => (metric === "dt" ? formatShort(v) : formatNumber(v));
  const unit = metric === "dt" ? "" : " HS";
  const topSchools = schools.slice(0, Number(topN));

  const tip = ({ active, payload }: { active?: boolean; payload?: readonly { payload?: Row }[] }) => {
    const r = active ? payload?.[0]?.payload : undefined;
    return r ? (
      <TooltipBox label={r.label}>
        <p style={{ color: C_PLAN }}>Tour dự kiến: {fmt(r.plan)}{unit}</p>
        <p style={{ color: C_DONE }}>Nghiệm thu: {fmt(r.done)}{unit}</p>
        <p>Nghiệm thu / dự kiến: {r.rate == null ? "—" : formatPercent(r.rate * 100)}</p>
        {r.linked === false && <p className="text-muted-foreground">Chưa khớp được hồ sơ nghiệm thu</p>}
      </TooltipBox>
    ) : null;
  };

  const toggles = (
    <div className="flex flex-wrap items-center gap-2">
      <Seg value={metric} onChange={setMetric} options={[{ k: "dt", l: "Doanh thu" }, { k: "hs", l: "Số học sinh" }]} />
      <Seg
        value={loai}
        onChange={setLoai}
        options={[{ k: "all", l: "Tất cả" }, { k: "Công ty", l: "Công ty" }, { k: "Trường", l: "Trường" }, { k: "Chưa rõ", l: "Chưa rõ" }]}
      />
    </div>
  );
  const legend = (
    <div className="mb-1 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5"><i className="size-3 rounded-sm" style={{ background: C_DONE }} /> Đã nghiệm thu</span>
      <span className="inline-flex items-center gap-1.5"><i className="size-3 rounded-sm" style={{ background: C_PLAN }} /> Dự kiến, chưa nghiệm thu</span>
    </div>
  );

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel
        title="Lịch tour và Nghiệm thu theo tháng"
        subtitle="Mỗi cột = tour dự kiến: phần đậm đã nghiệm thu, phần nhạt chưa. Hai nguồn nối nhau bằng tháng, không cần khớp từng trường. Nghiệm thu thường trễ sau ngày đi tour."
        code="CH-TOUR-O7"
        isEmpty={months.length === 0}
        action={toggles}
      >
        {legend}
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
            <XAxis dataKey="label" {...axisProps} />
            <YAxis {...axisProps} width={52} tickFormatter={fmt} />
            <Tooltip cursor={{ fill: "var(--secondary)" }} content={tip} />
            <Bar dataKey="done" stackId="s" name="Đã nghiệm thu" fill={C_DONE} />
            <Bar dataKey="rest" stackId="s" name="Dự kiến, chưa nghiệm thu" fill={C_PLAN} />
          </BarChart>
        </ResponsiveContainer>

        <div className="mt-3 max-h-64 overflow-auto">
          <table className="w-full text-[13px] tabular-nums">
            <thead className="sticky top-0">
              <tr className="bg-[var(--brand-dark)] text-white">
                {["Tháng", "Dự kiến", "Nghiệm thu", "Tỷ lệ"].map((h, i) => (
                  <th key={h} className={cn("whitespace-nowrap px-2.5 py-2 font-semibold", i === 0 ? "text-left" : "text-right")}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((r) => (
                <tr key={r.key} className="border-b border-border">
                  <td className="px-2.5 py-1.5 text-left font-medium">{r.label}</td>
                  <td className="px-2.5 py-1.5 text-right">{fmt(r.plan)}{unit}</td>
                  <td className="px-2.5 py-1.5 text-right">{fmt(r.done)}{unit}</td>
                  <td className="px-2.5 py-1.5 text-right">{r.rate == null ? "—" : formatPercent(r.rate * 100)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-t-[var(--brand-dark)] font-bold">
                <td className="px-2.5 py-2 text-left">Tổng</td>
                <td className="px-2.5 py-2 text-right">{fmt(tot.plan)}{unit}</td>
                <td className="px-2.5 py-2 text-right">{fmt(tot.done)}{unit}</td>
                <td className="px-2.5 py-2 text-right">{tot.rate == null ? "—" : formatPercent(tot.rate * 100)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <Panel
        title="Lịch tour và Nghiệm thu theo tên trường / khách hàng"
        subtitle="Cùng chỉ số và bộ lọc loại khách bên cạnh. Trường khớp được hồ sơ nghiệm thu thì gộp chung một cột; trường chưa khớp chỉ có phần dự kiến."
        code="CH-TOUR-O8"
        isEmpty={topSchools.length === 0}
        action={<Seg value={topN} onChange={setTopN} options={[{ k: "10", l: "Top 10" }, { k: "20", l: "Top 20" }]} />}
      >
        {legend}
        <ResponsiveContainer width="100%" height={Math.max(300, topSchools.length * 30 + 30)}>
          <BarChart data={topSchools} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} horizontal={false} />
            <XAxis type="number" {...axisProps} tickFormatter={fmt} />
            <YAxis type="category" dataKey="label" {...axisProps} width={170} tick={YCategoryTick} interval={0} />
            <Tooltip cursor={{ fill: "var(--secondary)" }} content={tip} />
            <Bar dataKey="done" stackId="s" name="Đã nghiệm thu" fill={C_DONE} />
            <Bar dataKey="rest" stackId="s" name="Dự kiến, chưa nghiệm thu" fill={C_PLAN} radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Panel>
    </div>
  );
}
