/** The dashboard a person makes (T132): what stands on it, who else sees it, and the figures of its cards. */
import type { Card, Kind, Slicer, Stands } from "../dashboard";
import { asked, type Months } from "../range";
import type { Drawn } from "./ai";
import type { By } from "./materials";
import { get, query, read, send, type ApiError } from "./call";

/** What the server holds. The whole of it is sent with the version it was read in. */
export interface Kept extends Stands {
  /** 0: nothing was kept yet. */
  version: number;
}
export interface Mine extends Kept {
  /** What stood there before each of the last answers of Ask AI that changed it, the newest last. */
  past: Stands[];
  /** Who else sees it, by number. */
  shownTo: number[];
  /** Whoever shows me theirs. */
  others: { id: number; fullName: string }[];
}
/** That of a colleague: I look at it, with my own rights. */
export interface Theirs extends Kept {
  by: { id: number; fullName: string };
}
/** A column of a list. `names`: what its words open, an order (O), a material (M) or a supplier (S). */
export interface Head {
  id: string;
  head: string;
  kind: "text" | "number" | "date" | "month";
  names: string;
  unit: string;
}
/** What nobody knows is said, and is never 0. */
export type Cell = string | number | null | { unknown: true };
export interface Figure {
  value: Cell;
  kind: Head["kind"];
  unit: string;
  beside: { head: string; value: Cell; kind: Head["kind"] }[];
  /** So many rows there are without the filters of the card. */
  of?: number;
  /** So many rows are not in it, since nobody knows theirs. */
  without?: number;
  /** The same in each plan that is kept, the one in use last. */
  trend?: { cutoff: string; value: number }[];
  /** Which rows were counted, in words. */
  about: string;
}
export interface Listed {
  columns: Head[];
  rows: Cell[][];
  /** So many there are. More than `rows`: the first of them were sent. */
  total: number;
  about: string;
}
/** What stands in one card. `notBy`: the slicers that are on and do not touch it. */
export type Shown = { notBy?: Slicer[]; table?: string; noun?: [string, string] } & (
  /** `again`: the same can be asked again in a moment. */
  | { refused: string; again?: true }
  | { empty: true }
  | { figure: Figure }
  /**
   * `parts`: its colours are parts of each label, also where the slicers left one of them. `whole`: its labels are parts
   * of one whole. `cut`: a limit left some labels out, and so many there are; 0: more than are drawn.
   * `without`: so many rows are not in it, since nobody knows their figure.
   * `ends`: under `near`, the last day of each label, which is its first.
   */
  | { chart: Omit<Drawn, "set" | "kind"> & { kind: Kind; parts?: true; whole?: true; cut?: number; without?: number; ends?: string[] } }
  | Listed
  /** The page draws it itself, of these orders. Null: of all of them. */
  | { orders: number[] | null }
  | object
);
export interface Look {
  cards: Shown[];
  /** What each slicer that was asked for (`over`) can say of these months, whatever is chosen. */
  choices: Partial<Record<Slicer, string[]>>;
}
export type Picked = Partial<Record<Slicer, string[]>>;

const post = async <T>(url: string, body: object, signal?: AbortSignal) => read<T>(await send(url, body, { signal }));
export const mine = () => get<Mine>("/api/dashboard");
export const theirs = (owner: number) => get<Theirs>(`/api/dashboard/${owner}`);
/** Refused with `changed` when another window, or Ask AI, changed it meanwhile. */
export const keep = ({ rows, slicers, version }: Kept) => post<Mine>("/api/dashboard", { rows, slicers, version });
export const show = (who: number[], version: number) => post<Mine>("/api/dashboard/show", { who, version });
/** After a refusal with `changed`: the dashboard as it is now. */
export const boardThere = (e: ApiError): Mine | undefined => (e.body as { dashboard?: Mine }).dashboard;
/** Which months the orders cover, and which the materials. */
export type Reach = Record<"orders" | "materials", Months>;
interface Asked {
  cards: { of: Card["of"]; kind: Kind }[];
  slicers?: Picked;
  over?: Slicer[];
  /** Of a list only what a small picture of it shows. */
  brief?: boolean;
  /** Some of the months in a finer cut, for the orders by their Start (A146). `from`: 2027-02. */
  near?: { from: string; months: number; by: By };
}
/** The figures of these cards, in their order. The materials cover three months where one was asked for, as on the whole first page. */
export const look = (revision: number, { orders, materials }: Reach, what: Asked, signal?: AbortSignal) =>
  post<Look>(`/api/dashboard/look?${query({ revision })}`, { ...what, ...asked(orders), materials: asked(materials).months }, signal);
