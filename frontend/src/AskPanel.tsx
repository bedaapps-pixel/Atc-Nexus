import { Assistant, useHadi, type Format, type Turn } from "hadi-ui";
import { useState } from "react";
import { useLocation } from "react-router";
import { beneath, filled, isOpen, placeOf, question, sourceOf } from "./ai";
import type { Asked } from "./api/ai";
import type { Asking } from "./ask";
import { Beneath } from "./AskShows";
import { isOn } from "./switches";
import { Microphone, ReadAloud } from "./Voice";
import { FIRST, OTHER_PAGES, WHY } from "./words/ai";
import { AssistantGrip } from "./Panel";
import { AI } from "./words/ask";
import { PAGE } from "./words/menu";

/** `revision`: of the plan in use, to say when an answer speaks of another one. */
function turnsOf(x: Asked, format: Format, revision: number | undefined, press: Asking["press"], voice: boolean): Turn[] {
  const { answer } = x;
  const shown = answer ? beneath(answer) : [];
  const text = answer ? filled(answer, format) : undefined;
  const files = answer && (answer.plan.revision === revision ? AI.files : AI.older)(format.date(answer.plan.cutoff));
  return [
    { id: `${x.key}?`, from: "person", text: question(x.question) },
    {
      id: x.key,
      from: "assistant",
      when: x.at,
      state: isOpen(x) ? "writing" : x.state === "done" ? "done" : x.state === "stopped" ? "stopped" : "failed",
      steps: x.doing ? [{ label: x.doing, state: "running" }] : undefined,
      text,
      body: (shown.length > 0 || (voice && text)) && (
        <>
          {shown.length > 0 && <Beneath of={x} all={shown} onPress={press} />}
          {voice && text && !isOpen(x) && <ReadAloud text={text} />}
        </>
      ),
      sources: answer ? answer.about.map((a, i) => { const { note, ...of } = sourceOf(a); return { ...of, note: [note, i === 0 && files].filter(Boolean).join(" · ") }; }) : undefined,
      error: x.state === "failed" ? (WHY[x.why] ?? WHY.fault) : undefined,
    },
  ];
}

/** The assistant beside the page (docs/ai.md). It is loaded when it is opened for the first time. */
export function AskPanel({ asking, revision }: { asking: Asking; revision: number | undefined }) {
  const { format } = useHadi();
  const { pathname, search } = useLocation();
  // What was pointed at counts until another page, or something else on it, is open.
  const pointed = asking.pointed?.at === pathname + search ? asking.pointed : null;
  const { place, label } = placeOf(pathname, search, pointed?.of);
  /** Taken out of the question by the person, until something else is open. */
  const [without, setWithout] = useState("");
  const here = `${pathname} ${place.id ?? ""} ${pointed?.press ?? ""}`;
  const sees = without === here ? null : place;
  const page = place.page as keyof typeof PAGE;
  const { talk, sending } = asking;
  const voice = asking.voice && isOn("voice");
  const turns = (talk?.asks ?? []).flatMap((x) => turnsOf(x, format, revision, asking.press, voice));
  if (sending) {
    turns.push({ id: `${sending.key}?`, from: "person", text: question(sending.question) });
    turns.push({ id: sending.key, from: "assistant", state: sending.fault ? "failed" : "writing", error: sending.fault || undefined });
  }
  return (
    <>
      <AssistantGrip />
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
      {voice && !asking.closed && <Microphone />}
    </>
  );
}
