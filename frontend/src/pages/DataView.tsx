import { Badge, Button, DataAge, DataTable, DateInput, Facts, Failed, Field, FileUpload, Job, Loading, Notice, Section, SidePanel, Beside, useConfirm, useHadi, useToast, type Column } from "hadi-ui";
import { Page } from "hadi-ui/templates";
import { useState } from "react";
import { Link } from "react-router";
import { get, publish, upload, publishAgain, withdraw, type ApiError, type Batch, type Condition, type Data, type Finding, type User } from "../api";
import { useAct, useLoad } from "../hooks";
import { CONDITION, FINDING, MATERIALS, ORDERS, ROLE } from "../words";

interface Props {
  plan: Data;
  user: User;
  onStop: (e: ApiError) => void;
  onChange: () => void;
}
const WORKING = ["waiting", "working"];
const MOST = 5;

export function DataView({ plan, user, onStop, onChange }: Props) {
  const [kind, setKind] = useState<string | null>(null);
  const { busy, fault, act: run } = useAct(onStop);
  const [draft, setDraft] = useState<Draft>({ files: [], cutoff: plan.upload?.cutoff ?? plan.today });
  const toast = useToast();
  const active = plan.published.find((b) => b.inUse);

  const act = (what: () => Promise<unknown>, said: string) => void run(what, () => toast(said)).finally(onChange);
  return (
    <Page fill>
      <h1 className="hd-sr">Data</h1>
      <Beside panel={kind && <Findings key={kind} kind={kind} revision={plan.revision} onStop={onStop} onClose={() => setKind(null)} />}>
        <div className="nx-page nx-scroll">
          {fault && <Notice tone="danger">{fault}</Notice>}
          {active && <InUse b={active} plan={plan} />}
          {user.mayPublish && (
            <NewFiles
              plan={plan}
              busy={busy}
              draft={draft}
              onDraft={setDraft}
              onSend={() => act(() => upload(draft.files, draft.cutoff ?? plan.today), "The files are there. Nexus works them out.")}
              onPublish={(b) => act(() => publish(b.id, plan.revision).then(() => setDraft({ files: [], cutoff: plan.today })), "The new plan is in use.")}
              onDrop={(b) => act(() => withdraw(b.id), "The upload is dropped. The plan in use did not change.")}
            />
          )}
          {active && <Checks found={active.summary.findings} open={kind} onOpen={setKind} />}
          <Earlier plan={plan} mayPublish={user.mayPublish} busy={busy} onUse={(b) => act(() => publishAgain(b.id, plan.revision), "The earlier plan is in use again.")} />
        </div>
      </Beside>
    </Page>
  );
}

function InUse({ b, plan }: { b: Batch; plan: Data }) {
  const { format } = useHadi();
  return (
    <Section title="The plan in use" end={<DataAge date={b.cutoff} today={plan.today} staleAfter={plan.staleAfter} />}>
      <Facts
        items={[
          { label: "Files taken from Odoo", value: format.date(b.cutoff) },
          { label: "Published", value: `${format.time(b.publishedAt)}, ${b.publishedBy}` },
          { label: "Open orders", value: format.number(b.summary.orders) },
          { label: "Materials", value: format.number(b.summary.materials) },
        ]}
      />
    </Section>
  );
}

