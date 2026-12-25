import { Badge, Button, DateInput, Facts, Failed, Field, Figure, Figures, FileUpload, Job, Loading, Notice, PageBar, Section, SidePanel, Beside, daysBetween, useConfirm, useHadi, useToast, type Column } from "hadi-ui";
import { Page } from "hadi-ui/templates";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Link } from "react-router";
import { get, type ApiError } from "../api/call";
import { canBeRead, publish, publishAgain, upload, withdraw, type Batch, type Data, type Finding } from "../api/data";
import { pairs } from "../api/pairs";
import { may, type User } from "../api/session";
import { useAct, useAnswer, useLoad } from "../hooks";
import { Excluded, PlanLine, SmallTable } from "../parts";
import { StorySign } from "../Story";
import { isOn } from "../switches";
import { DAYS, FINDING, GROUPS, MATERIALS, ROLE } from "../words";
import { START_WITHOUT, THEIRS, UPLOAD } from "../words/data";
import { DataTabs } from "./DataTabs";
import { Odd } from "./Odd";

interface Props {
  plan: Data;
  user: User;
  onStop: (e: ApiError) => void;
  onChange: () => void;
  /** This window changed the plan itself: nobody has to be told. */
  onMine: (revision: number) => void;
  draft: Draft;
  onDraft: (d: Draft) => void;
}
const WORKING = ["waiting", "working"];
const LEAST = 4;
const MOST = 5;

