import { emptyState, useMedia, useStored, type Column, type TableState } from "hadi-ui";
import { createContext, use, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigate, useNavigationType, useSearchParams } from "react-router";
import { ApiError } from "./api/call";
import { person } from "./api/session";
import type { KeptState } from "./api/views";
import { isLate } from "./late";
import { tableOf } from "./kept";
import { fitting, tidy } from "./several";
import { forgetLed, isLed } from "./steps";

/** The bar over ticked rows goes away with the button that empties it, and the focus would be nowhere: it goes to the tick of the head, and the list stays where it is. */
export function useAfterBar(box: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const list = box.current;
    const press = (e: MouseEvent) => {
      const bar = (e.target as Element).closest(".hd-bulk");
      if (bar) setTimeout(() => { if (!bar.isConnected && document.activeElement === document.body) list?.querySelector<HTMLElement>("thead .hd-box")?.focus({ preventScroll: true }); });
    };
    list?.addEventListener("click", press);
    return () => list?.removeEventListener("click", press);
  });
}
/** Which writing of the plan the pages show (`Data.written`). When it is another one, all that they have read is read again. */
export const Written = createContext(0);
/** Whether whoever is signed in may take the Excel files (R053). Without it no page has the button. */
export const TakesFiles = createContext(true);
/** By how much the letters are larger than at first, and the columns wider (own.ts). */
export const Wider = createContext(1);
/** The columns of a table for the letters of this person. A list of one column has the whole width as it is. */
export function useWider<T>(columns: Column<T>[]): Column<T>[] {
  const by = use(Wider);
  return useMemo(() => (by === 1 || columns.length === 1 ? columns : columns.map((c) => (c.width ? { ...c, width: Math.ceil(c.width * by) } : c))), [columns, by]);
}
/** A width that somebody pulled is kept for the letters of the beginning, so that it is right in any size and in a view of somebody else's. */
export const larger = (state: TableState, by: number): TableState => (by === 1 ? state : { ...state, widths: Object.fromEntries(Object.entries(state.widths).map(([id, w]) => [id, by > 1 ? Math.round(w * by) : w * by])) });

export interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  busy: boolean;
  /** What is in sight answers another question than the one that is on its way, such as another period. */
  old: boolean;
  again: () => void;
}

/** Reads what `read` gives, and reads it again when `key` changes. What was read stays in sight meanwhile. `signal`: nobody waits for it any more. */
export function useLoad<T>(key: string | null, read: (signal: AbortSignal) => Promise<T>, onStop: (e: ApiError) => void): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; of: string; key: string | null }>({ data: null, error: null, of: "", key: null });
  const [turn, setTurn] = useState(0);
  const wanted = `${turn} ${use(Written)} ${key}`;
  const start = useEffectEvent(read);
  const stop = useEffectEvent(onStop);
  useEffect(() => {
    if (!key) return;
    let gone = false;
    const stopped = new AbortController();
    start(stopped.signal).then(
      (data) => {
        if (!gone) setState({ data, error: null, of: wanted, key });
      },
      (e: unknown) => {
        if (gone) return;
        const error = e instanceof ApiError ? e : new ApiError("fault", "This page could not be read.");
        setState((s) => ({ ...s, error, of: wanted }));
        stop(error);
      },
    );
    return () => {
      gone = true;
      stopped.abort();
    };
  }, [key, wanted]);
  const again = useCallback(() => setTurn((t) => t + 1), []);
  return { data: key ? state.data : null, error: state.error, busy: !!key && state.of !== wanted, old: state.key !== key, again };
}

/** What is read, and in its place what a change of this window was answered with, until the next reading. */
export function useTold<T>({ data }: Loaded<T>): [T | null, (now: T) => void] {
  const [told, setTold] = useState<{ of: T | null; now: T } | null>(null);
  return [told && told.of === data ? told.now : data, (now) => setTold({ of: data, now })];
}

/** Whether something of another question stands in sight and is dimmed until the right one comes: neither an empty place nor the word on a failure is. */
export const dims = ({ data, error, busy, old }: Loaded<unknown>) => data !== null && old && (busy || !error);

export interface Answered<T> extends Loaded<T> {
  /** What each order waits for is not there: it is being worked out, or only a new upload helps. */
  waits: "pending" | "never" | null;
}
/** `useLoad` for the pages that count the steps. While they are worked out it asks again by itself. */
export function useAnswer<T>(key: string | null, read: () => Promise<T>, onStop: (e: ApiError) => void): Answered<T> {
  const loaded = useLoad(key, read, onStop);
  const code = loaded.error?.code;
  const waits = code === "steps_pending" ? "pending" : code === "steps_never" ? "never" : null;
  useWhileSeen(() => { if (!loaded.busy) loaded.again(); }, waits === "pending" ? 4000 : null);
  return { ...loaded, waits };
}

