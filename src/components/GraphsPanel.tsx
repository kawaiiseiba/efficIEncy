import { useState } from "react";
import { Analytics } from "@/components/Analytics";
import { DocumentView } from "@/components/DocumentView";
import { ViewSlider } from "@/components/ViewSlider";
import { Button } from "@/components/ui/button";
import { documentLines, documentText } from "@/lib/document-view";
import { sheetNameOf, sheetView, type Style } from "@/lib/line";

/** Graphs dialog body. Before/After only previews data here; it never changes the sheet behind the dialog. */
export function GraphsPanel({ style, canonical }: { style: Style; canonical: Style }) {
  const [mode, setMode] = useState<"before" | "after">(canonical.balanceMode ?? "before");
  const [doc, setDoc] = useState(false);
  const completed = !!canonical.isBalanced;
  const shown = completed ? sheetView(canonical, mode) : style;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {completed ? <div className="flex gap-2" role="group" aria-label="Graph data">
          <Button size="sm" variant={mode === "before" ? "secondary" : "outline"} aria-pressed={mode === "before"} onClick={() => setMode("before")}>Before</Button>
          <Button size="sm" variant={mode === "after" ? "default" : "outline"} aria-pressed={mode === "after"} onClick={() => setMode("after")}>After</Button>
        </div> : <span />}
        <ViewSlider doc={doc} onChange={setDoc} />
      </div>
      {doc
        ? <DocumentView text={documentText(`${sheetNameOf(canonical)}${completed ? ` — ${mode === "before" ? "Before" : "After"}` : ""}`, documentLines(shown))} />
        : <Analytics style={shown} />}
    </div>
  );
}
