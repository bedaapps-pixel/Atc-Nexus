/** What the page that is open lends to the action ring, which stands outside of it. The ring asks when it is opened. */
import { useEffect } from "react";
import type { Months } from "../range";

interface Offers {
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
