/** The words of Data: its two views, the needs that are written twice, and what every page says of one that was taken off (T085 to T087). */
import type { PairRow, Side } from "../api/pairs";
import { quantity } from "../quantity";
import { ORDERS, type Tone } from "../words";

export const FILES = "Files";
export const UPLOAD = {
  files: "Odoo files",
  day: "Day the files were taken from Odoo",
  check: "Check the files",
  drop: "Drop the upload",
  upTo: (month: string) => `Both plans are read up to ${month} for this.`,
  publish: (day: string) => `Publish the plan of ${day}`,
  /** The plans of before, and the button that brings one of them back. */
  others: "Other plans",
  use: "Use this plan",
};
/** A preview belongs to who uploaded the files (p5). To everybody else. */
export const THEIRS = {
  works: (who: string) => `Nexus works out the files of ${who}`,
  waits: (who: string, day: string, at: string) => `${who} uploaded the files of ${day} (${at}). Only ${who} sees what they change, and can publish or drop them.`,
  /** So that nobody is kept from publishing by somebody who is away. */
  until: (time: string) => `They wait until ${time}. Files that you upload take their place.`,
};
export const PAIRS = {
  title: "Written twice?",
  search: "Sales line, product, order",
  foot: "The same sales line and product stand in an order and in a reservation. Both count in full until somebody shows that they are one need.",
  none: "No need is written twice",
  noneMeans: "No order and reservation of this plan have the same sales line and the same product.",
  noneFits: "No pair fits",
  failed: "What is written twice could not be read",
  columns: { soLine: "Sales line", product: "Product", order: "Order", reservation: "Reservation", same: "Same materials", start: "First start", decided: "Decided" },
};
export const PAIR_ROWS = { one: "pair", other: "pairs" };

export type Decided = "due" | "off" | "both" | "again" | "none" | "look";
/** Where a pair stands. The Excel file has the same words (`DECIDED` in planning/pairs.py). */
export const DECIDED: Record<Decided, { label: string; tone: Tone }> = {
  due: { label: "Being worked out", tone: "info" },
  off: { label: "Taken off once", tone: "success" },
  both: { label: "Two real needs", tone: "neutral" },
  again: { label: "Confirm again", tone: "warning" },
  none: { label: "Nothing in both", tone: "neutral" },
  look: { label: "To look at", tone: "warning" },
};
export const decided = (r: PairRow): Decided => (r.work === "due" ? "due" : r.again ? "again" : r.decision !== "look" ? r.decision : r.same ? "look" : "none");

