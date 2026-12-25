/** The kept views of a page (T088, R047): one button for all of them, on every page the same. What a view holds stands in kept.ts. */
import { Bookmark, House, Pencil, Trash2 } from "lucide-react";
import { Button, Field, fold, IconButton, Loading, Notice, Popover, TextInput, useHadi, useToast } from "hadi-ui";
import { startTransition, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { ApiError } from "./api/call";
import { person } from "./api/session";
import { deleteView, keepView, noteViews, openWith, renameView, views as read, viewsKnown, type KeptState, type KeptView } from "./api/views";
import { baseAt, noteBase, openTable, useAct, wasHere, type Base, type Table } from "./hooks";
import { addressOf, fitted, PAGES, same, stateOf, tableOf, type Fits } from "./kept";
import { spanOf } from "./parts";
import { countOf, isMonth, REACH, rangeOf } from "./range";
import { KEPT } from "./words/kept";

type Head = { id: string; header: string };
/** By the page, which tables kept views in this browser before the server did, and what each was of. */
const BEFORE: Record<string, { name: string; at: Record<string, string> }[]> = {
  materials: [{ name: "materials", at: {} }, { name: "idle", at: { view: "idle" } }],
  plan: [{ name: "plan", at: {} }],
  orders: [{ name: "orders", at: {} }],
  shortages: [{ name: "shortages", at: {} }],
};
/** A list of this browser. Empty too when it keeps nothing, as in a private window, or when nobody can read what is there. */
function listed<T>(box: string): T[] {
  try {
    const said: unknown = JSON.parse(localStorage.getItem(box) ?? "[]");
    return Array.isArray(said) ? (said as T[]) : [];
  } catch {
    return [];
  }
}
/** Which of them somebody has, or does not want: each person who uses this browser for themselves. */
const TAKEN = () => `nexus.taken.${person()}`;
/** False: this browser cannot remember it. */
function note(marks: string[]): boolean {
  try {
    localStorage.setItem(TAKEN(), JSON.stringify([...new Set([...listed<string>(TAKEN()), ...marks])]));
    return true;
  } catch {
    return false;
  }
}
interface Before {
  name: string;
  at: Record<string, string>;
  table: KeptState["table"];
  /** What is remembered of it. One that was changed later, in the version before, is another one. */
  mark: string;
}
/** Those that whoever is signed in has not got yet. */
const inBrowser = (page: string): Before[] => {
  const taken = new Set(listed<string>(TAKEN()));
  return (BEFORE[page] ?? []).flatMap(({ name: of, at }) =>
    listed<{ name?: unknown; state?: unknown } | null>(`hadi.views.${of}`).flatMap((v) => {
      if (typeof v?.name !== "string" || !v.name.trim() || typeof v.state !== "object" || !v.state) return []; // nobody could have used it before either
      const mark = JSON.stringify([of, v.name, v.state]);
      return taken.has(mark) ? [] : [{ name: v.name.trim().replace(/\s+/g, " "), at, table: v.state as KeptState["table"], mark }];
    }));
};
const NAME_MOST = 60;
/** Under its name, or under one beside it. Where another window was faster with the very same one, it is there. */
async function bring(page: string, { name, at, table }: Before, columns: Head[]): Promise<void> {
  const state = stateOf(PAGES[page]!, (n) => at[n] ?? "", tableOf({ table }), columns);
  for (let nth = 0; ; nth++) {
    const end = nth ? KEPT.fromHere(nth) : "";
    const as = [...name].slice(0, NAME_MOST - end.length).join("") + end;
    try {
      return void (await keepView(page, as, state, 0));
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== "changed" || nth > 9) throw e;
      const all = noteViews(page, (e.body as { views?: KeptView[] }).views ?? []);
      if (all.some((v) => fold(v.name) === fold(as) && same(v.state, state))) return;
    }
  }
}
/** What of this browser is not on the server yet, and what the server said. */
interface Waits {
  names: string[];
  why: string;
  /** Those that nobody can read: they are refused each time. */
  damaged: string[];
}
/** The next one would hear the same: there is no answer, no room, or nobody is signed in. Anything else is said of one view alone. */
const FOR_ALL = ["offline", "too_many", "sign_in", "new_password", "not_allowed", "wait"];
/** Refused for what stands in it. What is no list breaks before it is sent. */
const isDamaged = (e: unknown) => !(e instanceof ApiError) || ["bad_request", "name", "too_large"].includes(e.code);
/**
 * Views that this browser kept before the server did. Each person who signs in here gets a copy of their own, once. The
 * browser's own stay as they are: the version before reads them, and what does not arrive can come the next time.
 */
