import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LineBalancer } from "@/components/LineBalancer";
import { newProcess, newStyle, type Style } from "@/lib/line";
import { readEntries, writeEntries } from "@/lib/storage";

vi.mock("@/components/Analytics", () => ({ Analytics: () => null, Compare: () => null }));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const ID = "sheet-1";
const seed = (style: Style) => writeEntries(ID, { document: { value: { styles: [style], activeId: style.id }, savedAt: 1 } });
const savedDoc = async () => (await readEntries(ID)).document?.value;
const slow = { timeout: 3000 };
/** The first sheet is set up on the page: Create new → Blank sheet → Create blank sheet (each pick moves on). */
const startBlank = async () => {
  fireEvent.click(await screen.findByRole("button", { name: /^Create new/ }));
  fireEvent.click(screen.getByRole("button", { name: /Blank sheet/ }));
  fireEvent.click(screen.getByRole("button", { name: /Create blank sheet/ }));
};

describe("sheet workspace", () => {
  it("starts without a sheet and creates one only on request", async () => {
    render(<LineBalancer spreadsheetId={ID} />);
    expect(await screen.findByRole("region", { name: "Start the first sheet" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Next/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Create new/ }));
    expect(screen.getByRole("button", { name: /Step 2/ })).toHaveAttribute("aria-current", "step");
    expect(await savedDoc()).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: /Blank sheet/ }));
    fireEvent.click(screen.getByRole("button", { name: /Create blank sheet/ }));
    await waitFor(async () => expect((await savedDoc())?.styles).toHaveLength(1), slow);
  });

  it("+ Style sets up the next sheet on the page and Back returns to the open sheet", async () => {
    await seed({ ...newStyle(), styleName: "Air Max", revDate: "2026-11-12" });
    render(<LineBalancer spreadsheetId={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: /Style$/ }));
    expect(screen.getByRole("region", { name: "Add a sheet" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Back to sheets/ }));
    expect(screen.queryByRole("region", { name: "Add a sheet" })).toBeNull();
    expect(screen.getByDisplayValue("Air Max")).toBeInTheDocument();
  });

  it("renames the spreadsheet from its first-sheet setup", async () => {
    const onRename = vi.fn();
    render(<LineBalancer spreadsheetId={ID} title="Untitled spreadsheet" onRename={onRename} />);
    const name = await screen.findByLabelText("Spreadsheet name");
    fireEvent.change(name, { target: { value: "Line 4 November" } });
    fireEvent.blur(name);
    expect(onRename).toHaveBeenCalledWith("Line 4 November");
  });

  it("closing the last sheet persists zero sheets rather than replacing it", async () => {
    await seed(newStyle());
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<LineBalancer spreadsheetId={ID} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete tab" }));
    await waitFor(async () => expect((await savedDoc())?.styles).toEqual([]), slow);
  });

  it("duplicating a sheet from the tab menu opens a numbered copy", async () => {
    await seed({ ...newStyle(), styleName: "Air Max", revDate: "2026-11-12" });
    render(<LineBalancer spreadsheetId={ID} />);
    fireEvent.contextMenu(await screen.findByRole("button", { name: "11-12 Air Max" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /Duplicate sheet/ }));
    await waitFor(async () => {
      const saved = await savedDoc();
      expect(saved?.styles.map((s) => s.sheetName ?? "")).toEqual(["", "11-12 Air Max (2)"]);
      expect(saved?.activeId).toBe(saved?.styles[1]?.id);
    }, slow);
  });

  it("shows the autosave status and reports Saved after a change", async () => {
    render(<LineBalancer spreadsheetId={ID} />);
    await waitFor(() => expect(screen.getByTestId("autosave-status")).toHaveTextContent(/Saved/));
    await startBlank();
    await waitFor(() => expect(screen.getByTestId("autosave-status")).toHaveTextContent("Saving"));
    await waitFor(() => expect(screen.getByTestId("autosave-status")).toHaveTextContent(/Saved/), slow);
  });

  it("flags Storage full when the browser refuses the save", async () => {
    await seed(newStyle());
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<LineBalancer spreadsheetId={ID} />);
    await screen.findByRole("button", { name: "Delete tab" });
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new DOMException("quota", "QuotaExceededError"); });
    fireEvent.click(screen.getByRole("button", { name: "Delete tab" }));
    await waitFor(() => expect(screen.getByTestId("autosave-status")).toHaveTextContent("Storage full"), slow);
  });

  it("switching tabs saves immediately without waiting for the pause", async () => {
    render(<LineBalancer spreadsheetId={ID} />);
    await startBlank();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    try {
      document.dispatchEvent(new Event("visibilitychange"));
      await waitFor(async () => expect((await savedDoc())?.styles).toHaveLength(1), { timeout: 300 });
    } finally {
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    }
  });

  it("restores the saved sheets, logo and footer when the user returns", async () => {
    const style = { ...newStyle(), styleName: "Pegasus", revDate: "2026-03-09" };
    await writeEntries(ID, {
      document: { value: { styles: [style], activeId: style.id }, savedAt: 1 },
      logo: { value: "data:image/png;base64,AAAA", savedAt: 1 },
      footer: { value: { preparedBy: "ANA", reviewedBy: "", checkedBy: "", approvedBy: "" }, savedAt: 1 },
    });
    render(<LineBalancer spreadsheetId={ID} />);
    expect(await screen.findByRole("button", { name: "03-09 Pegasus" })).toBeInTheDocument();
  });

  it("Close saves pending edits before returning to the workspace", async () => {
    await seed({ ...newStyle(), styleName: "Old" });
    const onClose = vi.fn();
    render(<LineBalancer spreadsheetId={ID} title="Line 1" onClose={onClose} />);
    fireEvent.change(await screen.findByDisplayValue("Old"), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Close spreadsheet" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled(), { timeout: 300 });
    expect((await savedDoc())?.styles[0]?.styleName).toBe("Changed");
  });

  it("balances only after enabling Line Balance and saves Before Pax in the same sheet", async () => {
    await seed({ ...newStyle(), inline: [newProcess({ name: "A", time: 10, pax: 2 }), newProcess({ name: "B", time: 30, pax: 2 })] });
    render(<LineBalancer spreadsheetId={ID} />);
    const a = await screen.findByDisplayValue("A");
    const b = screen.getByDisplayValue("B");
    fireEvent.click(screen.getByRole("button", { name: /^Play/ }));
    fireEvent.keyDown(window, { key: "Alt" });
    fireEvent.mouseDown(a.closest("tr") as HTMLElement, { altKey: true });
    fireEvent.mouseDown(b.closest("tr") as HTMLElement, { altKey: true });
    fireEvent.keyUp(window, { key: "Alt" });
    await waitFor(async () => {
      const saved = (await savedDoc())?.styles[0];
      expect(saved?.inline.map((p) => p.pax)).toEqual([1, 3]);
      expect(saved?.inline.map((p) => p.basePax)).toEqual([2, 2]);
      expect(saved?.isBalanced).toBe(true);
      expect((await savedDoc())?.styles).toHaveLength(1);
    }, slow);
  });
  it("does not add Shared Op tags from Baseline", async () => {
    await seed({ ...newStyle(), inline: [newProcess({ name: "A", time: 10, pax: 2 }), newProcess({ name: "B", time: 30, pax: 2 })] });
    render(<LineBalancer spreadsheetId={ID} />);
    const a = await screen.findByDisplayValue("A");
    const b = screen.getByDisplayValue("B");
    fireEvent.keyDown(window, { key: "Alt" });
    fireEvent.mouseDown(a.closest("tr") as HTMLElement, { altKey: true, shiftKey: true });
    fireEvent.mouseDown(b.closest("tr") as HTMLElement, { altKey: true, shiftKey: true });
    fireEvent.keyUp(window, { key: "Alt" });
    expect(screen.queryByText("Shared Op")).toBeNull();
    expect((await savedDoc())?.styles[0]?.inline.every((p) => !p.sharedRemark)).toBe(true);
  });

  it("adds and removes Shared Op tags only while Line Balance is playing", async () => {
    await seed({ ...newStyle(), inline: [newProcess({ name: "A", time: 10, pax: 2 }), newProcess({ name: "B", time: 30, pax: 2 })] });
    render(<LineBalancer spreadsheetId={ID} />);
    const a = await screen.findByDisplayValue("A");
    const b = screen.getByDisplayValue("B");
    fireEvent.click(screen.getByRole("button", { name: /^Play/ }));
    fireEvent.keyDown(window, { key: "Alt" });
    fireEvent.mouseDown(a.closest("tr") as HTMLElement, { altKey: true, shiftKey: true });
    fireEvent.mouseDown(b.closest("tr") as HTMLElement, { altKey: true, shiftKey: true });
    fireEvent.keyUp(window, { key: "Alt" });
    expect(screen.getAllByText("Shared Op")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Remove shared operator tag" })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /^Pause/ }));
    expect(screen.queryByRole("button", { name: "Remove shared operator tag" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Play/ }));
    fireEvent.click(screen.getAllByRole("button", { name: "Remove shared operator tag" })[0]!);
    await waitFor(async () => expect((await savedDoc())?.styles[0]?.inline.every((p) => !p.sharedRemark)).toBe(true), slow);
  });

  it("After locks process times against changes and multi-cell paste", async () => {
    const a = newProcess({ id: "a", name: "A", time: 10, pax: 2 });
    const b = newProcess({ id: "b", name: "B", time: 30, pax: 2 });
    await seed({ ...newStyle(), inline: [a, b] });
    render(<LineBalancer spreadsheetId={ID} />);
    fireEvent.click(await screen.findByRole("radio", { name: "Line Balance" }));
    const time = document.querySelector<HTMLInputElement>('[data-row="a"][data-col="time"]');
    if (!time) throw new Error("Expected process time input");
    fireEvent.change(time, { target: { value: "99" } });
    fireEvent.blur(time);
    fireEvent.paste(time, { clipboardData: { getData: () => "99\n88" } });
    await waitFor(async () => expect((await savedDoc())?.styles[0]?.balanceMode).toBe("after"), slow);
    expect((await savedDoc())?.styles[0]?.inline.map((p) => p.time)).toEqual([10, 30]);
  });
});

describe("view-only spreadsheet", () => {
  it("shows the sheet but cannot change or save it, while export stays available", async () => {
    const p = { ...newProcess(), name: "Lasting" };
    await seed({ ...newStyle(), styleName: "Air Max", inline: [p] });
    const before = await savedDoc();
    render(<LineBalancer spreadsheetId={ID} readOnly onUnlock={() => {}} />);
    const name = await screen.findByDisplayValue("Lasting");
    expect(name).toHaveAttribute("readonly");
    expect(screen.getByText("View only")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Export/ })).toBeEnabled();
    for (const label of ["Delete tab", "Delete process", "Insert process below", "Undo", "Settings", "Import"]) {
      expect(screen.queryByRole("button", { name: label })).toBeNull();
    }
    fireEvent.change(name, { target: { value: "Changed" } });
    fireEvent.paste(name, { clipboardData: { getData: () => "a\tb\nc\td" } });
    await new Promise((r) => setTimeout(r, 900));
    expect(await savedDoc()).toEqual(before);
  });
});