export function DataView({ plan, user, onStop, onChange, onMine, draft, onDraft }: Props) {
  const [kind, setKind] = useState<string | null>(null);
  const { busy, fault, setFault, act: run } = useAct(onStop);
  const [confirm, dialog] = useConfirm();
  const toast = useToast();
  const { format } = useHadi();
  const active = plan.published.find((b) => b.inUse);
  const ready = user.mayPublish && plan.upload?.state === "ready" && plan.upload.mine !== false ? plan.upload : null;
  const cutoff = draft.cutoff ?? null;
  // What is open closes when the upload in sight goes or another takes its place, whoever did it.
  const [filesOf, setFilesOf] = useState(ready?.id);
  if (filesOf !== ready?.id) {
    setFilesOf(ready?.id);
    setKind(null);
  }

  // A refusal is brought into sight, since the button may stand far below it, and goes when what it speaks of has changed.
  const told = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (fault) told.current?.focus();
  }, [fault]);
  // “Wait until it is done” ends with the state; a refusal to publish stays while the files are compared once more.
  const [ofState, setOfState] = useState(true);
  const now = `${plan.revision} ${plan.upload?.id} ${ofState && plan.upload?.state}`;
  const [toldOf, setToldOf] = useState<string | null>(null);
  const [read, setRead] = useState(plan);
  if (read !== plan) {
    setRead(plan);
    if (fault && toldOf === null) setToldOf(now); // the first reading after it: what the person sees beside it
    else if (toldOf !== null && toldOf !== now) {
      setToldOf(null);
      setFault("");
    }
  }

  // What the keyboard stood on can go: a button once it did its work, or all of an upload that somebody else dropped.
  // Whoever worked there goes on from the part it stood in.
  const newFiles = useRef<HTMLDivElement>(null);
  const others = useRef<HTMLDivElement>(null);
  const stood = useRef<{ on: Element; part: RefObject<HTMLDivElement | null> } | null>(null);
  useEffect(() => {
    const comes = ({ target }: FocusEvent) => {
      if (!(target instanceof Element) || target.closest("[role=dialog], [role=alertdialog]")) return; // a question goes back to what asked it
      stood.current = { on: target, part: others.current?.contains(target) ? others : newFiles };
    };
    /** They left it by themselves: the place is theirs. A browser says the same of what is just being taken away, so it is asked a moment later. */
    const goes = ({ target, relatedTarget }: FocusEvent) =>
      queueMicrotask(() => {
        if (!relatedTarget && document.hasFocus() && target === stood.current?.on && stood.current.on.isConnected && !stood.current.on.matches(":disabled")) stood.current = null;
      });
    document.addEventListener("focusin", comes);
    document.addEventListener("focusout", goes);
    return () => {
      document.removeEventListener("focusin", comes);
      document.removeEventListener("focusout", goes);
    };
  }, []);
  useEffect(() => {
    if (!stood.current || stood.current.on.isConnected || document.activeElement !== document.body) return;
    stood.current.part.current?.focus({ preventScroll: true });
  });

  const act = (what: () => Promise<unknown>, said?: string, stays = false) => {
    setToldOf(null);
    setOfState(!stays);
    void run(what, () => said && toast(said)).finally(onChange);
  };
  const send = async () => {
    const good = await Promise.all(draft.files.map(canBeRead));
    // Out of the list as well, so that choosing it once more does not make it stand there twice.
    if (good.includes(false)) onDraft({ ...draft, files: draft.files.filter((_, i) => good[i]) });
    if (cutoff) await upload(draft.files, cutoff, plan.upload?.id);
  };
  // It stands here and not beside its button, so that the question stays when the upload goes on to its next state.
  const drop = async (b: Batch) => {
    const yes = await confirm({
      title: "Drop the upload?",
      body: `The files of ${format.date(b.cutoff)} are deleted and not published.${b.state === "refused" ? " What has to be put right in them is no longer shown." : ""} To have them back, upload them again.${active ? " The plan in use stays as it is." : ""}`,
      confirm: UPLOAD.drop,
      cancel: "Keep it",
      danger: true,
    });
    if (yes) act(() => withdraw(b.id).then(() => setKind(null)), `The upload is dropped.${active ? " The plan in use did not change." : ""}`);
  };
  return (
    <Page fill>
      <h1 className="hd-sr">Data</h1>
      {dialog}
      {active && (isOn("twice") ? <Tabs plan={plan} onStop={onStop} /> : <PageBar label="Data" actions={<StorySign />} />)}
      <Beside panel={kind && <Findings key={`${ready?.id} ${kind}`} kind={kind} of={ready ? `upload=${ready.id}` : `revision=${plan.revision}`} onStop={onStop} onClose={() => setKind(null)} />}>
        <div className="nx-page nx-scroll">
          {fault && <div ref={told} tabIndex={-1}><Notice tone="danger">{fault}</Notice></div>}
          {active && <InUse b={active} plan={plan} />}
          {user.mayPublish && (
            <div ref={newFiles} tabIndex={-1} role="group" aria-label="New files">
              <NewFiles
                plan={plan}
                busy={busy}
                draft={draft}
                day={cutoff}
                onDraft={onDraft}
                onSend={() => act(send)}
                onPublish={(b) => act(() => publish(b.id, plan.revision).then((r) => { onMine(r); onDraft({ files: [] }); }), "The new plan is in use.", true)}
                onDrop={(b) => void drop(b)}
              />
            </div>
          )}
          {ready && active && !ready.tooOld && isOn("odd") && <Odd key={`odd ${ready.id}`} upload={ready.id} of={`${plan.revision} ${plan.written}`} onStop={onStop} />}
          {ready ? (
            <Checks key={ready.id} title="What was found in the new files" found={ready.summary.findings} before={active?.summary.findings} open={kind} onOpen={setKind} />
          ) : (
            active && <Checks key={active.id} title="What was found in the files" found={active.summary.findings} open={kind} onOpen={setKind} />
          )}
          <Others part={others} plan={plan} mayPublish={user.mayPublish} mayGoBack={may(user, "restore")} busy={busy} onUse={(b) => act(() => publishAgain(b.id, plan.revision).then(onMine), `The plan of ${format.date(b.cutoff)} is in use.`)} />
        </div>
      </Beside>
    </Page>
  );
}

