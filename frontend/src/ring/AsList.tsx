/**
 * The same actions as an ordinary list: for the menu key on a row, for the button on a phone, and for whoever hears the page.
 * The library's Menu opens off its own button and its ContextMenu round its own child, and neither holds a list in a list or says why
 * an entry is off: so this one wears their clothes and moves by itself.
 */
import { ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { RING } from "../words/ring";
import type { Point, RingAbout, RingItem } from "./ActionRing";
import { isShortcut, useLevels } from "./levels";

interface Props {
  at: Point;
  about: RingAbout;
  items: RingItem[];
  /** What had the focus: it gets it back. */
  from: Element | null;
  onClose: () => void;
}
/** So far from the edge of the screen. */
const EDGE = 8;

export function AsList({ at, about, items: first, from, onClose }: Props) {
  const { items, inside, level, close, ...go } = useLevels(first, from, onClose);
  const [on, setOn] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  // Whole in sight: near an edge it moves in.
  useLayoutEffect(() => {
    const list = box.current!;
    const place = () => {
      list.style.left = `${Math.max(EDGE, Math.min(at.x, innerWidth - list.offsetWidth - EDGE))}px`;
      list.style.top = `${Math.max(EDGE, Math.min(at.y, innerHeight - list.offsetHeight - EDGE))}px`;
    };
    place();
    addEventListener("resize", place);
    return () => removeEventListener("resize", place);
  }, [at, level]);
  useEffect(() => {
    box.current!.querySelectorAll<HTMLElement>("[role=menuitem]")[on]?.focus();
  }, [on, level]);

  const back = () => {
    const at = go.back();
    if (at !== null) setOn(at);
  };
  const pick = (item: RingItem | undefined) => {
    if (go.pick(item)) setOn(0);
  };
  const typed = (e: KeyboardEvent) => {
    const n = items.length;
    const letter = e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.altKey && !e.metaKey ? e.key.toLowerCase() : "";
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) setOn((on + step + n) % n);
    else if (e.key === "Home") setOn(0);
    else if (e.key === "End") setOn(n - 1);
    else if (e.key === "Enter" || e.key === " ") pick(items[on]);
    else if (e.key === "ArrowRight") { if (items[on]?.items) pick(items[on]); }
    else if (e.key === "ArrowLeft") { if (inside) back(); }
    else if (e.key === "Escape") back();
    else if (letter) {
      const next = items.findIndex((_, i) => items[(on + 1 + i) % n]!.label.toLowerCase().startsWith(letter));
      if (next >= 0) setOn((on + 1 + next) % n);
    } else if (e.key !== "Tab") { // that one goes nowhere: what is behind the list is out of reach
      if (isShortcut(e)) close();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };
  const outside = (e: MouseEvent) => { if (e.target === e.currentTarget) close(); };
  return (
    <div className="nx-ring-over" onClick={outside} onContextMenu={(e) => { e.preventDefault(); close(); }} onKeyDown={typed}>
      <div className="hd-float hd-menu nx-ring-list" role="menu" ref={box} aria-label={inside ? inside.label : RING.of(about.kind, about.name)} key={level}>
        <p aria-hidden>{inside ? inside.label : <>{about.kind} <strong>{about.name}</strong></>}</p>
        <div className="hd-menu-line" role="separator" />
        {items.map((it, i) => (
          <div
            key={it.id}
            role="menuitem"
            tabIndex={-1}
            className="hd-menu-item"
            aria-disabled={!!it.off || undefined}
            aria-haspopup={it.items ? "menu" : undefined}
            aria-label={it.off && `${it.label}. ${it.off}`}
            data-highlighted={i === on ? "" : undefined}
            data-disabled={it.off ? "" : undefined}
            title={it.off}
            onFocus={() => setOn(i)}
            onPointerMove={() => setOn(i)}
            onClick={() => pick(it)}
          >
            {it.icon}
            <span className="hd-grow">{it.label}</span>
            {it.items && <ChevronRight aria-hidden />}
          </div>
        ))}
      </div>
    </div>
  );
}
