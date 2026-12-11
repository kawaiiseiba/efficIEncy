import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useState } from "react";
import { ChartCard } from "@/components/Analytics";
import { DocumentView } from "@/components/DocumentView";
import { ViewSlider } from "@/components/ViewSlider";
import { compareText, documentLines } from "@/lib/document-view";
import { compareSheets } from "@/lib/comparison";
import { formatPax, sheetNameOf, sheetView, type Style } from "@/lib/line";

const fmt = (n: number, digits = 1) => (Number.isFinite(n) ? n.toFixed(digits) : "—");
/** Manpower uses the shared whole-or-decimal rule; other figures keep their fixed digits. */
const show = (n: number, digits: number, unit: string) =>
  unit === "pax" && Number.isFinite(n) ? formatPax(n) : fmt(n, digits);

export function SheetCompare({ style }: { style: Style }) {
  const [doc, setDoc] = useState(false);
  if (!style.isBalanced) return null;
  const before = sheetView(style, "before"),
    after = sheetView(style, "after");
  const { before: a, after: b, processes, manpower } = compareSheets(before, after);
  const metrics: {
    title: string;
    a: number;
    b: number;
    digits: number;
    unit: string;
    higher?: boolean;
  }[] = [
    { title: "Target output", a: a.target, b: b.target, digits: 1, unit: "pairs/hr", higher: true },
    { title: "Actual manpower", a: a.manpower, b: b.manpower, digits: 4, unit: "pax" },
    {
      title: "Unit Productivity Per Hour (UPPH)",
      a: a.upph,
      b: b.upph,
      digits: 2,
      unit: "units/person/hr",
      higher: true,
    },
    { title: "SMV", a: a.smv, b: b.smv, digits: 2, unit: "min" },
    { title: "Bottleneck cycle time", a: a.bottleneck, b: b.bottleneck, digits: 2, unit: "sec" },
    {
      title: "Line balance efficiency",
      a: a.lineBalance * 100,
      b: b.lineBalance * 100,
      digits: 1,
      unit: "%",
      higher: true,
    },
  ];
  const outputLabel = (
    _: unknown,
    payload: readonly {
      payload?: { sequence?: string; beforeName?: string; afterName?: string };
    }[],
  ) => {
    const row = payload?.[0]?.payload;
    return `${row?.sequence ?? ""} · ${row?.beforeName ?? ""} → ${row?.afterName ?? ""}`;
  };
  return (
    <div className="space-y-4" aria-label="Before and After comparison">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{sheetNameOf(style)}</h2>
        <ViewSlider doc={doc} onChange={setDoc} />
      </div>
      {doc ? (
        <DocumentView
          text={compareText(
            `${sheetNameOf(style)} — Before vs After`,
            documentLines(before),
            documentLines(after),
          )}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {metrics.map((metric) => {
              const delta = metric.b - metric.a;
              const neutral = Math.abs(delta) < Math.pow(10, -metric.digits) / 2;
              const chip = neutral
                ? "bg-muted text-muted-foreground"
                : (metric.higher ? delta > 0 : delta < 0)
                  ? "bg-good/15 text-good"
                  : "bg-bad/15 text-bad";
              return (
                <div key={metric.title} className="bento p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold">{metric.title}</h3>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-xs font-semibold ${chip}`}
                    >
                      Δ {delta > 0 && !neutral ? "+" : ""}
                      {show(neutral ? 0 : delta, metric.digits, metric.unit)}
                      {metric.unit === "%" ? " pp" : ""}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <div className="text-xs text-muted-foreground">Before</div>
                      <div className="break-words font-mono text-xl text-chart-1">
                        {show(metric.a, metric.digits, metric.unit)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-muted-foreground">After</div>
                      <div className="break-words font-mono text-xl text-chart-2">
                        {show(metric.b, metric.digits, metric.unit)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                    {metric.unit}
                  </div>
                  {metric.title === "Actual manpower" && (
                    <div className="mt-2 space-y-1 font-mono text-xs text-muted-foreground">
                      <div>
                        In-line: {formatPax(manpower.beforeInline)} →{" "}
                        {formatPax(manpower.afterInline)}
                      </div>
                      <div>
                        Packing: {formatPax(manpower.beforePacking)} →{" "}
                        {formatPax(manpower.afterPacking)}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {processes.length > 0 ? (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                <ChartCard title="Hourly output by process" note="pairs/hr">
                  <BarChart data={processes}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--color-border)"
                      vertical={false}
                    />
                    <XAxis dataKey="sequence" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip
                      labelFormatter={outputLabel}
                      formatter={(value: number) => fmt(value, 1)}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <ReferenceLine
                      y={a.target}
                      stroke="var(--color-chart-1)"
                      strokeDasharray="4 4"
                    />
                    <ReferenceLine
                      y={b.target}
                      stroke="var(--color-chart-2)"
                      strokeDasharray="4 4"
                    />
                    <Bar
                      dataKey="beforeOutput"
                      name="Before output"
                      fill="var(--color-chart-1)"
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="afterOutput"
                      name="After output"
                      fill="var(--color-chart-2)"
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ChartCard>
                <ChartCard title="Loading & manpower" note="loading % / pax">
                  <ComposedChart data={processes}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="var(--color-border)"
                      vertical={false}
                    />
                    <XAxis dataKey="sequence" tick={{ fontSize: 10 }} />
                    <YAxis yAxisId="loading" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="pax" orientation="right" tick={{ fontSize: 11 }} />
                    <Tooltip
                      labelFormatter={outputLabel}
                      formatter={(value: number, name: string) =>
                        fmt(value, name.includes("Pax") ? 4 : 1)
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar
                      yAxisId="loading"
                      dataKey="beforeLoading"
                      name="Before loading %"
                      fill="var(--color-chart-1)"
                      isAnimationActive={false}
                    />
                    <Bar
                      yAxisId="loading"
                      dataKey="afterLoading"
                      name="After loading %"
                      fill="var(--color-chart-2)"
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="pax"
                      dataKey="beforePax"
                      name="Before Pax"
                      stroke="var(--color-chart-1)"
                      strokeDasharray="4 4"
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="pax"
                      dataKey="afterPax"
                      name="After Pax"
                      stroke="var(--color-chart-2)"
                      dot={false}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ChartCard>
              </div>
              <div className="bento overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground">
                    Process comparison · sequence within In-line / Packing
                  </caption>
                  <thead className="bg-muted text-xs">
                    <tr>
                      {[
                        "Sequence",
                        "Before process",
                        "After process",
                        "Before Pax",
                        "After Pax",
                        "Before / hr",
                        "After / hr",
                        "Δ / hr",
                      ].map((label) => (
                        <th key={label} className="px-3 py-2 text-left">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {processes.map((p) => (
                      <tr key={p.sequence} className="border-t border-border">
                        <td className="whitespace-nowrap px-3 py-2 font-mono">{p.sequence}</td>
                        <td className="min-w-40 px-3 py-2">{p.beforeName}</td>
                        <td className="min-w-40 px-3 py-2">{p.afterName}</td>
                        <td className="px-3 py-2 font-mono">
                          {p.beforePax == null ? "—" : formatPax(p.beforePax)}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {p.afterPax == null ? "—" : formatPax(p.afterPax)}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {p.beforeOutput == null ? "—" : fmt(p.beforeOutput)}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {p.afterOutput == null ? "—" : fmt(p.afterOutput)}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {p.beforeOutput == null || p.afterOutput == null
                            ? "—"
                            : fmt(p.afterOutput - p.beforeOutput)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No processes in this sheet.
            </p>
          )}
        </>
      )}
    </div>
  );
}
