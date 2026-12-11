import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Ban, Check, FilePlus2, FileText, Footprints, GripVertical, LayoutTemplate, Link2, Lock, Pencil, Plus, RotateCcw, Sparkles, Trash2, TriangleAlert, Upload, X } from "lucide-react";
import { askConfirm } from "@/lib/confirm";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CatalogPicker, ProcessPickList } from "@/components/ProcessCatalog";
import { uid, type Section, type TagKind } from "@/lib/line";
import type { CatalogProcess } from "@/lib/process-catalog";
import { NAME_MAX } from "@/lib/workspaces";
import { defaultRoute } from "@/lib/default-routes";
import { KEPT_NOTE } from "@/lib/excel";
import {
  activeExtras, constructionLabel, CONSTRUCTIONS, draftExtra, EXTRA_NAME_MAX, extraProblem, extrasIn, extraSteps, FASTENING_KEYS, FASTENING_LABEL_MAX, FASTENING_SUFFIX_MAX, FASTENING_TAG_MAX,
  fasteningOptions, groupsAround, isDuplicateTemplate, LOCK_TAG_MAX, moveKeyed, moveStepTo, newGroup, newTemplate, optionalExtras, removeStep, resetFastening, resolveStep, rowEntries, saveExtra, setFastening,
  setSoleStep, sheetRows, SOLE_COMPONENTS, soleLabel, soleStep, stepFrom, TEMPLATE_NAME_MAX, withFastening,
  type Construction, type ExtraGroup, type ExtraProcess, type FasteningChoice, type FasteningKey, type FasteningOption, type Placement, type SheetEntry, type SheetSetup, type SoleComponent, type StandardRoute, type Standards,
  type StyleTemplate, type TemplateRow, type TemplateStep,
} from "@/lib/style-templates";

const SECTIONS: [Section, string][] = [["inline", "In-Line"], ["packing", "Packing"]];
const sectionLabel = (s: Section) => (s === "inline" ? "In-Line" : "Packing");
const selectCls = "h-8 rounded-md border border-input bg-background px-2 text-sm";
const card = (active: boolean) => `flex items-start gap-3 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${active ? "border-primary bg-primary/10 ring-1 ring-primary" : "border-border hover:border-primary/50 hover:bg-accent"}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "es"}`;
const stepCount = (r: StandardRoute) => r.inline.length + r.packing.length;
const TAG_KIND: Record<TagKind, { title: string; Icon: typeof Link2; cls: string }> = {
  sole: { title: "Sole component", Icon: Footprints, cls: "bg-secondary text-secondary-foreground" },
  fastening: { title: "Fastening component", Icon: Link2, cls: "bg-primary/15 text-primary" },
  locking: { title: "Locking", Icon: Lock, cls: "bg-primary text-primary-foreground" },
};
/** A UI-only badge (Texon/Midsole, Lace/Clamp/Collar, locking); with `onRemove` it shows a × to take it off. */
export function TagBadge({ tag, kind = "fastening", onRemove, className = "" }: { tag: string; kind?: TagKind; onRemove?: (() => void) | undefined; className?: string }) {
  const { title, Icon, cls } = TAG_KIND[kind];
  return <span title={`${title}: ${tag}`} className={`inline-flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 text-[10px] font-semibold leading-4 ${cls} ${className}`}>
    <Icon className="size-2.5" />{tag}
    {onRemove && <button type="button" aria-label={`Remove ${tag} tag`} title={`Remove the ${tag} tag`} className="-mr-0.5 ml-0.5 rounded-full px-0.5 leading-none hover:bg-foreground/15"
      onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }} onClick={(e) => { e.stopPropagation(); onRemove(); }}>×</button>}
  </span>;
}

function ConstructionTabs({ value, onChange }: { value: Construction; onChange: (c: Construction) => void }) {
  return <Tabs value={value} onValueChange={(v) => onChange(v as Construction)}>
    <TabsList>{CONSTRUCTIONS.map(([c, l]) => <TabsTrigger key={c} value={c}>{l}</TabsTrigger>)}</TabsList>
  </Tabs>;
}

/**
 * Numbered rows rearranged by dragging the grip (or focusing it and pressing ↑/↓).
 * Drops only land within the same list, so steps never jump between sections.
 */
