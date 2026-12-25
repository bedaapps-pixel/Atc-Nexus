/** Material Explorer as a map (T141): a row for each material, a column for each period, and red where something is missing. The rows and their order are those of the list, and every figure is a balance the list has too. */
import { Button, useHadi, useMedia, type Format } from "hadi-ui";
import { useCallback, useMemo } from "react";
import { to } from "../addresses";
import type { ApiError } from "../api/call";
import { keyOf, materialPeriods, type By, type Figures, type PeriodRow, type Span } from "../api/materials";
import { DateRows, over } from "../DateRows";
import { evenly, levelOf } from "../dates";
import { useLoad } from "../hooks";
import { useNearer } from "../nearer";
import { inList, quantity } from "../quantity";
import { written } from "../sight";
import { CONDITION, HANGS } from "../words";
import { MAP, MAP_LEGEND } from "../words/dates";
import { NO_DATE_MEANS } from "../words/periods";
import { keyIn, named } from "./periods";

export type MapRow = Figures & Partial<Pick<PeriodRow, "carried" | "missed">>;
export interface MapProps {
  revision: number;
  by: By;
  months: string[];
  periods: (Span | { first: string; last?: undefined })[];
  /** Which part of the months is in sight, as the address has it. */
  near: { said: string; say: (sight: string | null) => void };
  rows: MapRow[];
  openKey?: string | null;
  onOpen: (key: string, part?: string) => void;
  onStop: (e: ApiError) => void;
}
/** From so many px on a figure stands in its square. */
const [NARROW, WIDE] = [30, 70];
/** The steps of the list: it has no days. */
const CUTS: By[] = ["half", "week"];

