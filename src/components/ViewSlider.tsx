import { Switch } from "@/components/ui/switch";

/** Single slider that flips between graph and document views. */
export function ViewSlider({ doc, onChange }: { doc: boolean; onChange: (doc: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm font-medium">
      <span className={doc ? "text-muted-foreground" : "text-foreground"}>Graph view</span>
      <Switch checked={doc} onCheckedChange={onChange} aria-label="Document view" />
      <span className={doc ? "text-foreground" : "text-muted-foreground"}>Document view</span>
    </label>
  );
}
