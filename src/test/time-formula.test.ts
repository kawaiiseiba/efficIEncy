import { describe, expect, it } from "vitest";
import { evaluateTime } from "@/lib/time-formula";

const value = (s: string) => {
  const r = evaluateTime(s);
  return r.ok ? r.value : null;
};

describe("Process Time formulas", () => {
  it("calculates left to right, not PMDAS", () => {
    expect(value("59 + 34 / 2")).toBe(46);
    expect(value("100 - 20 / 4")).toBe(20);
    expect(value("2 + 3 * 4 - 1")).toBe(19);
  });

  it("calculates parentheses first", () => {
    expect(value("55 + (2 * 6)")).toBe(67);
    expect(value("100 - (20 / 4)")).toBe(95);
  });

  it("floors decimal formula results", () => {
    expect(value("11 / 2")).toBe(5);
    expect(value("10 / 3")).toBe(3);
  });

  it("keeps plain numbers and treats empty as 0", () => {
    expect(value("12")).toBe(12);
    expect(value("12.5")).toBe(12.5);
    expect(value("")).toBe(0);
  });

  it("rejects invalid formulas", () => {
    for (const bad of ["55 + (2 *", "40 + / 2", "5 / 0", "(3 + 2))", "abc", "3 - 10", "1..2"]) {
      expect(evaluateTime(bad).ok).toBe(false);
    }
  });
});
