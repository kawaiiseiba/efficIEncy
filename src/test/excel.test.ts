import { Blob as NodeBlob } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { exportWorkbook, importWorkbook } from "@/lib/excel";
import { newProcess, newStyle, supportColors, unsupport } from "@/lib/line";
import { DEFAULT_FOOTER } from "@/lib/footer-signoff";

describe("supported-process Excel export", () => {
  it("exports bottleneck rows in coral, preserves supported Pax, and does not import coral as support", async () => {
    const slow = newProcess({ name: "Slow", time: 20, pax: 1 });
    const fast = newProcess({ name: "Fast", time: 10, pax: 1 });
    const style = { ...newStyle(), inline: [slow, fast], packing: [newProcess({ name: "Packing", time: 20, pax: 1 })], supports: [{ id: "support", hue: 180, before: [slow] }] };
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try { blob = await exportWorkbook([style, { ...style, sheetName: "Plain", supports: [] }]); } finally { vi.unstubAllGlobals(); }
    const buffer = await blob.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error("Expected exported worksheet");
    for (const row of [7, 10]) {
      for (let col = 2; col <= 13; col++) {
        if (row === 7 && col === 9) continue;
        expect(sheet.getCell(row, col).fill).toMatchObject({ fgColor: { argb: "FFFFEBE9" } });
      }
    }
    expect(sheet.getCell("I7").fill).toMatchObject({ fgColor: { argb: "FFBCF5F5" } });
    expect(sheet.getCell("I7").value).toBe(1);
    expect(sheet.getCell("B8").fill).not.toMatchObject({ pattern: "solid" });
    const imported = await importWorkbook({ arrayBuffer: async () => buffer } as File);
    expect(imported[0]?.supports?.map((sp) => sp.before.map((p) => p.name))).toEqual([["Slow"]]);
    expect(imported[1]?.supports ?? []).toEqual([]);
  });
  it("applies shared footer settings to every sheet instead of old per-sheet names", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try {
      blob = await exportWorkbook([
        { ...newStyle(), sheetName: "One", preparedBy: "Old preparer" },
        { ...newStyle(), sheetName: "Two", reviewedBy: "Old reviewer" },
      ], { footer: { ...DEFAULT_FOOTER, preparedBy: "Alex (Staff)", reviewedBy: "New Reviewer (Lead)", checkedBy: "", approvedBy: "New Approver (Manager)" } });
    } finally { vi.unstubAllGlobals(); }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    for (const sheet of workbook.worksheets) {
      expect(sheet.getCell("B8").value).toMatchObject({ richText: [{ text: "PREPARED BY:  " }, { text: "Alex" }] });
      expect(sheet.getCell("B10").value).toBe("New Reviewer");
      expect(sheet.getCell("B11").value).toBe("Lead");
      expect(sheet.getCell("G10").value).toBe("");
      expect(sheet.getCell("L10").value).toBe("New Approver");
    }
  });
  it("keeps support colors per sheet, uses the latest support, and preserves Pax", async () => {
    const inline = newProcess({ time: 10, pax: 0.6667 });
    const packing = newProcess({ time: 20, pax: 1.3333 });
    const plain = newProcess({ time: 15, pax: 1 });
    const first = {
      ...newStyle(), sheetName: "First", inline: [inline, plain], packing: [packing],
      supports: [
        { id: "old", hue: 120, before: [inline] },
        { id: "red", hue: 0, before: [inline, packing] },
      ],
    };
    const second = {
      ...newStyle(), sheetName: "Second", inline: [inline], packing: [],
      supports: [{ id: "cyan", hue: 180, before: [inline] }],
    };
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try {
      blob = await exportWorkbook([first, second]);
    } finally {
      vi.unstubAllGlobals();
    }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const firstSheet = workbook.getWorksheet("First");
    const secondSheet = workbook.getWorksheet("Second");
    if (!firstSheet || !secondSheet) throw new Error("Both exported sheets must exist");
    for (const address of ["I7", "I10"]) {
      const cell = firstSheet.getCell(address);
      expect(cell.fill).toMatchObject({ type: "pattern", pattern: "solid", fgColor: { argb: "FFF5BCBC" } });
      expect(cell.font).toMatchObject({ bold: true, color: { argb: "FF521414" } });
      expect(cell.numFmt).toBe("0.0000");
    }
    expect(firstSheet.getCell("I7").value).toBe(0.6667);
    expect(firstSheet.getCell("I10").value).toBe(1.3333);
    // This unsupported process is the bottleneck, so it gets coral rather than a support fill.
    expect(firstSheet.getCell("I8").fill).toMatchObject({ fgColor: { argb: "FFFFEBE9" } });
    expect(firstSheet.getCell("I8").font.bold).not.toBe(true);
    expect(secondSheet.getCell("I7").fill).toMatchObject({ fgColor: { argb: "FFBCF5F5" } });
    expect(secondSheet.getCell("I7").font.color).toEqual({ argb: "FF145252" });
  });
});

