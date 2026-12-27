/** What stands beside an order or a material on every page (R071 to R073): the sign that it stands otherwise than in the plan before, the star, and the notes of the team. */
import { ArrowDown, ArrowUp, MessageSquareText, Plus, Star } from "lucide-react";
import { Button, Comments, Failed, IconButton, Notice, Section, Tooltip, useConfirm, useHadi, useMedia, useToast, type Column } from "hadi-ui";
import { createContext, use, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { photoOf } from "./api/accounts";
import { ApiError, forget } from "./api/call";
import { follow, marks as ask, remark, remarks, takeBack, type Change, type LastNote, type MarkKind, type Marks as Said, type What } from "./api/marks";
import { Chooser } from "./Chooser";
import { useAct, useLoad, useWhileSeen } from "./hooks";
import { usePress } from "./press";
import type { Months } from "./range";
import { known, partsOf } from "./several";
import { MARKS, NOTES, STAR, changeSaid, footSaid, stateSaid, type Mark } from "./words/marks";

/** What the frame lends to every page. Null: the marks are not released, or there is no plan. */
export const MarksHere = createContext<Here | null>(null);
interface Here {
  revision: number;
  /** Whether the person may write notes: whoever may write reasons. */
  mayWrite: boolean;
  onStop: (e: ApiError) => void;
}

// ------------------------------------------------------------------ what a press changes, the same for the list and the panel beside it

interface Own {
  follows: ReadonlySet<string>;
  notes: Readonly<Record<string, LastNote>>;
}
const NOTHING: Own = { follows: new Set(), notes: {} };
let own: Record<MarkKind, Own> = { order: NOTHING, material: NOTHING };
/** How often something was changed here, and at which turn a star was. An answer that was asked for before is older than what stands here. */
let turn = 0;
let starred = 0;
/** The stars go to the server one after the other, so the last press is the last word there too. */
let sending: Promise<unknown> = Promise.resolve();
/** Goes up with every sign-out: what the one before pressed is not sent under the name of the next, and changes nothing here. */
let person = 0;
const watching = new Set<() => void>();
const watch = (told: () => void) => (watching.add(told), () => void watching.delete(told));
function put(kind: MarkKind, change: Partial<Own>): void {
  own = { ...own, [kind]: { ...own[kind], ...change } };
  for (const told of watching) told();
}
/** What was read of the notes of one thing, and when: an answer about all of them that was asked for before does not know it. */
let heard: { turn: number; kind: MarkKind; key: string; note?: LastNote }[] = [];
const withNote = (notes: Own["notes"], key: string, note?: LastNote) => {
  if (note) return { ...notes, [key]: note };
  return Object.fromEntries(Object.entries(notes).filter(([k]) => k !== key));
};
/** An answer about everything of one kind, asked for at the turn `at`. */
function arrived(kind: MarkKind, at: number, said: Said): void {
  const notes = heard.filter((h) => h.kind === kind && h.turn > at).reduce((now, h) => withNote(now, h.key, h.note), said.notes as Own["notes"]);
  put(kind, { notes, ...(starred <= at && { follows: new Set(said.follows) }) });
}
/** Nothing of a person stays after a sign-out. */
export function forgetMarks(): void {
  starred = ++turn;
  person++;
  sending = Promise.resolve();
  heard = [];
  own = { order: NOTHING, material: NOTHING };
}

async function star(kind: MarkKind, keys: string[], on: boolean): Promise<void> {
  const [who, before] = [person, own[kind].follows];
  const now = new Set(before);
  for (const key of keys) if (on) now.add(key); else now.delete(key);
  const mine = (starred = ++turn);
  forget("/api/marks");
  put(kind, { follows: now });
  const sent = sending.then(() => (who === person ? follow(kind, keys, on) : { follows: [] }));
  sending = sent.catch(() => undefined);
  try {
    const { follows } = await sent;
    if (who !== person) return;
    forget("/api/marks");
    // An answer that was asked for before this one was written may come after it, and may have come already.
    if (mine !== starred) return;
    starred = ++turn;
    const there = own[kind].follows;
    if (follows.length !== there.size || !follows.every((key) => there.has(key))) put(kind, { follows: new Set(follows) });
  } catch (e) {
    if (who !== person) return;
    // Only what this press changed goes back: others may have come since.
    const back = new Set(own[kind].follows);
    for (const key of keys) if (before.has(key)) back.add(key); else back.delete(key);
    starred = ++turn;
    forget("/api/marks");
    put(kind, { follows: back });
    throw e;
  }
}
/** Every note of one thing was read, and `last` is what its row says of them. */
function noted(kind: MarkKind, key: string, last: LastNote | null): void {
  const note = last ?? undefined;
  heard = [...heard.filter((h) => h.kind !== kind || h.key !== key), { turn: ++turn, kind, key, note }];
  if (JSON.stringify(own[kind].notes[key]) === JSON.stringify(note)) return;
  forget("/api/marks");
  put(kind, { notes: withNote(own[kind].notes, key, note) });
}

// ------------------------------------------------------------------ for a page

export interface Marks {
  kind: MarkKind;
  /** Nothing is known yet: neither a star nor a filter says anything. */
  busy: boolean;
  /** Why they could not be read. */
  fault: string;
  said: Said | null;
  changeOf: (key: string) => Change | undefined;
  follows: (key: string) => boolean;
  noteOf: (key: string) => LastNote | undefined;
  onStar: (keys: string[], on: boolean) => void;
  /** Pressed with a finger: the star needs more room, and so does the head, whose menu always shows. */
  touch: boolean;
}
/** Of every order, or of every material in these months. Other periods than whole months from the first have no state of before. Null: they are not there. */
export function useMarks(kind: MarkKind, months: Months = 0): Marks | null {
  const here = use(MarksHere);
  const toast = useToast();
  const touch = useMedia("(hover: none)");
  const count = kind === "order" ? undefined : typeof months === "number" ? months : 0;
  const { data: last, error, busy, old, again } = useLoad(
    here ? `marks ${kind} ${here.revision} ${count}` : null,
    async () => {
      const at = turn;
      const said = await ask(kind, here!.revision, count);
      arrived(kind, at, said);
      return said;
    },
    (e) => here?.onStop(e),
  );
  // Those of other months say nothing of these rows.
  const data = old ? null : last;
  useWhileSeen(() => { if (!busy) { forget("/api/marks"); again(); } }, data?.why === "pending" ? 10_000 : null);
  const mine = useSyncExternalStore(watch, () => own[kind]);
  // It is another one at each turn of the frame, and the rows are not to be worked out again for that.
  const stop = useRef(here?.onStop);
  useEffect(() => { stop.current = here?.onStop; });
  const there = !!here;
  return useMemo(() => {
    if (!there) return null;
    return {
      kind, touch, busy: busy && !data, fault: error && !busy ? error.message : "", said: data,
      changeOf: (key) => data?.changed[key],
      follows: (key) => mine.follows.has(key),
      noteOf: (key) => mine.notes[key],
      onStar: (keys, on) => void star(kind, keys, on).catch((e: ApiError) => { toast(e.message); stop.current?.(e); }),
    };
  }, [there, kind, touch, busy, error, data, mine, toast]);
}

// ------------------------------------------------------------------ the filter

/** Whether a row has one of the chosen marks. */
export function markedBy(marks: Marks | null, chosen: string): (key: string) => boolean {
  const tests: Record<Mark, (key: string) => boolean> = {
    worse: (key) => marks?.changeOf(key)?.what === "worse",
    better: (key) => marks?.changeOf(key)?.what === "better",
    new: (key) => marks?.changeOf(key)?.what === "new",
    followed: (key) => !!marks?.follows(key),
    noted: (key) => !!marks?.noteOf(key),
  };
  const on = partsOf(chosen) as Mark[];
  return (key) => !on.length || on.some((m) => tests[m](key));
}
/** `markedBy` for a list. With no mark chosen it stays the same whatever becomes of the stars and notes, so the list is not filtered anew. */
export function useMarked(marks: Marks | null, chosen: string) {
  const of = chosen ? marks : null;
  return useMemo(() => markedBy(of, chosen), [of, chosen]);
}
/** A list that is filtered by a mark is not known before the marks are. */
export const awaits = (marks: Marks | null, chosen: string) => !!chosen && !!marks?.busy;
export const awaiting = <T extends { busy: boolean; old: boolean }>(answer: T, marks: Marks | null, chosen: string): T => (awaits(marks, chosen) ? { ...answer, busy: true, old: true } : answer);
/** The marks that can be chosen: without a plan before there is nothing better, worse or new, and none at all that could not be read. */
const choicesOf = (marks: Marks): Partial<Record<Mark, string>> => {
  const { followed, noted } = MARKS.choice;
  return marks.fault ? {} : marks.busy || marks.said?.than ? MARKS.choice : { followed, noted };
};
/** What of the address is a mark. While they are not there none is on. */
export const markIn = (marks: Marks | null, chosen: string) => (marks ? known(chosen, choicesOf(marks)) : "");
export const markSaid = (chosen: string) => partsOf(chosen).map((m) => MARKS.choice[m as Mark]);

/** `many`: how many rows a choice leaves with the other filters on. */
export const MarkFilter = ({ marks, value, many, onChange }: { marks: Marks | null; value: string; many: (marked: (key: string) => boolean) => number; onChange: (value: string) => void }) =>
  marks && !marks.fault && <Chooser className="nx-marked" label={MARKS.title} several={MARKS.several} all={MARKS.all} value={value} onChange={onChange} options={Object.entries(choicesOf(marks)).map(([mark, label]) => ({ value: mark, label, count: () => many(markedBy(marks, mark)) }))} />;

/** At the foot of a list: what became of its rows since the plan before. `many`: how many a press on a part shows. On a phone the rows need its lines, and the filter has the same counts. */
export function MarksFoot({ marks, many, onMark }: { marks: Marks | null; many: (marked: (key: string) => boolean) => number; onMark: (mark: Mark) => void }) {
  const { format } = useHadi();
  const phone = useMedia("(max-width: 640px)");
  if (marks?.fault) return <span className="nx-marks-foot">{MARKS.failed(marks.fault)}</span>;
  const here = (mark: Mark) => many(markedBy(marks, mark));
  const foot = marks?.said && footSaid({ ...marks.said, counts: { ...marks.said.counts, worse: here("worse"), better: here("better"), new: here("new") } }, format);
  if (!foot || (phone && foot.parts.length)) return null;
  return (
    <span className="nx-marks-foot">
      {foot.says}
      {foot.parts.map(({ says, mark }, i) => <span key={says}>{i ? ", " : " "}{mark ? <button type="button" className="hd-link" onClick={() => onMark(mark)}>{says}</button> : says}</span>)}
      {foot.parts.length > 0 && "."}
    </span>
  );
}

// ------------------------------------------------------------------ in a row

const SIGN: Partial<Record<What, ReactNode>> = { better: <ArrowUp aria-hidden />, worse: <ArrowDown aria-hidden />, new: <Plus aria-hidden /> };

/** Better, worse or new, and where the mouse rests how it stood and how it stands. */
export function ChangeSign({ kind, change }: { kind: MarkKind; change?: Change }) {
  const { format } = useHadi();
  const sign = change && SIGN[change.what];
  if (!sign) return null;
  const words = changeSaid(kind, change, format);
  return (
    <Tooltip words={words}>
      <span className="nx-became" data-what={change.what}>{sign}<span className="hd-sr">{MARKS.sign[change.what]}. {words}</span></span>
    </Tooltip>
  );
}
function StarSign({ name, on, onStar }: { name: string; on: boolean; onStar: (on: boolean) => void }) {
  return (
    <IconButton
      variant="quiet"
      // The arrow keys come here from the cell beside it, and the Tab key passes the list in a few steps.
      tabIndex={-1}
      className="nx-star"
      label={STAR.label(name)}
      icon={<Star />}
      aria-pressed={on}
      onClick={(e) => {
        e.stopPropagation();
        onStar(!on);
      }}
    />
  );
}
function NoteSign({ note }: { note: LastNote }) {
  const { format } = useHadi();
  return (
    <Tooltip words={NOTES.last(note, format)}>
      <span className="nx-noted"><MessageSquareText aria-hidden /><span className="hd-sr">{NOTES.open(note.count)}. {NOTES.last(note, format)}</span></span>
    </Tooltip>
  );
}
/** One slim column right after the code, so that no other cell and no height of a row is another one. */
export function marksColumn<T>(marks: Marks | null, keyOf: (r: T) => string, nameOf: (r: T) => string): Column<T>[] {
  if (!marks) return [];
  const says = (key: string) => {
    const [change, note] = [marks.changeOf(key), marks.noteOf(key)];
    return [change && SIGN[change.what] && MARKS.sign[change.what], marks.follows(key) && STAR.says(true), note && NOTES.open(note.count)].filter(Boolean).join(", ");
  };
  return [{
    id: "marks", header: MARKS.title, value: (r) => says(keyOf(r)), width: marks.touch ? 104 : 84, sortable: false, filterable: false,
    cell: (r) => {
      const key = keyOf(r);
      const note = marks.noteOf(key);
      return (
        <span className="nx-marks">
          <span><ChangeSign kind={marks.kind} change={marks.changeOf(key)} /></span>
          {!marks.busy && !marks.fault && <StarSign name={nameOf(r)} on={marks.follows(key)} onStar={(on) => marks.onStar([key], on)} />}
          {note && <NoteSign note={note} />}
        </span>
      );
    },
  }];
}
/** On a phone, in the second line under a code: the signs alone. What can be pressed stands in the panel. */
export function MarksSmall({ marks, of }: { marks: Marks | null; of: string }) {
  const note = marks?.noteOf(of);
  if (!marks) return null;
  return (
    <>
      <ChangeSign kind={marks.kind} change={marks.changeOf(of)} />
      {marks.follows(of) && <span className="nx-star" data-on><Star aria-hidden /><span className="hd-sr">{STAR.says(true)}</span></span>}
      {note && <NoteSign note={note} />}
    </>
  );
}
/** On a phone, in the card of a row: the same in words. */
export function MarksLine({ marks, of }: { marks: Marks | null; of: string }) {
  const [change, note] = [marks?.changeOf(of), marks?.noteOf(of)];
  const sign = change && SIGN[change.what];
  if (!marks || (!sign && !note && !marks.follows(of))) return null;
  return (
    <span className="nx-marks-line">
      {sign && <span className="nx-became" data-what={change.what}>{change.before ? <>{sign} {MARKS.was(stateSaid(marks.kind, change.before.state))}</> : MARKS.choice.new}</span>}
      {marks.follows(of) && <span className="nx-star" data-on><Star aria-hidden /> {STAR.says(true)}</span>}
      {note && <span className="nx-noted"><MessageSquareText aria-hidden /> {NOTES.open(note.count)}</span>}
    </span>
  );
}

// ------------------------------------------------------------------ in a panel

type About = { kind: MarkKind; key: string; label: string };

/** Under the name of a panel. */
export function Follow({ marks, about: { key, label } }: { marks: Marks | null; about: About }) {
  if (!marks || marks.busy || marks.fault) return null;
  const on = marks.follows(key);
  return <span className="nx-follows"><Button className="nx-follow" icon={<Star />} aria-label={`${STAR.says(on)} ${label}`} aria-pressed={on} title={STAR.means(on)} onClick={() => marks.onStar([key], !on)}>{STAR.says(on)}</Button></span>;
}
/** Of the ticked rows: all of them at once. Where each has its star already it takes them off. */
export function FollowThese({ marks, keys }: { marks: Marks | null; keys: string[] }) {
  if (!marks || marks.busy || marks.fault || !keys.length) return null;
  const on = keys.every(marks.follows);
  return <Button icon={<Star />} title={STAR.these(on)} onClick={() => marks.onStar(keys, !on)}>{on ? STAR.stop : STAR.says(false)}</Button>;
}
/** How it stood in the plan before and how it stands now, also when only its days moved. */
export function Changed({ marks, of }: { marks: Marks | null; of: string }) {
  const { format } = useHadi();
  const change = marks?.changeOf(of);
  const than = marks?.said?.than;
  if (!change || !than) return null;
  return (
    <p className="nx-changed" data-what={change.what}>
      {change.what in SIGN && change.what !== "new" && <span className="nx-became" data-what={change.what}>{SIGN[change.what]}</span>}
      <span>{changeSaid(marks.kind, change, format)} <span className="hd-note">{MARKS.since(format.date(than.cutoff))}.</span></span>
    </p>
  );
}
/** What the team wrote about it, for everybody to read. `data-part="notes"` is where a link to them begins. */
export function Remarks({ about, onThere }: { about: About; onThere?: (there: boolean) => void }) {
  const here = use(MarksHere);
  return here && <Written key={`${about.kind} ${about.key}`} about={about} here={here} onThere={onThere} />;
}
/** Of what the list beside it does not have: it left the plan, starts later, or is only on its way. Only what the plan has can be followed and written about; a star that is on can always be taken off. */
export function Elsewhere({ marks, about, children }: { marks: Marks | null; about: About; children: (there: boolean) => ReactNode }) {
  const [there, setThere] = useState(false);
  return (
    <>
      {children(there)}
      {(there || marks?.follows(about.key)) && <Follow marks={marks} about={about} />}
      <Remarks about={about} onThere={setThere} />
    </>
  );
}
function Written({ about, onThere, here: { mayWrite, onStop } }: { about: About; onThere?: (there: boolean) => void; here: Here }) {
  const found = useLoad(`remarks ${about.kind} ${about.key}`, () => remarks(about), onStop);
  const { fault, setFault, act } = useAct(onStop);
  const [confirm, dialog] = useConfirm();
  const press = usePress();
  const { again } = found;
  const { kind, key } = about;
  const notes = found.data?.notes;
  const last = found.data?.last;
  const there = found.data?.there;
  // The list beside it says how many there are, also of those that somebody else wrote meanwhile.
  useEffect(() => { if (last !== undefined) noted(kind, key, last); }, [last, kind, key]);
  useEffect(() => { if (there !== undefined) onThere?.(there); }, [there, onThere]);
  const add = async (words: string) => {
    setFault("");
    try {
      await remark(about, words, press.keyOf([about, words]));
      press.wrote();
      again();
    } catch (e) {
      setFault((e as ApiError).message);
      onStop(e as ApiError);
      throw e; // so that the words stay in the box
    }
  };
  const back = async (id: number) => {
    if (await confirm({ title: NOTES.back.title, body: NOTES.back.body, confirm: NOTES.back.confirm, danger: true })) void act(() => takeBack(id), again);
  };
  if (there === false && !notes?.length) return null;
  return (
    <Section title={notes?.length ? NOTES.open(notes.length) : NOTES.title} level={3}>
      <div className="nx-gap nx-near" data-part="notes">
        {!notes ? (
          found.error && !found.busy && <Failed title={NOTES.failed} onRetry={again}>{found.error.message}</Failed>
        ) : (
          <Comments
            label={NOTES.title}
            placeholder={NOTES.add}
            comments={notes.map((n) => ({ id: String(n.id), who: n.by.fullName, picture: photoOf(n.by), when: n.at, text: n.words, onDelete: mayWrite && n.mayTakeBack ? () => void back(n.id) : undefined }))}
            onAdd={mayWrite && there ? add : undefined}
          />
        )}
        {fault && <Notice tone="danger">{fault}</Notice>}
        {dialog}
      </div>
    </Section>
  );
}
