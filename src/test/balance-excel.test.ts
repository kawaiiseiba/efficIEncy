import { Blob as NodeBlob } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { exportWorkbook, readWorkbook } from "@/lib/excel";
import { balanceSheet, canCompare, deleteBalance, enableLineBalance, markSharedOperator, newProcess, newStyle, revertBalance, sheetView } from "@/lib/line";

describe("Before/After Excel preservation", () => {
  for (const mode of ["before", "after"] as const) {
    it(`exports ${mode} and restores both views in one sheet`, async () => {
      const rows = markSharedOperator([newProcess({ id: "a", name: "A", time: 10, pax: 2 }), newProcess({ id: "b", name: "B", time: 30, pax: 2 })], ["a", "b"], (id) => id === "a" ? 1 : 2);
      const s = { ...balanceSheet(enableLineBalance({ ...newStyle(), inline: rows }), ["a", "b"]), balanceMode: mode };
      vi.stubGlobal("Blob", NodeBlob);
      let blob: Blob;
      try { blob = await exportWorkbook([s]); } finally { vi.unstubAllGlobals(); }
      const buffer = await blob.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buffer);
      expect(wb.worksheets.filter((ws) => ws.state === "visible")).toHaveLength(1);
      expect(wb.worksheets[0]?.getCell("I7").value).toBe(mode === "before" ? 2 : 1);
      const { styles, kept } = await readWorkbook({ arrayBuffer: async () => buffer } as File);
      expect(kept).toHaveLength(0);
      const imported = styles[0];
      if (!imported) throw new Error("Expected imported sheet");
      expect(imported.balanceMode).toBe(mode);
      expect(imported.isBalanced).toBe(true);
      expect(sheetView(imported, "before").inline.map((p) => p.pax)).toEqual([2, 2]);
      expect(sheetView(imported, "after").inline.map((p) => p.pax)).toEqual([1, 3]);
      expect(imported.inline[0]?.sharedRemark).toBe("1 OPERATOR ON PROCESS #1 & #2");
      expect(imported.supports?.[0]?.before.map((p) => p.id)).toEqual(imported.inline.map((p) => p.id));
      expect(imported.supports?.[0]?.donors).toEqual([imported.inline[0]?.id]);
      expect(imported.supports?.[0]?.receivers).toEqual([imported.inline[1]?.id]);
      expect(wb.worksheets[0]?.getCell("M7").value).toBe(mode === "before"
        ? "1 OPERATOR ON PROCESS #1 & #2"
        : "1 OPERATOR ON PROCESS #1 & #2 | SUPPORTED ON PROCESS #2");
    });
  }
});

describe("chosen Excel export views", () => {
  const balanced = () => ({
    ...balanceSheet(enableLineBalance({
      ...newStyle(), sheetName: "Court Vision",
      inline: [newProcess({ id: "a", name: "A", time: 10, pax: 2 }), newProcess({ id: "b", name: "B", time: 30, pax: 2 })],
    }), ["a", "b"]),
    balanceMode: "before" as const,
    balanceStatus: "stopped" as const,
  });

  it("Both writes adjacent visible After and hidden Before tabs, then restores one completed app sheet", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try { blob = await exportWorkbook([balanced()], { scope: "both" }); } finally { vi.unstubAllGlobals(); }
    const buffer = await blob.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    expect(wb.worksheets.map((ws) => [ws.name, ws.state])).toEqual([
      ["Court Vision (after)", "visible"],
      ["Court Vision (before)", "hidden"],
      ["LB Sheet Names", "veryHidden"],
      ["LB Before After", "veryHidden"],
    ]);
    expect(wb.getWorksheet("Court Vision (after)")?.getCell("I7").value).toBe(1);
    expect(wb.getWorksheet("Court Vision (before)")?.getCell("I7").value).toBe(2);

    const { styles, kept } = await readWorkbook({ arrayBuffer: async () => buffer } as File);
    expect(kept).toHaveLength(0);
    expect(styles).toHaveLength(1);
    const imported = styles[0]!;
    expect(imported.sheetName).toBe("Court Vision");
    expect(imported.balanceMode).toBe("before");
    expect(imported.balanceStatus).toBe("stopped");
    expect(imported.baselineMissing).not.toBe(true);
    expect(canCompare(imported)).toBe(true);
    expect(sheetView(imported, "before").inline.map((p) => p.pax)).toEqual([2, 2]);
    expect(sheetView(imported, "after").inline.map((p) => p.pax)).toEqual([1, 3]);
  });

  it("Line Balance only re-imports as Completed with Baseline unavailable and no hidden baseline values", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try { blob = await exportWorkbook([balanced()], { scope: "after" }); } finally { vi.unstubAllGlobals(); }
    const buffer = await blob.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    expect(wb.worksheets.filter((ws) => ws.state === "visible")).toHaveLength(1);
    expect(wb.worksheets[0]?.getCell("I7").value).toBe(1);

    const { styles } = await readWorkbook({ arrayBuffer: async () => buffer } as File);
    const imported = styles[0]!;
    expect(imported.balanceMode).toBe("after");
    expect(imported.balanceStatus).toBe("stopped");
    expect(imported.baselineMissing).toBe(true);
    expect(imported.inline.map((p) => p.pax)).toEqual([1, 3]);
    expect(imported.inline.every((p) => p.basePax === undefined && p.baseRemark === undefined && p.baseLastUpdate === undefined)).toBe(true);
    expect(revertBalance(imported)).toBe(imported);
    expect(deleteBalance(imported)).toBe(imported);
    expect(canCompare(imported)).toBe(true);
  });

  it("Baseline only exports original Pax and re-imports as an ordinary editable sheet", async () => {
    vi.stubGlobal("Blob", NodeBlob);
    let blob: Blob;
    try { blob = await exportWorkbook([balanced()], { scope: "baseline" }); } finally { vi.unstubAllGlobals(); }
    const buffer = await blob.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    expect(wb.worksheets[0]?.getCell("I7").value).toBe(2);
    const { styles } = await readWorkbook({ arrayBuffer: async () => buffer } as File);
    expect(styles[0]?.balanceMode).toBeUndefined();
    expect(styles[0]?.balanceStatus).toBeUndefined();
    expect(styles[0]?.baselineMissing).not.toBe(true);
    expect(styles[0]?.inline.map((p) => p.pax)).toEqual([2, 2]);
  });
});