async function takeOver(page: string, columns: Head[] | null): Promise<Waits | null> {
  const who = person();
  // The version before does not say who it is; and without the columns nobody knows which of them are gone.
  if (who === undefined || !columns) return null;
  const all = inBrowser(page);
  // What cannot be remembered would come again after it was deleted.
  if (!all.length || !note([])) return null;
  const left: Waits = { names: [], why: "", damaged: [] };
  let ends = false;
  for (const v of all) {
    if (ends || person() !== who) left.names.push(v.name);
    else if (inBrowser(page).some((x) => x.mark === v.mark)) // another window may have been faster
      try {
        await bring(page, v, columns);
        note([v.mark]);
      } catch (e) {
        if (isDamaged(e)) left.damaged.push(v.name);
        else {
          left.names.push(v.name);
          left.why = (e as ApiError).message;
          ends = FOR_ALL.includes((e as ApiError).code);
        }
      }
  }
  return left.names.length + left.damaged.length ? left : null;
}
/** One after the other in this window. */
let turn: Promise<unknown> = Promise.resolve();
/** The views of a page, with those that were in this browser. */
async function viewsOf(page: string, columns: Head[] | null): Promise<{ views: KeptView[]; waits: Waits | null }> {
  const there = await read(page);
  const mine = turn.then(() => takeOver(page, columns));
  turn = mine;
  const waits = await mine;
  return { views: viewsKnown(page) ?? there, waits };
}

/** The view that a page opens with, or the one with the number `kept`. None too when the server does not say: the page opens all the same. */
async function opensWith(page: string, kept: string | null): Promise<KeptView | null> {
  const all = viewsKnown(page) ?? (await read(page).catch(() => []));
  return all.find((v) => (kept === null ? v.opens : String(v.id) === kept)) ?? null;
}
const TABLE_OF = (page: string, at: KeptState["at"]) => (page === "materials" && at.view === "idle" ? "idle" : page);
/** A report says its filters with its answer, so of one that is not read yet they are those that the view has. */
const namesOf = (page: string, view: KeptView) => PAGES[page] ?? Object.keys(view.state.at);
const baseOf = (page: string, view: KeptView): Base => ({ page, table: TABLE_OF(page, view.state.at), id: view.id, state: view.state });

/** What a link to a page can say beside its address. */
export interface Begins {
  /** Only the period is in the address, and it came from the page before: a view that the page opens with goes before it. */
  begins?: boolean;
  /** What of the page has the focus, since what was pressed is gone. */
  focus?: string;
}
/**
 * Around a page: opened from the menu, it comes with the view the person chose for that. A link with choices in it is
 * opened as it says, Back finds what was there, and a filter that somebody took off here stays off. `kept` in the
 * address, the number of a view, opens that one.
 */
