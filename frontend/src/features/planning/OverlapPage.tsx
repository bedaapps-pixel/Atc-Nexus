import { Check, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/auth/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Card, EmptyState, Spinner } from "@/components/ui/states";
import { PageBody, PageHeader } from "@/layout/Page";
import { formatDate, formatDateTime, formatQty } from "@/lib/format";
import { usePlan } from "./api";
import { type Approval, type OverlapChanges, type OverlapLine, type OverlapMaterial, type OverlapReview, type Suggestion, useOverlapChanges } from "./overlaps";
import { usePanel } from "./panel";
import { LinkButton, MiniTable, PlanError, QtyText, Segments, StatusBadge } from "./parts";

interface Start {
  material: OverlapMaterial;
  suggestion?: Suggestion;
}

const lineCount = (n: number) => `${n} line${n === 1 ? "" : "s"}`;

/** MO and PCON orders for the same sale line and product may repeat one demand. Someone decides; nothing is removed by itself. */
export function OverlapPage() {
  const { data: me } = useMe();
  const canApprove = !!me?.capabilities.includes("approve_overlap");
  const review = usePlan<OverlapReview>("overlaps", {});
  const changes = useOverlapChanges();
  const open = usePanel((s) => s.open);
  const [approving, setApproving] = useState<Start | null>(null);
  const [removing, setRemoving] = useState<Approval | null>(null);
  if (review.isPending) return <Spinner />;
  if (review.isError) return <PlanError error={review.error} onRetry={() => review.refetch()} />;
  const { groups, approvals } = review.data;
  const current = approvals.filter((a) => !a.removed_at);
  const removed = approvals.filter((a) => a.removed_at);
  const order = (ref: string) => <LinkButton onClick={() => open({ kind: "order", ref, range: { first: 0, last: 5, granularity: "month" } })}>{ref}</LinkButton>;
  const material = (a: Approval) => <>{a.code}<p className="text-xs text-muted">{formatQty(a.quantity)} {a.uom}</p></>;
  const orders = (a: Approval) => <div className="whitespace-nowrap"><p>Keeps the need: {order(a.keep_ref)} <span className="text-xs text-muted">row {a.keep_row}</span></p><p>Reduced: {order(a.reduce_ref)} <span className="text-xs text-muted">row {a.reduce_row}</span></p></div>;
  const who = (name: string | null, at: string | null) => <>{name}<p className="whitespace-nowrap text-xs text-muted">{formatDateTime(at)}</p></>;

  return (
    <>
      <PageHeader title="Overlap Review" description="MO and PCON orders for the same sale line and product can repeat one demand. Nothing is removed until someone approves the shared quantity." />
      <PageBody className="space-y-4">
        {approvals.length > 0 && (
          <Card>
            <h2 className="px-4 pb-2 pt-3 text-sm font-semibold">Approved overlap ({current.length})</h2>
            <MiniTable<Approval> bare caption="Approved overlap" rows={current} empty="No overlap is approved now." rowKey={(a) => String(a.id)} columns={[
              { header: "Material", cell: material },
              { header: "Orders", cell: orders },
              { header: "Proof", cell: (a) => <p className="min-w-40 whitespace-pre-line break-words">{a.evidence}</p> },
              { header: "Approved by", cell: (a) => who(a.approved_by, a.approved_at) },
              { header: "State", cell: (a) => (a.applied ? <Badge tone="success">In the numbers</Badge> : <Badge tone="warning">Being applied</Badge>) },
              ...(canApprove ? [{ header: "Change", cell: (a: Approval) => <Button variant="ghost" size="sm" onClick={() => setRemoving(a)} aria-label={`Remove approval for ${a.code}, ${a.reduce_ref}`}><Undo2 /> Remove</Button> }] : []),
            ]} />
          </Card>
        )}
        {groups.length === 0 && (
          <Card><EmptyState title="No MO and PCON overlap">No sale line has both an MO and a PCON for the same product in this data.</EmptyState></Card>
        )}
        {groups.map((g) => (
          <Card key={`${g.so_line} ${g.product_code}`} className="p-4">
            <h2 className="text-sm font-semibold">{g.product}</h2>
            <p className="mb-3 mt-0.5 text-xs text-muted">Sale line {g.so_line}: {g.orders.filter((o) => !o.pcon).length} MO, {g.orders.filter((o) => o.pcon).length} PCON</p>
            <MiniTable caption={`Orders of sale line ${g.so_line}`} rows={g.orders} rowKey={(o) => o.ref} columns={[
              { header: "Order", cell: (o) => order(o.ref) },
              { header: "Start", cell: (o) => <span className="whitespace-nowrap">{formatDate(o.start)}</span> },
              { header: "Quantity", right: true, cell: (o) => `${formatQty(o.order_qty)} ${o.product_uom ?? ""}` },
              { header: "State", cell: (o) => o.state },
              { header: "Readiness", cell: (o) => <StatusBadge status={o.status} /> },
            ]} />
            {g.materials.length === 0 && <p className="mt-4 text-sm text-muted">These orders share no material, so nothing is counted twice.</p>}
            {g.materials.map((m) => (
              <section key={`${m.code} ${m.uom}`} className="mt-5" aria-label={`Shared material ${m.code}`}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{m.code} <span className="font-normal text-muted">{m.name}, {lineCount(m.lines.length)}</span></h3>
                  {canApprove && possible(m) && <Button size="sm" variant="secondary" onClick={() => setApproving({ material: m })} aria-label={`Approve overlap of ${m.code}`}><Check /> Approve overlap</Button>}
                </div>
                {canApprove && m.suggestions.map((s) => (
                  <p key={`${s.keep}${s.reduce}`} className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
                    <span>Approved on earlier data by {s.approved_by}: {formatQty(s.quantity)} {m.uom} of {refOf(m, s.reduce)} repeats {refOf(m, s.keep)}.</span>
                    <Button size="sm" variant="secondary" onClick={() => setApproving({ material: m, suggestion: s })}>Confirm for this data</Button>
                  </p>
                ))}
                <MiniTable caption={`Lines of ${m.code}`} rows={m.lines} rowKey={(l) => l.line} columns={[
                  { header: "Order", cell: (l) => order(l.ref) },
                  { header: "Row", right: true, cell: (l) => l.row },
                  { header: "Start", cell: (l) => <span className="whitespace-nowrap">{formatDate(l.start)}</span> },
                  { header: `Need (${m.uom})`, right: true, cell: (l) => <QtyText value={l.quantity} /> },
                  { header: "Not in an approval", right: true, cell: (l) => <QtyText value={l.available} /> },
                ]} />
              </section>
            ))}
          </Card>
        ))}
        {removed.length > 0 && (
          <Card>
            <h2 className="px-4 pb-2 pt-3 text-sm font-semibold">Removed approvals</h2>
            <MiniTable<Approval> bare caption="Removed approvals" rows={removed} rowKey={(a) => String(a.id)} columns={[
              { header: "Material", cell: material },
              { header: "Orders", cell: orders },
              { header: "Approved by", cell: (a) => who(a.approved_by, a.approved_at) },
              { header: "Removed by", cell: (a) => who(a.removed_by, a.removed_at) },
              { header: "Reason", cell: (a) => a.removed_reason },
            ]} />
          </Card>
        )}
      </PageBody>
      {approving && <ApproveDialog {...approving} approve={changes.approve} onClose={() => { changes.approve.reset(); setApproving(null); }} />}
      {removing && <RemoveDialog item={removing} remove={changes.remove} onClose={() => { changes.remove.reset(); setRemoving(null); }} />}
    </>
  );
}

