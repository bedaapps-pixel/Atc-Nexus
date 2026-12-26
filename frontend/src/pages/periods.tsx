/** Which periods Material Explorer shows (T081): by month, half month or week, from which month on, and how many months. The choice stands in the address. */
import { type Format } from "hadi-ui";
import type { Batch, Data } from "../api/data";
import type { By, Cut, Figures, Missed, PeriodRow } from "../api/materials";
import { Chooser } from "../Chooser";
import { MONTHS } from "../parts";
import { countOf, monthsAfter, rangeOf, REACH, type Months } from "../range";
import { quantity } from "../quantity";
import { BY, NO_DATE } from "../words/periods";

const COUNTS = [1, 2, ...MONTHS];

/** What the address asks for, as far as the plan reaches. */
export interface View {
  by: By;
  /** Which of `every` it begins with: 0 is the month of the files. */
  skip: number;
  count: number;
  /** All months of the plan, and those a range can be long. */
  every: string[];
  counts: number[];
  /** The cut where nobody chose one: the map opens by week. It is left out of the address. */
  usual: By;
  /** What the server is asked for beside the number of months. Null: whole months from that of the files on, as every other page shows them. */
  cut: Cut | null;
  /** What a link to another page takes along: the same range; or as many whole months as hold the same orders. */
  reach: Months;
  /** The address asks for more months than are left. */
  short: boolean;
}

export function viewOf(get: (name: string) => string, plan: Data, active: Batch): View {
  const every = monthsAfter(active.cutoff);
  const usual = get("show") === "map" ? "week" : "month";
  const by = (["month", "half", "week"] as const).find((b) => b === get("by")) ?? usual;
  const skip = Math.max(0, every.findIndex((m) => m.slice(0, 7) === get("from")));
  const left = REACH - skip;
  const asked = countOf(get("months")) ?? plan.defaultMonths;
  const count = Math.min(asked, left);
  return {
    by, usual, skip, count, every,
    counts: [...new Set([...COUNTS.filter((c) => c < left), left, count])].sort((a, b) => a - b),
    cut: skip || by !== "month" ? { ...(skip && { from: every[skip]!.slice(0, 7) }), ...(by !== "month" && { by }) } : null,
    reach: skip ? rangeOf(every[skip]!, count) : ([1, ...MONTHS].find((m) => m >= count) ?? REACH),
    short: asked > left,
  };
}

/** `set` puts the choice into the address. What a plan opens with is left out of it. */
export function Periods({ of, plan, format, set }: { of: View; plan: Data; format: Format; set: (change: Record<string, string | null>) => void }) {
  const month = (m: string) => `${format.monthShort(m)} ${m.slice(0, 4)}`;
  return (
    <>
      <Chooser label="Cut the months" value={of.by} onChange={(v) => set({ by: v === of.usual ? null : v })} options={(["month", "half", "week"] as const).map((b) => ({ value: b, label: BY[b].label }))} />
      <Chooser label="First month" value={String(of.skip)} onChange={(v) => set({ from: v === "0" ? null : of.every[Number(v)]!.slice(0, 7) })} options={of.every.map((m, i) => ({ value: String(i), label: `From ${month(m)}` }))} />
      <Chooser label="Period" value={String(of.count)} onChange={(v) => set({ months: Number(v) === plan.defaultMonths ? null : v })} options={of.counts.map((c) => ({ value: String(c), label: c === 1 ? "1 month" : `${c} months` }))} />
    </>
  );
}

/** The key of a period in an address: its first day. The one without a day has none. */
export const keyIn = (t: { first: string; last?: string | null }) => (t.last === null ? "late" : t.first);
/** “22–31 Dec”, “No date yet”, and a whole month by its name. The year stands where there is room. */
export function named(t: { first: string; last?: string | null }, by: By, format: Format, year = false): string {
  if (t.last === null) return NO_DATE;
  if (by === "month" || !t.last) return year ? format.month(t.first) : format.monthShort(t.first);
  const [from, to] = [Number(t.first.slice(8)), Number(t.last.slice(8))];
  const days = `${from}${to > from ? `–${to}` : ""} ${format.monthShort(t.first)}`;
  return year ? `${days} ${t.first.slice(0, 4)}` : days;
}
/** Where a month begins, a line stands before its first period. */
export const begins = (t: { first: string; last?: string | null }) => t.last !== null && t.first.endsWith("-01");
/** What was missing on a day stands under a balance that ends with enough; under one below zero it would say less than that. */
export const missedAt = (r: Pick<Figures, "balances"> & Partial<Pick<PeriodRow, "missed">>, i: number) => ((r.balances[i] ?? -1) >= 0 ? r.missed?.[i] : null);
/** “−200 on 1 Mar”: what is missing on that day, whatever its period ends with (A26). */
export const MissedOn = ({ of, format, say = quantity }: { of: Missed; format: Format; say?: typeof quantity }) => <small className="nx-missed"><span>{say(of.qty)}</span> <span>on {format.dateShort(of.day)}</span></small>;
