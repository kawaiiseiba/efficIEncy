import { describe, expect, it } from "vitest";
import { formatPax } from "@/lib/line";
import { balanceGroup, bottleneckProcessIds, computeMetrics, hourlyOutput, markSharedOperator, newProcess, sharedOperatorOf, standardTime } from "@/lib/line";

describe("line formulas", () => {
  it("identifies bottlenecks across both sections with a strict 0.5 output tolerance", () => {
    const atOutput = (id: string, output: number) => newProcess({ id, time: 3600 / 1.1, pax: output });
    expect([...bottleneckProcessIds({ inline: [atOutput("slow", 10), atOutput("near", 10.49)], packing: [atOutput("edge", 10.5), atOutput("fast", 20)] })]).toEqual(["slow", "near"]);
    expect([...bottleneckProcessIds({ inline: [newProcess({ time: 10, pax: 0 })], packing: [] })]).toEqual([]);
  });
  it("balances manpower to four decimals while preserving the group total", () => {
    const ps = [newProcess({ time: 10, pax: 1 }), newProcess({ time: 20, pax: 1 }), newProcess({ time: 30, pax: 1 })];
    const out = balanceGroup(ps, ps.map((p) => p.id));
    expect(out.map((p) => p.pax)).toEqual([0.5, 1, 1.5]);
    const thirds = balanceGroup(ps.slice(0, 2), ps.map((p) => p.id));
    expect(thirds.map((p) => p.pax)).toEqual([0.6667, 1.3333]);
    expect(thirds.reduce((sum, p) => sum + p.pax, 0)).toBe(2);
    const [first, second] = thirds;
    if (!first || !second) throw new Error("Expected two balanced processes");
    expect(Math.abs(hourlyOutput(first) - hourlyOutput(second))).toBeLessThan(0.02);
  });
  it("marking shared operators keeps every Pax unchanged", () => {
    const ps = [newProcess({ pax: 2 }), newProcess({ pax: 3 }), newProcess({ pax: 1 })];
    const out = markSharedOperator(ps, [ps[0]?.id ?? "", ps[2]?.id ?? ""], (id) => ps.findIndex((p) => p.id === id) + 1);
    expect(out.map((p) => p.sharedRemark ?? "")).toEqual(["1 OPERATOR ON PROCESS #1 & #3", "", "1 OPERATOR ON PROCESS #1 & #3"]);
    expect(out.map((p) => p.pax)).toEqual([2, 3, 1]);
    expect(out.map((p) => p.lastUpdate)).toEqual(ps.map((p) => p.lastUpdate));
  });
  it("shared operator tags on three processes preserve each Pax", () => {
    const ps = [newProcess({ pax: 1 }), newProcess({ pax: 1 }), newProcess({ pax: 1 })];
    const out = markSharedOperator(ps, ps.map((p) => p.id), (id) => ps.findIndex((p) => p.id === id) + 1);
    expect(out.map((p) => p.pax)).toEqual([1, 1, 1]);
    expect(out).toEqual(ps);
  });
  it("does not extend an existing shared-operator pair", () => {
    const ps = [newProcess({ id: "a" }), newProcess({ id: "b" }), newProcess({ id: "c" })];
    const tagged = markSharedOperator(ps, ["a", "b"], (id) => ps.findIndex((p) => p.id === id) + 1);
    expect(markSharedOperator(tagged, ["a", "c"], (id) => ps.findIndex((p) => p.id === id) + 1)).toEqual(tagged);
  });
  it("standard time is process time x 1.1", () => {
    expect(standardTime({ time: 28 })).toBeCloseTo(30.8);
  });
  it("hourly output = 3600 / ST x pax", () => {
    expect(Math.round(hourlyOutput({ time: 28, pax: 1.7 }))).toBe(199);
  });
  it("target is the lowest hourly output and metrics follow", () => {
    const ps = [newProcess({ time: 28, pax: 1.7 }), newProcess({ time: 57, pax: 2.48 })];
    const m = computeMetrics(ps);
    expect(Math.round(m.target)).toBe(142);
    expect(m.manpower).toBeCloseTo(4.18);
    expect(m.upph).toBeCloseTo(m.target / 4.18);
    expect(m.smv).toBeCloseTo((60 / m.target) * 4.18);
    expect(m.lineBalance).toBeCloseTo(m.totalST / ((3600 / m.target) * 4.18));
  });
  it("balancing equalizes output and keeps total pax", () => {
    const a = newProcess({ time: 10, pax: 2 });
    const b = newProcess({ time: 30, pax: 2 });
    const [x, y] = balanceGroup([a, b], [a.id, b.id]) as [ReturnType<typeof newProcess>, ReturnType<typeof newProcess>];
    expect(x.pax + y.pax).toBeCloseTo(4);
    expect(x.pax).toBe(1);
    expect(y.pax).toBe(3);
    expect(x.remark).toBe("");
  });
});

