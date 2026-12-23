import { emptyState, useStored, type TableState } from "hadi-ui";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { ApiError } from "./api";

export interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  busy: boolean;
  again: () => void;
}

/** Reads what `read` gives, and reads it again when `key` changes. What was read stays in sight meanwhile. */
export function useLoad<T>(key: string | null, read: () => Promise<T>, onStop: (e: ApiError) => void): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null; of: string }>({ data: null, error: null, of: "" });
  const [turn, setTurn] = useState(0);
  const wanted = `${turn} ${key}`;
  const start = useEffectEvent(read);
  const stop = useEffectEvent(onStop);
  useEffect(() => {
    if (!key) return;
    let gone = false;
    start().then(
      (data) => {
        if (!gone) setState({ data, error: null, of: wanted });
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
  return { data: key ? state.data : null, error: state.error, busy: !!key && state.of !== wanted, again };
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
export function useTable(name: string, plan: number): [TableState, (next: TableState) => void] {
  const [kept, keep] = useStored<Partial<TableState>>(`table.${name}`, {});
  const [now, setNow] = useState<TableState>({ ...emptyState, ...kept, sort: [], filters: {}, page: 1 });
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
