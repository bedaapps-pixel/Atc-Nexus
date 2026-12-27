/**
 * Ask AI at work on the page: its hand, the bar with Stop, and the forms that it fills in. It goes where a press of the
 * person would lead, with their own rights, and stops at once when they say so or press on the page themselves. What
 * would change something for others is filled in, and the last press is theirs.
 */
import { Button } from "hadi-ui";
import { CircleStop, MousePointer2, Undo2 } from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { beneath } from "../ai";
import type { RunStep } from "../api/ai";
import type { ApiError } from "../api/call";
import { orderRow } from "../api/orders";
import type { Asking } from "../ask";
import { leaveFull } from "../full";
import type { Begins } from "../hooks";
import { GiveTask } from "../pages/GiveTask";
import { ReasonDialog, type Asked } from "../pages/ReasonDialog";
import { offered, useOffer, type Outcome } from "../ring/offers";
import { hereAsStep } from "../ring/things";
import { RUN } from "../words/run";
import { PACE, wait } from "./page";
import { canAll, change, goesOn, runNow, setRun, standsNow, still, useRun, type Of, type Run } from "./store";
import { walk, type Ground } from "./walk";
import { writing } from "./writing";
import "./run.css";

export interface PlayerProps {
  asking: Asking;
  revision: number;
  /** How many a list has at first: the orders of a reason are found in the one that was read. */
  months: number;
  /** What the page that is open is called. */
  title: string;
  /** Without the menu beside the page, and with fingers in place of a mouse. */
  small: boolean;
  /** The panel of the assistant lies over the page, so it is closed while the page is worked on. */
  over: boolean;
  /** A task was given. */
  onTask: () => void;
  onStop: (e: ApiError) => void;
}
interface Spot { x: number; y: number; w: number; h: number; down: boolean }
/** Where a press of the person takes the page over. */
const PAGE = "#hd-main, .hd-side, .hd-smallbar, .hd-bottom, .hd-topbar";
const BAR = ".nx-run-bar";

let plays = 0;

interface Filled { step: RunStep; orders: Asked[]; done: (came: Outcome) => void }

