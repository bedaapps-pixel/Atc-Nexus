/** When each thing an order waits for is there: the marks on the strips of MO Readiness (T140). */
import { once, query } from "./call";
import type { Kind } from "./orders";

/** One thing on the strip of an order: what holds it (`Held` of the list, by its kind), or a delivery that serves it and holds nothing. */
export interface Mark {
  kind: Kind | "comes";
  /** Empty: it is about the order itself, or about a part made for it. */
  code: string;
  name: string;
  uom: string;
  qty: number | null;
  /** The first day it can be used. None: nobody knows one. */
  day: string | null;
  /** It comes after the Start of the order (R022), or of the part that waits for it (R023). */
  late: boolean;
  /** The day the supplier named, also when it has passed. */
  due: string | null;
  supplier: string;
}
export interface Arrivals {
  revision: number;
  /** Every order that has a mark. By day, and what has none last. */
  rows: { n: number; marks: Mark[] }[];
}
export const arrivals = (revision: number) => once<Arrivals>(`/api/orders/arrivals?${query({ revision })}`, revision);
