/**
 * Construction routes and style templates (pure, no storage).
 * Each department keeps one standard route per construction (Strobel, Bonding):
 * ordered In-Line/Packing processes plus optional extra processes, each placed
 * before or after one standard process. A style template is just a name, a
 * construction and the extras it switches on, so it always follows the latest
 * standard route. Steps keep a copy of their catalog entry so they still work
 * if the catalog entry is later removed.
 */
import { appendText, newStyle, tagsOf, type ProcessTag, type Section, type Style } from "./line";
import { processFromCatalog, type CatalogProcess } from "./process-catalog";
import { cleanName } from "./workspaces";

export const TEMPLATE_NAME_MAX = 60;
export type Placement = "before" | "after";
export type Construction = "strobel" | "bonding";
export const CONSTRUCTIONS: [Construction, string][] = [["strobel", "Strobel"], ["bonding", "Bonding"]];
export const constructionLabel = (c: Construction) => (c === "strobel" ? "Strobel" : "Bonding");
/** Bonding sheets pick exactly one sole component; its single starting process becomes In-Line process #1. */
export type SoleComponent = "texon" | "midsole";
export const SOLE_COMPONENTS: [SoleComponent, string][] = [["texon", "Texon"], ["midsole", "Midsole"]];
export const soleLabel = (s: SoleComponent) => (s === "texon" ? "Texon" : "Midsole");
const isSole = (v: unknown): v is SoleComponent => v === "texon" || v === "midsole";

/**
 * Fastening Component: not a process, just a tag. The chosen option shows a UI-only badge on the
 * sheet's first In-Line process and appends its text to that process name. Admins can edit each option.
 */
export type FasteningKey = "lace" | "clamp" | "collar";
export type FasteningChoice = FasteningKey | "none";
/** `lockTag`/`lockSuffix`: the badge and text Ctrl+click adds to any process of a sheet using this lock. */
export type FasteningOption = { label: string; tag: string; suffix: string; lockTag: string; lockSuffix: string };
export type FasteningOptions = Record<FasteningKey, FasteningOption>;
export const FASTENING_KEYS: FasteningKey[] = ["lace", "clamp", "collar"];
export const FASTENING_LABEL_MAX = 40;
export const FASTENING_TAG_MAX = 16;
export const FASTENING_SUFFIX_MAX = 60;
export const LOCK_TAG_MAX = 20;
export const defaultFastening = (): FasteningOptions => ({
  lace: { label: "Lace Lock", tag: "Lace", suffix: "with Insert Lace Lock", lockTag: "Lace Locking", lockSuffix: "Lace Locking" },
  // Inserting the clamp is also locking it, so Clamp locking adds no text.
  clamp: { label: "Clamp Lock", tag: "Clamp", suffix: "with Insert Clamp Lock", lockTag: "Clamp Locking", lockSuffix: "" },
  collar: { label: "Collar Lock", tag: "Collar", suffix: "with Collar", lockTag: "Collar Locking", lockSuffix: "Collar Locking" },
});
const isFasteningKey = (v: unknown): v is FasteningKey => v === "lace" || v === "clamp" || v === "collar";
const isFasteningChoice = (v: unknown): v is FasteningChoice => v === "none" || isFasteningKey(v);

/** One process in a route; `key` is unique within the route, `id` is the catalog id. */
export type TemplateStep = CatalogProcess & { key: string };
/** One group inside an extra process: processes (in order) slotted before or after one standard process of its section. */
export type ExtraGroup = { key: string; section: Section; placement: Placement; anchorKey: string; steps: TemplateStep[] };
/** A named extra process (e.g. "2 Foxing"): switching it on adds every group, each around its own standard process. */
export type ExtraProcess = { key: string; name: string; groups: ExtraGroup[] };
export const EXTRA_NAME_MAX = 60;
/** Bonding's Sole Component: at most one In-Line starting process for each of Texon and Midsole. */
export type SoleSteps = Partial<Record<SoleComponent, TemplateStep>>;
/** `fastening` holds admin edits to the Fastening Component options; missing means the predefined ones. */
export type StandardRoute = { inline: TemplateStep[]; packing: TemplateStep[]; extras: ExtraProcess[]; sole?: SoleSteps; fastening?: FasteningOptions };
export type Standards = Record<Construction, StandardRoute>;
export type StyleTemplate = { id: string; name: string; construction: Construction; extraKeys: string[]; sole?: SoleComponent; fastening?: FasteningChoice };
/** A process a new sheet starts with; `tags` are UI-only badges (sole component, fastening). */
export type SheetEntry = CatalogProcess & { tags?: ProcessTag[] };
/** `extra` is the name of the extra process group a row came from; `sole` marks the sole-component starting process; `tags` its badges. */
export type TemplateRow = { key: string; entry: CatalogProcess; extra?: string; sole?: SoleComponent; tags?: ProcessTag[] };
/** What a new sheet remembers about its setup (enables Ctrl+click locking). */
export type SheetSetup = { construction: Construction; fastening?: FasteningKey };

