/** The words of half months, weeks and a range that begins later (R040, R041), on Material Explorer and in its panel. */
import type { By } from "../api/materials";
import { UNCONFIRMED } from "./orders";

export const BY: Record<By, { label: string; title: string; within: string; of: string; one: string }> = {
  month: { label: "By month", title: "Month by month", within: "this month", of: "this month", one: "month" },
  half: { label: "By half month", title: "By half month", within: "in these days", of: "these days", one: "half month" },
  week: { label: "By week", title: "Week by week", within: "in these days", of: "these days", one: "week" },
};
/** The period that no day belongs to. */
export const NO_DATE = "No date yet";
/** At the foot of the list, and the help of that period. */
export const NO_DATE_MEANS = `${UNCONFIRMED}. Late deliveries count here, once: nobody knows the day.`;
export const CARRIED = "Carried in";
export const USABLE = "A delivery is usable the day after it is due. From day 25 it counts from the first of the next month.";
export const CARRIED_MEANS = (before: string) => `${CARRIED} is the balance at the end of ${before}: what was left, or below zero what was missing.`;
export const JUDGED = "The views and the actions go by the end of each month.";
export const REACHES = (last: string) => `This plan reaches to ${last}.`;
/** An address from before, or one that was written by hand, on every page that takes a range: the server says which months there are. */
export const OUTSIDE = { says: "The plan does not have all of these months", back: (months: number) => `Show ${months} months` };
