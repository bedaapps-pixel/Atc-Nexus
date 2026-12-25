import { Badge, Button, Checkbox, DateInput, Empty, Failed, Field, FileUpload, Loading, Notice, NumberInput, Section, Status, Textarea, useHadi, useMedia, useToast, type Column } from "hadi-ui";
import { ArrowLeft, Copy, MailPlus } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { to } from "../addresses";
import { effectOf, keepRows, reply, sendReply, type Effect, type FoundLine, type Reply, type Row } from "../api/reply";
import { may } from "../api/session";
import { copy, useAct, useAnswer, useLoad, useSettled, useTold, useWhileSeen } from "../hooks";
import { Code, SmallTable, ToOrder, Waits, type PageProps } from "../parts";
import { usePress } from "../press";
import { quantity } from "../quantity";
import { ORDERS } from "../words";
import { also, DOUBT, REPLY, SAYS, TWO, UNREAD, UNREAD_ELSE } from "../words/reply";

/** What a mail or a file may weigh: the server's `BYTES_MOST`. */
const BYTES_MOST = 5 * 1024 * 1024;
const nameOf = (key: string) => key.slice(key.indexOf(":") + 1);

/** The reply of a supplier: the form that takes it, or with a key in the address what was read in it. */
export function ReplyView(p: PageProps) {
  const { key } = useParams();
  const [asked] = useSearchParams();
  return key ? <Opened key={key} of={key} {...p} /> : <Take supplier={asked.get("supplier") ?? ""} {...p} />;
}

function Head({ supplier, note, again }: { supplier: string; note?: string; again?: boolean }) {
  const go = useNavigate();
  return (
    <header className="nx-reply-head">
      <Button variant="quiet" icon={<ArrowLeft />} onClick={() => void go(to.supplier(supplier))}>{REPLY.back}</Button>
      <h1>{REPLY.title(nameOf(supplier))}</h1>
      {note && <span className="hd-note">{note}</span>}
      {again && <span className="hd-end"><Button icon={<MailPlus />} onClick={() => void go(to.reply({ supplier }))}>{REPLY.another}</Button></span>}
    </header>
  );
}

function Take({ supplier, onStop }: PageProps & { supplier: string }) {
  const go = useNavigate();
  const press = usePress();
  const { busy, fault, act } = useAct(onStop);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  if (!supplier)
    return (
      <div className="nx-scroll">
        <Empty title={REPLY.nobody.title} action={<Button variant="main" onClick={() => void go(to.procurement())}>Open Procurement</Button>}>{REPLY.nobody.means}</Empty>
      </div>
    );
  const [file] = files;
  const one = !!file !== !!text.trim();
  const send = () => {
    const of = file ?? text;
    void act(() => sendReply(press.keyOf([supplier, file ? [file.name, file.size, file.lastModified] : text]), supplier, of), (r) => go(to.reply({ key: r.key }), { replace: true }));
  };
  return (
    <div className="nx-scroll nx-reply">
      <Head supplier={supplier} />
      <form className="nx-reply-take" onSubmit={(e) => { e.preventDefault(); if (one) send(); }}>
        <Field label={REPLY.paste} hint={REPLY.pasteHint}><Textarea rows={14} dir="auto" value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <div>
          <FileUpload label={REPLY.file} files={files} onChange={(next) => setFiles(next.slice(-1))} accept=".eml,.txt,.pdf,.xlsx,.xls,.xlsb,.ods" maxBytes={BYTES_MOST} hint={REPLY.fileHint} />
        </div>
        <footer>
          {fault && <Notice tone="danger">{fault}</Notice>}
          <Button variant="main" type="submit" busy={busy} disabled={!one}>{REPLY.read}</Button>
          <span className="hd-note">{file && text.trim() ? REPLY.one : REPLY.hides}</span>
        </footer>
      </form>
    </div>
  );
}

