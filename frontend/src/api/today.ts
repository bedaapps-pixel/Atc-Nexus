/** What the page Today asks for (T056). It has the months a plan opens with, and every link of the page carries them. */
import { once } from "./call";
import type { Named } from "./buying";
import type { State } from "./orders";

export interface Answer {
  /** Whose answer it is, as on Orders and Buying. */
  key: string;
  who: "supplier" | "buy";
  /** The supplier as Buying writes it, “Supplier not named” too, or the code of what is to be bought. */
  name: string;
  /** `oldest`: the most days late. None: nothing is late. */
  about: { materials: Named[]; oldest: number | null };
  /** `dates` and `earlier` count deliveries of a supplier; `qty` and `uom` are what to buy. The page makes the words. */
  ask: { dates: number; earlier: number; qty: number | null; uom: string | null };
  /** The orders that can start after it: due within 30 days, and later. */
  soon: number;
  later: number;
  /** The orders that need it, alone or with others. */
  wait: number;
  first: string | null;
}
export interface Readiness {
  /** Empty: the orders without one, which stand last. */
  group: string;
  state: State;
  orders: number;
  /** Of a Data Issue: those that count on a late delivery without a confirmed date (C24). */
  unconfirmed: number;
}
export interface Today {
  /** Ready orders whose Start has come, and those of them more than 30 days ago. */
  start: { ready: number; old: number };
  /** Suppliers to call, the deliveries they are asked about, how many of those orders wait for, and how many orders. */
  call: { suppliers: number; deliveries: number; waited: number; orders: number };
  /** Materials nobody has ordered in full, and orders with a fault in the files. */
  buy: number;
  check: number;
  /** The orders that wait for anything, a fault too. */
  held: number;
  answers: Answer[];
  readiness: Readiness[];
}

export const today = (revision: number) => once<Today>(`/api/today?revision=${revision}`, revision, 120_000);
