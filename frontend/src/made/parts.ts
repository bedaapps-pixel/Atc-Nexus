/** A long report as planning/reports gives it out: the server searches, filters, sorts and groups its rows, and sends one part of them. */
import { fold } from "hadi-ui";
import { unpacked, type Packed } from "../api/reports";
import { among } from "../several";

const signs = new Intl.Collator("en", { numeric: true });

export function part(of: Packed, ask: URLSearchParams, size: number): Packed {
  const at = (id: string) => of.columns.findIndex((c) => c.id === id);
  const said = unpacked(of).rows.map(({ cells }, i) => ({ cells, row: of.rows[i]! }));
  const words = fold(ask.get("q") ?? "").split(/\s+/).filter(Boolean);
  const chosen = of.filters.flatMap((f) => (ask.get(f.id) ? [{ i: at(f.id), fits: among(ask.get(f.id)!) }] : []));
  const left = said.filter(({ cells }) => {
    const text = fold(cells.join(" "));
    return chosen.every(({ i, fits }) => fits(String(cells[i]))) && words.every((w) => text.includes(w));
  });
  const by = at(ask.get("by") ?? "");
  const turn = by < 0 ? [] : (of.long!.choices[of.columns[by]!.id] ?? [...new Set(left.map((x) => String(x.cells[by])))].sort(signs.compare));
  const sort = (ask.get("sort") ?? "").split(",").filter(Boolean).map((s) => ({ i: at(s.replace("-", "")), down: s.startsWith("-") }));
  left.sort((a, b) => {
    if (by >= 0 && a.cells[by] !== b.cells[by]) return turn.indexOf(String(a.cells[by])) - turn.indexOf(String(b.cells[by]));
    for (const { i, down } of sort) {
      const [x, y] = [a.cells[i], b.cells[i]];
      const none = [x, y].map((v) => v === null || v === "");
      if (none[0] !== none[1]) return none[0] ? 1 : -1; // nothing comes last, whichever way it is sorted
      const first = typeof x === "number" && typeof y === "number" ? x - y : signs.compare(String(x), String(y));
      if (first) return down ? -first : first;
    }
    return 0;
  });
  const first = (Number(ask.get("page") ?? 1) - 1) * size;
  return {
    ...of,
    rows: left.slice(first, first + size).map((x) => x.row),
    long: { ...of.long!, size, total: left.length, groups: Object.fromEntries(turn.map((name) => [name, left.filter((x) => x.cells[by] === name).length] as const).filter(([, n]) => n)) },
  };
}
