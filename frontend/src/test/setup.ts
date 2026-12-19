import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.cookie = "nexus_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
});

if (!window.matchMedia) {
  Object.defineProperty(window, "matchMedia", {
    value: (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }),
  });
}
class RO {
  observe() {}
  unobserve() {}
  disconnect() {}
}
// Radix needs ResizeObserver in jsdom.
(globalThis as unknown as { ResizeObserver: typeof RO }).ResizeObserver ??= RO;
