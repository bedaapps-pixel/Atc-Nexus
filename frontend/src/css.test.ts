/** A rule that was left open takes every rule below it into itself, and says nothing: so the guide once lost its whole look. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it.each(["app.css", "menu.css", "map.css", "compare.css", "dates.css"])("closes every rule of %s, and none stands inside another by mistake", (file) => {
  const css = readFileSync(join(import.meta.dirname, file), "utf8");
  let open: string[] = [];
  const inside: string[] = [];
  css.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").forEach((line) => {
    if (line.includes("{")) {
      // A rule at the edge of the page belongs to nothing.
      if (/^\S/.test(line) && open.length) inside.push(`${line} in ${open.at(-1)}`);
      open = [...open, ...[...line.matchAll(/\{/g)].map(() => line)];
    }
    open = open.slice(0, Math.max(0, open.length - (line.match(/\}/g)?.length ?? 0)));
  });
  expect(inside).toEqual([]);
  expect(open).toEqual([]);
});