export function OpensWith({ page, first, children }: { page: string; /** The day of the files. */ first: string; children: ReactNode }) {
  const at = useLocation();
  const go = useNavigate();
  const [done, setDone] = useState("");
  const kept = new URLSearchParams(at.search).get("kept");
  const from = at.state as Begins | null;
  const fresh = (from ? !!from.begins : !at.search) && !wasHere(at.key) && done !== at.key;
  const waits = kept !== null || (fresh && viewsKnown(page)?.some((v) => v.opens) !== false);
  const open = useEffectEvent((view: KeptView | null) => {
    if (!view && kept === null) return setDone(at.key);
    // The page is drawn when its address is the one of the view, and not a moment before.
    if (view) openTable(baseOf(page, view));
    const said = view ? Object.entries(addressOf(namesOf(page, view), fitted(view.state, null, first))).flatMap(([k, v]) => (v ? [[k, v]] : [])) : [...new URLSearchParams(at.search)].filter(([k]) => k !== "kept");
    void go({ pathname: at.pathname, search: String(new URLSearchParams(said)) }, { replace: true, state: { opens: false, focus: from?.focus } });
  });
  useEffect(() => {
    if (!waits) return;
    let gone = false;
    void opensWith(page, kept).then((view) => !gone && open(view));
    return () => {
      gone = true;
    };
  }, [waits, page, kept, at.key]);
  return waits ? <div className="nx-scroll"><Loading rows={12} /></div> : children;
}

interface Of {
  /** Its name on the server: “orders”, “report-late”. Empty: not known yet. */
  page: string;
  /** What a view holds of its address. */
  names?: readonly string[];
  view: { get: (name: string) => string; set: (change: Record<string, string | null>) => void };
  /** From `useList`. Left out: the page has no table that can be set up. */
  table?: Omit<Table, "onState">;
  /** Those of the table. `null`: not known, or not all of them are on this screen, so nothing is said of one that is gone. */
  columns?: Head[] | null;
  /** Of the filters that are on: what the plan does not have, in words, such as “the supplier X”. */
  absent?: (string | false)[];
  /** The day of the files, on a page that has ranges of one's own: a view may ask for months that the plan does not have. */
  first?: string;
  onStop: (e: ApiError) => void;
}
export interface Kept {
  /** Stands in the bar of the table, after the filters. */
  button: ReactNode;
  /** The same button where the views themselves stand over the page (Reports): it keeps one more. */
  keep: ReactNode;
  /** All of them by name, for whoever shows them over the page; the one that is on; and whether the page is still as it says. */
  all: KeptView[];
  on: KeptView | undefined;
  changed: boolean;
  choose: (v: KeptView | null) => void;
  /** What of the view that is on is not there any more. Stands over the list. */
  notice: ReactNode;
}
const NO_COLUMNS: Head[] = [];
/** “2” before “10”, and capitals beside small letters. */
const inTurn = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Which view is on, by the step in the history of the browser. Back to a step with another one goes back to that one (`onBack`). */
function useBase(page: string, at: string, onBack: (base: Base | null) => void): [Base | null, (next: Base | null) => void] {
  const { key } = useLocation();
  const how = useNavigationType();
  const [now, setNow] = useState(() => ({ page, key, at, base: baseAt(key, page), back: 0 }));
  if (now.page !== page) setNow({ ...now, page, key, at, base: baseAt(key, page) });
  else if (now.key !== key || now.at !== at) {
    // Closing a panel is a step back too, and what was chosen beside it stays.
    const base = how === "POP" && now.key !== key && now.at !== at ? baseAt(key, page) : now.base;
    setNow({ page, key, at, base, back: now.back + Number(base?.id !== now.base?.id) });
  }
  const { base, back } = now;
  useEffect(() => { if (page) noteBase(key, base); }, [key, page, base]);
  const went = useEffectEvent(() => onBack(base));
  useEffect(() => { if (back) went(); }, [back]);
  return [base, (next) => setNow((n) => ({ ...n, base: next }))];
}

