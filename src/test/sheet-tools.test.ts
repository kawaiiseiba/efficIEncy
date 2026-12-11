import { describe, expect, it } from "vitest";
import { duplicateStyle, moveProcess, moveSheet, nearestVisible, newProcess, newStyle, setSheetHidden, sheetNameOf, type Style } from "@/lib/line";

describe("duplicate sheet", () => {
  const a = newProcess({ name: "A", pax: 1 });
  const b = newProcess({ name: "B", pax: 2 });
  const src = { ...newStyle(), styleName: "Air Max", revDate: "2026-11-12", inline: [a], packing: [b], supports: [{ id: "s1", hue: 40, before: [{ ...a, pax: 3 }] }] };

  it("names the copy 'Name (2)' so both tabs stay distinct", () => {
    const copy = duplicateStyle(src, [sheetNameOf(src)]);
    expect(sheetNameOf(copy)).toBe("11-12 Air Max (2)");
    expect(sheetNameOf(duplicateStyle(src, ["11-12 Air Max", "11-12 Air Max (2)"]))).toBe("11-12 Air Max (3)");
  });
  it("copying a copy keeps counting instead of stacking numbers", () => {
    const copy = duplicateStyle(src, [sheetNameOf(src)]);
    expect(sheetNameOf(duplicateStyle(copy, ["11-12 Air Max", "11-12 Air Max (2)"]))).toBe("11-12 Air Max (3)");
  });
  it("gives the copy new ids and keeps support colors on the copied rows", () => {
    const copy = duplicateStyle(src, [sheetNameOf(src)]);
    expect(copy.id).not.toBe(src.id);
    expect(copy.inline[0]!.id).not.toBe(a.id);
    expect(copy.inline.map((p) => [p.name, p.pax])).toEqual([["A", 1]]);
    expect(copy.packing.map((p) => [p.name, p.pax])).toEqual([["B", 2]]);
    expect(copy.supports![0]!.before[0]!.id).toBe(copy.inline[0]!.id);
    expect(copy.supports![0]!.hue).toBe(40);
  });
});

describe("move process", () => {
  const ps = ["A", "B", "C"].map((name) => newProcess({ name }));
  const s = { ...newStyle(), inline: ps, packing: [newProcess({ name: "P" })] };
  it("moves a row down and up within its section", () => {
    expect(moveProcess(s, "inline", ps[0]!.id, 1).inline.map((p) => p.name)).toEqual(["B", "A", "C"]);
    expect(moveProcess(s, "inline", ps[2]!.id, 0).inline.map((p) => p.name)).toEqual(["C", "A", "B"]);
  });
  it("stays put at the section edge and never crosses into the other section", () => {
    expect(moveProcess(s, "inline", ps[0]!.id, -1)).toBe(s);
    const out = moveProcess(s, "inline", ps[2]!.id, 5);
    expect(out).toBe(s);
    expect(out.packing.map((p) => p.name)).toEqual(["P"]);
  });
});

describe("sheet tabs: arrange and hide", () => {
  const sheets: Style[] = ["A", "B", "C", "D"].map((n) => ({ ...newStyle(), id: n, styleName: n }));
  const order = (l: Style[]) => l.map((s) => s.id).join("");
  it("drags a tab to a new place, keeping the others in order", () => {
    expect(order(moveSheet(sheets, "A", 2))).toBe("BCAD");
    expect(order(moveSheet(sheets, "D", 0))).toBe("DABC");
    expect(moveSheet(sheets, "B", 1)).toBe(sheets);
  });
  it("hides and shows a tab", () => {
    const hid = setSheetHidden(sheets, "B", true);
    expect(hid.find((s) => s.id === "B")!.hidden).toBe(true);
    expect("hidden" in setSheetHidden(hid, "B", false).find((s) => s.id === "B")!).toBe(false);
  });
  it("never hides the last visible tab", () => {
    let l = setSheetHidden(sheets, "A", true);
    l = setSheetHidden(l, "B", true);
    l = setSheetHidden(l, "C", true);
    expect(setSheetHidden(l, "D", true)).toBe(l);
  });
  it("opens the closest visible neighbour after hiding the open tab", () => {
    expect(nearestVisible(sheets, "B")).toBe("C");
    expect(nearestVisible(setSheetHidden(sheets, "C", true), "B")).toBe("A");
    expect(nearestVisible(sheets, "D")).toBe("C");
  });
});
