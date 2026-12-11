export const PROCESS_COLUMNS = ["name", "time", "date", "pax", "machine", "qty", "remark"] as const;

/** Horizontal arrows (including Shift/Ctrl) belong to the text caret, not the grid. */
export function isTextCaretKey(col: string | undefined, key: string) {
  return ["name", "remark", "machine", "qty"].includes(col ?? "") && (key === "ArrowLeft" || key === "ArrowRight");
}

/** Arrow navigation stays within the editable process grid; Enter moves down. */
export function nextCell(row: number, col: string, key: string, rowCount: number) {
  const column = PROCESS_COLUMNS.findIndex((value) => value === col);
  if (column < 0) return null;
  let nextRow = row;
  let nextColumn = column;
  if (key === "ArrowUp") nextRow--;
  else if (key === "ArrowDown" || key === "Enter") nextRow++;
  else if (key === "ArrowLeft") nextColumn--;
  else if (key === "ArrowRight") nextColumn++;
  else return null;
  const nextCol = PROCESS_COLUMNS[nextColumn];
  if (nextRow < 0 || nextRow >= rowCount || !nextCol) return null;
  return { row: nextRow, col: nextCol };
}
export type CellPos = { row: number; col: number };
export type CellRange = { anchor: CellPos; focus: CellPos };

/** Normalised rectangle bounds of a range. */
export function rangeBounds(r: CellRange) {
  return {
    r0: Math.min(r.anchor.row, r.focus.row), r1: Math.max(r.anchor.row, r.focus.row),
    c0: Math.min(r.anchor.col, r.focus.col), c1: Math.max(r.anchor.col, r.focus.col),
  };
}

export function inRange(r: CellRange | null, row: number, col: number) {
  if (!r) return false;
  const b = rangeBounds(r);
  return row >= b.r0 && row <= b.r1 && col >= b.c0 && col <= b.c1;
}

/** Excel-compatible text: tabs between columns, newlines between rows. */
export function toTSV(grid: string[][]) {
  return grid.map((r) => r.join("\t")).join("\n");
}

export function parseTSV(text: string): string[][] {
  const rows = text.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  return rows.map((r) => r.split("\t"));
}
