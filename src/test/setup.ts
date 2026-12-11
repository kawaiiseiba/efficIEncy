import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { JSDOM } from "jsdom";
import { beforeEach } from "vitest";

// Vitest/Node may expose a `window` global without a Web Storage implementation.
// Use jsdom's Storage directly so tests behave consistently across Node versions.
const testLocalStorage = new JSDOM("", { url: "http://localhost/" }).window.localStorage;
Object.defineProperty(window, "localStorage", { configurable: true, value: testLocalStorage });
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: testLocalStorage });

// Every test starts with an empty browser database and storage.
beforeEach(() => {
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  testLocalStorage.clear();
});

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// jsdom has no DOMRect.fromRect; Radix context menus position themselves with it.
if (typeof window !== "undefined" && !(globalThis as { DOMRect?: unknown }).DOMRect) {
  (globalThis as unknown as { DOMRect: unknown }).DOMRect = class {
    constructor(public x = 0, public y = 0, public width = 0, public height = 0) {}
    get top() { return this.y; } get left() { return this.x; }
    get right() { return this.x + this.width; } get bottom() { return this.y + this.height; }
    static fromRect(r: { x?: number; y?: number; width?: number; height?: number } = {}) { return new this(r.x, r.y, r.width, r.height); }
  };
}

// Radix switches measure themselves; jsdom has no ResizeObserver.
if (!("ResizeObserver" in globalThis)) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
}
