/**
 * The dashboard a person makes (T132): rows whose cards share the whole width, so that no hole can be made. Every change
 * gives a new dashboard and leaves the one before as it was, so Undo is that one. The server holds what is sent to the
 * same measures (backend/team/dashboards.py).
 */
export const KINDS = { figure: 136, bars: 300, stacked: 320, line: 280, area: 300, lying: 320, ring: 300, table: 320, list: 340, flow: 620 } as const;
export type Kind = keyof typeof KINDS;
export const SLICERS = ["supplier", "group", "state", "month"] as const;
export type Slicer = (typeof SLICERS)[number];
/** `of`: the name of a ready card, or what somebody asked for in words of their own. */
export interface Card { id: string; of: string | object; kind: Kind; title: string; span: number }
export interface Row { high: number; cards: Card[] }
/** What stands on it. */
export interface Stands { rows: Row[]; slicers: Slicer[] }

export const WIDE = 12;
export const NARROWEST = 2;
export const BESIDE_MOST = 4;
export const CARDS_MOST = 24;
export const ROWS_MOST = 12;
export const LOW = 120;
/** Lower than this a drawing would lie over the words under it. A row of figures alone goes down to `LOW`. */
const DRAWN = 200;
export const HIGH = 760;
/** How high a row stands: one kept lower than what it holds can be read at is drawn at that. */
const leastOf = (r: Row) => (r.cards.every((c) => c.kind === "figure") ? LOW : DRAWN);
export const highOf = (r: Row) => Math.max(r.high, leastOf(r));
/** A list and the flow need the whole width. */
const alone = (c: Card) => c.kind === "list" || c.kind === "flow";

export type Spot = { row: number; at: number | null; after: boolean };

export const cardsOf = (rows: Row[]) => rows.flatMap((r) => r.cards);
const placeOf = (rows: Row[], id: string) => {
  const row = rows.findIndex((r) => r.cards.some((c) => c.id === id));
  return { row, at: row < 0 ? -1 : rows[row]!.cards.findIndex((c) => c.id === id) };
};
/** The whole width again, each with the share it had. */
function shared(cards: Card[]): Card[] {
  const sum = cards.reduce((n, c) => n + c.span, 0);
  let left = WIDE;
  return cards.map((c, i) => {
    const after = cards.length - 1 - i;
    const span = Math.max(NARROWEST, Math.min(after ? Math.round((c.span / sum) * WIDE) : left, left - after * NARROWEST));
    left -= span;
    return { ...c, span };
  });
}
const even = (cards: Card[]) => shared(cards.map((c) => ({ ...c, span: 1 })));
const put = (rows: Row[], at: number, cards: Card[]) => rows.map((r, i) => (i === at ? { ...r, cards } : r)).filter((r) => r.cards.length);

/** Beside the last cards of its height where there is room, and under all of them otherwise. The same rows come back where it has no place. */
export function add(rows: Row[], card: Omit<Card, "span">): Row[] {
  const one = { ...card, span: WIDE };
  const low = one.kind === "figure";
  const at = alone(one) ? -1 : rows.findLastIndex((r) => r.cards.length < (low ? BESIDE_MOST : 2) && r.cards.every((c) => (c.kind === "figure") === low && !alone(c)));
  if (cardsOf(rows).length >= CARDS_MOST || (at < 0 && rows.length >= ROWS_MOST)) return rows;
  return at < 0 ? [...rows, { high: KINDS[one.kind], cards: [one] }] : put(rows, at, even([...rows[at]!.cards, one]));
}
export function takeOff(rows: Row[], id: string): Row[] {
  const { row, at } = placeOf(rows, id);
  return row < 0 ? rows : put(rows, row, shared(rows[row]!.cards.toSpliced(at, 1)));
}
/** Another way to draw it, or other words over it: its place stays. */
export const change = (rows: Row[], id: string, said: Partial<Pick<Card, "kind" | "title" | "of">>): Row[] =>
  rows.map((r) => (r.cards.some((c) => c.id === id) ? { ...r, cards: r.cards.map((c) => (c.id === id ? { ...c, ...said } : c)) } : r));

