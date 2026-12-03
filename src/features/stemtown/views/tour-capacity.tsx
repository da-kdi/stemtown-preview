import { formatNumber } from "@/features/stemtown/lib/format";
import { DOW, RULES, dmShort, dmy, freeSlots, jsDay, money, sesInfo, type FreeSlot } from "@/features/stemtown/lib/tour-b2b";
import { TourChips, type B2BModel } from "@/features/stemtown/views/tour-insights";
import { cn } from "@/lib/utils";

/** Màu mức lấp đầy: nhạt < 50%, vừa 50–99%, đậm khi đầy, cam khi vượt mức cho phép, sọc xám khi block. */
export const LVL_COLOR = { empty: "transparent", low: "#88CBF1", mid: "#2C8FF9", full: "#1C4C97", over: "#E36511", blk: "#9AA5B1" } as const;

export const CAP_LEGEND: { label: string; style: React.CSSProperties }[] = [
  { label: "Dưới 50%", style: { background: LVL_COLOR.low } },
  { label: "50–99%", style: { background: LVL_COLOR.mid } },
  { label: "Đầy", style: { background: LVL_COLOR.full } },
  { label: "Vượt mức cho phép (có dấu !)", style: { background: LVL_COLOR.over } },
  { label: "Block", style: { background: "repeating-linear-gradient(135deg,#9AA5B1 0 3px,transparent 3px 6px)", outline: "1px solid #C5CBD3" } },
];

