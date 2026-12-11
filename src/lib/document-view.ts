import {
  bottleneckProcessIds,
  computeMetrics,
  formatPax,
  hourlyOutput,
  type Process,
  type Style,
} from "@/lib/line";

export interface DocLine {
  label: string;
  value: string;
}

const n = (v: number, d: number) => (Number.isFinite(v) ? v.toFixed(d) : "—");

/** Plain-text summary of one sheet view, in the order the team copies it into reports. */
export function documentLines(style: Style): DocLine[] {
  const tagged = [
    ...style.inline.map((p) => ({ p, section: "Inline" })),
    ...style.packing.map((p) => ({ p, section: "Packing" })),
  ];
  const all = tagged.map((t) => t.p);
  const m = computeMetrics(all);
  const pacing = bottleneckProcessIds(style);
  const nameOf = (p: Process) => p.name || `#${all.indexOf(p) + 1}`;
  const label = (t: { p: Process; section: string }) =>
    `[${t.section}] ${nameOf(t.p)} (${formatPax(t.p.pax)} Pax)`;
  const pick = (list: typeof tagged, key: (p: Process) => number, max: boolean) =>
    list.reduce<(typeof tagged)[number] | undefined>(
      (best, t) => (!best || (max ? key(t.p) > key(best.p) : key(t.p) < key(best.p)) ? t : best),
      undefined,
    );
  const withOutput = tagged.filter((t) => hourlyOutput(t.p) > 0);
  const withTime = tagged.filter((t) => t.p.time > 0);
  const hi = pick(withOutput, hourlyOutput, true),
    lo = pick(withOutput, hourlyOutput, false);
  const fast = pick(withTime, (p) => p.time, false),
    slow = pick(withTime, (p) => p.time, true);
  return [
    { label: "Line balance %", value: `${Math.round(m.lineBalance * 100)}%` },
    {
      label: "Bottleneck Name",
      value:
        all
          .filter((p) => pacing.has(p.id))
          .map(nameOf)
          .join(", ") || "—",
    },
    { label: "Bottleneck Time", value: `${n(m.bottleneck, 1)} sec` },
    { label: "Target Output / Hr", value: `${Math.round(m.target)} pairs` },
    { label: "Actual Manpower", value: formatPax(m.manpower) },
    { label: "Total Standard Time", value: `${n(m.totalST, 2)} sec` },
    { label: "Flow Time", value: `${Math.round(m.flow)} sec` },
    { label: "Unit Productivity Per Hour (UPPH)", value: n(m.upph, 1) },
    { label: "SMV", value: n(m.smv, 2) },
    {
      label: "Highest Capacity & Process Name (Pax)",
      value: hi ? `${Math.round(hourlyOutput(hi.p))} pairs/hr · ${label(hi)}` : "—",
    },
    {
      label: "Lowest Capacity & Process Name (Pax)",
      value: lo ? `${Math.round(hourlyOutput(lo.p))} pairs/hr · ${label(lo)}` : "—",
    },
    {
      label: "Fastest Process Time & Process Name (Pax)",
      value: fast ? `${n(fast.p.time, 1)} sec · ${label(fast)}` : "—",
    },
    {
      label: "Slowest Process Time & Process Name (Pax)",
      value: slow ? `${n(slow.p.time, 1)} sec · ${label(slow)}` : "—",
    },
  ];
}

export const documentText = (title: string, lines: DocLine[]) =>
  [title, ...lines.map((l) => `${l.label}: ${l.value}`)].join("\n");

/** Before / After / Difference text for the comparison document view. */
export function compareText(title: string, before: DocLine[], after: DocLine[]) {
  return [
    title,
    ...before.map(
      (b, i) => `${b.label}:\n  Before: ${b.value}\n  After:  ${after[i]?.value ?? "—"}`,
    ),
  ].join("\n");
}
