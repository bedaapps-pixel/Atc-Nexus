import { DataTable, Failed, Fold, Loading, Notice, Section, SidePanel, Status, useHadi, type Column } from "hadi-ui";
import { useState } from "react";
import { markCopied, supplier, type Call, type Delivery, type Waiting } from "../api/buying";
import { versionOf } from "../api/orders";
import { to } from "../addresses";
import { useAct, useAnswer } from "../hooks";
import { Code, CopyText, To, type PageProps } from "../parts";
import { quantity } from "../quantity";
import { DAYS, ORDERS } from "../words";
import { COME, COPY, COUNTS, DELIVERY, LATE_LINES, ORIGIN, SOON_AS_POSSIBLE, STILL, STILL_MEANS } from "../words/buying";

export interface PanelProps extends Pick<PageProps, "plan" | "onStop"> {
  months: number;
  onClose: () => void;
  /** To another panel of this page: Back returns to this one. */
  onFollow: (key: string) => void;
}

/** “Import, Sweden”. */
export const from = ({ origin, country }: Pick<Call, "origin" | "country">) => (origin === "unknown" && !country ? "Country not known" : [ORIGIN[origin].label, country].filter(Boolean).join(", "));

/** One supplier: the message, the deliveries it speaks of, and the orders that wait for the answer. */
export function SupplierPanel({ call, plan, months, mayPublish, onStop, onClose, onFollow, onCopied }: PanelProps & { call: Call; mayPublish: boolean; onCopied: () => void }) {
  const { format } = useHadi();
  const { data, error, busy, again } = useAnswer(`${plan.revision} ${months} ${call.key} ${plan.today}`, () => supplier(call.key, plan.revision, months), onStop);
  const { fault, act } = useAct(onStop);
  // The list is read again after a mark. Until it is there, the version of the mark just left is known here.
  const [left, setLeft] = useState(0);
  const mark = () => {
    if (!mayPublish) return;
    const version = Math.max(left, versionOf(call.copied));
    void act(() => markCopied(call.key, version), (notes) => setLeft(notes[0]!.version)).then(onCopied);
  };
  const of = (part: keyof typeof DELIVERY) => (data?.deliveries ?? []).filter((d) => partOf(d) === part);
  return (
    <SidePanel title={call.supplier} sub={from(call)} onClose={onClose} panelKey={call.key}>
      <p>
        {call.dates ? <><b>{format.count(call.dates, LATE_LINES)}</b>, the oldest {format.count(call.oldest!, DAYS)}. </> : "Nothing is late. "}
        {call.orders ? <span title={COUNTS.wait}>{format.count(call.orders, ORDERS)} {call.orders === 1 ? "waits" : "wait"} for this supplier{call.frees ? `; ${call.frees} of them for nothing else` : ""}.</span> : "No order waits for this supplier now."}
      </p>
      {error && !busy ? (
        <Failed title="The supplier could not be read" onRetry={again}>{error.message}</Failed>
      ) : !data ? (
        <Loading rows={8} />
      ) : (
        <>
          <Section title="Message to send" level={3} note={COPY.sends}>
            <CopyText text={data.message} label={COPY.message} done="The message is copied." onCopied={mark} />
            {call.copied && <p className="hd-note">{COPY.done(format.dateShort(call.copied.at))} by {call.copied.by}</p>}
            {fault && <Notice tone="warning">{fault}</Notice>}
          </Section>
          {(["late", "passed", "earlier"] as const).map((part) => {
            const some = of(part);
            return some.length > 0 && (
              <Section key={part} title={`${DELIVERY[part].title} (${some.length})`} note={DELIVERY[part].means} level={3}>
                <Deliveries of={some} months={months} onFollow={onFollow} />
              </Section>
            );
          })}
          {of("other").length > 0 && <Fold title={DELIVERY.other.title} count={of("other").length}><Deliveries of={of("other")} months={months} onFollow={onFollow} /></Fold>}
          <Section title={`Orders that wait (${data.orders.length})`} level={3} end={data.orders.length > 0 && <To href={to.orders({ months, held: call.key })}>Open them in MO Readiness</To>}>
            {data.orders.length > 0 && <OrdersThatWait label={`Orders that wait for ${call.supplier}`} rows={data.orders} months={months} />}
          </Section>
        </>
      )}
    </SidePanel>
  );
}

/** Late ones stand together: those of more than 60 days first, as in the message. */
const partOf = (d: Delivery): keyof typeof DELIVERY => (d.passed ? "passed" : d.kind === "still" || d.kind === "date" ? "late" : d.kind);

