/** One answer of the assistant, always in one order: what it comes to, its figures, a chart or a table, the reasons, the first step, what was made, and folded at the end what it rests on. */
import { Check, ChevronDown, Copy, RotateCcw, Share2, ThumbsDown, ThumbsUp } from "lucide-react";
import { IconButton, Link, Notice, Button, RichText, Status, useHadi } from "hadi-ui";
import { useState, type ReactNode } from "react";
import { beneath, isArabic, partsOf, plainOf, sourceOf, type Piece } from "./ai";
import type { Answered, Asked } from "./api/ai";
import type { Asking } from "./ask";
import { Alone } from "./Alone";
import { Beneath, FirstStep, LoadAgain } from "./AskShows";
import { copy } from "./hooks";
import { isOpen } from "./place";
import { ReadAloud } from "./Voice";
import { AROUND, SHOWS, WHY } from "./words/ai";
import { AI } from "./words/ask";
import { TELL } from "./words/faults";
import { STATE } from "./words/orders";

interface Props {
  of: Asked;
  /** Of the plan in use, to say when an answer speaks of another one. */
  revision: number | undefined;
  /** It can be read aloud. */
  voice: boolean;
  onPress: Asking["press"];
  /** Without these the answer is somebody else's, and only to be read. */
  onAgain?: () => void;
  onRate?: (good: boolean) => void;
  onShare?: () => void;
}
export function AskReply({ of, revision, voice, onPress, onAgain, onRate, onShare }: Props) {
  const { t } = useHadi();
  if (isOpen(of)) return <div className="hd-answer" aria-busy><p className="hd-row hd-muted"><span className="hd-spin" aria-hidden /> {of.doing || t.writing}</p></div>;
  if (of.answer)
    return (
      <Alone instead={(number) => <LoadAgain>{SHOWS.broke}{number && ` ${TELL(number)}`}</LoadAgain>}>
        <Said of={of} answer={of.answer} revision={revision} voice={voice} onPress={onPress} onAgain={onAgain} onRate={onRate} onShare={onShare} />
      </Alone>
    );
  return of.state === "stopped" ? <p className="hd-note">{t.stopped}</p> : <NotSaid why={WHY[of.why] ?? WHY.fault} onAgain={onAgain} />;
}
export function NotSaid({ why, onAgain }: { why: ReactNode; onAgain?: () => void }) {
  const { t } = useHadi();
  return <Notice tone="danger" action={onAgain && <Button onClick={onAgain}>{t.tryAgain}</Button>}>{why}</Notice>;
}

/** The state of the one order that the first line speaks of. */
function signOf({ text, places }: Answered) {
  const first = text.trim().split("\n")[0]!;
  const orders = [...new Set([...first.matchAll(/\[\[(O\d+)\]\]/g)].map((m) => m[1]!))].map((symbol) => places[symbol]);
  const [one, another] = orders;
  return one && !another && "kind" in one && one.kind === "order" && one.state ? STATE[one.state] : null;
}

