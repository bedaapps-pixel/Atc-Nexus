/** My dashboard (T132), the third view of the first page: what a person put there, arranged as they want it, with slicers over all of it; or that of a colleague who shows it. */
import { ArrowUp, Check, LayoutGrid, Plus, Share2, Sparkles, Undo2, X } from "lucide-react";
import { Button, Empty, Failed, IconButton, Loading, Menu, Notice, Popover, useConfirm, useHadi, useToast } from "hadi-ui";
import { use, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { weeks as readWeeks, type Board } from "../api/board";
import { ApiError } from "../api/call";
import { look, theirs as readTheirs, type Look, type Mine, type Picked, type Reach, type Shown } from "../api/dashboard";
import type { Overview } from "../api/overview";
import { person } from "../api/session";
import { belowOf, pieceOf, startsFrom, type Known, type Piece } from "../cards";
import { Chooser } from "../Chooser";
import { add, cardsOf, CARDS_MOST, change, heighten, highOf, SLICERS, step, takeOff, wider, type Card, type Kind, type Row, type Slicer } from "../dashboard";
import { useAct, useLoad, useRoom, Written, type Loaded, type useView } from "../hooks";
import { readKept, useKeeping } from "../keeping";
import { OpenAsk } from "../ask";
import { isOn } from "../switches";
import { joined, partsOf } from "../several";
import { MINE, NO_START, READY, SHARE, SLICE, SLICER, THEIRS } from "../words/dashboard";
import { DashboardCard, type Doing } from "./DashboardCard";
import { DashboardRows } from "./DashboardRows";
import { usePeople } from "./GiveTask";
import { Thumb } from "./Thumb";
import "../dashboard.css";

interface Props {
  plan: number;
  reach: Reach;
  data: Overview;
  board: Loaded<Board>;
  /** A card is drawn of the board, so it has to be read. */
  onBoard: () => void;
  /** Which months, in words. */
  note: string;
  view: ReturnType<typeof useView>;
  onStop: (e: ApiError) => void;
}
/** Narrower than this the cards stand under each other: a phone, or the page beside Ask AI. */
const NARROW = 720;
/** In the address: the choices of each slicer. */
const nameOf = (id: Slicer) => `by-${id}`;
const GALLERY = Object.keys(READY);

/** Null: this person does not have Ask AI, or it puts nothing here. */
const useAsks = () => { const from = use(OpenAsk); return isOn("adds") ? from : null; };

export function MyDashboard(props: Props) {
  const { view, onStop } = props;
  const asks = useAsks();
  const whose = Number(view.get("of")) || null;
  // Read again when Ask AI is done: it may have put something here, or taken it off.
  const read = useLoad(`dashboard ${!!asks?.busy} ${asks?.ended}`, readKept, onStop);
  const keeping = useKeeping(read.data, onStop);
  const [confirm, dialog] = useConfirm();
  if (!keeping.mine) return <div className="nx-scroll">{read.error && !read.busy ? <Failed title={MINE.failed} onRetry={read.again}>{read.error.message}</Failed> : <Loading rows={12} />}</div>;
  const of = (id: number | null) => view.set({ of: id ? String(id) : null, ...Object.fromEntries(SLICERS.map((x) => [nameOf(x), null])) });
  const others = <Whose of={keeping.mine} whose={whose} onChange={of} />;
  const copy = async (rows: Row[], slicers: Slicer[], name: string) => {
    if (keeping.rows.length && !(await confirm({ title: THEIRS.asks, body: THEIRS.asksMeans(name), confirm: THEIRS.replace }))) return;
    keeping.change({ rows, slicers });
    of(null);
  };
  return whose ? <><Theirs key={whose} {...props} whose={whose} others={others} onCopy={(...what) => void copy(...what)} />{dialog}</> : <Own {...props} keeping={keeping} others={others} />;
}

/** Nobody else: nothing to choose. */
function Whose({ of, whose, onChange }: { of: Mine; whose: number | null; onChange: (id: number | null) => void }) {
  if (!of.others.length && !whose) return null;
  return <Chooser label={THEIRS.whose} value={whose ? String(whose) : ""} onChange={(v) => onChange(Number(v) || null)} options={[{ value: "", label: MINE.view }, ...of.others.map((x) => ({ value: String(x.id), label: THEIRS.of(x.fullName) }))]} />;
}

function Theirs({ whose, others, onCopy, ...props }: Props & { whose: number; others: ReactNode; onCopy: (rows: Row[], slicers: Slicer[], name: string) => void }) {
  const { data, error, busy, again } = useLoad(`dashboard of ${whose}`, () => readTheirs(whose), props.onStop);
  const { slices, shown, known, answer } = useFigures(props, data?.rows ?? [], data?.slicers ?? []);
  const { box, small } = useNarrow();
  return (
    <div className="nx-mine" ref={box} data-small={small || undefined} tabIndex={-1}>
      <div className="nx-mine-top">
        {others}
        <p className="hd-note">{data && THEIRS.looks(data.by.fullName)}</p>
        {!!data?.rows.length && <span className="nx-mine-acts"><Button icon={<Plus />} onClick={() => onCopy(data.rows, data.slicers, data.by.fullName)}>{THEIRS.copy}</Button></span>}
      </div>
      {error && !busy ? <Failed title={THEIRS.failed} onRetry={again}>{error.message}</Failed> : !data ? <Loading rows={10} /> : !data.rows.length ? <Empty title={THEIRS.none} /> : (
        <>
          <Slicers of={data.slicers} {...slices} />
          <Fault of={answer} />
          <Cards plan={props.plan} rows={data.rows} arrange={false} small={small} known={known} shown={shown} old={answer.old} unread={answer.unread} />
        </>
      )}
    </div>
  );
}

function Own({ keeping, others, ...props }: Props & { keeping: ReturnType<typeof useKeeping>; others: ReactNode }) {
  const { note, plan, reach } = props;
  const asks = useAsks();
  const { rows, slicers, undo, fault, mine } = keeping;
  const toast = useToast();
  const [arrange, setArrange] = useState(false);
  const [fresh, setFresh] = useState("");
  const { box, small } = useNarrow();
  const { slices, shown, known, answer } = useFigures(props, rows, slicers);
  const empty = !rows.length;
  const there = useMemo(() => new Set(cardsOf(rows).map((c) => c.of)), [rows]);
  const wanted = GALLERY.filter((of) => !there.has(of));
  // Once they were seen they stay read, so that Arrange opens on them.
  const [seen, setSeen] = useState(false);
  if (!seen && (empty || arrange)) setSeen(true);
  const pictures = useLoad(seen ? `${plan} ${saidOf(reach)} gallery` : null, (signal) => looked(signal, () => look(plan, reach, { cards: GALLERY.map((of) => ({ of, kind: READY[of]!.kind })), brief: true }, signal)), props.onStop);
  const put = (of: string) => {
    if (cardsOf(rows).length >= CARDS_MOST) return toast(MINE.full);
    const id = crypto.randomUUID().slice(0, 8);
    const next = add(rows, { id, of, kind: READY[of]!.kind, title: "" });
    if (next === rows) return toast(MINE.fullRows);
    keeping.change({ rows: next });
    setFresh(id);
    setFocus(id);
  };
  // The button that was pressed goes with the card: the keyboard goes on from the card that came, or from the one that stands there now.
  const [focus, setFocus] = useState("");
  useEffect(() => {
    if (!focus) return;
    const wait = setTimeout(() => {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost) box.current?.querySelector<HTMLElement>(`[data-card="${focus}"]`)?.focus({ preventScroll: true });
      setFocus("");
    }, 60);
    return () => clearTimeout(wait);
  }, [focus, box]);
  useEffect(() => {
    if (!fresh) return;
    box.current?.querySelector(`[data-card="${fresh}"]`)?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    const end = setTimeout(() => setFresh(""), 2500);
    return () => clearTimeout(end);
  }, [fresh, box]);
  const slice = (id: Slicer, on: boolean) => {
    if (!on) slices.onPick(id, "");
    keeping.change({ slicers: on ? [...slicers, id] : slicers.filter((x) => x !== id) });
  };
  const doing = (c: Card, row: number): Doing => ({
    turn: (kind) => keeping.change({ rows: change(rows, c.id, { kind }) }),
    step: (by) => keeping.change({ rows: step(rows, c.id, by) }),
    ...(!small && rows[row]!.cards.length > 1 && { wider: (by) => keeping.change({ rows: wider(rows, c.id, by) }) }),
    ...(!small && { higher: (by) => keeping.change({ rows: heighten(rows, row, highOf(rows[row]!) + by * 40) }) }),
    off: () => {
      const all = cardsOf(rows);
      const at = all.indexOf(c);
      keeping.change({ rows: takeOff(rows, c.id) });
      setFocus((all[at + 1] ?? all[at - 1])?.id ?? "");
    },
  });
  const gallery = <Gallery of={wanted} pictures={pictures} known={known} low={!empty} onPut={put} />;
  const back = undo && <Button variant="quiet" icon={<Undo2 />} onClick={undo}>{MINE.undo}</Button>;
  const failed = fault && <Notice tone="danger" action={<Button variant="quiet" onClick={keeping.again}>{MINE.again}</Button>}>{fault}<i hidden data-unsaved /></Notice>; // what was changed stands nowhere else (newest.ts)
  // Taken off to the last card, it is still shown to whoever it was shown to, until that is taken back.
  const sharing = (!empty || mine!.shownTo.length > 0) && <Sharing of={mine!} onShare={keeping.share} onStop={props.onStop} />;
  if (empty)
    return (
      <div className="nx-mine nx-mine-empty" ref={box} data-small={small || undefined}>
        {(others || back || sharing) && <div className="nx-mine-top">{others}<p /><span className="nx-mine-acts">{back}{sharing}</span></div>}
        {failed}
        {asks ? <Ask onAsk={asks.ask} /> : !sharing && <p className="hd-note">{MINE.only}</p>}
        <h2>{asks ? MINE.or : MINE.start}</h2>
        {gallery}
      </div>
    );
  return (
    <div className="nx-mine" ref={box} data-small={small || undefined} data-arrange={arrange || undefined}>
      <div className="nx-mine-top">
        {!arrange && others}
        <p className="hd-note">{arrange ? (small ? MINE.howSmall : MINE.how) : note}</p>
        <span className="nx-mine-acts">
          {back}
          {arrange ? (
            <Button variant="main" icon={<Check />} onClick={() => setArrange(false)}>{MINE.done}</Button>
          ) : (
            <>
              {sharing}
              <Button icon={<LayoutGrid />} onClick={() => setArrange(true)}>{MINE.arrange}</Button>
              {asks && <Button icon={<Sparkles />} onClick={() => asks.ask()}>{MINE.ask}</Button>}
            </>
          )}
        </span>
      </div>
      {failed}
      {(slicers.length > 0 || arrange) && <Slicers of={slicers} {...slices} onSlice={arrange ? slice : undefined} />}
      <Fault of={answer} />
      <Cards plan={plan} rows={rows} arrange={arrange} small={small} known={known} shown={shown} old={answer.old} unread={answer.unread} fresh={fresh} doing={doing} onChange={(next, sure) => keeping.change({ rows: next }, sure)} />
      {arrange && wanted.length > 0 && <><h2>{MINE.another}</h2>{gallery}</>}
    </div>
  );
}