const Deliveries = ({ of, ...rest }: { of: Delivery[]; months: number; onFollow: (key: string) => void }) => (
  <ul className="hd-lines nx-lines nx-asked">{of.map((d) => <Line key={d.row} d={d} {...rest} />)}</ul>
);
function Line({ d, months, onFollow }: { d: Delivery; months: number; onFollow: (key: string) => void }) {
  const { format } = useHadi();
  const part = partOf(d);
  return (
    <li>
      <span className="hd-row">
        <b><Code>{d.po || d.transfer}</Code></b>
        <span className="hd-end"><b>{quantity(d.open)} {d.uom}</b> open</span>
      </span>
      <span><button type="button" className="hd-link" onClick={() => onFollow(`${d.material}|${d.uom}`)}>{d.material}</button> {d.name}</span>
      {d.days !== null ? (
        <Status tone="warning">Was due {format.date(d.due)}, {format.count(d.days, DAYS)} overdue</Status>
      ) : (
        <Status tone={part === "other" ? "success" : "info"}>Due {format.date(d.due)}{d.usable && `, usable from ${format.date(d.usable)}`}</Status>
      )}
      {d.kind === "still" && <span title={STILL_MEANS}><b data-tone="warning">{STILL}</b></span>}
      {part === "passed" && <span>{COME}</span>}
      {part === "earlier" && <span>Ask for it {d.target ? <>by <b>{format.date(d.target)}</b>, {format.count(d.daysEarlier!, DAYS)} earlier</> : <b>{SOON_AS_POSSIBLE}</b>}</span>}
      <span>{needs(d)}</span>
      {d.check && <span>The deliveries say {quantity(d.check.deliveries)} {d.uom} and the stock report {quantity(d.check.stockReport)}: no earlier day is asked for until they agree.</span>}
      <span className="hd-note">{source(d.transfer, d.row)}</span>
      {d.serves.length > 0 && <Serves d={d} months={months} />}
    </li>
  );
}
/** The orders it goes to, in their turn. Drawn when somebody asks: a supplier can have hundreds of deliveries. */
function Serves({ d, months }: { d: Delivery; months: number }) {
  const { format } = useHadi();
  const [seen, setSeen] = useState(false);
  return (
    <>
      <button type="button" className="hd-link nx-more-of" aria-expanded={seen} aria-label={`${d.po || d.transfer}, row ${d.row}, goes to ${format.count(d.serves.length, ORDERS)}`} onClick={() => setSeen(!seen)}>Goes to {format.count(d.serves.length, ORDERS)}</button>
      {seen && (
        <ul className="nx-serves">
          {d.serves.map((s) => (
            <li key={s.ref}><To href={to.order(s.ref, months)} or={s.ref}>{s.ref}</To><span className="hd-end">{quantity(s.qty)} {d.uom}</span><span className="hd-note">{s.waits ? (d.days !== null ? "waits for it" : "too late for it") : "in time"}</span></li>
          ))}
        </ul>
      )}
    </>
  );
}
const needs = (d: Delivery) => {
  if (d.needed === null) return "How much of it orders need is not known: the data of the material has a fault.";
  if (!d.needed) return partOf(d) === "other" ? "" : "No order needs it now.";
  return d.needed < d.open ? `Orders need ${quantity(d.needed)} ${d.uom} of it.` : "Orders need all of it.";
};
/** Where a delivery stands in the files (p18). */
export const source = (transfer: string, row: number) => `Transfer ${transfer}, row ${row} in the file of the transfers`;

/** The orders that wait, the earliest start first, and what else holds each. With `uom` also how much each needs. */
export function OrdersThatWait({ label, rows, months, uom }: { label: string; rows: (Waiting & { qty?: number })[]; months: number; uom?: string }) {
  const { format } = useHadi();
  const columns: Column<Waiting & { qty?: number }>[] = [
    {
      id: "order", header: "Order, start", value: (o) => o.ref, width: 142,
      cell: (o) => <span className="nx-two"><To href={to.order(o.ref, months)} or={o.ref}>{o.ref}</To><span className="hd-note">{o.start ? format.date(o.start) : "No start"}</span></span>,
    },
    ...(uom ? [{ id: "qty", header: `Needs, ${uom}`, kind: "number", value: (o) => o.qty, cell: (o) => quantity(o.qty), width: 92 } satisfies Column<Waiting & { qty?: number }>] : []),
    {
      id: "also", header: "Also waits for", value: (o) => o.also.map((a) => a.name).join(", "), width: uom ? 124 : 200,
      cell: (o) => <span className="nx-two"><span>{o.also.map((a) => a.name).join(", ") || "Nothing else"}</span>{o.through && <span className="hd-note">Waits through a part</span>}</span>,
    },
  ];
  return <DataTable label={label} columns={columns.map((c) => ({ ...c, filterable: false, sortable: false }))} rows={rows} rowKey={(o) => String(o.n)} noun={ORDERS} pageSize={25} zoom={false} />;
}
