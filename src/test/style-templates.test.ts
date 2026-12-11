import { describe, expect, it } from "vitest";
import type { CatalogProcess } from "@/lib/process-catalog";
import {
  draftExtra, emptyStandards, extraProblem, extrasIn, groupsAround, saveExtra, isDuplicateExtra, newGroup, setGroupAnchor, updateGroup, moveKeyed, moveStep, moveStepTo, newExtra, newTemplate, optionalExtras, readStandards, readTemplates, removeStep, routeRows, rowEntries, setSoleStep, sheetRows, soleStep, stepFrom, styleFromRows, templateRows,
  defaultFastening, fasteningOptions, resetFastening, setFastening,
  type StandardRoute, type Standards, type StyleTemplate,
} from "@/lib/style-templates";
import { readDepartments, sheetSetupForDepartment, starterDepartments, withCatalog } from "@/lib/departments";
import { defaultRoute, DEFAULT_ROUTES } from "@/lib/default-routes";
import { builtInCatalog } from "@/lib/process-catalog";

const p = (id: string, name: string, section: CatalogProcess["section"] = "inline"): CatalogProcess => ({ id, section, name, machine: "" });
const catalog = [p("IN-01", "Lasting"), p("IN-02", "Strobel stitch"), p("IN-03", "Sole attach"), p("IN-04", "Heel counter"), p("IN-05", "Toe puff"), p("PK-01", "Box", "packing"), p("PK-02", "Tissue", "packing")];
const c = (id: string) => catalog.find((x) => x.id === id)!;

/** An extra with a single group (key reused for the group). */
const X = (key: string, name: string, section: CatalogProcess["section"], placement: "before" | "after", anchor: string, steps: ReturnType<typeof stepFrom>[]) =>
  newExtra(key, name, [newGroup(key, section, placement, anchor, steps)]);
const strobel: StandardRoute = {
  inline: [stepFrom(c("IN-01"), "a"), stepFrom(c("IN-02"), "b"), stepFrom(c("IN-03"), "c")],
  packing: [stepFrom(c("PK-01"), "f")],
  extras: [
    X("x1", "Heel", "inline", "after", "b", [stepFrom(c("IN-04"), "s1")]),
    X("x2", "Toe", "inline", "after", "b", [stepFrom(c("IN-05"), "s2")]),
    X("x3", "Tissue wrap", "packing", "before", "f", [stepFrom(c("PK-02"), "s3")]),
  ],
};
const standards: Standards = { ...emptyStandards(), strobel };
const names = (list: CatalogProcess[]) => list.map((x) => x.name);
const entries = (r: StandardRoute, keys: string[], cat = catalog) => rowEntries(routeRows(r, keys, cat));

describe("standard routes and extra processes", () => {
  it("with no extras, a sheet gets only the standard processes in order", () => {
    expect(names(entries(strobel, []).inline)).toEqual(["Lasting", "Strobel stitch", "Sole attach"]);
    expect(names(entries(strobel, []).packing)).toEqual(["Box"]);
  });

  it("an extra goes right after its chosen process; several keep the admin's order", () => {
    expect(names(entries(strobel, ["x2", "x1"]).inline)).toEqual(["Lasting", "Strobel stitch", "Heel counter", "Toe puff", "Sole attach"]);
  });

  it("an extra can go before its chosen process", () => {
    expect(names(entries(strobel, ["x3"]).packing)).toEqual(["Tissue", "Box"]);
  });

  it("uses the latest process-list details, or the saved copy once removed", () => {
    const renamed = catalog.map((x) => (x.id === "IN-01" ? { ...x, name: "Toe lasting", pax: 2 } : x));
    expect(entries(strobel, [], renamed).inline[0]).toMatchObject({ name: "Toe lasting", pax: 2 });
    expect(names(entries(strobel, [], []).inline)).toEqual(["Lasting", "Strobel stitch", "Sole attach"]);
  });

  it("removing a standard process drops the extras placed around it", () => {
    const r = removeStep(strobel, "inline", "b");
    expect(r.extras.map((x) => x.key)).toEqual(["x3"]);
    expect(names(entries(r, ["x1", "x2"]).inline)).toEqual(["Lasting", "Sole attach"]);
  });

  it("reorders standard processes", () => {
    expect(moveStep(strobel, "inline", "c", -1).inline.map((s) => s.key)).toEqual(["a", "c", "b"]);
  });

  it("dragging a standard process drops it where the target process was", () => {
    expect(moveStepTo(strobel, "inline", "c", "a").inline.map((s) => s.key)).toEqual(["c", "a", "b"]);
    expect(moveStepTo(strobel, "inline", "a", "c").inline.map((s) => s.key)).toEqual(["b", "c", "a"]);
    expect(moveStepTo(strobel, "inline", "a", "f")).toBe(strobel);
  });
});

