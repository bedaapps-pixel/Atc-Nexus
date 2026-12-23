import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Card, ErrorState, Loading } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { DetailRow } from "./DetailRow";

type State = "ok" | "unavailable" | "unknown";

interface System {
  version: string;
  rule_version: string;
  database: State;
  cache: State;
  worker: State;
  open_errors: number;
  last_backup: { at: string; name: string; bytes: number | null } | null;
}

const STATE = {
  ok: { tone: "success", label: "Working" },
  unavailable: { tone: "danger", label: "Not available" },
  unknown: { tone: "warning", label: "Unknown" },
} as const;

/** Backups run every night, so an older one means that the job stopped. */
const BACKUP_LIMIT_HOURS = 36;

function size(bytes: number): string {
  const mb = bytes / 1_048_576;
  return mb < 0.1 ? "less than 0.1 MB" : `${mb.toLocaleString("en-US", { maximumFractionDigits: 1 })} MB`;
}

export function SystemCard() {
  const system = useQuery({ queryKey: ["system"], queryFn: () => api<System>("/system"), refetchInterval: 60_000 });
  const s = system.data;
  const backup = s?.last_backup;
  const late = !!backup && Date.now() - Date.parse(backup.at) > BACKUP_LIMIT_HOURS * 3_600_000;
  return (
    <Card className="p-4">
      <h2 className="font-medium">System</h2>
      <p className="mb-3 text-sm text-muted">Shown to administrators.</p>
      {system.isPending ? (
        <Loading />
      ) : !s ? (
        <ErrorState message={(system.error as Error).message} onRetry={() => system.refetch()} />
      ) : (
        <dl className="space-y-2 text-sm">
          <DetailRow label="Version">{s.version}</DetailRow>
          <DetailRow label="Calculation rules">{s.rule_version}</DetailRow>
          {([["Database", s.database], ["Cache", s.cache], ["Background work", s.worker]] as const).map(([label, state]) => (
            <DetailRow key={label} label={label}><Badge tone={STATE[state].tone}>{STATE[state].label}</Badge></DetailRow>
          ))}
          <DetailRow label="Errors">
            {s.open_errors > 0 ? <Badge tone="warning">{s.open_errors} open</Badge> : <Badge tone="success">None open</Badge>}{" "}
            <Link to="/settings/errors" className="link">View errors</Link>
          </DetailRow>
          <DetailRow label="Last backup">
            {backup ? (
              <>
                {formatDateTime(backup.at)}
                {backup.bytes !== null && <span className="text-muted"> ({size(backup.bytes)})</span>}
                {late && <> <Badge tone="warning">Older than expected</Badge></>}
              </>
            ) : (
              <Badge tone="warning">None recorded</Badge>
            )}
          </DetailRow>
        </dl>
      )}
    </Card>
  );
}
