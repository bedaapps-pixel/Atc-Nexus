/** What the pages Materials and the panel of a material ask for. */
import { download, get, once } from "./call";

export type Condition = "short" | "risk" | "wait" | "check" | "enough";
export type ActionKind = "check" | "confirm" | "advance" | "buy" | "hold";
export interface Action {
  kind: ActionKind;
  qty: number | null;
}
/** What the list and the details both say of a material. */
export interface MaterialHead {
  n: number;
  code: string;
  uom: string;
  name: string;
  conditions: Condition[];
  actions: Action[];
  shortFrom: string | null;
  /** None: no line that asks for it can be read. */
  waiting: number | null;
  opening: number | null;
}
export interface MaterialRow extends MaterialHead {
  category: string;
  balances: (number | null)[];
  /** Month by month: not below zero, but only if a late delivery without a new date still comes. */
  hangs: boolean[];
}
/** What a material is called from one plan to the next. Its number `n` holds only inside one revision (p23). */
export const keyOf = (m: { code: string; uom: string }) => `${m.code}|${m.uom}`;
export interface Materials {
  revision: number;
  months: string[];
  rows: MaterialRow[];
}
export interface MonthLine {
  first: string;
  opening: number | null;
  demand: number | null;
  backlog: number;
  incoming: number | null;
  dated: number | null;
  credit: number | null;
  nextMonth: number | null;
  /** What its own orders still miss at the end of the month. */
  gap: number | null;
  closing: number | null;
  hangs: boolean;
}
export type LineStatus = "data" | "short" | "late" | "covered" | "ready";
export interface NeedLine {
  n: number;
  order: string;
  start: string;
  sec: string;
  product: string;
  qty: number;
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
export interface ReceiptLine {
  n: number;
  ref: string;
  po: string;
  supplier: string;
  scheduled: string | null;
  usable: string | null;
  overdue: boolean;
  daysOverdue: number | null;
  counted: boolean;
  whyNot: string;
  qty: number | null;
  uom: string;
  spare: number | null;
  serves: number;
  used: number;
  late: number;
  /** The start of the first order it comes too late for. */
  lateFor: string | null;
  /** The day to ask the supplier for. None: that day has passed. */
  askFor: string | null;
}
export interface MaterialDetail extends MaterialHead {
  fault: string;
  onHand: number | null;
  held: number | null;
  unread: number;
  control: number | null;
  received: number;
  lowest: number | null;
  disputed: boolean;
  months: MonthLine[];
  needs: NeedLine[];
  laterNeeds: number;
  receipts: ReceiptLine[];
}

/** The materials of one plan and period never change, so they are fetched once. */
export const materials = (revision: number, months: number) => once<Materials>(`/api/materials?months=${months}&revision=${revision}`, revision);
export const material = (n: number, revision: number, months: number) => get<MaterialDetail>(`/api/materials/${n}?months=${months}&revision=${revision}`);

export const materialsExcel = (revision: number, months: number, rows: number[], shown: string) =>
  download("/api/materials.xlsx", { revision, months, rows, shown }, "Nexus materials.xlsx");