describe("named extra processes with several processes", () => {
  const group = X("g", "Toe Cap Reinforcement", "inline", "before", "c", [stepFrom(c("IN-05"), "t1"), stepFrom(c("IN-04"), "t2")]);
  const route: StandardRoute = { ...strobel, extras: [group] };

  it("switching one on adds all its processes, in their order, before the chosen process", () => {
    const rows = routeRows(route, ["g"], catalog).inline;
    expect(rows.map((r) => r.entry.name)).toEqual(["Lasting", "Strobel stitch", "Toe puff", "Heel counter", "Sole attach"]);
    expect(rows.filter((r) => r.extra).map((r) => r.extra)).toEqual(["Toe Cap Reinforcement", "Toe Cap Reinforcement"]);
  });

  it("can be placed after the chosen process, and its processes rearranged", () => {
    const g = group.groups[0]!;
    const after = { ...route, extras: [{ ...group, groups: [{ ...g, placement: "after" as const, anchorKey: "a", steps: moveKeyed(g.steps, "t2", "t1") }] }] };
    expect(names(entries(after, ["g"]).inline)).toEqual(["Lasting", "Heel counter", "Toe puff", "Strobel stitch", "Sole attach"]);
  });

  it("names must be unique within a construction (ignoring case)", () => {
    expect(isDuplicateExtra(route, "toe cap reinforcement")).toBe(true);
    expect(isDuplicateExtra(route, "toe cap reinforcement", "g")).toBe(false);
  });

  it("older single-process extras load as a group of one named after the process", () => {
    const old = { inline: strobel.inline, packing: strobel.packing, extras: [{ key: "o", step: stepFrom(c("IN-04"), "s"), placement: "after", anchorKey: "a" }] };
    const loaded = readStandards({ strobel: JSON.parse(JSON.stringify(old)) }).strobel.extras;
    expect(loaded).toEqual([{ key: "o", name: "Heel counter", groups: [{ key: "o", section: "inline", placement: "after", anchorKey: "a", steps: [stepFrom(c("IN-04"), "s")] }] }]);
  });

  it("named extras saved with a single placement load as an extra with one group", () => {
    const old = { ...strobel, extras: [{ key: "n", name: "Toe Cap", section: "inline", placement: "before", anchorKey: "c", steps: [stepFrom(c("IN-05"), "t1")] }] };
    const [x] = readStandards({ strobel: JSON.parse(JSON.stringify(old)) }).strobel.extras;
    expect(x).toEqual(X("n", "Toe Cap", "inline", "before", "c", [stepFrom(c("IN-05"), "t1")]));
  });

  it("extra processes keep pointing at the same processes when the process list is rearranged", () => {
    const d = withCatalog({ id: "d", name: "Assembly", catalog, standards: { ...emptyStandards(), strobel: route }, templates: [] }, [c("IN-05"), ...catalog.filter((x) => x.id !== "IN-05")]);
    expect(d.standards.strobel.extras[0]!.groups[0]!.steps.map((s) => s.id)).toEqual(["IN-01", "IN-05"]);
    expect(names(rowEntries(routeRows(d.standards.strobel, ["g"], d.catalog)).inline)).toContain("Toe puff");
  });
});

