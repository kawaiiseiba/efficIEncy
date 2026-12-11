import { describe, expect, it } from "vitest";
import { DEFAULT_FOOTER, newSheetFooter, sheetFooter } from "@/lib/footer-signoff";
import {
  createSpreadsheet, createWorkspace, loadLibrary, loadWorkspaceFooter, readSummaries, setSpreadsheetPreparedBy, setWorkspaceFooter, setWorkspacePreparedBy, writeEntries,
} from "@/lib/storage";

const chain = { preparedBy: "DEFAULT PREP", reviewedBy: "REV (IE STAFF)", checkedBy: "CHK (IE SPECIALIST)", approvedBy: "APP (IE MANAGER)" };

describe("footer sign-off lives on the workspace", () => {
  it("a spreadsheet shows the workspace's reviewed/checked/approved names with its own Prepared by", () => {
    expect(sheetFooter(chain, { preparedBy: "ANA", reviewedBy: "OLD REVIEWER" })).toEqual({ ...chain, preparedBy: "ANA" });
  });

  it("a spreadsheet without its own Prepared by uses the workspace default", () => {
    expect(sheetFooter(chain, null).preparedBy).toBe("DEFAULT PREP");
  });

  it("a new spreadsheet is saved with the Prepared by typed at creation", () => {
    expect(newSheetFooter(chain, "  ana   reyes ")).toEqual({ ...chain, preparedBy: "ana reyes" });
  });

  it("the workspace keeps the sign-off chain after saving", async () => {
    const ws = await createWorkspace("Footer A");
    await setWorkspaceFooter(ws.id, chain);
    expect(await loadWorkspaceFooter(ws.id)).toEqual(chain);
    expect((await loadLibrary()).workspaces.find((w) => w.id === ws.id)?.footer).toEqual(chain);
  });

  it("an older workspace takes the names of its most recently saved spreadsheet", async () => {
    const ws = await createWorkspace("Footer B");
    const one = await createSpreadsheet(ws.id);
    const two = await createSpreadsheet(ws.id);
    await writeEntries(one.id, { footer: { value: { ...DEFAULT_FOOTER, reviewedBy: "OLDER" }, savedAt: 1 } });
    await writeEntries(two.id, { footer: { value: { ...DEFAULT_FOOTER, reviewedBy: "NEWER" }, savedAt: 9 } });
    expect((await loadWorkspaceFooter(ws.id)).reviewedBy).toBe("NEWER");
  });

  it("a brand-new workspace starts with the app's default sign-off", async () => {
    const ws = await createWorkspace("Footer C");
    expect(await loadWorkspaceFooter(ws.id)).toEqual(DEFAULT_FOOTER);
  });

  it("changing a spreadsheet's Prepared by saves only that spreadsheet", async () => {
    const ws = await createWorkspace("Footer D");
    const a = await createSpreadsheet(ws.id, { data: { footer: newSheetFooter(chain, "ANA") } });
    const b = await createSpreadsheet(ws.id, { data: { footer: newSheetFooter(chain, "BEN") } });
    await setSpreadsheetPreparedBy(a.id, "CARLA");
    const sums = await readSummaries([a.id, b.id]);
    expect(sums[a.id]?.preparedBy).toBe("CARLA");
    expect(sums[b.id]?.preparedBy).toBe("BEN");
  });

  it("the default Prepared by is saved on the workspace and survives a reload", async () => {
    const ws = await createWorkspace("Footer E");
    await setWorkspaceFooter(ws.id, { ...chain, preparedBy: "" });
    await setWorkspacePreparedBy(ws.id, "  dan   ife ");
    const footer = await loadWorkspaceFooter(ws.id);
    expect(footer.preparedBy).toBe("dan ife");
    expect(footer.reviewedBy).toBe(chain.reviewedBy);
    expect((await loadLibrary()).workspaces.find((w) => w.id === ws.id)?.footer?.preparedBy).toBe("dan ife");
  });

  it("a workspace with a blank default adopts the Prepared by of its latest spreadsheet", async () => {
    const ws = await createWorkspace("Footer F");
    await setWorkspaceFooter(ws.id, { ...chain, preparedBy: "" });
    const sheet = await createSpreadsheet(ws.id);
    await writeEntries(sheet.id, { footer: { value: { ...DEFAULT_FOOTER, preparedBy: "DAN IFE" }, savedAt: 5 } });
    const footer = await loadWorkspaceFooter(ws.id);
    expect(footer.preparedBy).toBe("DAN IFE");
    expect(footer.reviewedBy).toBe(chain.reviewedBy);
  });
});
