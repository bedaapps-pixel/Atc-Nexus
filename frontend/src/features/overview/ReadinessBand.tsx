import { Link } from "react-router";
import { Tooltip } from "@/components/ui/tooltip";
import { READINESS } from "@/features/datacenter/api";
import type { RangeValue, Status } from "@/features/planning/api";
import { StatusIcon } from "@/features/planning/parts";
import { listUrl, type Overview } from "./api";
import { STATUS_COLOR } from "./colors";

const n = (v: number) => v.toLocaleString("en-US");

/** Never rounds a few orders to 0% or almost all of them to 100%. */
function shareText(share: number): string {
  if (share > 0 && share < 1) return "<1%";
  if (share > 99 && share < 100) return ">99%";
  return `${Math.round(share)}%`;
}

/** Every order of the period in one bar, by readiness, with its figures underneath. */
export function ReadinessBand({ data, range }: { data: Overview; range: RangeValue }) {
  const parts = READINESS.map((s) => {
    const status = s.key as Status;
    const count = data.status_counts[status] ?? 0;
    return { status, label: s.label, count, share: data.orders_total ? (count / data.orders_total) * 100 : 0, to: listUrl("/mo-readiness", range, { status }) };
  });
  return (
    <section aria-labelledby="readiness-title">
      <h2 id="readiness-title" className="text-[15px] font-semibold">
        <span className="num">{n(data.orders_total)}</span> {data.orders_total === 1 ? "order" : "orders"} by material readiness
      </h2>
      {/* The figures below carry the same links, so the bar is left out for keyboards and screen readers. */}
      <div aria-hidden className="mt-3 flex h-7 gap-0.5 overflow-hidden rounded-md bg-surface-2">
        {parts.filter((p) => p.count > 0).map((p) => (
          <Tooltip key={p.status} content={`${p.label}: ${n(p.count)} (${shareText(p.share)})`}>
            <Link to={p.to} tabIndex={-1} className="min-w-1 transition-opacity hover:opacity-80" style={{ flexGrow: p.count, flexBasis: 0, background: STATUS_COLOR[p.status] }} />
          </Tooltip>
        ))}
      </div>
      <ul aria-label="Orders by readiness" className="mt-2 grid grid-cols-2 gap-x-2 sm:grid-cols-3 xl:grid-cols-6">
        {parts.map((p) => (
          <li key={p.status}>
            <Link to={p.to} className="-mx-2 block rounded-md px-2 py-2 hover:bg-surface-2">
              <span className="flex items-center gap-1.5 text-[13px] text-muted"><StatusIcon status={p.status} />{p.label}</span>
              <span className="num text-2xl font-semibold leading-8 tracking-[-0.01em]">{n(p.count)}</span>{" "}
              <span className="num text-[13px] text-muted">{shareText(p.share)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
