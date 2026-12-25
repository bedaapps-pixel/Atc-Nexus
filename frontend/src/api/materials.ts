/** What Material Explorer, Material Plan, Shortage Analysis and the panel of a material ask for. Every quantity is plant-wide. */
import type { Action as Do } from "./buying";
import { download, get, once, query, readBefore } from "./call";
import type { TakenOff } from "./pairs";

export type Condition = "short" | "risk" | "wait" | "check" | "enough";
export type ActionKind = "check" | "confirm" | "advance" | "buy" | "hold";
export interface Action {
  kind: ActionKind;
  qty: number | null;
}
/** What every list and the details say of a material. Null: not known, and never zero. */
export interface MaterialHead {
  n: number;
  code: string;
  uom: string;
  name: string;
  conditions: Condition[];
  actions: Action[];
  shortFrom: string | null;
  /** How many orders of these months are affected. None: no line that asks for it can be read. */
  waiting: number | null;
  /** As in Odoo, with the held quantity in it. It can be below zero. */
  onHand: number | null;
  held: number | null;
  /** What can be used of it: on hand less held, never below zero. */
  opening: number | null;
  /** How much of the first month's demand is from before it. */
  older: number | null;
  /** The earliest Start that is affected. Null also when none is. */
  first: string | null;
  /** What was taken off its need, written twice (R046). It is in no figure. Left out: nothing was. */
  off?: number;
}
/** How the months are cut: half months are 1 to 15 and 16 to the end, weeks 1 to 7, 8 to 14, 15 to 21 and 22 to the end. By day only one material is: `materialNear`. */
export type By = "month" | "half" | "week" | "day";
/** Other periods than the months from that of the files on. `from`: 2027-01. */
export interface Cut {
  from?: string;
  by?: By;
}
/** What is missing on a day on which something starts, below zero, whatever its period ends with. */
export interface Missed {
  day: string;
  qty: number;
}
/** What a list shows of a material, whole months or not. One quantity for each period. */
export interface Figures extends MaterialHead {
  category: string;
  /** The deliveries and the stock report differ, so the action `check` is “Verify Supply”. Else something in the files cannot be read. */
  disputed: boolean;
  demand: (number | null)[];
  /** With the late deliveries once, in the first month: `credit` of it. */
  incoming: (number | null)[];
  balances: (number | null)[];
  /** The open quantity of the late deliveries, which have no day. What orders have of it is the quantity of the action `confirm`. */
  credit: number | null;
  /** Month by month: not below zero, but only if a late delivery without a new date still comes. */
  hangs: boolean[];
}
/** The Explorer and the list of the Plan. One quantity for each month, in the order of `months`. */
export interface MaterialRow extends Figures {
  /** The part of the incoming that has a day. */
  dated: (number | null)[];
  /** The stock that was given to the orders of the month. */
  fromStock: (number | null)[];
  /** The monthly shortage: what the orders of the month still miss at its end. */
  gaps: (number | null)[];
}
/** By half month or week, or from a later month on. What is judged is judged by whole months, however they are cut. */
export interface PeriodRow extends Figures {
  /** The balance before the first period, also below zero. */
  carried: number | null;
  missed: (Missed | null)[];
}
/** `last` null: no day belongs to it. It holds the late deliveries, once, after the last half month or week of the month of the files. */
export interface Span {
  first: string;
  last: string | null;
}
/** What a material is called from one plan to the next. Its number `n` holds only inside one revision (p23). */
export const keyOf = (m: { code: string; uom: string }) => `${m.code}|${m.uom}`;
export interface Materials {
  revision: number;
  months: string[];
  rows: MaterialRow[];
}
export interface MaterialPeriods extends Omit<Materials, "rows"> {
  by: By;
  periods: Span[];
  rows: PeriodRow[];
}
/** In the stock file, and no open order asks for it in this unit. Apart from the materials and from every total. */
export interface IdleMaterial {
  code: string;
  uom: string;
  name: string;
  onHand: number | null;
  held: number | null;
}
export interface IdleMaterials {
  revision: number;
  /** All that fit. `rows` has the first 200 of them, by code. */
  total: number;
  rows: IdleMaterial[];
}
/** The actions of page 14, as Procurement names them. `data`: something in the files has to be put right first. */
export type ToDo = Do | "data";
/** One code in one unit over the whole period. */
export interface ShortageRow extends Omit<MaterialHead, "actions"> {
  /** What its rows in Procurement say together, in the order of page 14. 0: a late delivery nobody needs now. None: not known. */
  actions: { kind: ToDo; qty: number | null }[];
  category: string;
  /** A name of `FAULT`, or empty: why nothing can be said of it. */
  fault: string;
  demand: number | null;
  incoming: number | null;
  /** The part of the incoming that is late and has no day. */
  credit: number | null;
  /** The monthly shortages together: each need counts in its own month, so nothing is counted twice. */
  shortage: number | null;
  /** The balance at the end of the period. */
  closing: number | null;
  /** Who asks for it in these months, by the place in `Shortages.asks`. */
  asks: number[];
}
export interface Shortages {
  revision: number;
  months: string[];
  /** Each product group with each SEC item that asks for something. Empty: not known. For the filters: they choose rows and change no quantity. */
  asks: { group: string; sec: string }[];
  /** Materials with a late delivery that no open order asks for: under Late delivery in Procurement, and in no row here. */
  lateUnasked: number;
  /** What affects the most orders first, then the earliest need (R035). */
  rows: ShortageRow[];
}
export interface MonthLine {
  first: string;
  opening: number | null;
  demand: number | null;
  backlog: number;
  fromStock: number | null;
  incoming: number | null;
  dated: number | null;
  credit: number | null;
  nextMonth: number | null;
  /** What its own orders still miss at the end of the month. */
  gap: number | null;
  closing: number | null;
  hangs: boolean;
  /** Only of a `Cut`, as in its list. */
  last?: string | null;
  missed?: Missed | null;
}
export type LineStatus = "data" | "short" | "late" | "covered" | "ready";
/** The demand of one month before the files, under its own month for as long as it is open: “Overdue November 2026”. */
export interface OlderDemand {
  month: string;
  demand: number;
  /** At the end of each month of `months`: what of it no supply covers yet. */
  left: (number | null)[];
}
export interface NeedLine {
  /** Its row in the file of the manufacturing orders. */
  n: number;
  order: string;
  /** The order's own `n`, to open it. */
  orderN: number;
  start: string;
  sec: string;
  product: string;
  /** Without what was taken off, `off`. */
  qty: number;
  off?: number;
  /** None: the material has a fault, so nothing was given out. */
  fromStock: number | null;
  fromOverdue: number | null;
  fromDated: number | null;
  uncovered: number | null;
  /** What is missing on the day it starts. None: also when that day was before the files. */
  gapAtStart: number | null;
  status: LineStatus;
  reason: string;
  lastUsable: string | null;
}
/** An order that a delivery goes to. */
export interface Served {
  n: number;
  ref: string;
  sec: string;
  start: string;
  qty: number;
  /** The delivery comes too late for it, or nobody knows when it comes. */
  waits: boolean;
}
export interface ReceiptLine {
  /** Its row in the file of the incoming transfers. */
  n: number;
  /** The transfer. */
  ref: string;
  po: string;
  supplier: string;
  scheduled: string | null;
  usable: string | null;
  overdue: boolean;
  daysOverdue: number | null;
  counted: boolean;
  whyNot: string;
  /** What is still open. */
  qty: number | null;
  uom: string;
  /** What no order has of it: `qty` is `used` + `later` + `spare`. */
  spare: number | null;
  /** How many orders of these months have of it, and which. */
  serves: number;
  orders: Served[];
  /** What they have of it together. Of a late delivery that is the credited quantity. */
  used: number;
  /** What orders that start after these months have of it. */
  later: number | null;
  /** Only of a `Cut`: what orders that start before these months have of it. */
  earlier?: number | null;
  late: number;
  /** The start of the first order it comes too late for. */
  lateFor: string | null;
  /** The day to ask the supplier for. None: that day has passed. */
  askFor: string | null;
}
export interface MaterialDetail extends MaterialHead {
  fault: string;
  /** With `off`: each deduction, in all months. */
  twice?: TakenOff[];
  unread: number;
  control: number | null;
  received: number;
  lowest: number | null;
  disputed: boolean;
  months: MonthLine[];
  olderDemand: OlderDemand[];
  needs: NeedLine[];
  laterNeeds: number;
  /** Only of a `Cut`. */
  by?: By;
  /** Only of a `Cut`: what these need is in the balance that is carried in. */
  earlierNeeds?: number;
  receipts: ReceiptLine[];
}

