import { Button, Failed, Field, Fold, Loading, Notice, NumberInput, Section, Status, useHadi, type Format } from "hadi-ui";
import { useEffect, useId, useRef, useState } from "react";
import { to } from "../addresses";
import type { ApiError } from "../api/call";
import { letGo, move, type Change, type Giver, type LetGo, type Move, type Stand, type Take } from "../api/hands";
import { bring, useAnswer } from "../hooks";
import { Excluded, OrderName, To } from "../parts";
import { quantity } from "../quantity";
import type { Months } from "../range";
import { DAYS } from "../words";
import { HANDS, OTHER_ORDERS, waitsFor } from "../words/hands";
import { STATE } from "../words/orders";

interface Props {
  /** The row of the order in this plan. */
  n: number;
  revision: number;
  /** The months of the list, which the links keep. */
  months: Months;
  open: boolean;
  /** Written into the address, so that Back finds it open. */
  onOpen: (open: boolean) => void;
  /** Opens another order here. Back returns to this one. */
  onFollow: (ref: string) => void;
  onStop: (e: ApiError) => void;
}

/** Who could start if this order let go of its material, and what becomes of both when another one hands it some. */
export function OrderHands({ open, onOpen, ...rest }: Props) {
  const id = useId();
  return (
    <div data-part="hands">
      <Section
        title={HANDS.title}
        level={3}
        note={HANDS.advice}
        end={<button type="button" className="hd-link" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => onOpen(!open)}>{open ? HANDS.close : HANDS.open}</button>}
      >
        {/* Asked for only now: it is a calculation of its own. */}
        {open && <div id={id} className="nx-hands"><Answer {...rest} /></div>}
      </Section>
    </div>
  );
}

type Shared = Omit<Props, "open" | "onOpen">;
function Answer(p: Shared) {
  const { data, error, busy, again } = useAnswer(`${p.revision} ${p.n}`, () => letGo(p.n, p.revision), p.onStop);
  const top = useRef<HTMLDivElement>(null);
  const there = !!data;
  // Before the answer there is too little below it for the panel to come this far.
  useEffect(() => {
    if (there) bring(top.current?.closest<HTMLElement>("[data-part]"));
  }, [there]);
  if (error && !busy) return <Failed title="It could not be worked out" onRetry={again}>{error.message}</Failed>;
  if (!data) return <Loading rows={5} />;
  // Two totals that differ hide no stock.
  const unsure = data.order.before.held.filter((w) => w.kind === "check" && w.cause !== "incoming_differs");
  return (
    <div ref={top} className="nx-hands">
      {unsure.length > 0 && <Notice tone="unknown">{HANDS.unsure} {unsure.map((w) => waitsFor(w).join(" ")).join("; ")}.</Notice>}
      <Lets of={data} {...p} />
      <h4>{HANDS.takes}</h4>
      {data.takes.length ? data.takes.map((t, i) => <From key={`${t.n} ${t.code} ${t.uom}`} take={t} first={i === 0} {...p} />) : <p>{data.order.start ? HANDS.takesNone : HANDS.noStart}</p>}
    </div>
  );
}

function Lets({ of, n, months, onFollow }: { of: LetGo } & Shared) {
  const { format } = useHadi();
  const all = { self: n, onFollow };
  const starts = of.starts.length ? HANDS.starts(format.count(of.starts.length, OTHER_ORDERS)) : HANDS.startsNone;
  const seen = of.holds.length > 5 ? 3 : of.holds.length;
  const has = (h: LetGo["holds"][number]) => (
    <li key={`${h.code}|${h.uom}`} className="nx-ends">
      <span><To href={to.material(h, months)} or={<b>{h.code}</b>}>{h.code}</To> <span className="hd-note">{h.name}{h.excluded && <>, <Excluded /></>}</span></span>
      <span className="nx-day">{quantity(h.qty)} {h.uom}</span>
    </li>
  );
  if (!of.holds.length) return <><h4>{HANDS.lets}</h4><p>{HANDS.hasNone}</p></>;
  return (
    <>
      <h4>{HANDS.lets}</h4>
      <p>{HANDS.has}</p>
      <ul className="hd-lines">{of.holds.slice(0, seen).map(has)}</ul>
      {of.holds.length > seen && <Fold title="The others" count={of.holds.length - seen}><ul className="hd-lines">{of.holds.slice(seen).map(has)}</ul></Fold>}
      <p>{starts}</p>
      {of.starts.length > 0 && <Changes label={starts} rows={of.starts.map((c) => ({ c }))} {...all} />}
      <p>{HANDS.self}</p>
      <Changes label={HANDS.self} rows={[{ c: of.order }]} {...all} />
      {of.others.length > 0 && <Fold title={HANDS.others} count={of.others.length}><Changes label={HANDS.others} rows={of.others.map((c) => ({ c }))} {...all} /></Fold>}
    </>
  );
}

