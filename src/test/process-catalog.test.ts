import { expect, it } from "vitest";
import { defaultRoute } from "@/lib/default-routes";
import { addBuiltInProcesses, resetToBuiltIn, builtInCatalog, defaultQty, exportCatalogText, importCatalogText, matchingProcesses, moveCatalogEntry, nextCatalogId, orderedCatalogSelections, processFromCatalog, readCatalog, renumberCatalog, stepCatalogEntry, withDefaults, type CatalogProcess } from "@/lib/process-catalog";

const catalog: CatalogProcess[] = [
  { id: "IN-01", section: "inline", name: "Upper stitching", machine: "LOCKSTITCH" },
  { id: "IN-02", section: "inline", name: "Sole pressing", machine: "HEAT PRESS" },
  { id: "PK-01", section: "packing", name: "Box packing", machine: "MANUAL" },
];
it("assigns unique simple identifiers across both sections", () => {
  expect(nextCatalogId(catalog, "inline")).toBe("IN-03");
  expect(nextCatalogId(catalog, "packing")).toBe("PK-02");
});
it("matches process names only in the requested section", () => {
  expect(matchingProcesses(catalog, "inline", "STITCH").map((p) => p.id)).toEqual(["IN-01"]);
  expect(matchingProcesses(catalog, "packing", "stitch")).toEqual([]);
});
it("inserts the catalog name and machine with independent row identifiers", () => {
  const entry = catalog[0];
  if (!entry) throw new Error("Missing fixture");
  const row = processFromCatalog(entry, "2026-11-13");
  expect(row.name).toBe("Upper stitching");
  expect(row.machine).toBe("LOCKSTITCH");
  expect(row.lastUpdate).toBe("2026-11-13");
  expect(row.id).not.toBe(entry.id);
  expect(row.pax).toBe(1);
  expect(row.qty).toBe("1");
});
it("keeps hand work at one Pax with no machine quantity", () => {
  const manual = catalog[2];
  if (!manual) throw new Error("Missing fixture");
  const row = processFromCatalog(manual, "2026-11-13");
  expect(row.pax).toBe(1);
  expect(row.qty).toBe("");
});
it("adds selected catalog processes in click order, not id order", () => {
  expect(orderedCatalogSelections(catalog, ["IN-02", "PK-01", "IN-01"], "inline").map((p) => p.id)).toEqual(["IN-02", "IN-01"]);
  expect(orderedCatalogSelections(catalog, ["IN-02", "missing", "IN-01"], "inline").map((p) => p.id)).toEqual(["IN-02", "IN-01"]);
});
it("restores saved entries and rejects duplicate or malformed entries", () => {
  expect(readCatalog(JSON.stringify([...catalog, catalog[0], { id: "bad" }]))).toEqual(catalog.map(withDefaults));
  expect(readCatalog("broken")).toEqual([]);
});

