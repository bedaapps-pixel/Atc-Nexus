/** The words of the drawing of an order. */
import type { Part } from "../board";
import type { Column, Whose } from "../order-map";

export const MAP = {
  title: "Order map",
  /** In the panel of an order. */
  see: "See it as a map",
  choose: "Order",
  list: "Open its panel",
  columns: { who: "Who gives it", thing: "Material", part: "Part made for it", root: "The order" } satisfies Record<Column, string>,
  held: (n: string, one: boolean, all: string) => `${n} of ${all} materials ${one ? "holds" : "hold"} it`,
  /** Nothing holds it. */
  free: "Nothing holds it",
  /** What does is none of its materials: a fault of the order, or the start of a part. */
  itself: "None of its materials holds it",
  made: (n: number) => `${n} ${n === 1 ? "part" : "parts"} made for it`,
  who: {
    buy: { name: "Not ordered", says: (n: number) => `${n} ${n === 1 ? "material" : "materials"} to buy` },
    fix: { name: "Put right in Odoo", says: (n: number) => `${n} ${n === 1 ? "material" : "materials"} to check` },
  } satisfies Record<Exclude<Whose, "supplier">, { name: string; says: (n: number) => string }>,
  late: (days: string) => `${days} late`,
  tooLate: (day: string) => `Comes ${day}, too late`,
  inTime: (day: string) => `Comes ${day}, in time`,
  needs: (qty: string) => `Needs ${qty}`,
  unknown: "Quantity not known",
  rest: (n: string) => `${n} more are in stock`,
  fold: "Put those in stock together",
  noCode: "No code",
  noStart: "No Start",
  first: "Holds it most",
  whole: "Back to the whole order",
  /** Under the drawing. */
  note: "A lit line is stuck. A line that moves comes in time. Press a piece to see what to do about it.",
  /** What a colour means here, where most pieces are materials and not orders. */
  key: { fix: "To be put right in Odoo", short: "Not ordered", confirm: "Late, no new date", late: "Comes too late", covered: "Comes in time", ready: "In stock", none: "Asks for nothing" } satisfies Record<Part, string>,
  parts: { stock: "In stock", late: "Late, no date", dated: "Dated", missing: "Missing" },
  table: { who: "Who gives it", material: "Material", needs: "Needs", for: "For" },
  gives: (n: number) => `What it gives this order (${n})`,
  nothingToDo: "Nothing is to be done about it for this order.",
  none: { title: "No order is open in these months", means: "Choose more months, or upload newer files." },
  gone: { title: (ref: string) => `${ref} is not among the open orders`, means: "It may be finished, or not in the files of this plan. Choose another one above." },
  open: { material: "Open the material", supplier: "Open the message to it", order: "Draw this order" },
  also: "Its other orders",
};
