import { describe, expect, it } from "vitest";
import { autoSheetName, sheetNameOf, uniqueSheetName } from "@/lib/line";

describe("sheet name", () => {
  it("is automatically 'MM-DD Style Name' from the Rev. Date", () => {
    expect(autoSheetName({ styleName: "Air Max", revDate: "2026-11-12" })).toBe("11-12 Air Max");
  });
  it("follows Style Name and Rev. Date changes while not renamed", () => {
    expect(sheetNameOf({ styleName: "UA LX Old Skool", revDate: "2026-10-30", sheetName: "" })).toBe("10-30 UA LX Old Skool");
  });
  it("keeps a custom name even when Style Name or Rev. Date change", () => {
    expect(sheetNameOf({ styleName: "Changed", revDate: "2026-01-02", sheetName: "My Sheet" })).toBe("My Sheet");
  });
  it("goes back to automatic when the custom name is cleared", () => {
    expect(sheetNameOf({ styleName: "Air Max", revDate: "2026-11-12", sheetName: "   " })).toBe("11-12 Air Max");
  });
  it("allows sheet names up to 64 characters", () => {
    const long = "A".repeat(70);
    expect(sheetNameOf({ styleName: "x", revDate: "2026-11-12", sheetName: long })).toBe("A".repeat(64));
    expect(autoSheetName({ styleName: "B".repeat(70), revDate: "2026-11-12" })).toBe(`11-12 ${"B".repeat(58)}`);
  });
  it("numbers duplicate sheet names so one workbook can hold them all", () => {
    const taken = new Set<string>();
    const a = uniqueSheetName("11-12 Air Max", taken); taken.add(a);
    const b = uniqueSheetName("11-12 Air Max", taken); taken.add(b);
    const c = uniqueSheetName("11-12 air max", taken);
    expect([a, b, c]).toEqual(["11-12 Air Max", "11-12 Air Max (2)", "11-12 air max (3)"]);
  });
  it("keeps a numbered sheet name within 64 characters", () => {
    const full = "C".repeat(64);
    const name = uniqueSheetName(full, new Set([full]));
    expect(name).toBe(`${"C".repeat(60)} (2)`);
  });
  it("keeps Excel tab names within 31 characters", () => {
    const full = "D".repeat(64);
    expect(uniqueSheetName(full, new Set(), 31)).toBe("D".repeat(31));
    expect(uniqueSheetName(full, new Set(["D".repeat(31)]), 31)).toBe(`${"D".repeat(27)} (2)`);
  });
});
