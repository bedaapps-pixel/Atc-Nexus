/** From step to step. Each goes to the address that a press on the page would lead to, or presses a button that the page lends: nothing of a page is done here a second time. */
import { isOpen, ofKey, thingOn } from "../addresses";
import type { RunStep } from "../api/ai";
import { fileOf, helped } from "../api/call";
import type { Step } from "../api/ring";
import { offered, type Outcome } from "../ring/offers";
import { RUN } from "../words/run";
import { carriedOut } from "../my-reports";
import { addressOf, changedAt, controlOf, drawn, inSight, PACE, sameAddress, takeExcel, until, wait } from "./page";
import { change, goesOn, ofReports, runNow, still, type Run } from "./store";

/** What the frame lends, each time as it is by then. */
export interface Ground {
  /** Of the plan in use. */
  revision: number;
  /** The address of the page, and which step in the history of the browser it is. */
  here: string;
  step: string;
  /** This step was made by opening something over a list, so closing it goes back. */
  opens: boolean;
  small: boolean;
  go: (href: string, how: { replace: boolean; opens: boolean }) => void;
  /** Moves the hand there and presses, for the eyes alone. Null: it goes away. */
  point: (at: HTMLElement | null, press?: boolean) => Promise<void>;
  /** Opens a form of its own over the page, filled in. Null: what it is about is not there. */
  fill: (step: RunStep) => Promise<(() => Promise<Outcome>) | null>;
  /** The page as a macro has it. */
  asStep: () => Step;
}
type Asks = () => Ground;
/** The file of a step that is on its way: whoever carries on meanwhile does not ask for it once more. */
let taking: { of: string; file: Promise<string | null>; left: Left } | null = null;
/** What a step leaves behind, for the next one, for the end and for a macro. */
type Left = Pick<Run, "stood" | "rows"> & { went: Step };
const leaves = ({ here, asStep }: Ground): Left => ({ stood: here, rows: offered("list")?.says() ?? "", went: asStep() });
/** The form that is open, and what the person made of it, also while this was paused. */
let form: { came: Promise<Outcome>; how?: Outcome } | null = null;
function heard(of: Run, came: Promise<Outcome>): void {
  const mine: NonNullable<typeof form> = (form = { came });
  void came.then((how) => {
    mine.how = how;
    if (how === "done" && still(of, "stopped")) change(of, { said: RUN.saved });
  });
}

