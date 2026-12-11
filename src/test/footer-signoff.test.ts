import { describe, expect, it } from "vitest";
import { DEFAULT_FOOTER, readFooter } from "@/lib/footer-signoff";

describe("shared footer defaults", () => {
  it("keeps the existing default sign-off names", () => {
    expect(readFooter(null)).toEqual({
      preparedBy: "",
      reviewedBy: "CHRISTIAN KLEIN LABANDELO (IE STAFF)",
      checkedBy: "BEYOND HUANG (IE SPECIALIST)",
      approvedBy: "RHANDIE MILO (IE MANAGER / ASSEMBLY MANAGER)",
    });
  });
  it("uses saved settings over legacy names and preserves intentionally blank values", () => {
    expect(readFooter(JSON.stringify({ preparedBy: "Alex (IE STAFF)", reviewedBy: "" }), { reviewedBy: "Legacy" }))
      .toEqual({ ...DEFAULT_FOOTER, preparedBy: "Alex (IE STAFF)", reviewedBy: "" });
  });
  it("preserves the first saved sheet's footer when settings do not exist yet", () => {
    expect(readFooter(null, { preparedBy: "Existing preparer" }).preparedBy).toBe("Existing preparer");
  });
});