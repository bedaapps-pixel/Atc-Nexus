/** The months a page shows: so many from the month of the files on, or a range of one's own that begins later (T106, p17). */

/** `2027-01.3`: three months from January 2027 on. One value, so that it is a key, is compared and is handed on as a number of months is. */
export type Range = `${string}.${number}`;
export type Months = number | Range;
/** A plan has the twelve months from that of its files on. */
export const REACH = 12;

const RANGE = /^(\d{4}-\d\d)\.(\d+)$/;
export const isRange = (said: string): said is Range => RANGE.test(said);
/** `first`: a day of its first month, or that month. */
export const rangeOf = (first: string, months: number): Range => `${first.slice(0, 7)}.${months}`;
/** The two names under which every address and every request has it. */
export function asked(months: Months): { from?: string; months: number } {
  if (typeof months === "number") return { months };
  const at = months.lastIndexOf(".");
  return { from: months.slice(0, at), months: Number(months.slice(at + 1)) };
}

/** `2027-01`, and not a thirteenth month. */
export const isMonth = (said: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(said);
/** A number of months that a plan can have, or none. */
export const countOf = (said: string): number | undefined => (/^\d{1,2}$/.test(said) && Number(said) >= 1 && Number(said) <= REACH ? Number(said) : undefined);
type Get = (name: string) => string;
type Change = Record<string, string | null>;
/** What the address of a page asks for. Whether the plan has these months is said by the server. */
export function monthsIn(get: Get, otherwise: number): Months {
  const said = get("months");
  if (isRange(said)) return said;
  const count = countOf(said) ?? otherwise;
  return get("from") ? rangeOf(get("from"), count) : count;
}

/** The month that a day is in, as the months of the server are written. */
export const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
/** The twelve months of a plan, by their first days. */
export function monthsAfter(day: string): string[] {
  const [year, month] = day.split("-").map(Number) as [number, number];
  return Array.from({ length: REACH }, (_, i) => {
    const at = month - 1 + i;
    return `${year + Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}-01`;
  });
}
/** The first day of its last month. */
export const lastOf = (first: string, count: number) => monthsAfter(first)[count - 1] ?? first;
/** The first days of the months of a period, as far as the plan has them. `cutoff`: the day of its files. */
export function firstsOf(months: Months, cutoff: string): string[] {
  const [every, { from, months: count }] = [monthsAfter(cutoff), asked(months)];
  const skip = from ? every.findIndex((m) => m.startsWith(from)) : 0;
  return skip < 0 ? [] : every.slice(skip, skip + count);
}
/** Whether a plan has all of them: `cutoff` is the day of its files. */
export function isWithin(months: Months, cutoff: string): boolean {
  const { from, months: count } = asked(months);
  const skip = from ? monthsAfter(cutoff).findIndex((m) => m.slice(0, 7) === from) : 0;
  return skip >= 0 && count >= 1 && skip + count <= REACH;
}
/** The months of an answer, for a link: a number of them, or a range where they begin later than the files. */
export const spanOf = (firsts: string[], cutoff: string): Months => (firsts[0]!.slice(0, 7) > cutoff.slice(0, 7) ? rangeOf(firsts[0]!, firsts.length) : firsts.length);
/** How many months a page that always begins with that of the files has to show to reach the end of a range. */
export function reaching(months: Months, cutoff: string): number {
  const { from, months: count } = asked(months);
  const skip = from ? monthsAfter(cutoff).findIndex((m) => m.startsWith(from)) : 0;
  return Math.min(REACH, Math.max(0, skip) + count);
}

/** For the kept views of a page: a view holds the months under one name (`PAGES` in kept.ts), so a range is kept as one value. */
export function keptIn(view: { get: Get; set: (change: Change) => void }, otherwise: number) {
  return {
    get: (name: string) => (name === "months" && view.get("from") ? String(monthsIn(view.get, otherwise)) : view.get(name)),
    set: (change: Change) => view.set("months" in change ? { ...change, ...inAddress(change.months!) } : change),
  };
}
/** What is written into the address for a period that was chosen. `null`: the months a plan opens with. */
export function inAddress(months: string | null): Change {
  if (!months || !isRange(months)) return { from: null, months };
  const { from, months: count } = asked(months);
  return { from: from!, months: String(count) };
}
