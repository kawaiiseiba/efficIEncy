import { describe, expect, it } from "vitest";
import { balanceSheet, canEditSharedOperators, canLineBalance, clearSharedOperator, enableLineBalance, markSharedOperator, newProcess, newStyle, sheetView, synchronizeBaseline, workloadHealth } from "@/lib/line";
import { compareSheets } from "@/lib/comparison";

const complete = () => ({ ...newStyle(), inline: [newProcess({ id: "a", name: "A", time: 10, pax: 2 }), newProcess({ id: "b", name: "B", time: 30, pax: 2 })] });

describe("single-sheet balancing rules", () => {
  it("requires positive finite Process Time and Pax for every row in both sections", () => {
    const s = complete();
    expect(canLineBalance(s)).toBe(true);
    expect(canLineBalance(newStyle())).toBe(false);
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(canLineBalance({ ...s, packing: [newProcess({ time: bad, pax: 1 })] })).toBe(false);
      expect(canLineBalance({ ...s, packing: [newProcess({ time: 1, pax: bad })] })).toBe(false);
    }
    const incomplete = { ...s, packing: [newProcess({ time: 0, pax: 1 })] };
    expect(enableLineBalance(incomplete)).toBe(incomplete);
  });
  it("balances Pax only in After mode and marks the sheet only after balancing", () => {
    const s = complete();
    expect(balanceSheet(s, ["a", "b"])).toBe(s);
    const enabled = enableLineBalance(s);
    expect(enabled.isBalanced).not.toBe(true);
    const balanced = balanceSheet(enabled, ["a", "b"]);
    expect(balanced.isBalanced).toBe(true);
    expect(sheetView(balanced, "before").inline.map((p) => p.pax)).toEqual([2, 2]);
    expect(sheetView(balanced, "after").inline.map((p) => p.pax)).toEqual([1, 3]);
    const before = { ...balanced, balanceMode: "before" as const };
    expect(balanceSheet(before, ["a", "b"])).toBe(before);
  });
  it("baseline time changes update shared process data and recalculate After", () => {
    const balanced = balanceSheet(enableLineBalance(complete()), ["a", "b"]);
    const current = { ...balanced, balanceMode: "before" as const };
    const before = sheetView(current);
    const edited = { ...before, inline: before.inline.map((p) => p.id === "a" ? { ...p, time: 30 } : p) };
    const next = synchronizeBaseline(current, edited);
    expect(sheetView(next, "before").inline.map((p) => [p.time, p.pax])).toEqual([[30, 2], [30, 2]]);
    expect(sheetView(next, "after").inline.map((p) => [p.time, p.pax])).toEqual([[30, 2], [30, 2]]);
  });
  it("baseline Pax changes update After while preserving the new group total", () => {
    const current = { ...balanceSheet(enableLineBalance(complete()), ["a", "b"]), balanceMode: "before" as const };
    const before = sheetView(current);
    const next = synchronizeBaseline(current, { ...before, inline: before.inline.map((p) => p.id === "a" ? { ...p, pax: 6 } : p) });
    expect(sheetView(next, "before").inline.map((p) => p.pax)).toEqual([6, 2]);
    expect(sheetView(next, "after").inline.map((p) => p.pax)).toEqual([2, 6]);
  });
  it("compares Before and After from one sheet with the same process times", () => {
    const s = balanceSheet(enableLineBalance(complete()), ["a", "b"]);
    const result = compareSheets(sheetView(s, "before"), sheetView(s, "after"));
    expect(result.before.manpower).toBe(4);
    expect(result.after.manpower).toBe(4);
    expect(result.after.target).toBeGreaterThan(result.before.target);
    expect(result.processes.map((p) => [p.beforePax, p.afterPax])).toEqual([[2, 1], [2, 3]]);
  });
  it("allows Shared Op edits only in playing Line Balance mode", () => {
    const baseline = complete();
    expect(canEditSharedOperators(baseline)).toBe(false);
    const playing = { ...enableLineBalance(baseline), balanceStatus: "playing" as const };
    expect(canEditSharedOperators(playing)).toBe(true);
    expect(canEditSharedOperators({ ...playing, balanceStatus: "paused" })).toBe(false);
    expect(canEditSharedOperators({ ...playing, balanceStatus: "stopped" })).toBe(false);
    expect(canEditSharedOperators({ ...playing, balanceMode: "before" })).toBe(false);
  });
  it("shared tags never change Pax or editable remarks, and remove cleanly", () => {
    const rows = [newProcess({ id: "a", pax: 2, remark: "Keep" }), newProcess({ id: "b", pax: 3 })];
    const tagged = markSharedOperator(rows, ["a", "b"], (id) => id === "a" ? 1 : 2);
    expect(tagged.map((p) => p.pax)).toEqual([2, 3]);
    expect(tagged[0]?.remark).toBe("Keep");
    expect(tagged[1]?.remark).toBe("");
    const removed = clearSharedOperator(tagged.map((p) => ({ ...p, pax: 4 })), "1 OPERATOR ON PROCESS #1 & #2");
    expect(removed.map((p) => p.pax)).toEqual([4, 4]);
    expect(removed[0]?.remark).toBe("Keep");
    expect(removed.every((p) => !p.sharedRemark)).toBe(true);
    expect(clearSharedOperator([newProcess({ pax: 0.5, sharedPax: 1, remark: "1 OPERATOR ON PROCESS #1 & #2" })], "1 OPERATOR ON PROCESS #1 & #2")[0]?.pax).toBe(0.5);
  });
  it("workload categories are exclusive and station speed includes Pax", () => {
    const s = { ...newStyle(), inline: [newProcess({ time: 10, pax: 1 }), newProcess({ time: 8, pax: 1 }), newProcess({ time: 4, pax: 1 }), newProcess({ time: 0, pax: 1 })] };
    const health = workloadHealth(s);
    expect([health.bottlenecks.length, health.balanced.length, health.light.length]).toEqual([1, 1, 1]);
    expect(health.fastest).toBeCloseTo(4.4);
    expect(health.slowest).toBeCloseTo(11);
  });
});
