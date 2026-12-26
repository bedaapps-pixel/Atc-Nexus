/** Each page is loaded when it is opened, or a moment before (`fetchPage`). */
import { createElement, lazy, useState, type ComponentType } from "react";
import { isOpen, pageAt } from "../addresses";

/** The page did not arrive: no connection, or this window is older than the program on the server. */
export class NotLoaded extends Error {}

const FILES = {
  "/overview": () => import("./OverviewView"),
  "/screen": () => import("./ScreenView"),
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
/** The address of a page. Each has its entry in words/pages.ts, or nothing compiles. */
export type Route = keyof typeof FILES;
export const arrived = <T,>(page: Promise<T>) => page.catch(() => Promise.reject(new NotLoaded()));

type Files = typeof FILES;
type At = keyof Files;
type File<K extends At> = Awaited<ReturnType<Files[K]>>;
const here: { [K in At]?: File<K> } = {};
async function load<K extends At>(at: K): Promise<File<K>> {
  const file = (await FILES[at]()) as File<K>;
  (here as Record<K, File<K>>)[at] = file;
  return file;
}
/**
 * A page that is here already is drawn at once. React shows that something is on its way for a third of a second at least,
 * also for one that came in the meantime. Which of the two it was stays, so that an open page is never begun again.
 */
function page<K extends At, P extends object>(at: K, of: (file: File<K>) => ComponentType<P>): ComponentType<P> {
  const Later = lazy(() => arrived(load(at)).then((file) => ({ default: of(file) })));
  return function Page(props: P) {
    const [View] = useState<ComponentType<P>>(() => {
      const file = here[at];
      return file ? of(file) : Later;
    });
    return createElement(View, props);
  };
}

export const OverviewView = page("/overview", (file) => file.OverviewView);
export const ScreenView = page("/screen", (file) => file.ScreenView);
export const MaterialsView = page("/materials", (file) => file.MaterialsView);
export const PlanView = page("/plan", (file) => file.PlanView);
export const OrdersView = page("/orders", (file) => file.OrdersView);
export const MapView = page("/orders/map", (file) => file.MapView);
export const CompareView = page("/orders/compare", (file) => file.CompareView);
export const ShortageView = page("/shortages", (file) => file.ShortageView);
export const BuyingView = page("/procurement", (file) => file.BuyingView);
export const ReplyView = page("/procurement/reply", (file) => file.ReplyView);
export const ReportsView = page("/reports", (file) => file.ReportsView);
export const ReportView = page("/reports/", (file) => file.ReportView);
export const MineView = page("/reports/mine", (file) => file.MineView);
export const RulesView = page("/settings/rules", (file) => file.RulesView);
export const AccountsView = page("/settings/accounts", (file) => file.AccountsView);
export const RightsView = page("/settings/rights", (file) => file.RightsView);
export const AssistantView = page("/settings/assistant", (file) => file.AssistantView);
export const MyAccount = page("/account", (file) => file.MyAccount);
export const ActivityView = page("/settings/activity", (file) => file.ActivityView);
export const FaultsView = page("/settings/errors", (file) => file.FaultsView);
export const TasksView = page("/tasks", (file) => file.TasksView);
export const FollowingView = page("/following", (file) => file.FollowingView);
export const GuideView = page("/guide", (file) => file.GuideView);
export const DataView = page("/data", (file) => file.DataView);
export const PairsView = page("/data/twice", (file) => file.PairsView);
/** Settings before the first plan. */
export const SettingsBegin = page("/settings", (file) => file.SettingsBegin);
export const SettingsView = page("/settings", (file) => file.SettingsView);

/** Fetches the page that an address leads to, before it is drawn. */
export function fetchPage(pathname: string): void {
  const to = pageAt(pathname);
  load(isOpen(to) && to in FILES ? (to as At) : "/materials").catch(() => undefined);
}
