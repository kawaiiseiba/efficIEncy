/**
 * The sheet's catalog window (pure, no storage). It opens with the sheet's own
 * processes already picked, in order; processes the department list doesn't know
 * are listed with a "?" (unlisted) and, when applied, suggested to the admin.
 * Construction, sole component and lock can be changed from the window: only the
 * standard-route processes are swapped, everything else (extras, user picks,
 * unlisted processes) stays, slotted after the same standard process when it remains.
 */
import { removeTag, stripText, tagsOf, type Process, type ProcessTag, type Section, type Style } from "./line";
import { processFromCatalog, type CatalogProcess } from "./process-catalog";
import type { SuggestedProcess } from "./departments";
import {
  fasteningOptions, optionByTag, routeRows, SOLE_COMPONENTS, soleLabel, soleStep, withFastening,
  type Construction, type FasteningChoice, type FasteningKey, type SoleComponent, type Standards,
} from "./style-templates";

/** One picked process: an existing sheet row (kept as is) or a new catalog pick. */
export type PickItem = { key: string; entry: CatalogProcess; row?: Process; tags?: ProcessTag[]; unlisted?: boolean };
export type SheetRoute = { construction?: Construction; sole?: SoleComponent };
type Fallback = (t: ProcessTag) => string | undefined;

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
const UNLISTED = "?";
export const isUnlisted = (e: Pick<CatalogProcess, "id">) => e.id.startsWith(UNLISTED);
export const UNLISTED_HINT = "This process is not included among the recorded process lists. If applied, it will be suggested to the system for addition.";

/** Older fastening badges did not record their text; look it up from the admin options. */
export const legacySuffix = (standards: Standards): Fallback => (t) =>
  t.kind === "fastening" && t.suffix === undefined ? optionByTag(t.label, standards)?.suffix : undefined;

/** A row's name without the text its badges added ("Lasting with Collar" → "Lasting"). */
export function baseName(p: Pick<Process, "name" | "tags" | "tag">, fallback: Fallback = () => undefined): string {
  return tagsOf(p).reduce((name, t) => stripText(name, t.suffix ?? fallback(t) ?? ""), p.name).replace(/\s+/g, " ").trim();
}

/**
 * Processes a department's sheets suggested and the admin hasn't added yet. Every sheet and workspace
 * of that department can use them; they keep the "?" until the admin adds them to the list.
 */
export function pendingEntries(suggested: SuggestedProcess[] | undefined, catalog: CatalogProcess[]): CatalogProcess[] {
  const count: Record<Section, number> = { inline: 0, packing: 0 };
  const seen = new Set<string>();
  return (suggested ?? []).flatMap((s): CatalogProcess[] => {
    const k = `${s.section}:${norm(s.name)}`;
    if (!norm(s.name) || seen.has(k) || catalog.some((c) => c.section === s.section && norm(c.name) === norm(s.name))) return [];
    seen.add(k);
    count[s.section] += 1;
    return [{ id: `${UNLISTED}s-${s.section}-${count[s.section]}`, section: s.section, name: s.name.trim(), machine: s.machine,
      ...(s.pax !== undefined ? { pax: s.pax } : {}), ...(s.qty ? { qty: s.qty } : {}) }];
  });
}

/**
 * The sheet's rows as picks: matched to the catalog by name, then to the department's pending
 * suggestions, otherwise unlisted ("?") just for this sheet. Pending and unlisted picks keep the "?".
 */
