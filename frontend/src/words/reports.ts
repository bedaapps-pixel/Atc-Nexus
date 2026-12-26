/** The words of Reports. What a report is called, its columns and its filters the server says (planning/reports/). */
import type { Share } from "../api/reports";

export const REPORTS = {
  /** Heard in place of a colour. */
  toned: (tone: string) => `${tone} cell`,
  tonedRow: (tone: string) => `${tone} row`,
  /** The list of all of them. */
  all: "Reports",
  says: "Each report reads the page it belongs to. It has no figure of its own.",
  notRead: "The reports could not be read",
  report: "Report",
  one: "One row is",
  whom: "For whom",
  page: "Its figures are those of",
  rows: "Rows now",
  views: "Views",
  taken: "Last taken",
  takenMeans: "When you took its Excel file last",
  opensOn: (months: string) => `Rows now: those of ${months}. A report opens on the plan in use, also from a view that was kept before.`,

  /** One of them. */
  choose: "Report",
  /** What the choices of a filter are, from what stands there while it is off: “All categories”. */
  several: (label: string, all: string) => (all.startsWith("All ") ? all.slice(4) : `of “${label}”`),
  ofIt: (name: string) => `Views of ${name}`,
  failed: "The report could not be read",
  search: "Search the report",
  placeholder: "Any word in a row",
  group: "Rows under headings",
  noGroup: "Not grouped",
  whole: "All rows",
  first: "First month",
  from: (month: string) => `From ${month}`,
  /** Which month end a report looks at (R052). */
  end: "Month end",
  lowest: "Lowest month end",
  endOf: (month: string) => `End of ${month}`,
  notKnown: "Not known",
  none: "Nothing stands in this report in these months",
  noneFits: "No row fits",
  /** At the foot of the list. */
  means: (one: string, page: string) => `${one}. Every figure is the one of ${page}. What you see is what Excel gets.`,
  /** The same of one that is given out in parts. */
  partMeans: (one: string, page: string) => `${one}. Every figure is the one of ${page}. Excel gets the rows of every page.`,
  /** On paper, where a part of the rows stands. */
  part: (first: string, last: string, total: string) => `rows ${first} to ${last} of ${total}`,
};

/** Of a report that somebody had Ask AI set up for themselves (T152). */
export const MY = {
  changed: "Changed by you with Ask AI",
  only: "Only you see it like this. The figures are those of Nexus.",
  /** Its badge in the list of all reports. */
  mark: "Changed by you",
  undo: "Undo",
  undoes: (title: string) => `Takes back: ${title}`,
  original: "Original",
  originalMeans: "The report as Nexus has it. Undo brings your changes back.",
  /** After `Original`. */
  nexus: "The report as Nexus has it",
  nexusMeans: "Your changes are off. Undo brings them back.",
  off: "This report is off your list",
  offMeans: "You still open it by its address, from a view that you kept, or from a task.",
  back: "Bring back",
  backOf: (name: string) => `Bring ${name} back`,
  removed: (n: string) => `Removed (${n})`,
  removedTitle: "Off your list",
  removedMeans: "Nothing of them is deleted. Each comes back as you had it, with your views.",
  gone: (names: string) => `${names} off your reports`,
  goneMeans: "Its rows stay on their page, and your colleagues still have the report.",
  said: "What the colours, the order and the choice of rows are",
  shows: (only: string) => `Shows only: ${only}`,
  sorted: (by: string) => `Order: ${by}`,
  /** The rows stand under headings, which follow each other as Nexus has them. */
  sortedUnder: (by: string) => `Order under each heading: ${by}`,
  over: "Figures and charts over the table",
  empty: "Nothing here with these choices",
  overFailed: "They could not be worked out",
  more: (n: string) => `and ${n} more units`,
  called: (name: string) => `Nexus calls it ${name}`,
};

/** Where the quantity of a row comes from (T111). */
export const FROM: Record<Share["from"], { says: string; tone: "success" | "warning" | "info" | "danger" }> = {
  stock: { says: "Stock", tone: "success" },
  late: { says: "Late, no date", tone: "warning" },
  dated: { says: "Dated", tone: "info" },
  nothing: { says: "Uncovered", tone: "danger" },
};
export const SHARE = {
  noPo: "a delivery without a PO",
  noSupplier: "supplier not named",
  due: (day: string) => `Was due ${day}`,
  noDue: "No day is in the file",
  usable: (day: string) => `Can be used from ${day}`,
  transfer: (name: string, row: number) => `Transfer ${name}, row ${row}`,
  row: (row: number) => `Row ${row} of the deliveries`,
  unknown: "What gives it is not known: the line has to be checked.",
  nothing: "This line needs nothing.",
};
