/** The words of Shortage Analysis. Its actions are those of Procurement. */
import type { ToDo } from "../api/materials";
import type { Tone } from "../words";
import { ACTIONS } from "./buying";

/** The actions of page 14 in its order, then what the files have to say first. */
export const TO_DO: Record<ToDo, { label: string; tone: Tone; means: string }> = {
  purchase: { ...ACTIONS.purchase, tone: "danger" },
  expedite: { ...ACTIONS.expedite, tone: "info" },
  late: { ...ACTIONS.late, tone: "warning" },
  hold: { ...ACTIONS.hold, tone: "neutral" },
  verify: { ...ACTIONS.verify, tone: "unknown" },
  data: { label: "Check data", tone: "unknown", means: "Something about it in the files is missing or cannot be read. Put it right in Odoo first" },
};

/** Those of the choices that stand for “it has none”, as on MO Readiness. */
export const NONE = "-";
export const NO_GROUP = "No product group";
export const NO_SEC = "No SEC item";

/** What a product group or a SEC item changes, after “Plant-wide quantities.”: the rows, and no quantity (p18). */
export const plantWide = (group: string, sec: string) => {
  const orders = [group && (group === NONE ? "without a product group" : `of product group ${group}`), sec && (sec === NONE ? "without a SEC item" : `with SEC item ${sec}`)].filter(Boolean).join(group === NONE && sec === NONE ? " and " : " ");
  return `The rows are what orders ${orders} ask for. Each quantity is that of all orders of the plant.`;
};
export const SHORTAGE = "“Shortage” adds up what the orders of each month miss at its end. Every quantity is plant-wide.";
export const NO_DAY = "Of it on late deliveries without a new date. Counted once, in the first month";
