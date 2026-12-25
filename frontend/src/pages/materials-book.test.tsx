/** Material Explorer as page 17 has it, on what the server really answers (made/materials.ts). */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import { App } from "../App";
import { book } from "../made/book";
import { materialAnswers } from "../made/materials";
import { choicesOf, choose } from "../test-choose";

const { list, detail, idle } = materialAnswers;
const asked: string[] = [];
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  forget();
  localStorage.clear();
  asked.length = 0;
  vi.stubGlobal("fetch", vi.fn(book(asked)));
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const rowOf = async (code: string) => (await screen.findByRole("button", { name: code })).closest("tr")!;
/** Without the tick that stands before them. */
const cells = (row: HTMLElement) => [...row.querySelectorAll("th:not(.hd-lead), td:not(.hd-lead)")].map((c) => c.textContent);
const panel = () => screen.findByRole("complementary");
const section = async (name: RegExp) => (await within(await panel()).findByRole("heading", { name })).closest("section")!;
/** The lines of a sum: what stands on the left, and the figure. */
const sum = (of: HTMLElement) => [...of.querySelectorAll(".hd-sum > div")].map((l) => [l.querySelector("dt")!.textContent, l.querySelector("dd")!.textContent]);

describe("the list", () => {
  it("T072: has the columns of page 17, each with its month", async () => {
    open("/materials?view=all");
    await rowOf("RM-01");
    const heads = screen.getAllByRole("columnheader").slice(1).map((h) => h.textContent.replaceAll("\u00a0", " "));
    expect(heads.slice(0, 8)).toEqual(["Code", "Description", "Marks", "On Hand", "QC Hold", "Demand Dec 2026", "Incoming Dec 2026", "Balance Dec 2026"]);
    expect(heads).toHaveLength(5 + 6 * 3);
    const still = screen.getAllByRole("columnheader").filter((h) => h.hasAttribute("data-pin") && h.textContent);
    expect(still.map((h) => h.textContent)).toEqual(["Code", "Description"]);
  });
  it("T072: says what of the first month is older, with a legend and in words for a screen reader (C33)", async () => {
    open("/materials?view=all");
    const said = cells(await rowOf("RM-01"));
    expect(said.slice(1, 8)).toEqual(["Name of RM-01KG, needed 9 Oct 2026", "", "12", "2", "142.5, 110 part of the demand from before December 2026110", "90, 40 of it on late deliveries without a new date40", "−42.5"]);
    expect(document.querySelector(".nx-legend")!.textContent).toBe("under Demand: part of the demand from before December 2026");
    expect((await rowOf("LATE")).querySelector(".nx-old")).toBeNull();
  });
  it("breaks its line before the day that a material is needed by, and never inside it", async () => {
    open("/materials?view=all");
    const day = within(await rowOf("RM-01")).getByText("needed 9 Oct 2026");
    expect([...day.classList]).toContain("nx-day"); // app.css: one line
  });
  it("says the year of that day only where it lies before the plan: from there on each month is there once", async () => {
    open("/materials?view=all");
    await rowOf("RM-01");
    const days = [...document.querySelectorAll<HTMLElement>(".nx-needs > .nx-day")].map((d) => [d.textContent!.replace("needed ", ""), d.title]);
    expect(days.filter(([, whole]) => new Date(whole!) >= new Date("1 Dec 2026")).length).toBeGreaterThan(2);
    for (const [said, whole] of days) expect(said).toBe(new Date(whole!) >= new Date("1 Dec 2026") ? whole!.replace(/ \d{4}$/, "") : whole);
  });
  it("T072: shows 0 for nothing and a dash for what is not known (A40)", async () => {
    open("/materials?view=all");
    expect(cells(await rowOf("ZERO")).slice(5, 8)).toEqual(["0", "3, 3 of it on late deliveries without a new date3", "10"]);
    const blind = cells(await rowOf("BLIND"));
    expect([blind[5], blind[6], blind[7]]).toEqual(["—", "0", "—"]);
    expect(cells(await rowOf("ABSENT")).slice(3, 5)).toEqual(["—", "—"]);
  });
  it("says beside each action and category how many materials it leaves on this view", async () => {
    for (const view of ["?view=all", ""]) for (const name of ["Action", "Category"]) {
      open(`/materials${view}`);
      await screen.findByRole("table");
      const box = () => screen.getByRole("combobox", { name });
      await userEvent.click(box());
      const many = screen.getAllByRole("option").slice(1).map((o) => [o.dataset.value!, Number(o.querySelector("b")!.textContent)] as const);
      await userEvent.keyboard("{Escape}");
      for (const [value, n] of many) {
        await choose(box(), value);
        await waitFor(() => expect([view, value, document.querySelectorAll(".nx-list tbody tr:has(button strong)").length]).toEqual([view, value, n]));
      }
      cleanup();
    }
  });
  it("takes several of one filter: any of them, and Verify Supply only where two totals differ", async () => {
    open("/materials?view=all");
    await screen.findByRole("table");
    const box = (name: string) => screen.getByRole<HTMLButtonElement>("combobox", { name });
    const codes = () => screen.getAllByRole("row").slice(1).flatMap((r) => r.querySelector("strong")?.textContent ?? []);
    const seen: string[][] = [];
    for (const some of [["Verify Supply"], ["QC hold review"], ["Verify Supply", "QC hold review"]]) {
      await choose(box("Action"), ...some);
      await waitFor(() => expect(box("Action").value.length).toBeGreaterThan(0));
      seen.push(codes());
    }
    expect(seen[0]!.length && seen[1]!.length).toBeTruthy();
    expect([...seen[2]!].sort()).toEqual([...new Set([...seen[0]!, ...seen[1]!])].sort());
    expect(box("Action").textContent).toBe("2 actions");
  });
  it("says of an action what it leaves in the category that is chosen", async () => {
    const server = book();
    const rows = list.rows.map((r, i) => (i % 2 ? { ...r, category: "Raw Material / Oil" } : r));
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => (/^\/api\/materials(\?|$)/.test(url) ? Promise.resolve(new Response(JSON.stringify({ ...list, rows, revision: 7 }))) : server(url, init))));
    open("/materials?view=all");
    await screen.findByRole("table");
    const actions = async () => {
      await userEvent.click(screen.getByRole("combobox", { name: "Action" }));
      const many = screen.getAllByRole("option").slice(1).map((o) => [o.dataset.value!, Number(o.querySelector("b")!.textContent)] as const);
      await userEvent.keyboard("{Escape}");
      return many;
    };
    const alone = Object.fromEntries(await actions());
    await choose(screen.getByRole("combobox", { name: "Category" }), "Raw Material / Oil");
    const now = await actions();
    expect(now.some(([action, n]) => n < alone[action]!)).toBe(true);
    for (const [action, n] of now) {
      await choose(screen.getByRole("combobox", { name: "Action" }), action);
      await waitFor(() => expect([action, document.querySelectorAll(".nx-list tbody tr:has(button strong)").length]).toEqual([action, n]));
    }
  });
  it("T072: names the actions as page 14 does, and asks Verify Supply only where two totals differ", async () => {
    open("/materials?view=all");
    await rowOf("RM-01");
    const box = screen.getByRole<HTMLButtonElement>("combobox", { name: "Action" });
    expect(await choicesOf(box)).toEqual(["All actions", "Purchase required", "Expedite delivery", "Late delivery", "QC hold review", "Verify Supply"]);
    await choose(box, "Verify Supply");
    await waitFor(() => expect(screen.queryByRole("button", { name: "RM-01" })).toBeNull());
    expect(screen.getAllByRole("row").slice(1).map((r) => r.querySelector("strong")!.textContent)).toEqual(["DIFFER"]);
    cleanup();
    open("/materials?view=all&open=ABSENT|KG");
    expect((await section(/^What to do$/)).querySelector("li")!.textContent).toMatch(/^Data Issue/);
  });
  it("names both where two totals differ and a line cannot be read, in the order of every page", async () => {
    const answer = fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const r = await answer(url, init);
      return /materials\/\d+/.test(url) ? Response.json({ ...(await r.json()), unread: 2 }) : r;
    });
    open("/materials?view=all&open=DIFFER|KG");
    const all = [...(await section(/^What to do$/)).querySelectorAll("li")];
    expect(all.map((li) => li.querySelector(".hd-badge")!.textContent).slice(0, 2)).toEqual(["Data Issue", "Verify Supply"]);
    expect(all[0]!.textContent).toMatch(/2 of its order lines have no quantity, unit, category or start date\.$/);
    expect(all[1]!.textContent).toMatch(/See in Odoo which is right\.$/);
  });
  it("T072: copies a code and a description, and opens nothing by it", async () => {
    const wrote: string[] = [];
    vi.stubGlobal("navigator", Object.create(navigator, { clipboard: { value: { writeText: async (t: string) => void wrote.push(t) } } }));
    const router = open("/materials?view=all");
    const row = await rowOf("RM-01");
    await userEvent.click(within(row).getByRole("button", { name: "Copy RM-01" }));
    await userEvent.click(within(row).getByRole("button", { name: "Copy Name of RM-01" }));
    await waitFor(() => expect(wrote).toEqual(["RM-01", "Name of RM-01"]));
    expect(router.state.location.search).toBe("?view=all");
    expect(within(row).getByTitle("Name of RM-01")).toBeTruthy(); // whole where the mouse rests
  });
  it("T072: finds what is in stock and nobody asks for, apart from every total (p17)", async () => {
    open("/materials?view=all");
    await rowOf("RM-01");
    expect((await screen.findByRole("tab", { name: /Not requested/ })).textContent).toMatch(new RegExp(`${idle.total}$`));
    expect(screen.getByRole("tab", { name: /^All/ }).textContent).toMatch(new RegExp(`${list.rows.length}$`));
    await userEvent.click(screen.getByRole("tab", { name: /Not requested/ }));
    expect(cells(await rowOf("IDLE-1"))).toEqual(["IDLE-1", "Name of IDLE-1KG", "", "3", "1"]);
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull(); // the server has no file of them
    await userEvent.click(screen.getByRole("button", { name: "IDLE-1" }));
    expect(within(await panel()).getByText("Not requested")).toBeTruthy();
    await userEvent.type(screen.getByRole("searchbox", { name: "Search the materials" }), "idle-2");
    await waitFor(() => expect(asked.at(-1)).toMatch(/^\/api\/materials\/idle\?q=idle-2&/));
  });
});

