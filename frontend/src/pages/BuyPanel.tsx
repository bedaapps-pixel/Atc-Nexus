import { Badge, Facts, Failed, Loading, Notice, Section, Status, useHadi, type Format } from "hadi-ui";
import { useEffect, useRef, type ReactNode } from "react";
import { AskedAbout } from "../AskedAbout";
import { toBuy, type ActionRow, type Affecting, type HoldReview, type Totals } from "../api/buying";
import { keyOf } from "../api/materials";
import { to } from "../addresses";
import { useAnswer } from "../hooks";
import { Changed, Follow, Remarks, useMarks } from "../Marks";
import { SidePanel } from "../Panel";
import { Code, CopyText, To, ToOrder } from "../parts";
import { quantity } from "../quantity";
import { DAYS, MATERIALS, ORDERS } from "../words";
import { ofAction } from "../tells/buying";
import { telling } from "../tells/told";
import { ACTIONS } from "../words/actions";
import { TAKEN } from "../words/data";
import { COLUMNS, COME, COPY, SOON_AS_POSSIBLE, STILL, UNASSIGNED, source, whence } from "../words/buying";
import { OrdersThatWait, type PanelProps } from "./SupplierPanel";
import { TasksAbout, TasksOfDelivery } from "./TasksAbout";

/** What a hold would cover (p14). It is supply nowhere. */
export function holdSays(format: Format, h: HoldReview): string {
  const held = `On hold ${quantity(h.held)}${h.adds < h.held ? `, ${quantity(h.adds)} of it in stock` : ""}`;
  if (!h.month) return `${held}. No month ends short`;
  return `${held}, short ${quantity(h.short)} at the end of ${format.monthShort(h.month)}: covers ${quantity(h.relief)}, still short ${quantity(h.rest)}`;
}
export const verifySays = (c: Totals) => `Deliveries ${quantity(c.deliveries)}, stock report ${quantity(c.stockReport)}, difference ${quantity(c.difference)}`;
/** What is handed over for several materials, in the words of the server for each. */
export const requestOf = (rows: ActionRow[]) => rows.map((r) => r.request).join("\n\n");

/** All that is to be bought and stands in the list, as one text. */
export function RequestPanel({ rows, onClose }: { rows: ActionRow[]; onClose: () => void }) {
  const { format } = useHadi();
  return (
    <SidePanel title={UNASSIGNED.label} sub={UNASSIGNED.means} onClose={onClose} panelKey="unassigned">
      {rows.length ? (
        <Section title={`Request for ${format.count(rows.length, MATERIALS)}`} level={3} note={COPY.sends}>
          <CopyText text={requestOf(rows)} label={COPY.request} done="The request is copied." />
        </Section>
      ) : (
        <p>None of the rows that are shown is to be bought.</p>
      )}
    </SidePanel>
  );
}