export interface MaterialNear {
  revision: number;
  by: By;
  months: MonthLine[];
}

/** The materials of one plan and period never change, so they are fetched once. */
const listOf = (revision: number, months: number) => `/api/materials?months=${months}&revision=${revision}`;
export const materials = (revision: number, months: number) => once<Materials>(listOf(revision, months), revision);
/** One of them, for the card over its name: from the list that this window has read, else by itself, since the whole list takes seconds on a slow line. Null: no open order asks for it. */
export async function materialRow(key: string, revision: number, months: number): Promise<{ row: MaterialRow; months: string[] } | null> {
  const all = readBefore<Materials>(listOf(revision, months)) ?? once<Materials>(`/api/materials?${query({ months, revision, key })}`, revision);
  const { rows, months: firsts } = await all;
  const row = rows.find((r) => keyOf(r) === key);
  return row ? { row, months: firsts } : null;
}
export const materialPeriods = (revision: number, months: number, cut: Cut) => once<MaterialPeriods>(`/api/materials?${query({ months, ...cut, revision })}`, revision);
export const material = (n: number, revision: number, months: number, cut: Cut = {}) => get<MaterialDetail>(`/api/materials/${n}?${query({ months, ...cut, revision })}`);
/** The periods of one material alone, in any cut: what its chart asks for on the way into a month. */
export const materialNear = (n: number, revision: number, months: number, cut: Cut) => once<MaterialNear>(`/api/materials/${n}/near?${query({ months, ...cut, revision })}`, revision);
/** Those with every word of the text in their code or name. */
export const idleMaterials = (text: string, revision: number) => get<IdleMaterials>(`/api/materials/idle?${query({ q: text, revision })}`);
export const shortages = (revision: number, months: number) => once<Shortages>(`/api/shortages?months=${months}&revision=${revision}`, revision);

export const materialsExcel = (revision: number, months: number, rows: number[], shown: string, cut: Cut = {}) =>
  download("/api/materials.xlsx", { revision, months, ...cut, rows, shown }, "Nexus Material Explorer.xlsx");
/** Of Material Plan. A row is a material in a month: its `n`, and which month of the period, from 0. */
export const planExcel = (revision: number, months: number, rows: [number, number][], shown: string) =>
  download("/api/plan.xlsx", { revision, months, rows, shown }, "Nexus Material Plan.xlsx");
/** The same file under the name of its page. */
export const shortagesExcel = (revision: number, months: number, rows: number[], shown: string) =>
  download("/api/shortages.xlsx", { revision, months, rows, shown }, "Nexus Shortage Analysis.xlsx");
