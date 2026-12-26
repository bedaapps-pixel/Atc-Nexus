import { Failed, Fold, Loading, Notice, Section, Status, useHadi, type Column } from "hadi-ui";
import { useState } from "react";
import { AskedAbout } from "../AskedAbout";
import { markCopied, supplier, type Call, type Delivery, type Waiting } from "../api/buying";
import { versionOf } from "../api/orders";
import { to } from "../addresses";
import { promises, type PromisedDay } from "../api/reply";
import { useAct, useAnswer, useLoad, useOpened } from "../hooks";
import { SidePanel } from "../Panel";
import { Beside, Code, CopyText, SmallTable, To, ToOrder, type PageProps } from "../parts";
import { quantity } from "../quantity";
import type { Months } from "../range";
import { ofSupplier } from "../tells/buying";
import { ofDelivery } from "../tells/deliveries";
import { telling } from "../tells/told";
import { DAYS, ORDERS } from "../words";
import { isOn } from "../switches";
import { Promised, TheirReplies, type PromisedProps } from "./Promised";
import { TasksAbout, TasksOfDelivery } from "./TasksAbout";
import { COME, COPY, COUNTS, DELIVERY, LATE_LINES, SOON_AS_POSSIBLE, STILL, STILL_MEANS, WAITS, source, whence } from "../words/buying";

export interface PanelProps extends Pick<PageProps, "plan" | "onStop"> {
  months: Months;
  onClose: () => void;
  /** To another panel of this page: Back returns to this one. */
  onFollow: (key: string) => void;
}

