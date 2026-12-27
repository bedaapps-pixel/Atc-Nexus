import { Badge, Explained, Failed, Fold, Loading, Notice, Section, Status, Sum, useHadi, useMedia, type Column, type Format, type SumLine } from "hadi-ui";
import { useEffect, useRef, type ReactNode } from "react";
import { AskedAbout } from "../AskedAbout";
import type { ApiError } from "../api/call";
import { to } from "../addresses";
import { keyOf, material, type By, type MaterialDetail, type MonthLine, type NeedLine, type ReceiptLine, type ToDo } from "../api/materials";
import { useLoad } from "../hooks";
import { Changed, Follow, Remarks, type Marks } from "../Marks";
import { SidePanel } from "../Panel";
import { Beside, Code, CopyButton, SmallTable, Taken, To, ToOrder } from "../parts";
import { quantity } from "../quantity";
import { DAYS, EXCLUDED, FAULT, HANGS, LINE, NOT_COUNTED, ORDERS, UNREAD } from "../words";
import { inTurn, TO_DO } from "../words/actions";
import { asksIn, source } from "../words/buying";
import { TAKEN } from "../words/data";
import { LATE, NOTHING_OPEN, REASON, affected, namesOf } from "../words/materials";
import { BY, CARRIED, NO_DATE, NO_DATE_MEANS, USABLE } from "../words/periods";
import { UNCONFIRMED } from "../words/orders";
import { monthOf, type Months as Reach } from "../range";
import { BalanceChart, nearOf } from "./BalanceChart";
import { TasksAbout, TasksOfDelivery } from "./TasksAbout";
import { ofNeed, ofReceipt } from "../tells/deliveries";
import { ofFigure, rowOf } from "../tells/figures";
import { telling } from "../tells/told";
import { MissedOn, keyIn, named, type View } from "./periods";

/** A figure of the list that was pressed. */
export interface Pressed {
  what: "demand" | "incoming" | "balance";
  /** The first day of its period, or `late`. */
  month: string;
  /** Pressed in the chart, in a finer cut than that of the page. */
  by?: By;
}
/** From the address: “balance:2026-12-01”, “balance:late”, “balance:2027-02-05:day”. Anything else opens the panel at its beginning. */
export function partOf(text: string): Pressed | null {
  const [, what, month, by] = /^(demand|incoming|balance):(\d{4}-\d\d-\d\d|late)(?::(half|week|day))?$/.exec(text) ?? [];
  return what && month ? { what: what as Pressed["what"], month, ...(by && { by: by as By }) } : null;
}

/** How the panel speaks of its periods. */
interface Speak {
  by: By;
  /** What came before the first of them is carried in, and nothing in them is older. */
  later: boolean;
  /** “22–31 December 2026”. */
  name: (t: MonthLine) => string;
  /** “at the end of December 2026”, and of the period without a day: “with the late deliveries”. */
  end: (t: MonthLine) => string;
  /** “Orders that start this month”, “the orders of this month alone”. */
  within: string;
  of: string;
  /** Whether a day counts in this one. */
  holds: (day: string, t: MonthLine) => boolean;
}
function speak(m: MaterialDetail, later: boolean, format: Format): Speak {
  const by = m.by ?? "month";
  const first = m.months[0]!.first;
  const name = (t: MonthLine) => named(t, by, format, true);
  return {
    by, later, name,
    within: BY[by].within,
    of: BY[by].of,
    end: (t) => (t.last === null ? "with the late deliveries" : `at the end of ${name(t)}`),
    holds: (day, t) => t.last !== null && (t.last ? day >= t.first && day <= t.last : monthOf(day) === t.first) || (!later && day < first && t === m.months[0]),
  };
}

interface Props {
  n: number;
  view: View;
  marks: Marks | null;
  revision: number;
  at: Pressed | null;
  mayExclude: boolean;
  onStop: (e: ApiError) => void;
  onClose: () => void;
  /** A period of the chart was pressed: what makes its balance, as from the list. */
  onPart: (part: string) => void;
}

