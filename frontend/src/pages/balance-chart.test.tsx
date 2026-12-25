/** The chart of a material, on what the server really answers: it draws the figures of the table beside it and no others. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HadiProvider } from "hadi-ui";
import { forget } from "../api/call";
import type { MaterialDetail } from "../api/materials";
import { App } from "../App";
import { book } from "../made/book";
import { materialAnswers } from "../made/materials";
import { quantity } from "../quantity";
import { BalanceChart } from "./BalanceChart";

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  forget();
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(book([])));
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const chart = () => screen.findByRole("figure");
const drawn = async () => {
  await userEvent.click(within(await chart()).getByRole("button", { name: "Show as a table" }));
  return within(await chart()).getAllByRole("row").slice(1).map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent));
};
/** The same figures as each place of the drawing says them. */
const said = async () => within(await chart()).getAllByRole("button", { name: /: Demand / }).map((b) => [...b.getAttribute("aria-label")!.matchAll(/ (−?[\d,.]+) KG/g)].map((of) => of[1]!));

describe("the chart of a material", () => {
  it("draws demand, incoming and balance of every material as the server gave them, or nothing where one is not known", async () => {
    let known = 0;
    for (const m of materialAnswers.detail) {
      open(`/materials?view=all&open=${encodeURIComponent(`${m.code}|${m.uom}`)}`);
      await screen.findByRole("heading", { name: /^Month by month/ });
      if (m.months.some((t) => t.closing === null)) expect(screen.queryByRole("figure"), m.code).toBeNull();
      else {
        known++;
        expect(await drawn(), m.code).toEqual(m.months.map((t) => [t.demand, t.dated, ...(m.months.some((x) => x.credit) ? [t.credit] : []), t.closing].map(quantity)));
        for (const t of m.months) expect((t.dated ?? 0) + (t.credit ?? 0), m.code).toBeCloseTo(t.incoming!, 6);
        const short = m.months.some((t) => t.closing! < 0);
        expect(screen.getByRole("figure").getAttribute("aria-labelledby")).toBeTruthy();
        expect(screen.getByRole("figure").textContent, m.code).toMatch(short ? /^Below zero at the end of \w+\u00a0202\d/ : /^No month ends below zero/);
      }
      cleanup();
      forget();
    }
    expect(known).toBeGreaterThan(3);
  });
  it("opens what makes the balance of the month that is pressed, by mouse and by keyboard", async () => {
    const router = open("/materials?view=all&open=RM-01|KG");
    await userEvent.click(within(await chart()).getByRole("button", { name: "Feb: Demand 40 KG, Incoming, dated 6 KG, Late, no date 0 KG, Balance −58.5 KG" }));
    expect(await screen.findByRole("heading", { name: "Balance at the end of February 2027, in KG" })).toBeTruthy();
    expect(router.state.location.search).toContain("part=balance%3A2027-02-01");
    within(await chart()).getByRole("button", { name: /^Dec: / }).focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Balance at the end of December 2026, in KG" })).toBeTruthy();
  });
  it("draws the weeks that are chosen, and what has no day opens too", async () => {
    open("/materials?view=all&by=week&months=3&open=RM-01|KG");
    const late = within(await chart()).getByRole("button", { name: /^No date yet: / });
    expect((await chart()).textContent).toMatch(/^Below zero at the end of 1\u2060–\u20607\u00a0Dec\u00a02026/);
    await userEvent.click(late);
    expect(await screen.findByRole("heading", { name: "Balance with the late deliveries, in KG" })).toBeTruthy();
  });
  it("stands on Material Plan too, and leads to the same sum", async () => {
    vi.stubEnv("VITE_ON", "all");
    const router = open("/plan?open=RM-01|KG");
    await userEvent.click(within(await chart()).getByRole("button", { name: /^Feb: / }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/materials"));
    expect(await screen.findByRole("heading", { name: "Balance at the end of February 2027, in KG" })).toBeTruthy();
  });
  it("goes into a month by half month, week and day, and each step draws what the server says of it", async () => {
    const near = materialAnswers.near;
    const router = open("/materials?view=all&open=RM-01|KG");
    const deeper = async () => userEvent.click(within(await chart()).getByRole("button", { name: "Closer: into this time" }));
    within(await chart()).getByRole("button", { name: /^Feb: / }).focus();
    for (const [i, step] of (["2027-01.4.half", "2027-02.2.week", "2027-02.1.day"] as const).entries()) {
      // By the key first, and the next ones by the button: it goes on into the month that was pointed at.
      if (i) await deeper(); else await userEvent.keyboard("+");
      const { months } = near[step];
      await waitFor(async () => expect(await said(), step).toEqual(months.map((t) => [t.demand, t.dated, ...(months.some((x) => x.credit) ? [t.credit] : []), t.closing].map(quantity))));
      if (!i) expect(document.activeElement!.getAttribute("aria-label")).toMatch(/^1–15 Feb: /);
    }
    expect((await chart()).textContent).toContain("Feb 2027 by day");
    // A day of the chart opens the sum of that day, with what starts on it.
    const t = near["2027-02.1.day"].months.find((x) => x.demand)!;
    const day = Number(t.first.slice(8));
    await userEvent.click(within(await chart()).getByRole("button", { name: new RegExp(`^${day} Feb: `) }));
    expect(await screen.findByRole("heading", { name: `Balance at the end of ${day} Feb 2027, in KG` })).toBeTruthy();
    expect(screen.getByRole("heading", { name: `Demand on ${day} Feb 2027, in KG` })).toBeTruthy();
    expect(new URLSearchParams(router.state.location.search).get("part")).toBe(`balance:${t.first}:day`);
    // One press leads back to the whole.
    await userEvent.click(within(await chart()).getByRole("button", { name: "All 6 months" }));
    expect(await said()).toHaveLength(6);
  });
  it("opens from a link to a day at that day, and a late delivery is said there once", async () => {
    open("/materials?view=all&open=RM-01|KG&part=balance:late:day");
    expect(await screen.findByRole("heading", { name: "Balance with the late deliveries, in KG" })).toBeTruthy();
    const days = await waitFor(async () => { const all = await said(); expect(all).toHaveLength(materialAnswers.near["2026-12.1.day"].months.length); return all; });
    expect(days.filter((of) => of[2] === "40")).toHaveLength(1);
    expect(within(await chart()).getByRole("button", { name: /^No date yet: / })).toBeTruthy();
  });
  it("leaves out a day of a month that the period does not hold, and asks for nothing of it", async () => {
    const asked: string[] = [];
    const answer = book();
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (asked.push(url), answer(url, init)));
    open("/materials?view=all&open=RM-01|KG&part=balance:2026-11-09:day");
    await chart();
    expect(screen.queryByRole("heading", { name: /^Balance at/ })).toBeNull();
    expect(screen.queryByText("The period could not be read")).toBeNull();
    expect(asked.filter((url) => url.includes("/near"))).toEqual([]);
  });
  it("keeps the step before in sight where the next one cannot be read, and asks again", async () => {
    let fails = true;
    const answer = book();
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (fails && url.includes("/near") ? Promise.resolve(new Response("{}", { status: 500 })) : answer(url, init)));
    open("/materials?view=all&open=RM-01|KG");
    await userEvent.click(within(await chart()).getByRole("button", { name: "Closer: into this time" }));
    expect((await screen.findByText(/could not be read/)).closest("figure")).toBe(await chart());
    expect(await said()).toHaveLength(6);
    // The whole is there: on the way back nothing is wrong any more.
    await userEvent.click(within(await chart()).getByRole("button", { name: "All 6 months" }));
    expect(screen.queryByText(/could not be read/)).toBeNull();
    await userEvent.click(within(await chart()).getByRole("button", { name: "Closer: into this time" }));
    await screen.findByText(/could not be read/);
    fails = false;
    await userEvent.click(within(await chart()).getByRole("button", { name: "Try again" }));
    await waitFor(async () => expect((await said()).length).toBeGreaterThan(6));
  });
  it("is red only below zero, and never of what is excluded; and says what hangs on a late delivery", () => {
    const of = materialAnswers.detail.find((d) => d.code === "RM-01")!;
    const reds = (m: MaterialDetail) => {
      render(<HadiProvider locale="en-GB"><BalanceChart m={m} revision={1} onStop={() => undefined} onOpen={() => undefined} /></HadiProvider>);
      const [seen, said] = [document.querySelectorAll('[data-look="less"]').length, document.querySelector(".hd-note")!.textContent];
      cleanup();
      return [seen, /^Part of the balance is there only if a late delivery/.test(said)];
    };
    const having = (change: Partial<MaterialDetail["months"][0]>): MaterialDetail => ({ ...of, months: of.months.map((t, i) => ({ ...t, closing: 5, hangs: false, ...(i === 1 && change) })) });
    expect(reds(having({}))).toEqual([1, false]); // the part of its line below zero, which is empty
    expect(reds(having({ closing: -1 }))).toEqual([2, false]);
    expect(reds(having({ hangs: true }))).toEqual([1, true]);
    expect(reds({ ...having({ closing: -1 }), excluded: { by: "Ann", at: "2026-12-20" } as unknown as MaterialDetail["excluded"] })).toEqual([0, false]);
  });
});
