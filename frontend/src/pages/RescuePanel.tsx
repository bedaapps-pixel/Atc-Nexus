import { Button, Checkbox, Empty, Failed, Loading, Status, useHadi, useToast } from "hadi-ui";
import { ArrowLeft, ArrowRightLeft, ClipboardPlus, FastForward, Phone, ShieldQuestionMark, ShoppingCart } from "lucide-react";
import { use, useContext, useRef, useState, type ReactNode } from "react";
import { to } from "../addresses";
import type { ApiError } from "../api/call";
import { rescue, type AskStep, type CheckStep, type MoveStep, type Rescue, type Step } from "../api/rescue";
import { giveTask } from "../api/tasks";
import { OpenAsk } from "../ask";
import { useAct, useAnswer } from "../hooks";
import { SidePanel } from "../Panel";
import { Code, To } from "../parts";
import { quantity } from "../quantity";
import type { Months } from "../range";
import { DAYS } from "../words";
import { STATE, WHY } from "../words/orders";
import { asTask, by, GIVE, gives, helps, IF, OTHERS, RESCUE, STEP, TASKS_GIVEN, THEN, THINGS, whom, why } from "../words/rescue";
import { LETTERS } from "../words/tasks";
import { Form, usePeople, WhoOf } from "./GiveTask";
import { Both } from "./OrderHands";
import { TeamHere } from "./TasksAbout";

/** Its steps stand beside what they do. */
const OWN = { name: "rescue", usual: 720 };

interface Props {
  /** The row of the order in this plan. */
  n: number;
  revision: number;
  /** The months of the list, which the links keep where they hold the start of the order. */
  months: Months;
  /** Back to the panel of the order. `part`: where it begins there. */
  onBack: (part?: string) => void;
  onClose: () => void;
  /** Opens another order here. */
  onFollow: (ref: string) => void;
  onStop: (e: ApiError) => void;
}

/** What brings an order to its planned day, one step under another. It is worked out by Nexus, without AI, and moves nothing. */
export function RescuePanel(p: Props) {
  const { data, error, busy, again } = useAnswer(`rescue ${p.revision} ${p.n}`, () => rescue(p.n, p.revision), p.onStop);
  const team = use(TeamHere);
  const ask = useContext(OpenAsk);
  const [giving, setGiving] = useState(false);
  const back = <Button variant="quiet" icon={<ArrowLeft />} onClick={() => p.onBack()}>{RESCUE.back}</Button>;
  if (!data || (error && !busy))
    return (
      <SidePanel own={OWN} title={RESCUE.open} onClose={p.onClose} panelKey={`rescue ${p.n}`} actions={back}>
        {error && !busy ? <Failed title={RESCUE.failed} onRetry={again}>{error.message}</Failed> : <Loading rows={6} />}
      </SidePanel>
    );
  const { order: o, steps } = data;
  // The list may look less far than the start of this order, and then the pages behind the steps would not have them.
  const months = typeof p.months === "number" && p.months >= data.months ? p.months : data.months;
  return (
    <SidePanel
      own={OWN}
      title={<>{RESCUE.title} {o.sec && <>{o.sec} </>}<span className={o.sec ? "hd-muted" : undefined}><Code>{o.ref}</Code></span></>}
      sub={o.product}
      onClose={p.onClose}
      panelKey={`rescue ${p.n}`}
      actions={
        <>
          {team && steps.length > 0 && <Button variant="main" icon={<ClipboardPlus />} onClick={() => setGiving(true)}>{GIVE.open(steps.length)}</Button>}
          {ask && <Button onClick={() => ask()}>{RESCUE.ask}</Button>}
          {back}
        </>
      }
    >
      {steps.length ? (
        <div className="nx-rescue">
          <Ends of={data} />
          <ol>{steps.map((s, i) => <One key={`${s.do} ${s.code} ${i}`} s={s} turn={i + 1} order={o.ref} {...p} months={months} />)}</ol>
          <p className="hd-note">{steps.some((s) => s.do !== "move" && s.do !== "check") ? RESCUE.note : RESCUE.noteMoves}</p>
        </div>
      ) : (
        <Empty title={RESCUE.none.title}>{RESCUE.none.means}</Empty>
      )}
      {giving && <GiveSteps of={data} onTold={team!.onTold} onClose={() => setGiving(false)} onStop={team!.onStop} />}
    </SidePanel>
  );
}

