import type { Color, Workbook, Worksheet } from "exceljs";
import type { Process, Style } from "./line";
import type { FooterSignoff } from "./footer-signoff";
import {
  autoSheetName,
  bottleneckProcessIds,
  cleanSheetName,
  EXCEL_SHEET_MAX,
  newProcess,
  newStyle,
  sheetNameOf,
  sheetView,
  supportOf,
  today,
  uid,
  uniqueSheetName,
  workbookRemarkOf,
} from "./line";

const GRAY = "FFD9D9D9";
const YELLOW = "FFFFFF00";
// Excel's opaque equivalent of the grid's soft coral bottleneck highlight.
const BOTTLENECK_FILL = "FFFFEBE9";
const thin = { style: "thin" as const, color: { argb: "FF000000" } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

/** Convert the UI's support HSL colors into opaque Excel ARGB colors. */
function hslArgb(hue: number, saturation: number, lightness: number): string {
  const h = (((hue % 360) + 360) % 360) / 30;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (offset: number) => {
    const k = (offset + h) % 12;
    const value = lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  };
  return `FF${channel(0)}${channel(8)}${channel(4)}`;
}

/** Resolve direct and theme colors (including tint) to opaque Excel ARGB. */
function resolveArgb(
  color: (Partial<Color> & { indexed?: number; tint?: number }) | undefined,
  theme: string[],
): string | undefined {
  if (!color) return undefined;
  const indexed = ["000000", "FFFFFF", "FF0000", "00FF00", "0000FF", "FFFF00", "FF00FF", "00FFFF"];
  let raw = color.argb;
  if (!raw && color.theme !== undefined) raw = theme[color.theme];
  if (!raw && color.indexed !== undefined && color.indexed < 16) raw = indexed[color.indexed % 8];
  if (!raw || !/^(?:[\da-f]{6}|[\da-f]{8})$/i.test(raw)) return undefined;
  if (raw.length === 8 && raw.slice(0, 2) === "00") return undefined;
  const rgb = raw.slice(-6);
  const tint = Math.max(-1, Math.min(1, color.tint ?? 0));
  const channels = [0, 2, 4].map((offset) => {
    const v = parseInt(rgb.slice(offset, offset + 2), 16);
    return Math.round(tint < 0 ? v * (1 + tint) : v + (255 - v) * tint)
      .toString(16)
      .padStart(2, "0");
  });
  return `FF${channels.join("").toUpperCase()}`;
}

function workbookTheme(wb: Workbook): string[] {
  const fallback = [
    "FFFFFF",
    "000000",
    "EEECE1",
    "1F497D",
    "4F81BD",
    "C0504D",
    "9BBB59",
    "8064A2",
    "4BACC6",
    "F79646",
    "0000FF",
    "800080",
  ];
  const xml = (wb.model as unknown as { themes?: { theme1?: string } }).themes?.theme1;
  if (!xml) return fallback;
  return [
    "lt1",
    "dk1",
    "lt2",
    "dk2",
    "accent1",
    "accent2",
    "accent3",
    "accent4",
    "accent5",
    "accent6",
    "hlink",
    "folHlink",
  ].map((key, i) => {
    const block = xml.match(new RegExp(`<a:${key}>([\\s\\S]*?)</a:${key}>`))?.[1];
    return block?.match(/(?:lastClr|val)="([\da-f]{6})"/i)?.[1] ?? fallback[i] ?? "000000";
  });
}

/** Neutral fills are table formatting, not supported-process markings. */
function colorHue(argb: string): number | undefined {
  const [r = 0, g = 0, b = 0] = [2, 4, 6].map(
    (offset) => parseInt(argb.slice(offset, offset + 2), 16) / 255,
  );
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    delta = max - min;
  if (delta < 0.02) return undefined;
  const h = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return (h * 60 + 360) % 360;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Format a calendar date (YYYY-MM-DD) as dd-MMM-yy without any timezone conversion. */
function fmtDate(iso: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  if (!m || !month) return iso;
  return `${m[3]}-${month}-${m[1]!.slice(2)}`;
}

function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    if (typeof Image === "undefined") return resolve({ w: 1, h: 1 });
    setTimeout(() => resolve({ w: 1, h: 1 }), 3000); // some environments never load images
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
    img.onerror = () => resolve({ w: 1, h: 1 });
    img.src = src;
  });
}

/** Excel's on-screen pixel width for a stored column width (default 7 px digit font). */
export function columnPx(width: number) {
  return Math.trunc(((256 * width + Math.trunc(128 / 7)) / 256) * 7);
}
const rowPx = (points: number) => Math.round((points * 96) / 72);
const EMU_PER_PX = 9525;

/**
 * Where an image of w×h px sits so it is centered in a box spanning columns [firstCol, firstCol + widths.length)
 * of one row; offsets are walked across the columns so a merged box stays exact.
 */
