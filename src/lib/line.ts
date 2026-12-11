export type Section = "inline" | "packing";

export interface Process {
  id: string;
  name: string;
  time: number; // process time (sec)
  pax: number;
  machine: string;
  qty: string;
  remark: string;
  lastUpdate: string; // ISO date
  /** UI-only removable badges (sole, fastening, locking); never exported to Excel. */
  tags?: ProcessTag[];
  /** Older single fastening badge; read through tagsOf. */
  tag?: string;
  /** Legacy metadata, ignored: shared operator tags never change Pax. */
  sharedPax?: number;
  sharedRemark?: string;
  basePax?: number;
  baseRemark?: string;
  baseLastUpdate?: string;
}

export type TagKind = "sole" | "fastening" | "locking";
/** A UI-only badge; `suffix` is the text it added to the process name, removed again with the badge. */
export interface ProcessTag { label: string; kind: TagKind; suffix?: string }

export interface Style {
  id: string;
  styleName: string;
  productionNo: string;
  mtl: string;
  image: string; // data URL
  docNo: string;
  revNo: string;
  revDate: string;
  preparedBy: string;
  reviewedBy: string;
  checkedBy: string;
  approvedBy: string;
  inline: Process[];
  packing: Process[];
  supports?: Support[];
  /** Custom sheet name typed by the user; blank keeps the automatic "MM-DD Style Name". */
  sheetName?: string;
  /** Construction and lock chosen when the sheet was set up; the lock enables Ctrl+click locking. */
  construction?: "strobel" | "bonding";
  fastening?: "lace" | "clamp" | "collar";
  /** Tucked out of the tab bar; still saved, exported and listed under All sheets. */
  hidden?: boolean;
  balanceMode?: "before" | "after";
  isBalanced?: boolean;
  /** Line-balance session: playing edits Pax, paused freezes, stopped is final and unlocks Compare. */
  balanceStatus?: BalanceStatus;
  /** Imported from a Line Balance-only workbook: no earlier Baseline values were included. */
  baselineMissing?: boolean;
}

export interface Support {
  id: string;
  hue: number;
  /** Original Excel colors, when imported; native supports use the hue palette. */
  fillArgb?: string;
  fontArgb?: string;
  before: Process[]; // selected processes prior to balancing
  /** Stable ids for the directional manpower movement represented by this group. */
  donors?: string[];
  receivers?: string[];
}

/**
 * Remove one process from a support group, restoring its original Pax. Shared
 * operators are removed together, even when older files put them in different
 * groups. Remaining groups rebalance from their original Pax; fewer than two
 * remaining processes dissolves the group. Omitting processId removes the whole
 * group (used for imported groups whose original manpower is the current Pax).
 */
export function unsupport(style: Style, supportId: string, processId?: string): Style {
  const target = style.supports?.find((x) => x.id === supportId);
  if (!target || (processId && !target.before.some((p) => p.id === processId))) return style;
  const all = [...style.inline, ...style.packing];
  const clicked = processId ? all.find((p) => p.id === processId) ?? target.before.find((p) => p.id === processId) : undefined;
  const shared = clicked ? sharedOperatorOf(clicked) : "";
  const removeIds = processId
    ? new Set(shared ? all.filter((p) => sharedOperatorOf(p) === shared).map((p) => p.id) : [processId])
    : new Set(target.before.map((p) => p.id));
  const affected = (style.supports ?? []).filter((sp) => sp.before.some((p) => removeIds.has(p.id)));
  if (!affected.length) return style;

  const originals = new Map(affected.flatMap((sp) => sp.before).map((p) => [p.id, p]));
  const supports: Support[] = [];
  const rebalance: Support[] = [];
  for (const sp of style.supports ?? []) {
    if (!affected.includes(sp)) { supports.push(sp); continue; }
    const before = sp.before.filter((p) => !removeIds.has(p.id));
    if (before.length < 2) continue;
    const next = { ...sp, before };
    supports.push(next);
    rebalance.push(next);
  }

  let rows = all.map((p) => {
    const original = originals.get(p.id);
    return original ? { ...p, pax: original.pax, remark: remarkTextOf(p) } : p;
  });
  for (const sp of rebalance) {
    const ids = sp.before.map((p) => p.id);
    rows = balanceGroup(rows, ids);
  }
  const updated = supports.map((sp) => rebalance.includes(sp) ? withSupportMovement(sp, rows) : sp);
  return { ...style, inline: rows.slice(0, style.inline.length), packing: rows.slice(style.inline.length), supports: updated };
}