export function picksFromRows(rows: Process[], catalog: CatalogProcess[], section: Section, fallback?: Fallback, pending: CatalogProcess[] = []): PickItem[] {
  const unknown = new Map<string, CatalogProcess>();
  return rows.map((row) => {
    const name = baseName(row, fallback);
    const hit = name ? catalog.find((c) => c.section === section && norm(c.name) === norm(name)) : undefined;
    if (hit) return { key: row.id, entry: hit, row };
    if (!name) return { key: row.id, entry: { id: `blank:${row.id}`, section, name: "", machine: row.machine }, row };
    const shared = pending.find((c) => c.section === section && norm(c.name) === norm(name));
    if (shared) return { key: row.id, entry: shared, row, unlisted: true };
    let e = unknown.get(norm(name));
    if (!e) {
      e = { id: `${UNLISTED}${section}-${unknown.size + 1}`, section, name, machine: row.machine, pax: row.pax, ...(row.qty ? { qty: row.qty } : {}) };
      unknown.set(norm(name), e);
    }
    return { key: row.id, entry: e, row, unlisted: true };
  });
}

/** Unlisted processes among the picks, once each. */
export function unlistedOf(items: PickItem[]): CatalogProcess[] {
  const seen = new Map<string, CatalogProcess>();
  for (const i of items) if (i.unlisted && !seen.has(i.entry.id)) seen.set(i.entry.id, i.entry);
  return [...seen.values()];
}

/**
 * Click a process in the list: unpick it when picked, otherwise add it at the end.
 * Re-picking something the sheet had brings back its original row (times and marks kept).
 */
export function togglePick(items: PickItem[], entry: CatalogProcess, newKey: string, original: PickItem[] = []): PickItem[] {
  if (items.some((i) => i.entry.id === entry.id)) return items.filter((i) => i.entry.id !== entry.id);
  const back = original.filter((o) => o.entry.id === entry.id && !items.some((i) => i.key === o.key));
  return [...items, ...(back.length ? back : [{ key: newKey, entry, ...(isUnlisted(entry) ? { unlisted: true } : {}) }])];
}

/** The standard-route processes (with the sole badge) of a construction for one section. */
export function standardPicks(standards: Standards, catalog: CatalogProcess[], route: SheetRoute, section: Section): { entry: CatalogProcess; tags?: ProcessTag[] }[] {
  if (!route.construction) return [];
  const rows = routeRows(standards[route.construction], [], catalog, route.construction === "bonding" ? route.sole : undefined)[section];
  return rows.map((r) => (r.tags?.length ? { entry: r.entry, tags: r.tags } : { entry: r.entry }));
}

/**
 * Swap one section's standard processes from one route to another. Processes both routes share keep
 * their existing rows; everything that isn't a standard process of the old route stays, placed after
 * the same surviving process it followed (at the start when it led the list, else at the end).
 */
export function switchRoute(items: PickItem[], standards: Standards, catalog: CatalogProcess[], from: SheetRoute, to: SheetRoute, section: Section, newKey: () => string): PickItem[] {
  const oldNames = new Set(standardPicks(standards, catalog, from, section).map((s) => norm(s.entry.name)));
  const used = new Set<string>();
  const base = standardPicks(standards, catalog, to, section).map((s): PickItem => {
    const reuse = items.find((i) => !used.has(i.key) && !i.unlisted && norm(i.entry.name) === norm(s.entry.name));
    if (!reuse) return { key: newKey(), entry: s.entry, ...(s.tags ? { tags: s.tags } : {}) };
    used.add(reuse.key);
    const sole = s.tags?.find((t) => t.kind === "sole");
    if (sole && reuse.row && !tagsOf(reuse.row).some((t) => t.kind === "sole")) return { ...reuse, row: { ...reuse.row, tags: [sole, ...tagsOf(reuse.row)] } };
    return reuse;
  });
  const start: PickItem[] = [];
  const end: PickItem[] = [];
  const after = new Map<string, PickItem[]>();
  let anchor: string | null = null;
  let led = true;
  for (const i of items) {
    if (used.has(i.key)) { anchor = i.key; led = false; continue; }
    const isStd = !i.unlisted && oldNames.has(norm(i.entry.name));
    if (isStd) { led = false; continue; }
    if (anchor) after.set(anchor, [...(after.get(anchor) ?? []), i]);
    else (led ? start : end).push(i);
  }
  return [...start, ...base.flatMap((b) => [b, ...(after.get(b.key) ?? [])]), ...end];
}

