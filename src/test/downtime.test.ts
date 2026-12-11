import { describe, expect, it } from "vitest";
import { CATEGORIES, ISSUE_CATEGORIES, buildSummaryRows, categoryForShortcut, categoryNeedsDetails, downtimeMinutes, issueRecords, normalizeDowntimeDateInput, normalizeMilitaryTimeInput, rowProblem, emptyRow, nextInputCell, summaryLines, topIssues, type DowntimeRecord } from "@/lib/downtime";
import { buildDowntimeInputWorkbook, buildDowntimeIssuesWorkbook, buildDowntimeSummaryWorkbook } from "@/lib/downtime-excel";

describe("downtime minutes", () => {
  it("counts elapsed minutes", () => expect(downtimeMinutes("0815", "0850")).toBe(35));
  it("deducts the 12:00-13:00 lunch break", () => {
    expect(downtimeMinutes("1130", "1330")).toBe(60);
    expect(downtimeMinutes("1215", "1245")).toBe(0);
    expect(downtimeMinutes("1150", "1210")).toBe(10);
  });
  it("rejects bad or reversed times", () => {
    expect(downtimeMinutes("2460", "0100")).toBeNull();
    expect(downtimeMinutes("0900", "0800")).toBeNull();
  });
});

describe("smart downtime date and time input", () => {
  it("normalizes compact dates on blur and rejects zero-month forms", () => {
    expect(normalizeDowntimeDateInput("76", 2026)).toEqual({ iso: "2026-07-06", display: "07/06" });
    expect(normalizeDowntimeDateInput("13", 2026)).toEqual({ iso: "2026-01-03", display: "01/03" });
    expect(normalizeDowntimeDateInput("01", 2026)).toBeNull();
    expect(normalizeDowntimeDateInput("09", 2026)).toBeNull();
    expect(normalizeDowntimeDateInput("011", 2026)).toEqual({ iso: "2026-01-01", display: "01/01" });
    expect(normalizeDowntimeDateInput("019", 2026)).toEqual({ iso: "2026-01-09", display: "01/09" });
    expect(normalizeDowntimeDateInput("731", 2026)).toEqual({ iso: "2026-07-31", display: "07/31" });
    expect(normalizeDowntimeDateInput("0230", 2026)).toBeNull();
    expect(normalizeDowntimeDateInput("0229", 2024)?.display).toBe("02/29");
    expect(normalizeDowntimeDateInput("0229", 2026)).toBeNull();
  });
  it("normalizes compact 24-hour values without treating afternoon hours as minutes", () => {
    expect(normalizeMilitaryTimeInput("7")).toBe("0700");
    expect(normalizeMilitaryTimeInput("98")).toBe("0908");
    expect(normalizeMilitaryTimeInput("13")).toBe("1300");
    expect(normalizeMilitaryTimeInput("23")).toBe("2300");
    expect(normalizeMilitaryTimeInput("908")).toBe("0908");
    expect(normalizeMilitaryTimeInput("2360")).toBeNull();
  });
});

describe("rows", () => {
  it("needs date, category and valid times", () => {
    expect(rowProblem(emptyRow("x"))).not.toBeNull();
    expect(rowProblem({ ...emptyRow("x"), date: "2026-12-01", category: "MACHINE", from: "0800", to: "0810" })).toBeNull();
  });
  it("requires issue details for INPUT, QUALITY and OTHERS only", () => {
    const row = { ...emptyRow("x"), date: "2026-12-01", from: "0800", to: "0810" };
    expect(categoryNeedsDetails("MACHINE")).toBe(false);
    expect(rowProblem({ ...row, category: "MACHINE" as const })).toBeNull();
    for (const category of ["INPUT", "QUALITY", "OTHERS"] as const) {
      expect(categoryNeedsDetails(category)).toBe(true);
      expect(rowProblem({ ...row, category })).toBe(`Issue encountered is required for ${category}`);
      expect(rowProblem({ ...row, category, issue: "Audit issue" })).toBeNull();
    }
  });
  it("ranks issues by total minutes", () => {
    const r = (issue: string, minutes: number) => ({ ...emptyRow(issue), issue, minutes }) as unknown as DowntimeRecord;
    expect(topIssues([r("a", 5), r("b", 20), r("A", 30)])[0]).toEqual({ issue: "a", minutes: 35 });
    expect(topIssues([r("", 60), r("a", 5)])).toEqual([{ issue: "a", minutes: 5 }]);
  });
});

describe("keyboard encoding navigation", () => {
  it("moves Tab from date through QC and then to the next row date", () => {
    expect(nextInputCell({ row: 0, col: "date" }, 2)).toEqual({ row: 0, col: "from" });
    expect(nextInputCell({ row: 0, col: "from" }, 2)).toEqual({ row: 0, col: "to" });
    expect(nextInputCell({ row: 0, col: "to" }, 2)).toEqual({ row: 0, col: "signed" });
    expect(nextInputCell({ row: 0, col: "signed" }, 2)).toEqual({ row: 1, col: "date" });
  });
  it("stops Tab on the last QC and Shift+Tab on the first date", () => {
    expect(nextInputCell({ row: 1, col: "signed" }, 2)).toBeNull();
    expect(nextInputCell({ row: 0, col: "date" }, 2, -1)).toBeNull();
  });
  it("moves Shift+Tab backwards and from a date to the previous row QC", () => {
    expect(nextInputCell({ row: 1, col: "signed" }, 2, -1)).toEqual({ row: 1, col: "to" });
    expect(nextInputCell({ row: 1, col: "to" }, 2, -1)).toEqual({ row: 1, col: "from" });
    expect(nextInputCell({ row: 1, col: "from" }, 2, -1)).toEqual({ row: 1, col: "date" });
    expect(nextInputCell({ row: 1, col: "date" }, 2, -1)).toEqual({ row: 0, col: "signed" });
  });
});