function useNarrow() {
  const box = useRef<HTMLDivElement>(null);
  const { w } = useRoom(box, { w: window.innerWidth, h: 0 });
  return { box, small: w < NARROW };
}

// ------------------------------------------------------------------ the figures

const saidOf = ({ orders, materials }: Reach) => `${orders} ${materials}`;
interface Answer { shown: Map<string, Shown>; choices: Look["choices"]; key: string }
/** So long after a tick in a slicer the next one may still come. */
const TICKS = 350;
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((on, off) => {
    const end = setTimeout(on, ms);
    signal.addEventListener("abort", () => { clearTimeout(end); off(signal.reason as Error); });
  });
/** What was asked before is still worked out: the server takes one look of a person at a time. */
const looked = async (signal: AbortSignal, ask: () => Promise<Look>, tries = 4): Promise<Look> => {
  try {
    return await ask();
  } catch (e) {
    if (!(e instanceof ApiError) || e.code !== "wait" || !tries) throw e;
    await pause(1000, signal);
    return looked(signal, ask, tries - 1);
  }
};
/** A chart is asked for once, however it is drawn. */
const drawnAs = (kind: Kind): Kind => (kind === "figure" || kind === "list" ? kind : "bars");
const askedBy = ({ of, kind }: Card) => JSON.stringify([of, drawnAs(kind)]);

