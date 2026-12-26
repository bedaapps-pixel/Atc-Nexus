/** The words of Settings: the list of excluded materials, and the form that adds to it (T084). */
import type { ExcludedRow } from "../api/excluded";
import { MATERIALS } from "../words";
import { STATE } from "./orders";

const them = (n: number, one: string, many: string) => (n === 1 ? one : many);
/** A few codes by name, and how many more there are. */
export const named = (codes: string[], most = 5) => codes.slice(0, most).join(", ") + (codes.length > most ? ` and ${codes.length - most} more` : "");

export const LIST = {
  title: "Excluded materials",
  add: "Exclude materials",
  search: "Code, description, reason",
  foot: "They are on no page, report, Excel file or search, for everybody. Only this list names them, and the activity.",
  none: "No material is excluded",
  noneMeans: "Every material of the files is on the pages and in the reports.",
  noneFits: "No excluded material fits",
  notKnown: "Not known",
  columns: { code: "Material", name: "Description", why: "Why", since: "Since", orders: "Orders it would hold" },
  /** What the plan in use says of one that no open order asks for. */
  there: { asked: "", idle: "In stock, and no open order asks for it", gone: "Not in the files of this plan. It stays excluded when it comes back." } satisfies Record<ExcludedRow["there"], string>,
  /** Codes that came with this plan (A48). */
  alike: (n: number, codes: string) => `${n} new ${them(n, "code begins", "codes begin")} like these: ${codes}. ${them(n, "It counts", "They count")} until somebody excludes ${them(n, "it", "them")}.`,
  look: (n: number) => them(n, "Look at it", "Look at them"),
};
export const BACK = {
  button: "Bring back",
  many: (n: string) => `Bring ${n} back`,
  title: (what: string) => `Bring ${what} back?`,
  body: (n: number, orders: string | null) =>
    `${orders ? `${orders} would wait for it. ` : ""}${them(n, "It is", "They are")} on every page and report again, for everybody, and ${them(n, "holds", "hold")} orders and ${them(n, "asks", "ask")} for purchases.`,
  done: (what: string, n: number) => `${what} ${them(n, "is", "are")} back. Nexus judges the plan again.`,
};
export const FORM = {
  sub: "For everybody who uses Nexus",
  text: "Code, the beginning of a code, or a word",
  category: "Category",
  every: "All categories",
  begin: "Type the beginning of a code, or choose a category.",
  found: (total: string) => `Found (${total})`,
  first: (shown: string) => `The first ${shown}, those that begin so before the others. Type more to see the rest.`,
  nothing: "Nothing fits. Only what the plan in use asks for or has in stock can be excluded.",
  alike: (n: number) => `New, and begin like those (${n})`,
  all: (n: number) => `Tick all ${n}`,
  others: (n: number) => `Also ticked (${n})`,
  already: "Excluded already",
  waits: (orders: number | null, said: string) => (orders === null ? "Whom it holds is not known" : orders ? `${said} ${them(orders, "waits", "wait")} for it now` : "No order waits for it now"),
  why: "Why",
  whyMissing: "Say why. It stands beside the material in this list.",
  only: "Only the materials ticked here are excluded. A new code that begins the same way is not, until you tick it.",
  waitsFor: { pending: "Nexus still works out what each order waits for. What changes shows here in a moment.", never: "What changes cannot be said for this plan. It stays as it was judged, until new files come." },
  tooMany: (most: number) => `At most ${most} at once. Take some ticks off, and exclude the others after these.`,
  save: (n: string) => `Exclude ${n}`,
  done: (what: string, n: number) => `${what} ${them(n, "is", "are")} excluded. Nexus judges the plan again.`,
};
/** Before it is saved: what becomes of the orders, and of the materials. `what`: the code, or how many. */
export const EFFECT = {
  title: "What changes for everybody",
  note: "Every order of the plan, whenever it starts. Orders that wait through a part are counted too.",
  none: "No order changes its state.",
  failed: "What changes could not be worked out",
  moved: (orders: string, moved: number, ready: number) => 
    `${orders} ${ready === moved ? `${them(moved, "becomes", "become")} ${STATE.ready.label}` : `${them(moved, "changes its", "change their")} state${ready ? `, ${ready} of them to ${STATE.ready.label}` : ""}`}.`,
  lack: (what: string, n: number, moved: number) => `Nexus no longer says that ${them(moved, "it waits", "they wait")} for ${what}, so make sure that the workshop has ${them(n, "it", "them")}.`,
  columns: { order: "Order", start: "Start", now: "Today", then: "Then" },
  every: (n: number) => `Show all ${n}`,
  others: (orders: string, n: number) => `${orders} ${them(n, "waits", "wait")} for something else too, and ${them(n, "stays", "stay")} held by that.`,
  gone: (what: string, n: number) => `${what} ${them(n, "leaves", "leave")} every page, report, Excel file and search.`,
  back: (n: number) => `Nothing is deleted. “${BACK.button}” returns ${them(n, "it", "them")} with all there is.`,
};
export const EXCLUDED_ROWS = { one: `excluded ${MATERIALS.one}`, other: `excluded ${MATERIALS.other}` };
