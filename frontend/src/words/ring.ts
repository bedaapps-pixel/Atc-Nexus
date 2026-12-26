/** The words of the action ring: what stands on its pieces, and the sentence under it that says what a press does. */
import { AI } from "./ask";
import { PAGE } from "./menu";
import { ASK_WHY, TODO } from "./orders";
import { TASKS } from "./tasks";

export const RING = {
  title: "Actions",
  button: "Actions (press the wheel of the mouse, or Ctrl and .)",
  of: (kind: string, name: string) => `${kind} ${name}: actions`,
  back: "Back",
  hint: { keys: "Arrows or a number, then Enter", touch: "Press an action", mouse: "Move towards an action" },
  kind: { order: "Order", material: "Material", supplier: "Supplier", page: "Page" },
};
/** Why a piece cannot be pressed now. */
export const OFF = {
  reading: "Nexus is still reading this",
  unread: "Nexus could not read this just now",
  ask: "Ask AI is not open for your account",
  far: "Not among the open orders that start within twelve months",
  tasks: "Your account takes no part in tasks",
  reasons: "Your account cannot write reasons",
  files: "There is no list to export on this page",
  list: "This page has no list",
  export: "Your account may not take Excel files",
  making: "Keep the new macro first, or cancel it",
  months: "This page has no such choice",
  last: "Nothing was opened yet",
  ring: "Your ring could not be read just now. Open it once more in a moment",
};
export const ASK = { label: AI.name, says: (of: string) => `Opens Ask AI beside the page, about ${of}. Nothing is asked before you write`, page: "this page" };
export const ORDER = {
  open: { label: "Open it", says: "Opens the order beside the list" },
  why: { label: "What holds it", says: (code: string) => `Opens ${code} month by month`, free: "Nothing holds it", data: "No material holds it: its data has to be put right" },
  ask: { label: "Ask the supplier", says: (who: string) => `Opens the message to ${who || "the supplier"}. You read it and send it yourself`, free: "It waits for no supplier" },
  buy: { label: TODO.buy.label, says: (code: string) => `Opens what is to be bought of ${code}` },
  say: { label: ASK_WHY.other, says: "Asks why it did not start. Nothing is written before you confirm", not: "Only for an order that is ready and did not start" },
  copy: { label: "Copy number", says: (name: string) => `Copies ${name}` },
};
export const MATERIAL = {
  open: { label: "Open it", says: "Opens the material beside the list" },
  why: { label: "Month by month", says: "Opens its months: need, stock, deliveries, balance" },
  ask: { label: "What to do", says: "Opens what to buy, bring forward or ask about", free: "Nothing has to be done about it" },
  wait: { label: "Orders that wait", says: `Opens ${PAGE.orders}, only the orders it holds` },
  copy: { label: "Copy code", says: (name: string) => `Copies ${name}` },
  idle: "No open order asks for it",
  waits: (orders: string, one: boolean) => `${orders} ${one ? "waits" : "wait"}`,
};
export const SUPPLIER = {
  open: { label: "Open it", says: "Opens the message, ready to copy, and the deliveries it speaks of" },
  why: { label: "What is late", says: (name: string) => `Only the late deliveries of ${name}`, free: "Nothing of it is late" },
  lines: { label: "All its lines", says: (name: string) => `Everything that is asked of ${name}` },
  wait: { label: "Orders that wait", says: `Opens ${PAGE.orders}, only the orders it holds` },
  copy: { label: "Copy name", says: (name: string) => `Copies ${name}` },
  late: (lines: string) => `${lines} late`,
};
export const TASK = { label: TASKS.give, says: (name: string) => `Opens the form of a task about ${name}` };
export const WHOLE = { label: "The page", says: "The ring of the whole page" };

export const GENERAL = {
  go: { label: "Go to", says: "The pages of Nexus", opens: (page: string) => `Opens ${page}`, here: "You are on this page" },
  show: { label: "Show", says: "Light or dark, more months, the full screen" },
  theme: { light: "Light", dark: "Dark", says: (to: string) => `Turns Nexus ${to}` },
  months: { label: (n: number) => `${n} months`, says: (n: number) => `Shows ${n} months on this page` },
  excel: { label: "Export the list", says: "Writes the list of this page to Excel" },
  search: { label: "Search", says: "Finds an order, a material or a supplier. The same as Ctrl and K" },
  last: { label: "Last opened", says: (name: string) => `Back to ${name}` },
  late: { label: "Late deliveries", says: `${PAGE.procurement}, only what is late` },
  ready: { label: "Ready orders", says: `${PAGE.orders}, only what can start now` },
  buy: { label: "To buy", says: `${PAGE.procurement}, only what stock and open deliveries do not cover` },
  readiness: { label: "Readiness", says: `${PAGE.overview}, how many orders are ready` },
};

export const MACROS = {
  label: "Macros",
  says: "Several pages one after the other, and the choice of what stands in this ring",
  steps: (labels: string[]) => `${labels.length} ${labels.length === 1 ? "step" : "steps"}: ${labels.join(", ")}`,
  morning: { label: "My morning", steps: ["Late deliveries to ask about", "Orders that can start", "What to buy"] },
  round: { label: "Supplier round", says: "From supplier to supplier, those with the most late deliveries first, five at most", step: (who: string, late: string) => `${who}, ${late} late`, none: "No supplier has a late delivery.", reads: "Nexus looks up who is late" },
  meeting: { label: "Before the meeting", steps: ["Where the plant stands", "Orders with an uncovered shortage", "What runs short"] },
  add: { label: "New macro", says: "Go from page to page and keep each one as a step", full: (most: number) => `You have ${most}. Delete one under Choose my ring first` },
  choose: { label: "Choose my ring", says: "Which actions stand in your ring, and your macros" },
  /** The bar while one runs. */
  bar: (name: string) => `Macro ${name}`,
  at: (step: number, of: number) => `${step} of ${of}`,
  back: "Back",
  next: "Next",
  done: "Done",
  stop: "Stop",
  went: "The page is another one by now, so no file was taken.",
  ended: (name: string) => `${name} is done.`,
  /** The bar while one is made. */
  making: "New macro",
  begin: "Open a page as you want it, then add it. What is ticked in the heads of a table is not kept.",
  addPage: "Add this page",
  takeOff: "Take the last one off",
  name: "Name of the macro",
  its: "Its name",
  keep: "Keep it",
  cancel: "Cancel",
  kept: (name: string) => `${name} stands in the ring, under Macros.`,
};
export const CHOOSE = {
  title: "Choose my ring",
  means: "For you alone, on every computer you sign in with. 1 is at the top, and the others go round to the right. An action that stands somewhere else already changes places. Place 8 always holds the macros. The rings of an order, a material and a supplier are the same for everybody.",
  place: (n: number) => `Place ${n}`,
  own: "Your macros",
  none: "You have none yet. Make one in the ring, under Macros.",
  delete: (name: string) => `Delete ${name}`,
  first: "As it was at first",
  cancel: "Cancel",
  save: "Save my ring",
  saved: "Your ring is saved.",
};
