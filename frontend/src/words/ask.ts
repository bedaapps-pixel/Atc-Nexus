import type { Format } from "hadi-ui";

/** The words of the assistant that every page needs. What stands in its panel and on its pages comes with them (words/ai.ts). */
export const AI = {
  name: "Ask AI",
  open: "Ask AI (Ctrl and I)",
  first: "Ask about orders, materials and suppliers, in Arabic or English. It reads the plan in use, makes charts, Excel, PDF and PowerPoint, and changes nothing without your press.",
  files: (cutoff: string) => `Files of ${cutoff}`,
  still: "Ask AI is still answering. Press again when that answer is there.",
  before: "Asked about it",
  others: (n: number) => `Show ${n} more`,
  /** In the list of “Asked about it”, of an answer that somebody shared. */
  from: (who: string) => `From ${who}`,
  older: (cutoff: string) => `Files of ${cutoff}, no longer the plan in use`,
  /** Its panel did not arrive. */
  away: "Ask AI did not open",
  /** Its panel broke, and the page beside it did not. */
  broke: "Ask AI cannot be shown",
  stands: "The page beside it stays as it is. Before you load Nexus again, send or save what you have begun there.",
  notKnown: "not known",
  /** Behind a total, as in the files that are made. */
  without: (rows: number, format: Format) => `(without ${format.number(rows)} ${rows === 1 ? "row that is" : "rows that are"} not known)`,
};
