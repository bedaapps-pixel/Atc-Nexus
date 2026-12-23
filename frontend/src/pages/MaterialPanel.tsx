import { Copy } from "lucide-react";
import { Badge, DataTable, Explained, Failed, Fold, IconButton, Loading, Notice, Section, SidePanel, Status, useHadi, useToast, type Column } from "hadi-ui";
import type { ReactNode } from "react";
import type { ApiError, MaterialDetail, MonthLine, NeedLine, ReceiptLine } from "../api";
import { useLoad } from "../hooks";
import { quantity } from "../quantity";
import { ACTION, DAYS, FAULT, LINE, NOT_COUNTED, ORDERS, REASON } from "../words";

interface Props {
  n: number;
  months: number;
  revision: number;
  onStop: (e: ApiError) => void;
  onClose: () => void;
}

export function MaterialPanel({ n, months, revision, onStop, onClose }: Props) {
  const { data, error, again } = useLoad<MaterialDetail>(`/api/materials/${n}?months=${months}&revision=${revision}`, onStop);
  const toast = useToast();
  if (!data)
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
      actions={
        <IconButton label="Copy the code" icon={<Copy />} onClick={() => void navigator.clipboard.writeText(data.code).then(() => toast("The code is copied."))} />
      }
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
  if (m.fault) return <Notice tone="unknown">{FAULT[m.fault]}</Notice>;
  const orders = m.waiting > 0 && ` ${format.count(m.waiting, ORDERS)} ${m.waiting === 1 ? "waits" : "wait"} for it.`;
  const last = m.months[m.months.length - 1];
  if (m.shortFrom)
    return (
      <p>
        Runs short in <b>{format.month(m.shortFrom)}</b>. The lowest balance is <b className="nx-below">{quantity(m.lowest)} {m.uom}</b>.{orders}
      </p>
    );
  if (m.conditions.includes("risk")) return <p>Enough until {format.month(last?.first)}, but only if a late delivery without a new date still comes.{orders}</p>;
  return <p>Enough until {format.month(last?.first)}.{orders}</p>;
}

