import { Badge, Button, Facts, Failed, Loading, Notice, Section, SidePanel, Status, useHadi, type Format } from "hadi-ui";
import { LifeBuoy } from "lucide-react";
import { Fragment, useEffect, useRef, type ReactNode } from "react";
import { to } from "../addresses";
import { order, type Check, type Named, type OrderDetail, type OrderLine, type Todo } from "../api/orders";
import { may } from "../api/session";
import { bring, useAnswer, useOpened } from "../hooks";
import { Code, Excluded, OrderName, To, ago, type PageProps } from "../parts";
import { inList, quantity } from "../quantity";
import type { Months } from "../range";
import { isOn } from "../switches";
import { ofLine } from "../tells/deliveries";
import { telling } from "../tells/told";
import { DAYS, EXCLUDED, NO_SEC, ROLE } from "../words";
import { asksIn } from "../words/buying";
import { TAKEN } from "../words/data";
import { RESCUE } from "../words/rescue";
import { ASK_WHY, COME, HELD, NOT_STARTED, NO_START, SEC_FROM, STATE, TODO, UNCONFIRMED, WHAT_TO_DO, WHY, canStart } from "../words/orders";
import { OrderHands } from "./OrderHands";
import { RescuePanel } from "./RescuePanel";
import { stands, type Asked } from "./ReasonDialog";
import { TasksAbout } from "./TasksAbout";

export interface PanelProps extends Omit<PageProps, "onChange"> {
  /** The row of the order in this plan. */
  n: number;
  /** Another number: a reason was written meanwhile, so it is read again. */
  turn: number;
  /** The part to begin at: a kind of `TODO`, or `hands`, from the address. `rescue`: its rescue plan in place of the panel. */
  part: string;
  onPart: (part: string) => void;
  /** The months of the list, which the links keep. */
  months: Months;
  onClose: () => void;
  /** Opens another order here, by its number: Back returns to this one. */
  onFollow: (ref: string) => void;
  /** Asks why it did not start. */
  onReason: (order: Asked) => void;
}

export function OrderPanel(p: PanelProps) {
  return p.part === "rescue" && isOn("rescue") ? <RescuePanel n={p.n} revision={p.plan.revision} months={p.months} onBack={(to) => p.onPart(to ?? "")} onClose={p.onClose} onFollow={p.onFollow} onStop={p.onStop} /> : <Panel {...p} />;
}

function Panel({ n, turn, part, onPart, months, plan, active, user, onStop, onClose, onFollow, onReason }: PanelProps) {
  const { format } = useHadi();
  const { data, error, busy, again } = useAnswer(`${plan.revision} ${n} ${turn}`, () => order(n, plan.revision), onStop);
  const body = useRef<HTMLDivElement>(null);
  const there = !!data;
  useEffect(() => {
    if (there && part) bring([...(body.current?.querySelectorAll<HTMLElement>("[data-part]") ?? [])].find((e) => e.dataset.part === part));
  }, [there, part]);

  if (!data || (error && !busy))
    return (
      <SidePanel title="Order" onClose={onClose} panelKey={String(n)}>
        {error && !busy ? <Failed title="The order could not be read" onRetry={again}>{error.message}</Failed> : <Loading rows={8} />}
      </SidePanel>
    );
  const o = data.order;
  const start = ago(format, o.start, active.cutoff);
  return (
    <SidePanel title={<>{o.sec && <>{o.sec} </>}<span className={o.sec ? "hd-muted" : undefined}><Code>{o.ref}</Code></span></>} sub={o.product} onClose={onClose} panelKey={o.ref}>
      <div ref={body} className="nx-gap">
        <div className="nx-lines">
          <Status tone={STATE[o.status].tone}>{STATE[o.status].label}</Status>
          <p>
            {o.start ? <>Start <b>{format.date(o.start)}</b>{start && `, ${start}`}. </> : o.why !== "no_start" && "It has no start date. "}
            {canStart(o, format.date, (days) => format.count(days, DAYS))}
          </p>
        </div>
        {o.leftOut > 0 && <LeftOut data={data} months={months} />}
        {o.twiceWith && <p>Written twice with {o.twiceWith.map((ref, i) => <Fragment key={ref}>{i > 0 && ", "}<button type="button" className="hd-link" onClick={() => onFollow(ref)}>{ref}</button></Fragment>)}. {TAKEN.asks(o.twiceWith.length)} <To href={to.twice()}>{TAKEN.open}</To></p>}
        <Reason data={data} may={may(user, "reasons")} onReason={onReason} />
        <WhatToDo data={data} months={months} format={format} onRescue={() => onPart("rescue")} />
        <TasksAbout about={{ kind: "order", key: o.ref, label: o.ref }} />
        <Materials data={data} months={months} format={format} />
        <Parts title="Made for it" of={data.parts} onFollow={onFollow} />
        <Parts title="It is a part of" of={data.partOf ? [data.partOf] : []} onFollow={onFollow} />
        {isOn("hands") && data.lines.length > 0 && <OrderHands n={n} revision={plan.revision} months={months} open={part === "hands"} onOpen={(open) => onPart(open ? "hands" : "")} onFollow={onFollow} onStop={onStop} />}
        <Section title="More about it" level={3}>
          <Facts
            items={[
              { label: "Quantity", value: `${quantity(o.qty)} ${o.uom}` },
              { label: "In Odoo", value: o.state },
              { label: "In the files", value: asksIn(o.n) },
              { label: "Sales line", value: o.soLine || "—" },
              { label: "Product group", value: o.group || "—" },
              { label: "SEC item", value: <>{o.sec || NO_SEC}<span className="hd-note nx-under">{SEC_FROM[o.secFrom]}</span></> },
            ]}
          />
        </Section>
      </div>
    </SidePanel>
  );
}

