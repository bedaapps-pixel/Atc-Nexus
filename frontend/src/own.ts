/**
 * What a person set for themselves hangs on the account and follows them to every computer (backend/team/own.py): the
 * widths and columns of each list, the size of a table, the narrow menu, the size of the letters, and that they have seen
 * the tour. The library asks for it by name while a page is drawn (`store` of `HadiProvider`), so whatever is kept with
 * `useStored` under the provider is kept here, and nothing has to be done for it.
 */
import type { HadiStore } from "hadi-ui";
import { send } from "./api/call";

export type Own = Record<string, unknown>;

/** What Nexus itself keeps here, beside the library. */
export const NAMES = {
  /** Which tour was seen last. */
  tour: "tour",
};

/** A width that is pulled changes at every move, so what was set is sent when the hand rests. */
const PAUSE = 800;
/** What was set in this browser before it hung on the account. The first time it is taken from there. */
function inBrowser(name: string): unknown {
  try {
    const text = localStorage.getItem(`hadi.${name}`);
    return text === null ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

export interface OwnStore extends HadiStore {
  /** Sends what waits, such as before somebody signs out. It never fails: what did not arrive waits for the next change. */
  flush: () => Promise<void>;
}
export function storeOf(first: Own, keep: (said: Own) => Promise<unknown> = (said) => send("/api/me/own", { own: said })): OwnStore {
  const kept = new Map(Object.entries(first));
  const waiting = new Map<string, unknown>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = async () => {
    clearTimeout(timer);
    if (!waiting.size) return;
    const said = Object.fromEntries(waiting);
    waiting.clear();
    await keep(said).catch(() => {
      // What was set meanwhile is newer than what comes back.
      for (const [name, value] of Object.entries(said)) if (!waiting.has(name)) waiting.set(name, value);
    });
  };
  return {
    read: (name) => (kept.has(name) ? kept.get(name) : inBrowser(name)),
    write: (name, value) => {
      kept.set(name, value);
      waiting.set(name, value);
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), PAUSE);
    },
    flush,
  };
}