describe("one extra process with several groups (e.g. 2 Foxing)", () => {
  // 2 Foxing: two processes after "Lasting", and one process before "Sole attach".
  const foxing = newExtra("fox", "2 Foxing", [
    newGroup("g1", "inline", "after", "a", [stepFrom(c("IN-04"), "f1"), stepFrom(c("IN-05"), "f2")]),
    newGroup("g2", "inline", "before", "c", [stepFrom(c("IN-02"), "f3")]),
  ]);
  const route: StandardRoute = { ...strobel, extras: [foxing] };

  it("switching it on adds every group, each around its own standard process", () => {
    expect(names(entries(route, ["fox"]).inline)).toEqual(["Lasting", "Heel counter", "Toe puff", "Strobel stitch", "Strobel stitch", "Sole attach"]);
    expect(routeRows(route, ["fox"], catalog).inline.filter((r) => r.extra).map((r) => r.extra)).toEqual(["2 Foxing", "2 Foxing", "2 Foxing"]);
    expect(names(entries(route, []).inline)).toEqual(["Lasting", "Strobel stitch", "Sole attach"]);
  });

  it("groups can span In-Line and Packing", () => {
    const both = { ...route, extras: [{ ...foxing, groups: [...foxing.groups, newGroup("g3", "packing", "after", "f", [stepFrom(c("PK-02"), "p1")])] }] };
    expect(names(entries(both, ["fox"]).packing)).toEqual(["Box", "Tissue"]);
  });

  it("removing a standard process drops only the group placed around it", () => {
    expect(groupsAround(route, "a").map((g) => g.key)).toEqual(["g1"]);
    const r = removeStep(route, "inline", "a");
    expect(r.extras[0]!.groups.map((g) => g.key)).toEqual(["g2"]);
    expect(removeStep(r, "inline", "c").extras).toEqual([]);
  });

  it("a group can be removed or edited on its own", () => {
    const r = updateGroup(route, "fox", "g1", () => null);
    expect(r.extras[0]!.groups.map((g) => g.key)).toEqual(["g2"]);
    const flipped = updateGroup(route, "fox", "g2", (g) => ({ ...g, placement: "after" }));
    expect(names(entries(flipped, ["fox"]).inline).slice(-2)).toEqual(["Sole attach", "Strobel stitch"]);
  });

  it("moving a group to a process in the other section drops processes that don't belong there", () => {
    const r = setGroupAnchor(route, "fox", "g1", "f");
    expect(r.extras[0]!.groups[0]).toMatchObject({ section: "packing", anchorKey: "f", steps: [] });
    expect(setGroupAnchor(route, "fox", "g1", "missing")).toBe(route);
  });

  it("all groups survive saving and loading", () => {
    expect(readStandards(JSON.parse(JSON.stringify({ strobel: route }))).strobel.extras).toEqual([foxing]);
  });
});

describe("editing extra processes in admin", () => {
  it("In-Line and Packing extras are listed apart", () => {
    expect(extrasIn(strobel, "inline").map((x) => x.name)).toEqual(["Heel", "Toe"]);
    expect(extrasIn(strobel, "packing").map((x) => x.name)).toEqual(["Tissue wrap"]);
  });

  it("a new extra starts unnamed with one group after the section's last standard process", () => {
    expect(draftExtra(strobel, "packing", "n", "g")).toEqual({ key: "n", name: "", groups: [newGroup("g", "packing", "after", "f")] });
  });

  it("can't be saved without a unique name and processes in every group", () => {
    const d = draftExtra(strobel, "inline", "n", "g");
    expect(extraProblem(strobel, d)).toBe("Give the extra process a name.");
    expect(extraProblem(strobel, { ...d, name: "heel" })).toBe("Another extra process already has that name.");
    expect(extraProblem(strobel, { ...d, name: "2 Foxing" })).toBe("Group 1 has no processes yet.");
    expect(extraProblem(strobel, { ...d, name: "2 Foxing", groups: [] })).toBe("Add at least one group process.");
    expect(extraProblem(strobel, { ...d, name: "2 Foxing", groups: [{ ...d.groups[0]!, steps: [stepFrom(c("IN-04"), "s")] }] })).toBeNull();
  });

  it("saving adds a new extra at the end and replaces an edited one in place", () => {
    const d = { ...draftExtra(strobel, "inline", "n", "g"), name: "  2 Foxing " };
    expect(saveExtra(strobel, d).extras.map((x) => x.name)).toEqual(["Heel", "Toe", "Tissue wrap", "2 Foxing"]);
    const renamed = saveExtra(strobel, { ...strobel.extras[0]!, name: "Heel cap" });
    expect(renamed.extras.map((x) => x.name)).toEqual(["Heel cap", "Toe", "Tissue wrap"]);
  });
});