/** Those of its materials that hold nothing, since they are excluded (R042, R043). */
function LeftOut({ data: { order: o, lines }, months }: { data: OrderDetail; months: Months }) {
  const those = [...new Map(lines.filter((l) => l.excluded && l.code).map((l) => [`${l.code}|${l.uom}`, l])).values()];
  return (
    <p>
      {EXCLUDED.materials(o.leftOut)}{those.length > 0 && ": "}
      {those.slice(0, 5).map((l, i) => <Fragment key={`${l.code}|${l.uom}`}>{i > 0 && "; "}<To href={to.material(l, months)} or={l.code}>{l.code}</To>{!!l.missing && `, ${quantity(l.missing)} ${l.uom} missing`}</Fragment>)}
      {those.length > 5 && ` and ${those.length - 5} more`}. {EXCLUDED.hold(o.leftOut)}
    </p>
  );
}

/** Why it did not start: what stands there, and the button for whoever may write it. */
function Reason({ data: { order: o, note }, may, onReason }: { data: OrderDetail; may: boolean; onReason: PanelProps["onReason"] }) {
  const { format } = useHadi();
  const said = note && stands(note) ? note : null;
  if (!said && (!may || !o.passed)) return null;
  return (
    <div className="nx-lines" data-part="why">
      {said && (
        <p>
          <b>{NOT_STARTED[said.choice as keyof typeof NOT_STARTED]}</b>
          {said.words && `: ${said.words}`}
          <span className="hd-note nx-under">{said.by}, {format.date(said.at)}</span>
        </p>
      )}
      {may && <span><Button onClick={() => onReason({ ref: o.ref, note })}>{said ? "Change the reason" : o.old ? ASK_WHY.old : ASK_WHY.other}</Button></span>}
    </div>
  );
}

// ------------------------------------------------------------------ what to do