/** The other view of Data, with how many needs somebody has to look at. */
function Tabs({ plan, onStop }: Pick<Props, "plan" | "onStop">) {
  const answer = useAnswer(`${plan.revision} ${plan.judging}`, () => pairs(plan.revision), onStop);
  return <PageBar label="Data: views" views={<DataTabs value="files" pairs={answer} />} actions={<StorySign />} />;
}

function InUse({ b, plan }: { b: Batch; plan: Data }) {
  const { format } = useHadi();
  return (
    <Section title="The plan in use" end={<PlanLine plan={plan} active={b} mayPublish={false} />}>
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
function NewFiles({ plan, draft, day, onDraft, busy, onSend, onPublish, onDrop }: NewProps) {
  const { format } = useHadi();
  const b = plan.upload;
  const theirs = b?.mine === false;
  if (b && WORKING.includes(b.state))
    return (
      <Section title="New files">
        {plan.working ? (
          <Job title={theirs ? THEIRS.works(b.uploadedBy) : "Nexus works the files out"} state="running" words="Most files take less than a minute. You can go on working." />
        ) : (
          <Notice tone="warning" action={b.state === "waiting" && !theirs && <Button onClick={() => onDrop(b)} busy={busy}>{UPLOAD.drop}</Button>}>The files wait. The part of Nexus that works them out does not answer: tell whoever looks after the server.</Notice>
        )}
      </Section>
    );
  if (b?.state === "ready" && !theirs) return <Preview b={b} left={plan.otherClassification} takenOff={plan.takenOff} inUse={plan.published.find((p) => p.inUse)} today={plan.today} months={plan.defaultMonths} busy={busy} onPublish={() => onPublish(b)} onDrop={() => onDrop(b)} />;
  return (
    <Section title="New files" note={plan.published.length ? "The plan in use stays as it is until you publish the new one." : undefined}>
      <div className="nx-gap">
      {b && theirs && <Notice>{THEIRS.waits(b.uploadedBy, format.date(b.cutoff), format.time(b.uploadedAt))} {THEIRS.until(format.time(b.until))}</Notice>}
      {b && !theirs && (
        <Notice tone="danger" action={<Button onClick={() => onDrop(b)} busy={busy}>{UPLOAD.drop}</Button>}>
          {b.state === "refused" ? "The last files were not taken. Put this right in them, then upload them again:" : "The last files could not be worked out."}
          <ul className="nx-problems">{b.problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </Notice>
      )}
      {plan.otherClassification && <OtherClassification day={plan.otherClassification} />}
      <Upload draft={draft} day={day} onDraft={onDraft} today={plan.today} first={!plan.published.length} busy={busy} onSend={onSend} />
      </div>
    </Section>
  );
}

/** After going back to an earlier plan: files without a classification take its one, and nobody would notice. */
function OtherClassification({ day, sent }: { day: string; sent?: boolean }) {
  const { format } = useHadi();
  return (
    <Notice tone="warning">
      {`The plan of ${format.date(day)} came with a classification that the plan in use does not have. ${sent ? "These files were sent without one. If it is right, upload them again with it as the fifth file." : "If it is right, add it as the fifth file."}`}
    </Notice>
  );
}

/** What the person has put together. It stands above the pages of an upload, so a refusal takes nothing away. */
export interface Draft {
  files: File[];
  /** Only a person knows it (C38): the day of today would pass old files off as new ones. */
  cutoff?: string | null;
}
interface DraftProps {
  draft: Draft;
  day: string | null;
  onDraft: (d: Draft) => void;
}
function Upload({ draft, day, onDraft, today, first, busy, onSend }: DraftProps & { today: string; first: boolean; busy: boolean; onSend: () => void }) {
  const { files } = draft;
  const missing = LEAST - files.length;
  const [twice, setTwice] = useState<string[]>([]);
  /** A file that was put right and chosen once more, from any folder, takes the place of the old one of its name. */
  const choose = (next: File[]) => {
    const last = new Map(next.map((f) => [f.name, f]));
    const kept = next.filter((f) => last.get(f.name) === f);
    setTwice(next.length > kept.length ? next.filter((f) => last.get(f.name) !== f).map((f) => f.name) : []);
    // The day was said of the files before. When none of them is left, it is asked again.
    onDraft({ files: kept, cutoff: files.length && !kept.some((f) => files.includes(f)) ? null : day });
  };
  return (
    <form className="nx-form nx-form-page" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
      <div className="nx-gap">
        <FileUpload
          label={UPLOAD.files}
          files={files}
          onChange={choose}
          multiple
          accept=".xlsx"
          maxBytes={32 * 1024 * 1024}
          hint={`Four files together: manufacturing orders, stock on hand, quality hold (HM01) and incoming transfers. ${first ? "Add the classification as the fifth, this first time." : "Add the classification only when it changed."}`}
        />
        {twice.length > 0 && <p className="hd-note">{`${[...new Set(twice)].join(", ")} was there already: the last one counts. Two different files need two names.`}</p>}
        {files.length > MOST && <Notice tone="warning">{`Five files at most. Take ${files.length - MOST} out.`}</Notice>}
      </div>
      <div className="nx-form">
        <Field label={UPLOAD.day} hint="It decides what is late.">
          <DateInput label={UPLOAD.day} value={day} onChange={(cutoff) => onDraft({ ...draft, cutoff })} max={today} />
        </Field>
        {files.length > 0 && missing > 0 && <p className="hd-note">{missing === 1 ? "One more file is needed." : `${missing} more files are needed.`}</p>}
        {files.length > 0 && missing <= 0 && !day && <p className="hd-note">Choose the day too.</p>}
        <Button variant="main" type="submit" busy={busy} disabled={missing > 0 || files.length > MOST || !day}>{UPLOAD.check}</Button>
      </div>
    </form>
  );
}

function Preview({ b, left, takenOff, inUse, today, months, busy, onPublish, onDrop }: { b: Batch; left?: string | null; /** Of the plan in use. */ takenOff?: number; inUse?: Batch; today: string; months: number; busy: boolean; onPublish: () => void; onDrop: () => void }) {
  const { format } = useHadi();
  const { conditions, against } = b.summary;
  const plain = { filterable: false, sortable: false };
  /** With its weekday: a slip of a week or a month is seen at once. */
  const day = (iso: string) => `${format.weekday(iso)} ${format.date(iso)}`;
  const ago = (iso: string) => (iso === today ? "Today" : `${format.count(daysBetween(iso, today), DAYS)} before today`);
  type Group = (typeof GROUPS)[number];
  const count = (of: typeof conditions) => (g: Group) => g.of.reduce((n, c) => n + of[c], 0);
  const columns: Column<Group>[] = [
    { id: "state", header: `In ${months} months`, value: (g) => g.label, width: 138, ...plain },
    ...(against ? [{ id: "old", header: "In use now", kind: "number" as const, value: count(against.conditions), width: 94, ...plain }] : []),
    { id: "new", header: "New plan", kind: "number", value: count(conditions), cell: (g) => <b>{format.number(count(conditions)(g))}</b>, width: 94, ...plain },
  ];
  return (
    <Section
      title={`The files of ${format.date(b.cutoff)} can be read`}
      note={`${b.tooOld ? "" : "Look at what changes and at what was found, then publish. "}${b.uploadedBy} uploaded them, ${format.time(b.uploadedAt)}. They wait until ${format.time(b.until)}.`}
      end={
        <span className="hd-row">
          <Button onClick={onDrop} busy={busy}>{UPLOAD.drop}</Button>
          {!b.tooOld && <Button variant="main" onClick={onPublish} busy={busy}>{UPLOAD.publish(day(b.cutoff))}</Button>}
        </span>
      }
    >
      <div className="nx-gap">
      <Figures label="The day of the files">
        <Figure size="large" value={day(b.cutoff)} label="Day of the new files" note={ago(b.cutoff)} />
        {inUse && <Figure value={day(inUse.cutoff)} label="Day of the plan in use" note={ago(inUse.cutoff)} />}
      </Figures>
      {b.tooOld && <Notice tone="warning">{b.tooOld}</Notice>}
      {left && !b.tooOld && !b.files?.some((f) => f.role === "reference" && !f.kept) && <OtherClassification day={left} sent />}
      <div className="nx-pairs">
        <div className="nx-close">
          <SmallTable label="What changes" columns={columns} rows={GROUPS} rowKey={(g) => g.id} />
        </div>
        <div className="nx-gap">
          {against && (
            <p>
              Short now and not before: {format.count(against.newlyShort, MATERIALS)}. No longer short: {format.count(against.noLongerShort, MATERIALS)}.
              {against.upTo && ` ${UPLOAD.upTo(format.month(against.upTo))}`}
            </p>
          )}
          {!!b.summary.excluded && <p>{format.count(b.summary.excluded, MATERIALS)} excluded, and in none of these lines.</p>}
          {!!takenOff && <p>{START_WITHOUT(takenOff)}</p>}
          <Facts
            items={Object.entries(ROLE).map(([role, label]) => {
              const f = b.files?.find((f) => f.role === role);
              return { label, value: !f ? "Not sent" : f.kept ? "Kept from the plan in use" : `${format.count(f.rows ?? 0, { one: "row", other: "rows" })}, ${f.name}` };
            })}
          />
        </div>
      </div>
      </div>
    </Section>
  );
}

interface ChecksProps {
  title: string;
  found: Record<string, number>;
  /** The same of the plan in use, while the new files wait to be published. */
  before?: Record<string, number>;
  open: string | null;
  onOpen: (kind: string) => void;
}
function Checks({ title, found, before, open, onOpen }: ChecksProps) {
  const rows = Object.entries(found)
    .map(([kind, count]) => ({ kind, count, ...(FINDING[kind] ?? { label: kind, means: "", matters: true }) }))
    .sort((a, b) => Number(b.matters) - Number(a.matters) || b.count - a.count);
  type Check = (typeof rows)[number];
  const columns: Column<Check>[] = [
    { id: "label", header: "What was found", value: (r) => r.label, cell: (r) => <strong>{r.label}</strong>, width: 250, pinned: true, filterable: false },
    { id: "count", header: "Lines", kind: "number", value: (r) => r.count, width: 100, filterable: false },
    ...(before ? [{ id: "before", header: "In use now", kind: "number" as const, value: (r: Check) => before[r.kind] ?? 0, width: 124, filterable: false }] : []),
    { id: "matters", header: "Matters", value: (r) => (r.matters ? "Yes" : "No"), cell: (r) => (r.matters ? <Badge tone="unknown">Yes</Badge> : "No"), width: 100 },
    { id: "means", header: "What Nexus does with it", value: (r) => r.means, width: 420, filterable: false },
  ];
  if (!rows.length) return before ? <Section title={title}>Nothing.</Section> : null;
  return (
    <Section title={title} note="Open a line to see where it stands in the files.">
      <SmallTable label="Findings in the files" columns={columns} rows={rows} rowKey={(r) => r.kind} onOpen={(r) => onOpen(r.kind)} openKey={open} />
    </Section>
  );
}

function Findings({ kind, of, onStop, onClose }: { kind: string; of: string; onStop: (e: ApiError) => void; onClose: () => void }) {
  const { data, error, busy, again } = useLoad(`${of} ${kind}`, () => get<{ total: number; rows: Finding[] }>(`/api/findings?kind=${kind}&${of}`), onStop);
  // The order over its material, so that all of it stands in the width of the panel.
  const is = (what: "ref" | "code") => data?.rows.some((r) => r[what]);
  const whose = is("ref") ? (is("code") ? "Order, material" : "Number") : "Material";
  const columns: Column<Finding>[] = [
    { id: "row", header: "Row", kind: "number", value: (f) => f.row, width: 88, filterable: false },
    {
      id: "of",
      header: whose,
      value: (f) => [f.ref, f.code].filter(Boolean).join(", "),
      cell: (f) => <span className="nx-two nx-words"><span>{f.ref || f.code}</span>{f.ref && f.code && <span className="hd-note">{f.code}</span>}{f.excluded && <span className="hd-note"><Excluded /></span>}</span>,
      width: 141,
      filterable: false,
    },
    { id: "detail", header: "In the file", value: (f) => f.detail, cell: (f) => <span className="nx-words">{f.detail}</span>, width: 130, filterable: false },
  ];
  const used = columns.filter((c) => data?.rows.some((r) => c.value(r)));
  return (
    <SidePanel title={FINDING[kind]?.label ?? kind} sub={data && ROLE[data.rows[0]?.role ?? ""]} onClose={onClose} panelKey={kind}>
      {error && !busy ? (
        <Failed title="The findings could not be read" onRetry={again}>{error.message}</Failed>
      ) : data ? (
        <SmallTable
          label={FINDING[kind]?.label ?? kind}
          columns={used}
          rows={data.rows}
          rowKey={(f) => String(f.n)}
          pageSize={50}
         
          note={data.total > data.rows.length ? `The first ${data.rows.length} of ${data.total}` : undefined}
        />
      ) : (
        <Loading />
      )}
    </SidePanel>
  );
}

function Others({ part, plan, mayPublish, mayGoBack, busy, onUse }: { part: RefObject<HTMLDivElement | null>; plan: Data; mayPublish: boolean; mayGoBack: boolean; busy: boolean; onUse: (b: Batch) => void }) {
  const { format } = useHadi();
  const [confirm, dialog] = useConfirm();
  const rows = plan.published.filter((b) => !b.inUse);
  if (!rows.length && !plan.published.length) {
    if (!mayPublish) return <Notice>There is no plan yet. It shows here when one is published.</Notice>;
    return plan.upload ? null : <Notice>There is no plan yet. When you publish the first one, <Link to="/materials">Material Explorer</Link> shows what runs short.</Notice>;
  }
  if (!rows.length) return null;
  const ask = async (b: Batch) => {
    const yes = await confirm({
      title: `Use the plan of ${format.date(b.cutoff)}, published ${format.time(b.publishedAt)}?`,
      body: "Everyone sees it in place of the present one. The present plan stays in this list.",
      confirm: UPLOAD.use,
    });
    if (yes) onUse(b);
  };
  const columns: Column<Batch>[] = [
    { id: "cutoff", header: "Files of", kind: "date", value: (b) => b.cutoff, width: 130, filterable: false },
    { id: "published", header: "Published", value: (b) => b.publishedAt, cell: (b) => format.time(b.publishedAt), width: 190, filterable: false },
    { id: "by", header: "By", value: (b) => b.publishedBy, width: 140, filterable: false },
    { id: "short", header: "Ran short", kind: "number", value: (b) => b.summary.conditions.short, width: 114, filterable: false },
    { id: "orders", header: "Open orders", kind: "number", value: (b) => b.summary.orders, width: 136, filterable: false },
    ...(mayGoBack
      ? [{ id: "use", header: "", value: () => "", cell: (b: Batch) => <Button disabled={busy} onClick={() => void ask(b)}>{UPLOAD.use}</Button>, width: 150, filterable: false, sortable: false }]
      : []),
  ];
  return (
    <div ref={part} tabIndex={-1} role="group" aria-label={UPLOAD.others}>
      <Section title={UPLOAD.others} note="The last ten that were published are kept, each with its files.">
        {dialog}
        <SmallTable label={UPLOAD.others} columns={columns} rows={rows} rowKey={(b) => String(b.id)} />
      </Section>
    </div>
  );
}
