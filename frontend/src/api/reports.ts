/** The reports (T089, R048). What stands in them and in which columns the server says, so that a further one needs nothing here. */
import type { Kind } from "../dashboard";
import { asked as period, type Months } from "../range";
import type { Cell as Value, Shown as OnCard } from "./dashboard";
import { download, get, once, query, read, send } from "./call";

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
/** As the list has it for this person. `rows`: null as long as nobody counted them, as those of one that was built. */
export type ReportListed = Omit<ReportOfPlan, "rows"> & { rows: number | null };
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
  /** By the column the colour of its cell, and that of the whole row under an empty name (`Look.rules`). */
  tones?: Partial<Record<string, Tone>>;
}
export type Tone = "red" | "amber" | "green";
/** What stands over the table, and in its cells, where the person had Ask AI set the report up (T152). */
export interface Look {
  /** What Nexus calls the report. */
  name: string;
  /** Of all its rows. */
  over: Over;
  /** What each colour means, in words. */
  rules: { id: string; tone: Tone; says: string }[];
  /** By the column and the unit what a full bar is. An empty unit: it has none. */
  bars: Record<string, Record<string, number>>;
  /** Which rows are here, in words. Empty: all of them. */
  only: string;
  /** Of one that somebody had built: which rows of its table it holds, in words. Empty: all of them. */
  asks: string;
  /** In which order they come. Empty: in that of Nexus. */
  sorted: string;
  /** The same, by the columns: their heads can change, and the order stays. */
  sort: { id: string; desc: boolean }[];
  /** The column under whose words they stand, or a dash for none. Empty: as Nexus has them. */
  group: string;
  /** Of a long report: what stands over it, to be asked for once its table is there. `over` is empty then. */
  later?: { figures: Head[]; charts: (Head & { kind: Kind })[] };
  /** Of one that somebody had built, with more rows than a page takes: how many there are. The first of them are here. */
  first?: number;
}
/** What is known of a figure or a chart before it is worked out. `from`: whose rows it counts in place of those of the report, and `apart`: what is chosen on the page and says nothing of those. */
interface Head { id: string; title: string; about: string; from?: string; apart?: string[]; /** The id of those rows. */ table?: string }
/** Why this plan has none. `waits`: only for now, while another large list is being read. */
interface Refused { refused: string; waits?: true }
/** One figure over the table: each unit by itself. */
export type OverFigure = Head & (Refused | { kind: "text" | "number" | "date" | "month"; values: { value: Value; unit: string }[]; /** Units that are not among them. */ more: number; without?: number });
/** `kind`: how it was asked for. */
export type OverChart = Head & { kind: Kind } & (Refused | { empty: true } | { chart: Omit<Extract<OnCard, { chart: unknown }>["chart"], "title" | "about"> });
export interface Over {
  figures: OverFigure[];
  charts: OverChart[];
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
  /** Where its figures are from, in words. Empty: they are those of that page. */
  figures?: string;
  noun: { one: string; other: string };
  /** Empty: its rows lead nowhere. */
  opens: "" | "material" | "supplier" | "order" | "action";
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
  /** Left out: it is as Nexus has it. */
  look?: Look;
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
/** What is chosen on the page of a report. A figure that counts other rows goes by it, since those are not on the page. */
export type Picks = Pick<Ask, "q" | "chosen">;
/** Which rows of a report: these, with what left them, or those of a long one that it asks for. */
export type Which = ({ rows: ReportRow[] } & Picks) | { ask: Ask };
const which = (of: Which) => ("ask" in of ? asking(of.ask) : { rows: of.rows.map((r) => r.key), q: of.q, chosen: of.chosen });
const asking = ({ chosen, q, by, sort }: Ask) => ({ ask: { ...chosen, q, by, sort } });
/** The figures and charts over a report, of the rows that its search and its filters leave. Those of all came with the report, unless it is a long one. */
export const over = async (of: Report, months: Months, end: string | undefined, rows: Which, signal: AbortSignal) =>
  read<Over>(await send(`/api/reports/${encodeURIComponent(of.id)}/over`, { revision: of.revision, ...period(months), ...(end && { end }), ...which(rows) }, { signal }));

/** How this person had Ask AI change their reports (backend/team/my_reports.py). By the id of the report. */
export interface MyReports {
  /** 0: nothing was changed yet. */
  version: number;
  names: Record<string, string>;
  lines: Record<string, string>;
  /** What `Undo` takes back there. */
  undo: Record<string, string>;
  /** The answer that did that: its key and the symbol of its steps. "" where it was a press on `Original`. */
  by: Record<string, string>;
  changed: string[];
  /** Off their list. */
  removed: string[];
  /** Those that the last request took off, and that are still off. */
  gone: string[];
  /** How many rows those have that show only some or that were built, in the months that were asked for. Only `myReports` says it. */
  rows?: Record<string, number>;
  /** Those that this person had built, the newest first, and then those of others that a Super Admin shows to everyone. */
  built: { id: string; name: string; one: string; page: string; /** Their own; else they see it as everyone does. */ own: boolean }[];
  /** Those that a Super Admin shows to everyone as they had them set up. `own`: this person has another one in its place. */
  everyone: Record<string, { who: string; at: string; own: boolean }>;
  /** Off the list of everyone, unless somebody brought it back for themselves. */
  offAll: string[];
}
/** `built`: with the rows of those that were built, which only the list of all reports says. */
export const myReports = (revision: number, months?: Months, built = false) => get<MyReports>(`/api/my-reports${months === undefined ? "" : `?${query({ revision, ...period(months), ...(built && { built: 1 }) })}`}`);
const mine = async (what: string, body: object) => read<MyReports>(await send(`/api/my-reports/${what}`, body));
/** `version`: the one that the page shows. Of another one the server says `changed`, and what stands there now. */
export const undo = (report: string, version: number) => mine("undo", { report, version });
export const original = (report: string, version: number) => mine("original", { report, version });
export const bringBack = (report: string) => mine("back", { report });
export const asEveryone = (report: string, version: number) => mine("as-everyone", { report, version });
/** Of a Super Admin, for everyone. */
export type ForAll = "show" | "only-me" | "remove" | "back";
export const forEveryone = (how: ForAll, report: string, version: number) => mine(`everyone/${how}`, { report, version });

/** `look`: which set-up of the person it is asked for, so that another one is not taken for it. `packed`: see `Packed`; a page that does not say it gets the texts in their places. `end`: the month whose end the report looks at, `2027-01`. Without one, the end that runs lowest. `ask`: of a long one. */
export async function report(id: string, revision: number, months: Months, end?: string, ask?: Ask, look?: number): Promise<Report> {
  const { chosen, page, ...said } = ask ?? {};
  const asked = query({ ...chosen, ...said, page: page === 1 ? undefined : page });
  const url = `/api/reports/${encodeURIComponent(id)}?${query({ revision, ...period(months), end, look, packed: 1 })}`;
  // What is typed letter by letter is not kept.
  return unpacked(await (asked ? get<Packed>(`${url}&${asked}`) : once<Packed>(url, revision)));
}

type Shown = { months: Months; end?: string; columns: string[]; shown: string };
const file = (of: Report, { months, ...asked }: Shown & object) => download(`/api/reports/${encodeURIComponent(of.id)}.xlsx`, { revision: of.revision, ...period(months), ...asked }, `Nexus ${of.name}.xlsx`);
/** The keys of the rows and the ids of the columns as they stand on the page. */
export const reportExcel = (of: Report, asked: Shown & Picks & { rows: ReportRow["key"][]; group: string | null }) => file(of, asked);
/** Of a long one the page does not have the rows, so it says how it asked for them. */
export const longExcel = (of: Report, ask: Ask, asked: Shown) => file(of, { ...asked, ...asking(ask) } as Shown);
