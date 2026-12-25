import { Button, useHadi } from "hadi-ui";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { to } from "./addresses";
import { may, type User } from "./api/session";
import { Core, Dial, Files, Lift, Transformer } from "./Models";
import { besideOf, type Box } from "./tour-place";
import { SAYS, TOUR } from "./words/tour";
import "./tour.css";

interface Stop {
  id: string;
  /** The page it speaks of. */
  at: string;
  /** What is lit there: the first of these that is in sight. */
  lit: string[];
  /** The card stands at the far end of it: what the words speak of stands under its beginning. */
  far?: boolean;
  sign: ReactNode;
  title: string;
  text: string;
}
const stopsFor = (user: User, small: boolean): Stop[] => [
  { id: "day", at: to.overview(), lit: small ? [".nx-hero", ".nx-over-cards > section"] : [".nx-band", ".nx-over-cards"], sign: <Transformer />, ...SAYS.day },
  { id: "orders", at: to.orders(), lit: [".nx-views"], far: true, sign: <Core />, ...SAYS.orders },
  { id: "suppliers", at: to.procurement(), lit: [".nx-groups .nx-head", ".nx-actions-bar"], sign: <Lift />, ...SAYS.suppliers },
  { id: "files", at: to.overview(), lit: [".nx-plan"], sign: <Files />, title: SAYS.files.title, text: may(user, "publish") ? `${SAYS.files.text} ${SAYS.upload}` : SAYS.files.text },
  { id: "find", at: to.overview(), lit: small ? [".hd-smallbar"] : [".nx-foot", ".hd-side-foot"], sign: <Dial />, title: SAYS.find.title, text: small ? SAYS.find.phone : SAYS.find.desk },
];

/** So long a page may take to come before the step is told without it. */
const PATIENCE = 6000;
/** Room between what is lit and the edge of the light. */
const AIR = 6;

/** Where the first of these stands, as far as it is in the window. A page that was moved down is moved to it first. */
function litBox(names: string[]): Box | null {
  for (const name of names) {
    const el = [...document.querySelectorAll<HTMLElement>(name)].find((e) => !e.closest(".nx-tour") && e.checkVisibility?.());
    if (!el) continue;
    if (el.getBoundingClientRect().bottom < 24 || el.getBoundingClientRect().top > innerHeight - 24) el.scrollIntoView({ block: "nearest" });
    const r = el.getBoundingClientRect();
    const [left, top] = [Math.max(4, r.left - AIR), Math.max(4, r.top - AIR)];
    const [right, bottom] = [Math.min(innerWidth - 4, r.right + AIR), Math.min(innerHeight - 4, r.bottom + AIR)];
    if (right - left > 8 && bottom - top > 8) return { left, top, width: right - left, height: bottom - top };
  }
  return null;
}
const same = (a: Box | null, b: Box | null) => a === b || (!!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height);

export interface TourProps {
  user: User;
  /** There is a bar on top, and the menu is a drawer. */
  small: boolean;
  onDone: () => void;
  /** It did not arrive, such as when a newer Nexus stands on the server than in this window. */
  onMissing: () => void;
}
/**
 * Five things on the real pages: each step opens the page it speaks of and lights the place. It is a window over the
 * page, so nothing under it can be pressed by mistake. Its pages are one step of the history, and at its end that step is
 * taken back: so the person stands where they were, with the list as it was left, and the Back of the browser ends it too.
 */
