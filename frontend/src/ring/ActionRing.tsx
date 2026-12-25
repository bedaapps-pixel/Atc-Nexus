/** A round menu that opens where the pointer is. It knows nothing of what stands in it: that comes from outside. */
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent as Press, type ReactNode } from "react";
import { RING } from "../words/ring";
import { isShortcut, useLevels } from "./levels";

export interface RingItem {
  id: string;
  label: string;
  icon: ReactNode;
  /** One sentence: what a press does, said before it is pressed. */
  says: string;
  /** Why it cannot be pressed now. It keeps its place, so that a hand that knows the way does not press another. */
  off?: string;
  /** Opens a second ring in the place of this one. */
  items?: RingItem[];
  run?: () => void;
}
export interface RingAbout {
  kind: string;
  name: string;
  state?: ReactNode;
}
export interface Point {
  x: number;
  y: number;
}
interface Props {
  at: Point;
  about: RingAbout;
  items: RingItem[];
  /** What had the focus: it gets it back. */
  from: Element | null;
  /** Opened by a press that is still held: drag towards an action and let go. */
  held: boolean;
  /** Opened by the keyboard: the first one is on, and the numbers show. */
  keys: boolean;
  onClose: () => void;
}
/** The ring, its hole, and where the words stand: from the middle, in pixels. */
const [OUT, IN, MID] = [166, 58, 113];
/** Room for the sentence under it, and how far a press may move and still be one at one place. */
const [SAYS, STILL] = [54, 14];
const [MIDDLE, OUTSIDE] = [-1, -2];

/** One piece of the ring, `gap` apart from the next on both edges alike. */
function piece(i: number, n: number, gap = 3): string {
  const step = (2 * Math.PI) / n;
  const at = (r: number, side: number) => {
    const a = i * step - Math.PI / 2 + side * (step / 2 - gap / 2 / r);
    return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  };
  const big = step > Math.PI ? 1 : 0;
  return `M${at(IN, -1)} L${at(OUT, -1)} A${OUT} ${OUT} 0 ${big} 1 ${at(OUT, 1)} L${at(IN, 1)} A${IN} ${IN} 0 ${big} 0 ${at(IN, -1)}Z`;
}
/** Which of `n` pieces lies in the direction of a point that is `dx`, `dy` from the middle. */
export function towards(dx: number, dy: number, n: number): number {
  const turn = (Math.atan2(dy, dx) + Math.PI / 2 + 2 * Math.PI) % (2 * Math.PI);
  return Math.round(turn / ((2 * Math.PI) / n)) % n;
}
const windowNow = () => ({ w: innerWidth, h: innerHeight });

