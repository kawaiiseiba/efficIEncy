import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Download, Plus, Save, Trash2, X, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  BUILDINGS, DEFAULT_LINE_CONFIG, CATEGORIES, ISSUE_CATEGORIES, WEEKS, addBuildingLines, processHistory, buildSummaryRows, categoryForShortcut, categoryNeedsDetails, categoryTotals, datesBetween, downtimeMinutes, emptyRow, filterRecords, isBlankRow, issueRecords, linesOf,
  nextInputCell, normalizeDowntimeDateInput, normalizeMilitaryTimeInput, rowProblem, summaryLines, topIssues, validMilitaryTime, type Building, type LineConfig, type Category, type DowntimeRecord, type DowntimeRow, type Filter, type InputColumn,
} from "@/lib/downtime";
import { exportDowntimeInputExcel, exportDowntimeIssuesExcel, exportDowntimeSummaryExcel } from "@/lib/downtime-excel";
import { DowntimeAutosaver, downtimeDraftKey, loadDowntime, type DowntimeData, type SaveState } from "@/lib/storage";
import { askConfirm } from "@/lib/confirm";
import { uid } from "@/lib/line";

const VIEWS = ["Input", "Downtime Summary", "Detailed Issue Summary", "Settings"] as const;
const field = "rounded-md border border-border bg-background px-2 py-1.5 text-sm text-foreground";