function Opened({ of, plan, user, onStop }: PageProps & { of: string }) {
  const { format } = useHadi();
  const go = useNavigate();
  const loaded = useLoad(`reply ${of}`, () => reply(of), onStop);
  const [data, setKept] = useTold(loaded);
  const reads = data?.state === "waiting" || data?.state === "working";
  useWhileSeen(() => { if (!loaded.busy) loaded.again(); }, reads ? 2500 : data?.why === "off" ? 15_000 : null);
  if (!data) return <div className="nx-scroll nx-reply">{loaded.error && !loaded.busy ? <Failed title={REPLY.gone} onRetry={loaded.error.code === "gone" ? undefined : loaded.again}>{loaded.error.message}</Failed> : <Loading rows={10} />}</div>;
  return (
    <div className="nx-scroll nx-reply">
      <Head supplier={data.supplier} note={`${REPLY.came(data.source, data.by)}, ${format.time(data.at)}`} again={!reads} />
      {data.state === "done" ? (
        <Lines data={data} revision={plan.revision} mayKeep={may(user, "reasons")} mayPublish={user.mayPublish} onStop={onStop} onKept={setKept} onOther={loaded.again} />
      ) : (
        <div className="nx-reply-two">
          <Words data={data} />
          <section className="nx-pane" aria-live="polite">
            {reads ? (
              <><header><h2>{REPLY.reading}</h2></header><p className="hd-note">{REPLY.readingMeans}</p><Loading rows={5} /></>
            ) : (
              <Failed title={REPLY.failed}>{UNREAD[data.why] ?? UNREAD_ELSE}</Failed>
            )}
            {!reads && data.why !== "off" && <footer><Button onClick={() => void go(to.reply({ supplier: data.supplier }))}>{REPLY.retry}</Button></footer>}
          </section>
        </div>
      )}
    </div>
  );
}

/** The sentences as they came. Those that a line was read from are marked with its number. */
function Words({ data, marks = [], hot }: { data: Reply; marks?: number[]; hot?: number[] }) {
  return (
    <section className="nx-pane nx-reply-words">
      <header><h2>{REPLY.wrote}</h2></header>
      <div>
        {data.pieces.map((words, i) => {
          const mark = marks.indexOf(i + 1) + 1;
          return <p key={i} id={`said-${i + 1}`} dir="auto">{mark ? <mark data-hot={hot?.includes(i + 1) || undefined}>{words}<sup>{mark}</sup></mark> : words}</p>;
        })}
      </div>
      <footer className="hd-note">{[REPLY.hidden, data.older && REPLY.older, data.leftOut.length > 0 && REPLY.leftOut(data.leftOut)].filter(Boolean).join(" ")}</footer>
    </section>
  );
}

interface Mine {
  on: boolean;
  qty: number | null;
  day: string | null;
}
const begin = (f: FoundLine): Mine => ({ on: f.day !== null && f.qty !== null && f.doubt !== "delivery", qty: f.qty, day: f.day });
const whole = (r: Mine): r is { on: boolean; qty: number; day: string } => r.qty !== null && r.day !== null;

