import { newProcess, type Process, type Section } from "@/lib/line";
import { BUILT_IN_INLINE, BUILT_IN_PACKING } from "@/lib/built-in-processes";

export const CATALOG_KEY = "line-balancer:process-catalog";
/** pax and qty are the defaults copied into a sheet row when the process is picked. */
export interface CatalogProcess { id: string; section: Section; name: string; machine: string; pax?: number; qty?: string }

export const DEFAULT_PAX = 1;
/** MANUAL (or no machine) means hand work: no machine quantity. */
export const isManualMachine = (machine: string) => { const m = machine.trim().toUpperCase(); return !m || m === "MANUAL"; };
/** Default Qty: blank for MANUAL, 1 for any machine. */
export const defaultQty = (machine: string): string => (isManualMachine(machine) ? "" : "1");

/** Fill in default Pax (1) and Qty (by machine) for an entry that has none yet. */
export function withDefaults(entry: CatalogProcess): CatalogProcess {
  if (entry.pax !== undefined) return entry;
  const qty = entry.qty ?? defaultQty(entry.machine);
  const { qty: _q, ...rest } = entry;
  return { ...rest, pax: DEFAULT_PAX, ...(qty ? { qty } : {}) };
}

const prefixOf = (section: Section) => (section === "inline" ? "IN" : "PK");
const idAt = (section: Section, n: number) => `${prefixOf(section)}-${String(n).padStart(2, "0")}`;

/**
 * Ids follow the arrangement: IN-01, IN-02… and PK-01… in list order. Returns the
 * renumbered list and a map from each previous id to its new id.
 */
export function renumberCatalog(catalog: CatalogProcess[]): { catalog: CatalogProcess[]; idMap: Map<string, string> } {
  const count: Record<Section, number> = { inline: 0, packing: 0 };
  const idMap = new Map<string, string>();
  const next = catalog.map((p) => {
    const id = idAt(p.section, ++count[p.section]);
    idMap.set(p.id, id);
    return p.id === id ? p : { ...p, id };
  });
  return { catalog: next, idMap };
}

/** Move one process to where another process of the same section sits (drag and drop). */
export function moveCatalogEntry(catalog: CatalogProcess[], fromId: string, toId: string): CatalogProcess[] {
  const from = catalog.findIndex((p) => p.id === fromId);
  const to = catalog.findIndex((p) => p.id === toId);
  if (from < 0 || to < 0 || from === to || catalog[from]!.section !== catalog[to]!.section) return catalog;
  const next = [...catalog];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

/** Move one process a single step up or down within its section. */
export function stepCatalogEntry(catalog: CatalogProcess[], id: string, dir: -1 | 1): CatalogProcess[] {
  const p = catalog.find((x) => x.id === id);
  if (!p) return catalog;
  const section = catalog.filter((x) => x.section === p.section);
  const target = section[section.indexOf(p) + dir];
  return target ? moveCatalogEntry(catalog, id, target.id) : catalog;
}

/** The processes that come with the app, with default Pax and Qty, numbered in order. */
export function builtInCatalog(): CatalogProcess[] {
  return addBuiltInProcesses([]).catalog;
}

/** Add any built-in process this catalog is missing (matched by name), keeping everything already there. */
export function addBuiltInProcesses(catalog: CatalogProcess[]) {
  const a = importCatalogText(BUILT_IN_INLINE, catalog, "inline");
  const b = importCatalogText(BUILT_IN_PACKING, a.catalog, "packing");
  return { catalog: b.catalog, added: a.added + b.added };
}

export function nextCatalogId(catalog: CatalogProcess[], section: Section): string {
  const prefix = section === "inline" ? "IN" : "PK";
  let n = 1;
  while (catalog.some((p) => p.id === `${prefix}-${String(n).padStart(2, "0")}`)) n++;
  return `${prefix}-${String(n).padStart(2, "0")}`;
}

export function matchingProcesses(catalog: CatalogProcess[], section: Section, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return catalog.filter((p) => p.section === section && terms.every((t) => `${p.id} ${p.name} ${p.machine}`.toLowerCase().includes(t)));
}

const FILTER_SKIP = new Set(["and", "the", "with", "from", "into", "shoe"]);
/** Words shared by several process names (e.g. "Cementing", "Pressing"), most common first, used as one-click filters. */
export function quickFilters(entries: CatalogProcess[], max = 10): string[] {
  const counts = new Map<string, number>();
  for (const e of entries) {
    for (const w of new Set(e.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4 && !FILTER_SKIP.has(w)))) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  return [...counts].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max).map(([w]) => w[0]!.toUpperCase() + w.slice(1));
}

/** Resolve checked ids into catalog entries in the exact order they were selected. */
export function orderedCatalogSelections(catalog: CatalogProcess[], selectedIds: string[], section: Section): CatalogProcess[] {
  return selectedIds
    .map((id) => catalog.find((p) => p.id === id && p.section === section))
    .filter((p): p is CatalogProcess => Boolean(p));
}

