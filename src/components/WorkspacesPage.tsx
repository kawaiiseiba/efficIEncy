import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, FileSpreadsheet, FolderOpen, Layers, Lock, Plus, ShieldCheck, Tag } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { UnlockDialog } from "@/components/WorkspaceLockDialogs";
import { forgetUnlocked, loadLibrary, markViewOnly, startWorkspace } from "@/lib/storage";
import { spreadsheetsOf, type Library, type WorkspaceMeta } from "@/lib/workspaces";

/** Directory of every workspace saved in this browser (/workspace). */
export function WorkspacesPage() {
  const navigate = useNavigate();
  const [lib, setLib] = useState<Library | null>(null);
  const [creating, setCreating] = useState(false);
  // One click starts a workspace and opens it; naming, department and password are set up inside it.
  const getStarted = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const ws = await startWorkspace();
      navigate({ to: "/workspace/$workspaceId", params: { workspaceId: ws.id }, search: { setup: true } });
    } catch {
      toast.error("Could not create the workspace — app storage is unavailable.");
      setCreating(false);
    }
  };
  const [unlocking, setUnlocking] = useState<WorkspaceMeta | null>(null);

  const refresh = useCallback(async () => {
    try { setLib(await loadLibrary()); }
    catch {
      setLib((cur) => cur ?? { workspaces: [], spreadsheets: [] });
      toast.error("App storage is unavailable.");
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const enter = (ws: WorkspaceMeta) => navigate({ to: "/workspace/$workspaceId", params: { workspaceId: ws.id } });
  // Opening a locked workspace from here always asks again (password or View only), even if it was open earlier.
  const open = (ws: WorkspaceMeta) => {
    if (!ws.lock) { enter(ws); return; }
    forgetUnlocked(ws.id);
    setUnlocking(ws);
  };


  const workspaces = [...(lib?.workspaces ?? [])].sort((a, b) => b.createdAt - a.createdAt);

  const totalSheets = lib ? lib.spreadsheets.filter((s) => workspaces.some((w) => w.id === s.workspaceId)).length : 0;
  const protectedCount = workspaces.filter((w) => w.lock).length;
  const created = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-3">
          <Link to="/" aria-label="efficIEncy home"><BrandLogo /></Link>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm">Workspaces</span>
          <Link to="/" className="ml-auto flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Home</Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-6 py-8">
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <section className="bento bg-hero flex flex-col justify-between gap-6 p-6 sm:col-span-3 lg:col-span-2">
            <div className="space-y-2">
              <p className="bento-label">Directory</p>
              <h1 className="flex items-center gap-3 text-3xl font-bold tracking-tight"><Layers className="size-7 text-primary" /> Workspaces</h1>
            </div>
            <div className="flex items-center gap-2">
              <Button size="lg" disabled={creating} onClick={getStarted}><Plus /> New workspace</Button>
            </div>
          </section>
          <StatTile icon={FolderOpen} label="Workspaces" value={lib ? workspaces.length : "–"} note="Saved in this app" />
          <StatTile icon={FileSpreadsheet} label="Spreadsheets" value={lib ? totalSheets : "–"} note="Across all workspaces" />
          <StatTile icon={ShieldCheck} label="Protected" value={lib ? protectedCount : "–"} note="Password locked" />
        </div>

        {lib === null ? (
          <p className="px-1 text-sm text-muted-foreground">Loading…</p>
        ) : workspaces.length === 0 ? (
          <div className="bento flex flex-col items-center gap-3 border-dashed py-16 text-center text-sm text-muted-foreground shadow-none">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground"><FolderOpen className="size-6" /></span>
            <p>No workspaces yet.</p>
            <Button variant="outline" disabled={creating} onClick={getStarted}>Create the first workspace</Button>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {workspaces.map((w) => {
              const count = spreadsheetsOf(lib, w.id).length;
              return (
                <li key={w.id} className="bento bento-hover group">
                  <button onClick={() => open(w)} className="flex h-full w-full flex-col gap-5 p-5 text-left" aria-label={w.lock ? `${w.name} (locked)` : w.name}>
                    <span className="flex items-start justify-between gap-3">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground"><FolderOpen className="size-5" /></span>
                      <ArrowUpRight className="size-4 text-muted-foreground transition group-hover:text-primary" />
                    </span>
                    <span className="min-w-0 space-y-1">
                      <span className="flex w-fit items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-primary"><Tag className="size-3" /> {w.department ?? "Assembly"}</span>
                      <span className="block truncate text-base font-semibold" title={w.name}>{w.name}</span>
                      <span className="block text-xs text-muted-foreground">Created {created(w.createdAt)}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{count} spreadsheet{count === 1 ? "" : "s"}</span>
                      {w.lock && <span className="flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground"><Lock className="size-3" aria-label="Password protected" /> Locked</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      <UnlockDialog workspace={unlocking} onOpenChange={(o) => !o && setUnlocking(null)} onUnlocked={(ws) => { setUnlocking(null); enter(ws); }} onViewOnly={(ws) => { markViewOnly(ws.id); setUnlocking(null); enter(ws); }} />
    </div>
  );
}


function StatTile({ icon: Icon, label, value, note }: { icon: typeof FolderOpen; label: string; value: number | string; note: string }) {
  return (
    <div className="bento flex flex-col justify-between gap-4 p-5">
      <span className="flex items-center justify-between">
        <span className="bento-label">{label}</span>
        <Icon className="size-4 text-muted-foreground" />
      </span>
      <span>
        <span className="block text-3xl font-semibold tabular-nums tracking-tight">{value}</span>
        <span className="block text-xs text-muted-foreground">{note}</span>
      </span>
    </div>
  );
}