interface Props extends PanelProps {
  material: Affecting;
  /** Its rows, whatever the filters of the page hide. */
  rows: ActionRow[];
  /** The action to begin at. */
  part: string;
}
/** One material with everything that has to be done about it. */
export function BuyPanel({ material: m, rows, part, plan, months, onStop, onClose, onFollow }: Props) {
  const { format } = useHadi();
  const purchase = rows.find((r) => r.action === "purchase");
  const deliveries = rows.filter((r) => r.action === "expedite" || r.action === "late");
  const hold = rows.find((r) => r.hold)?.hold;
  const check = rows.find((r) => r.check)?.check;
  const { data, error, busy, again } = useAnswer(purchase ? `${plan.revision} ${months} ${m.n} ${plan.today}` : null, () => toBuy(m.n!, plan.revision, months), onStop);
  const marks = useMarks("material", months);
  const about = { kind: "material", key: keyOf(m), label: m.code } as const;
  const parts = useRef<HTMLDivElement>(null);
  // The purchase stands first; what stands below it was asked for by its name.
  useEffect(() => {
    if (part && part !== "purchase") parts.current?.querySelector(`[data-part~="${CSS.escape(part)}"]`)?.scrollIntoView({ block: "start" });
  }, [part, data]);
  return (
    <SidePanel title={<Code>{m.code}</Code>} sub={<>{m.name}, {m.uom}<Follow marks={marks} about={about} /></>} onClose={onClose} panelKey={keyOf(m)}>
      <p>
        {m.orders === null ? "None of the order lines that ask for it can be read, so whom it affects is not known." : m.orders ? <>{format.count(m.orders, ORDERS)} affected, the first starts {format.date(m.first)}.</> : "No order needs it now."}
      </p>
      <Changed marks={marks} of={about.key} />
      {m.n !== null && (
        <p className="hd-row">
          <To href={to.material(m, months)}>Material Explorer</To>
          <To href={to.plan(m, months)}>Material Plan</To>
        </p>
      )}
      <div ref={parts} className="nx-gap">
        {check && (
          <Part of="verify" title={ACTIONS.verify.label} note={`${ACTIONS.verify.means}.`}>
            <Facts items={[{ label: "Deliveries", value: `${quantity(check.deliveries)} ${m.uom}` }, { label: "Stock report", value: `${quantity(check.stockReport)} ${m.uom}` }, { label: "Difference", value: `${quantity(check.difference)} ${m.uom}` }]} />
            {check.receipts.length ? (
              <ul className="hd-lines nx-lines">
                {check.receipts.map((r) => (
                  <li key={r.row}>
                    <span className="hd-row"><b><Code>{r.po || r.transfer}</Code></b><span className="hd-end">{quantity(r.open)} {m.uom}, due {format.date(r.due)}</span></span>
                    <span className="hd-note">{source(r.row, r.transfer)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No delivery of it is open.</p>
            )}
            <p>It touches {format.count(check.orders.length, ORDERS)}:</p>
            <ul className="nx-serves">{check.orders.map((o) => <li key={o.n}><ToOrder of={o} months={months} /><span className="hd-end">{format.date(o.start)}</span></li>)}</ul>
          </Part>
        )}
        {purchase && (
          <Part of="purchase" title={ACTIONS.purchase.label} note={`${ACTIONS.purchase.means}.`}>
            <p><b>{quantity(purchase.qty)} {m.uom}</b>, to deliver {purchase.target ? `by ${format.date(purchase.target)}` : SOON_AS_POSSIBLE}. {UNASSIGNED.means}.</p>
            {!!purchase.off && <p>{TAKEN.off(purchase.off, m.uom)}: it counts once, and is not to be bought twice. <To href={to.twice()}>{TAKEN.open}</To></p>}
            {error && !busy ? (
              <Failed title="The material could not be read" onRetry={again}>{error.message}</Failed>
            ) : !data ? (
              <Loading rows={6} />
            ) : (
              <>
                {data.held > 0 && <Notice>{quantity(data.held)} {m.uom} is on quality hold. Ask quality before it is bought.</Notice>}
                <CopyText text={data.request} label={COPY.request} done="The request is copied." />
                <OrdersThatWait label={`Orders that need ${m.code} to be bought`} rows={data.orders} months={months} uom={m.uom} />
              </>
            )}
          </Part>
        )}
        <Remarks about={about} />
        <AskedAbout kind="material" id={keyOf(m)} />
        <TasksAbout about={about} />
        {deliveries.length > 0 && (
          <Part of="expedite late" title={`Deliveries to ask about (${deliveries.length})`}>
            <ul className="hd-lines nx-lines nx-asked">{deliveries.map((r) => <Line key={r.key} r={r} onFollow={onFollow} />)}</ul>
          </Part>
        )}
        {hold && (
          <Part of="hold" title={ACTIONS.hold.label} note={`${ACTIONS.hold.means}.`}>
            <Facts
              items={[
                { label: "QC Hold", value: `${quantity(hold.held)} ${m.uom}` },
                ...(hold.adds < hold.held ? [{ label: "Of it in stock", value: `${quantity(hold.adds)} ${m.uom}` }] : []),
                ...(hold.month
                  ? [{ label: `Short at the end of ${format.monthShort(hold.month)}`, value: `${quantity(hold.short)} ${m.uom}` }, { label: "The hold would cover", value: `${quantity(hold.relief)} ${m.uom}` }, { label: "Still short", value: `${quantity(hold.rest)} ${m.uom}` }]
                  : []),
              ]}
            />
            {!hold.month && <p>No month ends short. An order gets it too late, or counts on a late delivery, all the same.</p>}
          </Part>
        )}
      </div>
    </SidePanel>
  );
}

const Part = ({ of, title, note, children }: { of: string; title: string; note?: string; children: ReactNode }) => (
  <div data-part={of}><Section title={title} note={note} level={3}><div className="nx-gap nx-near">{children}</div></Section></div>
);

function Line({ r, onFollow }: { r: ActionRow; onFollow: (key: string) => void }) {
  const { format } = useHadi();
  const late = r.days !== null;
  return (
    <li ref={telling(() => ofAction(r, COLUMNS.open.label, format))}>
      <span className="hd-row">
        <Badge tone={ACTIONS[r.action].tone}>{ACTIONS[r.action].label}</Badge>
        <span className="hd-end">{r.qty === null ? "" : <><b>{quantity(r.qty)}</b> of </>}{quantity(r.open)} {r.uom}</span>
      </span>
      <span><button type="button" className="hd-link" onClick={() => onFollow(r.supplierKey!)}>{r.supplier}</button>, {whence(r.origin!, r.country!)}</span>
      <Code>{r.po || r.transfer!}</Code>
      {late ? (
        <Status tone="warning">Was due {format.date(r.due)}, {format.count(r.days!, DAYS)} overdue{r.still && `. ${STILL}`}</Status>
      ) : (
        <Status tone="info">Due {format.date(r.due)}, usable from {format.date(r.usable)}</Status>
      )}
      {!late && <span>{r.passed ? COME : r.target ? <>Ask for it by <b>{format.date(r.target)}</b>, {format.count(r.daysEarlier!, DAYS)} earlier</> : <>Ask for it <b>{SOON_AS_POSSIBLE}</b></>}</span>}
      <span>{r.first ? <>Needed by {format.date(r.first)}, {format.count(r.orders!, ORDERS)}</> : r.orders === null ? "How much of it orders need is not known." : "No order of these months needs it."}</span>
      <span className="hd-note">{source(r.row!, r.transfer!)}</span>
      <TasksOfDelivery transfer={r.transfer!} code={r.code} uom={r.uom} />
    </li>
  );
}
