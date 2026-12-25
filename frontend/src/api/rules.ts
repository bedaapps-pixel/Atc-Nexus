/** The fixed rules as the calculation has them (R049). */
import { get } from "./call";

export interface Rules {
  /** One more whenever the calculation gives other results than before. */
  version: number;
  orderStates: string[];
  materialRoots: string[];
  deliveryStatus: string;
  tolerance: string;
  /** From this day of a month on, what is due can be used on the first of the next. */
  deferralDay: number;
  /** An example due on the last day before that one, and one due on it. */
  usable: { due: string; from: string }[];
  /** For two starts: the latest day a delivery may be due on. */
  ask: { start: string; by: string }[];
  months: { usual: number; most: number };
  /** Days. */
  staleAfter: number;
  oldStart: number;
  stillComing: number;
}

export const rules = () => get<Rules>("/api/rules");
