/** Material Explorer by half month and week, and from a later month on (T081), on what the server really answers (made/materials.ts). */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import { App } from "../App";
import { book } from "../made/book";
import { materialAnswers } from "../made/materials";
import { choicesOf, choose } from "../test-choose";

const { cut } = materialAnswers;
const asked: { at: string; body?: string }[] = [];
beforeEach(() => {
  vi.unstubAllGlobals();
  forget();
  localStorage.clear();
  asked.length = 0;
  const answer = book();
  vi.stubGlobal("fetch", vi.fn<typeof fetch>((url, init) => {
    asked.push({ at: String(url), body: init?.body as string | undefined });
    return answer(url, init);
  }));
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const rowOf = async (code: string) => (await screen.findByRole("button", { name: code })).closest("tr")!;
/** Without the tick that stands before them. */
const cells = (row: HTMLElement) => [...row.querySelectorAll("th:not(.hd-lead), td:not(.hd-lead)")].map((c) => c.textContent);
const heads = () => screen.getAllByRole("columnheader").slice(1).map((h) => h.textContent.replaceAll("\u00a0", " "));
const box = (name: string) => screen.getByRole<HTMLButtonElement>("combobox", { name });
const options = (name: string) => choicesOf(box(name));
const section = async (name: RegExp) => (await within(await screen.findByRole("complementary")).findByRole("heading", { name })).closest("section")!;
const sum = (of: HTMLElement) => [...of.querySelectorAll(".hd-sum > div")].map((l) => [l.querySelector("dt")!.textContent, l.querySelector("dd")!.textContent]);
/** The questions about materials, without those about what nobody asks for. */
const questions = () => asked.map((a) => a.at).filter((a) => /^\/api\/materials(\?|\/\d)/.test(a));

describe("the choice", () => {
  it("asks for whole months from that of the files on as before, until something else is chosen", async () => {
    open("/materials?view=all");
    await rowOf("RM-01");
    expect(questions()[0]).toMatch(/^\/api\/materials\?months=6&revision=7$/);
    expect(await options("Cut the months")).toEqual(["By month", "By half month", "By week"]);
    expect((await options("First month")).slice(0, 2)).toEqual(["From Dec 2026", "From Jan 2027"]);
    expect(await options("First month")).toHaveLength(12);
    expect(await options("Period")).toEqual(["1 month", "2 months", "3 months", "6 months", "9 months", "12 months"]);
  });
  it("stands in the address, and Back from another page brings it again", async () => {
    const router = open("/materials?view=all");
    await rowOf("RM-01");
    await choose(box("Cut the months"), "By week");
    await waitFor(() => expect(heads()).toContain("1–7 Dec 2026"));
    await choose(box("First month"), "From Jan 2027");
    await choose(box("Period"), "3 months");
    expect(router.state.location.search).toBe("?view=all&by=week&from=2027-01&months=3");
    await waitFor(() => expect(questions().at(-1)).toMatch(/months=3&from=2027-01&by=week&revision=7$/));
    await router.navigate("/orders");
    await waitFor(() => expect(screen.queryByRole("combobox", { name: "First month" })).toBeNull());
    await router.navigate(-1);
    await waitFor(() => expect(heads()).toContain("1–7 Jan 2027"));
    expect(["Cut the months", "First month", "Period"].map((n) => box(n).textContent)).toEqual(["By week", "From Jan 2027", "3 months"]);
    await choose(box("First month"), "From Dec 2026");
    await choose(box("Cut the months"), "By month");
    await choose(box("Period"), "6 months");
    expect(router.state.location.search).toBe("?view=all"); // what a plan opens with is not written
  });
  it("offers no months that the plan does not have, and says where it ends", async () => {
    open("/materials?view=all&from=2027-10&months=6");
    await rowOf("RM-01");
    expect(await options("Period")).toEqual(["1 month", "2 months"]);
    expect(questions()[0]).toMatch(/months=2&from=2027-10&revision=7$/);
    expect(screen.getByText(/This plan reaches to November 2027\./)).toBeTruthy();
  });
  it.each(["from=2025-01", "from=2027-13", "from=x&by=day", "by=month"])("shows months from the first on for an address with %s", async (words) => {
    open(`/materials?view=all&${words}`);
    await rowOf("RM-01");
    expect(questions()[0]).toBe("/api/materials?months=6&revision=7");
    expect(heads()[5]).toBe("Demand Dec 2026");
  });
});

describe("the list", () => {
  it("has one column for a week, each with its days, and the late deliveries in a period without a day (R040, C24)", async () => {
    open("/materials?view=all&by=week&months=3");
    const row = cells(await rowOf("RM-01"));
    expect(heads().slice(0, 12)).toEqual(["Code", "Description", "Marks", "On Hand", "QC Hold", "Usable", "1–7 Dec 2026", "8–14 Dec 2026", "15–21 Dec 2026", "22–31 Dec 2026", "No date yet, Dec", "1–7 Jan 2027"]);
    expect(heads()).toHaveLength(6 + 13);
    expect(screen.getAllByRole("columnheader").filter((h) => h.hasAttribute("data-pin") && h.textContent).map((h) => h.textContent)).toEqual(["Code", "Description"]);
    expect(row.slice(5, 12)).toEqual(["10", "−100", "−62.5", "−82.5", "−82.5", "−42.5, 40 of it on late deliveries without a new date40", "−24.5"]);
    expect(screen.getByText(/“No date yet”: Overdue Incoming — Delivery Date Unconfirmed\. Late deliveries count here, once/)).toBeTruthy();
    expect(screen.getByText(/The views and the actions go by the end of each month\./)).toBeTruthy();
  });
  it("says what is missing on a day, also where the period ends with enough (A26)", async () => {
    open("/materials?view=all&by=week&months=3");
    const row = await rowOf("DIFFER");
    expect(cells(row)[7]).toBe("0−6 on 8 Dec");
    expect(within(row).getAllByText(/^on /)).toHaveLength(1);
  });
  it("a range that begins later carries in what was left or missing before it (R041)", async () => {
    open("/materials?view=all&from=2027-01&months=3");
    expect(cells(await rowOf("RM-01")).slice(5, 9)).toEqual(["−42.5, 40 of it on late deliveries without a new date40", "0", "18", "−24.5"]);
    expect(heads().slice(5, 9)).toEqual(["Carried in", "Demand Jan 2027", "Incoming Jan 2027", "Balance Jan 2027"]);
    expect(heads()).toHaveLength(6 + 3 * 3);
    expect(cells(await rowOf("DIFFER"))[5]).toBe("0");
    expect(cells(await rowOf("BLIND"))[5]).toBe("—");
    expect(screen.getByText(/Carried in is the balance at the end of December 2026/)).toBeTruthy();
    cleanup();
    open("/materials?view=all&from=2027-01&months=3&by=half");
    await rowOf("RM-01");
    expect(heads().slice(5, 8)).toEqual(["Carried in", "1–15 Jan 2027", "16–31 Jan 2027"]);
    expect(heads().join()).not.toContain("No date yet"); // they are in what is carried in
  });
  it("writes the Excel file of the periods that are seen", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:", revokeObjectURL: () => {} }));
    open("/materials?view=all&from=2027-01&months=3&by=half");
    await rowOf("RM-01");
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(asked.at(-1)!.at).toMatch(/\.xlsx/));
    const file = asked.at(-1)!;
    expect(`${file.at} ${file.body}`).toMatch(/2027-01/);
    expect(`${file.at} ${file.body}`).toMatch(/half/);
  });
});

