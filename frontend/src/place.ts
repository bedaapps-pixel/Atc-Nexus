/** What the frame knows of the assistant while its panel is closed: the rest is loaded with it (ai.ts). */
import { opened, to, type Thing } from "./addresses";
import type { Asked, Place } from "./api/ai";
import { nameOf } from "./ring/things";

export const isOpen = (x: Asked | undefined) => x?.state === "waiting" || x?.state === "working";

/**
 * What a question is about: the page by its address without the first stroke, and the order, material or supplier that was pointed at, else the one whose panel
 * is open. `label`: what the person knows it by.
 */
export function placeOf(pathname: string, search: string, pointed?: Thing): { place: Place; label: string | null } {
  const page = pathname.slice(1);
  const of = pointed ?? opened(pathname + search);
  const at = new URLSearchParams(search);
  const board = pathname === to.overview() && at.get("view") === "mine" && !at.has("of") ? { board: true as const } : {};
  return of ? { place: { page, kind: of.kind, id: of.key }, label: nameOf(of) } : { place: { page, ...board }, label: null };
}