function SortableSteps({ steps, catalog, onMove, onRemove, label }: {
  steps: TemplateStep[]; catalog: CatalogProcess[]; onMove: (from: string, to: string) => void; onRemove: (s: TemplateStep, name: string) => void; label: string;
}) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [overEnd, setOverEnd] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!focusKey) return;
    list.current?.querySelector<HTMLButtonElement>(`[data-grip="${CSS.escape(focusKey)}"]`)?.focus();
    setFocusKey(null);
  }, [focusKey, steps]);
  const end = () => { setDragKey(null); setOverKey(null); setOverEnd(false); };
  return (
    <ol ref={list} aria-label={label} className="space-y-1">
      {steps.map((s, n) => {
        const e = resolveStep(s, catalog);
        return <li key={s.key}
          className={`flex items-center gap-1.5 rounded-md bg-muted/50 px-1 py-1 text-sm transition-colors ${dragKey === s.key ? "opacity-40" : ""} ${overKey === s.key && dragKey !== s.key ? "bg-primary/10 shadow-[inset_0_2px_0_var(--primary)]" : ""}`}
          onDragOver={(ev) => { if (!dragKey) return; ev.preventDefault(); ev.dataTransfer.dropEffect = "move"; setOverEnd(false); if (overKey !== s.key) setOverKey(s.key); }}
          onDrop={(ev) => { ev.preventDefault(); if (dragKey) onMove(dragKey, s.key); end(); }}>
          <Button type="button" variant="ghost" size="icon" draggable data-grip={s.key} aria-label={`Move ${e.name}`} title="Drag to rearrange"
            className="size-5 shrink-0 cursor-grab rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground active:cursor-grabbing"
            onDragStart={(ev) => { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", s.key); setDragKey(s.key); }}
            onDragEnd={end}
            onKeyDown={(ev) => {
              if (ev.key !== "ArrowUp" && ev.key !== "ArrowDown") return;
              ev.preventDefault();
              const target = steps[n + (ev.key === "ArrowUp" ? -1 : 1)];
              if (target) { onMove(s.key, target.key); setFocusKey(s.key); }
            }}>
            <GripVertical className="size-3.5" />
          </Button>
          <span className="w-5 text-right font-mono text-xs text-muted-foreground">{n + 1}</span>
          <span className="min-w-0 flex-1 truncate">{e.name}{e.machine && <span className="ml-1 text-xs text-muted-foreground">· {e.machine}</span>}</span>
          <button type="button" aria-label={`Remove ${e.name}`} className="p-0.5 text-muted-foreground hover:text-destructive" onClick={() => onRemove(s, e.name)}><X className="size-3.5" /></button>
        </li>;
      })}
      {steps.length > 0 && <li aria-label="Move process to end" title="Drop at the end"
        className={`flex h-16 items-center justify-center rounded-md border border-dashed transition-colors ${overEnd ? "border-primary bg-primary/10" : dragKey ? "border-primary/40 bg-muted/30" : "border-transparent"}`}
        onDragOver={(ev) => { if (!dragKey) return; ev.preventDefault(); ev.dataTransfer.dropEffect = "move"; setOverKey(null); setOverEnd(true); }}
        onDragLeave={() => setOverEnd(false)}
        onDrop={(ev) => { ev.preventDefault(); const last = steps.at(-1); if (dragKey && last) onMove(dragKey, last.key); end(); }}>
        {dragKey && <ArrowRight aria-hidden="true" className="size-4 rotate-90 text-primary" />}
      </li>}
    </ol>
  );
}

/** Admin: the ordered standard processes of Strobel and Bonding. */
export function StandardProcessesAdmin({ standards, catalog, onChange }: { standards: Standards; catalog: CatalogProcess[]; onChange: (s: Standards) => void }) {
  const [c, setC] = useState<Construction>("strobel");
  const [picking, setPicking] = useState<Section | null>(null);
  const route = standards[c];
  const set = (r: StandardRoute) => onChange({ ...standards, [c]: r });
  const preset = defaultRoute(c, catalog, route);
  const resetToDefault = async () => {
    if (stepCount(route) && !(await askConfirm({ title: `Reset ${constructionLabel(c)} to the defaults?`, description: "The standard processes are replaced with the in-app defaults. Extra processes stay where their process still exists.", confirmLabel: "Reset" }))) return;
    set(preset.route);
    toast.success(`${constructionLabel(c)} reset to the default processes`, preset.missing.length ? { description: `Skipped ${preset.missing.length} not in this process list: ${preset.missing.join(", ")}` } : undefined);
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ConstructionTabs value={c} onChange={setC} />
        <Button size="sm" variant="outline" disabled={!stepCount(preset.route)} onClick={resetToDefault}><RotateCcw /> Reset to defaults</Button>
      </div>
      <p className="text-xs text-muted-foreground">Drag to reorder.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {SECTIONS.map(([section, label]) => (
          <div key={section} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="bento-label">{constructionLabel(c)} · {label}</p>
              <Button size="sm" variant="outline" onClick={() => setPicking(section)}><Plus /> Add processes</Button>
            </div>
            <SortableSteps key={`${c}-${section}`} label={`${constructionLabel(c)} ${label} standard processes`} steps={route[section]} catalog={catalog}
              onMove={(from, to) => set(moveStepTo(route, section, from, to))}
              onRemove={(s, name) => {
                const placed = groupsAround(route, s.key).length;
                if (!placed) { set(removeStep(route, section, s.key)); return; }
                void askConfirm({ title: `Remove "${name}"?`, description: `${placed} extra process group(s) are placed around it and will be removed too.`, confirmLabel: "Remove", destructive: true }).then((ok) => { if (ok) set(removeStep(route, section, s.key)); });
              }} />
            {!route[section].length && <p className="text-xs text-muted-foreground">No standard processes yet.</p>}
            {c === "bonding" && section === "inline" && <p className="text-xs text-muted-foreground">Starts with the sole component process.</p>}
          </div>
        ))}
      </div>
      {picking && <CatalogPicker key={`${c}-${picking}`} section={picking} catalog={catalog} title={`Add ${sectionLabel(picking)} standard processes to ${constructionLabel(c)}`} onClose={() => setPicking(null)}
        onAdd={(entries) => { set({ ...route, [picking]: [...route[picking], ...entries.map((e) => stepFrom(e, uid()))] }); setPicking(null); }} />}
    </div>
  );
}

/** "Place them: before/after — standard process", listing only the extra's own section. */
function AnchorSelect({ route, section, catalog, value, onChange, label }: { route: StandardRoute; section: Section; catalog: CatalogProcess[]; value: string; onChange: (key: string) => void; label: string }) {
  const known = route[section].some((s) => s.key === value);
  return <select aria-label={label} className={`${selectCls} min-w-0 flex-1`} value={value} onChange={(ev) => onChange(ev.target.value)}>
    {!known && <option value={value}>— pick a process (now at the end) —</option>}
    {route[section].map((s, n) => <option key={s.key} value={s.key}>{n + 1}. {resolveStep(s, catalog).name}</option>)}
  </select>;
}

/** Where a group goes, in words: "After Upper Cementing". */
const groupWhere = (route: StandardRoute, catalog: CatalogProcess[], g: ExtraGroup) => {
  const s = route[g.section].find((y) => y.key === g.anchorKey);
  return `${g.placement === "before" ? "Before" : "After"} ${s ? resolveStep(s, catalog).name : `end of ${sectionLabel(g.section)}`}`;
};

/**
 * Add or edit one extra process in a window: name, its groups (each with its own spot and processes)
 * on the left, and a searchable process list on the right that adds to the selected group.
 * Nothing is saved until Save.
 */
function ExtraEditor({ route, catalog, section, initial, construction, onSave, onClose }: {
  route: StandardRoute; catalog: CatalogProcess[]; section: Section; initial: ExtraProcess; construction: Construction; onSave: (x: ExtraProcess) => void; onClose: () => void;
}) {
  const isNew = !route.extras.some((x) => x.key === initial.key);
  const [draft, setDraft] = useState(initial);
  const [activeKey, setActiveKey] = useState(initial.groups[0]?.key ?? "");
  const groupsBox = useRef<HTMLDivElement>(null);
  const active = draft.groups.find((g) => g.key === activeKey) ?? draft.groups[0];
  const activeNo = active ? draft.groups.indexOf(active) + 1 : 0;
  const problem = extraProblem(route, draft);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const close = () => { if (!dirty) { onClose(); return; } void askConfirm({ title: "Discard your changes?", description: "Your edits to this extra process will be lost.", confirmLabel: "Discard", destructive: true }).then((ok) => { if (ok) onClose(); }); };
  const editGroup = (key: string, f: (g: ExtraGroup) => ExtraGroup | null) =>
    setDraft((x) => ({ ...x, groups: x.groups.flatMap((g) => { if (g.key !== key) return [g]; const n = f(g); return n ? [n] : []; }) }));
  const addGroup = () => {
    const anchor = route[section].at(-1);
    if (!anchor) return;
    const g = newGroup(uid(), section, "after", anchor.key);
    setDraft((x) => ({ ...x, groups: [...x.groups, g] }));
    setActiveKey(g.key);
    requestAnimationFrame(() => groupsBox.current?.scrollTo({ top: groupsBox.current.scrollHeight, behavior: "smooth" }));
  };
  const sl = sectionLabel(section);
  return (
    <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
      <DialogContent className="flex h-[90dvh] flex-col gap-3 sm:max-w-6xl" onInteractOutside={(e) => { if (dirty) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{isNew ? `New ${sl} extra process` : `Edit "${initial.name}"`}</DialogTitle>
          <DialogDescription>{constructionLabel(construction)} · {sl}. Each group places its processes before or after its own {sl} standard process.</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="flex min-h-0 flex-col gap-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <span className="shrink-0">Name</span>
              <Input aria-label="Extra process name" autoFocus={isNew} placeholder="Process name" maxLength={EXTRA_NAME_MAX} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className="h-9" />
            </label>
            <div ref={groupsBox} className="min-h-0 flex-1 space-y-2 overflow-auto pr-1">
              {draft.groups.map((g, i) => {
                const label = `Group ${i + 1}`;
                const on = g.key === active?.key;
                return <div key={g.key} role="group" aria-label={label} onClick={() => setActiveKey(g.key)}
                  className={`space-y-2 rounded-lg border p-2.5 transition-colors ${on ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-muted/30 hover:border-primary/40"}`}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold">{label}</span>
                    <span className="text-xs text-muted-foreground">· Place them</span>
                    <select aria-label={`${label}: before or after`} className={selectCls} value={g.placement} onChange={(ev) => editGroup(g.key, (y) => ({ ...y, placement: ev.target.value as Placement }))}>
                      <option value="before">Before</option><option value="after">After</option>
                    </select>
                    <AnchorSelect route={route} section={section} catalog={catalog} value={g.anchorKey} label={`${label}: standard process`} onChange={(key) => editGroup(g.key, (y) => ({ ...y, anchorKey: key }))} />
                    <button type="button" aria-label={`Remove ${label}`} title="Remove this group" className="p-1 text-muted-foreground hover:text-destructive"
                      onClick={(ev) => { ev.stopPropagation(); if (!g.steps.length) { editGroup(g.key, () => null); return; } void askConfirm({ title: `Remove ${label}?`, description: `Its ${g.steps.length} process(es) will be removed too.`, confirmLabel: "Remove", destructive: true }).then((ok) => { if (ok) editGroup(g.key, () => null); }); }}><X className="size-3.5" /></button>
                  </div>
                  <SortableSteps label={`Processes in ${label}`} steps={g.steps} catalog={catalog}
                    onMove={(from, to) => editGroup(g.key, (y) => ({ ...y, steps: moveKeyed(y.steps, from, to) }))}
                    onRemove={(st) => editGroup(g.key, (y) => ({ ...y, steps: y.steps.filter((z) => z.key !== st.key) }))} />
                  {on
                    ? <p className="flex items-center gap-1 text-xs font-medium text-primary"><ArrowRight className="size-3" /> {g.steps.length ? "Click processes on the right to add more" : "Click processes on the right to add them here"}</p>
                    : <Button type="button" size="sm" variant="ghost" className="h-7" onClick={() => setActiveKey(g.key)}><Plus /> Add process</Button>}
                </div>;
              })}
              {!draft.groups.length && <p className="text-sm text-muted-foreground">No groups yet.</p>}
              <Button type="button" size="sm" variant="outline" className="w-full border-dashed" onClick={addGroup}><Plus /> Add group process</Button>
            </div>
          </div>
          <div className="flex min-h-0 flex-col gap-2 rounded-lg border border-border bg-muted/20 p-3">
            <p className="bento-label">{active ? `Add ${sl} processes to Group ${activeNo}` : "Add a group first"}</p>
            {active ? <ProcessPickList catalog={catalog} section={section}
              onPick={(p) => editGroup(active.key, (g) => ({ ...g, steps: [...g.steps, stepFrom(p, uid())] }))}
              mark={(p) => { const n = active.steps.filter((st) => st.id === p.id).length; return n ? (n > 1 ? `×${n}` : <Check className="size-3" />) : null; }} />
              : <p className="text-sm text-muted-foreground">Use Add group process to choose where the processes go.</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
          {problem && <p className="mr-auto text-xs text-muted-foreground">{problem}</p>}
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button disabled={!!problem} onClick={() => onSave(draft)}><Check /> {isNew ? "Create extra process" : "Save changes"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Compact overview of one extra: its name and one line per group. Editing happens in the window. */
function ExtraSummary({ x, route, catalog, onEdit, onDelete }: { x: ExtraProcess; route: StandardRoute; catalog: CatalogProcess[]; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-2.5 text-sm">
      <div className="flex items-center gap-2">
        <Sparkles className="size-3.5 shrink-0 text-primary" />
        <button type="button" className="min-w-0 flex-1 truncate text-left font-semibold hover:underline" onClick={onEdit}>{x.name}</button>
        <span className="shrink-0 text-xs text-muted-foreground">{plural(extraSteps(x).length, "process")}</span>
        <Button size="sm" variant="ghost" className="h-7" aria-label={`Edit extra process ${x.name}`} onClick={onEdit}><Pencil /> Edit</Button>
        <button type="button" aria-label={`Delete extra process ${x.name}`} className="p-1 text-muted-foreground hover:text-destructive" onClick={onDelete}><Trash2 className="size-3.5" /></button>
      </div>
      <ul className="mt-1 space-y-0.5 pl-5">
        {x.groups.map((g) => {
          const names = g.steps.map((st) => resolveStep(st, catalog).name).join(", ");
          return <li key={g.key} className="truncate text-xs text-muted-foreground" title={`${groupWhere(route, catalog, g)}: ${names}`}>
            <span className="font-medium text-foreground">{groupWhere(route, catalog, g)}</span> — {names || "no processes"}
          </li>;
        })}
      </ul>
    </div>
  );
}

/** Bonding's Sole Component: one starting process each for Texon and Midsole, chosen side by side. */
function SoleComponentAdmin({ route, catalog, onChange }: { route: StandardRoute; catalog: CatalogProcess[]; onChange: (r: StandardRoute) => void }) {
  const [picking, setPicking] = useState<SoleComponent | null>(null);
  return (
    <section aria-label="Bonding sole component" className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
      <div className="space-y-0.5">
        <p className="bento-label">Bonding · Sole Component</p>
        <p className="text-xs text-muted-foreground">First In-Line process of a Bonding sheet.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {SOLE_COMPONENTS.map(([sole, label]) => {
          const step = soleStep(route, sole);
          const e = step ? resolveStep(step, catalog) : null;
          return <div key={sole} aria-label={`${label} starting process`} role="group" className="flex flex-col gap-2 rounded-md border border-border bg-background/60 p-3">
            <p className="text-sm font-semibold">{label}</p>
            {e ? (
              <div className="min-w-0 flex-1 text-sm">
                <p className="break-words font-medium">{e.name}</p>
                <p className="text-xs text-muted-foreground">{[e.machine || "No machine", e.pax !== undefined ? `${e.pax} pax` : "", e.qty ? `qty ${e.qty}` : ""].filter(Boolean).join(" · ")}</p>
              </div>
            ) : <p className="flex-1 text-xs text-muted-foreground">Not set.</p>}
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setPicking(sole)}>{e ? <><RotateCcw /> Change process</> : <><Plus /> Choose process</>}</Button>
              {e && <Button size="sm" variant="ghost" className="text-muted-foreground hover:text-destructive" aria-label={`Clear ${label} process`} onClick={() => onChange(setSoleStep(route, sole))}><X /> Clear</Button>}
            </div>
          </div>;
        })}
      </div>
      {picking && <CatalogPicker single key={picking} section="inline" catalog={catalog} title={`${soleLabel(picking)}: choose the starting process`} onClose={() => setPicking(null)}
        onAdd={([entry]) => {
          if (entry) { onChange(setSoleStep(route, picking, stepFrom(entry, soleStep(route, picking)?.key ?? uid()))); toast.success(`${soleLabel(picking)} starts with "${entry.name}"`); }
          setPicking(null);
        }} />}
    </section>
  );
}

/** One editable Fastening Component option; edits save when a field is left. */
function FasteningCard({ k, option, example, onChange }: { k: FasteningKey; option: FasteningOption; example: string; onChange: (f: Partial<FasteningOption>) => void }) {
  const [draft, setDraft] = useState(option);
  useEffect(() => { setDraft(option); }, [option.label, option.tag, option.suffix, option.lockTag, option.lockSuffix]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (field: keyof FasteningOption) => { if (draft[field] !== option[field]) onChange({ [field]: draft[field] }); };
  const field = (f: keyof FasteningOption, label: string, max: number, placeholder: string) => (
    <label className="block space-y-0.5 text-xs font-medium text-muted-foreground">{label}
      <Input aria-label={`${option.label} ${label.toLowerCase()}`} data-fastening={k} className="h-8 text-sm text-foreground" maxLength={max} placeholder={placeholder} value={draft[f]}
        onChange={(e) => setDraft({ ...draft, [f]: e.target.value })} onBlur={() => commit(f)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
    </label>
  );
  return (
    <div role="group" aria-label={`${option.label} option`} className="flex flex-col gap-2 rounded-md border border-border bg-background/60 p-3">
      <div className="flex items-center gap-2"><p className="min-w-0 flex-1 truncate text-sm font-semibold">{option.label}</p><TagBadge tag={option.tag} /></div>
      {field("label", "Name", FASTENING_LABEL_MAX, "Name")}
      {field("tag", "Tag", FASTENING_TAG_MAX, "Tag")}
      {field("suffix", "Added to the first process", FASTENING_SUFFIX_MAX, "Optional")}
      <p className="break-words text-xs text-muted-foreground">First process: <span className="text-foreground">{withFastening(example, option)}</span></p>
      <div className="mt-1 space-y-2 border-t border-border pt-2">
        <div className="flex items-center gap-2"><p className="min-w-0 flex-1 text-xs font-semibold">Ctrl+click locking</p><TagBadge tag={option.lockTag} kind="locking" /></div>
        {field("lockTag", "Locking tag", LOCK_TAG_MAX, "Tag")}
        {field("lockSuffix", "Added to the clicked process", FASTENING_SUFFIX_MAX, "Optional")}
        <p className="break-words text-xs text-muted-foreground">{option.lockSuffix.trim() ? <>Adds <span className="text-foreground">“{option.lockSuffix.trim()}”</span></> : "Tag only"}</p>
      </div>
    </div>
  );
}

/** Admin: the Fastening Component tags (Lace / Clamp / Collar Lock) for one construction; predefined and editable. */
function FasteningComponentAdmin({ route, construction, catalog, onChange }: { route: StandardRoute; construction: Construction; catalog: CatalogProcess[]; onChange: (r: StandardRoute) => void }) {
  const options = fasteningOptions(route);
  const first = route.inline[0];
  const example = first ? resolveStep(first, catalog).name : "First process";
  const label = constructionLabel(construction);
  return (
    <section aria-label={`${label} fastening component`} className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="bento-label">{label} · Fastening Component</p>
          <p className="text-xs text-muted-foreground">Tags the first In-Line process. Ctrl+click a process to add the locking tag.</p>
        </div>
        <Button size="sm" variant="outline" disabled={!route.fastening} onClick={() => { onChange(resetFastening(route)); toast.success(`${label} fastening options reset`); }}><RotateCcw /> Reset to defaults</Button>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {FASTENING_KEYS.map((k) => <FasteningCard key={k} k={k} option={options[k]} example={example} onChange={(f) => onChange(setFastening(route, k, f))} />)}
      </div>
    </section>
  );
}

/**
 * Admin: named extra processes for each construction, kept apart as In-Line and Packing. Each holds one
 * or more groups placed around standard processes of its section. Adding and editing happen in a window.
 * Bonding also has its Sole Component above them.
 */
export function ExtraProcessesAdmin({ standards, catalog, onChange }: { standards: Standards; catalog: CatalogProcess[]; onChange: (s: Standards) => void }) {
  const [c, setC] = useState<Construction>("strobel");
  const [editing, setEditing] = useState<{ section: Section; extra: ExtraProcess } | null>(null);
  const route = standards[c];
  const set = (r: StandardRoute) => onChange({ ...standards, [c]: r });
  return (
    <div className="space-y-3">
      <ConstructionTabs value={c} onChange={setC} />
      {!stepCount(route) && <p className="text-sm text-muted-foreground">Add {constructionLabel(c)} standard processes first.</p>}
      {c === "bonding" && <SoleComponentAdmin route={route} catalog={catalog} onChange={set} />}
      <FasteningComponentAdmin key={c} route={route} construction={c} catalog={catalog} onChange={set} />
      <div className="grid gap-3 md:grid-cols-2">
        {SECTIONS.map(([section, label]) => {
          const list = extrasIn(route, section);
          return <section key={section} aria-label={`${constructionLabel(c)} ${label} extra processes`} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="bento-label">{constructionLabel(c)} · {label} extras</p>
              <Button size="sm" variant="outline" disabled={!route[section].length} onClick={() => setEditing({ section, extra: draftExtra(route, section, uid(), uid()) })}><Plus /> New {label} extra</Button>
            </div>
            {list.map((x) => <ExtraSummary key={x.key} x={x} route={route} catalog={catalog} onEdit={() => setEditing({ section, extra: x })}
              onDelete={() => { void askConfirm({ title: `Delete the "${x.name}" extra process?`, description: "Sheets and templates will no longer add it.", confirmLabel: "Delete", destructive: true }).then((ok) => { if (ok) set({ ...route, extras: route.extras.filter((y) => y.key !== x.key) }); }); }} />)}
            {!list.length && <p className="text-xs text-muted-foreground">{route[section].length ? `No ${label} extra processes.` : `Add ${label} standard processes first.`}</p>}
          </section>;
        })}
      </div>
      {editing && <ExtraEditor key={editing.extra.key} route={route} catalog={catalog} section={editing.section} initial={editing.extra} construction={c} onClose={() => setEditing(null)}
        onSave={(x) => { const isNew = !route.extras.some((y) => y.key === x.key); set(saveExtra(route, x)); setEditing(null); toast.success(isNew ? `Added "${x.name.trim()}"` : `Saved "${x.name.trim()}"`); }} />}
    </div>
  );
}

/** Admin: style templates = a name, Strobel or Bonding, and the extras it switches on. */
export function StyleTemplatesAdmin({ templates, standards, catalog, onChange }: {
  templates: StyleTemplate[]; standards: Standards; catalog: CatalogProcess[]; onChange: (next: StyleTemplate[]) => void;
}) {
  const [selected, setSelected] = useState<string>(templates[0]?.id ?? "new");
  const current = templates.find((t) => t.id === selected);
  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <div className="space-y-2">
        <Button size="sm" variant={current ? "outline" : "default"} className="w-full" onClick={() => setSelected("new")}><Plus /> New template</Button>
        <ul className="space-y-1">
          {templates.map((t) => (
            <li key={t.id}>
              <button className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${current?.id === t.id ? "bg-accent text-accent-foreground" : "hover:bg-muted"}`} onClick={() => setSelected(t.id)}>
                <LayoutTemplate className="size-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate">{t.name}</span>
                <span className="shrink-0 text-[10px] uppercase tracking-wider text-muted-foreground">{constructionLabel(t.construction)}</span>
              </button>
            </li>
          ))}
        </ul>
        {!templates.length && <p className="px-2 text-xs text-muted-foreground">No templates yet.</p>}
      </div>
      <TemplateForm key={current?.id ?? "new"} template={current} templates={templates} standards={standards} catalog={catalog}
        onSave={(t) => {
          const exists = templates.some((x) => x.id === t.id);
          onChange(exists ? templates.map((x) => (x.id === t.id ? t : x)) : [...templates, t]);
          setSelected(t.id);
          toast.success(exists ? `Saved "${t.name}"` : `Created "${t.name}"`);
        }}
        onDelete={(t) => { void askConfirm({ title: `Delete the "${t.name}" template?`, confirmLabel: "Delete", destructive: true }).then((ok) => { if (ok) { onChange(templates.filter((x) => x.id !== t.id)); setSelected("new"); } }); }} />
    </div>
  );
}

function TemplateForm({ template, templates, standards, catalog, onSave, onDelete }: {
  template: StyleTemplate | undefined; templates: StyleTemplate[]; standards: Standards; catalog: CatalogProcess[];
  onSave: (t: StyleTemplate) => void; onDelete: (t: StyleTemplate) => void;
}) {
  const [name, setName] = useState(template?.name ?? "");
  const [construction, setConstruction] = useState<Construction | "">(template?.construction ?? "");
  const [sole, setSole] = useState<SoleComponent | "">(template?.sole ?? "");
  const [fastening, setFasteningChoice] = useState<FasteningChoice | "">(template?.fastening ?? "");
  const [extraKeys, setExtraKeys] = useState<string[]>(template ? activeExtras(template, standards).map((x) => x.key) : []);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !construction) return;
    if (isDuplicateTemplate(templates, name, template?.id)) { toast.error("A template with that name already exists."); return; }
    onSave(newTemplate(template?.id ?? uid(), name, construction, extraKeys, sole || undefined, fastening || undefined));
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <label className="block space-y-1 text-xs font-semibold">Template name
        <Input aria-label="Template name" placeholder="Template name" maxLength={TEMPLATE_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <RouteBuilder standards={standards} catalog={catalog} choice={construction} extraKeys={extraKeys} sole={sole} fastening={fastening}
        onChoice={(c) => { setConstruction(c); setExtraKeys([]); setSole(""); }} onExtras={setExtraKeys} onSole={setSole} onFastening={setFasteningChoice} />
      <div className="flex flex-wrap justify-end gap-2">
        {template && <Button type="button" variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={() => onDelete(template)}><Trash2 /> Delete</Button>}
        <Button type="submit" disabled={!name.trim() || !construction}>{template ? "Save changes" : <><Plus /> Create template</>}</Button>
      </div>
    </form>
  );
}

type Choice = Construction | "blank" | "";

/** Toggle chips for the optional extras of a route. */
function ExtraChips({ route, catalog, extraKeys, onExtras, construction }: {
  route: StandardRoute; catalog: CatalogProcess[]; extraKeys: string[]; onExtras: (keys: string[]) => void; construction: Construction;
}) {
  const list = optionalExtras(route);
  const where = (g: ExtraGroup) => { const s = route[g.section].find((y) => y.key === g.anchorKey); return `${g.placement} ${s ? resolveStep(s, catalog).name : `end of ${sectionLabel(g.section)}`}`; };
  if (!list.length) return <p className="text-sm text-muted-foreground">No extra processes for {constructionLabel(construction)}.</p>;
  return <div className="flex flex-wrap gap-1.5">
    {list.map((x) => {
      const on = extraKeys.includes(x.key);
      const count = extraSteps(x).length;
      const detail = x.groups.map((g) => `${where(g)}:\n${g.steps.map((st) => `  • ${resolveStep(st, catalog).name}`).join("\n") || "  (no processes)"}`).join("\n");
      return <button key={x.key} type="button" aria-pressed={on} title={detail} onClick={() => onExtras(on ? extraKeys.filter((k) => k !== x.key) : [...extraKeys, x.key])}
        className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-left text-sm ${on ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50"}`}>
        {on ? <Check className="size-3 shrink-0" /> : <Sparkles className="size-3 shrink-0" />}<span className="font-medium">{x.name}</span>
        <span className={`text-xs ${on ? "opacity-80" : "text-muted-foreground"}`}>{plural(count, "process")} · {x.groups.map(where).join(" · ") || "no groups"}</span>
      </button>;
    })}
  </div>;
}

/** Texon or Midsole: exactly one, shown as radio cards with the process each starts with. */
function SoleChoice({ route, catalog, value, onChange, optional }: {
  route: StandardRoute; catalog: CatalogProcess[]; value: SoleComponent | ""; onChange: (s: SoleComponent | "") => void; optional?: boolean;
}) {
  return <div role="radiogroup" aria-label="Sole component" className="grid gap-2 sm:grid-cols-2">
    {SOLE_COMPONENTS.map(([sole, label]) => {
      const step = soleStep(route, sole);
      const on = value === sole;
      return <button key={sole} type="button" role="radio" aria-checked={on} className={`${card(on)} p-4`} onClick={() => onChange(on && optional ? "" : sole)}>
        <span className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border ${on ? "border-primary" : "border-muted-foreground"}`}>{on && <span className="size-2 rounded-full bg-primary" />}</span>
        <span className="min-w-0"><span className="block font-semibold">{label}</span>
          <span className="block text-xs text-muted-foreground">{step ? `Starts with: ${resolveStep(step, catalog).name}` : "No starting process set yet — an admin can choose one in Extra processes › Sole Component"}</span></span>
      </button>;
    })}
  </div>;
}

/** Lace / Clamp / Collar Lock or None, as radio cards showing what the first process becomes. */
function FasteningChoiceCards({ route, firstName, value, onChange, optional }: {
  route: StandardRoute; firstName: string | undefined; value: FasteningChoice | ""; onChange: (f: FasteningChoice | "") => void; optional?: boolean;
}) {
  const options = fasteningOptions(route);
  const choices: [FasteningChoice, FasteningOption | null][] = [...FASTENING_KEYS.map((k): [FasteningChoice, FasteningOption] => [k, options[k]]), ["none", null]];
  return <div role="radiogroup" aria-label="Fastening component" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
    {choices.map(([k, o]) => {
      const on = value === k;
      return <button key={k} type="button" role="radio" aria-checked={on} className={`${card(on)} p-4`} onClick={() => onChange(on && optional ? "" : k)}>
        {o ? <Link2 className="mt-0.5 size-5 shrink-0 text-primary" /> : <Ban className="mt-0.5 size-5 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 space-y-1">
          <span className="flex flex-wrap items-center gap-1.5"><span className="font-semibold">{o ? o.label : "None"}</span>{o && <TagBadge tag={o.tag} />}</span>
          <span className="block break-words text-xs text-muted-foreground">
            {o ? (firstName ? <>First process: <span className="text-foreground">{withFastening(firstName, o)}</span></> : o.suffix ? `Adds “${o.suffix}” to the first process` : "Tag only") : "No tag — the first process stays as it is"}
          </span>
        </span>
      </button>;
    })}
  </div>;
}

/** Admin template form: pick Strobel or Bonding, (Bonding) a sole component, switch on extras, and preview the final order. */
function RouteBuilder({ standards, catalog, choice, extraKeys, sole, fastening, onChoice, onExtras, onSole, onFastening }: {
  standards: Standards; catalog: CatalogProcess[]; choice: Construction | ""; extraKeys: string[]; sole: SoleComponent | ""; fastening: FasteningChoice | "";
  onChoice: (c: Construction) => void; onExtras: (keys: string[]) => void; onSole: (s: SoleComponent | "") => void; onFastening: (f: FasteningChoice | "") => void;
}) {
  const route = choice ? standards[choice] : null;
  const firstName = choice ? sheetRows(standards, choice, extraKeys, sole || undefined, catalog).inline[0]?.entry.name : undefined;
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        {CONSTRUCTIONS.map(([c, l]) => (
          <button key={c} type="button" aria-pressed={choice === c} className={card(choice === c)} onClick={() => onChoice(c)}>
            <Footprints className="mt-0.5 size-4 shrink-0" />
            <span><span className="block text-sm font-semibold">{l}</span><span className="text-xs text-muted-foreground">{stepCount(standards[c])} standard · {optionalExtras(standards[c]).length} extras</span></span>
          </button>
        ))}
      </div>
      {route && choice && <>
        {choice === "bonding" && <div className="space-y-1.5">
          <p className="bento-label">Sole component <span className="normal-case tracking-normal text-muted-foreground">(optional — preselects step 3)</span></p>
          <SoleChoice optional route={route} catalog={catalog} value={sole} onChange={onSole} />
        </div>}
        <div className="space-y-1.5">
          <p className="bento-label">Fastening component <span className="normal-case tracking-normal text-muted-foreground">(optional — preselects step 4)</span></p>
          <FasteningChoiceCards optional route={route} firstName={firstName} value={fastening} onChange={onFastening} />
        </div>
        <div className="space-y-1.5">
          <p className="bento-label">Extra processes</p>
          <ExtraChips route={route} catalog={catalog} extraKeys={extraKeys} onExtras={onExtras} construction={choice} />
        </div>
        <div className="rounded-lg border border-border p-3"><RoutePreview rows={sheetRows(standards, choice, extraKeys, sole || undefined, catalog, fastening || undefined)} /></div>
      </>}
    </div>
  );
}

function RoutePreview({ rows }: { rows: Record<Section, TemplateRow[]> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {SECTIONS.map(([section, label]) => (
        <div key={section}>
          <p className="mb-1 text-xs font-semibold text-muted-foreground">{label} · {rows[section].length}</p>
          <ol className="space-y-0.5 text-sm">
            {rows[section].map((r, n) => (
              <li key={r.key} title={r.sole ? `${r.entry.name} — sole component: ${soleLabel(r.sole)}` : r.extra ? `${r.entry.name} — extra process: ${r.extra}` : r.entry.name} className={`flex items-center gap-2 rounded px-1.5 py-0.5 ${r.extra || r.sole ? "bg-primary/10" : ""}`}>
                <span className="w-5 text-right font-mono text-xs text-muted-foreground">{n + 1}</span>
                <span className="min-w-0 flex-1 truncate">{r.entry.name}</span>
                {r.tags?.map((t) => <TagBadge key={`${t.kind}:${t.label}`} tag={t.label} kind={t.kind} />)}
                {r.extra && <span title={`Extra process: ${r.extra}`} className="shrink-0 rounded-full bg-primary/15 px-1.5 text-[10px] font-semibold text-primary">Extra</span>}
              </li>
            ))}
          </ol>
          {!rows[section].length && <p className="text-xs text-muted-foreground">Empty</p>}
        </div>
      ))}
    </div>
  );
}

export type NewSheetRows = Record<Section, SheetEntry[]> | null;

/** Inline name of the spreadsheet: edits commit on Enter or leaving the field. */
function SpreadsheetName({ name, onRename }: { name: string; onRename: (next: string) => void }) {
  const [draft, setDraft] = useState(name);
  const commit = () => { const v = draft.trim(); if (v && v !== name) onRename(v); else setDraft(name); };
  return (
    <input aria-label="Spreadsheet name" maxLength={NAME_MAX} value={draft} onChange={(e) => setDraft(e.target.value)}
      onFocus={(e) => e.currentTarget.select()} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setDraft(name); e.currentTarget.blur(); } }}
      className="w-full rounded-md border-b-2 border-transparent bg-transparent text-2xl font-bold tracking-tight outline-none hover:border-border focus:border-primary sm:text-3xl" />
  );
}

type Step = 1 | 2 | 3 | 4 | 5 | 6;
const STEPS: [Step, string][] = [[1, "Start from"], [2, "Construction"], [3, "Sole component"], [4, "Fastening component"], [5, "Extra processes"], [6, "Review"]];

/**
 * New sheet, step by step on the page itself (never a popup). Picking an option moves straight on:
 * 1 start from a style template, create new, or import Excel (import skips everything);
 * 2 Strobel, Bonding or a blank sheet (blank goes to review); 3 Bonding only: Texon or Midsole;
 * 4 fastening component (Lace / Clamp / Collar Lock or None); 5 optional extra processes; 6 review and create.
 * A template only pre-fills steps 2–5. Finished steps above stay clickable to change them.
 */
export function NewSheetPanel({ templates, standards, catalog, onCreate, onImport, onCancel, title, onRename, first }: {
  templates: StyleTemplate[]; standards: Standards; catalog: CatalogProcess[];
  onCreate: (rows: NewSheetRows, name: string, setup?: SheetSetup) => void; onImport?: (() => void) | undefined; onCancel?: (() => void) | undefined;
  title?: string | undefined; onRename?: ((name: string) => void) | undefined; first: boolean;
}) {
  const [step, setStep] = useState<Step>(1);
  const [source, setSource] = useState<"" | "template" | "new">("");
  const [templateId, setTemplateId] = useState("");
  const [choice, setChoice] = useState<Choice>("");
  const [sole, setSole] = useState<SoleComponent | "">("");
  const [fastening, setFasteningChoice] = useState<FasteningChoice | "">("");
  const [extraKeys, setExtraKeys] = useState<string[]>([]);
  const [name, setName] = useState("");
  const template = source === "template" ? templates.find((t) => t.id === templateId) : undefined;
  const construction = choice === "strobel" || choice === "bonding" ? choice : null;
  const route = construction ? standards[construction] : null;
  const skipped = (n: Step) => (choice === "blank" && n >= 3 && n <= 5) || (n === 3 && !!construction && construction !== "bonding");
  const templateExtras = (t: StyleTemplate) => activeExtras(t, standards).map((x) => x.key);

  const pickSource = (s: "template" | "new") => {
    setSource(s);
    if (s === "new") { setTemplateId(""); setChoice(""); setSole(""); setFasteningChoice(""); setExtraKeys([]); setName(""); setStep(2); }
  };
  const pickTemplate = (t: StyleTemplate) => {
    setTemplateId(t.id); setChoice(t.construction); setSole(t.sole ?? ""); setFasteningChoice(t.fastening ?? ""); setExtraKeys(templateExtras(t)); setName(t.name);
    setStep(2);
  };
  const pickConstruction = (c: Construction | "blank") => {
    if (c !== choice) {
      setChoice(c);
      // A template's extras and sole component only apply to its own construction.
      const own = !!template && c === template.construction;
      setExtraKeys(own ? templateExtras(template) : []);
      setSole(own ? template.sole ?? "" : "");
    }
    setStep(c === "blank" ? 6 : c === "bonding" ? 3 : 4);
  };
  const pickSole = (s: SoleComponent | "") => { if (!s) return; setSole(s); setStep(4); };
  const pickFastening = (f: FasteningChoice | "") => { if (!f) return; setFasteningChoice(f); setStep(5); };
  const plainRows = construction ? sheetRows(standards, construction, extraKeys, sole || undefined, catalog) : null;
  const rows = construction ? sheetRows(standards, construction, extraKeys, sole || undefined, catalog, fastening || undefined) : null;
  const create = () => {
    if (choice === "blank") onCreate(null, "");
    else if (rows && construction) onCreate(rowEntries(rows), name.trim(), { construction, ...(fastening && fastening !== "none" ? { fastening } : {}) });
  };
  const chosenExtras = route ? optionalExtras(route).filter((x) => extraKeys.includes(x.key)) : [];
  const fasteningText = (f: FasteningChoice | "" | undefined, r: StandardRoute) => (f && f !== "none" ? fasteningOptions(r)[f].label : "None");

  return (
    <section aria-label={first ? "Start the first sheet" : "Add a sheet"} className="bento mx-auto w-full max-w-4xl space-y-6 p-6 sm:p-8 animate-in fade-in-0 slide-in-from-bottom-2">
      <div className="space-y-1.5">
        <p className="bento-label">{first ? "New spreadsheet" : "Add a sheet"}</p>
        {first && onRename && title ? <SpreadsheetName name={title} onRename={onRename} /> : <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{first ? title || "New spreadsheet" : "New sheet"}</h1>}
      </div>
      <ol aria-label="Steps" className="flex items-start rounded-xl bg-muted/50 px-2 py-3 sm:px-4">
        {STEPS.map(([n, label], i) => {
          const state = skipped(n) ? "skipped" : n === step ? "current" : n < step ? "done" : "todo";
          const lit = state === "done" || (state === "skipped" && n < step);
          return <li key={n} className="relative min-w-0 flex-1">
            {i < STEPS.length - 1 && <span aria-hidden className={`absolute left-[calc(50%+1.25rem)] right-[calc(-50%+1.25rem)] top-4 h-0.5 rounded-full transition-colors ${lit ? "bg-primary" : "bg-border"}`} />}
            <button type="button" disabled={state !== "done"} aria-current={state === "current" ? "step" : undefined} onClick={() => setStep(n)}
              className={`group flex w-full flex-col items-center gap-1.5 px-0.5 text-center ${state === "skipped" ? "opacity-45" : ""}`}>
              <span className={`relative z-10 grid size-8 shrink-0 place-items-center rounded-full border-2 text-sm font-semibold transition-all ${
                state === "current" ? "border-primary bg-primary text-primary-foreground ring-4 ring-primary/20"
                : state === "done" ? "border-primary bg-background text-primary group-hover:bg-primary/10"
                : state === "skipped" ? "border-dashed border-border bg-background text-muted-foreground"
                : "border-border bg-background text-muted-foreground"}`}>
                {state === "done" ? <Check className="size-4" /> : state === "skipped" ? <Ban className="size-3.5" /> : n}
              </span>
              <span className="sr-only">Step {n}: </span>
              <span className={`text-[11px] font-medium leading-tight sm:text-xs ${state === "current" ? "text-foreground" : state === "done" ? "text-foreground/80 group-hover:text-primary" : "text-muted-foreground"} ${state === "current" ? "" : "max-sm:sr-only"}`}>
                {label}
              </span>
              {state === "skipped" && <span className="sr-only">skipped</span>}
            </button>
          </li>;
        })}
      </ol>

      {step === 1 && (
        <div className="space-y-4 animate-in fade-in-0">
          <p className="text-sm text-muted-foreground">{first ? "How should the first sheet start?" : "How should this sheet start?"}</p>
          <div className={`grid gap-3 ${onImport ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
            <button type="button" aria-pressed={source === "template"} disabled={!templates.length} className={`${card(source === "template")} p-4`} onClick={() => pickSource("template")}>
              <LayoutTemplate className="mt-0.5 size-5 shrink-0 text-primary" />
              <span><span className="block font-semibold">From style template</span><span className="text-sm text-muted-foreground">{templates.length ? `${templates.length} template${templates.length > 1 ? "s" : ""}` : "No templates yet"}</span></span>
            </button>
            <button type="button" aria-pressed={source === "new"} className={`${card(source === "new")} p-4`} onClick={() => pickSource("new")}>
              <FilePlus2 className="mt-0.5 size-5 shrink-0 text-primary" />
              <span><span className="block font-semibold">Create new</span><span className="text-sm text-muted-foreground">Strobel, Bonding or a blank sheet</span></span>
            </button>
            {onImport && <button type="button" className={`${card(false)} p-4`} onClick={onImport}>
              <Upload className="mt-0.5 size-5 shrink-0 text-primary" />
              <span><span className="block font-semibold">Import Excel</span><span className="text-sm text-muted-foreground">Open an .xlsx file</span></span>
            </button>}
          </div>
          {onImport && <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground"><TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-primary" /><span><span className="font-semibold text-foreground">Importing:</span> {KEPT_NOTE}</span></p>}
          {source === "template" && (
            <div className="space-y-2 animate-in fade-in-0">
              <p className="bento-label">Choose a style template</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {templates.map((t) => (
                  <button key={t.id} type="button" aria-pressed={templateId === t.id} className={card(templateId === t.id)} onClick={() => pickTemplate(t)}>
                    <LayoutTemplate className="mt-0.5 size-4 shrink-0" />
                    <span className="min-w-0"><span className="block break-words text-sm font-semibold">{t.name}</span>
                      <span className="text-xs text-muted-foreground">{constructionLabel(t.construction)}{t.sole ? ` · ${soleLabel(t.sole)}` : ""}{t.fastening && t.fastening !== "none" ? ` · ${fasteningOptions(standards[t.construction])[t.fastening].label}` : ""}{activeExtras(t, standards).length ? ` · ${activeExtras(t, standards).length} extras` : ""}</span></span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3 animate-in fade-in-0">
          <p className="text-sm text-muted-foreground">Choose the construction method{template ? ` — "${template.name}" uses ${constructionLabel(template.construction)}` : ""}.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {CONSTRUCTIONS.map(([c, l]) => (
              <button key={c} type="button" aria-pressed={choice === c} className={`${card(choice === c)} p-4`} onClick={() => pickConstruction(c)}>
                <Footprints className="mt-0.5 size-5 shrink-0 text-primary" />
                <span><span className="block font-semibold">{l}</span><span className="text-sm text-muted-foreground">{stepCount(standards[c])} standard processes{c === "bonding" ? " · Texon or Midsole next" : ""}</span></span>
              </button>
            ))}
            <button type="button" aria-pressed={choice === "blank"} className={`${card(choice === "blank")} p-4`} onClick={() => pickConstruction("blank")}>
              <FileText className="mt-0.5 size-5 shrink-0 text-primary" />
              <span><span className="block font-semibold">Blank sheet</span><span className="text-sm text-muted-foreground">Start empty</span></span>
            </button>
          </div>
        </div>
      )}

      {step === 3 && route && (
        <div className="space-y-3 animate-in fade-in-0">
          <p className="text-sm text-muted-foreground">Choose the sole component.</p>
          <SoleChoice route={route} catalog={catalog} value={sole} onChange={pickSole} />
        </div>
      )}

      {step === 4 && route && (
        <div className="space-y-3 animate-in fade-in-0">
          <p className="text-sm text-muted-foreground">Choose the fastening component.</p>
          <FasteningChoiceCards route={route} firstName={plainRows?.inline[0]?.entry.name} value={fastening} onChange={pickFastening} />
        </div>
      )}

      {step === 5 && route && construction && (
        <div className="space-y-3 animate-in fade-in-0">
          <p className="text-sm text-muted-foreground">Add extra processes, or continue.</p>
          <ExtraChips route={route} catalog={catalog} extraKeys={extraKeys} onExtras={setExtraKeys} construction={construction} />
        </div>
      )}

      {step === 6 && choice === "blank" && (
        <div className="space-y-4 animate-in fade-in-0">
          <dl className="grid gap-x-6 gap-y-2 rounded-lg bg-muted/50 p-3 text-sm sm:grid-cols-2">
            <ReviewItem label="Start from">{template ? `Style template · ${template.name}` : "Create new"}</ReviewItem>
            <ReviewItem label="Construction">Blank sheet — starts empty</ReviewItem>
          </dl>
        </div>
      )}

      {step === 6 && rows && route && construction && (
        <div className="space-y-4 animate-in fade-in-0">
          <label className="block space-y-1 text-sm font-medium">Style name <span className="font-normal text-muted-foreground">(optional)</span>
            <Input aria-label="Style name" placeholder="Style name" maxLength={TEMPLATE_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <dl className="grid gap-x-6 gap-y-2 rounded-lg bg-muted/50 p-3 text-sm sm:grid-cols-2">
            <ReviewItem label="Start from">{template ? `Style template · ${template.name}` : "Create new"}</ReviewItem>
            <ReviewItem label="Construction">{constructionLabel(construction)}</ReviewItem>
            {construction === "bonding" && sole && <ReviewItem label="Sole component">{soleLabel(sole)} · {soleStep(route, sole) ? `starts with ${resolveStep(soleStep(route, sole)!, catalog).name}` : "no starting process set"}</ReviewItem>}
            <ReviewItem label="Fastening component">{fasteningText(fastening, route)}{rows.inline[0]?.tags?.some((t) => t.kind === "fastening") ? ` · ${rows.inline[0].entry.name}` : ""}</ReviewItem>
            <ReviewItem label="Extra processes">{chosenExtras.length ? chosenExtras.map((x) => x.name).join(", ") : "None"}</ReviewItem>
            <ReviewItem label="Processes">{rows.inline.length} In-Line · {rows.packing.length} Packing</ReviewItem>
          </dl>
          <div className="rounded-lg border border-border p-3"><RoutePreview rows={rows} /></div>
        </div>
      )}

      {(onCancel || step === 5 || step === 6) && (
        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          {onCancel && <Button variant="ghost" className="mr-auto" onClick={onCancel}><ArrowLeft /> Back to sheets</Button>}
          {step === 5 && <Button onClick={() => setStep(6)}>{extraKeys.length ? "Continue to review" : "Skip extras"} <ArrowRight /></Button>}
          {step === 6 && <Button onClick={create}><Plus /> {choice === "blank" ? "Create blank sheet" : "Create sheet"}</Button>}
        </div>
      )}
    </section>
  );
}

function ReviewItem({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-medium">{children}</dd></div>;
}