const refOf = (m: OverlapMaterial, line: string) => m.lines.find((l) => l.line === line)?.ref ?? line;
const free = (m: OverlapMaterial, pcon: boolean) => m.lines.filter((l) => l.pcon === pcon && Number(l.available) > 0);
const possible = (m: OverlapMaterial) => free(m, true).length > 0 && free(m, false).length > 0;
const smaller = (a?: OverlapLine, b?: OverlapLine) => (!a || !b ? "" : Number(a.available) <= Number(b.available) ? a.available : b.available);

function ApproveDialog({ material: m, suggestion: s, approve, onClose }: Start & { approve: OverlapChanges["approve"]; onClose: () => void }) {
  const lines = { mo: free(m, false), pcon: free(m, true) };
  const first = (options: OverlapLine[]) => (options.find((l) => l.line === s?.keep || l.line === s?.reduce) ?? options[0])?.line ?? "";
  const [mo, setMo] = useState(first(lines.mo));
  const [pcon, setPcon] = useState(first(lines.pcon));
  const [keepMo, setKeepMo] = useState(s ? s.keep === mo : true);
  const [quantity, setQuantity] = useState<string | null>(s?.quantity ?? null);
  const [evidence, setEvidence] = useState(s?.evidence ?? "");
  const a = lines.mo.find((l) => l.line === mo);
  const b = lines.pcon.find((l) => l.line === pcon);
  const most = smaller(a, b);
  const text = quantity ?? most;
  const n = Number(text);
  const valid = text.trim() !== "" && n > 0 && n <= Number(most);
  const [keep, reduce] = keepMo ? [a, b] : [b, a];
  const choice = (l: OverlapLine) => <option key={l.line} value={l.line}>{l.ref}, row {l.row}, start {formatDate(l.start)}, {formatQty(l.available)} {m.uom}</option>;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={`Approve overlap of ${m.code}`} description="The shared quantity stays on one order and is taken off the other. Everyone's numbers are recalculated.">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!keep || !reduce) return;
            approve.mutate({ keep: keep.line, reduce: reduce.line, quantity: text.trim(), evidence: evidence.trim() }, {
              onSuccess: () => {
                toast.success("Overlap approved. The planning numbers are being updated.");
                onClose();
              },
            });
          }}
        >
          <Field label="MO line" htmlFor="ov-mo"><Select id="ov-mo" value={mo} onChange={(e) => { setMo(e.target.value); setQuantity(null); }}>{lines.mo.map(choice)}</Select></Field>
          <Field label="PCON line" htmlFor="ov-pcon"><Select id="ov-pcon" value={pcon} onChange={(e) => { setPcon(e.target.value); setQuantity(null); }}>{lines.pcon.map(choice)}</Select></Field>
          <div className="space-y-1.5">
            <p className="text-[13px] font-medium">Keep the need on</p>
            <Segments label="Keep the need on" value={keepMo ? "mo" : "pcon"} options={[{ value: "mo", label: "The MO" }, { value: "pcon", label: "The PCON" }]} onChange={(v) => setKeepMo(v === "mo")} />
          </div>
          <Field label={`Shared quantity (${m.uom})`} htmlFor="ov-qty" error={text.trim() !== "" && !valid ? `Enter more than 0 and at most ${most}.` : undefined} hint={`At most ${most}.`}>
            <Input id="ov-qty" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setQuantity(e.target.value)} aria-invalid={text.trim() !== "" && !valid} />
          </Field>
          <Field label="Proof" htmlFor="ov-evidence" hint="Why both orders ask for the same material: a document, a message, who confirmed it.">
            <Textarea id="ov-evidence" rows={3} maxLength={1000} value={evidence} onChange={(e) => setEvidence(e.target.value)} />
          </Field>
          {valid && reduce && keep && (
            <p className="rounded-md bg-surface-2 px-3 py-2 text-[13px]" aria-live="polite">
              {reduce.ref} will need {formatQty(Number(reduce.available) - n)} instead of {formatQty(reduce.available)} {m.uom}. {keep.ref} keeps its need.
            </p>
          )}
          {approve.isError && <p role="alert" className="text-sm text-danger">{approve.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={approve.isPending} disabled={!valid || !evidence.trim()}>Approve overlap</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveDialog({ item, remove, onClose }: { item: Approval; remove: OverlapChanges["remove"]; onClose: () => void }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title="Remove this approval" description={`${item.reduce_ref} will need its full quantity of ${item.code} again. Everyone's numbers are recalculated.`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            remove.mutate({ id: item.id, reason: reason.trim() }, {
              onSuccess: () => {
                toast.success("Approval removed. The planning numbers are being updated.");
                onClose();
              },
            });
          }}
        >
          <Field label="Reason" htmlFor="ov-reason"><Input id="ov-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
          {remove.isError && <p role="alert" className="mt-3 text-sm text-danger">{remove.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={remove.isPending} disabled={!reason.trim()}>Remove approval</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
