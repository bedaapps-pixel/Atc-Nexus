/** The words of Errors: what broke in Nexus itself, and what the person is told whose page broke. */
export const FAULTS = {
  title: "Errors",
  columns: { number: "Number", place: "Where", kind: "What", count: "How often", first: "First", last: "Last", version: "Version", state: "Looked at" },
  fresh: "New",
  look: "Mark as looked at",
  /** For who hears it. */
  lookOf: (number: string) => `Mark as looked at: ${number}`,
  looked: (number: string) => `${number} is marked as looked at.`,
  foot: "Each of them is a fault of Nexus itself. The person was told its number. A line holds no name and no figure, and goes a year after it last happened.",
  failed: "The errors could not be read",
  none: "Nothing went wrong",
  noneMeans: "When Nexus itself fails, the person is told a number, and it stands here.",
};
export const FAULT_ROWS = { one: "error", other: "errors" };
export const TELL = (number: string) => `If it happens again, tell a Super Admin this number: ${number}.`;