/** Hue of the most recent support covering this process, or null when unsupported. */
export function supportHue(style: Style, processId: string): number | null {
  const sp = (style.supports ?? []).filter((x) => x.before.some((b) => b.id === processId)).pop();
  return sp ? sp.hue : null;
}

/** Latest support determines both the original imported color and the native hue. */
export function supportOf(style: Style, processId: string): Support | undefined {
  return (style.supports ?? []).filter((sp) => sp.before.some((p) => p.id === processId)).pop();
}

export type SupportMovement = { support: Support; donors: Process[]; receivers: Process[]; balancedWith: Process[] };

function movementOf(support: Support, rows: Process[]): Omit<SupportMovement, "support"> {
  const snapshots = new Map(support.before.map((p) => [p.id, p]));
  const members = rows.filter((p) => snapshots.has(p.id));
  const donors = support.donors
    ? members.filter((p) => support.donors!.includes(p.id))
    : members.filter((p) => p.pax < (snapshots.get(p.id)?.pax ?? p.pax) - 0.00005);
  const receivers = support.receivers
    ? members.filter((p) => support.receivers!.includes(p.id))
    : members.filter((p) => p.pax > (snapshots.get(p.id)?.pax ?? p.pax) + 0.00005);
  const moved = new Set([...donors, ...receivers].map((p) => p.id));
  return { donors, receivers, balancedWith: members.filter((p) => !moved.has(p.id)) };
}

/** Current directional support roles for the group(s) containing one process. */
export function supportMovementsOf(style: Style, processId: string): SupportMovement[] {
  const rows = [...style.inline, ...style.packing];
  return (style.supports ?? [])
    .filter((sp) => sp.before.some((p) => p.id === processId))
    .map((support) => ({ support, ...movementOf(support, rows) }));
}

export function supportColors(sp: Support): { background: string; color: string } {
  return {
    background: sp.fillArgb ? `#${sp.fillArgb.slice(2)}` : `hsl(${sp.hue} 75% 85%)`,
    color: sp.fontArgb ? `#${sp.fontArgb.slice(2)}` : `hsl(${sp.hue} 60% 20%)`,
  };
}

/** Pick a hue at least far from every hue already used (golden-angle fallback). */
export function distinctHue(used: number[]): number {
  let best = 0, bestGap = -1;
  for (let h = 0; h < 360; h += 5) {
    const gap = used.length ? Math.min(...used.map((u) => { const d = Math.abs(h - u) % 360; return Math.min(d, 360 - d); })) : 360;
    if (gap > bestGap + 0.001 || (gap === bestGap && Math.random() < 0.3)) { best = h; bestGap = gap; }
  }
  return best;
}

export const ALLOWANCE = 1.1;

export const uid = () => Math.random().toString(36).slice(2, 10);
/** Today's calendar date in the user's own timezone (YYYY-MM-DD). */
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function newProcess(partial: Partial<Process> = {}): Process {
  return {
    id: uid(),
    name: "",
    time: 0,
    pax: 0,
    machine: "MANUAL",
    qty: "",
    remark: "",
    lastUpdate: today(),
    ...partial,
  };
}

export function newStyle(n = 1): Style {
  return {
    id: uid(),
    styleName: `New Style ${n}`,
    productionNo: "",
    mtl: "",
    image: "",
    docNo: "",
    revNo: "",
    revDate: today(),
    preparedBy: "",
    reviewedBy: "CHRISTIAN KLEIN LABANDELO (IE STAFF)",
    checkedBy: "BEYOND HUANG (IE SPECIALIST)",
    approvedBy: "RHANDIE MILO (IE MANAGER / ASSEMBLY MANAGER)",
    inline: [],
    packing: [],
  };
}

export const standardTime = (p: Pick<Process, "time">) => (p.time || 0) * ALLOWANCE;

export const hourlyOutput = (p: Pick<Process, "time" | "pax">) => {
  const st = standardTime(p);
  return st > 0 && p.pax > 0 ? (3600 / st) * p.pax : 0;
};

export interface Metrics {
  target: number;
  totalST: number;
  manpower: number;
  upph: number;
  smv: number;
  bottleneck: number;
  flow: number;
  lineBalance: number; // 0..1
}