export function MaterialPanel({ n, view, marks, revision, at, mayExclude, onStop, onClose, onPart }: Props) {
  const { format } = useHadi();
  const { count: months, reach, cut } = view;
  const { data, error: fault, busy, again } = useLoad(`${revision} ${n} ${months} ${cut?.by} ${cut?.from}`, () => material(n, revision, months, cut ?? {}), onStop);
  const error = busy ? null : fault;
  // What a press opens stands above everything else: whoever pressed further down is taken to it.
  const opened = useRef<HTMLDivElement>(null);
  const key = at ? `${at.what} ${at.month} ${at.by}` : "";
  const was = useRef(key);
  useEffect(() => {
    if (was.current === key) return;
    was.current = key;
    const body = opened.current?.parentElement;
    if (body) body.scrollTop = 0;
  }, [key]);
  if (!data || error || (busy && fault))
    return (
      <SidePanel title="Material" onClose={onClose} panelKey={String(n)}>
        {error ? <Failed title="The material could not be read" onRetry={again}>{error.message}</Failed> : <Loading rows={8} />}
      </SidePanel>
    );
  const as = speak(data, view.skip > 0, format);
  // A part of a month, from the chart. One of a month that the period does not hold is an address of another plan.
  const near = at?.by && at.by !== as.by ? { by: at.by, month: at.month === "late" ? view.every[0]! : monthOf(at.month) } : null;
  const held = near && data.months.some((t) => monthOf(t.first) === near.month);
  const about = { kind: "material", key: keyOf(data), label: data.code } as const;
  return (
    <SidePanel
      title={data.code}
      sub={
        <>
          {data.name && <Code>{data.name}</Code>}
          <span className="nx-under"><span className="nx-code">Copy the code<CopyButton>{data.code}</CopyButton></span></span>
          <Follow marks={marks} about={about} />
        </>
      }
      onClose={onClose}
      panelKey={`${data.code} ${key}`}
    >
      {at && <div ref={opened} className="nx-opened">{near ? held && <BehindNear m={data} at={at} by={near.by} month={near.month} since={view.every[0]!} revision={revision} period={reach} onStop={onStop} /> : <Behind m={data} at={at} as={as} period={reach} />}</div>}
      <Changed marks={marks} of={about.key} />
      <Story m={data} />
      <Beside kind="material" of={keyOf(data)} months={reach} />
      <BalanceChart m={data} revision={revision} at={at && near && held ? { day: at.month === "late" ? data.months[0]!.first : at.month, by: near.by } : null} onStop={onStop} onOpen={onPart} />
      <WhatToDo m={data} period={reach} />
      <Remarks about={about} />
      <AskedAbout kind="material" id={keyOf(data)} />
      <TasksAbout about={about} />
      <Months m={data} as={as} period={reach} />
      <TakenOnce m={data} months={reach} />
      <Deliveries m={data} period={reach} />
      <Needs m={data} period={reach} />
      {mayExclude && <p><To href={to.exclude(data)}>{EXCLUDED.exclude}</To></p>}
    </SidePanel>
  );
}

/** The same of a period that the page does not have, from the chart: its balance, and what comes and what starts in it. `since`: the month of the files. */
function BehindNear({ m, at, by, month, since, revision, period, onStop }: { m: MaterialDetail; at: Pressed; by: By; month: string; since: string; revision: number; period: Reach; onStop: (e: ApiError) => void }) {
  const { format } = useHadi();
  const { data, error, busy, again } = useLoad(`${revision} ${m.n} ${month} ${by}`, () => nearOf(m.n, revision, { first: month, months: 1, by }), onStop);
  if (error && !busy) return <Failed title="The period could not be read" onRetry={again}>{error.message}</Failed>;
  if (!data) return <Loading rows={3} />;
  const later = month !== since;
  const near: MaterialDetail = { ...m, by, months: data.months, olderDemand: later ? [] : m.olderDemand };
  const as = speak(near, later, format);
  const t = data.months.find((x) => keyIn(x) === at.month);
  return (
    <>
      <Behind m={near} at={at} as={as} period={period} />
      {!!t?.demand && <Behind m={near} at={{ what: "demand", month: at.month }} as={as} period={period} />}
      {!!t?.incoming && <Behind m={near} at={{ what: "incoming", month: at.month }} as={as} period={period} />}
    </>
  );
}

