/** What a hand pulls is one step for Undo, and none when it is let go where it began (T130). */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Mine } from "./api/dashboard";
import type { Row } from "./dashboard";
import { useKeeping } from "./keeping";

const row = (high: number): Row => ({ high, cards: [{ id: "a", of: "ready", kind: "figure", title: "", span: 12 }] });
const board = (high: number, version = 1): Mine => ({ rows: [row(high)], slicers: [], version, shownTo: [], others: [] });
const sent: { rows: Row[]; version: number }[] = [];
beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal("fetch", vi.fn((_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as { rows: Row[]; version: number };
    sent.push(body);
    return Promise.resolve(new Response(JSON.stringify({ ...board(0), ...body, version: body.version + 1 })));
  }));
});
const keeping = () => renderHook(({ read }: { read: Mine }) => useKeeping(read, () => undefined), { initialProps: { read: board(136) } });

it("a line that was only pressed, or let go with Escape, is no step", async () => {
  const { result } = keeping();
  act(() => result.current.change({ rows: [row(200)] }, false));
  act(() => result.current.change({ rows: [row(136)] }, false));
  expect(result.current.undo).toBeUndefined();
  act(() => result.current.change({ rows: [row(300)] }));
  act(() => result.current.change({ rows: [row(400)] }));
  act(() => result.current.undo!());
  expect(result.current.rows[0]!.high).toBe(300);
  await waitFor(() => expect(sent.at(-1)).toMatchObject({ rows: [row(300)] }));
});

it("a pull is one step, however many places it went over", async () => {
  const { result } = keeping();
  for (const high of [150, 180, 220]) act(() => result.current.change({ rows: [row(high)] }, false));
  expect(sent).toHaveLength(0);
  act(() => result.current.change({ rows: [row(220)] }));
  await waitFor(() => expect(sent).toHaveLength(1));
  act(() => result.current.undo!());
  expect(result.current.rows[0]!.high).toBe(136);
  expect(result.current.undo).toBeUndefined();
});

it("what Ask AI made of it can be taken back, too", () => {
  const { result, rerender } = keeping();
  rerender({ read: board(500, 2) });
  expect(result.current.rows[0]!.high).toBe(500);
  act(() => result.current.undo!());
  expect(result.current.rows[0]!.high).toBe(136);
});
