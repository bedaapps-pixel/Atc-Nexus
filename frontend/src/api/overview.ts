/** What the page Overview asks for (T056): the counts of page 17. Each one is the number of rows of the list it opens. */
import type { Origin } from "./buying";
import { once, query } from "./call";
import type { State } from "./orders";

/** The actions of page 14, as Procurement names them. */
export type Do = "purchase" | "expedite" | "late" | "hold" | "verify";
export interface Readiness {
  /** Empty: the orders without one, which stand last. */
  group: string;
  state: State;
  orders: number;
  /** Of a Data Issue: those that count on a late delivery without a confirmed date (C24). */
  unconfirmed: number;
}
export interface Critical {
  n: number;
  code: string;
  uom: string;
  name: string;
  /** The quantity is the one of Materials. None: there is no quantity to act on. */
  actions: { kind: Do; qty: number | null }[];
  /** The orders that lack some of it, get some of it after their Start, or count on a late delivery of it. */
  orders: number;
  /** The earliest Start of those. */
  first: string;
}
export interface LateSupplier {
  /** `supplier:…`, or `po:…` and `transfer:…` where the file names none. */
  key: string;
  /** “Supplier not named” where the file names none. */
  supplier: string;
  country: string;
  origin: Origin;
  /** His late receipt lines, and how many days the oldest one is late. */
  lines: number;
  oldest: number;
  /** The orders that count on one of those lines, also through a part. */
  orders: number;
}
/** The first ten, and how many there are in all. */
export interface First<Row> {
  count: number;
  rows: Row[];
}
export interface Overview {
  revision: number;
  /** The day of the files. */
  cutoff: string;
  /** The first day of each month. `orders`: what `orders` and `readiness` cover. `materials`: all the others, three when one month was asked for. */
  months: { orders: string[]; materials: string[] };
  /** `unconfirmed`: inside Data Issue, those that wait for a confirmed date. */
  orders: { all: number; ready: number; short: number; unconfirmed: number };
  /** Pairs of material and unit under each action of page 14. One pair can stand under several. */
  pairs: Record<Do, number>;
  /** Of `pairs.late`: those that Materials does not name, since no open order asks for them or their data has a fault. */
  beside: number;
  readiness: Readiness[];
  /** By how many orders they affect, then by the earliest need. */
  critical: First<Critical>;
  /** Suppliers with a late delivery: by their late lines, then by the oldest. */
  suppliers: First<LateSupplier>;
}

export const overview = (revision: number, months: number) => once<Overview>(`/api/overview?${query({ revision, months })}`, revision, 120_000);
