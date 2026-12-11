import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, FolderOpen, Scale, Sparkles, TimerOff } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { useAppUpdate } from "@/lib/app-update-context";
import { Button } from "@/components/ui/button";
import { NetworkParticles } from "@/components/NetworkParticles";
import { loadLibrary, startWorkspace } from "@/lib/storage";

export function AppsPage() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const { updateAvailable } = useAppUpdate();

  useEffect(() => {
    let alive = true;
    loadLibrary().then(
      (l) => {
        if (alive) setCount(l.workspaces.length);
      },
      () => {
        if (alive) setCount(0);
      },
    );
    return () => {
      alive = false;
    };
  }, []);

  const getStarted = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const ws = await startWorkspace();
      navigate({
        to: "/workspace/$workspaceId",
        params: { workspaceId: ws.id },
        search: { setup: true },
      });
    } catch {
      toast.error("Could not create the workspace — app storage is unavailable.");
      setCreating(false);
    }
  };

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

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-6 py-10">
        <div className="space-y-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" /> Home
          </Link>
          <h1 className="text-3xl font-bold tracking-tight">Apps</h1>
          <p className="max-w-xl text-sm text-muted-foreground">Pick a tool to get to work.</p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <section className="bento-glass flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
              <span className="flex size-10 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Scale className="size-5" />
              </span>
              <span className="rounded-full border border-good/40 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-good">
                Available
              </span>
            </div>
            <div className="space-y-1.5">
              <span className="bento-label">01</span>
              <h2 className="text-lg font-semibold">efficIEncy — Line Balancer</h2>
              <p className="text-sm text-muted-foreground">
                Automatic assembly line balancing, operator sharing, UPPH/SMV metrics, and
                floor-ready Excel workbooks.
              </p>
            </div>
            <div className="mt-auto flex flex-wrap gap-2.5">
              <Button disabled={creating} onClick={getStarted}>
                Get started <ArrowRight />
              </Button>
              <Button variant="outline" asChild>
                <Link to="/workspace">
                  <FolderOpen /> Workspaces{count ? ` (${count})` : ""}
                </Link>
              </Button>
            </div>
          </section>

          <section className="bento-glass flex flex-col gap-4 p-6">
            <div className="flex items-center justify-between">
              <span className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                <TimerOff className="size-5" />
              </span>
              <span className="rounded-full border border-border px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                Preview
              </span>
            </div>
            <div className="space-y-1.5">
              <span className="bento-label">02</span>
              <h2 className="text-lg font-semibold">Downtime Record</h2>
              <p className="text-sm text-muted-foreground">
                Track, categorize, and analyze shop-floor stoppages — breakdowns, material
                shortages, changeovers and operator delays.
              </p>
            </div>
            <div className="mt-auto">
              <Button asChild>
                <Link to="/downtime">
                  Open app <ArrowRight />
                </Link>
              </Button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
