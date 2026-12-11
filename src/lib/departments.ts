/**
 * Department rules (pure, no storage). Each department owns one global process
 * catalog, Strobel/Bonding standard routes and style templates, shared by every
 * workspace tagged with it.
 */
import { builtInCatalog, DEFAULT_PAX, defaultQty, machineOrManual, nextCatalogId, readCatalog, renumberCatalog, type CatalogProcess } from "./process-catalog";
import type { Section } from "./line";
import { defaultStandards } from "./default-routes";
import { emptyStandards, readStandards, readTemplates, type Standards, type StyleTemplate, type TemplateStep } from "./style-templates";
import { cleanName } from "./workspaces";

/** A process a sheet used that the department list doesn't have yet, waiting for an admin to add or dismiss it. */
export type SuggestedProcess = { section: Section; name: string; machine: string; pax?: number; qty?: string };
/** `suggested`: processes sheets used that aren't in the list yet (newest last). */
export type Department = { id: string; name: string; catalog: CatalogProcess[]; standards: Standards; templates: StyleTemplate[]; suggested?: SuggestedProcess[] };
export const DEFAULT_DEPARTMENT = "Assembly";
export const DEPARTMENT_NAME_MAX = 40;

export const starterDepartments = (): Department[] => {
  const catalog = builtInCatalog();
  return [{ id: "assembly", name: DEFAULT_DEPARTMENT, catalog, standards: defaultStandards(catalog), templates: [] }];
};

/** Marks a standard/extra step whose catalog process was deleted, so a later renumbered id never picks it up. */
const REMOVED = "removed:";

/**
 * Replace a department's process list. Ids are renumbered to follow the list
 * order, and standard/extra processes are re-pointed at their new ids so routes
 * and templates keep the same processes after a drag, add or delete.
 */
export function withCatalog(d: Department, next: CatalogProcess[]): Department {
  const { catalog, idMap } = renumberCatalog(next);
  const remap = (s: TemplateStep): TemplateStep => {
    const id = idMap.get(s.id) ?? (s.id.startsWith(REMOVED) ? s.id : `${REMOVED}${s.id}`);
    return id === s.id ? s : { ...s, id };
  };
  const route = (r: Standards["strobel"]): Standards["strobel"] => ({
    ...r, inline: r.inline.map(remap), packing: r.packing.map(remap), extras: r.extras.map((x) => ({ ...x, groups: x.groups.map((g) => ({ ...g, steps: g.steps.map(remap) })) })),
    ...(r.sole ? { sole: Object.fromEntries(Object.entries(r.sole).map(([k, s]) => [k, remap(s)])) } : {}),
  });
  return { ...d, catalog, standards: { strobel: route(d.standards.strobel), bonding: route(d.standards.bonding) } };
}

/** Saved departments, or the starter list when nothing valid is stored yet. */
export function readDepartments(raw: unknown): Department[] {
  if (!Array.isArray(raw)) return starterDepartments();
  const ids = new Set<string>();
  const out: Department[] = [];
  for (const d of raw as Partial<Department>[]) {
    if (!d || typeof d.id !== "string" || !d.id || ids.has(d.id) || typeof d.name !== "string" || !d.name.trim()) continue;
    ids.add(d.id);
    const catalog = readCatalog(JSON.stringify(d.catalog ?? []));
    // The default department comes with the built-in process list until it has one of its own.
    const isDefault = d.name.trim().toLowerCase() === DEFAULT_DEPARTMENT.toLowerCase();
    const seeded = !catalog.length && isDefault ? builtInCatalog() : catalog;
    // ...and the in-app Strobel/Bonding standard routes until its routes have ever been saved.
    const standards = d.standards === undefined && isDefault ? defaultStandards(seeded) : readStandards(d.standards);
    const suggested = readSuggestions(d.suggested);
    out.push(withCatalog({ id: d.id, name: d.name, catalog: [], standards, templates: readTemplates(d.templates), ...(suggested.length ? { suggested } : {}) }, seeded));
  }
  return out;
}

export function isDuplicateDepartment(list: Department[], name: string, excludeId?: string): boolean {
  const key = name.trim().toLowerCase();
  return !!key && list.some((d) => d.id !== excludeId && d.name.trim().toLowerCase() === key);
}

export function addDepartment(list: Department[], name: string, id: string): Department[] {
  const clean = cleanName(name, "", DEPARTMENT_NAME_MAX);
  if (!clean || isDuplicateDepartment(list, clean)) return list;
  return [...list, { id, name: clean, catalog: [], standards: emptyStandards(), templates: [] }];
}

