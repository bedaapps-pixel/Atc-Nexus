/** The words of “How Nexus counts”. What a state or an action is called stands with the page that shows it; only what is said nowhere else stands here. */
import type { LineStatus } from "../api/materials";
import type { TODO } from "./orders";

export const TITLE = "How Nexus counts";
export const FIXED = (version: number) => `These rules are fixed. Nobody can change them here. Version of the calculation: ${version}.`;

/** Of one material of one order. */
export const LINE_MEANS: Record<LineStatus, string> = {
  data: "Something about it is missing or does not agree, or it is covered only with a late delivery that has no new date.",
  short: "Part of it is covered by neither stock nor a delivery.",
  late: "A delivery covers it, and can be used only after the order starts.",
  covered: "A delivery covers it and can be used by the start.",
  ready: "Usable stock covers it.",
};
export const TODO_MEANS: Record<keyof typeof TODO, string> = {
  check: "Something in the files is missing or does not agree. After it is right, upload new files.",
  start: "The order that makes a part starts after the order that needs it.",
  hold: "Stock on quality hold could cover what is missing. Ask before you buy.",
  buy: "No stock and no open delivery covers it.",
  confirm: "The day of the delivery has passed. Ask the supplier when it comes.",
  advance: "The delivery can be used only after the start. Nexus names the last day that would still do, or says “as soon as possible” when that day has passed.",
  come: "It was due by today, and the files do not have it in stock yet.",
};
