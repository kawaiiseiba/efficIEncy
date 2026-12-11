import { useEffect, useRef, useState, type CSSProperties } from "react";
import { BrandLogo } from "@/components/BrandLogo";

/** Short facts about the app, cross-faded while the intro runs. */
const TIPS = [
  "The slowest process sets the pace of the whole line — efficIEncy flags that bottleneck for you.",
  "Line balance % is the average operator load divided by the bottleneck's load.",
  "Share one operator across linked processes to balance the line without adding head count.",
  "UPPH — Unit Productivity Per Hour — is the quickest read on how productive a line is.",
  "Every sheet exports into one floor-ready Excel workbook, and imports back intact.",
  "Your work stays in this app — no account needed, nothing uploaded.",
];
/** The stopwatch counts 0.0s → TAKT_S, locks, then pops away. */
const TAKT_S = 5;
const COUNT_MS = TAKT_S * 1000;
const ENTER_MS = 450;
const LOCK_MS = 1000;
const EXIT_MS = 650;
const EXIT_DELAY_MS = 180;
const REDUCED_COUNT_MS = 1500;
const REDUCED_LOCK_MS = 300;
const TIP_MS = 2000;

const R = 68;
const CIRC = 2 * Math.PI * R;
const TICKS = Array.from({ length: TAKT_S * 5 }, (_, i) => i);
const BURST_COLORS = ["bg-primary", "bg-good", "bg-warn", "bg-chart-1"];
const BURST = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  const d = i % 2 ? 118 : 140;
  return { x: Math.cos(a) * d, y: Math.sin(a) * d, color: BURST_COLORS[i % BURST_COLORS.length]! };
});

/** Set once the intro has played so in-app navigation back home skips it; full reloads replay it. */
let introPlayed = false;
export const hasIntroPlayed = () => introPlayed;

type Phase = "count" | "lock" | "exit" | "gone";
const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/**
 * Full-screen "takt timer" intro: a stopwatch springs in, counts 0.0s → 5.0s, locks with a stamp,
 * then pops away. Calls onReveal as it starts leaving so the page chart begins rising at that moment.
 */
