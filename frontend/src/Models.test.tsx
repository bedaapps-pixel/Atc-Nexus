import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { Initials } from "./Bell";
import * as models from "./Models";

const all = Object.entries(models);
const css = readFileSync("src/menu.css", "utf8");

it.each(all)("%s is drawn whole: every number is one, and every colour has a value in menu.css", (_, Model) => {
  const { container } = render(<Model />);
  const drawn = container.innerHTML;
  expect(drawn).not.toMatch(/NaN|undefined|Infinity/);
  for (const [, name] of drawn.matchAll(/var\((--[\w-]+)\)/g)) expect(css).toContain(`${name}:`);
  expect(container.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true"); // its name stands beside it
});
it("no two of them are alike", () => {
  expect(new Set(all.map(([, Model]) => render(<Model />).container.innerHTML)).size).toBe(all.length);
});
it.each([["Ann Planner", "AP"], ["Rana", "R"], ["  Ann  de  Boer ", "AB"], ["محمد علي", "مع"]])("the letters of %s are %s", (name, letters) => {
  expect(render(<Initials of={name} />).container.querySelector<HTMLElement>(".nx-who")!.dataset.letters).toBe(letters);
});
