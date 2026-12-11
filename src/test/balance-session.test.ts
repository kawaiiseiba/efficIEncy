import { describe, expect, it } from "vitest";
import { balanceSheet, balanceStatusOf, canCompare, enableLineBalance, newProcess, newStyle, pauseBalance } from "@/lib/line";

const sheet = () => enableLineBalance({ ...newStyle(), inline: [newProcess({ id: "a", time: 10, pax: 2 }), newProcess({ id: "b", time: 30, pax: 2 })] });

describe("line balance session", () => {
  it("balances Pax only while playing", () => {
    expect(balanceSheet({ ...sheet(), balanceStatus: "playing" }, ["a", "b"]).inline.map((p) => p.pax)).toEqual([1, 3]);
    const paused = { ...sheet(), balanceStatus: "paused" as const };
    expect(balanceSheet(paused, ["a", "b"])).toBe(paused);
    const stopped = { ...sheet(), balanceStatus: "stopped" as const };
    expect(balanceSheet(stopped, ["a", "b"])).toBe(stopped);
  });
  it("leaving a sheet pauses a running session but keeps a stopped one", () => {
    expect(pauseBalance({ ...sheet(), balanceStatus: "playing" }).balanceStatus).toBe("paused");
    expect(pauseBalance({ ...sheet(), balanceStatus: "stopped" }).balanceStatus).toBe("stopped");
  });
  it("Compare appears only after Stop", () => {
    expect(canCompare({ ...sheet(), balanceStatus: "playing" })).toBe(false);
    expect(canCompare({ ...sheet(), balanceStatus: "paused" })).toBe(false);
    expect(canCompare({ ...sheet(), balanceStatus: "stopped" })).toBe(true);
    expect(balanceStatusOf(newStyle())).toBeUndefined();
  });
});