export function MaterialsMap({ revision, by: whole, months, periods: all, near: kept, rows, openKey, onOpen, onStop }: MapProps) {
  const { format } = useHadi();
  const phone = useMedia("(max-width: 640px)");
  const near = useNearer({ first: months[0]!, months: months.length, by: whole }, { kept, cuts: CUTS });
  const part = near.path.length > 1 ? near.now : null;
  const load = useLoad(part && `${revision} ${written(part)}`, () => materialPeriods(revision, part!.months, { from: part!.first.slice(0, 7), by: part!.by }), onStop);
  // Until the figures of a step are there, those of the whole stay.
  const got = part && load.data && !load.old ? load.data : null;
  const [by, periods] = got && part ? [part.by, got.periods as MapProps["periods"]] : [whole, all];
  const closer = useMemo(() => got && new Map(got.rows.map((r) => [r.n, r])), [got]);
  /** What the orders before these periods asked for, so that a colour means the same at every step. */
  const skipped = got ? all.filter((t) => t.first < periods[0]!.first).length : 0;
  const figures = useCallback((r: MapRow) => (closer ? closer.get(r.n) : r), [closer]);

  const axis = useMemo(() => evenly(periods, format), [periods, format]);
  const many = phone || periods.length > 13;
  const least = many ? NARROW : WIDE;
  const levels = useCallback((r: MapRow) => {
    const f = figures(r);
    return periods.map((_, i) => (f ? levelOf(f, i, sum(r.demand.slice(0, skipped))) : "unknown"));
  }, [figures, periods, skipped]);
  const short = useMemo(() => {
    const count = periods.map(() => 0);
    for (const r of rows) for (const [i, l] of levels(r).entries()) if (l.startsWith("less")) count[i]!++;
    return count;
  }, [rows, levels, periods]);
  const most = Math.max(1, ...short);

  const draw = useCallback((r: MapRow) => {
    const f = figures(r);
    const of = levels(r);
    return {
      name: <><strong className="nx-one">{r.code}</strong><span className="hd-sr">, </span><small className="nx-one">{r.conditions.includes("excluded") ? `${CONDITION.excluded.label}, ${r.name}` : r.name}</small></>,
      dates: periods.map((t, i) => (
        <span key={keyIn(t)} role="gridcell" className="nx-square" data-month={t.first.endsWith("-01") && t.last !== null || undefined} style={over(axis.cuts[i]!)}>
          <button type="button" data-stop data-mark={i} data-level={of[i]} tabIndex={-1} aria-label={`${many ? "" : `${inList(f?.balances[i])}. `}${named(t, by, format, true)}: ${f ? inWords(f, i, r.uom) : "—"}`}>
            {!many && <span>{inList(f?.balances[i])}</span>}
            {!!f?.incoming[i] && <i />}
          </button>
        </span>
      )),
    };
  }, [figures, levels, periods, axis, by, many, format]);
  return (
    <>
      {load.error && !load.busy && <p className="nx-dates-fault" role="alert">{MAP.unread} {load.error.message} <Button onClick={load.again}>{MAP.again}</Button></p>}
      <DateRows
        label="Materials over dates" rows={rows} rowKey={keyOf} axis={axis} near={whole === "week" ? undefined : near} least={least} high={phone ? 48 : 40}
        sides={{ names: phone ? 116 : 236 }} heads={{ names: phone ? "Material" : "Code, description" }}
        named={(i) => `${named(periods[i]!, by, format, true)}, ${MAP.short}: ${short[i]}`}
        under={(i) => <span className="nx-dates-short" title={`${MAP.short}: ${short[i]}`}><i style={{ blockSize: `${Math.round((short[i]! / most) * 20)}px` }} /><b>{short[i]}</b></span>}
        draw={draw} tell={(r, mark) => <Told r={r} f={figures(r)} at={mark === "" ? null : Number(mark)} periods={periods} by={by} format={format} />}
        openKey={openKey} leads={to.material}
        // A press opens what makes the balance. In a finer cut than that of the page its name says which.
        onOpen={(r, mark) => onOpen(keyOf(r), mark === "" ? undefined : `balance:${keyIn(periods[Number(mark)]!)}${by === whole ? "" : `:${by}`}`)}
      />
    </>
  );
}
const sum = (of: (number | null)[]) => of.reduce<number>((all, q) => all + (q ?? 0), 0);
function inWords(f: MapRow, i: number, uom: string): string {
  const missed = (f.balances[i] ?? -1) >= 0 ? f.missed?.[i] : null;
  return [`${MAP.balance} ${quantity(f.balances[i])} ${uom}`, missed && MAP.dip(`${quantity(missed.qty)} ${uom}`, missed.day), !!f.incoming[i] && `${MAP.incoming} ${quantity(f.incoming[i])}`].filter(Boolean).join(", ");
}
function Told({ r, f, at, periods, by, format }: { r: MapRow; f?: MapRow; at: number | null; periods: MapProps["periods"]; by: By; format: Format }) {
  if (at === null || !f) return <><b>{r.code}</b><span>{r.name}</span><span>{r.shortFrom ? MAP.from(format.month(r.shortFrom)) : CONDITION[r.conditions[0] ?? "enough"].label}</span></>;
  const t = periods[at]!;
  const missed = (f.balances[at] ?? -1) >= 0 ? f.missed?.[at] : null;
  const lines = [[MAP.demand, f.demand[at]], [MAP.incoming, f.incoming[at]], [MAP.balance, f.balances[at]]] as const;
  return (
    <>
      <b>{r.code}, {named(t, by, format, true)}</b>
      {lines.map(([label, q]) => <span key={label} className="nx-tip-figure"><span>{label}</span><b>{quantity(q)}{q == null ? "" : ` ${r.uom}`}</b></span>)}
      {missed && <span>{MAP.dip(`${quantity(missed.qty)} ${r.uom}`, format.dateShort(missed.day))}</span>}
      {f.hangs[at] && <span>{HANGS.means}.</span>}
      {t.last === null && <span>{NO_DATE_MEANS}</span>}
    </>
  );
}

export const MapLegend = () => (
  <ul className="hd-legend nx-dates-legend">
    {MAP_LEGEND.map((l) => <li key={l.level}><i className="nx-sign" data-level={l.level} aria-hidden />{l.label}</li>)}
  </ul>
);