interface Shown {
  data: OrderDetail;
  months: Months;
  format: Format;
}
/** All that holds it, what holds it most first, each with whom to ask, how much and by when. */
function WhatToDo({ data, months, format, onRescue }: Shown & { onRescue: () => void }) {
  if (!data.todo.length) return null;
  return (
    <Section title={WHAT_TO_DO} level={3} end={isOn("rescue") && <Button icon={<LifeBuoy />} onClick={onRescue}>{RESCUE.open}</Button>}>
      <ol className="hd-lines nx-lines">{data.todo.map((t, i) => <Entry key={i} t={t} months={months} format={format} />)}</ol>
    </Section>
  );
}
function Entry({ t, months, format }: { t: Todo } & Pick<Shown, "months" | "format">) {
  const kind = t.come ? "come" : t.kind;
  // Held stock that would do is asked about before anything is bought.
  const release = t.kind === "buy" && (t.held ?? 0) > 0 ? t.held! : 0;
  const thing = (
    <span>
      {t.material && <To href={to.material({ code: t.material, uom: t.uom }, months)}>{t.material}</To>} {t.name}
    </span>
  );
  return (
    <>
      {release > 0 && (
        <li data-part="hold">
          <Line kind="hold" qty={`${quantity(release)} ${t.uom}`} />
          {thing}
          <span className="hd-note">
            {quantity(release)} {t.uom} of it is on quality hold and not usable. {release >= (t.qty ?? 0) ? "A release would cover all that this order misses." : `A release would leave ${quantity((t.qty ?? 0) - release)} ${t.uom} to buy.`} Ask before buying.
          </span>
        </li>
      )}
      <li data-part={kind}>
        <Line kind={kind} qty={t.qty === null ? "" : `${quantity(t.qty)} ${t.uom}`} />
        {(t.material || t.name) && thing}
        {t.check ? <Fault c={t.check} uom={t.uom} /> : t.kind === "buy" ? <Buy t={t} months={months} format={format} /> : <Ask t={t} months={months} format={format} />}
      </li>
    </>
  );
}
const Line = ({ kind, qty }: { kind: keyof typeof TODO; qty: ReactNode }) => (
  <span className="hd-row"><Badge tone={TODO[kind].tone}>{TODO[kind].label}</Badge>{qty && <b>{qty}</b>}</span>
);

function Fault({ c, uom }: { c: Check; uom: string }) {
  return (
    <>
      <span>
        {WHY[c.cause].says}.
        {c.deliveries !== null && c.stockReport !== null && ` The deliveries add up to ${quantity(c.deliveries)} ${uom}, and the stock report says ${quantity(c.stockReport)} ${uom}.`}
      </span>
      <span>{c.next}</span>
      <span className="hd-note">{ROLE[c.file]}{c.row !== null && `, row ${c.row}`}</span>
    </>
  );
}
const by = (t: Todo, format: Format) => (t.by ? `by ${format.date(t.by)}` : "as soon as possible");
const Buy = ({ t, months, format }: { t: Todo } & Pick<Shown, "months" | "format">) => (
  <>
    <span className="hd-note">{HELD.buy}. It has to arrive {by(t, format)}.</span>
    <To href={to.procurement({ view: "material", months, open: `${t.material}|${t.uom}` })}>Open what is to be bought</To>
  </>
);
function Ask({ t, months, format }: { t: Todo } & Pick<Shown, "months" | "format">) {
  const d = t.delivery;
  const who = t.supplier || HELD.unnamed;
  const from = [who, d?.po || d?.transfer].filter(Boolean).join(", ");
  return (
    <>
      <span className="hd-note">
        {t.kind === "confirm"
          ? `${from}: ${UNCONFIRMED}. Was due ${format.date(d?.due)}, ${format.count(t.days ?? 0, DAYS)} ago.${t.still ? " Is it still coming?" : ""}`
          : t.come
            ? `${from}: due ${format.date(d?.due)}. ${COME}`
            : `${from}: due ${format.date(d?.due)}, usable ${format.date(d?.usable)}. It has to be delivered ${by(t, format)}.`}
      </span>
      <To href={to.supplier(t.key, months)}>{`Open the message to ${t.supplier || "this supplier"}`}</To>
    </>
  );
}

// ------------------------------------------------------------------ the materials

const FIGURES: { head: string; of: (l: OrderLine) => number | null }[] = [
  { head: "Needs", of: (l) => l.need },
  { head: "In stock", of: (l) => l.stock },
  { head: "Late", of: (l) => l.overdue },
  { head: "Dated", of: (l) => l.dated },
  { head: "Missing", of: (l) => l.missing },
];
/** In the colours of the states of page 12 that they lead to. Missing raises no alert where the material is excluded (R042). */
const FROM = (l: OrderLine) => [["good", l.stock], ["unsure", l.overdue], ["ahead", l.dated], [l.excluded ? "need" : "less", l.missing]] as const;
const SAID = [["good", "In stock"], ["unsure", "Late"], ["ahead", "Dated"], ["less", "Missing"]] as const;
/** The figures under it as one bar. Where one is not known there is none. */
const From = ({ l }: { l: OrderLine }) =>
  !l.need || FROM(l).some(([, q]) => q === null) ? null : (
    <span className="nx-made-of" aria-hidden>{FROM(l).map(([look, q]) => q! > 0 && <i key={look} data-look={look} style={{ flexGrow: q! / l.need!, flexBasis: 0 }} />)}</span>
  );
