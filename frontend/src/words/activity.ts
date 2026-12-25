/** The words of Activity. What was done, and why it was refused, comes in words from the server (backend/team/acts.py). */
export const ACTIVITY = {
  title: "Activity",
  search: "Name, action, order, material",
  everybody: "Everybody",
  everything: "Everything",
  days: "Days",
  columns: { at: "When", who: "Who", did: "Did what", about: "About", result: "Result" },
  done: "Done",
  refused: (why: string) => `Refused: ${why}`,
  foot: "The newest first. Nobody can change or delete a line, and going back to an earlier plan keeps them all.",
  failed: "The activity could not be read",
  noneFits: "No line fits",
};
export const LINES = { one: "line", other: "lines" };
/** In the head of the Excel file. */
export const shownIn = (who: string | undefined, kind: string | undefined, days: string | undefined, q: string) => [who, kind, days, q && `“${q}”`].filter(Boolean).join(", ");