it("imports the supplied spaced-hyphen format and uppercases machine names", () => {
  const result = importCatalogText("Bonding Allowance Cementing and Midsole Cementing - bonding cementing machine and roller cementing machine", [], "inline");
  expect(result.catalog).toEqual([{ id: "IN-01", section: "inline", name: "Bonding Allowance Cementing and Midsole Cementing", machine: "BONDING CEMENTING MACHINE AND ROLLER CEMENTING MACHINE", pax: 1, qty: "1" }]);
});
it("imports names without a machine or table as MANUAL", () => {
  expect(importCatalogText("Heel Counter Forming\nSole buffing -\nUpper prep - ", [], "packing").catalog).toEqual([
    { id: "PK-01", section: "packing", name: "Heel Counter Forming", machine: "MANUAL", pax: 1 },
    { id: "PK-02", section: "packing", name: "Sole buffing", machine: "MANUAL", pax: 1 },
    { id: "PK-03", section: "packing", name: "Upper prep", machine: "MANUAL", pax: 1 },
  ]);
});
it("uses the last spaced hyphen so process-name hyphens remain intact", () => {
  expect(importCatalogText("Pre-bond - upper prep - PRESS", [], "inline").catalog[0]?.name).toBe("Pre-bond - upper prep");
});
it("skips blank lines and case-insensitive duplicate names in the active section", () => {
  const result = importCatalogText("\uFEFFUpper stitching - NEW\r\n\r\nBox packing\r\nbox packing - MANUAL", catalog, "inline");
  expect(result.added).toBe(1);
  expect(result.skipped).toBe(2);
  expect(result.catalog.at(-1)).toEqual({ id: "IN-03", section: "inline", name: "Box packing", machine: "MANUAL", pax: 1 });
  expect(catalog).toHaveLength(3);
});
it("exports Name - MACHINE - Pax - Qty for the selected section and round-trips", () => {
  const entries: CatalogProcess[] = [...catalog, { id: "PK-02", section: "packing", name: "Heel Counter Forming", machine: "", pax: 2 }, { id: "PK-03", section: "packing", name: "Strapping", machine: "STRAPPER", pax: 1, qty: "2" }];
  const text = exportCatalogText(entries, "packing");
  expect(text).toBe("Box packing - MANUAL - 1 -\nHeel Counter Forming - MANUAL - 2 -\nStrapping - STRAPPER - 1 - 2");
  expect(importCatalogText(text, [], "packing").catalog).toEqual([
    { id: "PK-01", section: "packing", name: "Box packing", machine: "MANUAL", pax: 1 },
    { id: "PK-02", section: "packing", name: "Heel Counter Forming", machine: "MANUAL", pax: 2 },
    { id: "PK-03", section: "packing", name: "Strapping", machine: "STRAPPER", pax: 1, qty: "2" },
  ]);
});
it("exports a machine or table with Qty 1", () => {
  expect(exportCatalogText(catalog, "inline")).toBe("Upper stitching - LOCKSTITCH - 1 - 1\nSole pressing - HEAT PRESS - 1 - 1");
});
it("defaults every process to 1 Pax; MANUAL gets no Qty, any machine gets Qty 1", () => {
  expect(withDefaults({ id: "IN-01", section: "inline", name: "Outsole Cementing", machine: "MANUAL" })).toEqual({ id: "IN-01", section: "inline", name: "Outsole Cementing", machine: "MANUAL", pax: 1 });
  expect(withDefaults({ id: "IN-02", section: "inline", name: "Toe Lasting", machine: "TOE LASTING MACHINE" })).toMatchObject({ pax: 1, qty: "1" });
  expect(defaultQty("manual")).toBe("");
  expect(defaultQty("")).toBe("");
  expect(defaultQty("HEEL LASTING MACHINE")).toBe("1");
  expect(withDefaults({ id: "IN-03", section: "inline", name: "X", machine: "PRESS", pax: 3 })).toEqual({ id: "IN-03", section: "inline", name: "X", machine: "PRESS", pax: 3 });
});
it("comes with the updated In-Line (93) and Packing (30) lists, numbered in file order", () => {
  const list = builtInCatalog();
  const inline = list.filter((p) => p.section === "inline");
  const packing = list.filter((p) => p.section === "packing");
  expect(inline).toHaveLength(93);
  expect(packing).toHaveLength(30);
  expect(inline[0]).toEqual({ id: "IN-01", section: "inline", name: "Bonding Allowance Cementing", machine: "BONDING CEMENTING MACHINE", pax: 1, qty: "1" });
  expect(packing[0]).toEqual({ id: "PK-01", section: "packing", name: "Delasting", machine: "DELASTING MACHINE", pax: 1, qty: "1" });
  expect(addBuiltInProcesses(list).added).toBe(0);
});
it("every built-in process has 1 Pax; machines and tables get Qty 1, everything else is MANUAL with no Qty", () => {
  for (const p of builtInCatalog()) {
    expect(p.pax).toBe(1);
    expect(p.machine).not.toBe("");
    expect(p.qty).toBe(p.machine === "MANUAL" ? undefined : "1");
  }
  expect(builtInCatalog().find((p) => p.name === "Heel Logo Attaching")).toMatchObject({ machine: "MANUAL", pax: 1 });
  expect(builtInCatalog().find((p) => p.name === "Grease Waxing")).toMatchObject({ section: "packing", machine: "BUFFING MACHINE", qty: "1" });
});
it("the default Strobel and Bonding routes find every process in the updated list", () => {
  expect(defaultRoute("strobel", builtInCatalog()).missing).toEqual([]);
  expect(defaultRoute("bonding", builtInCatalog()).missing).toEqual([]);
});
it("resetting to the default list keeps ids of matching processes and drops the rest", () => {
  const old: CatalogProcess[] = [
    { id: "IN-01", section: "inline", name: "toe lasting", machine: "OLD", pax: 3 },
    { id: "IN-02", section: "inline", name: "Custom step", machine: "", pax: 1 },
  ];
  const result = resetToBuiltIn(old);
  expect(result.catalog).toHaveLength(123);
  expect(result.removed).toBe(1);
  expect(result.catalog.find((p) => p.id === "IN-01")).toMatchObject({ name: "Toe Lasting", machine: "TOE LASTING MACHINE", pax: 1, qty: "1" });
  expect(result.catalog.some((p) => p.name === "Custom step")).toBe(false);
});
it("dragging a process renumbers ids to follow the new order", () => {
  const moved = moveCatalogEntry(catalog, "IN-02", "IN-01");
  const { catalog: next, idMap } = renumberCatalog(moved);
  expect(next.filter((p) => p.section === "inline").map((p) => `${p.id} ${p.name}`)).toEqual(["IN-01 Sole pressing", "IN-02 Upper stitching"]);
  expect(idMap.get("IN-01")).toBe("IN-02");
  expect(moveCatalogEntry(catalog, "IN-01", "PK-01")).toBe(catalog);
  expect(stepCatalogEntry(catalog, "IN-01", 1).map((p) => p.id)).toEqual(["IN-02", "IN-01", "PK-01"]);
});
