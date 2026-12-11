import { describe, expect, it } from "vitest";
import { balanceSheet, enableLineBalance, markSharedOperator, newProcess, newStyle, supportMovementsOf, unsupport, type Process } from "@/lib/line";

const playing = (rows: Process[]) => ({
  ...enableLineBalance({ ...newStyle(), inline: rows }),
  balanceStatus: "playing" as const,
});
const rows = () => [
  newProcess({ id: "a", time: 10, pax: 1 }),
  newProcess({ id: "b", time: 20, pax: 1 }),
  newProcess({ id: "c", time: 30, pax: 1 }),
  newProcess({ id: "d", time: 40, pax: 1 }),
];

describe("selective support groups", () => {
  it("restores only the chosen process and recalculates the remaining group", () => {
    const balanced = balanceSheet(playing(rows()), ["a", "b", "c", "d"]);
    const result = unsupport(balanced, balanced.supports![0]!.id, "c");
    expect(result.inline.map((p) => p.pax)).toEqual([0.4286, 0.8571, 1, 1.7143]);
    expect(result.supports).toHaveLength(1);
    expect(result.supports![0]!.before.map((p) => p.id)).toEqual(["a", "b", "d"]);
    expect(result.inline[2]!.remark).toBe("");
  });

  it("dissolves a support group when fewer than two processes remain", () => {
    const balanced = balanceSheet(playing(rows().slice(0, 2)), ["a", "b"]);
    const result = unsupport(balanced, balanced.supports![0]!.id, "a");
    expect(result.inline.map((p) => p.pax)).toEqual([1, 1]);
    expect(result.supports).toEqual([]);
  });

  it("adds a new selection to an existing group instead of double-supporting", () => {
    const initial = [
      newProcess({ id: "a", time: 10, pax: 2 }),
      newProcess({ id: "b", time: 30, pax: 2 }),
      newProcess({ id: "c", time: 40, pax: 2 }),
    ];
    const first = balanceSheet(playing(initial), ["a", "b"]);
    const merged = balanceSheet(first, ["b", "c"]);
    expect(merged.supports).toHaveLength(1);
    expect(merged.supports![0]!.before.map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(merged.inline.map((p) => p.pax)).toEqual([0.75, 2.25, 3]);
    const removed = unsupport(merged, merged.supports![0]!.id, "c");
    expect(removed.inline.map((p) => p.pax)).toEqual([1, 3, 2]);
  });

  it("unsupports every process sharing the clicked operator and rebalances the rest", () => {
    const tagged = markSharedOperator(rows(), ["a", "b"], (id) => (id === "a" ? 1 : 2));
    const balanced = balanceSheet(playing(tagged), ["a", "b", "c", "d"]);
    const result = unsupport(balanced, balanced.supports![0]!.id, "a");
    expect(result.inline.map((p) => p.pax)).toEqual([1, 1, 0.8571, 1.1429]);
    expect(result.supports![0]!.before.map((p) => p.id)).toEqual(["c", "d"]);
    expect(result.inline[0]!.remark).toBe("");
    expect(result.inline[0]!.sharedRemark).toBe("1 OPERATOR ON PROCESS #1 & #2");
    expect(result.inline[1]!.sharedRemark).toBe("1 OPERATOR ON PROCESS #1 & #2");
  });

  it("also removes a shared partner from a different existing support group", () => {
    const tagged = markSharedOperator(rows(), ["a", "b"], (id) => (id === "a" ? 1 : 2));
    const first = balanceSheet(playing(tagged), ["a", "c"]);
    const separate = balanceSheet(first, ["b", "d"]);
    expect(separate.supports).toHaveLength(2);
    const result = unsupport(separate, separate.supports![0]!.id, "a");
    expect(result.inline.map((p) => p.pax)).toEqual([1, 1, 1, 1]);
    expect(result.supports).toEqual([]);
  });

  it("describes one-to-many and many-to-one movement with stable process ids", () => {
    const oneToMany = balanceSheet(playing([
      newProcess({ id: "a", time: 10, pax: 3 }),
      newProcess({ id: "b", time: 30, pax: 1 }),
      newProcess({ id: "c", time: 60, pax: 1 }),
    ]), ["a", "b", "c"]);
    expect(supportMovementsOf(oneToMany, "a").map((m) => [m.donors.map((p) => p.id), m.receivers.map((p) => p.id)])).toEqual([[["a"], ["b", "c"]]]);

    const manyToOne = balanceSheet(playing([
      newProcess({ id: "a", time: 10, pax: 2 }),
      newProcess({ id: "b", time: 10, pax: 2 }),
      newProcess({ id: "c", time: 10, pax: 1 }),
    ]), ["a", "b", "c"]);
    expect(supportMovementsOf(manyToOne, "c").map((m) => [m.donors.map((p) => p.id), m.receivers.map((p) => p.id)])).toEqual([[["a", "b"], ["c"]]]);
  });

  it("keeps support labels attached to ids after process reordering", () => {
    const balanced = balanceSheet(playing([
      newProcess({ id: "a", time: 10, pax: 2 }),
      newProcess({ id: "b", time: 30, pax: 2 }),
    ]), ["a", "b"]);
    const reordered = { ...balanced, inline: [...balanced.inline].reverse() };
    const movement = supportMovementsOf(reordered, "a")[0]!;
    expect(movement.donors.map((p) => p.id)).toEqual(["a"]);
    expect(movement.receivers.map((p) => p.id)).toEqual(["b"]);
  });
});