describe("category number shortcuts", () => {
  it("maps number keys 1-8 to the ordered categories only", () => {
    expect(categoryForShortcut("1")).toBe("INPUT");
    expect(categoryForShortcut("8")).toBe("OTHERS");
    expect(categoryForShortcut("0")).toBeNull();
    expect(categoryForShortcut("9")).toBeNull();
    expect(categoryForShortcut("a")).toBeNull();
  });
});

describe("downtime summary and excel exports", () => {
  it("builds input excel with DATE, TYPE, TIME DETECTED, TIME RESOLVED, TOTAL MINS, QC SIGNATORY", () => {
    const wb = buildDowntimeInputWorkbook([
      { ...emptyRow("1"), date: "2026-12-02", category: "MACHINE", from: "0800", to: "0830", signed: true },
      emptyRow("2"),
    ]);
    const ws = wb.getWorksheet("Downtime Input")!;
    expect(ws.getRow(1).values).toEqual([undefined, "DATE", "TYPE", "TIME DETECTED", "TIME RESOLVED", "TOTAL MINS", "QC SIGNATORY"]);
    expect(ws.getRow(2).values).toEqual([undefined, "2026-12-02", "MACHINE", "0800", "0830", 30, "SIGNED"]);
    expect(ws.rowCount).toBe(2);
  });

  it("builds summary rows and excel with all 8 categories per line and YYYY-MM-DD columns", () => {
    const lines = summaryLines("A", "A01");
    const days = ["2026-12-01", "2026-12-02"];
    const recs: DowntimeRecord[] = [
      { ...emptyRow("r1"), date: "2026-12-02", category: "MACHINE", from: "0800", to: "0825", week: "WEEK 1", building: "A", line: "A01", minutes: 25 },
    ];
    const rows = buildSummaryRows(lines, recs);
    expect(rows).toHaveLength(CATEGORIES.length);
    expect(rows[0]?.showLine).toBe(true);
    expect(rows[1]?.showLine).toBe(false);

    const wb = buildDowntimeSummaryWorkbook(lines, days, recs);
    const ws = wb.getWorksheet("Daily Downtime Summary")!;
    expect(ws.getRow(1).values).toEqual([undefined, "LINE", "TYPE", "2026-12-01", "2026-12-02"]);
    expect(ws.getRow(2).values).toEqual([undefined, "A01", "INPUT", "", ""]);
    expect(ws.getRow(4).values).toEqual([undefined, "", "MACHINE", "", 25]);
  });

  it("builds detailed issue summary excel with matching columns", () => {
    const wb = buildDowntimeIssuesWorkbook([
      { ...emptyRow("r1"), date: "2026-12-02", category: "QUALITY", from: "0800", to: "0820", cuttingDie: "D-10", process: "Stitching", issue: "Loose thread", signed: true, week: "WEEK 1", building: "A", line: "A01", minutes: 20 },
    ]);
    const ws = wb.getWorksheet("Detailed Issue Summary")!;
    expect(ws.getRow(1).values).toEqual([undefined, "DATE", "WEEK", "LINE", "TYPE", "CUTTING DIE", "PROCESS", "ISSUE ENCOUNTERED", "TOTAL MINS", "QC SIGNATORY"]);
    expect(ws.getRow(2).values).toEqual([undefined, "2026-12-02", "WEEK 1", "A01", "QUALITY", "D-10", "Stitching", "Loose thread", 20, "SIGNED"]);
  });

  it("keeps the detailed issue summary to INPUT, QUALITY and OTHERS", () => {
    expect([...ISSUE_CATEGORIES]).toEqual(["INPUT", "QUALITY", "OTHERS"]);
    const recs: DowntimeRecord[] = [
      { ...emptyRow("r1"), date: "2026-12-01", category: "INPUT", from: "0800", to: "0810", issue: "No fabric", week: "WEEK 1", building: "A", line: "A01", minutes: 10 },
      { ...emptyRow("r2"), date: "2026-12-01", category: "MACHINE", from: "0800", to: "0830", issue: "Needle break", week: "WEEK 1", building: "A", line: "A01", minutes: 30 },
      { ...emptyRow("r3"), date: "2026-12-01", category: "QUALITY", from: "0900", to: "0915", issue: "Loose thread", week: "WEEK 1", building: "A", line: "A01", minutes: 15 },
      { ...emptyRow("r4"), date: "2026-12-01", category: "OTHERS", from: "1000", to: "1005", issue: "Meeting", week: "WEEK 1", building: "A", line: "A01", minutes: 5 },
    ];
    expect(issueRecords(recs).map((r) => r.category)).toEqual(["INPUT", "QUALITY", "OTHERS"]);
    const ws = buildDowntimeIssuesWorkbook(recs).getWorksheet("Detailed Issue Summary")!;
    expect(ws.rowCount).toBe(4);
    expect([ws.getRow(2).getCell(4).value, ws.getRow(3).getCell(4).value, ws.getRow(4).getCell(4).value]).toEqual(["INPUT", "QUALITY", "OTHERS"]);
  });
});
