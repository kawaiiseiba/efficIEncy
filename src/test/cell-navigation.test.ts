import { describe, expect, it } from "vitest";
import { isTextCaretKey, nextCell } from "@/lib/cell-navigation";

it("keeps left/right arrows in process names and remarks for normal text editing", () => {
  for (const col of ["name", "remark"]) {
    expect(isTextCaretKey(col, "ArrowLeft")).toBe(true);
    expect(isTextCaretKey(col, "ArrowRight")).toBe(true);
    expect(isTextCaretKey(col, "ArrowDown")).toBe(false);
  }
  expect(isTextCaretKey("pax", "ArrowRight")).toBe(false);
});

it("moves in all four directions and keeps Enter moving down", () => {
  expect(nextCell(1, "pax", "ArrowUp", 3)).toEqual({ row: 0, col: "pax" });
  expect(nextCell(1, "pax", "ArrowDown", 3)).toEqual({ row: 2, col: "pax" });
  expect(nextCell(1, "pax", "ArrowLeft", 3)).toEqual({ row: 1, col: "date" });
  expect(nextCell(1, "date", "ArrowRight", 3)).toEqual({ row: 1, col: "pax" });
  expect(nextCell(1, "time", "Enter", 3)).toEqual({ row: 2, col: "time" });
});

it("stays inside the editable grid", () => {
  expect(nextCell(0, "time", "ArrowUp", 3)).toBeNull();
  expect(nextCell(2, "time", "ArrowDown", 3)).toBeNull();
  expect(nextCell(0, "name", "ArrowLeft", 3)).toBeNull();
  expect(nextCell(0, "remark", "ArrowRight", 3)).toBeNull();
});
import { inRange, parseTSV, toTSV } from "@/lib/cell-navigation";
describe("copy/paste grid", () => {
  it("round-trips tab/newline text like Excel", () => {
    expect(parseTSV("a\tb\r\nc\td\r\n")).toEqual([["a", "b"], ["c", "d"]]);
    expect(toTSV([["a", "b"], ["c", "d"]])).toBe("a\tb\nc\td");
  });
  it("detects cells inside a reversed drag range", () => {
    const r = { anchor: { row: 3, col: 4 }, focus: { row: 1, col: 2 } };
    expect(inRange(r, 2, 3)).toBe(true);
    expect(inRange(r, 0, 3)).toBe(false);
  });
});
