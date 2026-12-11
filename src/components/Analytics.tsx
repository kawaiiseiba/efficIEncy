import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, ComposedChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Lightbulb } from "lucide-react";
import { bottleneckProcessIds, computeMetrics, formatPax, hourlyOutput, loading, workloadHealth, type Process, type Style } from "@/lib/line";

const fmt = (n: number, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : "-");

export function Analytics({ style }: { style: Style }) {
  const all = [...style.inline, ...style.packing];
  const m = computeMetrics(all);
  const pacing = bottleneckProcessIds(style);
  const data = all.map((p, i) => ({
    pn: i + 1,
    name: p.name || `#${i + 1}`,
    output: Math.round(hourlyOutput(p)),
    loading: Math.round(loading(p, m.target) * 100),
    pax: p.pax,
    bottleneck: pacing.has(p.id),
  }));
  if (!all.length) return <p className="bento p-6 text-center text-sm text-muted-foreground">Add processes to see the charts.</p>;

  const health = workloadHealth(style);
  const { light } = health;
  const named = (p: Process) => p.name || `#${all.indexOf(p) + 1}`;

  const tips: string[] = [];
  const pacers = all.filter((p) => pacing.has(p.id));
  if (pacers.length) tips.push(`${pacers.map(named).join(", ")} set${pacers.length === 1 ? "s" : ""} the pace at ${fmt(m.target, 0)} pairs/hr — adding Pax there lifts the whole line.`);
  if (light.length) tips.push(`${light.length} process${light.length === 1 ? " has" : "es have"} spare capacity that can support busier stations.`);
  if (m.lineBalance >= 0.85) tips.push("Balance is healthy — keep loadings within a few points of each other.");
  else if (all.length) tips.push("Aim for 85%+ balance by moving work from the busiest processes to the lightest.");

  return (
    <div className="grid gap-4 lg:grid-cols-4">
      <ChartCard title="Hourly output per process" note={`Target ${fmt(m.target, 0)} pairs/hr`} className="lg:col-span-2">
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
          <XAxis dataKey="pn" tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} />
          <Tooltip labelFormatter={(_, p) => p?.[0]?.payload?.name} />
          <ReferenceLine y={m.target} stroke="var(--color-bad)" strokeDasharray="4 4" />
          <Bar dataKey="output" name="Hourly output" radius={[4, 4, 0, 0]}>
            {data.map((d) => (
              <Cell key={d.pn} fill={d.bottleneck ? "var(--color-bad)" : "var(--color-chart-1)"} />
            ))}
          </Bar>
        </BarChart>
      </ChartCard>
      <ChartCard title="Loading % and manpower" note={`Line balance ${fmt(m.lineBalance * 100, 0)}%`} className="lg:col-span-2">
        <ComposedChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
          <XAxis dataKey="pn" tick={{ fontSize: 11 }} />
          <YAxis yAxisId="l" tick={{ fontSize: 11 }} domain={[0, 100]} />
          <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} />
          <Tooltip labelFormatter={(_, p) => p?.[0]?.payload?.name} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar yAxisId="l" dataKey="loading" name="Loading %" fill="var(--color-chart-2)" radius={[4, 4, 0, 0]} />
          <Line yAxisId="r" dataKey="pax" name="Pax" stroke="var(--color-chart-1)" dot={false} strokeWidth={2} />
        </ComposedChart>
      </ChartCard>

      <div className="bento p-4 lg:col-span-2">
        <div className="mb-3 flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold">Section balance</h3>
          <span className="text-xs text-muted-foreground">each section on its own</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <SectionTile label="In-line" processes={style.inline} />
          <SectionTile label="Packing" processes={style.packing} />
        </div>
      </div>

      <div className="bento p-4">
        <h3 className="mb-3 text-sm font-semibold">Station workload health</h3>
        <dl className="space-y-2 text-sm">
          <Row label="Bottleneck stations" value={String(health.bottlenecks.length)} />
          <Row label="Balanced stations" value={String(health.balanced.length)} />
          <Row label="Stations with spare capacity" value={String(light.length)} />
          <Row label="Fastest station" value={health.fastest ? `${fmt(health.fastest)} s` : "—"} />
          <Row label="Slowest station" value={health.slowest ? `${fmt(health.slowest)} s` : "—"} />
        </dl>
      </div>

      <div className="bento bg-accent/50 p-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><Lightbulb className="size-4 text-primary" /> Balancing tips</h3>
        {tips.length ? (
          <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
            {tips.map((t) => <li key={t} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />{t}</li>)}
          </ul>
        ) : <p className="text-xs text-muted-foreground">Enter process times to get suggestions.</p>}
      </div>
    </div>
  );
}

function SectionTile({ label, processes }: { label: string; processes: Process[] }) {
  const s = computeMetrics(processes);
  const pct = Math.round(s.lineBalance * 100);
  return (
    <div className="rounded-xl bg-muted/60 p-3">
      <div className="bento-label">{label}</div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold tabular-nums">{processes.length ? `${pct}%` : "—"}</span>
        <span className="font-mono text-xs text-muted-foreground">{formatPax(s.manpower)} pax</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-card"><div className="h-full rounded-full bg-chart-1" style={{ width: `${Math.min(pct, 100)}%` }} /></div>
      <div className="mt-2 text-xs text-muted-foreground">{processes.length} process{processes.length === 1 ? "" : "es"} · {fmt(s.target, 0)} pairs/hr</div>
    </div>
  );
}

function Row({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <div className="flex items-baseline justify-between gap-2 border-b border-border pb-2 last:border-0 last:pb-0"><dt className={`text-muted-foreground ${hint ? "cursor-help underline decoration-dotted underline-offset-4" : ""}`} title={hint}>{label}</dt><dd className="font-mono font-semibold tabular-nums" title={hint}>{value}</dd></div>;
}

export function ChartCard({ title, note, children, className = "" }: { title: string; note?: string; children: React.ReactElement; className?: string }) {
  return (
    <div className={`bento min-w-0 p-4 ${className}`}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {note && <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">{note}</span>}
      </div>
      <div className="h-64"><ResponsiveContainer>{children}</ResponsiveContainer></div>
    </div>
  );
}
