/** What can be done about a material (p14): one name, one colour and one order on every page. */
import type { ToDo } from "../api/materials";
import type { Part } from "../board";
import type { Tone } from "../words";

interface Word {
  label: string;
  tone: Tone;
  /** Its colour where it is drawn. */
  part: Part;
  means: string;
}
/** The five of Procurement. */
export const ACTIONS: Record<Exclude<ToDo, "data">, Word> = {
  purchase: { label: "Purchase required", tone: "danger", part: "short", means: "What no stock and no open delivery covers" },
  expedite: { label: "Expedite delivery", tone: "info", part: "covered", means: "It can be used only after an order starts" },
  late: { label: "Late delivery", tone: "warning", part: "late", means: "Its day has passed. Ask for a new one, also when no order needs it now" },
  hold: { label: "QC hold review", tone: "neutral", part: "none", means: "Stock on hold of a material that orders miss. It never counts until it is released" },
  verify: { label: "Verify Supply", tone: "unknown", part: "confirm", means: "The deliveries and the stock report say different totals. Neither buy nor expedite until they agree" },
};
/** Something in the files has to be put right first. Also the state of an order that waits for that. */
export const DATA_ISSUE = "Data Issue";
export const TO_DO: Record<ToDo, Word> = {
  ...ACTIONS,
  data: { label: DATA_ISSUE, tone: "unknown", part: "fix", means: "Something about it in the files is missing or cannot be read. Put it right in Odoo first" },
};
/** The order wherever several stand together: first what stops the others, then as page 14 has them. The first is the one in full where there is room for one. */
export const FIRST: ToDo[] = ["data", "verify", "purchase", "expedite", "late", "hold"];
/** Of one material the most urgent first: what asks for no quantity now, such as a late delivery that nobody needs, comes after what does. */
export const urgent = <T extends { kind: ToDo; qty: number | null }>(actions: T[]) => actions.toSorted((a, b) => Number(a.qty === 0) - Number(b.qty === 0) || FIRST.indexOf(a.kind) - FIRST.indexOf(b.kind));
export const inTurn = <T extends { kind: ToDo }>(actions: T[]) => actions.toSorted((a, b) => FIRST.indexOf(a.kind) - FIRST.indexOf(b.kind));
