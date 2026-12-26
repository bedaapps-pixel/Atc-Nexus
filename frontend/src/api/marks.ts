/** What stands beside an order or a material: that it stands otherwise than in the plan before (R071), the star of whoever is signed in (R072), and the notes of the team (R073). */
import { get, once, query, read, send } from "./call";
import type { IdleMaterial, MaterialRow } from "./materials";
import type { OrderRow, State } from "./orders";
import type { Named } from "./tasks";

export type MarkKind = "order" | "material";
/** What is said of a material first. `idle`: no open order asks for it. */
export type MaterialState = "check" | "short" | "wait" | "enough" | "idle";
/** How it stands in one plan. Of a material the state alone. */
export interface Stand {
  state: State | MaterialState;
  start: string | null;
  /** The day it can start. Of one that is ready it is left out: that is the day of the files. */
  ready: string | null;
}
/** `other`: the same state, with another Start or another day. */
export type What = "better" | "worse" | "new" | "gone" | "other";
export interface Change {
  what: What;
  before: Stand | null;
  now: Stand | null;
}
export interface LastNote {
  /** How many there are. The rest is of the last one. */
  count: number;
  words: string;
  by: string;
  at: string;
}
interface Than {
  revision: number;
  /** The plan that this one is held against. */
  than: { cutoff: string } | null;
  /** Why there is none. `period`: a state of before means nothing for other periods than whole months from the first. */
  why: "none" | "pending" | "never" | "period" | null;
}
/** By the `ref` of an order or `code|unit` of a material. */
export interface Marks extends Than {
  counts: Record<What, number>;
  changed: Record<string, Change>;
  follows: string[];
  notes: Record<string, LastNote>;
}
export interface Followed<Row> {
  key: string;
  /** None: the plan in use does not have it. */
  row: Row | null;
  change: Change | null;
}
/** One that no open order asks for has no figures of any month. */
export type FollowedMaterial = MaterialRow | (Omit<IdleMaterial, "onHand" | "held"> & { conditions: []; /** Not known of one that is only on its way. */ onHand: number | null; held: number | null });
export const materialState = ({ conditions: [first] }: Pick<FollowedMaterial, "conditions">): MaterialState => (first === "risk" ? "wait" : (first ?? "idle"));
export interface Following extends Than {
  /** The star that was given last comes first. */
  orders: Followed<OrderRow>[];
  materials: Followed<FollowedMaterial>[];
}
export interface Remark {
  id: number;
  by: Named;
  at: string;
  words: string;
  mayTakeBack: boolean;
}
export interface Remarks {
  notes: Remark[];
  /** What the row beside them says. */
  last: LastNote | null;
  /** Whether the plan in use has it. What is gone keeps its notes to read, and gets no more. */
  there: boolean;
}

/** Other people write notes, so after a minute it is asked for again. `months`: of materials; 0 for other periods. */
export const marks = (kind: MarkKind, revision: number, months?: number) => once<Marks>(`/api/marks?${query({ kind, revision, months })}`, revision, 60_000);
export const following = (revision: number) => get<Following>(`/api/following?${query({ revision })}`);
/** Of everything of this kind that is followed now. */
export const follow = async (kind: MarkKind, keys: string[], on: boolean) => read<{ follows: string[] }>(await send("/api/follow", { kind, keys, on }));

type About = { kind: MarkKind; key: string };
/** The oldest first. */
export const remarks = ({ kind, key }: About) => get<Remarks>(`/api/remarks?${query({ kind, key })}`);
/** `key`: of the press (`usePress`), so that one that comes twice writes one note. */
export const remark = async (about: About, words: string, key: string) => read<Remarks>(await send("/api/remarks", { about, words, key }));
export const takeBack = async (id: number) => read<Remarks>(await send(`/api/remarks/${id}/back`, {}));
