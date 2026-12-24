/** The words of Settings: the list of excluded materials, and the form that adds to it (T084). */
import type { ExcludedRow } from "../api/excluded";
import { CONDITION, MATERIALS } from "../words";

const them = (n: number, one: string, many: string) => (n === 1 ? one : many);
/** A few codes by name, and how many more there are. */
export const named = (codes: string[], most = 5) => codes.slice(0, most).join(", ") + (codes.length > most ? ` and ${codes.length - most} more` : "");

export const LIST = {
  title: "Excluded materials",
  add: "Exclude materials",
  search: "Code, description, reason",
  foot: "They raise no alert, hold no order and ask for no purchase. Their need, stock, deliveries and balances stay as they are.",
  none: "No material is excluded",
  noneMeans: "Each material that open orders ask for raises alerts and holds orders.",
  noneFits: "No excluded material fits",
  notKnown: "Not known",
  columns: { code: "Material", name: "Description", why: "Why", since: "Since", orders: "Orders it would hold", back: "Count again" },
  /** What the plan in use says of one that no open order asks for. */
  there: { asked: "", idle: "In stock, and no open order asks for it", gone: "Not in the files of this plan. It stays excluded when it comes back." } satisfies Record<ExcludedRow["there"], string>,
  /** Codes that came with this plan (A48). */
  alike: (n: number, codes: string) => `${n} new ${them(n, "code begins", "codes begin")} like these: ${codes}. ${them(n, "It counts", "They count")} until somebody excludes ${them(n, "it", "them")}.`,
  look: (n: number) => them(n, "Look at it", "Look at them"),
};
export const BACK = {
  button: "Count again",
  many: (n: string) => `Count ${n} again`,
  title: (what: string) => `Count ${what} again?`,
  body: (n: number, orders: string | null) =>
    `${orders ? `${orders} would wait for it. ` : ""}${them(n, "It raises", "They raise")} alerts, ${them(n, "holds", "hold")} orders and ${them(n, "asks", "ask")} for purchases again, for everybody.`,
  done: (what: string, n: number) => `${what} ${them(n, "counts", "count")} again. Nexus judges the plan again.`,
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
  whyMissing: "Say why. It is shown to everybody beside the material.",
  only: "Only the materials ticked here are excluded. A new code that begins the same way is not, until you tick it.",
  /** Before it is saved: `held` orders wait for one of them, and nothing else holds `freed` of these. */
  look: (n: number, held: string | null, freed: number, months: number) =>
    held === null
      ? `No order of the first ${months} months waits for ${them(n, "it", "them")} now.`
      : `In the first ${months} months ${held} for ${them(n, "it", "them")} now. ${freed ? `Nothing else holds ${freed} of them.` : "Each of them waits for something else too."}`,
  waitsFor: { pending: "Nexus still works out what each order waits for. How many would be free shows here in a moment.", never: "How many orders would be free cannot be said for this plan." },
  tooMany: (most: number) => `At most ${most} at once. Take some ticks off, and exclude the others after these.`,
  save: (n: string) => `Exclude ${n}`,
  done: (what: string, n: number) => `${what} ${them(n, "is", "are")} excluded. Nexus judges the plan again.`,
};
export const EXCLUDED_ROWS = { one: `${CONDITION.excluded.label.toLowerCase()} ${MATERIALS.one}`, other: `${CONDITION.excluded.label.toLowerCase()} ${MATERIALS.other}` };
