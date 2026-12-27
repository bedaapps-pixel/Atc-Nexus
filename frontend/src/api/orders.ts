/** What MO Readiness and the panel of an order ask for (T053, T054, T057; p12, p18). */
import { asked, REACH, type Months } from "../range";
import type { LineStatus } from "./materials";
import { ApiError, download, forget, get, once, query, read, readBefore, send } from "./call";

/** The five states of page 12 in their order, the most severe first, and `none`: no material lines. */
export type State = "data" | "short" | "late" | "covered" | "ready" | "none";
/** What is asked of whoever has to answer. `start`: a part starts after the order it is made for. */
export type Kind = "check" | "start" | "buy" | "confirm" | "advance";

/** One thing that holds an order. Two with the same `key` are settled by one answer. */
export interface Held {
  /** Who has to answer: `supplier:…`, `po:…`, `transfer:…`, `buy:code|unit` or `data:fault:…`. */
  key: string;
  kind: Kind;
  /** What is wrong in the files, with `check` and `start`. Else empty. */
  cause: Fault | "start" | "";
  /** Its row in the file of the orders. The list does not send it, and no page of it asks. */
  row?: number | null;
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
/** Why an order did not start. It outlives the plan (R032). With `back` the reason was taken back: a page shows none. */
export interface Note {
  /** Empty: the mark that a message was copied. */
  choice: Reason | "";
  words: string;
  by: string;
  at: string;
  version: number;
}
/** What a change answers: the note that stands there now. */
export interface Written extends Note {
  /** The number of the order, or the key of the supplier. */
  about: string;
}
/** The same after a refusal, where nothing may stand there yet. */
export interface There extends Omit<Written, "at"> {
  at: string | null;
}
export type Reason = "waits" | "started" | "postponed" | "not_needed" | "other" | "back";

/** What is wrong in the files, about an order or about a material. */
export type Fault = "no_start" | "no_components" | "line_unread" | "incoming_differs" | "no_stock" | "unit" | "stock_value" | "same_rank" | "no_rank";
/** Why an order has no day, or asks for nothing. */
export type Why = Fault | "uncovered" | "date_unconfirmed" | "no_material" | "zero" | "left_out" | "written_twice" | "twice_left_out";
/** What is to be put right. In place of `line_unread` it is what the component lacks first; `start`: a part starts after its order. */
export type Cause = Exclude<Fault, "line_unread"> | "start" | "no_category" | "no_code" | "no_quantity" | "no_unit";

/** What the list and the panel both say of an order. */
export interface OrderHead {
  /** Its row in the file: it holds inside one revision only. The address takes `ref`. */
  n: number;
  ref: string;
  start: string | null;
  /** The days since its Start on the day of the files: 0 on the day itself. None: it is still to come, or there is none. */
  passed: number | null;
  /** More than 30 of them: is it still needed (R028)? */
  old: boolean;
  product: string;
  sec: string;
  group: string;
  qty: number | null;
  uom: string;
  /** In Odoo. */
  state: string;
  soLine: string;
  /** Where the SEC item comes from. */
  secFrom: "direct" | "sales_line" | "ambiguous" | "unassigned";
  status: State;
  /** Of a Data Issue: it waits for the new date of a late delivery, alone or beside a fault (C24, p17). */
  unconfirmed: boolean;
  /** Why there is no day on which it can start: what holds it first. Empty: `ready` has one. */
  why: Why | "";
  /** How many of its materials, and of those of its parts, are excluded (R043). */
  leftOut: number;
  /** The orders that still ask for what was taken off this one, written twice (R046). Left out: nothing was. */
  twiceWith?: string[];
  /** The day it can start. None: nobody can promise one. */
  ready: string | null;
  /** None too when its Start has passed and stock covers it: how late it was is not known. */
  lateDays: number | null;
  /** The key of the one answer that lets it start (R024). Empty: there is no such one. */
  alone: string;
}
export interface OrderRow extends OrderHead {
  /** The order it makes a part for. That one can be outside the period, and then has no row. */
  parentN: number | null;
  /** The most severe first: what gives the order its state (p12). Empty: nothing holds it. */
  held: Held[];
  note: Note | null;
}
export interface Orders {
  revision: number;
  /** The first day of each month of the period. */
  months: string[];
  /** How many of the rows are in each state, in the order of the book. Together all of them. */
  states: Record<State, number>;
  /** How many of the Data Issues wait for a confirmed date. */
  unconfirmed: number;
  /**
   * With a search by component: the orders of the period without a Start that are not among the rows. What they ask for
   * is not kept with the plan, so nobody looked at it, nor for the orders they are made for. Without one it is 0.
   */
  notSearched: number;
  /** The earliest Start first, then by number; without a Start last (R004). */
  rows: OrderRow[];
}

export interface Todo {
  kind: Kind;
  /** Who has to answer, as in `Held`. Those with one key stand together. */
  key: string;
  material: string;
  name: string;
  qty: number | null;
  uom: string;
  /** What quality would add by a release: say it before `buy`. None: not known, or it is about no material. */
  held: number | null;
  /** The last day it may arrive on. None with `buy`, `confirm` and `advance`: it has passed, so as soon as possible. */
  by: string | null;
  /**
   * With `advance`: the day of the delivery came between the files and today, so there is nothing to bring forward. It
   * was due by today: has it left, and when does it arrive? `by` is none then.
   */
  come: boolean;
  supplier: string;
  /** `usable` is none for one that is late. */
  delivery: { transfer: string; po: string; row: number; due: string | null; usable: string | null } | null;
  /** How many days it is late. */
  days: number | null;
  /** More than 60 days late: is it still coming (R029)? */
  still: boolean;
  /** What is to be put right, with `check` and `start`. */
  check: Check | null;
}
export interface Check {
  cause: Cause;
  /** Which file, a name of `ROLE`, and its row. None: nothing stands in the file. */
  file: "orders" | "stock" | "hold";
  row: number | null;
  /** The order it stands at. Empty: it is about a material. */
  ref: string;
  /** The two quantities of `incoming_differs`. */
  deliveries: number | null;
  stockReport: number | null;
  /** What to do in Odoo: a sentence, ready to show. */
  next: string;
}
/** One component. What is not known is empty, and never 0. */
export interface OrderLine {
  /** Where it stands in the file of the orders. */
  row: number;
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
  /** Nobody can say when all of it is there, so the order has no day either. */
  noDay: boolean;
  /** It is among what holds the order: such lines stand first. The others are for “Show all materials” (p18). */
  holds: boolean;
  /** Its own state of page 12. */
  status: LineStatus;
  /** What was taken off `need`, and the order that still asks for it. Left out: nothing was. */
  off?: { qty: number; with: string }[];
  check: Check | null;
}
export interface Named {
  n: number;
  ref: string;
  sec: string;
  status: State;
  /** As in the list: inside Data Issue it waits for the new date of a late delivery. */
  unconfirmed: boolean;
}
export interface OrderDetail {
  revision: number;
  order: OrderHead;
  /** What holds the order most stands first. */
  todo: Todo[];
  /** First those that hold it, the most severe first, then the others: its own before those of its parts. */
  lines: OrderLine[];
  /** The order itself or parts of it that have no Start: what they ask for is not known here, so `lines` has none of it. */
  noStart: string[];
  /** Every order below it, on every level. */
  parts: Named[];
  partOf: Named | null;
  note: Note | null;
}

/** What a delivery gives to one component of an order or of its parts. */
export interface Give {
  /** That component, as in `OrderLine`. */
  row: number;
  /** Who has to answer for the delivery, as in `Held`. */
  key: string;
  supplier: string;
  transfer: string;
  po: string;
  due: string | null;
  /** None: it is late, and has no new day. */
  usable: string | null;
  /** How many days it is late. */
  days: number | null;
  qty: number | null;
  /** It comes too late for this order, or nobody knows when. */
  late: boolean;
  /** The order waits for it as well. Not for what is excluded, nor where the files disagree: nobody is asked then. */
  waits: boolean;
}
/** What the drawing of an order needs beside its panel. */
export interface OrderMap extends OrderDetail {
  gives: Give[];
  /** Each part, and the order it is made for: the order itself, or another part of it. */
  ties: { ref: string; to: string }[];
}

/** Others write reasons too, so it is asked for again after two minutes. */
const FRESH = 120_000;

/** The list on the line (`shortened` in backend/planning/orders.py): `held` has in turn a place in `things` and the quantity of it. */
interface Short extends Omit<Orders, "rows"> {
  things: Omit<Held, "qty">[];
  rows: (Omit<OrderRow, "held"> & { held: (number | null)[] })[];
}
/** A server from before, during a release, sends the rows as they are. */
export const wholeOrders = (said: Short | Orders): Orders => {
  if (!("things" in said)) return said;
  const { things, ...rest } = said;
  return { ...rest, rows: said.rows.map((r) => ({ ...r, held: r.held.flatMap((at, i) => (i % 2 ? [] : [{ ...things[at!]!, qty: r.held[i + 1]! }])) })) };
};
const urlOf = (of: Parameters<typeof query>[0]) => `/api/orders?${query({ ...of, short: 1 })}`;
const ask = (of: Parameters<typeof query>[0], revision: number, fresh = FRESH) => once(urlOf(of), revision, fresh, wholeOrders);
const listOf = (revision: number, months: Months) => urlOf({ revision, ...asked(months) });
export const orders = (revision: number, months: Months, fresh = FRESH) => ask({ revision, ...asked(months) }, revision, fresh);
/**
 * One order as the list has it, for a press on its number: from a list that this window has read, else by itself, since
 * the list of a whole plant takes many seconds on a slow line. Null: it is not open, or starts after all the months.
 */
export async function orderRow(ref: string, revision: number, months: Months): Promise<OrderRow | null> {
  const read = [months, REACH].map((m) => readBefore<Orders>(listOf(revision, m))).filter((list) => !!list);
  const there = (list: Orders) => list.rows.find((r) => r.ref === ref);
  for (const list of read) {
    const row = there(await list);
    if (row) return row;
  }
  return there(await ask({ revision, months: REACH, ref }, revision)) ?? null;
}
/** The orders that ask for one code, also through a part. Only this filter asks the server: an order has many components. */
export const ordersWith = (material: string, revision: number, months: Months) =>
  ask({ revision, ...asked(months), material }, revision);
export const order = (n: number, revision: number) => get<OrderDetail>(`/api/orders/${n}?revision=${revision}`);
export const orderMap = (n: number, revision: number) => get<OrderMap>(`/api/orders/${n}/map?revision=${revision}`);

/**
 * One reason for one order or for many. It is refused as a whole (`changed`) when one of them was changed by somebody
 * else meanwhile: `notesThere` says which. The list is asked for again afterwards; call `again()` of the page.
 */
export async function writeReason(of: { ref: string; version: number }[], choice: Reason, words = ""): Promise<Written[]> {
  try {
    return (await read<{ notes: Written[] }>(await send("/api/notes/reasons", { orders: of, choice, words }))).notes;
  } finally {
    forget("/api/orders");
  }
}
/** Whether an answer holds the order: the one with this `key`, and by that `kind` when one is given. Both of the same thing. */
export const holds = (r: OrderRow, key: string, kind = "") => r.held.some((h) => h.key === key && (!kind || h.kind === kind));
/** The version to send with the first note of an order or a supplier is 0. */
export const versionOf = (note: { version: number } | null) => note?.version ?? 0;
/** After a refusal with `changed`: what stands there now, for each that changed. A version of 0: nothing. */
export const notesThere = (e: ApiError): There[] => (e.body as { notes?: There[] }).notes ?? [];

export const ordersExcel = (revision: number, months: Months, view: string, rows: number[], shown: string) =>
  download("/api/orders.xlsx", { revision, ...asked(months), view, rows, shown }, "Nexus MO Readiness.xlsx");
/** Without groups all of them. An empty one: the orders that have none. */
export const readinessExcel = (revision: number, months: Months, groups?: string[]) =>
  download("/api/orders.xlsx", { revision, ...asked(months), view: "readiness", ...(groups && { group: groups.length === 1 ? groups[0] : groups }) }, "Nexus Readiness Chart.xlsx");
