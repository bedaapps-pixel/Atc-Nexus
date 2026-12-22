import type { QueryClient } from "@tanstack/react-query";
import { matchRoutes, type RouteObject } from "react-router";
import { ME_QUERY } from "@/auth/session";
import { ACTIVE_QUERY } from "@/features/datacenter/api";
import type { Screen } from "./screens";

type Prepare = Screen["prepare"];
const prepareOf = (route: RouteObject) => route.handle as Prepare | undefined;
const all = (routes: RouteObject[]): Prepare[] => routes.flatMap((r) => [prepareOf(r) ?? [], all(r.children ?? [])].flat());

/** Asks at once for what the opened address needs, instead of one answer after the other: each round trip counts on a distant server. */
export function prepareFirst(client: QueryClient, routes: RouteObject[], pathname: string): void {
  for (const { route } of matchRoutes(routes, pathname) ?? []) void prepareOf(route)?.();
  if (pathname === "/login") return;
  void client.prefetchQuery(ME_QUERY);
  void client.prefetchQuery(ACTIVE_QUERY);
}

/** Once nothing else is loading, reads the other screens one by one, so that the menu answers without a wait. */
export function prepareRest(client: QueryClient, routes: RouteObject[]): void {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const waiting = all(routes);
  const next = () => {
    if (client.isFetching()) return void setTimeout(next, 1_000);
    void waiting.shift()?.().then(next);
  };
  setTimeout(next, 2_000);
}
