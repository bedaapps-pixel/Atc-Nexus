/** The rows of a dashboard, and arranging them by hand: a card is pulled, a line between two shares the width, a line under a row sets its height. */
import { GripVertical } from "lucide-react";
import { useState, type CSSProperties, type PointerEvent as Press, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { BESIDE_MOST, cardsOf, heighten, highOf, KINDS, move, widen, WIDE, type Card, type Row, type Spot } from "../dashboard";
import { MINE } from "../words/dashboard";

interface Pull { id: string; spot: Spot | null }
export interface Drawn { pulled: boolean; line?: "before" | "after"; onGrab: (e: Press) => void }
interface Props {
  rows: Row[];
  arrange: boolean;
  /** One card under the other, each at its own height. */
  small: boolean;
  titleOf: (card: Card) => string;
  card: (card: Card, row: number, drawn: Drawn) => ReactNode;
  /** `sure`: the hand has let go, so it is kept. */
  onChange: (rows: Row[], sure: boolean) => void;
}
/** Over the upper and the lower fifth of a card another one goes over or under its whole row. */
const EDGE = 0.22;
const boxOf = (e: Press) => e.currentTarget.closest(".nx-rows")!;

export function DashboardRows({ rows, arrange, small, titleOf, card, onChange }: Props) {
  const [pull, setPull] = useState<Pull | null>(null);

  const spotAt = (box: Element, id: string, x: number, y: number): Spot | null => {
    const under = document.elementsFromPoint(x, y).map((e) => e.closest<HTMLElement>("[data-place]")).find((e) => e && box.contains(e));
    if (!under) return null;
    const [row, at] = under.dataset.place!.split(" ").map(Number) as [number, number];
    const r = under.getBoundingClientRect();
    const [across, down] = [(x - r.left) / r.width, (y - r.top) / r.height];
    const goal = rows[row]!;
    if (down < EDGE || down > 1 - EDGE) return { row, at: null, after: down > 0.5 };
    const spot = { row, at, after: across > 0.5 };
    return goal.cards.length >= BESIDE_MOST && !goal.cards.some((c) => c.id === id) ? null : spot;
  };
  /** Follows the hand until it lets go. Escape, or a hand that is taken away, leaves all as it was. */
  const follow = (e: Press, at: (x: number, y: number) => void, end: (sure: boolean) => void) => {
    if (e.button) return;
    e.preventDefault();
    const go = (m: PointerEvent) => at(m.clientX, m.clientY);
    const done = (sure: boolean) => {
      window.removeEventListener("pointermove", go);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", off);
      window.removeEventListener("keydown", key, true);
      end(sure);
    };
    const [up, off] = [() => done(true), () => done(false)];
    const key = (k: KeyboardEvent) => k.key === "Escape" && (k.preventDefault(), k.stopPropagation(), done(false));
    window.addEventListener("pointermove", go);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", off);
    window.addEventListener("keydown", key, true);
  };
  const grab = (id: string, e: Press) => {
    const box = boxOf(e);
    // What follows the hand moves by itself: the cards are drawn again only when another place is under it.
    const ghost = () => box.querySelector<HTMLElement>(".nx-ghost");
    let spot: Spot | null = null;
    follow(e, (x, y) => {
      const next = spotAt(box, id, x, y);
      if (!ghost() || next?.row !== spot?.row || next?.at !== spot?.at || next?.after !== spot?.after) flushSync(() => setPull({ id, spot: next }));
      spot = next;
      ghost()?.style.setProperty("translate", `${x + 12}px ${y + 12}px`);
    }, (sure) => {
      setPull(null);
      const next = sure && spot ? move(rows, id, spot) : rows;
      if (next !== rows) onChange(next, true);
    });
  };
  /** Of a line that is pulled: every step is seen, and the last one is kept. */
  const pullLine = (e: Press, next: (x: number, y: number) => Row[]) => {
    let last = rows;
    follow(e, (x, y) => {
      const now = next(x, y);
      if (JSON.stringify(now) === JSON.stringify(last)) return;
      last = now;
      onChange(last, false);
    }, (sure) => onChange(sure ? last : rows, sure && last !== rows));
  };
  const share = (row: number, at: number) => (e: Press) => {
    const box = boxOf(e);
    const frame = box.getBoundingClientRect();
    const before = rows[row]!.cards.slice(0, at).reduce((n, c) => n + c.span, 0);
    const from = getComputedStyle(box).direction === "rtl" ? (x: number) => frame.right - x : (x: number) => x - frame.left;
    pullLine(e, (x) => widen(rows, row, at, (from(x) / frame.width) * WIDE - before));
  };
  const tall = (row: number) => (e: Press) => {
    const [y0, high] = [e.clientY, highOf(rows[row]!)];
    pullLine(e, (_, y) => heighten(rows, row, high + y - y0));
  };

  const spot = pull?.spot;
  const name = pull && cardsOf(rows).find((c) => c.id === pull.id);
  return (
    <div className="nx-rows" data-pulling={pull ? "" : undefined} data-small={small || undefined} style={{ "--rows": rows.length - 1 } as CSSProperties}>
      {rows.map((r, row) => (
        <div
          // By its cards, so that a row that goes elsewhere takes its lists with it.
          key={r.cards.map((c) => c.id).toSorted().join(" ")}
          className="nx-row"
          data-line={spot?.row === row && spot.at === null ? (spot.after ? "under" : "over") : undefined}
          data-low={r.high <= KINDS.figure || undefined}
          style={small ? undefined : ({ gridTemplateColumns: r.cards.map((c) => `minmax(0, ${c.span}fr)`).join(" "), "--high": `${highOf(r)}px` } as CSSProperties)}
        >
          {r.cards.map((c, at) => (
            <div key={c.id} className="nx-cell" data-place={`${row} ${at}`} style={small ? ({ "--high": `${c.kind === "figure" ? 128 : Math.max(330, Math.min(r.high, c.kind === "flow" ? KINDS.flow : 440))}px` } as CSSProperties) : undefined}>
              {card(c, row, { pulled: pull?.id === c.id, line: spot?.row === row && spot.at === at ? (spot.after ? "after" : "before") : undefined, onGrab: (e) => grab(c.id, e) })}
              {arrange && !small && at < r.cards.length - 1 && <span className="nx-pull-x" title={MINE.share} onPointerDown={share(row, at)} />}
            </div>
          ))}
          {arrange && !small && <span className="nx-pull-y" title={MINE.height} onPointerDown={tall(row)} />}
        </div>
      ))}
      {pull && name && <div className="nx-ghost" aria-hidden><GripVertical /> {titleOf(name)}</div>}
    </div>
  );
}
