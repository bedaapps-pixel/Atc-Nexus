import { Button, Empty, Tooltip, useHadi } from "hadi-ui";
import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { to } from "../addresses";
import type { Board } from "../api/board";
import type { ApiError } from "../api/call";
import { answersOf, chosen, count, flowOf, freedBy, gains, NAMED, nameOf, PARTS, thingOf, type Answer, type Flow, type FlowNode, type NodeId, type Part, type Ribbon } from "../board";
import { useRoom, useWindow, type useView } from "../hooks";
import { To } from "../parts";
import type { Months } from "../range";
import { ANSWERS, ORDERS } from "../words";
import { TODO } from "../words/orders";
import { ofNode } from "../tells/overview";
import { telling } from "../tells/told";
import { FLOW, LISTED, PART, WHAT_IF } from "../words/overview";
import { OrderList, type Behind } from "./OverviewOrders";

/** What both views of the page are given. */
export interface ViewProps {
  board: Board;
  group: string;
  months: Months;
  view: ReturnType<typeof useView>;
  /** The product group that was pressed under the view: its orders stand beside it. */
  pressed: Behind | null;
  onStop: (e: ApiError) => void;
}
/** So many answers stand there at first: as high as the flow beside them. And so many come when more are asked for: a plan has a thousand. */
const [FIRST, MORE] = [9, 60];
/** Between the keys of the answers that are ticked, in the address. No name of a supplier has a new line in it. */
const AND = "\n";

/** First view (T129): when the orders start, where they stand, whose answer they wait for, and what an answer would free. `onFreed` hears how many. */
export function ByAnswer({ board, group, months, view, pressed, onStop, children }: ViewProps & { children: (freed: number) => ReactNode }) {
  const { format } = useHadi();
  const small = useWindow("(max-width: 900px)");
  const rows = useMemo(() => chosen(board, group), [board, group]);
  const found = useMemo(() => answersOf(board, rows), [board, rows]);
  const flow = useMemo(() => flowOf(board, rows, found), [board, rows, found]);
  const said = view.get("if");
  const ticked = useMemo(() => {
    const keys = new Set(said.split(AND));
    return new Set(found.filter((a) => keys.has(a.who.key)).map((a) => a.at));
  }, [said, found]);
  const freed = useMemo(() => freedBy(board, rows, ticked), [board, rows, ticked]);

  const single = found.filter((a) => a.frees);
  const words = (n: FlowNode): [string, string] => named(n, single.length, board.cutoff, format.month);
  const node = flow.columns.flat().find((n) => n.id === view.open);
  const behind: Behind | null =
    pressed ?? (view.open === "freed" && freed.length ? { title: WHAT_IF.freed, rows: freed } : node ? { title: words(node)[0], rows: node.rows, href: listOf(node, board.cutoff, months, group) } : null);
  const one = single.reduce((sum, a) => sum + a.frees, 0);
  const tick = (ats: Iterable<number>) => view.set({ if: [...ats].map((at) => board.answers[at]!.key).join(AND) || null, ...(view.open === "freed" && { open: null }) });
  return (
    <>
      {children(freed.length)}
      <div className="nx-over-main">
        {!small && (
          <FlowChart
            flow={flow}
            freed={freed}
            words={words}
            open={view.open}
            onOpen={(id) => (view.open === id ? view.close() : view.show(id))}
            title={one ? FLOW.title(format.count(one, ORDERS), one === 1, who(single[0]!), format.number(single[0]!.frees)) : FLOW.none}
          />
        )}
        {behind ? (
          <OrderList key={`${view.open} ${group} ${months} ${said}`} behind={behind} board={board} months={months} onClose={view.close} onStop={onStop} />
        ) : (
          <Answers found={found} more={gains(board, rows, ticked)} ticked={ticked} freed={freed.length} months={months} onTick={tick} onSee={() => view.show("freed")} />
        )}
      </div>
    </>
  );
}

export const who = (a: Pick<Answer, "who">) => (a.who.material ? FLOW.buy(nameOf(a.who)) : nameOf(a.who));
/** What is asked of whoever answers: for a new day before an earlier one. Of a purchase the name of the material. */
const asks = ({ who: { material, kinds } }: Pick<Answer, "who">) => material?.name ?? TODO[kinds.includes("confirm") ? "confirm" : "advance"].label;

