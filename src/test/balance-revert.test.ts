import { describe, expect, it } from "vitest";
import { deleteBalance, enableLineBalance, newProcess, newStyle, revertBalance, type Style } from "@/lib/line";

const sheet = (): Style => {
  const s = newStyle();
  return { ...s, inline: [{ ...newProcess(), time: 10, pax: 2 }, { ...newProcess(), time: 20, pax: 1 }], packing: [] };
};
const balanced = (): Style => {
  const on = { ...enableLineBalance(sheet()), balanceStatus: "stopped" as const, isBalanced: true };
  return { ...on, inline: on.inline.map((p, i) => ({ ...p, pax: i === 0 ? 1 : 2 })) };
};

describe("revert and delete line balance", () => {
  it("revert restores baseline Pax and keeps the session paused", () => {
    const r = revertBalance(balanced());
    expect(r.inline.map((p) => p.pax)).toEqual([2, 1]);
    expect(r.balanceMode).toBe("after");
    expect(r.balanceStatus).toBe("paused");
  });
  it("delete restores baseline Pax and removes the line balance", () => {
    const d = deleteBalance(balanced());
    expect(d.inline.map((p) => p.pax)).toEqual([2, 1]);
    expect(d.balanceMode).toBeUndefined();
    expect(d.balanceStatus).toBeUndefined();
    expect(d.inline[0]?.basePax).toBeUndefined();
  });
});
