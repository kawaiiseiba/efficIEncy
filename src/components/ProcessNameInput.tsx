import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { matchingProcesses, type CatalogProcess } from "@/lib/process-catalog";
import type { Section } from "@/lib/line";
import { isUnlisted } from "@/lib/sheet-catalog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UnlistedMark } from "@/components/ProcessCatalog";

interface Props {
  /** Department processes plus pending suggestions (ids starting with "?", shown with a "?" mark). */
  id: string; section: Section; value: string; catalog: CatalogProcess[];
  onFocus: () => void; onChange: (value: string) => void;
  onSelect: (entry: CatalogProcess) => void; onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
  /** View-only: no typing and no suggestions. */
  readOnly?: boolean;
}
export function ProcessNameInput({ id, section, value, catalog, onFocus, onChange, onSelect, onKeyDown, readOnly = false }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [bounds, setBounds] = useState<{ left: number; top: number; width: number } | null>(null);
  const [active, setActive] = useState(-1);
  const matches = matchingProcesses(catalog, section, value);
  const open = () => {
    if (readOnly) return;
    const rect = input.current?.getBoundingClientRect();
    if (rect) setBounds({ left: Math.min(rect.left, window.innerWidth - Math.min(400, window.innerWidth - 16)), top: rect.bottom, width: Math.min(Math.max(rect.width, 320), window.innerWidth - 16) });
  };
  const select = (entry: CatalogProcess) => { onSelect(entry); setBounds(null); setActive(-1); };
  return <>
    <input ref={input} data-row={id} data-col="name" data-name={id} className="cell-input text-ellipsis" placeholder={readOnly ? undefined : "Process name…"} readOnly={readOnly} value={value}
      role="combobox" aria-label="Process name" aria-autocomplete="list" aria-expanded={Boolean(bounds && matches.length)} aria-controls={bounds ? `suggestions-${id}` : undefined} aria-activedescendant={active >= 0 ? `suggestion-${id}-${active}` : undefined}
      onFocus={() => { onFocus(); open(); }} onBlur={() => { setBounds(null); setActive(-1); }}
      onChange={(e) => { onChange(e.target.value); setActive(-1); open(); }}
      onKeyDown={(e) => {
        if (bounds && matches.length && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); setActive((n) => e.key === "ArrowDown" ? Math.min(n + 1, matches.length - 1) : Math.max(n - 1, 0)); return; }
          if (e.key === "Enter" && active >= 0) { const entry = matches[active]; if (entry) { e.preventDefault(); e.stopPropagation(); select(entry); return; } }
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setBounds(null); setActive(-1); return; }
        }
        onKeyDown(e);
      }} />
    {bounds && matches.length > 0 && createPortal(<div id={`suggestions-${id}`} role="listbox" aria-label="Matching processes" className="fixed z-50 max-h-56 overflow-auto rounded border border-border bg-popover p-1 text-popover-foreground shadow-md" style={bounds}><TooltipProvider delayDuration={150}>
      {matches.map((p, i) => <Button key={p.id} id={`suggestion-${id}-${i}`} role="option" aria-selected={active === i} variant="ghost" className={`h-auto w-full justify-start gap-2 whitespace-normal rounded-sm px-2 py-2 text-left ${active === i ? "bg-accent" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => select(p)}>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">{isUnlisted(p) ? <UnlistedMark /> : p.id}</span><span className="min-w-0 break-words">{p.name}<span className="block text-xs font-normal text-muted-foreground">{p.machine}</span></span>
      </Button>)}
    </TooltipProvider></div>, document.body)}
  </>;
}