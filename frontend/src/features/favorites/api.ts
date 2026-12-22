import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMe } from "@/auth/session";
import type { Status } from "@/features/planning/api";
import { useActiveSnapshot } from "@/features/datacenter/api";
import { api } from "@/lib/api";

export type FavoriteKey =
  | { kind: "material"; key: string; uom: string }
  | { kind: "order" | "report" | "saved_report"; key: string; uom?: undefined };

export interface Favorite {
  id: number;
  kind: FavoriteKey["kind"];
  key: string;
  uom: string;
  label: string;
  note: string;
  status: Status | null;
  /** False when the published data no longer has this material or order. */
  available: boolean;
}

interface Favorites {
  results: Favorite[];
}

export function useFavorites() {
  const { data: me } = useMe();
  const active = useActiveSnapshot(!!me?.capabilities.includes("view_plan")).data;
  // Descriptions and readiness come from the active data, so they follow it.
  const key = ["favorites", active?.revision ?? null, active?.exclusions?.applied ?? null];
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<Favorites>("/favorites/", { signal }).then((r) => r.results),
    enabled: !!me?.capabilities.includes("view_plan"),
    staleTime: 5 * 60_000,
  });
}

export function useSetFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ on, ...f }: FavoriteKey & { on: boolean }) => api<Favorites>("/favorites/", { method: "PUT", body: { ...f, on } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["favorites"] }),
  });
}

export function favoriteUrl(f: Pick<Favorite, "kind" | "key" | "uom">): string {
  if (f.kind === "material") return `/explorer/material?${new URLSearchParams({ code: f.key, uom: f.uom })}`;
  if (f.kind === "order") return recordUrl("order", f.key);
  return `/reports?${new URLSearchParams(f.kind === "report" ? { report: f.key } : { saved: f.key })}`;
}

/** The screen that lists a record, with its details open beside it. */
export function recordUrl(kind: "order" | "po" | "supplier", ref: string): string {
  const at = { order: ["/mo-readiness", { last: "11", search: ref }], po: ["/procurement", { last: "11", search: ref }], supplier: ["/procurement", { last: "11", group: ref }] } as const;
  const [path, query] = at[kind];
  return `${path}?${new URLSearchParams({ ...query, open: `${kind}:${ref}` })}`;
}
