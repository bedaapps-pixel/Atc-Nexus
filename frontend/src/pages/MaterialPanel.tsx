import { Badge, DataTable, Explained, Failed, Fold, Loading, Notice, Section, SidePanel, Status, useHadi, useMedia, type Column } from "hadi-ui";
import type { ReactNode } from "react";
import { get, type ApiError, type MaterialDetail, type MonthLine, type NeedLine, type ReceiptLine } from "../api";
import { useLoad } from "../hooks";
import { quantity } from "../quantity";
import { ACTION, DAYS, FAULT, HANGS, LINE, NOT_COUNTED, ORDERS, REASON } from "../words";

interface Props {
  n: number;
  months: number;
  revision: number;
  onStop: (e: ApiError) => void;
  onClose: () => void;
}

export function MaterialPanel({ n, months, revision, onStop, onClose }: Props) {
  const { data, error: fault, busy, again } = useLoad(`${revision} ${n} ${months}`, () => get<MaterialDetail>(`/api/materials/${n}?months=${months}&revision=${revision}`), onStop);
  const error = busy ? null : fault;
  if (!data || error || (busy && fault))
    return (
      <SidePanel title="Material" onClose={onClose} panelKey={String(n)}>
        {error ? <Failed title="The material could not be read" onRetry={again}>{error.message}</Failed> : <Loading rows={8} />}
      </SidePanel>
    );
  return (
    <SidePanel
      title={data.code}
      sub={data.name}
      onClose={onClose}
      panelKey={data.code}
    >
      <Story m={data} />
      <WhatToDo m={data} />
      <Months m={data} />
      <Deliveries m={data} />
      <Needs m={data} />
    </SidePanel>
  );
}