async function importedFixture(paint: (sheet: ExcelJS.Worksheet) => void) {
  const workbook = new ExcelJS.Workbook();
  for (const name of ["One", "Two"]) {
    const sheet = workbook.addWorksheet(name);
    sheet.addRow(["", "PN", "Process Name", "", "Process Time", "Last Update", "", "", "Pax", "", "Machine", "Quantity", "Remarks"]);
    sheet.addRow(["", "IN-LINE"]);
    sheet.addRow(["", 1, "Cementing", "", 10, "2026-11-13", "", "", 0.6667]);
    sheet.addRow(["", 2, "Bonding", "", 20, "2026-11-13", "", "", 1.3333]);
    sheet.addRow(["", "PACKING"]);
    sheet.addRow(["", 3, "Packing", "", 30, "2026-11-13", "", "", 2]);
    if (name === "One") paint(sheet);
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return importWorkbook({ arrayBuffer: async () => buffer } as File);
}

const solid = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

describe("supported-process Excel import", () => {
  it("groups identical noncontiguous colors across sections, separately per sheet", async () => {
    const [one, two] = await importedFixture((s) => {
      s.getCell("I3").fill = solid("FFF5BCBC");
      s.getCell("I4").fill = solid("FFBCF5F5");
      s.getCell("I6").fill = solid("FFF5BCBC");
    });
    expect(one?.supports).toHaveLength(2);
    expect(one?.supports?.[0]?.before.map((p) => p.name)).toEqual(["Cementing", "Packing"]);
    expect(one?.supports?.[1]?.before.map((p) => p.name)).toEqual(["Bonding"]);
    expect(two?.supports ?? []).toEqual([]);
    expect(one?.inline.map((p) => p.pax)).toEqual([0.6667, 1.3333]);
  });

  it("uses Pax color before other cells, with row fallback for uncolored Pax", async () => {
    const [one] = await importedFixture((s) => {
      s.getCell("I3").fill = solid("FFF5BCBC");
      s.getCell("C3").fill = solid("FFBCF5F5");
      s.getCell("I4").fill = solid("FFFFFFFF");
      s.getCell("M4").fill = solid("FFBCF5F5");
    });
    expect(one?.supports?.map((sp) => sp.fillArgb)).toEqual(["FFF5BCBC", "FFBCF5F5"]);
    expect(one?.supports?.[1]?.before[0]?.name).toBe("Bonding");
  });

  it("ignores white, transparent, neutral table shading, and non-solid patterns", async () => {
    const [one] = await importedFixture((s) => {
      s.getCell("I3").fill = solid("FFFFFFFF");
      s.getCell("C3").fill = solid("00FF0000");
      s.getCell("I4").fill = solid("FFD9D9D9");
      s.getCell("I6").fill = { type: "pattern", pattern: "darkGrid", fgColor: { argb: "FFFF0000" } };
    });
    expect(one?.supports ?? []).toEqual([]);
  });

  it("resolves Excel theme colors with tint", async () => {
    const [one] = await importedFixture((s) => {
      const color = { theme: 4, tint: 0.5 };
      s.getCell("I3").fill = { type: "pattern", pattern: "solid", fgColor: color };
    });
    expect(one?.supports?.[0]?.fillArgb).toBe("FFA7C0DE");
  });

  it("retains exact colors after browser storage and workbook re-export", async () => {
    const [one] = await importedFixture((s) => {
      s.getCell("I3").fill = solid("FF12AB34");
      s.getCell("I3").font = { color: { argb: "FF123456" } };
    });
    if (!one) throw new Error("Expected imported sheet");
    const restored = JSON.parse(JSON.stringify(one));
    expect(supportColors(restored.supports[0])).toEqual({ background: "#12AB34", color: "#123456" });
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try { blob = await exportWorkbook([restored]); } finally { vi.unstubAllGlobals(); }
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const sheet = workbook.worksheets[0];
    expect(sheet?.getCell("I7").fill).toMatchObject({ fgColor: { argb: "FF12AB34" } });
    expect(sheet?.getCell("I7").font.color).toEqual({ argb: "FF123456" });
    expect(sheet?.getCell("I7").value).toBe(0.6667);
  });

  it("removing imported support drops the tag without inventing original manpower", async () => {
    const [one] = await importedFixture((s) => { s.getCell("I3").fill = solid("FFF5BCBC"); });
    const support = one?.supports?.[0];
    if (!one || !support) throw new Error("Expected imported support");
    const cleared = unsupport(one, support.id);
    expect(cleared.supports).toEqual([]);
    expect(cleared.inline.map((p) => p.pax)).toEqual([0.6667, 1.3333]);
    expect(cleared.packing[0]?.pax).toBe(2);
  });
});
describe("Excel date import", () => {
  it("keeps the calendar day shown in the sheet", async () => {
    const { parseExcelDate } = await import("@/lib/excel");
    expect(parseExcelDate("04-May-26")).toBe("2026-05-04");
    expect(parseExcelDate("14-Nov-2026")).toBe("2026-11-14");
    expect(parseExcelDate("04/05/2026")).toBe("2026-05-04");
    expect(parseExcelDate("15/05/2026")).toBe("2026-05-15");
    expect(parseExcelDate("2026-05-04")).toBe("2026-05-04");
    expect(parseExcelDate(46146)).toBe("2026-05-04");
    expect(parseExcelDate(new Date(Date.UTC(2026, 4, 4)))).toBe("2026-05-04");
    expect(parseExcelDate({ formula: "TODAY()", result: new Date(Date.UTC(2026, 0, 31)) })).toBe("2026-01-31");
    expect(parseExcelDate("31/02/2026")).toBeUndefined();
  });

  it("round-trips revision and process dates through export and import", async () => {
    const style = { ...newStyle(), revDate: "2026-05-04", inline: [newProcess({ name: "Cut", time: 10, pax: 1, lastUpdate: "2026-01-31" })] };
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try { blob = await exportWorkbook([style]); } finally { vi.unstubAllGlobals(); }
    const buffer = await blob.arrayBuffer();
    const [imported] = await importWorkbook({ arrayBuffer: async () => buffer } as File);
    expect(imported?.revDate).toBe("2026-05-04");
    expect(imported?.inline[0]?.lastUpdate).toBe("2026-01-31");
  });
});

describe("long sheet names in Excel", () => {
  it("shortens tabs to 31 characters in the file and restores the full 64-character names on import", async () => {
    const a = `${"Long style name ".repeat(4)}`.slice(0, 64);
    const b = `${a.slice(0, 40)} second version of it`;
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try { blob = await exportWorkbook([{ ...newStyle(), sheetName: a }, { ...newStyle(), sheetName: b }, { ...newStyle(), sheetName: "Short" }]); } finally { vi.unstubAllGlobals(); }
    const buffer = await blob.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const visible = workbook.worksheets.filter((ws) => ws.state !== "veryHidden").map((ws) => ws.name);
    expect(visible).toEqual([a.slice(0, 31).trim(), `${a.slice(0, 27).trim()} (2)`, "Short"]);
    const imported = await importWorkbook({ arrayBuffer: async () => buffer } as File);
    expect(imported.map((s) => s.sheetName)).toEqual([a.trim(), b, "Short"]);
  });
});

describe("sheets the app doesn't recognize", () => {
  it("are kept on import and written back, cells and merges intact, on export", async () => {
    const source = new ExcelJS.Workbook();
    vi.stubGlobal("Blob", NodeBlob);
    let line: Blob;
    try { line = await exportWorkbook([{ ...newStyle(), inline: [newProcess({ name: "Lasting", time: 10, pax: 1 })] }]); } finally { vi.unstubAllGlobals(); }
    await source.xlsx.load(await line.arrayBuffer());
    const notes = source.addWorksheet("Notes");
    notes.getCell("A1").value = "Keep me";
    notes.getCell("A1").font = { bold: true };
    notes.getCell("B2").value = new Date(Date.UTC(2026, 4, 4));
    notes.mergeCells("C3:D4");
    const buffer = await source.xlsx.writeBuffer();
    const { readWorkbook } = await import("@/lib/excel");
    const { styles, kept } = await readWorkbook({ arrayBuffer: async () => buffer } as File);
    expect(styles.map((s) => s.inline.map((p) => p.name))).toEqual([["Lasting"]]);
    expect(kept.map((k) => k.name)).toEqual(["Notes"]);
    const saved = JSON.parse(JSON.stringify(kept)); // as stored by the app
    vi.stubGlobal("Blob", NodeBlob);
    let out: Blob;
    try { out = await exportWorkbook(styles, { kept: saved }); } finally { vi.unstubAllGlobals(); }
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await out.arrayBuffer());
    const back = wb.getWorksheet("Notes");
    expect(back?.getCell("A1").value).toBe("Keep me");
    expect(back?.getCell("A1").font?.bold).toBe(true);
    expect((back?.getCell("B2").value as Date).toISOString().slice(0, 10)).toBe("2026-05-04");
    expect(back?.model.merges).toEqual(["C3:D4"]);
  });
});