describe("a figure that is pressed", () => {
  it("T072: opens the demand with the older months by their names, and the orders in it (A42)", async () => {
    const router = open("/materials?view=all");
    await userEvent.click(within(await rowOf("RM-01")).getByRole("button", { name: /^142\.5/ }));
    expect(router.state.location.search).toContain("part=demand%3A2026-12-01");
    const of = await section(/^Demand in December 2026, in KG$/);
    expect(sum(of)).toEqual([["Overdue October 2026", "30"], ["Overdue November 2026", "80"], ["Orders that start this month", "32.5"], ["Demand", "142.5"]]);
    const quantities = within(of).getAllByRole("listitem").map((l) => parseFloat(l.querySelector(".hd-end")!.textContent));
    expect(quantities).toEqual([30, 80, 12.5, 20]);
    expect(quantities.reduce((a, b) => a + b, 0)).toBe(142.5);
  });
  it("T072: opens the incoming with each delivery in it, the late one with the words of C24", async () => {
    open("/materials?view=all&open=RM-01|KG&part=incoming:2026-12-01");
    const of = await section(/^Incoming in December 2026/);
    expect(sum(of)).toEqual([["Late deliveries, no confirmed date", "40"], ["Deliveries usable this month", "50"], ["Incoming", "90"]]);
    expect(within(of).getAllByRole("listitem").map((l) => l.textContent)).toEqual([
      "PO-140 KGOverdue Incoming — Delivery Date Unconfirmed. It was due 20 Nov 2026.", "PO-250 KGUsable 11 Dec 2026",
    ]);
    expect(within(of).getByText(/18 is due on day 25 or later, so it counts from the first of the next month/)).toBeTruthy();
  });
  it("T072: opens the balance with its sum", async () => {
    open("/materials?view=all&open=RM-01|KG&part=balance:2026-12-01");
    expect(sum(await section(/^Balance at the end of December 2026/))).toEqual([
      ["Usable", "10"], ["Late deliveries, no confirmed date", "+ 40"], ["Deliveries usable this month", "+ 50"],
      ["Orders that start this month", "− 32.5"], ["Orders from before December 2026", "− 110"], ["Balance", "−42.5"],
    ]);
  });
  it("adds up for every figure of every material", () => {
    for (const d of detail)
      for (const [i, m] of (d.months as { first: string; opening: number | null; demand: number | null; incoming: number | null; dated: number | null; credit: number | null; closing: number | null }[]).entries()) {
        if (m.closing !== null) expect(m.opening! + m.dated! + m.credit! - m.demand!, `${d.code} ${m.first}`).toBeCloseTo(m.closing, 6);
        const asked = d.needs.filter((n) => (i ? n.start.slice(0, 7) === m.first.slice(0, 7) : n.start.slice(0, 7) <= m.first.slice(0, 7)));
        if (m.demand !== null) expect(asked.reduce((a, n) => a + n.qty, 0), `${d.code} ${m.first}`).toBeCloseTo(m.demand, 6);
        const come = d.receipts.filter((r) => r.counted && (r.overdue ? !i : r.usable!.slice(0, 7) === m.first.slice(0, 7)));
        if (m.incoming !== null) expect(come.reduce((a, r) => a + (r.qty ?? 0), 0), `${d.code} ${m.first}`).toBeCloseTo(m.incoming, 6);
      }
  });
});

