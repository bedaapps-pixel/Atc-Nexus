/**
 * What a person had Ask AI put on a report (T152): the strip that says so, with the way back, the figures and charts over
 * the table, and what its colours mean. No figure is worked out here: the server gives each of the rows that are on
 * the page (backend/ai/report_look.py). `data-shows` is where Ask AI points once a step is done (run/page.ts).
 * And what a Super Admin does with it for everyone (T153): a press of their own, which no step of Ask AI makes.
 */
import { Archive, ArchiveRestore, RotateCcw, Sparkles, Undo2, User, Users } from "lucide-react";
import { Button, Empty, Failed, Loading, Notice, useConfirm, useHadi, type Format } from "hadi-ui";
import { useRef, useState, type ReactNode } from "react";
import type { ApiError } from "../api/call";
import { over, type ForAll, type Look, type MyReports, type Over, type OverChart, type OverFigure, type Report, type ReportListed, type Tone, type Which } from "../api/reports";
import { chartOf, cutOf, kindsOf, said } from "../cards";
import { Charted, hasLegend, Legend } from "../Charted";
import { useAct, useLoad, useWhileSeen } from "../hooks";
import { asEveryoneHasIt, asNexusHasIt, backOnList, doForEveryone, hears, isBuilt, undoIt } from "../my-reports";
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

/** The reports that were built, as the list has those of Nexus. */
export const builtOf = (mine: MyReports): ReportListed[] => mine.built.map(({ id, name, one, page, own }) => ({ id, name, one, page, whom: own ? MY.you : MY.all, rows: null, long: false, views: [] }));

interface MyStripProps {
  id: string;
  /** As this person calls it. */
  name: string;
  mine: MyReports;
  /** How it is set up. Left out: it is as Nexus has it, or not there yet. */
  look?: Look;
  /** A Super Admin: what they press for everyone is asked for once more. */
  forAll: boolean;
  onStop: (e: ApiError) => void;
}
/** Nothing on a report that is as Nexus has it. */
export function MyStrip({ id, name, mine, look, forAll, onStop }: MyStripProps) {
  const { format } = useHadi();
  const { busy, fault, act } = useAct(onStop);
  /** `Original` was pressed just now, here or, as the server then says, in another window: the way back from it stays in sight. */
  const [plain, setPlain] = useState("");
  const [confirm, dialog] = useConfirm();
  const undoes = mine.undo[id];
  const built = isBuilt(id);
  const all = mine.everyone[id];
  const own = mine.changed.includes(id) || mine.built.some((b) => b.id === id && b.own);
  const off = mine.removed.includes(id);

  const undo = undoes && <Button key="undo" variant="quiet" icon={<Undo2 />} title={MY.undoes(undoes)} busy={busy} onClick={() => void act(() => undoIt(id), () => setPlain(""))}>{MY.undo}</Button>;
  const original = !built && <Button key="original" variant="quiet" icon={<RotateCcw />} title={MY.originalMeans} busy={busy} onClick={() => void act(() => asNexusHasIt(id), () => setPlain(id))}>{MY.original}</Button>;
  const theirs = all?.own && <Button key="theirs" variant="quiet" icon={<Users />} title={MY.asAllMeans(all.who)} busy={busy} onClick={() => void act(() => asEveryoneHasIt(id), () => setPlain(""))}>{MY.asAll}</Button>;
  const asks = async (how: ForAll) => {
    const { title, means, yes, no } = MY.sure[how];
    const body = <>{how === "show" && look && <p>{MY.sees(name, saidOf(look, format))}</p>}<p>{means(built)}</p></>;
    if (await confirm({ title: title(name), body, confirm: yes, cancel: no })) void act(() => doForEveryone(how, id), () => setPlain(""));
  };
  const presses = (how: ForAll, icon: ReactNode, says: string) => forAll && <Button key={how} variant={how === "show" ? "plain" : "quiet"} icon={icon} busy={busy} onClick={() => void asks(how)}>{says}</Button>;
  const show = presses("show", <Users />, MY.forAll);
  const onlyMe = presses("only-me", <User />, MY.onlyMe);
  const takeOff = presses("remove", <Archive />, MY.offAll);

  const backAll = presses("back", <Users />, MY.backAll);

  const strip = (): ReactNode => {
    if (off) {
      const forEverybody = mine.offAll.includes(id);
      return (
        <Strip sign={<ArchiveRestore aria-hidden />} says={forEverybody ? MY.offForAll : MY.off} means={MY.offMeans} fault={fault}>
          {forEverybody ? backAll : (all ?? !built) && takeOff}
          <Button icon={<ArchiveRestore />} busy={busy} onClick={() => void act(() => backOnList(id))}>{MY.back}</Button>
        </Strip>
      );
    }
    if (own) return <Strip sign={<Sparkles aria-hidden />} says={built ? MY.yours : MY.changed} means={all ? MY.instead(all.who) : built ? MY.builtMeans : MY.only} fault={fault}>{undo}{theirs}{original}{show}</Strip>;
    if (all && !all.own) return <Strip sign={<Users aria-hidden />} says={MY.setUp(all.who, format.date(all.at))} means={built ? MY.builtMeans : MY.setUpMeans} fault={fault}>{undo}{original}{onlyMe}{mine.offAll.includes(id) ? backAll : takeOff}</Strip>;
    if (all) return <Strip sign={<RotateCcw aria-hidden />} says={MY.nexus} means={MY.instead(all.who)} fault={fault}>{undo}{theirs}</Strip>;
    if (forAll && mine.offAll.includes(id)) return <Strip sign={<Archive aria-hidden />} says={MY.offForAll} means={MY.kept} fault={fault}>{backAll}</Strip>;
    if ((plain === id || fault) && undo) return <Strip sign={<RotateCcw aria-hidden />} says={MY.nexus} means={MY.nexusMeans} fault={fault}>{undo}</Strip>;
    return fault && <Notice tone="danger">{fault}</Notice>;
  };
  return <>{strip()}{dialog}</>;
}