/**
 * What the cards show, under the slicers of the address. A slicer that is not on this dashboard chooses nothing. What
 * was answered is kept while the plan, the months and the choices are the same: a card that is put on, turned or
 * brought back asks for itself alone.
 */
function useFigures({ plan, reach, view, data, board, onBoard, onStop }: Props, rows: Row[], slicers: Slicer[]) {
  const { format } = useHadi();
  const said = SLICERS.map((id) => (slicers.includes(id) ? view.get(nameOf(id)) : "")).join("\n");
  const picked = useMemo((): Picked => Object.fromEntries(said.split("\n").flatMap((v, i) => (v ? [[SLICERS[i]!, partsOf(v)]] : []))), [said]);
  const cards = cardsOf(rows);
  const base = `${plan} ${use(Written)} ${saidOf(reach)}`;
  const key = `${base} ${said}`;
  const kept = useRef<{ base: string; choices: Look["choices"]; key: string; shown: Answer["shown"] }>({ base: "", choices: {}, key: "", shown: new Map() });
  const answer = useLoad(cards.length ? `${key} ${[...new Set(cards.map(askedBy))].toSorted().join()} ${slicers.toSorted().join()}` : null, async (signal): Promise<Answer> => {
    const now = kept.current;
    if (now.key && now.key !== key && now.base === base) await pause(TICKS, signal);
    // What was refused is asked again with every change: less may stand there now, or nobody else is in the way.
    const there = now.key === key ? new Map([...now.shown].filter(([, x]) => !("refused" in x))) : new Map<string, Shown>();
    const choices = now.base === base ? now.choices : {};
    const [missing, over] = [[...new Map(cards.map((c) => [askedBy(c), c])).entries()].filter(([name]) => !there.has(name)), slicers.filter((id) => !choices[id])];
    const got = missing.length || over.length ? await looked(signal, () => look(plan, reach, { cards: missing.map(([, { of, kind }]) => ({ of, kind: drawnAs(kind) })), slicers: picked, over }, signal)) : { cards: [], choices: {} };
    kept.current = { base, key, choices: { ...choices, ...got.choices }, shown: new Map([...there, ...missing.map(([name], i) => [name, got.cards[i]!] as const)]) };
    return kept.current;
  }, onStop);
  const read = useEffectEvent(onBoard);
  const flows = cards.some((c) => c.of === "flow" || c.of === "answers");
  useEffect(() => { if (flows) read(); }, [flows]);
  const needs = !cards.length || cards.some((c) => c.of === "below");
  const come = useLoad(needs ? `${plan} ${reach.orders} weeks` : null, () => readWeeks(plan, reach.orders), onStop);
  // What was read for other months or another plan goes when the right one could not be read: the card says so and asks again. A plan that is not the newest any more is read again by the frame.
  const source = <T,>({ data, error, busy, old, again }: Loaded<T>) => ({ data: old && error && error.code !== "stale" ? null : data, failed: error && !busy ? { words: error.message, again } : undefined });
  // What stands there was asked with other choices, or of other months: it stays while the right ones are on their way, and no longer.
  const other = !!answer.data && answer.data.key !== key;
  const near: Known["near"] = {
    starts: {
      of: key,
      waits: other,
      read: async (at, signal) => {
        const near = { from: at.first.slice(0, 7), months: at.months, by: at.by };
        const said = await looked(signal, () => look(plan, reach, { cards: [{ of: "starts", kind: "bars" }], slicers: picked, near }, signal));
        const chart = startsFrom(said.cards[0], at, format);
        if (!chart) throw new ApiError("fault", MINE.figures);
        return chart;
      },
    },
    // No slicer touches it.
    below: { of: base, waits: come.old, read: async (at) => belowOf(await readWeeks(plan, reach.orders, at.first.slice(0, 7)), at.by, format) },
  };
  const known: Known = { months: reach.orders, materials: reach.materials, cutoff: data.cutoff, picked, format, overview: data, board: source(board), weeks: source(come), again: answer.again, onStop, near };
  return {
    known,
    shown: (c: Card) => (other && !answer.busy ? undefined : answer.data?.shown.get(askedBy(c))),
    answer: { ...answer, old: answer.busy && other, unread: !answer.busy && !!answer.error && answer.error.code !== "stale" },
    slices: {
      picked,
      on: Object.keys(picked).length > 0,
      choices: answer.data?.choices,
      onPick: (id: Slicer, value: string) => view.set({ [nameOf(id)]: value || null }),
      onClear: () => view.set(Object.fromEntries(SLICERS.map((id) => [nameOf(id), null]))),
    },
  };
}
/** Read of another plan by now: the frame reads it, and all of this follows. */
const Fault = ({ of: { error, busy, again } }: { of: Loaded<Answer> }) =>
  error && !busy && error.code !== "stale" ? <Notice tone="danger" action={<Button variant="quiet" onClick={again}>{MINE.again}</Button>}>{MINE.figures}. {error.message}</Notice> : null;