/** A place for something of ours in a part of the library that takes none: `find` says where in `box`, again whenever it is drawn anew. */
export function usePlaceIn(box: () => HTMLElement | null, find: (box: HTMLElement) => Element | null | undefined, name: string, first = false): HTMLElement | null {
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const boxOf = useEffectEvent(box);
  const findIn = useEffectEvent(find);
  useEffect(() => {
    const within = boxOf();
    if (!within) return;
    let made: HTMLElement | null = null;
    let gone = false;
    const look = () => {
      const at = findIn(within);
      if (gone || !at || made?.parentElement === at) return;
      made?.remove();
      made = document.createElement("span");
      made.className = name;
      if (first) at.prepend(made);
      else at.append(made);
      setPlace(made);
    };
    const seen = new MutationObserver(look);
    seen.observe(within, { childList: true, subtree: true });
    queueMicrotask(look);
    return () => { gone = true; seen.disconnect(); made?.remove(); };
  }, [name, first]);
  return place;
}

/** One thing a person asked for: it is on its way, it went well, or it says why not. */
export function useAct(onStop?: (e: ApiError) => void) {
  const [busy, setBusy] = useState(false);
  const [fault, setFault] = useState("");
  const act = <T,>(what: () => Promise<T>, done?: (answer: T) => void) => {
    setBusy(true);
    setFault("");
    return what()
      .then(done, (e: ApiError) => {
        setFault(e.message);
        onStop?.(e);
      })
      .finally(() => setBusy(false));
  };
  return { busy, fault, setFault, act };
}

/** Calls again and again while the page is in sight, and at once when it comes back. */
export function useWhileSeen(run: () => void, every: number | null): void {
  const tick = useEffectEvent(() => {
    if (document.visibilityState === "visible") run();
  });
  useEffect(() => {
    if (every === null) return;
    const now = () => tick();
    const timer = setInterval(now, every);
    window.addEventListener("focus", now);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", now);
    };
  }, [every]);
}

/** The kept view a page is set up by (T088), as this window chose it: another window may have changed it since. */
export interface Base {
  page: string;
  /** Which table of the page it sets up. */
  table: string;
  id: number;
  state: KeptState;
}
/** What of a view belongs to a step in the history of the browser. */
interface Step {
  /** `null`: none is on. */
  base?: Base | null;
  /** How its table stood when the step was left, with what was changed and not kept. */
  now?: { plan: number; table: TableState };
}
const steps = new Map<string, Step>();
const inHistory = () => window.history.state as { key?: string; viewed?: Step & { key: string; who?: number } } | null;
/** From this window, or after a reload from the history itself: there it stands for whoever was signed in. */
function recall(key: string): Step | undefined {
  const there = inHistory()?.viewed;
  return steps.get(key) ?? (there?.key === key && there.who === person() ? there : undefined);
}
/** Safari takes a hundred of them in half a minute, and the address needs its own too. */
const APART = 500;
/** The step whose newest state is not in the history yet, when it was written there last, and the clock until it may be again. */
const waits = { key: null as string | null, last: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined };
/**
 * Written into the step of the browser too, right after what was changed: when the page goes, Chromium takes it no more.
 * A width that is pulled changes at every move, so between two of them there is a pause.
 */
function engrave(key: string): void {
  clearTimeout(waits.timer);
  waits.key = key;
  waits.timer = setTimeout(engraveNow, Math.max(0, waits.last + APART - Date.now()));
}
/** At once, before a press that may lead away from the step. */
function engraveNow(): void {
  const { key } = waits;
  clearTimeout(waits.timer);
  waits.key = null;
  if (key === null || !steps.has(key) || (inHistory()?.key ?? "default") !== key) return;
  waits.last = Date.now();
  try {
    window.history.replaceState({ ...inHistory(), viewed: { ...steps.get(key), key, who: person() } }, "");
  } catch {
    engrave(key); // the browser takes no more of them for a moment
  }
}
/** Which view is on at this step. */
export function noteBase(key: string, base: Base | null): void {
  if (!base && !recall(key)?.base) return;
  write(steps, key, { ...recall(key), base });
  engrave(key);
}

/** The view that a page is opened with, until its table is drawn. */
let opening: Base | null = null;
export const openTable = (next: Base) => void (opening = next);
/** The view that is on at a step: the one the page is being opened with, or the one Back and a reload find. */
export const baseAt = (key: string, page: string): Base | null => [opening, recall(key)?.base].find((b) => b?.page === page) ?? null;

export interface Table {
  state: TableState;
  onState: (next: TableState) => void;
  /** As a kept view has it; `null`: with the person's own columns again. `at`: what the view holds of the address. */
  onView: (next: TableState | null, at?: KeptState["at"]) => void;
  /** What stands there is that of a view from now on, or it is no more. */
  onLent: (lent: boolean) => void;
}
/** What a list is left with: its page too, where the server gives it out in parts. */
type Left = Pick<TableState, "sort" | "filters" | "page">;
const setUp = ({ widths, order, hidden }: TableState) => ({ widths, order, hidden });
/**
 * Widths, order and hidden columns are the person's own and stay. A sort or a filter of last week would hide rows, so it
 * ends with the page. While a kept view is on (`lent`), its columns are the view's, and the person's own wait unchanged.
 */