/** What makes the figure that was pressed: its sum, and the orders or deliveries in it (p17). */
function Behind({ m, at, as, period }: { m: MaterialDetail; at: Pressed; as: Speak; period: Reach }) {
  const { format } = useHadi();
  const i = m.months.findIndex((t) => keyIn(t) === at.month);
  const t = m.months[i];
  if (!t) return null; // an address of another plan
  const u = m.uom;
  if (at.what === "balance")
    return (
      <Section title={`Balance ${as.end(t)}, in ${u}`} level={3}>
        {t.closing === null ? <p>Not known.</p> : <Sum lines={balance(t, i === 0, as, format)} />}
        <p className="hd-note">{t.hangs && `${HANGS.means}. `}{t.gap ? `The orders of ${as.of} alone still miss ${quantity(t.gap)}. ` : ""}{missed(t, format)}</p>
      </Section>
    );
  if (at.what === "incoming") {
    const those = m.receipts.filter((r) => r.counted && (r.overdue ? !!t.credit : r.usable !== null && as.holds(r.usable, t)));
    return (
      <Section title={`Incoming ${as.by === "day" ? "on" : "in"} ${as.name(t)}, in ${u}`} level={3}>
        <Sum
          lines={[
            ...(t.credit ? [{ label: "Late deliveries, no confirmed date", value: quantity(t.credit) }] : []),
            { label: `Deliveries usable ${as.within}`, value: quantity(t.dated) },
            { label: "Incoming", value: quantity(t.incoming) },
          ]}
        />
        {those.length > 0 && (
          <ul className="hd-lines nx-lines">
            {those.map((r) => (
              <li key={r.n}>
                <span className="hd-row"><b>{r.po || r.ref}</b><span className="hd-end">{quantity(r.qty)} {u}</span></span>
                <span className="hd-note">{r.overdue ? `${UNCONFIRMED}. It was due ${format.date(r.scheduled)}.` : `Usable ${format.date(r.usable)}`}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="hd-note">{moves(t)}</p>
      </Section>
    );
  }
  const those = m.needs.filter((n) => as.holds(n.start, t));
  return (
    <Section title={`Demand ${as.by === "day" ? "on" : "in"} ${as.name(t)}, in ${u}`} level={3}>
      {t.demand === null ? (
        <p>Not known.</p>
      ) : (
        <Sum
          lines={[
            ...(i === 0 ? m.olderDemand.map((o) => ({ label: <span className="nx-old">{overdue(o.month, format)}</span>, value: quantity(o.demand) })) : []),
            { label: `Orders that start ${as.within}`, value: quantity(t.demand - t.backlog) },
            { label: "Demand", value: quantity(t.demand) },
          ]}
        />
      )}
      {those.length > 0 && <Rows of={those.map((n) => ({ key: n.n, row: n.n, ref: n.order, sec: n.sec, start: n.start, qty: n.qty }))} uom={u} period={period} />}
    </Section>
  );
}
/** Open demand of a month before the files keeps that month's name for as long as it is open (C33, C34). */
export const overdue = (month: string, format: Format) => `Overdue ${format.month(month)}`;

/** Orders with what each has or needs. Of many the first ten, and the others behind a press. `row`: where it asks for it in the file. */
function Rows({ of, uom, period }: { of: { key: number; row?: number; ref: string; sec: string; start: string; qty: number }[]; uom: string; period: Reach }) {
  const { format } = useHadi();
  const row = (o: (typeof of)[number]) => (
    <li key={o.key}>
      <span className="hd-row">
        <ToOrder of={o} months={period} />
        <span className="hd-end">{quantity(o.qty)} {uom}</span>
      </span>
      <span className="hd-note">Starts {format.date(o.start)}{o.row !== undefined && `. ${asksIn(o.row)}`}</span>
    </li>
  );
  const seen = of.length > 13 ? 10 : of.length;
  return (
    <>
      <ul className="hd-lines nx-lines">{of.slice(0, seen).map(row)}</ul>
      {of.length > seen && <Fold title="The others" count={of.length - seen}><ul className="hd-lines nx-lines">{of.slice(seen).map(row)}</ul></Fold>}
    </>
  );
}

/** What is going on, in two sentences. */
function Story({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  if (m.fault && m.conditions.includes("enough")) return <p>No order asks for it through the end of {format.month(m.months[m.months.length - 1]?.first)}. {FAULT[m.fault]}</p>;
  if (m.fault) return <Notice tone="unknown">{FAULT[m.fault]}</Notice>;
  if (m.waiting === null) return <Notice tone="unknown">{UNREAD}</Notice>;
  const orders = m.waiting > 0 && ` ${affected(m.waiting, m.first, format)}`;
  const last = m.months[m.months.length - 1];
  if (m.shortFrom)
    return (
      <p>
        Runs short in <b>{format.month(m.shortFrom)}</b>. The lowest balance is <b data-tone="danger">{quantity(m.lowest)} {m.uom}</b>.{orders}
      </p>
    );
  const through = `through the end of ${format.month(last?.first)}`;
  if (m.conditions.includes("risk")) return <p>Enough {through}, but only if a late delivery without a confirmed date still comes.{orders}</p>;
  if (m.conditions.includes("wait")) return <p>Enough in all {through}, but not in time.{orders}</p>;
  if (m.conditions.includes("check")) return <p>Not certain: something in the files has to be put right first. As they stand, it is enough {through}.{orders}</p>;
  return <p>Enough {through}.{orders}</p>;
}

/** A delivery that may well be this material, and does not count. Buying past it could be buying twice. */
const SEE_FIRST: Record<string, string> = {
  not_ready: "which is not Ready in Odoo",
  unit: "which is in another unit",
  no_quantity: "which has no quantity or no unit",
  no_date: "which has no date",
};

/** Each action with whom, how much and by when, so that nobody has to look for it. */
function WhatToDo({ m, period }: { m: MaterialDetail; period: Reach }) {
  const { format } = useHadi();
  if (!m.actions.length) return null;
  const u = m.uom;
  const late = m.receipts.filter((r) => r.counted && r.overdue);
  const slow = m.receipts.filter((r) => r.counted && r.late > 0);
  const first = m.needs.find((n) => (n.uncovered ?? 0) > 0);
  const covers = m.actions.find((a) => a.kind === "hold")?.qty;
  const lines: Record<ToDo, ReactNode> = {
    verify: (
      <span>
        The deliveries that count add up to {quantity(m.received)} {u}, and the stock report says {quantity(m.control)} {u} is coming. See in Odoo which is right.
      </span>
    ),
    data: (
      <>
        {m.unread > 0 && <span>{m.unread} of its order lines {m.unread === 1 ? "has" : "have"} no quantity, unit, category or start date.</span>}
        {m.fault && <span>Put it right in Odoo, then upload the files again.</span>}
      </>
    ),
    late: late.map((r) => (
      <span key={r.n}>
        Ask {r.supplier || "the supplier"} for a new date of {r.po || r.ref}: {quantity(r.qty)} {u} was due {format.date(r.scheduled)},{" "}
        {format.count(r.daysOverdue ?? 0, DAYS)} ago.{" "}
        {r.serves === 0 ? (r.earlier ? `Orders that start before these months use ${quantity(r.earlier)} ${u} of it.` : "No order of these months needs it yet.") : r.used < (r.qty ?? 0) ? `The orders of these months use ${quantity(r.used)} ${u} of it.` : ""}
      </span>
    )),
    expedite: slow.map((r) => (
      <span key={r.n}>
        Ask {r.supplier || "the supplier"} for {quantity(r.late)} {u} of {r.po || r.ref}{" "}
        {r.askFor ? `by ${format.date(r.askFor)}` : `as soon as possible, for an order of ${format.date(r.lateFor)}`}. It is due {format.date(r.scheduled)}.
      </span>
    )),
    purchase: (
      <>
        <span>No delivery that counts covers this. {first && <>The first order that needs it starts {format.date(first.start)}.</>}</span>
        {m.receipts.filter((r) => r.whyNot in SEE_FIRST).map((r) => (
          <span key={r.n}>{quantity(r.qty)} {r.uom} is on {r.po || r.ref}, {SEE_FIRST[r.whyNot]}. See that first.</span>
        ))}
      </>
    ),
    hold: (
      <span>
        {quantity(m.held)} {u} is on quality hold. If it is released, {quantity(Math.max(0, m.onHand ?? 0) - (m.opening ?? 0))} {u} more can be used at once.
        {covers ? ` That covers ${quantity(covers)} ${u} of what is missing.` : ""}
      </span>
    ),
  };
  return (
    <Section title="What to do" level={3} end={<To href={to.procurement({ view: "material", months: period, open: keyOf(m) })}>Procurement</To>}>
      <ol className="hd-lines nx-lines">
        {inTurn(m.actions.flatMap((a) => namesOf(a.kind, m).map((kind) => ({ kind, qty: a.qty })))).map((a) => (
          <li key={a.kind}>
            <span className="hd-row">
              <Badge tone={TO_DO[a.kind].tone}>{TO_DO[a.kind].label}</Badge>
              {a.qty !== null && <b>{quantity(a.qty)} {u}</b>}
            </span>
            {lines[a.kind]}
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** Its tables are 358 wide, the room of a phone of 390, or 328, that of one of 360. Both hold −9,999,999.99 whole, and the first one also in the letters of the system. */
const useNarrow = () => useMedia("(max-width: 389px)");

function Months({ m, as, period }: { m: MaterialDetail; as: Speak; period: Reach }) {
  const { format } = useHadi();
  const narrow = useNarrow();
  const whole = as.by === "month";
  /** With the card of the same figure in the list. */
  const tells = (what: string, t: MonthLine) => telling(() => ofFigure(rowOf(m), what, m.months.indexOf(t), { periods: m.months, by: as.by, later: as.later }, format));
  const columns: Column<MonthLine>[] = [
    { id: "month", header: whole ? "Month" : "Period", value: (t) => t.first, cell: (t) => (t.last === null ? <span title={NO_DATE_MEANS}>{NO_DATE}</span> : named(t, as.by, format)), width: narrow ? 45 : whole ? 53 : 65 },
    { id: "need", header: "Demand", kind: "number", value: (t) => t.demand, cell: (t) => <span ref={tells("Demand", t)}>{quantity(t.demand)}</span>, width: narrow ? 88 : whole ? 95 : 89 },
    { id: "coming", header: "Incoming", kind: "number", value: (t) => t.incoming, cell: (t) => (t.credit ? <span ref={tells("Incoming", t)} className="nx-two" title={`${quantity(t.credit)} ${LATE}`}>{quantity(t.incoming)}<span className="nx-old">{quantity(t.credit)} late</span></span> : <span ref={tells("Incoming", t)}>{quantity(t.incoming)}</span>), width: narrow ? 88 : whole ? 95 : 89 },
    { id: "balance", header: "Balance", kind: "number", value: (t) => t.closing, cell: (t) => <Balance t={t} as={as} first={t === m.months[0]} />, width: narrow ? 107 : 115 },
  ];
  return (
    <Section title={`${BY[as.by].title}, in ${m.uom}`} level={3} note={as.later ? `${CARRIED}: ${quantity(m.months[0]!.opening)}` : <Opening m={m} />} end={<To href={to.plan(m, period)}>Material Plan</To>}>
      <SmallTable label={`${m.code} ${BY[as.by].title.toLowerCase()}`} columns={columns.map((c) => ({ ...c, filterable: false, sortable: false }))} rows={m.months} rowKey={keyIn} />
      <Older m={m} />
    </Section>
  );
}

/** The lines of a balance: the one before, what comes in and what goes out. */
const balance = (t: MonthLine, first: boolean, as: Speak, format: Format): SumLine[] => [
  { label: first ? (as.later ? CARRIED : "Usable") : "Balance before", value: quantity(t.opening) },
  ...(t.credit ? [{ label: "Late deliveries, no confirmed date", value: `+ ${quantity(t.credit)}` }] : []),
  ...(t.last === null ? [] : [
    { label: `Deliveries usable ${as.within}`, value: `+ ${quantity(t.dated)}` },
    { label: `Orders that start ${as.within}`, value: `− ${quantity((t.demand ?? 0) - t.backlog)}` },
  ]),
  ...(t.backlog ? [{ label: `Orders from before ${format.month(t.first)}`, value: `− ${quantity(t.backlog)}` }] : []),
  { label: "Balance", value: quantity(t.closing) },
];
const missed = (t: MonthLine, format: Format) => (t.missed ? `On ${format.date(t.missed.day)} the balance is ${quantity(t.missed.qty)}. ` : "");
const moves = (t: MonthLine) =>
  t.nextMonth
    ? `${quantity(t.nextMonth)} is due on day 25 or later, so it counts from the first of the next month.`
    : USABLE;

/** The balance, with the sum behind it. */
function Balance({ t, as, first }: { t: MonthLine; as: Speak; first: boolean }) {
  const { format } = useHadi();
  if (t.closing === null || t.demand === null) return "—";
  return (
    <span data-tone={t.closing < 0 ? "danger" : undefined}>
      <Explained
        label={`Balance ${as.end(t)}`}
        lines={balance(t, first, as, format)}
        rule={
          <>
            {t.hangs && `${HANGS.means}. `}
            {t.gap ? `The orders of ${as.of} alone still miss ${quantity(t.gap)}. ` : ""}
            {missed(t, format)}
            {t.last === null ? `${NO_DATE_MEANS} ` : moves(t)}
          </>
        }
      >
        {quantity(t.closing)}
      </Explained>
      {t.missed && t.missed.qty < Math.min(0, t.closing) && <MissedOn of={t.missed} format={format} />}
      {t.hangs && <small className="hd-note nx-under">{HANGS.short}</small>}
    </span>
  );
}

/** The older demand by its month, for as long as something of it is open (A42). */
export function Older({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  if (!m.olderDemand.length) return null;
  const months = [...new Set(m.months.map((t) => monthOf(t.first)))];
  return (
    <ul className="hd-lines nx-lines">
      {m.olderDemand.map((o) => {
        // Each month in which it became less, and that the rest stays open.
        const still = o.left.map((q, i) => ({ q, by: months[i] })).filter(({ q }, i) => i === 0 || q !== o.left[i - 1]);
        const last = still[still.length - 1];
        const end = months.at(-1);
        const stays = last?.q && last.by !== end ? `, and no less by the end of ${format.month(end)}` : "";
        return (
          <li key={o.month}>
            <span className="hd-row"><span className="nx-old">{overdue(o.month, format)}</span><span className="hd-end">{quantity(o.demand)} {m.uom}</span></span>
            <span className="hd-note">
              {o.left.includes(null) ? "What of it is covered is not known." : `Not covered: ${still.map(({ q, by }) => `${quantity(q)} at the end of ${format.month(by)}`).join(", ")}${stays}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Opening({ m }: { m: MaterialDetail }) {
  if (m.opening === null) return <>Usable: not known</>;
  return (
    <Explained
      label="Usable on the day of the files"
      lines={[
        { label: "On hand in Odoo", value: quantity(m.onHand) },
        { label: "On quality hold", value: `− ${quantity(m.held)}` },
        { label: "Usable", value: quantity(m.opening) },
      ]}
      rule="Stock below zero counts as zero."
    >
      Usable: {quantity(m.opening)}
    </Explained>
  );
}

/** What of its need was written twice and counts once, with both orders, the proof and who approved it (R046). */
export function TakenOnce({ m, months }: { m: MaterialDetail; months: Reach }) {
  const { format } = useHadi();
  if (!m.twice?.length) return null;
  const all = m.twice.reduce((sum, t) => sum + t.qty, 0);
  return (
    <Section title={TAKEN.off(all, m.uom)} level={3} note={TAKEN.means} end={<To href={to.twice()}>{TAKEN.open}</To>}>
      <ul className="hd-lines nx-lines">
        {m.twice.map((t) => (
          <li key={`${t.order} ${t.keep}`}>
            <span className="hd-row"><span>Off <To href={to.order(t.order, months)} or={t.order}>{t.order}</To>, still in <To href={to.order(t.keep, months)} or={t.keep}>{t.keep}</To></span><b className="hd-end">{quantity(t.qty)} {m.uom}</b></span>
            <span>{t.proof}</span>
            <span className="hd-note">Approved by {t.by}, {format.date(t.at)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Deliveries({ m, period }: { m: MaterialDetail; period: Reach }) {
  const { format } = useHadi();
  const counted = m.receipts.filter((r) => r.counted);
  const rest = m.receipts.filter((r) => !r.counted);
  const differs = !m.disputed && !m.fault && m.control !== null && Math.abs(m.control - m.received) > 0.001;
  return (
    <Section title={counted.length ? `Deliveries (${counted.length})` : rest.length ? "No delivery that counts" : "No delivery is open"} level={3}>
      {differs && <p>They add up to {quantity(m.received)} {m.uom}, and the stock report says {quantity(m.control)} is coming. No order of these months hangs on the difference.</p>}
      {counted.length > 0 && <ul className="hd-lines nx-lines">{counted.map((r) => <Delivery key={r.n} r={r} code={m.code} uom={m.uom} period={period} />)}</ul>}
      {rest.length > 0 && (
        <Fold title="Not counted" count={rest.length}>
          <ul className="hd-lines nx-lines">
            {rest.map((r) => (
              <li key={r.n} ref={telling(() => ofReceipt(r, format))}>
                <span>{r.po || r.ref}, {quantity(r.qty)} {r.uom}</span>
                <span className="hd-note">{NOT_COUNTED[r.whyNot]}. {source(r.n, r.po && r.ref)}</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </Section>
  );
}

function Delivery({ r, code, uom, period }: { r: ReceiptLine; code: string; uom: string; period: Reach }) {
  const { format } = useHadi();
  const ordered = r.po || r.ref;
  // What it gives, so that the parts add up to what is open.
  const rest = [
    r.earlier ? `${quantity(r.earlier)} ${uom} to orders that start before these months` : "",
    r.later ? `${quantity(r.later)} ${uom} to orders that start later` : "",
    r.spare ? `${quantity(r.spare)} ${uom} to spare` : "",
  ].filter(Boolean).join(", ");
  return (
    <li ref={telling(() => ofReceipt(r, format))}>
      <span className="hd-row">
        <b>{ordered ? <Code>{ordered}</Code> : "No number"}</b>
        <span className="hd-end">{quantity(r.qty)} {uom}</span>
      </span>
      {r.supplier && <To href={to.supplier(`supplier:${r.supplier}`, period)} or={<span>{r.supplier}</span>}>{r.supplier}</To>}
      {r.overdue ? (
        <>
          <Status tone="warning">{UNCONFIRMED}</Status>
          <span>Due {format.date(r.scheduled)}, {format.count(r.daysOverdue ?? 0, DAYS)} late</span>
        </>
      ) : r.usable === null ? (
        <span>{NOTHING_OPEN}. It was due {format.date(r.scheduled)}</span>
      ) : (
        <Status tone={r.late > 0 ? "warning" : "info"}>Due {format.date(r.scheduled)}, usable {format.date(r.usable)}</Status>
      )}
      <span className="hd-note">{source(r.n, r.po && r.ref)}</span>
      {r.serves > 0 ? (
        <Fold title={`Goes to ${format.count(r.serves, ORDERS)}`}>
          <Rows of={r.orders.map((o) => ({ key: o.n, ref: o.ref, sec: o.sec, start: o.start, qty: o.qty }))} uom={uom} period={period} />
        </Fold>
      ) : (
        <span className="hd-note">No order of these months needs it</span>
      )}
      {rest && <span className="hd-note">{r.serves > 0 ? "And " : ""}{rest}</span>}
      <span><TasksOfDelivery transfer={r.ref} code={code} uom={uom} /></span>
    </li>
  );
}

function Needs({ m, period }: { m: MaterialDetail; period: Reach }) {
  const { format } = useHadi();
  // Those that MO Readiness shows as held by it.
  const waits = m.needs.some((n) => ["data", "short", "late"].includes(n.status));
  const narrow = useNarrow();
  const columns: Column<NeedLine>[] = [
    {
      id: "order",
      header: "Order, start",
      value: (n) => n.sec || n.order,
      cell: (n) => (
        <span className="nx-two" title={n.product}>
          <ToOrder of={{ ref: n.order, sec: n.sec }} months={period} row={n.n} />
          <span className="hd-note">{format.date(n.start)}</span>
          {n.start < (m.months[0]?.first ?? "") && <span className="nx-old">{overdue(monthOf(n.start), format)}</span>}
        </span>
      ),
      width: narrow ? 115 : 139,
    },
    { id: "qty", header: "Need", kind: "number", value: (n) => n.qty, cell: (n) => <span className="nx-two" ref={telling(() => ofNeed(n, m.code, m.uom, format))}>{quantity(n.qty)}{!!n.off && <span className="hd-note"><Taken off={n.off} /></span>}</span>, width: narrow ? 91 : 95 },
    {
      id: "status",
      header: "State",
      value: (n) => REASON[n.reason] ?? LINE[n.status].label,
      cell: (n) => (
        <Explained
          label={[n.sec, n.order].filter(Boolean).join(", ")}
          lines={[
            { label: "Needs", value: quantity(n.qty) },
            { label: "From stock", value: quantity(n.fromStock) },
            { label: "From late deliveries, no confirmed date", value: quantity(n.fromOverdue) },
            { label: n.lastUsable ? `From deliveries, the last on ${format.date(n.lastUsable)}` : "From deliveries", value: quantity(n.fromDated) },
            { label: "Not covered", value: quantity(n.uncovered) },
          ]}
          rule={
            <>
              {n.gapAtStart !== null && `Missing on the day it starts: ${quantity(n.gapAtStart)}. `}
              {m.fault ? FAULT[m.fault] : "The order that starts first is served first, then the lower number."} {asksIn(n.n)}.
            </>
          }
        >
          <Status tone={LINE[n.status].tone}>{REASON[n.reason] ?? LINE[n.status].label}</Status>
        </Explained>
      ),
      width: narrow ? 122 : 124,
    },
  ];
  return (
    <Section title={`Orders that need it (${m.needs.length})`} level={3} note={[m.earlierNeeds ? `${m.earlierNeeds} start before these months: they are in what is carried in` : "", m.laterNeeds > 0 ? `${m.laterNeeds} more start after these months` : ""].filter(Boolean).join(". ") || undefined} end={waits && <To href={to.waiting(m, period)}>Orders that wait</To>}>
      {m.needs.length > 0 && (
        <SmallTable label={`Orders that need ${m.code}`} columns={columns.map((c) => ({ ...c, filterable: false, sortable: false }))} rows={m.needs} rowKey={(n) => String(n.n)} noun={ORDERS} pageSize={25} />
      )}
    </Section>
  );
}
