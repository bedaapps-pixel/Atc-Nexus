import { fold } from "hadi-ui";
import type { ApiError } from "./api/call";
import { materials } from "./api/materials";
import { to } from "./addresses";

/** Whether every word that was typed is somewhere in a text, in any order and in small or large letters. */
export function wordsOf(text: string): (...within: string[]) => boolean {
  const words = fold(text).split(/\s+/).filter(Boolean);
  return (...within) => {
    const all = fold(within.join(" "));
    return words.every((w) => all.includes(w));
  };
}
/** The same for a material: "bushing 36" finds "Bushing, 36 kV". */
export function finder(text: string): (m: { code: string; name: string }) => boolean {
  const fits = wordsOf(text);
  return (m) => fits(m.code, m.name);
}

/** What Ctrl and K finds. Without an address it only says something. */
export interface Hit {
  id: string;
  label: string;
  group: string;
  href?: string;
}
/** `shown`: the months of the page the person is on; the search keeps them. T066 adds orders and suppliers here, behind the switch `find`. */
export async function search(text: string, revision: number, months: number, shown?: number): Promise<Hit[]> {
  const { rows } = await materials(revision, months).catch((e: ApiError) => ({ rows: e.message }));
  if (typeof rows === "string") return [{ id: "fault", label: `The materials could not be searched. ${rows}`, group: "Materials" }];
  const found = rows.filter(finder(text)).slice(0, 20);
  return found.map((r) => ({
    id: `m${r.n}`,
    // One code in two units is two materials.
    label: `${r.code}  ${r.name}${found.some((o) => o !== r && o.code === r.code) ? `, in ${r.uom}` : ""}`,
    group: "Materials",
    href: to.material(r, shown),
  }));
}
