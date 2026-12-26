/** The action ring of whoever is signed in: what stands in its places, and the macros they made (backend/planning/ring.py). */
import { get, read, send, type ApiError } from "./call";

export interface Step {
  label: string;
  /** A page of Nexus with what was chosen there. */
  href: string;
  /** It takes the list there as Excel. */
  do?: "excel";
}
export interface Macro {
  id: string;
  label: string;
  steps: Step[];
}
export interface Ring {
  /** The actions of the ring of a page, from the top to the right, without the eighth. Empty: as Nexus begins. */
  places: string[];
  macros: Macro[];
  /** Sent back with every change, so that no window writes over another (409). 0: nothing was kept yet. */
  version: number;
}
/** The server refuses more. */
export const MOST = { macros: 3, steps: 6, label: 24, said: 120 };

export const ring = () => get<Ring>("/api/ring");
/** With `changed`: the ring as it is now. */
export const ringThere = (e: ApiError): Ring | undefined => (e.body as { ring?: Ring }).ring;
/** What a ring says, whatever turn the server gives the names in it. */
const said = ({ places, macros }: Ring) => JSON.stringify([places, macros.map((m) => [m.id, m.label, m.steps.map((s) => [s.label, s.href, s.do])])]);
/** Pressed again after the answer was lost on its way: what stands there already is this very ring, so it is kept. */
export const keepRing = (of: Ring) =>
  send("/api/ring", of).then(read<Ring>).catch((e: ApiError) => {
    const there = ringThere(e);
    if (there && said(there) === said(of)) return there;
    throw e;
  });
