/** What a page needs is fetched before it is opened, and never for whoever only passes by. */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ahead, useAhead } from "./ahead";
import { forget } from "./api/call";
import { orderRow } from "./api/orders";
import { forgetViews, noteAll, noteViews, viewsKnown } from "./api/views";

const plan = { revision: 3, defaultMonths: 6, published: [{ inUse: true }] } as Parameters<typeof useAhead>[0] & object;
const asked: string[] = [];
const lists = () => asked.map((url) => url.replace(/\?.*/, ""));
beforeEach(() => {
  asked.length = 0;
  forget();
  forgetViews();
  vi.useFakeTimers();
  noteAll({ materials: [], plan: [], orders: [], shortages: [], procurement: [] }); // as a window that opens has them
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
  it.each<Record<string, string>>([{ months: "3" }, { material: "5" }])("asks for nothing without a plan, and where a view of the person's own opens with %o", async (at) => {
    await ahead("/orders");
    await ahead("/orders", { ...plan, published: [] });
    noteViews("orders", [{ id: 1, name: "", opens: true, version: 1, at: "", state: { at, table: {} as never, heads: {} } }]);
    await ahead("/orders", plan);
    expect(asked).toEqual([]);
  });
  it("asks for the kept views again when another window may have changed them", async () => {
    vi.stubGlobal("fetch", async (url: string) => (asked.push(url), Response.json(url.startsWith("/api/views") ? { views: [{ id: 5 }] } : {})));
    vi.advanceTimersByTime(130_000);
    await ahead("/orders", plan);
    await vi.waitFor(() => expect(viewsKnown("orders")).toEqual([{ id: 5 }]));
    expect(lists().sort()).toEqual(["/api/orders", "/api/views"]);
  });
  it("asks for them once while the answer is on its way", async () => {
    vi.stubGlobal("fetch", (url: string) => (asked.push(url), url.startsWith("/api/views") ? new Promise((done) => setTimeout(() => done(Response.json({ views: [] })), 500)) : Promise.resolve(Response.json({}))));
    vi.advanceTimersByTime(130_000);
    for (let i = 0; i < 3; i++) await ahead("/orders", plan);
    expect(lists().filter((url) => url === "/api/views")).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(500);
    vi.advanceTimersByTime(130_000);
    await ahead("/orders", plan);
    expect(lists().filter((url) => url === "/api/views")).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(500);
  });
  it("what is on its way holds up nobody who wants one order", async () => {
    vi.stubGlobal("fetch", (url: string) => (asked.push(url), url.includes("ref=") ? Promise.resolve(Response.json({ rows: [{ ref: "MO/1" }] })) : new Promise(() => {})));
    void ahead("/orders", plan);
    expect(await orderRow("MO/1", 3, 6)).toEqual({ ref: "MO/1" });
    expect(asked).toHaveLength(2);
  });
});

describe("the pointer", () => {
  const Menu = () => {
    useAhead(plan, ["/orders", "/reports"]);
    return (
      <>
        <a href="/orders">Orders</a>
        <a href="/materials">Materials</a>
        <a href="/orders?view=all&open=MO%2F1">MO/1</a>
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
    fireEvent.pointerOver(screen.getByText("MO/1"));
    await rest(80);
    fireEvent.pointerOver(screen.getByText("Other"));
    await rest(80);
    expect(lists()).toEqual(["/api/materials"]);
    fireEvent.pointerDown(screen.getByText("Orders"));
    expect(lists()).toEqual(["/api/materials", "/api/orders"]);
  });
  const on = (connection: object) => vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as Navigator, { connection }));
  it.each([{ effectiveType: "3g", downlink: 0.4 }, { effectiveType: "4g", downlink: 10, saveData: true }])("on the line %o a list comes when its link is pressed and not before", async (line) => {
    on(line);
    vi.advanceTimersByTime(130_000); // the kept views are old too, and wait for the press as well
    render(<Menu />);
    fireEvent.pointerOver(screen.getByText("Orders"));
    await rest(4000);
    expect(asked).toEqual([]);
    fireEvent.pointerDown(screen.getByText("Orders"));
    expect(lists().sort()).toEqual(["/api/orders", "/api/views"]);
  });
  it("in a quiet moment the lists of the menu come on a fast line, and on no other", async () => {
    const first = render(<Menu />);
    await rest(3000);
    expect(asked).toEqual([]); // this browser does not say how fast its line is
    first.unmount();
    on({ effectiveType: "4g", downlink: 10 });
    render(<Menu />);
    await rest(3000);
    expect(lists()).toEqual(["/api/orders", "/api/reports"]);
  });
  it("nothing comes while somebody is at work on the page", async () => {
    on({ effectiveType: "4g", downlink: 10 });
    render(<Menu />);
    for (let i = 0; i < 5; i++) {
      await rest(1000);
      fireEvent.wheel(screen.getByText("Other"));
    }
    expect(lists()).toEqual([]);
    await rest(3000);
    expect(lists()).toEqual(["/api/orders", "/api/reports"]);
  });
});
