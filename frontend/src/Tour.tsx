import { Button, useHadi } from "hadi-ui";
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router";
import { to } from "./addresses";
import { may, type User } from "./api/session";
import { Core, Dial, Files, Lift, Transformer } from "./Models";
import { besideOf, type Box, type Room } from "./tour-place";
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

/** Where the first of these stands, as far as it is in the window. */
function litBox(names: string[]): Box | null {
  for (const name of names) {
    const el = [...document.querySelectorAll<HTMLElement>(name)].find((e) => !e.closest(".nx-tour") && e.checkVisibility?.());
    if (!el) continue;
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
}
/**
 * Five things on the real pages: each step opens the page it speaks of and lights the place. It is a window over the
 * page, so nothing under it can be pressed by mistake. At its end, and when it is skipped, the person stands where they were.
 */
export function Tour({ user, small, onDone }: TourProps) {
  const { portal } = useHadi();
  const go = useNavigate();
  const here = useLocation();
  const [from] = useState(here.pathname + here.search);
  const [n, setN] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  /** The page of this step had its time, and what is to be lit is not on it. */
  const [late, setLate] = useState(false);
  const window_ = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const [room, setRoom] = useState<Room>({ card: { width: 0, height: 0 }, width: 0, height: 0 });
  const stops = stopsFor(user, small);
  const stop = stops[n]!;
  const last = n === stops.length - 1;

  const end = () => {
    onDone();
    void go(from, { replace: true });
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
  const open = useEffectEvent((page: string) => { if (here.pathname !== page) void go(page, { replace: true }); });
  useEffect(() => open(at), [at]);

  // The page comes when it comes, and moves while its lists arrive: so it is looked at again and again.
  const look = useEffectEvent(() => {
    const now = location.pathname === at ? litBox(stop.lit) : null;
    setBox((was) => (same(was, now) ? was : now));
    const c = card.current;
    if (c) setRoom((was) => (was.card.width === c.offsetWidth && was.card.height === c.offsetHeight && was.width === innerWidth && was.height === innerHeight ? was : { card: { width: c.offsetWidth, height: c.offsetHeight }, width: innerWidth, height: innerHeight }));
  });
  useLayoutEffect(() => {
    look();
    const timer = setInterval(() => look(), 100);
    const patience = setTimeout(() => setLate(true), PATIENCE);
    return () => {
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
    next.current?.focus();
    const hear = (e: KeyboardEvent) => key(e);
    it.addEventListener("keydown", hear);
    return () => {
      it.removeEventListener("keydown", hear);
      it.close?.();
      if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
    };
  }, []);

  const place = besideOf(box, room, stop.far);
  return createPortal(
    <dialog ref={window_} className="nx-tour" role="dialog" aria-modal="true" aria-labelledby="nx-tour-title" aria-describedby="nx-tour-text" onCancel={(e) => { e.preventDefault(); end(); }}>
      <span className="nx-tour-light" data-on={!!box || undefined} aria-hidden style={(box ? { left: box.left, top: box.top, width: box.width, height: box.height } : undefined)} />
      <div ref={card} className="nx-tour-card" data-waits={(!box && !late) || undefined} style={{ left: place.left, top: place.top } as CSSProperties}>
        <div className="nx-tour-head">
          {stop.sign}
          <h2 id="nx-tour-title">{stop.title}</h2>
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