/** Empty: the step is done. Null: it is not, since somebody took over. Else why it was not. */
type Came = string | null;
async function carry(of: Run, step: RunStep, ground: Asks, alive: () => boolean, taken: (left: Left) => void): Promise<Came> {
  const { at, stood } = runNow()!;
  const { steps } = of.run;
  const { here } = ground();
  const away = here.split("?")[0] !== step.page;
  /** Where this step belongs. On a page that was taken as the person has it, what they changed there meanwhile stays. */
  const href = addressOf(step, away ? stood : here);
  const leads = async (how: { replace: boolean; opens: boolean }): Promise<Came> => {
    const { step: before } = ground();
    ground().go(href, how);
    return (await until(() => ground().step !== before, alive)) ? "" : alive() ? RUN.why.late : null;
  };
  const shows = async (): Promise<Came> => {
    const why = await drawn(() => ground().here, alive);
    return why || (alive() ? "" : null);
  };
  /** A table that was left keeps neither its order nor the full window. */
  const again = async (): Promise<Came> => {
    let first = at;
    while (first > 0 && steps[first]!.do !== "open" && steps[first - 1]!.page === step.page) first--;
    const lost = steps.slice(first, at).filter((s) => s.do === "sort" || s.do === "full");
    if (!lost.length) return "";
    for (const { sort } of lost) {
      if (sort) offered("list")?.sort?.(sort.id, sort.desc);
      else if (offered("full")?.on === false) offered("full")!.turn();
    }
    return shows();
  };
  /** Shows where a person would press, goes there, and waits until the page shows it. */
  const go = async (): Promise<Came> => {
    const { small } = ground();
    if (!isOpen(href)) return RUN.why.closed;
    if (!small) await ground().point(controlOf(step) ?? null, true);
    if (!alive()) return null;
    if (!sameAddress(href, here)) {
      const beside = step.do === "panel" && !away;
      const other = beside && new URLSearchParams(here.split("?")[1]).has("open");
      // Only a panel over the list it stands beside closes with a step back. Another one takes its place, as on the page.
      const why = await leads({ replace: !away && at > 0 && (!beside || other), opens: beside && (!other || ground().opens) });
      if (why !== "") return why;
    }
    const why = (await shows()) || (away && at > 0 ? await again() : "");
    if (why !== "" || !alive()) return why || null;
    // What was ticked or sorted in the heads of the table before would hide rows of the list that was asked for.
    if (step.do === "open" && !step.stays) offered("list")?.clear?.();
    if (small) await ground().point(controlOf(step) ?? null);
    return "";
  };
  /** Points at the button and is ready to press it. The person may be on another page by now, or choose one on the way. */
  const press = async (): Promise<Came> => {
    if (!sameAddress(href, ground().here)) {
      const why = (await leads({ replace: false, opens: false })) || (await shows()) || (await again());
      if (why !== "") return why;
    }
    const why = await shows(); // the person may have chosen something else on it a moment ago
    if (why !== "") return why;
    const { here: before } = ground();
    await ground().point(controlOf(step) ?? null, true);
    if (alive() && !sameAddress(before, ground().here)) change(of, { mode: "paused" });
    return alive() ? "" : null;
  };
  switch (step.do) {
    case "open":
      return go();
    case "filter": {
      // The page as the person has it can stand on a view that knows nothing of this. What else was asked for can still be done.
      if (!step.unfit?.includes(new URL(href, "http://nexus").searchParams.get("view") ?? "")) return go();
      passes(of, RUN.unfit(step.control ?? ""));
      return "";
    }
    case "panel": {
      const why = await go();
      if (why !== "" || !BESIDE.includes(step.page)) return why;
      if (!(await until(() => !!panel() && !panel()!.querySelector(".hd-loading"), alive))) return alive() ? RUN.why.late : null;
      return panel()!.querySelector("[data-gone]") ? RUN.why.gone : panel()!.querySelector(".hd-empty[role=alert]") ? RUN.why.fault : "";
    }
    case "sort": {
      const why = await press();
      if (why !== "") return why;
      // On a phone a list has one column for everything. What else was asked for can still be done.
      if (offered("list")?.sort?.(step.sort!.id, step.sort!.desc)) return shows();
      passes(of, RUN.passed(step.control ?? ""));
      return "";
    }
    case "full": {
      const why = await press();
      if (why !== "") return why;
      const full = offered("full");
      if (!full) return RUN.why.full;
      if (!full.on) full.turn();
      return "";
    }
    case "excel": {
      const mine = `${of.nth} ${at}`;
      if (taking?.of !== mine) {
        const why = await press();
        if (why !== "") return why;
        const left = leaves(ground());
        const file = takeExcel(alive, (button) => helped(true, () => fileOf(button)));
        const now = (taking = { of: mine, file, left });
        void file.finally(() => { if (taking === now) taking = null; });
      }
      taken(taking!.left);
      return taking!.file;
    }
    case "look":
    case "remove":
    case "bring_back":
    case "build":
      return changes(of, step, at, press, shows, ground, alive);
    case "form":
      return opensForm(of, step, go, press, ground, alive);
    case "fill":
      return fills(of, step, ground, alive);
    case "wait":
      return "";
  }
}

/** The pages that show one thing in a panel beside their list. */
const BESIDE = ["/orders", "/materials", "/procurement"];
const panel = () => document.querySelector("#hd-main aside");
const passes = (of: Run, said: string) => {
  const now = runNow()!;
  if (still(of)) change(of, { passed: { ...now.passed, [now.at]: said } });
};

async function opensForm(of: Run, step: RunStep, go: () => Promise<Came>, press: () => Promise<Came>, ground: Asks, alive: () => boolean): Promise<Came> {
  if (step.form === "exclude") {
    const why = await go();
    if (why !== "") return why;
    if (!(await until(() => !!offered("exclude"), alive))) return alive() ? RUN.why.form : null;
    heard(of, offered("exclude")!.came());
    return "";
  }
  if (step.form === "count_again") {
    const why = await press();
    if (why !== "") return why;
    if (!(await until(() => !!offered("countAgain"), alive))) return alive() ? RUN.why.form : null;
    const asked = offered("countAgain")!(step.keys ?? []);
    if (!asked) return RUN.why.listed;
    heard(of, asked);
    return "";
  }
  const asked = await ground().fill(step);
  if (!alive()) return null;
  if (!asked) return RUN.why.order;
  heard(of, asked());
  return "";
}

/** So long the page is watched for what a step put there. It is kept by then, so nothing is said when it does not come into sight. */
const APPEARS = 6000;
/**
 * The server changes the report by what it laid down itself, the page reads it anew, and what came is pointed at. Once
 * the server has done it the step is done, whoever took over meanwhile: else it would seem not to be, and is.
 */
async function changes(of: Run, step: RunStep, at: number, press: () => Promise<Came>, shows: () => Promise<Came>, ground: Asks, alive: () => boolean): Promise<Came> {
  const why = await press();
  if (why !== "") return why;
  try {
    await carriedOut(of.key, of.symbol, at);
  } catch (e) {
    return (e as Error).message;
  }
  if ((await shows()) !== "" || !step.shows) return "";
  const there = () => changedAt(step.shows!, step.report);
  if (await until(() => !!there() && !there()!.closest("[aria-busy=true]"), alive, APPEARS)) await ground().point(there()!);
  return "";
}