export const emptyRoute = (): StandardRoute => ({ inline: [], packing: [], extras: [] });
export const emptyStandards = (): Standards => ({ strobel: emptyRoute(), bonding: emptyRoute() });

export const newTemplate = (id: string, name: string, construction: Construction, extraKeys: string[], sole?: SoleComponent, fastening?: FasteningChoice): StyleTemplate =>
  ({ id, name: cleanName(name, "Untitled template", TEMPLATE_NAME_MAX), construction, extraKeys: [...new Set(extraKeys)], ...(construction === "bonding" && sole ? { sole } : {}), ...(fastening ? { fastening } : {}) });

export const stepFrom = (entry: CatalogProcess, key: string): TemplateStep => ({ ...entry, key });

/** Latest catalog details for a step (name, machine, Pax, Qty), or its saved copy when removed. */
export function resolveStep(step: TemplateStep, catalog: CatalogProcess[]): CatalogProcess {
  const { key: _key, ...saved } = step;
  return catalog.find((c) => c.id === step.id && c.section === step.section) ?? saved;
}

export function isDuplicateTemplate(list: StyleTemplate[], name: string, excludeId?: string): boolean {
  const key = name.trim().toLowerCase();
  return !!key && list.some((t) => t.id !== excludeId && t.name.trim().toLowerCase() === key);
}

/** Move the item with key `from` to where the item with key `to` sits (drag and drop). Same list back when nothing moves. */
export function moveKeyed<T extends { key: string }>(list: T[], from: string, to: string): T[] {
  const i = list.findIndex((x) => x.key === from);
  const j = list.findIndex((x) => x.key === to);
  if (i < 0 || j < 0 || i === j) return list;
  const next = [...list];
  const [item] = next.splice(i, 1);
  next.splice(j, 0, item!);
  return next;
}

/** Move one standard process up or down within its section. */
export function moveStep(r: StandardRoute, section: Section, key: string, dir: -1 | 1): StandardRoute {
  const list = r[section];
  const target = list[list.findIndex((s) => s.key === key) + dir];
  return target ? moveStepTo(r, section, key, target.key) : r;
}

/** Drag one standard process onto another of the same section. */
export function moveStepTo(r: StandardRoute, section: Section, from: string, to: string): StandardRoute {
  const list = moveKeyed(r[section], from, to);
  return list === r[section] ? r : { ...r, [section]: list };
}

export function isDuplicateExtra(r: StandardRoute, name: string, excludeKey?: string): boolean {
  const key = name.trim().toLowerCase();
  return !!key && r.extras.some((x) => x.key !== excludeKey && x.name.trim().toLowerCase() === key);
}

export const newGroup = (key: string, section: Section, placement: Placement, anchorKey: string, steps: TemplateStep[] = []): ExtraGroup =>
  ({ key, section, placement, anchorKey, steps: steps.filter((s) => s.section === section) });

export const newExtra = (key: string, name: string, groups: ExtraGroup[] = []): ExtraProcess =>
  ({ key, name: cleanName(name, "Extra process", EXTRA_NAME_MAX), groups });

/** A sensible spot for a new group: after the last In-Line standard process (or Packing when there is no In-Line). */
export function defaultGroup(r: StandardRoute, key: string): ExtraGroup | null {
  const section: Section = r.inline.length ? "inline" : "packing";
  const anchor = r[section].at(-1);
  return anchor ? newGroup(key, section, "after", anchor.key) : null;
}

/** All processes an extra adds, across its groups. */
export const extraSteps = (x: ExtraProcess) => x.groups.flatMap((g) => g.steps);

