/** The address of every page, with what can be chosen there. A link is made here, and the page reads the same names. */
import type { State } from "./api/orders";
import { isOn, type Switch } from "./switches";
import type { START } from "./words/orders";

export interface OrdersAt {
  /** `all` when it is left out, else a name of `VIEWS` in words/orders: a state of page 12. */
  view?: State | "all";
  months?: number;
  q?: string;
  start?: keyof typeof START;
  /** The `key` of an answer, and only those it frees. */
  held?: string;
  alone?: boolean;
  /** Inside Data Issue: only those that wait for a confirmed date. */
  unconfirmed?: boolean;
  /** `-`: the orders without a product group. */
  group?: string;
  /** A component, asked of the server. */
  material?: string;
  /** The `ref` of the order whose panel is open, and the part of it to begin at: a kind of `TODO`. */
  open?: string;
  part?: string;
}
export interface BuyingAt {
  view?: "calls" | "buy" | "hold";
  months?: number;
  q?: string;
  origin?: string;
  /** The key of a supplier, or `code|unit`. */
  open?: string;
  part?: string;
}

const address = (page: string, of: object) => {
  const said = Object.entries(of).flatMap(([k, v]): [string, string][] => (v === undefined || v === "" || v === false ? [] : [[k, v === true ? "1" : String(v)]]));
  return said.length ? `${page}?${new URLSearchParams(said)}` : page;
};

export const to = {
  overview: (of: { months?: number; group?: string } = {}) => address("/overview", of),
  orders: (of: OrdersAt = {}) => address("/orders", of),
  /** One order, in the list of all of them. */
  order: (ref: string, months?: number) => address("/orders", { view: "all", months, open: ref }),
  buying: (of: BuyingAt = {}) => address("/buying", of),
  supplier: (key: string, months?: number) => address("/buying", { months, open: key }),
  material: (of: { code: string; uom: string }, months?: number) => address("/materials", { view: "all", months, open: `${of.code}|${of.uom}` }),
  data: () => "/data",
};

const BEHIND: Record<string, Switch> = { "/overview": "overview", "/orders": "orders", "/buying": "buying" };
/** Whether the page of an address is released. A link to one that is not is not shown. */
export function isOpen(href: string): boolean {
  const what = BEHIND[href.split("?")[0]!];
  return !what || isOn(what);
}
