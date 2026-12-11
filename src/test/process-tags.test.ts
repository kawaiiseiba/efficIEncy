import { describe, expect, it } from "vitest";
import { newProcess, removeTag, tagsOf, toggleLocking } from "@/lib/line";
import { defaultFastening, emptyStandards, readStandards, setFastening, sheetLock } from "@/lib/style-templates";

const lace = defaultFastening().lace;
const clamp = defaultFastening().clamp;
const collar = defaultFastening().collar;
const lockOf = (o: typeof lace) => ({ tag: o.lockTag, suffix: o.lockSuffix });

describe("Ctrl+click locking", () => {
  it("Lace Lock adds a Lace Locking tag and appends \"Lace Locking\"", () => {
    const p = toggleLocking(newProcess({ name: "Toe lasting" }), lockOf(lace));
    expect(p.name).toBe("Toe lasting Lace Locking");
    expect(tagsOf(p)).toEqual([{ label: "Lace Locking", kind: "locking", suffix: "Lace Locking" }]);
  });

  it("Clamp Lock adds only the tag, no text", () => {
    const p = toggleLocking(newProcess({ name: "Toe lasting" }), lockOf(clamp));
    expect(p.name).toBe("Toe lasting");
    expect(tagsOf(p).map((t) => t.label)).toEqual(["Clamp Locking"]);
  });

  it("Collar Lock appends \"Collar Locking\"", () => {
    expect(toggleLocking(newProcess({ name: "Toe lasting" }), lockOf(collar)).name).toBe("Toe lasting Collar Locking");
  });

  it("Ctrl+clicking again removes the tag and its text", () => {
    const once = toggleLocking(newProcess({ name: "Toe lasting" }), lockOf(lace));
    const twice = toggleLocking(once, lockOf(lace));
    expect(twice.name).toBe("Toe lasting");
    expect(tagsOf(twice)).toEqual([]);
  });

  it("admin edits change the locking tag and text", () => {
    const route = setFastening(emptyStandards().strobel, "clamp", { lockTag: "Clamped", lockSuffix: "Clamp Locking" });
    expect(route.fastening?.clamp).toMatchObject({ lockTag: "Clamped", lockSuffix: "Clamp Locking" });
    expect(readStandards(JSON.parse(JSON.stringify({ strobel: route }))).strobel.fastening?.clamp.lockSuffix).toBe("Clamp Locking");
  });

  it("only sheets with a lock component offer locking", () => {
    const std = emptyStandards();
    expect(sheetLock({ inline: [], packing: [] }, std)).toBeNull();
    expect(sheetLock({ construction: "bonding", fastening: "collar", inline: [], packing: [] }, std)?.lockTag).toBe("Collar Locking");
    // Older sheets: recognised from the fastening badge on a process.
    expect(sheetLock({ inline: [newProcess({ tag: "Lace" })], packing: [] }, std)?.lockTag).toBe("Lace Locking");
  });
});

describe("removable tags", () => {
  it("removing a fastening tag takes its text back out, even after locking text was added", () => {
    let p = newProcess({ name: "Lasting with Insert Lace Lock", tags: [{ label: "Lace", kind: "fastening", suffix: "with Insert Lace Lock" }] });
    p = toggleLocking(p, lockOf(lace));
    expect(p.name).toBe("Lasting with Insert Lace Lock Lace Locking");
    p = removeTag(p, 0);
    expect(p.name).toBe("Lasting Lace Locking");
    expect(tagsOf(p).map((t) => t.label)).toEqual(["Lace Locking"]);
  });

  it("removing a Texon or Midsole tag keeps the name", () => {
    const p = removeTag(newProcess({ name: "Texon board", tags: [{ label: "Texon", kind: "sole" }] }), 0);
    expect(p.name).toBe("Texon board");
    expect(p.tags).toBeUndefined();
  });

  it("an older badge without recorded text uses the option's text", () => {
    const p = removeTag(newProcess({ name: "Lasting with Collar", tag: "Collar" }), 0, "with Collar");
    expect(p.name).toBe("Lasting");
    expect(p.tag).toBeUndefined();
  });
});
