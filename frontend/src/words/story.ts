/** The story of a page: what it asks, how that stands in the plan in use, what it means, and what to decide. Told by Story.tsx, with the figures of the page. */
import type { Part } from "../board";
import { PAGE } from "./menu";
import { STATE } from "./orders";
import { PART } from "./overview";

/** The four parts of every story, in their order. */
export const BEATS = { asks: "Question", now: "Now", means: "Meaning", decide: "Decisions" };
export type Beat = keyof typeof BEATS;

export const STORY = {
  open: "The story of this page",
  chapter: (n: number, all: number, page: string) => `Chapter ${n} of ${all} · ${page}`,
  parts: "The parts of the story",
  back: "Back",
  next: "Next",
  close: "Close the story",
  done: "Close",
  /** On the button that opens the next page, with its story. */
  on: (page: string) => `Next chapter: ${page}`,
  busy: "Reading the figures of the page",
  failed: "The figures of the page could not be read. Close the story and open it again.",
  missing: "The story could not be opened. Load the page again, then try once more.",
};

type Said = string;
/** Orders in words: “1 order waits”, “12 orders wait”. */
const s = (n: number, one: string, other: string) => (n === 1 ? one : other);

export const ORDERS_STORY = {
  asks: {
    title: (ready: Said, all: Said) => `${ready} of ${all} can start now`,
    none: (all: Said) => `None of ${all} can start now`,
    text: (held: number, says: Said) => `Every open order asks the same: is my material here?${held ? ` ${says} ${s(held, "has", "have")} to hear no, and this page says why.` : ""}`,
    after: (n: number, says: Said) => ` ${says} more ${s(n, "waits", "wait")} for deliveries that arrive in time, so there nobody has to act.`,
  },
  now: {
    title: { short: (says: Said, n: number) => `${says} ${s(n, "lacks", "lack")} something nobody has ordered`, late: (says: Said, n: number) => `${says} ${s(n, "gets its", "get their")} material after the start`, confirm: (says: Said, n: number) => `${says} ${s(n, "waits", "wait")} for a day nobody has given`, fix: (says: Said, n: number) => `${says} ${s(n, "waits", "wait")} for the files to be put right` } as Record<Part, (says: Said, n: number) => string>,
    none: "Nothing holds an order",
    noneText: "All of them have their material, or it arrives in time.",
    text: (held: Said) => `That is the largest part of the ${held} that cannot start. Each is counted once, under the reason that weighs most.`,
    /** What a reason means for whoever plans. */
    why: { short: "Something is neither in stock nor ordered", late: "It is ordered, but comes after the start", confirm: "It is overdue, and no new day is known", fix: "Something in the files is missing or does not agree" } as Record<Part, string>,
    label: (part: Part) => (part === "confirm" ? "No delivery date" : part === "fix" ? "Files to put right" : PART[part].label),
  },
  means: {
    title: (who: string, orders: Said) => `${who} can free ${orders} with one answer`,
    buy: (code: string, orders: Said) => `Buying ${code} alone frees ${orders}`,
    many: "No single answer frees an order",
    manyText: "Every held order waits for two answers or more, or for the files. The names that hold the most come first.",
    text: "Green is what one name frees alone. Grey waits for others too.",
    three: (orders: Said) => `If the first three answer, ${orders} would wait for nothing else.`,
    none: "No order waits for an answer",
    noneText: "No supplier and no purchase stands between an order and its start.",
    row: (who: string, frees: Said, holds: Said) => `${who}: frees ${frees} of the ${holds} it holds`,
    buyName: (code: string) => `Buy ${code}`,
  },
  decide: {
    title: (n: number) => (n === 1 ? "So there is one decision to take" : `So there are ${n} decisions to take`),
    none: "Nothing has to be decided here today",
    text: "Press one, and the place where it is done opens.",
    start: (n: number) => ({ says: `Start ${s(n, "it, or say why not", "them, or say why not")}`, why: `${s(n, "It is", "They are")} ready, and the start has come` }),
    ask: (who: string, dated: boolean) => ({ says: `Ask ${who} for ${dated ? "an earlier day" : "a new date"}`, why: "Nothing else holds them" }),
    buy: (code: string) => ({ says: `Buy ${code}`, why: "Nothing else holds them" }),
    old: (n: number) => ({ says: `Ask whether ${s(n, "it is", "they are")} still needed`, why: "The start passed more than 30 days ago" }),
    short: () => ({ says: "Order what is missing", why: "Something is neither in stock nor ordered" }),
    fix: (data: Said) => ({ says: "Put the files right in Odoo", why: `They stand among the ${data} under ${STATE.data.label}` }),
  },
  next: `And which materials are behind the shortages? ${PAGE.shortages} goes on from here.`,
};
