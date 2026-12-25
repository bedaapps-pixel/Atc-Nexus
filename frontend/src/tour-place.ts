/** Where the card of the tour stands. Apart from Tour.tsx, so that it can be tried without a browser. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface Room {
  card: { width: number; height: number };
  /** Of the window. */
  width: number;
  height: number;
}
const GAP = 14;
const EDGE = 12;

/**
 * Beside what is lit and never over it, where there is room: under it, over it, at its end, at its start. Where there is
 * none, such as beside a list that fills the page, it stands at the foot of the window. Nothing is lit: in the middle.
 * `far`: under or over it, at its end and not at its beginning.
 */
export function besideOf(lit: Box | null, { card, width, height }: Room, far = false): { left: number; top: number } {
  const within = (v: number, size: number, most: number) => Math.round(Math.max(EDGE, Math.min(v, most - size - EDGE)));
  const place = (left: number, top: number) => ({ left: within(left, card.width, width), top: within(top, card.height, height) });
  if (!lit) return place((width - card.width) / 2, (height - card.height) / 2);
  const [right, bottom] = [lit.left + lit.width, lit.top + lit.height];
  const along = far ? right - card.width : lit.left;
  if (bottom + GAP + card.height + EDGE <= height) return place(along, bottom + GAP);
  if (lit.top - GAP - card.height >= EDGE) return place(along, lit.top - GAP - card.height);
  if (right + GAP + card.width + EDGE <= width) return place(right + GAP, lit.top);
  if (lit.left - GAP - card.width >= EDGE) return place(lit.left - GAP - card.width, lit.top);
  return place((width - card.width) / 2, height);
}