interface CardsProps {
  plan: number;
  rows: Row[];
  arrange: boolean;
  small: boolean;
  known: Known;
  shown: (c: Card) => Shown | undefined;
  /** The figures of other choices stand there, until those that were asked for come. */
  old: boolean;
  /** They did not come. */
  unread: boolean;
  fresh?: string;
  doing?: (c: Card, row: number) => Doing;
  onChange?: (rows: Row[], sure: boolean) => void;
}
function Cards({ plan, rows, arrange, small, known, shown, old, unread, fresh, doing, onChange }: CardsProps) {
  const pieces = new Map<string, Piece>(cardsOf(rows).map((c) => [c.id, pieceOf(c, shown(c), known)]));
  return (
    <DashboardRows
      rows={rows}
      arrange={arrange}
      small={small}
      titleOf={(c) => pieces.get(c.id)!.title}
      onChange={onChange ?? (() => undefined)}
      card={(c, row, drawn) => <DashboardCard of={c} piece={pieces.get(c.id)!} plan={plan} known={known} old={old} unread={unread} doing={doing?.(c, row)} arrange={arrange} small={small} fresh={fresh === c.id} {...drawn} />}
    />
  );
}

// ------------------------------------------------------------------ over the cards

interface SlicersProps {
  of: Slicer[];
  picked: Picked;
  on: boolean;
  choices?: Look["choices"];
  onPick: (id: Slicer, value: string) => void;
  onClear: () => void;
  /** Puts one on or takes it off. Left out: they are only used. */
  onSlice?: (id: Slicer, on: boolean) => void;
}
function Slicers({ of, picked, on, choices, onPick, onClear, onSlice }: SlicersProps) {
  const { format } = useHadi();
  const rest = SLICERS.filter((id) => !of.includes(id));
  if (!of.length && !onSlice) return null;
  const label = (id: Slicer, v: string) => (id !== "month" ? v : v === "none" ? NO_START : format.month(`${v}-01`));
  return (
    <div className="nx-slicers" role="group" aria-label={SLICE.label}>
      {of.map((id) => {
        // What was chosen stays there to be taken off, also when these months have it no more.
        const all = [...new Set([...(choices?.[id] ?? []), ...(picked[id] ?? [])])];
        return (
          <span key={id} className="nx-slicer">
            <small aria-hidden>{SLICER[id].label}</small>
            <span>
              <Chooser label={SLICER[id].label} all={SLICER[id].all} several={SLICER[id].several} value={joined(picked[id] ?? [])} onChange={(v) => onPick(id, v)} options={all.map((v) => ({ value: v, label: label(id, v) }))} />
              {onSlice && <IconButton label={SLICE.off(SLICER[id].label)} icon={<X />} onClick={() => onSlice(id, false)} />}
            </span>
          </span>
        );
      })}
      {onSlice && rest.length > 0 && <Menu trigger={<Button variant="quiet" icon={<Plus />}>{SLICE.add}</Button>} items={rest.map((id) => ({ label: SLICER[id].label, onSelect: () => onSlice(id, true) }))} />}
      {on && <Button variant="quiet" onClick={onClear}>{SLICE.clear}</Button>}
    </div>
  );
}

