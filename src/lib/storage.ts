import { DEFAULT_LOGO } from "./default-logo";
import { uid, type Style } from "./line";
import type { WorkspaceLock } from "./workspace-lock";
import type { KeptSheet } from "./excel";
import { DEFAULT_FOOTER, FOOTER_KEY, footerFrom, readFooter, type FooterSignoff } from "./footer-signoff";
import { CATALOG_KEY, readCatalog, type CatalogProcess } from "./process-catalog";
import { addSuggestions, departmentOf, readDepartments, type Department, type SuggestedProcess } from "./departments";
import {
  cleanName, DEFAULT_SPREADSHEET_NAME, DEFAULT_WORKSPACE_NAME, emptyLibrary, monthCategory, readLibrary, renameCategoryIn, uniqueWorkspaceName,
  type Library, type SpreadsheetMeta, type WorkspaceMeta,
} from "./workspaces";

/**
 * Browser persistence in IndexedDB.
 * - A "library" record lists workspaces and the spreadsheets inside them.
 * - Each spreadsheet keeps its own entries (sheets, logo, footer, catalog) under
 *   "sheet:<id>:<entry>", so spreadsheets never share settings.
 * - Edits are debounced (SAVE_DELAY_MS) and written in one transaction. Callers
 *   flush on tab hide / page hide; because those async writes may not finish,
 *   uncommitted entries are also copied synchronously into a per-spreadsheet
 *   recovery journal that is replayed on the next load when it is newer.
 * - Data saved before workspaces existed is moved into a default workspace once.
 */
/** `keptSheets`: imported Excel sheets the app does not recognize, written back on export. */
export type WorkspaceDocument = { styles: Style[]; activeId: string; keptSheets?: KeptSheet[] };
export type SpreadsheetData = {
  document: WorkspaceDocument;
  logo: string;
  footer: FooterSignoff;
  catalog: CatalogProcess[];
};
export type DataKey = keyof SpreadsheetData;
export type DataEntries = { [K in DataKey]?: { value: SpreadsheetData[K]; savedAt: number } };
export type SavedTimes = Partial<Record<DataKey, number>>;

export const DB_NAME = "line-balancer";
export const STORE_NAME = "workspace";
export const SAVE_DELAY_MS = 500;
export const RECOVERY_KEY = "line-balancer:recovery";
export const LIBRARY_KEY = "library";
export const DATA_KEYS: DataKey[] = ["document", "logo", "footer", "catalog"];
const LEGACY = { document: "line-balancer:v1", logo: "line-balancer:logo", footer: FOOTER_KEY, catalog: CATALOG_KEY };

export const dataKey = (spreadsheetId: string, key: DataKey) => `sheet:${spreadsheetId}:${key}`;
export const recoveryKey = (spreadsheetId: string) => `${RECOVERY_KEY}:${spreadsheetId}`;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB is not available"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) req.result.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open IndexedDB"));
    req.onblocked = () => reject(new Error("IndexedDB is blocked by another tab"));
  });
}

/** Run one transaction; `body` returns a getter read once the transaction commits. */
async function run<T>(mode: IDBTransactionMode, body: (store: IDBObjectStore) => () => T): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      let result: () => T = () => undefined as T;
      tx.oncomplete = () => { try { resolve(result()); } catch (e) { reject(e); } };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted"));
      try { result = body(tx.objectStore(STORE_NAME)); }
      catch (err) {
        try { tx.abort(); } catch { /* already finished */ }
        reject(err);
      }
    });
  } finally { db.close(); }
}

const isEntry = (rec: unknown): rec is { value: unknown; savedAt: number } =>
  !!rec && typeof (rec as { savedAt?: unknown }).savedAt === "number" && "value" in (rec as object);

/** Read a spreadsheet's saved entries with the time each was saved. */
export function readEntries(spreadsheetId: string): Promise<DataEntries> {
  return run("readonly", (store) => {
    const out: DataEntries = {};
    for (const key of DATA_KEYS) {
      const req = store.get(dataKey(spreadsheetId, key));
      req.onsuccess = () => { if (isEntry(req.result)) (out as Record<string, unknown>)[key] = req.result; };
    }
    return () => out;
  });
}

/** Write a spreadsheet's entries atomically; resolves once IndexedDB has committed them. */
export function writeEntries(spreadsheetId: string, entries: DataEntries): Promise<void> {
  return run("readwrite", (store) => {
    for (const [key, rec] of Object.entries(entries)) if (rec) store.put(rec, dataKey(spreadsheetId, key as DataKey));
    return () => undefined;
  });
}

