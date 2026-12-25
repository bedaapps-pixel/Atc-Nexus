/** The words of Reports. What a report is called, its columns and its filters the server says (planning/reports/). */
import type { Share } from "../api/reports";

export const REPORTS = {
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
