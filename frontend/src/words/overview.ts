/** The words of Overview (p17): what its cards count, its chart and its two lists. The states are those of words/orders, the actions those of words/buying. */
import type { Action, Origin } from "../api/buying";
import type { ToDo } from "../api/materials";
import type { Tone } from "../words";

/** The periods of page 17: the month of the files, three months, six months. */
export const SPANS = [1, 3, 6];
export const span = (months: number, first: string) => (months === 1 ? first : `${months} months`);
/** Which months the figures cover. `materials` only where they cover others than the orders: for one month that one and the next two. */
export const COVERS = (orders: string, materials?: string) =>
  materials ? `Orders: ${orders}, with every open order from before. Materials and suppliers: ${materials}.` : `${orders}, with every open order from before`;

/** What stands under the number of a card. It says what is counted. */
export const OF_ORDERS = {
  ready: (all: string) => `of ${all}: stock covers all they need`,
  short: (all: string) => `of ${all}: something is not ordered`,
};
export const OF_MATERIALS: Record<Exclude<Action, "verify">, { one: string; other: string }> = {
  expedite: { one: "material arrives too late for an order", other: "materials arrive too late for an order" },
  late: { one: "material is past its delivery day, with no new one", other: "materials are past their delivery day, with no new one" },
  hold: { one: "material has stock on hold that may help", other: "materials have stock on hold that may help" },
  purchase: { one: "material is covered by no open delivery", other: "materials are covered by no open delivery" },
};
export const HEADS = { orders: "Orders", materials: "Materials, each code and unit once" };

export const CHART = {
  title: (orders: string) => `Readiness of ${orders}`,
  all: "All product groups",
  none: "No product group",
  pick: "Product group of this chart",
  /** The group changes nothing else, and the page says so. */
  alone: (excel: boolean) => `The product group changes only this chart${excel ? " and its Excel file" : ""}.`,
  share: (orders: string, of: string) => `${orders} of ${of}`,
  waits: (n: string, words: string) => `${n} of them: ${words}`,
  empty: "No order is open in these months",
  emptyGroup: "No order of this product group is open in these months",
};
export const CRITICAL = {
  label: "Critical materials",
  order: "most affected orders first, then the earliest need",
  means: "An order is affected when it lacks some of the material, gets some of it after its Start, counts on a late delivery of it, or when its data has to be put right first.",
  empty: "No order lacks a material or waits for one",
  differ: "The two totals differ",
  fault: "Put its data right first",
};
export const OVERDUE = {
  label: "Overdue suppliers",
  order: "most late lines first, then the oldest",
  empty: "No delivery is late",
  all: "Open every late delivery",
  /** The head of the number, and its name for a screen reader. Procurement counts beside them who only wants an earlier day. */
  wait: "Orders wait for them",
  waitFor: (name: string) => `Orders that wait for the late lines of ${name}: `,
};
/** Where a supplier is: said plainly, also when the file does not say it (p17). */
export const FROM: Record<Origin, (country: string) => string> = {
  local: () => "Local, Saudi Arabia",
  import: (country) => `Import, ${country}`,
  unknown: () => "Unknown: no country in the file",
};
/** Which of several actions stands in full beside a material: as on Material Explorer, and one with nothing to do now stands last. */
export const FIRST: ToDo[] = ["data", "verify", "late", "expedite", "purchase", "hold"];
export const TONE: Record<ToDo, Tone> = { data: "unknown", verify: "unknown", late: "warning", expedite: "info", purchase: "danger", hold: "neutral" };
