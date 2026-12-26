/**
 * How this person had Ask AI change their reports (T152), as this window knows it. Its number stands in what the page
 * asks of a report, so that whoever changed it, a press here, a step of Ask AI or another window, the report is read
 * anew. It is asked for whenever a page of the reports is opened. With it come the reports that they had built, and
 * those that a Super Admin shows to everyone (T153).
 */
import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from "react";
import { lookAt } from "./api/ai";
import { ApiError, forget } from "./api/call";
import { asEveryone, bringBack, forEveryone, myReports, original, undo, type ForAll, type MyReports } from "./api/reports";
import { person } from "./api/session";
import { useWhileSeen } from "./hooks";
import type { Months } from "./range";

const NOTHING: MyReports = { version: 0, names: {}, lines: {}, undo: {}, by: {}, changed: [], removed: [], gone: [], rows: {}, built: [], everyone: {}, offAll: [] };
interface Known {
  who: number | undefined;
  mine: MyReports;
  /** The plan and the months in which its rows were counted. Empty: it was changed since. */
  counted: string;
  /** How often it was changed from here: how many rows a report has since then has to be asked for. */
  turn: number;
  /** The number it had when it was asked for first: a report that was read before that is one of this number. Null: it was changed before anybody asked. */
  first: number | null;
}
let known: Known | null = null;
const ears = new Set<() => void>();
const hear = (tell: () => void) => {
  ears.add(tell);
  return () => void ears.delete(tell);
};
const now = () => (known?.who === person() ? known : null);

/** What the server says stands there now. An answer that was overtaken by a later one says nothing. */
function told(next: MyReports, by: "read" | "changed", counted = ""): void {
  const was = now();
  if (was && next.version < was.mine.version) return;
  const same = was?.mine.version === next.version;
  if (by === "read" && same && (!next.rows || (counted === was.counted && JSON.stringify(next.rows) === JSON.stringify(was.mine.rows)))) return;
  if (was && !same) forget("/api/reports/"); // of a set-up that nobody asks for again
  known = {
    who: person(),
    mine: { ...next, rows: next.rows ?? (same ? was.mine.rows : undefined) },
    counted: next.rows ? counted : same ? was.counted : "",
    // What another window changed is known without the rows when an answer of Ask AI asked for it: whoever counts asks again.
    turn: (was?.turn ?? 0) + (by === "changed" || (was && !same && !next.rows) ? 1 : 0),
    first: was ? was.first : by === "read" ? next.version : null,
  };
  for (const tell of ears) tell();
}
/** Whoever signs in next has reports of their own. */
export const forgetMyReports = () => void (known = null);
const mineNow = () => now()?.mine ?? NOTHING;

export interface Mine {
  mine: MyReports;
  /** For the address of a report: left out as long as nothing was changed since this window was opened. */
  look: number | undefined;
}
/** Several of a page ask at once: the report and each answer of Ask AI that changed one. */
let reading: { of: string; answer: Promise<MyReports> } | null = null;
function read(revision: number, turn: number, months?: Months, built?: boolean): Promise<MyReports> {
  const of = `${person()} ${revision} ${turn} ${months} ${built}`;
  if (reading?.of === of) return reading.answer;
  const now = { of, answer: myReports(revision, months, built).finally(() => { if (reading === now) reading = null; }) };
  reading = now;
  return now.answer;
}
/**
 * Without it a page shows the reports as Nexus has them, so a failure is not worth a word: what stands there is right.
 * `months`: in which the page counts rows, `built`: also those of the reports that were built. While a plan is still worked out, or something else is counted for this person, they are not there, so it asks again.
 */
export function useMine(revision: number, onStop: (e: ApiError) => void, months?: Months, built = false): Mine {
  const at = useSyncExternalStore(hear, now);
  const stop = useEffectEvent(onStop);
  const turn = at?.turn ?? 0;
  const [waits, setWaits] = useState(false);
  const [tries, setTries] = useState(0);
  /** What was counted with the ones that were built is good for whoever asks without them. */
  const counted = months === undefined ? "" : `${revision} ${months}, ${built ? "built" : ""}`;
  useEffect(() => {
    let gone = false;
    read(revision, turn, months, built).then((said) => { if (!gone) { setWaits(months !== undefined && !said.rows); told(said, "read", counted); } }, (e: unknown) => {
      if (gone || !(e instanceof ApiError)) return;
      setWaits(e.code === "steps_pending");
      stop(e);
    });
    return () => { gone = true; };
  }, [revision, turn, months, built, counted, tries]);
  useWhileSeen(() => setTries((n) => n + 1), waits ? 4000 : null);
  const mine = useMemo(() => (!at ? NOTHING : counted && !at.counted.startsWith(counted) ? { ...at.mine, rows: undefined } : at.mine), [at, counted]);
  return { mine, look: at && at.mine.version !== at.first ? at.mine.version : undefined };
}
/** How many rows a report has as this person sees it. Null: it shows only some of them, and those are not counted yet. */
export const rowsIn = (r: { id: string; rows: number | null }, mine: MyReports) => mine.rows ? (mine.rows[r.id] ?? r.rows) : mine.changed.includes(r.id) || mine.everyone[r.id] ? null : r.rows;
/** Changed by them, or built: theirs alone, and not as everybody has it. */
export const isTheirs = (report: string, mine: Pick<MyReports, "changed" | "built">) => mine.changed.includes(report) || mine.built.some((b) => b.id === report && b.own);
/** One that was built, whoever had it: its name is made by Nexus (`an_id` in backend/ai/report_new.py). */
export const isBuilt = (report: string) => report.startsWith("own-");

/** In another window it was changed meanwhile: the page shows it as it is now, and says that nothing was done. */
function heard(e: unknown): never {
  if (e instanceof ApiError && "mine" in e.body) told(e.body.mine as MyReports, "changed");
  throw e;
}
/** An answer of a report that knows better than this window how it is set up says so, too. */
export const hears = <T>(what: Promise<T>): Promise<T> => what.catch(heard);
const does = (what: Promise<MyReports>) => what.then((said) => told(said, "changed"), heard);
export const undoIt = (report: string) => does(undo(report, mineNow().version));
export const asNexusHasIt = (report: string) => does(original(report, mineNow().version));
export const backOnList = (report: string) => does(bringBack(report));
export const asEveryoneHasIt = (report: string) => does(asEveryone(report, mineNow().version));
export const doForEveryone = (how: ForAll, report: string) => does(forEveryone(how, report, mineNow().version));
/** The step of an answer that Ask AI has come to. */
export const carriedOut = (key: string, symbol: string, step: number) => does(lookAt(key, symbol, step));

/** What one request changed is taken back together, so any of its reports will do. */
export const undoneBy = (mine: MyReports, key: string, symbol: string) => Object.keys(mine.by).find((r) => mine.by[r] === `${key} ${symbol}`);
