/** The words of two things side by side. */
import type { Because } from "../side-by-side";

export const COMPARE_WORDS = {
  title: "Side by side",
  /** In a panel, and over ticked rows. */
  see: "Compare it with another",
  two: "Compare the two",
  /** Where ticked rows have no other use. */
  tick: "Tick two to compare them",
  kinds: { order: "Orders", material: "Materials", supplier: "Suppliers" },
  first: { order: "First order", material: "First material", supplier: "First supplier" },
  second: { order: "Second order", material: "Second material", supplier: "Second supplier" },
  choose: "Choose one",
  /** Of a figure of which nobody can say anything. */
  unknown: "Not known",
  swap: "Change sides",
  hints: (name: string) => `Worth a look beside ${name}:`,
  because: { answer: "waits for the same answer", sec: "same SEC item", group: "same product group", category: "same category", material: "gives the same material", late: "late too", near: "next to it" } satisfies Record<Because, string>,
  better: "Better",
  gone: { order: (name: string) => `${name} is not among the open orders.`, material: (name: string) => `${name} is not in these months.`, supplier: (name: string) => `${name} is not in these months.` },
  fewer: { title: "There are no two to compare in these months", means: "Choose more months, or upload newer files." },
  units: (a: string, b: string) => `One is counted in ${a} and the other in ${b}, so their quantities are not held against each other.`,
  open: { order: "Open its panel", map: "See it as a map", material: "Open the material", supplier: "Open the message to it" },
};

/** The name of each fact in the middle. */
export const FACT = {
  start: "Start",
  ready: "Can start",
  late: "Days after its start",
  answers: "Answers it waits for",
  holds: "Materials that hold it",
  buy: "Materials to buy",
  qty: "Quantity",
  sec: "SEC item",
  group: "Product group",
  sales: "Sales line",
  short: "Runs short in",
  lowest: "Lowest balance",
  usable: "Usable now",
  hold: "On quality hold",
  demand: "Demand",
  incoming: "Incoming",
  undated: "Late, no new date",
  waiting: "Orders affected",
  first: "The first of them starts",
  from: "Suppliers",
  dates: "Late lines",
  still: "More than 60 days late",
  oldest: "The oldest, days late",
  earlier: "To bring forward",
  others: "In time, or not needed yet",
  orders: "Orders that wait",
  frees: "Can start after its answer",
  materials: "Materials asked about",
  copied: "Message copied",
} as const;

export const VERDICT = {
  orders: {
    first: (name: string, day: string, days: string, other: string) => `${name} can start first, on ${day}: ${days} before ${other}.`,
    same: (day: string) => `Both can start on ${day}.`,
    only: (name: string, day: string) => `Only ${name} has a day on which it can start: ${day}.`,
    none: "Neither has a day on which it can start.",
    one: (who: string) => `Both wait for ${who}.`,
    many: (n: number) => `Both wait for the same ${n} answers.`,
    apart: "They wait for nothing in common.",
    who: { unnamed: (po: string) => `the supplier of ${po}`, buy: (code: string) => `${code} to be bought`, check: (what: string) => `${what} to be put right in Odoo` },
  },
  materials: {
    /** In place of the month in which it runs short. */
    month: { enough: "No month", excluded: "No alert, excluded", unknown: "Not known" },
    both: (a: string, inA: string, b: string, inB: string) => `Both run short: ${a} in ${inA}, ${b} in ${inB}.`,
    only: (name: string, month: string, other: string) => `Only ${name} runs short, in ${month}. ${other} does not in these months.`,
    none: "Neither runs short in these months.",
    /** One of the two at a time, where one of them is excluded or not known. */
    alone: {
      short: (name: string, month: string) => `${name} runs short in ${month}.`,
      enough: (name: string) => `${name} does not run short in these months.`,
      excluded: (name: string) => `${name} is excluded and raises no alert.`,
      unknown: (name: string) => `Nobody can say whether ${name} runs short.`,
    },
    orders: (n: number, said: string) => (n ? `${said} ${n === 1 ? "needs" : "need"} both.` : `No order needs both.`),
  },
  suppliers: {
    alone: (a: string, inA: string, b: string, inB: string) => `After an answer from ${a} ${inA} can start, and after one from ${b} ${inB}.`,
    together: (n: string) => `When both answer, ${n} can.`,
    none: "No order starts on the answer of one of them, or of both: something else holds each.",
  },
};
export const BOX = {
  hold: (name: string) => `What holds ${name}`,
  nothing: "Nothing holds it.",
  shared: "Both wait for it",
  ask: "Materials both ask for",
  askNone: "They ask for no material in common.",
  askUnknown: (names: string) => `What ${names} asks for is not known.`,
  need: "Orders that need both",
  needNone: "No order of these months needs both.",
  needUnknown: "Which orders need both is not known.",
  frees: "What their answers free",
  alone: (name: string) => `After ${name} alone`,
  together: "Only when both answer",
  wait: "Orders that wait for both",
  waitNone: "No order waits for both.",
  asked: (name: string) => `What to ask ${name}`,
  askedNone: "Nothing is late, and nothing has to come earlier.",
  more: (n: number) => `${n} more in its message`,
  lacks: "missing",
  order: "Order",
  start: "Start",
  material: "Material",
};