export function centeredAnchor(
  firstCol: number,
  widths: number[],
  boxH: number,
  w: number,
  h: number,
) {
  let x = Math.max(0, Math.round((sum(widths) - w) / 2));
  let col = firstCol;
  for (const cw of widths) {
    if (x < cw) break;
    x -= cw;
    col++;
  }
  const y = Math.max(0, Math.round((boxH - h) / 2));
  return {
    nativeCol: col,
    nativeColOff: x * EMU_PER_PX,
    nativeRow: 0,
    nativeRowOff: y * EMU_PER_PX,
  };
}
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/** Largest w×h that fits inside the box while keeping the image's shape (no stretching). */
export function containSize(img: { w: number; h: number }, boxW: number, boxH: number) {
  const s = Math.min(boxW / img.w, boxH / img.h);
  return { width: Math.max(1, Math.round(img.w * s)), height: Math.max(1, Math.round(img.h * s)) };
}

/** Center-crops a photo to the box's shape (like object-fit: cover). Null when the browser can't draw it. */
function coverCrop(src: string, boxW: number, boxH: number): Promise<string | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined" || typeof Image === "undefined") return resolve(null);
    setTimeout(() => resolve(null), 3000); // some environments never load images
    const img = new Image();
    img.onload = () => {
      try {
        const iw = img.naturalWidth,
          ih = img.naturalHeight;
        if (!iw || !ih) return resolve(null);
        const target = boxW / boxH;
        const sw = iw / ih > target ? ih * target : iw;
        const sh = iw / ih > target ? ih : iw / target;
        // Keep detail: draw at up to 2x the cell size, never upscaling the source.
        const scale = Math.min(2, sw / boxW);
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(boxW * scale));
        c.height = Math.max(1, Math.round(boxH * scale));
        const ctx = c.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.9));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function imagePart(dataUrl: string) {
  const m = dataUrl.match(/^data:image\/(png|jpe?g|gif);base64,(.*)$/);
  return m
    ? { base64: m[2]!, extension: (m[1] === "jpg" ? "jpeg" : m[1]) as "png" | "jpeg" | "gif" }
    : null;
}

