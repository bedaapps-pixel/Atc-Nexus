/** The story of a page (StoryCard.tsx): its four parts, and what stands around them. What each page tells is in words/stories.ts. */

/** The four parts of every story, in their order. */
export const BEATS = { asks: "Question", now: "Now", means: "Meaning", decide: "Decisions" };
export type Beat = keyof typeof BEATS;

export const STORY = {
  open: "The story of this page",
  chapter: (n: number, all: number, page: string) => `Chapter ${n} of ${all} · ${page}`,
  parts: "The parts of the story",
  back: "Back",
  next: "Next",
  close: "Close the story",
  /** On the button that opens the next page, with its story. */
  on: (page: string) => `Next chapter: ${page}`,
  again: (page: string) => `Back to chapter 1: ${page}`,
  busy: "Reading the figures of the page",
  working: "Nexus works out what each order waits for",
  workingText: "This takes about a minute, once after an update. The story goes on by itself when it is there.",
  never: "What the orders wait for cannot be worked out",
  neverText: "It shows here when new files are published.",
  retry: "Try again",
  /** While a filter of the page is on. */
  whole: "This is told of everything. The page behind it is filtered.",
  failed: "The figures of the page could not be read",
  missing: "The story could not be opened. Load the page again, then try once more.",
};

/** The last part of every story. */
export const DECIDE = {
  title: (n: number) => (n === 0 ? "Nothing has to be decided here today" : n === 1 ? "So there is one decision to take" : `So there are ${n} decisions to take`),
  text: "Press one, and the place where it is done opens.",
};
