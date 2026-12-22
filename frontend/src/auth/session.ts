import { type QueryClient, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "@/lib/api";
import { forgetViewedRevision } from "@/lib/revision";
import type { Capability, Me } from "./types";

export const ME_KEY = ["me"] as const;

export async function fetchMe(): Promise<Me | null> {
  try {
    return await api<Me>("/auth/me");
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export const ME_QUERY = { queryKey: ME_KEY, queryFn: fetchMe, staleTime: 5 * 60_000, retry: false };

export function useMe() {
  return useQuery(ME_QUERY);
}

export function useCan(capability: Capability): boolean {
  const { data } = useMe();
  return !!data?.capabilities.includes(capability);
}

export function useSetMe() {
  const client = useQueryClient();
  return (me: Me | null) => client.setQueryData(ME_KEY, me);
}

/** Session ended: forget the user and every cached record, keeping the `me` query observed by the guards. */
export function resetSession(client: QueryClient) {
  client.cancelQueries();
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== ME_KEY[0] });
  client.setQueryData(ME_KEY, null);
  forgetViewedRevision();
}
