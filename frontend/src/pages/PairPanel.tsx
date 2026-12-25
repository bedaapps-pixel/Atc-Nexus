import { Button, Facts, Failed, Field, Fold, Loading, Notice, NumberInput, RadioGroup, Section, TextInput, useConfirm, useHadi, useToast } from "hadi-ui";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { to } from "../addresses";
import type { ApiError } from "../api/call";
import type { Data } from "../api/data";
import { PROOF_MOST, approve, both, look, pair, pairThere, undo, type Couple, type Figures, type Off, type PairDetail, type PairLook, type Side, type Two } from "../api/pairs";
import { useAct, useAnswer } from "../hooks";
import { SidePanel } from "../Panel";
import { To, ToOrder } from "../parts";
import { exactly, inList, quantity } from "../quantity";
import { DONE, LOOK, OTHERS, PANEL, UNDO } from "../words/data";
import { Changes } from "./OrderHands";

interface Props {
  two: Two;
  plan: Data;
  mayDecide: boolean;
  onStop: (e: ApiError) => void;
  /** Something was decided here: the list and the plan are read again. */
  onDecided: () => void;
  onClose: () => void;
}
/** The two side by side, what a person may take off with proof, and what would change by it. Nothing is filled in, and nothing is taken off by itself. */
export function PairPanel({ two, plan, mayDecide, onStop, onDecided, onClose }: Props) {
  const { format } = useHadi();
  const toast = useToast();
  const [confirm, dialog] = useConfirm();
  const { data: read, error, busy: reading, again } = useAnswer(`${plan.revision} ${plan.judging}`, () => pair(two, plan.revision), onStop);
  /** What a decision here was answered with, or a refusal: newer than what was read before it. */
  const [told, setTold] = useState<PairDetail | null>(null);
  const p = told && !(read && read.version >= told.version) ? told : read;
  const { busy, fault, act } = useAct((e) => {
    setTold((before) => pairThere(e) ?? before);
    onStop(e);
  });
  // The button that was pressed is gone by then: whoever works from the keyboard goes on from what it did.
  const now = useRef<HTMLDivElement>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (turn) now.current?.focus({ preventScroll: true });
  }, [turn]);
  const decide = (what: () => Promise<PairDetail>, said: string) =>
    void act(what, (next) => {
      setTold(next);
      setTurn((t) => t + 1);
      toast(said);
      onDecided();
    });

  if (!p || (error && !reading && !told))
    return (
      <SidePanel title={PANEL.title("")} onClose={onClose} panelKey="">
        {error && !reading ? <Failed title="The pair could not be read" onRetry={again}>{error.message}</Failed> : <Loading rows={8} />}
      </SidePanel>
    );
  const of = { revision: plan.revision, pair: p.pair, version: p.version };
  const due = p.work === "due";
  const free = !due && plan.judging !== "due";
  const takeBack = async () => {
    if (p.decision === "off" && !(await confirm({ title: UNDO.title(p.order, p.reservation), body: UNDO.body, confirm: UNDO.button }))) return;
    decide(() => undo(of), p.decision === "off" ? DONE.undo : DONE.again);
  };
  return (
    <SidePanel title={PANEL.title(p.soLine)} sub={p.product} onClose={onClose} panelKey={p.soLine}>
      {dialog}
      <div className="nx-gap">
        <div ref={now} tabIndex={-1} className="nx-lines">
          <ul className="hd-lines">
            {(["order", "reservation"] as const).map((side) => (
              <li key={side} className="nx-ends">
                <ToOrder of={{ ref: p[side], sec: p.secs[side] }} />
                <span>{p.starts[side] ? `Starts ${format.date(p.starts[side])}` : "No start date"}</span>
              </li>
            ))}
          </ul>
          <p>
            {p.decision === "off" ? (p.still.length ? PANEL.inPart : PANEL.once)
              : p.decision === "both" ? PANEL.both
              : !p.same ? PANEL.none
              : <>{PANEL.mayBe[0]} <b>{PANEL.mayBe[1]}</b>.</>}
          </p>
          {p.still.length > 0 && <Still key={p.version} of={p.still} />}
          {p.decision !== "look" && p.at && <p className="hd-note">Decided by {p.by}, {format.date(p.at)}</p>}
        </div>
        {due && <Notice tone="info">{p.decision === "off" ? PANEL.due : PANEL.undone}</Notice>}
        {p.work === "fail" && <Notice tone="danger">{p.decision === "off" ? PANEL.failUndo : PANEL.fail}</Notice>}
        {p.decision !== "look" && !due && p.before && <Before of={p.before}><p>{PANEL.wasExcluded}</p></Before>}
        {p.off.length > 0 && <Taken p={p} />}
        {fault && <Notice tone="danger">{fault}</Notice>}
        {p.decision === "look" && !due && p.same > 0 && (
          mayDecide ? (
            <Take
              key={`${plan.revision} ${p.version}`}
              p={p}
              revision={plan.revision}
              busy={busy || !free}
              onStop={onStop}
              onApprove={(off, proof) => decide(() => approve(of, off, proof), DONE.approve)}
              onBoth={() => decide(() => both(of), DONE.both)}
            />
          ) : (
            <>
              {p.before && <Before of={p.before} />}
              <Section title={PANEL.sideBySide} level={3} note={PANEL.readers}><Beside p={p} couples={p.reduces.reservation} side="reservation" /></Section>
            </>
          )
        )}
        {p.decision !== "look" && !due && mayDecide && <span><Button busy={busy} disabled={!free} onClick={() => void takeBack()}>{p.decision === "off" ? PANEL.undo : PANEL.again}</Button></span>}
        <p className="hd-note">{PANEL.foot}</p>
      </div>
    </SidePanel>
  );
}

