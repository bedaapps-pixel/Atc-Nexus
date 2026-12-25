/** The words of the two views that lay rows over dates: the timeline of MO Readiness and the map of Material Explorer (T140, T141). */
import type { Kind } from "../api/orders";
import type { Look } from "../Plot";
import type { By } from "../api/materials";

export type Shape = "list" | "timeline" | "map";
export const SHAPES: Record<Shape, string> = { list: "List", timeline: "Timeline", map: "Map" };
export const SHOW_AS = "Show as";

/** How far the days are drawn apart. The figures stay as they are. */
export type Step = By | "day";
export const STEP: Record<Step, string> = { month: "By month", half: "By half month", week: "By week", day: "By day" };
export const STEPS = "Cut the months";

export const TIMELINE = {
  before: "Earlier",
  after: "Later",
  none: "No day yet",
  noStart: "No start date",
  start: "Start",
  files: "Day of the files",
  unread: "When the deliveries come could not be read.",
  again: "Read them again",
  means: "Each strip is an order. Point at it to see what it waits for, press it to open the order.",
};
/** What stands under “No day yet”: short on its mark, whole for whoever points at it or hears it. */
export const UNDATED: Record<Exclude<Kind, "advance">, { short: string; says: string; look: Look }> = {
  check: { short: "to check", says: "to put right in Odoo", look: "check" },
  confirm: { short: "no date", says: "late, without a new date", look: "unsure" },
  buy: { short: "to buy", says: "not ordered yet", look: "less" },
  start: { short: "starts", says: "part that starts after the order", look: "unsure" },
};
export const TIMELINE_LEGEND: { mark: string; look?: Look; label: string }[] = [
  { mark: "start", label: "Start" },
  { mark: "dot", look: "ahead", label: "A material comes in time" },
  { mark: "dot", look: "unsure", label: "It comes after the Start" },
  { mark: "bar", look: "good", label: "All is there" },
  { mark: "bar", look: "ahead", label: "All is there before the Start" },
  { mark: "bar", look: "unsure", label: "Days late" },
  { mark: "open", look: "less", label: "No end in sight" },
  { mark: "now", label: "Day of the files" },
];

export type Level = "enough" | "comes" | "hangs" | "dip" | "less1" | "less2" | "less3" | "unknown" | "out";
export const MAP = {
  short: "Materials short",
  means: "Red: the balance is below zero at the end of the period. Press a square to see what makes it.",
};
export const MAP_LEGEND: { level: Level; label: string }[] = [
  { level: "less1", label: "Missing: up to a third of what was asked for by then" },
  { level: "less2", label: "Up to two thirds" },
  { level: "less3", label: "More" },
  { level: "dip", label: "Short on a day, enough at the end" },
  { level: "hangs", label: "Enough only if a late delivery comes" },
  { level: "unknown", label: "Not known" },
  { level: "enough", label: "Enough" },
  { level: "comes", label: "A delivery comes" },
];
