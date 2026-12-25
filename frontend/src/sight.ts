/**
 * How far one has gone into the time of a chart: which months are in sight, and how they are cut (R040). Every chart
 * with dates goes by these steps, so that the wheel means one thing everywhere. The figures of each step are the server's.
 */
import type { By } from "./api/materials";
import { isMonth, monthOf, monthsAfter } from "./range";

export interface Sight {
  /** The first day of its first month. */
  first: string;
  months: number;
  by: By;
}
/** From the coarsest cut to the finest. */
const CUTS: By[] = ["month", "half", "week", "day"];
/** So many months stand in sight at each, and from so many on it is worth a step of its own: fewer would be two or three bars. */
const STEPS: { by: By; shows: number; from: number }[] = [
  { by: "half", shows: 4, from: 3 },
  { by: "week", shows: 2, from: 2 },
  { by: "day", shows: 1, from: 1 },
];
export const monthsOf = (s: Sight): string[] => monthsAfter(s.first).slice(0, s.months);
export const same = (a: Sight, b: Sight) => a.first === b.first && a.months === b.months && a.by === b.by;
export const holds = (s: Sight, month: string) => monthsOf(s).includes(month);

/** All that a chart has, by the days that its periods begin on. */
export function wholeOf(days: string[], by: By): Sight {
  const every = new Set(days.map(monthOf));
  return { first: [...every][0]!, months: every.size, by };
}

/** One step further into `month`. Null: it is cut as fine as it can be. `cuts`: those that the chart can ask for. */
export function into(now: Sight, month: string, cuts: readonly By[] = CUTS): Sight | null {
  const every = monthsOf(now);
  const at = every.indexOf(month);
  const step = STEPS.find((s) => CUTS.indexOf(s.by) > CUTS.indexOf(now.by) && cuts.includes(s.by) && now.months >= s.from);
  if (!step || at < 0) return null;
  const shows = Math.min(step.shows, now.months);
  // The month stays about where it stood, so that what is under the pointer stays under it.
  const start = now.months > 1 ? Math.round((at * (now.months - shows)) / (now.months - 1)) : 0;
  return { first: every[start]!, months: shows, by: step.by };
}
/** The steps from the whole to `now`, both with them. It follows from where one stands, so that a link and the way back find the same ones. */
export function pathOf(whole: Sight, now: Sight, cuts?: readonly By[]): Sight[] {
  const path = [whole];
  const middle = monthsOf(now)[Math.floor((now.months - 1) / 2)]!;
  if (same(whole, now)) return path;
  for (let next = into(whole, middle, cuts); next && CUTS.indexOf(next.by) < CUTS.indexOf(now.by); next = into(next, middle, cuts)) path.push(next);
  path.push(now);
  // Each step holds all of the next one: around the middle alone, one of its two months could stand beside it.
  const every = monthsOf(whole);
  const start = (s: Sight) => every.indexOf(s.first);
  for (let i = path.length - 2; i > 0; i--) {
    const [s, next] = [path[i]!, path[i + 1]!];
    path[i] = { ...s, first: every[Math.min(start(next), Math.max(start(s), start(next) + next.months - s.months))]! };
  }
  return path;
}
/** As long a time before it or after it, as far as the whole has it. Null: there is none. */
export function beside(whole: Sight, now: Sight, way: -1 | 1): Sight | null {
  const every = monthsOf(whole);
  const at = every.indexOf(now.first);
  const start = Math.min(Math.max(0, at + way * now.months), whole.months - now.months);
  return at < 0 || start === at ? null : { ...now, first: every[start]! };
}

/** In an address: `2027-02.1.day`. */
export const written = (s: Sight) => `${s.first.slice(0, 7)}.${s.months}.${s.by}`;
/** What an address says, where the chart has it. Anything else is the whole. */
export function sightOf(said: string, whole: Sight, cuts: readonly By[] = CUTS): Sight {
  const [first = "", count = "", by = ""] = said.split(".");
  const step = STEPS.find((s) => s.by === by);
  const now = { first: `${first}-01`, months: Number(count), by: by as By };
  const fits = step && isMonth(first) && cuts.includes(step.by) && CUTS.indexOf(now.by) > CUTS.indexOf(whole.by) && /^[1-9]$/.test(count) && now.months <= Math.min(step.shows, whole.months);
  return fits && monthsOf(now).every((m) => holds(whole, m)) ? now : whole;
}
/** What shows the days around `day` in this cut: for a link to one period. */
export function sightAt(whole: Sight, day: string, by: By): Sight {
  const month = monthOf(day);
  for (let now = into(whole, month); now; now = into(now, month)) if (now.by === by) return now;
  return whole;
}
