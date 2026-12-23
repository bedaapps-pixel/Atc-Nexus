import { ChevronDown, FileSpreadsheet } from "lucide-react";
import { useMe } from "@/auth/session";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { type ReportConfig, useExport } from "./api";

function ExcelButton({ busy, ready, children, ...props }: { busy: boolean; ready: boolean } & React.ComponentProps<typeof Button>) {
  return (
    <Button variant="secondary" loading={busy} disabled={!ready} title="Export all matching records to Excel" {...props}>
      {!busy && <FileSpreadsheet className="text-success" />} <span className="max-sm:sr-only">Excel</span>{children}
    </Button>
  );
}

/** The Excel button of a screen: every record that matches its current filters, not only the page shown. */
export function ExportButton({ report, title, ...config }: { report: string; title?: string } & Partial<ReportConfig>) {
  const { data: me } = useMe();
  const { start, busy, ready } = useExport();
  if (!me?.capabilities.includes("export_reports")) return null;
  return <ExcelButton busy={busy} ready={ready} onClick={() => void start(report, config, title)} />;
}

/** The same button for a screen with more than one workbook. */
export function ExportMenu({ options, ...config }: { options: { report: string; title: string; hint: string }[] } & Partial<ReportConfig>) {
  const { data: me } = useMe();
  const { start, busy, ready } = useExport();
  if (!me?.capabilities.includes("export_reports")) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ExcelButton busy={busy} ready={ready}> <ChevronDown /></ExcelButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {options.map((o) => (
          <DropdownMenuItem key={o.report} onSelect={() => void start(o.report, config, o.title)} className="block">
            <span className="block font-medium">{o.title}</span>
            <span className="block text-xs text-muted">{o.hint}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