// ------------------------------------------------------------------ from another order

/** One material that it lacks, and who has it. */
function From({ take: t, first, ...p }: { take: Take; first: boolean } & Shared) {
  const seen = t.givers.length > 5 ? 3 : t.givers.length;
  const giving = (g: Giver) => <Giving key={g.n} g={g} take={t} begins={first && g === t.givers[0]} {...p} />;
  return (
    <div className="nx-hands">
      <p>
        <To href={to.material(t, p.months)} or={<b>{t.code}</b>}>{t.code}</To> {t.name}
        <span className="hd-note nx-under">{quantity(t.lacks)} {t.uom} {t.n === p.n ? "is not there from stock" : `is not there from stock for its part ${[t.sec, t.ref].filter(Boolean).join(", ")}`}</span>
      </p>
      {t.givers.length ? (
        <>
          {t.givers.slice(0, seen).map(giving)}
          {t.givers.length > seen && <Fold title={HANDS.givers} count={t.givers.length - seen}><div className="nx-hands">{t.givers.slice(seen).map(giving)}</div></Fold>}
        </>
      ) : (
        <p className="hd-note">{HANDS.giversNone}</p>
      )}
    </div>
  );
}

/** One order that has it. `begins`: the best of them stands there compared, as nobody has to ask for the likely one. */
function Giving({ g, take: t, begins, ...p }: { g: Giver; take: Take; begins: boolean } & Shared) {
  const { format } = useHadi();
  const [open, setOpen] = useState(begins);
  return (
    <div className="nx-giver">
      <div className="nx-ends">
        <span>
          <button type="button" className="hd-link" onClick={() => p.onFollow(g.ref)}><OrderName of={g} /></button>
          <span className="hd-note nx-under">{g.start && `Starts ${format.date(g.start)}, `}has {quantity(g.holds)} {t.uom}</span>
        </span>
        <Button aria-expanded={open} aria-label={`${open ? HANDS.hide : HANDS.compare} ${t.code} from ${g.ref}`} onClick={() => setOpen(!open)}>{open ? HANDS.hide : HANDS.compare}</Button>
      </div>
      {open && <Compared g={g} take={t} {...p} />}
    </div>
  );
}

function Compared({ g, take: t, n, revision, onFollow, onStop }: { g: Giver; take: Take } & Shared) {
  const [qty, setQty] = useState<number | null>(g.could);
  const [asked, ask] = useState(g.could);
  const { data, error, busy, again } = useAnswer(`${revision} ${t.n} ${g.n} ${t.code}|${t.uom} ${asked}`, () => move(t.n, g.n, t, String(asked), revision), onStop);
  // The reason stands at the quantity it is about.
  const refused = error && !busy && REFUSED.has(error.code) ? error.message : "";
  return (
    <div className="nx-hands">
      <form
        className="nx-qty"
        onSubmit={(e) => {
          e.preventDefault();
          // What cannot be read stays in the box with its reason, and is not the quantity from before.
          if (qty !== null && !e.currentTarget.querySelector("[data-unread]")) ask(qty);
        }}
      >
        <Field label={HANDS.qty} error={refused || undefined}><NumberInput value={qty} onChange={setQty} unit={t.uom} /></Field>
        <Button type="submit" disabled={qty === null}>{HANDS.compare}</Button>
      </form>
      {error && !busy ? (
        !refused && <Failed title="It could not be worked out" onRetry={again}>{error.message}</Failed>
      ) : !data ? (
        <Loading rows={3} />
      ) : (
        <div className="nx-hands" aria-busy={busy} data-old={busy || undefined}><Outcome of={data} self={n} onFollow={onFollow} /></div>
      )}
    </div>
  );
}
/** What becomes of everyone whom it touches. */
const Outcome = ({ of, self, onFollow }: { of: Move; self: number; onFollow: (ref: string) => void }) => (
  <>
    <Changes
      label={`${quantity(of.qty)} ${of.uom} of ${of.code} from ${of.giver.ref} to ${of.receiver.ref}`}
      rows={[{ c: of.receiver, role: HANDS.receives }, { c: of.giver, role: HANDS.gives }, ...of.others.map((c) => ({ c, role: HANDS.also }))]}
      self={self}
      onFollow={onFollow}
    />
    {!of.others.length && <p className="hd-note">{HANDS.othersNone}</p>}
  </>
);
/** The same for a quantity that stands: a step of the rescue plan. */
export function Both({ to: n, giver, of, qty, revision, self, onFollow, onStop }: { to: number; giver: number; of: { code: string; uom: string }; qty: number; self: number } & Pick<Shared, "revision" | "onFollow" | "onStop">) {
  const { data, error, busy, again } = useAnswer(`${revision} ${n} ${giver} ${of.code}|${of.uom} ${qty}`, () => move(n, giver, of, String(qty), revision), onStop);
  if (error && !busy) return <Failed title="It could not be worked out" onRetry={again}>{error.message}</Failed>;
  return data ? <div className="nx-hands"><Outcome of={data} self={self} onFollow={onFollow} /></div> : <Loading rows={3} />;
}
/** Why a quantity cannot change hands, in the codes of the server. The other faults are none of the quantity. */
const REFUSED = new Set(["quantity", "unit", "not_asked", "fault", "holds", "lacks"]);

