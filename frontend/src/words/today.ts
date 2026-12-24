/** The words of Today: the four steps, and whose answer frees the most orders. */
import type { Answer } from "../api/today";
import { quantity } from "../quantity";
import { asks } from "./buying";

export const VIEWS = [
  { id: "first", label: "What to do first" },
  { id: "readiness", label: "Readiness" },
] as const;

/** The four steps, the first one to begin with. `counts`: what the figure counts. */
export const STEPS = {
  start: { label: "Start", counts: "ready orders whose start has come", open: "Open them" },
  call: { label: "Call suppliers", counts: "suppliers with a late delivery, or one to bring forward", open: "Open the calls" },
  buy: { label: "Buy", counts: "materials that neither stock nor an open delivery covers", open: "Open the list" },
  check: { label: "Check the data", counts: "orders with a fault in the files", open: "Open them" },
};

/** `under`: the line below the name of who has to answer. */
export const WHO: Record<Answer["who"], { under: string }> = {
  supplier: { under: "Supplier" },
  buy: { under: "Not ordered in full" },
};
/** Whom to speak to: the supplier, or purchasing for what is to be bought. */
export const nameOf = (a: Answer) => (a.who === "supplier" ? a.name : "Purchasing");
/** What to ask: “2 new dates, 1 earlier day”, “Buy 9 PC”. */
export const askOf = ({ who, ask }: Answer) => (who === "supplier" ? asks(ask.dates, ask.earlier) : `Buy ${quantity(ask.qty)} ${ask.uom}`);
export const ANSWERS = { one: "answer", other: "answers" };
export const FIRST = "First what lets the most orders start that are due within 30 days. An order that waits for two answers counts under both.";
export const NOT_THE_VIEWS = "Orders counts by the next step instead: there, an order that waits only for a date stands under “Date unconfirmed”, and one that also has something to buy under “To buy”.";
export const NO_GROUP = "No product group";