describe("the panel", () => {
  it("opens the balance of a week with its sum, and of the period without a day", async () => {
    const router = open("/materials?view=all&by=week&months=3");
    await userEvent.click(within(await rowOf("RM-01")).getByRole("button", { name: /^−62\.5/ }));
    expect(router.state.location.search).toContain("part=balance%3A2026-12-08");
    const of = await section(/^Balance at the end of 8–14 Dec 2026/);
    expect(sum(of)).toEqual([["Balance before", "−100"], ["Deliveries usable in these days", "+ 50"], ["Orders that start in these days", "− 12.5"], ["Balance", "−62.5"]]);
    expect(of.textContent).toMatch(/112\.5/);
    cleanup();
    open("/materials?view=all&by=week&months=3&open=RM-01|KG&part=balance:late");
    expect(sum(await section(/^Balance with the late deliveries/))).toEqual([["Balance before", "−82.5"], ["Late deliveries, no confirmed date", "+ 40"], ["Balance", "−42.5"]]);
  });
  it("opens a demand and an incoming with the orders and deliveries of those days alone", async () => {
    open("/materials?view=all&by=week&months=3&open=RM-01|KG&part=demand:2026-12-15");
    const demand = await section(/^Demand in 15–21 Dec 2026/);
    expect(sum(demand)).toEqual([["Orders that start in these days", "20"], ["Demand", "20"]]);
    expect(within(demand).getAllByRole("listitem")).toHaveLength(1);
    cleanup();
    open("/materials?view=all&by=week&months=3&open=RM-01|KG&part=incoming:late");
    const late = await section(/^Incoming/);
    expect(within(late).getAllByRole("listitem").map((l) => l.textContent)).toEqual(["PO-140 KGOverdue Incoming — Delivery Date Unconfirmed. It was due 20 Nov 2026."]);
  });
  it("says what stands before a range that begins later", async () => {
    open("/materials?view=all&from=2027-01&months=3&open=RM-01|KG");
    expect(await screen.findByText(/^4 start before these months: they are in what is carried in/)).toBeTruthy();
    expect(within(await section(/^Month by month/)).getByText(/Carried in/)).toBeTruthy();
  });
  it("adds up in every period of every material, and hands on from one to the next", () => {
    for (const { detail, list } of Object.values(cut))
      for (const d of detail) {
        const row = list.rows.find((r) => r.n === d.n)!;
        expect(d.months.map((m) => m.closing), d.code).toEqual(row.balances);
        for (const [i, m] of d.months.entries()) {
          if (m.closing === null) continue;
          expect(m.opening! + m.dated! + m.credit! - m.demand!, `${d.code} ${m.first}`).toBeCloseTo(m.closing, 6);
          if (i) expect(m.opening).toBe(d.months[i - 1]!.closing);
        }
      }
  });
});