/** Change one extra process (name, groups...). */
export const patchExtra = (r: StandardRoute, key: string, f: Partial<Omit<ExtraProcess, "key">>): StandardRoute =>
  ({ ...r, extras: r.extras.map((x) => (x.key === key ? { ...x, ...f } : x)) });

/** Change one group of an extra process; `null` removes the group. */
export function updateGroup(r: StandardRoute, extraKey: string, groupKey: string, f: (g: ExtraGroup) => ExtraGroup | null): StandardRoute {
  return { ...r, extras: r.extras.map((x) => x.key !== extraKey ? x : { ...x, groups: x.groups.flatMap((g) => { if (g.key !== groupKey) return [g]; const n = f(g); return n ? [n] : []; }) }) };
}

/** Point a group at another standard process; moving to the other section drops processes that don't belong there. */
export function setGroupAnchor(r: StandardRoute, extraKey: string, groupKey: string, anchorKey: string): StandardRoute {
  const section: Section | undefined = r.inline.some((s) => s.key === anchorKey) ? "inline" : r.packing.some((s) => s.key === anchorKey) ? "packing" : undefined;
  if (!section) return r;
  return updateGroup(r, extraKey, groupKey, (g) => ({ ...g, anchorKey, section, steps: g.steps.filter((s) => s.section === section) }));
}

/** The section an extra belongs to (In-Line or Packing): all its groups sit around processes of that section. */
export const extraSection = (x: ExtraProcess): Section => x.groups[0]?.section ?? "inline";
/** The extras listed under one section in admin. */
export const extrasIn = (r: StandardRoute, section: Section) => r.extras.filter((x) => extraSection(x) === section);

/** An unsaved extra for the editor: no name yet and one group after the section's last standard process. */
export function draftExtra(r: StandardRoute, section: Section, key: string, groupKey: string): ExtraProcess {
  const anchor = r[section].at(-1);
  return { key, name: "", groups: anchor ? [newGroup(groupKey, section, "after", anchor.key)] : [] };
}

/** Why an edited extra can't be saved yet, or null when it's ready. */
export function extraProblem(r: StandardRoute, x: ExtraProcess): string | null {
  if (!x.name.trim()) return "Give the extra process a name.";
  if (isDuplicateExtra(r, x.name, x.key)) return "Another extra process already has that name.";
  if (!x.groups.length) return "Add at least one group process.";
  const empty = x.groups.findIndex((g) => !g.steps.length);
  if (empty >= 0) return `Group ${empty + 1} has no processes yet.`;
  return null;
}

/** Save an edited extra: replaces the one with the same key (keeping its spot) or adds it at the end. */
export function saveExtra(r: StandardRoute, x: ExtraProcess): StandardRoute {
  const clean = newExtra(x.key, x.name, x.groups);
  return r.extras.some((y) => y.key === x.key)
    ? { ...r, extras: r.extras.map((y) => (y.key === x.key ? clean : y)) }
    : { ...r, extras: [...r.extras, clean] };
}

/** Extras a sheet can switch on one by one. */
export const optionalExtras = (r: StandardRoute) => r.extras;
/** The starting process set for a sole component, if any. */
export const soleStep = (r: StandardRoute, sole: SoleComponent): TemplateStep | undefined => r.sole?.[sole];

/** Set (or clear, with no step) one sole component's starting process. Only In-Line processes are accepted. */
export function setSoleStep(r: StandardRoute, sole: SoleComponent, step?: TemplateStep): StandardRoute {
  if (step && step.section !== "inline") return r;
  const next: SoleSteps = { ...r.sole };
  if (step) next[sole] = step; else delete next[sole];
  const { sole: _old, ...rest } = r;
  return Object.keys(next).length ? { ...rest, sole: next } : rest;
}

/** A route's Fastening Component options (admin edits, or the predefined ones). */
export const fasteningOptions = (r: StandardRoute): FasteningOptions => r.fastening ?? defaultFastening();