function Pill({ active, children, onClick }: { active?: boolean; children: React.ReactNode; onClick?: () => void }) {
  return <button type="button" onClick={onClick} className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide transition-colors ${active ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground"}`}>{children}</button>;
}

const monthStart = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

function Filters({ f, set, categories, config }: { f: Filter; set: (f: Filter) => void; categories?: readonly string[]; config: LineConfig }) {
  return (
    <div className="bento flex flex-wrap items-end gap-4 p-4">
      <label className="text-xs text-muted-foreground">From<input type="date" value={f.from} onChange={(e) => set({ ...f, from: e.target.value })} className={`mt-1 block ${field}`} /></label>
      <label className="text-xs text-muted-foreground">To<input type="date" value={f.to} onChange={(e) => set({ ...f, to: e.target.value })} className={`mt-1 block ${field}`} /></label>
      <div className="flex gap-1.5">{BUILDINGS.map((b) => <Pill key={b} active={f.building === b} onClick={() => set({ ...f, building: f.building === b ? "" : b, line: "" })}>Bldg {b}</Pill>)}</div>
      <select aria-label="Line" value={f.line} onChange={(e) => set({ ...f, line: e.target.value })} className={field}>
        <option value="">All lines</option>{summaryLines(f.building, "", config).map((l) => <option key={l}>{l}</option>)}
      </select>
      {categories && <select aria-label="Category" value={f.category ?? ""} onChange={(e) => set({ ...f, category: e.target.value })} className={field}><option value="">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>}
    </div>
  );
}

/** Compact date entry; normalize to MM/DD only when focus leaves the input. */
function DateText({ value, label, onChange, onKeyDown, cellRef }: { value: string; label: string; onChange: (iso: string) => void; onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void; cellRef: (el: HTMLInputElement | null) => void }) {
  const shown = value ? `${value.slice(5, 7)}/${value.slice(8, 10)}` : "";
  const [text, setText] = useState(shown);
  const [invalid, setInvalid] = useState(false);
  const editing = useRef(false);
  const year = useRef(new Date().getFullYear());
  useEffect(() => { if (!editing.current && !invalid) setText(shown); }, [shown, invalid]);
  return <input ref={cellRef} aria-label={label} inputMode="numeric" placeholder="MM/DD" value={text} onKeyDown={onKeyDown}
    aria-invalid={invalid}
    onFocus={(e) => {
      editing.current = true;
      year.current = value ? Number(value.slice(0, 4)) : new Date().getFullYear();
      e.target.select();
    }}
    onChange={(e) => {
      const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
      setText(digits);
      setInvalid(false);
      onChange("");
    }}
    onBlur={() => {
      editing.current = false;
      if (!text) { setInvalid(false); onChange(""); return; }
      const normalized = normalizeDowntimeDateInput(text, year.current);
      if (!normalized) {
        setInvalid(true);
        onChange("");
        toast.error("Enter a valid date. Use MMDD or the compact M/D format (for example, 76 becomes 07/06).");
        return;
      }
      setInvalid(false);
      setText(normalized.display);
      onChange(normalized.iso);
    }}
    className={`w-24 rounded-md border bg-background px-2 py-1.5 text-center font-mono text-sm font-semibold tracking-widest text-primary ${invalid ? "border-destructive" : "border-border"}`} />;
}

type Details = { cuttingDie: string; process: string; issue: string };
function IssueModal({ initial, processes, issues, onChange, onSave, onClose }: { initial: Details; processes: string[]; issues: string[]; onChange: (d: Details) => void; onSave: (d: Details) => void; onClose: () => void }) {
  const [d, setD] = useState(initial);
  const [suggesting, setSuggesting] = useState<"process" | "issue" | null>(null);
  const [selected, setSelected] = useState(0);
  const matchesFor = (key: "process" | "issue") => (key === "process" ? processes : issues)
    .filter((value) => value.toLocaleLowerCase().includes(d[key].trim().toLocaleLowerCase()));
  const change = (next: Details) => { setD(next); onChange(next); };
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const keys = ["cuttingDie", "process", "issue"] as const;
  const labels = ["Cutting Die", "Process", "Issue Encountered"];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4" onClick={onClose}>
      <div role="dialog" aria-label="Issue details" className="bento w-full max-w-md space-y-4 bg-background p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Issue details</h2><Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X /></Button></div>
        {keys.map((k, i) => {
          const supportsSuggestions = k === "process" || k === "issue";
          const matches = supportsSuggestions ? matchesFor(k) : [];
          const listId = `downtime-${k}-history`;
          const optionId = (index: number) => `downtime-${k}-option-${index}`;
          const open = suggesting === k && matches.length > 0;
          return <div key={k} className="relative"><label className="block text-xs text-muted-foreground">{labels[i]}
            <input ref={(el) => { refs.current[i] = el; }} autoFocus={i === 0} value={d[k]}
              {...(supportsSuggestions ? { role: "combobox", "aria-expanded": open, "aria-controls": listId, "aria-autocomplete": "list" as const, "aria-activedescendant": open ? optionId(selected) : undefined } : {})}
              onFocus={() => { if (supportsSuggestions) { setSuggesting(k); setSelected(0); } }}
              onBlur={() => { if (suggesting === k) setSuggesting(null); }}
              onChange={(e) => {
                change({ ...d, [k]: e.target.value });
                if (supportsSuggestions) { setSelected(0); setSuggesting(k); }
              }}
              onKeyDown={(e) => {
                if (supportsSuggestions && suggesting === k && matches.length) {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setSelected((s) => Math.max(0, Math.min(s + (e.key === "ArrowDown" ? 1 : -1), matches.length - 1))); return; }
                  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setSuggesting(null); return; }
                  const match = matches[selected];
                  if (e.key === "Enter" && match) { e.preventDefault(); change({ ...d, [k]: match }); setSuggesting(null); if (k === "process") refs.current[2]?.focus(); return; }
                }
                if (e.key === "Enter") { e.preventDefault(); if (i < 2) refs.current[i + 1]?.focus(); else onSave(d); }
              }}
              className="mt-1 block w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground" /></label>
            {supportsSuggestions && open && <div id={listId} role="listbox" aria-label={k === "issue" ? "Issue history" : "Process history"} className="absolute inset-x-0 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground">
              {matches.map((value, index) => <Button key={value} id={optionId(index)} role="option" aria-selected={index === selected} variant="ghost" className={`h-auto w-full justify-start whitespace-normal text-left ${index === selected ? "bg-accent text-accent-foreground" : ""}`} onMouseDown={(e) => e.preventDefault()} onClick={() => { change({ ...d, [k]: value }); setSuggesting(null); if (k === "process") refs.current[2]?.focus(); }}>{value}</Button>)}
            </div>}
          </div>;
        })}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Close</Button><Button onClick={() => onSave(d)}>Save</Button></div>
      </div>
    </div>
  );
}

