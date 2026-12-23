import { ArrowLeftRight, ListPlus } from "lucide-react";
import { useState } from "react";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Loading } from "@/components/ui/states";
import { READINESS } from "@/features/datacenter/api";
import type { TaskDefaults } from "@/features/tasks/api";
import { NewTaskDialog } from "@/features/tasks/NewTaskDialog";
import { formatDate, formatQty } from "@/lib/format";
import { useViewedRevision } from "@/lib/revision";
import { type OrderDetail, type Qty, type Status, usePlan } from "./api";
import { LinkButton, MiniTable, PlanError, QtyText, SearchBox, Section, StatusBadge, Toggle } from "./parts";

interface Donor {
  line: string;
  ref: string;
  row: number;
  start: string;
  status: Status;
  product: string;
  stock: string;
  quantity: string;
  waits_for_other: boolean;
  other_blockers: number;
}

interface Need {
  line: string;
  order_ref: string;
  row: number;
  code: string;
  uom: string;
  name: string;
  status: Status;
  start: string;
  required: string;
  stock: string;
  need: string;
  donor_count: number;
  donors: Donor[];
}

interface Options {
  ref: string;
  status: Status;
  blocker_count: number;
  materials: Need[];
}

interface Reading {
  status: Status;
  ready_date: string | null;
  days_late: number | null;
}

interface LineReading {
  status: Status;
  stock: Qty;
  overdue: Qty;
  dated: Qty;
  uncovered: Qty;
  ready_date: string | null;
}

export interface Impact {
  ref: string;
  role: "recipient" | "donor" | "other";
  product: string;
  start: string | null;
  before: Reading;
  after: Reading;
  lines: { line: string; row: number; required: string; before: LineReading; after: LineReading }[];
}

export interface Comparison {
  code: string;
  uom: string;
  name: string;
  quantity: string;
  donor: string;
  recipient: string;
  impact_count: number;
  impacts: Impact[];
}

const ROLE = { recipient: "Receives", donor: "Gives", other: "Also affected" };

/** Asks what would happen if an earlier order gave stock to this one. Advice only: nothing is stored or moved. */
export function TransferCompare({ order, open }: { order: OrderDetail; open: (ref: string) => void }) {
  const [asked, setAsked] = useState(false);
  // Lines are named by their row, so a choice does not outlive the data it was made on.
  const revision = useViewedRevision((s) => s.viewing);
  const lacks = order.lines.some((l) => !l.excluded && l.status !== "ready_now" && l.stock !== null && Number(l.stock) < Number(l.required));
  if (!lacks) return null;
  return (
    <Section title="Stock from an earlier order" note="Compares what would change if an earlier order gave some of its stock to this one. It is advice only: nothing is moved here or in Odoo.">
      {asked ? <Donors key={`${revision} ${order.ref}`} orderRef={order.ref} open={open} /> : <Button variant="secondary" size="sm" onClick={() => setAsked(true)}><ArrowLeftRight /> Compare a transfer</Button>}
    </Section>
  );
}

function Donors({ orderRef, open }: { orderRef: string; open: (ref: string) => void }) {
  const [all, setAll] = useState(false);
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState("");
  const [donor, setDonor] = useState<Donor | null>(null);
  const options = usePlan<Options>("transfer/options", { ref: orderRef, all: all ? "1" : "", search });
  if (options.isPending) return <Loading />;
  if (options.isError) return <PlanError error={options.error} onRetry={() => options.refetch()} />;
  const { materials } = options.data;
  const need = materials.find((m) => m.line === picked) ?? materials.find((m) => m.donor_count > 0) ?? materials[0];
  if (!need) return <p className="text-sm text-muted">No material of this order can be compared: its missing stock has no known quantity.</p>;
  return (
    <div className="space-y-3">
      <Field label="Material" htmlFor="tr-material">
        <Select id="tr-material" value={need.line} onChange={(e) => { setPicked(e.target.value); setDonor(null); }}>
          {materials.map((m) => <option key={m.line} value={m.line}>{m.code}, needs {formatQty(m.need)} {m.uom} more{m.order_ref === orderRef ? "" : ` for ${m.order_ref}`} ({m.donor_count} order{m.donor_count === 1 ? "" : "s"})</option>)}
        </Select>
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={search} onChange={(v) => { setSearch(v); setPicked(need.line); setDonor(null); }} label="Find an earlier order" placeholder="Order number" />
        <Toggle label="Also orders that wait for nothing else" on={all} onChange={(v) => { setAll(v); setDonor(null); }} />
      </div>
      <MiniTable<Donor>
        caption={`Earlier orders with stock of ${need.code}`}
        rows={need.donors}
        rowKey={(d) => d.line}
        empty={all ? "No earlier order holds stock of this material." : "No earlier order that waits for something else holds stock of this material."}
        columns={[
          { header: "Order", cell: (d) => <><LinkButton onClick={() => open(d.ref)}>{d.ref}</LinkButton><p className="text-xs text-muted">{d.waits_for_other ? waits(d) : "Waits for nothing else"}</p></> },
          { header: "Start", cell: (d) => <span className="whitespace-nowrap">{formatDate(d.start)}</span> },
          { header: "Status", cell: (d) => <StatusBadge status={d.status} /> },
          { header: `Holds (${need.uom})`, right: true, cell: (d) => <QtyText value={d.stock} /> },
          { header: "Compare", cell: (d) => <Button size="sm" variant={donor?.line === d.line ? "primary" : "secondary"} aria-pressed={donor?.line === d.line} onClick={() => setDonor(d)} aria-label={`Compare with ${d.ref}`}>Compare</Button> },
        ]}
      />
      {need.donor_count > need.donors.length && <p className="text-xs text-muted">{need.donors.length} of {need.donor_count} orders shown. Search for the others.</p>}
      {donor && <Result key={donor.line + need.line} need={need} donor={donor} open={open} />}
    </div>
  );
}

