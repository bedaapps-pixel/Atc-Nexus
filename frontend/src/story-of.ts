/** Which pages have a story, in the order of one tale: from the files that come in to the report that goes out. */
import { createContext } from "react";
import { isOpen, to } from "./addresses";
import { PAGE } from "./words/menu";

export const CHAPTERS = [
  { href: to.data(), page: PAGE.data },
  { href: to.overview(), page: PAGE.overview },
  { href: to.orders(), page: PAGE.orders },
  { href: to.shortages(), page: PAGE.shortages },
  { href: to.materials(), page: PAGE.materials },
  { href: to.plan(), page: PAGE.plan },
  { href: to.procurement(), page: PAGE.procurement },
  { href: to.tasks(), page: PAGE.tasks },
  { href: to.reports(), page: PAGE.reports },
].map((c) => ({ ...c, href: c.href.split("?")[0]! }));
export const chapters = () => CHAPTERS.filter((c) => isOpen(c.href));

/** The plan that the pages show, for the sign on them. None: there is no plan, and no story. */
export const Told = createContext<{ revision: number; months: number } | null>(null);
