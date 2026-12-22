import { Link } from "react-router";
import { Tooltip } from "@/components/ui/tooltip";
import { READINESS } from "@/features/datacenter/api";
import type { Status } from "@/features/planning/api";
import { MiniTable } from "@/features/planning/parts";
import { listUrl, type Overview } from "./api";
import { STATUS_COLOR } from "./colors";

const n = (v: number) => v.toLocaleString("en-US");

/** Orders per Start month, stacked by readiness. Every segment opens the orders it counts. */
export function ReadinessChart({ months }: { months: Overview["months"] }) {
  const totals = months.map((m) => Object.values(m.counts).reduce((a, b) => a + b, 0));
  const max = Math.max(1, ...totals);
  return (
    <>
      <div className="overflow-x-auto">
        <ol className="flex min-w-fit items-end gap-1.5 sm:gap-4" aria-label="Orders by Start month and readiness">
          {months.map((m, i) => (
            <li key={m.month} className="flex min-w-10 flex-1 flex-col items-center">
              <span className="num text-xs font-medium">{n(totals[i]!)}</span>
              <div className="mt-1 flex h-56 w-full max-w-20 flex-col justify-end gap-0.5">
                {[...READINESS].reverse().map((s) => {
                  const count = m.counts[s.key as Status] ?? 0;
                  if (count === 0) return null;
                  const label = `${m.label}, ${s.label.toLowerCase()}: ${n(count)} of ${n(totals[i]!)} orders`;
                  return (
                    <Tooltip key={s.key} content={label} side="right">
                      <Link
                        to={listUrl("/mo-readiness", { first: m.offset, last: m.offset }, { status: s.key })}
                        aria-label={label}
                        className="block min-h-1 shrink-0 rounded-[3px] hover:opacity-80"
                        style={{ height: `${(count / max) * 92}%`, background: STATUS_COLOR[s.key as Status] }}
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
      <details className="mt-2">
        <summary className="w-fit cursor-pointer text-[13px] text-muted hover:text-text">Show as table</summary>
        <div className="mt-2">
          <MiniTable
            caption="Orders by Start month and readiness"
            rows={months}
            rowKey={(m) => m.month}
            columns={[
              { header: "Month", cell: (m) => <span className="whitespace-nowrap">{m.label}</span> },
              ...READINESS.map((s) => ({ header: s.label, right: true, cell: (m: Overview["months"][number]) => n(m.counts[s.key as Status] ?? 0) })),
            ]}
          />
        </div>
      </details>
    </>
  );
}
