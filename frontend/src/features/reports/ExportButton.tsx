import { FileSpreadsheet } from "lucide-react";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { type ReportConfig, useExport } from "./api";

/** The green Excel button of a screen: every record that matches its current filters, not only the page shown. */
export function ExportButton({ report, title, ...config }: { report: string; title?: string } & Partial<ReportConfig>) {
  const { data: me } = useMe();
  const { start, busy, ready } = useExport();
  if (!me?.capabilities.includes("export_reports")) return null;
  return (
    <Button variant="excel" loading={busy} disabled={!ready} title="Export all matching records to Excel" onClick={() => void start(report, config, title)}>
      {!busy && <FileSpreadsheet />} Excel
    </Button>
  );
}