export function useTable(name: string, plan: number, before?: Left): Table {
  const { key } = useLocation();
  const [kept, keep] = useStored<Partial<TableState>>(`table.${name}`, {});
  const own = (): TableState => ({ ...emptyState, ...kept, sort: [], filters: {}, page: 1 });
  const begin = (left?: Left) => {
    const step = recall(key);
    const of = [left ? null : opening, step?.base].find((b) => b?.table === name);
    if (!of) return { plan, name, lent: false, table: { ...own(), ...left } };
    return { plan, name, lent: true, table: of !== opening && step?.now?.plan === plan ? step.now.table : tableOf(of.state) };
  };
  const [now, setNow] = useState(() => begin(before));
  if (now.name !== name) setNow(begin()); // the page shows another table, such as another report
  else if (now.plan !== plan) {
    // And with the plan: a tick from the one before could hide what is new and most urgent in this one. What a view sorts and filters by is chosen for every plan.
    const { sort, filters } = (now.lent && recall(key)?.base?.state.table) || emptyState;
    setNow({ ...now, plan, table: { ...now.table, sort, filters, page: 1 } });
  }
  useEffect(() => {
    if (opening?.table === name) opening = null;
  }, [name]);
  useEffect(() => {
    if (!now.lent || now.name !== name) return;
    write(steps, key, { ...recall(key), now: { plan: now.plan, table: now.table } });
    engrave(key);
  }, [key, name, now]);
  return {
    state: now.table,
    onState: (next) => {
      setNow((n) => ({ ...n, table: next }));
      if (!now.lent && JSON.stringify(setUp(next)) !== JSON.stringify(setUp(now.table))) keep(setUp(next));
    },
    onView: (next) => {
      if (next || now.lent) setNow((n) => ({ ...n, lent: !!next, table: next ?? own() }));
    },
    onLent: (lent) => setNow((n) => ({ ...n, lent })),
  };
}

type Change = Record<string, string | null>;
/** Typed letters go into the address when the next one does not come for so long. */
const PAUSE = 200;
/**
 * What is chosen on a page, kept in its address, so that it can be sent to someone and Back finds it again.
 * The page is drawn a moment after its address changes, with a long list a good moment: so what was chosen last stands
 * in `now`, and every change begins from there and not from what is drawn.
 */
export function useView() {
  const [at, setAt] = useSearchParams();
  const go = useNavigate();
  const { state } = useLocation();
  /** `opens`: this step was made by opening a row, so Back closes it. `typed`: letters that are not in the address yet. */
  const now = useRef({ at, opens: !!state?.opens, typed: null as string | null });
  const there = at.get("q") ?? "";
  // The box keeps the letters itself. Only an address that others changed (Back, a link) changes them.
  const [box, setBox] = useState({ text: there, sent: there, there });
  if (box.there !== there) setBox(there === box.sent ? { ...box, there } : { text: there, sent: there, there });
  useLayoutEffect(() => {
    const typed = (now.current.at.get("q") ?? "") === (at.get("q") ?? "") ? now.current.typed : null;
    now.current = { at, opens: !!state?.opens, typed };
  }, [at, state]);

  const step = (change: Change, replace: boolean, opens: boolean) => {
    const next = new URLSearchParams(now.current.at);
    if ("q" in change) for (const k of ["page", "before"]) next.delete(k); // what is searched for begins at its first page
    for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
    now.current = { at: next, opens, typed: "q" in change ? null : now.current.typed };
    if ("q" in change) setBox((b) => ({ ...b, text: change.q ?? "", sent: change.q ?? "" }));
    setAt(next, { replace, state: { opens } });
  };
  /** The letters that wait, before anything else: Back then finds the list they made. */
  const settle = () => {
    if (now.current.typed !== null) step({ q: now.current.typed }, true, false);
  };
  /** Everything that is chosen changes the step the person is on. */
  const set = (change: Change) => {
    if (!("q" in change)) settle();
    // Another row in the panel that is open: Back closes it still.
    const moves = !!change.open && Object.keys(change).every((k) => k === "open" || k === "part");
    step(change, true, now.current.opens && moves);
  };
  const paused = useEffectEvent(settle);
  const { text, sent } = box;
  useEffect(() => {
    if (text === sent) return;
    const timer = setTimeout(() => paused(), PAUSE);
    return () => clearTimeout(timer);
  }, [text, sent]);
  return {
    /** Empty when nothing is chosen. */
    get: (name: string) => tidy(at.get(name) ?? ""),
    set,
    /** The search of the page, `q` in its address: what stands in its box, and what a letter does. */
    typed: text,
    type: (typed: string) => {
      const letters = fitting(typed, now.current.at);
      now.current.typed = letters === (now.current.at.get("q") ?? "") ? null : letters;
      setBox((b) => ({ ...b, text: letters }));
    },
    /** The key of the row whose panel is open, and the part of the panel to begin at. */
    open: at.get("open"),
    part: at.get("part") ?? "",
    /** A row that is opened is a step of its own, and Back closes it. */
    show: (key: string, part?: string) => {
      settle();
      const change = { open: key, part: part ?? null };
      if (now.current.at.has("open")) set(change); else step(change, false, true);
    },
    /** From one panel to another, such as to a part made for the order: Back returns to the first. */
    follow: (key: string) => {
      settle();
      step({ open: key, part: null }, false, false);
    },
    close: () => {
      settle();
      if (!now.current.at.has("open")) return; // pressed twice
      if (!now.current.opens) return set({ open: null, part: null });
      now.current.at.delete("open");
      void go(-1);
    },
  };
}

