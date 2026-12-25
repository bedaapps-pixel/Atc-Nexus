/** Rows over dates: where a day stands on them, and how the months are cut. The views that draw them share it (DateRows.tsx). */
import { addDays, daysBetween, type Format } from "hadi-ui";
import type { Mark } from "./api/arrivals";
import type { Held, OrderRow } from "./api/orders";
import type { Step } from "./words/dates";

/** Something on the axis. `at` and `size` are shares of its whole length, from 0 to 1. */
export interface Cell {
  key: string;
  label: string;
  at: number;
  size: number;
}
export interface Axis {
  months: Cell[];
  /** What each month is cut into. With whole months they are the months again. */
  cuts: Cell[];
}
/** The days that are drawn: from the first of a month to the end of another. `until` is the day after the last. */
export interface Days {
  first: string;
  until: string;
  many: number;
}
const after = (month: string) => `${addDays(month, 31).slice(0, 7)}-01`;
/** `months`: the first day of each, one after the other. */
export function daysOf(months: string[]): Days {
  const [first, until] = [months[0]!, after(months.at(-1)!)];
  return { first, until, many: daysBetween(first, until) };
}
/** Where a day begins, as a share. Below 0 or from 1 on: it is not drawn. */
export const shareOf = (day: string, { first, many }: Days) => daysBetween(first, day) / many;

/** The days on which a cut begins (R040): half months on the 16th, weeks on the 8th, the 15th and the 22nd. */
const BEGIN: Record<Exclude<Step, "day">, number[]> = { month: [1], half: [1, 16], week: [1, 8, 15, 22] };
export const cutsOf = (step: Step, month: string): number[] => (step === "day" ? Array.from({ length: daysBetween(month, after(month)) }, (_, i) => i + 1) : BEGIN[step]);
/** How many cuts there are at most in a month: what each needs of room is told once. */
export const CUTS: Record<Step, number> = { month: 1, half: 2, week: 4, day: 31 };

export function axisOf(months: string[], step: Step, format: Format): Axis {
  const days = daysOf(months);
  const cell = (key: string, label: string, from: string, to: string): Cell => ({ key, label, at: shareOf(from, days), size: daysBetween(from, to) / days.many });
  return {
    months: months.map((m, i) => cell(m, monthLabel(m, i, format), m, after(m))),
    cuts: months.flatMap((m) => cutsOf(step, m).map((d, i, all) => {
      const from = addDays(m, d - 1);
      const to = all[i + 1] ? addDays(m, all[i + 1]! - 1) : after(m);
      const last = Number(addDays(to, -1).slice(8));
      return cell(from, d === last ? String(d) : `${d}–${last}`, from, to);
    })),
  };
}
/** The year stands at the first month and at each January. */
export const monthLabel = (month: string, i: number, format: Format) => (i === 0 || month.slice(5, 7) === "01" ? `${format.monthShort(month)} ${month.slice(0, 4)}` : format.monthShort(month));

// ------------------------------------------------------------------ the strip of an order

export type Tone = "good" | "ahead" | "unsure" | "less" | "check";
export interface Strip {
  /** The time before its Start: from the day of the files on. */
  runs: { at: number; size: number } | null;
  /** The part with a meaning: all is there and it can wait, or it is late. `open`: nobody knows its end. */
  bar: { at: number; size: number; tone: Tone; open: boolean } | null;
  /** Null: it has none, or it is not among these days. */
  start: number | null;
  /** Its Start, when it lies before these days. */
  before: string | null;
  /** The last day of it, when that lies after these days. */
  after: string | null;
  dots: Dot[];
}
/** Deliveries that would lie on each other are one mark. */
export interface Dot {
  at: number;
  late: boolean;
  marks: Mark[];
}
/** As wide as a mark with a number in it. */
const APART = 18;
const inside = (share: number) => Math.min(1, Math.max(0, share));

/** `marks`: undefined while they are read. `room`: the width of the days on the screen. `cutoff`: the day of the files. */
export function stripOf(r: Pick<OrderRow, "start" | "status" | "ready" | "lateDays">, marks: Mark[] | undefined, days: Days, cutoff: string, room: number): Strip {
  const at = (day: string) => shareOf(day, days);
  const dated = (marks ?? []).filter((m): m is Mark & { day: string } => !!m.day);
  const last = [r.ready, ...dated.map((m) => m.day)].filter((d): d is string => !!d && d >= days.until).sort().at(-1) ?? null;
  const dots: Dot[] = [];
  for (const m of dated) {
    if (m.day >= days.until) continue;
    const [here, late] = [inside(at(m.day)), !!r.start && m.day > r.start];
    const there = dots.at(-1);
    if (there && there.late === late && (here - there.at) * room < APART) there.marks.push(m);
    else dots.push({ at: here, late, marks: [m] });
  }
  if (!r.start) return { runs: null, bar: null, start: null, before: null, after: last, dots };
  const start = at(r.start);
  const from = inside(at(cutoff));
  const between = (a: number, b: number, tone: Tone, open = false) => ({ at: inside(a), size: inside(b) - inside(a), tone, open });
  const bar = {
    // Whoever has everything can begin at once: from that day to the Start it can wait, and after it, it waits already.
    ready: () => between(Math.min(from, start), Math.max(from, start), "good"),
    covered: () => (r.ready ? between(Math.min(at(r.ready), start), start, "ahead") : null),
    late: () => (r.ready ? between(start, at(r.ready), "unsure") : null),
    short: () => between(start, 1, "less", true),
    data: () => between(start, 1, "check", true),
    none: () => null,
  }[r.status]();
  return {
    runs: start > from ? { at: from, size: inside(start) - from } : null,
    bar,
    start: start < 0 || start >= 1 ? null : start,
    before: start < 0 ? r.start : null,
    after: last,
    dots,
  };
}
/** What of an order has no day, by what has to be done about it, in the order of the book. */
export function undated(held: Held[]) {
  const many = { check: 0, confirm: 0, buy: 0, start: 0 };
  for (const h of held) if (h.kind !== "advance") many[h.kind]++;
  return (["check", "confirm", "buy", "start"] as const).filter((k) => many[k]).map((kind) => ({ kind, many: many[kind] }));
}
