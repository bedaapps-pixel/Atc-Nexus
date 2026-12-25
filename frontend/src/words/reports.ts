/** The words of Reports. What a report is called, its columns and its filters the server says (planning/reports/). */
export const REPORTS = {
  failed: "The report could not be read",
  search: "Search the report",
  placeholder: "Any word in a row",
  group: "Rows under headings",
  noGroup: "Not grouped",
  /** The ready-made views of a report (p19), and all of its rows. */
  views: "Ready-made view",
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
};