interface NewProps extends DraftProps {
  plan: Data;
  busy: boolean;
  onSend: () => void;
  onPublish: (b: Batch) => void;
  onDrop: (b: Batch) => void;
}
function NewFiles({ plan, draft, onDraft, busy, onSend, onPublish, onDrop }: NewProps) {
  const b = plan.upload;
  if (b && WORKING.includes(b.state))
    return (
      <Section title="New files">
        <Job title="Nexus works the files out" state="running" words="It takes less than a minute. You can go on working." />
        {!plan.working && <Notice tone="warning" action={b.state === "waiting" && <Button onClick={() => onDrop(b)} busy={busy}>Drop the upload</Button>}>The part of Nexus that works files out does not answer. Tell whoever looks after the server.</Notice>}
      </Section>
    );
  if (b?.state === "ready") return <Preview b={b} months={plan.defaultMonths} busy={busy} onPublish={() => onPublish(b)} onDrop={() => onDrop(b)} />;
  return (
    <Section title="New files" note={plan.published.length ? "The plan in use stays as it is until you publish the new one." : undefined}>
      <div className="nx-gap">
      {b && (
        <Notice tone="danger" action={<Button onClick={() => onDrop(b)} busy={busy}>Close</Button>}>
          {b.state === "refused" ? "The last files were not taken. Put this right in them, then upload them again:" : "The last files could not be worked out."}
          <ul className="nx-problems">{b.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </Notice>
      )}
      <Upload draft={draft} onDraft={onDraft} today={plan.today} busy={busy} onSend={onSend} />
      </div>
    </Section>
  );
}

/** What the person has put together. It stands above the pages of an upload, so a refusal takes nothing away. */
interface Draft {
  files: File[];
  cutoff: string | null;
}
interface DraftProps {
  draft: Draft;
  onDraft: (d: Draft) => void;
}
function Upload({ draft, onDraft, today, busy, onSend }: DraftProps & { today: string; busy: boolean; onSend: () => void }) {
  const { files, cutoff } = draft;
  const twice = files.length > MOST ? undefined : files.find((f, i) => files.slice(0, i).some((g) => g.name === f.name && g.size === f.size));
  return (
    <form className="nx-form" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
      <FileUpload
        label="Odoo files"
        files={files}
        onChange={(files) => onDraft({ ...draft, files })}
        multiple
        accept=".xlsx"
        maxBytes={32 * 1024 * 1024}
        hint="Four files together: manufacturing orders, stock on hand, quality hold (HM01) and incoming transfers. Add the classification only when it changed."
      />
      <Field label="Day the files were taken from Odoo" hint="It decides what is late.">
        <DateInput label="Day the files were taken from Odoo" value={cutoff} onChange={(cutoff) => onDraft({ ...draft, cutoff })} max={today} />
      </Field>
      {(twice || files.length > MOST) && (
        <Notice tone="warning">{twice ? `${twice.name} is there twice. Take one out.` : `Five files at most. Take ${files.length - MOST} out.`}</Notice>
      )}
      <Button variant="main" type="submit" busy={busy} disabled={files.length < 4 || files.length > MOST || !!twice || !cutoff}>Check the files</Button>
    </form>
  );
}

const CONDITIONS: Condition[] = ["short", "risk", "wait", "check", "enough"];

function Preview({ b, months, busy, onPublish, onDrop }: { b: Batch; months: number; busy: boolean; onPublish: () => void; onDrop: () => void }) {
  const { format } = useHadi();
  const { conditions, against } = b.summary;
  const plain = { filterable: false, sortable: false };
  const columns: Column<Condition>[] = [
    { id: "state", header: `Materials in ${months} months`, value: (c) => CONDITION[c].label, width: 240, ...plain },
    ...(against
      ? [{ id: "old", header: `Plan of ${format.date(against.cutoff)}`, kind: "number" as const, value: (c: Condition) => against.conditions[c], width: 170, ...plain }]
      : []),
    { id: "new", header: "New plan", kind: "number", value: (c) => conditions[c], cell: (c) => <b>{format.number(conditions[c])}</b>, width: 130, ...plain },
  ];
  return (
    <Section
      title={`The files of ${format.date(b.cutoff)} are good`}
      note={`Look at what changes, then publish. The upload waits until ${format.time(b.until)}.`}
      end={
        <span className="hd-row">
          <Button onClick={onDrop} busy={busy}>Drop it</Button>
          <Button variant="main" onClick={onPublish} busy={busy}>Publish the new plan</Button>
        </span>
      }
    >
      <div className="nx-gap">
      <DataTable label="What changes" columns={columns} rows={CONDITIONS} rowKey={(c) => c} zoom={false} />
      {against && (
        <p>
          Short now and not before: {format.count(against.newlyShort, MATERIALS)}. No longer short: {format.count(against.noLongerShort, MATERIALS)}.
        </p>
      )}
      <Facts
        items={Object.keys(ROLE).flatMap((role) => (b.files ?? []).filter((f) => f.role === role)).map((f) => ({
          label: ROLE[f.role] ?? f.role,
          value: f.kept ? "Kept from the plan before" : `${format.count(f.rows ?? 0, { one: "row", other: "rows" })}, ${f.name}`,
        }))}
      />
      </div>
    </Section>
  );
}

function Checks({ found, open, onOpen }: { found: Record<string, number>; open: string | null; onOpen: (kind: string) => void }) {
  const rows = Object.entries(found)
    .map(([kind, count]) => ({ kind, count, ...(FINDING[kind] ?? { label: kind, means: "", matters: true }) }))
    .sort((a, b) => Number(b.matters) - Number(a.matters) || b.count - a.count);
  type Check = (typeof rows)[number];
  const columns: Column<Check>[] = [
    { id: "label", header: "What was found", value: (r) => r.label, cell: (r) => <strong>{r.label}</strong>, width: 270, pinned: true, filterable: false },
    { id: "count", header: "Lines", kind: "number", value: (r) => r.count, width: 80, filterable: false },
    { id: "matters", header: "Matters", value: (r) => (r.matters ? "Yes" : "No"), cell: (r) => (r.matters ? <Badge tone="unknown">Yes</Badge> : "No"), width: 100 },
    { id: "means", header: "What Nexus does with it", value: (r) => r.means, width: 420, filterable: false },
  ];
  if (!rows.length) return null;
  return (
    <Section title="What was found in the files" note="Open a line to see where it stands in the files.">
      <DataTable label="Findings in the files" columns={columns} rows={rows} rowKey={(r) => r.kind} onOpen={(r) => onOpen(r.kind)} openKey={open} zoom={false} />
    </Section>
  );
}

function Findings({ kind, revision, onStop, onClose }: { kind: string; revision: number; onStop: (e: ApiError) => void; onClose: () => void }) {
  const { data, error, busy, again } = useLoad(`${revision} ${kind}`, () => get<{ total: number; rows: Finding[] }>(`/api/findings?kind=${kind}&revision=${revision}`), onStop);
  const columns: Column<Finding>[] = [
    { id: "row", header: "Row", kind: "number", value: (f) => f.row, width: 80, filterable: false },
    { id: "ref", header: "Order or transfer", value: (f) => f.ref, width: 160 },
    { id: "code", header: "Material", value: (f) => f.code, width: 150 },
    { id: "detail", header: "In the file", value: (f) => f.detail, width: 220 },
  ];
  const used = columns.filter((c) => data?.rows.some((r) => c.value(r)));
  return (
    <SidePanel title={FINDING[kind]?.label ?? kind} sub={data && ROLE[data.rows[0]?.role ?? ""]} onClose={onClose} panelKey={kind}>
      {error && !busy ? (
        <Failed title="The findings could not be read" onRetry={again}>{error.message}</Failed>
      ) : data ? (
        <DataTable
          label={FINDING[kind]?.label ?? kind}
          columns={used}
          rows={data.rows}
          rowKey={(f) => String(f.n)}
          pageSize={50}
          zoom={false}
          note={data.total > data.rows.length ? `The first ${data.rows.length} of ${data.total}` : undefined}
        />
      ) : (
        <Loading />
      )}
    </SidePanel>
  );
}

function Earlier({ plan, mayPublish, busy, onUse }: { plan: Data; mayPublish: boolean; busy: boolean; onUse: (b: Batch) => void }) {
  const { format } = useHadi();
  const [confirm, dialog] = useConfirm();
  const rows = plan.published.filter((b) => !b.inUse);
  if (!rows.length) return plan.published.length || plan.upload ? null : <Notice>There is no plan yet. When you publish the first one, <Link to="/materials">Materials</Link> shows what runs short.</Notice>;
  const ask = async (b: Batch) => {
    const yes = await confirm({
      title: `Use the plan of ${format.date(b.cutoff)} again?`,
      body: "Everyone sees it in place of the present one. The present plan stays in this list.",
      confirm: "Use this plan",
    });
    if (yes) onUse(b);
  };
  const columns: Column<Batch>[] = [
    { id: "cutoff", header: "Files of", kind: "date", value: (b) => b.cutoff, width: 130, filterable: false },
    { id: "published", header: "Published", value: (b) => b.publishedAt, cell: (b) => format.time(b.publishedAt), width: 190, filterable: false },
    { id: "by", header: "By", value: (b) => b.publishedBy, width: 140, filterable: false },
    { id: "short", header: "Ran short", kind: "number", value: (b) => b.summary.conditions.short, width: 100, filterable: false },
    { id: "orders", header: "Open orders", kind: "number", value: (b) => b.summary.orders, width: 110, filterable: false },
    ...(mayPublish
      ? [{ id: "use", header: "", value: () => "", cell: (b: Batch) => <Button variant="quiet" disabled={busy} onClick={() => void ask(b)}>Use again</Button>, width: 110, filterable: false, sortable: false }]
      : []),
  ];
  return (
    <Section title="Earlier plans" note={`The last ten are kept, with ${ORDERS.other} and files.`}>
      {dialog}
      <DataTable label="Earlier plans" columns={columns} rows={rows} rowKey={(b) => String(b.id)} zoom={false} />
    </Section>
  );
}
