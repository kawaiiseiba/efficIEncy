/** Downtime Record rules: categories, minutes (with lunch deduction), validation, summaries and CSV. */
export const CATEGORIES = ["INPUT", "QUALITY", "MACHINE", "MANPOWER", "SKILL", "CHANGE STYLE (NORMAL)", "CHANGE STYLE (TRANSFER)", "OTHERS"] as const;
export type Category = (typeof CATEGORIES)[number];
/** Number-key shortcut for the category row: 1 through 8 follow CATEGORIES order. */
export function categoryForShortcut(key: string): Category | null {
  return /^[1-8]$/.test(key) ? CATEGORIES[Number(key) - 1]! : null;
}
export const BUILDINGS = ["A", "B", "D", "E", "F"] as const;
export const WEEKS = ["WEEK 1", "WEEK 2", "WEEK 3", "WEEK 4", "WEEK 5"] as const;
export type Building = (typeof BUILDINGS)[number];
export type LineConfig = Record<Building, number>;
export const DEFAULT_LINE_CONFIG: LineConfig = { A: 22, B: 22, D: 18, E: 13, F: 5 };
export const LUNCH_START = 12 * 60;
export const LUNCH_END = 13 * 60;

/** Normalize compact date typing on blur. Two digits mean M/D; three digits prefer MM/D, then M/DD; four digits mean MMDD. */
export function normalizeDowntimeDateInput(input: string, year = new Date().getFullYear()): { iso: string; display: string } | null {
  const digits = input.replace(/\D/g, "");
  let month: number, day: number;
  if (digits.length === 2) {
    month = Number(digits[0]);
    day = Number(digits[1]);
  } else if (digits.length === 3) {
    const twoDigitMonth = Number(digits.slice(0, 2));
    if (twoDigitMonth >= 1 && twoDigitMonth <= 12) {
      month = twoDigitMonth;
      day = Number(digits[2]);
    } else {
      month = Number(digits[0]);
      day = Number(digits.slice(1));
    }
  } else if (digits.length === 4) {
    month = Number(digits.slice(0, 2));
    day = Number(digits.slice(2));
  } else {
    return null;
  }
  const maxDay = month >= 1 && month <= 12 ? new Date(year, month, 0).getDate() : 0;
  if (day < 1 || day > maxDay) return null;
  const mm = String(month).padStart(2, "0"), dd = String(day).padStart(2, "0");
  return { iso: `${year}-${mm}-${dd}`, display: `${mm}/${dd}` };
}

/** Normalize compact 24-hour typing on blur: a short valid hour means HH00. */
export function normalizeMilitaryTimeInput(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  let time: string;
  if (digits.length === 1) time = digits.padStart(2, "0") + "00";
  else if (digits.length === 2) {
    const hour = Number(digits);
    time = hour <= 23 ? digits + "00" : `0${digits[0]}0${digits[1]}`;
  } else if (digits.length === 3) time = digits.padStart(4, "0");
  else if (digits.length === 4) time = digits;
  else return null;
  return validMilitaryTime(time) ? time : null;
}

export const linesOf = (b: string, config: LineConfig = DEFAULT_LINE_CONFIG) => Array.from({ length: config[b as Building] ?? 0 }, (_, i) => `${b}${String(i + 1).padStart(2, "0")}`);
export function addBuildingLines(config: LineConfig, building: Building, count: number): LineConfig {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Enter a positive whole number of lines");
  return { ...config, [building]: config[building] + count };
}
export function processHistory(values: string[]): string[] {
  const unique = new Map<string, string>();
  for (const value of values) { const name = value.trim().replace(/\s+/g, " "); if (name) unique.set(name.toLocaleLowerCase(), name); }
  return [...unique.values()].sort((a, b) => a.localeCompare(b));
}

export type DowntimeRow = {
  id: string; date: string; category: Category | ""; from: string; to: string;
  cuttingDie: string; process: string; issue: string; signed: boolean;
};
export type DowntimeRecord = DowntimeRow & { week: string; building: string; line: string; minutes: number };

export const INPUT_COLUMNS = ["date", "from", "to", "signed"] as const;
export type InputColumn = (typeof INPUT_COLUMNS)[number];
export type InputCell = { row: number; col: InputColumn };

/** Keyboard-only encoding order. Moving beyond the first/last cell stays put for safety. */
export function nextInputCell(cell: InputCell, rowCount: number, direction: 1 | -1 = 1): InputCell | null {
  const index = INPUT_COLUMNS.indexOf(cell.col) + direction;
  if (index >= 0 && index < INPUT_COLUMNS.length) return { row: cell.row, col: INPUT_COLUMNS[index]! };
  const row = cell.row + direction;
  if (row < 0 || row >= rowCount) return null;
  return { row, col: direction === 1 ? "date" : "signed" };
}

