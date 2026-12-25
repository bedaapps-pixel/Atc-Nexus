/**
 * Into the time of a chart, and out again: by the wheel, two fingers, + and − or the two buttons. No drawing is in it and
 * no figure: a chart says what its whole is, asks for the figures of `now` and draws them.
 */
import { IconButton, useHadi, useMedia, type Format } from "hadi-ui";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useEffectEvent, useState, type RefObject } from "react";
import type { By } from "./api/materials";
import { beside, into, monthsOf, pathOf, sightOf, written, type Sight } from "./sight";
import { BY, NEAR } from "./words/periods";

export interface Nearer {
  whole: Sight;
  now: Sight;
  path: Sight[];
  /** Whether there is a finer cut. */
  deeper: boolean;
  /** Into a month, given by its first day. */
  into: (month: string) => void;
  /** One step back, or to a step of the path. */
  out: (to?: Sight) => void;
  aside: (way: -1 | 1) => void;
  /** Which way the last step went, for the movement of the drawing. */
  turned: "in" | "out" | "aside" | null;
}
interface Kept {
  /** `written`, or nothing for the whole. */
  said: string;
  say: (sight: string | null) => void;
}
/** `kept`: where the place is held, such as the address of the page. Left out: in this chart alone, until its whole is another, and it begins at `start`. */
export function useNearer(whole: Sight, { kept, cuts, start }: { kept?: Kept; cuts?: readonly By[]; start?: Sight } = {}): Nearer {
  const of = written(whole);
  const own = useState(() => ({ of, said: start ? written(start) : "" }));
  const [turned, setTurned] = useState<Nearer["turned"]>(null);
  const said = kept ? kept.said : own[0].of === of ? own[0].said : "";
  const now = sightOf(said, whole, cuts);
  const path = pathOf(whole, now, cuts);
  const go = (to: Sight | null, way: Nearer["turned"]) => {
    if (!to) return;
    setTurned(way);
    const text = to === whole ? "" : written(to);
    if (kept) kept.say(text || null);
    else own[1]({ of, said: text });
  };
  return {
    whole, now, path, turned,
    deeper: into(now, now.first, cuts) !== null,
    into: (month) => go(into(now, month, cuts), "in"),
    out: (to) => go(to ?? path.at(-2) ?? null, "out"),
    aside: (way) => go(beside(whole, now, way), "aside"),
  };
}

/** The first notch of a wheel is a step, and it is small on a Mac or on a sharp screen; one long turn goes on by further ones. */
const [NOTCH, FAR] = [16, 260];
/** Between two steps, and after the last turn until a new one counts as new. */
const [REST, PAUSE] = [320, 260];
/**
 * Listens on the drawing. A page that is being scrolled is never caught: the wheel is heard only after the pointer was
 * moved over the drawing since the page last moved, and where there is no further step the page goes on.
 * `monthAt`: the month under a place of the window; null asks for the one that the keyboard stands on.
 * `again`: changes when the element of `box` is another one. `wheelOver`: a part of it, where the rest is a list that the plain wheel moves.
 */