/** How far a list or a panel is moved: which line or row stands at its top, the last that begins there or above, and how much of it is above. */
interface Moved {
  top: number;
  line: number;
  over: number;
}
/** Of a long table only the rows near the sight are drawn: they have a number, and the room for the others has none. */
const linesOf = (box: Element) => {
  const table = box.firstElementChild;
  // The rows of a table are at hand: to look for them would go through every cell of thousands of them.
  const all: Element[] = table instanceof HTMLTableElement ? [...table.tBodies].flatMap((part) => [...part.rows]) : [...box.querySelectorAll("li, tbody tr")], numbered = all.filter((l) => l.hasAttribute("aria-rowindex"));
  return numbered.length ? numbered : all;
};
/** So a row goes by its number, and not by its turn among those that are drawn. */
const numberOf = (line: Element, turn: number) => Number(line.getAttribute("aria-rowindex") ?? turn);
const overOf = (box: Element, line: Element) => box.getBoundingClientRect().top - line.getBoundingClientRect().top;
const movedOf = (box: Element): Moved => {
  const lines = box.scrollTop ? linesOf(box) : [];
  const from = box.getBoundingClientRect().top;
  const under = (el: Element) => el.getBoundingClientRect().top > from;
  // A part that begins further down has no line further up, so its lines are not measured one by one.
  let part: { of: Element | null; under: boolean } | undefined;
  const turn = lines.findLastIndex((l) => {
    if (part?.of !== l.parentElement) part = { of: l.parentElement, under: !!l.parentElement && under(l.parentElement) };
    return !part.under && l.clientHeight && !under(l);
  });
  return { top: box.scrollTop, ...(turn < 0 ? { line: -1, over: 0 } : { line: numberOf(lines[turn]!, turn), over: overOf(box, lines[turn]!) }) };
};
/** False: what it was moved to is not there yet. Lines out of sight have a height that is guessed (app.css), so the line counts and not the way to it. */
function moveTo(box: Element | null, { top, line, over }: Moved): boolean {
  if (!box) return false;
  if (line < 0) {
    box.scrollTop = top;
    return Math.abs(box.scrollTop - top) < 2;
  }
  const at = linesOf(box).find((l, turn) => numberOf(l, turn) === line);
  if (!at) return false;
  box.scrollTop += over - overOf(box, at);
  return Math.abs(over - overOf(box, at)) < 2;
}
/** The same of a list, with how far it is moved sideways. */
interface Spot {
  get: () => Moved & { left: number };
  put: (at: Moved, left: number) => void;
}
const spotAt = (at: ReturnType<Spot["get"]>): Spot => {
  let now = at;
  return { get: () => now, put: (at, left) => void (now = { ...at, left }) };
};
const spotAtTop = () => spotAt({ top: 0, line: -1, over: 0, left: 0 });
/** Where a list stood when its page was left: how it was sorted and filtered, and how far it was moved. */
interface Place extends Left {
  plan: number;
  spot: Spot;
}
/** By the step in the history of the browser. */
const places = new Map<string, Place>();
/** The same for what is no list: how far a panel was moved, and what was opened in it. */
const left = new Map<string, Record<string, unknown>>();
/** Whether a list was drawn at this step before: then Back, or a reload, finds it as it was left. */
export const wasHere = (key: string) => places.has(key) || !!recall(key)?.base;
export const forgetPlaces = () => {
  for (const all of [places, steps, left, stays]) all.clear();
};
function write<T>(to: Map<string, T>, key: string, what: T) {
  to.delete(key); // the newest stands last
  to.set(key, what);
  if (to.size <= 50) return;
  const held = new Set([...stays.values()].map((s) => s.key));
  to.delete([...to.keys()].find((k) => !held.has(k))!);
}

