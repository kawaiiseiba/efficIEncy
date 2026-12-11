import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { TagBadge } from "@/components/StyleTemplates";
import type { ProcessTag } from "@/lib/line";

/**
 * The process-name cell: the name input plus its badges. When a name doesn't fit, the cell's own
 * surface (the real input, not an overlay) widens over the neighbouring cells on hover and while
 * editing. The column itself never changes width; the table uses a fixed layout.
 */
export function ProcessNameCell({ name, tags, onRemoveTag, children }: {
  name: string; tags: ProcessTag[]; onRemoveTag?: ((index: number) => void) | undefined; children: ReactNode;
}) {
  const cell = useRef<HTMLDivElement>(null);
  const mirror = useRef<HTMLSpanElement>(null);
  const badgeBox = useRef<HTMLSpanElement>(null);
  const [hover, setHover] = useState(false);
  const [editing, setEditing] = useState(false);
  const [width, setWidth] = useState<number | null>(null);
  const open = hover || editing;
  const tagKey = tags.map((t) => t.label).join("|");

  // Widen only as far as the name needs, and never past the table's right edge.
  useLayoutEffect(() => {
    const box = cell.current;
    if (!open || !box) { setWidth(null); return; }
    const room = box.clientWidth;
    const badges = badgeBox.current ? badgeBox.current.offsetWidth + 4 : 0;
    const need = (mirror.current?.offsetWidth ?? 0) + badges + 10;
    if (need <= room) { setWidth(null); return; }
    const table = box.closest("table")?.getBoundingClientRect();
    const max = table ? table.right - box.getBoundingClientRect().left - 4 : need;
    setWidth(Math.max(room, Math.min(need, max)));
  }, [open, name, tagKey]);

  return (
    <div ref={cell} className="relative h-5"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setEditing(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setEditing(false);
        const input = e.currentTarget.querySelector("input");
        if (input) input.scrollLeft = 0;
      }}>
      <span ref={mirror} aria-hidden className="pointer-events-none invisible absolute left-0 top-0 whitespace-pre">{name}</span>
      <div
        data-name-surface
        data-extended={width ? "" : undefined}
        className="name-surface absolute -inset-y-1 -left-2 flex items-center gap-1 px-2"
        style={{ width: width ? width + 16 : "calc(100% + 1rem)" }}
      >
        <div className="min-w-0 flex-1">{children}</div>
        {tags.length > 0 && <span ref={badgeBox} className="flex shrink-0 items-center gap-1">
          {tags.map((t, i) => (
            <TagBadge key={`${i}:${t.label}`} tag={t.label} kind={t.kind} onRemove={onRemoveTag && (() => onRemoveTag(i))} />
          ))}
        </span>}
      </div>
    </div>
  );
}