const them = (n: number, one: string, many: string) => (n === 1 ? one : many);
export const PANEL = {
  title: (soLine: string) => `Sales line ${soLine}`,
  mayBe: ["They may be one need. Until you decide,", "both count in full"],
  none: "They stand on one sales line. They have no material in common, so nothing can be taken off, and nothing has to be decided.",
  /** What a pair is in now. */
  due: "Somebody decided, and the plan is being worked out again. The pages show the figures of before until it is done, which takes about a minute.",
  fail: "It could not be worked out, so nothing was taken off and every figure stayed. Decide again.",
  failUndo: "It could not be worked out, so it is still taken off and every figure stayed. Undo it again.",
  both: "They are two real needs. Both count in full.",
  off: "Taken off",
  /** Of a pair of which something was taken off, by what is left in both. */
  once: "They are one need, and it counts once.",
  inPart: "They are one need in part, and that part counts once.",
  /** After the names of so many materials. */
  still: (many: number) => `still ${many === 1 ? "counts" : "count"} in both.`,
  /** Of a pair that is decided, after what waits to be confirmed. */
  wasExcluded: "It was excluded when this pair was decided, and is back. Undo the decision, and confirm all of it.",
  offMeans: (keep: string) => `${keep} still asks for it.`,
  undone: "Nothing is decided now. The plan is being worked out without what was taken off.",
  /** For whoever only reads. */
  sideBySide: "What stands in both",
  /** Before a deduction. */
  take: "Take off what is written twice",
  side: "Which one asks for less",
  sideOf: { order: "The order", reservation: "The reservation" } satisfies Record<Side, string>,
  keeps: "keeps",
  has: "has",
  qty: (code: string, from: string) => `Take ${code} off ${from}`,
  takeOff: "Take off",
  put: (qty: string) => `Put in ${qty}`,
  most: (qty: string) => `At most ${qty}`,
  above: "A quantity above 0",
  nothingLeft: "It was all taken off for another pair",
  proof: "How do you know it is one need?",
  example: "For example: confirmed on the sales order",
  proofHint: "Sales order, mail or the name of who confirmed it. It is kept with the plan.",
  proofMissing: "Say how you know it. Without that nothing is taken off.",
  /** On the button, until everything is there. A press then leads to what is missing. */
  button: { qty: "Say how much is written twice", proof: "Say how you know it", look: "Working out what would change", ready: "Approve and work out again" },
  twoNeeds: "Two real needs",
  again: "Look at it again",
  undo: "Undo",
  foot: "New files ask again: a deduction belongs to one upload.",
  /** Of `before`. */
  before: "This was taken off before:",
  beforeCounts: "It counts in full again until somebody confirms it.",
  putBefore: "Put these quantities in",
  /** In place of the button. */
  beforeLess: "It cannot be put in here as it was. Say below how much is still written twice.",
  readers: "Whoever may publish a plan decides about it.",
};
export const LOOK = {
  title: "What would change",
  note: (months: number) => `Worked out over ${months} months, before you approve.`,
  figures: { need: "Needed", buy: "Buy", advance: "Bring forward", late: "Ask for a new date", balance: "Last balance" },
  now: "Now",
  then: "After it",
  same: "No figure of a material changes.",
  ready: (n: number, said: string) => (n ? `${said} ${them(n, "becomes", "become")} ready.` : "No other order becomes ready."),
  worse: (n: number, said: string) => (n ? `${said} ${them(n, "gets", "get")} worse.` : "No order gets worse."),
  orders: "Orders that change",
  failed: "It could not be worked out",
};
export const OTHERS = { one: `other ${ORDERS.one}`, other: `other ${ORDERS.other}` };
export const UNDO = {
  title: (order: string, reservation: string) => `Undo what was taken off ${order} and ${reservation}?`,
  body: "Both count in full again in every figure, for everybody. The plan is worked out again.",
  button: "Undo and work out again",
};
export const DONE = {
  approve: "It is approved. Nexus works out the plan again.",
  both: "Two real needs: both count in full.",
  undo: "It is undone. Nexus works out the plan again.",
  again: "Nothing is decided about this pair now.",
};

const ONCE = "It stands in an order and in a reservation, and somebody showed that it is one need. It counts once.";
/** On every page: what of a need was taken off, since it is written twice (R046). */
export const TAKEN = {
  /** Beside a figure or under a name: “4 KG taken off, written twice”. */
  off: (qty: number, uom = "") => `${quantity(qty)}${uom && ` ${uom}`} taken off, written twice`,
  /** In a row of a list, where there is no room for the rest: it stands in the title and in the panel. */
  short: (qty: number) => `${quantity(qty)} taken off`,
  /** The title of that. */
  all: (qty: number) => `${quantity(qty)} taken off in all the months of this page together. ${ONCE}`,
  means: ONCE,
  /** Of an order: with which other it is written twice. */
  with: (orders: string[]) => `Written twice with ${orders.join(", ")}`,
  /** After the names of those. */
  asks: (n: number) => `What was taken off here is still asked for there${n > 1 ? ", once each" : ""}.`,
  open: "What was decided",
  /** In the line that says which plan a page shows. */
  many: (n: string) => `${n} taken off`,
  manyMeans: "Needs that were written twice, and were taken off once with proof. Open what was decided.",
  due: { says: "being worked out again", means: "Something written twice was taken off or given back. This page still shows the figures of before, and shows the new ones by itself in a moment." },
};
/** Where the frame hears of it. */
export const TOLD = {
  again: "The plan is worked out again. You see the new figures.",
  stayed: "The plan could not be worked out again. What was decided is taken back, and every figure stayed.",
};
/** Beside files that wait to be published. */
export const START_WITHOUT = (n: number) =>
  `${n} ${them(n, "deduction", "deductions")} of the plan in use ${them(n, "is", "are")} not in the new one: it counts every need in full. Under “${PAIRS.title}” it asks to confirm again what stands there as before.`;