/** INPUT, QUALITY and OTHERS need the cutting-die/process/issue popup and are the only Detailed Issue Summary categories; every other category encodes inline. */
export const ISSUE_CATEGORIES = ["INPUT", "QUALITY", "OTHERS"] as const;
export type IssueCategory = (typeof ISSUE_CATEGORIES)[number];
export const isIssueCategory = (category: Category | ""): category is IssueCategory =>
  (ISSUE_CATEGORIES as readonly string[]).includes(category);
export const categoryNeedsDetails = isIssueCategory;

/** Rows the Detailed Issue Summary shows and exports. */
export const issueRecords = (rs: DowntimeRecord[]) => rs.filter((r) => isIssueCategory(r.category));

export const validMilitaryTime = (t: string) => /^([01]\d|2[0-3])[0-5]\d$/.test(t);
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(2, 4));

/** Elapsed minutes between HHMM times, minus any overlap with the 12:00–13:00 lunch break; null when invalid. */
export function downtimeMinutes(from: string, to: string): number | null {
  if (!validMilitaryTime(from) || !validMilitaryTime(to)) return null;
  const s = toMin(from), e = toMin(to);
  if (e < s) return null;
  return e - s - Math.max(0, Math.min(e, LUNCH_END) - Math.max(s, LUNCH_START));
}

export const emptyRow = (id: string): DowntimeRow => ({ id, date: "", category: "", from: "", to: "", cuttingDie: "", process: "", issue: "", signed: false });
export const isBlankRow = (r: DowntimeRow) => !r.date && !r.category && !r.from && !r.to && !r.cuttingDie && !r.process && !r.issue;

/** Problem with a row before it can be saved, or null when it is complete. */
export function rowProblem(r: DowntimeRow): string | null {
  if (!r.date) return "Date is required";
  if (!r.category) return "Pick a category";
  if (!validMilitaryTime(r.from) || !validMilitaryTime(r.to)) return "Times must be HHMM (e.g. 0815)";
  if (downtimeMinutes(r.from, r.to) === null) return "Resolved time must be after detected time";
  if (categoryNeedsDetails(r.category) && !r.issue.trim()) return `Issue encountered is required for ${r.category}`;
  return null;
}

export type Filter = { from: string; to: string; building: string; line: string; category?: string };
export function filterRecords(rs: DowntimeRecord[], f: Filter) {
  return rs.filter((r) => (!f.from || r.date >= f.from) && (!f.to || r.date <= f.to) && (!f.building || r.building === f.building)
    && (!f.line || r.line === f.line) && (!f.category || r.category === f.category));
}

export function categoryTotals(rs: DowntimeRecord[]) {
  const t = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
  for (const r of rs) if (r.category) t[r.category] += r.minutes;
  return t;
}

/** Issues ranked by total minutes (same issue text, case-insensitive, is combined). */
export function topIssues(rs: DowntimeRecord[], n = 5) {
  const m = new Map<string, { issue: string; minutes: number }>();
  for (const r of rs) {
    const k = r.issue.trim().toUpperCase();
    if (!k) continue;
    const e = m.get(k) ?? { issue: r.issue.trim(), minutes: 0 };
    e.minutes += r.minutes; m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.minutes - a.minutes).slice(0, n);
}

export function datesBetween(from: string, to: string, max = 62) {
  const out: string[] = [];
  if (!from || !to) return out;
  const d = new Date(`${from}T00:00:00Z`), end = new Date(`${to}T00:00:00Z`);
  while (d <= end && out.length < max) { out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}

export const shortDate = (iso: string) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}` : "");

export function summaryLines(building: string, line: string, config: LineConfig = DEFAULT_LINE_CONFIG): string[] {
  if (line) return [line];
  if (building) return linesOf(building, config);
  return BUILDINGS.flatMap((b) => linesOf(b, config));
}

export type SummaryRow = { line: string; showLine: boolean; category: Category; byDate: Map<string, number> };

export function buildSummaryRows(lines: string[], records: DowntimeRecord[]): SummaryRow[] {
  const totals = new Map<string, Map<string, number>>();
  for (const r of records) {
    if (!r.category) continue;
    const key = `${r.line}|${r.category}`;
    const map = totals.get(key) ?? new Map<string, number>();
    map.set(r.date, (map.get(r.date) ?? 0) + r.minutes);
    totals.set(key, map);
  }
  const out: SummaryRow[] = [];
  for (const line of lines) {
    CATEGORIES.forEach((category, idx) => {
      out.push({ line, showLine: idx === 0, category, byDate: totals.get(`${line}|${category}`) ?? new Map() });
    });
  }
  return out;
}

export function toCsv(rows: (string | number)[][]) {
  return rows.map((r) => r.map((c) => { const s = String(c); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\n");
}