/** Lays one style out on a worksheet of an existing workbook. */
async function writeSheet(
  wb: Workbook,
  ws: Worksheet,
  style: Style,
  logoId?: number,
  logoSize = { w: 1, h: 1 },
) {
  ws.columns = [
    { width: 2 },
    { width: 5 },
    { width: 30 },
    { width: 14 },
    { width: 13 },
    { width: 13 },
    { width: 11 },
    { width: 14 },
    { width: 10 },
    { width: 13 },
    { width: 28 },
    { width: 13 },
    { width: 44 },
  ];
  const font = { name: "Arial", size: 10 };
  const bold = { ...font, bold: true };
  const center = { vertical: "middle" as const, horizontal: "center" as const, wrapText: true };

  ws.mergeCells("B1:C1");
  ws.mergeCells("D1:L1");
  const title = ws.getCell("D1");
  title.value = {
    richText: [
      { text: "DTP ASSEMBLY PRODUCTION ANALYSIS\n", font: { ...bold, size: 12 } },
      { text: `Production No: ${style.productionNo || "-"}`, font },
    ],
  };
  title.alignment = center;
  ws.getRow(1).height = 120;
  const headerH = rowPx(120);
  // Style photo: center-cropped to fill M1 exactly (no stretching), with a hairline inset so cell borders show.
  if (style.image) {
    const widths = [columnPx(ws.getColumn(13).width ?? 44)];
    const inset = 2;
    const boxW = widths[0]! - inset * 2,
      boxH = headerH - inset * 2;
    const cropped = await coverCrop(style.image, boxW, boxH);
    const part = imagePart(cropped ?? style.image);
    if (part) {
      // Without a canvas (never in a real browser) fall back to fitting the whole photo, still unstretched.
      const ext = cropped
        ? { width: boxW, height: boxH }
        : containSize(await imageSize(style.image), boxW, boxH);
      ws.addImage(wb.addImage(part), {
        tl: centeredAnchor(12, widths, headerH, ext.width, ext.height),
        ext,
      } as unknown as Parameters<Worksheet["addImage"]>[1]);
    }
  }
  // Default logo: whole logo shown, scaled to fit B1:C1 keeping its shape, centered both ways.
  if (logoId !== undefined) {
    const widths = [columnPx(ws.getColumn(2).width ?? 5), columnPx(ws.getColumn(3).width ?? 30)];
    const pad = 8;
    const ext = containSize(logoSize, sum(widths) - pad * 2, headerH - pad * 2);
    ws.addImage(logoId, {
      tl: centeredAnchor(1, widths, headerH, ext.width, ext.height),
      ext,
    } as unknown as Parameters<Worksheet["addImage"]>[1]);
  }

  const rows = [...style.inline, ...style.packing];
  const first = 7;
  const inlineStart = first;
  const packingHeader = inlineStart + style.inline.length;
  const last = packingHeader + style.packing.length;
  const Jr = `J${first}:J${last}`;
  const Hr = `H${first}:H${last}`;
  const Ir = `I${first}:I${last}`;

  const label = (addr: string, text: string, merge?: string) => {
    if (merge) ws.mergeCells(merge);
    const c = ws.getCell(addr);
    c.value = text;
    c.font = bold;
    c.alignment = center;
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GRAY } };
  };
  const val = (addr: string, v: unknown, fmt?: string, merge?: string, fill?: string) => {
    if (merge) ws.mergeCells(merge);
    const c = ws.getCell(addr);
    c.value = v as never;
    c.font = fill ? bold : font;
    c.alignment = center;
    if (fmt) c.numFmt = fmt;
    if (fill) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
  };

  label("B2", "Style Name", "B2:C2");
  val("D2", style.styleName, undefined, "D2:E2");
  label("F2", "Total standard time (sec)");
  val("G2", { formula: `SUM(${Hr})` }, "0.00");
  label("H2", "UPPH");
  ws.getCell("H2").note = "Unit Productivity Per Hour";
  val("I2", { formula: `IFERROR(K3/K4,0)` }, "0.0", undefined, YELLOW);
  label("J2", "SMV");
  val("K2", { formula: `IFERROR((60/K3)*K4,0)` }, "0.00", undefined, YELLOW);
  label("L2", "Document No.");
  val("M2", style.docNo);
  label("B3", "MTL #", "B3:C3");
  val("D3", style.mtl, undefined, "D3:E3");
  label("F3", "Bottleneck time");
  val("G3", { formula: `IFERROR(3600/K3,0)` }, "0.0");
  label("H3", "Target Output per Hour", "H3:J3");
  val("K3", { formula: `IFERROR(MIN(${Jr}),0)` }, "0");
  label("L3", "Revision No.");
  val("M3", style.revNo);
  label("B4", "Line balance%", "B4:C4");
  val("D4", { formula: `IFERROR(G2/G4,0)` }, "0%", "D4:E4");
  label("F4", "Flow time");
  val("G4", { formula: `G3*K4` }, "0");
  label("H4", "Actual Manpower", "H4:J4");
  val("K4", { formula: `SUM(${Ir})` }, "0.0000");
  label("L4", "Revision Date:");
  val("M4", fmtDate(style.revDate));
  [2, 3, 4].forEach((r) => (ws.getRow(r).height = 30));

  const heads = [
    "PN",
    "Process Name",
    "",
    "Process Time",
    "Last Update",
    "Loading",
    "Standard Time",
    "Pax",
    "Hourly Output",
    "Machine",
    "Quantity",
    "Remarks",
  ];
  heads.forEach((h, i) => h && label(`${String.fromCharCode(66 + i)}5`, h));
  ws.mergeCells("C5:D5");
  ws.getRow(5).height = 36;

  const section = (r: number, text: string) => {
    ws.mergeCells(`B${r}:M${r}`);
    const c = ws.getCell(`B${r}`);
    c.value = text;
    c.font = bold;
    c.alignment = { vertical: "middle", horizontal: "left" };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFEFEF" } };
  };
  section(6, "IN-LINE");

  let pn = 0;
  const bottleneckIds = bottleneckProcessIds(style);
  const writeRow = (r: number, p: Process) => {
    pn++;
    ws.mergeCells(`C${r}:D${r}`);
    const set = (col: string, v: unknown, fmt?: string, b = false, left = false) => {
      const c = ws.getCell(`${col}${r}`);
      c.value = v as never;
      c.font = b ? bold : font;
      c.alignment = left ? { vertical: "middle", horizontal: "left", wrapText: true } : center;
      if (fmt) c.numFmt = fmt;
    };
    set("B", pn);
    set("C", p.name, undefined, false, true);
    set("E", p.time);
    set("F", fmtDate(p.lastUpdate), undefined, true);
    set("G", { formula: `IFERROR($K$3/J${r},0)` }, "0%");
    set("H", { formula: `E${r}*1.1` }, "0.00");
    set("I", p.pax, "0.0000");
    if (bottleneckIds.has(p.id)) {
      for (let col = 2; col <= 13; col++) {
        ws.getCell(r, col).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: BOTTLENECK_FILL },
        };
      }
    }
    const support = supportOf(style, p.id);
    if (support) {
      const paxCell = ws.getCell(`I${r}`);
      paxCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: support.fillArgb ?? hslArgb(support.hue, 0.75, 0.85) },
      };
      paxCell.font = {
        ...bold,
        color: { argb: support.fontArgb ?? hslArgb(support.hue, 0.6, 0.2) },
      };
    }
    set("J", { formula: `IFERROR((3600/H${r})*I${r},0)` }, "0");
    set("K", p.machine);
    set("L", p.qty);
    set("M", workbookRemarkOf(style, p), undefined, false, true);
    ws.getRow(r).height = 30;
  };
  style.inline.forEach((p, i) => writeRow(inlineStart + i, p));
  section(packingHeader, "PACKING");
  style.packing.forEach((p, i) => writeRow(packingHeader + 1 + i, p));
  const end = packingHeader + style.packing.length;
  // fix ranges if packing exists (header row shifts rows by one)
  void rows;

  const f = end + 1;
  // Split "NAME (TITLE)" into a bold name row and a title row; old saves may lack these fields.
  const split = (v: string | undefined, fallback: string): [string, string] => {
    const s = (v ?? fallback).trim();
    const m = s.match(/^(.*?)\s*\((.*)\)\s*$/);
    return m ? [m[1]!.trim(), m[2]!.trim()] : [s, ""];
  };
  ws.mergeCells(`B${f}:M${f}`);
  const prep = split(style.preparedBy, "")[0];
  const prepCell = ws.getCell(`B${f}`);
  prepCell.value = {
    richText: [
      { text: "PREPARED BY:  ", font: bold },
      { text: prep, font: bold },
    ],
  };
  prepCell.alignment = { vertical: "middle", horizontal: "left" };
  ws.getRow(f).height = 34;
  ws.mergeCells(`B${f + 1}:F${f + 1}`);
  ws.getCell(`B${f + 1}`).value = "REVIEWED BY:";
  ws.getCell(`B${f + 1}`).font = bold;
  ws.mergeCells(`G${f + 1}:K${f + 1}`);
  ws.getCell(`G${f + 1}`).value = "CHECKED BY:";
  ws.getCell(`G${f + 1}`).font = bold;
  ws.mergeCells(`L${f + 1}:M${f + 1}`);
  ws.getCell(`L${f + 1}`).value = "APPROVED BY:";
  ws.getCell(`L${f + 1}`).font = bold;
  [f + 2, f + 3].forEach((r) => {
    ws.mergeCells(`B${r}:F${r}`);
    ws.mergeCells(`G${r}:K${r}`);
    ws.mergeCells(`L${r}:M${r}`);
  });
  (
    [
      ["B", split(style.reviewedBy, "CHRISTIAN KLEIN LABANDELO (IE STAFF)")],
      ["G", split(style.checkedBy, "BEYOND HUANG (IE SPECIALIST)")],
      ["L", split(style.approvedBy, "RHANDIE MILO (IE MANAGER / ASSEMBLY MANAGER)")],
    ] as const
  ).forEach(([c, [n, t]]) => {
    const a = ws.getCell(`${c}${f + 2}`);
    a.value = n;
    a.font = bold;
    a.alignment = { horizontal: "center" };
    const b = ws.getCell(`${c}${f + 3}`);
    b.value = t;
    b.alignment = { horizontal: "center" };
  });

  for (let r = 1; r <= f + 3; r++) for (let c = 2; c <= 13; c++) ws.getCell(r, c).border = border;

  // Recompute range-based formulas now that row count is final
  const J = `J7:J${end}`,
    H = `H7:H${end}`,
    I = `I7:I${end}`;
  ws.getCell("G2").value = { formula: `SUM(${H})` } as never;
  ws.getCell("K3").value = { formula: `IFERROR(MIN(${J}),0)` } as never;
  ws.getCell("K4").value = { formula: `SUM(${I})` } as never;
}

