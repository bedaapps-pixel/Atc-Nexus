import { useHadi } from "hadi-ui";
import { BAND } from "./words/overview";

/** Ready Now in the plans that are kept, the one in use last. Each has the same number of months, from its own day on. */
export function Trend({ of }: { of: { day: string; n: number }[] }) {
  const { format } = useHadi();
  const [w, h] = [190, 58];
  const each = of.map((p) => p.n);
  const [low, high] = [Math.min(...each) * 0.9, Math.max(...each)];
  const x = (i: number) => 6 + (i / (of.length - 1)) * (w - 12);
  const y = (n: number) => h - 6 - ((n - low) / (high - low || 1)) * (h - 14);
  const line = each.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join("");
  const says = of.map((p) => `${format.date(p.day)}: ${format.number(p.n)}`);
  return (
    <figure className="nx-trend">
      <svg viewBox={`0 0 ${w} ${h}`} width={w} role="img" aria-label={BAND.trend(says)}>
        <path d={`${line}L${x(of.length - 1)} ${h}L${x(0)} ${h}Z`} data-area />
        <path d={line} />
        <circle cx={x(of.length - 1)} cy={y(each.at(-1)!)} r={4.5} />
        {says.map((s, i) => <rect key={i} x={x(i) - w / of.length / 2} width={w / of.length} y={0} height={h} fill="transparent"><title>{s}</title></rect>)}
      </svg>
      <figcaption className="hd-note">{BAND.plans(of.length)}</figcaption>
    </figure>
  );
}