export function ActionRing({ at, about, items: first, from, held, keys, onClose }: Props) {
  const { items, inside, level, close, ...go } = useLevels(first, from, onClose);
  const [on, setOn] = useState(keys ? 0 : MIDDLE);
  const [numbers, setNumbers] = useState(keys);
  const [moved, setMoved] = useState(false);
  const [size, setSize] = useState(windowNow);
  const box = useRef<HTMLDivElement>(null);
  const holding = useRef(held);

  // Whole in sight, with its sentence: near an edge the ring moves in and the pointer stays.
  const scale = Math.min(1, (size.w - 16) / (2 * OUT), (size.h - 16 - SAYS) / (2 * OUT));
  const r = OUT * scale;
  const x = Math.min(Math.max(at.x, r + 8), size.w - r - 8);
  const y = Math.min(Math.max(at.y, r + 8), size.h - r - 8 - SAYS);

  const back = () => {
    const at = go.back();
    if (at !== null) setOn(numbers ? at : MIDDLE);
  };
  const pick = (i: number) => {
    if (go.pick(items[i])) setOn(numbers ? 0 : MIDDLE);
  };
  /** `far`: how far away it is does not matter, as while the press is held. */
  const over = ({ clientX, clientY }: Pick<MouseEvent, "clientX" | "clientY">, far: boolean) => {
    const [dx, dy] = [(clientX - x) / scale, (clientY - y) / scale];
    const away = Math.hypot(dx, dy);
    if (away < IN) return MIDDLE;
    return !far && away > OUT + 28 ? OUTSIDE : towards(dx, dy, items.length);
  };

  // Others in their place are another menu: the keys go on in that one.
  useLayoutEffect(() => box.current?.focus({ preventScroll: true }), [level]);
  useEffect(() => {
    if (numbers) (box.current?.querySelectorAll<HTMLElement>("[role=menuitem]")[on] ?? box.current)?.focus({ preventScroll: true });
  }, [on, numbers, level]);

  const move = useEffectEvent((e: PointerEvent) => {
    if (!moved && Math.hypot(e.clientX - at.x, e.clientY - at.y) < STILL) return;
    setMoved(true);
    setOn(Math.max(MIDDLE, over(e, holding.current)));
  });
  const letGo = useEffectEvent((e: PointerEvent) => {
    if (!holding.current) return;
    holding.current = false;
    // Pressed and let go at one place: the ring stays, and waits for a second press.
    if (moved) pick(over(e, true));
  });
  useEffect(() => {
    const resized = () => setSize(windowNow());
    const moves = (e: PointerEvent) => move(e);
    const ends = (e: PointerEvent) => letGo(e);
    /** The system took the finger away: nothing was chosen. */
    const lost = () => { holding.current = false; };
    const stays = (e: Event) => e.preventDefault(); // the page under it is not moved
    addEventListener("resize", resized);
    addEventListener("pointermove", moves);
    addEventListener("pointerup", ends);
    addEventListener("pointercancel", lost);
    addEventListener("touchmove", stays, { passive: false });
    addEventListener("wheel", stays, { passive: false });
    return () => {
      removeEventListener("resize", resized);
      removeEventListener("pointermove", moves);
      removeEventListener("pointerup", ends);
      removeEventListener("pointercancel", lost);
      removeEventListener("touchmove", stays);
      removeEventListener("wheel", stays);
    };
  }, []);

  const typed = (e: KeyboardEvent) => {
    const n = items.length;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const digit = Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] ?? 0);
    const plain = !e.ctrlKey && !e.altKey && !e.metaKey;
    if (step) setOn(on < 0 ? 0 : (on + step + n) % n);
    else if (e.key === "Home") setOn(0);
    else if (e.key === "End") setOn(n - 1);
    else if (digit && plain) {
      if (digit > n) return e.preventDefault();
      setOn(digit - 1);
      pick(digit - 1);
    } else if (e.key === "Enter" || e.key === " ") pick(on);
    else if (e.key === "Escape" || e.key === "Backspace") back();
    else if (e.ctrlKey && e.code === "Period") close();
    else if (e.key !== "Tab") { // that one goes nowhere: what is behind the ring is out of reach
      if (isShortcut(e)) close();
      return;
    }
    setNumbers(true);
    e.preventDefault();
    e.stopPropagation();
  };
  const pressed = (e: Press) => {
    if (e.detail === 0) return; // from a screen reader or the keyboard: the button itself answers
    const i = over(e, false);
    if (i === OUTSIDE) close();
    else if (i === MIDDLE) back();
    else pick(i);
  };
  const item = items[on];
  const wide = 2 * OUT + 28;
  return (
    <div className="nx-ring-over" onClick={pressed} onKeyDown={typed} onContextMenu={(e) => { e.preventDefault(); back(); }} onMouseDown={(e) => e.preventDefault()}>
      <div className="nx-ring" key={level} style={{ left: x, top: y, transform: `scale(${scale})` }}>
        <svg viewBox={`${-wide / 2} ${-wide / 2} ${wide} ${wide}`} width={wide} height={wide} aria-hidden>
          <circle r={OUT + 5} className="nx-ring-ground" />
          {items.map((it, i) => <path key={it.id} d={piece(i, items.length)} data-on={i === on || undefined} data-off={!!it.off || undefined} />)}
          <circle r={IN - 5} className="nx-ring-middle" />
        </svg>
        <div role="menu" tabIndex={-1} ref={box} aria-label={inside ? inside.label : RING.of(about.kind, about.name)}>
          {items.map((it, i) => {
            const a = (i / items.length) * 2 * Math.PI - Math.PI / 2;
            return (
              <button
                key={it.id}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={!!it.off || undefined}
                aria-haspopup={it.items ? "menu" : undefined}
                aria-label={`${it.label}. ${it.off ?? it.says}`}
                data-on={i === on || undefined}
                onFocus={() => setOn(i)}
                style={{ left: MID * Math.cos(a), top: MID * Math.sin(a) }}
                onClick={(e) => { if (e.detail === 0) pick(i); }}
              >
                <span>{it.icon}{numbers && i < 9 && <b data-n={i + 1} />}</span>
                <span>{it.label}{it.items && " ›"}</span>
              </button>
            );
          })}
        </div>
        <div className="nx-ring-about">
          {inside ? <><strong>{inside.label}</strong><small>‹ {RING.back}</small></> : <><small>{about.kind}</small><strong>{about.name}</strong>{about.state && <small>{about.state}</small>}</>}
        </div>
      </div>
      {/* Whoever hears the page has it with each piece already. */}
      <p aria-hidden className="nx-ring-says" style={{ left: Math.min(Math.max(x, 158), Math.max(158, size.w - 158)), top: y + r + 14 }}>
        {item ? (item.off ?? item.says) : numbers ? RING.hint.keys : matchMedia("(pointer: coarse)").matches ? RING.hint.touch : RING.hint.mouse}
      </p>
    </div>
  );
}
