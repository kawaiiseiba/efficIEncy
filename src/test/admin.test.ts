import { describe, expect, it } from "vitest";
import { ADMIN_KEY_GAP_MS, isAdminCode, KeySequence } from "@/lib/admin";
import { catalogForDepartment, readDepartments, withCatalog } from "@/lib/departments";
import { emptyStandards, routeRows, stepFrom } from "@/lib/style-templates";
import { processFromCatalog } from "@/lib/process-catalog";
import * as adminModule from "@/lib/admin";

const CODE = "attendreetesperer23";

describe("admin code", () => {
  it("accepts the admin code and rejects others", async () => {
    expect(await isAdminCode(CODE)).toBe(true);
    expect(await isAdminCode("attendreetesperer24")).toBe(false);
  });

  it("is not stored in plain text", () => {
    expect(JSON.stringify(Object.values(adminModule).map(String))).not.toContain(CODE);
  });

  it("unlocks when typed in sequence, but a long pause starts over", () => {
    const seq = new KeySequence();
    let t = 0, out = "";
    for (const k of CODE) out = seq.push(k, (t += 200));
    expect(out).toBe(CODE);
    const slow = new KeySequence();
    t = 0;
    for (const [i, k] of [...CODE].entries()) out = slow.push(k, (t += i === 10 ? ADMIN_KEY_GAP_MS + 1 : 200));
    expect(out).toBe(CODE.slice(10));
  });
});

describe("departments", () => {
  it("start with Assembly, which comes with the built-in process list", () => {
    const [d] = readDepartments(undefined);
    expect(d!.name).toBe("Assembly");
    expect(d!.catalog[0]?.id).toBe("IN-01");
    expect(readDepartments([{ id: "a", name: "Assembly", catalog: [] }])[0]!.catalog.length).toBe(d!.catalog.length);
  });

  it("standard processes keep the same process after the list is rearranged or a process is deleted", () => {
    const cat = [{ id: "IN-01", section: "inline" as const, name: "Lasting", machine: "" }, { id: "IN-02", section: "inline" as const, name: "Stitch", machine: "" }, { id: "IN-03", section: "inline" as const, name: "Press", machine: "" }];
    const d = { id: "a", name: "Assembly", catalog: cat, templates: [], standards: { ...emptyStandards(), strobel: { inline: [stepFrom(cat[1]!, "a"), stepFrom(cat[2]!, "b")], packing: [], extras: [] } } };
    // Drag Press to the top, then delete Stitch.
    const moved = withCatalog(d, [cat[2]!, cat[0]!, cat[1]!]);
    expect(moved.catalog.map((p) => `${p.id} ${p.name}`)).toEqual(["IN-01 Press", "IN-02 Lasting", "IN-03 Stitch"]);
    const deleted = withCatalog(moved, moved.catalog.filter((p) => p.name !== "Stitch"));
    const rows = routeRows(deleted.standards.strobel, [], deleted.catalog).inline.map((r) => r.entry.name);
    expect(rows).toEqual(["Stitch", "Press"]);
    expect(deleted.standards.strobel.inline[1]!.id).toBe("IN-01");
  });

  it("workspaces use their department's process list, defaulting to Assembly", () => {
    const deps = [
      { id: "a", name: "Assembly", catalog: [{ id: "IN-01", section: "inline" as const, name: "Lasting", machine: "M1", pax: 2, qty: "3" }], standards: emptyStandards(), templates: [] },
      { id: "b", name: "Cutting", catalog: [], standards: emptyStandards(), templates: [] },
    ];
    expect(catalogForDepartment(deps, undefined)[0]!.name).toBe("Lasting");
    expect(catalogForDepartment(deps, "cutting")).toEqual([]);
  });

  it("picking a process copies its default Pax and Quantity", () => {
    const row = processFromCatalog({ id: "IN-01", section: "inline", name: "Lasting", machine: "M1", pax: 2, qty: "3" }, "");
    expect(row.pax).toBe(2);
    expect(row.qty).toBe("3");
  });
});