describe("header images fit their cells", () => {
  it("measures the exported columns and row in on-screen pixels", async () => {
    const { columnPx } = await import("@/lib/excel");
    expect(columnPx(44)).toBe(308); // M: style photo
    expect(columnPx(5) + columnPx(30)).toBe(245); // B:C merged: logo
  });

  it("scales the logo to fit without stretching", async () => {
    const { containSize } = await import("@/lib/excel");
    expect(containSize({ w: 400, h: 100 }, 229, 144)).toEqual({ width: 229, height: 57 });
    expect(containSize({ w: 100, h: 200 }, 229, 144)).toEqual({ width: 72, height: 144 });
  });

  it("centers an image across a merged box, carrying the offset into the next column", async () => {
    const { centeredAnchor } = await import("@/lib/excel");
    // 72 px wide in B(35)+C(210)=245 px: left gap 87 px → 52 px into column C.
    expect(centeredAnchor(1, [35, 210], 160, 72, 144)).toEqual({ nativeCol: 2, nativeColOff: 52 * 9525, nativeRow: 0, nativeRowOff: 8 * 9525 });
    // A cropped photo filling M (308×160) minus a 2 px inset sits 2 px in from each edge.
    expect(centeredAnchor(12, [308], 160, 304, 156)).toEqual({ nativeCol: 12, nativeColOff: 2 * 9525, nativeRow: 0, nativeRowOff: 2 * 9525 });
  });
});
