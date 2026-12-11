import { describe, expect, it, vi } from "vitest";
import { DEFAULT_LINE_CONFIG, addBuildingLines, emptyRow, linesOf, processHistory, summaryLines, type DowntimeRecord } from "@/lib/downtime";
import { DOWNTIME_KEY, DOWNTIME_RECOVERY_KEY, DowntimeAutosaver, downtimeDraftKey, loadDowntime, writeDowntime, type DowntimeData } from "@/lib/storage";

const record: DowntimeRecord = { ...emptyRow("audit-1"), date: "2026-12-02", category: "INPUT", from: "0800", to: "0820", process: "Stitching", issue: "Missing thread", week: "WEEK 1", building: "A", line: "A01", minutes: 20 };
const data = (): DowntimeData => ({ records: [], drafts: {}, lines: { ...DEFAULT_LINE_CONFIG }, processes: [] });

describe("downtime building lines", () => {
  it.each([["A", 22], ["B", 22], ["D", 18], ["E", 13], ["F", 5]] as const)("uses %s's reference count of %i", (building, count) => {
    expect(linesOf(building)).toHaveLength(count);
    expect(linesOf(building).at(-1)).toBe(`${building}${String(count).padStart(2, "0")}`);
  });
  it("adds only to the chosen building and includes additions in summaries", () => {
    const next = addBuildingLines(DEFAULT_LINE_CONFIG, "F", 2);
    expect(next).toEqual({ A: 22, B: 22, D: 18, E: 13, F: 7 });
    expect(summaryLines("F", "", next)).toEqual(["F01", "F02", "F03", "F04", "F05", "F06", "F07"]);
    for (const count of [0, -1, 1.5, NaN]) expect(() => addBuildingLines(next, "F", count)).toThrow();
  });
});

describe("process history", () => {
  it("keeps distinct entered processes without blanks or case duplicates", () => {
    expect(processHistory([" Stitching ", "stitching", "", "Die   cutting"])).toEqual(["Die cutting", "stitching"]);
  });
  it("retains history after audits and drafts are cleared", async () => {
    const saver = new DowntimeAutosaver(() => {});
    saver.queue({ ...data(), processes: ["Stitching"] });
    await saver.flush();
    expect((await loadDowntime()).value.processes).toEqual(["Stitching"]);
  });
});

describe("downtime IndexedDB persistence", () => {
  it("automatically writes after typing pauses without a Save click", async () => {
    vi.useFakeTimers();
    try {
      const write = vi.fn().mockResolvedValue(undefined);
      const saver = new DowntimeAutosaver(() => {}, write);
      saver.queue({ ...data(), processes: ["Stitch"] });
      await vi.advanceTimersByTimeAsync(300);
      saver.queue({ ...data(), processes: ["Stitching"] });
      await vi.advanceTimersByTimeAsync(499);
      expect(write).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(write).toHaveBeenCalledTimes(1);
      expect(write.mock.calls[0]?.[0]?.value.processes).toEqual(["Stitching"]);
    } finally { vi.useRealTimers(); }
  });
  it("migrates existing records and per-line drafts without losing audits", async () => {
    const key = downtimeDraftKey("WEEK 1", "A", "A01");
    localStorage.setItem("downtime:records", JSON.stringify([record]));
    localStorage.setItem(key, JSON.stringify([{ ...emptyRow("draft-1"), process: "Cutting" }]));
    const loaded = await loadDowntime();
    expect(loaded.value.records).toEqual([record]);
    expect(loaded.value.drafts[key]?.[0]?.id).toBe("draft-1");
    expect(loaded.value.processes).toEqual(["Cutting", "Stitching"]);
    expect(localStorage.getItem("downtime:records")).toBeNull();
    expect(localStorage.getItem(key)).toBeNull();
    expect((await loadDowntime()).value.records).toEqual([record]);
  });
  it("autosaves records, unfinished drafts, settings and history in IndexedDB", async () => {
    const saver = new DowntimeAutosaver(() => {});
    const value = { ...data(), records: [record], drafts: { [downtimeDraftKey("WEEK 2", "D", "D01")]: [{ ...emptyRow("unfinished"), issue: "Unfinished audit" }] }, lines: addBuildingLines(DEFAULT_LINE_CONFIG, "E", 1), processes: ["Stitching"] };
    saver.queue(value); await saver.flush();
    const db = await new Promise<IDBDatabase>((resolve, reject) => { const req = indexedDB.open("line-balancer", 1); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    const entry = await new Promise<{ value: DowntimeData }>((resolve, reject) => { const req = db.transaction("workspace").objectStore("workspace").get(DOWNTIME_KEY); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
    db.close();
    expect(entry.value).toEqual(value);
    expect(localStorage.getItem(DOWNTIME_RECOVERY_KEY)).toBeNull();
    expect((await loadDowntime()).value).toEqual(value);
  });
  it("recovers a newer synchronous journal when a page closes before writing", async () => {
    await writeDowntime({ value: data(), savedAt: 1 });
    const saver = new DowntimeAutosaver(() => {});
    saver.queue({ ...data(), records: [record] });
    expect(localStorage.getItem(DOWNTIME_RECOVERY_KEY)).toContain("audit-1");
    expect((await loadDowntime()).value.records).toEqual([record]);
    await saver.flush();
  });
  it("keeps a failed save recoverable and allows retry", async () => {
    let fail = true;
    const states: string[] = [];
    const saver = new DowntimeAutosaver((state) => states.push(state), async (entry) => { if (fail) throw new Error("quota"); await writeDowntime(entry); });
    saver.queue({ ...data(), records: [record] });
    await expect(saver.flush()).rejects.toThrow("quota");
    expect(states.at(-1)).toBe("error");
    expect(localStorage.getItem(DOWNTIME_RECOVERY_KEY)).toContain("audit-1");
    fail = false; await saver.flush();
    expect(states.at(-1)).toBe("saved");
    expect((await loadDowntime()).value.records).toEqual([record]);
  });
  it("commits saved rows and clearing their draft together without duplication", async () => {
    const key = downtimeDraftKey("WEEK 1", "A", "A01");
    const saver = new DowntimeAutosaver(() => {});
    saver.queue({ ...data(), drafts: { [key]: [record] } }); await saver.flush();
    saver.queue({ ...data(), records: [record], drafts: { [key]: [] } }); await saver.flush();
    const loaded = await loadDowntime();
    expect(loaded.value.records).toHaveLength(1);
    expect(loaded.value.drafts[key]).toEqual([]);
  });
  it("preserves previously used lines beyond the corrected default counts", async () => {
    localStorage.setItem("downtime:records", JSON.stringify([{ ...record, building: "F", line: "F22" }]));
    expect((await loadDowntime()).value.lines.F).toBe(22);
  });
});