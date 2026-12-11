import { CheckCircle2, Download, FileSpreadsheet, Layers3, Loader2, Play } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { ExportScope } from "@/lib/excel";

const OPTIONS: { id: ExportScope; title: string; description: string; icon: typeof FileSpreadsheet }[] = [
  { id: "baseline", title: "Baseline only", description: "Export the original values. Line-balance sessions are not included.", icon: FileSpreadsheet },
  { id: "after", title: "Line Balance only", description: "Export balanced values. Re-imports open in Line Balance with Baseline unavailable.", icon: Play },
  { id: "both", title: "Both", description: "Visible After tabs with hidden Before tabs beside them; both views and session status return on import.", icon: Layers3 },
];

export function ExportDialog({ open, onOpenChange, onSelect }: { open: boolean; onOpenChange: (open: boolean) => void; onSelect: (scope: ExportScope) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>What would you like to export?</DialogTitle>
          <DialogDescription>Choose the values to include in this Excel workbook.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2" role="group" aria-label="Export contents">
          {OPTIONS.map(({ id, title, description, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className="flex items-start gap-3 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:border-primary hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary"><Icon className="size-4" /></span>
              <span className="min-w-0">
                <span className="block font-semibold">{title}</span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{description}</span>
              </span>
            </button>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ExportProgress({ phase, onSave, onCancel }: { phase: "preparing" | "ready" | "saving" | null; onSave: () => void; onCancel: () => void }) {
  const ready = phase === "ready";
  return (
    <Dialog open={phase !== null} onOpenChange={(open) => { if (!open && ready) onCancel(); }}>
      <DialogContent
        className="max-w-sm [&>button:last-child]:hidden"
        aria-describedby="export-progress-description"
        aria-busy={!ready}
        onEscapeKeyDown={(e) => { if (!ready) e.preventDefault(); }}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <span className="rounded-full bg-primary/10 p-4 text-primary">
            {ready ? <CheckCircle2 className="size-7 text-good" /> : <Loader2 className="size-7 animate-spin" />}
          </span>
          <DialogHeader className="text-center sm:text-center">
            <DialogTitle>{ready ? "Workbook ready" : phase === "saving" ? "Saving workbook…" : "Preparing workbook…"}</DialogTitle>
            <DialogDescription id="export-progress-description">
              {ready
                ? "Your Excel file is finished. Select Save workbook to choose where to save it."
                : phase === "saving" ? "Writing your completed Excel file." : "Building sheets, formulas, colors, and images. Please keep this window open."}
            </DialogDescription>
          </DialogHeader>
          {ready && <>
            <div className="flex w-full justify-center gap-2">
              <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
              <Button type="button" onClick={onSave}><Download /> Save workbook</Button>
            </div>
          </>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
