/** Each page is loaded when it is opened. */
import { lazy } from "react";
import { isOpen } from "../addresses";
import { isOn } from "../switches";

/** The page did not arrive: no connection, or this window is older than the program on the server. */
export class NotLoaded extends Error {}

const FILES = {
  "/materials": () => import("./MaterialsView"),
  "/data": () => import("./DataView"),
  "/overview": () => import("./OverviewView"),
  "/orders": () => import("./OrdersView"),
  "/buying": () => import("./BuyingView"),
};
const arrived = <T,>(page: Promise<T>) => page.catch(() => Promise.reject(new NotLoaded()));

export const MaterialsView = lazy(() => arrived(FILES["/materials"]()).then((m) => ({ default: m.MaterialsView })));
export const DataView = lazy(() => arrived(FILES["/data"]()).then((m) => ({ default: m.DataView })));
export const OverviewView = lazy(() => arrived(FILES["/overview"]()).then((m) => ({ default: m.OverviewView })));
export const OrdersView = lazy(() => arrived(FILES["/orders"]()).then((m) => ({ default: m.OrdersView })));
export const BuyingView = lazy(() => arrived(FILES["/buying"]()).then((m) => ({ default: m.BuyingView })));

/** Fetches the page that an address leads to, before it is drawn. */
export function fetchPage(pathname: string): void {
  const to = pathname === "/" && isOn("overview") ? "/overview" : pathname;
  const file = isOpen(to) ? FILES[to as keyof typeof FILES] : undefined;
  (file ?? FILES["/materials"])().catch(() => undefined);
}
