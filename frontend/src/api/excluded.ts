/** The list of excluded materials (T084; R042 to R044): one for all, of whole codes. No other page names them. */
import { ApiError, download, get, query, read, send } from "./call";
import type { Data } from "./data";
import type { Change } from "./hands";
import type { State } from "./orders";

/** A whole code with its unit. */
export interface Key {
  code: string;
  uom: string;
}
export interface ExcludedRow extends Key {
  /** Empty: the files of the plan in use do not have it. */
  name: string;
  category: string;
  why: string;
  by: string;
  at: string;
  /** Whether open orders ask for it, it is only in stock, or the files of this plan do not have it. */
  there: "asked" | "idle" | "gone";
  /** How many orders it would hold in the first `months`. None: that is not known. */
  orders: number | null;
}
export interface ExcludedList {
  /** Every change is sent with the one that was read. */
  version: number;
  months: number;
  /** What was excluded last stands first. */
  rows: ExcludedRow[];
  /** Codes that came with the plan in use and begin like one of these. They count: only a person adds to the list. */
  alike: (Key & { name: string })[];
  /** Of the materials of the plan, for the search. */
  categories: string[];
}
export interface ToExclude extends Key {
  name: string;
  category: string;
  /** How many orders wait for it. None: that is not known. */
  orders: number | null;
  /** It is on the list. */
  excluded: boolean;
}
export interface FoundToExclude {
  /** All that fit. `rows` has the first 500: those that begin so before those that only name it. */
  total: number;
  rows: ToExclude[];
}
/** An order that would stand in another state. */
export interface Moved extends Pick<Change, "n" | "ref" | "sec" | "start"> {
  before: State;
  after: State;
}
/** Before it is saved, of every order of the plan, whenever it starts: how many orders wait for one of them now, how many of these nothing else holds, and every order that changes. */
export interface Look {
  held: number;
  freed: number;
  /** In their turn. Also one that waits for none of them today, and only counts on a delivery of theirs. */
  moved: Moved[];
}
/** In one go. */
export const MOST = 500;
export const WHY_MOST = 300;

export const list = () => get<ExcludedList>("/api/excluded");
export const find = (text: string, category: string) => get<FoundToExclude>(`/api/excluded/find?${query({ text, category })}`);
const keys = (codes: Key[]) => codes.map(({ code, uom }) => ({ code, uom }));
const post = async <T>(url: string, body: object) => read<T>(await send(url, body));
export const look = (codes: Key[]) => post<Look>("/api/excluded/look", { codes: keys(codes) });
/** `plan`: the one whose orders were named before the press. For another one the server refuses, and they are named again. */
export const exclude = (codes: Key[], why: string, version: number, { revision, written }: Pick<Data, "revision" | "written">) =>
  post<ExcludedList>("/api/excluded", { codes: keys(codes), why, version, revision, written });
export const countAgain = (codes: Key[], version: number) => post<ExcludedList>("/api/excluded/back", { codes: keys(codes), version });
/** After a refusal with `changed`: the list as it is now. */
export const listThere = (e: ApiError): ExcludedList | undefined => (e.body as { list?: ExcludedList }).list;
/** `text`: only those that say it in their code, description or reason, or whose name of the person does. */
export const excludedExcel = (revision: number, text: string) => download("/api/excluded.xlsx", { revision, text }, "Nexus Excluded Materials.xlsx");
