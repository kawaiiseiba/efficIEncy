import { describe, expect, it } from "vitest";
import { newProcess, tagsOf, type Process } from "@/lib/line";
import { builtInCatalog, processFromCatalog } from "@/lib/process-catalog";
import { defaultStandards, DEFAULT_BONDING_SOLE } from "@/lib/default-routes";
import { rowEntries, sheetRows, styleFromRows } from "@/lib/style-templates";
import { applyLock, currentSetup, isUnlisted, pendingEntries, picksFromRows, rowsFromPicks, switchRoute, togglePick, unlistedOf } from "@/lib/sheet-catalog";
import { acceptSuggestion, addSuggestions, dismissSuggestion, starterDepartments, updateSuggestion } from "@/lib/departments";

const catalog = builtInCatalog();
const standards = defaultStandards(catalog);
let n = 0;
const key = () => `k${++n}`;
const sheet = (construction: "strobel" | "bonding", sole?: "texon" | "midsole", fastening?: "lace" | "clamp" | "collar") =>
  styleFromRows(rowEntries(sheetRows(standards, construction, [], sole, catalog, fastening ?? "none")), "Test", 1, undefined, { construction, ...(fastening ? { fastening } : {}) });
const names = (rows: { name: string }[]) => rows.map((r) => r.name);

describe("sheet catalog: opening", () => {
  it("starts with the sheet's processes already picked, in sheet order", () => {
    const s = sheet("strobel");
    const picks = picksFromRows(s.inline, catalog, "inline");
    expect(picks.map((p) => p.row?.id)).toEqual(s.inline.map((p) => p.id));
    expect(picks.every((p) => !p.unlisted)).toBe(true);
  });

  it("marks a process the list doesn't have as unlisted (?), once per name", () => {
    const rows = [newProcess({ name: "Hand Painting", pax: 2 }), newProcess({ name: "hand painting" }), newProcess({ name: "Line Marking" })];
    const picks = picksFromRows(rows, catalog, "inline");
    expect(picks.map((p) => !!p.unlisted)).toEqual([true, true, false]);
    expect(unlistedOf(picks).map((e) => e.name)).toEqual(["Hand Painting"]);
  });

  it("matches a row whose name carries its lock text", () => {
    const s = sheet("bonding", "texon", "lace");
    expect(s.inline[0]!.name).toBe(`${DEFAULT_BONDING_SOLE.texon} with Insert Lace Lock`);
    expect(picksFromRows(s.inline, catalog, "inline")[0]!.unlisted).toBeFalsy();
  });

  it("reads the construction, sole and lock the sheet uses", () => {
    expect(currentSetup(sheet("bonding", "midsole", "collar"), standards, catalog)).toEqual({ construction: "bonding", sole: "midsole", fastening: "collar" });
  });
});

describe("sheet catalog: picking", () => {
  it("re-picking an unpicked sheet process brings back its row and time", () => {
    const s = sheet("strobel");
    s.inline[0] = { ...s.inline[0]!, time: 42 };
    const start = picksFromRows(s.inline, catalog, "inline");
    const off = togglePick(start, start[0]!.entry, key(), start);
    expect(off).toHaveLength(start.length - 1);
    const back = togglePick(off, start[0]!.entry, key(), start);
    expect(back.at(-1)!.row?.time).toBe(42);
  });

  it("unchanged picks give back the exact same rows", () => {
    const s = sheet("strobel", undefined, "lace");
    const rows = { inline: rowsFromPicks(picksFromRows(s.inline, catalog, "inline"), s.revDate), packing: rowsFromPicks(picksFromRows(s.packing, catalog, "packing"), s.revDate) };
    expect(applyLock(rows, s.inline, "lace", "lace", standards, "strobel")).toEqual({ inline: s.inline, packing: s.packing });
  });
});

describe("sheet catalog: switching construction", () => {
  const extra = processFromCatalog(catalog.find((c) => c.name === "Toe Lasting")!, "");
  const odd = newProcess({ name: "Hand Painting" });
  const withAdds = () => {
    const s = sheet("strobel");
    const at = s.inline.findIndex((p) => p.name === "Line Marking");
    s.inline.splice(at + 1, 0, odd);
    s.inline.push(extra);
    return s;
  };

  it("swaps Strobel processes for Bonding ones and keeps added and ? processes", () => {
    const s = withAdds();
    s.inline[1] = { ...s.inline[1]!, time: 7 }; // Filler Cementing is in both routes
    const out = switchRoute(picksFromRows(s.inline, catalog, "inline"), standards, catalog, { construction: "strobel" }, { construction: "bonding", sole: "texon" }, "inline", key);
    const rows = rowsFromPicks(out, s.revDate);
    expect(rows[0]!.name).toBe(DEFAULT_BONDING_SOLE.texon);
    expect(names(rows)).not.toContain("Pairing and Place the Shoe and Shoe Last");
    expect(rows.find((r) => r.name === "Hand Painting")).toBe(odd);
    expect(rows.find((r) => r.name === "Filler Cementing")!.time).toBe(7);
    // The ? process stays right after the process it followed.
    expect(rows[rows.findIndex((r) => r.name === "Line Marking") + 1]!.name).toBe("Hand Painting");
  });

  it("changing the sole component only swaps the starting process", () => {
    const s = sheet("bonding", "texon");
    const out = rowsFromPicks(switchRoute(picksFromRows(s.inline, catalog, "inline"), standards, catalog, { construction: "bonding", sole: "texon" }, { construction: "bonding", sole: "midsole" }, "inline", key), s.revDate);
    expect(out[0]!.name).toBe(DEFAULT_BONDING_SOLE.midsole);
    expect(tagsOf(out[0]!).map((t) => t.label)).toEqual(["Midsole"]);
    expect(names(out.slice(1))).toEqual(names(s.inline.slice(1)));
  });
});

