import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  GitCompare,
  Scale,
  GripVertical,
  KeyRound,
  Loader2,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { askConfirm } from "@/lib/confirm";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { DateCell } from "@/components/DateCell";
import { StylePhoto } from "@/components/StylePhoto";
import { SheetCatalogPicker, type SheetCatalogResult } from "@/components/ProcessCatalog";
import { NewSheetPanel, type NewSheetRows } from "@/components/StyleTemplates";
import { TimeCell } from "@/components/TimeCell";
import { WideCell } from "@/components/WideCell";
import { ProcessNameCell } from "@/components/ProcessNameCell";
import { SheetTabs } from "@/components/SheetTabs";
import { ProcessNameInput } from "@/components/ProcessNameInput";
import { SupportRelationBadge } from "@/components/SupportRelationBadge";
import {
  DEFAULT_FOOTER,
  FOOTER_FIELDS,
  sheetFooter,
  type FooterSignoff,
} from "@/lib/footer-signoff";
import {
  Autosaver,
  loadAdminSettings,
  loadSpreadsheet,
  readNewerThan,
  suggestProcesses,
  type SpreadsheetData,
} from "@/lib/storage";
import { catalogForDepartment, departmentOf, sheetSetupForDepartment } from "@/lib/departments";
import { pendingEntries } from "@/lib/sheet-catalog";
import {
  emptyStandards,
  optionByTag,
  sheetLock,
  styleFromRows,
  type SheetSetup,
  type Standards,
  type StyleTemplate,
} from "@/lib/style-templates";
import type { CatalogProcess } from "@/lib/process-catalog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GraphsPanel } from "@/components/GraphsPanel";
import { ExportDialog, ExportProgress } from "@/components/ExportDialog";
import { SheetCompare } from "@/components/SheetCompare";
import { KpiBar, KpiStrip } from "@/components/KpiStrip";
import type { BalanceStatus } from "@/lib/line";
import {
  exportWorkbook,
  KEPT_NOTE,
  pickSaveTarget,
  saveToTarget,
  type ExportScope,
  type KeptSheet,
  type SaveTarget,
} from "@/lib/excel";
import {
  type CellRange,
  inRange,
  isTextCaretKey,
  nextCell,
  parseTSV,
  PROCESS_COLUMNS,
  rangeBounds,
  toTSV,
} from "@/lib/cell-navigation";
import {
  balanceSheet,
  balanceStatusOf,
  revertBalance,
  deleteBalance,
  canCompare,
  pauseBalance,
  canLineBalance,
  canEditSharedOperators,
  enableLineBalance,
  sheetView,
  synchronizeBaseline,
  sharedOperatorOf,
  bottleneckProcessIds,
  clearSharedOperator,
  computeMetrics,
  formatPax,
  hourlyOutput,
  loading,
  markSharedOperator,
  newProcess,
  newStyle,
  standardTime,
  autoSheetName,
  cleanSheetName,
  duplicateStyle,
  moveProcess,
  moveSheet,
  nearestVisible,
  remarkTextOf,
  setSheetHidden,
  sheetNameOf,
  supportMovementsOf,
  today,
  type Process,
  type Section,
  type Style,
  removeTag,
  supportColors,
  supportOf,
  tagsOf,
  toggleLocking,
  uid,
  unsupport,
} from "@/lib/line";

type Store = { styles: Style[]; activeId: string; keptSheets?: KeptSheet[] };

type LineBalancerProps = {
  /** The spreadsheet being edited; its sheets and Prepared by name are its own. */
  spreadsheetId: string;
  title?: string;
  workspaceName?: string;
  /** Close returns to the workspace once pending edits are saved. */
  onClose?: () => void;
  /** View-only: everything can be inspected and exported, nothing can be changed or saved. */
  readOnly?: boolean;
  /** Asks for the workspace password to switch a view-only session to editing. */
  onUnlock?: () => void;
  /** Called once the spreadsheet's sheets have been read from storage. */
  onReady?: () => void;
  /** Workspace department: its admin-managed process catalog is used here. */
  department?: string | undefined;
  /** Renames the spreadsheet from its first-sheet setup. */
  onRename?: (name: string) => void;
  /** The workspace's footer sign-off; it is edited on the workspace page, never here. */
  workspaceFooter?: FooterSignoff | undefined;
};

/** Process table column widths (PN … delete); null takes the remaining space (Process Name). */
const PROCESS_COL_WIDTHS: (string | null)[] = [
  "2.75rem",
  null,
  "5rem",
  "7.5rem",
  "3.75rem",
  "4.75rem",
  "5rem",
  "5.5rem",
  "7.5rem",
  "3.25rem",
  "11rem",
  "2.5rem",
];