describe("in-app default standard processes", () => {
  const cat = builtInCatalog();

  it("Strobel starts with 24 In-Line and 8 Packing processes, Bonding with 25 and 7", () => {
    const [d] = starterDepartments();
    expect(d!.standards.strobel.inline.length).toBe(24);
    expect(d!.standards.strobel.packing.length).toBe(8);
    expect(d!.standards.bonding.inline.length).toBe(25);
    expect(d!.standards.bonding.packing.length).toBe(7);
    expect(d!.standards.strobel.inline[0]!.name).toBe("Pairing and Place the Shoe and Shoe Last");
    expect(d!.standards.bonding.inline.slice(2, 5).map((s) => s.name)).toEqual(["Toe Lasting", "Side Lasting", "Heel Lasting"]);
    expect(d!.standards.bonding.packing.map((s) => s.name)).not.toContain("Insert Midsole");
  });

  it("every default process exists in the built-in process list", () => {
    for (const k of ["strobel", "bonding"] as const) expect(defaultRoute(k, cat).missing).toEqual([]);
    expect(DEFAULT_ROUTES.strobel.inline.at(-1)).toBe("Hang the Shoe");
  });

  it("new Bonding starts with Texon and Midsole sole component processes", () => {
    const bonding = starterDepartments()[0]!.standards.bonding;
    expect(soleStep(bonding, "texon")?.name).toBe("Bonding Allowance Cementing and Texon Board Cementing");
    expect(soleStep(bonding, "midsole")?.name).toBe("Bonding Allowance Cementing and Midsole Cementing");
    expect(soleStep(bonding, "texon")?.machine).toBe("BONDING CEMENTING MACHINE AND ROLLER CEMENTING MACHINE");
    expect(starterDepartments()[0]!.standards.strobel.sole).toBeUndefined();
  });

  it("resetting Bonding keeps a chosen sole process and fills an empty one", () => {
    const start = defaultRoute("bonding", cat).route;
    const chosen = setSoleStep(setSoleStep(start, "midsole"), "texon", stepFrom(cat.find((x) => x.name === "Midsole Cementing")!, "t"));
    const reset = defaultRoute("bonding", cat, chosen).route;
    expect(soleStep(reset, "texon")?.name).toBe("Midsole Cementing");
    expect(soleStep(reset, "midsole")?.name).toBe("Bonding Allowance Cementing and Midsole Cementing");
  });

  it("an Assembly department saved before routes existed gets the defaults; saved routes are kept", () => {
    expect(readDepartments([{ id: "a", name: "Assembly", catalog: [] }])[0]!.standards.strobel.inline.length).toBe(24);
    expect(readDepartments([{ id: "a", name: "Assembly", catalog: [], standards: emptyStandards() }])[0]!.standards.strobel.inline).toEqual([]);
    expect(readDepartments([{ id: "b", name: "Cutting", catalog: [] }])[0]!.standards.strobel.inline).toEqual([]);
  });

  it("resetting to defaults keeps extras placed around processes that stay", () => {
    const start = defaultRoute("strobel", cat).route;
    const anchor = start.inline[3]!;
    const withExtra = { ...moveStepTo(start, "inline", start.inline[0]!.key, start.inline[5]!.key), extras: [X("e", "X", "inline", "after", anchor.key, [])] };
    const reset = defaultRoute("strobel", cat, withExtra).route;
    expect(reset.inline.map((s) => s.name)).toEqual(start.inline.map((s) => s.name));
    expect(reset.inline[3]!.key).toBe(anchor.key);
    expect(reset.extras.map((x) => x.key)).toEqual(["e"]);
  });
});

