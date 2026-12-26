/**
 * What a person had Ask AI put on a report (T152): the strip that says so, with the way back, the figures and charts over
 * the table, and what its colours mean. No figure is worked out here: the server gives each of the rows that are on
 * the page (backend/ai/report_look.py). `data-shows` is where Ask AI points once a step is done (run/page.ts).
 */
import { ArchiveRestore, RotateCcw, Sparkles, Undo2 } from "lucide-react";
import { Button, Empty, Failed, Loading, Notice, useHadi } from "hadi-ui";
import { useRef, useState, type ReactNode } from "react";
import type { ApiError } from "../api/call";
import { over, type Look, type MyReports, type OverChart, type OverFigure, type Report, type ReportRow, type Tone } from "../api/reports";
import { chartOf, cutOf, kindsOf, said } from "../cards";
import { Charted, hasLegend, Legend } from "../Charted";
import { dims, useAct, useLoad } from "../hooks";
import { asNexusHasIt, backOnList, undoIt } from "../my-reports";
import type { Months } from "../range";
import { CARD, MINE } from "../words/dashboard";
import { MY } from "../words/reports";
import "../report-look.css";

/** The colours of the library that these stand for. */
export const TINT: Record<Tone, "danger" | "warning" | "success"> = { red: "danger", amber: "warning", green: "success" };

/** A line over a page: what was done to it, and what can be done about that. */
export function Strip({ sign, says, means, children, fault }: { sign: ReactNode; says: string; means: string; children: ReactNode; fault: string }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <>
      <div
        ref={box}
        className="nx-mystrip"
        role="group"
        aria-label={says}
        tabIndex={-1}
        // The button can go with what it did, and the focus would be nowhere.
        onClick={() => setTimeout(() => { if (document.activeElement === document.body) box.current?.focus({ preventScroll: true }); }, 300)}
      >
        {sign}
        <span role="status"><b>{says}</b><span className="hd-note">{means}</span></span>
        <span className="hd-end">{children}</span>
      </div>
      {fault && <Notice tone="danger">{fault}</Notice>}
    </>
  );
}

/** Nothing on a report that is as Nexus has it. */
export function MyStrip({ id, mine, onStop }: { id: string; mine: MyReports; onStop: (e: ApiError) => void }) {
  const { busy, fault, act } = useAct(onStop);
  /** `Original` was pressed just now, here or, as the server then says, in another window: the way back from it stays in sight. */
  const [plain, setPlain] = useState("");
  const undoes = mine.undo[id];
  const undo = undoes && <Button variant="quiet" icon={<Undo2 />} title={MY.undoes(undoes)} busy={busy} onClick={() => void act(() => undoIt(id), () => setPlain(""))}>{MY.undo}</Button>;
  if (mine.removed.includes(id)) {
    return <Strip sign={<ArchiveRestore aria-hidden />} says={MY.off} means={MY.offMeans} fault={fault}><Button icon={<ArchiveRestore />} busy={busy} onClick={() => void act(() => backOnList(id))}>{MY.back}</Button></Strip>;
  }
  if (mine.changed.includes(id)) {
    return (
      <Strip sign={<Sparkles aria-hidden />} says={MY.changed} means={MY.only} fault={fault}>
        {undo}
        <Button variant="quiet" icon={<RotateCcw />} title={MY.originalMeans} busy={busy} onClick={() => void act(() => asNexusHasIt(id), () => setPlain(id))}>{MY.original}</Button>
      </Strip>
    );
  }
  if ((plain === id || fault) && undo) return <Strip sign={<RotateCcw aria-hidden />} says={MY.nexus} means={MY.nexusMeans} fault={fault}>{undo}</Strip>;
  return fault && <Notice tone="danger">{fault}</Notice>;
}

