/** The assistant: a conversation, and its settings. The page asks again and again until the answer is there. */
import type { Look } from "../Plot";
import type { Role } from "./accounts";
import { download, get, query, read, send } from "./call";
import type { Reason, State } from "./orders";
import type { MyReports } from "./reports";
import type { AboutKey } from "./tasks";
import type { KeptState } from "./views";

/** What Nexus puts in the place of one symbol of an answer: a figure, a name, a chart, or one of `Shown`. */
export type Put =
  | { value: number | string | null; kind: "number" | "date" | "month" | "text"; unit: string; of: string; set?: string; without?: number }
  | { kind: "material" | "order" | "supplier" | "po" | "transfer" | "sec" | "person" | "report"; label: string; name?: string; uom?: string; /** Of an order, when it was answered. */ state?: State }
  /** A page of Nexus, a report or a topic of the guide. */
  | { kind: "page"; label: string; href: string; name?: undefined }
  | Drawn
  | Shown;
export type FileKind = "excel" | "pdf" | "powerpoint";
const ENDS: Record<FileKind, string> = { excel: "xlsx", pdf: "pdf", powerpoint: "pptx" };
/** What stands under the words: a file that was made, something that waits for a press, a page to open, a message to copy. */
export type Shown =
  | { what: "paper"; paper: string; title: string; files: FileKind[]; rows: number; parts: string[] }
  | { what: "proposal"; act: "report" | "alert" | "task" | "view" | "exclude" | "count_again"; title: string; says: { field: string; after: string }[] }
  /** `page`: as `KeptView.page` has it. `left`: what of the rows the page cannot filter by, in words. */
  | { what: "page"; title: string; page: string; state: KeptState; left: string[] }
  | { what: "message"; title: string; to: string; text: string }
  | RunOf
  | Step;
/** Steps that are carried out on the pages before the eyes of the person (ai/steps.py). */
export interface RunOf {
  what: "run";
  title: string;
  steps: RunStep[];
  /** A material that they lead to is excluded by now. */
  over?: boolean;
}
/** A form that is filled in and left to the person. */
export type FormKind = "exclude" | "count_again" | "task" | "reason";
export interface RunStep {
  do: "open" | "panel" | "filter" | "sort" | "excel" | "full" | "form" | "fill" | "wait" | "look" | "remove" | "bring_back" | "build";
  /** As the person reads it. */
  label: string;
  /** The page it is on by then, and what is chosen there, as its address has it. */
  page: string;
  at: Record<string, string>;
  /** `at` comes over what the person has chosen on that page. An empty one is taken off. */
  stays: boolean;
  /** What of a set the page cannot filter by, in words. */
  left?: string[];
  /** What the control is called that a person would press, and what they would choose in it. */
  control?: string;
  chosen?: string;
  /** Views of the page that do not have this filter. */
  unfit?: string[];
  sort?: { id: string; desc: boolean };
  /** The report that is changed, taken off the list or brought back (ai/report_changes.py), and what of it to look at then. What the step does the server alone knows. */
  report?: string;
  shows?: string;
  form?: FormKind;
  /** `code|unit` of what is counted again, and of what is ticked. */
  keys?: string[];
  tick?: string[];
  why?: string;
  task?: { title: string; words: string; due: string | null; who: number; about: (AboutKey & { label: string }) | null };
  reason?: { refs: string[]; choice: Reason; words: string };
}
/** How far a page came with it. */
export type Ran = "begun" | "done" | "stopped";
/** The first step that Nexus chose (ahead/first.py). `open`: whose message, request or fault it is. `rescue`: the order whose rescue plan it begins; else empty. `months`: how far the page has to look to have it. */
export interface Step {
  what: "step";
  title: string;
  open: ({ kind: "supplier" | "order"; key: string } | { kind: "material"; key: string; do: "purchase" | "hold" | "verify" }) & { months: number } | null;
  rescue: string;
}
/** What became of a proposal. `no`: it was laid aside. */
export interface Did {
  at: string;
  no?: true;
  task?: number;
  regular?: number;
  view?: string;
  /** So many entries of the list of excluded materials were added or taken away. */
  list?: number;
  /** Of steps on the pages: how it went, and how many were done. */
  ran?: Ran;
  steps?: number;
}
export interface Drawn {
  title: string;
  kind: "bars" | "stacked" | "line";
  unit: string;
  labels: (string | number | null)[];
  labelKind: "text" | "number" | "date" | "month";
  /** `id`: the column. `look`: what a colour says, by the meaning of the column; `looks` of a drawing: of each label. */
  series: { id?: string; name: string; values: (number | null)[]; look?: Look | "" }[];
  by?: string;
  looks?: Look[] | null;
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
  /** What may be asked now. An answer of before has none. */
  next?: string[];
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
  /** By the symbol of the proposal. */
  did: Record<string, Did>;
}
export interface Talked {
  key: string;
  title: string;
  asks: Asked[];
}
/** What a conversation speaks of, as the pages name it. */
export type About = Required<Pick<Place, "kind" | "id">>;
export interface TalkRow {
  key: string;
  title: string;
  /** The first line of its last answer. Empty: there is none yet. */
  says: string;
  at: string;
  pinned: boolean;
  /** A question in it is being answered. */
  open: boolean;
  about: About[];
}
/** `key`: of the answer, since nothing else of that conversation is shared. */
export interface SharedRow {
  key: string;
  title: string;
  by: string;
  at: string;
}
export interface Talks {
  talks: TalkRow[];
  shared: SharedRow[];
}
export interface SharedAnswer {
  by: string;
  ask: Asked;
}
/** Somebody who may ask the assistant too. `has`: the answer is shared with them. */
export interface Colleague {
  id: number;
  fullName: string;
  photo: number | null;
  has: boolean;
}
/** Why nobody can ask at the moment; empty: they can. */
export type Closed = "" | "off" | "month" | "day" | "no_plan";
export interface Opening {
  why: Closed;
  words: string;
  /** Questions can be spoken, and answers read aloud. */
  voice: boolean;
  /** The conversation of the last hours. */
  talk: Talked | null;
}
/** The page it is asked on, and what is open there. */
export interface Place {
  page: string;
  kind?: "order" | "material" | "supplier";
  id?: string;
  /** They look at their own dashboard: a chart that they ask for belongs on it. */
  board?: true;
}