describe("style templates", () => {
  const tpl: StyleTemplate = { id: "t", name: "Runner Low", construction: "strobel", extraKeys: ["x1"] };

  it("a template fills the sheet with its construction plus the extras it switched on", () => {
    expect(names(rowEntries(templateRows(tpl, standards, catalog)).inline)).toEqual(["Lasting", "Strobel stitch", "Heel counter", "Sole attach"]);
  });

  it("a template follows later changes to the standard processes", () => {
    const changed = { ...standards, strobel: moveStep(strobel, "inline", "c", -1) };
    expect(names(rowEntries(templateRows(tpl, changed, catalog)).inline)).toEqual(["Lasting", "Sole attach", "Strobel stitch", "Heel counter"]);
  });

  it("routes and templates survive saving and loading with their department; old tag templates are ignored", () => {
    const raw = JSON.parse(JSON.stringify([{ id: "d", name: "Assembly", catalog, standards, templates: [tpl, { id: "old", name: "Old", inline: [], tags: [] }] }]));
    const [d] = readDepartments(raw);
    expect(d!.standards).toEqual(standards);
    expect(d!.templates).toEqual([tpl]);
    expect(sheetSetupForDepartment([d!], "assembly").templates).toEqual([tpl]);
    expect(readTemplates("nope")).toEqual([]);
    expect(readStandards(undefined)).toEqual(emptyStandards());
  });
});

describe("the sheet a chosen route or template produces", () => {
  it("fills the sheet with the picked processes, named after the template", () => {
    const s = styleFromRows({ inline: [c("IN-01"), c("IN-02")], packing: [c("PK-01")] }, "Runner Low", 1);
    expect(s.styleName).toBe("Runner Low");
    expect(s.inline.map((p) => p.name)).toEqual(["Lasting", "Strobel stitch"]);
    expect(s.packing.map((p) => p.name)).toEqual(["Box"]);
    expect(s.inline[0]!.pax).toBe(1);
  });

  it("a blank choice still gives a usable empty sheet", () => {
    const s = styleFromRows(null, "", 2);
    expect(s.inline).toEqual([]);
    expect(s.packing).toEqual([]);
    expect(s.styleName).toBe("New Style 2");
  });
});