/** One supplier: the message, the deliveries it speaks of, and the orders that wait for the answer. */
export function SupplierPanel({ call, plan, months, mayMark, mayRead, onStop, onClose, onFollow, onCopied }: PanelProps & { call: Call; /** That it was copied, and what they promised, is written down for everyone. */ mayMark: boolean; /** Their reply can be read by the AI. */ mayRead: boolean; onCopied: () => void }) {
  const { format } = useHadi();
  const { data, error, busy, again } = useAnswer(`${plan.revision} ${months} ${call.key} ${plan.today}`, () => supplier(call.key, plan.revision, months), onStop);
  const { fault, act } = useAct(onStop);
  // The list is read again after a mark. Until it is there, the version of the mark just left is known here.
  const [left, setLeft] = useState(0);
  const mark = () => {
    if (!mayMark) return;
    const version = Math.max(left, versionOf(call.copied));
    void act(() => markCopied(call.key, version), (notes) => setLeft(notes[0]!.version)).then(onCopied);
  };
  const told = useLoad(isOn("reply") ? `${plan.revision} ${call.key} promises` : null, () => promises(call.key), onStop);
  const more = { months, onFollow, promises: told.data?.promises ?? [], mayMark, onBack: told.again, onStop };
  const of = (part: keyof typeof DELIVERY) => (data?.deliveries ?? []).filter((d) => partOf(d) === part);
  return (
    <SidePanel title={call.supplier} sub={whence(call.origin, call.country)} onClose={onClose} panelKey={call.key}>
      <p ref={telling(() => ofSupplier(call, format))}>
        {call.dates ? <><b>{format.count(call.dates, LATE_LINES)}</b>, the oldest {format.count(call.oldest!, DAYS)}. </> : "Nothing is late. "}
        <span title={COUNTS.wait}>{WAITS(call.orders, call.ordersForLate, format.count(call.orders, ORDERS))}{call.frees > 0 && `; ${call.frees} can start after its answer`}.</span>
      </p>
      <Beside kind="supplier" of={call.key} months={months} />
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
          {mayRead && isOn("reply") && <TheirReplies supplier={call.key} replies={told.data?.replies ?? []} />}
          <AskedAbout kind="supplier" id={call.key} />
          <TasksAbout about={{ kind: "supplier", key: call.key, label: call.key.slice(call.key.indexOf(":") + 1) }} />
          {(["late", "passed", "earlier"] as const).map((part) => {
            const some = of(part);
            return some.length > 0 && (
              <Section key={part} title={`${DELIVERY[part].title} (${some.length})`} note={DELIVERY[part].means} level={3}>
                <Deliveries of={some} {...more} />
              </Section>
            );
          })}
          {of("other").length > 0 && <Fold title={DELIVERY.other.title} count={of("other").length}><Deliveries of={of("other")} {...more} /></Fold>}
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

interface More extends Pick<PromisedProps, "mayMark" | "onBack" | "onStop"> {
  months: Months;
  onFollow: (key: string) => void;
  /** Of all deliveries of this supplier. */
  promises: PromisedDay[];
}
const Deliveries = ({ of, ...rest }: More & { of: Delivery[] }) => (
  <ul className="hd-lines nx-lines nx-asked">{of.map((d, i) => <Line key={d.row} d={d} {...rest} promises={of.findIndex((x) => keyOf(x) === keyOf(d)) === i ? rest.promises : []} />)}</ul>
);
/** A purchase order can have a material in several rows. What was promised is about all of them, so the first one says it. */
const keyOf = (d: Delivery) => `${d.po || d.transfer}|${d.material}|${d.uom}`;
function Line({ d, months, onFollow, promises, ...about }: More & { d: Delivery }) {
  const { format } = useHadi();
  const part = partOf(d);
  return (
    <li ref={telling(() => ofDelivery(d, format))}>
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
      <Promised of={promises.filter((p) => p.delivery === keyOf(d))} {...about} />
      {d.kind === "still" && <span title={STILL_MEANS}><b data-tone="warning">{STILL}</b></span>}
      {part === "passed" && <span>{COME}</span>}
      {part === "earlier" && <span>Ask for it {d.target ? <>by <b>{format.date(d.target)}</b>, {format.count(d.daysEarlier!, DAYS)} earlier</> : <b>{SOON_AS_POSSIBLE}</b>}</span>}
      <span>{needs(d)}</span>
      {d.check && <span>The deliveries say {quantity(d.check.deliveries)} {d.uom} and the stock report {quantity(d.check.stockReport)}: no earlier day is asked for until they agree.</span>}
      <span className="hd-note">{source(d.row, d.transfer)}</span>
      {d.serves.length > 0 && <Serves d={d} months={months} />}
      <TasksOfDelivery transfer={d.transfer} code={d.material} uom={d.uom} />
    </li>
  );
}
/** The orders it goes to, in their turn. Drawn when somebody asks: a supplier can have hundreds of deliveries. */
function Serves({ d, months }: { d: Delivery; months: Months }) {
  const { format } = useHadi();
  const [seen, setSeen] = useOpened(`orders of ${d.row}`);
  return (
    <>
      <button type="button" className="hd-link nx-more-of" aria-expanded={seen} aria-label={`${d.po || d.transfer}, row ${d.row}, goes to ${format.count(d.serves.length, ORDERS)}`} onClick={() => setSeen(!seen)}>Goes to {format.count(d.serves.length, ORDERS)}</button>
      {seen && (
        <ul className="nx-serves">
          {d.serves.map((s) => (
            <li key={s.ref}><ToOrder of={s} months={months} /><span className="hd-end">{quantity(s.qty)} {d.uom}</span><span className="hd-note">{s.waits ? (d.days !== null ? "waits for it" : "too late for it") : "in time"}</span></li>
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
/** The orders that wait, the earliest start first, and what else holds each. With `uom` also how much each needs. */
export function OrdersThatWait({ label, rows, months, uom }: { label: string; rows: (Waiting & { qty?: number })[]; months: Months; uom?: string }) {
  const { format } = useHadi();
  const columns: Column<Waiting & { qty?: number }>[] = [
    {
      id: "order", header: "Order, start", value: (o) => o.sec || o.ref, width: 139,
      cell: (o) => <span className="nx-two"><ToOrder of={o} months={months} /><span className="hd-note">{o.start ? format.date(o.start) : "No start"}</span></span>,
    },
    ...(uom ? [{ id: "qty", header: `Needs, ${uom}`, kind: "number", value: (o) => o.qty, cell: (o) => quantity(o.qty), width: 95 } satisfies Column<Waiting & { qty?: number }>] : []),
    {
      id: "also", header: "Also waits for", value: (o) => o.also.map((a) => a.name).join(", "), width: uom ? 124 : 200,
      cell: (o) => <span className="nx-two"><span>{o.also.map((a) => a.name).join(", ") || "Nothing else"}</span>{o.through && <span className="hd-note">Waits through a part</span>}</span>,
    },
  ];
  return <SmallTable label={label} columns={columns.map((c) => ({ ...c, filterable: false, sortable: false }))} rows={rows} rowKey={(o) => String(o.n)} noun={ORDERS} pageSize={25} />;
}
