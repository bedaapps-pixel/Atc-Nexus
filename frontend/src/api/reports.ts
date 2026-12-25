/** The reports (T089, R048). What stands in them and in which columns the server says, so that a further one needs nothing here. */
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
export interface Reports {
  revision: number;
  months: string[];
  reports: ReportHead[];
}
export interface ReportColumn {
  id: string;
  head: string;
  /** A `date` can also be a word, such as “as soon as possible”. */
  kind: "text" | "number" | "date";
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
  name: string;
  one: string;
  page: string;
  noun: { one: string; other: string };
  opens: "material" | "supplier" | "order";
  columns: ReportColumn[];
  filters: ReportFilter[];
  /** By which columns its rows can stand under headings, and in which order those follow each other. It opens under the first. */
  groups: { id: string; label: string; turn: string[] }[];
  asks: { group: string; sec: string }[];
  rows: ReportRow[];
}

export const reports = (revision: number, months: number) => once<Reports>(`/api/reports?${query({ revision, months })}`, revision);
export const report = (id: string, revision: number, months: number) => once<Report>(`/api/reports/${encodeURIComponent(id)}?${query({ revision, months })}`, revision);

/** The keys of the rows and the ids of the columns as they stand on the page. */
export const reportExcel = (of: Report, asked: { months: number; rows: ReportRow["key"][]; columns: string[]; group: string | null; shown: string }) =>
  download(`/api/reports/${encodeURIComponent(of.id)}.xlsx`, { revision: of.revision, ...asked }, `Nexus ${of.name}.xlsx`);
