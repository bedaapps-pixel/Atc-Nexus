/** The words of the two views that lay rows over dates: the timeline of MO Readiness and the map of Material Explorer (T140, T141). */
import type { Kind } from "../api/orders";
import type { Look } from "../Plot";

export type Shape = "list" | "timeline" | "map";
export const SHAPES: Record<Shape, string> = { list: "List", timeline: "Timeline", map: "Map" };
export const SHOW_AS = "Show as";

export const TIMELINE = {
  before: "Earlier",
  after: "Later",
  none: "No day yet",
  noneShort: "No day",
  noStart: "No start date",
  start: "Start",
  can: (day: string) => `Can start ${day}`,
  now: "Can start now",
  late: "Comes after the Start",
  inTime: "Comes in time",
  unread: "When the deliveries come could not be read.",
  again: "Read them again",
  /** On paper alone: it was printed before all of them were there. */
  notAll: "Not every delivery is marked here: they were still being read. Print it again in a moment.",
  means: "Each strip is an order. Point at it to see what it waits for, press it to open the order.",
};
/** What stands under “No day yet”: short on its mark, whole for whoever points at it or hears it. */
export const UNDATED: Record<Exclude<Kind, "advance">, { short: string; says: string; look: Look }> = {
  check: { short: "to check", says: "to put right in Odoo", look: "check" },
  confirm: { short: "no date", says: "late, without a new date", look: "unsure" },
  buy: { short: "to buy", says: "not ordered yet", look: "less" },
  start: { short: "part starts late", says: "part that starts after the order", look: "unsure" },
};
export const TIMELINE_LEGEND: { mark: string; look?: Look; label: string }[] = [
  { mark: "start", label: "Start" },
  { mark: "dot", look: "ahead", label: "Comes in time" },
  { mark: "dot", look: "unsure", label: "Comes after the Start" },
  { mark: "bar", look: "good", label: "All is in stock" },
  { mark: "bar", look: "ahead", label: "All is there, days to spare" },
  { mark: "bar", look: "unsure", label: "Days late" },
  { mark: "open", look: "less", label: "Nobody knows the end" },
  { mark: "now", label: "Day of the files" },
];

/** What a square of the map says. The three reds are how much of what was asked for by then is missing. */
export type Level = "enough" | "hangs" | "dip" | "less1" | "less2" | "less3" | "unknown" | "out";
/** Over a narrow column, for `NO_DATE`. */
export const NO_DATE_SHORT = "No day";
export const MAP = {
  short: "Materials short",
  balance: "Balance",
  demand: "Demand",
  incoming: "Incoming",
  dip: (qty: string, day: string) => `${qty} on ${day}`,
  from: (month: string) => `Runs short from ${month}`,
  unread: "The figures of this time could not be read.",
  again: "Read them again",
  means: "Red: the balance is below zero at the end of the period. On top stands how many of these materials are short then. Press a square to see what makes it.",
};
export const MAP_LEGEND: { level: Level | "comes"; label: string }[] = [
  { level: "less1", label: "Up to a third of the need is missing" },
  { level: "less2", label: "Up to two thirds" },
  { level: "less3", label: "More" },
  { level: "dip", label: "Short on a day, enough at the end" },
  { level: "hangs", label: "Enough only if a late delivery comes" },
  { level: "enough", label: "Enough" },
  { level: "unknown", label: "Not known" },
  { level: "comes", label: "A delivery comes" },
];