/** The name of a node, and what has to happen under it. */
export function named({ id, part, who: one }: FlowNode, single: number, cutoff: string, month: (day: string) => string): [string, string] {
  const [kind, of] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
  if (kind === "state") return [PART[part!].label, PART[part!].means];
  if (one) return [who({ who: one }), asks({ who: one })];
  if (kind === "when") return [of === "passed" ? FLOW.passed : of === "never" ? FLOW.never : cutoff.startsWith(of) ? FLOW.rest(month(`${of}-01`).split(" ")[0]!) : month(`${of}-01`), ""];
  return id === "other" ? FLOW.other(single - Math.min(NAMED, single)) : FLOW.who[id]!;
}


/** The list of MO Readiness that holds the very orders of a node. None: no filter there is the same. */
export function listOf({ id, part }: FlowNode, cutoff: string, months: Months, group: string): string | undefined {
  const at = { months, group: group || undefined };
  const of = id.slice(id.indexOf(":") + 1);
  if (part) return part === "fix" ? undefined : to.orders({ ...at, ...(part === "confirm" ? { view: "data", unconfirmed: true } : { view: part }) });
  if (id.startsWith("who:")) return to.orders({ ...at, view: "all", held: of, alone: true });
  if (id.startsWith("when:") && !cutoff.startsWith(of)) return to.orders({ ...at, view: "all", start: of === "passed" ? "come" : of === "never" ? "none" : (of as `${number}-${number}`) });
  return undefined;
}

// ------------------------------------------------------------------ the drawing

/** The width of a node, the least room of its words, what stands between two, and the head over them. */
const [BAR, ROOM, GAP, HEAD] = [10, 20, 7, 30];
/** What the words of the first and of the last column take. */
const [LEFT, RIGHT] = [168, 236];
/** The letters that what has to happen may take. */
const SAYS = 34;

interface Put extends FlowNode {
  column: 0 | 1 | 2;
  x: number;
  y: number;
  h: number;
  mid: number;
}
interface Drawn extends Ribbon {
  a: Put;
  b: Put;
  h: number;
  y0: number;
  y1: number;
}
/** Every order has one height in all three columns, so what flows keeps its thickness. */
function place(flow: Flow, width: number, height: number): { nodes: Put[]; ribbons: Drawn[] } {
  const free = height - HEAD - 4;
  const slot = (n: FlowNode, scale: number) => Math.max(n.rows.length * scale, ROOM);
  const tall = (scale: number) => Math.max(...flow.columns.map((c) => c.reduce((sum, n) => sum + slot(n, scale) + GAP, -GAP)));
  // The least room of a name takes from the others, so the scale is looked for.
  let [scale, high] = [0, free / Math.max(1, ...flow.columns.map((c) => c.reduce((sum, n) => sum + n.rows.length, 0)))];
  for (let i = 0; i < 30; i++) {
    const mid = (scale + high) / 2;
    if (tall(mid) > free) high = mid;
    else scale = mid;
  }
  const xs = [LEFT, LEFT + (width - LEFT - RIGHT) * 0.44, width - RIGHT - BAR];
  const nodes = flow.columns.flatMap((c, column) => {
    const used = c.reduce((sum, n) => sum + slot(n, scale), 0);
    const gap = c.length > 1 ? Math.max(0, Math.min(40, (free - used) / (c.length - 1))) : 0;
    let y = HEAD;
    return c.map((n): Put => {
      const [h, room] = [Math.max(2, n.rows.length * scale), slot(n, scale)];
      const at = { ...n, column: column as 0 | 1 | 2, x: xs[column]!, y: y + (room - h) / 2, h, mid: y + room / 2 };
      y += room + gap;
      return at;
    });
  });
  const turn = new Map(nodes.map((n, i) => [n.id, i]));
  const [out, into] = [new Map<NodeId, number>(), new Map<NodeId, number>()];
  /** Where the next ribbon begins at a node. */
  const next = (of: Map<NodeId, number>, n: Put, h: number) => {
    const taken = of.get(n.id) ?? 0;
    of.set(n.id, taken + h);
    return n.y + taken;
  };
  const by = (one: "from" | "to", two: "from" | "to") => (r: Ribbon, s: Ribbon) => turn.get(r[one])! - turn.get(s[one])! || turn.get(r[two])! - turn.get(s[two])!;
  const ribbons = flow.ribbons.toSorted(by("from", "to")).map((r): Drawn => {
    const [a, b, h] = [nodes[turn.get(r.from)!]!, nodes[turn.get(r.to)!]!, Math.max(1, r.rows.length * scale)];
    return { ...r, a, b, h, y0: next(out, a, h), y1: 0 };
  });
  for (const r of ribbons.toSorted(by("to", "from"))) r.y1 = next(into, r.b, r.h);
  return { nodes, ribbons };
}
const band = (x0: number, y0: number, x1: number, y1: number, h: number) => {
  const m = (x0 + x1) / 2;
  return `M${x0} ${y0}C${m} ${y0} ${m} ${y1} ${x1} ${y1}V${y1 + h}C${m} ${y1 + h} ${m} ${y0 + h} ${x0} ${y0 + h}Z`;
};
/** How many of some orders are among these. */
const among = (these: number[]) => {
  const set = new Set(these);
  return (rows: number[]) => count(rows, (i) => set.has(i));
};
export const cut = (words: string, most: number) => (words.length > most ? `${words.slice(0, most - 1).trimEnd()}…` : words);

