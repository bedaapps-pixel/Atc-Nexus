/** The words of “How Nexus counts”. What a state or an action is called stands with the page that shows it; only what is said nowhere else stands here. */
import type { Format } from "hadi-ui";
import type { LineStatus } from "../api/materials";
import type { Rules } from "../api/rules";
import { DAYS } from "../words";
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

const all = (of: string[]) => (of.length > 1 ? `${of.slice(0, -1).join(", ")} and ${of.at(-1)}` : of[0]!);
/** The rules in words, with the figures of the calculation. */
export function COUNTS(of: Rules, format: Format): { title: string; items: { label: string; value: string }[] }[] {
  const [early, late] = of.usable;
  const months = (n: number) => format.count(n, { one: "month", other: "months" });
  return [
    {
      title: "What is needed",
      items: [
        { label: "Orders that count", value: all(of.orderStates) },
        { label: "Materials that count", value: `The categories ${all(of.materialRoots)}, with all that stands below them` },
        { label: "How much", value: "The real quantity of each component, as the order has it" },
        { label: "Who gets it first", value: "The order with the earlier start. On the same day, the lower order number" },
        { label: "An order without a start", value: "Takes no material and is a data issue, until the files have its start" },
      ],
    },
    {
      title: "What is there",
      items: [
        { label: "Usable stock", value: "On hand less quality hold, and never below 0" },
        { label: "Deliveries that count", value: `From a supplier, ${of.deliveryStatus} in Odoo, with a code, a quantity and a day, in the unit of the stock` },
        { label: `Due before day ${of.deferralDay} of a month`, value: `Usable the next day. Due ${format.date(early!.due)}: from ${format.date(early!.from)}` },
        { label: `Due on day ${of.deferralDay} or later`, value: `Usable on the first day of the next month. Due ${format.date(late!.due)}: from ${format.date(late!.from)}` },
        { label: "A late delivery", value: "Covers what is needed and promises no day. It counts once, in the first month" },
        { label: "Deliveries against the stock report", value: `They agree when they differ by ${of.tolerance} at most. Until they do, Nexus says neither buy nor expedite` },
      ],
    },
    {
      title: "What Nexus asks about",
      items: [
        { label: "The day to ask a supplier for", value: `The last one that can still be used by the start. ${of.ask.map((x) => `Start ${format.date(x.start)}: ${format.date(x.by)}`).join(". ")}. Once that day has passed: as soon as possible` },
        { label: "Is the order still needed?", value: `Its start is more than ${format.count(of.oldStart, DAYS)} before the day of the files. It keeps its share` },
        { label: "Is the delivery still coming?", value: `It is more than ${format.count(of.stillComing, DAYS)} late. It counts as before` },
        { label: "Are the files too old?", value: `More than ${format.count(of.staleAfter, DAYS)} after their day` },
        { label: "How far the lists look", value: `${months(of.months.usual)}, and up to ${of.months.most}` },
        { label: "Rounding", value: "Only what is shown is rounded, never what is counted with" },
      ],
    },
  ];
}
