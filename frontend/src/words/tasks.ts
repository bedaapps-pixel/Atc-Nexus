/** The words of tasks (T122): the page, the panel, the forms, and what a plan says of what a task is about. */
import type { Format } from "hadi-ui";
import type { AboutKind, Says, TaskFacts, TaskLine, TaskRow, TaskView } from "../api/tasks";
import { conditionSaid, DAYS, type Tone } from "../words";
import { LATE_LINES } from "./buying";
import { STATE } from "./orders";

export const TASK_ROWS = { one: "task", other: "tasks" };
export const TASK_VIEWS: { id: TaskView; label: string }[] = [
  { id: "mine", label: "My tasks" },
  { id: "team", label: "Team tasks" },
  { id: "done", label: "Completed" },
];
const COLUMNS = { title: "Task", about: "About", days: "Days in all", touched: "Last update", state: "Status" };
export const TASKS = {
  title: "Tasks",
  search: "Task, order, person",
  person: "Person",
  anybody: "With anybody",
  give: "Give a task",
  open: { ...COLUMNS, person: "Pending with", pending: "Pending days", due: "Wanted by" },
  done: { ...COLUMNS, person: "Last with", pending: "Days with them", due: "Completed" },
  foot: { open: "The longest with one person first. Calendar days in Riyadh; a comment stops no clock.", done: "The newest first. The days stand still since the task was completed." },
  part: (shown: string, all: string) => `${shown} of ${all} are shown.`,
  more: "Show more",
  failed: "The tasks could not be read",
  none: { mine: "Nothing waits for you", team: "No task is open", done: "No task is completed yet" } satisfies Record<TaskView, string>,
  noneMeans: { mine: "What a colleague gives you stands here.", team: "Every task that is open stands here, whoever has it.", done: "A task that is completed stays here, with its history." } satisfies Record<TaskView, string>,
  noneFits: "No task fits",
  news: "Somebody changed the tasks. You see them as they are now.",
};
/** An open one whose day has passed asks for a look. */
export const stateOf = (t: Pick<TaskRow, "done" | "late">): { label: string; tone: Tone } =>
  t.done ? { label: "Completed", tone: "success" } : t.late ? { label: "Open, day passed", tone: "warning" } : { label: "Open", tone: "info" };

export const PANEL = {
  failed: "The task could not be read",
  gone: "There is no such task",
  given: (by: string, day: string) => `Given by ${by}, ${day}`,
  completed: (by: string, day: string) => `Completed by ${by}, ${day}`,
  complete: "Complete",
  hand: "Hand over",
  change: "Change the words",
  /** Whoever cannot act on it. */
  notYours: (who: string) => `Only ${who}, or a Super Admin, can complete it or hand it over. You can write below.`,
  /** Whoever can, because they manage every task. */
  another: (who: string) => `${who} has it. You can act on it because you manage every task.`,
  about: "What it is about",
  then: "When it was given",
  now: "In the plan of today",
  other: "It changed since. The task stays open until a person completes it.",
  history: "History",
  write: "Write something",
  writeMeans: "Everyone can read it. It cannot be changed or deleted afterwards.",
  add: "Add",
  added: "Your words are added.",
  sure: { title: (task: string) => `Complete “${task}”?`, body: "Both clocks stop. A completed task is not opened again; everyone can still read it and write on it.", confirm: "Complete the task" },
  done: (task: string) => `“${task}” is completed.`,
};
export const FORM = {
  title: "What is to be done",
  who: "Who does it",
  one: "One person",
  noWho: "Choose one person.",
  noTitle: "Say it in a few words.",
  due: "Wanted by",
  words: "Say more about it",
  about: (what: string) => `About ${what}. The task leads back to it, also in later plans.`,
  means: "A task changes no figure, no order and no delivery. Everyone can read it.",
  give: "Give the task",
  given: (who: string, me: boolean) => (me ? "The task is on your list." : `${who} has the task now.`),
  handTitle: "Hand the task over",
  handMeans: "The pending days begin again at 0. The days in all go on.",
  to: "To whom",
  changeTitle: "Change the words",
  changeMeans: "What stood there before stays in the history. No clock begins again.",
  save: "Save",
  you: (name: string) => `${name} (you)`,
};
/** What is open about one thing, where that thing stands (T123). */
export const ABOUT = {
  open: (n: number) => `Tasks (${n} open)`,
  count: (n: number) => `${n} open`,
  of: (what: string) => `Tasks about ${what}`,
  with: (who: string, long: string) => `With ${who} for ${long}`,
  none: "Nothing is open about it.",
  done: (n: number) => (n === 1 ? "One is completed." : `${n} are completed.`),
  others: (n: number) => (n === 1 ? "Show one more" : `Show ${n} more`),
  failed: "The tasks about it could not be read. Everything else here is right.",
};
export const LETTERS = { title: 200, words: 4000 };

const DID: Record<TaskLine["kind"], string> = { made: "gave the task", said: "wrote", handed: "handed it over", done: "completed it", changed: "changed it" };
export const did = (line: TaskLine) => DID[line.kind];
/** What a line of the history says beside that. Of a change: what stood there before, and what then. */
export function detailOf(line: TaskLine, format: Format): string[] {
  if (line.kind === "handed") return [`From ${line.change.from} to ${line.change.to}`];
  if (line.kind !== "changed") return [];
  const { title, words, due } = line.change;
  const day = (d: string | null) => (d ? format.date(d) : "no day");
  const quoted = (t: string) => (t ? `“${t}”` : "nothing");
  return [
    title && `What is to be done: before ${quoted(title[0])}, then ${quoted(title[1])}`,
    words && `More about it: before ${quoted(words[0])}, then ${quoted(words[1])}`,
    due && `Wanted by: before ${day(due[0])}, then ${day(due[1])}`,
  ].filter((x) => x !== undefined);
}

export const KIND: Record<AboutKind, string> = { order: "Order", material: "Material", supplier: "Supplier", delivery: "Delivery", report: "Report" };
type Fact = { [K in AboutKind]: (facts: TaskFacts[K], format: Format) => string };
const FACT: Fact = {
  order: (f) => STATE[f.status].label,
  material: (f) => (f.conditions[0] ? conditionSaid(f.conditions[0]) : "No open order asks for it"),
  supplier: (f, format) => (f.dates ? format.count(f.dates, LATE_LINES) : f.earlier ? `Nothing is late, ${format.number(f.earlier)} to bring forward` : "Nothing is late"),
  delivery: (f, format) => (f.due ? `${f.overdue ? "Late, was due" : "Due"} ${format.date(f.due)}` : "No date"),
  report: () => "",
};
/** What a plan says of it, in a few words. Empty: there is nothing to say, as of a report. */
export function saysOf(kind: AboutKind, says: Says, format: Format): string {
  if (!says.there) return "Not in this plan any more";
  if (!says.facts) return "Still worked out";
  return (FACT[kind] as (facts: object, format: Format) => string)(says.facts, format);
}
export const days = (format: Format, n: number) => format.count(n, DAYS);