/** Beside another card (`at`), or in a row of its own over or under a row. The same rows come back where it cannot go. */
export function move(rows: Row[], id: string, to: Spot): Row[] {
  const from = placeOf(rows, id);
  const goal = rows[to.row];
  if (from.row < 0 || !goal) return rows;
  const card = rows[from.row]!.cards[from.at]!;
  const here = from.row === to.row;
  if (to.at === null) {
    if ((here && goal.cards.length === 1) || (rows.length >= ROWS_MOST && rows[from.row]!.cards.length > 1)) return rows;
    const own = { high: rows[from.row]!.high, cards: [{ ...card, span: WIDE }] };
    return rows.flatMap((r, i) => {
      const cards = i === from.row ? shared(r.cards.toSpliced(from.at, 1)) : r.cards;
      const row = cards.length ? [{ ...r, cards }] : [];
      return i !== to.row ? row : to.after ? [...row, own] : [own, ...row];
    });
  }
  const beside = goal.cards[to.at];
  if (!beside || beside.id === id || (!here && (goal.cards.length >= BESIDE_MOST || alone(card) || goal.cards.some(alone)))) return rows;
  const rest = goal.cards.filter((c) => c.id !== id);
  const cards = rest.toSpliced(rest.indexOf(beside) + (to.after ? 1 : 0), 0, card);
  if (here) return put(rows, to.row, cards);
  return rows.map((r, i) => (i === to.row ? { ...r, cards: even(cards) } : i === from.row ? { ...r, cards: shared(r.cards.toSpliced(from.at, 1)) } : r)).filter((r) => r.cards.length);
}
/** One step on the page, for the keyboard and on a phone. */
export function step(rows: Row[], id: string, by: 1 | -1): Row[] {
  const { row, at } = placeOf(rows, id);
  if (row < 0) return rows;
  const after = by > 0;
  if (rows[row]!.cards[at + by]) return move(rows, id, { row, at: at + by, after });
  const next = rows[row + by];
  if (!next) return move(rows, id, { row, at: null, after });
  const beside = move(rows, id, { row: row + by, at: after ? 0 : next.cards.length - 1, after: !after });
  // Where it cannot stand beside them it goes past them, or out of its own row first.
  return beside !== rows ? beside : rows[row]!.cards.length > 1 ? move(rows, id, { row, at: null, after }) : move(rows, id, { row: row + by, at: null, after });
}
/** The card at `at` takes `span` of what it shares with the next one. */
export function widen(rows: Row[], row: number, at: number, span: number): Row[] {
  const [one, two] = [rows[row]?.cards[at], rows[row]?.cards[at + 1]];
  if (!one || !two) return rows;
  const both = one.span + two.span;
  const next = Math.max(NARROWEST, Math.min(both - NARROWEST, Math.round(span)));
  return next === one.span ? rows : put(rows, row, rows[row]!.cards.map((c) => (c === one ? { ...c, span: next } : c === two ? { ...c, span: both - next } : c)));
}
/** By the keyboard: a twelfth more or less, taken from the one beside it. */
export function wider(rows: Row[], id: string, by: 1 | -1): Row[] {
  const { row, at } = placeOf(rows, id);
  if (row < 0) return rows;
  const cards = rows[row]!.cards;
  return at < cards.length - 1 ? widen(rows, row, at, cards[at]!.span + by) : at > 0 ? widen(rows, row, at - 1, cards[at - 1]!.span - by) : rows;
}
export const heighten = (rows: Row[], row: number, to: number): Row[] => {
  const now = rows[row];
  if (!now) return rows;
  const high = Math.max(leastOf(now), Math.min(HIGH, Math.round(to / 10) * 10));
  return now.high === high ? rows : rows.map((r, i) => (i === row ? { ...r, high } : r));
};
