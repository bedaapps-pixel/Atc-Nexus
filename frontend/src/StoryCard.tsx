/** The story of a page, on the page itself: four parts, each with the figures as they are now, and the last with the ways to what is decided. */
import { Button, IconButton, useHadi } from "hadi-ui";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useAnswer, useView } from "./hooks";
import { Lit } from "./Lit";
import { monthsIn } from "./range";
import { STORIES } from "./stories";
import type { Told } from "./stories/kit";
import { chapters, goOnAt, type ToldOf } from "./story-of";
import { BEATS, STORY, type Beat } from "./words/story";
import "./story.css";

export interface StoryProps extends ToldOf {
  onDone: () => void;
}
const ORDER = Object.keys(BEATS) as Beat[];

export function StoryCard({ plan, active, user, onStop, onDone }: StoryProps) {
  const { format } = useHadi();
  const go = useNavigate();
  const { pathname } = useLocation();
  const { get, open } = useView();
  const months = monthsIn(get, plan.defaultMonths);
  const { sign, read, tell, filters = [] } = STORIES[pathname]!;
  const filtered = (typeof filters === "function" ? filters(get) : filters).some((name) => get(name));
  const of = { revision: plan.revision, get, months, open, plan, active, user, format };
  const { data, error, busy, waits, again } = useAnswer(`${pathname} ${plan.revision} ${months} ${get("by")}`, () => read(of), onStop);
  const [n, setN] = useState(0);
  const next = useRef<HTMLButtonElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const beat = ORDER[n]!;
  const last = n === ORDER.length - 1;
  const all = chapters();
  const at = all.findIndex((c) => c.path === pathname);
  const after = all[at + 1] ?? all[0]!;
  const failed = !!error && !busy && !waits;
  const told: Told = data !== null ? tell(data, of)[beat]
    : waits === "pending" ? { title: STORY.working, text: STORY.workingText }
    : waits ? { title: STORY.never, text: STORY.neverText }
    : failed ? { title: STORY.failed, text: error.message, drawn: <Button onClick={() => { next.current?.focus({ preventScroll: true }); again(); }}>{STORY.retry}</Button> } : { title: STORY.busy, text: "" };
  const turn = (by: number) => setN(Math.max(0, Math.min(ORDER.length - 1, n + by)));
  const goOn = () => {
    onDone();
    goOnAt(after.path);
    void go(after.href(months === plan.defaultMonths ? undefined : months, active.cutoff));
  };

  useEffect(() => {
    next.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: "nearest" }); // a long part in large letters begins with its head
  }, [n]);
  return (
    <Lit className="nx-story" step={`${beat} ${data !== null}`} lit={told.lit ?? []} labelledBy="nx-story-title" describedBy="nx-story-text" onEnd={onDone} onKey={turn}>
      <div ref={top} className="nx-story-head">
        {sign}
        <span className="hd-note">{STORY.chapter(at + 1, all.length, all[at]?.page ?? "")}</span>
        <IconButton variant="quiet" label={STORY.close} icon={<X />} onClick={onDone} />
      </div>
      <ol className="nx-story-beats" aria-label={STORY.parts}>
        {ORDER.map((b, i) => <li key={b}><button type="button" aria-current={i === n ? "step" : undefined} data-on={i <= n || undefined} onClick={() => setN(i)}>{BEATS[b]}</button></li>)}
      </ol>
      <div className="nx-story-told" aria-live="polite">
        <h2 id="nx-story-title">{told.title}</h2>
        <p id="nx-story-text">{told.text}</p>
        {data !== null && filtered && <p className="hd-note">{STORY.whole}</p>}
      </div>
      {/* The ways out of the story lead to other pages, some to this one: it ends with them. */}
      {told.drawn && <div onClick={(e) => { if (!e.ctrlKey && !e.metaKey && (e.target as Element).closest(".nx-story-ways :is(a, button)")) onDone(); }}>{told.drawn}</div>}
      <div className="nx-tour-foot">
        {n > 0 && <Button variant="quiet" className="nx-tour-skip" onClick={() => turn(-1)}>{STORY.back}</Button>}
        {last ? <Button ref={next} variant="main" onClick={goOn}>{at === all.length - 1 ? STORY.again(after.page) : STORY.on(after.page)}</Button> : <Button ref={next} variant="main" onClick={() => turn(1)}>{STORY.next}</Button>}
      </div>
    </Lit>
  );
}
