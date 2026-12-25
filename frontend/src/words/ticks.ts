/** The words over rows that are ticked (A072). `of`: “3 orders”. */
export const TICKS = {
  excel: "Export these",
  excelMeans: "An Excel file of the ticked rows only",
  task: "One task for these",
  /** What is not in the sum, since nobody knows it. */
  unknown: (n: string) => `${n} not known`,
  none: "None",
  /** The first box of the task. */
  title: (first: string, others: string) => `Follow up ${first}${others && ` and ${others}`}`,
  /** `noun`: what the rows are, such as “more orders”. */
  others: ({ one, other }: { one: string; other: string }) => ({ one: `more ${one}`, other: `more ${other}` }),
  /** At the end of a list that is longer than the words of a task can be. */
  more: (n: string) => `and ${n} more`,
  /** What an Excel file says it holds. */
  only: (of: string, page: string) => `Only the ${of} ticked in ${page}`,
  tick: (what: string) => `Tick ${what}`,
  all: "Tick all rows",
  chosen: (n: string) => `${n} chosen`,
  clear: "Clear",
};
