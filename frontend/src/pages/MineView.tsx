import { Clock, Play, Sparkles, Trash2 } from "lucide-react";
import { Button, Checkbox, DataTable, Dialog, Empty, Failed, Field, IconButton, Loading, Notice, PageBar, RadioGroup, Section, Status, Switch, TimeInput, useConfirm, useHadi, useMedia, useToast, type Column } from "hadi-ui";
import { DataPage } from "hadi-ui/templates";
import { use, useEffect, useState } from "react";
import { to } from "../addresses";
import { changeRegular, mine, type MadePaper, type Mine, type Regular, type RegularChange } from "../api/ai";
import type { ApiError } from "../api/call";
import { TakeFiles } from "../AskShows";
import { TakesFiles, useAct, useLoad, useWhileSeen } from "../hooks";
import { Ways } from "../parts";
import { DAYS, FILE, LAST, MINE as SAYS, WHEN } from "../words/ai";
import { REPORTS } from "../words/reports";

/** The two views of Reports: the pages of the plan, and what comes to me by itself. */
export const ReportTabs = ({ value }: { value: "all" | "mine" }) => (
  <Ways label={REPORTS.all} value={value} tabs={[{ value: "all", label: REPORTS.all, href: to.reports() }, { value: "mine", label: SAYS.tab, href: to.mine() }]} />
);

/** Short lists: a filter in each head would be more to read than the rows. */
const plain = <Row,>(columns: Column<Row>[]) => columns.map((c) => ({ ...c, filterable: false }));
const whenOf = ({ days, hour, asked }: Regular) => (asked ? SAYS.asked : !days.length || !hour ? SAYS.every : days.length === 7 ? SAYS.daily(hour) : SAYS.on(days.map((d) => DAYS[d]!), hour));

/** The reports and alerts that a person asked the assistant for, and the files that were made for them. */
export function MineView({ onStop, onAsk }: { onStop: (e: ApiError) => void; onAsk: () => void }) {
  const { format } = useHadi();
  const phone = useMedia("(max-width: 640px)");
  const toast = useToast();
  const takes = use(TakesFiles);
  const [confirm, dialog] = useConfirm();
  const loaded = useLoad("mine", mine, onStop);
  // One can come while the page is open.
  useWhileSeen(() => { if (!loaded.busy) loaded.again(); }, 60_000);
  /** What a change of this window was answered with, until the next reading. */
  const [told, setTold] = useState<{ of: Mine | null; now: Mine } | null>(null);
  const data = told && told.of === loaded.data ? told.now : loaded.data;
  // One that was asked for now is made within seconds.
  const making = data?.there && data.regulars.some((r) => r.making);
  const again = loaded.again;
  useEffect(() => {
    if (!making) return;
    const timer = setInterval(again, 4_000);
    return () => clearInterval(timer);
  }, [making, again]);
  const { busy, fault, act } = useAct((e) => { if (e.code === "changed" || e.code === "gone") loaded.again(); onStop(e); });
  const [changing, setChanging] = useState<Regular | null>(null);
  const change = (of: Regular, next: RegularChange, said: string) =>
    act(() => changeRegular(of, next), (now) => { setTold({ of: loaded.data, now }); setChanging(null); toast(said); });
  const remove = async (of: Regular) => {
    if (await confirm({ title: SAYS.removeAsks(of.title), body: SAYS.removeMeans, confirm: SAYS.removeIt, danger: true })) void change(of, { remove: true }, SAYS.removed(of.title));
  };

  const regulars = plain<Regular>([
    { id: "title", header: SAYS.columns.title, value: (r) => r.title, cell: (r) => <strong dir="auto">{r.title}</strong>, width: 230, pinned: true },
    { id: "kind", header: SAYS.columns.kind, value: (r) => SAYS.kind[r.kind], width: 75 },
    { id: "what", header: SAYS.columns.what, value: (r) => r.what, cell: (r) => <span className="nx-words" dir="auto">{r.what}</span>, width: 250 },
    { id: "when", header: SAYS.columns.when, value: whenOf, cell: (r) => <span className="nx-words">{whenOf(r)}</span>, width: 160 },
    { id: "files", header: SAYS.columns.files, value: (r) => r.files.map((f) => FILE[f]).join(", ") || "—", width: 95 },
    { id: "last", header: SAYS.columns.last, value: (r) => r.lastAt ?? "", cell: (r) => (r.making ? <Status tone="info">{SAYS.made}</Status> : r.last && r.lastAt ? <span className="nx-two"><Status tone={LAST[r.last].tone}>{LAST[r.last].says}</Status><small className="hd-note">{format.time(r.lastAt)}</small></span> : "—"), width: 125 },
    { id: "next", header: SAYS.columns.next, value: (r) => r.next ?? "", cell: (r) => (r.next && !r.making ? format.time(r.next) : "—"), width: 120 },
    { id: "on", header: SAYS.columns.on, value: (r) => (r.on ? 1 : 0), cell: (r) => (r.asked ? "—" : <Switch label={SAYS.turn(r.title)} hideLabel checked={r.on} disabled={busy} onChange={(on) => void change(r, { on }, SAYS.turned(r.title, on))} />), width: 65 },
    {
      id: "more", header: SAYS.columns.more, value: () => "", width: 150, sortable: false,
      cell: (r) => (
        <span className="nx-files">
          {r.kind === "report" && r.on && <IconButton variant="quiet" label={SAYS.now(r.title)} icon={<Play />} disabled={busy || r.making || !data?.there} onClick={() => void change(r, { now: true }, SAYS.making(r.title))} />}
          {r.kind === "report" && <IconButton variant="quiet" label={SAYS.time(r.title)} icon={<Clock />} disabled={busy} onClick={() => setChanging(r)} />}
          <IconButton variant="quiet" label={SAYS.remove(r.title)} icon={<Trash2 />} disabled={busy} onClick={() => void remove(r)} />
        </span>
      ),
    },
  ]);
  const papers = plain<MadePaper>([
    { id: "title", header: SAYS.paperColumns.title, value: (p) => p.title, cell: (p) => <strong dir="auto">{p.title}</strong>, width: 420, pinned: true },
    { id: "at", header: SAYS.paperColumns.at, value: (p) => p.at, cell: (p) => format.time(p.at), width: 190 },
    { id: "cutoff", header: SAYS.paperColumns.cutoff, value: (p) => p.cutoff, kind: "date", width: 150 },
    { id: "rows", header: SAYS.paperColumns.rows, value: (p) => p.rows, kind: "number", width: 110 },
    ...(takes ? [{ id: "take", header: SAYS.paperColumns.take, value: () => "", cell: (p: MadePaper) => <TakeFiles paper={p.key} files={p.files} title={p.title} />, width: 220, sortable: false }] : []),
  ]);

  return (
    <DataPage
      title={SAYS.title}
      strip={<PageBar label={`${SAYS.title}: views`} views={<ReportTabs value="mine" />} actions={<Button icon={<Sparkles />} onClick={onAsk}>{SAYS.ask}</Button>} />}
      table={
        <div className="nx-scroll nx-ai" role="region" aria-label={SAYS.title} tabIndex={0}>
          {dialog}
          {changing && <When key={changing.id} of={changing} busy={busy} fault={fault} onClose={() => setChanging(null)} onSave={(to) => void change(changing, to, WHEN.saved(changing.title))} />}
          {fault && !changing && <Notice tone="danger">{fault}</Notice>}
          {data ? (
            <>
              {!data.there && <Notice tone="warning">{SAYS.off}</Notice>}
              <Section title={SAYS.regulars}>
                <p className="hd-note">{SAYS.says}</p>
                <DataTable label={SAYS.regulars} columns={regulars} rows={data.regulars} rowKey={(r) => String(r.id)} noun={SAYS.noun} zoom={false} phone={phone ? "cards" : undefined} empty={<Empty title={SAYS.none} action={<Button onClick={onAsk}>{SAYS.ask}</Button>}>{SAYS.noneMeans}</Empty>} />
              </Section>
              <Section title={SAYS.papers}>
                <p className="hd-note">{SAYS.papersMean}</p>
                <DataTable label={SAYS.papers} columns={papers} rows={data.papers} rowKey={(p) => p.key} noun={SAYS.papersNoun} zoom={false} phone={phone ? "cards" : undefined} empty={<Empty title={SAYS.noPapers} />} />
              </Section>
            </>
          ) : loaded.error && !loaded.busy ? (
            <Failed title={SAYS.failed} onRetry={loaded.again}>{loaded.error.message}</Failed>
          ) : (
            <Loading rows={12} />
          )}
        </div>
      }
    />
  );
}

