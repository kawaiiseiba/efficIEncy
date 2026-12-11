import { describe, expect, it } from "vitest";
import { compareSheets } from "@/lib/comparison";
import { balanceSheet, enableLineBalance, newProcess, newStyle, sheetView } from "@/lib/line";

describe("single-sheet comparison data", () => {
  it("uses the same sheet baseline rather than values from another sheet", () => {
    const a = newProcess({ id: "a", name: "A", time: 10, pax: 2 });
    const b = newProcess({ id: "b", name: "B", time: 30, pax: 2 });
    const s = balanceSheet(enableLineBalance({ ...newStyle(), inline: [a], packing: [b] }), ["a", "b"]);
    const result = compareSheets(sheetView(s, "before"), sheetView(s, "after"));
    expect(result.manpower).toEqual({ beforeInline: 2, afterInline: 1, beforePacking: 2, afterPacking: 3 });
    expect(result.processes.map((p) => [p.sequence, p.beforeName, p.afterName])).toEqual([["IN-1", "A", "A"], ["PK-1", "B", "B"]]);
  });
});