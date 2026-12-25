/** What a person set for themselves, kept at the account (own.ts). What the server keeps of it: backend/tests/test_own.py. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { storeOf, type Own } from "./own";

const sent: Own[] = [];
const keep = (said: Own) => (sent.push(said), Promise.resolve());
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sent.length = 0;
});
afterEach(() => vi.useRealTimers());

it("reads what the account holds, and what this browser had where the account holds nothing yet", () => {
  localStorage.setItem("hadi.menu.narrow", "true");
  localStorage.setItem("hadi.zoom.orders", "90");
  localStorage.setItem("hadi.broken", "{");
  const store = storeOf({ "zoom.orders": 110 }, keep);
  expect(["zoom.orders", "menu.narrow", "broken", "nothing"].map((name) => store.read(name))).toEqual([110, true, undefined, undefined]);
});

it("sends once when the hand rests, and only what changed", async () => {
  const store = storeOf({ "zoom.orders": 110 }, keep);
  for (const px of [120, 140, 160]) store.write("table.orders", { widths: { ref: px } });
  store.write("menu.narrow", true);
  expect(store.read("table.orders")).toEqual({ widths: { ref: 160 } });
  expect(sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent).toEqual([{ "table.orders": { widths: { ref: 160 } }, "menu.narrow": true }]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent).toHaveLength(1);
});

it("sends at once when it is told to, such as before somebody signs out, and nothing when nothing waits", async () => {
  const store = storeOf({}, keep);
  await store.flush();
  expect(sent).toEqual([]);
  store.write("tour", 1);
  await store.flush();
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent).toEqual([{ tour: 1 }]);
});

it("keeps what did not arrive for the next time, and never puts it over something newer", async () => {
  let down = true;
  const store = storeOf({}, (said) => (down ? Promise.reject(new Error("no way out")) : keep(said)));
  store.write("a", 1);
  store.write("b", 1);
  const first = store.flush();
  store.write("b", 2);
  await first;
  expect(store.read("a")).toBe(1);
  down = false;
  await store.flush();
  expect(sent).toEqual([{ a: 1, b: 2 }]);
});