/** Hidden sheet mapping shortened Excel tab names back to the full app sheet names. */
const FULL_NAMES_SHEET = "LB Sheet Names";
const FULL_NAMES_MARKER = "line-balancer:full-sheet-names";
const BALANCE_MARKER = "line-balancer:before-after:v1";
export type ExportScope = "baseline" | "after" | "both";
type BalancePayload = Partial<Style> & { exportScope?: ExportScope; beforeTab?: string };

/** Remove Baseline-only fields when the chosen export must not contain them. */
function withoutBaseline(p: Process): Process {
  const { basePax: _pax, baseRemark: _remark, baseLastUpdate: _date, ...rest } = p;
  return rest;
}

/** Serialize one app sheet's restorable state without duplicating it as a visible import tab. */
function balancePayload(style: Style, scope?: ExportScope, beforeTab?: string): string {
  const source =
    scope === "baseline"
      ? sheetView(style, "before")
      : scope === "after"
        ? sheetView(style, "after")
        : style;
  const portable = scope === "baseline" || scope === "after";
  const rows = (list: Process[]) => (portable ? list.map(withoutBaseline) : list);
  const current = new Map([...source.inline, ...source.packing].map((p) => [p.id, p]));
  const supports =
    scope === "after"
      ? (source.supports ?? [])
          .map((sp) => ({
            ...sp,
            // Colors and group membership survive; no earlier manpower is hidden in a Line Balance-only file.
            before: sp.before.flatMap((old) => {
              const p = current.get(old.id);
              return p ? [withoutBaseline(p)] : [];
            }),
          }))
          .filter((sp) => sp.before.length > 0)
      : (source.supports ?? []);
  const payload: BalancePayload = {
    ...(scope ? { exportScope: scope } : {}),
    ...(beforeTab ? { beforeTab } : {}),
    ...(scope !== "baseline"
      ? {
          balanceMode: scope === "after" ? "after" : source.balanceMode,
          isBalanced: source.isBalanced,
          balanceStatus:
            scope === "after"
              ? "stopped"
              : source.balanceStatus === "playing"
                ? "paused"
                : source.balanceStatus,
        }
      : {}),
    ...(scope === "after" ? { baselineMissing: true } : {}),
    inline: rows(source.inline),
    packing: rows(source.packing),
    supports,
  };
  return JSON.stringify(payload);
}

/**
 * An imported worksheet that isn't a line-balance sheet. It never shows in the app, but its
 * cells, styles, merges and column widths are kept (as ExcelJS's worksheet model, with dates
 * stored as text so the copy survives JSON) and written back on export. Images are not kept.
 */
export type KeptSheet = { name: string; model: unknown };
/** What people are told about sheets the app keeps but can't show. */
export const KEPT_NOTE = "Sheets in other layouts are kept for export but not shown.";
export const keptWarning = (kept: KeptSheet[]) =>
  `${kept.length} sheet${kept.length === 1 ? "" : "s"} not recognized: ${kept.map((k) => `"${k.name}"`).join(", ")}`;
