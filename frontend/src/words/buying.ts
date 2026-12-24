/** The words of buying: whom to call, what to ask, what to buy, and what quality holds. */
import type { Delivery, Origin } from "../api/buying";
import type { Tone } from "../words";
import { UNCONFIRMED } from "./orders";

/** The views of the page, in their order. */
export const VIEWS = [
  { id: "calls", label: "Call suppliers", means: "Who lets the most orders start within 30 days stands first.", none: "No supplier has to be called" },
  { id: "buy", label: "Buy", means: "What has to arrive first stands first.", none: "Nothing has to be bought" },
  { id: "hold", label: "Ask quality", means: "Stock in the quality hold (HM01 in Odoo) never counts. Releasing it may be quicker than buying.", none: "No stock on hold would help an order" },
] as const;

export const ORIGIN: Record<Origin, { label: string; means: string }> = {
  local: { label: "Local", means: "From Saudi Arabia" },
  import: { label: "Import", means: "From another country" },
  unknown: { label: "Not known", means: "The files name no country" },
};
export const UNNAMED = "Supplier not named";

/** The parts of a panel, in the order of the message: first what may not come any more. */
export const DELIVERY: Record<Delivery["kind"], { title: string; label: string; tone: Tone; means: string }> = {
  still: { title: "Is it still coming?", label: UNCONFIRMED, tone: "warning", means: "More than 60 days late, without a new date from the supplier" },
  date: { title: "Ask for a new date", label: UNCONFIRMED, tone: "warning", means: "Late, without a new date from the supplier" },
  earlier: { title: "Ask for an earlier day", label: "Arrives late", tone: "info", means: "It can be used only after an order starts" },
  other: { title: "In time", label: "On its way", tone: "success", means: "Nothing has to be asked" },
};
export const STILL = "still coming?";
export const SOON_AS_POSSIBLE = "as soon as possible";
export const COPY = { message: "Copy the message", request: "Copy the request", not: "Not copied", done: (day: string) => `Copied ${day}` };

/** “2 new dates, 1 earlier day”: what a supplier is asked, on the button of a row. */
export function asks(dates: number, earlier: number): string {
  const said = [dates && `${dates} new ${dates === 1 ? "date" : "dates"}`, earlier && `${earlier} earlier ${earlier === 1 ? "day" : "days"}`].filter(Boolean);
  return said.join(", ") || "Nothing to ask";
}

/** What the figures count, for the card where the mouse rests (S13). */
export const COUNTS = {
  frees: { label: "Can start after it", means: "Orders that nothing else holds: with this one answer they can start." },
  soon: { label: "Within 30 days", means: "Those of them that are due within 30 days of the day of the files, or before it." },
  later: { label: "Later", means: "Those of them that are due after 30 days." },
  wait: { label: "Wait for it", means: "Orders that need this answer, alone or with others. An order and the order it makes a part for both count; Materials counts only the one whose component it is." },
};

export const SUPPLIERS = { one: "supplier", other: "suppliers" };
export const DELIVERIES = { one: "delivery", other: "deliveries" };