export function useKept({ page, names = PAGES[page]!, view, table, columns = NO_COLUMNS, absent = [], first, onStop }: Of): Kept {
  const toast = useToast();
  const { format } = useHadi();
  const [there, setThere] = useState({ page, all: viewsKnown(page) });
  const all = ((there.page === page ? there.all : viewsKnown(page)) ?? []).toSorted((a, b) => inTurn.compare(a.name, b.name));
  const show = (now: KeptView[]) => setThere({ page, all: now });
  const [waits, setWaits] = useState<Waits | null>(null);
  const { fault, setFault, busy, act } = useAct((e) => {
    // Another window was faster: what stands there now is seen, and the person decides again.
    const { views } = e.body as { views?: KeptView[] };
    if (views) show(noteViews(page, views));
    onStop(e);
  });
  const now = stateOf(names, view.get, table?.state ?? tableOf(), columns);
  const [base, setBase] = useBase(page, JSON.stringify(now.at), (to) => table?.onView(to && tableOf(to.state), to?.state.at));
  /** It was to be kept outside the box, so what stands against it is said there too. */
  const [told, setTold] = useState(false);
  const readAll = ({ views, waits }: Awaited<ReturnType<typeof viewsOf>>) => { show(views); setWaits(waits); };
  const begin = useEffectEvent(() => { if (page) void viewsOf(page, columns).then(readAll, () => undefined); });
  useEffect(() => begin(), [page]);

  const on = base ? all.find((v) => v.id === base.id) : undefined;
  // Held against what this window chose, and not against what another one made of it since.
  const fits = on && base ? fitted(base.state, columns, first) : null;
  const moved = !!on && !same(on.state, base!.state) && !same(on.state, now);
  const changed = !!fits && !same(fits, now) && !same(on!.state, now);
  const lacks = absent.filter((a) => a !== false && a !== "") as string[];

  const choose = (v: KeptView | null) => {
    // The address is drawn as a transition; its table with it, or for a moment there were columns of one and rows of another.
    startTransition(() => {
      setBase(v && baseOf(page, v));
      table?.onView(v && tableOf(v.state), v?.state.at);
      view.set(addressOf(names, v ? fitted(v.state, null, first) : undefined));
    });
    setFault("");
    setTold(false);
  };
  // On a screen that does not have every column, those of before go on being known by their names.
  const kept = columns ? now : { ...now, heads: base?.state.heads ?? {} };
  const save = (name: string, version: number, done?: () => void) =>
    act(
      // That another window changed it is said by `moved`, with the ways on.
      () => keepView(page, name, kept, version).catch((e: ApiError) => Promise.reject(version && e.code === "changed" ? new ApiError(e.code, "", e.body) : e)),
      (views) => {
        show(views);
        const said = name.trim().replace(/\s+/g, " "); // as the server keeps it
        const mine = views.find((v) => v.name === said);
        setBase(mine ? baseOf(page, mine) : null);
        table?.onLent(!!mine);
        setTold(false);
        toast(KEPT.kept(said));
        done?.();
      },
    );
  const movedSay = moved && (
    <Notice
      tone="warning"
      action={
        <span className="nx-ways">
          <Button onClick={() => choose(on)}>{KEPT.asItIs}</Button>
          {changed && <Button busy={busy} onClick={() => void save(on.name, on.version)}>{KEPT.inItsPlace}</Button>}
        </span>
      }
    >
      {KEPT.moved(on.name)} {changed && KEPT.orNew}
    </Notice>
  );
  const inside = {
    all, on, changed, moved: movedSay, busy, fault, choose, save, waits,
    onLeave: () => { note(inBrowser(page).map((v) => v.mark)); setWaits(null); },
    onRead: () => void act(() => viewsOf(page, columns), readAll),
    onOpens: (v: KeptView | null) => void act(() => openWith(page, v), show),
    onRename: (v: KeptView, name: string, done: () => void) => void act(() => renameView(page, v, name), (views) => { show(views); done(); }),
    onDelete: (v: KeptView) => void act(() => deleteView(page, v), (views) => {
      show(views);
      if (on?.id !== v.id) return;
      setBase(null); // the page stays as it is seen, so that it can be kept under another name
      table?.onLent(false);
    }),
  };
  const popover = (says: string, quiet: boolean) => (
    <span className="nx-kept">
      <Popover label={KEPT.views} align="end" trigger={<Button variant={quiet ? "quiet" : undefined} icon={quiet ? <Bookmark /> : undefined} title={quiet ? on?.name : undefined} aria-label={quiet ? KEPT.button(on?.name ?? "") : undefined}><span className="nx-one">{says}</span></Button>}>
        {(close) => <Inside {...inside} onClose={close} />}
      </Popover>
    </span>
  );
  /** Such as “Oct to Dec 2026”. What is no month, or no number of months, is not said back. */
  const asksFor = ({ from, months }: NonNullable<Fits["past"]>) => {
    if (!isMonth(from) || (months !== undefined && !countOf(String(months)))) return KEPT.noPeriod;
    return months ? spanOf(rangeOf(from, months), format) : KEPT.from(spanOf(rangeOf(from, 1), format));
  };
  const says = on && fits && [
    fits.gone.length + fits.unnamed > 0 && KEPT.gone(on.name, fits.gone, fits.unnamed),
    fits.past && KEPT.past(on.name, asksFor(fits.past), spanOf(rangeOf(first!, REACH), format)),
    lacks.length > 0 && KEPT.absent(on.name, lacks),
  ].filter(Boolean);
  const lost = !!fits && (fits.gone.length + fits.unnamed > 0 || !!fits.past);
  return {
    button: popover(on?.name ?? KEPT.views, true),
    keep: popover(KEPT.keep, false),
    all, on, changed, choose,
    notice: told && movedSay ? movedSay : !!says?.length && (
      <Notice tone="warning" action={lost && !changed && !moved && <Button busy={busy} onClick={() => { setTold(true); void save(on!.name, on!.version); }}>{KEPT.withoutThem}</Button>}>
        {says.join(" ")}
      </Notice>
    ),
  };
}

