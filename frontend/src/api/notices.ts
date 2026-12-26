/** Notices (T124): what concerns whoever is signed in. How many are unread comes with the question of the minute (`Glance`). */
import type { FileKind } from "./ai";
import type { MarkKind, MaterialState } from "./marks";
import type { State } from "./orders";
import type { Condition } from "./materials";
import type { Named } from "./tasks";
import { get, query, read, send } from "./call";

/** What the new plan says of a thing that a task is about. `gone`: it is not in it. */
export type Changed = { label: string } & (
  | { kind: "order"; now: State | "gone" }
  /** `idle`: no open order asks for it. */
  | { kind: "material"; now: Exclude<Condition, "risk"> | "idle" | "gone" }
  | { kind: "supplier"; now: "late" | "on_time" | "gone" }
  /** `day`: another day than before. */
  | { kind: "delivery"; now: "late" | "day" | "gone" }
);
/** Something followed that stands otherwise. The days are there when they are other ones: before, and now. */
export interface FollowedChange {
  kind: MarkKind;
  label: string;
  /** Empty: that plan did not have it, or this one does not. */
  before: State | MaterialState | "";
  now: State | MaterialState | "";
  start?: [string | null, string | null];
  ready?: [string | null, string | null];
}
interface About {
  given: { due: string | null };
  handed: { due: string | null };
  /** `to`: who has it now. */
  taken: { to: string };
  said: { words: string };
  done: object;
  /** Both in the words of the server. */
  rights: { role: string; given: string[] };
  /** A report that came by itself, and an alert: `names` are the first of those that are new. */
  paper: { title: string; paper: string; files: FileKind[]; rows: number; cutoff: string };
  alert: { title: string; new: number; all: number; names: string[]; cutoff: string; table: string };
  /** An answer of the assistant that a colleague shows. `ask`: its key. */
  shared: { title: string; ask: string };
  /** Whoever wrote it shows me the dashboard they made. */
  shown: object;
  /** `tasks`: how many of mine speak of something that changed; `more`: so many things are not named. */
  plan: { did: "published" | "used_again"; cutoff: string; tasks: number; things: Changed[]; more: number };
  /** What of all that I follow stands otherwise in the new plan (R072). */
  followed: { did: "published" | "used_again"; cutoff: string; followed: FollowedChange[]; /** So many are not named. */ others: number };
}
export type Notice = {
  [K in keyof About]: { id: number; kind: K; at: string; read: boolean; by: Named; task: { id: number; title: string } | null; of: About[K] };
}[keyof About];
export interface Unread {
  unread: number;
  /** The number of the newest unread one. */
  newest: number | null;
}
export interface Notices extends Unread {
  /** The newest first. */
  rows: Notice[];
  /** Asks for those that follow. */
  next: number | null;
}

export const notices = (before?: number) => get<Notices>(`/api/notices?${query({ before })}`);
/** `until`: the newest that was in sight; what came meanwhile stays unread. `one`: that one alone. */
export const markRead = async (which: { until: number } | { one: number }) => read<Unread>(await send("/api/notices/read", which));
