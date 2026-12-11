import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** Copyable plain-text report. */
export function DocumentView({ text }: { text: string }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); toast.success("Copied to clipboard"); }
    catch { toast.error("Could not copy. Select the text and copy it manually."); }
  };
  return (
    <div className="bento space-y-3 p-4">
      <div className="flex justify-end"><Button size="sm" variant="outline" onClick={copy}><Copy /> Copy text</Button></div>
      <pre className="select-text whitespace-pre-wrap break-words rounded-lg bg-muted/60 p-4 font-mono text-sm leading-relaxed">{text}</pre>
    </div>
  );
}
