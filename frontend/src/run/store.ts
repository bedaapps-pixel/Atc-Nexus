/** What Ask AI carries out on the pages (docs/ai.md, “On the page”): the steps, and how far it is. One at a time, in this window alone. */
import { useSyncExternalStore } from "react";
import type { RunOf, RunStep } from "../api/ai";
import type { Step } from "../api/ring";
import { RUN } from "../words/run";

const DOES: Record<RunStep["do"], true> = { open: true, filter: true, panel: true, sort: true, full: true, excel: true, form: true, fill: true, wait: true, look: true, remove: true, bring_back: true, build: true };
/** They change how the reports look to this person, and nothing else. */
export const ofReports = ({ steps }: Pick<RunOf, "steps">) => steps.some((s) => s.report !== undefined);
/** Whether this page can do each of them: the server can be of a version after the one that this page was opened with. */
export const canAll = ({ steps }: RunOf) => steps.every((s) => Object.hasOwn(DOES, s.do));

/** `waits`: a form is filled in, and the last press is the person's. */
export type Mode = "begins" | "runs" | "paused" | "waits" | "done" | "stopped";
/** An answer has it under a symbol, and a question has a key. */
export interface Of {
  key: string;
  symbol: string;
  run: RunOf;
  /** Of the plan that it was made for. */
  revision: number;
}
export interface Run extends Of {
  /** Which playing of these steps it is, since they can be played again. */
  nth: number;
  mode: Mode;
  /** How many steps are done. */
  at: number;
  /** The address of the page it began on. */
  from: string;
  /** The address that the last step left. The person may have gone somewhere else since, while it was paused. */
  stood: string;
  /** What the list of its page had by then, in words. */
  rows: string;
  /** What came of it, or why it stopped. */
  said: string;
  /** Which steps it had to pass over, and why. */
  passed: Record<number, string>;
  /** Stopped by the person: nobody has to tell them. */
  own?: boolean;
  /** Where it was after each step, as a macro has it. */
  went: Step[];
}

let now: Run | null = null;
const ears = new Set<() => void>();
export const runNow = () => now;
export function setRun(next: Run | null): void {
  now = next;
  for (const tell of ears) tell();
}
/** Whether it is this one, and, when it matters, at this. */
export const still = (of: Pick<Of, "key" | "symbol"> & { nth?: number }, mode?: Mode) =>
  now?.key === of.key && now.symbol === of.symbol && (of.nth === undefined || of.nth === now.nth) && (!mode || now.mode === mode);
/** Only while it is still the same one. */
export function change(of: Run, to: Partial<Run>): void {
  if (now && still(of)) setRun({ ...now, ...to });
}
const hear = (tell: () => void) => {
  ears.add(tell);
  return () => void ears.delete(tell);
};
export const useRun = () => useSyncExternalStore(hear, runNow);
export const goesOn = (run: Run | null) => !!run && run.mode !== "done" && run.mode !== "stopped";
/** What there is of one that stopped, where nothing else is said of it. */
export const standsNow = ({ at, run: { steps } }: Pick<Run, "at" | "run">) => (ofReports({ steps: steps.slice(0, at) }) ? RUN.mine : at ? RUN.stays : RUN.nothing);
