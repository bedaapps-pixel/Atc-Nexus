/** My own dashboard while I change it: every change is seen at once and sent after it, one after the other, and Undo sends what stood before. */
import { useRef, useState } from "react";
import { ApiError } from "./api/call";
import { boardThere, keep, mine as readMine, show, type Mine } from "./api/dashboard";
import type { Stands } from "./dashboard";
import { MINE } from "./words/dashboard";

interface State {
  of: Stands;
  past: Stands[];
  /** What the server said last, with who else sees it. */
  mine: Mine | null;
  read: Mine | null;
  /** How it stood before the hand that still pulls. */
  before?: Stands;
}
/** So many steps can be taken back. */
const BACK = 30;
/** The database gives the keys of a card in an order of its own. */
const inOrder = (_: string, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).toSorted(([a], [b]) => (a < b ? -1 : 1))) : x);
const same = (a: Stands, b: Stands) => a === b || JSON.stringify([a.rows, a.slicers], inOrder) === JSON.stringify([b.rows, b.slicers], inOrder);
const of = ({ rows, slicers }: Stands): Stands => ({ rows, slicers });
/** What another window or Ask AI made of it stands there now, and what stood here before is one step back. Where nothing stood here yet, the server knows what Ask AI changed since the person was here. */
const taken = (n: State, mine: Mine, read = n.read): State => ({ read, mine, of: of(mine), past: !n.mine ? mine.past : same(mine, n.of) ? n.past : [...n.past, n.of].slice(-BACK) });

/** What a view that was left is still sending: whoever reads the dashboard next waits for it, or it would come back as it was before. */
let sending: Promise<unknown> = Promise.resolve();
const sends = (what: Promise<unknown>) => void (sending = what);
const settled = () => sending.then(() => undefined, () => undefined);
export const readKept = () => settled().then(readMine);

export function useKeeping(read: Mine | null, onStop: (e: ApiError) => void) {
  const [now, setNow] = useState<State>({ of: { rows: [], slicers: [] }, past: [], mine: null, read: null });
  const [fault, setFault] = useState("");
  /** What was not sent yet, and whether something is on its way. */
  const line = useRef<{ next: Stands | null; busy: boolean; version: number }>({ next: null, busy: false, version: 0 });
  // Read anew, such as after Ask AI changed it: what stood before can be brought back. An answer that is older than what was kept here says nothing.
  if (read && read !== now.read) {
    const newer = !now.mine || read.version > now.mine.version;
    setNow(newer ? taken(now, read, read) : { ...now, read });
  }

  const send = (what: Stands, version: number) => {
    const it = line.current;
    it.version = Math.max(it.version, version);
    if (it.busy) return void (it.next = what);
    it.busy = true;
    sends(sendAll(what));
  };
  /** Whether another window was before us: then it is seen as it is now, and what stood here can be brought back. */
  const overtaken = (e: unknown) => {
    const there = e instanceof ApiError ? boardThere(e) : undefined;
    if (there) {
      line.current.version = there.version;
      setNow((n) => taken(n, there));
    }
    return there;
  };
  const sendAll = async (what: Stands) => {
    const it = line.current;
    let last = what;
    try {
      for (let next: Stands | null = what; next; next = it.next) {
        it.next = null;
        last = next;
        const kept: Mine = await keep({ ...next, version: it.version });
        it.version = kept.version;
        setNow((n) => ({ ...n, mine: kept }));
      }
      setFault("");
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      last = it.next ?? last;
      it.next = null;
      const there = overtaken(e);
      // It was kept, and only the answer was lost on the way.
      if (there && same(there, last)) return setFault("");
      setFault(there ? e.message : MINE.notKept(e.message));
      onStop(e);
    } finally {
      it.busy = false;
    }
  };
  const version = now.mine?.version ?? 0;
  return {
    ...now.of,
    mine: now.mine,
    fault,
    /** `sure`: false while a hand still pulls. The step before it is then the one before the pull. */
    change: (next: Partial<Stands>, sure = true) => {
      const stands = { ...now.of, ...next };
      const before = now.before ?? now.of;
      // Let go where it began, or Escape: nothing was pulled.
      const over = sure || same(before, stands);
      setNow((n) => ({ ...n, of: stands, past: sure && !same(before, stands) ? [...n.past, before].slice(-BACK) : n.past, before: over ? undefined : before }));
      if (sure) send(stands, version);
    },
    undo: now.past.length
      ? () => {
          const stands = now.past.at(-1)!;
          setNow((n) => ({ ...n, of: stands, past: n.past.slice(0, -1), before: undefined }));
          send(stands, version);
        }
      : undefined,
    again: () => send(now.of, version),
    /** To whom it is shown. It is a change of the same dashboard, so it stands in the same line. */
    share: async (who: number[]) => {
      const it = line.current;
      while (it.busy) await settled();
      it.busy = true;
      const answer = show(who, Math.max(it.version, version));
      sends(answer.catch(() => undefined));
      try {
        const kept = await answer;
        it.version = kept.version;
        setNow((n) => ({ ...n, mine: kept }));
      } catch (e) {
        // What waits behind it was made from what stood here before: it would write over the other window.
        if (overtaken(e)) it.next = null;
        throw e;
      } finally {
        it.busy = false;
        const { next } = it;
        it.next = null;
        if (next) send(next, it.version);
      }
    },
  };
}
