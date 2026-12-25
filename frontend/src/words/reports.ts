/** The words of Reports. What a report is called, its columns and its filters the server says (planning/reports.py). */
export const REPORTS = {
  failed: "The report could not be read",
  search: "Search the report",
  placeholder: "Any word in a row",
  group: "Rows under headings",
  noGroup: "Not grouped",
  notKnown: "Not known",
  none: "Nothing stands in this report in these months",
  noneFits: "No row fits",
  /** At the foot of the list. */
  means: (one: string, page: string) => `${one}. Every figure is the one of ${page}. What you see is what Excel gets.`,
};