export function computeMetrics(processes: Process[]): Metrics {
  const valid = processes.filter((p) => standardTime(p) > 0);
  const outputs = valid.map(hourlyOutput).filter((h) => h > 0);
  const target = outputs.length ? Math.min(...outputs) : 0;
  const totalST = processes.reduce((s, p) => s + standardTime(p), 0);
  const manpower = processes.reduce((s, p) => s + (p.pax || 0), 0);
  const upph = manpower > 0 ? target / manpower : 0;
  const smv = target > 0 ? (60 / target) * manpower : 0;
  const bottleneck = target > 0 ? 3600 / target : 0;
  const flow = bottleneck * manpower;
  const lineBalance = flow > 0 ? totalST / flow : 0;
  return { target, totalST, manpower, upph, smv, bottleneck, flow, lineBalance };
}

/** Manpower for display: whole numbers without decimals (32), otherwise up to 4 decimals without trailing zeros (32.5). */
export function formatPax(n: number): string {
  if (!Number.isFinite(n)) return "-";
  const r = Math.round(n * 10_000) / 10_000;
  return Number.isInteger(r) ? String(r) : r.toFixed(4).replace(/0+$/, "");
}

export const loading = (p: Process, target: number) => {
  const h = hourlyOutput(p);
  return h > 0 ? target / h : 0;
};

/** Use the same sheet-wide bottleneck tolerance in the grid and workbook export. */
export function bottleneckProcessIds(style: Pick<Style, "inline" | "packing">): Set<string> {
  const processes = [...style.inline, ...style.packing];
  const { target } = computeMetrics(processes);
  return new Set(processes.filter((p) => target > 0 && Math.abs(hourlyOutput(p) - target) < 0.5).map((p) => p.id));
}

const r4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Remark prefix used for shared-operator annotations. */
export const SHARED_PREFIX = "1 OPERATOR ON PROCESS";
/** Remark prefix used for support (balance) annotations. */
const SUPPORT_PREFIX = "SUPPORTED ON PROCESS";

/** Cut text out of a remark, tidying the " | " separators around it. */
function cutRemark(remark: string, start: number, end: number): string {
  const before = remark.slice(0, start).replace(/\s*\|\s*$/, "").trimEnd();
  const after = remark.slice(end).replace(/^\s*\|\s*/, "").trimStart();
  return before && after ? `${before} | ${after}` : `${before}${after}`.trim();
}

/** Remove one exact note from a remark, leaving any other note intact. */
export function withoutRemarkText(remark: string, text: string): string {
  const i = text ? remark.indexOf(text) : -1;
  return i < 0 ? remark : cutRemark(remark, i, i + text.length);
}

/** Remove every note that starts with this prefix, e.g. an older support note. */
function withoutRemarkNote(remark: string, prefix: string): string {
  let out = remark;
  for (let i = out.indexOf(prefix); i >= 0; i = out.indexOf(prefix)) {
    const end = out.indexOf(" | ", i);
    out = cutRemark(out, i, end < 0 ? out.length : end);
  }
  return out;
}

/** Editable user-authored remark, excluding legacy annotations now shown as separate badges. */
export function remarkTextOf(p: Pick<Process, "remark">): string {
  return withoutRemarkNote(withoutRemarkNote(p.remark, SHARED_PREFIX), SUPPORT_PREFIX);
}

/** Add one exact note to a remark without ever writing it twice. */
export function withRemarkText(remark: string, text: string): string {
  const base = withoutRemarkText(remark, text);
  return base ? `${base} | ${text}` : text;
}

/** Shared operator is metadata only: it never changes manpower or user-authored remarks. */
export function markSharedOperator(all: Process[], selectedIds: string[], numberOf: (id: string) => number): Process[] {
  const selected = all.filter((p) => selectedIds.includes(p.id));
  if (selected.length !== 2) return all;
  const selectedSet = new Set(selected.map((p) => p.id));
  const wouldExtendExistingPair = selected.some((p) => {
    const shared = sharedOperatorOf(p);
    return shared && all.some((partner) => sharedOperatorOf(partner) === shared && !selectedSet.has(partner.id));
  });
  if (wouldExtendExistingPair) return all;
  const remark = `${SHARED_PREFIX} ${selected.map((p) => `#${numberOf(p.id)}`).join(" & ")}`;
  return all.map((p) => {
    if (!selectedIds.includes(p.id)) return p;
    return { ...p, sharedRemark: remark, remark: remarkTextOf(p) };
  });
}