async function fills(of: Run, step: RunStep, ground: Asks, alive: () => boolean): Promise<Came> {
  const { tick, why } = step;
  await ground().point(controlOf(step) ?? null, true);
  if (!alive()) return null;
  if (tick && !(await offered("exclude")?.tick(tick))) return alive() ? RUN.why.tick(tick.length === 1 ? ofKey(tick[0]!).code : "") : null;
  // Words of the person are never written over.
  if (why && offered("exclude")?.write(why) === false) passes(of, RUN.wrote);
  return "";
}

/** What is there at the end, in words. */
function ends({ run: { steps }, passed, rows }: Run): string {
  const [last] = steps.slice(-1);
  return [
    ...Object.values(passed),
    last?.do !== "panel" && rows && RUN.list(rows),
    steps.some((s) => s.do === "excel") && RUN.file,
    ofReports({ steps }) && RUN.mine,
    last?.do === "panel" && thingOn(last.page, last.at.open)?.kind === "supplier" && RUN.message,
  ].filter(Boolean).join(" ");
}

let turn = 0;
/** Until it is done, stopped, paused, or waits for the person. Whoever carries on begins anew at the step it stood at. */
export async function walk(of: Run, ground: Asks, tell: (how: "done" | "stopped", steps: number) => void): Promise<void> {
  const mine = ++turn;
  const alive = () => mine === turn && still(of, "runs");
  const { steps } = of.run;
  const stop = (said: string) => {
    change(of, { mode: "stopped", said });
    void ground().point(null);
    tell("stopped", runNow()?.at ?? 0);
  };
  if (of.at === 0) form = null;
  await wait(PACE.rest);
  while (alive()) {
    const { at } = runNow()!;
    const step = steps[at];
    if (!step) {
      change(of, { mode: "done", said: ends(runNow()!) });
      void ground().point(null);
      return tell("done", at);
    }
    let file: Left | undefined;
    if (!(await inSight(alive))) return;
    if (ground().revision !== of.revision) return stop(RUN.why.plan);
    // Saved or closed by the person while this was paused.
    if (form?.how && (step.do === "fill" || step.do === "wait")) return ended(of, form.how, tell);
    if (step.do === "wait") return waits(of, at, ground, tell);
    const why = await carry(of, step, ground, alive, (left) => { file = left; });
    if (why === null) {
      if (alive()) continue; // it was given up under somebody who has carried on since
      return;
    }
    // What became of a file, or of a report, is said also when somebody took over meanwhile.
    if (!alive() && step.do !== "excel" && step.report === undefined) return;
    if (!still(of)) return;
    if (why) return goesOn(runNow()) ? stop(why) : undefined;
    if (runNow()!.at !== at) continue; // whoever asked for the file has counted it
    // The person may be on another page when the file arrives: it is that of the page it was asked for on.
    const { went, ...left } = file ?? leaves(ground());
    const keeps = step.do === "excel" ? [{ ...went, do: "excel" as const }] : ["open", "panel", "filter"].includes(step.do) ? [went] : [];
    change(of, { at: at + 1, went: [...runNow()!.went, ...keeps], ...left });
    // Stop came while the server was already at it: how far it came was said without this one.
    if (step.report !== undefined && runNow()?.mode === "stopped") return tell("stopped", at + 1);
    await wait(PACE.rest);
  }
}
/** The form is filled in. From here on it is the person's: nothing here can press its button. */
async function waits(of: Run, at: number, ground: Asks, tell: (how: "done" | "stopped", steps: number) => void): Promise<void> {
  const asked = form;
  // Somebody took over and carried on, and the form is not there any more.
  if (!asked) return void (change(of, { mode: "stopped", said: RUN.why.form }), tell("stopped", at));
  change(of, { mode: "waits" });
  // Never under the bar, which lies at the foot of the page.
  controlOf(of.run.steps[at]!)?.scrollIntoView({ block: "center" });
  void ground().point(null);
  const came = await asked.came;
  if (still(of, "waits")) ended(of, came, tell);
}
function ended(of: Run, came: Outcome, tell: (how: "done" | "stopped", steps: number) => void): void {
  const { at } = runNow()!;
  const { length } = of.run.steps;
  if (came === "done") change(of, { mode: "done", at: length, said: [...Object.values(runNow()!.passed), RUN.saved].join(" ") });
  else change(of, { mode: "stopped", said: came === "left" ? RUN.why.left : RUN.why.refused });
  tell(came === "done" ? "done" : "stopped", came === "done" ? length : at);
}

/** The steps of a macro: each page once, as it was at last, and the file where it was taken. */
export function macroOf(went: Step[]): Step[] {
  const out: Step[] = [];
  for (const step of went) {
    const last = out.at(-1);
    if (last && !last.do && last.href.split("?")[0] === step.href.split("?")[0]) out.pop();
    out.push(step);
  }
  return out;
}
