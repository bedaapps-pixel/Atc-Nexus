/** The assistant: a conversation, and its settings. The page asks again and again until the answer is there. */
import type { Role } from "./accounts";
import { get, read, send } from "./call";

/** What Nexus puts in the place of one symbol of an answer: a figure, a name, or a chart. */
export type Put =
  | { value: number | string | null; kind: "number" | "date" | "month" | "text"; unit: string; of: string; set?: string; without?: number }
  | { kind: "material" | "order" | "supplier" | "po" | "transfer" | "sec" | "person"; label: string; name?: string; uom?: string }
  | Drawn;
export interface Drawn {
  title: string;
  kind: "bars" | "stacked" | "line";
  unit: string;
  labels: (string | number | null)[];
  labelKind: "text" | "number" | "date" | "month";
  series: { name: string; values: (number | null)[] }[];
  about: string;
  /** The rows it was drawn from: a symbol. */
  set: string;
}
/** Where figures were read: a table of Nexus, and which of its rows. */
export interface From {
  table: string;
  page: string;
  /** The rows in words. */
  shown: string;
  months: number;
  /** The first of the months, when it is not that of the files. */
  start: string;
}
export interface Answered {
  /** Markdown, with `[[a7]]` where Nexus puts something in. */
  text: string;
  places: Record<string, Put>;
  about: From[];
  /** The plan that it speaks of. */
  plan: { revision: number; cutoff: string };
}
export interface Asked {
  key: string;
  question: string;
  at: string;
  state: "waiting" | "working" | "done" | "failed" | "stopped";
  /** What it does at the moment, in words. */
  doing: string;
  answer: Answered | null;
  /** Why there is no answer: a key of `WHY` in words/ai. */
  why: string;
  good: boolean | null;
}
export interface Talked {
  key: string;
  asks: Asked[];
}
/** Why nobody can ask at the moment; empty: they can. */
export type Closed = "" | "off" | "month" | "day" | "no_plan";
export interface Opening {
  why: Closed;
  words: string;
  /** The conversation of the last hours. */
  talk: Talked | null;
}
/** The page it is asked on, and what is open there. */
export interface Place {
  page: string;
  kind?: "order" | "material" | "supplier";
  id?: string;
}

const post = async <T>(url: string, body: object) => read<T>(await send(url, body));
export const opening = () => get<Opening>("/api/ai");
export const talk = (key: string) => get<Talked>(`/api/ai/talks/${key}`);
/** `key`: `crypto.randomUUID()` of the press, so that one that comes twice is one question. */
export const ask = (key: string, question: string, place: Place | null, of?: string) => post<Talked>("/api/ai/ask", { key, question, place, talk: of });
export const stop = (key: string) => post<Talked>("/api/ai/stop", { key });
export const rate = (key: string, good: boolean) => post<Talked>("/api/ai/rate", { key, good });

export interface AiPerson {
  id: number;
  fullName: string;
  photo: number | null;
  role: Role;
  on: boolean;
  /** It comes with the role, so there is nothing to switch. */
  byRole: boolean;
  /** May take files. */
  files: boolean;
  /** This month. */
  asks: number;
  cost: number;
}
export interface AiSettings {
  /** Sent back with every change. */
  version: number;
  /** Dollars. `most`: null when there is no limit. `near`: most of it is spent. */
  month: { spent: number; most: number | null; near: boolean; asks: number; first: string };
  /** Questions of one person in a day; null: no limit. */
  day: number | null;
  /** Its program runs and has a key. */
  there: boolean;
  trouble: "" | "none" | "key" | "credit";
  rated: { good: number; wrong: number };
  people: AiPerson[];
}
export const aiSettings = () => get<AiSettings>("/api/ai/settings");
export const setLimits = (version: number, month: number | null, day: number | null) => post<AiSettings>("/api/ai/settings", { version, month, day });
export const setPerson = (id: number, on: boolean) => post<AiSettings>(`/api/ai/people/${id}`, { on });
