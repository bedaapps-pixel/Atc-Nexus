import type { Format } from "hadi-ui";

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
/** “21 Dec 2026, 06:24”, by the clock of the reader. `format.time` leaves the year out, and a record is read years later. */
export const moment = (format: Format, at: string) => `${format.date(at)}, ${clock.format(new Date(at))}`;
/** “06:24”, where the day stands beside it. */
export const hour = (at: string) => clock.format(new Date(at));
