import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useActiveSnapshot, useAdoptRevision, overlapsPending } from "@/features/datacenter/api";
import { api } from "@/lib/api";
import { useViewedRevision } from "@/lib/revision";
import type { Status } from "./api";

export interface OverlapLine {
  line: string;
  ref: string;
  pcon: boolean;
  row: number;
  start: string;
  quantity: string;
  /** What is left of the quantity after the approvals that already use this line. */
  available: string;
}

/** An approval on earlier data, offered again. */
export interface Suggestion {
  keep: string;
  reduce: string;
  quantity: string;
  evidence: string;
  approved_by: string;
  approved_at: string;
}

export interface OverlapMaterial {
  code: string;
  uom: string;
  name: string;
  lines: OverlapLine[];
  suggestions: Suggestion[];
}

export interface OverlapGroup {
  so_line: string;
  product_code: string;
  product: string;
  orders: { ref: string; pcon: boolean; start: string | null; state: string; status: Status; order_qty: string | null; product_uom: string | null }[];
  materials: OverlapMaterial[];
}

export interface Approval {
  id: number;
  keep: string;
  reduce: string;
  keep_ref: string;
  reduce_ref: string;
  keep_row: number;
  reduce_row: number;
  code: string;
  uom: string;
  quantity: string;
  evidence: string;
  approved_by: string;
  approved_at: string;
  removed_by: string | null;
  removed_at: string | null;
  removed_reason: string;
  /** False until the planning numbers are recalculated with this change. */
  applied: boolean;
}

export interface OverlapReview {
  groups: OverlapGroup[];
  approvals: Approval[];
}

/** Approve or remove. The numbers follow in the background and this tab moves on to them by itself. */
export function useOverlapChanges() {
  const client = useQueryClient();
  const revision = useViewedRevision((s) => s.viewing);
  const active = useActiveSnapshot().data;
  const adopt = useAdoptRevision();
  const waiting = useRef<number | null>(null);  // the publication that is being recalculated
  const batch = active?.batch?.id ?? null;
  const ready = !!active && !overlapsPending(active) && active.revision !== revision;
  useEffect(() => {
    if (waiting.current === null || !ready) return;
    const same = waiting.current === batch;
    waiting.current = null;
    if (!same) return; // other workbooks were published meanwhile: the refresh banner says so
    adopt(active.revision);
    toast.success("The planning numbers are up to date.");
  }, [ready, active, batch, adopt]);
  const send = <V,>(request: (v: V) => { path: string; body: unknown }) => ({
    mutationFn: (v: V) => {
      const { path, body } = request(v);
      return api(`/plan/overlaps${path}`, { method: "POST", body, query: { revision } });
    },
    onSuccess: () => {
      waiting.current = batch;
      return Promise.all([client.invalidateQueries({ queryKey: ["data"] }), client.invalidateQueries({ queryKey: ["snapshot"] })]);
    },
  });
  const approve = useMutation(send((body: { keep: string; reduce: string; quantity: string; evidence: string }) => ({ path: "", body })));
  const remove = useMutation(send(({ id, reason }: { id: number; reason: string }) => ({ path: `/${id}/remove`, body: { reason } })));
  return { approve, remove };
}
export type OverlapChanges = ReturnType<typeof useOverlapChanges>;
