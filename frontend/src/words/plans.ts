/** The words of “Earlier plans” on Shortage Analysis (T142). */
import type { Move } from "../plans";
import type { Tone } from "../words";

/** The two views of the page. */
export const VIEW = { label: "View", now: "This plan", plans: "Earlier plans" };

export const MOVE: Record<Move, { label: string; tone: Tone; means: string }> = {
  new: { label: "New", tone: "danger", means: "Not short in the plan before" },
  worse: { label: "Worse", tone: "danger", means: "More is missing than in the plan before" },
  same: { label: "Same", tone: "neutral", means: "As much is missing as in the plan before" },
  better: { label: "Better", tone: "success", means: "Less is missing than in the plan before" },
  solved: { label: "Solved", tone: "success", means: "Short in the plan before, and not in this one" },
  open: { label: "Short", tone: "neutral", means: "There is no figure of the plan before to hold it against" },
  unknown: { label: "Not known", tone: "unknown", means: "Its data had to be put right first" },
};
export const STRIP = {
  short: (one: boolean) => (one ? "material is short" : "materials are short"),
  of: (day: string) => `Files of ${day}`,
  inUse: "the plan in use",
  than: (n: string, more: boolean, when: string) => `${n} ${more ? "more" : "fewer"} than ${when}`,
  same: (when: string) => `as many as ${when}`,
  /** Of two plans with files of one day the day alone would not say which. */
  before: (day: string, twice: boolean) => (twice ? "in the plan before" : `on ${day}`),
  oldest: "the oldest plan that is kept",
  /** From the first plan to the one in use. */
  trend: (from: number, to: number, n: number, say: (n: number) => string) => (to === from ? `No better and no worse: ${say(from)} over ${n} plans` : `${to < from ? "Better" : "Worse"}: from ${say(from)} to ${say(to)} over ${n} plans`),
  orders: (n: string, of: string) => `${n} of ${of} orders with an uncovered shortage`,
  unknown: (n: string, one: boolean) => `${n} more ${one ? "is" : "are"} not known`,
  slide: "Plan",
  play: "Play",
  pause: "Pause",
  earlier: "Earlier plan",
  later: "Later plan",
  key: { still: "Short before too", fresh: "New", solved: "Solved" },
  /** `brought` is left out for the oldest plan: there is none to hold it against. */
  says: (day: string, short: string, brought?: { fresh: string; solved: string }) => `${day}: ${short} short${brought ? `, ${brought.fresh} new, ${brought.solved} solved` : ""}`,
};
export const TABS = { all: "All short" };
export const HEADS = { shortage: "Shortage", before: "Plan before", change: "Change", all: "Over the plans", lasts: "Short for", orders: "Affected orders", now: "In use now", state: "Against the plan before" };
export const LASTS = (n: number, all: boolean) => `${n} ${n === 1 ? "plan" : "plans"}${all && n > 1 ? " or more" : ""}`;
export const NOTE = (months: number, plans: number) =>
  `The last ${plans} plans are kept. Each counts ${months} months from the month of its own files on, so a later plan reaches further. “Shortage” is that of Shortage Analysis. Excluded materials are left out of all of them.`;
export const EMPTY = {
  first: "There is no earlier plan yet",
  firstMeans: "This view holds each new plan against those before it. It fills up by itself: the last ten plans are kept.",
  none: "Nothing was short in any of these plans",
  here: (tab: string) => `No material under “${tab}” in this plan`,
};
export const PANEL = {
  chart: "Shortage in each plan",
  heads: ["Files of", "Usable", "Demand", "Receipts", "Shortage", "Affected orders"],
  why: "Shortage by plan, and what it came from",
  notAsked: "no open order asked for it",
  open: "Open it in the plan in use",
};