/** The day it has now, beside the day that the steps lead to. */
function Ends({ of: { order: o, held, steps, then } }: { of: Rescue }) {
  const { format } = useHadi();
  return (
    <div className="nx-rescue-ends">
      <div>
        <span>{RESCUE.now}</span>
        <strong>{o.ready ? format.date(o.ready) : RESCUE.noDay}</strong>
        <small><Status tone={STATE[o.status].tone}>{STATE[o.status].label}</Status> {format.count(held, THINGS)}</small>
      </div>
      <div data-good={then.day ? true : undefined}>
        <span>{IF(steps.length, then.by, format.date)}</span>
        <strong>{then.day ? format.date(then.day) : THEN[then.why].day}</strong>
        <small>{then.day && then.day !== o.start ? `Its planned start was ${format.date(o.start)}` : THEN[then.why].means}</small>
      </div>
    </div>
  );
}

const ICON: Record<Step["do"], ReactNode> = { check: <ShieldQuestionMark />, move: <ArrowRightLeft />, call: <Phone />, earlier: <FastForward />, buy: <ShoppingCart /> };
type OneProps = Props & { turn: number; order: string };

function One({ s, ...p }: { s: Step } & OneProps) {
  return (
    <li>
      <i data-tone={STEP[s.do].tone} aria-hidden>{ICON[s.do]}</i>
      {s.do === "check" ? <Check s={s} {...p} /> : s.do === "move" ? <Move s={s} {...p} /> : <Ask s={s} {...p} />}
    </li>
  );
}
/** `end`: the way to do it. `children`: why, and whom it touches. */
const Told = ({ s, turn, what, end, children }: { s: Step; turn: number; what: ReactNode; end: ReactNode; children: ReactNode }) => (
  <>
    <div>
      <h3><span>{turn}. {STEP[s.do].label}</span> {what}</h3>
      {s.name && <span className="hd-note">{s.name}</span>}
      {children}
    </div>
    <div className="nx-rescue-do">{end}</div>
  </>
);
const Thing = ({ s, months }: { s: Step; months: Months }) => <To href={to.material(s, months)} or={<b>{s.code}</b>}>{s.code}</To>;

const Check = ({ s, turn, months, onBack }: { s: CheckStep } & OneProps) => (
  <Told s={s} turn={turn} what={s.code ? <Thing s={s} months={months} /> : WHY[s.check.cause].says} end={<Button onClick={() => onBack(s.kind)}>{RESCUE.fault}</Button>}>
    <p>{s.code && `${WHY[s.check.cause].says}. `}{s.check.next}</p>
  </Told>
);

function Move({ s, turn, order, n, revision, months, onFollow, onStop }: { s: MoveStep } & OneProps) {
  const { format } = useHadi();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Told
        s={s}
        turn={turn}
        what={<>{quantity(s.qty)} {s.uom} of <Thing s={s} months={months} /> from order <button type="button" className="hd-link" onClick={() => onFollow(s.giver.ref)}>{s.giver.ref}</button></>}
        end={<Button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? RESCUE.hide : RESCUE.compare}</Button>}
      >
        <p>{gives(s, format.date)}</p>
        {s.via !== order && <p>It is for {s.via}, which makes a part for this order.</p>}
      </Told>
      {open && <div className="nx-rescue-both"><Both to={s.to} giver={s.giver.n} of={s} qty={s.qty} revision={revision} self={n} onFollow={onFollow} onStop={onStop} /></div>}
    </>
  );
}

