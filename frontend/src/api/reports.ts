/** The reports (T089, R048). What stands in them and in which columns the server says, so that a further one needs nothing here. */
import { asked as period, type Months } from "../range";
import { download, once, query } from "./call";

export interface ReportHead {
  id: string;
  name: string;
  /** What a row is. */
  one: string;
  /** The page that its figures are those of. */
  page: string;
  /** How many rows it has in these months. */
  rows: number;
}
/** One that stands by itself, with the ready-made views that belong to it. Each is asked for as a report of its own. */
export interface ReportOfPlan extends ReportHead {
  views: ReportHead[];
}
export interface Reports {
  revision: number;
  months: string[];
  reports: ReportOfPlan[];
}
export interface ReportColumn {
  id: string;
  head: string;
  /** A `date` can also be a word, such as “as soon as possible”. A `month` is its first day. */
  kind: "text" | "number" | "date" | "month";
  width: number;
  means: string;
  hidden: boolean;
  /** Some rows say something in small letters under this one (`under` of the row): `{}` is what they say. */
  under?: { says: string; means: string };
}
export interface ReportFilter {
  /** Its name in the address, and that of its column. */
  id: string;
  label: string;
  /** What stands there while it is off. */
  all: string;
  /** By who asks for the material (`asks`), and not by a column. */
  asks: boolean;
}
/** `null`: nobody knows it. Empty: the row does not have it. */
export type Cell = string | number | null;
export interface ReportRow {
  key: string | number;
  /** The key of what it leads to. */
  opens: string;
  /** In the order of the columns. */
  cells: Cell[];
  /** Places in `asks` of the report. */
  asks: number[];
  /** By the column, what stands under its cell. The file has it in a column beside that one. */
  under?: Record<string, string | number>;
}
export interface Report {
  revision: number;
  months: string[];
  id: string;
  /** The report that it is a ready-made view of, or nothing. */
  of: string;
  name: string;
  one: string;
  page: string;
  noun: { one: string; other: string };
  opens: "material" | "supplier" | "order" | "action";
  /** It looks at one month end, which can be chosen (R052). */
  ends: boolean;
  /** It opens under the headings of the first of its groups, or under none. */
  grouped: boolean;
  columns: ReportColumn[];
  filters: ReportFilter[];
  /** By which columns its rows can stand under headings, and in which order those follow each other. */
  groups: { id: string; label: string; turn: string[] }[];
  asks: { group: string; sec: string }[];
  rows: ReportRow[];
}

export const reports = (revision: number, months: Months) => once<Reports>(`/api/reports?${query({ revision, ...period(months) })}`, revision);
/** `end`: the month whose end the report looks at, `2027-01`. Without one, the end that runs lowest. */
export const report = (id: string, revision: number, months: Months, end?: string) => once<Report>(`/api/reports/${encodeURIComponent(id)}?${query({ revision, ...period(months), end })}`, revision);

/** The keys of the rows and the ids of the columns as they stand on the page. */
export const reportExcel = (of: Report, { months, ...asked }: { months: Months; end?: string; rows: ReportRow["key"][]; columns: string[]; group: string | null; shown: string }) =>
  download(`/api/reports/${encodeURIComponent(of.id)}.xlsx`, { revision: of.revision, ...period(months), ...asked }, `Nexus ${of.name}.xlsx`);
