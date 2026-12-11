import ExcelJS from "exceljs";
import { buildSummaryRows, downtimeMinutes, isBlankRow, isIssueCategory, type DowntimeRecord, type DowntimeRow } from "./downtime";

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F5CA8" } };
const HEADER_FONT: Partial<ExcelJS.Font> = { name: "Arial", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
const CELL_FONT: Partial<ExcelJS.Font> = { name: "Arial", size: 10, color: { argb: "FF111827" } };
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFD1D5DB" } },
  bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
  left: { style: "thin", color: { argb: "FFD1D5DB" } },
  right: { style: "thin", color: { argb: "FFD1D5DB" } },
};

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 28;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = THIN_BORDER;
  });
}

function styleDataRow(row: ExcelJS.Row) {
  row.height = 22;
  row.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = CELL_FONT;
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = THIN_BORDER;
  });
}

export function buildDowntimeInputWorkbook(rows: DowntimeRow[]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Downtime Input");
  ws.columns = [
    { header: "DATE", key: "date", width: 14 },
    { header: "TYPE", key: "type", width: 32 },
    { header: "TIME DETECTED", key: "from", width: 16 },
    { header: "TIME RESOLVED", key: "to", width: 16 },
    { header: "TOTAL MINS", key: "mins", width: 14 },
    { header: "QC SIGNATORY", key: "qc", width: 16 },
  ];
  styleHeaderRow(ws.getRow(1));

  const filled = rows.filter((r) => !isBlankRow(r));
  for (const r of filled) {
    const mins = downtimeMinutes(r.from, r.to);
    const row = ws.addRow({
      date: r.date,
      type: r.category,
      from: r.from,
      to: r.to,
      mins: mins ?? "",
      qc: r.signed ? "SIGNED" : "UNSIGNED",
    });
    styleDataRow(row);
  }
  return wb;
}

export function buildDowntimeSummaryWorkbook(lines: string[], days: string[], records: DowntimeRecord[]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Daily Downtime Summary");
  ws.columns = [
    { header: "LINE", key: "line", width: 12 },
    { header: "TYPE", key: "type", width: 28 },
    ...days.map((d) => ({ header: d, key: d, width: 14 })),
  ];
  styleHeaderRow(ws.getRow(1));

  const summaryRows = buildSummaryRows(lines, records);
  for (const r of summaryRows) {
    const data: Record<string, string | number> = {
      line: r.showLine ? r.line : "",
      type: r.category,
    };
    for (const d of days) {
      const val = r.byDate.get(d);
      data[d] = val ? val : "";
    }
    const row = ws.addRow(data);
    styleDataRow(row);
  }
  return wb;
}

async function downloadWorkbook(wb: ExcelJS.Workbook, filename: string) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function exportDowntimeInputExcel(rows: DowntimeRow[], filename: string) {
  return downloadWorkbook(buildDowntimeInputWorkbook(rows), filename);
}

export function exportDowntimeSummaryExcel(lines: string[], days: string[], records: DowntimeRecord[], filename: string) {
  return downloadWorkbook(buildDowntimeSummaryWorkbook(lines, days, records), filename);
}

export function buildDowntimeIssuesWorkbook(records: DowntimeRecord[]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Detailed Issue Summary");
  ws.columns = [
    { header: "DATE", key: "date", width: 14 },
    { header: "WEEK", key: "week", width: 12 },
    { header: "LINE", key: "line", width: 10 },
    { header: "TYPE", key: "type", width: 26 },
    { header: "CUTTING DIE", key: "cuttingDie", width: 18 },
    { header: "PROCESS", key: "process", width: 22 },
    { header: "ISSUE ENCOUNTERED", key: "issue", width: 34 },
    { header: "TOTAL MINS", key: "mins", width: 14 },
    { header: "QC SIGNATORY", key: "qc", width: 16 },
  ];
  styleHeaderRow(ws.getRow(1));

  for (const r of records) {
    if (!isIssueCategory(r.category)) continue;
    const row = ws.addRow({
      date: r.date,
      week: r.week,
      line: r.line,
      type: r.category,
      cuttingDie: r.cuttingDie,
      process: r.process,
      issue: r.issue,
      mins: r.minutes,
      qc: r.signed ? "SIGNED" : "UNSIGNED",
    });
    styleDataRow(row);
  }
  return wb;
}

export function exportDowntimeIssuesExcel(records: DowntimeRecord[], filename: string) {
  return downloadWorkbook(buildDowntimeIssuesWorkbook(records), filename);
}