/** What the page Buying and its panels ask for (T055, T057). */
import { download, forget, get, once, query, read, send } from "./call";
import type { Note } from "./orders";

export type Origin = "local" | "import" | "unknown";
export interface Call {
  key: string;
  /** Empty: the file does not name one. Then it stands for one purchase order or one transfer. */
  supplier: string;
  country: string;
  origin: Origin;
  /** Late deliveries that need a new date, and how many of them are more than 60 days late. */
  dates: number;
  still: number;
  /** Deliveries to bring forward. */
  earlier: number;
  /** In time, or needed by nobody earlier: shown, not asked about. */
  others: number;
  /** How many days the oldest one is late. None: nothing is late. */
  oldest: number | null;
  /** The orders that wait for it, and how many of them wait through a part. */
  orders: number;
  throughParts: number;
  /** The orders that can start after it, and those of them due within 30 days. */
  frees: number;
  soon: number;
  /** The first start of those that wait. None: no order does. */
  first: string | null;
  /** The message was copied: who, and when. */
  copied: Note | null;
  /** For the search. */
  pos: string[];
  materials: string[];
}
export interface ToBuy {
  n: number;
  code: string;
  uom: string;
  name: string;
  qty: number;
  /** The day it has to arrive. None: that day has passed, so as soon as possible. */
  by: string | null;
  /** On quality hold: ask first. */
  held: number;
  orders: number;
  frees: number;
  soon: number;
  first: string | null;
}
export interface OnHold {
  n: number;
  code: string;
  uom: string;
  name: string;
  held: number;
  /** Short at the end of the worst month, what the hold would cover of it, and what stays short. */
  short: number;
  relief: number;
  rest: number;
  orders: number;
  first: string | null;
}
export interface Buying {
  calls: Call[];
  buy: ToBuy[];
  hold: OnHold[];
}
export interface Delivery {
  transfer: string;
  po: string;
  /** Its row in the file of the transfers. */
  row: number;
  material: string;
  name: string;
  uom: string;
  open: number;
  /** The part of it that orders wait for. */
  needed: number;
  due: string;
  /** How many days it is late. None: it is not. */
  days: number | null;
  usable: string | null;
  /** The day to ask for. None with `earlier`: as soon as possible. */
  target: string | null;
  daysEarlier: number | null;
  /** `still`: more than 60 days late. `date`: late. `earlier`: to bring forward. `other`: nothing to ask. */
  kind: "still" | "date" | "earlier" | "other";
  serves: { ref: string; qty: number }[];
}
/** An order that waits, and what else holds it: names of suppliers and codes. */
export interface Waiting {
  n: number;
  ref: string;
  start: string | null;
  also: string[];
}
export interface SupplierDetail {
  message: string;
  deliveries: Delivery[];
  orders: Waiting[];
}
export interface BuyDetail {
  request: string;
  qty: number;
  by: string | null;
  held: number;
  orders: (Waiting & { qty: number })[];
}

/** Others copy messages too, so it is asked for again after two minutes. */
export const buying = (revision: number, months: number) => once<Buying>(`/api/buying?${query({ revision, months })}`, revision, 120_000);
export const supplier = (key: string, revision: number, months: number) => get<SupplierDetail>(`/api/buying/supplier?${query({ key, revision, months })}`);
export const toBuy = (n: number, revision: number, months: number) => get<BuyDetail>(`/api/buying/material/${n}?${query({ revision, months })}`);

/** The mark that the message to a supplier was copied. Only whoever may publish leaves one. `changed`: see `noteThere`. */
export async function markCopied(key: string, version: number): Promise<Note[]> {
  try {
    return (await read<{ notes: Note[] }>(await send("/api/notes/messages", { supplier: key, version }))).notes;
  } finally {
    forget("/api/buying");
  }
}

/** `rows`: the keys of the suppliers, or the `n` of the materials. */
export const buyingExcel = (revision: number, months: number, view: string, rows: (string | number)[], shown: string) =>
  download("/api/buying.xlsx", { revision, months, view, rows, shown }, "Nexus buying.xlsx");