describe("sheet catalog: lock", () => {
  it("changing the lock moves its tag and text to the first In-Line process and clears old locking", () => {
    const s = sheet("strobel", undefined, "lace");
    const locked: Process = { ...s.inline[3]!, name: `${s.inline[3]!.name} Lace Locking`, tags: [{ label: "Lace Locking", kind: "locking", suffix: "Lace Locking" }] };
    const inline = [s.inline[0]!, s.inline[1]!, s.inline[2]!, locked, ...s.inline.slice(4)];
    const out = applyLock({ inline, packing: s.packing }, inline, "lace", "collar", standards, "strobel");
    expect(out.inline[0]!.name).toBe("Pairing and Place the Shoe and Shoe Last with Collar");
    expect(tagsOf(out.inline[0]!).map((t) => t.label)).toEqual(["Collar"]);
    expect(out.inline[3]!.name).toBe(s.inline[3]!.name);
    expect(tagsOf(out.inline[3]!)).toEqual([]);
  });

  it("None removes the lock tag and its text", () => {
    const s = sheet("strobel", undefined, "lace");
    const out = applyLock({ inline: s.inline, packing: s.packing }, s.inline, "lace", "none", standards, "strobel");
    expect(out.inline[0]!.name).toBe("Pairing and Place the Shoe and Shoe Last");
  });
});

describe("suggested processes", () => {
  const dept = starterDepartments()[0]!;
  it("queues unlisted processes once and skips ones already in the list", () => {
    const d = addSuggestions(dept, [
      { section: "inline", name: "Hand Painting", machine: "" }, { section: "inline", name: "hand painting", machine: "" }, { section: "inline", name: "Line Marking", machine: "" },
    ]);
    expect(d.suggested).toEqual([{ section: "inline", name: "Hand Painting", machine: "" }]);
  });

  it("adding a suggestion puts it at the end of its section and empties the queue", () => {
    const d = acceptSuggestion(addSuggestions(dept, [{ section: "inline", name: "Hand Painting", machine: "", pax: 2 }]), 0);
    const inline = d.catalog.filter((c) => c.section === "inline");
    expect(inline.at(-1)).toMatchObject({ name: "Hand Painting", machine: "MANUAL", pax: 2 });
    expect(d.suggested).toBeUndefined();
  });

  it("dismissing drops the suggestion without touching the list", () => {
    const d = dismissSuggestion(addSuggestions(dept, [{ section: "packing", name: "Gift Box", machine: "" }]), 0);
    expect(d.suggested).toBeUndefined();
    expect(d.catalog).toHaveLength(dept.catalog.length);
  });
});

describe("editing a suggested process", () => {
  const dept = { ...starterDepartments()[0]!, catalog: [] };
  const queued = addSuggestions(dept, [{ section: "inline", name: "Hand Painting", machine: "" }]);

  it("adds the process with the name, machine, Pax and Qty the admin typed", () => {
    const edited = updateSuggestion(queued, 0, { name: "Hand Painting Edge", machine: "Paint Table", pax: 2, qty: "3" });
    const d = acceptSuggestion(edited, 0);
    expect(d.catalog).toEqual([expect.objectContaining({ section: "inline", name: "Hand Painting Edge", machine: "PAINT TABLE", pax: 2, qty: "3" })]);
  });

  it("a blank name keeps the old name", () => {
    expect(updateSuggestion(queued, 0, { name: "   " }).suggested?.[0]?.name).toBe("Hand Painting");
  });

  it("clearing Pax and Qty falls back to the defaults when added", () => {
    const d = acceptSuggestion(updateSuggestion(updateSuggestion(queued, 0, { machine: "Roller Machine", pax: 3, qty: "2" }), 0, { pax: undefined, qty: "" }), 0);
    expect(d.catalog[0]).toEqual(expect.objectContaining({ pax: 1, qty: "1" }));
  });
});

describe("suggested processes shared across sheets", () => {
  const dept = { ...starterDepartments()[0]!, catalog };
  const queued = addSuggestions(dept, [{ section: "inline", name: "Hand Painting", machine: "Paint Table", pax: 2 }]);

  it("any sheet of the department can pick a suggested process, still marked ?", () => {
    const pending = pendingEntries(queued.suggested, catalog);
    expect(pending).toEqual([expect.objectContaining({ section: "inline", name: "Hand Painting", machine: "Paint Table", pax: 2 })]);
    expect(isUnlisted(pending[0]!)).toBe(true);
  });

  it("another sheet using it matches the shared suggestion and keeps the ?", () => {
    const pending = pendingEntries(queued.suggested, catalog);
    const picks = picksFromRows([newProcess({ name: "hand painting" })], catalog, "inline", undefined, pending);
    expect(picks[0]).toMatchObject({ unlisted: true, entry: { id: pending[0]!.id } });
  });

  it("applying it again does not queue a second suggestion", () => {
    const pending = pendingEntries(queued.suggested, catalog);
    const picks = picksFromRows([newProcess({ name: "Hand Painting" })], catalog, "inline", undefined, pending);
    expect(addSuggestions(queued, unlistedOf(picks)).suggested).toHaveLength(1);
  });

  it("loses the ? once the admin adds it to the list", () => {
    const added = acceptSuggestion(queued, 0);
    expect(pendingEntries(added.suggested, added.catalog)).toEqual([]);
    expect(picksFromRows([newProcess({ name: "Hand Painting" })], added.catalog, "inline")[0]!.unlisted).toBeFalsy();
  });
});
