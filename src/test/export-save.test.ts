import { describe, expect, it, vi } from "vitest";
import { pickSaveTarget, saveToTarget } from "@/lib/excel";

describe("Excel system Save As", () => {
  it("asks for an .xlsx destination and writes the workbook to that exact handle", async () => {
    const write = vi.fn(async () => {});
    const close = vi.fn(async () => {});
    const createWritable = vi.fn(async () => ({ write, close }));
    const handle = { createWritable } as unknown as FileSystemFileHandle;
    const picker = vi.fn(async () => handle);
    (window as Window & { showSaveFilePicker?: typeof picker }).showSaveFilePicker = picker;

    const target = await pickSaveTarget("Line.xlsx");
    expect(picker).toHaveBeenCalledWith({
      suggestedName: "Line.xlsx",
      types: [{ description: "Excel workbook", accept: { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] } }],
    });
    expect(target).toEqual({ status: "picked", handle });
    if (target.status !== "picked") throw new Error("Expected a picked destination");
    const blob = new Blob(["workbook"]);
    await saveToTarget(blob, "Line.xlsx", target);
    expect(write).toHaveBeenCalledWith(blob);
    expect(close).toHaveBeenCalledOnce();
  });

  it("treats dismissing the system picker as a cancelled export", async () => {
    (window as Window & { showSaveFilePicker?: () => Promise<FileSystemFileHandle> }).showSaveFilePicker = async () => {
      throw new DOMException("Cancelled", "AbortError");
    };
    expect(await pickSaveTarget("Line.xlsx")).toEqual({ status: "cancelled" });
  });

  it.each(["SecurityError", "NotAllowedError"])("uses the normal download flow when the browser blocks Save As with %s", async (name) => {
    (window as Window & { showSaveFilePicker?: () => Promise<FileSystemFileHandle> }).showSaveFilePicker = async () => {
      throw new DOMException("Save As is blocked in this frame", name);
    };
    expect(await pickSaveTarget("Line.xlsx")).toEqual({ status: "unsupported" });
  });
});