export function DowntimePage() {
  const [view, setView] = useState<(typeof VIEWS)[number]>("Input");
  const [week, setWeek] = useState<string>(WEEKS[0]);
  const [building, setBuilding] = useState<string>("A");
  const [line, setLine] = useState("A01");
  const [rows, setRows] = useState<DowntimeRow[]>([]);
  const [inputErrors, setInputErrors] = useState<Record<string, string>>({});
  const [records, setRecords] = useState<DowntimeRecord[]>([]);
  const [config, setConfig] = useState<LineConfig>({ ...DEFAULT_LINE_CONFIG });
  const [processes, setProcesses] = useState<string[]>([]);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [loadError, setLoadError] = useState(false);
  const [settingsBuilding, setSettingsBuilding] = useState<Building>("A");
  const [lineCount, setLineCount] = useState("1");
  const data = useRef<DowntimeData | undefined>(undefined);
  const saver = useRef<DowntimeAutosaver | undefined>(undefined);
  const persist = (next: Partial<DowntimeData>) => {
    if (!data.current || !saver.current) return;
    data.current = { ...data.current, ...next };
    saver.current.queue(data.current);
  };
  const [modal, setModal] = useState<{ id: string; cat?: Category; record?: boolean } | null>(null);
  const [hi, setHi] = useState<Record<string, number>>({});
  const [focusNext, setFocusNext] = useState<{ id: string; col: string } | null>(null);
  const cells = useRef(new Map<string, HTMLElement | null>());
  const history = useRef<DowntimeRow[][]>([]);
  const cellRef = (id: string, col: string) => (el: HTMLElement | null) => { cells.current.set(`${id}:${col}`, el); };
  useEffect(() => { if (focusNext) { cells.current.get(`${focusNext.id}:${focusNext.col}`)?.focus(); setFocusNext(null); } }, [focusNext, rows]);
  const addRow = () => { const last = rows[rows.length - 1]; const n = { ...emptyRow(uid()), date: last?.date ?? "" }; updateRows([...rows, n]); setFocusNext({ id: n.id, col: "date" }); };
  const duplicateRow = (index: number) => {
    const source = rows[index];
    if (!source) return;
    const copy = { ...source, id: uid() };
    const next = [...rows]; next.splice(index + 1, 0, copy);
    updateRows(next); setFocusNext({ id: copy.id, col: "date" });
    toast.success("Row duplicated");
  };
  const [loaded, setLoaded] = useState(false);
  const [sum, setSum] = useState<Filter>({ from: "", to: "", building: "", line: "" });
  const [det, setDet] = useState<Filter>({ from: "", to: "", building: "", line: "", category: "" });

  useEffect(() => {
    let active = true;
    const writer = new DowntimeAutosaver((state) => { if (active) setSaveState(state); });
    saver.current = writer;
    void loadDowntime().then((entry) => {
      if (!active) return;
      data.current = entry.value; setRecords(entry.value.records); setConfig(entry.value.lines); setProcesses(entry.value.processes); setLoaded(true);
    }).catch(() => { if (active) setLoadError(true); });
    const r = { from: monthStart(), to: today(), building: "", line: "" };
    setSum(r); setDet({ ...r, category: "" });
    const flush = () => { writer.journal(); void writer.flush().catch(() => undefined); };
    const visibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush); window.addEventListener("beforeunload", flush); document.addEventListener("visibilitychange", visibility);
    return () => { active = false; flush(); window.removeEventListener("pagehide", flush); window.removeEventListener("beforeunload", flush); document.removeEventListener("visibilitychange", visibility); };
  }, []);
  useEffect(() => { if (!loaded) return; const d = data.current?.drafts[downtimeDraftKey(week, building, line)] ?? []; history.current = []; setRows(d.length ? d : [emptyRow(uid())]); }, [loaded, week, building, line]);
  const persistRows = (next: DowntimeRow[]) => persist({ drafts: { ...data.current?.drafts, [downtimeDraftKey(week, building, line)]: next.filter((r) => !isBlankRow(r)) } });
  const updateRows = (next: DowntimeRow[]) => {
    history.current = [...history.current.slice(-49), rows];
    setRows(next); persistRows(next);
  };
  const patch = (id: string, p: Partial<DowntimeRow>) => updateRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const undo = () => {
    const previous = history.current.pop();
    if (!previous) { toast.info("Nothing to undo"); return; }
    setRows(previous); persistRows(previous);
  };
  const focusNextCategory = (id: string) => {
    const index = rows.findIndex((r) => r.id === id);
    const next = rows[index + 1] ?? rows[index];
    if (next) setFocusNext({ id: next.id, col: "category" });
  };
  const selectCategory = (r: DowntimeRow, category: Category) => {
    patch(r.id, { category });
    if (categoryNeedsDetails(category)) setModal({ id: r.id, cat: category });
    else focusNextCategory(r.id);
  };
  const handleTab = (e: React.KeyboardEvent, row: number, col: InputColumn) => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const target = nextInputCell({ row, col }, rows.length, e.shiftKey ? -1 : 1);
    if (target) setFocusNext({ id: rows[target.row]!.id, col: target.col });
  };
  const commitTimeInput = (id: string, col: "from" | "to", value: string) => {
    const key = `${id}:${col}`;
    if (!value) { setInputErrors((errors) => { const next = { ...errors }; delete next[key]; return next; }); return; }
    const normalized = normalizeMilitaryTimeInput(value);
    if (!normalized) {
      setInputErrors((errors) => ({ ...errors, [key]: "Enter a valid military time (HHMM)." }));
      toast.error("Enter a valid military time from 0000 to 2359.");
      return;
    }
    setInputErrors((errors) => { const next = { ...errors }; delete next[key]; return next; });
    if (normalized !== value) patch(id, { [col]: normalized });
  };
  const clearRows = async () => {
    if (!await askConfirm({ title: "Clear rows?", description: "Unsaved rows for this line will be removed." })) return;
    const blank = emptyRow(uid()); updateRows([blank]); setFocusNext({ id: blank.id, col: "date" });
  };
  const updateRecords = (next: DowntimeRecord[]) => { setRecords(next); persist({ records: next }); };

  const lines = linesOf(building, config);
  const all = summaryLines("", "", config);
  const step = (dir: number) => { const n = all[(all.indexOf(line) + dir + all.length) % all.length]; if (!n) return; setBuilding(n[0] ?? "A"); setLine(n); };
  const total = rows.reduce((a, r) => a + (downtimeMinutes(r.from, r.to) ?? 0), 0);

  const save = async () => {
    if (!loaded) return;
    const filled = rows.filter((r) => !isBlankRow(r));
    if (!filled.length) { toast.error("Nothing to save yet"); return; }
    for (const [i, r] of filled.entries()) { const p = rowProblem(r); if (p) { toast.error(`Row ${i + 1}: ${p}`); return; } }
    const nextRecords = [...records, ...filled.map((r) => ({ ...r, id: uid(), week, building, line, minutes: downtimeMinutes(r.from, r.to) ?? 0 }))];
    const nextProcesses = processHistory([...processes, ...filled.map((r) => r.process)]);
    persist({ records: nextRecords, drafts: { ...data.current?.drafts, [downtimeDraftKey(week, building, line)]: [] }, processes: nextProcesses });
    setRecords(nextRecords); setProcesses(nextProcesses); setRows([emptyRow(uid())]); history.current = [];
    try { await saver.current?.flush(); toast.success(`Saved ${filled.length} row${filled.length > 1 ? "s" : ""} for line ${line}`); }
    catch { toast.error("Saving failed. Your recovery copy is kept; retry saving before leaving."); }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (view !== "Input" || !loaded) return;
      if (e.key === "Escape") {
        if (modal) { e.preventDefault(); setModal(null); }
        else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        return;
      }
      if (modal) return;
      if (e.altKey && e.code === "Backspace") { e.preventDefault(); void clearRows(); return; }
      if (e.altKey && (e.code === "ArrowLeft" || e.code === "ArrowRight")) { e.preventDefault(); step(e.code === "ArrowLeft" ? -1 : 1); return; }
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.code === "KeyS") { e.preventDefault(); save(); }
      else if (e.code === "KeyZ") { e.preventDefault(); undo(); }
      else if (e.code === "KeyD") {
        const id = document.activeElement instanceof HTMLElement ? document.activeElement.closest("tr[data-row-id]")?.getAttribute("data-row-id") : null;
        const index = rows.findIndex((r) => r.id === id);
        if (index >= 0) { e.preventDefault(); duplicateRow(index); }
      }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  });
  const exportInput = () => void exportDowntimeInputExcel(rows, `downtime-${line}-${week.replace(" ", "")}.xlsx`);

  const sumRecs = useMemo(() => filterRecords(records, sum), [records, sum]);
  const detRecs = useMemo(() => issueRecords(filterRecords(records, det)).sort((a, b) => a.date.localeCompare(b.date) || a.from.localeCompare(b.from)), [records, det]);
  const totals = categoryTotals(sumRecs);
  const grand = sumRecs.reduce((a, r) => a + r.minutes, 0);
  const days = datesBetween(sum.from, sum.to);
  const activeSummaryLines = useMemo(() => summaryLines(sum.building, sum.line, config), [sum.building, sum.line, config]);
  const summaryRows = useMemo(() => buildSummaryRows(activeSummaryLines, sumRecs), [activeSummaryLines, sumRecs]);
  const top = topIssues(detRecs);

  const modalRow = modal && (modal.record ? records.find((r) => r.id === modal.id) : rows.find((r) => r.id === modal.id));

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="min-w-0">
            <Link to="/apps" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> Apps</Link>
            <h1 className="truncate text-xl font-semibold">Downtime Record</h1>
          </div>
          <nav className="flex flex-wrap gap-1 rounded-lg border border-border p-1">
            {VIEWS.map((v) => <Button key={v} size="sm" variant={view === v ? "default" : "ghost"} onClick={() => setView(v)}>{v}</Button>)}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-6 py-6">
        {!loaded && <p role="status" className="text-sm text-muted-foreground">{loadError ? "Could not open saved audits. Reload to retry; existing data has not been replaced." : "Loading saved audits…"}</p>}
        {loaded && <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground" role="status">
          {saveState === "saving" ? "Saving…" : saveState === "error" ? "Save failed — retry before leaving" : "All changes saved"}
          {saveState === "error" && <Button variant="outline" size="sm" onClick={() => void saver.current?.flush().catch(() => toast.error("Still unable to save. Keep this page open and free browser storage."))}>Retry save</Button>}
        </div>}
        {view === "Settings" && loaded && <section className="space-y-5">
          <h2 className="text-lg font-semibold">Building lines</h2>
          <div className="grid gap-3 sm:grid-cols-5">{BUILDINGS.map((b) => <div key={b} className="bento p-4"><h3 className="text-sm font-medium">Building {b}</h3><p className="mt-2 font-mono text-2xl font-semibold">{config[b]} <span className="text-xs font-normal text-muted-foreground">lines</span></p><p className="mt-1 text-xs text-muted-foreground">{b}01 – {linesOf(b, config).at(-1)}</p></div>)}</div>
          <form className="flex flex-wrap items-end gap-4" onSubmit={(e) => {
            e.preventDefault();
            try { const next = addBuildingLines(config, settingsBuilding, Number(lineCount)); setConfig(next); persist({ lines: next }); void saver.current?.flush().then(() => toast.success(`Added ${lineCount} line${Number(lineCount) === 1 ? "" : "s"} to Building ${settingsBuilding}`)).catch(() => toast.error("Lines not yet saved. Retry saving.")); }
            catch (error) { toast.error(error instanceof Error ? error.message : "Invalid line count"); }
          }}>
            <label className="text-xs text-muted-foreground">Building<select aria-label="Building" className={`mt-1 block ${field}`} value={settingsBuilding} onChange={(e) => setSettingsBuilding(e.target.value as Building)}>{BUILDINGS.map((b) => <option key={b} value={b}>Building {b}</option>)}</select></label>
            <label className="text-xs text-muted-foreground">Lines to add<input type="number" min="1" step="1" required value={lineCount} onChange={(e) => setLineCount(e.target.value)} className={`mt-1 block w-32 ${field}`} /></label>
            <Button type="submit"><Plus /> Add lines</Button>
          </form>
        </section>}
        {view === "Input" && loaded && <>
          <div className="bento flex flex-wrap items-center gap-4 p-4">
            <select aria-label="Week" value={week} onChange={(e) => setWeek(e.target.value)} className={field}>{WEEKS.map((w) => <option key={w}>{w}</option>)}</select>
            <div className="flex gap-1.5">{BUILDINGS.map((b) => <Pill key={b} active={b === building} onClick={() => { setBuilding(b); setLine(`${b}01`); }}>Building {b}</Pill>)}</div>
            <select aria-label="Line" value={line} onChange={(e) => setLine(e.target.value)} className={field}>{lines.map((l) => <option key={l}>{l}</option>)}</select>
            <div className="ml-auto flex gap-2"><Button variant="outline" size="sm" onClick={() => step(-1)}><ChevronLeft /> Previous</Button><Button variant="outline" size="sm" onClick={() => step(1)}>Next <ChevronRight /></Button></div>
          </div>

          <div className="bento overflow-x-auto">
            <div className="border-b border-border bg-muted/40 px-4 py-2 font-mono text-xs font-semibold tracking-widest">{week} | BUILDING {building} | LINE {line}</div>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground"><tr className="border-b border-border">
                <th className="p-3">Date</th><th className="p-3">Category</th><th className="p-3">Detected</th><th className="p-3">Resolved</th><th className="p-3">Mins</th><th className="p-3">QC</th><th className="p-3" />
              </tr></thead>
              <tbody>{rows.map((r, i) => {
                const mins = downtimeMinutes(r.from, r.to);
                return (
                  <tr key={r.id} data-row-id={r.id} className="border-b border-border align-top">
                    <td className="p-3"><DateText value={r.date} label={`Row ${i + 1} date`} cellRef={cellRef(r.id, "date")} onChange={(date) => { if (date !== r.date) patch(r.id, { date }); }}
                      onKeyDown={(e) => { handleTab(e, i, "date"); if (!e.defaultPrevented && e.key === "Enter") { e.preventDefault(); cells.current.get(`${r.id}:from`)?.focus(); } }} /></td>
                    <td className="p-3">
                      <div ref={cellRef(r.id, "category")} tabIndex={-1} role="listbox" aria-label={`Row ${i + 1} category`}
                        onFocus={() => setHi((h) => (r.id in h ? h : { ...h, [r.id]: Math.max(0, CATEGORIES.indexOf(r.category as Category)) }))}
                        onBlur={() => setHi((h) => { const n = { ...h }; delete n[r.id]; return n; })}
                        onKeyDown={(e) => {
                          const shortcutCategory = e.altKey || e.ctrlKey || e.metaKey ? null : categoryForShortcut(e.key);
                          if (shortcutCategory) { e.preventDefault(); selectCategory(r, shortcutCategory); return; }
                          const cur = hi[r.id] ?? 0;
                          if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); setHi({ ...hi, [r.id]: (cur + 1) % CATEGORIES.length }); }
                          else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); setHi({ ...hi, [r.id]: (cur - 1 + CATEGORIES.length) % CATEGORIES.length }); }
                          else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); selectCategory(r, CATEGORIES[cur]!); }
                        }}
                        className="flex max-w-xl flex-wrap gap-1 rounded-md p-1 outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
                        {CATEGORIES.map((c, ci) => <span key={c} role="option" aria-selected={c === r.category} onClick={() => { cells.current.get(`${r.id}:category`)?.focus(); selectCategory(r, c); }}
                          className={`cursor-pointer rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${c === r.category ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:text-foreground"} ${hi[r.id] === ci ? "ring-2 ring-ring ring-offset-1 ring-offset-background" : ""}`}>{c}</span>)}
                      </div>
                      {r.issue && <button type="button" tabIndex={-1} onClick={() => setModal({ id: r.id })} className="mt-1.5 text-left text-xs text-muted-foreground hover:text-foreground">{[r.cuttingDie, r.process, r.issue].filter(Boolean).join(" · ")}</button>}
                    </td>
                    {(["from", "to"] as const).map((k) => {
                      const errorKey = `${r.id}:${k}`;
                      const invalid = !!inputErrors[errorKey] || (r[k].length === 4 && (!validMilitaryTime(r[k]) || mins === null));
                      return <td key={k} className="p-3"><input ref={cellRef(r.id, k)} onKeyDown={(e) => { handleTab(e, i, k); if (!e.defaultPrevented && e.key === "Enter") { e.preventDefault(); cells.current.get(`${r.id}:${k === "from" ? "to" : "signed"}`)?.focus(); } }} inputMode="numeric" maxLength={4} placeholder="HHMM" aria-invalid={invalid} aria-label={`Row ${i + 1} ${k === "from" ? "detected" : "resolved"}`} value={r[k]}
                        onChange={(e) => {
                          setInputErrors((errors) => { const next = { ...errors }; delete next[errorKey]; return next; });
                          patch(r.id, { [k]: e.target.value.replace(/\D/g, "").slice(0, 4) });
                        }}
                        onBlur={() => commitTimeInput(r.id, k, r[k])}
                        className={`w-20 rounded-md border bg-background px-2 py-1 font-mono ${invalid ? "border-destructive text-destructive" : "border-border"}`} /></td>;
                    })}
                    <td className="p-3 font-mono font-semibold">{mins ?? "–"}</td>
                    <td className="p-3"><button ref={cellRef(r.id, "signed")} type="button" title="Up or Space signs, Down unsigns, Enter adds a new row"
                      onKeyDown={(e) => {
                        handleTab(e, i, "signed");
                        if (e.defaultPrevented) return;
                        if (e.key === "ArrowUp" || e.key === " ") { e.preventDefault(); patch(r.id, { signed: true }); }
                        else if (e.key === "ArrowDown") { e.preventDefault(); patch(r.id, { signed: false }); }
                        else if (e.key === "Enter") { e.preventDefault(); if (i === rows.length - 1) addRow(); else setFocusNext({ id: rows[i + 1]!.id, col: "date" }); }
                      }}
                      onClick={() => patch(r.id, { signed: !r.signed })} className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${r.signed ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>{r.signed ? "SIGNED" : "UNSIGNED"}</button></td>
                    <td className="p-3"><Button tabIndex={-1} variant="ghost" size="icon" aria-label="Delete row" onClick={() => { const n = rows.filter((x) => x.id !== r.id); updateRows(n.length ? n : [emptyRow(uid())]); }}><Trash2 /></Button></td>
                  </tr>);
              })}</tbody>
            </table>
            <div className="space-y-2 px-4 pt-3 text-xs text-muted-foreground">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2" aria-label="Keyboard shortcuts">
                {[
                  ["Tab / Shift+Tab", "Next / previous input"], ["Enter on QC", "Add row"], ["Ctrl+S", "Save"],
                  ["Ctrl+Z", "Undo"], ["Ctrl+D", "Duplicate current row"], ["Alt+Backspace", "Clear rows"], ["Esc", "Cancel"],
                  ["Alt+← / Alt+→", "Previous / next line"], ["QC ↑ / ↓", "Signed / unsigned"],
                ].map(([key, action]) => <span key={key} className="inline-flex items-center gap-1.5"><kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground">{key}</kbd>{action}</span>)}
              </div>
              <p>Dates and times auto-format when you leave a field: dates accept compact M/D or MMDD, and times accept a short hour or military HHMM. Focus a category row and press 1-8 to select; selection advances to the next row. Arrows + Enter also pick a category; INPUT, QUALITY and OTHERS open issue details. The 12:00-13:00 lunch break is deducted automatically. Drafts stay with their week and line until saved.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 p-4">
              <Button variant="outline" size="sm" onClick={addRow}><Plus /> Add another row</Button>
              <Button size="sm" onClick={save}><Save /> Save current rows</Button>
              <Button variant="outline" size="sm" onClick={() => void clearRows()}>Clear rows</Button>
              <Button variant="outline" size="sm" onClick={exportInput}><Download /> Export</Button>
              <span className="ml-auto text-sm">Total minutes lost: <b className="font-mono">{total}</b></span>
            </div>
          </div>
        </>}

        {view === "Downtime Summary" && loaded && <>
          <Filters f={sum} set={setSum} config={config} />
          <div className="grid gap-3 md:grid-cols-[1.2fr_3fr]">
            <div className="bento flex flex-col justify-center p-6"><span className="bento-label">Total lost minutes</span><span className="font-mono text-5xl font-bold">{grand.toLocaleString()}</span></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{CATEGORIES.map((c) => <div key={c} className="bento p-3"><div className="text-[10px] font-semibold uppercase text-muted-foreground">{c}</div><div className="font-mono text-xl font-semibold">{totals[c]}</div></div>)}</div>
          </div>
          <div className="bento overflow-x-auto">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">Daily Downtime Summary</h2>
              <Button variant="outline" size="sm" onClick={() => void exportDowntimeSummaryExcel(activeSummaryLines, days, sumRecs, `downtime-summary-${sum.from || "all"}-${sum.to || "all"}.xlsx`)}><Download /> Export</Button>
            </div>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-primary text-xs font-semibold uppercase text-primary-foreground">
                  <th className="border border-primary-foreground/20 px-4 py-3 text-center">Line</th>
                  <th className="border border-primary-foreground/20 px-4 py-3 text-center">Type</th>
                  {days.map((d) => <th key={d} className="border border-primary-foreground/20 px-3 py-3 text-center font-mono whitespace-nowrap">{d}</th>)}
                  <th className="border border-primary-foreground/20 px-4 py-3 text-center">Action</th>
                </tr>
              </thead>
              <tbody>
                {summaryRows.map((m) => (
                  <tr key={`${m.line}|${m.category}`} className="border-b border-border">
                    <td className="border-r border-border px-4 py-2.5 text-center font-mono font-medium">{m.showLine ? m.line : ""}</td>
                    <td className="border-r border-border px-4 py-2.5 text-center text-xs font-medium">{m.category}</td>
                    {days.map((d) => {
                      const val = m.byDate.get(d);
                      return <td key={d} className="border-r border-border px-3 py-2.5 text-center font-mono">{val ? val : ""}</td>;
                    })}
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" className="h-7 px-2.5 text-[11px] font-semibold uppercase" onClick={() => { setBuilding(m.line[0] ?? "A"); setLine(m.line); setView("Input"); }}>Edit</Button>
                        <Button size="sm" variant="destructive" className="h-7 px-2.5 text-[11px] font-semibold uppercase" onClick={async () => {
                          const matches = sumRecs.filter((r) => r.line === m.line && r.category === m.category);
                          if (!matches.length) { toast.info(`No ${m.category} records for ${m.line} in this range`); return; }
                          if (await askConfirm({ title: `Delete ${m.line} ${m.category}?`, description: `Remove ${matches.length} saved record${matches.length > 1 ? "s" : ""} in this date range.` })) {
                            const ids = new Set(matches.map((r) => r.id));
                            updateRecords(records.filter((r) => !ids.has(r.id)));
                            toast.success(`Deleted ${matches.length} record${matches.length > 1 ? "s" : ""}`);
                          }
                        }}>Delete</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>}

        {view === "Detailed Issue Summary" && loaded && <>
          <Filters f={det} set={setDet} categories={ISSUE_CATEGORIES} config={config} />
          {top.length > 0 && <div className="grid gap-3 md:grid-cols-5">{top.map((t, i) => <div key={t.issue} className="bento space-y-2 p-4"><span className="bento-label">#{i + 1}</span><div className="text-sm font-medium">{t.issue}</div><div className="font-mono text-lg font-semibold">{t.minutes} min</div><div className="h-1.5 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(t.minutes / (top[0]?.minutes || 1)) * 100}%` }} /></div></div>)}</div>}
          <div className="bento overflow-x-auto">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-primary">Detailed Issue Summary</h2>
              <Button variant="outline" size="sm" onClick={() => void exportDowntimeIssuesExcel(detRecs, `downtime-issues-${det.from || "all"}-${det.to || "all"}.xlsx`)}><Download /> Export</Button>
            </div>
            {detRecs.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No saved issues match these filters.</p> :
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-primary text-xs font-semibold uppercase text-primary-foreground">
                    {["Date", "Week", "Line", "Type", "Cutting Die", "Process", "Issue Encountered", "Total Mins", "QC Signatory", "Action"].map((h) => (
                      <th key={h} className="border border-primary-foreground/20 px-3 py-3 text-center whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>{detRecs.map((r) => (
                  <tr key={r.id} className="border-b border-border">
                    <td className="border-r border-border px-3 py-2.5 text-center font-mono whitespace-nowrap">{r.date}</td>
                    <td className="border-r border-border px-3 py-2.5 text-center whitespace-nowrap">{r.week}</td>
                    <td className="border-r border-border px-3 py-2.5 text-center font-mono">{r.line}</td>
                    <td className="border-r border-border px-3 py-2.5 text-center text-xs font-medium">{r.category}</td>
                    <td className="border-r border-border px-3 py-2.5 text-center">{r.cuttingDie}</td>
                    <td className="border-r border-border px-3 py-2.5 text-center">{r.process}</td>
                    <td className="border-r border-border px-3 py-2.5 text-left">{r.issue}</td>
                    <td className="border-r border-border px-3 py-2.5 text-center font-mono font-semibold">{r.minutes}</td>
                    <td className="border-r border-border px-3 py-2.5 text-center">
                      <button type="button" onClick={() => updateRecords(records.map((x) => (x.id === r.id ? { ...x, signed: !x.signed } : x)))} className="text-xs font-semibold">{r.signed ? "SIGNED" : "UNSIGNED"}</button>
                    </td>
                    <td className="px-3 py-2 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <Button size="sm" className="h-7 px-2.5 text-[11px] font-semibold uppercase" onClick={() => setModal({ id: r.id, record: true })}>Edit</Button>
                        <Button size="sm" variant="destructive" className="h-7 px-2.5 text-[11px] font-semibold uppercase" onClick={async () => { if (await askConfirm({ title: "Delete this record?", description: "It will be removed from all summaries." })) updateRecords(records.filter((x) => x.id !== r.id)); }}>Delete</Button>
                      </div>
                    </td>
                  </tr>
                ))}</tbody>
              </table>}
          </div>
        </>}
      </main>

      {modal && modalRow && <IssueModal key={modal.id} initial={{ cuttingDie: modalRow.cuttingDie, process: modalRow.process, issue: modalRow.issue }}
        processes={processHistory([...processes, ...records.map((r) => r.process), ...Object.values(data.current?.drafts ?? {}).flat().filter((r) => r.id !== modal.id).map((r) => r.process)])}
        issues={processHistory([...records.map((r) => r.issue), ...Object.values(data.current?.drafts ?? {}).flat().filter((r) => r.id !== modal.id).map((r) => r.issue), ...rows.filter((r) => r.id !== modal.id).map((r) => r.issue)])}
        onClose={() => setModal(null)}
        onChange={(d) => { if (modal.record) updateRecords(records.map((x) => x.id === modal.id ? { ...x, ...d } : x)); else patch(modal.id, d); }}
        onSave={(d) => {
          const next = processHistory([...processes, d.process]); setProcesses(next); persist({ processes: next });
          if (modal.record) updateRecords(records.map((x) => (x.id === modal.id ? { ...x, ...d } : x)));
          else { patch(modal.id, { ...d, ...(modal.cat ? { category: modal.cat } : {}) }); focusNextCategory(modal.id); }
          setModal(null);
        }} />}
    </div>
  );
}