export function IntroSplash({ onReveal }: { onReveal: () => void }) {
  const [phase, setPhase] = useState<Phase>(() => (introPlayed ? "gone" : "count"));
  const [tip, setTip] = useState(0);
  const [ms, setMs] = useState(0);
  const revealRef = useRef(onReveal);
  revealRef.current = onReveal;

  const finish = () => setPhase((p) => (p === "count" || p === "lock" ? "exit" : p));
  const active = phase === "count" || phase === "lock";

  // Count up from 0.0s to 5.0s (shown time is always out of 5s, even when shortened for reduced motion).
  useEffect(() => {
    if (phase !== "count") return;
    const reduced = reducedMotion();
    const count = reduced ? REDUCED_COUNT_MS : COUNT_MS;
    const start = performance.now() + (reduced ? 0 : ENTER_MS);
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(count, now - start));
      setMs((t / count) * COUNT_MS);
      if (t >= count) {
        setPhase((p) => (p === "count" ? "lock" : p));
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  // Pause on "Takt locked" for a beat, then leave.
  useEffect(() => {
    if (phase !== "lock") return;
    const t = setTimeout(finish, reducedMotion() ? REDUCED_LOCK_MS : LOCK_MS);
    return () => clearTimeout(t);
  }, [phase]);

  // Tips rotate while the timer is on screen.
  useEffect(() => {
    if (!active) return;
    const tipTimer = setInterval(() => setTip((t) => (t + 1) % TIPS.length), TIP_MS);
    return () => clearInterval(tipTimer);
  }, [active]);

  useEffect(() => {
    if (phase === "exit") {
      introPlayed = true;
      revealRef.current();
      const t = setTimeout(() => setPhase("gone"), EXIT_MS + EXIT_DELAY_MS);
      return () => clearTimeout(t);
    }
    if (phase === "gone") {
      introPlayed = true;
      revealRef.current();
    }
    return undefined;
  }, [phase]);

  if (phase === "gone") return null;

  const p = ms / COUNT_MS;
  const locked = phase === "lock" || (phase === "exit" && ms >= COUNT_MS);
  const second = Math.floor(ms / 1000);
  const angle = p * Math.PI * 2 - Math.PI / 2;
  const tone = locked ? "good" : "primary";
  const dialAnimation =
    phase === "exit"
      ? `dial-pop-out ${EXIT_MS}ms cubic-bezier(.5,-0.4,.7,.3) both`
      : locked
        ? "dial-wobble 600ms ease-out"
        : "dial-pop-in 650ms cubic-bezier(.34,1.56,.64,1) both";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Loading efficIEncy"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-background px-6 transition-opacity ease-out motion-reduce:transition-none ${phase === "exit" ? "pointer-events-none opacity-0" : "opacity-100"}`}
      style={{
        transitionDuration: `${EXIT_MS}ms`,
        transitionDelay: phase === "exit" ? `${EXIT_DELAY_MS}ms` : "0ms",
      }}
    >
      <div className="flex w-full max-w-md flex-col items-center gap-8">
        <BrandLogo markClassName="size-9" className="[&>span:last-child]:text-2xl" />

        {/* Takt stopwatch */}
        <div className="relative" aria-hidden>
          {locked && (
            <div className="pointer-events-none absolute left-1/2 top-1/2 motion-reduce:hidden">
              {BURST.map((b, i) => (
                <span
                  key={i}
                  className={`intro-anim absolute size-2 rounded-full ${b.color}`}
                  style={
                    {
                      "--bx": `${b.x}px`,
                      "--by": `${b.y}px`,
                      animation: `burst 750ms cubic-bezier(.2,.8,.2,1) ${i * 12}ms both`,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
          )}

          <div className="intro-anim relative size-56" style={{ animation: dialAnimation }}>
            {/* Crown and side button press down when the timer stops. */}
            <div
              className="absolute -top-4 left-1/2 flex -translate-x-1/2 flex-col items-center transition-transform duration-150"
              style={{ transform: locked ? "translateY(5px)" : "none" }}
            >
              <span className="h-3 w-8 rounded-md bg-foreground" />
              <span className="h-2.5 w-3 bg-foreground" />
            </div>
            <span
              className="absolute right-5 top-5 h-2.5 w-4 rounded-sm bg-muted-foreground transition-transform duration-150"
              style={{ transform: `rotate(45deg) ${locked ? "translateY(3px)" : ""}` }}
            />

            <svg viewBox="0 0 200 200" className="relative size-full overflow-visible">
              <circle
                cx="100"
                cy="100"
                r="94"
                className="fill-card stroke-border"
                strokeWidth="2"
              />
              {TICKS.map((i) => {
                const major = i % 5 === 0;
                return (
                  <line
                    key={i}
                    x1="100"
                    y1={major ? 13 : 16}
                    x2="100"
                    y2="22"
                    transform={`rotate(${(i / TICKS.length) * 360} 100 100)`}
                    className={major ? "stroke-foreground" : "stroke-muted-foreground/50"}
                    strokeWidth={major ? 2.5 : 1.25}
                    strokeLinecap="round"
                  />
                );
              })}
              <circle cx="100" cy="100" r={R} className="fill-none stroke-muted" strokeWidth="8" />
              {second > 0 && !locked && (
                <circle
                  key={second}
                  cx="100"
                  cy="100"
                  r={R}
                  className="intro-anim fill-none stroke-primary motion-reduce:hidden"
                  strokeWidth="2"
                  style={{
                    animation: "ring-ripple 700ms ease-out both",
                    transformOrigin: "100px 100px",
                  }}
                />
              )}
              <circle
                cx="100"
                cy="100"
                r={R}
                className={`fill-none ${locked ? "stroke-good" : "stroke-primary"}`}
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={CIRC}
                strokeDashoffset={CIRC * (1 - p)}
                transform="rotate(-90 100 100)"
                style={{
                  opacity: p > 0 ? 1 : 0,
                  transition: "stroke 300ms",
                  filter: `drop-shadow(0 0 6px var(--${tone}))`,
                }}
              />
              <circle
                cx={100 + R * Math.cos(angle)}
                cy={100 + R * Math.sin(angle)}
                r="7"
                strokeWidth="3"
                className={`fill-background ${locked ? "stroke-good" : "stroke-primary"}`}
                style={{ transition: "stroke 300ms" }}
              />
            </svg>

            {/* Digital readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5">
              <span className="bento-label">Takt</span>
              <span
                key={locked ? "locked" : second}
                className={`intro-anim inline-flex items-baseline font-mono text-5xl font-bold tabular-nums tracking-tight ${locked ? "text-good" : "text-foreground"}`}
                style={{ animation: second > 0 || locked ? "tick-bump 320ms ease-out" : undefined }}
              >
                {(ms / 1000).toFixed(1)}
                <span className="ml-0.5 text-xl text-muted-foreground">s</span>
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                / {TAKT_S.toFixed(1)}s
              </span>
            </div>

            {locked && (
              <span
                className="intro-anim absolute -bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border-2 border-good bg-card px-3 py-1 font-mono text-xs font-bold uppercase tracking-widest text-good shadow-md"
                style={{ animation: "stamp-in 450ms cubic-bezier(.34,1.56,.64,1) both" }}
              >
                ✓ Takt locked
              </span>
            )}
          </div>
        </div>

        {/* Tips: one at a time, fading in and out. */}
        <div className="flex min-h-16 w-full flex-col items-center gap-1.5 text-center">
          <span className="bento-label">Did you know</span>
          <p
            key={tip}
            aria-live="polite"
            className="intro-anim text-sm leading-relaxed text-muted-foreground"
            style={{ animation: `tip-fade ${TIP_MS}ms ease-in-out both` }}
          >
            {TIPS[tip]}
          </p>
        </div>
      </div>
    </div>
  );
}
