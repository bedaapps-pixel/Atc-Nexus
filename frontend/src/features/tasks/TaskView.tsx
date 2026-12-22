import { useState } from "react";
import { toast } from "sonner";
import { Avatar, PersonName } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/input";
import { ErrorState, Spinner } from "@/components/ui/states";
import { useActiveSnapshot } from "@/features/datacenter/api";
import { DEFAULT_RANGE } from "@/features/planning/api";
import type { PanelEntry } from "@/features/planning/panel";
import { ActionBadge, LinkButton, Section, Stats } from "@/features/planning/parts";
import { formatDateTime } from "@/lib/format";
import { type HistoryItem, type TaskDetail, useAssign, useComment, useComplete, usePeople, useTask } from "./api";

export function dayCount(n: number): string {
  return `${n} day${n === 1 ? "" : "s"}`;
}

export function TaskView({ id, go }: { id: number; go: (entry: PanelEntry) => void }) {
  const task = useTask(id);
  const hasData = !!useActiveSnapshot().data?.batch;
  if (task.isPending) return <Spinner />;
  if (task.isError) return <ErrorState message={(task.error as Error).message} onRetry={() => task.refetch()} />;
  const t = task.data;
  const link = (text: string, entry: PanelEntry) => (hasData ? <LinkButton onClick={() => go(entry)}>{text}</LinkButton> : text);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Badge tone={t.status === "open" ? "info" : "success"}>{t.status === "open" ? "Open" : "Completed"}</Badge>
        {t.action && <ActionBadge action={t.action} />}
      </div>
      {t.description && <p className="mb-4 whitespace-pre-wrap break-words text-sm">{t.description}</p>}
      <Stats
        items={[
          { label: t.status === "open" ? "Pending with" : "Completed by", value: <PersonName person={t.completed_by ?? t.assignee} /> },
          { label: "Pending days", value: dayCount(t.pending_days) },
          { label: "Total age", value: dayCount(t.total_age) },
          { label: "Created by", value: <PersonName person={t.created_by} /> },
          { label: "Last update", value: formatDateTime(t.updated_at) },
          ...(t.material_code ? [{ label: "Material", value: t.material_uom ? link(t.material_code, { kind: "material", code: t.material_code, uom: t.material_uom, range: DEFAULT_RANGE }) : t.material_code }] : []),
          ...(t.order_ref ? [{ label: "Order", value: link(t.order_ref, { kind: "order", ref: t.order_ref, range: DEFAULT_RANGE }) }] : []),
          ...(t.po ? [{ label: "Purchase order", value: t.po }] : []),
        ]}
      />
      {t.can_manage && <Handling key={t.assignee.id} task={t} />}
      <CommentForm id={t.id} />
      <Section title="History">
        <ol className="space-y-3 border-l border-border pl-4 text-sm">
          {[...t.history].reverse().map((h, i) => (
            <li key={i} className="flex gap-2">
              <Avatar name={h.by.full_name} photo={h.by.photo} size="sm" />
              <div className="min-w-0">
                <p>{sentence(h)} <span className="num whitespace-nowrap text-xs text-muted">{formatDateTime(h.at)}</span></p>
                {h.text && <p className="mt-0.5 whitespace-pre-wrap break-words text-muted">{h.text}</p>}
              </div>
            </li>
          ))}
        </ol>
      </Section>
    </div>
  );
}

function sentence(h: HistoryItem): string {
  if (h.kind === "assigned") return h.to?.id === h.by.id ? `${h.by.full_name} took the task.` : `${h.by.full_name} assigned it to ${h.to?.full_name}.`;
  return `${h.by.full_name} ${{ created: "created the task.", comment: "commented:", completed: "completed the task." }[h.kind]}`;
}

function Handling({ task }: { task: TaskDetail }) {
  const people = usePeople();
  const assign = useAssign(task.id);
  const complete = useComplete(task.id);
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const holder = task.assignee.id;
  const error = assign.error ?? complete.error;
  return (
    <Section title="Hand over or complete">
      <Field label="Note (optional)" htmlFor="task-note">
        <Textarea id="task-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Select aria-label="Hand over to" value={to} onChange={(e) => setTo(e.target.value)} className="w-52">
          <option value="">Hand over to…</option>
          {(people.data ?? []).filter((p) => p.id !== holder).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </Select>
        <Button variant="secondary" disabled={!to} loading={assign.isPending} onClick={() => assign.mutate({ holder, assignee: Number(to), note: note.trim() }, { onSuccess: (t) => toast.success(`Handed over to ${t.assignee.full_name}.`) })}>Hand over</Button>
        <Button className="sm:ml-auto" loading={complete.isPending} onClick={() => complete.mutate({ holder, note: note.trim() }, { onSuccess: () => toast.success("Task completed.") })}>Complete task</Button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error.message}</p>}
    </Section>
  );
}

function CommentForm({ id }: { id: number }) {
  const [body, setBody] = useState("");
  const send = useComment(id);
  return (
    <Section title="Comment">
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-start"
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate({ body: body.trim() }, { onSuccess: () => setBody("") });
        }}
      >
        <Textarea aria-label="Comment" rows={2} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={!body.trim()} loading={send.isPending}>Add comment</Button>
      </form>
      {send.isError && <p role="alert" className="mt-2 text-sm text-danger">{send.error.message}</p>}
    </Section>
  );
}