/** What of a report is set up otherwise than Nexus has it, for whoever is to show it to everybody. */
function saidOf({ over, later, rules, bars, only, sorted }: Look, format: Format): string[] {
  const { figures, charts } = later ?? over;
  const many = Object.keys(bars).length;
  return [
    figures.length && format.count(figures.length, MY.nouns.figure),
    charts.length && format.count(charts.length, MY.nouns.chart),
    ...rules.map((r) => r.says),
    many && format.count(many, MY.nouns.bars),
    only && MY.shows(only),
    sorted && MY.sorted(sorted),
  ].filter((x) => typeof x === "string" && x !== "") as string[];
}

export interface TopsProps {
  of: Report;
  look: Look;
  months: Months;
  end?: string;
  /** Those that the search and the filters leave, or how a long report asks for its rows. Left out: all of them, whose figures came with the report. */
  rows?: Which;
  /** What says that they are other rows, or that the report is set up in another way. */
  asks: string;
  onStop: (e: ApiError) => void;
}
/** Before anything of a long report is worked out, its place is there. */
const waiting = ({ figures, charts }: NonNullable<Look["later"]>): Over => ({
  figures: figures.map((f) => ({ ...f, kind: "number", values: [{ value: null, unit: "" }], more: 0 })),
  charts: charts.map((c) => ({ ...c, empty: true })),
});
/** Over the table, of the very rows that are in it. What was there stays, dimmed, until those of other choices are here. */
export function Tops({ of, look, months, end, rows, asks, onStop }: TopsProps) {
  const answer = useLoad(rows ? `${of.id} ${of.revision} ${months} ${end ?? ""} ${asks}` : null, (signal) => hears(over(of, months, end, rows!, signal)), onStop);
  // What was asked for just before is still being counted.
  const waits = !!rows && answer.error?.code === "wait";
  const { busy, old } = rows ? { busy: answer.busy || waits, old: answer.old || !answer.data } : { busy: false, old: false };
  useWhileSeen(() => { if (!answer.busy) answer.again(); }, waits ? 1500 : null);
  const failed = !!rows && old && !busy && !waits && answer.error;
  /** A long one has nothing to show in their place yet. */
  const blank = !!rows && !answer.data && !!look.later;
  const { figures, charts } = (rows && answer.data) || (look.later ? waiting(look.later) : look.over);
  return (
    <section className="nx-tops" aria-label={MY.over} aria-busy={busy} tabIndex={charts.length > 1 ? 0 : undefined} data-old={(old && !failed) || undefined} data-alone={!charts.length || undefined}>
      {figures.length > 0 && (
        <dl className="nx-tops-figures nx-over-box" data-many={figures.length} aria-busy={busy}>
          {figures.map((f) => <div key={f.id} data-shows={`item:${f.id}`}><dt>{f.title}{f.from && <small className="hd-note">{fromOf(f)}</small>}</dt><dd>{failed ? "—" : blank ? <Loading rows={2} /> : <FigureOf of={f} />}</dd></div>)}
          {failed && !charts.length && <p role="alert">{MY.overFailed}. <Button variant="quiet" onClick={answer.again}>{MINE.again}</Button></p>}
        </dl>
      )}
      {charts.map((c) => (
        <section key={c.id} className="nx-over-box nx-card" data-shows={`item:${c.id}`} aria-label={c.title} aria-busy={busy}>
          {failed ? <><Titled title={c.title} /><Failed title={MY.overFailed} onRetry={answer.again}>{failed.message}</Failed></>
            : blank ? <><Titled title={c.title} about={aboutOf(c)} /><Loading rows={2} /></>
            : <ChartOf of={c} noun={c.from ? MY.nouns.row.other : of.noun.other} late={of.id === "late" || c.from === LATE} />}
        </section>
      ))}
    </section>
  );
}

