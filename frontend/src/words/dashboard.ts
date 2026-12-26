/** The words of the dashboard a person makes (T132), and of the cards that are ready for it. */
import { CARDS_MOST, ROWS_MOST, type Kind, type Slicer } from "../dashboard";
import type { Part } from "../board";
import { ACTIONS } from "./actions";
import { STATE } from "./orders";
import { CRITICAL } from "./overview";

export const SLICER: Record<Slicer, { label: string; all: string; several: string }> = {
  supplier: { label: "Supplier", all: "All suppliers", several: "suppliers" },
  group: { label: "Product group", all: "All product groups", several: "product groups" },
  state: { label: "State", all: "All states", several: "states" },
  month: { label: "Month of Start", all: "All months", several: "months" },
};
export const NO_START = "No Start";

export const KIND: Record<Kind, string> = { figure: "Figure", bars: "Bars", stacked: "Stacked bars", lying: "Lying bars", line: "Line", area: "Area", ring: "Ring", table: "Table", list: "List", flow: "Flow" };

/** The cards that are there without anybody describing them. `part`: the colour before a figure. The first of them stand first in the gallery. */
export const READY: Record<string, { kind: Kind; title: string; about: string; part?: Part }> = {
  starts: { kind: "stacked", title: "Orders by the month they start", about: "Open orders, each in its state" },
  late: { kind: "lying", title: "Late delivery lines by supplier", about: "Past their day, the most first" },
  below: { kind: "area", title: "Materials below zero, week by week", about: "Materials whose balance ends below zero" },
  groups: { kind: "ring", title: "Orders by product group", about: "Open orders" },
  todo: { kind: "bars", title: "Materials by what to do", about: "One material can stand under two" },
  answers: { kind: "lying", title: "What one answer would free", about: "Orders that wait for this answer alone" },
  critical: { kind: "table", title: CRITICAL.label, about: "The ten that hold the most orders" },
  flow: { kind: "flow", title: "Who frees the orders", about: "From their Start to whoever has to answer" },
  waits: { kind: "list", title: "What the orders wait for", about: "A line for each thing, with its supplier and its day" },
  buy: { kind: "list", title: "Materials to buy", about: "More than stock and open deliveries cover, the earliest day first" },
  ready: { kind: "figure", title: STATE.ready.label, about: "Stock covers what they ask for", part: "ready" },
  short: { kind: "figure", title: STATE.short.label, about: "They need more than stock and open deliveries cover", part: "short" },
  late_lines: { kind: "figure", title: "Late delivery lines", about: "Past their day, without a new one", part: "late" },
};
export const TODO_SHORT = { purchase: "To buy", late: "Late", expedite: "To expedite", hold: "On hold" } as const satisfies Partial<Record<keyof typeof ACTIONS, string>>;

export const MINE = {
  view: "My dashboard",
  begin: "What do you want to see when you open Nexus?",
  begins: "Say it in Arabic or English, and Ask AI puts it on your own page. Its figures are always those of the plan in use.",
  only: "Your own page: only you see it, until you share it. Its figures are always those of the plan in use.",
  box: "What you want to see",
  such: "Such as: late delivery lines by supplier",
  examples: ["Late delivery lines by supplier", "A table of late orders: order, material, supplier, delivery due", "اعملي شارت بالخامات اللي تحت الصفر"],
  send: "Send",
  or: "Or start with one of these",
  start: "Start with one of these",
  another: "Put in another",
  put: "Put in",
  arrange: "Arrange",
  done: "Done",
  how: "Pull a card to where you want it. Pull the line between two to share the width, and the line under a row for its height.",
  howSmall: "Move a card up or down, or take it off.",
  ask: "Ask AI for one",
  undo: "Undo",
  up: "Move up",
  down: "Move down",
  wider: "Wider",
  narrower: "Narrower",
  higher: "Higher row",
  lower: "Lower row",
  off: "Take off",
  offOf: (title: string) => `Take off “${title}”`,
  more: (title: string) => `${title}: more`,
  share: "Share the width",
  height: "Height of the row",
  full: `Your dashboard has ${CARDS_MOST} cards, and that is the most. Take one off first.`,
  failed: "Your dashboard could not be read",
  again: "Try again",
  notKept: (why: string) => `Not saved. ${why}`,
  figures: "The figures could not be read",
  fullRows: `Your dashboard has ${ROWS_MOST} rows, and that is the most. Put a card beside another one, or take one off first.`,
};
export const THEIRS = {
  whose: "Whose dashboard",
  of: (name: string) => `Dashboard of ${name}`,
  looks: (name: string) => `${name} shows it to you and arranges it. You look at it, with the rights that you have.`,
  copy: "Copy it to mine",
  asks: "Replace your own dashboard?",
  asksMeans: (name: string) => `What stands on yours now goes, and that of ${name} takes its place. Whoever you show yours to sees the new one.`,
  replace: "Replace mine",
  none: "Nothing stands on it yet",
  failed: "This dashboard could not be read",
};
export const SHARE = {
  press: "Share",
  with: (n: number) => `Shared with ${n}`,
  title: "Who can look at it",
  means: "They only look: nobody but you changes it. Each sees the figures with the rights that they have.",
  nobody: "There is no other account yet.",
  failed: "The names could not be read",
};
export const SLICE = {
  label: "Slicers",
  add: "Add a slicer",
  off: (name: string) => `Take off the slicer ${name}`,
  clear: "Clear",
  /** Beside the title of a card that a slicer does not touch. */
  missed: (names: string[]) => `Not by ${names.join(" or ").toLowerCase()}`,
  missedMeans: "What stands here knows nothing of this slicer, so it shows all of it.",
};
export const CARD = {
  empty: "Nothing here in these months",
  emptySliced: "Nothing is left with these choices",
  unknown: "Unknown",
  without: (n: string) => `without ${n} not known`,
  of: (n: string, noun: string) => `of ${n} ${noun}`,
  others: "Others",
  /** Before what is said of a chart that a limit cut. */
  cut: (n: string, all: string) => `${n} of ${all}.`,
  cutSome: "Not all of them are drawn.",
  first: (n: string, all: string) => `The first ${n} of ${all}. Choose in a slicer, or ask for fewer, to have all of them.`,
  lines: (title: string) => `${title}: lines`,
  search: "Search this table",
  none: "No line is left with these choices",
  see: (what: string) => `See ${what}`,
  noWay: "MO Readiness has no filter for just these orders.",
  flow: "Whose answer the orders wait for",
};