/**
 * Redistributes the combined pax of the selected processes so each one reaches
 * the same (or closest possible) hourly output. Pax is rounded to 4 decimals and
 * the total pax of the group is preserved. Directional relationships are kept
 * in the support group metadata rather than mixed into editable remarks.
 */
export function balanceGroup(all: Process[], selectedIds: string[]): Process[] {
  const sel = all.filter((p) => selectedIds.includes(p.id) && standardTime(p) > 0);
  if (sel.length < 2) return all;
  const total = r4(sel.reduce((s, p) => s + p.pax, 0));
  const sumST = sel.reduce((s, p) => s + standardTime(p), 0);
  const next = new Map<string, number>();
  sel.forEach((p) => next.set(p.id, r4((total * standardTime(p)) / sumST)));
  const diff = r4(total - [...next.values()].reduce((a, b) => a + b, 0));
  if (diff !== 0) {
    const biggest = sel.reduce((a, b) => (standardTime(a) >= standardTime(b) ? a : b));
    next.set(biggest.id, r4((next.get(biggest.id) ?? 0) + diff));
  }
  const d = today();
  return all.map((p) => {
    const pax = next.get(p.id);
    if (pax === undefined) return p;
    return {
      ...p,
      pax,
      lastUpdate: pax !== p.pax ? d : p.lastUpdate,
      remark: remarkTextOf(p),
    };
  });
}

function withSupportMovement(support: Support, rows: Process[]): Support {
  const snapshots = new Map(support.before.map((p) => [p.id, p]));
  const members = rows.filter((p) => snapshots.has(p.id));
  return {
    ...support,
    donors: members.filter((p) => p.pax < (snapshots.get(p.id)?.pax ?? p.pax) - 0.00005).map((p) => p.id),
    receivers: members.filter((p) => p.pax > (snapshots.get(p.id)?.pax ?? p.pax) + 0.00005).map((p) => p.id),
  };
}

/** The tag text itself, or the same note left inside the remark by older files. */
function noteOf(remark: string, prefix: string): string {
  const i = remark.indexOf(prefix);
  if (i < 0) return "";
  const end = remark.indexOf(" | ", i);
  return (end < 0 ? remark.slice(i) : remark.slice(i, end)).trim();
}

export const sharedOperatorOf = (p: Process) => p.sharedRemark ?? noteOf(p.remark, SHARED_PREFIX);

