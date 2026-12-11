import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowUpRight, Clock, Eye, FileSpreadsheet, Layers, KeyRound, Loader2, Lock, MoreHorizontal, Pencil, PenLine, Plus, Settings, Trash2, Upload } from "lucide-react";
import { askConfirm } from "@/lib/confirm";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NameDialog } from "@/components/NameDialog";
import { PasswordDialog, UnlockDialog, UnlockGate, type PasswordMode } from "@/components/WorkspaceLockDialogs";
import { WorkspaceSetup } from "@/components/WorkspaceSetup";
import { FooterSignoffDialog } from "@/components/FooterSignoffDialog";
import { DEFAULT_FOOTER, newSheetFooter, type FooterSignoff } from "@/lib/footer-signoff";
import { KEPT_NOTE, keptWarning, readWorkbook } from "@/lib/excel";
import {
  accessOf, createSpreadsheet, deleteSpreadsheet, deleteWorkspace, forgetUnlocked, loadLibrary, loadWorkspaceFooter, markViewOnly, readSummaries, renameCategory, renameSpreadsheet, renameWorkspace,
  setSpreadsheetPreparedBy, setWorkspaceFooter, setWorkspacePreparedBy, type SpreadsheetSummary,
} from "@/lib/storage";
import { groupByCategory, nameFromFile, NAME_MAX, spreadsheetsOf, type Library, type SpreadsheetMeta } from "@/lib/workspaces";

