/** What stands under the words of an answer: charts, files to take, what waits for a press, pages to open, messages to copy. */
import { FileSpreadsheet, FileText, PanelsTopLeft, Presentation } from "lucide-react";
import { Button, Link, Notice, Proposal, useHadi, type Format } from "hadi-ui";
import type { ReactElement } from "react";
import { useNavigate } from "react-router";
import { isOpen, to } from "./addresses";
import { beneath, figure, isWords } from "./ai";
import { takePaper, type Asked, type Did, type Drawn, type FileKind, type Shown } from "./api/ai";
import type { Asking } from "./ask";
import { openTable, useAct } from "./hooks";
import { CopyText } from "./parts";
import { Plot, type Look } from "./Plot";
import { RunCard } from "./run/RunCard";
import { isOn } from "./switches";
import { FILE, SHOWS } from "./words/ai";

type Of<What extends Shown["what"]> = Extract<Shown, { what: What }>;

export function Beneath({ of, all, revision, onPress }: { of: Asked; all: ReturnType<typeof beneath>; /** Of the plan in use. */ revision?: number; onPress: Asking["press"] }) {
  return all.map(({ symbol, of: x }) => {
    if (!("what" in x)) return <Drawing key={symbol} of={x} />;
    if (x.what === "paper") return <PaperCard key={symbol} of={x} />;
    if (x.what === "page") return <PageCard key={symbol} of={x} />;
    if (x.what === "message") return <Letter key={symbol} of={x} />;
    if (x.what === "run") return <RunCard key={symbol} of={of} symbol={symbol} run={x} revision={revision} />;
    if (x.what === "step") return null; // it stands with its sentence (AskReply.tsx)
    return <Asks key={symbol} of={x} did={of.did[symbol]} onPress={(yes) => onPress(of.key, symbol, yes)} />;
  });
}

const labelOf = (x: Drawn, label: Drawn["labels"][number], format: Format) =>
  label === null ? "—" : isWords(label, x.labelKind) ? String(label) : x.labelKind === "month" ? format.monthShort(String(label)) : figure({ value: label, kind: x.labelKind, unit: "" }, format);

function Drawing({ of }: { of: Drawn }) {
  const { format } = useHadi();
  // Where two would have one colour, or one has no meaning, none goes by it: as in the files (backend/ai/looks.py).
  const looks = of.series.map((s) => s.look);
  const means = looks.length === 1 || new Set(looks).size === looks.length;
  const look = (i: number): Look => (means && looks.every(Boolean) && looks[i]) || (`plain${i % 6}` as Look);
  return (
    <Plot
      title={of.title}
      unit={of.unit}
      names={of.labelKind === "text"}
      labels={of.labels.map((l) => labelOf(of, l, format))}
      series={of.series.map(({ name, values }, i) => ({ name, values, look: look(i), looks: of.looks ?? undefined, as: of.kind === "line" ? "line" : "bar", stack: of.kind === "stacked" ? "all" : undefined, alarm: look(i) === "rest" }))}
      note={of.about}
    />
  );
}

const ICON: Record<FileKind, ReactElement> = { excel: <FileSpreadsheet />, pdf: <FileText />, powerpoint: <Presentation /> };

/** One button for each kind of file that was made. */
export function TakeFiles({ paper, files, title }: { paper: string; files: FileKind[]; title: string }) {
  const { busy, fault, act } = useAct();
  return (
    <span className="nx-files">
      {files.map((kind) => (
        <Button key={kind} icon={ICON[kind]} aria-label={SHOWS.take(title, FILE[kind])} busy={busy} onClick={() => void act(() => takePaper(paper, kind))}>{FILE[kind]}</Button>
      ))}
      {fault && <span role="alert" className="hd-error">{fault}</span>}
    </span>
  );
}

function PaperCard({ of }: { of: Of<"paper"> }) {
  const { format } = useHadi();
  return (
    <section className="nx-shown" aria-label={of.title}>
      <strong dir="auto">{of.title}</strong>
      <span className="hd-note" dir="auto">{of.parts.join(" · ")}</span>
      <span className="hd-note">{SHOWS.rows(of.rows, format)}</span>
      <TakeFiles paper={of.paper} files={of.files} title={of.title} />
    </section>
  );
}

function PageCard({ of }: { of: Of<"page"> }) {
  const go = useNavigate();
  const open = () => {
    openTable({ page: of.page, table: of.page, id: 0, state: of.state });
    void go({ pathname: to.kept(of.page), search: String(new URLSearchParams(of.state.at)) });
  };
  return (
    <section className="nx-shown" aria-label={of.title}>
      <strong dir="auto">{of.title}</strong>
      {of.left.length > 0 && <Notice tone="warning">{SHOWS.left(of.left)}</Notice>}
      <span className="nx-files"><Button icon={<PanelsTopLeft />} onClick={open}>{SHOWS.open}</Button></span>
    </section>
  );
}

const Letter = ({ of }: { of: Of<"message"> }) => (
  <section className="nx-shown" aria-label={of.title || SHOWS.message}>
    {of.title && <strong dir="auto">{of.title}</strong>}
    <span className="hd-note">{SHOWS.notSent(of.to)}</span>
    <div dir="auto"><CopyText text={of.text} label={SHOWS.copy} done={SHOWS.copied} /></div>
  </section>
);

/** Under the sentence of the first step: the way to it. */
export function FirstStep({ of }: { of: Of<"step"> }) {
  const go = useNavigate();
  const { open } = of;
  const rescue = of.rescue && isOn("rescue") ? to.orders({ view: "all", open: of.rescue, part: "rescue" }) : "";
  const ways = [
    ...(open ? [{ says: SHOWS.step[open.kind === "material" ? open.do : open.kind], href: open.kind === "supplier" ? to.supplier(open.key, open.months) : open.kind === "order" ? to.order(open.key) : to.procurement({ open: open.key, months: open.months }) }] : []),
    ...(rescue ? [{ says: SHOWS.step.rescue, href: rescue }] : []),
  ].filter((w) => isOpen(w.href));
  return ways.length > 0 && (
    <span className="nx-files" role="group" aria-label={of.title}>
      {ways.map((w, i) => <Button key={w.href} variant={i ? "plain" : "main"} onClick={() => void go(w.href)}>{w.says}</Button>)}
    </span>
  );
}

function Asks({ of, did, onPress }: { of: Of<"proposal">; did: Did | undefined; onPress: (yes: boolean) => Promise<void> }) {
  const { busy, fault, act } = useAct();
  return (
    <Proposal
      title={`${SHOWS.act[of.act].is}: ${of.title}`}
      changes={of.says.map(({ field, after }) => ({ field, after: <span dir="auto">{after}</span> }))}
      state={did ? (did.no ? "discarded" : "done") : busy ? "busy" : fault ? "failed" : "waiting"}
      applyLabel={SHOWS.act[of.act].press}
      onApply={() => void act(() => onPress(true))}
      onDiscard={() => void act(() => onPress(false))}
      result={did ? !did.no && <Made did={did} /> : fault}
    />
  );
}
const Made = ({ did }: { did: Did }) => {
  if (did.task) return <Link className="hd-link" href={to.tasks({ open: did.task })}>{SHOWS.task}</Link>;
  if (did.regular) return <Link className="hd-link" href={to.mine()}>{SHOWS.regular}</Link>;
  if (did.list) return <Link className="hd-link" href={to.settings()}>{SHOWS.list}</Link>;
  return SHOWS.view(did.view ?? "");
};
