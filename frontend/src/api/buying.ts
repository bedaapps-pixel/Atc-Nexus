/** What the page Buying and its panels ask for (T055, T057). */
import { download, forget, get, once, query, read, send } from "./call";
import type { Written } from "./orders";

export type Origin = "local" | "import" | "unknown";
export interface Named {
  code: string;
  uom: string;
  name: string;
}
/** The orders that hang on one answer. */
export interface Weight {
  /** Those that wait for it, and how many of them wait only through a part. */
  orders: number;
  throughParts: number;
  /** Those that can start after it, and those of them due within 30 days. */
  frees: number;
  soon: number;
  /** The first start of those that wait. None: no order does. */
  first: string | null;
}
export interface Call extends Weight {
  /** `supplier:…`, or `po:…` and `transfer:…` where the file names none. */
  key: string;
  /** “Supplier not named” where the file names none. It stands for one purchase order or one transfer then. */
  supplier: string;
  country: string;
  origin: Origin;
  /** Late deliveries that need a new date, and how many of them are more than 60 days late: `dates` counts these too. */
  dates: number;
  still: number;
  /** Deliveries to bring forward. */
  earlier: number;
  /** In time, or needed by nobody earlier: shown, not asked about. */
  others: number;
  /** How many days the oldest one is late. None: nothing is late. */
  oldest: number | null;
  /** The message was copied: who, and when. */
  copied: { at: string; by: string; version: number } | null;
  /** Of the deliveries that are asked about, for the search. */
  pos: string[];
  materials: Named[];
}
export interface ToBuy extends Named, Weight {
  n: number;
  /** `buy:code|unit`: the key of Orders and Today. The address takes `code|unit`. */
  key: string;
  /** The quantity of “Buy” on Materials. */
  qty: number;
  /** The day it has to arrive. None: that day has passed, so as soon as possible. */
  by: string | null;
  /** On quality hold: ask first. */
  held: number;
}
export interface OnHold extends Named {
  n: number;
  held: number;
  /** Short at the end of the worst month, what the hold would cover of it, and what stays short. */
  short: number;
  /** None: nothing is short at the end of a month, and an order waits all the same. */
  relief: number | null;
  rest: number;
  orders: number;
  first: string | null;
}
/** Two quantities that do not agree: neither buy nor bring forward until they do (C43). */
export interface Two {
  deliveries: number | null;
  stockReport: number | null;
}
export interface Differing extends Named, Two {
  n: number;
  orders: number;
  first: string | null;
}
export interface Buying {
  calls: Call[];
  buy: ToBuy[];
  hold: OnHold[];
  check: Differing[];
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
  /** The part of it that orders wait for. None: not known, since its material has a fault. */
  needed: number | null;
  due: string;
  /** How many days it is late. None: it is not. */
  days: number | null;
  usable: string | null;
  /** The day to ask for, of a late one too. None: as soon as possible, or, with a `needed` of 0, nobody waits. */
  target: string | null;
  /** Only with `earlier`. */
  daysEarlier: number | null;
  /** `still`: more than 60 days late. `date`: late. `earlier`: to bring forward. `other`: nothing to ask. */
  kind: "still" | "date" | "earlier" | "other";
  /** Why it stands under `other` although it comes too late. */
  check: Two | null;
  /** The orders it goes to, in their turn. `waits`: it comes too late for this one, or nobody knows when. */
  serves: { ref: string; qty: number; waits: boolean }[];
}
/** An order that waits, and what else holds it. */
export interface Waiting {
  n: number;
  ref: string;
  start: string | null;
  /** It waits only with a component of a part that is made for it. */
  through: boolean;
  /** `name`: a supplier, the code of a material, or the number of an order with a fault. */
  also: { key: string; name: string }[];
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
  /** An order and its part both have the quantity, so these can be more than `qty` together. */
  orders: (Waiting & { qty: number })[];
}

/** Others copy messages too, so it is asked for again after two minutes. */
export const buying = (revision: number, months: number) => once<Buying>(`/api/buying?${query({ revision, months })}`, revision, 120_000);
export const supplier = (key: string, revision: number, months: number) => get<SupplierDetail>(`/api/buying/supplier?${query({ key, revision, months })}`);
export const toBuy = (n: number, revision: number, months: number) => get<BuyDetail>(`/api/buying/material/${n}?${query({ revision, months })}`);

/** The mark that the message to a supplier was copied. Only whoever may publish leaves one. `changed`: see `notesThere`. */
export async function markCopied(key: string, version: number): Promise<Written[]> {
  try {
    return (await read<{ notes: Written[] }>(await send("/api/notes/messages", { supplier: key, version }))).notes;
  } finally {
    forget("/api/buying");
  }
}

/** `rows`: the keys of the suppliers, or the `n` of the materials. */
export const buyingExcel = (revision: number, months: number, view: string, rows: (string | number)[], shown: string) =>
  download("/api/buying.xlsx", { revision, months, view, rows, shown }, "Nexus buying.xlsx");