/** The week of the plant begins on Sunday. */
const WEEK = [6, 0, 1, 2, 3, 4, 5];
function When({ of, busy, fault, onClose, onSave }: { of: Regular; busy: boolean; fault: string; onClose: () => void; onSave: (to: { days: number[]; hour: string | null; asked: boolean }) => void }) {
  const [by, setBy] = useState(of.asked ? "asked" : of.days.length ? "days" : "plan");
  const [days, setDays] = useState(of.days.length ? of.days : [...WEEK]);
  const [hour, setHour] = useState(of.hour ?? "07:00");
  const missing = by === "days" && (!days.length || !hour);
  const save = () => { if (!missing) onSave({ days: by === "days" ? days.toSorted((a, b) => a - b) : [], hour: by === "days" ? hour : null, asked: by === "asked" }); };
  return (
    <Dialog open title={WHEN.title(of.title)} onClose={onClose} actions={<><Button onClick={onClose}>{WHEN.cancel}</Button><Button variant="main" busy={busy} disabled={missing} onClick={save}>{WHEN.save}</Button></>}>
      <div className="nx-when">
        {fault && <Notice tone="danger">{fault}</Notice>}
        <RadioGroup label={WHEN.how} value={by} onChange={setBy} options={[{ value: "days", label: WHEN.days }, { value: "plan", label: WHEN.plan }, { value: "asked", label: WHEN.asked }]} />
        {by === "days" && (
          <>
            <fieldset>
              <legend>{WHEN.which}</legend>
              {WEEK.map((d) => <Checkbox key={d} label={DAYS[d]} checked={days.includes(d)} onChange={(e) => setDays(e.target.checked ? [...days, d] : days.filter((x) => x !== d))} />)}
            </fieldset>
            <Field label={WHEN.hour} hint={WHEN.hourHint}><TimeInput value={hour} onChange={(e) => setHour(e.target.value)} /></Field>
          </>
        )}
      </div>
    </Dialog>
  );
}
