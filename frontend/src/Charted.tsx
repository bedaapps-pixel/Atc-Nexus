/** One chart in a box, as whoever stands before it chose to have it drawn: a card of a dashboard, or one over a report. */
import { isOpen } from "./addresses";
import type { Chart } from "./cards";
import type { Kind } from "./dashboard";
import { To } from "./parts";
import { Plot, type Time } from "./Plot";
import { quantity } from "./quantity";
import { Lying, Ring } from "./Shapes";
import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import "./dashboard.css";

export const hasLegend = (of: Chart, kind: Kind) => (of.series.length > 1 || !!of.parts) && kind !== "table";
export const Legend = ({ of }: { of: Chart }) => <ul className="nx-card-legend">{of.series.map((s) => <li key={s.name}><i data-look={s.look} aria-hidden />{s.name}</li>)}</ul>;
export function Charted({ of, kind, title, time, note }: { of: Chart; kind: Kind; title: string; time?: Time; note?: ReactNode }) {
  const go = useNavigate();
  if (kind === "table") return <TableOf of={of} title={title} />;
  if (kind === "ring") return <Ring of={of} title={title} />;
  if (kind === "lying") return <Lying of={of} title={title} />;
  const as = kind === "line" || kind === "area" ? kind : "bar";
  const ways = of.hrefs?.map((href) => href && isOpen(href) && href);
  return (
    <Plot
      bare
      grow
      height={60}
      title={title}
      unit={of.unit}
      names={of.names}
      labels={of.labels}
      series={of.series.map((s) => ({ ...s, as, stack: kind === "stacked" && of.series.length > 1 ? "all" : undefined }))}
      time={time}
      note={note}
      onOpen={ways?.some(Boolean) ? (i) => ways[i] && void go(ways[i]) : undefined}
    />
  );
}

function TableOf({ of, title }: { of: Chart; title: string }) {
  const head = (name: string) => (of.unit ? `${name}, ${of.unit}` : name);
  return (
    <div className="hd-scroll nx-card-table" tabIndex={0} role="group" aria-label={title}>
      <table className="hd-table hd-table-auto">
        <thead><tr><th scope="col"><span className="hd-sr">{title}</span></th>{of.series.map((s) => <th key={s.name} scope="col" data-kind="number">{head(s.name)}</th>)}</tr></thead>
        <tbody>
          {of.labels.map((l, i) => {
            const href = of.hrefs?.[i];
            return <tr key={i}><th scope="row">{href ? <To href={href} or={l}>{l}</To> : l}</th>{of.series.map((s) => <td key={s.name} data-kind="number">{quantity(s.values[i])}</td>)}</tr>;
          })}
        </tbody>
      </table>
    </div>
  );
}
