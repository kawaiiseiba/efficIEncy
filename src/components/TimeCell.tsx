import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { WideCell } from "@/components/WideCell";
import { evaluateTime, isTimeFormula } from "@/lib/time-formula";

/**
 * Process Time input that accepts formulas (59 + 34 / 2, worked left to right). The formula is calculated on Enter or
 * when the cell loses focus; an invalid one stays in the cell in the error color and the last valid
 * time is kept, so the sheet's figures never break.
 */
export function TimeCell({ row, value, readOnly, onFocus, onKeyDown, onCommit }: {
  row: string; value: number; readOnly: boolean;
  onFocus: () => void; onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void; onCommit: (time: number) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const draftRef = useRef<string | null>(null);
  const [draft, setDraftState] = useState<string | null>(null);
  const setDraft = (d: string | null) => { draftRef.current = d; setDraftState(d); };

  // A change from elsewhere (undo, paste, import) replaces a stale invalid draft.
  useEffect(() => {
    if (document.activeElement !== input.current) setDraft(null);
  }, [value]);

  const text = draft ?? (value ? String(value) : "");
  const result = draft === null ? null : evaluateTime(draft);
  const error = result && !result.ok ? result.error : null;

  const commit = () => {
    const d = draftRef.current;
    if (d === null) return true;
    const r = evaluateTime(d);
    if (!r.ok) return false;
    draftRef.current = null;
    setDraftState(null);
    if (r.value !== value) onCommit(r.value);
    return true;
  };

  return (
    <WideCell text={text} textClass="font-mono" invalid={!!error} title={error ? `Invalid formula: ${error}` : undefined}>
      <input
        ref={input}
        data-row={row}
        data-col="time"
        readOnly={readOnly}
        inputMode="decimal"
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        className="cell-input text-center font-mono"
        value={text}
        onFocus={onFocus}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { commit(); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") { setDraft(null); return; }
          if (e.key === "Enter" && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
            if (!commit()) { e.preventDefault(); return; }
          }
          // While typing a formula, Left/Right move the caret instead of the grid.
          if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && isTimeFormula(text)) return;
          onKeyDown(e);
        }}
      />
    </WideCell>
  );
}