describe("bonding sole component (Texon or Midsole)", () => {
  const toe = X("toe", "Toe", "inline", "after", "b", [stepFrom(c("IN-05"), "s2")]);
  const bonding: StandardRoute = setSoleStep(setSoleStep({ ...strobel, extras: [toe] }, "texon", stepFrom(c("IN-04"), "t1")), "midsole", stepFrom(c("IN-02"), "m1"));
  const std: Standards = { ...emptyStandards(), bonding };
  const rows = (sole: "texon" | "midsole" | undefined, keys: string[] = []) => rowEntries(sheetRows(std, "bonding", keys, sole, catalog));

  it("Texon and Midsole each hold their own single process at the same time", () => {
    expect(soleStep(bonding, "texon")?.name).toBe("Heel counter");
    expect(soleStep(bonding, "midsole")?.name).toBe("Strobel stitch");
    const changed = setSoleStep(bonding, "texon", stepFrom(c("IN-05"), "t2"));
    expect(soleStep(changed, "texon")?.name).toBe("Toe puff");
    expect(soleStep(changed, "midsole")?.name).toBe("Strobel stitch");
  });

  it("the chosen component's process becomes In-Line process #1", () => {
    expect(names(rows("texon").inline)).toEqual(["Heel counter", "Lasting", "Strobel stitch", "Sole attach"]);
    expect(names(rows("midsole").inline)).toEqual(["Strobel stitch", "Lasting", "Strobel stitch", "Sole attach"]);
    expect(names(rows("texon").packing)).toEqual(["Box"]);
  });

  it("a component with no process set adds nothing, and clearing removes it", () => {
    const cleared = setSoleStep(bonding, "texon");
    expect(soleStep(cleared, "texon")).toBeUndefined();
    expect(names(rowEntries(sheetRows({ ...std, bonding: cleared }, "bonding", [], "texon", catalog)).inline)).toEqual(["Lasting", "Strobel stitch", "Sole attach"]);
  });

  it("only In-Line processes can be a sole component", () => {
    expect(setSoleStep(bonding, "texon", stepFrom(c("PK-01"), "x"))).toBe(bonding);
  });

  it("Strobel sheets ignore any sole component", () => {
    const both: Standards = { strobel: bonding, bonding };
    expect(names(rowEntries(sheetRows(both, "strobel", [], "texon", catalog)).inline)).toEqual(["Lasting", "Strobel stitch", "Sole attach"]);
    expect(readStandards(JSON.parse(JSON.stringify(both))).strobel.sole).toBeUndefined();
  });

  it("sole processes and a template's sole component survive saving", () => {
    const read = readStandards(JSON.parse(JSON.stringify(std))).bonding;
    expect(soleStep(read, "texon")?.name).toBe("Heel counter");
    expect(soleStep(read, "midsole")?.name).toBe("Strobel stitch");
    const t = newTemplate("t", "Bonding Texon", "bonding", ["toe"], "texon");
    const [tpl] = readTemplates(JSON.parse(JSON.stringify([t])));
    expect(tpl?.sole).toBe("texon");
    expect(newTemplate("s", "Strobel", "strobel", [], "texon").sole).toBeUndefined();
    expect(names(rowEntries(templateRows(tpl!, std, catalog)).inline)).toEqual(["Heel counter", "Lasting", "Strobel stitch", "Toe puff", "Sole attach"]);
  });

  it("older sole groups load as each component's single starting process", () => {
    const legacy = { bonding: { ...strobel, extras: [
      { ...X("tx", "Texon board", "inline", "after", "a", [stepFrom(c("IN-04"), "t1"), stepFrom(c("IN-05"), "t2")]), sole: "texon" },
      { ...X("ms", "Midsole", "packing", "before", "f", [stepFrom(c("PK-02"), "m1")]), sole: "midsole" },
      toe,
    ] } };
    const read = readStandards(JSON.parse(JSON.stringify(legacy))).bonding;
    expect(soleStep(read, "texon")?.name).toBe("Heel counter");
    expect(soleStep(read, "midsole")).toBeUndefined();
    expect(read.extras.map((x) => x.key)).toEqual(["toe"]);
  });

  it("sole processes keep pointing at the same process after the list is rearranged", () => {
    const d = { id: "a", name: "Assembly", catalog, templates: [], standards: std };
    const moved = withCatalog(d, [c("IN-04"), ...catalog.filter((x) => x.id !== "IN-04")]);
    expect(moved.standards.bonding.sole?.texon?.id).toBe("IN-01");
    expect(names(rowEntries(sheetRows(moved.standards, "bonding", [], "texon", moved.catalog)).inline)[0]).toBe("Heel counter");
  });
});

