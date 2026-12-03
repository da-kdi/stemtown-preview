import rawB2C from "@/features/stemtown/data/b2c.json";
import rawB2B from "@/features/stemtown/data/b2b.json";
import rawKpi from "@/features/stemtown/data/kpi.json";
import { recomputeDerived, replaceB2CRows, setB2BBase, setKpiBase } from "@/features/stemtown/lib/dashboard-data";

export async function loadStemtownData(): Promise<{ b2c: number; b2b: number }> {
  const b2c = rawB2C as Record<string, unknown>[];
  const b2b = rawB2B as Record<string, unknown>[];
  replaceB2CRows(b2c);
  setB2BBase(b2b);
  setKpiBase(rawKpi as Record<string, unknown>[]);
  recomputeDerived();
  return { b2c: b2c.length, b2b: b2b.length };
}
