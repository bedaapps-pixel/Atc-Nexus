/** Who did what, and with which result. A line is never changed. */
import { download, get, query } from "./call";

export interface Line {
  id: number;
  at: string;
  /** `id` is null when it was nobody with an account: Nexus itself, or a name that nobody has. */
  who: { id: number | null; name: string; fullName: string; photo: number | null };
  did: string;
  /** Empty: nothing more to say. */
  about: string;
  result: "done" | "refused";
  /** Of what was refused. */
  why: string;
}
/** What is asked for. Days are those of Riyadh. */
export interface Asked {
  who?: string;
  kind?: string;
  from?: string;
  to?: string;
  q?: string;
}
export interface Activity {
  /** All that fit. */
  total: number;
  /** How many stand on one page. */
  size: number;
  /** Sent back with another page, so that a line that comes meanwhile moves nothing. */
  before: number;
  rows: Line[];
  people: { name: string; fullName: string }[];
  kinds: { kind: string; words: string }[];
}
export const activity = (asked: Asked, page: number, before?: string) => get<Activity>(`/api/activity?${query({ ...asked, page, before })}`);
/** `shown`: what is asked for, in words, for the head of the file. */
export const activityExcel = (asked: Asked, shown: string) => download("/api/activity.xlsx", { ...asked, shown }, "Nexus Activity.xlsx");