export function Tour({ user, small, onDone }: TourProps) {
  const { portal } = useHadi();
  const go = useNavigate();
  const here = useLocation();
  const how = useNavigationType();
  const [begin] = useState(here.key);
  /** It asked for another page than the one it was opened on, and that page came. */
  const left = useRef(false);
  const away = useRef(false);
  const [n, setN] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  /** The page of this step had its time, and what is to be lit is not on it. */
  const [late, setLate] = useState(false);
  const window_ = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  /** Where the card stands. While the next page is on its way it stays where it was. */
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const stops = stopsFor(user, small);
  const stop = stops[n]!;
  const last = n === stops.length - 1;

  const end = () => {
    onDone();
    if (left.current) void go(-1);
  };
  const turn = (by: number) => {
    const then = n + by;
    if (then < 0) return;
    if (then >= stops.length) return end();
    setN(then);
    setLate(false);
    if (stops[then]!.at !== stop.at) setBox(null);
  };

  const { at } = stop;
  const moved = useEffectEvent(() => {
    if (how !== "POP") away.current = left.current;
    else if (away.current || here.key !== begin) onDone();
  });
  useEffect(() => moved(), [here.key]);
  const open = useEffectEvent((page: string) => {
    if (here.pathname === page) return;
    void go(page, { replace: left.current });
    left.current = true;
  });
  useEffect(() => open(at), [at]);

  // The page comes when it comes, and moves while its lists arrive: so it is looked at again and again.
  const look = useEffectEvent(() => {
    const now = location.pathname === at ? litBox(stop.lit) : null;
    setBox((was) => (same(was, now) ? was : now));
    const { offsetWidth: width, offsetHeight: height } = card.current!;
    const then = now || late || !place ? besideOf(now, { card: { width, height }, width: innerWidth, height: innerHeight }, stop.far) : place;
    if (then.left !== place?.left || then.top !== place.top) setPlace(then);
  });
  useEffect(() => {
    const first = requestAnimationFrame(() => look());
    const timer = setInterval(() => look(), 100);
    const patience = setTimeout(() => setLate(true), PATIENCE);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(timer);
      clearTimeout(patience);
    };
  }, [n]);

  const key = useEffectEvent((e: KeyboardEvent) => {
    // The keys of the pages, such as Ctrl and K, wait until it is over.
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      end();
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      if (e.key === "ArrowLeft") turn(-1);
      else if (!last) turn(1);
    }
  });
  useEffect(() => {
    const it = window_.current!;
    const back = document.activeElement;
    it.showModal?.();
    const hear = (e: KeyboardEvent) => key(e);
    window.addEventListener("keydown", hear, true); // before the pages, wherever the focus is
    return () => {
      window.removeEventListener("keydown", hear, true);
      it.close?.();
      if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    };
  }, []);

  // After the window is open: before that nothing in it takes the focus.
  useEffect(() => next.current?.focus(), [n]);

  return createPortal(
    <dialog ref={window_} className="nx-tour" role="dialog" aria-modal="true" aria-labelledby="nx-tour-title" aria-describedby="nx-tour-text" onCancel={(e) => { e.preventDefault(); end(); }}>
      <span className="nx-tour-light" data-on={!!box || undefined} aria-hidden style={box ?? undefined} />
      <div ref={card} className="nx-tour-card" data-placed={!!place || undefined} style={place ?? undefined}>
        <div className="nx-tour-head">
          {stop.sign}
          <h2 id="nx-tour-title" aria-live="polite">{stop.title}</h2>
          <span className="nx-tour-steps" role="img" aria-label={TOUR.of(n + 1, stops.length)}>{stops.map((s, i) => <i key={s.id} data-on={i <= n || undefined} />)}</span>
        </div>
        <div aria-live="polite">
          <p id="nx-tour-text">{stop.text}</p>
          {last && <p className="hd-note">{TOUR.again}</p>}
        </div>
        <div className="nx-tour-foot">
          {!last && <button type="button" className="hd-link nx-tour-skip" onClick={end}>{TOUR.skip}</button>}
          {n > 0 && <Button variant="quiet" onClick={() => turn(-1)}>{TOUR.back}</Button>}
          <Button ref={next} variant="main" onClick={() => turn(1)}>{last ? TOUR.done : TOUR.next}</Button>
        </div>
      </div>
    </dialog>,
    portal ?? document.body,
  );
}
