import { describe, expect, it } from "vitest";
import { documentLines } from "@/lib/document-view";
import type { Style } from "@/lib/line";

const proc = (id: string, name: string, time: number, pax: number) => ({ id, name, time, pax, lastUpdate: "", machine: "", qty: "", remark: "" });

describe("document view", () => {
  it("lists the requested fields with section-tagged extremes", () => {
    const style = { id: "s", styleName: "", inline: [proc("a", "Lasting", 20, 1), proc("b", "Toe", 10, 1)], packing: [proc("c", "Box", 5, 1)] } as unknown as Style;
    const lines = documentLines(style);
    expect(lines.map((l) => l.label)[0]).toBe("Line balance %");
    expect(lines).toHaveLength(13);
    const v = (k: string) => lines.find((l) => l.label.startsWith(k))?.value;
    expect(v("Fastest")).toContain("[Packing] Box (1 Pax)");
    expect(v("Slowest")).toContain("[Inline] Lasting (1 Pax)");
    expect(v("Bottleneck Name")).toBe("Lasting");
  });
});