export function Player({ asking, revision, months, title, small, over, onTask, onStop }: PlayerProps) {
  const run = useRun();
  const go = useNavigate();
  const at = useLocation();
  const how = useNavigationType();
  const here = at.pathname + at.search;
  const [spot, setSpot] = useState<Spot | null>(null);
  const [form, setForm] = useState<Filled | null>(null);

  /** The page that the steps are on. On another one it was the person who went there. */
  const own = useRef("");

  const point = async (e: HTMLElement | null, press = false) => {
    if (!e) return setSpot(null);
    // On a phone the bar lies at the foot of the page, and never on what is pointed at.
    e.scrollIntoView({ block: small ? "center" : "nearest" });
    const { left: x, top: y, width: w, height: h } = e.getBoundingClientRect();
    setSpot({ x, y, w, h, down: false });
    await wait(PACE.way);
    if (!press || runNow()?.mode !== "runs") return;
    setSpot({ x, y, w, h, down: true });
    await wait(PACE.press);
    setSpot({ x, y, w, h, down: false });
  };
  const fill = async (step: RunStep): Promise<(() => Promise<Outcome>) | null> => {
    let orders: Asked[] = [];
    if (step.reason) {
      const rows = await Promise.all(step.reason.refs.map((ref) => orderRow(ref, revision, months))).catch(() => []);
      orders = rows.flatMap((r) => r ?? []);
      if (orders.length < step.reason.refs.length) return null;
    }
    let done: Filled["done"] = () => undefined;
    const came = new Promise<Outcome>((tell) => { done = tell; });
    if (runNow()?.mode === "runs") setForm({ step, orders, done });
    return () => came;
  };
  const ground: Ground = {
    revision, here, step: at.key, opens: !!(at.state as { opens?: boolean } | null)?.opens, small, point, fill,
    go: (href, { replace, opens }) => {
      own.current = href.split("?")[0]!;
      void go(href, { replace, state: { begins: false, opens } satisfies Begins & { opens: boolean } });
    },
    asStep: () => hereAsStep(here, title),
  };
  /** It asks again and again while the page changes under it, so it reads what the frame says by then. */
  const latest = useRef(ground);
  useLayoutEffect(() => { latest.current = ground; });

  // ------------------------------------------------------------ it begins
  const begin = (of: Of, again: boolean) => {
    if (goesOn(runNow())) return;
    const before = runNow();
    const run: Run = { ...of, nth: ++plays, mode: "begins", at: 0, from: here, stood: here, rows: "", said: "", went: [], passed: {} };
    // The person asked for it, but the page would go, and what they have not saved with it. A second press leaves it.
    if (writing() && !(still(of, "stopped") && before?.said === RUN.why.unsaved)) return setRun({ ...run, mode: "stopped", said: RUN.why.unsaved });
    setRun(run);
    own.current = at.pathname;
    asking.ran(of.key, of.symbol, "begun", 0, again).then(
      () => {
        if (still(run, "begins")) change(run, { mode: "runs" });
      },
      (e: ApiError) => {
        if (!still(run)) return;
        // Another window was faster: nothing has to be said.
        if (e.code === "ran") setRun(null);
        else change(run, { mode: "stopped", said: e.message });
      },
    );
  };
  useOffer("begin", (of) => begin(of, true));
  // By itself only where the question was asked, and once.
  const last = asking.talk?.asks.at(-1);
  const answer = last?.state === "done" && last.answer;
  const fresh = useEffectEvent(() => {
    if (!last || !answer || !asking.takeMine(last.key)) return;
    const first = beneath(answer).find(({ of }) => "what" in of && of.what === "run");
    if (!first || last.did[first.symbol] || !("what" in first.of) || first.of.what !== "run" || !canAll(first.of)) return;
    if (!asking.open || answer.plan.revision !== revision || writing()) return; // its card has a button for it
    begin({ key: last.key, symbol: first.symbol, run: first.of, revision: answer.plan.revision }, false);
  });
  useLayoutEffect(() => { if (answer) fresh(); }, [answer]);

  const mode = run?.mode;
  /** Its card says it in this window also when the server does not hear it. */
  const tell = (of: Run, how: "done" | "stopped", steps: number) => void asking.ran(of.key, of.symbol, how, steps, false).catch(() => undefined);
  const goes = useEffectEvent(() => {
    if (!run) return;
    if (over) asking.onOpen(false);
    else if (asking.full) asking.onFull(false);
    void walk(run, () => latest.current, (how, steps) => tell(run, how, steps));
  });
  useEffect(() => { if (mode === "runs") goes(); }, [mode]);
  useEffect(() => () => setRun(null), []);

  // ------------------------------------------------------------ the person's own hand
  const stop = (own: boolean) => {
    const now = runNow();
    if (!now || !goesOn(now)) return;
    change(now, { mode: "stopped", said: "", own });
    if (now.mode !== "begins") tell(now, "stopped", now.at);
  };
  // In another conversation its card is out of sight. A form that is filled in stays: its press is the person's.
  const answers = asking.talk?.asks;
  const turned = useEffectEvent(() => { if (run && goesOn(run) && run.mode !== "waits" && !answers?.some((x) => x.key === run.key)) stop(true); });
  useEffect(() => turned(), [answers]);
  const pause = () => {
    const now = runNow();
    if (now?.mode === "runs" || now?.mode === "begins") change(now, { mode: "paused" });
  };
  const hear = useEffectEvent((e: Event) => {
    const now = runNow();
    if (now?.mode !== "runs" && now?.mode !== "begins") return;
    if (e instanceof KeyboardEvent && e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      return stop(true);
    }
    const on = e.target instanceof Element ? e.target : null;
    if (on?.closest(PAGE) && !on.closest(BAR)) pause();
  });
  useEffect(() => {
    const ear = (e: Event) => hear(e);
    window.addEventListener("pointerdown", ear, true);
    window.addEventListener("keydown", ear, true);
    return () => {
      window.removeEventListener("pointerdown", ear, true);
      window.removeEventListener("keydown", ear, true);
    };
  }, []);
  const back = useEffectEvent(() => { if (how === "POP" || at.pathname !== own.current) pause(); });
  useEffect(() => back(), [at.key]);

  // ------------------------------------------------------------ what everybody sees of it
  const waitsFor = mode === "waits" ? run?.run.steps[run.at]?.form : undefined;
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-run", mode === "runs");
    if (waitsFor) root.setAttribute("data-run-waits", waitsFor);
    return () => { root.removeAttribute("data-run"); root.removeAttribute("data-run-waits"); };
  }, [mode, waitsFor]);

  const close = (came: Outcome) => {
    form?.done(came);
    setForm(null);
  };
  const leave = () => {
    stop(true);
    close("left");
    if (waitsFor === "exclude" && offered("exclude")) void go(at.pathname, { replace: true });
  };
  if (!run) return null;
  const { steps } = run.run;
  const step = steps[run.at];
  const ended = !goesOn(run);
  // Its card says it too, but nobody sees that while the panel is closed.
  const hand = mode === "runs" && spot;
  const shows = !ended || (!asking.open && !run.own);
  const { task, reason } = form?.step ?? {};
  return (
    <>
      {hand && <span className="nx-run-halo" aria-hidden style={{ "--x": `${hand.x}px`, "--y": `${hand.y}px`, "--w": `${hand.w}px`, "--h": `${hand.h}px` } as CSSProperties} />}
      {hand && <span className="nx-run-hand" data-down={hand.down || undefined} aria-hidden style={{ "--x": `${hand.x + Math.min(hand.w * 0.6, Math.max(0, hand.w - 8))}px`, "--y": `${hand.y + hand.h * 0.6}px` } as CSSProperties}><MousePointer2 /><b>{RUN.hand}</b></span>}
      {shows && (
        <div className="nx-macro nx-run-bar" role="region" aria-label={RUN.bar} data-beside={asking.open || undefined}>
          <span className="nx-macro-steps" aria-hidden>{steps.map((_, i) => <i key={i} data-done={i < run.at || undefined} data-now={(i === run.at && !ended) || undefined} />)}</span>
          <span role="status" dir="auto">
            {mode === "begins" || mode === "runs" ? <><b>{RUN.hand}</b> · {step ? RUN.at(run.at + 1, steps.length, step.label) : RUN.of(run.at, steps.length)}</>
              : mode === "paused" ? <><b>{RUN.head.paused}</b> · {RUN.took(run.at, steps.length)}</>
              : mode === "waits" ? <><b>{RUN.mark.waits}</b> · {RUN.waits(step!.label)}</>
              : <><b>{RUN.head[run.mode]}</b> · {run.said || standsNow(run)}</>}
          </span>
          <span className="nx-macro-ways" data-two={mode === "paused" || ended || undefined}>
            {(mode === "begins" || mode === "runs") && <Button icon={<CircleStop />} onClick={() => stop(true)}>{RUN.stop}{!small && <kbd className="nx-run-key">Esc</kbd>}</Button>}
            {mode === "paused" && <><Button variant="main" onClick={() => change(run, { mode: "runs" })}>{RUN.on}</Button><Button variant="quiet" onClick={() => stop(true)}>{RUN.stop}</Button></>}
            {mode === "waits" && <Button variant="quiet" onClick={leave}>{RUN.leave}</Button>}
            {ended && <><Button icon={<Undo2 />} onClick={() => { leaveFull(); setRun(null); void go(run.from); }}>{RUN.back}</Button><Button variant="quiet" onClick={() => setRun(null)}>{RUN.close}</Button></>}
          </span>
        </div>
      )}
      {task && <GiveTask about={task.about ?? undefined} filled={task} onGiven={() => { onTask(); close("done"); }} onClose={() => close("left")} onStop={onStop} />}
      {reason && form && <ReasonDialog orders={form.orders} filled={reason} onStop={onStop} onClose={() => close("left")} onWritten={() => { offered("reread")?.(); close("done"); }} />}
    </>
  );
}