/** The department a workspace belongs to, matched by name (case-insensitive). */
export function departmentOf(list: Department[], department: string | undefined): Department | undefined {
  const key = (department ?? DEFAULT_DEPARTMENT).trim().toLowerCase();
  return list.find((d) => d.name.trim().toLowerCase() === key);
}

/** The catalog a workspace sees: its department's. */
export function catalogForDepartment(list: Department[], department: string | undefined): CatalogProcess[] {
  return departmentOf(list, department)?.catalog ?? [];
}

/** What a workspace can start new sheets from: its department's style templates and standard routes. */
export function sheetSetupForDepartment(list: Department[], department: string | undefined): { templates: StyleTemplate[]; standards: Standards } {
  const d = departmentOf(list, department);
  return { templates: d?.templates ?? [], standards: d?.standards ?? emptyStandards() };
}

const sameName = (a: string, b: string) => a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();
const known = (d: Department, s: SuggestedProcess) =>
  d.catalog.some((c) => c.section === s.section && sameName(c.name, s.name)) || (d.suggested ?? []).some((x) => x.section === s.section && sameName(x.name, s.name));

function readSuggestions(raw: unknown): SuggestedProcess[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x): SuggestedProcess[] => {
    const s = x as Partial<SuggestedProcess> | null;
    if (!s || (s.section !== "inline" && s.section !== "packing") || typeof s.name !== "string" || !s.name.trim()) return [];
    return [{ section: s.section, name: s.name.trim(), machine: typeof s.machine === "string" ? s.machine : "",
      ...(typeof s.pax === "number" && Number.isFinite(s.pax) && s.pax >= 0 ? { pax: s.pax } : {}), ...(typeof s.qty === "string" && s.qty ? { qty: s.qty } : {}) }];
  });
}

/** Queue processes a sheet used for the admin, skipping ones the list or the queue already has. */
export function addSuggestions(d: Department, list: SuggestedProcess[]): Department {
  let next = d;
  for (const s of list) {
    if (!s.name.trim() || known(next, s)) continue;
    next = { ...next, suggested: [...(next.suggested ?? []), { ...s, name: s.name.trim() }] };
  }
  return next;
}

/** Drop one suggestion. */
export function dismissSuggestion(d: Department, index: number): Department {
  const rest = (d.suggested ?? []).filter((_, i) => i !== index);
  const { suggested: _s, ...base } = d;
  return rest.length ? { ...base, suggested: rest } : base;
}

/**
 * Edit one waiting suggestion (name, machine, Pax, Qty) before an admin adds it.
 * A blank name keeps the old one; a blank or invalid Pax / blank Qty falls back to the defaults on Add.
 */
export type SuggestionEdit = { name?: string; machine?: string; pax?: number | undefined; qty?: string | undefined };
export function updateSuggestion(d: Department, index: number, edit: SuggestionEdit): Department {
  const s = d.suggested?.[index];
  if (!s) return d;
  const name = edit.name !== undefined ? edit.name.replace(/\s+/g, " ").trim() || s.name : s.name;
  const machine = edit.machine !== undefined ? edit.machine.trim() : s.machine;
  const pax = "pax" in edit ? edit.pax : s.pax;
  const qty = "qty" in edit ? edit.qty?.trim() : s.qty;
  const next: SuggestedProcess = { section: s.section, name, machine,
    ...(typeof pax === "number" && Number.isFinite(pax) && pax >= 0 ? { pax } : {}), ...(qty ? { qty } : {}) };
  return { ...d, suggested: d.suggested!.map((x, i) => (i === index ? next : x)) };
}

/** Add one suggestion to the end of its section's process list (default Pax/Qty when missing) and drop it from the queue. */
export function acceptSuggestion(d: Department, index: number): Department {
  const s = d.suggested?.[index];
  if (!s) return d;
  const rest = dismissSuggestion(d, index);
  if (d.catalog.some((c) => c.section === s.section && sameName(c.name, s.name))) return rest;
  const qty = s.qty ?? defaultQty(s.machine);
  const entry: CatalogProcess = { id: nextCatalogId(d.catalog, s.section), section: s.section, name: s.name, machine: machineOrManual(s.machine), pax: s.pax ?? DEFAULT_PAX, ...(qty ? { qty } : {}) };
  const at = d.catalog.reduce((last, c, i) => (c.section === s.section ? i + 1 : last), s.section === "inline" ? 0 : d.catalog.length);
  return withCatalog(rest, [...d.catalog.slice(0, at), entry, ...d.catalog.slice(at)]);
}
