/** The row that was stepped to last gets the focus when its panel closes. */
import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { step, useStepped } from "./steps";

const KEYS = ["a", "b", "c"];
/** As the library's panel does it: a frame after it closed the focus goes to `back`, if it is nowhere. */
function Panel({ back }: { back: string }) {
  useEffect(() => {
    screen.getByRole("button", { name: "Next" }).focus();
    return () => void requestAnimationFrame(() => document.activeElement === document.body && screen.getByRole("button", { name: back }).focus());
  }, [back]);
  return <button>Next</button>;
}
function List({ open }: { open: string | null }) {
  useStepped(open, (at, focus) => { if (focus) screen.getByRole("button", { name: KEYS[at] }).focus(); });
  return <>{KEYS.map((k) => <button key={k}>{k}</button>)}<input aria-label="Search" />{open && <Panel back="a" />}</>;
}
const frames = () => act(() => new Promise((done) => setTimeout(done, 60)));

beforeEach(cleanup);
const stepped = async () => {
  const { rerender } = render(<List open="a" />);
  const go = vi.fn();
  step({ keys: KEYS, now: "a", onGo: go }, 1);
  step({ keys: KEYS, now: "a", onGo: go }, 1);
  expect(go.mock.calls).toEqual([["b"], ["c"]]);
  rerender(<List open="c" />);
  await frames();
  return () => rerender(<List open={null} />);
};
it("gets it also where the panel would give it back to the row that was pressed at first", async () => {
  const close = await stepped();
  close();
  await frames();
  expect(document.activeElement?.textContent).toBe("c");
});
it("takes it from nothing that a person went to meanwhile", async () => {
  const close = await stepped();
  screen.getByRole("textbox", { name: "Search" }).focus();
  close();
  await frames();
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Search" }));
});