const DATE_MARK = "__keptDate";
function freeze(v: unknown): unknown {
  if (v instanceof Date) return { [DATE_MARK]: v.toISOString() };
  if (Array.isArray(v)) return v.map(freeze);
  if (v && typeof v === "object")
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, freeze(x)]));
  return v;
}
function thaw(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(thaw);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (typeof o[DATE_MARK] === "string" && Object.keys(o).length === 1)
      return new Date(o[DATE_MARK] as string);
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, thaw(x)]));
  }
  return v;
}

/** One workbook with the chosen view of every app sheet. Both pairs a visible After tab with its hidden Before tab. */
export async function exportWorkbook(
  styles: Style[],
  opts: { logo?: string; footer?: FooterSignoff; kept?: KeptSheet[]; scope?: ExportScope } = {},
) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  let logoId: number | undefined;
  let logoSize = { w: 1, h: 1 };
  if (opts.logo) {
    const part = imagePart(opts.logo);
    if (part) {
      logoId = wb.addImage(part);
      logoSize = await imageSize(opts.logo);
    }
  }
  const taken = new Set<string>();
  const shortened: [string, string][] = [];
  const balances: [string, string][] = [];
  for (const s of styles) {
    const full = sheetNameOf(s);
    const shared = [...s.inline, ...s.packing].some((p) => p.sharedRemark);
    // A Both export restores one app sheet from two adjacent Excel tabs: visible After, then hidden Before.
    if (opts.scope === "both" && s.balanceMode && !s.baselineMissing) {
      const afterName = uniqueSheetName(`${full} (after)`, taken, EXCEL_SHEET_MAX);
      taken.add(afterName);
      const beforeName = uniqueSheetName(`${full} (before)`, taken, EXCEL_SHEET_MAX);
      taken.add(beforeName);
      shortened.push([afterName, full]);
      const after = sheetView(s, "after"),
        before = sheetView(s, "before");
      await writeSheet(
        wb,
        wb.addWorksheet(afterName),
        opts.footer ? { ...after, ...opts.footer } : after,
        logoId,
        logoSize,
      );
      const beforeWs = wb.addWorksheet(beforeName, { state: "hidden" });
      await writeSheet(
        wb,
        beforeWs,
        opts.footer ? { ...before, ...opts.footer } : before,
        logoId,
        logoSize,
      );
      balances.push([afterName, balancePayload(s, "both", beforeName)]);
      continue;
    }

    // A sheet imported without Baseline stays Line Balance-only even when Both is requested.
    const scope = opts.scope === "both" && s.baselineMissing ? "after" : opts.scope;
    const name = uniqueSheetName(full, taken, EXCEL_SHEET_MAX);
    taken.add(name);
    if (name !== full) shortened.push([name, full]);
    const view =
      scope === "baseline"
        ? sheetView(s, "before")
        : scope === "after"
          ? sheetView(s, "after")
          : sheetView(s);
    await writeSheet(
      wb,
      wb.addWorksheet(name),
      opts.footer ? { ...view, ...opts.footer } : view,
      logoId,
      logoSize,
    );
    if (s.balanceMode || shared) {
      const payloadScope = s.balanceMode ? scope : scope === "baseline" ? "baseline" : undefined;
      balances.push([name, balancePayload(s, payloadScope)]);
    }
  }
  for (const k of opts.kept ?? []) {
    const name = uniqueSheetName(k.name, taken, EXCEL_SHEET_MAX);
    const ws = wb.addWorksheet(name);
    try {
      const model = thaw(k.model) as Record<string, unknown>;
      // ExcelJS reads merges back as `mergeCells`; images and tables belong to the old workbook.
      (ws as unknown as { model: unknown }).model = {
        ...model,
        media: [],
        tables: [],
        mergeCells: model["merges"] ?? [],
        name,
        id: ws.id,
      };
      if (model["state"] === "hidden" || model["state"] === "veryHidden") ws.state = model["state"];
      taken.add(name);
    } catch (e) {
      console.error("Could not restore kept sheet", k.name, e);
      wb.removeWorksheet(ws.id);
    }
  }
  if (shortened.length) {
    const ws = wb.addWorksheet(uniqueSheetName(FULL_NAMES_SHEET, taken, EXCEL_SHEET_MAX), {
      state: "veryHidden",
    });
    ws.getCell("A1").value = FULL_NAMES_MARKER;
    shortened.forEach(([tab, full], i) => {
      ws.getCell(i + 2, 1).value = tab;
      ws.getCell(i + 2, 2).value = full;
    });
  }
  if (balances.length) {
    const ws = wb.addWorksheet(
      uniqueSheetName(
        "LB Before After",
        new Set(wb.worksheets.map((s) => s.name)),
        EXCEL_SHEET_MAX,
      ),
      { state: "veryHidden" },
    );
    ws.getCell("A1").value = BALANCE_MARKER;
    let row = 2;
    for (const [name, json] of balances) {
      for (let i = 0; i < json.length; i += 30000) {
        ws.getCell(row, 1).value = name;
        ws.getCell(row, 2).value = json.slice(i, i + 30000);
        row++;
      }
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

function text(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as { richText?: { text: string }[]; result?: unknown; text?: string };
    if (o.richText) return o.richText.map((t) => t.text).join("");
    if (o.text) return String(o.text);
    if (o.result !== undefined) return String(o.result);
    return "";
  }
  if (v instanceof Date) return v.toISOString();
  return String(v);
}
function num(v: unknown): number {
  const n = parseFloat(text(v));
  return isNaN(n) ? 0 : n;
}
const pad = (n: number) => String(n).padStart(2, "0");
function ymd(y: number, m: number, d: number): string | undefined {
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d)
    return undefined;
  return `${y}-${pad(m)}-${pad(d)}`;
}
const fullYear = (y: number) => (y < 100 ? y + (y >= 70 ? 1900 : 2000) : y);

