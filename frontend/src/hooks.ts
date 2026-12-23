import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { ApiError, get } from "./api";

export interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  busy: boolean;
  again: () => void;
}

/** Reads an address, and reads it again when it changes. What was read stays in sight meanwhile. */
export function useLoad<T>(url: string | null, onStop: (e: ApiError) => void): Loaded<T> {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: ApiError | null }>({ url: null, data: null, error: null });
  const [turn, setTurn] = useState(0);
  const [done, setDone] = useState("");
  const wanted = `${turn} ${url}`;
  const stop = useEffectEvent(onStop);
  useEffect(() => {
    if (!url) return;
    const quit = new AbortController();
    get<T>(url, quit.signal).then(
      (data) => {
        setState({ url, data, error: null });
        setDone(wanted);
      },
      (e: unknown) => {
        if (quit.signal.aborted) return;
        const error = e instanceof ApiError ? e : new ApiError("fault", "This page could not be read.", 0);
        setState((s) => ({ ...s, url, error }));
        setDone(wanted);
        stop(error);
      },
    );
    return () => quit.abort();
  }, [url, wanted]);
  const again = useCallback(() => setTurn((t) => t + 1), []);
  return { data: url ? state.data : null, error: state.error, busy: !!url && done !== wanted, again };
}

/** Calls again and again while the page is in sight, and at once when it comes back. */
export function useWhileSeen(run: () => void, every: number | null): void {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    if (every === null) return;
    const tick = () => document.visibilityState === "visible" && latest.current();
    const timer = setInterval(tick, every);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [every]);
}
