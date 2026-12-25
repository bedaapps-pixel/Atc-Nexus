import { Assistant, Chart, useHadi, type Format, type Turn } from "hadi-ui";
import { useState } from "react";
import { useLocation } from "react-router";
import { drawn, figure, filled, isOpen, placeOf, question, sourceOf } from "./ai";
import type { Asked, Drawn } from "./api/ai";
import type { Asking } from "./ask";
import { AI, FIRST, OTHER_PAGES, WHY } from "./words/ai";
import { PAGE } from "./words/menu";

const labelOf = (x: Drawn, label: Drawn["labels"][number], format: Format) =>
  label === null ? "—" : x.labelKind === "month" ? format.monthShort(String(label).length === 7 ? `${label}-01` : String(label)) : figure({ value: label, kind: x.labelKind, unit: "" }, format);

const Drawings = ({ all }: { all: Drawn[] }) => {
  const { format } = useHadi();
  return all.map((x, i) => (
    <Chart key={i} title={x.title} kind={x.kind} unit={x.unit} labels={x.labels.map((l) => labelOf(x, l, format))} series={x.series} height={200} note={x.about} />
  ));
};

/** `revision`: of the plan in use, to say when an answer speaks of another one. */
function turnsOf(x: Asked, format: Format, revision: number | undefined): Turn[] {
  const { answer } = x;
  const charts = answer ? drawn(answer) : [];
  const files = answer && (answer.plan.revision === revision ? AI.files : AI.older)(format.date(answer.plan.cutoff));
  return [
    { id: `${x.key}?`, from: "person", text: question(x.question) },
    {
      id: x.key,
      from: "assistant",
      when: x.at,
      state: isOpen(x) ? "writing" : x.state === "done" ? "done" : x.state === "stopped" ? "stopped" : "failed",
      steps: x.doing ? [{ label: x.doing, state: "running" }] : undefined,
      text: answer ? filled(answer, format) : undefined,
      body: charts.length > 0 && <Drawings all={charts} />,
      sources: answer ? answer.about.map((a, i) => { const { note, ...of } = sourceOf(a); return { ...of, note: [note, i === 0 && files].filter(Boolean).join(" · ") }; }) : undefined,
      error: x.state === "failed" ? (WHY[x.why] ?? WHY.fault) : undefined,
    },
  ];
}

/** The assistant beside the page (docs/ai.md). It is loaded when it is opened for the first time. */
export function AskPanel({ asking, revision }: { asking: Asking; revision: number | undefined }) {
  const { format } = useHadi();
  const { pathname, search } = useLocation();
  const { place, label } = placeOf(pathname, search);
  /** Taken out of the question by the person, until something else is open. */
  const [without, setWithout] = useState("");
  const here = `${pathname} ${place.id ?? ""}`;
  const sees = without === here ? null : place;
  const page = place.page as keyof typeof PAGE;
  const { talk, sending } = asking;
  const turns = (talk?.asks ?? []).flatMap((x) => turnsOf(x, format, revision));
  if (sending) {
    turns.push({ id: `${sending.key}?`, from: "person", text: question(sending.question) });
    turns.push({ id: sending.key, from: "assistant", state: sending.fault ? "failed" : "writing", error: sending.fault || undefined });
  }
  return (
    <Assistant
      name={AI.name}
      turns={turns}
      busy={asking.busy}
      about={sees && page in PAGE ? { label: label ?? PAGE[page], onRemove: () => setWithout(here) } : undefined}
      suggestions={turns.length ? [] : (FIRST[sees?.kind ?? page] ?? OTHER_PAGES)}
      blocked={asking.closed || undefined}
      note={false}
      onSend={(text) => asking.send(text, sees)}
      onStop={asking.stop}
      onClose={() => asking.onOpen(false)}
      onNew={turns.length ? asking.begin : undefined}
      onRetry={asking.closed ? undefined : (turn) => asking.again(turn.id, sees)}
      onRate={(turn, good) => asking.rate(turn.id, good)}
    />
  );
}