/** A sheet row from a catalog entry: Pax defaults to 1, Qty to 1 unless the machine is MANUAL. */
export function processFromCatalog(entry: CatalogProcess, date: string): Process {
  const qty = entry.qty ?? defaultQty(entry.machine);
  return newProcess({ name: entry.name, machine: entry.machine, pax: entry.pax ?? DEFAULT_PAX, ...(qty ? { qty } : {}), ...(date ? { lastUpdate: date } : {}) });
}

/** Hand work or a missing machine/table is saved as MANUAL. */
export const machineOrManual = (machine: string) => machine.trim().toUpperCase() || "MANUAL";

/** "Name - MACHINE - Pax - Qty" (the export format); Qty may be blank. */
const FULL_LINE = /^(.+)\s+-\s+(.+?)\s+-\s+(\d+(?:\.\d+)?)\s+-(?:\s+(.*?))?\s*$/;

/** One text line as a process: "Name - MACHINE - Pax - Qty", or the older "Name - MACHINE" / "Name" (last spaced hyphen separates the machine). */
function parseCatalogLine(line: string): { name: string; machine: string; pax?: number; qty?: string } {
  const full = FULL_LINE.exec(line);
  if (full) {
    const qty = full[4]?.trim() ?? "";
    return { name: full[1]!.trim(), machine: machineOrManual(full[2]!), pax: Number(full[3]), ...(qty ? { qty } : {}) };
  }
  const separator = [...line.matchAll(/\s+-\s+/g)].at(-1);
  const trailingSeparator = !separator ? /\s+-\s*$/.exec(line) : null;
  const splitAt = separator?.index ?? trailingSeparator?.index;
  const name = (splitAt === undefined ? line : line.slice(0, splitAt)).trim();
  const machine = separator ? line.slice(separator.index + separator[0].length) : "";
  return { name, machine: machineOrManual(machine) };
}

/** Merge one process per line into a section, skipping names the section already has. */
export function importCatalogText(text: string, catalog: CatalogProcess[], section: Section) {
  const next = [...catalog];
  const names = new Set(catalog.filter((p) => p.section === section).map((p) => p.name.trim().toLowerCase()));
  let added = 0;
  let skipped = 0;
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parsed = parseCatalogLine(line);
    if (!parsed.name || names.has(parsed.name.toLowerCase())) { skipped++; continue; }
    next.push(withDefaults({ id: nextCatalogId(next, section), section, ...parsed }));
    names.add(parsed.name.toLowerCase());
    added++;
  }
  return { catalog: next, added, skipped };
}

/** One line per process: "Name - MACHINE - Pax - Qty" (Qty blank for MANUAL). */
export function exportCatalogText(catalog: CatalogProcess[], section: Section): string {
  return catalog.filter((p) => p.section === section).map((p) => {
    const e = withDefaults(p);
    return `${e.name} - ${machineOrManual(e.machine)} - ${e.pax ?? DEFAULT_PAX} - ${e.qty ?? ""}`.trimEnd();
  }).join("\n");
}

/**
 * Replace the list with the built-in one. Processes that are still in it keep their id
 * (so standard routes keep pointing at them) but take the built-in machine, Pax and Qty;
 * processes not in the built-in list are removed. New entries carry temporary ids, so pass
 * the result through withCatalog (departments.ts), which renumbers and re-points routes.
 */
export function resetToBuiltIn(catalog: CatalogProcess[]): { catalog: CatalogProcess[]; removed: number; added: number } {
  const used = new Set<string>();
  let added = 0;
  const next = builtInCatalog().map((b) => {
    const kept = catalog.find((p) => p.section === b.section && !used.has(p.id) && p.name.trim().toLowerCase() === b.name.toLowerCase());
    if (!kept) { added++; return { ...b, id: `new:${b.id}` }; }
    used.add(kept.id);
    return { ...b, id: kept.id };
  });
  return { catalog: next, removed: catalog.length - used.size, added };
}

/** Ignore malformed browser data rather than allowing invalid or duplicate identifiers; entries saved before defaults existed get them. */
export function readCatalog(raw: string | null): CatalogProcess[] {
  try {
    const data: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(data)) return [];
    const ids = new Set<string>();
    return data.filter((p): p is CatalogProcess => {
      if (!p || typeof p !== "object" || typeof p.id !== "string" || !p.id || ids.has(p.id) ||
          (p.section !== "inline" && p.section !== "packing") || typeof p.name !== "string" || !p.name.trim() || typeof p.machine !== "string") return false;
      if (p.pax !== undefined && !(typeof p.pax === "number" && Number.isFinite(p.pax) && p.pax >= 0)) delete p.pax;
      if (p.qty !== undefined && typeof p.qty !== "string") delete p.qty;
      ids.add(p.id);
      return true;
    }).map(withDefaults);
  } catch { return []; }
}