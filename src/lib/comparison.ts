import { computeMetrics, hourlyOutput, loading, type Process, type Style } from "@/lib/line";

/** Compare by sequence within each section; unmatched rows stay visible. */
export function compareSheets(base: Style, compared: Style) {
  const before = computeMetrics([...base.inline, ...base.packing]);
  const after = computeMetrics([...compared.inline, ...compared.packing]);
  const processes = (["inline", "packing"] as const).flatMap((section) =>
    Array.from({ length: Math.max(base[section].length, compared[section].length) }, (_, i) => {
      const a = base[section][i];
      const b = compared[section][i];
      return {
        sequence: `${section === "inline" ? "IN" : "PK"}-${i + 1}`,
        beforeName: a?.name || (a ? "Unnamed process" : "—"),
        afterName: b?.name || (b ? "Unnamed process" : "—"),
        beforeOutput: a ? hourlyOutput(a) : null,
        afterOutput: b ? hourlyOutput(b) : null,
        beforeLoading: a ? loading(a, before.target) * 100 : null,
        afterLoading: b ? loading(b, after.target) * 100 : null,
        beforePax: a?.pax ?? null,
        afterPax: b?.pax ?? null,
      };
    }),
  );
  const pax = (rows: Process[]) => rows.reduce((sum, p) => sum + (p.pax || 0), 0);
  return { before, after, processes, manpower: {
    beforeInline: pax(base.inline), afterInline: pax(compared.inline),
    beforePacking: pax(base.packing), afterPacking: pax(compared.packing),
  } };
}