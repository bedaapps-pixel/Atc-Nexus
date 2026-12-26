/** The list of a person's conversations with the assistant: found by words, pinned and named, and the answers that were shared with them. */
import { EllipsisVertical, Pencil, Pin, PinOff, Trash2 } from "lucide-react";
import { Empty, Failed, Field, IconButton, Loading, Menu, SearchInput, TextInput, useConfirm, useHadi, useToast } from "hadi-ui";
import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { changeTalk, talks, type About, type SharedRow, type TalkRow } from "./api/ai";
import type { ApiError } from "./api/call";
import type { Asking } from "./ask";
import { groupOf, whenOf } from "./days";
import { useAct, useFew, useLoad, useSettled, useWhileSeen } from "./hooks";
import { Form } from "./pages/GiveTask";
import { TALKS } from "./words/ai";
import { AI } from "./words/ask";

/** So many shared answers stand there at once: those of colleagues do not push one's own out of sight. */
const FEW = 3;
/** While an answer is written somewhere, its line changes by itself. */
const EVERY = 4000;

type Group = { title: string; rows: TalkRow[] };
/** Each conversation once: what stands on the page before what is pinned, and that before the days. */
export function groupsOf(rows: TalkRow[], open: { of: About; label: string } | null, now = new Date()): { first: Group[]; days: Group[] } {
  const about = open ? rows.filter((x) => x.about.some((a) => a.kind === open.of.kind && a.id === open.of.id)) : [];
  const rest = rows.filter((x) => !about.includes(x));
  const some = (title: string, of: TalkRow[]): Group[] => (of.length ? [{ title, rows: of }] : []);
  return {
    first: [...(open ? some(TALKS.about(open.label), about) : []), ...some(TALKS.groups.pinned, rest.filter((x) => x.pinned))],
    days: (["today", "yesterday", "earlier"] as const).flatMap((g) => some(TALKS.groups[g], rest.filter((x) => !x.pinned && groupOf(x.at, now) === g))),
  };
}

export function Talks({ asking, open, onShown, onStop }: { asking: Asking; /** What stands on the page. */ open: { of: About; label: string } | null; /** One was chosen. */ onShown: () => void; onStop: (e: ApiError) => void }) {
  const toast = useToast();
  /** Settled: each letter alone draws only its box. */
  const [words, setWords] = useState("");
  const [naming, setNaming] = useState<TalkRow | null>(null);
  const [confirm, dialog] = useConfirm();
  const { data, error, busy, again } = useLoad(`talks ${words} ${asking.turn}`, () => talks(words), onStop);
  useWhileSeen(again, data?.talks.some((x) => x.open) ? EVERY : null);

  const shows = (what: Parameters<Asking["show"]>[0]) => { asking.show(what); onShown(); };
  const pin = (x: TalkRow) => void changeTalk(x.key, { pinned: !x.pinned }).then(
    () => { toast(x.pinned ? TALKS.unpinned : TALKS.pinned); again(); },
    (e: ApiError) => { toast(e.message); onStop(e); },
  );
  const remove = async (x: TalkRow) => {
    if (!(await confirm({ title: TALKS.removeAsks(x.title), body: TALKS.removeMeans, confirm: TALKS.removeIt, danger: true }))) return;
    const isGone = () => { asking.gone(x.key); toast(TALKS.removed); again(); };
    changeTalk(x.key, { remove: true }).then(isGone, (e: ApiError) => {
      if (e.code === "gone") return isGone(); // in another window
      toast(e.message);
      onStop(e);
    });
  };
  const line = (x: TalkRow) => (
    <Row key={x.key} title={x.title} says={x.open ? TALKS.writing : x.says || TALKS.noAnswer} runs={x.open} at={x.at} now={asking.talk?.key === x.key} onOpen={() => shows({ talk: x.key })}>
      <Menu
        align="end"
        trigger={<IconButton label={TALKS.more(x.title)} icon={<EllipsisVertical />} />}
        items={[
          { label: x.pinned ? TALKS.unpin : TALKS.pin, icon: x.pinned ? <PinOff /> : <Pin />, onSelect: () => pin(x) },
          { label: TALKS.rename, icon: <Pencil />, onSelect: () => setNaming(x) },
          { label: TALKS.remove, icon: <Trash2 />, danger: true, onSelect: () => void remove(x) },
        ]}
      />
    </Row>
  );
  const theirs = (x: SharedRow) => <Row key={x.key} title={x.title} says={AI.from(x.by)} at={x.at} now={asking.shared?.ask.key === x.key} onOpen={() => shows({ answer: x.key })} />;

  const { first, days } = groupsOf(data?.talks ?? [], words ? null : open);
  const shared = data?.shared ?? [];
  const few = useFew(shared, FEW);
  const none = data && !data.talks.length && !shared.length;
  return (
    <>
      <Find onFind={setWords} />
      <div className="nx-talks" aria-busy={busy || undefined}>
        {!data ? error && !busy ? <Failed title={TALKS.failed} onRetry={again}>{error.message}</Failed> : <Loading rows={6} />
        : none ? <Empty title={words ? TALKS.noneFits : TALKS.none}>{!words && TALKS.noneMeans}</Empty>
        : words ? <Part title={TALKS.found(data.talks.length + shared.length)}>{data.talks.map(line)}{shared.map(theirs)}</Part>
        : (
          <>
            {first.map((g) => <Part key={g.title} title={g.title}>{g.rows.map(line)}</Part>)}
            {shared.length > 0 && (
              <Part title={TALKS.groups.shared} end={few.left > 0 && <button type="button" className="hd-link" onClick={few.more}>{AI.others(few.left)}</button>}>
                {few.some.map(theirs)}
              </Part>
            )}
            {days.map((g) => <Part key={g.title} title={g.title}>{g.rows.map(line)}</Part>)}
          </>
        )}
      </div>
      {dialog}
      {naming && <Rename of={naming} onStop={onStop} onClose={() => setNaming(null)} onDone={(title) => { asking.named(naming.key, title); setNaming(null); again(); }} />}
    </>
  );
}