/** Sheet rows from picks: existing rows unchanged, new picks with catalog defaults (and their badges). */
export function rowsFromPicks(items: PickItem[], date: string): Process[] {
  return items.map((i) => {
    if (i.row) return i.row;
    const p = processFromCatalog(i.entry, date);
    return i.tags?.length ? { ...p, tags: i.tags } : p;
  });
}

/** The construction/sole/lock the sheet currently uses, read from what it remembers and its badges. */
export function currentSetup(style: Pick<Style, "construction" | "fastening" | "inline" | "packing">, standards: Standards, catalog: CatalogProcess[]): SheetRoute & { fastening: FasteningChoice } {
  const construction = style.construction;
  let sole: SoleComponent | undefined;
  if (construction === "bonding") {
    const tag = style.inline.flatMap(tagsOf).find((t) => t.kind === "sole")?.label;
    sole = SOLE_COMPONENTS.find(([k]) => soleLabel(k) === tag)?.[0];
    if (!sole) {
      const first = style.inline[0] ? norm(baseName(style.inline[0], legacySuffix(standards))) : "";
      sole = SOLE_COMPONENTS.find(([k]) => { const s = soleStep(standards.bonding, k); return s && first && norm((catalog.find((c) => c.id === s.id && c.section === "inline") ?? s).name) === first; })?.[0];
    }
  }
  let fastening: FasteningChoice = style.fastening ?? "none";
  if (!style.fastening) {
    const label = style.inline.flatMap(tagsOf).find((t) => t.kind === "fastening")?.label;
    const options = fasteningOptions(standards[construction ?? "strobel"]);
    const key = label ? (Object.keys(options) as FasteningKey[]).find((k) => options[k].tag === label) : undefined;
    if (key) fastening = key;
  }
  return { ...(construction ? { construction } : {}), ...(sole ? { sole } : {}), fastening };
}

const dropKinds = (p: Process, kinds: ProcessTag["kind"][], fallback: Fallback): Process => {
  let out = p;
  for (let i = tagsOf(out).length - 1; i >= 0; i--) {
    const t = tagsOf(out)[i]!;
    if (kinds.includes(t.kind)) out = removeTag(out, i, fallback(t) ?? "");
  }
  return out;
};

/**
 * Apply the lock (Fastening Component) after picking. Changing it moves the badge and text to the
 * first In-Line process and clears the old lock's Ctrl+click locking marks; an unchanged lock is left
 * alone unless the process carrying its badge was removed, then the first In-Line process takes it.
 */
export function applyLock(next: Record<Section, Process[]>, before: Process[], from: FasteningChoice, to: FasteningChoice, standards: Standards, construction: Construction | undefined): Record<Section, Process[]> {
  const fallback = legacySuffix(standards);
  const has = (p: Process) => tagsOf(p).some((t) => t.kind === "fastening");
  let { inline, packing } = next;
  let tagFirst = false;
  if (from !== to) {
    inline = inline.map((p) => dropKinds(p, ["fastening", "locking"], fallback));
    packing = packing.map((p) => dropKinds(p, ["locking"], fallback));
    tagFirst = to !== "none";
  } else if (to !== "none" && before.some(has) && !inline.some(has)) tagFirst = true;
  const head = inline[0];
  if (tagFirst && head && to !== "none") {
    const option = fasteningOptions(standards[construction ?? "strobel"])[to];
    const tag: ProcessTag = { label: option.tag, kind: "fastening", ...(option.suffix ? { suffix: option.suffix } : {}) };
    const { tag: _legacy, ...rest } = head;
    inline = [{ ...rest, name: withFastening(head.name, option), tags: [...tagsOf(head), tag] }, ...inline.slice(1)];
  }
  return { inline, packing };
}