/**
 * Read a spreadsheet date as the calendar day it shows, never shifted by the
 * browser's timezone. Handles Excel date cells and serial numbers, formula
 * results, and text such as 04-May-26, 04/05/2026 (day first) or 2026-05-04.
 */
export function parseExcelDate(v: unknown): string | undefined {
  if (v == null) return undefined;
  // ExcelJS returns date cells as UTC midnight of the shown day.
  if (v instanceof Date)
    return isNaN(v.getTime())
      ? undefined
      : ymd(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === "object") {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: unknown };
    if (o.result !== undefined) return parseExcelDate(o.result);
    if (o.richText) return parseExcelDate(o.richText.map((t) => t.text).join(""));
    if (o.text !== undefined) return parseExcelDate(o.text);
    return undefined;
  }
  const s = String(v).trim();
  if (!s) return undefined;
  // Excel serial day numbers (1900 date system).
  if (typeof v === "number" || /^\d+(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial < 1 || serial > 2958465) return undefined;
    const d = new Date(Date.UTC(1899, 11, 30) + serial * 86_400_000);
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.\s]([A-Za-z]{3,})\.?[-/.,\s]+(\d{2,4})$/.exec(s);
  if (m) {
    const month = MONTHS.findIndex((x) => x.toLowerCase() === m![2]!.slice(0, 3).toLowerCase()) + 1;
    return month ? ymd(fullYear(Number(m[3])), month, Number(m[1])) : undefined;
  }
  m = /^([A-Za-z]{3,})\.?[-/.\s](\d{1,2})(?:st|nd|rd|th)?,?[-/.\s]+(\d{2,4})$/.exec(s);
  if (m) {
    const month = MONTHS.findIndex((x) => x.toLowerCase() === m![1]!.slice(0, 3).toLowerCase()) + 1;
    return month ? ymd(fullYear(Number(m[3])), month, Number(m[2])) : undefined;
  }
  // Numeric day/month/year: day first, unless the first number cannot be a day-of-month pair.
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (m) {
    const a = Number(m[1]),
      b = Number(m[2]),
      y = fullYear(Number(m[3]));
    return b > 12 ? ymd(y, a, b) : ymd(y, b, a);
  }
  return undefined;
}
function toIso(v: unknown): string {
  return parseExcelDate(v) ?? today();
}

export async function importWorkbook(file: File): Promise<Style[]> {
  return (await readWorkbook(file)).styles;
}

