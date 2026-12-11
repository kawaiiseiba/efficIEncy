import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet } from "lucide-react";

/** Shortest time the loader stays up, so it reads as a deliberate step rather than a flash. */
const MIN_MS = 2000;
const REDUCED_MIN_MS = 600;
/** Progress eases up to this point and holds there until the spreadsheet is actually ready. */
const HOLD_AT = 90;
const EXIT_MS = 450;

/**
 * Minimal full-screen loader shown while a spreadsheet opens: workspace badge, spreadsheet name,
 * and a progress bar with a counter. Fades out once `ready` is true and the minimum time has passed.
 */
export function SpreadsheetLoader({ ready, title, workspaceName }: { ready: boolean; title?: string | undefined; workspaceName?: string | undefined }) {
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<"show" | "exit" | "gone">("show");
  const readyRef = useRef(ready);
  readyRef.current = ready;

  useEffect(() => {
    if (phase !== "show") return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const min = reduced ? REDUCED_MIN_MS : MIN_MS;
    const start = performance.now();
    let p = 0;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / min);
      const done = readyRef.current && t >= 1;
      const target = done ? 100 : HOLD_AT * (1 - Math.pow(1 - t, 3));
      p += (target - p) * (done ? 0.25 : 0.18);
      if (done && p > 99.5) {
        setProgress(100);
        setPhase("exit");
        return;
      }
      setProgress(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  useEffect(() => {
    if (phase !== "exit") return;
    const t = setTimeout(() => setPhase("gone"), EXIT_MS);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === "gone") return null;
  const pct = Math.round(progress);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={title ? `Opening ${title}` : "Opening spreadsheet"}
      className={`fixed inset-0 z-50 flex items-center justify-center bg-background px-6 transition-opacity ease-out motion-reduce:transition-none ${phase === "exit" ? "pointer-events-none opacity-0" : "opacity-100"}`}
      style={{ transitionDuration: `${EXIT_MS}ms` }}
    >
      <div className="flex w-full max-w-sm flex-col items-center gap-5 text-center">
        <span className="flex size-11 items-center justify-center rounded-xl border border-border bg-card text-primary">
          <FileSpreadsheet className="size-5" />
        </span>
        <div className="flex min-h-16 w-full flex-col items-center gap-2">
          <span className={`max-w-full truncate rounded-full border border-border bg-card/70 px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-opacity duration-300 ${workspaceName ? "opacity-100" : "opacity-0"}`}>
            {workspaceName || "Workspace"}
          </span>
          <h1 className="w-full truncate text-xl font-semibold tracking-tight" title={title}>
            {title || "Opening spreadsheet…"}
          </h1>
        </div>
        <div className="w-full">
          <div className="h-1 w-full overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-primary shadow-[0_0_10px_1px_var(--primary)]" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            <span>{pct >= 100 ? "Ready" : "Loading sheets"}</span>
            <span className="tabular-nums text-foreground">{pct}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