const ago = (t?: number) => {
  if (!t) return "Not edited yet";
  const m = Math.floor((Date.now() - t) / 60_000);
  if (m < 1) return "Edited just now";
  if (m < 60) return `Edited ${m}m ago`;
  if (m < 60 * 24) return `Edited ${Math.floor(m / 60)}h ago`;
  return `Edited ${new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
};

function CategoryTitle({ name, onRename, readOnly }: { name: string; onRename: (next: string) => void; readOnly?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (readOnly) return <h2 className="text-lg font-semibold">{name}</h2>;
  const done = (save: boolean) => {
    if (draft === null) return;
    const v = draft.trim();
    setDraft(null);
    if (save && v && v !== name) onRename(v);
  };
  if (draft !== null) {
    return (
      <input
        autoFocus
        aria-label="Category name"
        maxLength={NAME_MAX}
        value={draft}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") done(true); if (e.key === "Escape") done(false); }}
        onBlur={() => done(true)}
        className="w-full max-w-sm border-b-2 border-primary bg-transparent text-lg font-semibold outline-none"
      />
    );
  }
  return (
    <button onClick={() => setDraft(name)} className="group/cat flex items-center gap-2 text-left text-lg font-semibold" title="Click to rename this category">
      {name}
      <Pencil className="size-3.5 text-muted-foreground opacity-0 transition group-hover/cat:opacity-100" aria-label="Rename category" />
    </button>
  );
}

/** `firstRun`: the workspace was just started in one click, so its setup is shown on this page first. */
export function WorkspaceHub({ workspaceId, firstRun = false, onSetupDone }: { workspaceId: string; firstRun?: boolean; onSetupDone?: () => void }) {
  const navigate = useNavigate();
  const [lib, setLib] = useState<Library | null>(null);
  const [summaries, setSummaries] = useState<Record<string, SpreadsheetSummary>>({});
  const [dialog, setDialog] = useState<null | { kind: "rename-workspace" } | { kind: "rename"; sheet: SpreadsheetMeta } | { kind: "prepared"; sheet: SpreadsheetMeta }>(null);
  const [creating, setCreating] = useState(false);
  const [wsFooter, setWsFooter] = useState<FooterSignoff>(DEFAULT_FOOTER);
  /** The workspace's default "Prepared by", asked in a dialog once when blank (null: not asking). */
  const [preparing, setPreparing] = useState<string | null>(null);
  /** An Excel file waiting for that name before it is imported. */
  const [pendingImport, setPendingImport] = useState<File | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [footerOpen, setFooterOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [passwordMode, setPasswordMode] = useState<PasswordMode | null>(null);
  const [, setUnlockTick] = useState(0);
  const [unlocking, setUnlocking] = useState(false);
  const importInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const l = await loadLibrary();
      setLib(l);
      const [sums, footer] = await Promise.all([readSummaries(spreadsheetsOf(l, workspaceId).map((s) => s.id)), loadWorkspaceFooter(workspaceId)]);
      setSummaries(sums);
      setWsFooter(footer);
    } catch {
      setLib((cur) => cur ?? { workspaces: [], spreadsheets: [] });
      toast.error("App storage is unavailable.");
    }
  }, [workspaceId]);
  useEffect(() => {
    refresh();
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const workspace = lib?.workspaces.find((w) => w.id === workspaceId);
  useEffect(() => {
    if (lib && !workspace) {
      toast.error("That workspace no longer exists.");
      navigate({ to: "/workspace", replace: true });
    }
  }, [lib, workspace, navigate]);

  const open = (id: string) => navigate({ to: "/workspace/$workspaceId/spreadsheet/$spreadsheetId", params: { workspaceId, spreadsheetId: id } });

  // New and imported spreadsheets are signed with the workspace's default Prepared by; it is asked once when blank.
  const hasDefault = (f: FooterSignoff) => f.preparedBy.trim().length > 0;
  const askName = (file: File | null) => { setPendingImport(file); setPreparing(""); };
  const cancelName = () => { setPreparing(null); setPendingImport(null); };
  const createNew = async (footer: FooterSignoff = wsFooter) => {
    if (creating) return;
    if (!hasDefault(footer)) { askName(null); return; }
    setCreating(true);
    try {
      const sheet = await createSpreadsheet(workspaceId, { data: { footer: newSheetFooter(footer, footer.preparedBy) } });
      open(sheet.id);
    } catch {
      toast.error("Could not create the spreadsheet — app storage may be full.");
      setCreating(false);
    }
  };
  const onImport = async (file: File, footer: FooterSignoff = wsFooter) => {
    if (!hasDefault(footer)) { askName(file); return; }
    setImporting(true);
    try {
      const { styles, kept } = await readWorkbook(file);
      const first = styles[0];
      if (!first) { toast.error("No sheet in that file follows the standard line-balance layout, so nothing could be opened."); return; }
      const sheet = await createSpreadsheet(workspaceId, { name: nameFromFile(file.name), data: { document: { styles, activeId: first.id, ...(kept.length ? { keptSheets: kept } : {}) }, footer: newSheetFooter(footer, footer.preparedBy) } });
      toast.success(`Imported ${styles.length} style tab(s)`);
      const missingBaseline = styles.filter((s) => s.baselineMissing).length;
      if (missingBaseline) toast.warning(
        `Baseline version is missing from ${missingBaseline} imported sheet${missingBaseline === 1 ? "" : "s"}`,
        { description: "They open in Line Balance as Completed. Baseline stays disabled because it was not included in the file.", duration: 10_000 },
      );
      if (kept.length) toast.warning(keptWarning(kept), { description: KEPT_NOTE, duration: 10_000 });
      open(sheet.id);
    } catch (e) {
      console.error(e);
      toast.error("Could not read that spreadsheet.");
    } finally { setImporting(false); }
  };
  const saveDefaultName = async (name: string) => {
    if (savingName || !name.trim()) return;
    setSavingName(true);
    try {
      const next = await setWorkspacePreparedBy(workspaceId, name);
      setWsFooter(next);
      const file = pendingImport;
      setPreparing(null);
      setPendingImport(null);
      if (file) await onImport(file, next); else await createNew(next);
    } catch {
      toast.error("Could not save — app storage may be full.");
    } finally { setSavingName(false); }
  };
  const remove = async (sheet: SpreadsheetMeta) => {
    if (!(await askConfirm({ title: `Delete "${sheet.name}"?`, description: "All its sheets will be deleted. This cannot be undone.", confirmLabel: "Delete", destructive: true }))) return;
    await deleteSpreadsheet(sheet.id);
    await refresh();
    toast.success(`Deleted "${sheet.name}"`);
  };

  const lockNow = () => {
    forgetUnlocked(workspaceId);
    navigate({ to: "/workspace" });
  };

  if (!lib || !workspace) {
    return <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground"><Loader2 className="animate-spin" /></div>;
  }
  const access = accessOf(workspace);
  if (access === "none") {
    return (
      <UnlockGate
        workspace={workspace}
        onUnlocked={() => setUnlockTick((n) => n + 1)}
        onViewOnly={() => { markViewOnly(workspace.id); setUnlockTick((n) => n + 1); }}
        onBack={() => navigate({ to: "/workspace" })}
      />
    );
  }
  const viewOnly = access === "view";
  const sheets = spreadsheetsOf(lib, workspaceId);
  const groups = groupByCategory(sheets);
  const tabTotal = sheets.reduce((n, s) => n + (summaries[s.id]?.tabs ?? 0), 0);
  const lastEdit = sheets.reduce((t, s) => Math.max(t, summaries[s.id]?.updatedAt ?? 0), 0);

  const actions = (
    <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      <Button size="lg" disabled={creating} onClick={() => createNew()}>{creating ? <Loader2 className="animate-spin" /> : <Plus />} Create new</Button>
      <Button size="lg" variant="outline" disabled={importing} onClick={() => importInput.current?.click()}>
        {importing ? <Loader2 className="animate-spin" /> : <Upload />} Import
      </Button>
      <input ref={importInput} type="file" accept=".xlsx" className="hidden" aria-label="Import Excel file" onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ""; }} />
    </div>
    {hasDefault(wsFooter) && (
      <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
        <PenLine className="size-3.5" /> Default sign-off for new and imported spreadsheets: <span className="font-semibold text-foreground">Prepared by {wsFooter.preparedBy}</span> ·
        <button type="button" onClick={() => setFooterOpen(true)} className="font-medium text-primary underline-offset-2 hover:underline">Change</button>
      </p>
    )}
    </div>
  );

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-3">
          <Link to="/" aria-label="efficIEncy home"><BrandLogo /></Link>
          <span className="text-muted-foreground">/</span>
          <span className="truncate text-sm">{workspace.name}</span>
          <Link to="/workspace" className="ml-auto flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> All workspaces</Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {firstRun && !viewOnly ? (
          <WorkspaceSetup
            workspace={workspace}
            others={lib.workspaces}
            onDone={async () => { await refresh(); toast.success("Workspace ready"); onSetupDone?.(); }}
            onDiscard={async () => {
              await deleteWorkspace(workspaceId);
              navigate({ to: "/workspace", replace: true });
            }}
          />
        ) : (
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
          <section className="bento bg-hero flex flex-col justify-between gap-6 p-6 sm:col-span-3 lg:col-span-2 lg:row-span-1">
            <div className="space-y-2">
              <p className="bento-label">Workspace</p>
              <h1 className="flex flex-wrap items-center gap-3 text-2xl font-bold tracking-tight sm:text-3xl">
                {workspace.name}
                {workspace.lock && <Lock className="size-5 text-muted-foreground" aria-label="Password protected" />}
                {viewOnly ? (
                  <span className="flex items-center gap-2 text-base font-normal tracking-normal">
                    <span className="flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Eye className="size-3.5" /> View only</span>
                    <Button size="sm" variant="outline" onClick={() => setUnlocking(true)}><KeyRound /> Unlock to edit</Button>
                  </span>
                ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button aria-label="Workspace settings" title="Workspace settings" className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><Settings className="size-5" /></button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56 text-base font-normal tracking-normal">
                    {workspace.lock ? (
                      <>
                        <DropdownMenuItem onSelect={() => setPasswordMode("reset")}><KeyRound className="size-4" /> Reset password</DropdownMenuItem>
                        <DropdownMenuItem onSelect={lockNow}><Lock className="size-4" /> Lock now</DropdownMenuItem>
                      </>
                    ) : (
                      <DropdownMenuItem onSelect={() => setPasswordMode("set")}><KeyRound className="size-4" /> Add password</DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => setDialog({ kind: "rename-workspace" })}><Pencil className="size-4" /> Rename workspace</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setFooterOpen(true)}><PenLine className="size-4" /> Footer sign-off</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                )}
              </h1>
              <p className="max-w-xl text-sm text-muted-foreground">
                {viewOnly
                  ? "View only. Unlock to edit."
                  : sheets.length
                  ? "Grouped by month. Click a month to rename it."
                  : "Create a spreadsheet or import an Excel file."}
              </p>
            </div>
            {!viewOnly && actions}
          </section>
          <HubStat icon={FileSpreadsheet} label="Spreadsheets" value={String(sheets.length)} note={`${groups.length} month${groups.length === 1 ? "" : "s"}`} />
          <HubStat icon={Layers} label="Style sheets" value={String(tabTotal)} note="Tabs across spreadsheets" />
          <HubStat icon={Clock} label="Last edit" value={lastEdit ? ago(lastEdit).replace(/^Edited /, "") : "—"} note={workspace.lock ? "Password protected" : "Open workspace"} small />
        </div>
        )}

        {groups.length === 0 ? (
          <div className="bento flex flex-col items-center gap-3 border-dashed py-16 text-center text-muted-foreground shadow-none">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground"><FileSpreadsheet className="size-6" /></span>
            <p className="text-sm">No spreadsheets in this workspace yet.</p>
          </div>
        ) : groups.map((g) => (
          <section key={g.category} className="space-y-3" aria-label={g.category}>
            <div className="flex items-center gap-3 px-1">
              <CategoryTitle name={g.category} readOnly={viewOnly} onRename={async (to) => { await renameCategory(workspaceId, g.category, to); refresh(); }} />
              <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">{g.sheets.length}</span>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {g.sheets.map((s) => {
                const sum = summaries[s.id];
                return (
                  <li key={s.id} className="bento bento-hover group relative">
                    <button onClick={() => open(s.id)} className="flex h-full w-full flex-col gap-4 p-5 text-left">
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground"><FileSpreadsheet className="size-5" /></span>
                      <span className={`min-w-0 ${viewOnly ? "" : "pr-6"}`}>
                        <span className="block truncate text-base font-semibold" title={s.name}>{s.name}</span>
                        <span className="block text-xs text-muted-foreground">{ago(sum?.updatedAt)}</span>
                        {(sum?.preparedBy ?? wsFooter.preparedBy) && <span className="block truncate text-xs text-muted-foreground" title="Prepared by">Prepared by {sum?.preparedBy ?? wsFooter.preparedBy}</span>}
                      </span>
                      <span className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">{sum?.tabs ?? 0} sheet{sum?.tabs === 1 ? "" : "s"}</span>
                        <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground transition group-hover:text-primary">Open <ArrowUpRight className="size-3.5" /></span>
                      </span>
                    </button>
                    {!viewOnly && <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button aria-label={`More actions for ${s.name}`} className="absolute right-3 top-3 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><MoreHorizontal className="size-4" /></button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setDialog({ kind: "rename", sheet: s })}><Pencil className="size-4" /> Rename</DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setDialog({ kind: "prepared", sheet: s })}><PenLine className="size-4" /> Prepared by</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => remove(s)} className="text-destructive focus:text-destructive"><Trash2 className="size-4" /> Delete</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>

      <NameDialog
        open={preparing !== null}
        onOpenChange={(o) => { if (!o && !savingName) cancelName(); }}
        title="Who prepares the line balances here?"
        description="This name becomes the default Prepared by sign-off for every new and imported spreadsheet in this workspace, in the footer and in Excel exports. You are asked only once — change it any time under Settings → Footer sign-off."
        label="Prepared by"
        placeholder="e.g. ANA REYES (IE STAFF)"
        submitLabel={pendingImport ? "Save and import" : "Save and create spreadsheet"}
        onSubmit={saveDefaultName}
      />
      <UnlockDialog
        workspace={unlocking ? workspace : null}
        description="Enter the password to edit this workspace."
        onOpenChange={(o) => !o && setUnlocking(false)}
        onUnlocked={() => { setUnlocking(false); setUnlockTick((n) => n + 1); toast.success("Unlocked — you can edit now"); }}
      />
      <PasswordDialog
        mode={passwordMode}
        workspace={workspace}
        onOpenChange={(o) => !o && setPasswordMode(null)}
        onDone={(msg) => { setPasswordMode(null); toast.success(msg); refresh(); }}
      />
      <NameDialog
        open={dialog?.kind === "rename-workspace"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Rename workspace"
        label="Workspace name"
        initial={workspace.name}
        submitLabel="Save"
        onSubmit={async (name) => { await renameWorkspace(workspaceId, name); setDialog(null); refresh(); }}
      />
      <NameDialog
        open={dialog?.kind === "rename"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Rename spreadsheet"
        label="Spreadsheet name"
        initial={dialog?.kind === "rename" ? dialog.sheet.name : ""}
        submitLabel="Save"
        onSubmit={async (name) => { if (dialog?.kind === "rename") await renameSpreadsheet(dialog.sheet.id, name); setDialog(null); refresh(); }}
      />
      <NameDialog
        open={dialog?.kind === "prepared"}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Prepared by"
        description={dialog?.kind === "prepared" ? `Who prepared "${dialog.sheet.name}"? Shown in its footer sign-off and Excel export.` : ""}
        label="Prepared by"
        initial={dialog?.kind === "prepared" ? (summaries[dialog.sheet.id]?.preparedBy ?? wsFooter.preparedBy) : ""}
        submitLabel="Save"
        onSubmit={async (name) => {
          if (dialog?.kind === "prepared") await setSpreadsheetPreparedBy(dialog.sheet.id, name).catch(() => toast.error("Could not save — app storage may be full."));
          setDialog(null); refresh();
        }}
      />
      <FooterSignoffDialog
        open={footerOpen}
        onOpenChange={setFooterOpen}
        footer={wsFooter}
        onSave={async (next) => {
          try { await setWorkspaceFooter(workspaceId, next); setFooterOpen(false); toast.success("Footer sign-off saved for every spreadsheet in this workspace"); refresh(); }
          catch { toast.error("Could not save — app storage may be full."); }
        }}
      />
    </div>
  );
}


function HubStat({ icon: Icon, label, value, note, small }: { icon: typeof Clock; label: string; value: string; note: string; small?: boolean }) {
  return (
    <div className="bento flex flex-col justify-between gap-4 p-5">
      <span className="flex items-center justify-between">
        <span className="bento-label">{label}</span>
        <Icon className="size-4 text-muted-foreground" />
      </span>
      <span>
        <span className={`block font-semibold tabular-nums tracking-tight ${small ? "text-xl" : "text-3xl"}`}>{value}</span>
        <span className="block text-xs text-muted-foreground">{note}</span>
      </span>
    </div>
  );
}