/** Line-balance sheets become styles; every other worksheet is kept as-is for the next export. */
export async function readWorkbook(file: File): Promise<{ styles: Style[]; kept: KeptSheet[] }> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const theme = workbookTheme(wb);
  const out: Style[] = [];
  const kept: KeptSheet[] = [];
  const namesSheet = wb.worksheets.find((ws) => text(ws.getCell("A1").value) === FULL_NAMES_MARKER);
  const fullNames = new Map<string, string>();
  namesSheet?.eachRow((row, r) => {
    if (r > 1) fullNames.set(text(row.getCell(1).value), text(row.getCell(2).value));
  });
  const balanceSheet = wb.worksheets.find((ws) => text(ws.getCell("A1").value) === BALANCE_MARKER);
  const balanceData = new Map<string, string>();
  balanceSheet?.eachRow((row, r) => {
    if (r <= 1) return;
    const name = text(row.getCell(1).value);
    balanceData.set(name, (balanceData.get(name) ?? "") + text(row.getCell(2).value));
  });
  // Hidden Before tabs belong to their visible After tab's metadata, not to separate app sheets.
  const pairedBefore = new Set<string>();
  for (const json of balanceData.values()) {
    try {
      const saved = JSON.parse(json) as BalancePayload;
      if (saved.exportScope === "both" && saved.beforeTab) pairedBefore.add(saved.beforeTab);
    } catch {
      /* Ordinary malformed metadata is handled by the sheet importer below. */
    }
  }
  wb.eachSheet((ws) => {
    if (ws === namesSheet || ws === balanceSheet || pairedBefore.has(ws.name)) return;
    const s = newStyle(out.length + 1);
    let headerRow = 0;
    for (let r = 1; r <= Math.min(ws.rowCount, 40); r++) {
      const row = ws.getRow(r);
      for (let c = 1; c <= 14; c++) {
        const t = text(row.getCell(c).value).trim().toLowerCase();
        const next = (k = 1) => text(row.getCell(c + k).value).trim();
        const nextNonEmpty = () => {
          for (let k = 1; k < 4; k++) {
            const v = next(k);
            if (v) return v;
          }
          return "";
        };
        if (t === "style name") s.styleName = nextNonEmpty() || s.styleName;
        else if (t.startsWith("mtl")) s.mtl = nextNonEmpty();
        else if (t.startsWith("document no")) s.docNo = nextNonEmpty();
        else if (t.startsWith("revision no")) s.revNo = nextNonEmpty();
        else if (t.startsWith("revision date")) {
          for (let k = 1; k < 4; k++) {
            const d = parseExcelDate(row.getCell(c + k).value);
            if (d) {
              s.revDate = d;
              break;
            }
          }
        } else if (t === "pn" && !headerRow) headerRow = r;
        const full = text(row.getCell(c).value);
        const pn = full.match(/Production No:\s*(.+)$/m);
        if (pn && pn[1]!.trim() !== "-") s.productionNo = pn[1]!.trim();
      }
    }
    if (!headerRow) {
      try {
        kept.push({ name: ws.name, model: freeze(ws.model) });
      } catch (e) {
        console.error("Could not keep sheet", ws.name, e);
      }
      return;
    }
    // locate columns by header text
    const cols: Partial<
      Record<"pn" | "name" | "time" | "date" | "pax" | "machine" | "qty" | "remark", number>
    > = {};
    ws.getRow(headerRow).eachCell((cell, c) => {
      const t = text(cell.value).trim().toLowerCase();
      if (t === "pn") cols.pn = c;
      else if (t.startsWith("process name")) cols.name = c;
      else if (t.startsWith("process time")) cols.time = c;
      else if (t.startsWith("last update")) cols.date = c;
      else if (t === "pax") cols.pax = c;
      else if (t.startsWith("machine")) cols.machine = c;
      else if (t.startsWith("quantity")) cols.qty = c;
      else if (t.startsWith("remark")) cols.remark = c;
    });
    if (!cols.remark && cols.qty) cols.remark = cols.qty + 1;
    let section: "inline" | "packing" = "inline";
    let sawMarker = false;
    const groups = new Map<string, NonNullable<Style["supports"]>[number]>();
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const first = text(row.getCell(cols.pn ?? 2).value)
        .trim()
        .toUpperCase();
      if (first.startsWith("IN-LINE")) {
        section = "inline";
        sawMarker = true;
        continue;
      }
      if (first.startsWith("PACKING")) {
        section = "packing";
        sawMarker = true;
        continue;
      }
      if (first.startsWith("PREPARED") || first.startsWith("REVIEWED")) break;
      const name = text(row.getCell(cols.name ?? 3).value).trim();
      if (!name) continue;
      const p: Process = newProcess({
        name,
        time: num(row.getCell(cols.time ?? 5).value),
        pax: num(row.getCell(cols.pax ?? 9).value),
        machine: text(row.getCell(cols.machine ?? 11).value).trim(),
        qty: text(row.getCell(cols.qty ?? 12).value).trim(),
        remark: text(row.getCell(cols.remark ?? 13).value).trim(),
        lastUpdate: cols.date ? toIso(row.getCell(cols.date).value) : today(),
      });
      s[section].push(p);
      // Pax wins; only then inspect the rest of the process row for a colored fill.
      const paxCol = cols.pax ?? 9;
      const candidates = [
        paxCol,
        ...Array.from({ length: Math.min(ws.columnCount, 14) }, (_, i) => i + 1).filter(
          (c) => c !== paxCol,
        ),
      ];
      for (const col of candidates) {
        const cell = row.getCell(col);
        if (cell.fill?.type !== "pattern" || cell.fill.pattern !== "solid") continue;
        const fillArgb = resolveArgb(cell.fill.fgColor, theme);
        if (!fillArgb || fillArgb === BOTTLENECK_FILL) continue;
        const hue = colorHue(fillArgb);
        if (hue === undefined) continue;
        let group = groups.get(fillArgb);
        if (!group) {
          const fontArgb = resolveArgb(row.getCell(paxCol).font?.color, theme);
          group = { id: uid(), hue, fillArgb, ...(fontArgb ? { fontArgb } : {}), before: [] };
          groups.set(fillArgb, group);
        }
        // Excel contains current Pax, not the pre-balance values: removing the tag preserves it.
        group.before.push({ ...p });
        break;
      }
      if (!sawMarker && /hang the shoe/i.test(name)) section = "packing";
    }
    if (groups.size) s.supports = [...groups.values()];
    // Keep a custom tab name; default and automatic names stay automatic.
    const tab = cleanSheetName(fullNames.get(ws.name) || ws.name);
    if (
      tab &&
      !/^sheet\d*$/i.test(tab) &&
      tab !== autoSheetName(s) &&
      tab !== cleanSheetName(s.styleName)
    )
      s.sheetName = tab;
    // The style photo is the right-most image; a logo sits at the far left.
    const anchorCol = (i: { range: { tl: unknown } }) => {
      const tl = i.range.tl as { nativeCol?: number; col?: number };
      return tl.nativeCol ?? tl.col ?? 0;
    };
    const img = ws
      .getImages()
      .filter((i) => anchorCol(i) >= 3)
      .sort((a, b) => anchorCol(b) - anchorCol(a))[0];
    if (img) {
      const media = wb.model.media?.[Number(img.imageId)] as
        { buffer?: ArrayBuffer; extension?: string } | undefined;
      const m =
        (
          wb as unknown as { getImage: (id: number) => { buffer?: Uint8Array; extension?: string } }
        ).getImage(Number(img.imageId)) ?? media;
      if (m?.buffer) {
        const bytes = new Uint8Array(m.buffer as unknown as ArrayBuffer);
        let bin = "";
        bytes.forEach((b) => (bin += String.fromCharCode(b)));
        s.image = `data:image/${m.extension || "png"};base64,${btoa(bin)}`;
      }
    }
    const balanceJson = balanceData.get(ws.name);
    if (balanceJson) {
      try {
        const saved = JSON.parse(balanceJson) as BalancePayload;
        if (Array.isArray(saved.inline) && Array.isArray(saved.packing)) {
          const ids = new Map<string, string>();
          // Both always displays the After tab in Excel, even if the app was viewing Baseline at export time.
          const visibleMode =
            saved.exportScope === "both" || saved.exportScope === "after"
              ? "after"
              : saved.balanceMode;
          for (const section of ["inline", "packing"] as const) {
            s[section] = s[section].map((p, i) => {
              const old = saved[section]?.[i];
              if (!old || typeof old.id !== "string") return p;
              ids.set(old.id, p.id);
              return {
                ...p,
                ...(typeof old.sharedRemark === "string" ? { sharedRemark: old.sharedRemark } : {}),
                ...(saved.exportScope !== "after" &&
                (visibleMode === "before" || visibleMode === "after")
                  ? {
                      basePax: visibleMode === "before" ? p.pax : (old.basePax ?? p.pax),
                      baseRemark:
                        visibleMode === "before" ? p.remark : (old.baseRemark ?? p.remark),
                      baseLastUpdate:
                        visibleMode === "before"
                          ? p.lastUpdate
                          : (old.baseLastUpdate ?? p.lastUpdate),
                      ...(visibleMode === "before"
                        ? { pax: old.pax, remark: old.remark, lastUpdate: old.lastUpdate }
                        : {}),
                    }
                  : {}),
              };
            });
          }
          if (saved.exportScope === "after") {
            // This file intentionally contains no Baseline. The visible values are the balanced canonical rows.
            s.balanceMode = "after";
            s.balanceStatus = "stopped";
            s.isBalanced = saved.isBalanced === true;
            s.baselineMissing = true;
          } else if (saved.balanceMode === "before" || saved.balanceMode === "after") {
            s.balanceMode = saved.balanceMode;
            s.isBalanced = saved.isBalanced === true;
            if (saved.balanceStatus === "paused" || saved.balanceStatus === "stopped")
              s.balanceStatus = saved.balanceStatus;
          }
          if (
            saved.balanceMode === "before" ||
            saved.balanceMode === "after" ||
            saved.exportScope === "after"
          ) {
            s.supports = (saved.supports ?? [])
              .map((sp) => ({
                ...sp,
                id: uid(),
                before: sp.before.flatMap((p) => {
                  const id = ids.get(p.id);
                  return id ? [{ ...p, id }] : [];
                }),
                ...(sp.donors
                  ? { donors: sp.donors.flatMap((oldId) => ids.get(oldId) ?? []) }
                  : {}),
                ...(sp.receivers
                  ? { receivers: sp.receivers.flatMap((oldId) => ids.get(oldId) ?? []) }
                  : {}),
              }))
              .filter((sp) => sp.before.length >= 2);
          }
        }
      } catch {
        /* Malformed metadata must never stop ordinary Excel import. */
      }
    }
    out.push(s);
  });
  return { styles: out, kept };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export type SaveTarget =
  | { status: "picked"; handle: FileSystemFileHandle }
  | { status: "unsupported" }
  | { status: "cancelled" };