/** What counts in both all the same: of many the first three, and the others open all of them in a list. */
function Still({ of }: { of: PairDetail["still"] }) {
  const id = useId();
  const [every, setEvery] = useState(false);
  if (of.length < 5) return <p><b>{of.map(amount).join(", ")} {PANEL.still(of.length)}</b></p>;
  return (
    <>
      <p>
        <b>{of.slice(0, 3).map(amount).join(", ")} and <button type="button" className="hd-link" aria-expanded={every} aria-controls={every ? id : undefined} onClick={() => setEvery(!every)}>{of.length - 3} more</button> {PANEL.still(of.length)}</b>
      </p>
      {every && (
        <ul id={id} className="hd-lines">
          {of.map((m) => (
            <li key={`${m.code}|${m.uom}`} className="nx-ends">
              <span><To href={to.material(m)} or={<b>{m.code}</b>}>{m.code}</To> <span className="hd-note">{m.name}</span></span>
              <span className="nx-day">{quantity(m.qty)} {m.uom}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** What was taken off, with its proof: it is the same for all of a pair. */
function Taken({ p }: { p: PairDetail }) {
  const [first] = p.off;
  return (
    <Section title={PANEL.off} level={3}>
      <ul className="hd-lines nx-lines">
        {p.off.map((t, i) => (
          <li key={i}>
            <span className="hd-row"><To href={to.material(t)} or={<b>{t.code}</b>}>{t.code}</To><b className="hd-end">{quantity(t.qty)} {t.uom}</b></span>
            <span>{t.name}</span>
            <span className="hd-note">Taken off {t.order}. {PANEL.offMeans(t.keep)}</span>
          </li>
        ))}
      </ul>
      <Facts items={[{ label: PANEL.proof, value: first!.proof }]} />
    </Section>
  );
}

/** What was taken off in the plan before. Whoever may take it off again finds the way to that beside it. */
const Before = ({ of, children }: { of: NonNullable<PairDetail["before"]>; children?: ReactNode }) => {
  const { format } = useHadi();
  return (
    <Notice tone="warning">
      {PANEL.before} {of.off.map((o) => `${amount(o)} off ${o.order}`).join(", ")}, by {of.by}, {format.date(of.at)}: “{of.proof}”. {PANEL.beforeCounts}
      {children}
    </Notice>
  );
};
const amount = (of: { qty: number; uom: string; code: string }) => `${quantity(of.qty)} ${of.uom} of ${of.code}`;

// ------------------------------------------------------------------ what to take off

/** As the server reads a proof: at least one letter or figure that can be seen. Some letters of Korean only fill a place. */
const saysSomething = (text: string) => /[\p{L}\p{N}]/u.test(text.replace(/[\u115f\u1160\u3164\uffa0]/g, ""));

/** The last part of a number of Odoo: there is no room for all of it over a figure. */
const short = (ref: string) => ref.split("/").at(-1)!;
const refsOf = (p: PairDetail, side: Side) => (side === "reservation" ? { keep: p.order, reduce: p.reservation } : { keep: p.reservation, reduce: p.order });
const keyOf = (c: { keep: number; reduce: number }) => `${c.keep} ${c.reduce}`;

/** Each material that stands in both, with what the two ask for. `end`: what can be typed beside it. */
function Beside({ p, couples, side, end }: { p: PairDetail; couples: Couple[]; side: Side; end?: (c: Couple) => ReactNode }) {
  const refs = refsOf(p, side);
  return (
    <table className="hd-table nx-shares nx-couples">
      <caption className="hd-sr">Materials that stand in {refs.keep} and in {refs.reduce}</caption>
      <thead>
        <tr>
          <th scope="col" data-kind="number" title={refs.keep}>{short(refs.keep)} {PANEL.keeps}</th>
          <th scope="col" data-kind="number" title={refs.reduce}>{short(refs.reduce)} {PANEL.has}</th>
          {end && <th scope="col">{PANEL.takeOff}</th>}
        </tr>
      </thead>
      {couples.map((c) => (
        <tbody key={keyOf(c)}>
          <tr><th scope="rowgroup" colSpan={end ? 3 : 2}><To href={to.material(c)} or={c.code}>{c.code}</To> <span className="nx-name">{c.name}, {c.uom}</span></th></tr>
          <tr>
            <td data-kind="number" title={exactly(c.keeps)}>{inList(c.keeps)}</td>
            <td data-kind="number" title={exactly(c.has)}>{inList(c.has)}</td>
            {end && <td>{end(c)}</td>}
          </tr>
        </tbody>
      ))}
    </table>
  );
}

/** Typed figures are looked at when the next one does not come for so long. */
const PAUSE = 400;
interface TakeProps {
  p: PairDetail;
  revision: number;
  busy: boolean;
  onStop: (e: ApiError) => void;
  onApprove: (off: Off[], proof: string) => void;
  onBoth: () => void;
}
function Take({ p, revision, busy, onStop, onApprove, onBoth }: TakeProps) {
  const id = useId();
  const [side, setSide] = useState<Side>("reservation");
  const [typed, setTyped] = useState<ReadonlyMap<string, number | null>>(new Map());
  /** A box that was filled by a press begins anew: what could not be read in it goes too. */
  const [puts, setPuts] = useState(0);
  const [proof, setProof] = useState("");
  const [missing, setMissing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const proven = saysSomething(proof);
  const couples = p.reduces[side];
  const refs = refsOf(p, side);

  const off = couples.flatMap(({ keep, reduce }) => {
    const qty = typed.get(keyOf({ keep, reduce }));
    return qty == null ? [] : [{ keep, reduce, qty }];
  });
  const wrong = (c: Couple) => {
    const qty = typed.get(keyOf(c));
    return qty == null ? "" : qty <= 0 ? PANEL.above : qty > c.most ? PANEL.most(`${exactly(c.most)} ${c.uom}`) : "";
  };
  const fine = off.length > 0 && !couples.some(wrong);
  const key = fine ? JSON.stringify(off) : "";
  const [asked, setAsked] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setAsked(key), key ? PAUSE : 0);
    return () => clearTimeout(timer);
  }, [key]);
  const looked = useAnswer(asked && `${revision} ${asked}`, () => look(revision, p.pair, JSON.parse(asked) as Off[]), onStop);
  // Only what was worked out of these very quantities is approved.
  const sees = !!key && key === asked && !looked.busy && !looked.old && !looked.error && !!looked.data;
  const says = !fine ? PANEL.button.qty : !proven ? PANEL.button.proof : !sees && !looked.error ? PANEL.button.look : PANEL.button.ready;

  const put = (of: Off[]) => {
    setTyped((before) => new Map([...before, ...of.map((o) => [keyOf(o), o.qty] as const)]));
    setPuts((n) => n + 1);
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    const boxes = [...form.current!.querySelectorAll<HTMLElement>(".nx-couples input")];
    // What cannot be read stays in its box with its reason, and is not an empty one.
    const unread = form.current!.querySelector<HTMLElement>("[data-unread]");
    const first = (unread && (unread.matches("input") ? unread : unread.querySelector<HTMLElement>("input"))) ?? (fine ? null : boxes[Math.max(0, couples.filter((c) => c.most > 0).findIndex(wrong))]);
    if (first) return first.focus();
    if (!proven) {
      setMissing(true);
      return box.current?.focus();
    }
    if (sees && !busy) onApprove(off, proof.trim());
  };
  const { before } = p;
  return (
    <form ref={form} className="nx-gap" data-unsaved={!!proof.trim() || [...typed.values()].some((q) => q !== null) || undefined} onSubmit={send}>
      {before && (
        <Before of={before}>
          {before.put ? (
            <span className="nx-under nx-before"><Button onClick={() => { setSide(before.put!.side); setTyped(new Map()); put(before.put!.off); }}>{PANEL.putBefore}</Button></span>
          ) : ` ${PANEL.beforeLess}`}
        </Before>
      )}
      <Section title={PANEL.take} level={3}>
        <div className="nx-gap">
        <RadioGroup
          label={PANEL.side}
          value={side}
          onChange={(next) => { setSide(next as Side); setTyped(new Map()); }}
          options={(["reservation", "order"] as const).map((s) => ({ value: s, label: `${PANEL.sideOf[s]} ${p[s]}` }))}
        />
        <Beside
          p={p}
          couples={couples}
          side={side}
          end={(c) => {
            const said = `${id} ${keyOf(c)}`.replaceAll(" ", "-");
            const what = wrong(c);
            if (!c.most) return <span className="hd-note">{PANEL.nothingLeft}</span>;
            return (
              <>
                <span className="nx-put">
                  <NumberInput
                    key={`${keyOf(c)} ${puts}`}
                    aria-label={PANEL.qty(c.code, refs.reduce)}
                    aria-invalid={!!what || undefined}
                    aria-describedby={what ? said : undefined}
                    value={typed.get(keyOf(c)) ?? null}
                    onChange={(qty) => setTyped((all) => new Map(all).set(keyOf(c), qty))}
                  />
                  {typed.get(keyOf(c)) !== c.most && <button type="button" className="hd-link" aria-label={`${PANEL.put(exactly(c.most))} ${c.uom}: ${c.code}`} onClick={() => put([{ keep: c.keep, reduce: c.reduce, qty: c.most }])}>{PANEL.put(exactly(c.most))}</button>}
                </span>
                {what && <span id={said} className="nx-fault" role="alert">{what}</span>}
              </>
            );
          }}
        />
        </div>
      </Section>
      <Field label={PANEL.proof} hint={PANEL.proofHint} error={missing && !proven ? PANEL.proofMissing : undefined}>
        <TextInput ref={box} value={proof} maxLength={PROOF_MOST} placeholder={PANEL.example} onChange={(e) => setProof(e.target.value)} autoComplete="off" />
      </Field>
      {asked && key && (
        <div aria-live="polite" aria-busy={looked.busy}>
          {looked.error && !looked.busy && looked.error.code !== "stale" ? (
            <Failed title={LOOK.failed} onRetry={looked.again}>{looked.error.message}</Failed>
          ) : !looked.data ? (
            <Loading rows={3} />
          ) : (
            <div data-old={!sees || undefined} className="nx-looked"><Looked of={looked.data} /></div>
          )}
        </div>
      )}
      <span className="hd-row nx-decide">
        <Button variant="main" type="submit" busy={busy}>{says}</Button>
        <Button disabled={busy} onClick={onBoth}>{PANEL.twoNeeds}</Button>
      </span>
    </form>
  );
}

// ------------------------------------------------------------------ what would change

const FIGURES = Object.keys(LOOK.figures) as (keyof Figures)[];
/** Each figure that changes, now and after it, and what becomes of the orders. */
function Looked({ of }: { of: PairLook }) {
  const { format } = useHadi();
  const go = useNavigate();
  const changed = useMemo(() => of.materials.map((m) => ({ m, those: FIGURES.filter((f) => m.before[f] !== m.after[f]) })).filter((x) => x.those.length), [of]);
  return (
    <Section title={LOOK.title} level={3} note={LOOK.note(of.months)}>
      {changed.length ? (
        <table className="hd-table nx-shares">
          <caption className="hd-sr">{LOOK.title}</caption>
          <thead><tr><td /><th scope="col" data-kind="number">{LOOK.now}</th><th scope="col" data-kind="number">{LOOK.then}</th></tr></thead>
          {changed.map(({ m, those }) => (
            <tbody key={`${m.code}|${m.uom}`}>
              <tr><th scope="rowgroup" colSpan={3}>{m.code} <span className="nx-name">{m.name}, {m.uom}</span></th></tr>
              {those.map((f) => (
                <tr key={f}>
                  <th scope="row" className="nx-name">{LOOK.figures[f]}</th>
                  <td data-kind="number">{quantity(m.before[f])}</td>
                  <td data-kind="number"><b>{quantity(m.after[f])}</b></td>
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      ) : <p>{LOOK.same}</p>}
      <p>{LOOK.ready(of.ready, format.count(of.ready, OTHERS))} {LOOK.worse(of.worse, format.count(of.worse, OTHERS))}</p>
      {of.orders.length > 0 && <Fold title={LOOK.orders} count={of.orders.length}><div className="nx-hands"><Changes label={LOOK.orders} rows={of.orders.map((c) => ({ c }))} onFollow={(ref) => void go(to.order(ref))} /></div></Fold>}
    </Section>
  );
}
