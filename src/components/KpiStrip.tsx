import { AlertTriangle, Gauge, Timer, Users, Zap } from "lucide-react";
import {
  BalanceBarControls,
  BalanceCard,
  type BalanceControlProps,
} from "@/components/BalanceControls";
import { bottleneckProcessIds, computeMetrics, formatPax, type Style } from "@/lib/line";

/** Headline figures for the active sheet, from the shared line formulas. */
export function KpiStrip({
  style,
  balance: control,
}: {
  style: Style;
  balance?: BalanceControlProps;
}) {
  const all = [...style.inline, ...style.packing];
  const m = computeMetrics(all);
  const ids = bottleneckProcessIds(style);
  const pacing = all.filter((p) => ids.has(p.id));
  const balance = Math.round(m.lineBalance * 100);
  const tone = balance >= 85 ? "bg-good" : balance >= 70 ? "bg-warn" : "bg-bad";

  return (
    <section
      aria-label="Line figures"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8"
    >
      <div className="bento flex flex-col justify-between gap-3 p-4 lg:col-span-2">
        <span className="flex items-center justify-between">
          <span className="bento-label">Line balance</span>
          <Gauge className="size-4 text-muted-foreground" />
        </span>
        <div className="flex items-end justify-between gap-3">
          <span className="text-3xl font-semibold tabular-nums tracking-tight">{balance}%</span>
          <span className="text-xs text-muted-foreground">
            Target output {Math.round(m.target)} / hr
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
          <div
            className={`h-full rounded-full transition-[width] duration-500 ${tone}`}
            style={{ width: `${Math.min(balance, 100)}%` }}
          />
        </div>
      </div>
      <Kpi icon={Users} label="Manpower" value={formatPax(m.manpower)} note="Actual pax" />
      <Kpi
        icon={Zap}
        label="UPPH"
        value={m.upph.toFixed(1)}
        note="Unit Productivity Per Hour"
        highlight
      />
      <Kpi
        icon={Timer}
        label="SMV"
        value={m.smv.toFixed(2)}
        note={`Standard Minute Value · ${m.totalST.toFixed(2)} s`}
        highlight
      />
      <div
        className={`bento flex flex-col justify-between gap-3 p-4 ${pacing.length ? "border-bad/40" : ""}`}
      >
        <span className="flex items-center justify-between">
          <span className="bento-label">Bottleneck</span>
          <AlertTriangle
            className={`size-4 ${pacing.length ? "text-bad" : "text-muted-foreground"}`}
          />
        </span>
        <div className="min-w-0">
          <div className="text-2xl font-semibold tabular-nums tracking-tight">
            {m.bottleneck.toFixed(1)}
            <span className="ml-1 text-sm font-normal text-muted-foreground">s</span>
          </div>
          <div
            className="truncate text-xs text-muted-foreground"
            title={pacing.map((p) => p.name).join(", ")}
          >
            {pacing.length
              ? pacing.map((p) => p.name || "Unnamed process").join(", ")
              : "No timed processes yet"}
          </div>
        </div>
      </div>
      {control && <BalanceCard {...control} />}
    </section>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  note,
  highlight,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  note: string;
  highlight?: boolean;
}) {
  return (
    <div className="bento flex flex-col justify-between gap-3 p-4">
      <span className="flex items-center justify-between">
        <span className="bento-label">{label}</span>
        <Icon className="size-4 text-muted-foreground" />
      </span>
      <div>
        <div className="text-2xl font-semibold tabular-nums tracking-tight">
          {highlight ? (
            <span className="rounded-md bg-highlight px-1.5 text-highlight-foreground">
              {value}
            </span>
          ) : (
            value
          )}
        </div>
        <div className="text-xs text-muted-foreground">{note}</div>
      </div>
    </div>
  );
}

/**
 * Compact copy of the headline figures, docked under the sticky top bar once the
 * tiles scroll out of view. Positioned absolutely so showing it never moves the sheet.
 */
export function KpiBar({
  style,
  visible,
  balance: control,
}: {
  style: Style;
  visible: boolean;
  balance?: BalanceControlProps;
}) {
  const all = [...style.inline, ...style.packing];
  const m = computeMetrics(all);
  const ids = bottleneckProcessIds(style);
  const pacing = all.filter((p) => ids.has(p.id)).map((p) => p.name || "Unnamed process");
  const balance = Math.round(m.lineBalance * 100);
  const tone = balance >= 85 ? "bg-good" : balance >= 70 ? "bg-warn" : "bg-bad";
  return (
    <div
      aria-label="Line figures summary"
      aria-hidden={!visible}
      data-testid="kpi-bar"
      className={`absolute inset-x-0 top-full border-b border-border bg-card shadow-sm transition-all duration-200 ${visible ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-1 opacity-0"}`}
    >
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-center gap-x-6 gap-y-1.5 px-6 py-2 text-xs">
        <span className="flex items-center gap-2">
          <Gauge className="size-3.5 text-muted-foreground" />
          <span className="bento-label">Line balance</span>
          <span className="text-sm font-semibold tabular-nums">{balance}%</span>
          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-muted" role="presentation">
            <span
              className={`block h-full rounded-full ${tone}`}
              style={{ width: `${Math.min(balance, 100)}%` }}
            />
          </span>
          <span className="text-muted-foreground">Target {Math.round(m.target)} / hr</span>
        </span>
        <BarItem icon={Users} label="Manpower" value={formatPax(m.manpower)} />
        <BarItem icon={Zap} label="UPPH" value={m.upph.toFixed(1)} highlight />
        <BarItem icon={Timer} label="SMV" value={m.smv.toFixed(2)} highlight />
        <span className="flex min-w-0 items-center gap-2">
          <AlertTriangle
            className={`size-3.5 ${pacing.length ? "text-bad" : "text-muted-foreground"}`}
          />
          <span className="bento-label">Bottleneck</span>
          <span className="text-sm font-semibold tabular-nums">
            {m.bottleneck.toFixed(1)}
            <span className="ml-0.5 text-xs font-normal text-muted-foreground">s</span>
          </span>
          {pacing.length > 0 && (
            <span
              className="max-w-[18rem] truncate text-muted-foreground"
              title={pacing.join(", ")}
            >
              {pacing.join(", ")}
            </span>
          )}
        </span>
      </div>
      {control && (
        <div className="mx-auto flex max-w-[1600px] justify-center border-t border-border/60 px-6 pb-2 pt-1.5 text-xs">
          <BalanceBarControls {...control} />
        </div>
      )}
    </div>
  );
}

function BarItem({
  icon: Icon,
  label,
  value,
  highlight,
}: {
  icon: typeof Users;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <span className="flex items-center gap-2">
      <Icon className="size-3.5 text-muted-foreground" />
      <span className="bento-label">{label}</span>
      <span className="text-sm font-semibold tabular-nums">
        {highlight ? (
          <span className="rounded bg-highlight px-1 text-highlight-foreground">{value}</span>
        ) : (
          value
        )}
      </span>
    </span>
  );
}