describe("fastening component", () => {
  const first = (r: StandardRoute, f?: Parameters<typeof routeRows>[4], sole?: Parameters<typeof routeRows>[3]) => {
    const row = routeRows(r, [], catalog, sole, f).inline[0];
    return row && { ...row, tag: row.tags?.find((t) => t.kind === "fastening")?.label };
  };

  it("Lace Lock tags the first process Lace and appends \"with Insert Lace Lock\"", () => {
    expect(first(strobel, "lace")?.entry.name).toBe("Lasting with Insert Lace Lock");
    expect(first(strobel, "lace")?.tag).toBe("Lace");
  });

  it("Clamp Lock tags Clamp and appends \"with Insert Clamp Lock\"", () => {
    expect(first(strobel, "clamp")?.entry.name).toBe("Lasting with Insert Clamp Lock");
    expect(first(strobel, "clamp")?.tag).toBe("Clamp");
  });

  it("Collar Lock tags Collar and appends \"with Collar\"", () => {
    expect(first(strobel, "collar")?.entry.name).toBe("Lasting with Collar");
    expect(first(strobel, "collar")?.tag).toBe("Collar");
  });

  it("None leaves the first process as it is, with no tag", () => {
    expect(first(strobel, "none")?.entry.name).toBe("Lasting");
    expect(first(strobel, "none")?.tag).toBeUndefined();
    expect(first(strobel)?.tag).toBeUndefined();
  });

  it("only the first In-Line process changes", () => {
    const rows = routeRows(strobel, [], catalog, undefined, "lace");
    expect(names(rowEntries(rows).inline).slice(1)).toEqual(["Strobel stitch", "Sole attach"]);
    expect(names(rowEntries(rows).packing)).toEqual(["Box"]);
  });

  it("on Bonding the sole component's starting process is the one tagged", () => {
    const bonding = setSoleStep(strobel, "texon", stepFrom(c("IN-04"), "t"));
    expect(first(bonding, "clamp", "texon")?.entry.name).toBe("Heel counter with Insert Clamp Lock");
  });

  it("admin edits to an option change the tag and text; reset brings back the predefined ones", () => {
    const edited = setFastening(strobel, "lace", { tag: "Lace X", suffix: "with Lace Lock v2" });
    expect(first(edited, "lace")?.entry.name).toBe("Lasting with Lace Lock v2");
    expect(first(edited, "lace")?.tag).toBe("Lace X");
    expect(fasteningOptions(edited).clamp).toEqual(defaultFastening().clamp);
    expect(fasteningOptions(resetFastening(edited))).toEqual(defaultFastening());
  });

  it("a blank tag falls back to the predefined one; blank text adds nothing", () => {
    const edited = setFastening(strobel, "collar", { tag: "  ", suffix: "" });
    expect(first(edited, "collar")?.tag).toBe("Collar");
    expect(first(edited, "collar")?.entry.name).toBe("Lasting");
  });

  it("edited options and a template's fastening survive saving", () => {
    const edited = { ...emptyStandards(), bonding: setFastening(strobel, "clamp", { label: "Clamp Lock Pro" }) };
    expect(fasteningOptions(readStandards(JSON.parse(JSON.stringify(edited))).bonding).clamp.label).toBe("Clamp Lock Pro");
    expect(readStandards({}).strobel.fastening).toBeUndefined();
    const [tpl] = readTemplates(JSON.parse(JSON.stringify([newTemplate("t", "Lace runner", "strobel", [], undefined, "lace")])));
    expect(tpl?.fastening).toBe("lace");
    expect(rowEntries(templateRows(tpl!, standards, catalog)).inline[0]?.name).toBe("Lasting with Insert Lace Lock");
  });

  it("the new sheet's first process carries the tag as a badge only", () => {
    const s = styleFromRows(rowEntries(routeRows(strobel, [], catalog, undefined, "lace")), "Runner", 1);
    expect(s.inline[0]?.name).toBe("Lasting with Insert Lace Lock");
    expect(s.inline[0]?.tags).toEqual([{ label: "Lace", kind: "fastening", suffix: "with Insert Lace Lock" }]);
    expect(s.inline[1]?.tags).toBeUndefined();
  });

  it("resetting a construction to its default route keeps the fastening edits", () => {
    const edited = setFastening(strobel, "lace", { suffix: "with Lace" });
    expect(defaultRoute("strobel", builtInCatalog(), edited).route.fastening?.lace.suffix).toBe("with Lace");
  });
});