// ------------------------------------------------------------------ a page that somebody comes back to

/** Whether a link to a page as a whole finds it as it was left: those of the menu, and of the list of all reports. */
export const FindsAgain = createContext(false);
/** What a link says beside its address. */
export interface Begins {
  /** It leads to the page itself, as the menu does: the page is found as it was left, or with the view that it opens with. At most the period is in the address, and it came from the page before. */
  begins?: boolean;
  /** What of the page has the focus, since what was pressed is gone. */
  focus?: string;
  /** The step whose place this one has taken. */
  resumes?: string;
}
/** How each page was left, by its path: its address, and the step in the history that has the rest of it. */
const stays = new Map<string, { key: string; search: string }>();
/**
 * Over a reload they stand in this tab, for whoever was signed in. They end with the tab and with the sign-in: a filter
 * of last week would hide rows from somebody who has forgotten it. What is to last is kept as a view (KeptViews.tsx).
 */
const STAYS = "nexus.stays";
interface Stays {
  who: number | undefined;
  stays: [string, { key: string; search: string }][];
  places: [string, Omit<Place, "spot"> & { at: ReturnType<Spot["get"]> }][];
  steps: [string, Step][];
}
function holdStays(): void {
  const of = <T,>(from: Map<string, T>) => [...stays.values()].flatMap(({ key }) => (from.has(key) ? [[key, from.get(key)!] as [string, T]] : []));
  const now: Stays = { who: person(), stays: [...stays], places: of(places).map(([key, { spot, ...rest }]) => [key, { ...rest, at: spot.get() }]), steps: of(steps) };
  try {
    sessionStorage.setItem(STAYS, JSON.stringify(now));
  } catch {
    // then the next one begins anew
  }
}
/** The router calls the step that a window is opened at by this name, on every page. */
const OPENED = "default";
/**
 * Whoever opens another page by its address, in the same tab, is at a step of the same name: what is told of it belongs
 * to the page that was left, and its order and filters are never those of the page that is opened now.
 */
const stepOf = (path: string, stay: { key: string; search: string }, here: { pathname: string; search: string }) => {
  if (stay.key !== OPENED && stay.key !== `${OPENED} ${path}`) return stay.key;
  return path === here.pathname && stay.search === setUpOf(path, here.search) ? OPENED : `${OPENED} ${path}`;
};
function findStays(here: { pathname: string; search: string }): void {
  try {
    const was = JSON.parse(sessionStorage.getItem(STAYS) ?? "null") as Stays | null;
    if (!was || was.who !== person()) return;
    const [stepped, placed] = [new Map(was.steps), new Map(was.places)];
    for (const [path, stay] of was.stays) {
      const key = stepOf(path, stay, here);
      stays.set(path, { ...stay, key });
      const [step, place] = [stepped.get(stay.key), placed.get(stay.key)];
      if (step) steps.set(key, step);
      if (place) {
        const { at, ...rest } = place;
        places.set(key, { ...rest, spot: spotAt(at) });
      }
    }
  } catch {
    // written by another version, or by nobody
  }
}
/** Nobody is signed in any more. */
export function dropStays(): void {
  try {
    sessionStorage.removeItem(STAYS);
  } catch {
    // it keeps nothing, as in a private window
  }
}
/** Once, around all pages. The first of them is drawn when the plan is there, which is later. */
export function useStays(): void {
  const { pathname, search } = useLocation();
  const find = useEffectEvent(() => findStays({ pathname, search }));
  useLayoutEffect(() => {
    find();
    window.addEventListener("pagehide", holdStays);
    return () => window.removeEventListener("pagehide", holdStays);
  }, []);
}
/** The new step has all that the one of before had, and from then on each has its own. Asked twice, it does it once. */
function takeOver(key: string, from: string): void {
  const place = places.get(from);
  if (place && !places.has(key)) write(places, key, { ...place, spot: spotAt(place.spot.get()) });
  if (steps.has(from) && !steps.has(key)) write(steps, key, { ...steps.get(from) });
  // What was pressed last there was the way out of the page.
  if (left.has(from) && !left.has(key)) write(left, key, { ...left.get(from), pressed: undefined });
}
/** What of an address says how a page is set up. The question that is open in a page of Settings is no part of it. */
const setUpOf = (path: string, search: string, without: string[] = path.startsWith("/settings") ? ["open", "of", "part"] : []) => {
  const at = new URLSearchParams(search);
  for (const name of [...without, "kept"]) at.delete(name);
  return at.toString();
};
/**
 * Around each page. From the menu it is found as it was left: its filters, search, order, open panel and place. A link
 * with choices of its own opens it as it says, and the menu on the page itself begins it anew. False: it is not there yet.
 */
