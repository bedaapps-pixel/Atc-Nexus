/** What a hand pulls is one step for Undo, and none when it is let go where it began (T132). */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Mine } from "./api/dashboard";
import type { Row } from "./dashboard";
import { useKeeping } from "./keeping";

const row = (high: number): Row => ({ high, cards: [{ id: "a", of: "ready", kind: "figure", title: "", span: 12 }] });
const board = (high: number, version = 1): Mine => ({ rows: [row(high)], slicers: [], version, past: [], shownTo: [], others: [] });
const sent: { rows: Row[]; version: number }[] = [];
beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal("fetch", vi.fn((_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string) as { rows: Row[]; version: number };
    sent.push(body);
    return Promise.resolve(new Response(JSON.stringify({ ...board(0), ...body, version: body.version + 1 })));
  }));
});
const keeping = (of = board(136)) => renderHook(({ read }: { read: Mine }) => useKeeping(read, () => undefined), { initialProps: { read: of } });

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

it("also what it did while the person was on another page", async () => {
  const stood = (high: number) => ({ rows: [row(high)], slicers: [] });
  const { result } = keeping({ ...board(500, 3), past: [stood(100), stood(200)] });
  act(() => result.current.undo!());
  expect(result.current.rows[0]!.high).toBe(200);
  act(() => result.current.undo!());
  expect(result.current.rows[0]!.high).toBe(100);
  expect(result.current.undo).toBeUndefined();
  await waitFor(() => expect(sent.map((x) => [x.rows[0]!.high, x.version])).toEqual([[200, 3], [100, 4]]));
});

/** The next answers of the server, one after the other. */
const answers = (...all: { status: number; body: object }[]) => {
  let i = 0;
  vi.stubGlobal("fetch", vi.fn((url: string, init: RequestInit) => {
    sent.push({ url, ...(JSON.parse(init.body as string) as object) } as unknown as (typeof sent)[number]);
    const { status, body } = all[Math.min(i++, all.length - 1)]!;
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }));
};
const changed = (there: Mine) => ({ status: 409, body: { code: "changed", message: "Changed in another window.", dashboard: there } });

it("what was kept is known again in whatever order the server gives the keys of a card", async () => {
  const back = (high: number): Row => ({ cards: [{ id: "a", of: "ready", kind: "figure", span: 12, title: "" }], high });
  answers(changed({ ...board(0, 2), rows: [back(300)] }));
  const { result } = keeping();
  act(() => result.current.change({ rows: [row(300)] }));
  await waitFor(() => expect(result.current.mine!.version).toBe(2));
  expect(result.current.fault).toBe("");
  act(() => result.current.undo!());
  expect(result.current.rows[0]!.high).toBe(136); // one step, not one that changes nothing
});

it("a change that waits behind a refused sharing does not write over the other window", async () => {
  answers(changed(board(700, 2)));
  const { result } = keeping();
  await act(async () => {
    const shares = result.current.share([5]).catch(() => undefined);
    await Promise.resolve();
    result.current.change({ rows: [row(200)] });
    await shares;
  });
  await waitFor(() => expect(result.current.rows[0]!.high).toBe(700));
  expect(sent).toHaveLength(1);
  act(() => result.current.undo!());
  expect(result.current.rows[0]!.high).toBe(200); // what was done here is one step back
});