function Ask({ s, turn, months }: { s: AskStep } & OneProps) {
  const { format } = useHadi();
  const much = <>{quantity(s.qty)} {s.uom} of <Thing s={s} months={months} />{s.do !== "call" && `, ${by(s, format.date)}`}</>;
  const door = s.do === "buy" ? { href: to.procurement({ view: "material", months, open: `${s.code}|${s.uom}` }), says: RESCUE.request } : { href: to.supplier(s.key, months), says: RESCUE.message };
  return (
    <Told s={s} turn={turn} what={s.do === "buy" ? much : <>{whom(s)}, for {much}</>} end={<To href={door.href}>{door.says}</To>}>
      <p>{why(s, format.date, (n) => format.count(n, DAYS))}</p>
      <p>{helps(s, format.count(s.others, OTHERS))}</p>
    </Told>
  );
}

// ------------------------------------------------------------------ the steps as tasks

/** A tick and a person for each step. Each is a task of its own: what was given stays given when the next one fails. */
function GiveSteps({ of: { order: o, steps }, onTold, onClose, onStop }: { of: Rescue; onTold: () => void; onClose: () => void; onStop: (e: ApiError) => void }) {
  const { format } = useHadi();
  const toast = useToast();
  const people = usePeople(onStop);
  const { busy, fault, act } = useAct(onStop);
  const [rows, setRows] = useState(() => steps.map((s) => ({ s, title: asTask(s, o.ref, format.date).slice(0, LETTERS.title), on: true, who: "", given: false })));
  const [told, setTold] = useState(false);
  /** The same task pressed again after no answer came is written once. */
  const keys = useRef(new Map<string, string>());
  const change = (i: number, now: Partial<(typeof rows)[number]>) => setRows((all) => all.map((r, k) => (k === i ? { ...r, ...now } : r)));
  const open = rows.filter((r) => r.on && !r.given);
  const given = rows.filter((r) => r.given).length;
  const save = () => {
    setTold(true);
    if (busy || !open.length || open.some((r) => !r.who)) return;
    void act(
      async () => {
        try {
          for (const [i, r] of rows.entries()) {
            if (!r.on || r.given) continue;
            const said = `${i} ${r.who}`;
            const key = keys.current.get(said) ?? crypto.randomUUID();
            keys.current.set(said, key);
            await giveTask({ title: r.title, words: "", due: "by" in r.s ? r.s.by : null }, Number(r.who), { kind: "order", key: o.ref }, key, r.s.code ? [r.s.code] : []);
            change(i, { given: true });
          }
        } finally {
          onTold();
        }
      },
      () => {
        toast(GIVE.done(format.count(given + open.length, TASKS_GIVEN)));
        onClose();
      },
    );
  };
  const name = (who: string) => people.data?.find((p) => String(p.id) === who)?.fullName ?? "";
  return (
    <Form title={GIVE.title} save={GIVE.save(open.length)} dirty={rows.some((r) => r.who || !r.on)} busy={busy} fault={[fault, fault && given > 0 && GIVE.part(given, given + open.length), told && !open.length && GIVE.noneTicked].filter(Boolean).join(" ")} onSave={save} onClose={onClose}>
      <p>{GIVE.means}</p>
      <ul className="hd-lines nx-rescue-tasks">
        {rows.map((r, i) => (
          <li key={i}>
            <Checkbox label={r.title} checked={r.on} disabled={busy || r.given} onChange={(e) => change(i, { on: e.target.checked })} />
            {r.given ? <span className="hd-note">{GIVE.given(name(r.who))}</span> : r.on && <WhoOf of={people} label={GIVE.person(r.title)} hideLabel value={r.who} error={told && !r.who ? GIVE.noWho : undefined} onChange={(who) => change(i, { who })} />}
          </li>
        ))}
      </ul>
    </Form>
  );
}