/** Hai thanh Sáng / Chiều trong một ô ngày của lịch tháng. Không ghi tên trường. */
export function SesBars({ model, date, size, light }: { model: B2BModel; date: string; size: number | null; light?: boolean }) {
  const { cap, cfg, today } = model;
  const rows = (["S", "C"] as const).map((s) => ({ s, x: sesInfo(cap, cfg, date, s) }));
  if (rows.every((r) => !r.x.open)) return null;
  return (
    <div className="mt-0.5 grid w-full gap-[2px] px-1">
      {rows.map(({ s, x }) => {
        const fit = !!size && date >= today && x.open && !x.excl && x.left >= size;
        const w = x.excl ? 100 : Math.min(100, (x.hs / cfg.cap) * 100);
        const label = x.conf ? "Trùng!" : x.excl ? "Block" : x.hs ? `${x.lvl === "over" ? "! " : ""}${formatNumber(x.hs)}` : x.open ? "–" : "";
        return (
          <div key={s} className={cn("grid grid-cols-[8px_1fr_auto] items-center gap-[3px] text-[9px] leading-none", fit && "rounded-[3px] outline-dashed outline-2 outline-offset-1 outline-[#1E8E5A]")}>
            <span className={cn("font-bold", light ? "text-white/80" : "text-muted-foreground")}>{s === "S" ? "S" : "C"}</span>
            <span className="relative h-[7px] overflow-hidden rounded-[3px] bg-black/10">
              <i
                className="absolute inset-y-0 left-0 rounded-r-[3px]"
                style={{ width: `${w}%`, background: x.excl ? "repeating-linear-gradient(135deg,#9AA5B1 0 3px,transparent 3px 6px)" : LVL_COLOR[x.lvl] }}
              />
            </span>
            <span className={cn("whitespace-nowrap tabular-nums", x.conf || x.lvl === "over" ? "font-bold text-[#E36511]" : light ? "text-white" : "text-foreground/80")}>{label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Chi tiết hai buổi của một ngày: sức chứa còn lại, từng đoàn, nhãn vận hành, ghi chú. */
export function DayDetail({ model, date }: { model: B2BModel; date: string }) {
  const { cap, cfg } = model;
  return (
    <div className="mt-4 border-t border-border pt-3">
      <h3 className="mb-2 text-sm font-semibold text-[var(--brand-dark)]">
        {DOW[jsDay(date)]}, {dmy(date)}
      </h3>
      <div className="grid gap-3 md:grid-cols-2">
        {(["S", "C"] as const).map((s) => {
          const x = sesInfo(cap, cfg, date, s);
          const warn = x.conf || x.lvl === "over";
          return (
            <div key={s}>
              <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2 text-xs font-semibold">
                <span>{RULES.capacity.sessions[s].label}</span>
                <span style={warn ? { color: "#E36511" } : undefined} className={warn ? undefined : "text-muted-foreground"}>
                  {x.conf ? "Có tour trong buổi đã block" : x.excl ? "Đã block" : `${formatNumber(x.hs)} / ${cfg.cap} HS, còn ${formatNumber(x.left)}`}
                </span>
              </div>
              {x.it.length ? (
                x.it.map((t, i) =>
                  t.kind !== "tour" ? (
                    <div key={i} className="mb-1.5 rounded-r-md border-l-[3px] border-[#9AA5B1] bg-secondary/60 px-2.5 py-1.5 text-xs">
                      <b>⛔ {t.ten}</b>
                      <div className="text-muted-foreground">{t.gio}</div>
                    </div>
                  ) : (
                    <div key={i} className="mb-1.5 rounded-r-md border-l-[3px] border-primary bg-secondary/60 px-2.5 py-1.5 text-xs">
                      <b className="text-[13px]">{t.ten}</b>
                      <div className="text-muted-foreground">
                        {t.gio}; {formatNumber(t.hs)} HS{t.tt != null ? ` (điểm danh ${formatNumber(t.tt)})` : ""}
                        {t.khoi ? `, ${t.khoi}` : ""}; Sale {t.sale}
                        {t.ac ? `, AC ${t.ac}` : ""}; {money(t.dtdk)}; {t.tiendo || "chưa cập nhật tiến độ"}
                      </div>
                      <div className="mt-1">
                        <TourChips t={t} />
                      </div>
                      {t.notes.length > 0 && <div className="whitespace-pre-line text-[11px] text-muted-foreground">{t.notes.join("\n")}</div>}
                    </div>
                  ),
                )
              ) : (
                <p className="text-xs text-muted-foreground">Chưa có đoàn</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Buổi còn trống sắp tới (≥ 50% chỗ), hoặc buổi sớm nhất đủ chỗ cho đoàn N học sinh. */
export function FreeSlotList({ model, size, setSize, onPick }: { model: B2BModel; size: number | null; setSize: (n: number | null) => void; onPick: (d: string) => void }) {
  const slots: FreeSlot[] = freeSlots(model.cap, model.cfg, model.today, size);
  return (
    <div className="mt-4 border-t border-border pt-3">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--brand-dark)]">{size ? `Buổi sớm nhất đủ chỗ cho đoàn ${formatNumber(size)} HS` : "Buổi còn trống sắp tới"}</h3>
        <label className="flex items-center gap-2 text-[11px] font-semibold text-muted-foreground">
          Quy mô đoàn cần xếp
          <input
            type="number"
            min={0}
            step={10}
            placeholder="Số HS, vd. 200"
            value={size ?? ""}
            onChange={(e) => setSize(+e.target.value > 0 ? +e.target.value : null)}
            className="h-8 w-36 rounded-md border border-input bg-card px-2 text-sm font-normal text-foreground"
          />
        </label>
      </div>
      {slots.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-1.5">
          {slots.map((v) => (
            <button key={`${v.d}${v.s}`} type="button" onClick={() => onPick(v.d)} className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-left text-xs hover:border-[#1E8E5A]">
              <b className="block text-[13px]">
                {DOW[jsDay(v.d)]} {dmShort(v.d)}, {v.s === "S" ? "sáng" : "chiều"}
              </b>
              còn <b style={{ color: "#1E8E5A" }}>{formatNumber(v.left)}</b> chỗ
              {v.hs ? <span className="text-muted-foreground"> (đã có {formatNumber(v.hs)})</span> : null}
            </button>
          ))}
        </div>
      ) : (
        <p className="py-4 text-center text-sm text-muted-foreground">Không có buổi phù hợp trong 120 ngày tới.</p>
      )}
    </div>
  );
}