/** Whose rows it counts, where they are not those under it, and which choices of the page say nothing of those. */
const fromOf = ({ from, apart }: Pick<OverFigure, "from" | "apart">) => [from && MY.from(from), apart && MY.apart(apart)].filter(Boolean).join(". ");
/** The report whose rows are late, as the server calls it below a chart that counts them. */
const LATE = "Overdue incoming";
const aboutOf = (of: Pick<OverChart, "from" | "apart" | "about">) => [fromOf(of), of.about].filter(Boolean).join(" · ");

const Titled = ({ title, about }: { title: string; about?: string }) => <header><div><h2 title={title}><span dir="auto">{title}</span></h2>{about && <span className="hd-note" title={about}>{about}</span>}</div></header>;

/** `late`: what is counted is late, so it has the colour of that as on the first page. */
function ChartOf({ of: shown, noun, late }: { of: OverChart; noun: string; late: boolean }) {
  const { format } = useHadi();
  const { title, kind } = shown;
  if ("refused" in shown) return <><Titled title={title} about={aboutOf(shown)} /><Empty title={shown.refused} /></>;
  if ("empty" in shown) return <><Titled title={title} about={aboutOf(shown)} /><Empty title={MY.empty} /></>;
  const whole = chartOf(shown.chart, noun, format);
  const chart = late && whole.series.length === 1 && !whole.series[0]!.looks ? { ...whole, series: whole.series.map((s) => ({ ...s, look: "unsure" as const })) } : whole;
  const kinds = kindsOf(chart);
  const as = kinds.includes(kind) ? kind : kinds[0]!;
  const { without } = shown.chart;
  return (
    <>
      <Titled title={title} about={[cutOf(shown.chart, aboutOf(shown), format), without && CARD.without(format.number(without))].filter(Boolean).join(" · ")} />
      <div className="nx-card-body"><Charted of={chart} kind={as} title={title} /></div>
      {hasLegend(chart, as) && <footer><Legend of={chart} /></footer>}
    </>
  );
}

/** Quantities of several units stand each by itself. */
function FigureOf({ of }: { of: OverFigure }) {
  const { format } = useHadi();
  if ("refused" in of) return <span title={of.refused}>— <small>{of.refused}</small></span>;
  const long = of.values.length > 1 || said(of.values[0]!.value, of.kind, format).length > 7;
  return (
    <span title={of.about || undefined} data-long={long || undefined}>
      {of.values.map(({ value, unit }) => <span key={unit}><strong>{said(value, of.kind, format)}</strong>{unit && <> <small>{unit}</small></>}</span>)}
      {of.more > 0 && <small>{MY.more(format.number(of.more), of.more === 1)}</small>}
      {!!of.without && <small>{CARD.without(format.number(of.without))}</small>}
    </span>
  );
}

/** What the colours mean, which rows are here and how they follow each other, in words. `rows`: how many are here. */
export const Said = ({ look: { rules, only, sorted, first }, grouped, rows }: { look: Look; grouped: boolean; rows: number }) => {
  const { format } = useHadi();
  return rules.length || only || sorted || first ? (
    <p className="nx-look-says" role="note" aria-label={MY.said}>
      {rules.map((r) => <span key={r.id} data-shows={`item:${r.id}`}><i data-tint={TINT[r.tone]} aria-hidden />{r.says}</span>)}
      {only && <span data-shows="only">{MY.shows(only)}</span>}
      {sorted && <span data-shows="sorted">{(grouped ? MY.sortedUnder : MY.sorted)(sorted)}</span>}
      {first && <b>{MY.first(format.number(rows), format.number(first))}</b>}
    </p>
  ) : null;
};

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
