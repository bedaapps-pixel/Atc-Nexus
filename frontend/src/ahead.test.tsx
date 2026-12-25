/** What a page needs is fetched before it is opened, and never for whoever only passes by. */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ahead, useAhead } from "./ahead";
import { forget } from "./api/call";
import { forgetViews, noteViews } from "./api/views";

const plan = { revision: 3, defaultMonths: 6, published: [{ inUse: true }] } as Parameters<typeof useAhead>[0] & object;
const asked: string[] = [];
const lists = () => asked.map((url) => url.replace(/\?.*/, ""));
beforeEach(() => {
  asked.length = 0;
  forget();
  forgetViews();
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async (url: string) => (asked.push(url), Response.json({})));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ahead", () => {
  it("asks for the list that the page opens with, once", async () => {
    await ahead("/orders", plan);
    await ahead("/orders", plan);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/^\/api\/orders\?.*revision=3/);
    expect(asked[0]).toContain("months=6");
  });
  it.each(["/orders?months=3", "/orders?material=5", "/materials?by=week", "/orders?kept=1", "/settings", "/nowhere"])("asks for nothing at %s", async (href) => {
    await ahead(href, plan);
    expect(asked).toEqual([]);
  });
  it("asks for nothing without a plan, and where a view of the person's own opens with other months", async () => {
    await ahead("/orders");
    await ahead("/orders", { ...plan, published: [] });
    noteViews("orders", [{ id: 1, name: "", opens: true, version: 1, at: "", state: { at: { months: "3" }, table: {} as never, heads: {} } }]);
    await ahead("/orders", plan);
    expect(asked).toEqual([]);
  });
});

describe("the pointer", () => {
  const Menu = () => {
    useAhead(plan, ["/orders", "/reports"]);
    return (
      <>
        <a href="/orders">Orders</a>
        <a href="/materials">Materials</a>
        <a href="/api/file.xlsx">File</a>
        <button>Other</button>
      </>
    );
  };
  const rest = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("that rests on a link brings its page, and one that passes by does not", async () => {
    render(<Menu />);
    fireEvent.pointerOver(screen.getByText("Orders"));
    await rest(20);
    fireEvent.pointerOver(screen.getByText("Materials"));
    await rest(80);
    fireEvent.pointerOver(screen.getByText("File"));
    await rest(80);
    fireEvent.pointerOver(screen.getByText("Other"));
    await rest(80);
    expect(lists()).toEqual(["/api/materials"]);
    fireEvent.pointerDown(screen.getByText("Orders"));
    expect(lists()).toEqual(["/api/materials", "/api/orders"]);
  });
  it("in a quiet moment the lists of the menu come on a fast line, and on no other", async () => {
    const first = render(<Menu />);
    await rest(3000);
    expect(asked).toEqual([]); // this browser does not say how fast its line is
    first.unmount();
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { connection: { effectiveType: "4g", downlink: 10 } }));
    render(<Menu />);
    await rest(3000);
    expect(lists()).toEqual(["/api/orders", "/api/reports"]);
  });
});
