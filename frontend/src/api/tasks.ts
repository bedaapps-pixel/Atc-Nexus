/** Tasks (T121): one person at a time, two clocks, and a history that stays. The days are counted by the server, in the calendar of Riyadh. */
import type { Condition } from "./materials";
import type { State } from "./orders";
import { get, query, read, send, type ApiError } from "./call";
import type { Unread } from "./notices";

export type TaskView = "mine" | "team" | "done";
export interface Named {
  id: number;
  fullName: string;
  photo: number | null;
}
/** What a task is about, by its own name, which holds in every plan: the `ref` of an order, `code|unit` of a material, the `key` of a supplier, `transfer|code|unit` of a delivery, the `id` of a report. */
export type AboutKind = "order" | "material" | "supplier" | "delivery" | "report";
export interface AboutKey {
  kind: AboutKind;
  key: string;
}
export interface TaskRow {
  id: number;
  title: string;
  /** `label`: as a person calls it. */
  about: (AboutKey & { label: string }) | null;
  /** Who has it, or had it when it was completed. */
  person: Named;
  /** Days with that person, and in all. Both stop when it is completed. */
  pending: number;
  days: number;
  /** Wanted by. */
  due: string | null;
  /** That day has passed, and it is open. */
  late: boolean;
  at: string;
  by: Named;
  /** The last thing that was done or written. */
  touched: string;
  done: { at: string; by: Named } | null;
  version: number;
  /** Whether whoever is signed in may hand it over, complete it and change its words. Everybody may write on it. */
  mayDo: boolean;
}
export interface TaskFacts {
  order: { status: State; start: string | null; ready: string | null; product: string; qty: number | null; uom: string };
  /** `conditions`: empty, no open order asks for it. */
  material: { name: string; uom: string; conditions: Condition[]; shortFrom: string | null; waiting: number; onHand: number | null };
  /** Late deliveries, those to bring forward, the days of the oldest late one, and the orders that wait. */
  supplier: { dates: number; earlier: number; oldest: number | null; orders: number };
  delivery: { supplier: string; po: string; name: string; uom: string; due: string | null; usable: string | null; overdue: boolean; qty: number | null };
  /** Nothing more than its name. */
  report: object;
}
/** What a plan says of what the task is about. */
export interface Says<Kind extends AboutKind = AboutKind> {
  revision: number;
  cutoff: string;
  /** Whether that plan has it. */
  there: boolean;
  label: string;
  /** Null when it is not there, or when it is still worked out what its orders wait for. Which ones: by the kind of `about`. */
  facts: TaskFacts[Kind] | null;
}
export type TaskLine = { id: number; by: Named; at: string; words: string } & (
  | { kind: "made" | "said" | "done"; change: null }
  | { kind: "handed"; change: { from: string; to: string } }
  /** What stood there before, and what then. Only what is another one. */
  | { kind: "changed"; change: { title?: [string, string]; words?: [string, string]; due?: [string | null, string | null] } }
);
export interface TaskDetail extends TaskRow {
  words: string;
  /** Each person who had it, the first one first. */
  turns: { person: Named; since: string; until: string | null; days: number }[];
  /** The oldest first. */
  history: TaskLine[];
  /** Null: it is about nothing. */
  then: Says | null;
  /** Null: it is about nothing, or completed. */
  now: Says | null;
}
export interface Tasks {
  view: TaskView;
  /** All that fit. */
  total: number;
  /** Whatever is searched for. */
  counts: Record<TaskView, number>;
  /** 100 at most. Open ones: whoever has had one the longest first. Completed ones: the newest first. */
  rows: TaskRow[];
  /** Sent back as `before` for those that follow. */
  next: string | null;
}
/** What the question of every minute says to one person. */
export interface Glance extends Unread {
  /** Their open tasks. */
  mine: number;
  /** When anything about any task was last written. */
  touched: string | null;
}
export interface TaskForm {
  title: string;
  words: string;
  due: string | null;
}

export const tasks = (view: TaskView, of: { q?: string; /** One of `people()` by the id, or several (several.ts). */ who?: string; before?: string } = {}) => get<Tasks>(`/api/tasks?${query({ view, ...of })}`);
export const task = (id: number) => get<TaskDetail>(`/api/tasks/${id}`);
/** What is open about one thing, for its panel, and how many are completed. It asks nothing of the plan, so it comes at once. */
export const tasksAbout = ({ kind, key }: AboutKey) => get<{ rows: TaskRow[]; done: number }>(`/api/tasks/about?${query({ kind, key })}`);
const post = async (url: string, body: object) => read<TaskDetail>(await send(url, body));
/** `key`: `crypto.randomUUID()` of the form, so that a press that comes twice gives one task. `who`: the id of one of `people()`. */
/** `names`: the codes of the materials that it is for, where Nexus wrote it about something else. Once all of them are excluded it is nowhere. */
export const giveTask = (of: TaskForm, who: number, about: AboutKey | null, key: string, names: string[] = []) => post("/api/tasks", { ...of, who, about, key, names });
export const writeOn = (id: number, words: string, key: string) => post(`/api/tasks/${id}/say`, { words, key });
type Read = Pick<TaskRow, "id" | "version">;
export const handOver = ({ id, version }: Read, who: number) => post(`/api/tasks/${id}/hand`, { who, version });
export const complete = ({ id, version }: Read) => post(`/api/tasks/${id}/done`, { version });
export const changeTask = ({ id, version }: Read, of: TaskForm) => post(`/api/tasks/${id}/change`, { ...of, version });
/** After a refusal with `changed` (somebody was quicker, the message says who) or `done`: the task as it is now. */
export const taskThere = (e: ApiError): TaskDetail | undefined => (e.body as { task?: TaskDetail }).task;
