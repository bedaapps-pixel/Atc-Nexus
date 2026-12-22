import { useEffect, useRef, useState } from "react";
import { formatQty } from "@/lib/format";
import type { PeriodCell, PeriodHeader } from "./api";

const H = 220;
const PAD = { top: 12, right: 12, bottom: 28, left: 64 };
const SERIES = [
  { key: "incoming_dated", label: "Confirmed incoming", color: "var(--chart-incoming)" },
  { key: "incoming_conditional", label: "Conditional (overdue)", color: "var(--chart-conditional)" },
  { key: "demand", label: "Demand", color: "var(--chart-demand)" },
] as const;

function niceStep(span: number): number {
  const raw = span / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * p >= raw) ?? 10) * p;
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

/** Incoming and demand per period with the closing balance over them, all in the material's unit. */
export function ProjectionChart({ headers, periods, uom }: { headers: PeriodHeader[]; periods: PeriodCell[]; uom: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return;
    const o = new ResizeObserver(([e]) => setRoom(Math.floor(e!.contentRect.width)));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const width = Math.max(room || 560, periods.length * 44 + PAD.left + PAD.right);
  const num = (v: string | null) => (v === null ? null : Number(v));
  const tops = periods.flatMap((p) => [Number(p.incoming), Number(p.demand), num(p.closing) ?? 0]);
  const max = Math.max(0, ...tops);
  const min = Math.min(0, ...tops);
  const step = niceStep(max - min || 1);
  const lo = Math.floor(min / step) * step;
  const hi = Math.max(step, Math.ceil(max / step) * step);
  const y = (v: number) => PAD.top + ((hi - v) / (hi - lo)) * (H - PAD.top - PAD.bottom);
  const slot = (width - PAD.left - PAD.right) / Math.max(1, periods.length);
  const x = (i: number) => PAD.left + slot * (i + 0.5);
  const bar = Math.min(18, slot * 0.3);
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
  const line = periods.reduce((d, p, i) => {
    const v = num(p.closing);
    if (v === null) return d;
    return `${d}${i > 0 && num(periods[i - 1]!.closing) !== null ? "L" : "M"}${x(i)},${y(v)}`;
  }, "");
  const every = Math.ceil(56 / slot);
  const p = hover === null ? null : periods[hover];

  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-text" />Closing balance</span>
        <span>Unit: {uom}</span>
      </figcaption>
      <div ref={box} className="relative overflow-x-auto" onPointerLeave={() => setHover(null)}>
        <svg width={width} height={H} className="block max-w-none" role="img" aria-label="Projection of demand, incoming and closing balance. The table below has every value.">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--muted)" : "var(--border)"} />
              <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted)" className="num">{compact.format(t)}</text>
            </g>
          ))}
          {hover !== null && <rect x={x(hover) - slot / 2} y={PAD.top} width={slot} height={H - PAD.top - PAD.bottom} fill="var(--surface-2)" />}
          {periods.map((c, i) => {
            const dated = Number(c.incoming_dated);
            const conditional = Number(c.incoming_conditional);
            const gap = dated > 0 && conditional > 0 ? 2 : 0;
            const rect = (left: number, from: number, to: number, fill: string, trim = 0) =>
              to > from && <rect x={left} width={bar} y={y(to)} height={Math.max(1, y(from) - y(to) - trim)} rx={2} fill={fill} />;
            return (
              <g key={c.start}>
                {rect(x(i) - bar - 1, 0, dated, SERIES[0].color)}
                {rect(x(i) - bar - 1, dated, dated + conditional, SERIES[1].color, gap)}
                {rect(x(i) + 1, 0, Number(c.demand), SERIES[2].color)}
                {i % every === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--muted)">{headers[i]?.label}</text>}
              </g>
            );
          })}
          <path d={line} fill="none" stroke="var(--text)" strokeWidth={2} strokeLinejoin="round" />
          {periods.map((c, i) => {
            const v = num(c.closing);
            return v === null ? null : <circle key={c.start} cx={x(i)} cy={y(v)} r={4} fill={v < 0 ? "var(--danger)" : "var(--text)"} stroke="var(--surface)" strokeWidth={2} />;
          })}
          {periods.map((c, i) => (
            <rect key={c.start} x={x(i) - slot / 2} y={0} width={slot} height={H} fill="transparent" onPointerEnter={() => setHover(i)} />
          ))}
        </svg>
        {p && hover !== null && (
          <div role="presentation" className="pointer-events-none absolute top-2 z-10 w-48 rounded-md border border-border bg-surface p-2 text-xs shadow-lg" style={{ left: `clamp(0px, ${((x(hover) / width) * 100).toFixed(2)}% - 6rem, calc(100% - 12rem))` }}>
            <p className="font-medium">{headers[hover]?.label}</p>
            {SERIES.map((s) => <p key={s.key} className="num flex justify-between text-muted"><span>{s.label}</span><span className="text-text">{formatQty(p[s.key])}</span></p>)}
            <p className="num flex justify-between text-muted"><span>Closing balance</span><span className="text-text">{formatQty(p.closing)}</span></p>
          </div>
        )}
      </div>
    </figure>
  );
}