function readJournal(key: string): DataEntries {
  try {
    const raw = localStorage.getItem(key);
    const data = raw ? (JSON.parse(raw) as DataEntries) : {};
    return data && typeof data === "object" ? data : {};
  } catch { return {}; }
}

function clearJournal(key: string) {
  try { localStorage.removeItem(key); } catch { /* storage unavailable */ }
}

/** Journal entries newer than what is stored. */
function newerThan(journal: DataEntries, entries: DataEntries): DataEntries {
  const newer: DataEntries = {};
  for (const key of DATA_KEYS) {
    const rec = journal[key];
    if (rec && typeof rec.savedAt === "number" && rec.savedAt > (entries[key]?.savedAt ?? -1)) (newer as Record<string, unknown>)[key] = rec;
  }
  return newer;
}

/** Read the pre-IndexedDB localStorage data, if any. */
function readLegacy(): DataEntries {
  const out: DataEntries = {};
  try {
    const now = Date.now();
    const raw = localStorage.getItem(LEGACY.document);
    let doc: WorkspaceDocument | undefined;
    if (raw) {
      try { doc = JSON.parse(raw) as WorkspaceDocument; } catch { /* corrupt */ }
      if (doc && Array.isArray(doc.styles)) out.document = { value: doc, savedAt: now };
    }
    const logo = localStorage.getItem(LEGACY.logo);
    if (logo) out.logo = { value: logo, savedAt: now };
    const footer = localStorage.getItem(LEGACY.footer);
    if (footer !== null || doc?.styles[0]) out.footer = { value: readFooter(footer, doc?.styles[0]), savedAt: now };
    const catalog = localStorage.getItem(LEGACY.catalog);
    if (catalog !== null) out.catalog = { value: readCatalog(catalog), savedAt: now };
  } catch { /* storage unavailable */ }
  return out;
}

