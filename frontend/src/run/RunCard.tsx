/** Under the words of an answer: every step that Ask AI carries out on the page, and what became of it. */
import { Button, Notice } from "hadi-ui";
import { Check, Circle, CircleStop, CornerUpLeft, Hand, Pause, Play, RotateCcw, Sparkles, Undo2, Workflow } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import type { Asked, RunOf } from "../api/ai";
import type { ApiError } from "../api/call";
import { MOST } from "../api/ring";
import { leaveFull } from "../full";
import { undoneBy, undoIt, useMine } from "../my-reports";
import { offered } from "../ring/offers";
import { SHOWS } from "../words/ai";
import { RUN } from "../words/run";
import { goesOn, ofReports, standsNow, still, useRun } from "./store";
import { macroOf } from "./walk";
import "./run.css";

const SIGN = { begins: Sparkles, runs: Sparkles, paused: Pause, waits: Hand, done: Check, stopped: CircleStop, ready: Play, begun: CircleStop };
type Is = "passed" | "done" | "later" | "waits" | "paused" | "now";
/** The sign of one step and what it says. Empty: whether it can still come. */
const MARK = { done: [Check, RUN.mark.done], waits: [Hand, RUN.mark.waits], passed: [Circle, RUN.mark.not], later: [Circle, ""], paused: [Circle, ""], now: [Circle, RUN.mark.now] } as const;

/** As many whole words as the piece of the ring has room for. */
function shortened(title: string): string {
  if (title.length <= MOST.label) return title;
  const cut = title.slice(0, MOST.label + 1);
  return (cut.includes(" ") ? cut.slice(0, cut.lastIndexOf(" ")) : cut.slice(0, MOST.label)).trim();
}

/** Takes back what these steps changed of the reports, wherever the person is by then. Nothing of it is left once it is taken back, or changed again since. */
function UndoReports({ of, symbol, revision }: { of: string; symbol: string; revision: number }) {
  const { mine } = useMine(revision, () => undefined);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const report = undoneBy(mine, of, symbol);
  if (!report) return said && <span role="status">{said}</span>;
  const undo = () => {
    setBusy(true);
    void undoIt(report).then(() => setSaid(RUN.taken), (e: ApiError) => setSaid(e.message)).finally(() => setBusy(false));
  };
  return <><Button icon={<Undo2 />} busy={busy} onClick={undo}>{RUN.undo}</Button>{said && <span role="alert">{said}</span>}</>;
}

/** `revision`: of the plan in use. */
export function RunCard({ of, symbol, run, revision }: { of: Asked; symbol: string; run: RunOf; revision: number | undefined }) {
  const now = useRun();
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const { steps } = run;
  const here = still({ key: of.key, symbol }) ? now : null;
  const did = of.did[symbol];
  const is = here?.mode ?? did?.ran ?? "ready";
  const done = here ? here.at : (did?.steps ?? 0);
  const Sign = SIGN[is];
  const goes = goesOn(here);
  const current = of.answer?.plan.revision === revision && !run.over;
  const left = steps.flatMap((s) => s.left ?? []);
  const start = () => offered("begin")?.({ key: of.key, symbol, run, revision: revision! });
  const stepIs = (i: number): Is => (here?.passed[i] ? "passed" : i < done ? "done" : i > done || !goes ? "later" : here!.mode === "waits" || here!.mode === "paused" ? here!.mode : "now");
  const later = goes || is === "ready" ? RUN.mark.later : RUN.mark.not;
  const macro = macroOf(here?.went ?? []);
  const keeps = here?.mode === "done" && macro.length > 0 && !steps.some((s) => s.form) && !ofReports(run);
  const keep = async () => {
    setBusy(true);
    await offered("macro")?.(shortened(run.title), macro).finally(() => setBusy(false));
  };
  return (
    <section className="nx-shown nx-run-card" aria-label={`${RUN.card}: ${run.title}`} data-mode={is}>
      <span className="nx-run-head">
        <Sign aria-hidden />
        <strong>{here ? RUN.head[here.mode] : RUN.before[did?.ran ?? "ready"]}</strong>
        <span className="hd-note">{RUN.of(done, steps.length)}</span>
      </span>
      <ol className="nx-run-steps">
        {steps.map((s, i) => {
          const it = stepIs(i);
          const [Mark, says] = MARK[it];
          return (
            <li key={i} data-is={it} aria-current={it === "now" ? "step" : undefined}>
              {it === "now" ? <span className="hd-spin" role="img" aria-label={says} /> : <Mark role="img" aria-label={says || later} />}
              <span dir="auto">{s.label}{it === "waits" && <small>{RUN.press}</small>}</span>
            </li>
          );
        })}
      </ol>
      {left.length > 0 && <Notice tone="warning">{SHOWS.left(left)}</Notice>}
      {here && !goes && <p className="nx-run-end">{here.said || standsNow(here)}</p>}
      {is === "ready" && current && <p className="hd-note">{RUN.ready}</p>}
      {!goes && !current && <p className="hd-note">{run.over ? RUN.over : RUN.older}</p>}
      {!goes && (here || current) && (
        <span className="nx-files">
          {ofReports(run) && revision !== undefined && <UndoReports of={of.key} symbol={symbol} revision={revision} />}
          {here && <Button icon={<CornerUpLeft />} onClick={() => { leaveFull(); void go(here.from); }}>{RUN.back}</Button>}
          {keeps && macro.length <= MOST.steps && offered("macro") && <Button icon={<Workflow />} busy={busy} onClick={() => void keep()}>{RUN.macro}</Button>}
          {current && here?.mode !== "done" && <Button icon={is === "ready" ? <Play /> : <RotateCcw />} variant={is === "ready" ? "main" : "plain"} disabled={goesOn(now)} onClick={start}>{is === "ready" ? RUN.begin : RUN.again}</Button>}
        </span>
      )}
      {keeps && (macro.length > MOST.steps ? <p className="hd-note">{RUN.many(MOST.steps)}</p> : steps.some((s) => s.do === "sort" || s.do === "full") && <p className="hd-note">{RUN.without}</p>)}
    </section>
  );
}
