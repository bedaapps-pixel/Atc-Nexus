/** Each page is loaded when it is opened. */
import { lazy } from "react";
import { isOpen, MOVED, pageOf } from "../addresses";

/** The page did not arrive: no connection, or this window is older than the program on the server. */
export class NotLoaded extends Error {}

const FILES = {
  "/overview": () => import("./OverviewView"),
  "/materials": () => import("./MaterialsView"),
  "/plan": () => import("./PlanView"),
  "/orders": () => import("./OrdersView"),
  "/orders/map": () => import("./MapView"),
  "/orders/compare": () => import("./CompareView"),
  "/materials/compare": () => import("./CompareView"),
  "/procurement/compare": () => import("./CompareView"),
  "/shortages": () => import("./ShortageView"),
  "/procurement": () => import("./BuyingView"),
  "/procurement/reply": () => import("./ReplyView"),
  "/reports": () => import("./ReportsView"),
  "/reports/mine": () => import("./MineView"),
  "/reports/": () => import("./ReportView"),
  "/tasks": () => import("./TasksView"),
  "/following": () => import("./FollowingView"),
  "/data": () => import("./DataView"),
  "/data/twice": () => import("./PairsView"),
  "/settings": () => import("./SettingsView"),
  "/settings/rules": () => import("./RulesView"),
  "/settings/accounts": () => import("./AccountsView"),
  "/settings/rights": () => import("./RightsView"),
  "/settings/assistant": () => import("./AssistantView"),
  "/account": () => import("./MyAccount"),
  "/settings/activity": () => import("./ActivityView"),
  "/settings/errors": () => import("./FaultsView"),
  "/guide": () => import("./GuideView"),
};
export const arrived = <T,>(page: Promise<T>) => page.catch(() => Promise.reject(new NotLoaded()));

export const OverviewView = lazy(() => arrived(FILES["/overview"]()).then((m) => ({ default: m.OverviewView })));
export const MaterialsView = lazy(() => arrived(FILES["/materials"]()).then((m) => ({ default: m.MaterialsView })));
export const PlanView = lazy(() => arrived(FILES["/plan"]()).then((m) => ({ default: m.PlanView })));
export const OrdersView = lazy(() => arrived(FILES["/orders"]()).then((m) => ({ default: m.OrdersView })));
export const MapView = lazy(() => arrived(FILES["/orders/map"]()).then((m) => ({ default: m.MapView })));
export const CompareView = lazy(() => arrived(FILES["/orders/compare"]()).then((m) => ({ default: m.CompareView })));
export const ShortageView = lazy(() => arrived(FILES["/shortages"]()).then((m) => ({ default: m.ShortageView })));
export const BuyingView = lazy(() => arrived(FILES["/procurement"]()).then((m) => ({ default: m.BuyingView })));
export const ReplyView = lazy(() => arrived(FILES["/procurement/reply"]()).then((m) => ({ default: m.ReplyView })));
export const ReportsView = lazy(() => arrived(FILES["/reports"]()).then((m) => ({ default: m.ReportsView })));
export const ReportView = lazy(() => arrived(FILES["/reports/"]()).then((m) => ({ default: m.ReportView })));
export const MineView = lazy(() => arrived(FILES["/reports/mine"]()).then((m) => ({ default: m.MineView })));
export const RulesView = lazy(() => arrived(FILES["/settings/rules"]()).then((m) => ({ default: m.RulesView })));
export const AccountsView = lazy(() => arrived(FILES["/settings/accounts"]()).then((m) => ({ default: m.AccountsView })));
export const RightsView = lazy(() => arrived(FILES["/settings/rights"]()).then((m) => ({ default: m.RightsView })));
export const AssistantView = lazy(() => arrived(FILES["/settings/assistant"]()).then((m) => ({ default: m.AssistantView })));
export const MyAccount = lazy(() => arrived(FILES["/account"]()).then((m) => ({ default: m.MyAccount })));
export const ActivityView = lazy(() => arrived(FILES["/settings/activity"]()).then((m) => ({ default: m.ActivityView })));
export const FaultsView = lazy(() => arrived(FILES["/settings/errors"]()).then((m) => ({ default: m.FaultsView })));
export const TasksView = lazy(() => arrived(FILES["/tasks"]()).then((m) => ({ default: m.TasksView })));
export const FollowingView = lazy(() => arrived(FILES["/following"]()).then((m) => ({ default: m.FollowingView })));
export const GuideView = lazy(() => arrived(FILES["/guide"]()).then((m) => ({ default: m.GuideView })));
export const DataView = lazy(() => arrived(FILES["/data"]()).then((m) => ({ default: m.DataView })));
export const PairsView = lazy(() => arrived(FILES["/data/twice"]()).then((m) => ({ default: m.PairsView })));
/** Settings before the first plan. */
export const SettingsBegin = lazy(() => arrived(FILES["/settings"]()).then((m) => ({ default: m.SettingsBegin })));
export const SettingsView = lazy(() => arrived(FILES["/settings"]()).then((m) => ({ default: m.SettingsView })));

/** Fetches the page that an address leads to, before it is drawn. */
export function fetchPage(pathname: string): void {
  const to = pathname === "/" ? "/overview" : (MOVED[pathname] ?? pageOf(pathname));
  const file = isOpen(to) ? FILES[to as keyof typeof FILES] : undefined;
  (file ?? FILES["/materials"])().catch(() => undefined);
}
