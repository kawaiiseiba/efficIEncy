import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NewSheetPanel } from "@/components/StyleTemplates";
import type { CatalogProcess } from "@/lib/process-catalog";
import { emptyStandards, setSoleStep, stepFrom, type Standards } from "@/lib/style-templates";

afterEach(cleanup);

const p = (id: string, name: string, section: CatalogProcess["section"] = "inline"): CatalogProcess => ({ id, section, name, machine: "" });
const catalog = [p("IN-01", "Lasting"), p("IN-02", "Sole attach"), p("IN-03", "Texon board"), p("PK-01", "Box", "packing")];
const route = { inline: [stepFrom(catalog[0]!, "a"), stepFrom(catalog[1]!, "b")], packing: [stepFrom(catalog[3]!, "f")], extras: [] };
const standards: Standards = { ...emptyStandards(), strobel: route, bonding: setSoleStep(route, "texon", stepFrom(catalog[2]!, "t")) };
const panel = (onCreate = vi.fn()) => { render(<NewSheetPanel first templates={[]} standards={standards} catalog={catalog} onCreate={onCreate} onImport={vi.fn()} />); return onCreate; };
const click = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const current = () => screen.getByRole("button", { current: "step" }).textContent;

describe("new sheet steps", () => {
  it("each pick moves to the next step, with no Next or Back buttons", () => {
    panel();
    expect(screen.queryByRole("button", { name: /^Next/ })).toBeNull();
    click(/^Create new/);
    expect(current()).toMatch(/Construction/);
    click(/^Strobel/);
    expect(current()).toMatch(/Fastening component/);
    fireEvent.click(screen.getByRole("radio", { name: /Lace Lock/ }));
    expect(current()).toMatch(/Extra processes/);
    expect(screen.queryByRole("button", { name: /^Back$/ })).toBeNull();
  });

  it("Strobel + Lace Lock: the first process is tagged Lace and renamed", () => {
    const onCreate = panel();
    click(/^Create new/); click(/^Strobel/);
    fireEvent.click(screen.getByRole("radio", { name: /Lace Lock/ }));
    click(/Skip extras/);
    click(/^Create sheet/);
    const [rows] = onCreate.mock.calls[0]!;
    expect(rows.inline[0]).toMatchObject({ name: "Lasting with Insert Lace Lock", tags: [{ label: "Lace", kind: "fastening" }] });
    expect(rows.inline[1].tags).toBeUndefined();
    expect(onCreate.mock.calls[0]![2]).toEqual({ construction: "strobel", fastening: "lace" });
  });

  it("Bonding goes through the sole component, then fastening", () => {
    const onCreate = panel();
    click(/^Create new/); click(/^Bonding/);
    expect(current()).toMatch(/Sole component/);
    fireEvent.click(screen.getByRole("radio", { name: /Texon/ }));
    expect(current()).toMatch(/Fastening component/);
    fireEvent.click(screen.getByRole("radio", { name: /Collar Lock/ }));
    click(/Skip extras/); click(/^Create sheet/);
    expect(onCreate.mock.calls[0]![0].inline[0]).toMatchObject({ name: "Texon board with Collar", tags: [{ label: "Texon", kind: "sole" }, { label: "Collar", kind: "fastening" }] });
  });

  it("None keeps the first process unchanged", () => {
    const onCreate = panel();
    click(/^Create new/); click(/^Strobel/);
    fireEvent.click(screen.getByRole("radio", { name: /^None/ }));
    click(/Skip extras/); click(/^Create sheet/);
    expect(onCreate.mock.calls[0]![0].inline[0].name).toBe("Lasting");
    expect(onCreate.mock.calls[0]![0].inline[0].tags).toBeUndefined();
  });

  it("Blank sheet jumps to review", () => {
    const onCreate = panel();
    click(/^Create new/); click(/^Blank sheet/);
    expect(current()).toMatch(/Review/);
    click(/Create blank sheet/);
    expect(onCreate).toHaveBeenCalledWith(null, "");
  });
});
