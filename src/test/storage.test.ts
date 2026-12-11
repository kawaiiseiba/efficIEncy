import { afterEach, describe, expect, it, vi } from "vitest";
import { Autosaver, loadLibrary, loadSpreadsheet, readEntries, recoveryKey, RECOVERY_KEY, SAVE_DELAY_MS, writeEntries, type DataEntries } from "@/lib/storage";
import { newStyle } from "@/lib/line";

afterEach(() => vi.useRealTimers());
const doc = (name: string) => { const s = { ...newStyle(), styleName: name }; return { styles: [s], activeId: s.id }; };

describe("autosave", () => {
  it("saves once, with the latest value, after the user stops typing", async () => {
    vi.useFakeTimers();
    const write = vi.fn<(e: DataEntries) => Promise<void>>().mockResolvedValue(undefined);
    const saver = new Autosaver("s1", { write });
    saver.queue("document", doc("A"));
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS - 100);
    saver.queue("document", doc("AB"));
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS - 100);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]![0].document?.value.styles[0]?.styleName).toBe("AB");
  });

  it("uses a pause between 300 and 1000 ms", () => {
    expect(SAVE_DELAY_MS).toBeGreaterThanOrEqual(300);
    expect(SAVE_DELAY_MS).toBeLessThanOrEqual(1000);
  });

  it("flush writes immediately and clears the dirty flag once committed", async () => {
    const write = vi.fn<(e: DataEntries) => Promise<void>>().mockResolvedValue(undefined);
    const saver = new Autosaver("s1", { write });
    saver.queue("logo", "data:image/png;base64,AA");
    expect(saver.dirty).toBe(true);
    await saver.flush();
    expect(write).toHaveBeenCalledTimes(1);
    expect(saver.dirty).toBe(false);
  });

  it("retries a failed write on the next flush", async () => {
    const write = vi.fn<(e: DataEntries) => Promise<void>>().mockRejectedValueOnce(new Error("quota")).mockResolvedValue(undefined);
    const states: string[] = [];
    const saver = new Autosaver("s1", { write, onState: (s) => states.push(s) });
    await expect(saver.saveNow("logo", "x")).rejects.toThrow("quota");
    expect(states).toContain("error");
    await saver.flush();
    expect(write.mock.calls[1]![0].logo?.value).toBe("x");
    expect(states.at(-1)).toBe("saved");
  });
});

describe("recovery", () => {
  it("journals unsaved changes synchronously and restores them on the next load", async () => {
    await writeEntries("s1", { document: { value: doc("Old"), savedAt: 1 } });
    const saver = new Autosaver("s1", { write: () => new Promise(() => { /* page closed mid-write */ }) });
    saver.queue("document", doc("New"));
    saver.queue("footer", { preparedBy: "ANA", reviewedBy: "", checkedBy: "", approvedBy: "" });
    saver.journal();
    expect(localStorage.getItem(recoveryKey("s1"))).toContain("New");
    const loaded = await loadSpreadsheet("s1");
    expect(loaded.recovered).toBe(true);
    expect(loaded.data.document?.styles[0]?.styleName).toBe("New");
    expect(loaded.data.footer?.preparedBy).toBe("ANA");
    expect((await readEntries("s1")).document?.value.styles[0]?.styleName).toBe("New");
    expect(localStorage.getItem(recoveryKey("s1"))).toBeNull();
  });

  it("ignores a journal older than what is already saved", async () => {
    localStorage.setItem(recoveryKey("s1"), JSON.stringify({ document: { value: doc("Stale"), savedAt: 5 } }));
    await writeEntries("s1", { document: { value: doc("Fresh"), savedAt: 10 } });
    const loaded = await loadSpreadsheet("s1");
    expect(loaded.recovered).toBe(false);
    expect(loaded.data.document?.styles[0]?.styleName).toBe("Fresh");
  });

  it("moves old browser data (sheets, logo, footer, catalog) into a default workspace once", async () => {
    const d = doc("Legacy");
    localStorage.setItem("line-balancer:v1", JSON.stringify(d));
    localStorage.setItem("line-balancer:logo", "data:image/png;base64,LOGO");
    localStorage.setItem("line-balancer:footer-signoff", JSON.stringify({ preparedBy: "BEN", reviewedBy: "R", checkedBy: "C", approvedBy: "A" }));
    localStorage.setItem("line-balancer:process-catalog", JSON.stringify([{ id: "IN-01", section: "inline", name: "Cut", machine: "M" }]));
    const lib = await loadLibrary();
    expect(lib.workspaces).toHaveLength(1);
    expect(lib.workspaces[0]?.name).toBe("My Workspace");
    expect(lib.spreadsheets).toHaveLength(1);
    const id = lib.spreadsheets[0]!.id;
    const loaded = await loadSpreadsheet(id);
    expect(loaded.data.document?.styles[0]?.styleName).toBe("Legacy");
    expect(loaded.data.logo).toBe("data:image/png;base64,LOGO");
    expect(loaded.data.footer?.preparedBy).toBe("BEN");
    expect(loaded.data.catalog).toHaveLength(1);
    expect(localStorage.getItem("line-balancer:v1")).toBeNull();
    // Running again does not create a second default workspace.
    expect((await loadLibrary()).workspaces).toHaveLength(1);
  });

  it("moves the single-spreadsheet IndexedDB data and its newer journal into the default workspace", async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("line-balancer", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("workspace");
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    await new Promise<void>((res) => {
      const tx = db.transaction("workspace", "readwrite");
      tx.objectStore("workspace").put({ value: doc("Stored"), savedAt: 1 }, "document");
      tx.oncomplete = () => res();
    });
    db.close();
    localStorage.setItem(RECOVERY_KEY, JSON.stringify({ document: { value: doc("Unsaved"), savedAt: 2 } }));
    const lib = await loadLibrary();
    const loaded = await loadSpreadsheet(lib.spreadsheets[0]!.id);
    expect(loaded.data.document?.styles[0]?.styleName).toBe("Unsaved");
    expect(localStorage.getItem(RECOVERY_KEY)).toBeNull();
  });

  it("an empty browser starts with no workspaces", async () => {
    expect(await loadLibrary()).toEqual({ workspaces: [], spreadsheets: [] });
  });
});
