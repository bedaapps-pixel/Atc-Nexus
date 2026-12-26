/** What of words/news.ts this person is told. */
import { may, type User } from "./api/session";
import { BEGAN, RELEASES, type Note, type Release } from "./words/news";

export interface Told extends Note {
  id: string;
  /** Of its release. */
  at: string;
}
/** What is kept for a person who has seen all of it. */
export const newest = (releases: Release[]) => releases[0]!.at;

/** What the account kept (own.ts). */
export interface Kept {
  tour?: unknown;
  news?: unknown;
}
/**
 * Everything that this person may use, the newest first; with `kept` only what came since they last looked. To whoever has
 * seen neither this nor the tour all of Nexus is new, and the tour shows it: nothing is news to them.
 */
export function unread(user: User, kept?: Kept, releases = RELEASES): Told[] {
  if (kept && kept.news === undefined && kept.tour === undefined) return [];
  const seen = kept && (typeof kept.news === "string" ? kept.news : BEGAN);
  return releases.filter(({ at }) => !seen || at > seen).flatMap(({ at, notes }) => notes.map((n, i) => ({ ...n, id: `${at} ${i}`, at })).filter((n) => !n.right || may(user, n.right)));
}