/** What holds it, and the rest on demand (p18). The name stands over the figures, so that seven digits have their room. */
function Materials({ data, months, format }: Shown) {
  const [every, setEvery] = useOpened(`all of ${data.order.ref}`);
  const holding = data.lines.filter((l) => l.holds);
  const lines = every ? data.lines : holding;
  const unknown = data.noStart.length > 0 && <Notice tone="unknown">{NO_START(data.noStart)}</Notice>;
  if (!data.lines.length) return unknown || null;
  const more = data.lines.length > holding.length;
  return (
    <Section
      title={every ? `All its materials (${data.lines.length})` : holding.length ? `What holds it (${holding.length} of ${data.lines.length})` : `No material holds it (0 of ${data.lines.length})`}
      level={3}
      end={more && <button type="button" className="hd-link" aria-expanded={every} onClick={() => setEvery(!every)}>{every ? "Show only what holds it" : "Show all materials"}</button>}
    >
      {unknown}
      {lines.some((l) => l.need) && <ul className="hd-legend nx-made-of-legend" aria-hidden>{SAID.map(([look, name]) => <li key={look}><i data-look={look} />{name}</li>)}</ul>}
      {lines.length > 0 && (
        <table className="hd-table nx-shares">
          <caption className="hd-sr">{every ? "All its materials" : "What holds it"}: how much it needs, and where that comes from</caption>
          <thead><tr>{FIGURES.map((f) => <th key={f.head} scope="col" data-kind="number">{f.head}</th>)}</tr></thead>
          {lines.map((l, i) => (
            <tbody key={i} data-excluded={l.excluded || undefined} ref={telling(() => ofLine(l, format))}>
              <tr>
                <th scope="rowgroup" colSpan={FIGURES.length}>
                  {l.code ? <To href={to.material(l, months)}>{l.code}</To> : "No code"} <span className="nx-name">{l.name}{l.uom && `, ${l.uom}`}</span>
                  {l.excluded && <small><Excluded /></small>}
                  {l.off && <small>{l.off.map((t) => `${quantity(t.qty)} ${l.uom} taken off, written twice in ${t.with}`).join(", ")}</small>}
                  <small>
                    {[
                      [
                        l.via && `For ${l.via}`,
                        l.last && `the last of it usable ${format.date(l.last)}`,
                        (l.late ?? 0) > 0 && `${quantity(l.late)} after the start`,
                      ].filter(Boolean).join(", "),
                      asksIn(l.row),
                    ].filter(Boolean).join(". ")}
                  </small>
                  <From l={l} />
                </th>
              </tr>
              <tr>
                {FIGURES.map((f) => {
                  const q = f.of(l);
                  return <td key={f.head} data-kind="number" title={q !== null && inList(q) !== quantity(q) ? quantity(q) : undefined}><span data-tone={f.head === "Missing" && (q ?? 0) > 0 ? "danger" : undefined}>{inList(q)}</span></td>;
                })}
              </tr>
            </tbody>
          ))}
        </table>
      )}
    </Section>
  );
}

function Parts({ title, of, onFollow }: { title: string; of: Named[]; onFollow: (ref: string) => void }) {
  if (!of.length) return null;
  return (
    <Section title={title} level={3}>
      <ul className="hd-lines">
        {of.map((p) => (
          <li key={p.n} className="nx-ends">
            <button type="button" className="hd-link" onClick={() => onFollow(p.ref)}><OrderName of={p} /></button>
            <Status tone={STATE[p.status].tone}>{STATE[p.status].label}</Status>
          </li>
        ))}
      </ul>
    </Section>
  );
}
