import { describe, expect, it } from "vitest";
import { compareSheets } from "@/lib/comparison";
import { newProcess, newStyle } from "@/lib/line";

describe("two-sheet analytics", () => {
  it("calculates metrics from two independent sheets without changing them", () => {
    const base = { ...newStyle(), inline: [newProcess({ time: 10, pax: 1 })], packing: [newProcess({ time: 30, pax: 1 })] };
    const compared = { ...newStyle(), inline: [newProcess({ time: 10, pax: 1 })], packing: [newProcess({ time: 30, pax: 3 })] };
    const original = JSON.stringify([base, compared]);
    const result = compareSheets(base, compared);
    expect(result.before.target).toBeCloseTo(3600 / 33);
    expect(result.after.target).toBeCloseTo(3600 / 11);
    expect(result.before.manpower).toBe(2);
    expect(result.after.manpower).toBe(4);
    expect(result.manpower).toEqual({ beforeInline: 1, afterInline: 1, beforePacking: 1, afterPacking: 3 });
    expect(result.before.lineBalance).toBeCloseTo(2 / 3);
    expect(result.after.lineBalance).toBeCloseTo(1);
    expect(JSON.stringify([base, compared])).toBe(original);
  });
  it("keeps unmatched processes and compares sequence separately in each section", () => {
    const base = { ...newStyle(), inline: [newProcess({ name: "A", time: 10, pax: 1 }), newProcess({ name: "B" })], packing: [newProcess({ name: "Pack" })] };
    const compared = { ...newStyle(), inline: [newProcess({ name: "C" })], packing: [newProcess({ name: "Pack 2" })] };
    const result = compareSheets(base, compared);
    expect(result.processes.map((p) => [p.sequence, p.beforeName, p.afterName])).toEqual([["IN-1", "A", "C"], ["IN-2", "B", "—"], ["PK-1", "Pack", "Pack 2"]]);
    expect(result.processes[1]?.afterOutput).toBeNull();
    expect(result.processes[0]?.beforeOutput).toBeCloseTo(3600 / 11);
  });
  it("swapping sheets reverses before and after values", () => {
    const a = { ...newStyle(), inline: [newProcess({ time: 10, pax: 1 })] };
    const b = { ...newStyle(), inline: [newProcess({ time: 20, pax: 2 })] };
    expect(compareSheets(b, a).before).toEqual(compareSheets(a, b).after);
    expect(compareSheets(b, a).after).toEqual(compareSheets(a, b).before);
  });
});