function removeLegacy() {
  try { Object.values(LEGACY).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
}

/**
 * Read the workspace library. The first time, data saved before workspaces
 * existed (single-spreadsheet IndexedDB entries, older localStorage keys and
 * their recovery journal) moves into a default workspace in one transaction.
 */
export async function loadLibrary(): Promise<Library> {
  const legacy = readLegacy();
  const oldJournal = readJournal(RECOVERY_KEY);
  let migrated = false;
  const lib = await run("readwrite", (store) => {
    let lib = emptyLibrary();
    const req = store.get(LIBRARY_KEY);
    req.onsuccess = () => {
      if (req.result) { lib = readLibrary(req.result); return; }
      const old: DataEntries = {};
      let left = DATA_KEYS.length;
      const finish = () => {
        let entries = Object.keys(old).length ? old : legacy;
        entries = { ...entries, ...newerThan(oldJournal, entries) };
        if (Object.keys(entries).length) {
          const now = Date.now();
          const ws: WorkspaceMeta = { id: uid(), name: DEFAULT_WORKSPACE_NAME, createdAt: now };
          const sheet: SpreadsheetMeta = { id: uid(), workspaceId: ws.id, name: "My Spreadsheet", category: monthCategory(now), createdAt: now };
          lib = { workspaces: [ws], spreadsheets: [sheet] };
          for (const key of DATA_KEYS) if (entries[key]) store.put(entries[key], dataKey(sheet.id, key));
        }
        for (const key of DATA_KEYS) store.delete(key);
        store.put(lib, LIBRARY_KEY);
        migrated = true;
      };
      for (const key of DATA_KEYS) {
        const r = store.get(key);
        r.onsuccess = () => {
          if (isEntry(r.result)) (old as Record<string, unknown>)[key] = r.result;
          if (--left === 0) finish();
        };
      }
    };
    return () => lib;
  });
  if (migrated) { removeLegacy(); clearJournal(RECOVERY_KEY); }
  return lib;
}

/** Read-modify-write the library (plus related data) in one transaction. */
async function changeLibrary<T>(fn: (lib: Library) => { library: Library; result: T; puts?: Record<string, unknown>; deletes?: string[] }): Promise<T> {
  await loadLibrary();
  return run("readwrite", (store) => {
    let result: T | undefined;
    const req = store.get(LIBRARY_KEY);
    req.onsuccess = () => {
      const out = fn(readLibrary(req.result));
      store.put(out.library, LIBRARY_KEY);
      for (const [k, v] of Object.entries(out.puts ?? {})) store.put(v, k);
      for (const k of out.deletes ?? []) store.delete(k);
      result = out.result;
    };
    return () => result as T;
  });
}

/** New workspace, optionally password protected; the creator stays unlocked on this page. */
export async function createWorkspace(name: string, lock?: WorkspaceLock, department?: string): Promise<WorkspaceMeta> {
  const ws: WorkspaceMeta = { id: uid(), name: cleanName(name, DEFAULT_WORKSPACE_NAME), createdAt: Date.now(), ...(lock ? { lock } : {}), ...(department ? { department } : {}) };
  const saved = await changeLibrary((lib) => ({ library: { ...lib, workspaces: [...lib.workspaces, ws] }, result: ws }));
  if (lock) markUnlocked(saved.id);
  return saved;
}

/** "Get started": an open workspace with a free default name and the first department; it is set up on its own page. */
export async function startWorkspace(): Promise<WorkspaceMeta> {
  const [lib, admin] = await Promise.all([loadLibrary(), loadAdminSettings()]);
  return createWorkspace(uniqueWorkspaceName(lib.workspaces), undefined, admin.departments[0]?.name);
}

export function renameWorkspace(id: string, name: string): Promise<void> {
  return changeLibrary((lib) => ({
    library: { ...lib, workspaces: lib.workspaces.map((w) => (w.id === id ? { ...w, name: cleanName(name, w.name) } : w)) },
    result: undefined,
  }));
}

/** Set (or with `undefined`, remove) a workspace's password lock. */
export function setWorkspaceLock(id: string, lock: WorkspaceLock | undefined): Promise<void> {
  if (!lock) forgetUnlocked(id);
  return changeLibrary((lib) => ({
    library: {
      ...lib,
      workspaces: lib.workspaces.map((w) => {
        if (w.id !== id) return w;
        const { lock: _old, ...rest } = w;
        return lock ? { ...rest, lock } : rest;
      }),
    },
    result: undefined,
  }));
}

/**
 * Access to locked workspaces lives only in this page's memory: moving between a
 * workspace and its spreadsheets keeps it, while a reload, a new tab or opening the
 * workspace again from the Workspaces page asks for the password (or View only) again.
 */
const unlockedIds = new Set<string>();
/** Locked workspaces opened read-only (no password) on this page. */
const viewOnlyIds = new Set<string>();
/** Forget every unlocked and view-only workspace (used by tests). */
export function forgetAllAccess() { unlockedIds.clear(); viewOnlyIds.clear(); }
export const isUnlocked = (id: string) => unlockedIds.has(id);
export const isViewOnly = (id: string) => viewOnlyIds.has(id);
/** Unlocking with a password gives full editing and ends any view-only session. */
export function markUnlocked(id: string) { unlockedIds.add(id); viewOnlyIds.delete(id); }
/** Open a locked workspace read-only, without its password. */
export function markViewOnly(id: string) { if (!isUnlocked(id)) viewOnlyIds.add(id); }
/** Lock again: ends both full and view-only access. */
export function forgetUnlocked(id: string) { unlockedIds.delete(id); viewOnlyIds.delete(id); }
/** A workspace can be edited when it has no password or was unlocked on this page. */
export const canEnter = (ws: WorkspaceMeta) => !ws.lock || isUnlocked(ws.id);
export type WorkspaceAccess = "edit" | "view" | "none";
/** Edit (no lock or unlocked), view (opened view-only) or none (must ask for the password). */
export const accessOf = (ws: WorkspaceMeta): WorkspaceAccess => (canEnter(ws) ? "edit" : isViewOnly(ws.id) ? "view" : "none");

/** Deleting a workspace deletes every spreadsheet inside it. */
export async function deleteWorkspace(id: string): Promise<void> {
  const removed = await changeLibrary((lib) => {
    const gone = lib.spreadsheets.filter((s) => s.workspaceId === id);
    return {
      library: { workspaces: lib.workspaces.filter((w) => w.id !== id), spreadsheets: lib.spreadsheets.filter((s) => s.workspaceId !== id) },
      deletes: gone.flatMap((s) => DATA_KEYS.map((k) => dataKey(s.id, k))),
      result: gone.map((s) => s.id),
    };
  });
  removed.forEach((sid) => clearJournal(recoveryKey(sid)));
  forgetUnlocked(id);
}

/** New spreadsheet in a workspace, filed under the current month. */
export function createSpreadsheet(workspaceId: string, opts: { name?: string; data?: Partial<SpreadsheetData> } = {}): Promise<SpreadsheetMeta> {
  const now = Date.now();
  const sheet: SpreadsheetMeta = { id: uid(), workspaceId, name: cleanName(opts.name ?? "", DEFAULT_SPREADSHEET_NAME), category: monthCategory(now), createdAt: now };
  const puts: Record<string, unknown> = {};
  for (const key of DATA_KEYS) {
    const value = opts.data?.[key];
    if (value !== undefined) puts[dataKey(sheet.id, key)] = { value, savedAt: now };
  }
  return changeLibrary((lib) => {
    if (!lib.workspaces.some((w) => w.id === workspaceId)) throw new Error("Workspace not found");
    return { library: { ...lib, spreadsheets: [...lib.spreadsheets, sheet] }, puts, result: sheet };
  });
}

export function renameSpreadsheet(id: string, name: string): Promise<void> {
  return changeLibrary((lib) => ({
    library: { ...lib, spreadsheets: lib.spreadsheets.map((s) => (s.id === id ? { ...s, name: cleanName(name, s.name) } : s)) },
    result: undefined,
  }));
}

export function renameCategory(workspaceId: string, from: string, to: string): Promise<void> {
  return changeLibrary((lib) => ({ library: renameCategoryIn(lib, workspaceId, from, to), result: undefined }));
}

export async function deleteSpreadsheet(id: string): Promise<void> {
  await changeLibrary((lib) => ({
    library: { ...lib, spreadsheets: lib.spreadsheets.filter((s) => s.id !== id) },
    deletes: DATA_KEYS.map((k) => dataKey(id, k)),
    result: undefined,
  }));
  clearJournal(recoveryKey(id));
}

export type SpreadsheetSummary = { tabs: number; updatedAt?: number | undefined; preparedBy?: string | undefined };

/** Tab counts, last-saved times and Prepared by names for the workspace page. */
export function readSummaries(ids: string[]): Promise<Record<string, SpreadsheetSummary>> {
  return run("readonly", (store) => {
    const out: Record<string, SpreadsheetSummary> = {};
    for (const id of ids) {
      out[id] = { tabs: 0 };
      const req = store.get(dataKey(id, "document"));
      req.onsuccess = () => {
        const rec = req.result as { value?: WorkspaceDocument; savedAt?: number } | undefined;
        Object.assign(out[id]!, { tabs: Array.isArray(rec?.value?.styles) ? rec.value.styles.length : 0, updatedAt: rec?.savedAt });
      };
      const f = store.get(dataKey(id, "footer"));
      f.onsuccess = () => {
        const v = (f.result as { value?: Partial<FooterSignoff> } | undefined)?.value?.preparedBy;
        if (typeof v === "string") out[id]!.preparedBy = v;
      };
    }
    return () => out;
  });
}

/**
 * A workspace's footer sign-off. Workspaces saved before it moved here use the
 * names of their most recently saved spreadsheet, else the app defaults.
 */
export async function loadWorkspaceFooter(workspaceId: string): Promise<FooterSignoff> {
  const lib = await loadLibrary();
  const ws = lib.workspaces.find((w) => w.id === workspaceId);
  if (ws?.footer?.preparedBy.trim()) return ws.footer;
  const ids = lib.spreadsheets.filter((s) => s.workspaceId === workspaceId).map((s) => s.id);
  if (!ids.length) return ws?.footer ? { ...ws.footer } : { ...DEFAULT_FOOTER };
  const latest = await run("readonly", (store) => {
    let best: { value: unknown; savedAt: number } | undefined;
    for (const id of ids) {
      const req = store.get(dataKey(id, "footer"));
      req.onsuccess = () => { if (isEntry(req.result) && (!best || req.result.savedAt > best.savedAt)) best = req.result; };
    }
    return () => footerFrom(best?.value);
  });
  // A workspace without a default Prepared by adopts the name on its latest spreadsheet,
  // so a name typed for one spreadsheet is never asked for again.
  return ws?.footer ? { ...ws.footer, preparedBy: latest.preparedBy } : latest;
}

/** Set the workspace's default Prepared by: the sign-off name for its new and imported spreadsheets. */
export async function setWorkspacePreparedBy(id: string, preparedBy: string): Promise<FooterSignoff> {
  const next = { ...(await loadWorkspaceFooter(id)), preparedBy: preparedBy.replace(/\s+/g, " ").trim() };
  await setWorkspaceFooter(id, next);
  return next;
}

/** Save a workspace's footer sign-off (every spreadsheet in it shows and exports this chain). */
export function setWorkspaceFooter(id: string, footer: FooterSignoff): Promise<void> {
  const value = footerFrom(footer);
  return changeLibrary((lib) => ({
    library: { ...lib, workspaces: lib.workspaces.map((w) => (w.id === id ? { ...w, footer: value } : w)) },
    result: undefined,
  }));
}

/** Change who prepared one spreadsheet (kept in its own footer entry). */
export async function setSpreadsheetPreparedBy(id: string, preparedBy: string): Promise<void> {
  const cur = (await readEntries(id)).footer;
  const value: FooterSignoff = { ...footerFrom(cur?.value), preparedBy: preparedBy.replace(/\s+/g, " ").trim() };
  await writeEntries(id, { footer: { value, savedAt: Math.max(Date.now(), (cur?.savedAt ?? 0) + 1) } });
}

export type LoadedSpreadsheet = { data: Partial<SpreadsheetData>; savedAt: SavedTimes; recovered: boolean };

function unpack(entries: DataEntries): Omit<LoadedSpreadsheet, "recovered"> {
  const data: Partial<SpreadsheetData> = {};
  const savedAt: SavedTimes = {};
  for (const key of DATA_KEYS) {
    const rec = entries[key];
    if (!rec) continue;
    (data as Record<string, unknown>)[key] = rec.value;
    savedAt[key] = rec.savedAt;
  }
  return { data, savedAt };
}

/** Restore a spreadsheet's latest data: IndexedDB plus any newer entries from its recovery journal. */
export async function loadSpreadsheet(spreadsheetId: string): Promise<LoadedSpreadsheet> {
  let entries = await readEntries(spreadsheetId);
  const jKey = recoveryKey(spreadsheetId);
  const journal = readJournal(jKey);
  const newer = newerThan(journal, entries);
  const recovered = Object.keys(newer).length > 0;
  let committed = true;
  if (recovered) {
    entries = { ...entries, ...newer };
    // Keep the journal if this write fails so the next visit can try again.
    committed = await writeEntries(spreadsheetId, newer).then(() => true, () => false);
  }
  if (committed && Object.keys(journal).length) clearJournal(jKey);
  return { ...unpack(entries), recovered };
}

/** Entries saved by another tab (or session) after the times this tab knows about. */
export async function readNewerThan(spreadsheetId: string, known: SavedTimes): Promise<Omit<LoadedSpreadsheet, "recovered">> {
  const entries = await readEntries(spreadsheetId);
  const newer: DataEntries = {};
  for (const key of DATA_KEYS) {
    const rec = entries[key];
    if (rec && rec.savedAt > (known[key] ?? -1)) (newer as Record<string, unknown>)[key] = rec;
  }
  return unpack(newer);
}

export type SaveState = "saving" | "saved" | "error";

/** Debounced, ordered writer for one spreadsheet, with a synchronous unload journal. */
export class Autosaver {
  private pending: DataEntries = {};
  private unsaved: DataEntries = {};
  private timer: ReturnType<typeof setTimeout> | undefined;
  private chain: Promise<void> = Promise.resolve();
  readonly known: SavedTimes = {};

  constructor(readonly spreadsheetId: string, private opts: {
    delay?: number;
    write?: (entries: DataEntries) => Promise<void>;
    onState?: (state: SaveState, at?: number) => void;
  } = {}) {}

  get dirty() { return Object.keys(this.unsaved).length > 0; }

  /** Record what is already stored so tab-return refreshes can spot newer data. */
  markKnown(times: SavedTimes) { Object.assign(this.known, times); }

  /** Queue a value; it is written after the user pauses for `delay` ms. */
  queue<K extends DataKey>(key: K, value: SpreadsheetData[K]) {
    const rec = { value, savedAt: Math.max(Date.now(), (this.known[key] ?? 0) + 1) };
    (this.pending as Record<string, unknown>)[key] = rec;
    (this.unsaved as Record<string, unknown>)[key] = rec;
    this.opts.onState?.("saving");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.flush().catch(() => { /* state already reported */ }); }, this.opts.delay ?? SAVE_DELAY_MS);
  }

  /** Queue and write immediately (discrete actions such as settings). */
  saveNow<K extends DataKey>(key: K, value: SpreadsheetData[K]) {
    this.queue(key, value);
    return this.flush();
  }

  /** Start writing everything pending now; resolves when it is committed. */
  flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = undefined; }
    const batch = this.pending;
    if (!Object.keys(batch).length) return this.chain;
    this.pending = {};
    const write = this.opts.write ?? ((e: DataEntries) => writeEntries(this.spreadsheetId, e));
    const run = this.chain.then(() => write(batch)).then(() => {
      for (const key of DATA_KEYS) {
        const rec = batch[key];
        if (!rec) continue;
        this.known[key] = rec.savedAt;
        if (this.unsaved[key] === rec) delete this.unsaved[key];
      }
      if (!this.dirty) { clearJournal(recoveryKey(this.spreadsheetId)); this.opts.onState?.("saved", Date.now()); }
    }, (err: unknown) => {
      // Keep failed entries for the next attempt unless newer edits replaced them.
      for (const key of DATA_KEYS) {
        if (batch[key] && !this.pending[key]) (this.pending as Record<string, unknown>)[key] = batch[key];
      }
      this.opts.onState?.("error");
      throw err;
    });
    this.chain = run.catch(() => undefined);
    return run;
  }

  /** Synchronously copy uncommitted entries for recovery if the page is closing. */
  journal() {
    if (!this.dirty) return;
    const key = recoveryKey(this.spreadsheetId);
    try { localStorage.setItem(key, JSON.stringify({ ...readJournal(key), ...this.unsaved })); }
    catch { /* journal is best effort; IndexedDB flush is still attempted */ }
  }

  dispose() { if (this.timer) clearTimeout(this.timer); }
}

