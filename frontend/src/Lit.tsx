/** A window over the whole page that darkens all of it but one place, and a card beside that place: of the tour, and of the story of a page. */
import { useHadi } from "hadi-ui";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { besideOf, type Box } from "./tour-place";
import "./tour.css";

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

interface LitProps {
  /** Another step: its place is looked for anew, and the page has its time again. */
  step: string;
  /** What is lit: the first of these that is in sight. */
  lit: string[];
  /** The card stands at the far end of it: what the words speak of stands under its beginning. */
  far?: boolean;
  /** The page of this step is there. Until then nothing is lit, and the card stays where it was. */
  there?: () => boolean;
  /** Beside the class of the card. */
  className?: string;
  labelledBy: string;
  describedBy: string;
  /** Escape. */
  onEnd: () => void;
  /** The two keys to the sides. */
  onKey: (by: 1 | -1) => void;
  children: ReactNode;
}
export function Lit({ step, lit, far = false, there, className, labelledBy, describedBy, onEnd, onKey, children }: LitProps) {
  const { portal } = useHadi();
  const [box, setBox] = useState<Box | null>(null);
  /** The step whose page had its time, and what is to be lit is not on it. */
  const [late, setLate] = useState("");
  const window_ = useRef<HTMLDialogElement>(null);
  const card = useRef<HTMLDivElement>(null);
  /** Where the card stands. While the next page is on its way it stays where it was. */
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  // The page comes when it comes, and moves while its lists arrive: so it is looked at again and again.
  const look = useEffectEvent(() => {
    const now = !there || there() ? litBox(lit) : null;
    setBox((was) => (same(was, now) ? was : now));
    const { offsetWidth: width, offsetHeight: height } = card.current!;
    const then = now || !lit.length || late === step || !place ? besideOf(now, { card: { width, height }, width: innerWidth, height: innerHeight }, far) : place;
    if (then.left !== place?.left || then.top !== place.top) setPlace(then);
  });
  useEffect(() => {
    const first = requestAnimationFrame(() => look());
    const timer = setInterval(() => look(), 100);
    const patience = setTimeout(() => setLate(step), PATIENCE);
    return () => {
      cancelAnimationFrame(first);
      clearInterval(timer);
      clearTimeout(patience);
    };
  }, [step]);

  const key = useEffectEvent((e: KeyboardEvent) => {
    // The keys of the pages, such as Ctrl and K, wait until it is over.
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      onEnd();
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
      e.preventDefault();
      onKey(e.key === "ArrowRight" ? 1 : -1);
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

  return createPortal(
    <dialog ref={window_} className="nx-tour" role="dialog" aria-modal="true" aria-labelledby={labelledBy} aria-describedby={describedBy} onCancel={(e) => { e.preventDefault(); onEnd(); }}>
      <span className="nx-tour-light" data-on={!!box || undefined} aria-hidden style={box ?? undefined} />
      <div ref={card} className={className ? `nx-tour-card ${className}` : "nx-tour-card"} data-placed={!!place || undefined} style={place ?? undefined}>{children}</div>
    </dialog>,
    portal ?? document.body,
  );
}
