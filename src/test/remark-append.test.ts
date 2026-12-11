import { describe, expect, it } from "vitest";
import { balanceSheet, enableLineBalance, markSharedOperator, newProcess, newStyle, workbookRemarkOf } from "@/lib/line";

describe("shared and support metadata", () => {
  it("keeps shared tags and support direction out of editable remarks", () => {
    const rows = markSharedOperator([newProcess({ id: "a", time: 10, pax: 2 }), newProcess({ id: "b", time: 30, pax: 2 })], ["a", "b"], (id) => id === "a" ? 1 : 2);
    const s = balanceSheet({ ...enableLineBalance({ ...newStyle(), inline: rows }), balanceStatus: "playing" }, ["a", "b"]);
    expect(s.inline[0]?.remark).toBe("");
    expect(s.inline[0]?.sharedRemark).toBe("1 OPERATOR ON PROCESS #1 & #2");
    expect(workbookRemarkOf(s, s.inline[0]!)).toBe("1 OPERATOR ON PROCESS #1 & #2 | SUPPORTED ON PROCESS #2");
  });
  it("adding a shared tag preserves the support metadata", () => {
    const s = balanceSheet({ ...enableLineBalance({ ...newStyle(), inline: [newProcess({ id: "a", time: 10, pax: 2 }), newProcess({ id: "b", time: 30, pax: 2 })] }), balanceStatus: "playing" }, ["a", "b"]);
    const out = markSharedOperator(s.inline, ["a", "b"], (id) => id === "a" ? 1 : 2);
    expect(out[0]?.remark).toBe("");
    expect(out[0]?.sharedRemark).toBe("1 OPERATOR ON PROCESS #1 & #2");
    expect(workbookRemarkOf({ ...s, inline: out }, out[0]!)).toBe("1 OPERATOR ON PROCESS #1 & #2 | SUPPORTED ON PROCESS #2");
  });
});
