/** The words of “What looks odd”, on Data. It never says that a figure is wrong: that is for a person to see. */
import type { OddRow } from "../api/odd";

type Say = { number: (n: number) => string; days: (n: number) => string };

/** 10 times, 7.5 times; below 1 a part of it. */
const often = (times: number, say: Say) => `${say.number(Math.round(times * 10) / 10)} times`;
const part = (times: number, say: Say) => `only 1/${say.number(Math.round(1 / times))}`;
const much = (times: number, of: string, say: Say) => (times >= 1 ? `${often(times, say)} ${of}` : `${part(times, say)} of ${of}`);

export const ODD = {
  title: (left: number, all: number) => (!all ? "Nothing looks odd against the plan in use" : !left ? "All that looked odd is right" : `${left} ${left === 1 ? "thing looks" : "things look"} odd against the plan in use`),
  note: "Look at them before you publish. Nothing here stops you.",
  learning: (left: string, x: { left: number; seen: number; needed: number }) => `${left} of the plan in use ${x.left === 1 ? "is" : "are"} not in the new files. Whether that is many Nexus can say after ${x.needed} plans; it has learned from ${x.seen}.`,
  looking: "Looking for what looks odd",
  failed: "What looks odd could not be worked out. You can publish all the same.",
  table: "What looks odd in the new files",
  what: "What looks odd",
  was: "In use now",
  now: "New files",
  perhaps: "Perhaps",
  where: "Where",
  orders: "Orders",
  answer: "Is it right?",
  right: "It is right",
  isRight: (who: string) => `Right, says ${who}`,
  undo: "Undo",
  ask: "Ask why",
  first: (shown: number, all: number) => `The first ${shown} of ${all}`,
  row: (n: number) => `row ${n}`,
  whole: "whole file",
  usually: (n: string) => `${n} usually`,
  left: (n: string) => `${n} left`,
};

export function whatIsOdd(x: OddRow, say: Say): string {
  switch (x.kind) {
    case "stock": return `${much(x.times!, "the stock", say)}`;
    case "zero": return "no stock at all any more";
    case "need": return `${much(x.times!, "the need", say)}${!x.ref ? "" : x.perhaps === "finished" ? `, most of it because ${x.ref} is not in them` : `, most of it in ${x.ref}`}`;
    case "one_need": return `${x.ref} asks for ${x.times! >= 1 ? `${often(x.times!, say)} as much` : `${part(x.times!, say)} of what it did`}`;
    case "unit": return `${x.file === "stock" ? "the stock is counted" : "the orders ask for it"} in another unit`;
    case "moved": return `the delivery moved ${say.days(Math.abs(x.times!))} ${x.times! > 0 ? "later" : "earlier"}`;
    case "left": return "Far more orders left the files than usual";
  }
}

export const PERHAPS: Record<Exclude<OddRow["perhaps"], "">, string> = {
  digit: "A digit too many?",
  digit_less: "A digit too few?",
  unit: "Another unit, such as grams for kilograms?",
  converted: "Changed in Odoo on purpose?",
  used: "Used up, or a location left out?",
  missing: "Not in the file: a location left out?",
  year: "The wrong year?",
  swapped: "Day and month changed places?",
  filter: "Exported with a filter on?",
  changed: "The order was changed?",
  new_order: "A new order?",
  finished: "Finished or cancelled?",
  all_changed: "Many orders were changed?",
  new_orders: "New orders?",
  orders_done: "Orders finished?",
};
/** Where nothing points to a slip. */
export const PERHAPS_NOT: Record<OddRow["kind"], string> = {
  stock: "Counted anew?",
  zero: "Used up?",
  need: "The orders were changed?",
  one_need: "The order was changed?",
  unit: "Changed in Odoo on purpose?",
  moved: "A new promise?",
  left: "Many were finished?",
};

/** “Ask why”: the assistant knows the plan in use and not these files, so the question says what stands in them. */
export function askWhy(x: OddRow, was: string, now: string): string {
  switch (x.kind) {
    case "stock":
    case "zero": return `In the plan in use the stock of ${x.code} is ${was}. New files that are not published yet say ${now}. What in the plan could explain that, such as a delivery that was due or orders that used it?`;
    case "need": return `In the plan in use the orders ask for ${was} of ${x.code}. New files that are not published yet say ${now}${!x.ref ? "" : x.perhaps === "finished" ? `, most of it because ${x.ref} is not in them` : x.perhaps === "new_order" ? ", most of it for one order that is new in them" : `, and ${x.ref} changed the most`}. ${x.ref && x.perhaps !== "new_order" ? "What does the plan say of that order and of who else asks for it?" : "Which orders of the plan ask for it, and for how much each?"}`;
    case "one_need": return `In the plan in use ${x.ref} asks for ${was} of ${x.code}. New files that are not published yet say ${now}. How much of it do similar orders ask for?`;
    case "unit": return `${x.code} is counted in ${was} in the plan in use, and in ${now} in new files that are not published yet. Which orders and deliveries of it does that touch?`;
    case "moved": return `In the plan in use the delivery of ${x.code}${x.po ? ` on ${x.po}` : ""} is due ${was}. New files that are not published yet say ${now}. Which orders count on it, and what if it comes that late?`;
    case "left": return `${now} orders of the plan in use are not in new files that wait to be published; usually ${was} leave. Which orders were ready and should be finished by now?`;
  }
}
