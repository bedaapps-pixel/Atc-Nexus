import { emptyState, useStored, type TableState } from "hadi-ui";
import { createContext, use, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useLocation, useNavigate, useNavigationType, useSearchParams } from "react-router";
import { ApiError } from "./api/call";

/** Which writing of the plan the pages show (`Data.written`). When it is another one, all that they have read is read again. */
export const Written = createContext(0);

export interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  busy: boolean;
  /** What is in sight answers another question than the one that is on its way, such as another period. */
  old: boolean;
  again: () => void;
}

/** Reads what `read` gives, and reads it again when `key` changes. What was read stays in sight meanwhile. */
export function useLoad<T>(key: string | null, read: () => Promise<T>, onStop: (e: ApiError) => void): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; of: string; key: string | null }>({ data: null, error: null, of: "", key: null });
  const [turn, setTurn] = useState(0);
  const wanted = `${turn} ${use(Written)} ${key}`;
  const start = useEffectEvent(read);
  const stop = useEffectEvent(onStop);
  useEffect(() => {
    if (!key) return;
    let gone = false;
    start().then(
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
    };
  }, [key, wanted]);
  const again = useCallback(() => setTurn((t) => t + 1), []);
  return { data: key ? state.data : null, error: state.error, busy: !!key && state.of !== wanted, old: state.key !== key, again };
}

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

/** The view that a page is opened with (T088), until its table is drawn. `id`: which of the kept ones. */
interface Opening {
  /** Which table it is of. */
  name: string;
  id: number;
  table: TableState;
}
let opening: Opening | null = null;
export const openTable = (next: Opening) => void (opening = next);
/** The view this page is being opened with. */
export const openedWith = () => opening?.id ?? null;

