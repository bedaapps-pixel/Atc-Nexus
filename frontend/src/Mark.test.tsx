import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { Mark, Opens } from "./Mark";

test("the mark lives unless it is told otherwise, and stands still on paper", () => {
  const { rerender } = render(<Mark />);
  const mark = () => screen.getByRole("img", { name: "Nexus" });
  expect(mark().dataset.moves).toBe("lives");
  rerender(<Mark moves="still" />);
  expect(mark().dataset.moves).toBe("still");
});

test("while Nexus opens, a screen reader is told so", () => {
  render(<Opens />);
  expect(screen.getByRole("status").textContent).toContain("Nexus opens");
});

test("every picture that the page and the phone ask for is there", () => {
  const { icons } = JSON.parse(readFileSync("public/manifest.json", "utf8")) as { icons: { src: string }[] };
  const asked = [...readFileSync("index.html", "utf8").matchAll(/href="(\/[^"]+)"/g)].filter(([tag]) => !tag.includes("/api/")).map((m) => m[1]!);
  for (const at of [...asked, ...icons.map((i) => i.src)]) expect(readFileSync(`public${at}`).length, at).toBeGreaterThan(100);
});

test("nothing of the mark moves where the computer asks for less movement", () => {
  const css = readFileSync("src/mark.css", "utf8");
  const calm = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{\n[\s\S]*?\n\}\n/g, "");
  expect(css.match(/animation: nx-/g)?.length).toBeGreaterThan(2);
  expect(calm).not.toContain("animation:");
});
