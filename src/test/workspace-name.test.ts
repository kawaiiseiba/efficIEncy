import { describe, expect, it } from "vitest";
import { isDuplicateWorkspaceName, uniqueWorkspaceName } from "@/lib/workspaces";

const list = [{ id: "a", name: "Line 1" }, { id: "b", name: "Packing" }];
describe("workspace names", () => {
  it("rejects an existing name regardless of case and spaces", () => expect(isDuplicateWorkspaceName(list, "  line 1 ")).toBe(true));
  it("allows a new name", () => expect(isDuplicateWorkspaceName(list, "Line 2")).toBe(false));
  it("allows keeping its own name when renaming", () => expect(isDuplicateWorkspaceName(list, "Line 1", "a")).toBe(false));
  it("a one-click workspace is named My Workspace when free", () => expect(uniqueWorkspaceName(list)).toBe("My Workspace"));
  it("a one-click workspace takes the next free number", () =>
    expect(uniqueWorkspaceName([{ id: "x", name: "My Workspace" }, { id: "y", name: "my workspace 2" }])).toBe("My Workspace 3"));
});
