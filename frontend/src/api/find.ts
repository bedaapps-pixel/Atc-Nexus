/** What Ctrl and K finds on the server (T066). The materials that orders ask for are found by the page itself. */
import { get, query } from "./call";
import type { State } from "./orders";

/** All that fit, and the first eight of them: what was typed whole stands first. */
export interface Some<T> {
  total: number;
  rows: T[];
}
/** Orders that bear one name. */
export interface Named {
  name: string;
  /** Those that start within twelve months, or have no Start. */
  orders: number;
  later: number;
  /** The shortest period in which MO Readiness shows them. None: they all start later than twelve months. */
  months: number | null;
}
export interface Source {
  /** As Procurement calls it: `supplier:…`, `po:…` or `transfer:…`. */
  key: string;
  supplier: string;
  /** The shortest period in which Procurement asks something of them. None: there is nothing to ask. */
  months: number | null;
  /** What they bring, one that an order asks for first. None: Nexus has no list with it. */
  material: { code: string; uom: string; asked: boolean } | null;
  /** How many materials that is. */
  materials: number;
}
export interface Found {
  revision: number;
  orders: Some<{ ref: string; sec: string; status: State }>;
  salesLines: Some<Named>;
  secs: Some<Named>;
  purchaseOrders: Some<Source & { po: string }>;
  suppliers: Some<Source>;
  /** In stock, and no open order asks for it (p17). */
  idle: Some<{ code: string; uom: string; name: string; onHand: number | null; held: number | null; excluded: boolean }>;
}
/** From this many letters on. */
export const LEAST = 2;
export const find = (q: string, revision: number) => get<Found>(`/api/find?${query({ q, revision })}`);
