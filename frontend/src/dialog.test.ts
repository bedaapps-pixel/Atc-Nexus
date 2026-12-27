import { expect, test } from "vitest";

const files = import.meta.glob<string>("./**/*.tsx", { query: "?raw", import: "default", eager: true });

test("a window that asks before it is left is Nexus' own (Dialog.tsx), where a double press on “Keep editing” does nothing more", () => {
  const theirs = Object.entries(files)
    .filter(([at]) => !/\.test\.tsx$/.test(at) && at !== "./Dialog.tsx")
    .filter(([, text]) => /<Dialog\b[^]*?\bdirty\b/.test(text) && /import \{[^}]*\bDialog\b[^}]*\} from "hadi-ui"/.test(text));
  expect(theirs.map(([at]) => at)).toEqual([]);
});
