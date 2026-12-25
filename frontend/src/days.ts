/** How long ago something was, as a list of conversations says it. */
import { isoDay, type Format } from "hadi-ui";

export function groupOf(at: string, now = new Date()): "today" | "yesterday" | "earlier" {
  const before = new Date(now);
  before.setDate(before.getDate() - 1);
  const day = isoDay(new Date(at));
  return day === isoDay(now) ? "today" : day === isoDay(before) ? "yesterday" : "earlier";
}
/** The hour of today, and the day of what is older. */
export const whenOf = (at: string, format: Format) => (groupOf(at) === "today" ? format.time(at) : format.dateShort(at));
