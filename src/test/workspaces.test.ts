import { describe, expect, it } from "vitest";
import {
  createSpreadsheet, createWorkspace, deleteSpreadsheet, deleteWorkspace, loadLibrary, loadSpreadsheet, renameCategory, writeEntries,
} from "@/lib/storage";
import { findSpreadsheet, groupByCategory, monthCategory, nameFromFile } from "@/lib/workspaces";
import { newStyle } from "@/lib/line";

describe("workspaces and spreadsheets", () => {
  it("files a new spreadsheet under the month it was created", async () => {
    const ws = await createWorkspace("Line 1");
    const sheet = await createSpreadsheet(ws.id, { name: "Pegasus" });
    expect(sheet.category).toBe(monthCategory(sheet.createdAt));
    expect(monthCategory(new Date(2026, 10, 15))).toBe("November 2026");
  });

  it("renaming a category renames it for every spreadsheet in that workspace only", async () => {
    const a = await createWorkspace("A");
    const b = await createWorkspace("B");
    await createSpreadsheet(a.id, { name: "One" });
    await createSpreadsheet(a.id, { name: "Two" });
    const other = await createSpreadsheet(b.id, { name: "Three" });
    await renameCategory(a.id, monthCategory(), "Q4 Sneaker Run");
    const lib = await loadLibrary();
    expect(lib.spreadsheets.filter((s) => s.workspaceId === a.id).map((s) => s.category)).toEqual(["Q4 Sneaker Run", "Q4 Sneaker Run"]);
    expect(lib.spreadsheets.find((s) => s.id === other.id)?.category).toBe(monthCategory());
  });

  it("a spreadsheet is only found through the workspace that owns it", async () => {
    const a = await createWorkspace("A");
    const b = await createWorkspace("B");
    const sheet = await createSpreadsheet(a.id);
    const lib = await loadLibrary();
    expect(findSpreadsheet(lib, a.id, sheet.id)?.id).toBe(sheet.id);
    expect(findSpreadsheet(lib, b.id, sheet.id)).toBeUndefined();
  });

  it("each spreadsheet keeps its own logo, footer and catalog", async () => {
    const ws = await createWorkspace("A");
    const one = await createSpreadsheet(ws.id, { data: { logo: "data:image/png;base64,ONE", catalog: [{ id: "IN-01", section: "inline", name: "Cut", machine: "" }] } });
    const two = await createSpreadsheet(ws.id);
    await writeEntries(two.id, { footer: { value: { preparedBy: "TWO", reviewedBy: "", checkedBy: "", approvedBy: "" }, savedAt: 5 } });
    const a = await loadSpreadsheet(one.id);
    const b = await loadSpreadsheet(two.id);
    expect(a.data.logo).toBe("data:image/png;base64,ONE");
    expect(a.data.footer).toBeUndefined();
    expect(b.data.logo).toBeUndefined();
    expect(b.data.catalog).toBeUndefined();
    expect(b.data.footer?.preparedBy).toBe("TWO");
  });

  it("deleting a workspace removes its spreadsheets and their data", async () => {
    const ws = await createWorkspace("A");
    const s = newStyle();
    const sheet = await createSpreadsheet(ws.id, { data: { document: { styles: [s], activeId: s.id } } });
    await deleteWorkspace(ws.id);
    const lib = await loadLibrary();
    expect(lib.workspaces).toEqual([]);
    expect(lib.spreadsheets).toEqual([]);
    expect((await loadSpreadsheet(sheet.id)).data.document).toBeUndefined();
  });

  it("deleting a spreadsheet leaves the others in the workspace", async () => {
    const ws = await createWorkspace("A");
    const one = await createSpreadsheet(ws.id, { name: "One" });
    await createSpreadsheet(ws.id, { name: "Two" });
    await deleteSpreadsheet(one.id);
    expect((await loadLibrary()).spreadsheets.map((s) => s.name)).toEqual(["Two"]);
  });

  it("groups spreadsheets by category, newest first", () => {
    const g = groupByCategory([
      { id: "1", workspaceId: "w", name: "Old", category: "October 2026", createdAt: 1 },
      { id: "2", workspaceId: "w", name: "New", category: "November 2026", createdAt: 3 },
      { id: "3", workspaceId: "w", name: "Mid", category: "November 2026", createdAt: 2 },
    ]);
    expect(g.map((x) => [x.category, x.sheets.map((s) => s.name)])).toEqual([["November 2026", ["New", "Mid"]], ["October 2026", ["Old"]]]);
  });

  it("names an imported spreadsheet after its file", () => {
    expect(nameFromFile("Line_3 Air Max.xlsx")).toBe("Line 3 Air Max");
  });
});
