import { useEffect, useState } from "react";
import { Check, Lock, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { loadAdminSettings, markUnlocked, renameWorkspace, setWorkspaceDepartment, setWorkspaceLock, setWorkspacePreparedBy } from "@/lib/storage";
import { createLock, PASSWORD_MAX, passwordProblem } from "@/lib/workspace-lock";
import { isDuplicateWorkspaceName, NAME_MAX, type WorkspaceMeta } from "@/lib/workspaces";

const inputCls = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring";

/** First-visit setup shown on the new workspace's own page: name, department and an optional password. */
export function WorkspaceSetup({ workspace, others, onDone, onDiscard }: {
  workspace: WorkspaceMeta;
  others: WorkspaceMeta[];
  onDone: () => void;
  onDiscard: () => void;
}) {
  const [name, setName] = useState(workspace.name);
  const [departments, setDepartments] = useState<string[]>(workspace.department ? [workspace.department] : []);
  const [department, setDepartment] = useState(workspace.department ?? "");
  const [preparedBy, setPreparedBy] = useState(workspace.footer?.preparedBy ?? "");
  const [protect, setProtect] = useState(false);
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    loadAdminSettings().then((a) => {
      if (!alive) return;
      const names = a.departments.map((d) => d.name);
      setDepartments(names);
      setDepartment((cur) => (cur && names.includes(cur) ? cur : names[0] ?? ""));
    }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const taken = isDuplicateWorkspaceName(others, name, workspace.id);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || taken || busy) return;
    if (protect) {
      const problem = passwordProblem(pw, confirm);
      if (problem) { setError(problem); return; }
    }
    setBusy(true);
    try {
      if (name.trim() !== workspace.name) await renameWorkspace(workspace.id, name);
      if (department && department !== workspace.department) await setWorkspaceDepartment(workspace.id, department);
      if (preparedBy.trim() && preparedBy.trim() !== (workspace.footer?.preparedBy ?? "")) await setWorkspacePreparedBy(workspace.id, preparedBy);
      if (protect) { await setWorkspaceLock(workspace.id, await createLock(pw)); markUnlocked(workspace.id); }
      onDone();
    } catch {
      setError("Could not save — app storage is unavailable.");
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={save} aria-label="Set up workspace" className="bento bg-hero space-y-6 p-6 sm:p-8 animate-in fade-in-0 slide-in-from-bottom-2">
      <div className="space-y-1.5">
        <p className="bento-label">New workspace</p>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Set up your workspace</h1>
        <p className="max-w-xl text-sm text-muted-foreground">Name it, choose a department and add who prepares its line balances.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Workspace name</span>
          <input autoFocus onFocus={(e) => e.currentTarget.select()} maxLength={NAME_MAX} value={name} placeholder="Workspace name" onChange={(e) => setName(e.target.value)} aria-invalid={taken} className={`${inputCls} ${taken ? "border-destructive focus:ring-destructive" : ""}`} />
          {taken && <span role="alert" className="block text-xs font-normal text-destructive">A workspace with this name already exists. Please choose a different name.</span>}
        </label>
        <label className="block space-y-1.5 text-sm font-medium">
          <span>Department</span>
          <select aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} className={inputCls}>
            {departments.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <span className="block text-xs font-normal text-muted-foreground">Sets the process list and templates.</span>
        </label>
        <label className="block space-y-1.5 text-sm font-medium md:col-span-2">
          <span>Prepared by <span className="font-normal text-muted-foreground">(default sign-off name)</span></span>
          <input maxLength={NAME_MAX} value={preparedBy} placeholder="e.g. ANA REYES (IE STAFF)" onChange={(e) => setPreparedBy(e.target.value)} className={inputCls} />
          <span className="block text-xs font-normal text-muted-foreground">Used as the Prepared by sign-off for every new and imported spreadsheet in this workspace, in the footer and Excel exports. Leave blank to be asked when you create the first one.</span>
        </label>
      </div>
      <div className="space-y-3 rounded-lg border border-border bg-card/60 p-4">
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          <span className="flex items-center gap-2"><Lock className="size-4 text-primary" /> Protect with a password <span className="font-normal text-muted-foreground">(optional)</span></span>
          <Switch aria-label="Protect with a password" checked={protect} onCheckedChange={(v) => { setProtect(v); setError(null); }} />
        </label>
        {protect && (
          <div className="grid gap-3 md:grid-cols-2 animate-in fade-in-0">
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Password</span>
              <input type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} value={pw} onChange={(e) => { setPw(e.target.value); setError(null); }} className={inputCls} />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Confirm password</span>
              <input type="password" autoComplete="new-password" maxLength={PASSWORD_MAX} value={confirm} onChange={(e) => { setConfirm(e.target.value); setError(null); }} className={inputCls} />
            </label>
            <p className="text-xs text-muted-foreground md:col-span-2">Without it, others can only view.</p>
          </div>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" className="mr-auto text-muted-foreground" disabled={busy} onClick={onDiscard}><Trash2 /> Discard workspace</Button>
        <Button type="submit" size="lg" disabled={!name.trim() || taken || busy}><Check /> Save and continue</Button>
      </div>
    </form>
  );
}
