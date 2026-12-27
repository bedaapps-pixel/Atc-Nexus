/** A rule that was left open takes every rule below it into itself, and says nothing: so the guide once lost its whole look. */
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it.each(["app.css", "ask.css", "menu.css", "strip.css", "dashboard.css", "map.css", "compare.css", "dates.css", "plans.css", "screen.css"])("closes every rule of %s, and none stands inside another by mistake", (file) => {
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

/** On 25 December the words of the reports were cut, since another page had called a small bar by their name. These are said in two places of the same thing. */
const SAME = [".nx-over", ".nx-reply-two", ".nx-says", ".nx-time-likely"];

it("no rule stands under a name that another part of the app has taken", () => {
  const names = [...readFileSync("src/app.css", "utf8").matchAll(/^(\.nx-[\w-]+) \{$/gm)].map((m) => m[1]!);
  expect(names.length).toBeGreaterThan(150);
  expect([...new Set(names.filter((n, i) => names.indexOf(n) !== i))].sort()).toEqual(SAME);
});

/** A page brings its rules along when it is opened, and they stay: the strip of an order once folded up the older plans that way. These say more of the same thing in another file. */
const SHARED = [".nx-list", ".nx-over-box", ".nx-pick", ".nx-plot", ".nx-scroll", ".nx-which"];

it("no two files give rules to one name", () => {
  const files = new Map<string, Set<string>>();
  for (const file of globSync("src/**/*.css"))
    for (const [, name] of readFileSync(file, "utf8").matchAll(/^\s*(\.nx-[\w-]+)/gm)) files.set(name!, (files.get(name!) ?? new Set()).add(file));
  expect(files.size).toBeGreaterThan(300);
  expect([...files].filter(([, of]) => of.size > 1).map(([name]) => name).sort()).toEqual(SHARED);
});

it("no rule asks for a colour that is not there", () => {
  // The colours of the library stand on .hd-root: whatever takes one over it, on :root, is thrown away whole by the browser, without a word.
  const ours = globSync("src/**/*.css").map((f) => readFileSync(f, "utf8")).join("\n");
  const library = readFileSync("node_modules/hadi-ui/dist/styles.css", "utf8");
  for (const [, rules] of ours.matchAll(/^:root \{([^}]*)\}/gm)) expect(rules).not.toContain("var(--hd-");
  const used = new Set([...ours.matchAll(/var\((--hd-[\w-]+)\)/g)].map((m) => m[1]!));
  expect(used.size).toBeGreaterThan(20);
  expect([...used].filter((name) => !new RegExp(`${name}\\s*:`).test(library + ours)).sort()).toEqual([]);
});

/** `:has(> :nth-child(7))` and `:has(~ * .nx-size)` fit whatever comes anywhere on the page: with either of them the browser styled a table of Material Explorer five times over while it was moved (27 December). What is asked for there needs a name. */
it("no rule asks what is inside it by a sign that every element has", () => {
  const asks = globSync("src/**/*.css").flatMap((f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").match(/:has\((?:[^()]|\([^()]*\))*\)/g) ?? []);
  expect(asks.length).toBeGreaterThan(40);
  const nameless = /(?:^|[\s>+~,(])(?:\*|:(?:nth|first|last|only|not)[\w-]*(?:\([^()]*\))?)(?=$|[\s,)])/;
  expect(asks.map((a) => a.slice(5, -1).replaceAll("> * >", ">")).filter((a) => nameless.test(a))).toEqual([]);
});
