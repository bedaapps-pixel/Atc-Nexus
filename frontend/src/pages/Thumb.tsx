/** A card in small, in the choice of ready ones: its shape and its colours, with the figures of today. It says no figure: its name does the talking. */
import { useHadi } from "hadi-ui";
import type { ReactNode } from "react";
import { said, shares, sums, type Piece } from "../cards";
import type { Kind } from "../dashboard";
import type { Look } from "../Plot";
import { quantity } from "../quantity";

const [W, H] = [240, 110];
/** As many as can still be told apart in so little room. */
const [STANDING, LYING, LINES] = [16, 6, 4];
const turn = (part: number, r: number) => `${(W / 2 + r * Math.sin(part * 2 * Math.PI)).toFixed(1)} ${(H / 2 - r * Math.cos(part * 2 * Math.PI)).toFixed(1)}`;

/** `answers` is drawn of all orders, which nobody reads for a small picture: until they are there anyway it has a shape alone, as the flow has. */
const SOME = [100, 62, 41, 30, 18, 11];

export function Thumb({ name, of, kind }: { name: string; of: Piece; kind: Kind }) {
  const { format } = useHadi();
  const picture = (children: ReactNode, whole = false) => <svg className="nx-thumb" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio={whole ? undefined : "none"} aria-hidden>{children}</svg>;
  const { chart, figure, list } = of;
  if (kind === "flow")
    return picture(
      ([["good", 0, 0, 0, 36], ["check", 38, 46, 46, 30], ["unsure", 70, 80, 40, 6], ["less", 82, 92, 92, 14]] as const).map(([look, a, b, c, t]) => (
        <g key={look} data-look={look}>
          <path d={`M6 ${a}C60 ${a} 60 ${b} 114 ${b}V${b + t}C60 ${b + t} 60 ${a + t} 6 ${a + t}ZM119 ${b}C176 ${b} 176 ${c} 232 ${c}V${c + t}C176 ${c + t} 176 ${b + t} 119 ${b + t}Z`} opacity={0.32} />
          <path d={`M114 ${b}h5v${t}h-5zM232 ${c}h5v${t}h-5z`} />
        </g>
      )),
    );
  if (figure) return <span className="nx-thumb nx-thumb-n" data-part={of.part} aria-hidden><i />{said(figure.value, figure.kind, format)}</span>;
  if (list) return <Lines of={list.rows.slice(0, LINES).map((r) => r.slice(0, 2).map((v, i) => said(v, list.columns[i]!.kind, format)))} />;
  const lying = (values: number[], look: (i: number) => Look) => {
    const most = Math.max(...values, 1);
    return picture(values.slice(0, LYING).map((n, i) => <rect key={i} data-look={look(i)} x={0} y={(H / LYING) * i + 4} width={Math.max(3, (W * n) / most)} height={H / LYING - 8} rx={2} />));
  };
  if (!chart) return name === "answers" && !of.empty ? lying(SOME, () => "good") : <span className="nx-thumb" />;
  const all = sums(chart).map((v) => v ?? 0);
  const look = (i: number, s = 0): Look => chart.series[s]!.looks?.[i] ?? chart.series[s]!.look;
  if (kind === "table") return <Lines of={chart.labels.slice(0, LINES).map((l, i) => [l, quantity(all[i])])} />;
  if (kind === "ring") {
    return picture(shares(all).map(([a, b], i) => {
      const [end, far] = [Math.min(b, a + 0.9999), b - a > 0.5 ? 1 : 0];
      return b > a && <path key={i} data-look={`plain${i % 6}`} d={`M${turn(a, 52)}A52 52 0 ${far} 1 ${turn(end, 52)}L${turn(end, 36)}A36 36 0 ${far} 0 ${turn(a, 36)}Z`} />;
    }), true);
  }
  const most = Math.max(...all, 1);
  if (kind === "lying") return lying(all, (i) => look(i));
  const every = Math.ceil(all.length / (kind === "area" ? 60 : STANDING));
  const some = all.map((_, i) => i).filter((i) => i % every === 0);
  const step = W / some.length;
  if (kind === "area") {
    const line = some.map((i, x) => `${x ? "L" : "M"}${((W / Math.max(1, some.length - 1)) * x).toFixed(1)} ${(H - 4 - ((H - 12) * all[i]!) / most).toFixed(1)}`).join("");
    return picture(<g data-look={look(0)}><path d={`${line}V${H}H0Z`} opacity={0.16} /><path d={line} data-line /></g>);
  }
  return picture(some.map((i, x) => {
    let up = 0;
    return chart.series.map((s, k) => {
      const n = s.values[i] ?? 0;
      const y = H - ((H - 6) * (up + n)) / most;
      up += n;
      return n > 0 && <rect key={`${i} ${k}`} data-look={look(i, k)} x={step * (x + 0.19)} y={y} width={step * 0.62} height={Math.max(1, ((H - 6) * n) / most - 1.5)} rx={1.5} />;
    });
  }));
}
const Lines = ({ of }: { of: string[][] }) => (
  <span className="nx-thumb nx-thumb-lines" aria-hidden>{of.map((cells, i) => <span key={i}>{cells.map((c, k) => <i key={k}>{c}</i>)}</span>)}</span>
);