/** Recompose compatibility annotations only for a workbook's visible Remarks column. */
export function workbookRemarkOf(style: Style, process: Process): string {
  const all = [...style.inline, ...style.packing];
  const numberOf = (p: Process) => all.findIndex((x) => x.id === p.id) + 1;
  const notes = [remarkTextOf(process)];
  const shared = sharedOperatorOf(process);
  if (shared) {
    const partners = all.filter((p) => sharedOperatorOf(p) === shared);
    notes.push(`${SHARED_PREFIX} ${partners.map((p) => `#${numberOf(p)}`).join(" & ")}`);
  }
  for (const movement of supportMovementsOf(style, process.id)) {
    if (movement.donors.some((p) => p.id === process.id) && movement.receivers.length) {
      notes.push(`${SUPPORT_PREFIX} ${movement.receivers.map((p) => `#${numberOf(p)}`).join(" & ")}`);
    }
  }
  return notes.filter(Boolean).join(" | ");
}

/** Remove only the tag (including legacy annotations), never restoring or dividing Pax. */
export function clearSharedOperator(all: Process[], remark: string): Process[] {
  return all.map((p) => {
    if (sharedOperatorOf(p) !== remark) return p;
    const { sharedPax: _legacy, sharedRemark: _shared, ...rest } = p;
    return { ...rest, remark: remarkTextOf(p) };
  });
}

/** Project either view from the same rows; only manpower and balancing annotations differ. */
export type BalanceStatus = "playing" | "paused" | "stopped";
/** Session status of a sheet in Line Balance mode (legacy sheets read as paused). */
export function balanceStatusOf(style: Style): BalanceStatus | undefined {
  return style.balanceMode ? style.balanceStatus ?? "paused" : undefined;
}
/** Shared-operator tags can change only during an active Line Balance session. */
export function canEditSharedOperators(style: Style): boolean {
  return style.balanceMode === "after" && balanceStatusOf(style) === "playing";
}
/** Leaving a sheet (tab switch, hide, close, reload) pauses a running session. */
export function pauseBalance(style: Style): Style {
  return style.balanceStatus === "playing" ? { ...style, balanceStatus: "paused" } : style;
}
/** Compare is offered only after a session is stopped. */
export function canCompare(style: Style): boolean {
  return !!style.balanceMode && style.balanceStatus === "stopped";
}

export function sheetView(style: Style, mode = style.balanceMode ?? "before"): Style {
  if (mode === "after" || !style.balanceMode) return style;
  const before = (rows: Process[]) => rows.map((p) => ({ ...p, pax: p.basePax ?? p.pax, remark: p.baseRemark ?? p.remark, lastUpdate: p.baseLastUpdate ?? p.lastUpdate }));
  return { ...style, inline: before(style.inline), packing: before(style.packing), supports: [] };
}

export function canLineBalance(style: Style): boolean {
  const base = sheetView(style, "before");
  const rows = [...base.inline, ...base.packing];
  return rows.length > 0 && rows.every((p) => Number.isFinite(p.time) && p.time > 0 && Number.isFinite(p.pax) && p.pax > 0);
}

export function enableLineBalance(style: Style): Style {
  if (!canLineBalance(style)) return style;
  if (style.balanceMode) return { ...style, balanceMode: "after" };
  const capture = (rows: Process[]) => rows.map((p) => ({ ...p, basePax: p.pax, baseRemark: p.remark, baseLastUpdate: p.lastUpdate }));
  return { ...style, balanceMode: "after", inline: capture(style.inline), packing: capture(style.packing), supports: [] };
}

/** Balancing is gated here as well as in the UI; comparison becomes available only after success. */
export function balanceSheet(style: Style, selectedIds: string[]): Style {
  if (style.balanceMode !== "after" || !canLineBalance(style) || (style.balanceStatus && style.balanceStatus !== "playing")) return style;
  const all = [...style.inline, ...style.packing];
  const selected = all.filter((p) => selectedIds.includes(p.id));
  if (selected.length < 2) return style;

  // A selection touching an existing group joins that whole group. Restore the
  // original snapshots first so repeated balancing never stacks or double-supports.
  const touched = (style.supports ?? []).filter((sp) => sp.before.some((p) => selectedIds.includes(p.id)));
  const ids = new Set(selectedIds);
  touched.forEach((sp) => sp.before.forEach((p) => ids.add(p.id)));
  const originals = new Map(touched.flatMap((sp) => sp.before).map((p) => [p.id, p]));
  const reset = all.map((p) => {
    const original = originals.get(p.id);
    return original ? { ...p, pax: original.pax, remark: remarkTextOf(p) } : p;
  });
  const before = reset.filter((p) => ids.has(p.id)).map((p) => ({ ...p, remark: remarkTextOf(p) }));
  const untouched = (style.supports ?? []).filter((sp) => !touched.includes(sp));
  const out = balanceGroup(reset, [...ids]);
  const support = withSupportMovement({ id: uid(), hue: distinctHue(untouched.map((sp) => sp.hue)), before }, out);
  return { ...style, isBalanced: true, inline: out.slice(0, style.inline.length), packing: out.slice(style.inline.length),
    supports: [...untouched, support] };
}

/** Baseline edits replay saved balancing groups against the new shared process data. */
export function synchronizeBaseline(current: Style, edited: Style): Style {
  if (current.balanceMode !== "before") return edited;
  const capture = (rows: Process[]) => rows.map((p) => ({ ...p, basePax: p.pax, baseRemark: p.remark, baseLastUpdate: p.lastUpdate }));
  const inline = capture(edited.inline), packing = capture(edited.packing);
  let all: Process[] = [...inline, ...packing];
  const supports: Support[] = [];
  for (const sp of current.supports ?? []) {
    const ids = sp.before.map((p) => p.id);
    const before = all.filter((p) => ids.includes(p.id));
    if (before.length < 2) continue;
    all = balanceGroup(all, ids);
    supports.push(withSupportMovement({ ...sp, before }, all));
  }
  return { ...edited, balanceMode: "before", supports, inline: all.slice(0, inline.length), packing: all.slice(inline.length) };
}

/** Simple mutually exclusive workload groups, relative to the current line pace. */
export function workloadHealth(style: Style) {
  const all = [...style.inline, ...style.packing];
  const { target } = computeMetrics(all);
  const valid = all.filter((p) => hourlyOutput(p) > 0);
  const bottlenecks = valid.filter((p) => loading(p, target) >= 0.995);
  const balanced = valid.filter((p) => loading(p, target) >= 0.8 && loading(p, target) < 0.995);
  const light = valid.filter((p) => loading(p, target) < 0.8);
  const cycles = valid.map((p) => standardTime(p) / p.pax);
  return { bottlenecks, balanced, light, fastest: cycles.length ? Math.min(...cycles) : 0, slowest: cycles.length ? Math.max(...cycles) : 0 };
}

/** A process's badges, including the older single fastening badge. */
export const tagsOf = (p: Pick<Process, "tags" | "tag">): ProcessTag[] => p.tags ?? (p.tag ? [{ label: p.tag, kind: "fastening" }] : []);

/** "Lasting" + "with Collar" → "Lasting with Collar"; blank text leaves the name alone. */
export const appendText = (name: string, text: string) => (text.trim() ? `${name.trim()} ${text.trim()}` : name);

/** Take text added by a badge back out of a name (last occurrence, wherever later text moved it). */
export function stripText(name: string, text: string): string {
  const t = text.trim();
  if (!t) return name;
  const i = name.lastIndexOf(` ${t}`);
  return i < 0 ? name : `${name.slice(0, i)}${name.slice(i + t.length + 1)}`;
}

const withTags = (p: Process, tags: ProcessTag[]): Process => {
  const { tag: _old, tags: _list, ...rest } = p;
  return tags.length ? { ...rest, tags } : rest;
};

/** Remove one badge and the text it added. `fallbackSuffix` covers older badges that did not record their text. */
export function removeTag(p: Process, index: number, fallbackSuffix = ""): Process {
  const list = tagsOf(p);
  const t = list[index];
  if (!t) return p;
  return { ...withTags(p, list.filter((_, i) => i !== index)), name: stripText(p.name, t.suffix ?? fallbackSuffix) };
}

/** Ctrl+click locking: add the locking badge and its text, or take both off when already there. */
export function toggleLocking(p: Process, lock: { tag: string; suffix: string }): Process {
  const list = tagsOf(p);
  const at = list.findIndex((t) => t.kind === "locking");
  if (at >= 0) return removeTag(p, at);
  const suffix = lock.suffix.trim();
  return { ...withTags(p, [...list, { label: lock.tag, kind: "locking", ...(suffix ? { suffix } : {}) }]), name: appendText(p.name, suffix) };
}

/** Sheet names in the app may be up to 64 characters; Excel tabs are limited to 31. */
export const SHEET_NAME_MAX = 64;
export const EXCEL_SHEET_MAX = 31;
/** Strip characters Excel forbids (\ / ? * [ ] :), collapse spaces and cap the length. */
export function cleanSheetName(name: string, max = SHEET_NAME_MAX): string {
  return name.replace(/[\\/?*[\]:]/g, "").replace(/\s+/g, " ").trim().slice(0, max).trim();
}

/** Automatic sheet name: "MM-DD Style Name" from the Rev. Date (today when empty or invalid). */
export function autoSheetName(style: Pick<Style, "styleName" | "revDate">): string {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(style.revDate || "") ?? /^\d{4}-(\d{2})-(\d{2})/.exec(today())!;
  return cleanSheetName(`${m[1]}-${m[2]} ${style.styleName || "Untitled"}`);
}

/** The sheet name in use: a custom name locks it; blank means automatic. */
export function sheetNameOf(style: Pick<Style, "styleName" | "revDate" | "sheetName">): string {
  const custom = cleanSheetName(style.sheetName ?? "");
  return custom || autoSheetName(style);
}

/** A sheet name free of clashes among `taken`: "Name", then "Name (2)", "Name (3)"… within `max` characters. */
export function uniqueSheetName(name: string, taken: Set<string>, max = SHEET_NAME_MAX): string {
  // Excel treats sheet names as case-insensitive, so "Air Max" clashes with "air max".
  const used = [...taken].map((t) => t.toLowerCase());
  const has = (n: string) => used.includes(n.toLowerCase());
  const base = cleanSheetName(name, max) || "Sheet";
  if (!has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const cand = cleanSheetName(`${base.slice(0, max - suffix.length)}${suffix}`, max);
    if (!has(cand)) return cand;
  }
}

/**
 * Copy a sheet for what-if testing: fresh ids for the sheet and every process,
 * support groups remapped to the copied processes, and a numbered sheet name
 * ("Name (2)") that is unique among the existing tabs.
 */
export function duplicateStyle(style: Style, takenNames: Iterable<string>): Style {
  const ids = new Map<string, string>();
  const idFor = (old: string) => { if (!ids.has(old)) ids.set(old, uid()); return ids.get(old)!; };
  const copy = (l: Process[]) => l.map((p) => ({ ...p, id: idFor(p.id) }));
  return {
    ...style,
    id: uid(),
    inline: copy(style.inline),
    packing: copy(style.packing),
    ...(style.supports && { supports: style.supports.map((sp) => ({ ...sp, id: uid(), before: copy(sp.before) })) }),
    // Copying "Name (2)" numbers from "Name" again ("Name (3)"), never "Name (2) (2)".
    sheetName: uniqueSheetName(sheetNameOf(style).replace(/ \(\d+\)$/, ""), new Set(takenNames)),
  };
}

/** Move one process to a new position inside its own section; other rows keep their order. */
export function moveProcess(style: Style, section: Section, id: string, toIndex: number): Style {
  const list = [...style[section]];
  const from = list.findIndex((p) => p.id === id);
  if (from < 0) return style;
  const to = Math.max(0, Math.min(list.length - 1, toIndex));
  if (to === from) return style;
  const [p] = list.splice(from, 1);
  list.splice(to, 0, p!);
  return { ...style, [section]: list };
}

/** Move one sheet tab to a new position; the other tabs keep their order. */
export function moveSheet(styles: Style[], id: string, toIndex: number): Style[] {
  const from = styles.findIndex((s) => s.id === id);
  if (from < 0) return styles;
  const to = Math.max(0, Math.min(styles.length - 1, toIndex));
  if (to === from) return styles;
  const list = [...styles];
  const [s] = list.splice(from, 1);
  list.splice(to, 0, s!);
  return list;
}

/** Hide or show a sheet tab. The last visible sheet can't be hidden (the same array comes back). */
export function setSheetHidden(styles: Style[], id: string, hidden: boolean): Style[] {
  const target = styles.find((s) => s.id === id);
  if (!target || !!target.hidden === hidden) return styles;
  if (hidden && !styles.some((s) => s.id !== id && !s.hidden)) return styles;
  return styles.map((s) => {
    if (s.id !== id) return s;
    const { hidden: _h, ...rest } = s;
    return hidden ? { ...rest, hidden: true } : rest;
  });
}

/** The sheet to open when `id` is hidden or deleted: the closest visible neighbour (right first), else any other sheet. */
export function nearestVisible(styles: Style[], id: string): string {
  const i = styles.findIndex((s) => s.id === id);
  for (let d = 1; d < styles.length; d++) {
    for (const j of [i + d, i - d]) {
      const s = styles[j];
      if (s && s.id !== id && !s.hidden) return s.id;
    }
  }
  return styles.find((s) => s.id !== id)?.id ?? "";
}

const restoreBase = (rows: Process[]) => rows.map((p) => ({ ...p, pax: p.basePax ?? p.pax, remark: p.baseRemark ?? p.remark, lastUpdate: p.baseLastUpdate ?? p.lastUpdate }));
/** Revert: balanced Pax and support groups return to baseline; the session stays, paused. */
export function revertBalance(style: Style): Style {
  if (!style.balanceMode || style.baselineMissing) return style;
  return { ...style, balanceMode: "after", balanceStatus: "paused", isBalanced: false, inline: restoreBase(style.inline), packing: restoreBase(style.packing), supports: [] };
}
/** Delete: remove the line balance entirely and return to an ordinary baseline sheet. */
export function deleteBalance(style: Style): Style {
  if (!style.balanceMode || style.baselineMissing) return style;
  const strip = (rows: Process[]) => restoreBase(rows).map(({ basePax: _a, baseRemark: _b, baseLastUpdate: _c, ...p }) => p as Process);
  const { balanceMode: _m, balanceStatus: _s, isBalanced: _i, ...rest } = style;
  return { ...rest, inline: strip(style.inline), packing: strip(style.packing), supports: [] } as Style;
}