export function useTurns(box: RefObject<Element | null>, near: Nearer | undefined, monthAt: (x: number | null) => string | undefined, { busy = false, again, wheelOver }: { busy?: boolean; again?: unknown; wheelOver?: string } = {}) {
  const step = useEffectEvent((way: "in" | "out", x: number | null) => {
    if (!near || busy) return;
    if (way === "out") near.out();
    else {
      const month = monthAt(x);
      if (month) near.into(month);
    }
  });
  const can = useEffectEvent((way: "in" | "out") => !!near && (way === "in" ? near.deeper : near.path.length > 1));
  const listens = !!near;
  useEffect(() => {
    const at = box.current;
    if (!at || !listens) return;
    let [moved, sum, wants, last, since] = [false, 0, NOTCH, -Infinity, -Infinity];
    let [x, y] = [NaN, NaN];
    let apart = 0;
    const off = new AbortController();
    const hear = { signal: off.signal };
    const move = (e: Event) => {
      const p = e as PointerEvent;
      // A browser says that the pointer moved also when the page moved under it: then it stands where it stood.
      if (p.pointerType !== "touch" && (p.screenX !== x || p.screenY !== y)) moved = moved || !Number.isNaN(x);
      [x, y] = [p.screenX, p.screenY];
    };
    const wheel = (e: Event) => {
      const w = e as WheelEvent;
      if (wheelOver && !w.ctrlKey && !(w.target as Element).closest(wheelOver)) return;
      if (w.shiftKey || Math.abs(w.deltaX) > Math.abs(w.deltaY) || !w.deltaY || !w.cancelable) return;
      if (!moved && !w.ctrlKey) return;
      const [way, now] = [w.deltaY < 0 ? "in" : "out", performance.now()] as const;
      const goesOn = now - last < PAUSE;
      if (!goesOn) [sum, wants] = [0, NOTCH];
      // What is left of the turn that brought the last step does not move the page.
      if (!can(way) && !goesOn) return;
      w.preventDefault();
      last = now;
      if (Math.sign(sum) !== Math.sign(w.deltaY)) [sum, wants] = [0, NOTCH];
      sum += w.deltaY * (w.deltaMode ? 16 : 1);
      if (Math.abs(sum) < wants || now - since < REST || !can(way)) return;
      [sum, wants, since] = [0, FAR, now];
      step(way, w.clientX);
    };
    const wide = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const touch = (e: Event) => {
      const t = (e as TouchEvent).touches;
      if (t.length !== 2) return void (apart = 0);
      if (e.cancelable) e.preventDefault();
      const now = wide(t);
      if (!apart) return void (apart = now);
      const way = now > apart * 1.35 ? "in" : now < apart / 1.35 ? "out" : null;
      if (!way) return;
      apart = now;
      step(way, (t[0]!.clientX + t[1]!.clientX) / 2);
    };
    const key = (e: Event) => {
      const k = e as KeyboardEvent;
      if (k.ctrlKey || k.metaKey || k.altKey) return;
      const way = k.key === "+" || k.key === "=" ? "in" : k.key === "-" || k.key === "−" ? "out" : null;
      if (!way) return;
      k.preventDefault();
      step(way, null);
    };
    at.addEventListener("pointermove", move, hear);
    at.addEventListener("wheel", wheel, { ...hear, passive: false });
    at.addEventListener("touchstart", touch, { ...hear, passive: false });
    at.addEventListener("touchmove", touch, { ...hear, passive: false });
    at.addEventListener("touchend", touch, hear);
    at.addEventListener("keydown", key, hear);
    addEventListener("scroll", (e) => { if (e.target !== at && !at.contains(e.target as Node)) moved = false; }, { ...hear, capture: true });
    return () => off.abort();
  }, [box, listens, again, wheelOver]);
}

/** “Jan–Apr”, “Feb 2027”, “Dec 2026–May 2027”. */
export function spanOf(s: Sight, format: Format): string {
  const every = monthsOf(s);
  const [first, last] = [every[0]!, every.at(-1)!];
  const [one, other] = [first, last].map((m) => `${format.monthShort(m)} ${m.slice(0, 4)}`);
  return first === last ? one! : first.slice(0, 4) === last.slice(0, 4) ? `${format.monthShort(first)}–${other}` : `${one}–${other}`;
}
/** “Jan–Apr 2027 by half month”, “Feb 2027 by day”. */
export const saysOf = (s: Sight, format: Format) => `${spanOf(s, format)} ${NEAR.by(BY[s.by].one)}`;
/** Says how one goes in, and how out where there is no further step. */
export function useHint(near: Nearer): string {
  const touch = useMedia("(hover: none)");
  return near.deeper ? (touch ? NEAR.fingers : NEAR.wheel) : touch ? NEAR.fingersOut : NEAR.wheelOut;
}
/** Where one stands, each step before it one press away, and the way in and out for whoever has no wheel. `month`: the one that the button goes into. */
export function Where({ near, month }: { near: Nearer; month: () => string }) {
  const { format } = useHadi();
  const { whole, now, path } = near;
  const [before, after] = [beside(whole, now, -1), beside(whole, now, 1)];
  const inside = path.length > 1;
  return (
    <div className="nx-where" role="group" aria-label={NEAR.label}>
      <ol>
        {path.map((s, i) => (
          <li key={i ? s.by : "whole"}>
            <button type="button" aria-current={i === path.length - 1 ? "true" : undefined} onClick={() => i < path.length - 1 && near.out(s)}>{i ? NEAR.steps[s.by] : NEAR.whole(s.months)}</button>
          </li>
        ))}
      </ol>
      <span className="nx-where-ways">
        <IconButton label={NEAR.before} icon={<ChevronLeft />} disabled={!before} onClick={() => near.aside(-1)} />
        <b>{spanOf(now, format)}</b>
        <IconButton label={NEAR.after} icon={<ChevronRight />} disabled={!after} onClick={() => near.aside(1)} />
        <IconButton label={NEAR.out} icon={<ZoomOut />} disabled={!inside} onClick={() => near.out()} />
        <IconButton label={NEAR.in} icon={<ZoomIn />} disabled={!near.deeper} onClick={() => near.into(month())} />
      </span>
      <span className="hd-sr" aria-live="polite">{inside && saysOf(now, format)}</span>
    </div>
  );
}