interface InsideProps {
  all: KeptView[];
  on: KeptView | undefined;
  /** The page is not as the view that is on any more. */
  changed: boolean;
  /** Another window changed the view that is on: what happened, and the ways on. */
  moved: ReactNode;
  busy: boolean;
  fault: string;
  /** What of this browser did not reach the server. */
  waits: Waits | null;
  onLeave: () => void;
  choose: (v: KeptView | null) => void;
  /** `version` 0: a new one. `done`: it is kept. */
  save: (name: string, version: number, done?: () => void) => Promise<void>;
  onRead: () => void;
  onOpens: (v: KeptView | null) => void;
  onRename: (v: KeptView, name: string, done: () => void) => void;
  onDelete: (v: KeptView) => void;
  onClose: () => void;
}
function Inside({ all, on, changed, moved, busy, fault, waits, onLeave, choose, save, onRead, onOpens, onRename, onDelete, onClose }: InsideProps) {
  const { format } = useHadi();
  const [name, setName] = useState("");
  /** The one that is to be deleted, or to get another name: its line asks. */
  const [sure, setSure] = useState<number | null>(null);
  const [other, setOther] = useState<{ id: number; name: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const readAgain = useEffectEvent(onRead);
  useEffect(() => readAgain(), []);
  const pick = (v: KeptView | null) => {
    choose(v);
    onClose();
  };
  // The one in use is in sight when the list comes, and stays where it is moved to after that.
  const placed = useRef(false);
  useLayoutEffect(() => {
    const line = box.current?.querySelector<HTMLElement>("li[data-on]");
    if (!all.length || placed.current) return;
    placed.current = true;
    const list = line?.parentElement;
    if (list) list.scrollTop = line.offsetTop - (list.clientHeight - line.offsetHeight) / 2;
  }, [all]);
  /** Which one was to be deleted or renamed: the focus stays with it, or with the one that took its place. */
  const goal = useRef<{ id: number; at: number; on?: string } | null>(null);
  const returns = (v: KeptView, at: number, on?: string) => void (goal.current = { id: v.id, at, on });
  useEffect(() => {
    if (!goal.current || sure !== null || other || busy) return;
    const { id, at, on = ".nx-delete" } = goal.current;
    goal.current = null;
    const lines = box.current?.querySelectorAll("li") ?? [];
    const stays = all.findIndex((v) => v.id === id);
    const line = lines[stays < 0 ? Math.min(at, lines.length - 1) : stays];
    (line?.querySelector<HTMLElement>(stays < 0 ? "button" : on) ?? box.current?.querySelector("input"))?.focus();
  }, [all, sure, other, busy]);
  const leave = (v: KeptView, at: number) => { returns(v, at, ".nx-rename"); setOther(null); };
  const rename = (v: KeptView, at: number) => {
    const name = other!.name.trim();
    if (name === v.name) leave(v, at);
    else if (name) onRename(v, name, () => leave(v, at));
  };
  return (
    <div className="nx-choose nx-views-kept" ref={box}>
      <p className="hd-note">{all.length ? KEPT.means : `${KEPT.none} ${KEPT.means}`}</p>
      {fault && <Notice tone="danger">{fault}</Notice>}
      {moved}
      {waits && <Notice tone="warning" action={<Button onClick={onLeave}>{KEPT.leaveOut}</Button>}>{[waits.names.length > 0 && KEPT.waiting(waits.names, waits.why), waits.damaged.length > 0 && KEPT.damaged(waits.damaged)].filter(Boolean).join(" ")}</Notice>}
      {all.length > 5 && <p className="hd-note">{KEPT.many(format.number(all.length))}</p>}
      {all.length > 0 && (
        <ul>
          {all.map((v, at) => sure === v.id ? (
            <li key={v.id}>
              <span className="hd-grow">{KEPT.sure(v.name)}</span>
              <Button variant="danger" busy={busy} onClick={() => { returns(v, at); onDelete(v); setSure(null); }}>{KEPT.yes}</Button>
              <Button autoFocus onClick={() => { returns(v, at); setSure(null); }}>{KEPT.no}</Button>
            </li>
          ) : other?.id === v.id ? (
            <li key={v.id}>
              <form className="nx-renames" onSubmit={(e) => { e.preventDefault(); rename(v, at); }}>
                <TextInput autoFocus aria-label={KEPT.otherName(v.name)} value={other.name} maxLength={NAME_MOST} onChange={(e) => setOther({ id: v.id, name: e.target.value })} />
                <Button type="submit" busy={busy} disabled={!other.name.trim()}>{KEPT.rename}</Button>
                <Button onClick={() => leave(v, at)}>{KEPT.leave}</Button>
              </form>
            </li>
          ) : (
            <li key={v.id} data-on={v.id === on?.id || undefined}>
              <button type="button" className="hd-open hd-grow" aria-pressed={v.id === on?.id} onClick={() => pick(v)}>
                <span className="nx-two"><strong>{v.name}</strong>{(v.opens || v.id === on?.id) && <small className="hd-note">{[v.opens && KEPT.opens, v.id === on?.id && KEPT.on, v.id === on?.id && changed && KEPT.changed].filter(Boolean).join(", ")}</small>}</span>
              </button>
              <Button variant="quiet" icon={<House />} aria-pressed={v.opens} aria-label={(v.opens ? KEPT.noMore : KEPT.open)(v.name)} onClick={() => onOpens(v.opens ? null : v)}>{v.opens ? KEPT.opensPage : KEPT.openWith}</Button>
              <IconButton className="nx-rename" variant="quiet" icon={<Pencil />} label={KEPT.renames(v.name)} onClick={() => setOther({ id: v.id, name: v.name })} />
              <IconButton className="nx-delete" variant="quiet" icon={<Trash2 />} label={KEPT.delete(v.name)} onClick={() => setSure(v.id)} />
            </li>
          ))}
        </ul>
      )}
      {on && changed && !moved && <Button variant="main" busy={busy} onClick={() => void save(on.name, on.version)}>{KEPT.keepChanges(on.name)}</Button>}
      {on && <Button onClick={() => pick(null)}>{KEPT.without}</Button>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) void save(name, 0, () => setName(""));
        }}
      >
        <Field label={KEPT.name}><TextInput value={name} maxLength={NAME_MOST} onChange={(e) => setName(e.target.value)} /></Field>
        <Button type="submit" busy={busy} disabled={!name.trim()}>{KEPT.keep}</Button>
      </form>
    </div>
  );
}
