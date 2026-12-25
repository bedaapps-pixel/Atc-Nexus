import { Badge, Button, daysBetween, HadiProvider, type Format, IconButton, Link, Loading, Segmented, useHadi } from "hadi-ui";
import { ChevronLeft, ChevronRight, Maximize2, Pause, Play, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useEffectEvent, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { to } from "../addresses";
import { board as readBoard, type Board } from "../api/board";
import { keyOf } from "../api/materials";
import { overview, type Overview } from "../api/overview";
import { plansOf, type Plans } from "../api/plans";
import { chosen, count, groupOf, groupsOf, lacks, lanesOf, nameOf, partOf, PARTS, readyOver, type Part } from "../board";
import { useLoad, useRoom, useView, useWhileSeen } from "../hooks";
import { look } from "../look";
import { Mark } from "../Mark";
import { monthsOf, type PageProps } from "../parts";
import { moveOf, stepsOf } from "../plans";
import { ticksOf } from "../Plot";
import { among, partsOf } from "../several";
import { fillScreen, keepHere, keptHere } from "../screen";
import { DAYS, GROUP, MATERIALS, NONE, ORDERS } from "../words";
import { ACTIONS, TO_DO, urgent } from "../words/actions";
import { SUPPLIERS, whence } from "../words/buying";
import { STATE } from "../words/orders";
import { BAND, OF_MATERIALS, OF_SHORT, PART, WEEKS, WHOLE_PLANT } from "../words/overview";
import { MOVE, STRIP } from "../words/plans";
import { PAGES, SAYS, SCREEN, type PageId } from "../words/screen";
import { named } from "./periods";
import { PlanSteps, StepsKey, Than } from "./PlanSteps";

const EVERY = [10, 20, 30, 60];
/** What the person chose for this screen. It stays in this browser, so a television begins as it was left. */
interface Chosen {
  off: PageId[];
  every: number;
  theme: "dark" | "light";
}
const USUAL = 20;
/** The page is drawn for this many points and made larger or smaller as a whole, so that it reads the same on every television. */
const [WIDE, HIGH] = [1920, 1080];
/** After so long without a move of the mouse the buttons go. */
const REST = 3500;
const spanOf = (months: string[], format: Format) => [...new Set([format.month(months[0]), format.month(months.at(-1))])].join(" to ");
const ids = Object.keys(PAGES) as PageId[];
/** Out of which answer a page is drawn, of which months it is (for one month of orders the materials are those of three), and whether it is of the whole plant also when a product group is chosen. */
const SHOWS: Record<PageId, { from: "main" | "orders" | "history"; of: "orders" | "materials" | "each"; plant?: true }> = {
  stand: { from: "main", of: "orders" },
  weeks: { from: "orders", of: "orders" },
  critical: { from: "main", of: "materials", plant: true },
  suppliers: { from: "main", of: "materials", plant: true },
  groups: { from: "main", of: "orders", plant: true },
  plans: { from: "history", of: "each", plant: true },
};

/** The first page for a television or a meeting (T143): the same figures, a few on each page, and the pages turn by themselves. */
export function ScreenView(props: PageProps) {
  const [kept, setKept] = useState<Partial<Chosen>>(keptHere);
  const keep = (next: Chosen) => {
    setKept(next);
    keepHere(next);
  };
  // What was kept by another version, or by hand, may not fit any more.
  const now: Chosen = { off: ids.filter((p) => Array.isArray(kept.off) && kept.off.includes(p)), every: EVERY.includes(kept.every!) ? kept.every! : USUAL, theme: kept.theme === "light" ? "light" : "dark" };
  if (now.off.length === ids.length) now.off = [];
  return (
    <HadiProvider locale="en-GB" density="board" theme={now.theme} look={look} link={Link}>
      <Wall {...props} now={now} onChoose={(next) => keep({ ...now, ...next })} />
    </HadiProvider>
  );
}

function Wall({ plan, active, onStop, now, onChoose }: PageProps & { now: Chosen; onChoose: (next: Partial<Chosen>) => void }) {
  const { format } = useHadi();
  const { get } = useView();
  const go = useNavigate();
  const months = monthsOf(get("months"), plan);
  const group = get("group");
  const box = useRef<HTMLDivElement>(null);
  const { w, h } = useRoom(box, { w: innerWidth, h: innerHeight });
  const narrow = w < 700;
  const scale = narrow ? 0.62 : Math.min(w / WIDE, h / HIGH);

  const of = `${plan.revision} ${months}`;
  const main = useLoad(of, () => overview(plan.revision, months), onStop);
  const orders = useLoad(of, () => readBoard(plan.revision, months), onStop);
  const [setsUp, setSetsUp] = useState(false);
  const history = useLoad(now.off.includes("plans") && !setsUp ? null : of, () => plansOf(plan.revision, months), onStop);
  // Nobody stands beside it to press “Try again”.
  const failed = [main, orders, history].filter((x) => x.error && !x.busy);
  useWhileSeen(() => failed.forEach((x) => x.again()), failed.length ? 30_000 : null);
  useWhileSeen(() => { if (!orders.busy) orders.again(); }, orders.data?.pending ? 30_000 : null);

  const alone = history.data?.plans.length === 1;
  const pages = ids.filter((p) => !now.off.includes(p) && !(p === "plans" && alone));
  if (!pages.length) pages.push("stand");
  const [turn, setTurn] = useState<{ page: PageId; n: number }>({ page: pages[0]!, n: 0 });
  const at = Math.max(0, pages.indexOf(turn.page));
  const page = pages[at]!;
  const [stands, setStands] = useState(false);
  const step = (by: number) => setTurn(({ n }) => ({ page: pages[(at + by + pages.length) % pages.length]!, n: n + 1 }));
  const next = useEffectEvent(() => step(1));
  useEffect(() => {
    if (stands || setsUp) return;
    const timer = setTimeout(() => next(), now.every * 1000);
    return () => clearTimeout(timer);
  }, [turn, stands, setsUp, now.every]);

  const left = useRef(false);
  const leave = () => {
    if (left.current) return; // the end of the full screen says it once more
    left.current = true;
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    void go(to.overview({ months: months === plan.defaultMonths ? undefined : months, group: group || undefined }));
  };
  /** Escape: first the settings, then the screen. */
  const ends = () => (setsUp ? setSetsUp(false) : leave());
  useLeaves(ends);
  useAwake();
  const [seen, wake] = useResting(setsUp);

  const key = useEffectEvent((e: KeyboardEvent) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") return ends();
    if ((e.target as HTMLElement).closest?.("input, [role=radiogroup]")) return;
    if (e.key === " " && (e.target as HTMLElement).closest?.("button")) return;
    const does = { ArrowRight: () => step(1), PageDown: () => step(1), ArrowLeft: () => step(-1), PageUp: () => step(-1), " ": () => setStands((s) => !s) }[e.key];
    if (!does) return;
    e.preventDefault();
    does();
  });
  useEffect(() => {
    const pressed = (e: KeyboardEvent) => key(e);
    // Before anything else hears it: the words of a button that is pointed at would take the first Escape for themselves.
    document.addEventListener("keydown", pressed, true);
    return () => document.removeEventListener("keydown", pressed, true);
  }, []);
  const days = daysBetween(active.cutoff, plan.today);
  const drawn: Record<PageId, ReactNode> = {
    stand: main.data && <Stand of={main.data} board={orders.data?.revision === main.data.revision ? orders.data : null} group={group} />,
    weeks: orders.data && <Weeks board={orders.data} group={group} today={plan.today} />,
    critical: main.data && <Critical of={main.data} />,
    suppliers: main.data && <Late of={main.data} />,
    groups: main.data && <Groups of={main.data} />,
    plans: history.data && <Over of={history.data} />,
  };
  const reads = { main, orders, history }[SHOWS[page].from];
  return (
    <div ref={box} className="nx-wall" data-rests={!seen || undefined} data-narrow={narrow || undefined} onPointerMove={wake} onPointerDown={wake} onFocus={wake} onBlur={wake}>
      <div className="nx-wall-page" style={{ zoom: scale, inlineSize: w / scale, blockSize: narrow ? undefined : h / scale }}>
        <header>
          <Mark size={64} moves="lives" />
          <h1 aria-live={stands ? "polite" : "off"}>{PAGES[page].label}</h1>
          <p>
            {group && <span>{SHOWS[page].plant ? WHOLE_PLANT : partsOf(group).map((g) => groupOf(g) || GROUP.none).join(", ")}</span>}
            {main.data && <span>{SHOWS[page].of === "each" ? SCREEN.each(months) : spanOf(main.data.months[SHOWS[page].of], format)}</span>}
            <span data-tone={days > plan.staleAfter ? "warning" : undefined}>{SCREEN.files(format.date(active.cutoff))}{days > plan.staleAfter && `, ${SCREEN.old(format.count(days, DAYS))}`}</span>
            <Clock />
          </p>
          <div className="nx-wall-bar" role="toolbar" aria-label={SCREEN.title}>
            <IconButton label={SCREEN.previous} icon={<ChevronLeft />} onClick={() => step(-1)} />
            <Button icon={stands ? <Play /> : <Pause />} onClick={() => setStands(!stands)}>{stands ? SCREEN.go : SCREEN.pause}</Button>
            <IconButton label={SCREEN.next} icon={<ChevronRight />} onClick={() => step(1)} />
            <Button icon={<SlidersHorizontal />} aria-expanded={setsUp} onClick={() => setSetsUp(!setsUp)}>{SCREEN.setUp}</Button>
            <Whole />
            <Button icon={<X />} title={SCREEN.leaves} onClick={() => leave()}>{SCREEN.leave}</Button>
          </div>
        </header>
        <main className="nx-wall-body" key={`${page} ${turn.n}`} data-old={reads.old || undefined}>{drawn[page] || (reads.error && !reads.busy ? <p className="nx-wall-none">{reads.error.code.startsWith("steps_") ? reads.error.message : SAYS.failed}</p> : <Loading rows={8} />)}</main>
        <footer>
          <ol style={{ "--every": `${now.every}s` } as CSSProperties} data-stands={stands || setsUp || undefined}>
            {pages.map((p) => (
              <li key={p}>
                <button type="button" aria-current={p === page || undefined} onClick={() => setTurn(({ n }) => ({ page: p, n: n + 1 }))}>
                  <span><i key={p === page ? `${turn.n} ${stands || setsUp}` : ""} /></span>
                  {PAGES[p].label}
                </button>
              </li>
            ))}
          </ol>
        </footer>
        {setsUp && <SetUp now={now} without={alone ? ["plans"] : []} onChoose={onChoose} onClose={() => setSetsUp(false)} />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the screen itself

/** Escape leads back: from the whole screen the browser takes the key itself, and says only that it is over. */
function useLeaves(leave: () => void) {
  const left = useEffectEvent(leave);
  useEffect(() => {
    let was = !!document.fullscreenElement;
    const turned = () => {
      if (was && !document.fullscreenElement) left();
      was = !!document.fullscreenElement;
    };
    document.addEventListener("fullscreenchange", turned);
    return () => document.removeEventListener("fullscreenchange", turned);
  }, []);
}
/** A television that nobody touches would go dark. Not every browser can keep it on, and one that cannot goes on as it does. */
function useAwake() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    const ask = () => {
      if (document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
      navigator.wakeLock.request("screen").then((l) => (gone ? void l.release() : void (lock = l)), () => undefined);
    };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}
/** Whether somebody is at it: then the buttons are there. */
function useResting(stays: boolean): [boolean, () => void] {
  const [seen, setSeen] = useState(true);
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    if (!seen || stays) return;
    const timer = setTimeout(() => {
      // Whoever goes through the buttons with the keyboard keeps them.
      if (!document.querySelector(".nx-wall-bar :focus-visible")) setSeen(false);
    }, REST);
    return () => clearTimeout(timer);
  }, [seen, moved, stays]);
  const last = useRef(0);
  return [seen, () => {
    setSeen(true);
    if (Date.now() - last.current > 500) setMoved((last.current = Date.now()));
  }];
}
function Clock() {
  const { format } = useHadi();
  const [now, setNow] = useState(() => new Date());
  useWhileSeen(() => setNow(new Date()), 5000);
  return <time>{format.time(now)}</time>;
}
function Whole() {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const turned = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", turned);
    return () => document.removeEventListener("fullscreenchange", turned);
  }, []);
  return on || !document.fullscreenEnabled ? null : <Button icon={<Maximize2 />} onClick={fillScreen}>{SCREEN.whole}</Button>;
}
function SetUp({ now, without, onChoose, onClose }: { now: Chosen; without: PageId[]; onChoose: (next: Partial<Chosen>) => void; onClose: () => void }) {
  const id = useId();
  const there = ids.filter((p) => !without.includes(p));
  const on = there.filter((p) => !now.off.includes(p));
  return (
    <section className="nx-wall-set" aria-labelledby={id}>
      <header><h2 id={id}>{SCREEN.setUp}</h2><IconButton label="Close" icon={<X />} onClick={onClose} /></header>
      <fieldset>
        <legend>{SCREEN.pages}</legend>
        {there.map((p) => (
          <label key={p}>
            <input type="checkbox" checked={on.includes(p)} disabled={on.length === 1 && on[0] === p} onChange={() => onChoose({ off: now.off.includes(p) ? now.off.filter((x) => x !== p) : [...now.off, p] })} />
            <span><b>{PAGES[p].label}</b><small>{on.length === 1 && on[0] === p ? SCREEN.one : PAGES[p].means}</small></span>
          </label>
        ))}
      </fieldset>
      <p>{SCREEN.every}</p>
      <Segmented label={SCREEN.every} value={String(now.every)} onChange={(v) => onChoose({ every: Number(v) })} options={EVERY.map((s) => ({ value: String(s), label: String(s) }))} />
      <p>{SCREEN.theme}</p>
      <Segmented label={SCREEN.theme} value={now.theme} onChange={(v) => onChoose({ theme: v as Chosen["theme"] })} options={[{ value: "dark", label: SCREEN.dark }, { value: "light", label: SCREEN.light }]} />
    </section>
  );
}