import { unsupport as _uns, newStyle as _ns, newProcess as _np } from "@/lib/line";
test("unsupport restores original pax and removes the pill", () => {
  const a = _np({ pax: 1 }), b = _np({ pax: 2 });
  const s = { ..._ns(), inline: [{ ...a, pax: 1.5, remark: "SUPPORTED" }, { ...b, pax: 1.5 }], supports: [{ id: "x", hue: 1, before: [a, b] }] };
  const r = _uns(s, "x");
  expect(r.inline.map((p) => p.pax)).toEqual([1, 2]);
  expect(r.inline[0]?.remark).toBe("SUPPORTED");
  expect(r.supports).toEqual([]);
});

import { supportHue } from "@/lib/line";
test("pax tint follows the most recent support covering the process", () => {
  const a = _np({ pax: 1 }), b = _np({ pax: 2 });
  const s = {
    ..._ns(),
    inline: [a, b],
    supports: [
      { id: "x", hue: 10, before: [a, b] },
      { id: "y", hue: 200, before: [a] },
    ],
  };
  expect(supportHue(s, a.id)).toBe(200);
  expect(supportHue(s, b.id)).toBe(10);
  expect(supportHue(s, "missing")).toBeNull();
});

import { distinctHue } from "@/lib/line";
test("new pill hue is 4 pills are at least 90 degrees apart", () => {
  const used: number[] = [];
  for (let i = 0; i < 4; i++) used.push(distinctHue(used));
  for (const a of used) for (const b of used) if (a !== b) { const d = Math.abs(a - b) % 360; expect(Math.min(d, 360 - d)).toBeGreaterThanOrEqual(90); }
});

import { clearSharedOperator } from "@/lib/line";
describe("shared op undo", () => {
  it("clearing a mark keeps Pax unchanged", () => {
    const ps = [newProcess({ pax: 1 }), newProcess({ pax: 2 }), newProcess({ pax: 1 })];
    const marked = markSharedOperator(ps, [ps[0]?.id ?? "", ps[1]?.id ?? ""], (id) => ps.findIndex((p) => p.id === id) + 1);
    const out = clearSharedOperator(marked, "1 OPERATOR ON PROCESS #1 & #2");
    expect(out.map((p) => p.pax)).toEqual([1, 2, 1]);
    expect(out.map((p) => p.remark)).toEqual(["", "", ""]);
    expect(out[0]?.sharedPax).toBeUndefined();
  });
  it("the tag is metadata and only it is removed", () => {
    const ps = [newProcess({ pax: 1, remark: "note" }), newProcess({ pax: 2 })];
    const marked = markSharedOperator(ps, [ps[0]?.id ?? "", ps[1]?.id ?? ""], (id) => ps.findIndex((p) => p.id === id) + 1);
    expect(marked.map((p) => p.remark)).toEqual(["note", ""]);
    expect(marked.map((p) => p.sharedRemark)).toEqual(["1 OPERATOR ON PROCESS #1 & #2", "1 OPERATOR ON PROCESS #1 & #2"]);
    const out = clearSharedOperator(marked, "1 OPERATOR ON PROCESS #1 & #2");
    expect(out.map((p) => p.remark)).toEqual(["note", ""]);
  });
  it("re-tagging replaces the old tag text and a note-only remark is still read as tagged", () => {
    const ps = [newProcess({ pax: 1, remark: "note" }), newProcess({ pax: 2 })];
    const ids = ps.map((p) => p.id);
    const first = markSharedOperator(ps, ids, () => 1);
    const twice = markSharedOperator(first, ids, () => 9);
    expect(twice.map((p) => p.remark)).toEqual(["note", ""]);
    expect(twice.map((p) => p.sharedRemark)).toEqual(["1 OPERATOR ON PROCESS #9 & #9", "1 OPERATOR ON PROCESS #9 & #9"]);
    expect(sharedOperatorOf(newProcess({ remark: "note | 1 OPERATOR ON PROCESS #1 & #2" }))).toBe("1 OPERATOR ON PROCESS #1 & #2");
    expect(sharedOperatorOf(newProcess({ remark: "note" }))).toBe("");
  });
  it("clears only rows with that shared remark, keeping Pax", () => {
    const ps = [newProcess({ pax: 2, remark: "1 OPERATOR ON PROCESS #1 & #2" }), newProcess({ pax: 3, remark: "1 OPERATOR ON PROCESS #1 & #2" }), newProcess({ pax: 1, remark: "KEEP" })];
    const out = clearSharedOperator(ps, "1 OPERATOR ON PROCESS #1 & #2");
    expect(out.map((p) => p.remark)).toEqual(["", "", "KEEP"]);
    expect(out.map((p) => p.pax)).toEqual([2, 3, 1]);
  });
});

describe("formatPax", () => {
  it("shows whole manpower without decimals", () => {
    expect(formatPax(32)).toBe("32");
    expect(formatPax(25.00001)).toBe("25");
  });
  it("shows fractional manpower with its decimals only", () => {
    expect(formatPax(32.5)).toBe("32.5");
    expect(formatPax(0.3333333)).toBe("0.3333");
    expect(formatPax(1.25)).toBe("1.25");
  });
});
