/**
 * What Ask AI knows of Nexus is what Nexus says of itself. After a new page, or another word on one:
 *   WRITE_ANSWERS=1 npx vitest run src/handbook.test.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { answers } from "./made/answers";
import { EVERYONE } from "./words/guide";
import { handbook } from "./words/handbook";

const FILE = join(import.meta.dirname, "../../backend/ai/handbook.json");
const book = handbook(answers.rules);
const written = `${JSON.stringify(book, null, 1)}\n`;
if (process.env.WRITE_ANSWERS) writeFileSync(FILE, written);

/** Files of words that say nothing of their own about how Nexus is used, with the reason. */
const LEFT_OUT: Record<string, string> = {
  "chooser.ts": "The words inside a list of choices",
  "files.ts": "What three kinds of files are called; that Ask AI makes them stands among the tasks",
  "find.ts": "What the search says; what it does stands under the pages",
  "stories.ts": "Told with the figures of the plan in use; what a story is stands under the pages",
};

describe("what Ask AI knows of Nexus", () => {
  it("is what the pages say today", () => {
    expect(readFileSync(FILE, "utf8"), "A word of a page changed. Write the file anew, as the head of this test says.").toBe(written);
  });

  it("takes in every file of words, so that nothing new goes live unknown to it", () => {
    const source = (file: string) => readFileSync(join(import.meta.dirname, "words", file), "utf8");
    const taken = new Set(["pages.ts", "handbook.ts", "guide.ts"]);
    for (const file of ["pages.ts", "handbook.ts", "guide.ts"]) for (const [, name] of source(file).matchAll(/from "\.\/(\w+)"/g)) taken.add(`${name}.ts`);
    expect(readdirSync(join(import.meta.dirname, "words")).filter((f) => !taken.has(f) && !(f in LEFT_OUT))).toEqual([]);
  });

  it("says something of every page, and names each thing on it once", () => {
    for (const [at, page] of Object.entries(book.pages)) {
      expect(page.is.length, at).toBeGreaterThan(40);
      const names = page.parts.map((p) => p.name);
      expect(names.filter((n, i) => names.indexOf(n) !== i), at).toEqual([]);
      for (const p of page.parts) expect(p.means, `${at}: ${p.name}`).toMatch(/[.?!]$/);
    }
    expect(book.tasks.length).toBeGreaterThan(EVERYONE.length);
  });

  it("holds no day of a made-up plan and no word that was left empty", () => {
    expect(written).not.toMatch(/\b20\d\d\b|undefined|\[object|ATC/);
  });
});
