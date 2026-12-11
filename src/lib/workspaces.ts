/**
 * Pure workspace/spreadsheet library rules (no storage): month categories,
 * grouping, naming and membership. src/lib/storage.ts persists the result.
 */
import { readLock, type WorkspaceLock } from "./workspace-lock";
import { footerFrom, type FooterSignoff } from "./footer-signoff";

/** `footer`: the workspace's sign-off chain; each spreadsheet only adds its own Prepared by. */
export type WorkspaceMeta = { id: string; name: string; createdAt: number; lock?: WorkspaceLock; department?: string; footer?: FooterSignoff };
export type SpreadsheetMeta = { id: string; workspaceId: string; name: string; category: string; createdAt: number };
export type Library = { workspaces: WorkspaceMeta[]; spreadsheets: SpreadsheetMeta[] };

export const NAME_MAX = 80;
export const DEFAULT_WORKSPACE_NAME = "My Workspace";
export const DEFAULT_SPREADSHEET_NAME = "Line Balance";

export const emptyLibrary = (): Library => ({ workspaces: [], spreadsheets: [] });

/** Category a spreadsheet starts in: the month it was created or imported, e.g. "November 2026". */
export function monthCategory(at: number | Date = Date.now()): string {
  return new Date(at).toLocaleString("en-US", { month: "long", year: "numeric" });
}

/** Trim and collapse spaces; empty names fall back. */
export function cleanName(name: string, fallback: string, max = NAME_MAX): string {
  const v = name.replace(/\s+/g, " ").trim().slice(0, max).trim();
  return v || fallback;
}

/** Spreadsheet name from an imported file name ("Line 3.xlsx" → "Line 3"). */
export function nameFromFile(fileName: string): string {
  return cleanName(fileName.replace(/\.[^.]+$/, "").replace(/[_]+/g, " "), DEFAULT_SPREADSHEET_NAME);
}

export function spreadsheetsOf(lib: Library, workspaceId: string): SpreadsheetMeta[] {
  return lib.spreadsheets.filter((s) => s.workspaceId === workspaceId);
}

/** A spreadsheet is only reachable through the workspace that owns it. */
export function findSpreadsheet(lib: Library, workspaceId: string, spreadsheetId: string): SpreadsheetMeta | undefined {
  return lib.spreadsheets.find((s) => s.id === spreadsheetId && s.workspaceId === workspaceId);
}

/** Groups, newest activity first; spreadsheets inside a group newest first. */
export function groupByCategory(sheets: SpreadsheetMeta[]): { category: string; sheets: SpreadsheetMeta[] }[] {
  const groups = new Map<string, SpreadsheetMeta[]>();
  for (const s of [...sheets].sort((a, b) => b.createdAt - a.createdAt)) {
    const list = groups.get(s.category) ?? [];
    list.push(s);
    groups.set(s.category, list);
  }
  return [...groups].map(([category, list]) => ({ category, sheets: list }));
}

/** Renaming a category renames it for every spreadsheet in that workspace only. */
export function renameCategoryIn(lib: Library, workspaceId: string, from: string, to: string): Library {
  const next = cleanName(to, from);
  return {
    ...lib,
    spreadsheets: lib.spreadsheets.map((s) => (s.workspaceId === workspaceId && s.category === from ? { ...s, category: next } : s)),
  };
}

export function readLibrary(raw: unknown): Library {
  const r = (raw ?? {}) as Partial<Library>;
  const workspaces = Array.isArray(r.workspaces)
    ? r.workspaces.filter((w): w is WorkspaceMeta => !!w && typeof w.id === "string").map((w) => {
        const lock = readLock(w.lock);
        return { id: w.id, name: String(w.name ?? DEFAULT_WORKSPACE_NAME), createdAt: Number(w.createdAt) || 0, ...(lock ? { lock } : {}), ...(typeof w.department === "string" && w.department ? { department: w.department } : {}), ...(w.footer && typeof w.footer === "object" ? { footer: footerFrom(w.footer) } : {}) };
      })
    : [];
  const ids = new Set(workspaces.map((w) => w.id));
  const spreadsheets = Array.isArray(r.spreadsheets)
    ? r.spreadsheets.filter((s): s is SpreadsheetMeta => !!s && typeof s.id === "string" && ids.has(s.workspaceId)).map((s) => ({
        id: s.id, workspaceId: s.workspaceId, name: String(s.name ?? DEFAULT_SPREADSHEET_NAME),
        category: String(s.category || monthCategory(Number(s.createdAt) || Date.now())), createdAt: Number(s.createdAt) || 0,
      }))
    : [];
  return { workspaces, spreadsheets };
}

/** True when another workspace already uses this name (trimmed, case-insensitive). */
export function isDuplicateWorkspaceName(workspaces: { id: string; name: string }[], name: string, excludeId?: string): boolean {
  const key = name.trim().toLowerCase();
  return !!key && workspaces.some((w) => w.id !== excludeId && w.name.trim().toLowerCase() === key);
}

/** The first free default name ("My Workspace", "My Workspace 2", …) for a workspace started in one click. */
export function uniqueWorkspaceName(workspaces: { id: string; name: string }[], base = DEFAULT_WORKSPACE_NAME): string {
  if (!isDuplicateWorkspaceName(workspaces, base)) return base;
  for (let n = 2; ; n++) {
    const name = `${base} ${n}`;
    if (!isDuplicateWorkspaceName(workspaces, name)) return name;
  }
}
