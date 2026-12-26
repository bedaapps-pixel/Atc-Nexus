import { configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { forgetViews } from "./api/views";

// The first test of a file waits for its page to be fetched, and a long list is drawn in two goes. On a machine with
// other work to do that is more than the one second a test waits by itself.
configure({ asyncUtilTimeout: 6000 });
afterEach(forgetViews); // each test opens a window of its own
Object.assign(window, {
  matchMedia: (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }),
  ResizeObserver: class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
});
Element.prototype.scrollIntoView = () => {};