/** How the orders of a node are parted: by the ribbons that touch it, each of one colour. */
const partsIn = (flow: Flow, n: FlowNode) => PARTS.map((part) => ({ part, n: flow.ribbons.reduce((sum, r) => (r.part === part && (r.from === n.id || r.to === n.id) ? sum + r.rows.length : sum), 0) }));

interface ChartProps {
  flow: Flow;
  /** The orders that nothing holds any more: they turn green. */
  freed: number[];
  words: (n: FlowNode) => [name: string, under: string];
  open: string | null;
  onOpen: (id: NodeId) => void;
  title: string;
  /** What it needs at least for its names to stand beside each other: with less room it is a table. */
  least?: number;
}
export function FlowChart({ flow, freed, words, open, onOpen, title, least = 0 }: ChartProps) {
  const id = useId();
  const { format, t } = useHadi();
  const whole = useRef<HTMLElement>(null);
  const tight = useRoom(whole, { w: 1100, h: 560 }).w < least;
  const [pressedTable, setTable] = useState(false);
  const table = pressedTable || tight;
  const [over, setOver] = useState<NodeId | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const room = useRoom(box, { w: 1100, h: 560 }, table || !flow.ribbons.length);
  // Never lower than its names one under the other: a low card is scrolled, or the last ones would be cut off.
  const [w, h] = [room.w, Math.max(room.h, HEAD + 4 + Math.max(...flow.columns.map((c) => c.length)) * (ROOM + GAP))];
  const { nodes, ribbons } = useMemo(() => place(flow, w, h), [flow, w, h]);
  const free = useMemo(() => among(freed), [freed]);
  const at = nodes.find((n) => n.id === (over ?? open));
  const here = useMemo(() => (at ? among(at.rows) : null), [at]);
  const near = w - RIGHT - LEFT < 460;
  const press = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    // As a button does: so the way back finds it like every other press (useBack).
    e.currentTarget.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  };
  return (
    <section className="nx-over-box nx-flow" aria-labelledby={id} ref={whole}>
      <header>
        <h2 id={id}>{title}</h2>
        {!tight && <span className="hd-end"><Button variant="quiet" onClick={() => setTable(!table)}>{table ? t.showChart : t.showTable}</Button></span>}
      </header>
      {!nodes.length ? (
        <Empty title={WHAT_IF.empty} />
      ) : table ? (
        <Matrix flow={flow} words={words} freed={freed} label={title} />
      ) : (
        <div className="nx-flow-room" ref={box} style={{ "--nx-shape": w / h } as CSSProperties}>
          <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="group" aria-label={title} onPointerLeave={() => setOver(null)}>
            {FLOW.columns.map((name, i) => <text key={name} className="nx-says" x={i ? nodes.find((n) => n.column === i)!.x + (i === 2 ? BAR : 0) : 0} y={12}>{name}</text>)}
            <g className="nx-ribbons" data-at={at ? "" : undefined}>
              {ribbons.map((r) => {
                const [mine, green] = [here ? here(r.rows) / r.rows.length : 1, free(r.rows) / r.rows.length];
                const shape = (share: number) => band(r.a.x + BAR, r.y0, r.b.x, r.y1, Math.max(1, r.h * share));
                return (
                  <g key={`${r.from}>${r.to}`} data-part={r.part} onPointerEnter={() => setOver(r.b.column === 2 ? r.to : r.from)}>
                    <path d={shape(1)} />
                    {at && mine > 0 && <path d={shape(mine)} data-lit />}
                    {green > 0 && <path d={shape(green)} data-free />}
                  </g>
                );
              })}
            </g>
            {nodes.map((n) => {
              const [name, under] = words(n);
              const [count, green, two] = [n.rows.length, free(n.rows) / n.rows.length, n.column === 2 && under && n.h > 34];
              const [left, width] = [n.column ? n.x - 4 : 0, [LEFT + BAR, Math.max(0, Math.min(250, w - RIGHT - n.x - 12)), RIGHT + BAR][n.column]!];
              const said = n.column === 1 && near ? PART[n.part!].short : cut(name, n.column === 1 ? 34 : 24);
              const number = <tspan className="nx-n">{format.number(count)}</tspan>;
              // Its name begins with the very words that are seen, so that it is found by saying them; then what was cut.
              const seen = n.column === 0 ? `${said} ${format.count(count, ORDERS)}` : [format.number(count), said, two && cut(under, SAYS)].filter(Boolean).join(" ");
              const label = [seen, said !== name && name, under && !(two && under === cut(under, SAYS)) && under].filter(Boolean).join(". ");
              return (
                <g
                  ref={telling(() => ofNode(name, under, count, partsIn(flow, n), n.part, format))}
                  key={n.id} className="nx-node" data-part={n.part} data-open={open === n.id || undefined} data-dim={(here && !here(n.rows)) || undefined}
                  role="button" tabIndex={0} aria-label={label} aria-pressed={open === n.id}
                  onPointerEnter={() => setOver(n.id)} onFocus={() => setOver(n.id)} onBlur={() => setOver(null)} onClick={() => onOpen(n.id)} onKeyDown={press}
                >
                  <title>{under ? `${name}. ${under}` : name}</title>
                  <rect className="nx-node-hit" x={left} y={n.mid - Math.max(ROOM, n.h) / 2} width={width} height={Math.max(ROOM, n.h)} rx={6} />
                  <rect className="nx-node-bar" x={n.x} y={n.y} width={BAR} height={n.h} rx={2} />
                  {green > 0 && n.column > 0 && <rect className="nx-node-bar" data-free x={n.x} y={n.y} width={BAR} height={Math.max(1, n.h * green)} rx={2} />}
                  {n.column === 0 ? (
                    <text x={n.x - 10} y={n.mid} textAnchor="end" dominantBaseline="central"><tspan>{said}</tspan> <tspan dx={4} className="nx-n">{format.number(count)}</tspan></text>
                  ) : (
                    <text x={n.x + BAR + 9} y={n.mid - (two ? 8 : 0)} dominantBaseline="central" className={n.column === 1 ? "nx-halo" : undefined}>{number} <tspan dx={3}>{said}</tspan></text>
                  )}
                  {" "}
                  {two && <text x={n.x + BAR + 9} y={n.mid + 9} dominantBaseline="central" className="nx-says">{cut(under, SAYS)}</text>}
                </g>
              );
            })}
          </svg>
        </div>
      )}
      <p className="hd-note">{table ? FLOW.noteTable : FLOW.note}</p>
    </section>
  );
}

