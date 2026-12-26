/**
 * All that every page has to know before it asks for its figures, in one answer: who is there, the plans and the kept
 * views. index.html asks for it while the program is still on its way, so nothing waits for the other. Without it (the
 * version before answers, or the line broke) each part is asked for by itself, as after a sign-in.
 */
import { get, showing } from "./call";
import type { Data } from "./data";
import { keep, me, person, type Me, type User } from "./session";
import { noteAll, viewsKnown, type KeptView } from "./views";

interface Start {
  me: Me;
  /** `null`: nobody is signed in, or somebody who has to choose a password first. */
  data: Data | null;
  views: Record<string, KeptView[]> | null;
}

const ask = () => get<Start>("/api/start").catch(() => null);

let begun: Promise<Start | null> | null = null;
let plans: Data | null = null;
/** Once, before anything is drawn. */
export const begin = () => void (begun = ask());

/** Who is there. `onPlans`: the plans came along, so what the page shows can be asked for already. */
export async function whoIsThere(onPlans: (data: Data) => void): Promise<User | null> {
  const asked = begun;
  begun = null;
  const all = await asked;
  if (!all) return me();
  const user = keep(all.me);
  if (all.data) {
    plans = all.data;
    showing(all.data.written);
    noteAll(all.views ?? {});
    onPlans(all.data);
  }
  return user;
}

/** The plans: those that came with the beginning, for the first who asks, and from then on as the server has them. */
export async function readPlans(): Promise<Data> {
  const first = plans;
  if (first) {
    queueMicrotask(() => (plans = null)); // StrictMode asks twice in one go while Nexus is being developed
    return first;
  }
  // Somebody signed in here. The kept views come along, or each page would wait for its own.
  const all = viewsKnown("materials") ? null : await ask();
  // Whoever asked may have signed out since, and somebody else come.
  if (all?.data && all.me.user?.id === person()) {
    noteAll(all.views ?? {});
    return all.data;
  }
  return get<Data>("/api/data");
}