// ------------------------------------------------------------------ the pages

const None = ({ children }: { children: ReactNode }) => <p className="nx-wall-none">{children}</p>;
/** So many rows are read from the other end of a room. */
const ROWS = 7;

function Stand({ of, board, group }: { of: Overview; board: Board | null; group: string }) {
  const { format } = useHadi();
  const inGroup = among(group);
  const rows = of.readiness.filter((x) => inGroup(x.group || NONE));
  const sum = (state?: string) => rows.reduce((n, x) => n + (!state || x.state === state ? x.orders : 0), 0);
  const [all, ready, short] = [sum(), sum("ready"), sum("short")];
  const plans = readyOver(board, group);
  const before = plans.at(-2);
  const than = before && ready - before.n;
  const { pairs } = of;
  const { orders, materials } = of.months;
  const besides = [group && WHOLE_PLANT, orders.at(-1) !== materials.at(-1) && SAYS.until(format.month(materials.at(-1)))].filter(Boolean).join(", ");
  const plant = besides && ` (${besides})`;
  const others: { id: string; part: Part; name: string; n: number; says: string }[] = [
    { id: "short", part: "short", name: STATE.short.label, n: short, says: OF_SHORT(short === 1) },
    ...(["purchase", "late", "expedite", "hold"] as const).map((id) => ({ id, part: ({ purchase: "short", late: "late", expedite: "covered", hold: "none" } as const)[id], name: ACTIONS[id].label, n: pairs[id], says: `${OF_MATERIALS[id][pairs[id] === 1 ? "one" : "other"]}${plant}` })),
  ];
  return (
    <div className="nx-wall-stand">
      <section>
        <h2 data-part="ready"><i aria-hidden />{STATE.ready.label}</h2>
        <p className="nx-wall-hero"><strong>{format.number(ready)}</strong> <span>{BAND.of(format.count(all, ORDERS))}</span></p>
        <p data-tone={than ? (than > 0 ? "success" : "danger") : undefined}>{than === undefined ? BAND.first(ready) : than === 0 ? BAND.same(format.date(before!.day)) : BAND[than > 0 ? "more" : "fewer"](format.number(Math.abs(than)), format.date(before!.day))}</p>
        {plans.length > 1 && <Trend plans={plans} />}
      </section>
      <ul>
        {others.map((c) => (
          <li key={c.id} data-part={c.part}>
            <strong>{format.number(c.n)}</strong>
            <div><h2><i aria-hidden />{c.name}</h2><p>{c.says}</p></div>
          </li>
        ))}
      </ul>
    </div>
  );
}
function Trend({ plans }: { plans: { day: string; n: number }[] }) {
  const { format } = useHadi();
  const box = useRef<HTMLDivElement>(null);
  const { w, h } = useRoom(box, { w: 900, h: 320 });
  const each = plans.map((p) => p.n);
  const [low, high] = [Math.min(...each) * 0.9, Math.max(...each)];
  const x = (i: number) => 40 + (i / (plans.length - 1)) * (w - 80);
  const y = (n: number) => h - 56 - ((n - low) / (high - low || 1)) * (h - 120);
  const line = each.map((n, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(n).toFixed(1)}`).join("");
  return (
    <div ref={box} className="nx-wall-draw nx-trend">
      <svg width={w} height={h} role="img" aria-label={BAND.trend(plans.map((p) => `${format.date(p.day)}: ${format.number(p.n)}`))}>
        <path d={`${line}L${x(plans.length - 1)} ${h - 40}L${x(0)} ${h - 40}Z`} data-area />
        <path d={line} />
        {plans.map((p, i) => {
          const end = i === 0 || i === plans.length - 1;
          return <g key={i}><circle cx={x(i)} cy={y(p.n)} r={end ? 10 : 6} />{end && <><text x={x(i)} y={y(p.n) - 22} textAnchor={i ? "end" : "start"} data-n>{format.number(p.n)}</text><text x={x(i)} y={h - 8} textAnchor={i ? "end" : "start"}>{format.dateShort(p.day)}</text></>}</g>;
        })}
      </svg>
    </div>
  );
}

function Weeks({ board, group, today }: { board: Board; group: string; today: string }) {
  const { format } = useHadi();
  const rows = useMemo(() => chosen(board, group), [board, group]);
  const { due, able, starts } = useMemo(() => lanesOf(board, rows), [board, rows]);
  const box = useRef<HTMLDivElement>(null);
  const { w, h } = useRoom(box, { w: 1200, h: 700 });
  const { weeks } = board;
  const last = weeks.length - 1;
  if (!rows.length) return <None>{SAYS.noOrders}</None>;
  // The week that it is in the room, also when the files are some days old.
  const now = weeks.findIndex((x) => x.first !== null && today <= x.last);
  const [LEFT, RIGHT, TOP, FOOT] = [84, 120, 20, 44];
  const [upper, lower] = [(h - TOP - FOOT) * 0.6, (h - TOP - FOOT) * 0.28];
  const base = h - FOOT;
  const slot = (w - LEFT - RIGHT) / weeks.length;
  const mid = (i: number) => LEFT + slot * (i + 0.5);
  const ticks = ticksOf(0, due[last]!, 1);
  const y = (n: number) => TOP + upper - (n / ticks.at(-1)!) * upper;
  const most = Math.max(1, ...starts.map((s) => s.length));
  const line = (v: number[]) => v.map((n, i) => `${i ? "L" : "M"}${mid(i).toFixed(1)} ${y(n).toFixed(1)}`).join("");
  const between = `${line(due)}${able.map((n, i) => `L${mid(i).toFixed(1)} ${y(n).toFixed(1)}`).toReversed().join("")}Z`;
  const apart = Math.max(0, 34 - (y(able[last]!) - y(due[last]!))) / 2;
  // A name that would run into the one before it is left out.
  const under = weeks.reduce<{ i: number; says: string }[]>((out, x, i) => {
    const begins = !x.first ? !i : i === 1 || x.first.slice(0, 7) !== weeks[i - 1]?.first?.slice(0, 7);
    const last = out.at(-1);
    if (!begins || (last && mid(i) < mid(last.i) + last.says.length * 13 + 14)) return out;
    return [...out, { i, says: x.first ? format.monthShort(x.first) : SAYS.earlier }];
  }, []);
  const there = PARTS.filter((p) => rows.some((i) => board.orders.week[i]! >= 0 && partOf(board, i) === p));
  return (
    <div className="nx-wall-weeks">
      <section>
        <p className="nx-wall-says">{due[last] ? WEEKS.title(format.date(weeks[last]!.last), format.count(due[last]!, ORDERS), due[last] === 1, format.number(able[last]!)) : WEEKS.none}</p>
        <div ref={box} className="nx-wall-draw">
          <svg width={w} height={h} role="img" aria-label={weeks.map((x, i) => `${format.date(x.last)}: ${WEEKS.says(format.count(starts[i]!.length, ORDERS), format.number(due[i]), format.number(able[i]))}`).join(". ")}>
            {ticks.map((t) => <g key={t}><line x1={LEFT} x2={w - RIGHT} y1={y(t)} y2={y(t)} className={t ? "nx-rule" : "nx-axis"} /><text x={LEFT - 14} y={y(t)} textAnchor="end" dominantBaseline="central">{format.number(t)}</text></g>)}
            <path d={between} className="nx-lack" />
            {([[due, "due", SAYS.due, -1], [able, "able", SAYS.able, 1]] as const).map(([v, of, , way]) => <g key={of} className="nx-sum" data-of={of}><path d={line(v)} /><circle cx={mid(last)} cy={y(v[last]!)} r={9} /><text data-n x={mid(last) + 22} y={y(v[last]!) + way * apart} dominantBaseline="central">{format.number(v[last])}</text></g>)}
            {starts.map((of, i) => {
              let up = 0;
              return PARTS.map((part) => {
                const n = count(of, (o) => partOf(board, o) === part);
                if (!n) return null;
                const high = (n / most) * lower;
                up += high;
                return <rect key={`${i} ${part}`} className="nx-block" data-part={part} x={mid(i) - slot * 0.34} width={slot * 0.68} y={base - up} height={Math.max(1, high - 2)} rx={2} />;
              });
            })}
            <line x1={LEFT} x2={w - RIGHT} y1={base} y2={base} className="nx-axis" />
            {under.map(({ i, says }) => <text key={i} x={mid(i) - slot * 0.34} y={h - 8}>{says}</text>)}
          </svg>
        </div>
        <ul className="nx-key"><li className="nx-wall-line nx-sum" data-of="due"><i aria-hidden />{SAYS.due}</li><li className="nx-wall-line nx-sum" data-of="able"><i aria-hidden />{SAYS.able}</li>{there.map((p) => <li key={p} data-part={p}><i aria-hidden />{PART[p].short}</li>)}</ul>
      </section>
      <ul className="nx-wall-next">
        {SAYS.week.map((name, k) => {
          const i = now + k;
          const mine = starts[i];
          if (now < 0 || !mine) return null;
          const lack = count(mine, (o) => lacks(board, o));
          return (
            <li key={name}>
              <h2>{name}</h2>
              <p><small>{named({ first: weeks[i]!.first!, last: weeks[i]!.last }, "week", format)}</small></p>
              <p><strong>{format.number(mine.length)}</strong> {mine.length === 1 ? "order starts" : "orders start"}</p>
              <p data-tone={mine.length ? (lack ? "danger" : "success") : undefined}>{!mine.length ? SAYS.nothing : !lack ? SAYS.fine : SAYS.lack(format.number(lack), lack === mine.length, mine.length === 1)}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type Head = [name: string, number?: boolean];
/** A list of a few rows over the whole page. The figure that they stand in order of has a bar behind it. */
const Table = ({ heads, foot, children }: { heads: Head[]; foot?: ReactNode; children: ReactNode }) => (
  <div className="nx-wall-list">
    <table className="hd-table hd-table-auto">
      <thead><tr>{heads.map(([name, number]) => <th key={name} scope="col" data-kind={number ? "number" : undefined}>{name}</th>)}</tr></thead>
      <tbody>{children}</tbody>
    </table>
    {foot && <p>{foot}</p>}
  </div>
);
const Meter = ({ n, of, part }: { n: number; of: number; part: Part }) => {
  const { format } = useHadi();
  return <span className="nx-wall-meter" data-part={part}><span aria-hidden><i style={{ inlineSize: `${(100 * n) / (of || 1)}%` }} /></span><b>{format.number(n)}</b></span>;
};

function Critical({ of }: { of: Overview }) {
  const { format } = useHadi();
  const { count: all, rows } = of.critical;
  if (!all) return <None>{SAYS.noCritical}</None>;
  const here = rows.slice(0, ROWS);
  return (
    <Table heads={[[SAYS.material], [SAYS.toDo], [SAYS.orders], [SAYS.needed, true]]} foot={all > here.length && SAYS.more(format.number(all - here.length), all - here.length === 1 ? MATERIALS.one : MATERIALS.other)}>
      {here.map((m) => {
        const [first] = urgent(m.actions);
        return (
          <tr key={keyOf(m)}>
            <th scope="row"><b>{m.code}</b><small>{m.name}</small></th>
            <td>{first && <Badge tone={TO_DO[first.kind].tone}>{TO_DO[first.kind].label}</Badge>}</td>
            <td><Meter n={m.orders} of={here[0]!.orders} part="short" /></td>
            <td data-kind="number" data-head={SAYS.needed}>{format.date(m.first)}</td>
          </tr>
        );
      })}
    </Table>
  );
}
function Late({ of }: { of: Overview }) {
  const { format } = useHadi();
  const { count: all, rows } = of.suppliers;
  if (!all) return <None>{SAYS.noLate}</None>;
  const here = rows.slice(0, ROWS);
  const most = Math.max(...here.map((s) => s.lines));
  return (
    <Table heads={[[SAYS.supplier], [SAYS.lines], [SAYS.oldest, true], [SAYS.wait, true]]} foot={all > here.length && SAYS.more(format.number(all - here.length), all - here.length === 1 ? SUPPLIERS.one : SUPPLIERS.other)}>
      {here.map((s) => (
        <tr key={s.key}>
          <th scope="row"><b>{nameOf(s)}</b><small>{whence(s.origin, s.country)}</small></th>
          <td data-head={SAYS.lines}><Meter n={s.lines} of={most} part="late" /></td>
          <td data-kind="number" data-head={SAYS.oldest}>{format.count(s.oldest, DAYS)}</td>
          <td data-kind="number" data-head={SAYS.wait}><b>{format.number(s.ordersForLate)}</b></td>
        </tr>
      ))}
    </Table>
  );
}
function Groups({ of }: { of: Overview }) {
  const { format } = useHadi();
  const groups = groupsOf(of.readiness);
  const bars = useRef<HTMLSpanElement>(null);
  const { w } = useRoom(bars, { w: 990, h: 64 }, groups.length);
  if (!groups.length) return <None>{SAYS.noOrders}</None>;
  const here = groups.toSorted((a, b) => b.all - a.all).slice(0, ROWS);
  const most = here[0]!.all;
  const there = PARTS.filter((p) => here.some((g) => g.parts[p]));
  /** A figure of 28 points, where its part of the bar has the room for it. */
  const fits = (n: number) => (n / most) * w > format.number(n).length * 17 + 12;
  return (
    <div className="nx-wall-groups">
      <ul>
        {here.map(({ name, all, parts }, i) => (
          <li key={name}>
            <h2>{name || GROUP.none}</h2>
            <span ref={i ? undefined : bars} className="nx-stack" style={{ inlineSize: `${(100 * all) / most}%` }} role="img" aria-label={there.map((p) => `${PART[p].label}: ${format.number(parts[p])}`).join(", ")}>{there.map((p) => parts[p] > 0 && <i key={p} data-part={p} style={{ flexGrow: parts[p] }}>{fits(parts[p]) && format.number(parts[p])}</i>)}</span>
            <p><b>{format.number(parts.ready)}</b> of {format.number(all)} ready</p>
          </li>
        ))}
      </ul>
      <ul className="nx-key">{there.map((p) => <li key={p} data-part={p}><i aria-hidden />{PART[p].label}</li>)}</ul>
      {groups.length > here.length && <p>{SAYS.more(format.number(groups.length - here.length), groups.length - here.length === 1 ? "product group" : "product groups")}</p>}
    </div>
  );
}
function Over({ of }: { of: Plans }) {
  const { format } = useHadi();
  const box = useRef<HTMLDivElement>(null);
  const { h } = useRoom(box, { w: 1200, h: 640 });
  const { plans, rows } = of;
  const last = plans.length - 1;
  const steps = useMemo(() => stepsOf(of), [of]);
  const fresh = rows.filter((r) => moveOf(r, last) === "new").sort((a, b) => (b.orders[last] ?? 0) - (a.orders[last] ?? 0));
  const [now, first] = [plans[last]!.short, plans[0]!.short];
  const n = format.number;
  return (
    <div className="nx-wall-over">
      <section>
        <p className="nx-wall-hero"><strong>{n(now)}</strong> <span>{STRIP.short(now === 1)}</span></p>
        <Than plans={plans} at={last} />
        <h2 data-part="short"><i aria-hidden />{SAYS.fresh}: {n(fresh.length)}</h2>
        {fresh.length ? <ul>{fresh.slice(0, 4).map((r) => <li key={keyOf(r)}><b>{r.code}</b><small>{r.name}</small></li>)}</ul> : <p>{SAYS.noFresh}</p>}
        <h2 data-part="ready"><i aria-hidden />{MOVE.solved.label}: {n(steps[last]!.solved)}</h2>
      </section>
      <section>
        <p className="nx-wall-says">{STRIP.trend(first, now, plans.length, n)}</p>
        <div ref={box} className="nx-wall-draw"><PlanSteps plans={plans} steps={steps} at={last} height={h} letters={26} /></div>
        <StepsKey />
      </section>
    </div>
  );
}
