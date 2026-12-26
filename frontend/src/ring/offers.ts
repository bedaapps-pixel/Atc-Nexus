/** What the page that is open lends to those that stand outside of it: the action ring asks when it is opened, and Ask AI while it works on the page (src/run). */
import { useEffect } from "react";
import type { Step } from "../api/ring";
import type { Months } from "../range";
import type { Of } from "../run/store";

/** What came of a form that somebody else opened: the person saved it, left it, or it was refused and the page says why. */
export type Outcome = "done" | "left" | "fault";
export interface Offers {
  /** What its green button does. */
  excel: () => void;
  /** The period it shows, and its own way to another one, as `inAddress` takes it. */
  months: { at: Months; show: (to: string | null) => void };
  /** The list over the whole window, and back. */
  full: { on: boolean; turn: () => void };
  /** What it is called, and what of it is shown. */
  shows: { title: string; shows: string };
  /** A reason was written about an order: it reads its list again. */
  reread: () => void;
  /** Its list. `at`: the address it was drawn for. `sort`: false when it has no such column. `clear`: without what was ticked and sorted in its heads. */
  list: { at: string; state: "ready" | "reading" | "fault"; count: () => number; says: () => string; sort?: (id: string, desc: boolean) => boolean; clear?: () => void };
  /** The form that excludes materials. `tick`: false when one of them is not found. `write`: false when other words stand there, which stay. `came`: what the person makes of it. */
  exclude: { tick: (keys: string[]) => Promise<boolean>; write: (why: string) => boolean; came: () => Promise<Outcome> };
  /** Asks whether these excluded materials are to count again. Null: one of them is not on the list. */
  countAgain: (keys: string[]) => Promise<Outcome> | null;
  /** The ring itself: keeps a macro of the person, and says so. */
  macro: (label: string, steps: Step[]) => Promise<void>;
  /** Ask AI: carries steps out because the person asked for it. */
  begin: (of: Of) => void;
}
const now: Partial<Offers> = {};
export const offered = <K extends keyof Offers>(what: K): Offers[K] | undefined => now[what];

/** Lent for as long as it is drawn, as it was drawn last. */
export function useOffer<K extends keyof Offers>(what: K, of: Offers[K] | undefined): void {
  useEffect(() => {
    now[what] = of;
    return () => {
      if (now[what] === of) delete now[what];
    };
  });
}