export function useStay(): boolean {
  const { key, pathname, search, state } = useLocation();
  const go = useNavigate();
  const how = useNavigationType();
  const { begins, resumes } = (state ?? {}) as Begins;
  const [first] = useState(() => {
    const of = setUpOf(pathname, search, ["open", "part"]);
    // A link to one order is a look at it: what somebody had chosen for the list is not lost by it.
    const looks = how !== "POP" && !begins && !resumes && new URLSearchParams(search).has("open");
    return { key, was: begins ? stays.get(pathname) : undefined, looks: looks ? of : null };
  });
  const back = first.key === key ? first.was : undefined;
  if (resumes) takeOver(key, resumes); // before the page is drawn, since its list asks for it then
  const resume = useEffectEvent(() => void go({ pathname, search: back!.search }, { replace: true, state: { ...(state as object), begins: false, opens: false, resumes: back!.key } }));
  const looks = useRef(first.looks);
  useLayoutEffect(() => {
    if (back) return resume();
    if (looks.current === setUpOf(pathname, search, ["open", "part"])) return;
    looks.current = null;
    stays.set(pathname, { key, search: setUpOf(pathname, search) });
  }, [back, key, pathname, search]);
  return !back;
}

export interface ListState extends Table {
  name: string;
  spot: Spot;
}
/**
 * The state of a page's table. Back from another page finds the list as it was left: the same rows, at the same place.
 * `of` names what the list shows, such as its view: when that changes, it begins at its top.
 */