/** Edit one Fastening Component option. Text is trimmed to its limits; a blank label or tag falls back to the predefined one. */
export function setFastening(r: StandardRoute, key: FasteningKey, f: Partial<FasteningOption>): StandardRoute {
  const cur = fasteningOptions(r)[key];
  const def = defaultFastening()[key];
  const next = { ...cur, ...f };
  const clean: FasteningOption = {
    label: cleanName(next.label, def.label, FASTENING_LABEL_MAX),
    tag: cleanName(next.tag, def.tag, FASTENING_TAG_MAX),
    suffix: next.suffix.replace(/\s+/g, " ").trim().slice(0, FASTENING_SUFFIX_MAX),
    lockTag: cleanName(next.lockTag, def.lockTag, LOCK_TAG_MAX),
    lockSuffix: next.lockSuffix.replace(/\s+/g, " ").trim().slice(0, FASTENING_SUFFIX_MAX),
  };
  return { ...r, fastening: { ...fasteningOptions(r), [key]: clean } };
}

/** Back to the predefined Lace/Clamp/Collar options. */
export function resetFastening(r: StandardRoute): StandardRoute {
  const { fastening: _f, ...rest } = r;
  return rest;
}

/** The first process name with the chosen option's text appended ("Lasting with Insert Lace Lock"). */
export const withFastening = (name: string, option: FasteningOption) => appendText(name, option.suffix);

/** The lock option a sheet uses for Ctrl+click locking, or null when it has none. */
export function sheetLock(style: Pick<Style, "construction" | "fastening" | "inline" | "packing">, standards: Standards): FasteningOption | null {
  if (style.fastening) return fasteningOptions(standards[style.construction ?? "strobel"])[style.fastening];
  // Sheets made before the lock was remembered: recognise it from a fastening badge.
  const label = [...style.inline, ...style.packing].flatMap(tagsOf).find((t) => t.kind === "fastening")?.label;
  return label ? optionByTag(label, standards) : null;
}

/** The fastening option whose badge reads `label` (Strobel first, then Bonding). */
export function optionByTag(label: string, standards: Standards): FasteningOption | null {
  for (const [c] of CONSTRUCTIONS) {
    const o = fasteningOptions(standards[c]);
    const k = FASTENING_KEYS.find((key) => o[key].tag === label);
    if (k) return o[k];
  }
  return null;
}

/** Groups (across all extras) placed around one standard process. */
export const groupsAround = (r: StandardRoute, key: string) => r.extras.flatMap((x) => x.groups.filter((g) => g.anchorKey === key));

/** Removing a standard process also drops the groups placed around it, and any extra left with no groups. */
export function removeStep(r: StandardRoute, section: Section, key: string): StandardRoute {
  const extras = r.extras.flatMap((x) => {
    const groups = x.groups.filter((g) => g.anchorKey !== key);
    return groups.length || !x.groups.length ? [{ ...x, groups }] : [];
  });
  return { ...r, [section]: r[section].filter((s) => s.key !== key), extras };
}

/**
 * The process list for a sheet: the chosen sole component's starting process (if set) as
 * In-Line #1, then standard processes in order, with every group of each switched-on extra
 * slotted before/after its own anchor. Several groups on the same side of one anchor follow the
 * admin's extra-process (then group) order; a group whose anchor is gone goes to the end of its section.
 */
export function routeRows(r: StandardRoute, extraKeys: string[], catalog: CatalogProcess[], sole?: SoleComponent, fastening?: FasteningChoice): Record<Section, TemplateRow[]> {
  const on = r.extras.filter((x) => extraKeys.includes(x.key));
  const start = sole ? soleStep(r, sole) : undefined;
  const build = (section: Section) => {
    const groups = on.flatMap((x) => x.groups.filter((g) => g.section === section).map((g) => ({ x, g })));
    const row = ({ x, g }: { x: ExtraProcess; g: ExtraGroup }): TemplateRow[] =>
      g.steps.map((s) => ({ key: `${x.key}:${g.key}:${s.key}`, entry: resolveStep(s, catalog), extra: x.name }));
    const out: TemplateRow[] = [];
    for (const base of r[section]) {
      const at = (p: Placement) => groups.filter(({ g }) => g.anchorKey === base.key && g.placement === p).flatMap(row);
      out.push(...at("before"), { key: base.key, entry: resolveStep(base, catalog) }, ...at("after"));
    }
    const anchors = new Set(r[section].map((s) => s.key));
    out.push(...groups.filter(({ g }) => !anchors.has(g.anchorKey)).flatMap(row));
    return out;
  };
  const first: TemplateRow[] = start && sole ? [{ key: `sole:${sole}`, entry: resolveStep(start, catalog), sole, tags: [{ label: soleLabel(sole), kind: "sole" }] }] : [];
  const inline = [...first, ...build("inline")];
  // The Fastening Component tags the very first In-Line process and appends its text to the name.
  const head = inline[0];
  if (head && fastening && fastening !== "none") {
    const option = fasteningOptions(r)[fastening];
    const tag: ProcessTag = { label: option.tag, kind: "fastening", ...(option.suffix ? { suffix: option.suffix } : {}) };
    inline[0] = { ...head, entry: { ...head.entry, name: withFastening(head.entry.name, option) }, tags: [...(head.tags ?? []), tag] };
  }
  return { inline, packing: build("packing") };
}

