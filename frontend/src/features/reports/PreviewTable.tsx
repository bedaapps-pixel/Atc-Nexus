import { Fragment } from "react";
import { EmptyState } from "@/components/ui/states";
import { formatDate, formatQty } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CellValue, Preview } from "./api";

type Head = Preview["columns"][number];

function show(h: Head, v: CellValue): string {
  if (v === null) return h.kind === "qty" && h.unknown ? "Unknown" : "";
  if (h.kind === "qty") return formatQty(v);
  return h.kind === "date" ? formatDate(String(v)) : String(v);
}

/** First rows of the workbook, with the same headings and order. */
export function PreviewTable({ preview, noun, busy }: { preview: Preview; noun: string; busy: boolean }) {
  const shown = preview.groups.reduce((n, g) => n + g.rows.length, 0);
  if (shown === 0) return <EmptyState title={`No matching ${noun}`} />;
  const right = (h: Head) => h.kind === "qty" || h.kind === "int";
  return (
    <>
      <p className="border-b border-border px-3 py-2 text-xs text-muted">
        {shown < preview.count ? `First ${shown} of ${preview.count.toLocaleString("en-US")} ${noun}. The Excel file has all of them.` : `All ${shown} matching ${noun}.`}
      </p>
      <div tabIndex={0} role="region" aria-label="Report preview" aria-busy={busy || undefined} className={cn("max-h-[calc(100dvh-20rem)] min-h-64 overflow-auto", busy && "opacity-60")}>
        <table className="min-w-full border-separate border-spacing-0 text-[13px]">
          <caption className="sr-only">Report preview</caption>
          <thead>
            <tr>
              {preview.columns.map((h, i) => (
                <th key={h.id} scope="col" className={cn("sticky top-0 z-10 whitespace-nowrap border-b border-border bg-surface-2 px-2 py-2 align-bottom text-xs font-medium text-muted", right(h) ? "text-right" : "text-left", i === 0 && "left-0 z-20 border-r")}>
                  {h.band && <span className="block font-semibold text-text">{h.band}</span>}
                  {h.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.groups.map((g, n) => (
              <Fragment key={`${n} ${g.label}`}>
                {g.label && (
                  <tr>
                    <th scope="rowgroup" colSpan={preview.columns.length} className="border-b border-border bg-surface-2/60 px-2 py-1.5 text-left font-semibold"><span className="sticky left-2">{g.label}</span></th>
                  </tr>
                )}
                {g.rows.map((row, r) => (
                  <tr key={r}>
                    {preview.columns.map((h, i) => {
                      const text = show(h, row[i] ?? null);
                      const bad = h.kind === "qty" && Number(row[i]) < 0;
                      return (
                        <td key={h.id} title={text.length > 30 ? text : undefined} className={cn("max-w-72 truncate border-b border-border bg-surface px-2 py-1.5", right(h) && "num text-right", bad && "text-danger", text === "Unknown" && "italic text-muted", i === 0 && "sticky left-0 z-[1] border-r font-medium")}>
                          {text}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