/** App-wide settings managed on the admin page: departments (with their catalogs) and the logo for every export. */
export type AdminSettings = { departments: Department[]; logo: string };
const ADMIN_DEPARTMENTS_KEY = "admin:departments";
const ADMIN_LOGO_KEY = "admin:logo";

export function loadAdminSettings(): Promise<AdminSettings> {
  return run("readonly", (store) => {
    const out: AdminSettings = { departments: readDepartments(undefined), logo: DEFAULT_LOGO };
    const d = store.get(ADMIN_DEPARTMENTS_KEY);
    d.onsuccess = () => { out.departments = readDepartments(d.result); };
    const l = store.get(ADMIN_LOGO_KEY);
    l.onsuccess = () => { if (typeof l.result === "string") out.logo = l.result; };
    return () => out;
  });
}

export function saveDepartments(departments: Department[]): Promise<void> {
  return run("readwrite", (store) => { store.put(departments, ADMIN_DEPARTMENTS_KEY); return () => undefined; });
}

/** A sheet used processes its department list doesn't have: queue them for the admin (read and write in one step). */
export function suggestProcesses(department: string | undefined, list: SuggestedProcess[]): Promise<number> {
  return run("readwrite", (store) => {
    let added = 0;
    const req = store.get(ADMIN_DEPARTMENTS_KEY);
    req.onsuccess = () => {
      const all = readDepartments(req.result);
      const d = departmentOf(all, department);
      if (!d) return;
      const next = addSuggestions(d, list);
      added = (next.suggested?.length ?? 0) - (d.suggested?.length ?? 0);
      if (added) store.put(all.map((x) => (x.id === d.id ? next : x)), ADMIN_DEPARTMENTS_KEY);
    };
    return () => added;
  });
}

