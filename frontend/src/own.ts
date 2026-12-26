/**
 * What a person set for themselves hangs on the account and follows them to every computer (backend/team/own.py): the
 * widths and columns of each list, the size of a table, the size of the letters, and that they have seen
 * the tour and what is new. The library asks for it by name while a page is drawn (`store` of `HadiProvider`), so whatever is kept with
 * `useStored` under the provider is kept here, and nothing has to be done for it.
 */
import type { HadiStore } from "hadi-ui";
import { ApiError, send } from "./api/call";

export type Own = Record<string, unknown>;

/** What Nexus itself keeps here, beside the library. */
export const NAMES = {
  /** Which tour was seen last. */
  tour: "tour",
  /** Up to which release they have seen what is new (unread.ts). */
  news: "news",
  size: "size",
};

/** Kept by an earlier version and asked for by the library still: at a desk the menu is always narrow (the owner's wish), also for whoever left it wide. */
const GONE = new Set(["menu.narrow"]);

/** How large the letters are, and how much room stands around them (size.css). */
export interface Size {
  text: "normal" | "large" | "larger";
  room: "compact" | "comfortable";
}
export const USUAL: Size = { text: "normal", room: "compact" };
const TEXTS = { normal: 13, large: 15, larger: 17 };
/** As it was kept. What a later or an earlier version wrote there and this one does not know is as Nexus begins. */
export function sizeOf(kept: unknown): Size {
  const { text, room } = (kept ?? {}) as Partial<Size>;
  return { text: text && Object.hasOwn(TEXTS, text) ? text : USUAL.text, room: room === "comfortable" ? room : USUAL.room };
}
/** By how much a column is wider than it was drawn, so that a figure that fits in it still does. The numbers are the letters of a table in size.css. */
export const wider = ({ text }: Size) => TEXTS[text] / TEXTS.normal;

/** A width that is pulled changes at every move, so what was set is sent when the hand rests. */
const PAUSE = 800;
/** What did not arrive is tried again after so long. */
const AGAIN = 30_000;
/** What was set in this browser before it hung on the account. It counts here until it is set anew. */
function inBrowser(name: string): unknown {
  try {
    const text = localStorage.getItem(`hadi.${name}`);
    return text === null ? undefined : JSON.parse(text);
  } catch {
    return undefined;
  }
}

export interface OwnStore extends HadiStore {
  /** Sends what waits, such as before somebody signs out. It never fails: what did not arrive waits and is tried again. */
  flush: () => Promise<void>;
  /** What did not arrive yet. */
  unsent: () => Own;
  /** From now on it sends, until what comes back is called: then somebody else may be signed in, and it says nothing more. */
  live: () => () => void;
}
/** What the server says to something it will never keep. */
const FOR_GOOD = ["bad_request", "too_many", "too_large"];
const toServer = (said: Own) => send("/api/me/own", { own: said }, { keepalive: JSON.stringify(said).length < 20_000 }); // a browser lets 64 KB outlive the page
export function storeOf(first: Own, before: Own = {}, keep: (said: Own) => Promise<unknown> = toServer): OwnStore {
  const kept = new Map(Object.entries({ ...first, ...before }));
  const waiting = new Set(Object.keys(before));
  /** What is on its way, one after the other: so nothing older arrives after what is newer. */
  let going: Promise<void> = Promise.resolve();
  let under: string[] = [];
  let on = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), ms);
  };
  const values = (names: Iterable<string>): Own => Object.fromEntries([...names].map((name) => [name, kept.get(name)]));
  const post = async () => {
    clearTimeout(timer);
    if (!on || !waiting.size) return;
    const names = (under = [...waiting]);
    waiting.clear();
    try {
      await keep(values(names));
    } catch (e) {
      // What the server refuses for good would be refused for ever. The rest goes again, as it stands by then.
      if (!(e instanceof ApiError && FOR_GOOD.includes(e.code))) {
        for (const name of names) waiting.add(name);
        wait(AGAIN);
      }
    }
    under = [];
  };
  const flush = () => (going = going.then(post));
  /** The page goes away, so this cannot wait for its turn. */
  const leave = () => void post();
  return {
    read: (name) => (GONE.has(name) ? undefined : kept.has(name) ? kept.get(name) : inBrowser(name)),
    write: (name, value) => {
      kept.set(name, value);
      waiting.add(name);
      wait(PAUSE);
    },
    flush,
    unsent: () => values([...under, ...waiting]),
    live: () => {
      on = true;
      if (waiting.size) wait(PAUSE);
      window.addEventListener("pagehide", leave);
      return () => {
        on = false;
        clearTimeout(timer);
        window.removeEventListener("pagehide", leave);
      };
    },
  };
}
