/** What the action ring is about: the order, the material or the supplier under the pointer, else the page. */
import { ofKey, opened, thingOn, type Thing } from "../addresses";
import { MOST, type Step } from "../api/ring";
import { offered } from "./offers";

export type Of = Thing | { kind: "page" };
export interface Found {
  of: Of;
  /** Where it was found. It is marked while the ring is open. */
  row: HTMLElement | null;
}

const NAMED = "a[href^='/'], [data-opens], [data-leads]";
/** The address behind a name. */
export const addressOf = (el: HTMLElement) => el.dataset.leads ?? el.getAttribute("href") ?? "";
/** What a name leads to. */
export const named = (el: Element, pathname: string) =>
  el instanceof HTMLElement && el.matches(NAMED) ? (opened(addressOf(el)) ?? thingOn(pathname, el.dataset.opens)) : null;

/** The first name in a row: what the row is about. */
export function namedIn(row: Element, pathname: string): { thing: Thing; address: string } | null {
  for (const inside of row.querySelectorAll<HTMLElement>(NAMED)) {
    const thing = named(inside, pathname);
    if (thing) return { thing, address: addressOf(inside) };
  }
  return null;
}

/**
 * From the inside out: a name that opens something, else the row or the card around it, else the panel it stands in.
 * `here`: the address of the page. Material Plan of one material is all about that one.
 */
export function under(el: Element | null, here: string): Found {
  const { pathname } = new URL(here, "http://nexus");
  for (let e = el; e && e.id !== "hd-main"; e = e.parentElement) {
    if (!(e instanceof HTMLElement)) continue;
    const own = named(e, pathname);
    if (own) return { of: own, row: e.closest<HTMLElement>("tr, li") ?? e };
    const inside = e.matches("tr, li") ? namedIn(e, pathname) : null;
    if (inside) return { of: inside.thing, row: e };
    if (e.matches("aside.hd-panel")) {
      const of = opened(here);
      if (of) return { of, row: e };
    }
  }
  return { of: (pathname === "/plan" && opened(here)) || { kind: "page" }, row: null };
}
/** The page as it is set up now, as a macro keeps it, under a name that says it. `title`: of the page, where it lends none. */
export function hereAsStep(address: string, title: string): Step {
  const now = offered("shows");
  const open = opened(address);
  return { label: [now?.title ?? title, now?.shows, open && nameOf(open)].filter(Boolean).join(", ").slice(0, MOST.said), href: address };
}
/** As a person calls it. */
export const nameOf = ({ kind, key }: Thing) => (kind === "material" ? ofKey(key).code : kind === "supplier" ? key.slice(key.indexOf(":") + 1) : key);