export function saveGlobalLogo(logo: string): Promise<void> {
  return run("readwrite", (store) => { store.put(logo, ADMIN_LOGO_KEY); return () => undefined; });
}

/** Admin: retag a workspace with a department. */
export function setWorkspaceDepartment(id: string, department: string): Promise<void> {
  return changeLibrary((lib) => ({
    library: { ...lib, workspaces: lib.workspaces.map((w) => (w.id === id ? { ...w, department } : w)) },
    result: undefined,
  }));
}

// ---- Downtime Record: atomic IndexedDB snapshots with synchronous crash recovery ----
import { BUILDINGS, DEFAULT_LINE_CONFIG, processHistory, type DowntimeRecord, type DowntimeRow, type LineConfig } from "./downtime";
const DT_RECORDS = "downtime:records";
export const downtimeDraftKey = (week: string, building: string, line: string) => `downtime:draft:${week}_${building}_${line}`;
export const DOWNTIME_KEY = "downtime:state";
export const DOWNTIME_RECOVERY_KEY = "downtime:recovery";
export type DowntimeData = { records: DowntimeRecord[]; drafts: Record<string, DowntimeRow[]>; lines: LineConfig; processes: string[] };
type DowntimeEntry = { value: DowntimeData; savedAt: number };
function readJson<T>(k: string, fallback: T): T {
  try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function normalizeDowntime(data: DowntimeData): DowntimeData {
  const lines = { ...DEFAULT_LINE_CONFIG };
  const records = Array.isArray(data.records) ? data.records : [];
  const drafts = data.drafts ?? {};
  for (const b of BUILDINGS) {
    const count = data.lines?.[b];
    if (count && Number.isSafeInteger(count)) lines[b] = Math.max(lines[b], count);
    // Preserve previously audited lines even when the old app offered too many.
    for (const line of [...records.filter((r) => r.building === b).map((r) => r.line), ...Object.keys(drafts).map((k) => k.split("_").at(-1) ?? "")]) {
      if (line.startsWith(b) && /^\d+$/.test(line.slice(1))) lines[b] = Math.max(lines[b], Number(line.slice(1)));
    }
  }
  return { records, drafts, lines, processes: processHistory([...(data.processes ?? []), ...records.map((r) => r.process), ...Object.values(drafts).flat().map((r) => r.process)]) };
}
export async function loadDowntime(): Promise<DowntimeEntry> {
  const stored = await run("readonly", (store) => {
    let entry: DowntimeEntry | undefined;
    const req = store.get(DOWNTIME_KEY); req.onsuccess = () => { if (isEntry(req.result)) entry = req.result as DowntimeEntry; };
    return () => entry;
  });
  const journal = readJson<DowntimeEntry | null>(DOWNTIME_RECOVERY_KEY, null);
  let entry = journal && journal.savedAt > (stored?.savedAt ?? -1) ? journal : stored;
  const legacyKeys: string[] = [];
  if (!entry) {
    const drafts: Record<string, DowntimeRow[]> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith("downtime:draft:")) { drafts[key] = readJson(key, []); legacyKeys.push(key); }
    }
    entry = { savedAt: Date.now(), value: { records: readJson(DT_RECORDS, []), drafts, lines: { ...DEFAULT_LINE_CONFIG }, processes: [] } };
    legacyKeys.push(DT_RECORDS);
  }
  entry = { ...entry, value: normalizeDowntime(entry.value) };
  await writeDowntime(entry);
  legacyKeys.forEach(clearJournal);
  clearJournal(DOWNTIME_RECOVERY_KEY);
  return entry;
}
export function writeDowntime(entry: DowntimeEntry): Promise<void> {
  return run("readwrite", (store) => { store.put(entry, DOWNTIME_KEY); return () => undefined; });
}
export class DowntimeAutosaver {
  private pending: DowntimeEntry | undefined;
  private latest: DowntimeEntry | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private chain: Promise<void> = Promise.resolve();
  private clock = 0;
  constructor(private onState: (state: SaveState) => void, private write = writeDowntime) {}
  queue(value: DowntimeData) {
    this.clock = Math.max(Date.now(), this.clock + 1);
    this.latest = this.pending = { value, savedAt: this.clock };
    this.journal(); this.onState("saving");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush().catch(() => undefined); }, SAVE_DELAY_MS);
  }
  journal() {
    if (this.latest) { try { localStorage.setItem(DOWNTIME_RECOVERY_KEY, JSON.stringify(this.latest)); } catch { /* IndexedDB still attempted; failures reported by flush */ } }
  }
  flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = undefined; }
    const batch = this.pending;
    if (!batch) return this.chain;
    this.pending = undefined;
    const result = this.chain.then(() => this.write(batch)).then(() => {
      if (this.latest === batch) { this.latest = undefined; clearJournal(DOWNTIME_RECOVERY_KEY); this.onState("saved"); }
    }, (error: unknown) => {
      if (!this.pending && this.latest === batch) this.pending = batch;
      this.journal(); this.onState("error"); throw error;
    });
    this.chain = result.catch(() => undefined);
    return result;
  }
}
