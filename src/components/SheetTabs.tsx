import { Fragment, useCallback, useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, GripVertical, Layers, Pause, Scale, Pencil, Trash2, X } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { autoSheetName, SHEET_NAME_MAX, sheetNameOf, type Style } from "@/lib/line";

type Renaming = { id: string; draft: string } | null;

/**
 * Sheet tab bar: tabs stay on one line and scroll with arrow buttons, drag to rearrange,
 * hide from the right-click menu, and an All sheets list shows every sheet (hidden ones too)
 * in order, with the same drag and right-click menu.
 */
export function SheetTabs({
  styles, activeId, readOnly, renaming, onRenamingChange, onFinishRename, onOpen, onMove, onHide, onDuplicate, onDelete, children,
}: {
  styles: Style[]; activeId: string; readOnly: boolean;
  renaming: Renaming; onRenamingChange: (r: Renaming) => void; onFinishRename: (save: boolean) => void;
  onOpen: (id: string) => void; onMove: (id: string, toIndex: number) => void; onHide: (id: string, hidden: boolean) => void;
  onDuplicate: (id: string) => void; onDelete: (id: string) => void;
  /** Extra controls after the tabs (add sheet, kept sheets note). */
  children?: ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const [drag, setDrag] = useState<{ id: string; over: string | null } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const shown = styles.filter((s) => !s.hidden || s.id === activeId);
  const visible = styles.filter((s) => !s.hidden);
  const hidden = styles.filter((s) => s.hidden);

  const measure = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    setEdges({ left: el.scrollLeft > 1, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
  }, []);
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    // A plain mouse wheel scrolls the tabs sideways.
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { ro?.disconnect(); el.removeEventListener("wheel", wheel); };
  }, [measure]);
  useEffect(() => { measure(); }, [measure, styles]);
  // Keep the open tab in view when it changes or is added.
  useEffect(() => {
    const el = strip.current;
    const tab = el ? [...el.querySelectorAll<HTMLElement>("[data-sheet]")].find((t) => t.dataset["sheet"] === activeId) : undefined;
    if (!el || !tab) return;
    // Scroll only the tab strip sideways, never the page.
    const pad = 24;
    if (tab.offsetLeft - pad < el.scrollLeft) el.scrollLeft = tab.offsetLeft - pad;
    else if (tab.offsetLeft + tab.offsetWidth + pad > el.scrollLeft + el.clientWidth) el.scrollLeft = tab.offsetLeft + tab.offsetWidth + pad - el.clientWidth;
  }, [activeId, styles.length]);

  const scrollBy = (dir: 1 | -1) => strip.current?.scrollBy({ left: dir * Math.max(200, (strip.current.clientWidth ?? 400) * 0.6), behavior: "smooth" });
  const indexOf = (id: string) => styles.findIndex((s) => s.id === id);
  // Left/right move past the neighbouring visible tab.
  const neighbour = (id: string, dir: 1 | -1) => {
    const at = visible.findIndex((s) => s.id === id);
    const n = visible[at + dir];
    return n ? indexOf(n.id) : -1;
  };
  type Action = { label: string; icon: typeof Pencil; run: () => void; disabled?: boolean; danger?: boolean; sep?: boolean };
  /** One action list for the tab menu and the All sheets menu; the list moves past any sheet, tabs past visible ones. */
  const actionsFor = (s: Style, inList: boolean): Action[] => {
    const at = indexOf(s.id);
    const back = inList ? (at > 0 ? at - 1 : -1) : neighbour(s.id, -1);
    const fwd = inList ? (at < styles.length - 1 ? at + 1 : -1) : neighbour(s.id, 1);
    return [
      { label: "Rename sheet", icon: Pencil, run: () => onRenamingChange({ id: s.id, draft: sheetNameOf(s) }) },
      { label: "Duplicate sheet", icon: Copy, run: () => onDuplicate(s.id) },
      { label: inList ? "Move up" : "Move left", icon: inList ? ArrowUp : ArrowLeft, run: () => onMove(s.id, back), disabled: back < 0, sep: true },
      { label: inList ? "Move down" : "Move right", icon: inList ? ArrowDown : ArrowRight, run: () => onMove(s.id, fwd), disabled: fwd < 0 },
      s.hidden
        ? { label: "Show sheet", icon: Eye, run: () => onHide(s.id, false), sep: true }
        : { label: "Hide sheet", icon: EyeOff, run: () => onHide(s.id, true), disabled: visible.length < 2, sep: true },
      { label: "Delete sheet", icon: Trash2, run: () => onDelete(s.id), danger: true, sep: true },
    ];
  };
  const menu = (actions: Action[]) => (
    <ContextMenuContent onCloseAutoFocus={(e) => e.preventDefault() /* keep focus in the rename box */}>
      {actions.map((a, n) => (
        <Fragment key={a.label}>
          {a.sep && n > 0 && <ContextMenuSeparator />}
          <ContextMenuItem disabled={!!a.disabled} onSelect={a.run} className={`gap-2 ${a.danger ? "text-destructive focus:text-destructive" : ""}`}><a.icon className="size-4" /> {a.label}</ContextMenuItem>
        </Fragment>
      ))}
    </ContextMenuContent>
  );
  const dragProps = (s: Style) => ({
    draggable: renaming?.id !== s.id,
    onDragStart: (e: DragEvent) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", s.id); setDrag({ id: s.id, over: null }); },
    onDragOver: (e: DragEvent) => { if (!drag) return; e.preventDefault(); if (drag.over !== s.id) setDrag({ ...drag, over: s.id }); },
    onDrop: (e: DragEvent) => { e.preventDefault(); if (drag && drag.id !== s.id) onMove(drag.id, indexOf(s.id)); setDrag(null); },
    onDragEnd: () => setDrag(null),
  });
  const dropSide = (s: Style) => {
    if (!drag || drag.over !== s.id || drag.id === s.id) return null;
    return indexOf(drag.id) > indexOf(s.id) ? "before" : "after";
  };
  const renameBox = (s: Style, cls: string) => renaming?.id === s.id && (
    <input
      autoFocus
      aria-label="Sheet name"
      maxLength={SHEET_NAME_MAX}
      className={`rounded-sm border border-input bg-card px-1 text-sm outline-none focus:ring-1 focus:ring-ring ${cls}`}
      placeholder={autoSheetName(s)}
      value={renaming.draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => onRenamingChange({ id: s.id, draft: e.target.value })}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") onFinishRename(true); if (e.key === "Escape") onFinishRename(false); }}
      onBlur={() => onFinishRename(true)}
    />
  );
  const tabCls = (active: boolean, s?: Style) => {
    const st = s?.balanceMode ? s.balanceStatus ?? "paused" : undefined;
    const tint = st === "playing" ? "bg-good/10" : st === "paused" ? "bg-warn/10" : st === "stopped" ? "bg-primary/10" : "";
    const line = st === "playing" ? "shadow-[inset_0_2px_0_0_var(--color-good)]" : st === "paused" ? "shadow-[inset_0_2px_0_0_var(--color-warn)]" : st || active ? "shadow-[inset_0_2px_0_0_var(--color-primary)]" : "";
    return `group/tab relative flex shrink-0 items-center gap-1 rounded-t-lg border border-b-0 px-3 py-1.5 text-sm transition-colors ${line} ${active ? `border-border ${tint || "bg-background"} font-semibold text-foreground` : `border-transparent ${tint} text-muted-foreground hover:bg-muted hover:text-foreground`}`;
  };

  const tab = (s: Style) => {
    const active = s.id === activeId;
    const name = sheetNameOf(s);
    if (readOnly) {
      return (
        <div key={s.id} data-sheet={s.id} className={tabCls(active, s)}>
          <BalanceMark s={s} />
          {s.hidden && <EyeOff className="size-3.5 shrink-0" aria-label="Hidden sheet" />}
          <button className="max-w-[16rem] truncate" title={name} onClick={() => onOpen(s.id)}>{name}</button>
        </div>
      );
    }
    const actions = actionsFor(s, false);
    const side = dropSide(s);
    // While All sheets is open, renaming happens there instead.
    const editing = renaming?.id === s.id && !listOpen;
    return (
      <ContextMenu key={s.id}>
        <ContextMenuTrigger asChild>
          <div
            data-sheet={s.id}
            {...dragProps(s)}
            className={`${tabCls(active, s)} ${drag?.id === s.id ? "opacity-40" : ""} cursor-grab active:cursor-grabbing`}
          >
            {side === "before" && <span aria-hidden className="absolute inset-y-1 -left-1 w-0.5 rounded bg-primary" />}
            {side === "after" && <span aria-hidden className="absolute inset-y-1 -right-1 w-0.5 rounded bg-primary" />}
            <BalanceMark s={s} />
          {s.hidden && <EyeOff className="size-3.5 shrink-0" aria-label="Hidden sheet" />}
            {editing ? renameBox(s, "w-72 sm:w-96") : (
              <button
                className="max-w-[16rem] truncate"
                title={`${name}\nRight-click for more · drag to move`}
                onClick={() => onOpen(s.id)}
                onDoubleClick={() => onRenamingChange({ id: s.id, draft: name })}
              >{name}</button>
            )}
            {!editing && (
              <Button
                variant="ghost" size="icon" aria-label="Delete tab" title="Delete sheet"
                onClick={(e) => { e.stopPropagation(); onDelete(s.id); }}
                className="size-5 shrink-0 text-muted-foreground opacity-0 group-hover/tab:opacity-100 focus-visible:opacity-100 hover:text-destructive [@media(hover:none)]:opacity-100"
              ><X className="size-3.5" /></Button>
            )}
          </div>
        </ContextMenuTrigger>
        {menu(actions)}
      </ContextMenu>
    );
  };

  const listRow = (s: Style) => {
    const active = s.id === activeId;
    const name = sheetNameOf(s);
    const open = () => { onOpen(s.id); setListOpen(false); };
    const rowCls = `relative flex items-center gap-1.5 rounded-sm px-1.5 py-1.5 text-sm ${s.hidden ? "text-muted-foreground" : ""} ${active ? "bg-accent/60 font-medium" : "hover:bg-muted"}`;
    const label = (
      <button
        className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:ring-1 focus-visible:ring-ring rounded-sm"
        title={readOnly ? name : `${name}\nRight-click for more · drag to move`}
        onClick={open}
        onDoubleClick={readOnly ? undefined : () => onRenamingChange({ id: s.id, draft: name })}
        onKeyDown={readOnly ? undefined : (e) => {
          // Alt+Up/Down moves the sheet in the list.
          if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
          e.preventDefault();
          const to = indexOf(s.id) + (e.key === "ArrowUp" ? -1 : 1);
          if (to >= 0 && to < styles.length) onMove(s.id, to);
        }}
      >
        <Check className={`size-4 shrink-0 ${active ? "" : "invisible"}`} />
        <span className="truncate">{name}</span>
        <BalanceMark s={s} />
        {s.hidden && <span className="ml-auto flex shrink-0 items-center gap-1 text-xs"><EyeOff className="size-3.5" /> Hidden</span>}
      </button>
    );
    if (readOnly) return <li key={s.id} className={rowCls}>{label}</li>;
    const side = dropSide(s);
    return (
      <ContextMenu key={s.id}>
        <ContextMenuTrigger asChild>
          <li data-sheet-row={s.id} {...dragProps(s)} className={`${rowCls} ${drag?.id === s.id ? "opacity-40" : ""}`}>
            {side === "before" && <span aria-hidden className="absolute inset-x-1 -top-px h-0.5 rounded bg-primary" />}
            {side === "after" && <span aria-hidden className="absolute inset-x-1 -bottom-px h-0.5 rounded bg-primary" />}
            <GripVertical aria-hidden className="size-4 shrink-0 cursor-grab text-muted-foreground active:cursor-grabbing" />
            {renaming?.id === s.id && listOpen ? renameBox(s, "min-w-0 flex-1") : label}
          </li>
        </ContextMenuTrigger>
        {menu(actionsFor(s, true))}
      </ContextMenu>
    );
  };

  const arrow = (dir: 1 | -1) => (
    <Button variant="ghost" size="icon" className="mb-1 size-7 shrink-0" aria-label={dir < 0 ? "Scroll tabs left" : "Scroll tabs right"}
      disabled={dir < 0 ? !edges.left : !edges.right} onClick={() => scrollBy(dir)}>
      {dir < 0 ? <ChevronLeft /> : <ChevronRight />}
    </Button>
  );
  const overflow = edges.left || edges.right;

  return (
    <div className="flex items-end gap-1 px-6 pt-2">
      {overflow && arrow(-1)}
      <div ref={strip} onScroll={measure} role="tablist" aria-label="Sheets"
        className={`no-scrollbar relative scroll-smooth flex min-w-0 items-end gap-1 overflow-x-auto ${edges.left && edges.right ? "[mask-image:linear-gradient(to_right,transparent,black_1.5rem,black_calc(100%-1.5rem),transparent)]" : edges.left ? "[mask-image:linear-gradient(to_right,transparent,black_1.5rem)]" : edges.right ? "[mask-image:linear-gradient(to_left,transparent,black_1.5rem)]" : ""}`}>
        {shown.map(tab)}
      </div>
      {overflow && arrow(1)}
      <Popover open={listOpen} onOpenChange={(open) => { if (!open && renaming) onFinishRename(true); setListOpen(open); }}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="mb-1 shrink-0" aria-label="All sheets" title="All sheets">
            <Layers /> {styles.length}
            {hidden.length > 0 && <span className="rounded-full bg-muted px-1.5 text-[10px] font-medium text-muted-foreground">{hidden.length} hidden</span>}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 p-1" aria-label="All sheets">
          <div className="flex items-center justify-between px-2 py-1.5">
            <span className="text-sm font-semibold">Sheets</span>
            {!readOnly && <span className="text-xs text-muted-foreground">Drag to move · right-click for more</span>}
          </div>
          <ul role="list" className="max-h-[60dvh] overflow-y-auto">
            {styles.map(listRow)}
          </ul>
        </PopoverContent>
      </Popover>
      {children}
    </div>
  );
}

/** Tab mark for the sheet's line-balance session. */
function BalanceMark({ s }: { s: Style }) {
  if (!s.balanceMode) return null;
  const st = s.balanceStatus ?? "paused";
  if (st === "playing") return <span className="size-2 shrink-0 animate-pulse rounded-full bg-good" role="img" aria-label="Line balancing in progress" title="Line balancing in progress" />;
  if (st === "paused") return <Pause className="size-3.5 shrink-0 text-warn" aria-label="Line balance paused"><title>Line balance paused</title></Pause>;
  return <Scale className="size-3.5 shrink-0 text-good" aria-label="Line balanced"><title>Line balanced</title></Scale>;
}