/** The same figures as a table: whose answer, and when they start, both by where the orders stand. */
function Matrix({ flow, words, freed, label }: Pick<ChartProps, "flow" | "words" | "freed"> & { label: string }) {
  const { format } = useHadi();
  const [starts, states, last] = flow.columns;
  const free = among(freed);
  const cell = (n: FlowNode, part: Part) => flow.ribbons.reduce((sum, r) => (r.part === part && (r.from === n.id || r.to === n.id) ? sum + r.rows.length : sum), 0);
  const row = (n: FlowNode) => (
    <tr key={n.id}>
      <th scope="row">{words(n)[0]}</th>
      {states.map((s) => <td key={s.id} data-kind="number">{format.number(cell(n, s.part!))}</td>)}
      {freed.length > 0 && <td data-kind="number">{format.number(free(n.rows))}</td>}
      <td data-kind="number"><b>{format.number(n.rows.length)}</b></td>
    </tr>
  );
  return (
    <div className="hd-scroll nx-over-rows" tabIndex={0} role="group" aria-label={label}>
      <table className="hd-table hd-table-auto">
        <thead>
          <tr>
            <th scope="col">{FLOW.columns[2]}</th>
            {states.map((s) => <th key={s.id} scope="col" data-kind="number">{PART[s.part!].short}</th>)}
            {freed.length > 0 && <th scope="col" data-kind="number">{FLOW.freed}</th>}
            <th scope="col" data-kind="number">{FLOW.all}</th>
          </tr>
        </thead>
        <tbody>{last.map(row)}</tbody>
        <tbody>
          <tr className="nx-part-of"><th scope="rowgroup" colSpan={states.length + (freed.length ? 3 : 2)}>{FLOW.columns[0]}</th></tr>
          {starts.map(row)}
        </tbody>
      </table>
    </div>
  );
}

