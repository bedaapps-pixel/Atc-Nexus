import { Link } from "react-router";
import { Tooltip } from "@/components/ui/tooltip";
import { formatCount, READINESS } from "@/features/datacenter/api";
import { MiniTable } from "@/features/planning/parts";
import { listUrl, type Overview } from "./api";
import { STATUS_COLOR } from "./colors";

const segmentUrl = (m: Overview["months"][number], status: string) => listUrl("/mo-readiness", { first: m.offset, last: m.offset }, { status });

/** Orders per Start month, stacked by readiness, as tall as its card. Every segment opens the orders it counts. */
export function ReadinessChart({ months }: { months: Overview["months"] }) {
  const totals = months.map((m) => Object.values(m.counts).reduce((a, b) => a + b, 0));
  const max = Math.max(1, ...totals);
  return (
    <>
      <ul aria-hidden className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {READINESS.filter((s) => months.some((m) => m.counts[s.key])).map((s) => (
          <li key={s.key} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: STATUS_COLOR[s.key] }} />{s.label}</li>
        ))}
      </ul>
      <div className="flex min-h-56 flex-1 overflow-x-auto xl:min-h-48">
        <ol className="flex min-w-fit flex-1" aria-label="Orders by Start month and readiness">
          {months.map((m, i) => (
            <li key={m.month} className="flex min-w-10 flex-1 flex-col items-center">
              <div className="flex w-full max-w-28 flex-1 flex-col gap-0.5 px-1 sm:px-2">
                <span className="num flex items-end justify-center pt-1 text-xs font-semibold" style={{ flex: `${max - totals[i]!} 0 auto` }}>{formatCount(totals[i]!)}</span>
                {[...READINESS].reverse().map((s) => {
                  const count = m.counts[s.key] ?? 0;
                  if (count === 0) return null;
                  const label = `${m.label}, ${s.label.toLowerCase()}: ${formatCount(count)} of ${formatCount(totals[i]!)} orders`;
                  return (
                    <Tooltip key={s.key} content={label} side="right">
                      <Link
                        to={segmentUrl(m, s.key)}
                        aria-label={label}
                        className="block min-h-1 rounded-[3px] hover:opacity-80"
                        style={{ flex: `${count} 0 0px`, background: STATUS_COLOR[s.key] }}
                      />
                    </Tooltip>
                  );
                })}
              </div>
              <span className="mt-1.5 w-full border-t border-border pt-1 text-center text-xs text-muted">{m.label.split(" ").map((part) => <span key={part} className="block sm:inline">{part} </span>)}</span>
            </li>
          ))}
        </ol>
      </div>
      <details className="mt-1">
        <summary className="w-fit text-xs text-muted hover:text-text">Show as table</summary>
        <div className="mt-2">
          <MiniTable
            caption="Orders by Start month and readiness"
            rows={months}
            rowKey={(m) => m.month}
            columns={[
              { header: "Month", cell: (m) => <span className="whitespace-nowrap">{m.label}</span> },
              ...READINESS.map((s) => ({ header: s.label, right: true, cell: (m: Overview["months"][number]) => <Link className="link" to={segmentUrl(m, s.key)}>{formatCount(m.counts[s.key] ?? 0)}</Link> })),
            ]}
          />
        </div>
      </details>
    </>
  );
}