/** What is going on, in two sentences. */
function Story({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  if (m.fault && m.conditions.includes("enough")) return <p>No order asks for it through the end of {format.month(m.months[m.months.length - 1]?.first)}. {FAULT[m.fault]}</p>;
  if (m.fault) return <Notice tone="unknown">{FAULT[m.fault]}</Notice>;
  if (m.waiting === null) return <Notice tone="unknown">None of the order lines that ask for it can be read, so what it needs is not known.</Notice>;
  const orders = m.waiting > 0 && ` ${format.count(m.waiting, ORDERS)} ${m.waiting === 1 ? "waits" : "wait"} for it.`;
  const last = m.months[m.months.length - 1];
  if (m.shortFrom)
    return (
      <p>
        Runs short in <b>{format.month(m.shortFrom)}</b>. The lowest balance is <b data-tone="danger">{quantity(m.lowest)} {m.uom}</b>.{orders}
      </p>
    );
  const through = `through the end of ${format.month(last?.first)}`;
  if (m.conditions.includes("risk")) return <p>Enough {through}, but only if a late delivery without a new date still comes.{orders}</p>;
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
function WhatToDo({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  if (!m.actions.length) return null;
  const u = m.uom;
  const late = m.receipts.filter((r) => r.counted && r.overdue);
  const slow = m.receipts.filter((r) => r.counted && r.late > 0);
  const first = m.needs.find((n) => (n.uncovered ?? 0) > 0);
  const covers = m.actions.find((a) => a.kind === "hold")?.qty;
  const lines: Record<string, ReactNode> = {
    check: (
      <>
        {m.disputed && (
          <span>
            The deliveries that count add up to {quantity(m.received)} {u}, and the stock report says {quantity(m.control)} {u} is coming. See in Odoo which is right.
          </span>
        )}
        {m.unread > 0 && <span>{m.unread} of its order lines {m.unread === 1 ? "has" : "have"} no quantity, unit, category or start date.</span>}
        {m.fault && <span>Put it right in Odoo, then upload the files again.</span>}
      </>
    ),
    confirm: late.map((r) => (
      <span key={r.n}>
        Ask {r.supplier || "the supplier"} for a new date of {r.po || r.ref}: {quantity(r.qty)} {u} was due {format.date(r.scheduled)},{" "}
        {format.count(r.daysOverdue ?? 0, DAYS)} ago.{" "}
        {r.serves === 0 ? "No order of these months needs it yet." : r.used < (r.qty ?? 0) ? `The orders of these months use ${quantity(r.used)} ${u} of it.` : ""}
      </span>
    )),
    advance: slow.map((r) => (
      <span key={r.n}>
        Ask {r.supplier || "the supplier"} for {quantity(r.late)} {u} of {r.po || r.ref}{" "}
        {r.askFor ? `by ${format.date(r.askFor)}` : `as soon as possible, for an order of ${format.date(r.lateFor)}`}. It is due {format.date(r.scheduled)}.
      </span>
    )),
    buy: (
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
    <Section title="What to do" level={3}>
      <ol className="hd-lines nx-lines">
        {m.actions.map((a) => (
          <li key={a.kind}>
            <span className="hd-row">
              <Badge tone={ACTION[a.kind].tone}>{ACTION[a.kind].label}</Badge>
              {a.qty !== null && <b>{quantity(a.qty)} {u}</b>}
            </span>
            {lines[a.kind]}
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** Its tables are 358 wide, the room of a phone of 390, or 328, that of one of 360. Both hold −9,999,999.99 whole. */
const useNarrow = () => useMedia("(max-width: 389px)");

function Months({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  const narrow = useNarrow();
  const columns: Column<MonthLine>[] = [
    { id: "month", header: "Month", value: (t) => t.first, cell: (t) => format.monthShort(t.first), width: narrow ? 50 : 72 },
    { id: "need", header: "Need", kind: "number", value: (t) => t.demand, cell: (t) => quantity(t.demand), width: narrow ? 89 : 92 },
    { id: "coming", header: "Coming", kind: "number", value: (t) => t.incoming, cell: (t) => quantity(t.incoming), width: narrow ? 89 : 92 },
    { id: "balance", header: "Balance", kind: "number", value: (t) => t.closing, cell: (t) => <Balance t={t} first={t === m.months[0]} />, width: narrow ? 100 : 102 },
  ];
  return (
    <Section title={`Month by month, in ${m.uom}`} level={3} note={<Opening m={m} />}>
      <DataTable label={`${m.code} month by month`} columns={columns.map((c) => ({ ...c, filterable: false, sortable: false }))} rows={m.months} rowKey={(t) => t.first} zoom={false} />
    </Section>
  );
}

/** The balance, with the sum behind it. */
function Balance({ t, first }: { t: MonthLine; first: boolean }) {
  const { format } = useHadi();
  if (t.closing === null || t.demand === null) return "—";
  return (
    <span data-tone={t.closing < 0 ? "danger" : undefined}>
      <Explained
        label={`Balance at the end of ${format.month(t.first)}`}
        lines={[
          { label: first ? "Usable" : "Balance before", value: quantity(t.opening) },
          ...(t.credit ? [{ label: "Late deliveries, no date yet", value: `+ ${quantity(t.credit)}` }] : []),
          { label: "Deliveries usable this month", value: `+ ${quantity(t.dated)}` },
          { label: "Orders that start this month", value: `− ${quantity(t.demand - t.backlog)}` },
          ...(t.backlog ? [{ label: "Orders from before", value: `− ${quantity(t.backlog)}` }] : []),
          { label: "Balance", value: quantity(t.closing) },
        ]}
        rule={
          <>
            {t.hangs && `${HANGS.means}. `}
            {t.gap ? `The orders of this month alone still miss ${quantity(t.gap)}. ` : ""}
            {t.nextMonth
              ? `${quantity(t.nextMonth)} is due on day 25 or later, so it counts from the first of the next month.`
              : "A delivery is usable the day after it is due. From day 25 it counts from the first of the next month."}
          </>
        }
      >
        {quantity(t.closing)}
      </Explained>
      {t.hangs && <small className="hd-note nx-under">{HANGS.short}</small>}
    </span>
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

function Deliveries({ m }: { m: MaterialDetail }) {
  const counted = m.receipts.filter((r) => r.counted);
  const rest = m.receipts.filter((r) => !r.counted);
  const differs = !m.disputed && !m.fault && m.control !== null && Math.abs(m.control - m.received) > 0.001;
  return (
    <Section title={counted.length ? `Deliveries (${counted.length})` : rest.length ? "No delivery that counts" : "No delivery is open"} level={3}>
      {differs && <p>They add up to {quantity(m.received)} {m.uom}, and the stock report says {quantity(m.control)} is coming. No order of these months hangs on the difference.</p>}
      {counted.length > 0 && <ul className="hd-lines nx-lines">{counted.map((r) => <Delivery key={r.n} r={r} uom={m.uom} />)}</ul>}
      {rest.length > 0 && (
        <Fold title="Not counted" count={rest.length}>
          <ul className="hd-lines nx-lines">
            {rest.map((r) => (
              <li key={r.n}>
                <span>{r.po || r.ref}, {quantity(r.qty)} {r.uom}</span>
                <span className="hd-note">{NOT_COUNTED[r.whyNot]}</span>
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </Section>
  );
}

function Delivery({ r, uom }: { r: ReceiptLine; uom: string }) {
  const { format } = useHadi();
  return (
    <li>
      <span className="hd-row">
        <b>{r.po || r.ref}</b>
        <span className="hd-end">{quantity(r.qty)} {uom}</span>
      </span>
      <span>{r.supplier}</span>
      {r.overdue ? (
        <Status tone="warning">Due {format.date(r.scheduled)}, {format.count(r.daysOverdue ?? 0, DAYS)} late</Status>
      ) : (
        <Status tone={r.late > 0 ? "warning" : "info"}>Due {format.date(r.scheduled)}, usable {format.date(r.usable)}</Status>
      )}
      <span className="hd-note">
        {r.serves ? `Goes to ${format.count(r.serves, ORDERS)}` : "No order of these months needs it"}
        {r.serves > 0 && (r.spare ?? 0) > 0 && `, ${quantity(r.spare)} ${uom} to spare`}
      </span>
    </li>
  );
}

function Needs({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  const narrow = useNarrow();
  const columns: Column<NeedLine>[] = [
    {
      id: "order",
      header: "Order, start",
      value: (n) => n.order,
      cell: (n) => (
        <span className="nx-two" title={[n.sec, n.product].filter(Boolean).join(", ")}>
          <span>{n.order}</span>
          <span className="hd-note">{format.date(n.start)}</span>
        </span>
      ),
      width: narrow ? 117 : 142,
    },
    { id: "qty", header: "Need", kind: "number", value: (n) => n.qty, cell: (n) => quantity(n.qty), width: narrow ? 89 : 92 },
    {
      id: "status",
      header: "State",
      value: (n) => REASON[n.reason] ?? LINE[n.status].label,
      cell: (n) => (
        <Explained
          label={[n.order, n.sec].filter(Boolean).join(", ")}
          lines={[
            { label: "Needs", value: quantity(n.qty) },
            { label: "From stock", value: quantity(n.fromStock) },
            { label: "From late deliveries, no date yet", value: quantity(n.fromOverdue) },
            { label: n.lastUsable ? `From deliveries, the last on ${format.date(n.lastUsable)}` : "From deliveries", value: quantity(n.fromDated) },
            { label: "Not covered", value: quantity(n.uncovered) },
          ]}
          rule={
            <>
              {n.gapAtStart !== null && `Missing on the day it starts: ${quantity(n.gapAtStart)}. `}
              {m.fault ? FAULT[m.fault] : "The order that starts first is served first, then the lower number."}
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
    <Section title={`Orders that need it (${m.needs.length})`} level={3} note={m.laterNeeds > 0 ? `${m.laterNeeds} more start after these months` : undefined}>
      {m.needs.length > 0 && (
        <DataTable label={`Orders that need ${m.code}`} columns={columns.map((c) => ({ ...c, filterable: false, sortable: false }))} rows={m.needs} rowKey={(n) => String(n.n)} noun={ORDERS} pageSize={25} zoom={false} />
      )}
    </Section>
  );
}
