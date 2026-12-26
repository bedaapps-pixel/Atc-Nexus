/** What a person set for themselves, kept at the account (own.ts). What the server keeps of it: backend/tests/test_own.py. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "./api/call";
import { sizeOf, storeOf, USUAL, wider, type Own } from "./own";

const sent: Own[] = [];
const ends: (() => void)[] = [];
/** One that is in use, as under the provider. */
const live = (first: Own, by: (said: Own) => Promise<unknown> = keep, before?: Own) => {
  const it = storeOf(first, before, by);
  ends.push(it.live());
  return it;
};
const keep = (said: Own) => (sent.push(said), Promise.resolve());
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  sent.length = 0;
});
afterEach(() => {
  for (const end of ends.splice(0)) end();
  vi.useRealTimers();
});

it("reads what the account holds, and what this browser had where the account holds nothing yet", () => {
  localStorage.setItem("hadi.panel.open", "true");
  localStorage.setItem("hadi.zoom.orders", "90");
  localStorage.setItem("hadi.broken", "{");
  const own = live({ "zoom.orders": 110 });
  expect(["zoom.orders", "panel.open", "broken", "nothing"].map((name) => own.read(name))).toEqual([110, true, undefined, undefined]);
});

it("sends once when the hand rests, and only what changed", async () => {
  const own = live({ "zoom.orders": 110 });
  for (const px of [120, 140, 160]) own.write("table.orders", { widths: { ref: px } });
  own.write("panel.open", true);
  expect(own.read("table.orders")).toEqual({ widths: { ref: 160 } });
  expect(sent).toEqual([]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent).toEqual([{ "table.orders": { widths: { ref: 160 } }, "panel.open": true }]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent).toHaveLength(1);
});

it("sends at once when it is told to, such as before somebody signs out, and nothing when nothing waits", async () => {
  const own = live({});
  await own.flush();
  expect(sent).toEqual([]);
  own.write("tour", 1);
  await own.flush();
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent).toEqual([{ tour: 1 }]);
});

it("keeps what did not arrive, tries again by itself, and never puts it over something newer", async () => {
  let down = true;
  const own = live({}, (said) => (down ? Promise.reject(new Error("no way out")) : keep(said)));
  own.write("a", 1);
  own.write("b", 1);
  const first = own.flush();
  await vi.advanceTimersByTimeAsync(0);
  own.write("b", 2);
  await first;
  expect(own.read("a")).toBe(1);
  expect(own.unsent()).toEqual({ a: 1, b: 2 });
  down = false;
  await vi.advanceTimersByTimeAsync(40_000);
  expect(Object.assign({}, ...sent)).toEqual({ a: 1, b: 2 });
  expect(own.unsent()).toEqual({});
});

it("sends one after the other, so that nothing older arrives after what is newer", async () => {
  const doors: { open: () => void; shut: () => void }[] = [];
  const own = live({}, (said) => new Promise<void>((open, shut) => (sent.push(said), doors.push({ open, shut: () => shut(new Error("too late")) }))));
  own.write("w", "first");
  void own.flush();
  await vi.advanceTimersByTimeAsync(0);
  own.write("w", "second");
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent).toEqual([{ w: "first" }]);
  doors[0]!.shut();
  await vi.advanceTimersByTimeAsync(40_000);
  doors[1]!.open();
  await vi.advanceTimersByTimeAsync(40_000);
  expect(sent).toEqual([{ w: "first" }, { w: "second" }]);
});

it("does not ask again for what the server will never keep", async () => {
  let asked = 0;
  const own = live({}, () => (asked++, Promise.reject(new ApiError("too_many", "Nexus keeps no more"))));
  own.write("a", 1);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(asked).toBe(1);
});

it("sends at once when the page is closed", () => {
  const own = live({});
  own.write("tour", 1);
  window.dispatchEvent(new Event("pagehide"));
  expect(sent).toEqual([{ tour: 1 }]);
});

it("says nothing more after its person is gone, and gives what is left to the next store of the same person", async () => {
  const own = storeOf({}, {}, keep);
  const end = own.live();
  own.write("a", 1);
  end();
  await own.flush();
  window.dispatchEvent(new Event("pagehide"));
  await vi.advanceTimersByTimeAsync(120_000);
  expect(sent).toEqual([]);
  const next = live({ a: 0 }, keep, own.unsent());
  expect(next.read("a")).toBe(1);
  await vi.advanceTimersByTimeAsync(1000);
  expect(sent).toEqual([{ a: 1 }]);
});

it("takes only a size that is one, and widens the columns as much as the letters", () => {
  expect(sizeOf({ text: "larger", room: "comfortable" })).toEqual({ text: "larger", room: "comfortable" });
  for (const wrong of [undefined, null, "large", 3, { text: "huge", room: 1 }]) expect(sizeOf(wrong)).toEqual(USUAL);
  expect((["normal", "large", "larger"] as const).map((text) => Math.round(13 * wider({ ...USUAL, text })))).toEqual([13, 15, 17]);
});

it("a menu that was left wide is narrow, whether the account or this browser kept it", () => {
  localStorage.setItem("hadi.menu.narrow", "false");
  expect(storeOf({ "menu.narrow": false }).read("menu.narrow")).toBeUndefined();
  expect(storeOf({}).read("menu.narrow")).toBeUndefined();
});
