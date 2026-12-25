import { Button, Tooltip, useHadi } from "hadi-ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { OrderRow } from "../api/orders";
import { PARTS, type FlowData, type Node, type Part, type Ribbon } from "./data";

export interface Behind { title: string; rows: OrderRow[] }
/** The width of a node, the least room of its words, and what stands between two. */
const [BAR, ROOM, GAP] = [10, 20, 7];

interface Placed extends Node { x: number; y: number; h: number; mid: number }
/** Every order has one height in all three columns, so that what flows keeps its thickness. */
function place(flow: FlowData, width: number, height: number, foot: [number, number]) {
  const top = 30;
  const free = height - top - 4;
  const count = Math.max(1, ...flow.columns.map((c) => c.nodes.reduce((s, n) => s + n.rows.length, 0)));
  const tall = (scale: number) => Math.max(...flow.columns.map((c) => c.nodes.reduce((s, n) => s + Math.max(n.rows.length * scale, ROOM) + GAP, -GAP)));
  let [low, high] = [0, free / count];
  for (let i = 0; i < 30; i++) { const mid = (low + high) / 2; if (tall(mid) > free) high = mid; else low = mid; }
  const scale = low;
  const xs = [foot[0], foot[0] + (width - foot[0] - foot[1]) * 0.44, width - foot[1] - BAR];
  const nodes = new Map<string, Placed>();
  flow.columns.forEach((c, i) => {
    const used = c.nodes.reduce((s, n) => s + Math.max(n.rows.length * scale, ROOM), 0);
    const gap = c.nodes.length > 1 ? Math.min(40, (free - used) / (c.nodes.length - 1)) : 0;
    let y = top;
    for (const n of c.nodes) {
      const h = Math.max(2, n.rows.length * scale);
      const slot = Math.max(h, ROOM);
      nodes.set(n.id, { ...n, x: xs[i]!, y: y + (slot - h) / 2, h, mid: y + slot / 2 });
      y += slot + gap;
    }
  });
  const order = new Map([...nodes.keys()].map((id, i) => [id, i]));
  const [out, into] = [new Map<string, number>(), new Map<string, number>()];
  const paths = flow.ribbons
    .toSorted((a, b) => order.get(a.from)! - order.get(b.from)! || order.get(a.to)! - order.get(b.to)!)
    .map((r) => {
      const [a, b] = [nodes.get(r.from)!, nodes.get(r.to)!];
      const h = Math.max(1, r.rows.length * scale);
      const y0 = a.y + (out.get(r.from) ?? 0);
      out.set(r.from, (out.get(r.from) ?? 0) + h);
      return { ...r, a, b, h, y0, y1: 0 };
    });
  for (const p of paths.toSorted((a, b) => order.get(a.to)! - order.get(b.to)! || order.get(a.from)! - order.get(b.from)!)) {
    p.y1 = p.b.y + (into.get(p.to) ?? 0);
    into.set(p.to, (into.get(p.to) ?? 0) + p.h);
  }
  return { nodes: [...nodes.values()], paths, xs };
}
const shape = (x0: number, y0: number, x1: number, y1: number, h: number) => {
  const m = (x0 + x1) / 2;
  return `M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}V${y1 + h}C${m} ${y1 + h} ${m} ${y0 + h} ${x0} ${y0 + h}Z`;
};

