import { Plus, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/auth/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { Card, EmptyState, ErrorState, Spinner } from "@/components/ui/states";
import { PageBody, PageHeader } from "@/layout/Page";
import { formatDateTime } from "@/lib/format";
import { type Exclusion, type Method, useAddExclusions, useCandidates, useExclusions, useFacets, useRemoveExclusion } from "./api";
import { MiniTable } from "./parts";

const METHOD: Record<Method, string> = { code: "Exact code", prefix: "Code prefix", category: "Category" };
type Search = { method: Method; value: string };

export function ExclusionsPage() {
  const { data: me } = useMe();
  const canManage = !!me?.capabilities.includes("manage_exclusions");
  const list = useExclusions();
  const [adding, setAdding] = useState<Search | null>(null);
  const [removing, setRemoving] = useState<Exclusion | null>(null);
  if (list.isPending) return <Spinner />;
  if (list.isError) return <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} />;
  const { active, history, to_review } = list.data;
  return (
    <>
      <PageHeader
        title="Global Exclusions"
        description="Materials that do not affect order readiness, alerts or actions for anyone. Demand, allocation and balances stay as they are."
        actions={canManage && <Button onClick={() => setAdding({ method: "code", value: "" })}><Plus /> Exclude materials</Button>}
      />
      <PageBody className="space-y-4">
      {canManage && to_review.length > 0 && (
        <Card className="p-4">
          <h2 className="text-sm font-semibold">Not reviewed yet</h2>
          <p className="mt-0.5 text-xs text-muted">These materials match an earlier prefix or category but are not excluded. New materials are never excluded by themselves.</p>
          <ul className="mt-2 space-y-1 text-sm">
            {to_review.map((r) => (
              <li key={`${r.method}${r.value}`} className="flex flex-wrap items-center gap-2">
                <span>{METHOD[r.method]} “{r.value}”: {r.count} material{r.count === 1 ? "" : "s"}</span>
                <Button variant="secondary" size="sm" onClick={() => setAdding({ method: r.method, value: r.value })}>Review</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <h2 className="px-4 pb-2 pt-3 text-sm font-semibold">Excluded now ({active.length})</h2>
        {active.length === 0 ? <EmptyState title="Nothing is excluded">Every planned material counts towards readiness.</EmptyState> : (
          <MiniTable<Exclusion> bare caption="Excluded now" rows={active} rowKey={(e) => String(e.id)} columns={[
            { header: "Material", cell: (e) => <>{e.code}<p className="text-xs text-muted">{e.name}</p></> },
            { header: "Category", cell: (e) => e.category || "—" },
            { header: "Chosen by", cell: (e) => `${METHOD[e.method]}${e.method === "code" ? "" : `: ${e.method_value}`}` },
            { header: "Reason", cell: (e) => e.reason },
            { header: "Excluded by", cell: (e) => <>{e.created_by}<p className="whitespace-nowrap text-xs text-muted">{formatDateTime(e.created_at)}</p></> },
            ...(canManage ? [{ header: "Change", cell: (e: Exclusion) => <Button variant="ghost" size="sm" onClick={() => setRemoving(e)} aria-label={`Include ${e.code} again`}><Undo2 /> Include again</Button> }] : []),
          ]} />
        )}
      </Card>
      {history.length > 0 && (
        <Card>
          <h2 className="px-4 pb-2 pt-3 text-sm font-semibold">Included again</h2>
          <MiniTable<Exclusion> bare caption="Included again" rows={history} rowKey={(e) => String(e.id)} columns={[
            { header: "Material", cell: (e) => e.code },
            { header: "Excluded", cell: (e) => <>{e.created_by}, {formatDateTime(e.created_at)}<p className="text-xs text-muted">{e.reason}</p></> },
            { header: "Included again", cell: (e) => <>{e.removed_by}, {formatDateTime(e.removed_at)}<p className="text-xs text-muted">{e.removed_reason}</p></> },
          ]} />
        </Card>
      )}
      </PageBody>
      {adding && <AddDialog initial={adding} onClose={() => setAdding(null)} />}
      {removing && <RemoveDialog item={removing} onClose={() => setRemoving(null)} />}
    </>
  );
}

function AddDialog({ initial, onClose }: { initial: Search; onClose: () => void }) {
  const [method, setMethod] = useState<Method>(initial.method);
  const [value, setValue] = useState(initial.value);
  const [search, setSearch] = useState<Search | null>(initial.value ? initial : null);
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [reason, setReason] = useState("");
  const facets = useFacets();
  const found = useCandidates(search);
  const add = useAddExclusions();
  const open = (found.data ?? []).filter((c) => !c.excluded);
  const chosen = open.filter((c) => !off.has(c.code)).map((c) => c.code);
  const change = (m: Method, v: string) => {
    setMethod(m);
    setValue(v);
    setSearch(null);
  };
  const toggle = (code: string) => {
    const next = new Set(off);
    if (!next.delete(code)) next.add(code);
    setOff(next);
  };
  const submit = () =>
    search &&
    add.mutate({ codes: chosen, ...search, reason: reason.trim() }, {
      onSuccess: () => {
        toast.success(`${chosen.length} material${chosen.length === 1 ? "" : "s"} excluded. Order readiness is being updated.`);
        onClose();
      },
    });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title="Exclude materials" description="Find materials, review the exact codes, then give a reason. The change applies to everyone." className="max-w-2xl">
        <form
          className="grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (value.trim()) {
              setOff(new Set());
              setSearch({ method, value: value.trim() });
            }
          }}
        >
          <Field label="Find by" htmlFor="ex-method">
            <Select id="ex-method" value={method} onChange={(e) => change(e.target.value as Method, "")}>
              {Object.entries(METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label={METHOD[method]} htmlFor="ex-value">
            {method === "category" ? (
              <Select id="ex-value" value={value} onChange={(e) => change(method, e.target.value)}>
                <option value="">Choose a category</option>
                {facets.data?.categories.map((c) => <option key={c}>{c}</option>)}
              </Select>
            ) : <Input id="ex-value" value={value} onChange={(e) => change(method, e.target.value)} autoComplete="off" />}
          </Field>
          <Button type="submit" variant="secondary" disabled={!value.trim()}>Find</Button>
        </form>
        {search && (found.isPending ? <Spinner /> : found.isError ? <ErrorState message={(found.error as Error).message} /> : found.data.length === 0 ? <p className="mt-4 text-sm text-muted">No planned material matches.</p> : (
          <>
            <p className="mb-1 mt-4 text-sm font-medium" aria-live="polite">{chosen.length} of {found.data.length} selected</p>
            <ul className="max-h-64 overflow-y-auto rounded-md border border-border">
              {found.data.map((c) => (
                <li key={c.code} className="border-b border-border last:border-0">
                  <label className="flex items-start gap-2 px-3 py-2 text-sm">
                    <input type="checkbox" className="mt-0.5 size-4 accent-action" checked={c.excluded || !off.has(c.code)} disabled={c.excluded} onChange={() => toggle(c.code)} />
                    <span className="min-w-0 flex-1"><span className="font-medium">{c.code}</span> <span className="text-muted">{c.name}</span></span>
                    {c.excluded ? <Badge>Excluded</Badge> : <span className="num shrink-0 text-xs text-muted">{c.order_count} order lines</span>}
                  </label>
                </li>
              ))}
            </ul>
            <Field label="Reason" htmlFor="ex-reason" className="mt-4"><Input id="ex-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          </>
        ))}
        {add.isError && <p role="alert" className="mt-3 text-sm text-danger">{add.error.message}</p>}
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} loading={add.isPending} disabled={!search || chosen.length === 0 || !reason.trim()}>Exclude {chosen.length || ""} material{chosen.length === 1 ? "" : "s"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RemoveDialog({ item, onClose }: { item: Exclusion; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const remove = useRemoveExclusion();
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={`Include ${item.code} again`} description="The material will count towards order readiness, alerts and actions again.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            remove.mutate({ id: item.id, reason: reason.trim() }, { onSuccess: () => { toast.success(`${item.code} is included again.`); onClose(); } });
          }}
        >
          <Field label="Reason" htmlFor="rm-reason"><Input id="rm-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
          {remove.isError && <p role="alert" className="mt-3 text-sm text-danger">{remove.error.message}</p>}
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={remove.isPending} disabled={!reason.trim()}>Include again</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
