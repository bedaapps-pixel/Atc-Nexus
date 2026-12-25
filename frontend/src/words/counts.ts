/** The rules of “How Nexus counts”, for its page and for what Ask AI knows. */
import type { Format } from "hadi-ui";
import type { Rules } from "../api/rules";
import { DAYS } from "../words";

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