/** A sheet's rows: the construction's standard route, its chosen extras, (Bonding only) the sole component, and the fastening tag. */
export const sheetRows = (standards: Standards, construction: Construction, extraKeys: string[], sole: SoleComponent | undefined, catalog: CatalogProcess[], fastening?: FasteningChoice) =>
  routeRows(standards[construction], extraKeys, catalog, construction === "bonding" ? sole : undefined, fastening);

export const templateRows = (t: StyleTemplate, standards: Standards, catalog: CatalogProcess[]) =>
  sheetRows(standards, t.construction, t.extraKeys, t.sole, catalog, t.fastening);

export const rowEntries = (rows: Record<Section, TemplateRow[]>): Record<Section, SheetEntry[]> => {
  const entry = (r: TemplateRow): SheetEntry => (r.tags?.length ? { ...r.entry, tags: r.tags } : r.entry);
  return { inline: rows.inline.map(entry), packing: rows.packing.map(entry) };
};

/** Extras a template switches on that still exist in its standard route. */
export const activeExtras = (t: StyleTemplate, standards: Standards) =>
  optionalExtras(standards[t.construction]).filter((x) => t.extraKeys.includes(x.key));

const isSection = (v: unknown): v is Section => v === "inline" || v === "packing";
const isConstruction = (v: unknown): v is Construction => v === "strobel" || v === "bonding";
function readStep(raw: unknown): TemplateStep | null {
  const s = raw as Partial<TemplateStep> | null;
  if (!s || typeof s.key !== "string" || !s.key || typeof s.id !== "string" || !isSection(s.section) || typeof s.name !== "string" || !s.name.trim()) return null;
  return {
    key: s.key, id: s.id, section: s.section, name: s.name, machine: typeof s.machine === "string" ? s.machine : "",
    ...(typeof s.pax === "number" && Number.isFinite(s.pax) && s.pax >= 0 ? { pax: s.pax } : {}),
    ...(typeof s.qty === "string" && s.qty ? { qty: s.qty } : {}),
  };
}

function readGroup(raw: unknown): ExtraGroup | null {
  const g = raw as (Partial<Record<keyof ExtraGroup, unknown>>) | null;
  if (!g || typeof g.key !== "string" || !g.key || typeof g.anchorKey !== "string" || (g.placement !== "before" && g.placement !== "after")) return null;
  const list = (Array.isArray(g.steps) ? g.steps : []).map(readStep).filter((s): s is TemplateStep => !!s);
  const section = isSection(g.section) ? g.section : list[0]?.section;
  if (!section) return null;
  return { key: g.key, section, placement: g.placement, anchorKey: g.anchorKey, steps: list.filter((s) => s.section === section) };
}

