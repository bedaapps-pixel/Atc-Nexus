/** What brings one order to its planned day, step by step. Everything here is advice: nothing is moved, sent or bought. */
import { get } from "./call";
import type { Check, State } from "./orders";

interface About {
  code: string;
  uom: string;
  name: string;
}
/** Something in the files has to be put right first. */
export interface CheckStep extends About {
  do: "check";
  kind: "check" | "start";
  check: Check;
}
/** Another order hands over what it cannot use yet. */
export interface MoveStep extends About {
  do: "move";
  qty: number;
  /** Who gets it: this order, or one that makes a part for it. */
  to: number;
  via: string;
  giver: {
    n: number;
    ref: string;
    status: State;
    /** The other materials it waits for in any case. */
    waits: string[];
    /** How it gets it back: the day a dated delivery brings it, and how much hangs on a late one or has to be bought. */
    back: string | null;
    late: number;
    buy: number;
  };
}
/** Somebody has to answer, or it has to be bought. */
export interface AskStep extends About {
  do: "call" | "earlier" | "buy";
  key: string;
  qty: number;
  /** The last day on which it may arrive. Null: that day has passed. */
  by: string | null;
  supplier: string;
  po: string;
  due: string | null;
  days: number | null;
  still: boolean;
  /** It was due by today: it is asked where it is. */
  come: boolean;
  /** So much of it is on quality hold, with `buy`: a release comes before a purchase. */
  held: number;
  /** The days that the supplier promised for it and that the files do not have yet. */
  promised: string[];
  /** How many other orders the same answer helps. */
  others: number;
}
export type Step = CheckStep | MoveStep | AskStep;
export interface Rescue {
  revision: number;
  order: { n: number; ref: string; sec: string; product: string; start: string | null; status: State; ready: string | null };
  /** So many months hold its start: a page that shows fewer does not have its rows. */
  months: number;
  /** How many things hold it now. */
  held: number;
  steps: Step[];
  /** When it could start if every step comes through, and by when they have to. `why`: there is no such day. */
  then: { day: string | null; by: string | null; why: "" | "check" | "late" };
}

export const rescue = (n: number, revision: number) => get<Rescue>(`/api/orders/${n}/rescue?revision=${revision}`);
