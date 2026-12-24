import { emptyState, useStored, type TableState } from "hadi-ui";
import { useCallback, useEffect, useEffectEvent, useRef, useState, type RefObject } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { ApiError } from "./api/call";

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
  const wanted = `${turn} ${key}`;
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

/** Text that is typed into the address. The box keeps the letters itself, since the address takes them a moment later. */
export function useTyped(there: string, put: (text: string) => void): [string, (text: string) => void] {
  const [text, setText] = useState(there);
  const [sent, setSent] = useState(there);
  if (there !== sent) {
    // The address changed: by these letters, or by Back, a link or a button.
    setSent(there);
    setText(there);
  }
  const send = useEffectEvent((next: string) => {
    setSent(next);
    put(next);
  });
  useEffect(() => {
    if (text === there) return;
    const timer = setTimeout(() => send(text), 200);
    return () => clearTimeout(timer);
  }, [text, there]);
  return [text, setText];
}

/** Widths, order and hidden columns are the person's own and stay. A sort or a filter of last week would hide rows, so it ends with the page. */
export function useTable(name: string, plan: number, before?: Pick<TableState, "sort" | "filters">): [TableState, (next: TableState) => void] {
  const [kept, keep] = useStored<Partial<TableState>>(`table.${name}`, {});
  const [now, setNow] = useState<TableState>({ ...emptyState, ...kept, sort: before?.sort ?? [], filters: before?.filters ?? {}, page: 1 });
  const [of, setOf] = useState(plan);
  if (of !== plan) {
    // And with the plan: a tick from the one before could hide what is new and most urgent in this one.
    setOf(plan);
    setNow({ ...now, sort: [], filters: {}, page: 1 });
  }
  return [
    now,
    (next) => {
      setNow(next);
      keep({ widths: next.widths, order: next.order, hidden: next.hidden });
    },
  ];
}

type Change = Record<string, string | null>;
/** What is chosen on a page, kept in its address, so that it can be sent to someone and Back finds it again. */
export function useView() {
  const [at, setAt] = useSearchParams();
  const go = useNavigate();
  const { state } = useLocation();
  /** A row that is opened is a step of its own, and Back closes it. Everything else changes the step the person is on. */
  const set = (change: Change, opens = false) =>
    setAt(
      (old) => {
        const next = new URLSearchParams(old);
        for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
        return next;
      },
      { replace: !opens, state: { opens: opens || (state?.opens && !!change.open && Object.keys(change).every((k) => k === "open" || k === "part")) } },
    );
  const open = at.get("open");
  return {
    /** Empty when nothing is chosen. */
    get: (name: string) => at.get(name) ?? "",
    set,
    /** The key of the row whose panel is open, and the part of the panel to begin at. */
    open,
    part: at.get("part") ?? "",
    show: (key: string, part?: string) => set({ open: key, part: part ?? null }, !open),
    /** From one panel to another, such as to a part made for the order: Back returns to the first. */
    follow: (key: string) => setAt((old) => { const next = new URLSearchParams(old); next.set("open", key); next.delete("part"); return next; }),
    close: () => (state?.opens ? void go(-1) : set({ open: null, part: null })),
  };
}

/** How far a list is moved. */
interface Spot {
  get: () => { top: number; left: number };
  put: (top: number, left: number) => void;
}
const spotAt = (top: number, left: number): Spot => ({ get: () => ({ top, left }), put: (t, l) => void ([top, left] = [t, l]) });
/** Where a list stood when its page was left: how it was sorted and filtered, and how far it was moved. */
interface Place extends Pick<TableState, "sort" | "filters"> {
  plan: number;
  spot: Spot;
}
/** By the step in the history of the browser. */
const places = new Map<string, Place>();
export const forgetPlaces = () => places.clear();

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
  const [now, setNow] = useState({ of, spot: before?.spot ?? spotAt(0, 0) });
  if (now.of !== of) setNow({ of, spot: spotAt(0, 0) });
  const { spot } = now;
  const { sort, filters } = state;
  useEffect(() => {
    places.delete(key); // the newest stands last
    places.set(key, { plan, sort, filters, spot });
    if (places.size > 50) places.delete(places.keys().next().value!);
  }, [key, plan, sort, filters, spot]);
  return { name, state, onState, spot };
}
/** Puts the table inside `box` where `spot` says as soon as it is in sight, and writes down where it is moved to. */
export function useSpot(box: RefObject<HTMLElement | null>, spot: Spot): void {
  const put = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const room = scroller(box.current?.querySelector("table"));
    if (!room) return;
    const settle = () => {
      // A panel on a phone takes the place of the list, and a browser may then forget how far it was moved.
      if (!room.clientHeight) put.current = null;
      else if (put.current !== room) {
        put.current = room;
        const { top, left } = spot.get();
        room.scrollTop = top;
        room.scrollLeft = left;
      }
    };
    const moved = () => {
      if (put.current === room && room.clientHeight) spot.put(room.scrollTop, room.scrollLeft);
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
