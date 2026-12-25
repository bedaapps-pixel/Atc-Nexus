/** What the page Procurement and its panels ask for (T055, T057). */
import { download, forget, get, once, query, read, readBefore, send } from "./call";
import { asked, type Months } from "../range";
import type { Written } from "./orders";

export type Origin = "local" | "import" | "unknown";
export interface Named {
  code: string;
  uom: string;
  name: string;
}
export interface Call {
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
  /** The orders that wait for a delivery, late or to come earlier; of them, those that wait for a late one, as on Overview; and those that wait only through a part. */
  orders: number;
  ordersForLate: number;
  throughParts: number;
  /** Those that nothing else holds. */
  frees: number;
  /** The first Start of those that wait. None: no order does. */
  first: string | null;
  /** The message was copied: who, and when. */
  copied: { at: string; by: string; version: number } | null;
  /** Of the deliveries that are asked about, for the search. */
  pos: string[];
  materials: Named[];
}
/** Two quantities that do not agree: neither buy nor bring forward until they do (C43). */
export interface Two {
  deliveries: number | null;
  stockReport: number | null;
}
/** The actions of page 14, in its order. */
export type Action = "purchase" | "expedite" | "late" | "hold" | "verify";
/** One action on one line of a delivery, or on one material in its unit (p19). What an action does not know is null. */
export interface ActionRow extends Named {
  /** `late:ROW`, `expedite:ROW`, `purchase:CODE|UNIT`, `hold:…`, `verify:…`. */
  key: string;
  action: Action;
  /** The material in Material Explorer. None: no open order asks for it. */
  n: number | null;
  /**
   * The part that the orders of these months need, as on Material Explorer; of a hold what it would cover. 0: a late delivery
   * nobody needs now. None: the totals are to be verified, or the material has a fault.
   */
  qty: number | null;
  /** The orders whose component it is, and the first of their starts: “needed by”. */
  orders: number | null;
  first: string | null;
  /** “Unassigned” for a purchase, none for a hold and for totals to verify. The key is the one of `calls`. */
  supplier: string | null;
  supplierKey: string | null;
  country: string | null;
  origin: Origin | null;
  /** Empty where the file names none. */
  po: string | null;
  transfer: string | null;
  /** Its row in the file of the transfers. */
  row: number | null;
  open: number | null;
  /** The day in the file, and the day it can be used. A late one has none. */
  due: string | null;
  usable: string | null;
  /** The day to ask for, of a purchase and of a delivery to expedite. None there: as soon as possible. */
  target: string | null;
  /** `due` minus `target`. */
  daysEarlier: number | null;
  /** How many days a late one is late by the day of the files, and whether that is more than 60. */
  days: number | null;
  still: boolean;
  /** To expedite by the day of the files, and its own day has come since: ask whether it has left. */
  passed: boolean;
  /** What is handed over to be bought. Only of a purchase. */
  request: string | null;
  /** Of a purchase: what was taken off the need, written twice. Left out: nothing was. */
  off?: number;
  hold: HoldReview | null;
  check: Totals | null;
}
export interface HoldReview {
  /** On hold in Odoo, and what its release would add: more can be on hold than there is. */
  held: number;
  adds: number;
  /** The month that ends lowest. None: no month ends below zero, and an order waits all the same. */
  month: string | null;
  /** Short at its end, what the hold would cover of it, and what stays short. */
  short: number;
  relief: number;
  rest: number;
}
/** The two totals, what the first is made of, and the orders that hang on it. */
export interface Totals {
  deliveries: number;
  stockReport: number;
  /** The deliveries minus the stock report. */
  difference: number;
  orders: { n: number; ref: string; sec: string; start: string }[];
  receipts: { transfer: string; po: string; row: number; open: number; due: string }[];
}
export interface Counted {
  rows: number;
  /** Different pairs of material and unit: what Overview counts. */
  pairs: number;
}
/** A material of the rows. */
export interface Affecting extends Named {
  /** None: no open order asks for it. */
  n: number | null;
  /** The orders it affects, each once: the one number of every page (R035). None: no order line that asks for it can be read. */
  orders: number | null;
  first: string | null;
}
export interface Buying {
  /** Every action in a row: first supplier by supplier, in the order of `calls`, then what is about a material. */
  actions: ActionRow[];
  /** A material can stand under several actions, so the pairs of `all` are fewer than the others together. */
  counts: Record<Action | "all", Counted>;
  /** The materials of the rows: most affected orders first, then the earliest need (R035). */
  materials: Affecting[];
  /** The suppliers: most late deliveries first, then the oldest, then by name (R036). */
  calls: Call[];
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
  /** Its material is excluded, so nobody is asked about it: it stands under `other`, however late it is. */
  excluded: boolean;
  /** Under `earlier` by the day of the files, and its own day has come since: ask whether it has left. */
  passed: boolean;
  /** Why it stands under `other` although it comes too late. */
  check: Two | null;
  /** The orders it goes to, in their turn. `waits`: it comes too late for this one, or nobody knows when. */
  serves: { ref: string; sec: string; qty: number; waits: boolean }[];
}
/** An order that waits, and what else holds it. */
export interface Waiting {
  n: number;
  ref: string;
  /** Empty: it has none. */
  sec: string;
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
  /** The quantity of “Buy” in Material Explorer. */
  qty: number;
  /** The day it has to arrive. None: that day has passed, so as soon as possible. */
  by: string | null;
  /** What a release of the quality hold would add, as at an order: ask first. */
  held: number;
  /** As in the row. */
  off?: number;
  /** An order and its part both have the quantity, so these can be more than `qty` together. */
  orders: (Waiting & { qty: number })[];
}

/** Others copy messages too, so it is asked for again after two minutes. */
const listOf = (revision: number, months: Months) => `/api/buying?${query({ revision, ...asked(months) })}`;
/** One supplier as the list has it, for the card over its name. Null: there is nothing to ask it for. */
export async function callOf(key: string, revision: number, months: Months): Promise<Call | null> {
  const all = readBefore<Buying>(listOf(revision, months)) ?? once<Pick<Buying, "calls">>(`/api/buying/call?${query({ revision, ...asked(months), key })}`, revision, 120_000);
  return (await all).calls.find((c) => c.key === key) ?? null;
}
export const buying = (revision: number, months: Months, fresh = 120_000) => once<Buying>(listOf(revision, months), revision, fresh);
/** Only what this window has read already: it is long, and a press on a name does not wait for it. */
export const buyingRead = async (revision: number, months: Months): Promise<Buying | null> => (await readBefore<Buying>(listOf(revision, months))) ?? null;
export const supplier = (key: string, revision: number, months: Months) => get<SupplierDetail>(`/api/buying/supplier?${query({ key, revision, ...asked(months) })}`);
export const toBuy = (n: number, revision: number, months: Months) => get<BuyDetail>(`/api/buying/material/${n}?${query({ revision, ...asked(months) })}`);

/** The mark that the message to a supplier was copied. Only whoever may publish leaves one. `changed`: see `notesThere`. */
export async function markCopied(key: string, version: number): Promise<Written[]> {
  try {
    return (await read<{ notes: Written[] }>(await send("/api/notes/messages", { supplier: key, version }))).notes;
  } finally {
    forget("/api/buying");
  }
}

/** `rows`: the `key` of each row, in the order of the screen. */
export const buyingExcel = (revision: number, months: Months, view: string, rows: string[], shown: string) =>
  download("/api/buying.xlsx", { revision, ...asked(months), view, rows, shown }, "Nexus Procurement.xlsx");
