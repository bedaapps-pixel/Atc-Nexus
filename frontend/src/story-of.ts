/** Which pages have a story, in the order of one tale: from the files that come in to the reports that go out. */
import { createContext } from "react";
import { isOpen, to } from "./addresses";
import type { ApiError } from "./api/call";
import type { Batch, Data } from "./api/data";
import type { User } from "./api/session";
import { reaching, type Months } from "./range";
import { PAGE } from "./words/menu";

interface Chapter {
  path: string;
  page: string;
  /** With the months of the page before, where that one had others than usual. `cutoff`: the day of the files. */
  href: (months: Months | undefined, cutoff: string) => string;
}
const CHAPTERS: Chapter[] = [
  { path: "/data", page: PAGE.data, href: () => to.data() },
  { path: "/overview", page: PAGE.overview, href: (months) => to.overview({ months }) },
  { path: "/orders", page: PAGE.orders, href: (months) => to.orders({ months }) },
  { path: "/shortages", page: PAGE.shortages, href: (months, cutoff) => to.shortages({ months: months && reaching(months, cutoff) }) },
  { path: "/materials", page: PAGE.materials, href: (months) => to.materials({ months }) },
  { path: "/plan", page: PAGE.plan, href: (months) => to.plan(undefined, months) },
  { path: "/procurement", page: PAGE.procurement, href: (months) => to.procurement({ months }) },
  { path: "/tasks", page: PAGE.tasks, href: () => to.tasks() },
  { path: "/following", page: PAGE.following, href: () => to.following() },
  { path: "/reports", page: PAGE.reports, href: () => to.reports() },
];
export const chapters = () => CHAPTERS.filter((c) => isOpen(c.path));

/** The page whose story opens by itself when it comes, because the one before was read to its end. */
const goesOn = { at: "" };
export const goOnAt = (path: string) => { goesOn.at = path; };
export const isNext = (path: string) => goesOn.at === path;

/** The plan that the pages show, for the sign on them. None: there is no plan, and no story. */
export interface ToldOf {
  plan: Data;
  active: Batch;
  user: User;
  /** As for the pages: the plan was changed by somebody else, or the sign-in ran out. */
  onStop: (e: ApiError) => void;
}
export const Told = createContext<ToldOf | null>(null);
