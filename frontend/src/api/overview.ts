/** What the page Overview asks for (T056): the counts of page 17. Each one is the number of rows of the list it opens. */
import { asked, type Months } from "../range";
import type { Action, Origin } from "./buying";
import { once, query } from "./call";
import type { ToDo } from "./materials";
import type { State } from "./orders";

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
  /** As in Shortage Analysis. None: totals to verify, or a fault in its data. */
  actions: { kind: ToDo; qty: number | null }[];
  /** The orders it affects, each once: the one number of every page (R035). */
  orders: number;
  /** The earliest Start of those. */
  first: string;
  /** What was taken off its need, written twice. Left out: nothing was. */
  off?: number;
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
  /** The orders that count on one of those lines, also through a part. Who only wants an earlier day of him is not among them. */
  ordersForLate: number;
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
  pairs: Record<Action, number>;
  /** Of `pairs.late`: those that an order of these months needs. The others are asked about all the same (R027). */
  needed: number;
  /** Of `pairs.late` too: those with a fault, of which nobody knows how much is needed. */
  unsure: number;
  readiness: Readiness[];
  /** The same orders by the month they start in, one for each of `months.orders`; the first holds those from before the files too. Without a Start: in none. A state that no order of the month has is left out. */
  starts: Partial<Record<State, number>>[];
  /** How many pairs of material and unit are below zero at the end of each of `months.materials`. */
  below: number[];
  /** By how many orders they affect, then by the earliest need. */
  critical: First<Critical>;
  /** Suppliers with a late delivery: by their late lines, then by the oldest. */
  suppliers: First<LateSupplier>;
}

/** `all`: every critical material, in place of the first ten. */
export const overview = (revision: number, months: Months, all = false, fresh = 120_000) =>
  once<Overview>(`/api/overview?${query({ revision, ...asked(months), critical: all ? "all" : undefined })}`, revision, fresh);