function Said({ of, answer, revision, voice, onPress, onAgain, onRate, onShare }: Props & { answer: Answered }) {
  const { format } = useHadi();
  const { says, figures, pieces, step } = partsOf(answer, format);
  const shown = beneath(answer);
  const kind = ({ of: x }: (typeof shown)[number]) => ("what" in x ? x.what : "drawn");
  const drawn = shown.filter((x) => kind(x) === "drawn");
  const runs = shown.filter((x) => kind(x) === "run");
  const made = shown.filter((x) => !["drawn", "run", "step"].includes(kind(x)));
  const ways = shown.flatMap(({ symbol, of: x }) => ("what" in x && x.what === "step" ? [<FirstStep key={symbol} of={x} />] : []));
  const tables = pieces.filter((x) => "cells" in x);
  const words = pieces.filter((x) => "words" in x);
  // One sentence alone is an answer to a small question, and no headline.
  const lone = !figures.length && !pieces.length && !step && !drawn.length;
  const sign = lone ? null : signOf(answer);
  return (
    <article className="nx-answer" dir={isArabic(answer.text) ? "rtl" : "ltr"}>
      {says && <div className="nx-answer-says" data-lone={lone || undefined}>{sign && <Status tone={sign.tone}><span className="hd-sr">{sign.label}</span></Status>}<RichText text={says} /></div>}
      {runs.length > 0 && <div className="nx-answer-made" dir="ltr"><Beneath of={of} all={runs} revision={revision} onPress={onPress} /></div>}
      {figures.length > 0 && (
        <dl className="nx-answer-figures">
          {figures.map((x, i) => <div key={i}><dt>{x.label}</dt><dd><bdi>{x.value}</bdi></dd>{x.note && <dd className="hd-note"><RichText text={x.note} /></dd>}</div>)}
        </dl>
      )}
      {drawn.length + tables.length > 0 && (
        <div className="nx-answer-shows" data-two={(drawn.length > 0 && tables.length > 0) || undefined}>
          {drawn.length > 0 && <Beneath of={of} all={drawn} onPress={onPress} />}
          {tables.map((x, i) => <Cells key={i} of={x} />)}
        </div>
      )}
      {words.map((x, i) => <section key={i} className="nx-answer-why">{x.head && <h3>{x.head}</h3>}<RichText text={x.words} /></section>)}
      {(step || ways.length > 0) && <section className="nx-answer-step">{step && <><h3>{step.head}</h3><RichText text={step.words} /></>}{ways}</section>}
      {made.length > 0 && <div className="nx-answer-made" dir="ltr"><Beneath of={of} all={made} onPress={onPress} /></div>}
      <Foot of={of} answer={answer} revision={revision} voice={voice} onAgain={onAgain} onRate={onRate} onShare={onShare} />
    </article>
  );
}

/** Figures stand at the end of their column, as in every table of Nexus. */
function Cells({ of: { cells } }: { of: Extract<Piece, { cells: unknown }> }) {
  const { t } = useHadi();
  const [head = [], ...rows] = cells;
  const figures = head.map((_, i) => rows.length > 0 && rows.every((row) => !row[i] || row[i].figure));
  return (
    <div className="hd-scroll nx-answer-table" tabIndex={0} role="region" aria-label={t.table}>
      <table className="hd-table hd-table-auto">
        <thead><tr>{head.map((c, i) => <th key={i} scope="col" data-figure={figures[i] || undefined}>{c.text}</th>)}</tr></thead>
        <tbody>{rows.map((row, n) => <tr key={n}>{head.map((_, i) => <td key={i} data-figure={figures[i] || undefined}><RichText text={row[i]?.text ?? ""} /></td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Foot({ of, answer, revision, voice, onAgain, onRate, onShare }: Omit<Props, "onPress"> & { answer: Answered }) {
  const { t, format } = useHadi();
  const [copied, setCopied] = useState(false);
  const plain = plainOf(answer, format);
  const files = (answer.plan.revision === revision ? AI.files : AI.older)(format.date(answer.plan.cutoff));
  const from = answer.about.map(sourceOf);
  return (
    <footer className="nx-answer-foot" dir="ltr">
      {from.length === 0 ? <span className="hd-note">{files}</span> : (
        <details>
          <summary><ChevronDown aria-hidden />{files} · {format.count(from.length, AROUND.page)}</summary>
          <ul aria-label={t.takenFrom}>{from.map((x, i) => <li key={i}>{x.href ? <Link href={x.href}>{x.label}</Link> : x.label}{x.note && <span className="hd-note"> {x.note}</span>}</li>)}</ul>
        </details>
      )}
      <div className="nx-answer-tools">
        <IconButton label={copied ? t.copied : t.copy} icon={copied ? <Check /> : <Copy />} onClick={() => void copy(plain).then(setCopied)} />
        {voice && <ReadAloud text={plain} />}
        {onAgain && <IconButton label={t.answerAgain} icon={<RotateCcw />} onClick={onAgain} />}
        {onShare && <IconButton label={AROUND.share} icon={<Share2 />} onClick={onShare} />}
        {onRate && <>
          <IconButton label={t.goodAnswer} icon={<ThumbsUp />} aria-pressed={of.good === true} onClick={() => onRate(true)} />
          <IconButton label={t.badAnswer} icon={<ThumbsDown />} aria-pressed={of.good === false} onClick={() => onRate(false)} />
        </>}
        <time className="hd-note" dateTime={of.at}>{format.time(of.at)}</time>
      </div>
    </footer>
  );
}
