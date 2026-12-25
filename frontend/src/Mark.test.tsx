import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { Mark, Opens } from "./Mark";

test("the mark stands still unless it is told to move", () => {
  const { rerender } = render(<Mark />);
  const mark = () => screen.getByRole("img", { name: "Nexus" });
  expect(mark().dataset.moves).toBeUndefined();
  rerender(<Mark moves="draws" />);
  expect(mark().dataset.moves).toBe("draws");
});

test("two marks on one page have each their own paint: one that is hidden takes nothing from the other", () => {
  const { container } = render(<><Mark /><Mark /></>);
  const [one, two] = [...container.querySelectorAll("linearGradient")].map((g) => g.id);
  expect(one).not.toBe(two);
  expect([...container.querySelectorAll(".nx-mark-way")].map((w) => w.getAttribute("stroke"))).toEqual([`url(#${one})`, `url(#${two})`]);
});

test("while Nexus opens, a screen reader is told so", () => {
  render(<Opens />);
  expect(screen.getByRole("status").textContent).toContain("Nexus opens");
});

test("every picture that the page and the phone ask for is there", () => {
  const { icons } = JSON.parse(readFileSync("public/manifest.json", "utf8")) as { icons: { src: string }[] };
  const asked = [...readFileSync("index.html", "utf8").matchAll(/href="(\/[^"]+)"/g)].map((m) => m[1]!);
  for (const at of [...asked, ...icons.map((i) => i.src)]) expect(readFileSync(`public${at}`).length, at).toBeGreaterThan(100);
});

test("nothing of the mark moves where the computer asks for less movement", () => {
  const css = readFileSync("src/app.css", "utf8");
  const calm = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{\n[\s\S]*?\n\}\n/g, "");
  expect(css).toContain("animation: nx-draw");
  expect(calm).not.toMatch(/animation: nx-(draw|ring|run)/);
});