const post = async <T>(url: string, body: object) => read<T>(await send(url, body));
export const opening = () => get<Opening>("/api/ai");
export const talk = (key: string) => get<Talked>(`/api/ai/talks/${key}`);
export const talks = (find: string) => get<Talks>(`/api/ai/talks?${query({ find: find || undefined })}`);
export const talksAbout = ({ kind, id }: About) => get<Talks>(`/api/ai/talks?${query({ kind, id })}`);
export const changeTalk = (key: string, to: { title: string } | { pinned: boolean } | { remove: true }) => post<{ key: string }>(`/api/ai/talks/${key}/change`, to);
export const colleagues = (key: string) => get<{ people: Colleague[] }>(`/api/ai/answers/${key}/people`);
/** `to`: everybody who has it from now on. */
export const shareAnswer = (key: string, to: number[]) => post(`/api/ai/answers/${key}/share`, { to });
export const sharedAnswer = (key: string) => get<SharedAnswer>(`/api/ai/answers/${key}`);
/** `key`: `crypto.randomUUID()` of the press, so that one that comes twice is one question. */
export const ask = (key: string, question: string, place: Place | null, detailed: boolean, of?: string) => post<Talked>("/api/ai/ask", { key, question, place, detailed, talk: of });
export const stop = (key: string) => post<Talked>("/api/ai/stop", { key });
export const rate = (key: string, good: boolean) => post<Talked>("/api/ai/rate", { key, good });
/** The press under a proposal: carried out, or laid aside. A second press does nothing more. */
export const carryOut = (key: string, symbol: string, yes: boolean) => post<Talked>("/api/ai/do", { key, symbol, yes });
/** The page begins to carry out the steps of an answer, or says how far it came. They begin once, but for `again`: the person asked for it. */
export const tellRan = (key: string, symbol: string, how: Ran, steps = 0, again = false) => post<Talked>("/api/ai/ran", { key, symbol, how, steps, again });
/** The page has come to this step, which changes the reports of the person. The server does what it laid down for it, and says how they are set up then. */
export const lookAt = (key: string, symbol: string, step: number) => post<MyReports>("/api/ai/look", { key, symbol, step });
export const takePaper = (paper: string, of: FileKind) => download(`/api/ai/papers/${paper}.${ENDS[of]}`, null, `Nexus.${ENDS[of]}`);

/** A report or an alert that comes by itself. */
export interface Regular {
  id: number;
  kind: "report" | "alert";
  title: string;
  /** Its parts, or its condition, in words. */
  what: string;
  /** Kept under its name, and made only when somebody asks for it. */
  asked: boolean;
  /** 0 is Monday. None: after every new plan, unless `asked`. */
  days: number[];
  /** “07:00”, in the time of the plant. */
  hour: string | null;
  on: boolean;
  files: FileKind[];
  next: string | null;
  /** Its moment has come, and it is not made yet. */
  making: boolean;
  lastAt: string | null;
  /** What came of it then: a key of `LAST` in words/ai. */
  last: "" | "sent" | "quiet" | "no_plan" | "not_allowed" | "failed";
  version: number;
}
export interface MadePaper {
  key: string;
  title: string;
  at: string;
  /** The day of the files of Odoo it speaks of. */
  cutoff: string;
  rows: number;
  files: FileKind[];
}
export interface Mine {
  /** What makes them runs on the server. */
  there: boolean;
  regulars: Regular[];
  papers: MadePaper[];
}
export const mine = () => get<Mine>("/api/ai/mine");
export type RegularChange = { on: boolean } | { days: number[]; hour: string | null; asked: boolean } | { now: true } | { remove: true };
export const changeRegular = ({ id, version }: Regular, to: RegularChange) => post<Mine>(`/api/ai/regulars/${id}`, { version, ...to });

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
  month: { spent: number; most: number | null; near: boolean; asks: number };
  /** Questions of one person in a day; null: no limit. */
  day: number | null;
  /** Questions can be spoken. */
  voice: boolean;
  /** Its program runs and has a key. */
  there: boolean;
  trouble: "" | "none" | "key" | "credit";
  rated: { good: number; wrong: number };
  people: AiPerson[];
}
export const aiSettings = () => get<AiSettings>("/api/ai/settings");
export const setLimits = (version: number, month: number | null, day: number | null) => post<AiSettings>("/api/ai/settings", { version, month, day });
export const setVoice = (on: boolean) => post<AiSettings>("/api/ai/voice", { on });
export const setPerson = (id: number, on: boolean) => post<AiSettings>(`/api/ai/people/${id}`, { on });
