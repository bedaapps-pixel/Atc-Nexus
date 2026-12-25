/** What a card says of the figure, the state or the name under the pointer, and where the pages leave it for the layer that draws it (Tells.tsx). */
import { useEffect, type RefObject } from "react";
import type { Thing } from "../addresses";
import type { Part } from "../board";
import type { Drawn } from "../Plot";
import type { Tone } from "../words";

export type Look = Drawn["look"];
/** Which model of the menu stands beside its title (Models.tsx). */
export type Sign = "material" | "order" | "supplier" | "plan" | "shortage" | "overview";

/** One line of a sum: what is there before, what comes on it and what goes off it. The last one is what it makes. */
export interface Step {
  label: string;
  /** With its sign. */
  qty: number;
  look: Look;
}
/** One part of a whole. */
export interface Share {
  label: string;
  qty: number;
  /** `part`: orders by where they stand, in the colours of the first page. */
  look: Look | { part: Part };
}
/** Where Hadi has a name for the same in its `How`, it is that one: counts, lines, rule, source. */
export interface Told {
  sign?: Sign;
  title: string;
  /** The colour of a state, beside its title where no sign stands. */
  tone?: Tone;
  /** Of what it is, under the title. */
  of?: string;
  value?: { text: string; unit?: string; tone?: Tone };
  states?: { label: string; tone: Tone }[];
  /** What it is, in one sentence. */
  counts: string;
  /** The sum that makes it. */
  lines?: Step[];
  /** The parts it is made of, each list one bar. */
  shares?: { label?: string; of: Share[] }[];
  /** Month by month, or by half month or week: `months` are their names. `at`: the one that the figure is of. */
  months?: { label: string; months: string[]; values: (number | null)[]; at?: number };
  /** The days of an order on one line. */
  days?: { files: string; start: string; ready: string; /** None: nobody knows how late it is. */ late: number | null };
  /** Where a state stands among the others, the most severe first. */
  scale?: { steps: { label: string; look: Look }[]; at: number };
  /** `of` and `by`: a second line under each. */
  facts?: { label: string; of?: string; value: string; by?: string; tone?: Tone }[];
  /** The rule behind it, or what is good to know beside it. */
  rule?: string;
  /** Which files it comes from. */
  source?: string;
  /** What a press on it does. */
  press?: string;
}
/** A page answers: with a card, with the name of a thing that has one of its own, or with nothing. */
export type Answer = Told | Thing | null | undefined;
export const isThing = (a: Told | Thing): a is Thing => "kind" in a;

/** `row`: the key of the row, null for the head itself. `column`: the head of the cell, as it is written. */
type Tell = (row: string | null, column: string) => Answer;
const lists = new WeakMap<Element, Tell>();
/** The list in `box` answers for its cells. It costs nothing until somebody rests on one. A row says its key in a hidden `data-row`. */
export function useTells(box: RefObject<Element | null>, tell: Tell | undefined): void {
  // After every draw: a list can wait for its rows, and has no box until then.
  useEffect(() => {
    if (!box.current) return;
    if (tell) lists.set(box.current, tell);
    else lists.delete(box.current);
  });
}
/** The row that a key stands for is looked up when somebody rests on it. */
export const byRow = <T>(rows: T[], keyOf: (row: T) => string, tells: ((row: T, column: string) => Answer) | undefined): Tell => (key, column) => {
  const row = tells && rows.find((r) => keyOf(r) === key);
  return row && tells(row, column);
};
export function askList(cell: Element, row: string | null, column: string): Answer {
  for (let e: Element | null = cell; e; e = e.parentElement) {
    const list = lists.get(e);
    if (list) return list(row, column);
  }
  return null;
}
/** The parts that are there: a name, how much, and its colour. */
export const parts = <L extends Share["look"]>(of: [label: string, qty: number | null | undefined, look: L][]) => of.filter(([, qty]) => qty).map(([label, qty, look]) => ({ label, qty: qty!, look }));

const marked = new WeakMap<Element, () => Answer>();
/** For one thing outside a list: `<li ref={telling(() => …)}>`. What it says is made when somebody rests on it. */
export const telling = (make: () => Answer) => (el: Element | null) => { if (el) marked.set(el, make); };
export const askMarked = (el: Element): Answer => marked.get(el)?.();
