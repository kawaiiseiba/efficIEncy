import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FOOTER_FIELDS, type FooterSignoff } from "@/lib/footer-signoff";
import { NAME_MAX } from "@/lib/workspaces";

/** Workspace footer sign-off: the chain every spreadsheet in the workspace shows and exports. */
export function FooterSignoffDialog({ open, onOpenChange, footer, onSave }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  footer: FooterSignoff;
  onSave: (next: FooterSignoff) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState(footer);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setDraft(footer); setBusy(false); } }, [open, footer]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try { await onSave(draft); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Footer sign-off</DialogTitle>
            <DialogDescription>Shown at the bottom of every spreadsheet in this workspace and in its Excel exports.</DialogDescription>
          </DialogHeader>
          {FOOTER_FIELDS.map(([key, label]) => (
            <label key={key} className="block space-y-1.5 text-sm font-medium">
              <span>{key === "preparedBy" ? "Prepared by — default for new and imported spreadsheets" : label}</span>
              <input
                maxLength={NAME_MAX}
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              />
            </label>
          ))}
          <p className="text-xs text-muted-foreground">Changing the default Prepared by applies to spreadsheets created or imported from now on. Each existing spreadsheet keeps its own name — change it from its card's ⋯ menu.</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={busy}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