function Find({ onFind }: { onFind: (words: string) => void }) {
  const [find, setFind] = useState("");
  const words = useSettled(find.trim());
  const found = useEffectEvent(() => onFind(words));
  useEffect(() => found(), [words]);
  return <div className="nx-talks-find"><SearchInput value={find} onChange={setFind} label={TALKS.search} placeholder={TALKS.search} /></div>;
}

const Part = ({ title, end, children }: { title: string; end?: ReactNode; children: ReactNode }) => <section><h3 dir="auto">{title}</h3><ul>{children}</ul>{end}</section>;

function Row({ title, says, runs, at, now, onOpen, children }: { title: string; says: string; runs?: boolean; at: string; now: boolean; onOpen: () => void; children?: ReactNode }) {
  const { format } = useHadi();
  return (
    <li data-now={now || undefined}>
      <button type="button" aria-current={now || undefined} onClick={onOpen}>
        <strong dir="auto">{title}</strong>
        <span className="hd-note" dir="auto">{runs && <span className="hd-spin" aria-hidden />}{says}</span>
      </button>
      <time className="hd-note" dateTime={at}>{whenOf(at, format)}</time>
      {children}
    </li>
  );
}

function Rename({ of, onDone, onClose, onStop }: { of: TalkRow; onDone: (title: string) => void; onClose: () => void; onStop: (e: ApiError) => void }) {
  const [title, setTitle] = useState(of.title);
  const { busy, fault, act } = useAct(onStop);
  const said = title.trim();
  const save = () => { if (said && !busy) void act(() => changeTalk(of.key, { title: said }), () => onDone(said)); };
  return (
    <Form title={TALKS.renameTitle} save={TALKS.save} dirty={title !== of.title} busy={busy} fault={fault} onSave={save} onClose={onClose}>
      <Field label={TALKS.name} error={said ? undefined : TALKS.noName}>
        <TextInput dir="auto" maxLength={TALKS.nameMost} value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) save(); }} />
      </Field>
    </Form>
  );
}