export interface TopsProps {
  of: Report;
  look: Look;
  months: Months;
  end?: string;
  /** Those that the search and the filters leave. Left out: all of them. */
  rows?: ReportRow["key"][];
  /** What says that they are other rows, or that the report is set up in another way. */
  asks: string;
  onStop: (e: ApiError) => void;
}
/** Over the table, of the very rows that are in it. What was there stays, dimmed, until those of other choices are here. */
export function Tops({ of, look, months, end, rows, asks, onStop }: TopsProps) {
  const key = `${of.id} ${of.revision} ${months} ${end ?? ""} ${asks}`;
  const answer = useLoad(key, (signal) => over(of, months, end, rows, signal), onStop);
  const { data, error, busy, again } = answer;
  const failed = !!error && !busy;
  const figures = look.figures.map((f) => data?.figures.find((x) => x.id === f.id) ?? f);
  const charts = look.charts.map((c) => ({ ...c, shown: data?.charts.find((x) => x.id === c.id) }));
  const old = dims(answer) || undefined;
  return (
    <section className="nx-tops" aria-label={MY.over} aria-busy={busy} tabIndex={charts.length > 1 ? 0 : undefined} data-old={old} data-alone={!charts.length || undefined}>
      {figures.length > 0 && (
        <dl className="nx-tops-figures nx-over-box" data-many={figures.length} aria-busy={busy}>
          {figures.map((f) => <div key={f.id} data-shows={`item:${f.id}`}><dt>{f.title}</dt><dd>{"about" in f && !(failed && old) ? <FigureOf of={f as OverFigure} /> : failed ? "—" : <span className="hd-loading" aria-hidden>…</span>}</dd></div>)}
          {failed && !charts.length && <p role="alert">{MY.overFailed}. <Button variant="quiet" onClick={again}>{MINE.again}</Button></p>}
        </dl>
      )}
      {charts.map((c) => (
        <section key={c.id} className="nx-over-box nx-card" data-shows={`item:${c.id}`} aria-label={c.title} aria-busy={busy}>
          {failed && (old || !c.shown) ? <><Titled title={c.title} /><Failed title={MY.overFailed} onRetry={again}>{error.message}</Failed></> : <ChartOf title={c.title} kind={c.kind} shown={c.shown} noun={of.noun.other} late={of.id === "late"} />}
        </section>
      ))}
    </section>
  );
}

const Titled = ({ title, about }: { title: string; about?: string }) => <header><div><h2 title={title}><span dir="auto">{title}</span></h2>{about && <span className="hd-note" title={about}>{about}</span>}</div></header>;

/** `late`: what is counted is late, so it has the colour of that as on the first page. */
function ChartOf({ title, kind, shown, noun, late }: { title: string; kind: Look["charts"][number]["kind"]; shown: OverChart | undefined; noun: string; late: boolean }) {
  const { format } = useHadi();
  if (!shown) return <><Titled title={title} /><div className="nx-card-body"><Loading rows={3} /></div></>;
  if ("refused" in shown) return <><Titled title={title} about={shown.about} /><Empty title={shown.refused} /></>;
  if ("empty" in shown) return <><Titled title={title} about={shown.about} /><Empty title={MY.empty} /></>;
  const whole = chartOf(shown.chart, noun, format);
  const chart = late && whole.series.length === 1 && !whole.series[0]!.looks ? { ...whole, series: whole.series.map((s) => ({ ...s, look: "unsure" as const })) } : whole;
  const kinds = kindsOf(chart);
  const as = kinds.includes(kind) ? kind : kinds[0]!;
  const { without } = shown.chart;
  return (
    <>
      <Titled title={title} about={[cutOf(shown.chart, shown.about, format), without && CARD.without(format.number(without))].filter(Boolean).join(" · ")} />
      <div className="nx-card-body"><Charted of={chart} kind={as} title={title} /></div>
      {hasLegend(chart, as) && <footer><Legend of={chart} /></footer>}
    </>
  );
}

/** Quantities of several units stand each by itself. */
function FigureOf({ of }: { of: OverFigure }) {
  const { format } = useHadi();
  if ("refused" in of) return <span className="nx-tops-refused" title={of.refused}>— <small>{of.refused}</small></span>;
  const long = of.values.length > 1 || said(of.values[0]!.value, of.kind, format).length > 7;
  return (
    <span title={of.about || undefined} data-long={long || undefined}>
      {of.values.map(({ value, unit }) => <span key={unit}><strong>{said(value, of.kind, format)}</strong>{unit && <> <small>{unit}</small></>}</span>)}
      {of.more > 0 && <small>{MY.more(format.number(of.more))}</small>}
      {!!of.without && <small>{CARD.without(format.number(of.without))}</small>}
    </span>
  );
}

/** What the colours mean, which rows are here and how they follow each other, in words. */
export const Said = ({ look: { rules, only, sorted }, grouped }: { look: Look; grouped: boolean }) =>
  rules.length || only || sorted ? (
    <p className="nx-look-says" role="note" aria-label={MY.said}>
      {rules.map((r) => <span key={r.id} data-shows={`item:${r.id}`}><i data-tint={TINT[r.tone]} aria-hidden />{r.says}</span>)}
      {only && <span data-shows="only">{MY.shows(only)}</span>}
      {sorted && <span data-shows="sorted">{(grouped ? MY.sortedUnder : MY.sorted)(sorted)}</span>}
    </p>
  ) : null;

/** The number of a cell with a bar before it: how much of the largest one in this unit it is. */
export function Barred({ value, most, tint, children }: { value: unknown; most: number | undefined; tint?: string; children: ReactNode }) {
  const share = typeof value === "number" && most ? Math.max(0, Math.min(1, value / most)) : 0;
  return (
    <span className="nx-barred" data-tint={tint}>
      <span className="nx-barred-track" aria-hidden><i style={{ inlineSize: `${100 * share}%` }} /></span>
      {children}
    </span>
  );
}