interface Props { flow: FlowData; freed: ReadonlySet<number>; times: number; open: string | null; onOpen: (id: string, behind: Behind) => void; title: string; note: string }
/** Where the orders stand and whom they wait for. A ribbon is as thick as it has orders; what was ticked beside it turns green. */
export function Flow({ flow, freed, times, open, onOpen, title, note }: Props) {
  const id = useId();
  const { format } = useHadi();
  const [table, setTable] = useState(false);
  const [over, setOver] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1100, h: 520 });
  useEffect(() => {
    if (!box.current) return;
    const see = new ResizeObserver(([e]) => { const { width, height } = e!.contentRect; if (width > 0) setSize({ w: Math.floor(width), h: Math.floor(height) }); });
    see.observe(box.current);
    return () => see.disconnect();
  }, [table]);
  const foot: [number, number] = [168, 236];
  const { nodes, paths, xs } = useMemo(() => place(flow, size.w, size.h, foot), [flow, size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = (rows: OrderRow[]) => rows.length * times;
  const at = over ?? open;
  const lit = (r: Ribbon) => {
    if (!at) return true;
    if (r.from === at || r.to === at) return true;
    // Two steps along: from the start of an order to whoever answers, by the orders and not by the state.
    const node = nodes.find((x) => x.id === at);
    if (!node) return false;
    return r.rows.some((o) => node.rows.includes(o));
  };
  const share = (r: Ribbon) => { const node = at ? nodes.find((x) => x.id === at) : null; return node && r.from !== at && r.to !== at ? r.rows.filter((o) => node.rows.includes(o)).length / r.rows.length : 1; };
  return (
    <section className="db-pane db-flow" aria-labelledby={id}>
      <header>
        <h2 id={id}>{title}</h2>
        <span className="hd-end"><Button variant="quiet" onClick={() => setTable(!table)}>{table ? "Show as a chart" : "Show as a table"}</Button></span>
      </header>
      {table ? <Matrix flow={flow} times={times} label={title} /> : (
        <div className="db-flow-room" ref={box}>
          <svg width={size.w} height={size.h} role="group" aria-label={title} onPointerLeave={() => setOver(null)}>
            {flow.columns.map((c, i) => <text key={c.title} className="db-col" x={i === 2 ? xs[2]! + BAR : i === 1 ? xs[1]! : 0} y={12}>{c.title}</text>)}
            <g className="db-ribbons" data-at={at ? "" : undefined}>
              {paths.map((p) => {
                const free = p.rows.filter((r) => freed.has(r.n)).length / p.rows.length;
                const part = share(p);
                const key = `${p.from}>${p.to}>${p.part}`;
                const x0 = p.a.x + BAR;
                return (
                  <g key={key} data-state={p.part} data-lit={lit(p) || undefined} onPointerEnter={() => setOver(p.b.x === xs[2] ? p.to : p.from)}>
                    <path d={shape(x0, p.y0, p.b.x, p.y1, p.h)} className="db-ribbon" />
                    {part < 1 && part > 0 && <path d={shape(x0, p.y0, p.b.x, p.y1, p.h * part)} className="db-ribbon" data-part />}
                    {free > 0 && <path d={shape(x0, p.y0, p.b.x, p.y1, Math.max(1, p.h * free))} className="db-ribbon" data-free />}
                  </g>
                );
              })}
            </g>
            {nodes.map((x) => {
              const col = x.x === xs[0] ? 0 : x.x === xs[1] ? 1 : 2;
              const free = x.rows.filter((r) => freed.has(r.n)).length / x.rows.length;
              const near = col === 1 && xs[2]! - xs[1]! < 250;
              const name = near && x.part ? { confirm: "Data Issue: no date", fix: "Data Issue: files" }[x.part as string] ?? x.label : x.label.length > (col === 1 ? 34 : 24) ? `${x.label.slice(0, col === 1 ? 33 : 21).trimEnd()}…` : x.label;
              return (
                <g
                  key={x.id} className="db-node" data-state={x.part ?? (x.quiet ? "quiet" : "who")} data-open={open === x.id || undefined} data-dim={(at && at !== x.id && !nodes.find((y) => y.id === at)!.rows.some((o) => x.rows.includes(o))) || undefined}
                  role="button" tabIndex={0} aria-label={`${x.label}: ${format.count(n(x.rows), { one: "order", other: "orders" })}${x.under ? `. ${x.under}` : ""}`}
                  onPointerEnter={() => setOver(x.id)} onFocus={() => setOver(x.id)} onBlur={() => setOver(null)}
                  onClick={() => onOpen(x.id, { title: x.label, rows: x.rows })} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(x.id, { title: x.label, rows: x.rows }); } }}
                >
                  <title>{x.part ? `${x.label}. ${PARTS[x.part].means}` : x.label}</title>
                  <rect className="db-hit" x={col === 0 ? 0 : x.x - 4} y={x.mid - Math.max(ROOM, x.h) / 2} width={col === 0 ? foot[0] + BAR : col === 1 ? Math.min(250, xs[2]! - xs[1]! - 12) : foot[1] + BAR} height={Math.max(ROOM, x.h)} rx={6} />
                  <rect className="db-bar" x={x.x} y={x.y} width={BAR} height={x.h} rx={2} />
                  {free > 0 && col !== 0 && <rect className="db-bar" data-free x={x.x} y={x.y} width={BAR} height={Math.max(1, x.h * free)} rx={2} />}
                  {col === 0 && <text x={x.x - 10} y={x.mid} textAnchor="end" dominantBaseline="central"><tspan>{name}</tspan><tspan className="db-n" dx={8}>{format.number(n(x.rows))}</tspan></text>}
                  {col === 1 && <text x={x.x + BAR + 9} y={x.mid} dominantBaseline="central" className="db-halo"><tspan className="db-n">{format.number(n(x.rows))}</tspan><tspan dx={7}>{name}</tspan></text>}
                  {col === 2 && <text x={x.x + BAR + 9} y={x.mid - (x.under && x.h > 34 ? 8 : 0)} dominantBaseline="central"><tspan className="db-n">{format.number(n(x.rows))}</tspan><tspan dx={7}>{name}</tspan></text>}
                  {col === 2 && x.under && x.h > 34 && <text x={x.x + BAR + 9} y={x.mid + 9} dominantBaseline="central" className="db-under">{x.under}</text>}
                </g>
              );
            })}
          </svg>
        </div>
      )}
      <p className="hd-note">{note}</p>
    </section>
  );
}

function Matrix({ flow, times, label }: { flow: FlowData; times: number; label: string }) {
  const { format } = useHadi();
  const [, middle, right] = flow.columns;
  const cell = (to: string, part: Part) => flow.ribbons.filter((r) => r.to === to && r.part === part).reduce((s, r) => s + r.rows.length, 0) * times;
  return (
    <div className="hd-scroll" tabIndex={0} role="region" aria-label={label}>
      <table className="hd-table hd-table-auto">
        <thead><tr><th scope="col">Whose answer</th>{middle!.nodes.map((n) => <th key={n.id} scope="col" data-kind="number">{PARTS[n.part!].short}</th>)}<th scope="col" data-kind="number">All</th></tr></thead>
        <tbody>{right!.nodes.map((n) => <tr key={n.id}><th scope="row">{n.label}</th>{middle!.nodes.map((m) => <td key={m.id} data-kind="number">{cell(n.id, m.part!) || ""}</td>)}<td data-kind="number"><b>{format.number(n.rows.length * times)}</b></td></tr>)}</tbody>
      </table>
    </div>
  );
}
export const Hint = Tooltip;
