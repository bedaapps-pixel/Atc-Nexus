/** The size of the letters and the room of the rows (size.css, SizeDialog.tsx): chosen, kept and set back. How it looks: e2e/size.spec.ts. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { emptyState, type Column, type TableState } from "hadi-ui";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { forget } from "./api/call";
import { App } from "./App";
import { larger, useWider, Wider } from "./hooks";
import { pretend } from "./made/server";
import { SIZE } from "./words/size";

const kept: Record<string, unknown>[] = [];
beforeEach(() => {
  vi.unstubAllGlobals();
  forget();
  localStorage.clear();
  kept.length = 0;
  const answers = pretend();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url) === "/api/me/own") kept.push(JSON.parse(String(init!.body)).own);
    return answers(url, init);
  }));
});
afterEach(cleanup);
const open = async () => {
  render(<RouterProvider router={createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: ["/orders"] })} />);
  await userEvent.click(await screen.findByRole("button", { name: /^Account of/ }, { timeout: 5000 }));
  await userEvent.click(await screen.findByRole("menuitem", { name: SIZE.title }));
  return within(await screen.findByRole("dialog", { name: SIZE.title }));
};
const choose = async (box: ReturnType<typeof within>, name: string) => userEvent.click(box.getByText(name, { exact: true }));
const now = () => [document.documentElement.dataset.text, document.querySelector(".hd-root")!.getAttribute("data-density")];

it("counts at once, is kept at the account, and goes back to the beginning", async () => {
  const box = await open();
  expect(now()).toEqual(["normal", "compact"]);
  expect((box.getByRole("button", { name: SIZE.usual }) as HTMLButtonElement).disabled).toBe(true);
  await choose(box, "Larger");
  await choose(box, "Comfortable");
  expect(now()).toEqual(["larger", "comfortable"]);
  await waitFor(() => expect(kept.at(-1)).toEqual({ size: { text: "larger", room: "comfortable" } }), { timeout: 3000 });
  await userEvent.click(box.getByRole("button", { name: SIZE.usual }));
  expect(now()).toEqual(["normal", "compact"]);
  await userEvent.click(box.getByRole("button", { name: SIZE.done }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("is there when the person comes back", async () => {
  localStorage.setItem("hadi.size", JSON.stringify({ text: "large", room: "compact" }));
  await open();
  expect(now()).toEqual(["large", "compact"]);
});

it("widens each column that has a width, and leaves a list of one column alone", () => {
  const seen: (number | undefined)[][] = [];
  const Look = ({ columns }: { columns: Column<object>[] }) => { seen.push(useWider(columns).map((c) => c.width)); return null; };
  const column = (id: string, width?: number): Column<object> => ({ id, header: id, value: () => null, ...(width && { width }) });
  render(<Wider value={17 / 13}><Look columns={[column("a", 130), column("b")]} /><Look columns={[column("a", 320)]} /></Wider>);
  expect(seen.slice(0, 2)).toEqual([[170, undefined], [320]]);
});

it("keeps a width that somebody pulled as it is in the letters of the beginning", () => {
  const state: TableState = { ...emptyState, widths: { a: 130 } };
  expect(larger(state, 17 / 13).widths).toEqual({ a: 170 });
  expect(larger(larger(state, 17 / 13), 13 / 17).widths.a).toBeCloseTo(130);
  expect(larger(state, 1)).toBe(state);
});