/** Who may look at it. A tick counts at once; whoever gets it hears of it in their notices. */
interface SharingProps { of: Mine; onShare: (who: number[]) => Promise<void>; onStop: (e: ApiError) => void }
function Sharing(props: SharingProps) {
  const { of } = props;
  return (
    <Popover label={SHARE.title} align="end" trigger={<Button icon={<Share2 />}>{of.shownTo.length ? SHARE.with(of.shownTo.length) : SHARE.press}</Button>}>
      <Names {...props} />
    </Popover>
  );
}
function Names({ of, onShare, onStop }: SharingProps) {
  const { data, error, busy: reading, again } = usePeople(onStop);
  const { busy, fault, act } = useAct(onStop);
  const others = data?.filter((x) => x.id !== person());
  const tick = (id: number) => act(() => onShare(of.shownTo.includes(id) ? of.shownTo.filter((x) => x !== id) : [...of.shownTo, id]));
  return (
    <div className="nx-share">
      <h2>{SHARE.title}</h2>
      <p className="hd-note">{SHARE.means}</p>
      {error && !reading ? <Failed title={SHARE.failed} onRetry={again}>{error.message}</Failed> : !others ? <Loading rows={4} /> : !others.length ? <p>{SHARE.nobody}</p> : (
        <ul aria-busy={busy}>
          {others.map((x) => (
            <li key={x.id}><label><input type="checkbox" checked={of.shownTo.includes(x.id)} disabled={busy} onChange={() => void tick(x.id)} /><span>{x.fullName}</span><small className="hd-note">{x.position}</small></label></li>
          ))}
        </ul>
      )}
      {fault && <p role="alert" className="hd-error">{fault}</p>}
    </div>
  );
}