describe("the panel", () => {
  it("T072: keeps the older demand under its month until it is covered (A42)", async () => {
    open("/materials?view=all&open=RM-01|KG");
    const lines = within(await section(/^Month by month/)).getAllByRole("listitem").map((l) => l.textContent);
    expect(lines).toEqual([
      "Overdue October 202630 KGNot covered: 0 at the end of December 2026",
      "Overdue November 202680 KGNot covered: 10 at the end of December 2026, 0 at the end of January 2027",
    ]);
  });
  it("T072: names for each delivery its transfer, its row and its orders, which add up to what it gives (p17, p18)", async () => {
    open("/materials?view=all&open=RM-01|KG");
    const of = await section(/^Deliveries \(4\)$/);
    const first = within(of).getAllByRole("listitem")[0]!;
    expect(within(first).getByText("Overdue Incoming — Delivery Date Unconfirmed")).toBeTruthy();
    expect(within(first).getByText("Due 20 Nov 2026, 11 days late")).toBeTruthy();
    expect(within(first).getByText("Transfer IN/1, row 2 of the transfers")).toBeTruthy();
    await userEvent.click(within(first).getByText(/Goes to 2 orders/));
    expect(within(first).getAllByRole("listitem").map((l) => l.querySelector(".hd-row")!.textContent)).toEqual(["TEST-01 P/MO/0000120 KG", "TEST-01 P/MO/0000220 KG"]);
    for (const d of detail) for (const r of d.receipts) expect(r.orders.reduce((a, o) => a + o.qty, 0), `${d.code} ${r.ref}`).toBeCloseTo(r.used, 6);
  });
  it("C4, p18: every need has its SEC item first, its number under it and its row in the file, in the table and behind a figure", async () => {
    const [need] = detail.find((d) => d.code === "RM-01")!.needs;
    open("/materials?view=all&open=RM-01|KG&part=demand:2026-12-01");
    const [first] = within(within(await section(/^Orders that need it/)).getByRole("table")).getAllByRole("row").slice(1);
    const cell = first!.querySelector("th, td")!;
    expect([cell.querySelector("strong")!.textContent, ...[...cell.querySelectorAll("small")].map((s) => s.textContent)]).toEqual([need!.sec, need!.order, `row ${need!.n}`]);
    expect(within(cell as HTMLElement).getByTitle(`Row ${need!.n} of the manufacturing orders`)).toBeTruthy();
    const [behind] = within(await section(/^Demand in/)).getAllByRole("listitem");
    expect(behind!.textContent).toBe(`${need!.sec} ${need!.order}30 KGStarts 9 Oct 2026. Row ${need!.n} of the manufacturing orders`);
  });
  it("p14: a delivery of 0 whose day has passed stays among its deliveries, and nobody is asked about it", async () => {
    const known = book();
    vi.stubGlobal("fetch", async (url: string) => {
      const said = await known(url);
      if (!/materials\/\d/.test(url)) return said;
      const m = (await said.json()) as (typeof detail)[number];
      return Response.json({ ...m, receipts: [{ ...m.receipts[0]!, qty: 0, used: 0, overdue: false, daysOverdue: null, usable: null, serves: 0, orders: [] }] });
    });
    open("/materials?view=all&open=RM-01|KG");
    const line = within(await section(/^Deliveries \(1\)$/)).getByRole("listitem");
    expect(line.textContent).toContain("Nothing of it is open. It was due 20 Nov 2026");
    expect(line.textContent).not.toMatch(/late|Unconfirmed|usable/);
    expect((await panel()).textContent).not.toMatch(/for a new date of/);
  });
  it("T072: tells the first start that is affected, and never says “No new date” (C24)", async () => {
    open("/materials?view=all&open=RM-01|KG");
    expect((await panel()).textContent).toBeTruthy();
    expect(await screen.findByText(/5 orders are affected, the first starts 9 Oct 2026/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/No new date|Confirm delivery|Bring forward|Check data/);
    expect(within(await section(/^Orders that need it/)).getAllByText("Delivery date unconfirmed").length).toBe(2);
  });
});
