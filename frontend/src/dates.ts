/** Rows over dates: where a day stands on them, and how the months are cut. The views that draw them share it (DateRows.tsx). */
import { addDays, daysBetween, type Format } from "hadi-ui";
import type { Mark } from "./api/arrivals";
import type { By, Figures, PeriodRow, Span } from "./api/materials";
import type { Held, OrderRow } from "./api/orders";
import { keyIn } from "./pages/periods";
import type { Look } from "./Plot";
import { NO_DATE_SHORT, type Level } from "./words/dates";

/** Something on the axis. `at` and `size` are shares of its whole length, from 0 to 1. */
export interface Cell {
  key: string;
  label: string;
  at: number;
  size: number;
}
export interface Month extends Cell {
  year?: string;
}
export interface Axis {
  months: Month[];
  /** What each month is cut into, and the day each begins on where they stand close. With whole months they are the months again. */
  cuts: (Cell & { short: string })[];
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
const BEGIN: Record<Exclude<By, "day">, number[]> = { month: [1], half: [1, 16], week: [1, 8, 15, 22] };
const cutsOf = (by: By, month: string): number[] => (by === "day" ? Array.from({ length: daysBetween(month, after(month)) }, (_, i) => i + 1) : BEGIN[by]);

export function axisOf(months: string[], by: By, format: Format): Axis {
  const days = daysOf(months);
  const cell = (key: string, label: string, from: string, to: string): Cell => ({ key, label, at: shareOf(from, days), size: daysBetween(from, to) / days.many });
  return {
    months: months.map((m, i) => ({ ...cell(m, format.monthShort(m), m, after(m)), year: yearOf(m, i) })),
    cuts: months.flatMap((m) => cutsOf(by, m).map((d, i, all) => {
      const from = addDays(m, d - 1);
      const to = all[i + 1] ? addDays(m, all[i + 1]! - 1) : after(m);
      const last = Number(addDays(to, -1).slice(8));
      return { ...cell(from, d === last ? String(d) : `${d}–${last}`, from, to), short: String(d) };
    })),
  };
}
/** The year stands at the first month and at each January. */
const yearOf = (month: string, i: number) => (i === 0 || month.slice(5, 7) === "01" ? month.slice(0, 4) : undefined);

/** Every period as wide as the others: a map is read by its squares. The one without a day stands among those of its month. */
export function evenly(periods: (Span | { first: string; last?: undefined })[], format: Format): Axis {
  const size = 1 / periods.length;
  const months: Month[] = [];
  const cuts = periods.map((t, i) => {
    const month = `${t.first.slice(0, 7)}-01`;
    const there = months.at(-1);
    if (there?.key === month) there.size += size;
    else months.push({ key: month, label: format.monthShort(month), year: yearOf(month, months.length), at: i * size, size });
    return { key: keyIn(t), label: t.last === null ? NO_DATE_SHORT : t.last ? `${Number(t.first.slice(8))}–${Number(t.last.slice(8))}` : "", short: t.last === null ? "?" : String(Number(t.first.slice(8))), at: i * size, size };
  });
  return { months, cuts };
}

// ------------------------------------------------------------------ a square of the map

export const sum = (of: (number | null)[]) => of.reduce<number>((all, q) => all + (q ?? 0), 0);
/**
 * Red is what the first page counts too (R070): a material that runs short in the months of the page, in each period that
 * ends below zero. One that is below zero for some days, and not at the end of a month, does not run short.
 * `conditions`: judged by all months of the page, however near one of them is looked at. `before`: what was asked for
 * before the first of these periods and is not in `r.demand`.
 */
export function levelsOf(r: Pick<Figures, "balances" | "demand" | "hangs"> & Partial<Pick<PeriodRow, "carried" | "missed">>, conditions: Figures["conditions"], before = 0): Level[] {
  let asked = Math.max(before, -(r.carried ?? 0));
  return r.balances.map((balance, i) => {
    asked += r.demand[i] ?? 0;
    if (balance == null) return "unknown";
    if (conditions.includes("excluded")) return "out"; // it raises no alert (R042)
    if (balance < 0) {
      if (!conditions.includes("short")) return "dip";
      const part = asked > 0 ? -balance / asked : 1;
      return part <= 1 / 3 ? "less1" : part <= 2 / 3 ? "less2" : "less3";
    }
    return r.missed?.[i] ? "dip" : r.hangs[i] ? "hangs" : "enough";
  });
}

// ------------------------------------------------------------------ the strip of an order

export interface Strip {
  /** The line under it all: from the day of the files to its Start, and on to a delivery that comes after it. */
  runs: { at: number; size: number } | null;
  /** The part with a meaning: all is there and it can wait, or it is late. `open`: nobody knows its end. */
  bar: { at: number; size: number; look: Look; open: boolean } | null;
  /** Null: it has none, or it is not among these days. */
  start: number | null;
  /** What of it lies before these days, and after them. Null: nothing. */
  before: Beside | null;
  after: Beside | null;
  dots: Dot[];
}
export interface Beside {
  /** Its Start. */
  start: string | null;
  /** The day it can start, where that is another one. */
  ready: string | null;
  marks: Mark[];
}
/** Deliveries that would lie on each other are one mark. */
interface Dot {
  at: number;
  /** One of them at least. */
  late: boolean;
  marks: Mark[];
}
/** As wide as a mark with a number in it. One that is late and one that is not stand apart, as long as each can be seen. */
const [APART, SEEN] = [18, 9];
const inside = (share: number) => Math.min(1, Math.max(0, share));

/** `marks`: undefined while they are read. `room`: the width of the days on the screen. `cutoff`: the day of the files. */
export function stripOf(r: Pick<OrderRow, "start" | "status" | "ready">, marks: Mark[] | undefined, days: Days, cutoff: string, room: number): Strip {
  const at = (day: string) => shareOf(day, days);
  const dated = (marks ?? []).filter((m): m is Mark & { day: string } => !!m.day);
  const beside = (out: (day: string) => boolean): Beside | null => {
    const of = { start: r.start && out(r.start) ? r.start : null, ready: r.ready && r.status !== "ready" && out(r.ready) ? r.ready : null, marks: dated.filter((m) => out(m.day)) };
    return of.start || of.ready || of.marks.length ? of : null;
  };
  const dots: Dot[] = [];
  for (const m of dated) {
    if (m.day < days.first || m.day >= days.until) continue;
    const here = at(m.day);
    const there = dots.at(-1);
    if (there && (here - there.at) * room < (there.late === m.late ? APART : SEEN)) {
      there.marks.push(m);
      there.late ||= m.late;
    } else dots.push({ at: here, late: m.late, marks: [m] });
  }
  const strip: Strip = { runs: null, bar: null, start: null, before: beside((d) => d < days.first), after: beside((d) => d >= days.until), dots };
  if (!r.start) return strip;
  const [start, from] = [at(r.start), at(cutoff)];
  const between = (a: number, b: number) => (b > a && b > 0 && a < 1 ? { at: inside(a), size: inside(b) - inside(a) } : null);
  const bar = (a: number, b: number, look: Look, open = false) => ((of) => of && { ...of, look, open })(between(a, b));
  const of = {
    // Whoever has everything can begin at once: up to the Start it can wait, and after it, it waits already.
    ready: () => bar(Math.min(from, start), Math.max(from, start), "good"),
    covered: () => (r.ready ? bar(at(r.ready), start, "ahead") : null),
    // Late for a part of it alone, it is there before its own Start (R022).
    late: () => (r.ready ? bar(Math.min(start, at(r.ready)), Math.max(start, at(r.ready)), "unsure") : null),
    short: () => bar(start, Infinity, "less", true),
    data: () => bar(start, Infinity, "check", true),
    none: () => null,
  };
  // Where nobody knows the end, the line goes on to the last delivery that has a day.
  const last = r.ready ? null : dated.at(-1);
  return { ...strip, runs: between(Math.min(from, start), Math.max(start, last ? at(last.day) : start)), bar: of[r.status](), start: start < 0 || start >= 1 ? null : start };
}
/** What of an order has no day, by what has to be done about it, in the order of the book. */
export function undated(held: Held[]) {
  const many = { check: 0, confirm: 0, buy: 0, start: 0 };
  for (const h of held) if (h.kind !== "advance") many[h.kind]++;
  return (["check", "confirm", "buy", "start"] as const).filter((k) => many[k]).map((kind) => ({ kind, many: many[kind] }));
}
