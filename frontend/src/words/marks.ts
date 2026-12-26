/** The words of what stands beside an order or a material (R071 to R073): that it stands otherwise than in the plan before, a star, and notes. */
import type { Format } from "hadi-ui";
import type { Change, LastNote, Marks, MarkKind, MaterialState, Stand, What } from "../api/marks";
import type { State } from "../api/orders";
import { CONDITION, type Tone } from "../words";
import { STATE } from "./orders";

const IDLE = "No open order asks for it";
export const stateSaid = (kind: MarkKind, state: Stand["state"]): string => (kind === "order" ? STATE[state as State].label : state === "idle" ? IDLE : CONDITION[state as Exclude<MaterialState, "idle">].label);
export const toneOf = (kind: MarkKind, state: Stand["state"]): Tone => (kind === "order" ? STATE[state as State].tone : state === "idle" ? "neutral" : CONDITION[state as Exclude<MaterialState, "idle">].tone);

const day = (format: Format, iso: string | null) => (iso ? format.date(iso) : "no day");
/** One sentence each, such as: Was “Late Material”, now “Ready Now”. Its start was 3 Jan 2027, now 10 Jan 2027. */
export function changesSaid(kind: MarkKind, { what, before, now }: Change, format: Format): string[] {
  if (!before) return ["New in this plan."];
  if (!now) return [`Was “${stateSaid(kind, before.state)}”.`, "This plan does not have it."];
  const said = [
    before.state !== now.state && `Was “${stateSaid(kind, before.state)}”, now “${stateSaid(kind, now.state)}”.`,
    what !== "new" && before.start !== now.start && `Its start was ${day(format, before.start)}, now ${day(format, now.start)}.`,
    before.ready !== now.ready && before.ready && now.ready && `It could start on ${day(format, before.ready)}, now on ${day(format, now.ready)}.`,
  ].filter((s): s is string => !!s);
  return said.length ? said : ["It can start on another day."];
}
export const changeSaid = (kind: MarkKind, change: Change, format: Format) => changesSaid(kind, change, format).join(" ");

export const MARKS = {
  /** The column and the filter. */
  title: "Marks",
  all: "All marks",
  several: "marks",
  failed: (why: string) => `What changed, the stars and the notes could not be read. ${why}`,
  /** The filter, in its order. */
  choice: { worse: "Got worse", better: "Got better", new: "New in this plan", followed: "I follow", noted: "With a note" },
  sign: { better: "Got better", worse: "Got worse", new: "New", gone: "No longer open", other: "Another day" } satisfies Record<What, string>,
  was: (state: string) => `was ${state}`,
  between: "The plan before this one is still being worked out. What changed shows here by itself.",
  since: (cutoff: string) => `Since the files of ${cutoff}`,
};
export type Mark = keyof typeof MARKS.choice;

/** At the foot of a list: what became of its rows. Its parts that can be pressed name their filter. */
export function footSaid({ than, why, counts }: Pick<Marks, "than" | "why" | "counts">, format: Format): { says: string; parts: { says: string; mark?: Mark }[] } | null {
  if (why === "pending") return { says: MARKS.between, parts: [] };
  if (!than) return null;
  const n = (what: What) => format.number(counts[what]);
  const parts = [
    ...(counts.worse ? [{ says: `${n("worse")} got worse`, mark: "worse" as const }] : []),
    ...(counts.better ? [{ says: `${n("better")} got better`, mark: "better" as const }] : []),
    ...(counts.new ? [{ says: `${n("new")} new`, mark: "new" as const }] : []),
    ...(counts.gone ? [{ says: `${n("gone")} no longer there` }] : []),
  ];
  return { says: `${MARKS.since(format.date(than.cutoff))}:`, parts: parts.length ? parts : [{ says: "nothing here got better or worse" }] };
}

export const STAR = {
  /** Of the star alone, always the same: whether it is on is said by the button itself. */
  label: (name: string) => `Follow ${name}`,
  says: (on: boolean) => (on ? "Following" : "Follow"),
  means: (on: boolean) => (on ? "You hear in Notices when it changes in a new plan. Press to stop." : "It stands on the page Following, and you hear in Notices when it changes in a new plan."),
  /** Of several rows at once. */
  stop: "Stop following",
  these: (on: boolean) => (on ? "You follow all of these. Press to take their stars off." : "They stand on the page Following, and you hear in Notices when one of them changes in a new plan."),
};
export const NOTES = {
  title: "Notes",
  open: (n: number) => (n === 1 ? "1 note" : `${n} notes`),
  add: "Write a note for the team",
  failed: "The notes could not be read",
  back: { title: "Take this note back?", body: "Nobody sees it any more. That a note was taken back stays in the activity.", confirm: "Take it back" },
  /** Beside a row. */
  last: (note: LastNote, format: Format) => `${note.by}, ${format.date(note.at)}: “${note.words}”`,
};
export const FOLLOWING = {
  title: "Following",
  views: { orders: "Orders", materials: "Materials" },
  means: "Only you see your stars. When a new plan changes one of these, you hear it in Notices.",
  gone: "Not in this plan",
  goneMeans: "The files of this plan do not have it. Take the star off when it is not needed any more.",
  same: "As before",
  now: "Now",
  change: "Since the plan before",
  note: "Last note",
  none: { orders: "You follow no order", materials: "You follow no material" },
  noneMeans: { orders: "Press the star beside an order in MO Readiness, or Follow in its panel.", materials: "Press the star beside a material in Material Explorer, or Follow in its panel." },
  open: { orders: "Open MO Readiness", materials: "Open Material Explorer" },
  excel: "The Excel file leaves out what this plan does not list with its figures.",
  failed: "What you follow could not be read",
};
