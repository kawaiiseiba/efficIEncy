import { Check, Pause, Play, RotateCcw, Scale, Square, Trash2 } from "lucide-react";
import { askConfirm } from "@/lib/confirm";
import type { BalanceStatus } from "@/lib/line";

export interface BalanceControlProps {
  mode: "before" | "after";
  status: BalanceStatus | undefined;
  canEnable: boolean;
  /** A Line Balance-only import has no Baseline to show, revert to, or restore by deleting. */
  baselineMissing?: boolean;
  readOnly?: boolean;
  onMode: (mode: "before" | "after") => void;
  onStatus: (status: BalanceStatus) => void;
  onRevert: () => void;
  onDelete: () => void;
}

const LABEL: Record<BalanceStatus | "ready", { text: string; tone: string }> = {
  playing: { text: "Balancing", tone: "bg-good/15 text-good" },
  paused: { text: "Paused", tone: "bg-warn/15 text-warn" },
  stopped: { text: "Completed", tone: "bg-primary/15 text-primary" },
  ready: { text: "Not started", tone: "bg-muted text-muted-foreground" },
};

function Transport({ p, disabled, compact }: { p: BalanceControlProps; disabled: boolean; compact?: boolean }) {
  const { status, onStatus } = p;
  const size = compact ? "size-7" : "size-9";
  const icon = compact ? "size-3.5" : "size-4";
  const base = `${size} inline-flex shrink-0 items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-40`;
  const idle = "border-border bg-background text-foreground hover:bg-muted";
  const playing = status === "playing";
  const hasSession = !!status && !p.readOnly && !p.baselineMissing;
  const revert = async () => {
    if (await askConfirm({ title: "Revert to baseline values?", description: "Balanced Pax and support groups go back to the baseline. The line balance stays, paused.", confirmLabel: "Revert" })) p.onRevert();
  };
  const remove = async () => {
    if (await askConfirm({ title: "Delete this line balance?", description: "The line balance is removed and the sheet returns to Baseline. This can be undone with Ctrl+Z.", confirmLabel: "Delete", destructive: true })) p.onDelete();
  };
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Line balance session">
      <button type="button" aria-label={playing ? "Pause — freeze values" : "Play — start balancing"} title={playing ? "Pause — freeze values" : "Play — start balancing"} disabled={disabled}
        onClick={() => onStatus(playing ? "paused" : "playing")}
        className={`${base} ${playing ? "border-warn bg-warn text-primary-foreground" : "border-good bg-good text-primary-foreground hover:opacity-90"}`}>
        {playing ? <Pause className={icon} fill="currentColor" /> : <Play className={icon} fill="currentColor" />}
      </button>
      <button type="button" aria-label="Stop — finish balancing" title="Stop — finish balancing" aria-pressed={status === "stopped"} disabled={disabled || status === "stopped"}
        onClick={() => onStatus("stopped")}
        className={`${base} ${status === "stopped" ? "border-primary bg-primary text-primary-foreground disabled:opacity-100" : idle}`}>
        <Square className={icon} fill="currentColor" />
      </button>
      <span className="mx-0.5 h-5 w-px bg-border" aria-hidden />
      <button type="button" aria-label="Revert to baseline values" title={p.baselineMissing ? "Unavailable: the Baseline version was not included in this import." : "Revert to baseline values"} disabled={!hasSession} onClick={revert} className={`${base} ${idle}`}>
        <RotateCcw className={icon} />
      </button>
      <button type="button" aria-label="Delete line balance" title={p.baselineMissing ? "Unavailable: the Baseline version was not included in this import." : "Delete line balance"} disabled={!hasSession} onClick={remove} className={`${base} border-border bg-background text-bad hover:bg-bad/10`}>
        <Trash2 className={icon} />
      </button>
    </div>
  );
}

function ModeSwitch({ mode, canEnable, baselineMissing, readOnly, onMode, compact }: Pick<BalanceControlProps, "mode" | "canEnable" | "baselineMissing" | "readOnly" | "onMode"> & { compact?: boolean }) {
  const item = (m: "before" | "after", label: string) => (
    <button type="button" role="radio" aria-checked={mode === m}
      disabled={(m === "before" && baselineMissing) || (m === "after" && (!canEnable || readOnly) && mode !== "after")}
      title={m === "before" && baselineMissing ? "Baseline version is missing from this imported sheet." : m === "after" && !canEnable ? "Enter a positive Process Time and Pax for every process first." : undefined}
      onClick={() => onMode(m)}
      className={`flex-1 rounded-md font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${compact ? "px-2 py-0.5 text-xs" : "px-3 py-1.5 text-sm"} ${mode === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
      {label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="Sheet mode" className="flex rounded-lg border border-border bg-muted p-0.5">
      {item("before", "Baseline")}
      {item("after", "Line Balance")}
    </div>
  );
}

/** KPI card: Baseline / Line Balance switch over the Play · Pause · Stop session. */
export function BalanceCard(p: BalanceControlProps) {
  const badge = LABEL[p.status ?? "ready"];
  const hint = p.baselineMissing ? "Baseline version missing from this import"
    : p.mode === "before" ? "Baseline — edit times and Pax freely"
    : p.status === "playing" ? "Alt+click processes to balance Pax"
    : p.status === "stopped" ? "Final — press Play to edit again"
    : "Values frozen — press Play to continue";
  return (
    <div className={`bento flex flex-col justify-between gap-3 p-4 lg:col-span-2 ${p.status === "playing" ? "border-good/50" : ""}`} data-testid="balance-card">
      <span className="flex items-center justify-between gap-2">
        <span className="bento-label">Line balancing</span>
        <span className={`flex w-28 shrink-0 items-center justify-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold ${badge.tone}`} data-testid="balance-status">
          {p.status === "playing" && <span className="size-1.5 animate-pulse rounded-full bg-good" />}
          {p.status === "stopped" ? <Check className="size-3" /> : p.status === "paused" ? <Pause className="size-3" /> : !p.status && <Scale className="size-3" />}
          {badge.text}
        </span>
      </span>
      <ModeSwitch {...p} />
      <div className="flex items-center justify-between gap-3">
        <Transport p={p} disabled={!!p.readOnly || !p.canEnable} />
        <span className="min-w-0 text-right text-xs text-muted-foreground">{hint}</span>
      </div>
    </div>
  );
}

/** Compact copy for the docked figures bar. */
export function BalanceBarControls(p: BalanceControlProps) {
  const badge = LABEL[p.status ?? "ready"];
  return (
    <span className="flex items-center gap-2" title={p.baselineMissing ? "Baseline version is missing from this imported sheet." : undefined}>
      <ModeSwitch {...p} compact />
      <Transport p={p} disabled={!!p.readOnly || !p.canEnable} compact />
      <span className={`w-24 shrink-0 rounded-full px-2 py-0.5 text-center text-xs font-semibold ${badge.tone}`}>{badge.text}</span>
    </span>
  );
}
