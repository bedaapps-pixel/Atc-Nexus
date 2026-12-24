/** What the page Orders and the panel of an order ask for (T053, T054, T057). */
import { ApiError, download, forget, get, once, query, read, send } from "./call";

/** The one thing an order waits for next (R020). */
export type Step = "ready" | "buy" | "confirm" | "late" | "way" | "check" | "none";
/** The state of page 12 of the specification. It stands beside the step. */
export type State = "data" | "short" | "late" | "covered" | "ready" | "none";
/** What is asked of whoever has to answer. `start`: a part starts after the order it is made for. */
export type Kind = "check" | "start" | "buy" | "confirm" | "advance";

/** One thing that holds an order. Two with the same `key` are settled by one answer. */
export interface Held {
  /** Who has to answer: `supplier:…`, `po:…`, `transfer:…`, `buy:code|unit` or `data:fault:…`. */
  key: string;
  kind: Kind;
  /** The code. Empty: it is about the order itself, or about a part made for it. */
  material: string;
  name: string;
  supplier: string;
  qty: number | null;
  uom: string;
  /** The day the delivery is or was due, and how many days it is late on the day of the files. */
  due: string | null;
  days: number | null;
}
/** Why an order did not start, or the mark that a message was copied. It outlives the plan (R032). */
export interface Note {
  /** The number of the order, or the key of the supplier. */
  about: string;
  /** Empty for a message. */
  choice: Reason | "";
  words: string;
  by: string;
  at: string;
  version: number;
}
export type Reason = "waits" | "started" | "postponed" | "dropped" | "other" | "back";

export interface OrderRow {
  /** Its row in the file: it holds inside one revision only. The address takes `ref`. */
  n: number;
  ref: string;
  start: string | null;
  /** Its Start has come: on the day of the files, or before it. */
  passed: boolean;
  product: string;
  sec: string;
  group: string;
  qty: number | null;
  uom: string;
  /** In Odoo. */
  state: string;
  soLine: string;
  /** Where the SEC item comes from. Empty: it has none. */
  secFrom: "direct" | "sales_line" | "ambiguous" | "";
  step: Step;
  status: State;
  /** Why it is to check, asks for no material, or has no day. A name of `WHY`. */
  why: string;
  /** The day it can start. None: nobody can promise one. */
  ready: string | null;
  lateDays: number | null;
  /** The order it makes a part for. */
  parentN: number | null;
  held: Held[];
  /** The key of the one answer that lets it start (R024). Empty: there is no such one. */
  alone: string;
  note: Note | null;
}
export interface Orders {
  revision: number;
  months: number;
  steps: Record<Step, number>;
  rows: OrderRow[];
}

export interface Todo {
  /** `hold`: ask quality before buying. */
  kind: Kind | "hold";
  key: string;
  material: string;
  name: string;
  qty: number | null;
  uom: string;
  /** How much of it is on quality hold. */
  held: number | null;
  /** The day it has to arrive. None: that day has passed, so as soon as possible. */
  by: string | null;
  supplier: string;
  delivery: { po: string; transfer: string; row: number; due: string | null } | null;
  /** How many days it is late. */
  days: number | null;
  /** More than 60 days late: is it still coming (R029)? */
  still: boolean;
}
export interface Check {
  /** A name of `WHY`. */
  cause: string;
  /** Which file, a name of `ROLE`, and its row. */
  file: string;
  row: number | null;
  deliveries: number | null;
  stockReport: number | null;
  /** What to do in Odoo, in one sentence. */
  next: string;
}
/** One component. What is not known is empty, and never 0. */
export interface OrderLine {
  code: string;
  name: string;
  uom: string;
  /** The order that makes the part it belongs to. Empty: it is a component of this order. */
  via: string;
  need: number | null;
  stock: number | null;
  overdue: number | null;
  dated: number | null;
  /** How much of `dated` comes after the start. */
  late: number | null;
  missing: number | null;
  /** The day the last of it can be used. */
  last: string | null;
  check: Check | null;
}
export interface OrderDetail {
  order: OrderRow;
  step: Step;
  todo: Todo[];
  lines: OrderLine[];
  parts: { n: number; ref: string; step: Step }[];
  partOf: { n: number; ref: string } | null;
  note: Note | null;
}

/** Others write reasons too, so it is asked for again after two minutes. */
const FRESH = 120_000;

export const orders = (revision: number, months: number) => once<Orders>(`/api/orders?${query({ revision, months })}`, revision, FRESH);
/** The orders that ask for one code, also through a part. Only this filter asks the server: an order has many components. */
export const ordersWith = (material: string, revision: number, months: number) =>
  once<Orders>(`/api/orders?${query({ revision, months, material })}`, revision, FRESH);
export const order = (n: number, revision: number) => get<OrderDetail>(`/api/orders/${n}?revision=${revision}`);

/**
 * One reason for one order or for many. It is refused as a whole (`changed`) when one of them was changed by somebody
 * else meanwhile: `noteThere` says which. The list is asked for again afterwards; call `again()` of the page.
 */
export async function writeReason(of: { ref: string; version: number }[], choice: Reason, words = ""): Promise<Note[]> {
  try {
    return (await read<{ notes: Note[] }>(await send("/api/notes/reasons", { orders: of, choice, words }))).notes;
  } finally {
    forget("/api/orders");
  }
}
/** The version to send with the first note of an order or a supplier is 0. */
export const versionOf = (note: Note | null) => note?.version ?? 0;
/** After a refusal with `changed`: what stands there now. */
export const noteThere = (e: ApiError): Note | undefined => (e.body as { note?: Note }).note;

export const ordersExcel = (revision: number, months: number, view: string, rows: number[], shown: string) =>
  download("/api/orders.xlsx", { revision, months, view, rows, shown }, "Nexus orders.xlsx");
/** Without a group all of them. An empty one: the orders that have none. */
export const readinessExcel = (revision: number, months: number, group?: string) =>
  download("/api/orders.xlsx", { revision, months, view: "readiness", ...(group === undefined ? {} : { group }) }, "Nexus readiness.xlsx");
