import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * A grid cell whose own surface widens over its right-hand neighbours on hover and while editing
 * when its text doesn't fit (same look as ProcessNameCell). Short text stays centered; text that doesn't
 * fit is left-aligned so it stays put while the cell widens. Column widths never change.
 */
export function WideCell({ text, textClass = "", invalid, title, children }: {
  text: string; textClass?: string; invalid?: boolean; title?: string | undefined; children: ReactNode;
}) {
  const cell = useRef<HTMLDivElement>(null);
  const mirror = useRef<HTMLSpanElement>(null);
  const [hover, setHover] = useState(false);
  const [editing, setEditing] = useState(false);
  const [width, setWidth] = useState<number | null>(null);
  const [overflow, setOverflow] = useState(false);
  const open = hover || editing;

  // Text that doesn't fit is left-aligned even at rest (like Process Name), so widening never moves it.
  useLayoutEffect(() => {
    const box = cell.current;
    if (box) setOverflow((mirror.current?.offsetWidth ?? 0) + 14 > box.clientWidth);
  }, [text]);

  useLayoutEffect(() => {
    const box = cell.current;
    if (!open || !box) { setWidth(null); return; }
    const room = box.clientWidth;
    const need = (mirror.current?.offsetWidth ?? 0) + 14;
    if (need <= room) { setWidth(null); return; }
    const table = box.closest("table")?.getBoundingClientRect();
    const max = table ? table.right - box.getBoundingClientRect().left - 4 : need;
    setWidth(Math.max(room, Math.min(need, max)));
  }, [open, text]);

  return (
    <div ref={cell} className="relative h-5" title={title}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setEditing(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setEditing(false);
        const input = e.currentTarget.querySelector("input");
        if (input) input.scrollLeft = 0;
      }}>
      <span ref={mirror} aria-hidden className={`pointer-events-none invisible absolute left-0 top-0 whitespace-pre ${textClass}`}>{text}</span>
      <div
        data-name-surface
        data-extended={width ? "" : undefined}
        data-invalid={invalid ? "" : undefined}
        data-overflow={overflow ? "" : undefined}
        className="name-surface absolute -inset-y-1 -left-2 flex items-center px-2"
        style={{ width: width ? width + 16 : "calc(100% + 1rem)" }}
      >
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
