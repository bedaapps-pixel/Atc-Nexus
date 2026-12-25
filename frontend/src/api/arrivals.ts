/** When each thing an order waits for is there: the marks on the strips of MO Readiness (T140). */
import { get, query } from "./call";
import type { Kind } from "./orders";

/** One thing on the strip of an order: what holds it (`Held` of the list, by its kind), or a delivery that comes in time. */
export interface Mark {
  kind: Kind | "comes";
  /** Empty: it is about the order itself, or about a part made for it. */
  code: string;
  name: string;
  uom: string;
  qty: number | null;
  /** The first day it can be used. None: nobody knows one. */
  day: string | null;
  /** The day the supplier named, also when it has passed. */
  due: string | null;
  supplier: string;
}
export interface Arrivals {
  revision: number;
  /** Those of the orders asked for that the plan has. By day, and what has none last. */
  rows: { n: number; marks: Mark[] }[];
}
/** So many orders the server takes at once. */
export const AT_ONCE = 400;
export const arrivals = (revision: number, orders: number[]) => get<Arrivals>(`/api/orders/arrivals?${query({ revision, n: orders.join(",") })}`);
