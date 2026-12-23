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