const waits = (d: Donor) => (d.other_blockers > 0 ? `Waits for ${d.other_blockers} other material${d.other_blockers === 1 ? "" : "s"}` : "Has lines that could not be planned");

function Result({ need, donor, open }: { need: Need; donor: Donor; open: (ref: string) => void }) {
  const { data: me } = useMe();
  const [text, setText] = useState(donor.quantity);
  const [quantity, setQuantity] = useState(donor.quantity);
  const [task, setTask] = useState<TaskDefaults | null>(null);
  const valid = Number(text) > 0 && Number(text) <= Number(donor.quantity);
  const result = usePlan<Comparison>("transfer/compare", { donor: donor.line, recipient: need.line, quantity });
  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) setQuantity(text.trim());
        }}
      >
        <Field label={`Quantity from ${donor.ref} (${need.uom})`} htmlFor="tr-qty" hint={`At most ${donor.quantity}.`}>
          <Input id="tr-qty" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!valid} />
        </Field>
        <Button type="submit" variant="secondary" className="mb-[1.375rem]" disabled={!valid || text.trim() === quantity}>Update</Button>
      </form>
      {result.isPending ? <Loading /> : result.isError ? <PlanError error={result.error} onRetry={() => result.refetch()} /> : (
        <>
          <MiniTable<Impact>
            caption="Effect of the transfer"
            rows={result.data.impacts}
            rowKey={(x) => x.ref}
            columns={[
              { header: "Order", cell: (x) => <><LinkButton onClick={() => open(x.ref)}>{x.ref}</LinkButton><p className="text-xs text-muted">{ROLE[x.role]}, start {formatDate(x.start)}</p></> },
              { header: "Now", cell: (x) => <State value={x.before} /> },
              { header: "After the transfer", cell: (x) => <State value={x.after} /> },
              { header: `${need.code} (${need.uom})`, cell: (x) => <ul className="min-w-44 text-xs">{x.lines.flatMap((l) => changes(l).map((c) => <li key={l.line + c}>{c}</li>))}</ul> },
            ]}
          />
          {result.data.impact_count > result.data.impacts.length && <p className="text-xs text-muted">{result.data.impacts.length} of {result.data.impact_count} affected orders shown.</p>}
          {me?.capabilities.includes("participate_tasks") && (
            <Button size="sm" variant="secondary" onClick={() => setTask(taskFor(need, donor, result.data))}><ListPlus /> Create task</Button>
          )}
        </>
      )}
      {task && <NewTaskDialog defaults={task} onClose={() => setTask(null)} />}
    </div>
  );
}

function State({ value }: { value: Reading }) {
  return (
    <div className="whitespace-nowrap">
      <StatusBadge status={value.status} />
      <p className="text-xs text-muted">{value.ready_date ? `Ready ${formatDate(value.ready_date)}` : "No ready date"}{value.days_late ? `, ${value.days_late} days late` : ""}</p>
    </div>
  );
}

function changes({ before, after }: Impact["lines"][number]): string[] {
  const parts = [`stock ${formatQty(before.stock)} → ${formatQty(after.stock)}`];
  if (before.uncovered !== after.uncovered) parts.push(`missing ${formatQty(before.uncovered)} → ${formatQty(after.uncovered)}`);
  if (before.ready_date !== after.ready_date) parts.push(`usable ${formatDate(before.ready_date)} → ${formatDate(after.ready_date)}`);
  return parts;
}

const label = (status: Status) => READINESS.find((r) => r.key === status)?.label.toLowerCase() ?? status;

export function taskFor(need: Need, donor: Donor, c: Comparison): TaskDefaults {
  return {
    title: `Decide on moving ${formatQty(c.quantity)} ${need.uom} of ${need.code} to ${need.order_ref}`,
    description: [
      `Comparison only, nothing was moved. ${donor.ref} would give ${c.quantity} ${need.uom} of ${need.code} to ${need.order_ref}.`,
      ...c.impacts.map((x) => `${x.ref} (${ROLE[x.role].toLowerCase()}): ${label(x.before.status)} now, ${label(x.after.status)} after the transfer.`),
    ].join("\n").slice(0, 4000),
    material_code: need.code, material_uom: need.uom, order_ref: need.order_ref,
    source_key: `transfer|${donor.ref}|${need.order_ref}|${need.code}|${need.uom}`,
  };
}
