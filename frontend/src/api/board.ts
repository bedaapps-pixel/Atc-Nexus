/** What the two views of Overview ask for (T129): every order in a few numbers, and what each week brings. */
import { asked, type Months } from "../range";
import { once, query, untilJudged } from "./call";
import type { Kind, OrderRow, State } from "./orders";

/** Who can answer. A fault in the files is no answer of anybody (R024). */
export interface Who {
  /** `supplier:…`, `po:…`, `transfer:…` or `buy:code|unit`. */
  key: string;
  /** What is asked in these months. */
  kinds: Exclude<Kind, "check" | "start">[];
  /** Empty: the file names none, or something has to be bought. */
  supplier: string;
  /** What has to be bought. `here`: Procurement has a row of it in these months. It has none where only a part that starts in others lacks it. */
  material: { code: string; uom: string; name: string; here: boolean } | null;
}
/** A week as page 11 cuts the months. `first` is none for the first one: all that is from before the others. */
export interface Week {
  first: string | null;
  last: string;
}
/** Every order of the period, in columns: place `i` of each belongs to one order. The earliest Start first, those without one last. */
export interface Placed {
  n: number[];
  /** Of its Start, in `weeks`. −1: it has none. */
  week: number[];
  /** By the end of which week all its material is there. −1: not in these months, or nobody can say. */
  ready: number[];
  /** In `states`, `groups` and `sets`. */
  state: number[];
  group: number[];
  waits: number[];
  /** 1: something in the files has to be put right too. */
  fault: number[];
  /** 1: a Data Issue that waits for the new date of a late delivery. */
  unconfirmed: number[];
}
export interface Board {
  revision: number;
  cutoff: string;
  weeks: Week[];
  states: State[];
  /** Empty, and last: the orders without one. */
  groups: string[];
  answers: Who[];
  /** Whom orders wait for: places in `answers`. Each set of them once. */
  sets: number[][];
  orders: Placed;
  /** So many of them, the first ones, had their Start by the day of the files. */
  passed: number;
  /** The plans that are kept, the one in use last: Ready Now by product group. None for a range that begins later. */
  plans: { cutoff: string; ready: Record<string, number> }[];
  /** Others of them are still judged with the list of excluded materials of now, and are not among `plans` yet. */
  pending: boolean;
}
export interface Weeks {
  revision: number;
  weeks: Week[];
  /** Delivery lines that can be used in each week. */
  deliveries: number[];
  /** Those that are late: they have no week. */
  late: number;
  /** Materials below zero at the end of each week, as Material Explorer has them. None: from before the files. */
  below: (number | null)[];
  /** Those of them that were not below zero a week before. */
  fresh: (number | null)[];
  /** By day in one month (`near`): where each order of the board stands among the days, in its turn there. A Start after them is one more than the last. */
  orders?: Pick<Placed, "week" | "ready">;
}
export interface OneWeek {
  revision: number;
  /** The first forty of each, and how many there are. */
  deliveries: { count: number; rows: { n: number; code: string; uom: string; name: string; supplier: string; usable: string; qty: number | null; asked: boolean }[] };
  below: { count: number; rows: { code: string; uom: string; name: string; closing: number; fresh: boolean }[] };
}

/** The reasons in the lists are written by other people too. The rest changes with the plan alone, and then all is asked again. */
const FRESH = 120_000;
export const board = (revision: number, months: Months) => untilJudged<Board>(`/api/overview/board?${query({ revision, ...asked(months) })}`, revision, (said) => said.pending);
/** `near`: one of the months, 2027-02, by day in place of all of them by week. */
export const weeks = (revision: number, months: Months, near?: string) => once<Weeks>(`/api/overview/weeks?${query({ revision, ...asked(months), near })}`, revision);
export const week = (revision: number, months: Months, at: number, near?: string) => once<OneWeek>(`/api/overview/week?${query({ revision, ...asked(months), at, near })}`, revision);
/** Some orders by their `n`, sixty at most, as MO Readiness lists them. */
export const ordersNamed = (revision: number, n: number[]) => once<{ rows: OrderRow[] }>(`/api/overview/orders?${query({ revision, n: n.join(",") })}`, revision, FRESH);