/** Each action with whom, how much and by when, so that nobody has to look for it. */
function WhatToDo({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  if (!m.actions.length) return null;
  const u = m.uom;
  const late = m.receipts.filter((r) => r.overdue && r.serves > 0);
  const slow = m.receipts.filter((r) => r.counted && r.late > 0);
  const first = m.needs.find((n) => n.uncovered > 0);
  const lines: Record<string, ReactNode> = {
    check: (
      <>
        {m.control !== null && Math.abs(m.received - m.control) > 0.001 && (
          <span>
            The deliveries add up to {quantity(m.received)} {u}, and the stock report says {quantity(m.control)} {u} is coming. See in Odoo which is right.
          </span>
        )}
        {m.unread > 0 && <span>{m.unread} of its order lines have no quantity, unit or start date.</span>}
        {m.fault && <span>Put it right in Odoo, then upload the files again.</span>}
      </>
    ),
    confirm: late.map((r) => (
      <span key={r.n}>
        Ask {r.supplier || "the supplier"} for a new date of {r.po || r.ref}: {quantity(r.qty)} {u} was due {format.date(r.scheduled)},{" "}
        {format.count(r.daysOverdue ?? 0, DAYS)} ago.
      </span>
    )),
    advance: slow.map((r) => (
      <span key={r.n}>
        Ask {r.supplier || "the supplier"} for {quantity(r.late)} {u} of {r.po || r.ref} by {format.date(r.askFor)}, not {format.date(r.scheduled)}.
      </span>
    )),
    buy: <span>No delivery is open for it. {first && <>The first order that needs it starts {format.date(first.start)}.</>}</span>,
    hold: <span>{quantity(m.held)} {u} is on quality hold. If it is released it can be used at once.</span>,
  };
  return (
    <Section title="What to do" level={3}>
      <ol className="nx-list">
        {m.actions.map((a) => (
          <li key={a.kind}>
            <span className="hd-row">
              <Badge tone={ACTION[a.kind].tone}>{ACTION[a.kind].label}</Badge>
              {a.qty !== null && a.qty > 0 && a.kind !== "hold" && <b>{quantity(a.qty)} {u}</b>}
            </span>
            {lines[a.kind]}
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Months({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  const columns: Column<MonthLine>[] = [
    { id: "month", header: "Month", value: (t) => t.first, cell: (t) => format.monthShort(t.first), width: 90 },
    { id: "need", header: "Needed", kind: "number", value: (t) => t.demand, cell: (t) => quantity(t.demand), width: 85 },
    { id: "coming", header: "Coming", kind: "number", value: (t) => t.dated + t.credit, cell: (t) => quantity(t.dated + t.credit), width: 85 },
    { id: "balance", header: "Balance", kind: "number", value: (t) => t.closing, cell: (t) => <Balance t={t} first={t === m.months[0]} />, width: 100 },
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
  if (t.closing === null) return "—";
  return (
    <span className={t.closing < 0 ? "nx-below" : undefined}>
      <Explained
        label={`Balance at the end of ${format.month(t.first)}`}
        lines={[
          { label: first ? "Usable at the start" : "Balance before", value: quantity(t.opening) },
          ...(t.credit ? [{ label: "Late deliveries, no date yet", value: `+ ${quantity(t.credit)}` }] : []),
          { label: "Deliveries usable this month", value: `+ ${quantity(t.dated)}` },
          { label: "Orders that start this month", value: `− ${quantity(t.demand - t.backlog)}` },
          ...(t.backlog ? [{ label: "Orders from before", value: `− ${quantity(t.backlog)}` }] : []),
          { label: "Balance", value: quantity(t.closing) },
        ]}
        rule={
          t.next_month
            ? `${quantity(t.next_month)} is due on day 25 or later, so it counts from the first of the next month.`
            : "A delivery is usable the day after it is due. From day 25 it counts from the first of the next month."
        }
      >
        {quantity(t.closing)}
      </Explained>
    </span>
  );
}

function Opening({ m }: { m: MaterialDetail }) {
  if (m.opening === null) return <>Usable now: not known</>;
  return (
    <Explained
      label="Usable now"
      lines={[
        { label: "On hand in Odoo", value: quantity(m.onHand) },
        { label: "On quality hold", value: `− ${quantity(m.held)}` },
        { label: "Usable now", value: quantity(m.opening) },
      ]}
      rule="Stock below zero counts as zero."
    >
      Usable now: {quantity(m.opening)}
    </Explained>
  );
}

function Deliveries({ m }: { m: MaterialDetail }) {
  const counted = m.receipts.filter((r) => r.counted);
  const rest = m.receipts.filter((r) => !r.counted);
  return (
    <Section title={counted.length ? `Deliveries (${counted.length})` : "No delivery is open"} level={3}>
      {counted.length > 0 && <ul className="nx-list">{counted.map((r) => <Delivery key={r.n} r={r} uom={m.uom} />)}</ul>}
      {rest.length > 0 && (
        <Fold title="Not counted" count={rest.length}>
          <ul className="nx-list">
            {rest.map((r) => (
              <li key={r.n}>
                <span>{r.po || r.ref}, {quantity(r.qty)} {m.uom}</span>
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
        {r.serves ? `Goes to ${format.count(r.serves, ORDERS)}` : "No open order needs it"}
        {r.serves > 0 && (r.spare ?? 0) > 0 && `, ${quantity(r.spare)} ${uom} to spare`}
      </span>
    </li>
  );
}

function Needs({ m }: { m: MaterialDetail }) {
  const { format } = useHadi();
  const columns: Column<NeedLine>[] = [
    { id: "start", header: "Start", kind: "date", value: (n) => n.start, cell: (n) => format.dateShort(n.start), width: 80 },
    {
      id: "order",
      header: "Order",
      value: (n) => `${n.sec} ${n.order}`,
      cell: (n) => <span title={n.product}>{n.sec ? <><b>{n.sec}</b> {n.order}</> : n.order}</span>,
      width: 175,
    },
    { id: "qty", header: "Needs", kind: "number", value: (n) => n.qty, cell: (n) => quantity(n.qty), width: 80 },
    {
      id: "status",
      header: "Its material",
      value: (n) => REASON[n.reason] ?? LINE[n.status].label,
      cell: (n) => (
        <Explained
          label={n.order}
          lines={[
            { label: "Needs", value: quantity(n.qty) },
            { label: "From stock", value: quantity(n.fromStock) },
            { label: "From late deliveries, no date yet", value: quantity(n.fromOverdue) },
            { label: n.lastUsable ? `From deliveries, the last on ${format.date(n.lastUsable)}` : "From deliveries", value: quantity(n.fromDated) },
            { label: "Not ordered", value: quantity(n.uncovered) },
          ]}
          rule={m.fault ? FAULT[m.fault] : "The order that starts first is served first, then the lower number."}
        >
          <Status tone={LINE[n.status].tone}>{REASON[n.reason] ?? LINE[n.status].label}</Status>
        </Explained>
      ),
      width: 190,
    },
  ];
  return (
    <Section title={`Orders that need it (${m.needs.length})`} level={3} note={m.laterNeeds > 0 ? `${m.laterNeeds} more start after these months` : undefined}>
      {m.needs.length > 0 && (
        <DataTable label={`Orders that need ${m.code}`} columns={columns} rows={m.needs} rowKey={(n) => String(n.n)} noun={ORDERS} pageSize={25} zoom={false} />
      )}
    </Section>
  );
}
