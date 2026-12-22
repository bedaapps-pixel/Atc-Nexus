import { render, screen as page, waitFor } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { mockFetch } from "@/test/utils";
import { makeQueryClient } from "./Providers";
import { screen } from "./screens";
import { prepareFirst, prepareRest } from "./start";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const routes = () => {
  const [orders, tasks] = [vi.fn(() => Promise.resolve()), vi.fn(() => Promise.resolve())];
  return { orders, tasks, routes: [{ children: [{ path: "/mo-readiness", handle: orders }, { path: "/tasks", handle: tasks }] }] };
};

it("asks for the account, the data revision and the opened screen at once", () => {
  const calls = mockFetch(() => ({ status: 200, body: {} }));
  const r = routes();
  prepareFirst(makeQueryClient(), r.routes, "/mo-readiness");
  expect(calls.map((c) => c.url)).toEqual(["/api/v1/auth/me", "/api/v1/snapshots/active"]);
  expect(r.orders).toHaveBeenCalledOnce();
  expect(r.tasks).not.toHaveBeenCalled();
});

it("reads the other screens only while nothing else is loading", async () => {
  vi.useFakeTimers();
  const r = routes();
  const client = makeQueryClient();
  let done = (_: unknown) => {};
  void client.prefetchQuery({ queryKey: ["busy"], queryFn: () => new Promise((resolve) => (done = resolve)) });
  prepareRest(client, r.routes);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(r.orders).not.toHaveBeenCalled();
  done(1);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(r.orders).toHaveBeenCalledOnce();
  expect(r.tasks).toHaveBeenCalledOnce();
});

it("draws a prepared screen without a loading sign, and an unprepared one after it", async () => {
  const load = () => Promise.resolve({ Orders: () => <p>Orders</p> });
  const early = screen(load, "Orders");
  await early.prepare();
  render(<Suspense fallback="Loading">{early.element}</Suspense>);
  expect(page.getByText("Orders")).toBeInTheDocument();
  render(<Suspense fallback="Loading">{screen(load, "Orders").element}</Suspense>);
  expect(page.getByText("Loading")).toBeInTheDocument();
  await waitFor(() => expect(page.getAllByText("Orders")).toHaveLength(2));
});

it("leaves a failed early read for the moment the screen is opened", async () => {
  const load = vi.fn(() => Promise.resolve({ Orders: () => <p>Orders</p> })).mockRejectedValueOnce(new Error("offline"));
  const orders = screen(load, "Orders");
  await orders.prepare();
  render(<Suspense fallback="Loading">{orders.element}</Suspense>);
  expect(await page.findByText("Orders")).toBeInTheDocument();
});
