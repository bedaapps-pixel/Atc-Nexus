/** The words of the rescue plan of an order. */
import type { AskStep, MoveStep, Rescue, Step } from "../api/rescue";
import { quantity } from "../quantity";
import type { Tone } from "../words";
import { COME, STATE } from "./orders";

type Day = (iso: string) => string;
export const OTHERS = { one: "other order", other: "other orders" };
export const THINGS = { one: "thing holds it", other: "things hold it" };

export const RESCUE = {
  open: "Rescue plan",
  title: "Rescue plan for",
  failed: "The rescue plan could not be worked out",
  now: "As it stands",
  noDay: "No day",
  back: "Back to the order",
  ask: "Ask about it",
  none: { title: "Nothing holds this order", means: "There is no step to take." },
  /** At the foot. */
  note: "Nexus moves nothing in Odoo and sends nothing. It does not know how long a purchase takes, so ask before you count on this day.",
  noteMoves: "Nexus moves nothing in Odoo and sends nothing. The storekeeper and the owner of the other order have to agree.",
  compare: "Compare both orders",
  hide: "Hide the comparison",
  message: "Open the message",
  request: "Open the request",
  fault: "Open what is wrong",
};
/** Over the day it leads to. */
export const IF = (n: number, by: string | null, day: Day) => `If ${n === 1 ? "this step comes" : `all ${n} steps come`} through${by ? ` by ${day(by)}` : ""}`;
export const THEN: Record<Rescue["then"]["why"], { day: string; means: string }> = {
  "": { day: "", means: "Its planned start" },
  check: { day: "Not known yet", means: "What is wrong in the files comes first" },
  late: { day: "Later than planned", means: "It is too late to have all of it in time" },
};

export const STEP: Record<Step["do"], { label: string; tone: Tone }> = {
  check: { label: "Put right", tone: "unknown" },
  move: { label: "Move", tone: "info" },
  call: { label: "Call", tone: "warning" },
  earlier: { label: "Ask for an earlier day", tone: "warning" },
  buy: { label: "Buy", tone: "danger" },
};
export const by = (s: AskStep, day: Day) => (s.by ? `here by ${day(s.by)}` : "as soon as possible");
export const whom = (s: AskStep) => s.supplier || "the supplier, who is not named";

/** Why this step. */
export function why(s: AskStep, day: Day, days: (n: number) => string): string {
  return [cause(s, day, days), s.promised.length > 0 && `They promised it for ${s.promised.map(day).join(" and ")}, which the files do not have yet.`].filter(Boolean).join(" ");
}
function cause(s: AskStep, day: Day, days: (n: number) => string): string {
  const it = s.po || "The delivery";
  if (s.do === "buy") return `Not enough of it is ordered.${s.held ? ` ${quantity(s.held)} ${s.uom} of it is on quality hold: ask quality before buying.` : ""}`;
  if (s.do === "call") return `${it} is ${days(s.days ?? 0)} late and has no new day.${s.still ? " Ask first whether it is still coming." : ""}`;
  return s.come ? `${it}: ${COME.charAt(0).toLowerCase()}${COME.slice(1)}` : `${it} is due ${day(s.due!)}, too late for this order.`;
}
/** Whom it touches. */
export const helps = (s: AskStep, orders: string) =>
  s.others ? `${orders} ${s.others === 1 ? "waits" : "wait"} for ${s.do === "buy" ? "the same material" : "the same delivery"}, so it helps ${s.others === 1 ? "that one" : "them"} too.` : "No other order waits for it.";

/** What the giver loses: nothing it could use now, and how it gets the material back. */
export function gives({ giver: g, uom }: MoveStep, day: Day): string {
  const waits = g.waits.length ? `waits for ${g.waits.slice(0, 2).join(" and ")}${g.waits.length > 2 ? " and more" : ""} in any case` : "waits for something else in any case";
  const back = [g.back && `A delivery brings it back by ${day(g.back)}.`, g.late > 0 && `It then waits for ${quantity(g.late)} ${uom} of a late delivery.`, g.buy > 0 && `It then lacks ${quantity(g.buy)} ${uom}, to be bought.`].filter(Boolean).join(" ");
  return `${g.ref} ${waits} and stays ${STATE[g.status].label}. ${back}`.trim();
}

/** The steps as tasks for people. */
export const GIVE = {
  open: (n: number) => (n === 1 ? "Give the step as a task" : `Give the ${n} steps as tasks`),
  title: "Give the steps as tasks",
  means: "Each step becomes a task of its own about this order, wanted by its last day. Take the tick off what nobody has to do.",
  person: (step: string) => `Who does “${step}”`,
  noWho: "Choose one person for each step that is ticked.",
  noneTicked: "Tick one step at least.",
  save: (n: number) => (n === 1 ? "Give 1 task" : `Give ${n} tasks`),
  done: (tasks: string) => `${tasks} given.`,
  given: (who: string) => `Given to ${who}`,
  part: (given: number, all: number) => `${given} of ${all} are given. The others are still here.`,
};
export const TASKS_GIVEN = { one: "task is", other: "tasks are" };

/** What the task says, in English like everything that Nexus writes. */
export function asTask(s: Step, ref: string, day: Day): string {
  const qty = "qty" in s ? `${quantity(s.qty)} ${s.uom} of ${s.code}` : "";
  switch (s.do) {
    case "check": return `Put right in Odoo: ${s.code || s.name || "the starts"}, for ${ref}`;
    case "move": return `Ask whether ${qty} can go from ${s.giver.ref} to ${s.via}`;
    case "call": return `Ask ${whom(s)} for a day for ${qty}${s.po && ` (${s.po})`}`;
    case "earlier": return s.come ? `Ask ${whom(s)} where ${qty} is${s.po && ` (${s.po})`}` : `Ask ${whom(s)} for ${qty} ${s.by ? `by ${day(s.by)}` : "as soon as possible"}${s.po && ` (${s.po})`}`;
    case "buy": return `Buy ${qty}, ${by(s, day)}`;
  }
}
