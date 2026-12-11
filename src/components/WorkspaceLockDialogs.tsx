import { useEffect, useState } from "react";
import { Eye, KeyRound, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createLock, opensLock, PASSWORD_MAX, passwordProblem } from "@/lib/workspace-lock";
import { markUnlocked, setWorkspaceLock } from "@/lib/storage";
import type { WorkspaceMeta } from "@/lib/workspaces";

const inputCls = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring";

function PasswordField({ label, value, onChange, autoFocus, autoComplete = "current-password" }: {
  label: string; value: string; onChange: (v: string) => void; autoFocus?: boolean; autoComplete?: string;
}) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">
      <span>{label}</span>
      <input type="password" autoFocus={autoFocus} autoComplete={autoComplete} maxLength={PASSWORD_MAX} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />
    </label>
  );
}

const ErrorText = ({ text }: { text: string | null }) => (text ? <p role="alert" className="text-sm text-destructive">{text}</p> : null);

/** Password form that opens a locked workspace, or read-only without one. */
function UnlockForm({ workspace, onUnlocked, onCancel, onViewOnly, cancelLabel = "Cancel" }: {
  workspace: WorkspaceMeta; onUnlocked: () => void; onCancel: () => void; onViewOnly?: (() => void) | undefined; cancelLabel?: string;
}) {
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pw || busy) return;
    setBusy(true);
    try {
      if (await opensLock(workspace.lock, pw)) { markUnlocked(workspace.id); onUnlocked(); }
      else { setError("Wrong password."); setPw(""); }
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <PasswordField label="Password" value={pw} onChange={(v) => { setPw(v); setError(null); }} autoFocus />
      <ErrorText text={error} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel}>{cancelLabel}</Button>
        {onViewOnly && <Button type="button" variant="outline" onClick={onViewOnly} title="Open without the password; nothing can be changed"><Eye /> View only</Button>}
        <Button type="submit" disabled={!pw || busy}><KeyRound /> Unlock</Button>
      </div>
    </form>
  );
}

export function UnlockDialog({ workspace, onOpenChange, onUnlocked, onViewOnly, description }: {
  workspace: WorkspaceMeta | null; onOpenChange: (open: boolean) => void; onUnlocked: (ws: WorkspaceMeta) => void;
  /** Offers "View only" when given (opens without the password, read-only). */
  onViewOnly?: (ws: WorkspaceMeta) => void;
  description?: string;
}) {
  return (
    <Dialog open={!!workspace} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {workspace && (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><Lock className="size-4" /> {workspace.name}</DialogTitle>
              <DialogDescription>{description ?? (onViewOnly ? "This workspace is password protected. Enter the password to edit, or open it view-only." : "This workspace is password protected.")}</DialogDescription>
            </DialogHeader>
            <UnlockForm key={workspace.id} workspace={workspace} onUnlocked={() => onUnlocked(workspace)} onCancel={() => onOpenChange(false)} onViewOnly={onViewOnly && (() => onViewOnly(workspace))} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Full-page lock screen for a protected workspace reached by its link. */
export function UnlockGate({ workspace, onUnlocked, onBack, onViewOnly }: { workspace: WorkspaceMeta; onUnlocked: () => void; onBack: () => void; onViewOnly?: (() => void) | undefined }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 font-sans text-foreground">
      <div className="bento w-full max-w-sm space-y-5 p-6">
        <div className="space-y-1">
          <p className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground"><Lock className="size-3.5" /> Locked workspace</p>
          <h1 className="truncate text-xl font-bold" title={workspace.name}>{workspace.name}</h1>
          <p className="text-sm text-muted-foreground">{onViewOnly ? "Enter the password to edit it, or open it view-only." : "Enter the password to open it."}</p>
        </div>
        <UnlockForm workspace={workspace} onUnlocked={onUnlocked} onCancel={onBack} onViewOnly={onViewOnly} cancelLabel="Back" />
      </div>
    </div>
  );
}

export type PasswordMode = "set" | "reset";
const MODE_TEXT: Record<PasswordMode, { title: string; description: string; submit: string }> = {
  set: { title: "Set a password", description: "Anyone opening this workspace will need this password.", submit: "Set password" },
  reset: { title: "Reset password", description: "Enter the current password, then choose a new one.", submit: "Save new password" },
};

/** Set or reset the password of the workspace you are in. */
export function PasswordDialog({ mode, workspace, onOpenChange, onDone }: {
  mode: PasswordMode | null; workspace: WorkspaceMeta; onOpenChange: (open: boolean) => void; onDone: (message: string) => void;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setCurrent(""); setNext(""); setAgain(""); setError(null); setBusy(false); }, [mode]);
  const text = mode ? MODE_TEXT[mode] : null;
  const needsCurrent = mode === "reset";
  const needsNew = true;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mode || busy) return;
    if (needsNew) {
      const problem = passwordProblem(next, again);
      if (problem) { setError(problem); return; }
    }
    setBusy(true);
    try {
      if (needsCurrent && !(await opensLock(workspace.lock, current))) { setError("The current password is wrong."); setCurrent(""); return; }
      await setWorkspaceLock(workspace.id, await createLock(next));
      markUnlocked(workspace.id);
      onDone(mode === "set" ? "Password set" : "Password changed");
    } catch {
      setError("Could not save — app storage is unavailable.");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={!!mode} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {text && (
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{text.title}</DialogTitle>
              <DialogDescription>{text.description}</DialogDescription>
            </DialogHeader>
            {needsCurrent && <PasswordField label="Current password" value={current} onChange={(v) => { setCurrent(v); setError(null); }} autoFocus />}
            {needsNew && (
              <>
                <PasswordField label="New password" value={next} onChange={(v) => { setNext(v); setError(null); }} autoFocus={!needsCurrent} autoComplete="new-password" />
                <PasswordField label="Confirm new password" value={again} onChange={(v) => { setAgain(v); setError(null); }} autoComplete="new-password" />
              </>
            )}
            <ErrorText text={error} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={busy}>{text.submit}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
