/** The words of notices (T124): one sentence for each kind, and beneath it what belongs to it. */
import type { Format } from "hadi-ui";
import { to } from "../addresses";
import type { Changed, FollowedChange, Notice } from "../api/notices";
import { conditionSaid } from "../words";
import { FILE } from "./files";
import { stateSaid } from "./marks";
import { STATE } from "./orders";

export const NOTICES = {
  tab: "Notices",
  title: "Notices",
  means: "Only what concerns you. Kept for 90 days. Nothing is sent out of Nexus.",
  all: "Mark all as read",
  unread: "Not read yet",
  more: "Show more",
  failed: "The notices could not be read",
  none: "No notice",
  noneMeans: "What a colleague gives you or writes to you stands here.",
};

/** What the bell opens. */
export const BELL = {
  label: "Notifications",
  tasks: "My tasks",
  every: "Open Tasks",
  read: "Mark all as read",
  none: "Nothing new",
  due: (day: string, late: boolean) => (late ? `Was wanted by ${day}` : `Wanted by ${day}`),
  waits: (days: string) => `${days} with you`,
};

const quoted = (task: Notice["task"]) => `“${task?.title ?? ""}”`;
function nowSays(of: Changed): string {
  if (of.now === "gone") return `${of.label} is not in this plan`;
  if (of.kind === "order") return `${of.label} is now “${STATE[of.now].label}”`;
  if (of.kind === "material") return of.now === "idle" ? `no open order asks for ${of.label} now` : `${of.label} is now “${conditionSaid(of.now)}”`;
  if (of.kind === "supplier") return of.now === "late" ? `${of.label} has something late` : `${of.label} has nothing late`;
  return of.now === "late" ? `${of.label} is late now` : `${of.label} has another day`;
}

/** “P/MO/1 was Late Material, now Ready Now” */
function followedSays({ kind, label, before, now, start, ready }: FollowedChange, format: Format): string {
  if (!now) return `${label} is not in this plan any more`;
  if (!before) return `${label} is new, “${stateSaid(kind, now)}”`;
  if (before !== now) return `${label} was “${stateSaid(kind, before)}”, now “${stateSaid(kind, now)}”`;
  const day = (iso: string | null) => (iso ? format.date(iso) : "no day");
  return start ? `${label} starts on ${day(start[1])}, not ${day(start[0])}` : ready ? `${label} can start on ${day(ready[1])}, not ${day(ready[0])}` : `${label} has another day`;
}

/** `href`: where it leads. `answer`: in place of a page it opens the panel of the assistant with that answer. */
export function saysOfNotice(n: Notice, format: Format): { title: string; body?: string; href: string; answer?: string } {
  const by = n.by.fullName;
  const href = to.tasks({ open: n.task?.id });
  if (n.kind === "given" || n.kind === "handed")
    return { title: n.kind === "given" ? `${by} gave you ${quoted(n.task)}` : `${by} handed over ${quoted(n.task)} to you`, body: n.of.due ? `Wanted by ${format.date(n.of.due)}` : undefined, href };
  if (n.kind === "taken") return { title: `${by} handed over ${quoted(n.task)} to ${n.of.to}`, body: "It is not on your list any more.", href };
  if (n.kind === "said") return { title: `${by} wrote on ${quoted(n.task)}`, body: n.of.words, href };
  if (n.kind === "done") return { title: `${quoted(n.task)} is completed`, body: `By ${by}`, href };
  if (n.kind === "shown") return { title: `${by} shows you their dashboard`, body: "You look at it with your own rights, and it stays theirs to change.", href: to.dashboard(n.by.id) };
  if (n.kind === "rights") return { title: `${by} changed your rights`, body: `You are ${n.of.role} now.${n.of.given.length ? ` Given to you by name: ${n.of.given.join(", ")}.` : ""}`, href: to.me() };
  if (n.kind === "followed") {
    const { did, cutoff, followed, others } = n.of;
    const [first] = followed;
    return {
      title: `${did === "published" ? "New files" : "The files of before"}: what you follow changed`,
      // Empty: all of it is about materials that are excluded by now.
      body: followed.length ? `${[...followed.map((t) => followedSays(t, format)), ...(others ? [`${format.number(others)} more`] : [])].join("; ")}. Files of ${format.date(cutoff)}, by ${by}.` : "",
      href: to.following({ view: first?.kind === "material" ? "materials" : undefined }),
    };
  }
  if (n.kind === "shared") return { title: `${by} shared an answer of Ask AI with you`, body: n.of.title, href: "", answer: n.of.ask };
  if (n.kind === "paper") return { title: `“${n.of.title}” is ready`, body: `${n.of.files.map((f) => FILE[f]).join(" and ")}, from the files of ${format.date(n.of.cutoff)}.`, href: to.mine() };
  if (n.kind === "alert") {
    const rest = n.of.new - n.of.names.length;
    const named = [...n.of.names, ...(rest > 0 && n.of.names.length ? [`${format.number(rest)} more`] : [])].join(", ");
    return { title: `${n.of.title}: ${format.number(n.of.new)} new`, body: `${named ? `${named}. ` : ""}${format.number(n.of.all)} in all, from the files of ${format.date(n.of.cutoff)}.`, href: to.table(n.of.table) };
  }
  const { did, cutoff, tasks, things, more } = n.of;
  const named = [...things.map(nowSays), ...(more ? [`${format.number(more)} more`] : [])].join("; ");
  return {
    title: `${by} ${did === "published" ? "published" : "went back to"} the files of ${format.date(cutoff)}`,
    // Empty: all of it is about materials that are excluded by now.
    body: named && `${tasks === 1 ? "One of your tasks speaks" : `${format.number(tasks)} of your tasks speak`} of something that changed: ${named}.`,
    href,
  };
}
