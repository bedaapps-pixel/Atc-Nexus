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
  means: (one: string, page: string, figures = "") => `${one}. ${figures || `Every figure is the one of ${page}`}. What you see is what Excel gets.`,
  /** The same of one that is given out in parts. */
  partMeans: (one: string, page: string) => `${one}. Every figure is the one of ${page}. Excel gets the rows of every page.`,
  /** On paper, where a part of the rows stands. */
  part: (first: string, last: string, total: string) => `rows ${first} to ${last} of ${total}`,
};

/** Of a report that somebody had Ask AI set up for themselves (T152), or build, and of what a Super Admin shows to everyone (T153). */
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
  goneMeans: { built: "It is under “Removed”, as it was built.", nexus: "Its rows stay on their page, and your colleagues still have the report.", both: "Each is under “Removed”, as you had it." },
  said: "What the colours, the order and the choice of rows are",
  shows: (only: string) => `Shows only: ${only}`,
  /** Of a report that was built: what it was asked for, which nobody else would know. */
  asks: (rows: string) => `Holds only: ${rows}`,
  sorted: (by: string) => `Order: ${by}`,
  /** The rows stand under headings, which follow each other as Nexus has them. */
  sortedUnder: (by: string) => `Order under each heading: ${by}`,
  over: "Figures and charts over the table",
  empty: "Nothing here with these choices",
  overFailed: "They could not be worked out",
  more: (n: string, one: boolean) => `and ${n} more ${one ? "unit" : "units"}`,
  /** Under a figure or a chart that counts the rows of another report. */
  from: (report: string) => `From ${report}`,
  /** Chosen on the page, and not a word of those rows. */
  apart: (names: string[]) => `Not counted in: ${names.join(", ")}`,

  /** A report that was built, in the list and over it. */
  yours: "Your report",
  mine: "Yours",
  you: "You",
  all: "Everyone",
  builtMeans: "Built with Ask AI. Every figure is worked out by Nexus.",
  /** Its rows, where they are more than a page takes. */
  first: (n: string, all: string) => `The first ${n} of ${all} rows. Filter it with Ask AI to have the others.`,
  build: "New report",
  buildMeans: "Say in your own words what a row is and what stands over it. Ask AI builds it in front of you.",
  /** What stands in the box of Ask AI then, to be gone on with. */
  begins: "Build a new report: ",
  notThere: "This report is not there",
  notThereMeans: "Whoever had it built has it for themselves alone, or it was taken back from everyone.",
  toAll: "All reports",

  /** For everyone. */
  forAll: "For everyone",
  onlyMe: "Only me",
  offAll: "Off for everyone",
  backAll: "Back for everyone",
  markAll: "Set up for everyone",
  setUp: (who: string, day: string) => `Set up for everyone${who ? ` by ${who}` : ""} on ${day}`,
  setUpMeans: "Everybody sees it like this. The figures are those of Nexus.",
  /** They have one of their own in its place. */
  instead: (who: string) => `Only you see it like this. For everyone else it is as ${who || "a Super Admin"} set it up.`,
  asAll: "As everyone has it",
  asAllMeans: (who: string) => `The report as ${who || "a Super Admin"} set it up for everyone. Undo brings yours back.`,
  offForAll: "This report is off the list of everyone",
  kept: "You brought it back for yourself. The others do not see it in their list.",
  nouns: {
    figure: { one: "figure", other: "figures" }, chart: { one: "chart", other: "charts" }, bars: { one: "column with bars", other: "columns with bars" }, row: { one: "row", other: "rows" },
  },
  sees: (name: string, what: string[]) => `Everybody who opens ${name} sees it as you do now${what.length ? `: ${what.join("; ")}` : ""}.`,
  /** Asked before each press that counts for everyone. */
  sure: {
    show: {
      title: () => "Show this report to everyone like this?", yes: "Show everyone", no: "Only me",
      means: (built: boolean, already: boolean) => [
        already && "It takes the place of what is set up for everyone now. If somebody else set that up, they keep it for themselves.",
        "No figure changes. Whoever changed it for themselves keeps their own. What you hid, moved or sorted by hand stays yours alone.",
        built ? "“Only me” takes it back." : "“Original” brings back the report as Nexus has it.",
      ].filter(Boolean).join(" "),
    },
    "only-me": {
      title: (name: string) => `Take ${name} back from everyone?`, yes: "Only me", no: "Leave it",
      means: (built: boolean) => `You keep it as it is. ${built ? "Nobody else has it any more, but who had it changed for themselves." : "Everybody else sees it as Nexus has it."}`,
    },
    remove: {
      title: (name: string) => `Take ${name} off the list of everyone?`, yes: "Take it off", no: "Leave it",
      means: () => "Nothing is deleted. Links, views and tasks still open it, and everybody can bring it back for themselves.",
    },
    back: { title: (name: string) => `Bring ${name} back for everyone?`, yes: "Bring it back", no: "Leave it", means: () => "It stands in the list of everybody again." },
  },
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
