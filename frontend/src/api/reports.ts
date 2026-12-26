/** The reports (T089, R048). What stands in them and in which columns the server says, so that a further one needs nothing here. */
import { asked as period, type Months } from "../range";
import { download, get, once, query } from "./call";

export interface ReportHead {
  id: string;
  name: string;
  /** What a row is. */
  one: string;
  whom: string;
  /** The page that its figures are those of. */
  page: string;
  /** How many rows it has in these months. */
  rows: number;
  /** It has more rows than a browser takes, and gives them out in parts (`Report.long`). */
  long: boolean;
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
  /** Its rows can be put in the order of this one. */
  sorts: boolean;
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
  /** Where its quantity comes from, each delivery by itself. */
  detail?: Share[];
}
/** A part of what an order needs. What the files do not say is `null`, and so is the day on which a late one can be used. */
export interface Share {
  from: "stock" | "late" | "dated" | "nothing";
  qty: number;
  /** From here on of a delivery alone. */
  po?: string | null;
  supplier?: string | null;
  transfer?: string | null;
  /** In the file of the deliveries. */
  row?: number;
  due?: string | null;
  usable?: string | null;
}
/** What the page of a long report asks for: the server searches, filters, sorts and groups it. */
export interface Ask {
  q: string;
  by: string;
  /** The ids of the columns, the first first, with a `-` before one whose largest comes first. */
  sort: string;
  page: number;
  /** By the id of the filter. */
  chosen: Record<string, string>;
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
  /** `null`: all of its rows are here. Else one part of them, and what the page cannot count itself. */
  long: {
    size: number;
    /** Of all the parts. */
    total: number;
    /** By the filter, what can be chosen. */
    choices: Record<string, string[]>;
    /** By the name of the heading, how many rows stand under it in all. */
    groups: Record<string, number>;
    /** What is not among the rows. */
    said: string;
  } | null;
}
/** As it is sent: each text once in `texts`, and in its place the number of it there. In a column of numbers a number is itself. */
export interface Packed extends Omit<Report, "rows"> {
  texts: string[];
  rows: (Omit<ReportRow, "opens" | "asks"> & { opens: number; asks?: number[] })[];
}
export function unpacked({ texts, ...of }: Packed): Report {
  const said = of.columns.map((c) => c.kind !== "number");
  return { ...of, rows: of.rows.map((r) => ({ ...r, opens: texts[r.opens]!, asks: r.asks ?? [], cells: r.cells.map((v, i) => (said[i] && typeof v === "number" ? texts[v]! : v)) })) };
}

export const reports = (revision: number, months: Months) => once<Reports>(`/api/reports?${query({ revision, ...period(months) })}`, revision);
/** `packed`: see `Packed`; a page that does not say it gets the texts in their places. `end`: the month whose end the report looks at, `2027-01`. Without one, the end that runs lowest. `ask`: of a long one. */
export async function report(id: string, revision: number, months: Months, end?: string, ask?: Ask): Promise<Report> {
  const { chosen, page, ...said } = ask ?? {};
  const asked = query({ ...chosen, ...said, page: page === 1 ? undefined : page });
  const url = `/api/reports/${encodeURIComponent(id)}?${query({ revision, ...period(months), end, packed: 1 })}`;
  // What is typed letter by letter is not kept.
  return unpacked(await (asked ? get<Packed>(`${url}&${asked}`) : once<Packed>(url, revision)));
}

type Shown = { months: Months; end?: string; columns: string[]; shown: string };
const file = (of: Report, { months, ...asked }: Shown & object) => download(`/api/reports/${encodeURIComponent(of.id)}.xlsx`, { revision: of.revision, ...period(months), ...asked }, `Nexus ${of.name}.xlsx`);
/** The keys of the rows and the ids of the columns as they stand on the page. */
export const reportExcel = (of: Report, asked: Shown & { rows: ReportRow["key"][]; group: string | null }) => file(of, asked);
/** Of a long one the page does not have the rows, so it says how it asked for them. */
export const longExcel = (of: Report, { chosen, q, by, sort }: Ask, asked: Shown) => file(of, { ...asked, ask: { ...chosen, q, by, sort } } as Shown);
