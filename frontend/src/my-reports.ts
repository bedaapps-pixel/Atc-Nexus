/**
 * How this person had Ask AI change their reports (T152), as this window knows it. Its number stands in what the page
 * asks of a report, so that whoever changed it, a press here, a step of Ask AI or another window, the report is read
 * anew. It is asked for whenever a page of the reports is opened.
 */
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { lookAt } from "./api/ai";
import { ApiError, forget } from "./api/call";
import { bringBack, myReports, original, undo, type MyReports } from "./api/reports";
import { person } from "./api/session";

const NOTHING: MyReports = { version: 0, names: {}, lines: {}, undo: {}, by: {}, changed: [], removed: [], gone: [], rows: {} };
interface Known {
  who: number | undefined;
  mine: MyReports;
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
function told(next: MyReports, by: "read" | "changed"): void {
  const was = now();
  if (was && next.version < was.mine.version) return;
  if (by === "read" && was && next.version === was.mine.version && JSON.stringify(next.rows) === JSON.stringify(was.mine.rows)) return;
  if (was && next.version !== was.mine.version) forget("/api/reports/"); // of a set-up that nobody asks for again
  known = {
    who: person(),
    mine: { ...next, rows: next.rows ?? was?.mine.rows },
    turn: (was?.turn ?? 0) + (by === "changed" ? 1 : 0),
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
function read(revision: number, turn: number): Promise<MyReports> {
  const of = `${person()} ${revision} ${turn}`;
  if (reading?.of === of) return reading.answer;
  const now = { of, answer: myReports(revision).finally(() => { if (reading === now) reading = null; }) };
  reading = now;
  return now.answer;
}
/** Without it a page shows the reports as Nexus has them, so a failure is not worth a word: what stands there is right. */
export function useMine(revision: number, onStop: (e: ApiError) => void): Mine {
  const at = useSyncExternalStore(hear, now);
  const stop = useEffectEvent(onStop);
  const turn = at?.turn ?? 0;
  useEffect(() => {
    let gone = false;
    read(revision, turn).then((said) => { if (!gone) told(said, "read"); }, (e: unknown) => { if (!gone && e instanceof ApiError) stop(e); });
    return () => { gone = true; };
  }, [revision, turn]);
  return { mine: at?.mine ?? NOTHING, look: at && at.mine.version !== at.first ? at.mine.version : undefined };
}

/** In another window it was changed meanwhile: the page shows it as it is now, and says that nothing was done. */
function heard(e: unknown): never {
  if (e instanceof ApiError && "mine" in e.body) told(e.body.mine as MyReports, "changed");
  throw e;
}
const does = (what: Promise<MyReports>) => what.then((said) => told(said, "changed"), heard);
export const undoIt = (report: string) => does(undo(report, mineNow().version));
export const asNexusHasIt = (report: string) => does(original(report, mineNow().version));
export const backOnList = (report: string) => does(bringBack(report));
/** The step of an answer that Ask AI has come to. */
export const carriedOut = (key: string, symbol: string, step: number) => does(lookAt(key, symbol, step));

/** What one request changed is taken back together, so any of its reports will do. */
export const undoneBy = (mine: MyReports, key: string, symbol: string) => Object.keys(mine.by).find((r) => mine.by[r] === `${key} ${symbol}`);