export function useList(name: string, plan: number, of = ""): ListState {
  const { key } = useLocation();
  const [before] = useState(() => {
    const place = places.get(key); // a step that is new has a key of its own
    return place?.plan === plan ? place : undefined;
  });
  const table = useTable(name, plan, before && { sort: before.sort, filters: before.filters, page: before.page });
  const [now, setNow] = useState({ of, spot: before?.spot ?? spotAtTop() });
  const { sort, filters, page } = table.state;
  if (now.of !== of) {
    setNow({ of, spot: spotAtTop() });
    if (page !== 1) table.onState({ ...table.state, page: 1 });
  }
  const { spot } = now;
  useEffect(() => {
    write(places, key, { plan, sort, filters, page, spot });
  }, [key, plan, sort, filters, page, spot]);
  return { ...table, name, spot };
}
/** What may lead away from a page. The click too: a list that still runs out moves on between the press and it. */
const HANDS = ["pointerdown", "keydown", "click"];
/** Puts the table inside `box` where `spot` says as soon as it is in sight, and writes down where it is moved to. */
export function useSpot(box: RefObject<HTMLElement | null>, spot: Spot): void {
  const put = useRef<HTMLElement | null>(null);
  /** How often it is still put there: until then nobody moved it. */
  const turns = useRef(0);
  /** The exact place is still owed. It outlives a drawing of the page, or the press after it would owe nothing. */
  const owes = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const room = scroller(box.current?.querySelector("table"));
    if (!room) return;
    const settle = () => {
      // A panel on a phone takes the place of the list, and a browser may then forget how far it was moved.
      if (!room.clientHeight) put.current = null;
      else if (put.current !== room) {
        put.current = room;
        const at = spot.get();
        room.scrollLeft = at.left;
        // Rows that come in sight take their own height, and move it once more.
        turns.current = at.top ? 6 : 0;
        const again = () => {
          if (!moveTo(room, at)) room.scrollTop = at.top;
          if (turns.current && turns.current--) requestAnimationFrame(again);
        };
        again();
      }
    };
    const exactly = () => {
      if (!owes.current) return;
      clearTimeout(owes.current);
      owes.current = undefined;
      if (room.isConnected && room.clientHeight) spot.put(movedOf(room), room.scrollLeft);
    };
    const moved = (e: Event) => {
      if (e.target !== room || isLate(e) || put.current !== room || !room.clientHeight || turns.current) return;
      spot.put({ top: room.scrollTop, line: -1, over: 0 }, room.scrollLeft);
      clearTimeout(owes.current);
      owes.current = setTimeout(exactly, 250); // not between two turns of a wheel, and at once before a press that may lead away
    };
    settle();
    const watch = new ResizeObserver(settle);
    watch.observe(room);
    for (const hand of HANDS) document.addEventListener(hand, exactly, { capture: true, passive: true });
    document.addEventListener("scroll", moved, { capture: true, passive: true }); // each step: the room itself is not told of all (calm.ts)
    return () => {
      watch.disconnect();
      for (const hand of HANDS) document.removeEventListener(hand, exactly, { capture: true });
      document.removeEventListener("scroll", moved, { capture: true });
    };
  });
}
/** What is moved as a whole: a panel, and a page that is no list. */
const WHOLE = [".hd-panel-body", ".nx-scroll"];
/** What was pressed last on a page, by what it says: Back puts the focus there again. */
interface Pressed {
  name: string;
  /** Which of those that say the same. */
  nth: number;
}
const PRESSED = "a[href], button, [role=button]";
const named = (el: Element) => [el.tagName, el.getAttribute("href"), el.getAttribute("aria-label") ?? el.textContent, el.closest("tr")?.textContent].join("|");
const alike = (name: string) => [...document.querySelectorAll<HTMLElement>(PRESSED)].filter((el) => named(el) === name);
/** A press on a row counts as one on what opens it. */
function pressedAt(target: EventTarget | null): Pressed | undefined {
  if (!(target instanceof Element)) return undefined;
  const el = target.closest<HTMLElement>(PRESSED) ?? target.closest("tr")?.querySelector<HTMLElement>(PRESSED);
  return el ? { name: named(el), nth: alike(named(el)).indexOf(el) } : undefined;
}
/** The folds of the page, by what stands on them. */
const folds = () => {
  const said = new Map<string, number>();
  return [...document.querySelectorAll<HTMLDetailsElement>("details.hd-fold")].map((el) => {
    const name = el.querySelector("summary")!.textContent;
    said.set(name, (said.get(name) ?? 0) + 1);
    return { el, name: `${name}|${said.get(name)}` };
  });
};
/** Once, around all pages: Back finds a panel, and a page that is no list, where they were left, with what was unfolded, and the focus where it was pressed. */
export function useBack(): void {
  const { key, state } = useLocation();
  const resumes = !!(state as Begins | null)?.resumes;
  const how = useNavigationType();
  const last = useRef(key);
  // A link is pressed sooner than the pause between two of them is over.
  useEffect(() => {
    window.addEventListener("click", engraveNow, { capture: true });
    return () => window.removeEventListener("click", engraveNow, { capture: true });
  }, []);
  useLayoutEffect(() => {
    const before = how === "POP" || resumes ? left.get(key) : undefined; // a step that is new has a key of its own
    // A choice on a page is the same step under another key.
    const now = { ...(before ?? (how === "REPLACE" ? left.get(last.current) : undefined)) };
    last.current = key;
    forgetLed();
    write(left, key, now);
    const note = () => WHOLE.forEach((one) => { const box = document.querySelector(one); if (box) now[one] = movedOf(box); });
    /** They stand there when nothing came any more for a moment: a panel that begins at a part of it moves itself there first. */
    let waits = before ? WHOLE.filter((one) => (now[one] as Moved | undefined)?.top) : [];
    let goal = before?.pressed as Pressed | undefined;
    let unfolded = before ? ((now.folds as string[] | undefined) ?? []) : [];
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { waits = []; goal = undefined; unfolded = []; watch.disconnect(); };
    const unfold = () => {
      if (!unfolded.length) return;
      const there = folds().filter((f) => unfolded.includes(f.name));
      there.forEach((f) => { f.el.open = true; });
      unfolded = unfolded.filter((name) => !there.some((f) => f.name === name));
    };
    const focused = () => {
      if (isLed()) goal = undefined;
      const el = goal && alike(goal.name)[goal.nth];
      el?.focus({ preventScroll: true });
      return !goal || (!!el && document.activeElement === el);
    };
    const put = () => waits.map((one) => moveTo(document.querySelector(one), now[one] as Moved)).every(Boolean);
    const settle = () => {
      clearTimeout(timer);
      unfold();
      if (!put()) return;
      timer = setTimeout(() => {
        if (!put()) return settle();
        waits = [];
        if (!unfolded.length && focused()) stop();
      }, 100);
    };
    const watch = new MutationObserver(settle);
    if (waits.length || goal || unfolded.length) {
      watch.observe(document.body, { childList: true, subtree: true });
      settle();
    }
    const moved = ({ target }: Event) => {
      if (waits.length || !(target instanceof Element && WHOLE.some((w) => target.matches(w)))) return;
      clearTimeout(timer);
      timer = setTimeout(note, 100);
    };
    // Whoever moves it goes on from where it stands, and what is pressed may lead away.
    const byHand = ({ type }: Event) => {
      if (waits.length || goal || unfolded.length) stop();
      if (type !== "wheel") note(); // it leads nowhere, and the scroll that it makes is heard
    };
    const press = ({ target }: Event) => {
      now.pressed = pressedAt(target) ?? now.pressed;
      folded();
    };
    const folded = () => { now.folds = [...folds().filter((f) => f.el.open).map((f) => f.name), ...unfolded]; };
    const hands = ["wheel", "touchstart", "pointerdown", "keydown"];
    document.addEventListener("scroll", moved, { capture: true, passive: true });
    document.addEventListener("click", press, { capture: true });
    // A press is heard before the fold opens, and somebody may leave without another one. This event does not bubble.
    document.addEventListener("toggle", folded, { capture: true });
    for (const h of hands) document.addEventListener(h, byHand, { capture: true, passive: true });
    return () => {
      clearTimeout(timer);
      watch.disconnect();
      document.removeEventListener("scroll", moved, { capture: true });
      document.removeEventListener("click", press, { capture: true });
      document.removeEventListener("toggle", folded, { capture: true });
      for (const h of hands) document.removeEventListener(h, byHand, { capture: true });
    };
  }, [key, how, resumes]);
}
/** Something that belongs to this step in the history of the browser, by its name: Back finds it as it was left. Under another name it begins anew. */
export function useStep<T>(name: string, begin: () => T): [T, (next: T) => void] {
  const { key } = useLocation();
  const [now, setNow] = useState(() => ({ name, value: (left.get(key)?.[name] as T | undefined) ?? begin() }));
  if (now.name !== name) setNow({ name, value: begin() });
  // An opened panel is a new step on the same page: what stands there is of that step too.
  const { value } = now;
  useEffect(() => write(left, key, Object.assign(left.get(key) ?? {}, { [name]: value })), [key, name, value]);
  return [value, (next) => setNow({ name, value: next })];
}
/** What was opened in a panel, by its name there: Back finds it open. */
export const useOpened = (name: string): [boolean, (open: boolean) => void] => useStep(name, () => false);
/** The box in which a table is moved. */
function scroller(table: HTMLElement | null | undefined): HTMLElement | null {
  let at = table?.parentElement ?? null;
  while (at && !/auto|scroll/.test(getComputedStyle(at).overflowY)) at = at.parentElement;
  return at;
}
/** Moves the box around it, such as a panel, until it stands at the top. `scrollIntoView` would move the page too. */
export function bring(what: HTMLElement | null | undefined): void {
  const room = scroller(what);
  if (what && room) room.scrollTop += what.getBoundingClientRect().top - room.getBoundingClientRect().top;
}