type SavePickerWindow = Window & {
  showSaveFilePicker?: (options: {
    suggestedName: string;
    types: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<FileSystemFileHandle>;
};

/** Open the operating system's Save As window directly from the Save workbook click. */
export async function pickSaveTarget(filename: string): Promise<SaveTarget> {
  const picker = (window as SavePickerWindow).showSaveFilePicker;
  if (!picker) return { status: "unsupported" };
  try {
    const handle = await picker.call(window, {
      suggestedName: filename,
      types: [
        {
          description: "Excel workbook",
          accept: {
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
          },
        },
      ],
    });
    return { status: "picked", handle };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      return { status: "cancelled" };
    // Embedded previews and some browser policies block the picker. Use the normal
    // download flow instead of turning a completed export into an error.
    if (
      error instanceof DOMException &&
      (error.name === "SecurityError" || error.name === "NotAllowedError")
    )
      return { status: "unsupported" };
    throw error;
  }
}

/** Write to the picked location; browsers without Save As support use their normal download flow. */
export async function saveToTarget(
  blob: Blob,
  filename: string,
  target: Exclude<SaveTarget, { status: "cancelled" }>,
) {
  if (target.status === "unsupported") {
    downloadBlob(blob, filename);
    return;
  }
  const writable = await target.handle.createWritable();
  await writable.write(blob);
  await writable.close();
}