interface LinesProps {
  data: Reply;
  revision: number;
  mayKeep: boolean;
  mayPublish: boolean;
  onStop: PageProps["onStop"];
  onKept: (now: Reply) => void;
  /** Somebody else kept it meanwhile. */
  onOther: () => void;
}
function Lines({ data, revision, mayKeep, mayPublish, onStop, onKept, onOther }: LinesProps) {
  const { format } = useHadi();
  const toast = useToast();
  const [mine, setMine] = useState<ReadonlyMap<number, Mine>>(new Map());
  const as = (f: FoundLine) => mine.get(f.n) ?? begin(f);
  const [hot, setHot] = useState<number[]>([]);
  const { busy, fault, act } = useAct((e) => { if (e.code === "changed") onOther(); onStop(e); });
  const change = (f: FoundLine, next: Partial<Mine>) => setMine(new Map(mine).set(f.n, { ...as(f), ...next }));
  const marks = [...new Set(data.found.flatMap((f) => f.sentences))].sort((a, b) => a - b);

  const chosen = data.found.flatMap((f) => {
    const r = as(f);
    return data.kept ? (f.kept ? [{ f, qty: f.kept.qty, day: f.kept.day }] : []) : r.on && whole(r) ? [{ f, qty: r.qty, day: r.day }] : [];
  });
  const rows: Row[] = chosen.map(({ f, qty, day }) => ({ n: f.n, qty, day }));
  const open = !data.kept && data.found.some((f) => ((r) => r.on && !whole(r))(as(f)));
  const keep = () => act(() => keepRows(data.key, revision, rows), (r) => { onKept(r); toast(REPLY.done(rows.length)); });
  const copyDays = async () => {
    const table = [REPLY.heads, ...chosen.map(({ f, qty, day }) => [f.po || f.transfer, f.code, String(qty), f.uom, day])];
    toast((await copy(table.map((cells) => cells.join("\t")).join("\n"))) ? REPLY.copied : REPLY.refused);
  };
  return (
    <>
      <div className="nx-reply-two">
        <Words data={data} marks={marks} hot={hot} />
        <section className="nx-pane nx-reply-lines">
          <header><h2>{REPLY.lines}</h2>{!data.kept && data.found.length > 0 && <span className="hd-note">{REPLY.linesNote}</span>}</header>
          {data.found.length === 0 ? (
            <Empty title={REPLY.none.title}>{REPLY.none.means}</Empty>
          ) : (
            <table className="hd-table hd-table-auto">
              <thead><tr>{Object.entries(REPLY.columns).map(([id, says]) => <th key={id} scope="col" data-id={id}>{says}</th>)}</tr></thead>
              <tbody>
                {data.found.map((f) => {
                  const r = as(f);
                  const says = SAYS[f.says];
                  return (
                    <tr key={f.n} data-none={(data.kept ? !f.kept : !r.on) || undefined} onMouseEnter={() => setHot(f.sentences)} onMouseLeave={() => setHot([])}>
                      <td data-id="keep">
                        {data.kept ? <Badge tone={f.kept ? "success" : "neutral"}>{f.kept ? REPLY.kept : REPLY.notKept}</Badge> : <Checkbox label={<span className="hd-sr">{REPLY.tick(f)}</span>} checked={r.on} onChange={(e) => change(f, { on: e.target.checked })} />}
                      </td>
                      <td data-id="from">
                        {f.sentences.map((s) => <button key={s} type="button" className="nx-from" aria-label={REPLY.sentence(marks.indexOf(s) + 1)} onFocus={() => setHot([s])} onBlur={() => setHot([])} onClick={() => document.getElementById(`said-${s}`)?.scrollIntoView({ block: "center", behavior: "smooth" })}>{marks.indexOf(s) + 1}</button>)}
                      </td>
                      <td data-id="material"><b><Code>{f.code}</Code></b><small>{f.name}</small>{!data.kept && f.doubt === "delivery" && <Status tone="warning">{DOUBT.delivery}</Status>}</td>
                      <td data-id="po">{f.po || f.transfer}</td>
                      <td data-id="qty">
                        {data.kept ? <b>{f.kept || f.qty !== null ? `${quantity(f.kept?.qty ?? f.qty)} ${f.uom}` : "—"}</b> : <NumberInput aria-label={REPLY.qtyOf(f)} value={r.qty} unit={f.uom} onChange={(qty) => change(f, { qty })} />}
                        <small>{REPLY.of(f)}</small>
                      </td>
                      <td data-id="due">{format.date(f.due)}</td>
                      <td data-id="day">
                        {data.kept ? <b>{f.kept || f.day ? format.date(f.kept?.day ?? f.day) : "—"}</b> : <DateInput label={REPLY.dayOf(f)} value={r.day} onChange={(day) => change(f, { day, on: day !== null && r.qty !== null })} />}
                        {!data.kept && f.either.length > 0 && !r.day && <Two days={f.either} onChoose={(day) => change(f, { day, on: r.qty !== null })} />}
                        {!r.day && says && !f.kept && <Status tone={says.tone}>{says.label}</Status>}
                        {!data.kept && ((f.doubt === "day" && !r.day) || (f.doubt === "quantity" && r.qty === null)) && <Status tone="warning">{DOUBT[f.doubt]}</Status>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {data.found.length > 0 && (
            <footer>
              {fault && <Notice tone="danger">{fault}</Notice>}
              {!data.kept && mayKeep && <Button variant="main" busy={busy} disabled={!rows.length || open} onClick={() => void keep()}>{REPLY.keep(rows.length)}</Button>}
              <Button icon={<Copy />} disabled={!rows.length || open} onClick={() => void copyDays()}>{REPLY.copy}</Button>
              <span className="hd-note">{open ? REPLY.fill : <>{data.kept && `${REPLY.keptBy(data.kept.by, format.time(data.kept.at))} `}{REPLY.means}</>}</span>
            </footer>
          )}
        </section>
      </div>
      {data.found.length > 0 && <Helps of={data.key} revision={revision} kept={!!data.kept} rows={rows} mayPublish={mayPublish} onStop={onStop} />}
    </>
  );
}

/** Figures that are two days, such as 3/2: the person who knows the supplier says which. */
function Two({ days, onChoose }: { days: string[]; onChoose: (day: string) => void }) {
  const { format } = useHadi();
  return (
    <span className="nx-reply-which">
      <Status tone="warning">{TWO}</Status>
      {days.map((d) => <Button key={d} onClick={() => onChoose(d)}>{format.date(d)}</Button>)}
    </span>
  );
}

/** Not every digit that is typed is asked about. */
const STILL_FOR = 500;
/** Which orders would get a day to start if the supplier kept these days. It is worked out and written nowhere. */
function Helps({ of, revision, kept, rows, mayPublish, onStop }: { of: string; revision: number; kept: boolean; rows: Row[]; mayPublish: boolean; onStop: PageProps["onStop"] }) {
  const { format } = useHadi();
  const phone = useMedia("(max-width: 640px)");
  const asks = useSettled(JSON.stringify(rows), STILL_FOR);
  const { data, error, busy, waits, again } = useAnswer(asks === "[]" ? null : `${of} ${revision} ${kept} ${asks}`, () => effectOf(of, revision, JSON.parse(asks) as Row[]), onStop);
  type Order = Effect["gets"][number];
  const columns: Column<Order>[] = [
    { id: "order", header: REPLY.orders.order, value: (o) => o.sec || o.ref, cell: (o) => <ToOrder of={o} />, width: 170, pinned: !phone },
    { id: "product", header: REPLY.orders.product, value: (o) => o.product, width: 300 },
    { id: "waits", header: REPLY.orders.waits, value: (o) => o.waited.join(", "), width: 200 },
    { id: "start", header: REPLY.orders.start, value: (o) => o.start, kind: "date", width: 130 },
    { id: "ready", header: REPLY.orders.ready, value: (o) => o.ready, kind: "date", cell: (o) => <b>{format.date(o.ready)}</b>, width: 130 },
    { id: "state", header: REPLY.orders.state, value: (o) => (o.onTime ? REPLY.onDay : REPLY.later), cell: (o) => <Status tone={o.onTime ? "success" : "warning"}>{o.onTime ? REPLY.onDay : REPLY.later}</Status>, width: 180 },
  ];
  return (
    <section className="nx-pane" aria-busy={busy || undefined}>
      {asks === "[]" ? (
        <p className="hd-note">{REPLY.effectNone}</p>
      ) : waits ? (
        <Waits of={waits} mayPublish={mayPublish} />
      ) : error && !busy ? (
        <Failed title={REPLY.effectFailed} onRetry={again}>{error.message}</Failed>
      ) : !data ? (
        <Loading rows={4} />
      ) : !data.rows ? (
        <p className="hd-note">{REPLY.effectOver}</p>
      ) : (
        <Section title={REPLY.effect(data.gets.length)} note={also(data)}>
          {data.gets.length > 0 && <SmallTable label={REPLY.effect(data.gets.length)} columns={columns.map((c) => ({ ...c, filterable: false }))} rows={data.gets} rowKey={(o) => String(o.n)} noun={ORDERS} pageSize={25} />}
        </Section>
      )}
    </section>
  );
}