function Ask({ onAsk }: { onAsk: (question?: string) => void }) {
  const [text, setText] = useState("");
  const send = () => {
    if (!text.trim()) return;
    onAsk(text.trim());
    setText("");
  };
  return (
    <section className="nx-mine-ask">
      <div>
        <h1>{MINE.begin}</h1>
        <p className="hd-note">{MINE.begins}</p>
      </div>
      <div className="nx-mine-box">
        <textarea rows={2} dir="auto" value={text} aria-label={MINE.box} placeholder={MINE.such} maxLength={2000} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
        <div>
          {MINE.examples.map((q) => <button key={q} type="button" dir="auto" onClick={() => onAsk(q)}>{q}</button>)}
          <IconButton label={MINE.send} icon={<ArrowUp />} onClick={send} disabled={!text.trim()} />
        </div>
      </div>
    </section>
  );
}

/** The ready cards, each as it would stand there: with the figures of today. */
function Gallery({ of, pictures: { data, error, busy, again }, known, low, onPut }: { of: string[]; pictures: Loaded<Look>; known: Known; low: boolean; onPut: (of: string) => void }) {
  if (error && !busy && !data) return <Failed title={MINE.figures} onRetry={again}>{error.message}</Failed>;
  const list = (names: string[], figures = false) => names.length > 0 && (
    <ul className="nx-gallery" data-low={low || undefined} data-figures={figures || undefined} style={{ "--beside": Math.ceil(names.length / Math.ceil(names.length / 6)) } as CSSProperties}>
      {names.map((name) => {
        const { title, about, kind } = READY[name]!;
        // Of the flow the picture has its shape alone.
        const piece = pieceOf({ of: name, title: "" }, name === "flow" ? undefined : data?.cards[GALLERY.indexOf(name)], { ...known, picked: {} });
        return (
          <li key={name}>
            <button type="button" onClick={() => onPut(name)}>
              <span className="hd-sr">{MINE.put} </span>
              <Thumb name={name} of={piece} kind={kind} />
              <span><b>{title}</b> <small className="hd-note">{about}</small></span>
              <Plus aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
  if (low) return list(of);
  const figure = (name: string) => READY[name]!.kind === "figure";
  return <>{list(of.filter((x) => !figure(x)))}{list(of.filter(figure), true)}</>;
}
