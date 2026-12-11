import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  FileSpreadsheet,
  Gauge,
  GitCompareArrows,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { useAppUpdate } from "@/lib/app-update-context";
import { Button } from "@/components/ui/button";
import { NetworkParticles } from "@/components/NetworkParticles";
import { IntroSplash, hasIntroPlayed } from "@/components/IntroSplash";

/** Sample line states the decorative chart cycles through (balance % = average ÷ bottleneck). */
const SCENES = [
  { loads: [72, 88, 64, 100, 81, 93, 70, 86, 77, 95], upph: "1.42", smv: "8.36" },
  { loads: [84, 91, 78, 95, 88, 100, 82, 90, 85, 93], upph: "1.51", smv: "8.12" },
  { loads: [90, 94, 100, 92, 89, 96, 91, 93, 88, 95], upph: "1.58", smv: "7.98" },
];
const SCENE_MS = 3800;

/** Cycles the sample scenes once `ready`; -1 means bars sit at zero before the first rise. */
function useScene(ready: boolean) {
  const [scene, setScene] = useState(-1);
  useEffect(() => {
    if (!ready) return;
    const raf = requestAnimationFrame(() => setScene(0));
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      return () => cancelAnimationFrame(raf);
    const t = setInterval(() => setScene((s) => (s + 1) % SCENES.length), SCENE_MS);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(t);
    };
  }, [ready]);
  const current = SCENES[Math.max(scene, 0)]!;
  const max = Math.max(...current.loads);
  const balance = (
    (current.loads.reduce((a, b) => a + b, 0) / current.loads.length / max) *
    100
  ).toFixed(1);
  return { scene, current, max, balance };
}

