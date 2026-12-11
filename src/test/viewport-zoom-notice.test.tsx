import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportZoomNotice } from "@/components/ViewportZoomNotice";

function mockViewport(initialMatches: boolean) {
  let matches = initialMatches;
  let changeListener: ((event: MediaQueryListEvent) => void) | undefined;
  const mediaQuery = {
    get matches() { return matches; },
    media: "(max-width: 1200px)",
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
      changeListener = listener as (event: MediaQueryListEvent) => void;
    },
    removeEventListener: () => { changeListener = undefined; },
    dispatchEvent: () => true,
  } as unknown as MediaQueryList;
  vi.spyOn(window, "matchMedia").mockReturnValue(mediaQuery);

  return (nextMatches: boolean) => {
    matches = nextMatches;
    act(() => changeListener?.({ matches: nextMatches } as MediaQueryListEvent));
  };
}

afterEach(() => vi.restoreAllMocks());

describe("ViewportZoomNotice", () => {
  it("shows at 1200px, closes, and resets after leaving the narrow viewport", () => {
    const setMatches = mockViewport(true);
    render(<ViewportZoomNotice />);

    expect(screen.getByRole("status")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss zoom notice" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    setMatches(false);
    setMatches(true);
    expect(screen.getByRole("status")).toBeVisible();
  });

  it("stays hidden above 1200px", () => {
    mockViewport(false);
    render(<ViewportZoomNotice />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