/** Puts a text on the clipboard. False: the browser refused, so the person has to do it by hand. */
export const copy = (text: string): Promise<boolean> =>
  Promise.resolve().then(() => navigator.clipboard.writeText(text)).then(() => true, () => false);

/** The size of the room a drawing has, before its first picture, or it would be seen growing. `again`: what puts another box in its place. */
export function useRoom(box: RefObject<HTMLElement | null>, first: { w: number; h: number }, again?: unknown) {
  const [size, setSize] = useState(first);
  useLayoutEffect(() => {
    const at = box.current;
    if (!at) return;
    const measure = () => {
      const [w, h] = [at.clientWidth, at.clientHeight];
      if (w) setSize((was) => (was.w === w && was.h === h ? was : { w, h }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const see = new ResizeObserver(measure);
    see.observe(at);
    return () => see.disconnect();
  }, [box, again]);
  return size;
}
/** What was last asked for, once nothing new was for a moment: whoever goes through a row of things quickly asks for the one they stop at. */
export function useSettled<T>(now: T, pause = PAUSE): T {
  const [settled, settle] = useState(now);
  useEffect(() => {
    if (now === settled) return;
    const timer = setTimeout(() => settle(now), pause);
    return () => clearTimeout(timer);
  }, [now, settled, pause]);
  return settled;
}

/** Puts words in a box as if they were typed, so that they can be changed before they are sent. */
export function typeIn(box: HTMLTextAreaElement | null, words: string) {
  if (!box) return;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, words);
  box.dispatchEvent(new Event("input", { bubbles: true }));
  box.focus();
}

/** The first of some rows, and all of them after a press. `left`: so many are not shown. */
export function useFew<T>(rows: T[], most: number): { some: T[]; left: number; more: () => void } {
  const [every, setEvery] = useState(false);
  return { some: every ? rows : rows.slice(0, most), left: every ? 0 : Math.max(0, rows.length - most), more: () => setEvery(true) };
}

/**
 * What a width of the window decides about the page. A browser measures the sheet as if it stood upright before it turns
 * it, and counts the sheets by what stands there then: so while it is printed, that stays which the screen showed.
 */
export function useWindow(query: string): boolean {
  const now = useMedia(query);
  const paper = usePaper();
  const [screen, setScreen] = useState(now);
  if (!paper && screen !== now) setScreen(now);
  return paper ? screen : now;
}

/** Whether it is being printed: what is drawn for paper alone is there before the sheet is laid out. */
export function usePaper(): boolean {
  const [paper, setPaper] = useState(false);
  useEffect(() => {
    const [on, off] = [() => flushSync(() => setPaper(true)), () => setPaper(false)];
    addEventListener("beforeprint", on);
    addEventListener("afterprint", off);
    return () => {
      removeEventListener("beforeprint", on);
      removeEventListener("afterprint", off);
    };
  }, []);
  return paper;
}

/** Set by a press that draws the page anew with the choice in it. */
let chosen = false;
/** For a choice between two views of a page: the bar that it stands in is drawn anew with the other one, and the focus stays on what was pressed. */
export function useStaysPressed(value: string) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!chosen) return;
    chosen = false;
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  }, [value]);
  return { box, pressed: () => void (chosen = true) };
}