// ------------------------------------------------------------------ what if they answered

interface AnswersProps {
  found: Answer[];
  /** How many orders more each of the others would free. */
  more: ReadonlyMap<number, number>;
  ticked: ReadonlySet<number>;
  freed: number;
  months: Months;
  onTick: (ats: Iterable<number>) => void;
  onSee: () => void;
}
function Answers({ found, more, ticked, freed, months, onTick, onSee }: AnswersProps) {
  const id = useId();
  const { format } = useHadi();
  const [first, setFirst] = useState(FIRST);
  const most = Math.max(1, ...found.map((a) => a.holds));
  const best = found.filter((a) => a.frees).slice(0, 3);
  const said = format.count(ticked.size, ANSWERS);
  const change = (at: number) => {
    const next = new Set(ticked);
    if (!next.delete(at)) next.add(at);
    onTick(next);
  };
  return (
    <section className="nx-over-box nx-over-side nx-ifs" data-scrolls={first > FIRST || undefined} aria-labelledby={id}>
      <header>
        <h2 id={id}>{WHAT_IF.label}</h2>
        <span className="hd-end">{ticked.size ? <Button variant="quiet" onClick={() => onTick([])}>{WHAT_IF.clear}</Button> : best.length > 0 && <Button onClick={() => onTick(best.map((a) => a.at))}>{WHAT_IF.best(best.length)}</Button>}</span>
      </header>
      {!found.length ? (
        <Empty title={WHAT_IF.empty} />
      ) : (
        <>
          <div className="nx-ifs-sum" data-on={ticked.size > 0 || undefined}>
            <p aria-live="polite">
              {!ticked.size ? WHAT_IF.ask : freed ? <><strong>+{format.number(freed)}</strong> <span>{WHAT_IF.frees(said, freed === 1, format.count(freed, ORDERS))}</span></> : WHAT_IF.nothing(said)}
            </p>
            {freed > 0 && <Button variant="quiet" onClick={onSee}>{WHAT_IF.see}</Button>}
          </div>
          <ol className="nx-over-rows">
            {found.slice(0, first).map((a) => {
              const [on, gain, name] = [ticked.has(a.at), more.get(a.at) ?? 0, who(a)];
              const { material, key } = a.who;
              return (
                <li key={key} data-on={on || undefined} ref={telling(() => thingOf(a.who))}>
                  <label>
                    <input type="checkbox" checked={on} onChange={() => change(a.at)} />
                    <span className="nx-over-who"><b title={name}>{name}</b><small title={asks(a)}>{asks(a)}</small></span>
                    <span className="nx-meter" aria-hidden><i style={{ inlineSize: `${(100 * a.holds) / most}%` }} /><i data-free style={{ inlineSize: `${(100 * a.frees) / most}%` }} /></span>
                    <span className="nx-gain" aria-hidden><b>{on ? WHAT_IF.ticked : `+${format.number(gain)}`}</b><small>{WHAT_IF.of(format.number(a.holds))}</small></span>
                    <span className="hd-sr">{WHAT_IF.says(format.number(on ? a.frees : gain), format.number(a.holds))}</span>
                  </label>
                  <Tooltip words={!material ? WHAT_IF.open : material.here ? WHAT_IF.toBuy : WHAT_IF.material}>
                    <To href={!material ? to.supplier(key, months) : material.here ? to.procurement({ view: "material", action: "purchase", months, q: material.code }) : to.material(material, months)}>{!material ? WHAT_IF.write : material.here ? WHAT_IF.buy : WHAT_IF.look}<span className="hd-sr"> {material ? material.code : name}</span></To>
                  </Tooltip>
                </li>
              );
            })}
          </ol>
          <footer className="hd-note">
            {found.length > first && <Button variant="quiet" onClick={() => setFirst(first === FIRST ? MORE : first + MORE)}>{found.length > MORE ? LISTED.more(Math.min(found.length, first === FIRST ? MORE : first + MORE) - first) : WHAT_IF.every(format.number(found.length))}</Button>}
            {first > FIRST && <Button variant="quiet" onClick={() => setFirst(FIRST)}>{WHAT_IF.few}</Button>}
            <span>{WHAT_IF.means}</span>
          </footer>
        </>
      )}
    </section>
  );
}