// ------------------------------------------------------------------ orders, now and after

interface Row {
  c: Change;
  role?: string;
}
/** Beside each other: the state of page 12, the day it can start and what it waits for. Of many the first, and the others behind a press. */
export function Changes({ label, rows, self, onFollow }: { label: string; rows: Row[]; /** The order whose panel this is: no link leads to it. */ self?: number; onFollow: (ref: string) => void }) {
  const seen = rows.length > 6 ? 4 : rows.length;
  const table = (some: Row[]) => (
    <table className="hd-table nx-moved">
      <caption className="hd-sr">{label}</caption>
      <thead><tr><th scope="col">Now</th><th scope="col">After it</th></tr></thead>
      {some.map((r) => <Moved key={r.c.n} {...r} onFollow={r.c.n === self ? undefined : onFollow} />)}
    </table>
  );
  return (
    <>
      {table(rows.slice(0, seen))}
      {rows.length > seen && <Fold title="The others" count={rows.length - seen}>{table(rows.slice(seen))}</Fold>}
    </>
  );
}
function Moved({ c, role, onFollow }: Row & { onFollow?: (ref: string) => void }) {
  const { format } = useHadi();
  return (
    <tbody>
      <tr>
        <th scope="rowgroup" colSpan={2}>
          {onFollow ? <button type="button" className="hd-link" onClick={() => onFollow(c.ref)}><OrderName of={c} /></button> : <OrderName of={c} />}{" "}
          <span className="hd-note">{[role, c.start && `starts ${format.date(c.start)}`].filter(Boolean).join(", ")}</span>
        </th>
      </tr>
      <tr><td><Stands s={c.before} other={c.after} format={format} /></td><td><Stands s={c.after} other={c.before} format={format} /></td></tr>
    </tbody>
  );
}
/** What is not on the other side stands first and is all there; of what stays the same there is no more than a few. */
function Stands({ s, other, format }: { s: Stand; other: Stand; format: Format }) {
  const told = (of: Stand) => of.held.map((w) => ({ key: waitsFor(w).join(" "), says: waitsFor(w)[0], about: waitsFor(w)[1] }));
  const there = new Set(told(other).map((w) => w.key));
  const all = told(s);
  const own = all.filter((w) => !there.has(w.key));
  const same = all.filter((w) => there.has(w.key));
  const seen = same.length > 3 ? same.slice(0, 2) : same;
  return (
    <span className="nx-stands">
      <Status tone={STATE[s.status].tone}>{STATE[s.status].label}</Status>
      {s.ready && s.status !== "ready" && <span>Can start {format.date(s.ready)}{s.lateDays ? `, ${format.count(s.lateDays, DAYS)} late` : ""}</span>}
      {[...own, ...seen].map((w) => <span key={w.key} className={there.has(w.key) ? "hd-note" : undefined}>{w.says} <span className="nx-whole">{w.about}</span></span>)}
      {same.length > seen.length && <span className="hd-note">and {same.length - seen.length} more, the same on both sides</span>}
    </span>
  );
}