function readRoute(raw: unknown): StandardRoute {
  const r = (raw ?? {}) as Partial<Record<keyof StandardRoute, unknown>>;
  const steps = (list: unknown, section: Section) => (Array.isArray(list) ? list : []).map(readStep).filter((s): s is TemplateStep => !!s && s.section === section);
  // Older saves kept Sole Component as `sole`-tagged extra groups; their first In-Line process becomes the starting process.
  const sole: SoleSteps = {};
  const rawSole = (r.sole ?? {}) as Partial<Record<SoleComponent, unknown>>;
  for (const [k] of SOLE_COMPONENTS) { const st = readStep(rawSole[k]); if (st?.section === "inline") sole[k] = st; }
  // Older saves held one placement per extra (`steps`, or a single `step`); they become an extra with one group.
  const extras = (Array.isArray(r.extras) ? r.extras : []).flatMap((a): ExtraProcess[] => {
    const x = a as (Partial<ExtraGroup> & { key?: unknown; name?: unknown; groups?: unknown; step?: unknown; sole?: unknown }) | null;
    if (!x || typeof x.key !== "string" || !x.key) return [];
    const legacyStep = readStep(x.step);
    const groups = Array.isArray(x.groups)
      ? x.groups.map((g) => readGroup(g)).filter((g): g is ExtraGroup => !!g)
      : [readGroup({ ...x, key: x.key, steps: legacyStep ? [legacyStep] : x.steps })].filter((g): g is ExtraGroup => !!g);
    if (!Array.isArray(x.groups) && !groups.length) return [];
    if (isSole(x.sole)) {
      const first = groups.flatMap((g) => g.steps).find((s) => s.section === "inline");
      if (first && !sole[x.sole]) sole[x.sole] = first;
      return [];
    }
    const name = typeof x.name === "string" && x.name.trim() ? x.name : legacyStep?.name ?? "Extra process";
    return [{ key: x.key, name, groups }];
  });
  const fastening = readFastening(r.fastening);
  return { inline: steps(r.inline, "inline"), packing: steps(r.packing, "packing"), extras, ...(Object.keys(sole).length ? { sole } : {}), ...(fastening ? { fastening } : {}) };
}

/** Saved Fastening Component edits, with any missing or malformed option back to its predefined text. */
function readFastening(raw: unknown): FasteningOptions | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const src = raw as Partial<Record<FasteningKey, Partial<Record<keyof FasteningOption, unknown>>>>;
  const def = defaultFastening();
  const text = (v: unknown, fallback: string) => (typeof v === "string" ? v : fallback);
  const out = {} as FasteningOptions;
  for (const k of FASTENING_KEYS) {
    const o = src[k] ?? {};
    out[k] = {
      label: text(o.label, "").trim() || def[k].label,
      tag: text(o.tag, "").trim() || def[k].tag,
      suffix: text(o.suffix, def[k].suffix).trim(),
      lockTag: text(o.lockTag, "").trim() || def[k].lockTag,
      lockSuffix: text(o.lockSuffix, def[k].lockSuffix).trim(),
    };
  }
  return out;
}

/** Saved standard routes, filling in any missing construction. Sole Component starting processes exist only for Bonding. */
export function readStandards(raw: unknown): Standards {
  const s = (raw ?? {}) as Partial<Record<Construction, unknown>>;
  const { sole: _sole, ...strobel } = readRoute(s.strobel);
  return { strobel, bonding: readRoute(s.bonding) };
}

/** Saved templates, ignoring malformed entries (including the older tag-based format). */
export function readTemplates(raw: unknown): StyleTemplate[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  const out: StyleTemplate[] = [];
  for (const t of raw as Partial<StyleTemplate>[]) {
    if (!t || typeof t.id !== "string" || !t.id || ids.has(t.id) || typeof t.name !== "string" || !t.name.trim() || !isConstruction(t.construction)) continue;
    ids.add(t.id);
    const extraKeys = Array.isArray(t.extraKeys) ? [...new Set(t.extraKeys.filter((k): k is string => typeof k === "string" && !!k))] : [];
    out.push({ id: t.id, name: t.name, construction: t.construction, extraKeys, ...(t.construction === "bonding" && isSole(t.sole) ? { sole: t.sole } : {}), ...(isFasteningChoice(t.fastening) ? { fastening: t.fastening } : {}) });
  }
  return out;
}

/**
 * The sheet a chosen route or template produces: catalog rows become process rows
 * (Pax/Qty defaults included), or an empty sheet when nothing was picked.
 * Shared by the editor's "+ Style" and the workspace page's new-spreadsheet flow.
 */
export function styleFromRows(rows: Record<Section, SheetEntry[]> | null, name: string, n = 1, footer?: Partial<Style>, setup?: SheetSetup): Style {
  const base = { ...newStyle(n), ...footer };
  if (!rows) return base;
  const proc = (p: SheetEntry) => { const out = processFromCatalog(p, base.revDate); return p.tags?.length ? { ...out, tags: p.tags } : out; };
  return {
    ...base,
    ...(setup ? { construction: setup.construction, ...(setup.fastening ? { fastening: setup.fastening } : {}) } : {}),
    ...(name ? { styleName: name } : {}),
    inline: rows.inline.map(proc),
    packing: rows.packing.map(proc),
  };
}