export function LineBalancer({
  spreadsheetId,
  title,
  workspaceName,
  onClose,
  readOnly = false,
  onUnlock,
  onReady,
  department,
  onRename,
  workspaceFooter = DEFAULT_FOOTER,
}: LineBalancerProps) {
  // Every edit path checks this, so view-only cannot change the sheets even via shortcuts or paste.
  const ro = useRef(readOnly);
  ro.current = readOnly;
  const [store, setStore] = useState<Store | null>(null);
  const history = useRef(new Map<string, { past: Style[]; future: Style[] }>());
  const [, force] = useState(0);
  const [viewOverride, setViewOverride] = useState<{ id: string; mode: "before" | "after" } | null>(
    null,
  );
  const [highlightedSupportId, setHighlightedSupportId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"none" | "charts" | "compare">("none");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportPhase, setExportPhase] = useState<"preparing" | "ready" | "saving" | null>(null);
  const [preparedExport, setPreparedExport] = useState<{
    blob: Blob;
    filename: string;
    label: string;
  } | null>(null);
  const [logo, setLogo] = useState("");
  const [catalog, setCatalog] = useState<CatalogProcess[]>([]);
  /** Processes the department's sheets suggested that the admin hasn't added yet ("?"). */
  const [pending, setPending] = useState<CatalogProcess[]>([]);
  const nameCatalog = useMemo(() => [...catalog, ...pending], [catalog, pending]);
  const [pickerSection, setPickerSection] = useState<Section | null>(null);
  const [templates, setTemplates] = useState<StyleTemplate[]>([]);
  const [standards, setStandards] = useState<Standards>(emptyStandards);
  const [setupOpen, setSetupOpen] = useState(false);
  const [renaming, setRenaming] = useState<{ id: string; draft: string } | null>(null);
  /** This spreadsheet's own sign-off entry; only its Prepared by is used. */
  const [ownFooter, setOwnFooter] = useState<Partial<FooterSignoff> | null>(null);
  const footer = useMemo(
    () => sheetFooter(workspaceFooter, ownFooter),
    [workspaceFooter, ownFooter],
  );
  const comparePanel = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const kpiRef = useRef<HTMLDivElement>(null);
  /** True once the figure tiles scroll under the sticky top bar, so a compact copy docks there. */
  const [kpiDocked, setKpiDocked] = useState(false);
  // An unpersisted placeholder keeps sheet-only handlers inert until a sheet is opened.
  const emptyStyle = useMemo(() => newStyle(), []);
  // Autosave to the browser's IndexedDB: edits are debounced, flushed when the tab is
  // hidden or closed, and journaled synchronously so an unfinished write is recovered.
  const [saveState, setSaveState] = useState<"saving" | "saved" | "full">("saved");
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const saveFailed = useRef(false);
  const saverRef = useRef<Autosaver | null>(null);
  if (!saverRef.current) {
    saverRef.current = new Autosaver(spreadsheetId, {
      onState: (state, at) => {
        if (state === "error") {
          if (!saveFailed.current)
            toast.error("Could not save — app storage may be full. Try a smaller image.");
          saveFailed.current = true;
          setSaveState("full");
          return;
        }
        if (state === "saved") {
          saveFailed.current = false;
          if (at) setSavedAt(at);
        }
        setSaveState(state);
      },
    });
  }
  const saver = saverRef.current;
  // The document most recently read from storage; it needs no save of its own.
  const loadedDoc = useRef<Store | null>(null);
  const applyStored = useCallback((data: Partial<SpreadsheetData>) => {
    if (data.footer) setOwnFooter(data.footer);
    if (data.document && Array.isArray(data.document.styles)) {
      const doc: Store = {
        activeId: data.document.activeId ?? "",
        styles: data.document.styles.map((s) => pauseBalance({ ...newStyle(1), ...s, id: s.id })),
        ...(data.document.keptSheets?.length ? { keptSheets: data.document.keptSheets } : {}),
      };
      loadedDoc.current = doc;
      setStore(doc);
    }
  }, []);

  // Logo and process catalog are app-wide, managed on the admin page.
  useEffect(() => {
    let alive = true;
    loadAdminSettings()
      .then((a) => {
        if (!alive) return;
        setLogo(a.logo);
        const list = catalogForDepartment(a.departments, department);
        setCatalog(list);
        setPending(pendingEntries(departmentOf(a.departments, department)?.suggested, list));
        const setup = sheetSetupForDepartment(a.departments, department);
        setTemplates(setup.templates);
        setStandards(setup.standards);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [department]);

  // Recovery: restore the latest saved workspace (sheets, logo, footer, catalog).
  useEffect(() => {
    let alive = true;
    loadSpreadsheet(spreadsheetId).then(
      ({ data, savedAt: times, recovered }) => {
        if (!alive) return;
        saver.markKnown(times);
        applyStored(data);
        // Older spreadsheets without a sign-off entry keep the name their first sheet carried.
        const legacy = data.document?.styles[0]?.preparedBy;
        if (!data.footer && legacy) setOwnFooter({ preparedBy: legacy });
        if (!data.document) {
          const empty = { styles: [], activeId: "" };
          loadedDoc.current = empty;
          setStore(empty);
        }
        if (recovered) toast.success("Restored unsaved changes from your last visit");
      },
      () => {
        if (!alive) return;
        const empty = { styles: [], activeId: "" };
        loadedDoc.current = empty;
        setStore(empty);
        toast.error(
          "App storage is unavailable — changes will not be kept after closing this page.",
        );
      },
    );
    return () => {
      alive = false;
    };
  }, [saver, applyStored, spreadsheetId]);

  // Tell the page once the sheets are in memory, so its loading screen can finish.
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const loaded = store !== null;
  useEffect(() => {
    if (loaded) onReadyRef.current?.();
  }, [loaded]);

  // Dock the compact figures in the top bar once the figure tiles have scrolled beneath it.
  const kpiShown = !!store?.styles.length && (readOnly || !setupOpen);
  useEffect(() => {
    if (!kpiShown) {
      setKpiDocked(false);
      return;
    }
    let frame = 0;
    const check = () => {
      frame = 0;
      const strip = kpiRef.current,
        header = headerRef.current;
      if (!strip || !header) return;
      setKpiDocked(strip.getBoundingClientRect().bottom < header.getBoundingClientRect().bottom);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
    };
  }, [kpiShown]);

  // Debounced saving: each change restarts the timer; the write happens after a pause.
  useEffect(() => {
    if (!store || store === loadedDoc.current || readOnly) return;
    saver.queue("document", store);
  }, [store, saver, readOnly]);

  // Tab switch / page close: write now, and journal synchronously in case the write is cut off.
  // Returning to the tab picks up anything saved meanwhile in another tab.
  useEffect(() => {
    const persist = () => {
      saver.journal();
      saver.flush().catch(() => {
        /* reported */
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (!ro.current) setStore((st) => st && { ...st, styles: st.styles.map(pauseBalance) });
        setTimeout(persist, 0);
        return;
      }
      if (saver.dirty) return;
      readNewerThan(spreadsheetId, saver.known).then(
        ({ data, savedAt: times }) => {
          if (saver.dirty || !Object.keys(times).length) return;
          saver.markKnown(times);
          applyStored(data);
        },
        () => {
          /* keep the in-memory copy */
        },
      );
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", persist);
    window.addEventListener("beforeunload", persist);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", persist);
      window.removeEventListener("beforeunload", persist);
      saver.flush().catch(() => {
        /* reported */
      });
    };
  }, [saver, applyStored, spreadsheetId]);
  // Close: save anything pending first, then return to the workspace.
  const [closing, setClosing] = useState(false);
  const close = async () => {
    if (!onClose) return;
    setClosing(true);
    if (!readOnly && store) {
      const paused = { ...store, styles: store.styles.map(pauseBalance) };
      setStore(paused);
      await new Promise((r) => setTimeout(r, 0));
    }
    saver.journal();
    try {
      await saver.flush();
      onClose();
    } catch {
      setClosing(false);
      if (
        await askConfirm({
          title: "Close without saving?",
          description: "Your latest changes could not be saved (app storage may be full).",
          confirmLabel: "Close anyway",
          destructive: true,
        })
      )
        onClose();
    }
  };
  // Ticker so the "Saved … ago" label stays fresh.
  const [, tick] = useState(0);
  useEffect(() => {
    const i = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => window.clearInterval(i);
  }, []);
  const savedLabel =
    savedAt == null
      ? "Saved"
      : Date.now() - savedAt < 60_000
        ? "Saved just now"
        : `Saved ${Math.floor((Date.now() - savedAt) / 60_000)}m ago`;

  const activeStyle = store?.styles.find((s) => s.id === store.activeId) ?? store?.styles[0];
  const savedStyle = activeStyle ?? emptyStyle;
  const canonical =
    readOnly && viewOverride?.id === savedStyle.id
      ? { ...savedStyle, balanceMode: viewOverride.mode }
      : savedStyle;
  const style = sheetView(canonical);
  const balancing = canonical.balanceMode === "after";
  const dataReadOnly = readOnly || balancing;
  const session = balanceStatusOf(canonical);
  const paxLocked = balancing && session !== "playing";
  const sharedOperatorEnabled = !readOnly && canEditSharedOperators(canonical);
  const resetSelection = () => {
    editSnap.current = null;
    setSelected([]);
    setRange(null);
    setCopied(null);
  };
  const balanceControl = {
    mode: canonical.balanceMode ?? "before",
    status: session,
    canEnable: canLineBalance(canonical),
    baselineMissing: canonical.baselineMissing === true,
    readOnly,
    onMode: (m: "before" | "after") => {
      resetSelection();
      if (m === "before" && canonical.baselineMissing) {
        toast.warning("Baseline version is missing from this imported sheet");
        return;
      }
      if (m === "before") {
        if (canonical.balanceMode) replace(pauseBalance({ ...canonical, balanceMode: "before" }));
        return;
      }
      if (!canonical.balanceMode)
        commit(canonical, { ...enableLineBalance(canonical), balanceStatus: "paused" });
      else replace({ ...canonical, balanceMode: "after" });
    },
    onStatus: (st: BalanceStatus) => {
      if (readOnly) return;
      resetSelection();
      const base = canonical.balanceMode
        ? { ...canonical, balanceMode: "after" as const }
        : enableLineBalance(canonical);
      commit(canonical, {
        ...base,
        balanceStatus: st,
        ...(st === "stopped" ? { isBalanced: true } : {}),
      });
      if (st === "stopped") toast.success("Line balance completed — Compare is ready");
    },
    onRevert: () => {
      if (readOnly || canonical.baselineMissing) return;
      resetSelection();
      commit(canonical, revertBalance(canonical));
      toast.success("Reverted to baseline values");
    },
    onDelete: () => {
      if (readOnly || canonical.baselineMissing) return;
      resetSelection();
      commit(canonical, deleteBalance(canonical));
      toast.success("Line balance deleted");
    },
  };
  const canonicalRef = useRef(canonical);
  canonicalRef.current = canonical;
  const h = (id: string) => {
    const existing = history.current.get(id);
    if (existing) return existing;
    const entry = { past: [] as Style[], future: [] as Style[] };
    history.current.set(id, entry);
    return entry;
  };

  const replace = useCallback((next: Style) => {
    if (ro.current) {
      if (next.balanceMode) setViewOverride({ id: next.id, mode: next.balanceMode });
      return;
    }
    setStore((st) => st && { ...st, styles: st.styles.map((s) => (s.id === next.id ? next : s)) });
  }, []);
  const commit = useCallback(
    (prev: Style, next: Style) => {
      if (ro.current) {
        if (prev.balanceMode && next.balanceMode)
          setViewOverride({ id: next.id, mode: next.balanceMode });
        return;
      }
      const hh = h(prev.id);
      const original = canonicalRef.current.id === prev.id ? canonicalRef.current : prev;
      hh.past.push(original);
      if (hh.past.length > 100) hh.past.shift();
      hh.future = [];
      replace(
        original.balanceMode === "before" && next.balanceMode === "before"
          ? synchronizeBaseline(original, next)
          : next,
      );
      force((n) => n + 1);
    },
    [replace],
  );

  // Snapshot taken when an input gains focus; pushed once on first change.
  const editSnap = useRef<Style | null>(null);
  const edit = (next: Style) => {
    if (editSnap.current && style) {
      commit(editSnap.current, next);
      editSnap.current = null;
    } else
      replace(canonical.balanceMode === "before" ? synchronizeBaseline(canonical, next) : next);
  };

  const undo = () => {
    if (!activeStyle) return;
    const hh = h(style.id);
    const prev = hh.past.pop();
    if (!prev) return;
    hh.future.push(canonical);
    replace(prev);
    force((n) => n + 1);
  };
  const redo = () => {
    if (!activeStyle) return;
    const hh = h(style.id);
    const nxt = hh.future.pop();
    if (!nxt) return;
    hh.past.push(canonical);
    replace(nxt);
    force((n) => n + 1);
  };

  // ALT selection → balance on release
  const [selected, setSelected] = useState<string[]>([]);
  const selRef = useRef<string[]>([]);
  selRef.current = selected;
  const styleRef = useRef<Style | undefined>(activeStyle);
  styleRef.current = activeStyle;
  const [altHeld, setAltHeld] = useState(false);
  const sharedSelection = useRef(false);
  const [range, setRange] = useState<CellRange | null>(null);
  const [copied, setCopied] = useState<CellRange | null>(null);
  useEffect(() => {
    if (panel === "compare")
      comparePanel.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [panel]);
  const dragging = useRef(false);
  useEffect(() => {
    const up = () => {
      dragging.current = false;
    };
    window.addEventListener("mouseup", up);
    return () => window.removeEventListener("mouseup", up);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (ro.current) return;
      if (e.key === "Alt") {
        e.preventDefault();
        if (styleRef.current?.balanceMode === "after") setAltHeld(true);
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      }
      if (mod && (e.key.toLowerCase() === "y" || (e.key.toLowerCase() === "z" && e.shiftKey))) {
        e.preventDefault();
        redo();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key !== "Alt" || ro.current) return;
      e.preventDefault();
      setAltHeld(false);
      const s = styleRef.current;
      const ids = selRef.current;
      const shared = sharedSelection.current;
      if (s?.balanceMode !== "after") {
        sharedSelection.current = false;
        setSelected([]);
        return;
      }
      sharedSelection.current = false;
      setSelected([]);
      if (!s || ids.length < 2) {
        if (ids.length === 1) toast("Select at least 2 processes while holding Alt.");
        return;
      }
      if (shared && !canEditSharedOperators(s)) {
        toast.error("Switch to Line Balance and press Play to share operators.");
        return;
      }
      const view = sheetView(s);
      const all = [...view.inline, ...view.packing];
      const numberOf = (id: string) => all.findIndex((p) => p.id === id) + 1;
      if (shared) {
        if (ids.length !== 2) {
          toast.error("A shared operator must be exactly 2 processes. Select only 2.");
          return;
        }
        const selectedIds = new Set(ids);
        const extendsExistingPair = ids.some((id) => {
          const process = all.find((p) => p.id === id);
          const group = process ? sharedOperatorOf(process) : "";
          return (
            group &&
            all.some(
              (partner) => sharedOperatorOf(partner) === group && !selectedIds.has(partner.id),
            )
          );
        });
        if (extendsExistingPair) {
          toast.error(
            "This process already shares an operator. Remove its current tag before choosing a different pair.",
          );
          return;
        }
        const marked = markSharedOperator(all, ids, numberOf);
        commit(s, {
          ...view,
          inline: marked.slice(0, s.inline.length),
          packing: marked.slice(s.inline.length),
        });
        toast.success("Shared operator tagged — Pax unchanged");
        return;
      }
      const next = balanceSheet(s, ids);
      if (next === s) {
        toast.error(
          s.balanceMode === "after"
            ? "Press Play to balance Pax."
            : "Switch to Line Balance and press Play to balance Pax.",
        );
        return;
      }
      commit(s, next);
      toast.success(`Balanced ${ids.length} processes`, {
        description: ids.map((i) => `#${numberOf(i)}`).join(", "),
      });
    };
    const blur = () => {
      setAltHeld(false);
      setSelected([]);
      sharedSelection.current = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  });

  const focusId = useRef<string | null>(null);
  // Cell to re-focus after a row is moved (moving a DOM node can drop its focus).
  const refocus = useRef<{ row: string; col: string } | null>(null);
  const [dragRow, setDragRow] = useState<{ section: Section; id: string } | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null);
  useEffect(() => {
    if (refocus.current) {
      const { row, col } = refocus.current;
      refocus.current = null;
      document.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)?.focus();
    }
    if (!focusId.current) return;
    const el = document.querySelector<HTMLInputElement>(`[data-name="${focusId.current}"]`);
    el?.focus();
    focusId.current = null;
  });

  if (!store) return <div className="min-h-screen bg-background" />;

  const all = [...style.inline, ...style.packing];
  const m = computeMetrics(all);
  const hh = h(style.id);

  const insert = (section: Section, index: number) => {
    if (dataReadOnly) return;
    const p = newProcess();
    if (style.revDate) p.lastUpdate = style.revDate;
    const list = [...style[section]];
    list.splice(index, 0, p);
    focusId.current = p.id;
    commit(style, { ...style, [section]: list });
  };
  const moveRow = (section: Section, id: string, toIndex: number, keepFocusCol?: string) => {
    if (dataReadOnly) return;
    const next = moveProcess(style, section, id, toIndex);
    if (next === style) return;
    if (keepFocusCol) refocus.current = { row: id, col: keepFocusCol };
    setRange(null);
    setCopied(null);
    commit(style, next);
  };
  const remove = (section: Section, id: string) =>
    commit(style, { ...style, [section]: style[section].filter((p) => p.id !== id) });
  // The sheet catalog replaces both sections with its picked lists and remembers the setup it ends on.
  const applyCatalog = (r: SheetCatalogResult) => {
    setPickerSection(null);
    if (dataReadOnly) return;
    const { construction: _c, fastening: _f, ...rest } = style;
    setRange(null);
    setCopied(null);
    setSelected([]);
    commit(style, {
      ...rest,
      inline: r.inline,
      packing: r.packing,
      ...(r.construction ? { construction: r.construction } : {}),
      ...(r.fastening ? { fastening: r.fastening } : {}),
    });
    if (!r.suggested.length) return;
    suggestProcesses(
      department,
      r.suggested.map(({ section, name, machine, pax, qty }) => ({
        section,
        name,
        machine,
        ...(pax !== undefined ? { pax } : {}),
        ...(qty ? { qty } : {}),
      })),
    )
      .then((n) => {
        if (!n) return;
        toast.success(
          `${n} new process${n === 1 ? "" : "es"} suggested to the admin for the process list`,
        );
        // Other sheets can use it right away (still marked "?").
        return loadAdminSettings().then((a) =>
          setPending(
            pendingEntries(
              departmentOf(a.departments, department)?.suggested,
              catalogForDepartment(a.departments, department),
            ),
          ),
        );
      })
      .catch(() => {
        /* suggestions are best effort */
      });
  };
  const patch = (section: Section, id: string, f: Partial<Process>) => {
    if (readOnly) return;
    if (balancing && (paxLocked || Object.keys(f).some((key) => key !== "pax"))) return;
    edit({
      ...style,
      [section]: style[section].map((p) => {
        if (p.id !== id) return p;
        const updated = { ...p, ...f };
        if (Object.hasOwn(f, "remark")) {
          const shared = sharedOperatorOf(p);
          if (shared) updated.sharedRemark = shared;
          updated.remark = remarkTextOf(updated);
        }
        return updated;
      }),
    });
  };
  const changeRow = (section: Section, id: string, f: (p: Process) => Process) =>
    commit(style, { ...style, [section]: style[section].map((p) => (p.id === id ? f(p) : p)) });
  const lock = sheetLock(style, standards);
  // Older fastening badges did not record their text; look it up from the admin options.
  const dropTag = (section: Section, p: Process, index: number) => {
    const t = tagsOf(p)[index];
    const fallback =
      t && t.suffix === undefined && t.kind === "fastening"
        ? optionByTag(t.label, standards)?.suffix
        : undefined;
    changeRow(section, p.id, (row) => removeTag(row, index, fallback));
  };

  // A new sheet is set up on the page itself (template vs. Strobel/Bonding/blank), never in a popup.
  const addStyle = () => {
    if (readOnly) return;
    setSelected([]);
    setRange(null);
    setCopied(null);
    setRenaming(null);
    setSetupOpen(true);
  };
  const createStyle = (rows: NewSheetRows, name: string, setup?: SheetSetup) => {
    if (readOnly) return;
    setSetupOpen(false);
    const s = styleFromRows(rows, name, store.styles.length + 1, footer, setup);
    setSelected([]);
    setRange(null);
    setCopied(null);
    setRenaming(null);
    setStore({ ...store, styles: [...store.styles, s], activeId: s.id });
  };
  // Copy placed right after the original and opened, for what-if testing.
  const dupStyle = (id: string) => {
    const src = store.styles.find((s) => s.id === id);
    if (!src || readOnly) return;
    const copy = duplicateStyle(src, store.styles.map(sheetNameOf));
    const at = store.styles.indexOf(src) + 1;
    setSelected([]);
    setRange(null);
    setCopied(null);
    setRenaming(null);
    setStore({
      ...store,
      styles: [...store.styles.slice(0, at), copy, ...store.styles.slice(at)],
      activeId: copy.id,
    });
    toast.success(`Duplicated as "${sheetNameOf(copy)}"`);
  };
  const delStyle = async (id: string) => {
    if (
      readOnly ||
      !(await askConfirm({
        title: "Delete this style tab?",
        description: "Use Undo right after if you change your mind.",
        confirmLabel: "Delete",
        destructive: true,
      }))
    )
      return;
    const rest = store.styles.filter((s) => s.id !== id);
    setSelected([]);
    setRange(null);
    setCopied(null);
    setRenaming(null);
    history.current.delete(id);
    const next = store.activeId === id ? nearestVisible(store.styles, id) : store.activeId;
    // If only hidden sheets remain, the one opened comes back into the tab bar.
    setStore({ ...store, styles: setSheetHidden(rest, next, false), activeId: next });
  };
  // Opening a hidden sheet from All sheets brings its tab back (view-only just opens it).
  const openStyle = (id: string) => {
    setSelected([]);
    setRange(null);
    setSetupOpen(false);
    setStore({
      ...store,
      styles: readOnly ? store.styles : setSheetHidden(store.styles.map(pauseBalance), id, false),
      activeId: id,
    });
  };
  const moveStyle = (id: string, to: number) => {
    if (readOnly || to < 0) return;
    setStore({ ...store, styles: moveSheet(store.styles, id, to) });
  };
  const hideStyle = (id: string, hidden: boolean) => {
    if (readOnly) return;
    const styles = setSheetHidden(store.styles, id, hidden);
    if (styles === store.styles) {
      if (hidden) toast.error("Keep at least one sheet visible.");
      return;
    }
    const activeId = hidden && store.activeId === id ? nearestVisible(styles, id) : store.activeId;
    if (activeId !== store.activeId) {
      setSelected([]);
      setRange(null);
      setRenaming(null);
    }
    setStore({ ...store, styles, activeId });
    if (hidden) toast.success("Sheet hidden. Find it in All sheets.");
  };

  // Build the complete workbook first. A separate Save click preserves the user
  // activation required by the operating system's Save As dialog.
  const onExport = async (scope: ExportScope) => {
    if (!activeStyle || exportPhase) return;
    setExportOpen(false);
    setPreparedExport(null);
    setExportPhase("preparing");
    const base =
      store.styles.length === 1
        ? `${sheetNameOf(style)}_line_balance`
        : title || `line_balance_${today()}`;
    const filename = `${base.replace(/[^\w-]+/g, "_") || "line"}.xlsx`;
    const label =
      scope === "baseline"
        ? "Baseline"
        : scope === "after"
          ? "Line Balance"
          : "Baseline and Line Balance";
    try {
      const blob = await exportWorkbook(store.styles, {
        scope,
        logo,
        footer,
        ...(store.keptSheets?.length ? { kept: store.keptSheets } : {}),
      });
      setPreparedExport({ blob, filename, label });
      setExportPhase("ready");
    } catch (error) {
      console.error("Excel export failed", error);
      toast.error("Could not prepare the workbook. Please try again.");
      setExportPhase(null);
    }
  };
  const savePreparedExport = async () => {
    if (!preparedExport || exportPhase !== "ready") return;
    const prepared = preparedExport;
    setExportPhase("saving");
    let target: SaveTarget;
    try {
      // This must remain the first await in the Save click handler.
      target = await pickSaveTarget(prepared.filename);
    } catch {
      // Some browsers expose Save As but reject it because of their embedding policy.
      target = { status: "unsupported" };
    }
    if (target.status === "cancelled") {
      setExportPhase("ready");
      return;
    }
    try {
      await saveToTarget(prepared.blob, prepared.filename, target);
      toast.success(
        target.status === "picked"
          ? `Exported ${store.styles.length} sheet(s) — ${prepared.label}`
          : `Save As was unavailable; downloaded ${prepared.label}.`,
      );
      setPreparedExport(null);
      setExportPhase(null);
    } catch (error) {
      console.error("Excel save failed", error);
      toast.error(
        "The workbook is ready, but it could not be saved. Please try Save workbook again.",
      );
      setExportPhase("ready");
    }
  };
  const cancelPreparedExport = () => {
    if (exportPhase !== "ready") return;
    setPreparedExport(null);
    setExportPhase(null);
  };
  // Renaming a tab locks its name; clearing it (or typing the automatic name) returns to automatic.
  const finishRename = (save: boolean) => {
    if (!renaming) return;
    const s = store.styles.find((x) => x.id === renaming.id);
    setRenaming(null);
    if (!save || !s) return;
    const v = cleanSheetName(renaming.draft);
    const sheetName = v === autoSheetName(s) ? "" : v;
    if (sheetName !== (s.sheetName ?? "")) commit(s, { ...s, sheetName });
  };

  const bottleneckIds = bottleneckProcessIds(style);
  const field = { onFocus: () => (editSnap.current = canonical), readOnly: dataReadOnly };

  // ---- Excel-like grid: range selection, copy, paste ----
  const cellAt = (el: EventTarget | null) => {
    const t = (el as HTMLElement | null)?.closest?.<HTMLElement>("[data-row][data-col]");
    if (!t) return null;
    const row = all.findIndex((x) => x.id === t.dataset["row"]);
    const col = PROCESS_COLUMNS.indexOf(t.dataset["col"] as (typeof PROCESS_COLUMNS)[number]);
    return row < 0 || col < 0 ? null : { row, col };
  };
  const getVal = (p: Process, col: string) => {
    if (col === "remark") return remarkTextOf(p);
    const v = col === "date" ? p.lastUpdate : (p as unknown as Record<string, unknown>)[col];
    if ((col === "time" || col === "pax") && !v) return "";
    return String(v ?? "");
  };
  const setVal = (p: Process, col: string, v: string): Process => {
    if (balancing && (paxLocked || col !== "pax")) return p;
    if (col === "time" || col === "pax") return { ...p, [col]: parseFloat(v) || 0 };
    if (col === "date") return /^\d{4}-\d{2}-\d{2}$/.test(v) ? { ...p, lastUpdate: v } : p;
    if (col === "machine") return { ...p, machine: v.toUpperCase() };
    if (col === "remark") {
      const shared = sharedOperatorOf(p);
      return { ...p, remark: v, ...(shared ? { sharedRemark: shared } : {}) };
    }
    return { ...p, [col]: v };
  };
  const multi =
    range && (range.anchor.row !== range.focus.row || range.anchor.col !== range.focus.col);
  const onGridMouseDown = (e: React.MouseEvent) => {
    if (e.altKey || e.button !== 0) return;
    const c = cellAt(e.target);
    if (!c) {
      if (!(e.target as HTMLElement).closest("button")) setRange(null);
      return;
    }
    if (e.shiftKey && range) {
      e.preventDefault();
      setRange({ anchor: range.anchor, focus: c });
    } else setRange({ anchor: c, focus: c });
    dragging.current = true;
  };
  const onGridMouseOver = (e: React.MouseEvent) => {
    if (!dragging.current || !range) return;
    const c = cellAt(e.target);
    if (c && (c.row !== range.focus.row || c.col !== range.focus.col)) {
      setRange({ anchor: range.anchor, focus: c });
      // Keep keyboard focus inside the grid so Ctrl+C / Ctrl+V / Delete reach it.
      const el = (e.target as HTMLElement).closest<HTMLInputElement>("[data-row][data-col]");
      el?.focus({ preventScroll: true });
      if (el instanceof HTMLInputElement && el.type !== "number") el.setSelectionRange(0, 0);
      window.getSelection()?.removeAllRanges();
    }
  };
  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const c = cellAt(e.target);
    if (!c) return;
    if (isTextCaretKey(PROCESS_COLUMNS[c.col], e.key)) return;
    const mod = e.ctrlKey || e.metaKey;
    if (e.shiftKey && !mod && !e.altKey && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const base = range ?? { anchor: c, focus: c };
      const f = { ...base.focus };
      if (e.key === "ArrowUp") f.row = Math.max(0, f.row - 1);
      if (e.key === "ArrowDown") f.row = Math.min(all.length - 1, f.row + 1);
      if (e.key === "ArrowLeft") f.col = Math.max(0, f.col - 1);
      if (e.key === "ArrowRight") f.col = Math.min(PROCESS_COLUMNS.length - 1, f.col + 1);
      setRange({ anchor: base.anchor, focus: f });
      return;
    }
    if (mod && e.key.toLowerCase() === "c") {
      const t = e.target as HTMLInputElement;
      const hasText =
        !multi &&
        t.selectionStart != null &&
        t.selectionStart !== t.selectionEnd &&
        !(t.selectionStart === 0 && t.selectionEnd === t.value.length);
      if (hasText) return;
      e.preventDefault();
      const r = multi && range ? range : { anchor: c, focus: c };
      const b = rangeBounds(r);
      const grid = all
        .slice(b.r0, b.r1 + 1)
        .map((p) => PROCESS_COLUMNS.slice(b.c0, b.c1 + 1).map((col) => getVal(p, col)));
      void navigator.clipboard?.writeText(toTSV(grid));
      setCopied(r);
      toast.success(`Copied ${grid.length * (grid[0]?.length ?? 0)} cell(s)`);
    }
    if (e.key === "Escape") {
      setCopied(null);
      setRange(null);
    }
    if (e.key === "Delete" && multi && range && !readOnly) {
      e.preventDefault();
      const b = rangeBounds(range);
      const out = all.map((p, i) =>
        i < b.r0 || i > b.r1
          ? p
          : PROCESS_COLUMNS.slice(b.c0, b.c1 + 1).reduce(
              (q, col) => (col === "date" ? q : setVal(q, col, "")),
              p,
            ),
      );
      commit(style, {
        ...style,
        inline: out.slice(0, style.inline.length),
        packing: out.slice(style.inline.length),
      });
    }
  };
  const onGridPaste = (e: React.ClipboardEvent) => {
    const c = cellAt(e.target);
    if (!c) return;
    if (readOnly) {
      e.preventDefault();
      return;
    }
    const text = e.clipboardData.getData("text/plain");
    const grid = parseTSV(text);
    const single = grid.length === 1 && grid[0]!.length === 1;
    if (single && !multi) return; // normal paste into the focused input
    e.preventDefault();
    const start = multi && range ? { row: rangeBounds(range).r0, col: rangeBounds(range).c0 } : c;
    // A single value pasted over a range fills the whole range, like Excel.
    const b = multi && range && single ? rangeBounds(range) : null;
    const out = all.map((p, i) => {
      let q = p;
      if (b) {
        if (i < b.r0 || i > b.r1) return p;
        for (let col = b.c0; col <= b.c1; col++) q = setVal(q, PROCESS_COLUMNS[col]!, grid[0]![0]!);
        return q;
      }
      const line = grid[i - start.row];
      if (!line) return p;
      line.forEach((v, j) => {
        const col = PROCESS_COLUMNS[start.col + j];
        if (col) q = setVal(q, col, v);
      });
      return q;
    });
    commit(style, {
      ...style,
      inline: out.slice(0, style.inline.length),
      packing: out.slice(style.inline.length),
    });
    setCopied(null);
  };
  const cellCls = (row: number, col: string) => {
    const ci = PROCESS_COLUMNS.indexOf(col as (typeof PROCESS_COLUMNS)[number]);
    return `${multi && inRange(range, row, ci) ? "cell-in-range" : ""} ${inRange(copied, row, ci) ? "cell-copied" : ""}`;
  };

  const renderSection = (section: Section, label: string, offset: number) => {
    const list = style[section];
    return (
      <>
        <tr>
          <td colSpan={12} className="sheet-cell bg-muted text-sm font-bold tracking-widest">
            <div className="flex items-center justify-between">
              <span>{label}</span>
              <div className="flex items-center gap-3">
                <span className="font-mono font-normal text-muted-foreground">
                  {list.length} processes · {formatPax(list.reduce((a, p) => a + p.pax, 0))} pax
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setPickerSection(section)}
                  aria-label={`Add ${label} from process list`}
                  disabled={dataReadOnly}
                  aria-hidden={dataReadOnly || undefined}
                  tabIndex={dataReadOnly ? -1 : undefined}
                  className={dataReadOnly ? "invisible" : undefined}
                >
                  <Plus /> Process list
                </Button>
              </div>
            </div>
          </td>
        </tr>
        {list.length === 0 && (
          <tr>
            <td colSpan={12} className="sheet-cell py-4 text-center">
              {dataReadOnly ? (
                <span className="text-xs text-muted-foreground">
                  No {label.toLowerCase()} processes.
                </span>
              ) : (
                <Button size="sm" variant="outline" onClick={() => insert(section, 0)}>
                  <Plus /> Add first {label.toLowerCase()} process
                </Button>
              )}
            </td>
          </tr>
        )}
        {list.map((p, i) => {
          const pn = offset + i + 1;
          const gi = offset + i;
          const sel = selected.includes(p.id);
          const ld = loading(p, m.target);
          const onKey = (e: React.KeyboardEvent<HTMLElement>) => {
            const col = e.currentTarget.dataset["col"];
            if (isTextCaretKey(col, e.key)) return;
            if (
              e.altKey &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.shiftKey &&
              (e.key === "ArrowUp" || e.key === "ArrowDown")
            ) {
              e.preventDefault();
              moveRow(section, p.id, i + (e.key === "ArrowUp" ? -1 : 1), col);
              return;
            }
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
            if (e.key !== "Enter" && !e.key.startsWith("Arrow")) return;
            e.preventDefault();
            if (!col) return;
            if (e.key === "Enter" && col === "name") {
              insert(section, i + 1);
              return;
            }
            const idx = all.findIndex((x) => x.id === p.id);
            const target = nextCell(idx, col, e.key, all.length);
            if (!target) return;
            const nxt = all[target.row];
            const el =
              nxt &&
              document.querySelector<HTMLInputElement>(
                `[data-row="${nxt.id}"][data-col="${target.col}"]`,
              );
            if (el) {
              el.focus();
              el.select?.();
            }
          };
          const movements = supportMovementsOf(style, p.id);
          const support = supportOf(style, p.id);
          const colors = support ? supportColors(support) : undefined;
          const tint = colors ? { background: colors.background } : undefined;
          const tintText = colors ? { color: colors.color } : undefined;
          const shared = sharedOperatorOf(p);
          return (
            <Fragment key={p.id}>
              <tr
                onMouseDown={(e) => {
                  if (readOnly) return;
                  // Ctrl+click (Cmd on Mac) adds or removes the sheet lock's locking tag and text.
                  if (
                    (e.ctrlKey || e.metaKey) &&
                    !e.altKey &&
                    !e.shiftKey &&
                    e.button === 0 &&
                    !balancing &&
                    lock &&
                    !(e.target as HTMLElement).closest("button")
                  ) {
                    e.preventDefault();
                    e.stopPropagation();
                    const had = tagsOf(p).some((t) => t.kind === "locking");
                    changeRow(section, p.id, (row) =>
                      toggleLocking(row, { tag: lock.lockTag, suffix: lock.lockSuffix }),
                    );
                    toast.success(
                      had
                        ? `Removed ${lock.lockTag} from #${pn}`
                        : `Added ${lock.lockTag} to #${pn}`,
                    );
                    return;
                  }
                  if (!e.altKey) return;
                  if (!balancing) return;
                  if (e.shiftKey && !sharedOperatorEnabled) {
                    e.preventDefault();
                    sharedSelection.current = false;
                    setSelected([]);
                    toast.error("Switch to Line Balance and press Play to share operators.");
                    return;
                  }
                  if (!e.shiftKey && (!balancing || paxLocked)) {
                    toast.error(
                      balancing
                        ? "Press Play to balance Pax."
                        : "Switch to Line Balance and press Play to balance Pax.",
                    );
                    return;
                  }
                  e.preventDefault();
                  sharedSelection.current = e.shiftKey;
                  setSelected((s) =>
                    s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id],
                  );
                }}
                onDragOver={(e) => {
                  if (!dragRow || dragRow.section !== section) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  const r = e.currentTarget.getBoundingClientRect();
                  const after = e.clientY > r.top + r.height / 2;
                  if (dropAt?.id !== p.id || dropAt.after !== after) setDropAt({ id: p.id, after });
                }}
                onDrop={(e) => {
                  if (!dragRow || dragRow.section !== section) return;
                  e.preventDefault();
                  const from = list.findIndex((x) => x.id === dragRow.id);
                  let to = i + (dropAt?.id === p.id && dropAt.after ? 1 : 0);
                  if (from < to) to--;
                  moveRow(section, dragRow.id, to);
                  setDragRow(null);
                  setDropAt(null);
                }}
                data-row-state={
                  sel ? "selected" : bottleneckIds.has(p.id) ? "bottleneck" : undefined
                }
                data-support-highlighted={
                  movements.some((m) => m.support.id === highlightedSupportId) || undefined
                }
                className={`process-row group transition-colors ${altHeld ? "cursor-pointer" : ""} ${dragRow?.id === p.id ? "opacity-50" : ""} ${dropAt?.id === p.id && dragRow?.id !== p.id ? (dropAt.after ? "shadow-[inset_0_-2px_0_var(--color-primary)]" : "shadow-[inset_0_2px_0_var(--color-primary)]") : ""}`}
              >
                <td className="group/pn sheet-cell relative w-16 text-center font-mono">
                  {!dataReadOnly && (
                    <span
                      draggable
                      role="button"
                      aria-label={`Drag process ${pn} to reorder`}
                      title="Drag to reorder"
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", p.id);
                        setDragRow({ section, id: p.id });
                      }}
                      onDragEnd={() => {
                        setDragRow(null);
                        setDropAt(null);
                      }}
                      className="absolute inset-y-0 left-0 flex cursor-grab items-center px-0.5 text-muted-foreground opacity-0 transition group-hover/pn:opacity-100 active:cursor-grabbing"
                    >
                      <GripVertical className="size-3.5" />
                    </span>
                  )}
                  {pn}
                  {!dataReadOnly && (
                    <>
                      <span className="absolute inset-y-0 right-0 flex flex-col justify-center opacity-0 transition group-hover/pn:opacity-100 focus-within:opacity-100">
                        <button
                          aria-label="Move process up"
                          title="Move up (Alt+↑)"
                          disabled={i === 0}
                          onClick={() => moveRow(section, p.id, i - 1)}
                          className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                        >
                          <ChevronUp className="size-3.5" />
                        </button>
                        <button
                          aria-label="Move process down"
                          title="Move down (Alt+↓)"
                          disabled={i === list.length - 1}
                          onClick={() => moveRow(section, p.id, i + 1)}
                          className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                        >
                          <ChevronDown className="size-3.5" />
                        </button>
                      </span>
                      <button
                        aria-label="Insert process below"
                        onClick={() => insert(section, i + 1)}
                        className="absolute bottom-0 left-1/2 z-10 flex size-5 -translate-x-1/2 translate-y-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground opacity-0 shadow transition group-hover/pn:opacity-100 focus:opacity-100"
                      >
                        <Plus className="size-3" />
                      </button>
                    </>
                  )}
                </td>
                <td className={`sheet-cell ${cellCls(gi, "name")}`}>
                  <ProcessNameCell
                    name={p.name}
                    tags={tagsOf(p)}
                    onRemoveTag={dataReadOnly ? undefined : (i) => dropTag(section, p, i)}
                  >
                    <ProcessNameInput
                      readOnly={dataReadOnly}
                      id={p.id}
                      section={section}
                      value={p.name}
                      catalog={nameCatalog}
                      onFocus={field.onFocus}
                      onKeyDown={onKey}
                      onChange={(name) => patch(section, p.id, { name })}
                      onSelect={(entry) =>
                        patch(section, p.id, {
                          name: entry.name,
                          machine: entry.machine,
                          ...(entry.pax !== undefined ? { pax: entry.pax } : {}),
                          ...(entry.qty ? { qty: entry.qty } : {}),
                        })
                      }
                    />
                  </ProcessNameCell>
                </td>
                <td className={`sheet-cell w-20 ${cellCls(gi, "time")}`}>
                  <TimeCell
                    row={p.id}
                    value={p.time}
                    readOnly={dataReadOnly}
                    onFocus={field.onFocus}
                    onKeyDown={onKey}
                    onCommit={(time) =>
                      patch(section, p.id, {
                        time,
                        lastUpdate: new Date().toISOString().slice(0, 10),
                      })
                    }
                  />
                </td>
                <td className={`sheet-cell w-32 ${cellCls(gi, "date")}`}>
                  <DateCell
                    readOnly={dataReadOnly}
                    row={p.id}
                    value={p.lastUpdate}
                    onFocus={field.onFocus}
                    onKeyDown={onKey}
                    onChange={(v) => patch(section, p.id, { lastUpdate: v })}
                  />
                </td>
                <td
                  className={`sheet-cell text-center font-mono ${ld >= 0.995 ? "font-bold text-bad" : ld > 0 && ld < 0.7 ? "text-warn" : ""}`}
                >
                  {ld ? `${Math.round(ld * 100)}%` : "-"}
                </td>
                <td className="sheet-cell text-center font-mono">{standardTime(p).toFixed(2)}</td>
                <td className={`sheet-cell w-20 ${cellCls(gi, "pax")}`} style={tint}>
                  <input
                    data-row={p.id}
                    data-col="pax"
                    {...field}
                    readOnly={readOnly || paxLocked}
                    onKeyDown={onKey}
                    type="number"
                    step={0.0001}
                    min={0}
                    className="cell-input text-center font-mono"
                    style={tintText}
                    value={p.pax || ""}
                    onChange={(e) => patch(section, p.id, { pax: parseFloat(e.target.value) || 0 })}
                  />
                </td>
                <td className="sheet-cell text-center font-mono">{Math.round(hourlyOutput(p))}</td>
                <td className={`sheet-cell ${cellCls(gi, "machine")}`}>
                  <WideCell text={p.machine} textClass="text-[13px] uppercase">
                    <input
                      {...field}
                      onKeyDown={onKey}
                      className="cell-input text-center text-[13px] uppercase"
                      data-row={p.id}
                      data-col="machine"
                      value={p.machine}
                      onChange={(e) =>
                        patch(section, p.id, { machine: e.target.value.toUpperCase() })
                      }
                    />
                  </WideCell>
                </td>
                <td className={`sheet-cell w-16 ${cellCls(gi, "qty")}`}>
                  <input
                    {...field}
                    onKeyDown={onKey}
                    className="cell-input text-center"
                    data-row={p.id}
                    data-col="qty"
                    value={p.qty}
                    onChange={(e) => patch(section, p.id, { qty: e.target.value })}
                  />
                </td>
                <td className={`sheet-cell ${cellCls(gi, "remark")}`}>
                  <div className="flex items-center gap-1">
                    <input
                      {...field}
                      onKeyDown={onKey}
                      className="cell-input text-[13px]"
                      data-row={p.id}
                      data-col="remark"
                      value={remarkTextOf(p)}
                      onChange={(e) => patch(section, p.id, { remark: e.target.value })}
                    />
                    {shared && (
                      <span
                        title={"Shared operator: " + shared}
                        className="inline-flex h-5 shrink-0 items-center overflow-hidden rounded-full bg-warn/20 text-[10px] font-semibold leading-none text-warn"
                      >
                        <span className="px-2">
                          {all
                            .filter((candidate) => sharedOperatorOf(candidate) === shared)
                            .map(
                              (candidate) =>
                                "#" + (all.findIndex((row) => row.id === candidate.id) + 1),
                            )
                            .join(" \u2194 ")}
                        </span>
                        {sharedOperatorEnabled && (
                          <button
                            type="button"
                            title={`Remove: ${shared}`}
                            aria-label="Remove shared operator tag"
                            onClick={() => {
                              const out = clearSharedOperator(all, shared);
                              commit(style, {
                                ...style,
                                inline: out.slice(0, style.inline.length),
                                packing: out.slice(style.inline.length),
                              });
                            }}
                            className="inline-flex size-5 shrink-0 items-center justify-center px-1 hover:bg-warn/20"
                          >
                            <X className="size-3" />
                          </button>
                        )}
                      </span>
                    )}
                    {movements.map((movement) => (
                      <SupportRelationBadge
                        key={movement.support.id}
                        movement={movement}
                        numberOf={(id) => all.findIndex((row) => row.id === id) + 1}
                        onOpenChange={setHighlightedSupportId}
                        onRemove={
                          !readOnly && session === "playing"
                            ? () =>
                                commit(canonical, unsupport(canonical, movement.support.id, p.id))
                            : undefined
                        }
                      />
                    ))}
                  </div>
                </td>
                <td className="sheet-cell w-8 text-center">
                  {!dataReadOnly && (
                    <button
                      aria-label="Delete process"
                      className="text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:text-destructive"
                      onClick={() => remove(section, p.id)}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </td>
              </tr>
            </Fragment>
          );
        })}
      </>
    );
  };

  const headField = (label: string, k: keyof Style) => (
    <label key={k} className="flex items-center gap-2 text-xs">
      <span className="w-24 shrink-0 font-semibold text-muted-foreground">{label}</span>
      <input
        {...field}
        className="cell-input border-b border-input px-1 py-0.5 text-sm font-semibold"
        value={style[k] as string}
        onChange={(e) => edit({ ...style, [k]: e.target.value })}
      />
    </label>
  );

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      {/* Top bar */}
      <header
        ref={headerRef}
        className="sticky top-0 z-30 border-b border-border bg-card/90 backdrop-blur"
      >
        <div className="flex min-w-0 items-center gap-2 px-6 pt-3 text-sm">
          <BrandLogo markClassName="size-6" />
          {(workspaceName || title) && <span className="text-muted-foreground">/</span>}
          {workspaceName && (
            <span className="max-w-[12rem] truncate text-muted-foreground" title={workspaceName}>
              {workspaceName}
            </span>
          )}
          {workspaceName && title && <span className="text-muted-foreground">/</span>}
          {title && (
            <span className="max-w-[24rem] truncate font-semibold" title={title}>
              {title}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 px-6 py-3">
          {readOnly ? (
            <>
              <span
                className="flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                title="Opened without the password — changes are turned off"
              >
                <Eye className="size-3.5" /> View only
              </span>
              {onUnlock && (
                <Button size="sm" variant="outline" onClick={onUnlock}>
                  <KeyRound /> Unlock
                </Button>
              )}
            </>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={undo}
                disabled={!activeStyle || !hh.past.length}
                title="Undo (Ctrl+Z)"
              >
                <Undo2 /> Undo
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={redo}
                disabled={!activeStyle || !hh.future.length}
                title="Redo (Ctrl+Y)"
              >
                <Redo2 /> Redo
              </Button>
            </>
          )}
          <div className="mx-2 h-6 w-px bg-input" />
          <Button
            size="sm"
            disabled={!activeStyle}
            variant={panel === "charts" ? "default" : "outline"}
            onClick={() => setPanel(panel === "charts" ? "none" : "charts")}
          >
            <BarChart3 /> Graphs
          </Button>
          {canCompare(canonical) && (
            <Button
              size="sm"
              variant={panel === "compare" ? "default" : "outline"}
              onClick={() => setPanel(panel === "compare" ? "none" : "compare")}
            >
              <GitCompare /> Compare
            </Button>
          )}
          <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
            {!readOnly && (
              <div
                className="flex items-center gap-1.5 text-xs text-muted-foreground"
                title="Saves automatically"
                data-testid="autosave-status"
              >
                {saveState === "saving" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
                  </>
                ) : saveState === "full" ? (
                  <>
                    <AlertCircle className="h-3.5 w-3.5 text-destructive" /> Storage full
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5 text-good" /> {savedLabel}
                  </>
                )}
              </div>
            )}
            {!readOnly && <></>}
            <Button
              size="sm"
              disabled={!activeStyle || !!exportPhase}
              onClick={() => setExportOpen(true)}
              title="Choose Baseline, Line Balance, or both, then choose where to save"
            >
              <Download /> Export .xlsx
            </Button>
            {onClose && (
              <Button
                size="sm"
                variant="outline"
                onClick={close}
                disabled={closing}
                aria-label="Close spreadsheet"
                title="Save and return to the workspace"
              >
                {closing ? <Loader2 className="animate-spin" /> : <X />} Close
              </Button>
            )}
          </div>
        </div>
        {/* Tabs */}
        {activeStyle && (
          <SheetTabs
            styles={store.styles}
            activeId={style.id}
            readOnly={readOnly}
            renaming={renaming}
            onRenamingChange={setRenaming}
            onFinishRename={finishRename}
            onOpen={openStyle}
            onMove={moveStyle}
            onHide={hideStyle}
            onDuplicate={dupStyle}
            onDelete={delStyle}
          >
            {!readOnly && (
              <Button
                size="sm"
                variant={setupOpen ? "secondary" : "ghost"}
                aria-pressed={setupOpen}
                onClick={addStyle}
                className="mb-1 ml-1"
              >
                <Plus /> Style
              </Button>
            )}
            {!!store.keptSheets?.length && (
              <span
                className="mb-1.5 ml-auto shrink-0 whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                title={`${store.keptSheets.map((k) => k.name).join(", ")}\n${KEPT_NOTE}`}
              >
                +{store.keptSheets.length} kept Excel sheet
                {store.keptSheets.length === 1 ? "" : "s"}
              </span>
            )}
          </SheetTabs>
        )}
        {/* Overlays the page (absolute) so docking never shifts the sheet and makes the scroll jump. */}
        {kpiShown && activeStyle && (
          <KpiBar style={style} visible={kpiDocked} balance={balanceControl} />
        )}
      </header>

      {pickerSection && activeStyle && (
        <SheetCatalogPicker
          key={`${style.id}:${pickerSection}`}
          section={pickerSection}
          style={style}
          catalog={catalog}
          pending={pending}
          standards={standards}
          onClose={() => setPickerSection(null)}
          onApply={applyCatalog}
        />
      )}

      {!readOnly && (!activeStyle || setupOpen) ? (
        <main className="mx-auto max-w-[1600px] p-4 sm:py-10">
          <NewSheetPanel
            first={!activeStyle}
            title={title}
            onRename={onRename}
            templates={templates}
            standards={standards}
            catalog={catalog}
            onCreate={createStyle}
            onCancel={activeStyle ? () => setSetupOpen(false) : undefined}
          />
        </main>
      ) : !activeStyle ? (
        <main className="mx-auto flex min-h-[65dvh] max-w-[1600px] items-center justify-center p-4">
          <div className="bento flex w-full max-w-lg flex-col items-center gap-5 p-10 text-center">
            <h1 className="text-2xl font-semibold">{title || "efficIEncy"}</h1>
            <p className="text-sm text-muted-foreground">This spreadsheet has no sheets yet.</p>
          </div>
        </main>
      ) : (
        <main className="mx-auto max-w-[1600px] space-y-6 p-4 pb-20 sm:px-6 sm:pt-6 sm:pb-24">
          <div ref={kpiRef}>
            <KpiStrip style={style} balance={balanceControl} />
          </div>
          {/* Sheet header */}
          <section className="bento sheet-frame overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] border-b border-grid-line">
              <div className="flex flex-col justify-center gap-3 p-4">
                <h1 className="text-center text-base font-bold tracking-wide">
                  DTP ASSEMBLY PRODUCTION ANALYSIS
                </h1>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="sm:col-span-2">{headField("Style Name", "styleName")}</div>
                  {headField("Production No.", "productionNo")}
                  {headField("MTL #", "mtl")}
                </div>
              </div>
              <StylePhoto
                readOnly={dataReadOnly}
                image={style.image}
                alt={style.styleName}
                onChange={(image) => commit(style, { ...style, image })}
              />
            </div>
            <table className="w-full min-w-[calc(58.5rem+220px)] table-fixed border-collapse text-sm">
              <tbody>
                <tr>
                  <td className="sheet-cell sheet-head">Line balance%</td>
                  <td className="sheet-cell text-center text-lg font-bold">
                    {Math.round(m.lineBalance * 100)}%
                  </td>
                  <td className="sheet-cell sheet-head">Total standard time (sec)</td>
                  <td className="sheet-cell text-center font-mono">{m.totalST.toFixed(2)}</td>
                  <td className="sheet-cell sheet-head" title="Unit Productivity Per Hour">
                    UPPH
                  </td>
                  <td className="sheet-cell bg-highlight text-center font-mono font-bold text-highlight-foreground">
                    {m.upph.toFixed(1)}
                  </td>
                  <td className="sheet-cell sheet-head" title="Standard Minute Value">
                    SMV
                  </td>
                  <td className="sheet-cell bg-highlight text-center font-mono font-bold text-highlight-foreground">
                    {m.smv.toFixed(2)}
                  </td>
                  <td className="sheet-cell sheet-head">Document No.</td>
                  <td className="sheet-cell">
                    <input
                      {...field}
                      className="cell-input"
                      value={style.docNo}
                      onChange={(e) => edit({ ...style, docNo: e.target.value })}
                    />
                  </td>
                </tr>
                <tr>
                  <td className="sheet-cell sheet-head">Bottleneck time</td>
                  <td className="sheet-cell text-center font-mono">{m.bottleneck.toFixed(1)}</td>
                  <td className="sheet-cell sheet-head">Flow time</td>
                  <td className="sheet-cell text-center font-mono">{Math.round(m.flow)}</td>
                  <td className="sheet-cell sheet-head" colSpan={1}>
                    Target Output / Hr
                  </td>
                  <td className="sheet-cell text-center font-mono font-bold">
                    {Math.round(m.target)}
                  </td>
                  <td className="sheet-cell sheet-head">Actual Manpower</td>
                  <td className="sheet-cell text-center font-mono font-bold">
                    {formatPax(m.manpower)}
                  </td>
                  <td className="sheet-cell sheet-head">Revision No. / Date</td>
                  <td className="sheet-cell">
                    <div className="flex gap-1">
                      <input
                        {...field}
                        className="cell-input w-12"
                        placeholder="Rev"
                        value={style.revNo}
                        onChange={(e) => edit({ ...style, revNo: e.target.value })}
                      />
                      <DateCell
                        readOnly={dataReadOnly}
                        className="cell-input text-left text-[13px]"
                        value={style.revDate}
                        onFocus={field.onFocus}
                        onChange={(v) =>
                          edit({
                            ...style,
                            revDate: v,
                            inline: style.inline.map((p) => ({ ...p, lastUpdate: v })),
                            packing: style.packing.map((p) => ({ ...p, lastUpdate: v })),
                          })
                        }
                      />
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </section>

          {readOnly ? (
            <p className="text-xs text-muted-foreground">View only. Unlock to edit.</p>
          ) : (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {(
                [
                  ["Enter", "New row"],
                  ["Alt+↑/↓", "Move row"],
                  ...(balancing ? [["Alt+click", "Balance Pax"]] : []),
                  ...(sharedOperatorEnabled ? [["Alt+Shift+click", "Share operator"]] : []),
                  ...(lock ? [["Ctrl+click", lock.lockTag]] : []),
                  ["Shift+click", "Select cells"],
                  ["Ctrl+C / V", "Copy / paste"],
                ] as [string, string][]
              ).map(([k, v]) => (
                <span key={k} className="whitespace-nowrap">
                  <kbd className="rounded border border-input bg-card px-1 font-mono">{k}</kbd> {v}
                </span>
              ))}
              {altHeld && (
                <span className="font-semibold text-primary">
                  Selecting… {selected.length} chosen
                </span>
              )}
            </p>
          )}

          {/* Process table */}
          <section className="bento sheet-frame overflow-hidden">
            <table className="w-full min-w-[calc(58.5rem+220px)] table-fixed border-collapse text-sm">
              {/* Fixed widths: hovering or editing a long name never resizes a column. */}
              <colgroup>
                {PROCESS_COL_WIDTHS.map((w, i) => (
                  <col key={i} style={w ? { width: w } : { minWidth: 220 }} />
                ))}
              </colgroup>
              <thead>
                <tr className="text-[13px]">
                  {[
                    "PN",
                    "Process Name",
                    "Process Time",
                    "Last Update",
                    "Loading",
                    "Standard Time",
                    "Pax",
                    "Hourly Output",
                    "Machine",
                    "Quantity",
                    "Remarks",
                    "",
                  ].map((t, i) => (
                    <th key={i} className="sheet-cell sheet-head py-3">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody
                className="font-medium"
                onMouseDown={onGridMouseDown}
                onMouseOver={onGridMouseOver}
                onKeyDown={onGridKeyDown}
                onPaste={onGridPaste}
              >
                {renderSection("inline", "IN-LINE", 0)}
                {renderSection("packing", "PACKING", style.inline.length)}
              </tbody>
            </table>
          </section>

          <Dialog open={panel !== "none"} onOpenChange={(o) => !o && setPanel("none")}>
            <DialogContent
              className="max-h-[90dvh] overflow-y-auto sm:max-w-7xl"
              aria-describedby={undefined}
            >
              <DialogHeader>
                <DialogTitle>
                  {panel === "compare" ? "Before / After comparison" : "Graphs"}
                </DialogTitle>
              </DialogHeader>
              {panel === "charts" && (
                <>
                  <GraphsPanel style={style} canonical={canonical} />
                </>
              )}
              {panel === "compare" && (
                <section ref={comparePanel}>
                  <SheetCompare style={canonical} />
                </section>
              )}
            </DialogContent>
          </Dialog>

          {/* Sign-off */}
          <section className="bento mt-4">
            <div className="grid grid-cols-1 gap-4 p-6 sm:grid-cols-2 lg:grid-cols-4">
              {FOOTER_FIELDS.map(([key, label]) => (
                <div key={key} className="min-w-0 space-y-1">
                  <div className="bento-label">{label}</div>
                  <div className="whitespace-pre-wrap break-words text-sm font-semibold">
                    {footer[key] || "—"}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </main>
      )}
      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} onSelect={onExport} />
      <ExportProgress
        phase={exportPhase}
        onSave={savePreparedExport}
        onCancel={cancelPreparedExport}
      />
    </div>
  );
}
