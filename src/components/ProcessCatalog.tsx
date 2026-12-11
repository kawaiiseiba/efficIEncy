import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Pencil, Trash2, Check, X, Search, Download, GripVertical, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addBuiltInProcesses, DEFAULT_PAX, defaultQty, exportCatalogText, machineOrManual, resetToBuiltIn, matchingProcesses, moveCatalogEntry, nextCatalogId, orderedCatalogSelections, quickFilters, stepCatalogEntry, type CatalogProcess } from "@/lib/process-catalog";
import { uid, type Process, type Section, type Style } from "@/lib/line";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { applyLock, currentSetup, isUnlisted, legacySuffix, picksFromRows, rowsFromPicks, switchRoute, togglePick, UNLISTED_HINT, unlistedOf, type PickItem, type SheetRoute } from "@/lib/sheet-catalog";
import { CONSTRUCTIONS, FASTENING_KEYS, fasteningOptions, moveKeyed, SOLE_COMPONENTS, soleStep, type Construction, type FasteningChoice, type FasteningKey, type Standards } from "@/lib/style-templates";

export function ProcessCatalog({ catalog, onChange }: { catalog: CatalogProcess[]; onChange: (next: CatalogProcess[]) => void }) {
  const [section, setSection] = useState<Section>("inline");
  const [query, setQuery] = useState("");
  const blank = { id: "", name: "", machine: "", pax: String(DEFAULT_PAX), qty: "", qtyTouched: false };
  const [draft, setDraft] = useState(blank);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  // Ids renumber after a move, so keyboard focus is restored by row position.
  const body = useRef<HTMLTableSectionElement>(null);
  const [focusRow, setFocusRow] = useState<number | null>(null);
  useEffect(() => {
    if (focusRow === null) return;
    body.current?.querySelectorAll<HTMLButtonElement>("button[draggable]")[focusRow]?.focus();
    setFocusRow(null);
  }, [focusRow, catalog]);
  const exportText = () => {
    const url = URL.createObjectURL(new Blob([exportCatalogText(catalog, section)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${section}-processes.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const reset = () => setDraft(blank);
  const missingBuiltIn = addBuiltInProcesses(catalog).added;
  const restore = () => {
    const result = addBuiltInProcesses(catalog);
    if (!result.added) return;
    onChange(result.catalog); reset();
    toast.success(`Added ${result.added} built-in process(es)`);
  };
  const [confirmReset, setConfirmReset] = useState(false);
  const resetList = () => {
    const result = resetToBuiltIn(catalog);
    onChange(result.catalog); reset(); setQuery(""); setConfirmReset(false);
    toast.success(`Process list reset to the default (${result.catalog.length} processes)`);
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    const pax = Number(draft.pax);
    const entry: CatalogProcess = {
      id: draft.id || nextCatalogId(catalog, section), section, name: draft.name.trim(), machine: machineOrManual(draft.machine),
      pax: draft.pax.trim() !== "" && Number.isFinite(pax) && pax >= 0 ? pax : DEFAULT_PAX,
      ...(draft.qty.trim() ? { qty: draft.qty.trim() } : {}),
    };
    onChange(draft.id ? catalog.map((p) => p.id === draft.id ? entry : p) : [...catalog, entry]);
    reset();
  };
  const move = (next: CatalogProcess[]) => { if (next !== catalog) { onChange(next); reset(); } };
  const entries = matchingProcesses(catalog, section, query);
  const canDrag = !query.trim();
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
    <Tabs value={section} onValueChange={(v) => { setSection(v as Section); reset(); setQuery(""); }}>
      <TabsList><TabsTrigger value="inline">In-Line</TabsTrigger><TabsTrigger value="packing">Packing</TabsTrigger></TabsList>
    </Tabs>
    <div className="flex gap-2">
      {missingBuiltIn > 0 && <Button size="sm" variant="outline" onClick={restore}><RotateCcw />Add built-in list ({missingBuiltIn})</Button>}
      <Button size="sm" variant="outline" onClick={() => setConfirmReset(true)}><RotateCcw />Reset to default list</Button>
      <Button size="sm" variant="outline" disabled={!catalog.some((p) => p.section === section)} onClick={exportText}><Download />Export (.txt)</Button>
    </div>
    </div>
    <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
      <DialogContent>
        <DialogHeader><DialogTitle>Reset to the default process list?</DialogTitle>
          <DialogDescription>Both In-Line and Packing are replaced with the default list. Processes that are not in it are removed, and matching processes get the default machine, Pax and Qty. Standard routes keep the processes that remain.</DialogDescription></DialogHeader>
        <DialogFooter><Button variant="ghost" onClick={() => setConfirmReset(false)}>Cancel</Button><Button onClick={resetList}>Reset list</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <form onSubmit={save} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[2fr_1.5fr_0.8fr_0.8fr_auto]">
      <label className="space-y-1 text-xs font-semibold">Process name<Input aria-label="Catalog process name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required /></label>
      <label className="space-y-1 text-xs font-semibold">Machine / table (blank = MANUAL)<Input aria-label="Catalog machine name" value={draft.machine}
        onChange={(e) => setDraft({ ...draft, machine: e.target.value, ...(draft.qtyTouched ? {} : { qty: defaultQty(e.target.value) }) })} /></label>
      <label className="space-y-1 text-xs font-semibold">Default Pax<Input aria-label="Catalog default pax" type="number" min={0} step="any" value={draft.pax} onChange={(e) => setDraft({ ...draft, pax: e.target.value })} /></label>
      <label className="space-y-1 text-xs font-semibold">Quantity<Input aria-label="Catalog quantity" value={draft.qty} onChange={(e) => setDraft({ ...draft, qty: e.target.value, qtyTouched: true })} /></label>
      <div className="flex gap-1"><Button type="submit" size="sm">{draft.id ? <Check /> : <Plus />}{draft.id ? "Save" : "Add"}</Button>{draft.id && <Button type="button" variant="ghost" size="icon" aria-label="Cancel edit" onClick={reset}><X /></Button>}</div>
    </form>
    <Input aria-label="Search catalog" placeholder="Search processes…" value={query} onChange={(e) => setQuery(e.target.value)} />
    <p className="text-xs text-muted-foreground">{canDrag ? "Drag to reorder. IDs follow the order." : "Clear the search to reorder."}</p>
    <div className="max-h-[28rem] overflow-auto border border-border">
      <table className="w-full text-left text-sm"><thead className="sticky top-0 z-10 bg-muted text-xs"><tr><th className="w-8" /><th className="p-2">ID</th><th className="p-2">Process</th><th className="p-2">Machine</th><th className="p-2">Pax</th><th className="p-2">Qty</th><th className="w-20" /></tr></thead>
        <tbody ref={body}>{entries.map((p) => <tr key={p.id}
          className={`border-t border-border ${dragId === p.id ? "opacity-40" : ""} ${overId === p.id && dragId !== p.id ? "bg-primary/10 shadow-[inset_0_2px_0_var(--primary)]" : ""}`}
          onDragOver={(e) => { if (!dragId) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overId !== p.id) setOverId(p.id); }}
          onDrop={(e) => { e.preventDefault(); if (dragId) move(moveCatalogEntry(catalog, dragId, p.id)); setDragId(null); setOverId(null); }}>
          <td className="pl-1">{canDrag && <button type="button" draggable aria-label={`Move ${p.name}`} title="Drag to rearrange"
            className="flex cursor-grab items-center rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing"
            onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", p.id); setDragId(p.id); }}
            onDragEnd={() => { setDragId(null); setOverId(null); }}
            onKeyDown={(e) => {
              if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
              e.preventDefault();
              const dir = e.key === "ArrowUp" ? -1 : 1;
              const next = stepCatalogEntry(catalog, p.id, dir);
              if (next !== catalog) { move(next); setFocusRow(entries.indexOf(p) + dir); }
            }}>
            <GripVertical className="size-4" /></button>}</td>
          <td className="whitespace-nowrap p-2 font-mono text-xs">{p.id}</td><td className="break-words p-2">{p.name}</td><td className="break-words p-2 text-xs">{p.machine || "—"}</td><td className="p-2 font-mono text-xs">{p.pax ?? "—"}</td><td className="p-2 text-xs">{p.qty || "—"}</td><td className="whitespace-nowrap">
          <Button size="icon" variant="ghost" aria-label={`Edit ${p.id}`} onClick={() => setDraft({ id: p.id, name: p.name, machine: p.machine, pax: p.pax === undefined ? String(DEFAULT_PAX) : String(p.pax), qty: p.qty ?? "", qtyTouched: true })}><Pencil className="size-4" /></Button>
          <Button size="icon" variant="ghost" aria-label={`Delete ${p.id}`} onClick={() => { onChange(catalog.filter((x) => x.id !== p.id)); reset(); }}><Trash2 className="size-4" /></Button>
        </td></tr>)}</tbody>
      </table>
      {!entries.length && <p className="p-4 text-center text-sm text-muted-foreground">No processes</p>}
    </div>
  </div>;
}

/**
 * Compact, searchable list of one section's processes: one line each, two columns when there's room,
 * plus one-click word filters so far-away processes are a click away. Enter picks the first match.
 * `mark` returns the badge for a process (pick order, ✓...) or null when it isn't picked.
 */
export function ProcessPickList({ catalog, section, onPick, mark, autoFocus = false, unlisted }: {
  catalog: CatalogProcess[]; section: Section; onPick: (p: CatalogProcess) => void; mark: (p: CatalogProcess) => React.ReactNode | null; autoFocus?: boolean;
  /** Processes the department list doesn't have (shown with a "?"). */
  unlisted?: (p: CatalogProcess) => boolean;
}) {
  const [query, setQuery] = useState("");
  const all = useMemo(() => catalog.filter((p) => p.section === section), [catalog, section]);
  const chips = useMemo(() => quickFilters(all), [all]);
  const entries = matchingProcesses(catalog, section, query);
  const active = query.trim().toLowerCase();
  return <div className="flex min-h-0 flex-1 flex-col gap-2 @container">
    <div className="relative"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
      <Input aria-label="Find catalog processes" autoFocus={autoFocus} placeholder={`Search ${all.length} processes by name, machine or ID…`} className="h-9 pl-9 pr-9" value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && entries[0]) { e.preventDefault(); onPick(entries[0]); } if (e.key === "Escape" && query) { e.preventDefault(); e.stopPropagation(); setQuery(""); } }} />
      {query && <button type="button" aria-label="Clear search" className="absolute right-2 top-2 rounded p-0.5 text-muted-foreground hover:text-foreground" onClick={() => setQuery("")}><X className="size-4" /></button>}
    </div>
    {chips.length > 0 && <div role="group" aria-label="Quick filters" className="flex flex-wrap gap-1">
      <button type="button" aria-pressed={!active} onClick={() => setQuery("")} className={`rounded-full border px-2.5 py-0.5 text-xs ${!active ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50"}`}>All</button>
      {chips.map((w) => { const on = active === w.toLowerCase(); return <button key={w} type="button" aria-pressed={on} onClick={() => setQuery(on ? "" : w)}
        className={`rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50"}`}>{w}</button>; })}
    </div>}
    <div className="min-h-0 flex-1 overflow-auto pr-1">
      {entries.length ? <ul aria-label="Catalog processes" className="grid gap-1 @2xl:grid-cols-2">
        {entries.map((p) => {
          const badge = mark(p);
          const on = badge !== null && badge !== undefined;
          return <li key={p.id}><button type="button" aria-pressed={on} aria-label={`${on ? "Picked: " : "Pick "}${p.name}`} title={[p.name, p.machine, p.pax !== undefined ? `${p.pax} pax` : "", p.qty ? `qty ${p.qty}` : ""].filter(Boolean).join(" · ")} onClick={() => onPick(p)}
            className={`flex w-full items-center gap-2 rounded-md border px-2 py-1.5 text-left text-sm transition-colors ${on ? "border-primary bg-primary/10" : "border-transparent bg-muted/40 hover:border-primary/50 hover:bg-accent"}`}>
            <span className="w-11 shrink-0 font-mono text-[10px] text-muted-foreground">{unlisted?.(p) ? <UnlistedMark /> : p.id}</span>
            <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
            {p.machine && <span className="max-w-[30%] shrink-0 truncate text-[11px] text-muted-foreground">{p.machine}</span>}
            <span className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tabular-nums ${on ? "bg-primary text-primary-foreground" : "border border-dashed border-border"}`}>{on ? badge : <Plus className="size-3 text-muted-foreground" />}</span>
          </button></li>;
        })}
      </ul> : <p className="p-6 text-center text-sm text-muted-foreground">No matching processes</p>}
    </div>
  </div>;
}

/** `single` lets exactly one process be picked: clicking another replaces it. Picked processes are listed on the right in order. */
export function CatalogPicker({ section, catalog, onClose, onAdd, title, confirmLabel, children, canConfirm = true, single = false }: {
  section: Section | null; catalog: CatalogProcess[]; onClose: () => void; onAdd: (entries: CatalogProcess[]) => void;
  title?: string; confirmLabel?: string; children?: React.ReactNode; canConfirm?: boolean; single?: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const picked = section ? orderedCatalogSelections(catalog, selected, section) : [];
  const toggle = (id: string) => setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : single ? [id] : [...prev, id]);
  return <Dialog open={section !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="flex h-[88dvh] flex-col gap-3 sm:max-w-6xl" aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{title ?? `Add ${section === "inline" ? "In-Line" : "Packing"} processes`}</DialogTitle></DialogHeader>
      <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[1fr_17rem]">
        <div className="flex min-h-0 flex-col">{section && <ProcessPickList catalog={catalog} section={section} autoFocus onPick={(p) => toggle(p.id)}
          mark={(p) => { const n = selected.indexOf(p.id); return n < 0 ? null : single ? <Check className="size-3" /> : n + 1; }} />}</div>
        <aside aria-label="Picked processes" className="flex min-h-0 flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
          <p className="bento-label">{single ? "Chosen" : `Picked · ${picked.length}`}</p>
          {picked.length ? <ol className="min-h-0 flex-1 space-y-1 overflow-auto">
            {picked.map((p, n) => <li key={p.id} className="flex items-center gap-1.5 rounded-md bg-background px-2 py-1 text-sm">
              {!single && <span className="w-4 text-right font-mono text-xs text-muted-foreground">{n + 1}</span>}
              <span className="min-w-0 flex-1 truncate" title={p.name}>{p.name}</span>
              <button type="button" aria-label={`Unpick ${p.name}`} className="p-0.5 text-muted-foreground hover:text-destructive" onClick={() => toggle(p.id)}><X className="size-3.5" /></button>
            </li>)}
          </ol> : <p className="text-xs text-muted-foreground">{single ? "Click a process to choose it." : "Click processes to add them in order."}</p>}
        </aside>
      </div>
      {children}
      <div className="flex justify-end gap-2 border-t border-border pt-3">
        {picked.length > 0 && <Button variant="ghost" onClick={() => setSelected([])}>Clear</Button>}
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!picked.length || !canConfirm} onClick={() => onAdd(picked)}>{single ? <><Check />{confirmLabel ?? "Choose"}</> : <><Plus />{confirmLabel ?? "Add"} {picked.length || ""} in order</>}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}

/** The "?" on a process the department list doesn't have; hovering explains it. */
export function UnlistedMark() {
  return <Tooltip><TooltipTrigger asChild>
    <span role="img" aria-label="Not in the process list" className="inline-flex size-4 shrink-0 cursor-help items-center justify-center rounded-full bg-warn font-sans text-[10px] font-bold text-foreground">?</span>
  </TooltipTrigger><TooltipContent className="max-w-64 leading-snug">{UNLISTED_HINT}</TooltipContent></Tooltip>;
}

export type SheetCatalogResult = {
  inline: Process[]; packing: Process[]; construction?: Construction; fastening?: FasteningKey;
  /** Unlisted processes still on the sheet, to suggest for the department list. */
  suggested: CatalogProcess[];
};

const Choice = ({ on, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { on: boolean }) =>
  <button type="button" aria-pressed={on} {...rest}
    className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:border-primary/50"}`}>{children}</button>;

/**
 * The sheet's catalog: opens with the sheet's processes already picked (both sections, in order),
 * lets them be dragged into a new order, and switches construction, sole component and lock without
 * losing extra, added or unlisted ("?") processes. Apply replaces both sections with the picked lists.
 */
export function SheetCatalogPicker({ section: startSection, style, catalog, pending = [], standards, onClose, onApply }: {
  section: Section; style: Style; catalog: CatalogProcess[]; standards: Standards; onClose: () => void; onApply: (r: SheetCatalogResult) => void;
  /** The department's suggested processes waiting for the admin: usable here, shown with a "?". */
  pending?: CatalogProcess[];
}) {
  const [initial] = useState(() => {
    const fallback = legacySuffix(standards);
    return {
      picks: { inline: picksFromRows(style.inline, catalog, "inline", fallback, pending), packing: picksFromRows(style.packing, catalog, "packing", fallback, pending) },
      setup: currentSetup(style, standards, catalog),
    };
  });
  const [section, setSection] = useState<Section>(startSection);
  const [picks, setPicks] = useState<Record<Section, PickItem[]>>(initial.picks);
  const [route, setRoute] = useState<SheetRoute>({ ...(initial.setup.construction ? { construction: initial.setup.construction } : {}), ...(initial.setup.sole ? { sole: initial.setup.sole } : {}) });
  const [lock, setLock] = useState<FasteningChoice>(initial.setup.fastening);
  const listed = useMemo(() => {
    const seen = new Set<string>();
    return [...unlistedOf(initial.picks.inline), ...unlistedOf(initial.picks.packing), ...pending, ...catalog].filter((p) => !seen.has(p.id) && !!seen.add(p.id));
  }, [initial, pending, catalog]);
  const items = picks[section];
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const [focusRow, setFocusRow] = useState<number | null>(null);
  useEffect(() => {
    if (focusRow === null) return;
    list.current?.querySelectorAll<HTMLButtonElement>("button[draggable]")[focusRow]?.focus();
    setFocusRow(null);
  }, [focusRow, picks]);

  const setItems = (f: (l: PickItem[]) => PickItem[]) => setPicks((p) => ({ ...p, [section]: f(p[section]) }));
  const toggle = (entry: CatalogProcess) => setItems((l) => togglePick(l, entry, uid(), initial.picks[section]));
  const changeRoute = (to: SheetRoute) => {
    setPicks((p) => ({
      inline: switchRoute(p.inline, standards, catalog, route, to, "inline", uid),
      packing: to.construction === route.construction ? p.packing : switchRoute(p.packing, standards, catalog, route, to, "packing", uid),
    }));
    setRoute(to);
  };
  const options = fasteningOptions(standards[route.construction ?? "strobel"]);
  const apply = () => {
    const rows = { inline: rowsFromPicks(picks.inline, style.revDate), packing: rowsFromPicks(picks.packing, style.revDate) };
    const locked = applyLock(rows, style.inline, initial.setup.fastening, lock, standards, route.construction);
    onApply({
      ...locked,
      ...(route.construction ? { construction: route.construction } : {}),
      ...(lock !== "none" ? { fastening: lock } : {}),
      suggested: [...unlistedOf(picks.inline), ...unlistedOf(picks.packing)],
    });
  };
  const nameOf = (i: PickItem) => i.row?.name || i.entry.name || "Untitled process";

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="flex h-[90dvh] flex-col gap-3 sm:max-w-6xl" aria-describedby={undefined}>
      <TooltipProvider delayDuration={150}>
      <DialogHeader className="flex-row flex-wrap items-center justify-between gap-3 pr-8">
        <DialogTitle>Sheet process list</DialogTitle>
        <Tabs value={section} onValueChange={(v) => setSection(v as Section)}>
          <TabsList><TabsTrigger value="inline">In-Line · {picks.inline.length}</TabsTrigger><TabsTrigger value="packing">Packing · {picks.packing.length}</TabsTrigger></TabsList>
        </Tabs>
      </DialogHeader>
      <div role="group" aria-label="Sheet setup" className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
        <div className="flex items-center gap-1.5"><span className="bento-label mr-1">Construction</span>
          {CONSTRUCTIONS.map(([c, label]) => <Choice key={c} on={route.construction === c}
            onClick={() => { if (route.construction !== c) changeRoute({ construction: c, ...(c === "bonding" && route.sole ? { sole: route.sole } : {}) }); }}>{label}</Choice>)}
        </div>
        {route.construction === "bonding" && <div className="flex items-center gap-1.5"><span className="bento-label mr-1">Sole component</span>
          {SOLE_COMPONENTS.map(([k, label]) => { const set = !!soleStep(standards.bonding, k); return <Choice key={k} on={route.sole === k} disabled={!set}
            title={set ? undefined : "No starting process is set for this in admin"}
            onClick={() => { if (route.sole !== k) changeRoute({ construction: "bonding", sole: k }); }}>{label}</Choice>; })}
        </div>}
        <div className="flex items-center gap-1.5"><span className="bento-label mr-1">Lock</span>
          {FASTENING_KEYS.map((k) => <Choice key={k} on={lock === k} onClick={() => setLock(k)}>{options[k].label}</Choice>)}
          <Choice on={lock === "none"} onClick={() => setLock("none")}>None</Choice>
        </div>
        <p className="w-full text-[11px] text-muted-foreground">Switching only swaps the standard processes — extra, added and “?” processes stay.</p>
      </div>
      <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[1fr_20rem]">
        <div className="flex min-h-0 flex-col"><ProcessPickList key={section} catalog={listed} section={section} autoFocus onPick={toggle} unlisted={isUnlisted}
          mark={(p) => { const n = items.findIndex((i) => i.entry.id === p.id); return n < 0 ? null : n + 1; }} /></div>
        <aside aria-label="Picked processes" className="flex min-h-0 flex-col gap-2 rounded-lg border border-border bg-muted/30 p-3">
          <p className="bento-label">Picked · {items.length}</p>
          {items.length ? <ol ref={list} className="min-h-0 flex-1 space-y-1 overflow-auto pb-6"
            onDragOver={(e) => { if (dragKey) e.preventDefault(); }}
            onDrop={(e) => { if (e.target === e.currentTarget && dragKey) { e.preventDefault(); const last = items.at(-1); if (last) setItems((l) => moveKeyed(l, dragKey, last.key)); setDragKey(null); setOverKey(null); } }}>
            {items.map((i, n) => <li key={i.key}
              className={`flex items-center gap-1 rounded-md bg-background px-1 py-1 text-sm ${dragKey === i.key ? "opacity-40" : ""} ${overKey === i.key && dragKey !== i.key ? "shadow-[inset_0_2px_0_var(--primary)]" : ""}`}
              onDragOver={(e) => { if (!dragKey) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (overKey !== i.key) setOverKey(i.key); }}
              onDrop={(e) => { e.preventDefault(); if (dragKey) setItems((l) => moveKeyed(l, dragKey, i.key)); setDragKey(null); setOverKey(null); }}>
              <button type="button" draggable aria-label={`Move ${nameOf(i)}`} title="Drag (or ↑/↓) to rearrange"
                className="flex cursor-grab items-center rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing"
                onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", i.key); setDragKey(i.key); }}
                onDragEnd={() => { setDragKey(null); setOverKey(null); }}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                  e.preventDefault();
                  const to = items[n + (e.key === "ArrowUp" ? -1 : 1)];
                  if (to) { setItems((l) => moveKeyed(l, i.key, to.key)); setFocusRow(n + (e.key === "ArrowUp" ? -1 : 1)); }
                }}><GripVertical className="size-3.5" /></button>
              <span className="w-5 text-right font-mono text-xs text-muted-foreground">{n + 1}</span>
              <span className="min-w-0 flex-1 truncate" title={nameOf(i)}>{nameOf(i)}</span>
              {i.unlisted && <UnlistedMark />}
              <button type="button" aria-label={`Unpick ${nameOf(i)}`} className="p-0.5 text-muted-foreground hover:text-destructive" onClick={() => setItems((l) => l.filter((x) => x.key !== i.key))}><X className="size-3.5" /></button>
            </li>)}
          </ol> : <p className="text-xs text-muted-foreground">Click processes to add them in order.</p>}
        </aside>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
        <p className="mr-auto text-xs text-muted-foreground">Apply replaces this sheet’s In-Line and Packing with the picked lists. Kept processes keep their times.</p>
        <Button variant="ghost" onClick={() => { setPicks(initial.picks); setRoute({ ...(initial.setup.construction ? { construction: initial.setup.construction } : {}), ...(initial.setup.sole ? { sole: initial.setup.sole } : {}) }); setLock(initial.setup.fastening); }}><RotateCcw />Start over</Button>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button onClick={apply}><Check />Apply to sheet</Button>
      </div>
      </TooltipProvider>
    </DialogContent>
  </Dialog>;
}