/** Widths, order and hidden columns are the person's own and stay. A sort or a filter of last week would hide rows, so it ends with the page. */
export function useTable(name: string, plan: number, before?: Pick<TableState, "sort" | "filters">): [TableState, (next: TableState) => void] {
  const [kept, keep] = useStored<Partial<TableState>>(`table.${name}`, {});
  const begin = (): TableState => (!before && opening?.name === name ? opening.table : { ...emptyState, ...kept, sort: before?.sort ?? [], filters: before?.filters ?? {}, page: 1 });
  const [now, setNow] = useState(begin);
  const [of, setOf] = useState({ plan, name });
  if (of.name !== name) {
    // The page shows another table, such as another report.
    setOf({ plan, name });
    setNow(begin);
  } else if (of.plan !== plan) {
    // And with the plan: a tick from the one before could hide what is new and most urgent in this one.
    setOf({ plan, name });
    setNow({ ...now, sort: [], filters: {}, page: 1 });
  }
  const settle = useEffectEvent(() => {
    if (opening?.name !== name) return;
    const { widths, order, hidden } = opening.table;
    opening = null;
    keep({ widths, order, hidden });
  });
  useEffect(() => settle(), [name]);
  return [
    now,
    (next) => {
      setNow(next);
      keep({ widths: next.widths, order: next.order, hidden: next.hidden });
    },
  ];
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
    get: (name: string) => at.get(name) ?? "",
    set,
    /** The search of the page, `q` in its address: what stands in its box, and what a letter does. */
    typed: text,
    type: (letters: string) => {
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
const linesOf = (box: Element) => [...box.querySelectorAll("li, tbody tr")];
const overOf = (box: Element, line: Element) => box.getBoundingClientRect().top - line.getBoundingClientRect().top;
const movedOf = (box: Element): Moved => {
  const lines = box.scrollTop ? linesOf(box) : [];
  const line = lines.findLastIndex((l) => l.clientHeight && overOf(box, l) >= 0);
  return { top: box.scrollTop, line, over: line < 0 ? 0 : overOf(box, lines[line]!) };
};
/** False: what it was moved to is not there yet. Lines out of sight have a height that is guessed (app.css), so the line counts and not the way to it. */
function moveTo(box: Element | null, { top, line, over }: Moved): boolean {
  if (!box) return false;
  if (line < 0) {
    box.scrollTop = top;
    return Math.abs(box.scrollTop - top) < 2;
  }
  const at = linesOf(box)[line];
  if (!at) return false;
  box.scrollTop += over - overOf(box, at);
  return Math.abs(over - overOf(box, at)) < 2;
}
/** The same of a list, with how far it is moved sideways. */
interface Spot {
  get: () => Moved & { left: number };
  put: (at: Moved, left: number) => void;
}
const spotAtTop = (): Spot => {
  let now = { top: 0, line: -1, over: 0, left: 0 };
  return { get: () => now, put: (at, left) => void (now = { ...at, left }) };
};
/** Where a list stood when its page was left: how it was sorted and filtered, and how far it was moved. */
interface Place extends Pick<TableState, "sort" | "filters"> {
  plan: number;
  spot: Spot;
}
/** By the step in the history of the browser. */
const places = new Map<string, Place>();
/** The same for what is no list: how far a panel was moved, and what was opened in it. */
const left = new Map<string, Record<string, unknown>>();
/** Whether a list was drawn at this step before: then Back finds it as it was left. */
export const wasHere = (key: string) => places.has(key);
export const forgetPlaces = () => {
  places.clear();
  left.clear();
};
function write<T>(to: Map<string, T>, key: string, what: T) {
  to.delete(key); // the newest stands last
  to.set(key, what);
  if (to.size > 50) to.delete(to.keys().next().value!);
}

export interface ListState {
  name: string;
  state: TableState;
  onState: (next: TableState) => void;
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
  const [state, onState] = useTable(name, plan, before);
  const [now, setNow] = useState({ of, spot: before?.spot ?? spotAtTop() });
  if (now.of !== of) setNow({ of, spot: spotAtTop() });
  const { spot } = now;
  const { sort, filters } = state;
  useEffect(() => {
    write(places, key, { plan, sort, filters, spot });
  }, [key, plan, sort, filters, spot]);
  return { name, state, onState, spot };
}
/** Puts the table inside `box` where `spot` says as soon as it is in sight, and writes down where it is moved to. */
export function useSpot(box: RefObject<HTMLElement | null>, spot: Spot): void {
  const put = useRef<HTMLElement | null>(null);
  /** How often it is still put there: until then nobody moved it. */
  const turns = useRef(0);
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
    let timer: ReturnType<typeof setTimeout> | undefined;
    const moved = () => {
      if (put.current !== room || !room.clientHeight || turns.current) return;
      spot.put({ top: room.scrollTop, line: -1, over: 0 }, room.scrollLeft);
      clearTimeout(timer);
      timer = setTimeout(() => room.isConnected && room.clientHeight && spot.put(movedOf(room), room.scrollLeft), 100);
    };
    settle();
    const watch = new ResizeObserver(settle);
    watch.observe(room);
    room.addEventListener("scroll", moved, { passive: true });
    return () => {
      watch.disconnect();
      room.removeEventListener("scroll", moved);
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
const PRESSED = "a[href], button";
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
  const { key } = useLocation();
  const how = useNavigationType();
  const last = useRef(key);
  useLayoutEffect(() => {
    const before = how === "POP" ? left.get(key) : undefined; // a step that is new has a key of its own
    // A choice on a page is the same step under another key.
    const now = { ...(before ?? (how === "REPLACE" ? left.get(last.current) : undefined)) };
    last.current = key;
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
    const byHand = () => {
      if (waits.length || goal || unfolded.length) stop();
      note();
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
  }, [key, how]);
}
/** Something that belongs to this step in the history of the browser, by its name: Back finds it as it was left. Under another name it begins anew. */
export function useStep<T>(name: string, begin: () => T): [T, (next: T) => void] {
  const { key } = useLocation();
  const [now, setNow] = useState(() => ({ name, value: (left.get(key)?.[name] as T | undefined) ?? begin() }));
  if (now.name !== name) setNow({ name, value: begin() });
  return [now.value, (value) => { setNow({ name, value }); left.set(key, Object.assign(left.get(key) ?? {}, { [name]: value })); }];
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