/** Decorative operator-load chart: bars rise on arrival, then rebalance in a loop. */
function LoadChart({
  scene,
  loads,
  max,
  upph,
  smv,
  balance,
}: {
  scene: number;
  loads: number[];
  max: number;
  upph: string;
  smv: string;
  balance: string;
}) {
  return (
    <div aria-hidden className="flex flex-col">
      <div className="mb-3 flex items-center justify-between">
        <span className="bento-label">Live takt simulation</span>
        <span className="flex items-center gap-1.5 rounded-full border border-border/50 bg-card/30 px-2.5 py-1 font-mono text-[11px] text-muted-foreground">
          <span className="size-1.5 animate-pulse rounded-full bg-good" /> Takt ▸ 100%
        </span>
      </div>
      <div className="relative flex h-40 items-end gap-2 rounded-xl border border-border/40 bg-card/10 px-3 pt-3">
        <div className="absolute inset-x-3 top-3 border-t-2 border-dashed border-bad/70" />
        {loads.map((v, i) => (
          <div key={i} className="flex h-full flex-1 items-end">
            <div
              className={`w-full rounded-t-md border-x border-t-2 transition-[height,background-color] duration-700 ease-out motion-reduce:transition-none ${v === max ? "border-bad bg-bad/35" : v > 90 ? "border-warn bg-warn/35" : "border-chart-1 bg-chart-1/35"}`}
              style={{ height: scene < 0 ? "0%" : `${v}%`, transitionDelay: `${i * 50}ms` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-2 px-3 font-mono text-[10px] text-muted-foreground">
        {loads.map((_, i) => (
          <span key={i} className="flex-1 text-center">
            #{i + 1}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-chart-1" /> Balanced
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-warn" /> Above 90%
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 rounded-sm bg-bad" /> Bottleneck
        </span>
      </div>
      <div className="mt-4 grid grid-cols-3 divide-x divide-border/70 border-t border-border/70 pt-4">
        <ChartStat label="UPPH" value={upph} note="Unit Productivity Per Hour" />
        <ChartStat label="SMV" value={smv} note="Standard Minute Value" />
        <ChartStat label="Balance" value={`${balance}%`} note="Average ÷ bottleneck" accent />
      </div>
    </div>
  );
}

/** Live figures shown inside the chart card, in step with the cycling scene. */
function ChartStat({
  label,
  value,
  note,
  accent,
}: {
  label: string;
  value: string;
  note: string;
  accent?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 px-3 first:pl-0 last:pr-0">
      <span className="bento-label">{label}</span>
      <span
        className={`text-xl font-semibold tabular-nums tracking-tight ${accent ? "text-primary" : ""}`}
      >
        {value}
      </span>
      <span className="text-[11px] text-muted-foreground">{note}</span>
    </div>
  );
}

/** Capabilities the borderless carousel rotates through. */
const FEATURES = [
  {
    icon: Users,
    title: "Manpower",
    text: "Operators shared across linked processes so the line balances without adding head count.",
  },
  {
    icon: Gauge,
    title: "Total output per hour",
    text: "Hourly output and pacing targets worked out from the line's cycle times and shift hours.",
  },
  {
    icon: BarChart3,
    title: "Loading %",
    text: "Every operator's load against takt, so balanced and overloaded stations stand out at a glance.",
  },
  {
    icon: GitCompareArrows,
    title: "Compare before & after",
    text: "Put two sheets side by side to prove the gains from each round of balancing.",
  },
  {
    icon: Target,
    title: "Bottleneck",
    text: "The process pacing the whole line is flagged instantly, in the app and in Excel.",
  },
  {
    icon: FileSpreadsheet,
    title: "Excel",
    text: "Every sheet exports to one floor-ready workbook and imports back intact.",
  },
];
const SLIDE_MS = 4000;

/** Single rotating caption: one capability at a time, label strip doubles as the indicator. */
function FeatureCarousel({ active }: { active: boolean }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!active || paused || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      return;
    const t = setInterval(() => setIndex((i) => (i + 1) % FEATURES.length), SLIDE_MS);
    return () => clearInterval(t);
  }, [active, paused]);
  const f = FEATURES[index]!;
  const Icon = f.icon;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="What efficIEncy does"
      className="flex flex-col items-center gap-4 text-center"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div
        role="tablist"
        className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1 font-mono text-[11px] uppercase tracking-[0.14em]"
      >
        {FEATURES.map((item, i) => (
          <span key={item.title} className="flex items-center gap-1">
            {i > 0 && (
              <span aria-hidden className="text-muted-foreground/50">
                ·
              </span>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={i === index}
              onClick={() => setIndex(i)}
              className={`rounded px-1 py-0.5 uppercase transition-colors ${i === index ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}
            >
              {item.title}
            </button>
          </span>
        ))}
      </div>
      <div
        key={index}
        aria-live="polite"
        className="flex min-h-20 max-w-xl flex-col items-center gap-2 animate-in fade-in slide-in-from-bottom-1 duration-500 motion-reduce:animate-none"
      >
        <span className="flex items-center gap-2 text-base font-semibold">
          <Icon className="size-4.5 text-primary" /> {f.title}
        </span>
        <p className="text-sm leading-relaxed text-muted-foreground">{f.text}</p>
      </div>
      <div aria-hidden className="flex gap-1.5">
        {FEATURES.map((item, i) => (
          <span
            key={item.title}
            className={`h-1 rounded-full transition-all duration-500 ${i === index ? "w-6 bg-primary" : "w-1.5 bg-border"}`}
          />
        ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const [revealed, setRevealed] = useState(hasIntroPlayed);
  const { scene, current, max, balance } = useScene(revealed);
  const { updateAvailable } = useAppUpdate();

  return (
    <div className="relative flex min-h-dvh flex-col bg-background font-sans text-foreground">
      <NetworkParticles />
      <header className="relative z-10 border-b border-border bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-2.5">
          <BrandLogo />
          <nav aria-label="Main navigation" className="flex items-center gap-5">
            <Link
              to="/whats-new"
              className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-muted-foreground transition-colors hover:text-foreground"
            >
              <Sparkles className="size-3.5" /> What’s new
              {updateAvailable && (
                <span className="size-1.5 rounded-full bg-primary" aria-label="Update available" />
              )}
            </Link>
            <span className="hidden font-mono text-[11px] uppercase tracking-widest text-muted-foreground sm:inline">
              IE Workspace
            </span>
          </nav>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-6 py-8">
        <div className="flex w-full max-w-6xl flex-col gap-8">
          <div className="grid gap-3 lg:grid-cols-2">
            {/* Hero */}
            <section className="flex flex-col justify-center gap-6 px-2 py-4 lg:px-4 lg:py-6">
              <div className="space-y-4">
                <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1 font-mono text-[11px] uppercase tracking-widest text-muted-foreground backdrop-blur-sm">
                  <span className="size-1.5 rounded-full bg-primary" /> Industrial Engineering Suite
                </span>
                <h1 className="text-3xl font-bold leading-[1.08] tracking-tight sm:text-4xl">
                  Welcome to efficIEncy.
                  <br />
                  Your IE Workspace for smarter production.
                </h1>
                <p className="max-w-lg text-sm text-muted-foreground sm:text-base">
                  A unified workspace designed to streamline shop-floor productivity, optimize cycle
                  times, and eliminate production bottlenecks.
                </p>
              </div>
              <div className="space-y-3">
                <Button asChild>
                  <Link to="/apps">
                    Explore apps <ArrowRight />
                  </Link>
                </Button>
                <p className="text-xs text-muted-foreground">
                  Everything is saved in this app — no account needed.
                </p>
              </div>
            </section>

            {/* Live chart with its figures */}
            <section className="bento-glass p-5">
              <LoadChart
                scene={scene}
                loads={current.loads}
                max={max}
                upph={current.upph}
                smv={current.smv}
                balance={balance}
              />
            </section>
          </div>

          <FeatureCarousel active={revealed} />
        </div>
      </main>

      <IntroSplash onReveal={() => setRevealed(true)} />
    </div>
  );
}
