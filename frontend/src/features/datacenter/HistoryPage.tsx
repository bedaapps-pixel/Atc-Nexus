import { History, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useMe } from "@/auth/session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { ScrollRegion } from "@/components/ui/scroll-region";
import { Card, EmptyState, ErrorState, Loading } from "@/components/ui/states";
import { StatusIcon } from "@/features/planning/parts";
import { formatDate, formatDateTime } from "@/lib/format";
import { type HistoryBatch, READINESS, formatCount, useHistory, useRestore } from "./api";

const ACTIVATION = { publish: "Published", restore: "Restored", overlap: "Overlap approval changed for" } as const;

export function HistoryPage() {
  const { data: me } = useMe();
  const history = useHistory();
  const restore = useRestore();
  const [target, setTarget] = useState<HistoryBatch | null>(null);
  const canRestore = !!me?.capabilities.includes("restore_snapshots");

  if (history.isPending) return <Card><Loading /></Card>;
  if (history.isError) return <Card><ErrorState message={(history.error as Error).message} onRetry={() => history.refetch()} /></Card>;
  const { results, activations, revision } = history.data;

  const doRestore = () => {
    if (!target) return;
    restore.mutate(
      { id: target.id, expectedRevision: revision },
      {
        onSuccess: () => toast.success(`Publication ${target.revision} is active again`),
        onError: (err) => toast.error(err.message),
        onSettled: () => setTarget(null),
      },
    );
  };

  if (results.length === 0) {
    return (
      <Card>
        <EmptyState icon={<History />} title="No publications yet">Published snapshots are listed here. The ten latest are kept for restore.</EmptyState>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_320px]">
      <Card>
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Publications</h2>
          <p className="text-xs text-muted">The ten latest are kept and can be restored; older ones are archived without their calculated data.</p>
        </div>
        <ScrollRegion label="Publications">
          <table className="w-full text-[13px]">
            <caption className="sr-only">Publications</caption>
            <thead className="border-b border-border bg-surface-2 text-left text-xs text-muted">
              <tr>
                <th className="px-4 py-2 font-medium">#</th>
                <th className="px-4 py-2 font-medium">Snapshot</th>
                <th className="px-4 py-2 font-medium">Published</th>
                <th className="px-4 py-2 font-medium">Readiness</th>
                <th className="px-4 py-2 font-medium">State</th>
                <th className="px-4 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {results.map((b) => (
                <tr key={b.id} className={b.is_active ? "bg-chosen" : undefined}>
                  <td className="num px-4 py-2">{b.revision}</td>
                  <td className="num whitespace-nowrap px-4 py-2 font-medium">{formatDate(b.snapshot_date)}</td>
                  <td className="px-4 py-2">
                    <span className="num block whitespace-nowrap">{formatDateTime(b.published_at)}</span>
                    <span className="block text-xs text-muted">{b.published_by?.full_name ?? "—"}</span>
                  </td>
                  <td className="px-4 py-2">
                    <span className="flex flex-wrap gap-x-3 gap-y-1">
                      {READINESS.filter((r) => b.summary.readiness?.[r.key]).map((r) => (
                        <span key={r.key} title={r.label} className="inline-flex items-center gap-1">
                          <StatusIcon status={r.key} />
                          <span className="sr-only">{r.label}</span>
                          <span className="num">{formatCount(b.summary.readiness?.[r.key])}</span>
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="px-4 py-2">
                    {b.is_active ? (
                      <Badge tone="success">Active</Badge>
                    ) : b.status === "archived" ? (
                      <Badge>Archived</Badge>
                    ) : (
                      <Badge tone="info">Retained</Badge>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {canRestore && b.restorable && (
                      <Button variant="secondary" size="sm" onClick={() => setTarget(b)}>
                        <RotateCcw /> Restore
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </Card>
      <Card>
        <h2 className="border-b border-border px-4 py-3 text-sm font-semibold">Activations</h2>
        <ol className="divide-y divide-border">
          {activations.map((a) => (
            <li key={a.revision} className="px-4 py-2.5 text-sm">
              <p>
                <span className="font-medium">{ACTIVATION[a.kind]}</span> snapshot{" "}
                <span className="num">{formatDate(a.snapshot_date)}</span>
                {a.kind === "restore" ? <span className="text-muted"> (publication {a.publication})</span> : null}
              </p>
              <p className="text-xs text-muted">
                Revision <span className="num">{a.revision}</span>, {a.actor?.full_name ?? "—"}, {formatDateTime(a.at)}
              </p>
            </li>
          ))}
        </ol>
      </Card>
      <Dialog open={!!target} onOpenChange={(v) => !v && setTarget(null)}>
        {target && (
          <DialogContent title={`Restore publication ${target.revision}?`} description={`Snapshot ${formatDate(target.snapshot_date)} becomes the data everyone sees.`}>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li>The current publication stays in history and can be restored again.</li>
              <li>Restoring creates a new revision; open screens will ask users to refresh.</li>
              <li>Users, permissions, tasks and the activity log are not affected.</li>
            </ul>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary" autoFocus>Cancel</Button>
              </DialogClose>
              <Button onClick={doRestore} loading={restore.isPending}>
                <RotateCcw /> Restore for everyone
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
