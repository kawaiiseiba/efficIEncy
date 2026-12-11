import type { Style } from "./line";

export type FooterSignoff = Pick<Style, "preparedBy" | "reviewedBy" | "checkedBy" | "approvedBy">;
export const FOOTER_KEY = "line-balancer:footer-signoff";
export const FOOTER_FIELDS = [
  ["preparedBy", "Prepared by"],
  ["reviewedBy", "Reviewed by"],
  ["checkedBy", "Checked by"],
  ["approvedBy", "Approved by"],
] as const;

export const DEFAULT_FOOTER: FooterSignoff = {
  preparedBy: "",
  reviewedBy: "CHRISTIAN KLEIN LABANDELO (IE STAFF)",
  checkedBy: "BEYOND HUANG (IE SPECIALIST)",
  approvedBy: "RHANDIE MILO (IE MANAGER / ASSEMBLY MANAGER)",
};

/** Blank fields are deliberate; legacy sheet names are used only before settings exist. */
export function readFooter(raw: string | null, legacy?: Partial<FooterSignoff>): FooterSignoff {
  let source: Partial<FooterSignoff> = legacy ?? {};
  if (raw !== null) {
    try { source = JSON.parse(raw) ?? {}; } catch { /* fall back to legacy/defaults */ }
  }
  const footer = { ...DEFAULT_FOOTER };
  for (const [key] of FOOTER_FIELDS) {
    if (typeof source[key] === "string") footer[key] = source[key];
  }
  return footer;
}

/** A workspace's saved sign-off (any shape) as a complete set; missing fields take the defaults. */
export function footerFrom(value: unknown, legacy?: Partial<FooterSignoff>): FooterSignoff {
  return readFooter(value && typeof value === "object" ? JSON.stringify(value) : null, legacy);
}

/**
 * What a spreadsheet shows and exports: the workspace's Reviewed/Checked/Approved
 * chain with the spreadsheet's own Prepared by (asked when it was created). A
 * spreadsheet without its own name uses the workspace's default Prepared by.
 */
export function sheetFooter(workspace: FooterSignoff, own?: Partial<FooterSignoff> | null): FooterSignoff {
  return { ...workspace, preparedBy: typeof own?.preparedBy === "string" ? own.preparedBy : workspace.preparedBy };
}

/** The footer entry saved for a new spreadsheet: the workspace chain plus who prepared it. */
export function newSheetFooter(workspace: FooterSignoff, preparedBy: string): FooterSignoff {
  return { ...workspace, preparedBy: preparedBy.replace(/\s+/g, " ").trim() };
}
