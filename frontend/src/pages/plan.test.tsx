/** Material Plan (p18), on what the server really answers (made/materials.ts). */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import type { MaterialDetail, MaterialRow } from "../api/materials";
import { App } from "../App";
import { book } from "../made/book";
import { materialAnswers } from "../made/materials";
import { inList, quantity } from "../quantity";

const rows: MaterialRow[] = materialAnswers.list.rows;
const detail: MaterialDetail[] = materialAnswers.detail;
const asked: string[] = [];
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.stubEnv("VITE_ON", "plan");
  forget();
  localStorage.clear();
  asked.length = 0;
  vi.stubGlobal("fetch", vi.fn(book(asked)));
});
const open = (...at: string[]) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: at });
  render(<RouterProvider router={router} />);
  return router;
};
const lines = (of: HTMLElement) => within(of).getAllByRole("row").slice(1).map((r) => [...r.querySelectorAll("th, td")].map((c) => c.textContent));
const table = async (name: string) => lines(await screen.findByRole("table", { name }));

describe("one material", () => {
  it("T101: shows for each month what was kept, and nothing that was worked out here", async () => {
    open("/plan?open=RM-01|KG");
    expect((await table("RM-01 month by month")).slice(0, 3)).toEqual([
      ["December 2026", "142.5", "110October 2026, November 2026", "10", "50", "40", "42.5", "−42.5"],
      ["January 2027", "0", "0", "0", "18", "0", "0", "−24.5"],
      ["February 2027", "40", "0", "0", "6", "0", "40", "−58.5"],
    ]);
    expect(screen.getAllByRole("columnheader").slice(0, 8).map((h) => h.textContent)).toEqual([
      "Month", "Demand", "Of it older", "Allocated stock", "Incoming, dated", "Late, no date", "Monthly gap", "Closing balance",
    ]);
  });
  it("T101: closes with the one before + dated + late − demand, allocates no more than there is, and credits no more than is open (R010, p11)", () => {
    for (const d of detail) {
      let before = d.opening;
      for (const m of d.months) {
        expect(m.opening, `${d.code} ${m.first}`).toBe(before);
        if (m.closing !== null) expect(before! + m.dated! + m.credit! - m.demand!, `${d.code} ${m.first}`).toBeCloseTo(m.closing, 6);
        before = m.closing;
      }
      if (!d.fault) expect(d.months.reduce((a, m) => a + (m.fromStock ?? 0), 0)).toBeLessThanOrEqual(d.opening!);
      for (const r of d.receipts) if (r.counted) expect(r.used).toBeLessThanOrEqual(r.qty!);
    }
  });
  it("T101: says over the figures what is not certain: two totals that differ, and order lines that cannot be read (p14, C43)", async () => {
    const differs = detail.find((d) => d.disputed && !d.fault)!;
    open(`/plan?open=${differs.code}|${differs.uom}`);
    expect((await screen.findByText(/^Verify Supply\./)).textContent).toContain(`add up to ${quantity(differs.received)} ${differs.uom}, and the stock report says ${quantity(differs.control)} ${differs.uom} is coming`);
    cleanup();
    const known = book(asked);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const said = await known(url);
      return /materials\/\d/.test(url) ? new Response(JSON.stringify({ ...((await said.json()) as MaterialDetail), unread: 2 })) : said;
    }));
    forget();
    open("/plan?open=RM-01|KG");
    expect(await screen.findByText(/no quantity, unit, category or start date, so more may be needed/)).toBeTruthy();
    cleanup();
    vi.stubGlobal("fetch", vi.fn(known));
    forget();
    open("/plan?open=RM-01|KG");
    await table("RM-01 month by month");
    expect(screen.queryByText(/Verify Supply|more may be needed/)).toBeNull();
  });
  it("T101: marks the same in the list, beside each month", async () => {
    open("/plan?view=list");
    const said = new Map((await table("Material Plan")).map((r) => [r[0], r]));
    const doubts = rows.filter((r) => r.actions.some((a) => a.kind === "check")).map((r) => r.code);
    expect(doubts).toContain("DIFFER");
    for (const r of rows) if (said.has(r.code) || said.has(`${r.code}Not certain`)) expect(said.has(`${r.code}Not certain`), r.code).toBe(doubts.includes(r.code));
  });
  it("T101: keeps open and credited apart, says what goes to later orders, and names transfer and row", async () => {
    open("/plan?open=RM-01|KG");
    const said = await table("Deliveries of RM-01");
    const of = detail.find((d) => d.code === "RM-01")!.receipts;
    expect(said).toHaveLength(of.length);
    expect(said[0]).toEqual(["PO-1Hexley Gauges", "IN/1row 2", "20 Nov 2026", "Overdue Incoming — Delivery Date Unconfirmed11 days late", "40", "40", "0", "0"]);
    for (const [i, r] of of.entries()) if (r.counted) expect(said[i]!.slice(4)).toEqual([r.qty, r.used, r.later, r.spare].map(quantity));
    // Of another unit: it stands there with the reason, and nobody has anything of it.
    const other = of.findIndex((r) => !r.counted);
    expect(said[other]!.slice(3)).toEqual(["Not countedIn another unit", "9 M", "—", "—", "—"]);
  });
  it("C24: a delivery of 0 whose day has passed stays in sight, and is not called late", async () => {
    const known = book();
    vi.stubGlobal("fetch", async (url: string) => {
      const said = await known(url);
      if (!/materials\/\d/.test(url)) return said;
      const m = (await said.json()) as MaterialDetail;
      return Response.json({ ...m, receipts: [{ ...m.receipts[0]!, qty: 0, used: 0, overdue: false, daysOverdue: null, usable: null, serves: 0, orders: [] }] });
    });
    open("/plan?open=RM-01|KG");
    expect((await table("Deliveries of RM-01"))[0]!.slice(2, 5)).toEqual(["20 Nov 2026", "Nothing of it is open", "0"]);
  });
  it("T101: a late delivery stays in sight when nothing with a day comes (C24)", async () => {
    open("/plan?open=ZERO|KG");
    expect((await table("Deliveries of ZERO"))[0]![3]).toMatch(/^Overdue Incoming — Delivery Date Unconfirmed/);
    expect(screen.getByText(/No delivery with a day comes in these months/)).toBeTruthy();
    expect((await table("ZERO month by month"))[0]!.slice(4, 6)).toEqual(["0", "3"]);
  });
  it("T101: serves the orders in their turn, the older ones under their month (C33, A42)", async () => {
    open("/plan?open=RM-01|KG");
    const turn = await table("Orders that need RM-01");
    expect(turn[0]).toEqual([`TEST-01 P/MO/00001row ${detail.find((d) => d.code === "RM-01")!.needs[0]!.n}`, "9 Oct 2026Overdue October 2026", "30", "10", "20", "0", "0", "Delivery date unconfirmed"]);
    const of = detail.find((d) => d.code === "RM-01")!;
    expect(turn.map((l) => l.slice(2, 7))).toEqual(of.needs.map((n) => [n.qty, n.fromStock, n.fromOverdue, n.fromDated, n.uncovered].map(quantity)));
    expect(screen.getByText("Not covered: 10 at the end of December 2026, 0 at the end of January 2027")).toBeTruthy();
    expect(screen.getByText("1 more line starts after these months.")).toBeTruthy();
  });
  it("T101: says what is wrong with a material, and shows dashes for what nobody knows", async () => {
    open("/plan?open=ABSENT|KG");
    expect((await table("ABSENT month by month"))[0]).toEqual(["December 2026", "3", "0", "—", "0", "0", "—", "—"]);
    expect(screen.getByText("This material is not in the stock file, so nobody can say how much there is.")).toBeTruthy();
    expect((await table("Orders that need ABSENT"))[0]!.slice(2)).toEqual(["3", "—", "—", "—", "—", "To check"]);
    cleanup();
    open("/plan?open=BLIND|KG");
    expect((await table("BLIND month by month"))[0]).toEqual(["December 2026", "—", "—", "—", "0", "0", "—", "—"]);
    expect(screen.getByText(/None of the order lines that ask for it can be read/)).toBeTruthy();
  });
  it("T101: goes from one material to the next, and finds one by typing", async () => {
    const router = open("/plan?open=RM-01|KG");
    await userEvent.click(await screen.findByRole("button", { name: "The next material" }));
    await screen.findByRole("table", { name: `${rows[1]!.code} month by month` });
    expect(screen.getByText(`2 of ${rows.length} that open orders ask for`)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Material" }));
    await userEvent.type(screen.getByRole("combobox", { name: "Search: Material" }), "zero");
    await userEvent.click(await screen.findByRole("option", { name: /^ZERO/ }));
    await waitFor(() => expect(router.state.location.search).toBe("?open=ZERO%7CKG"));
  });
  it("T101: says so when the material of the address is not in the plan, and when it could not be read", async () => {
    open("/plan?open=GONE|KG");
    await userEvent.click(await screen.findByRole("button", { name: "Show the list" }));
    expect(await screen.findByRole("table", { name: "Material Plan" })).toBeTruthy();
    cleanup();
    const good = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (u: string, i?: RequestInit) => (/materials\/\d/.test(u) ? new Response(JSON.stringify({ code: "fault", message: "It broke." }), { status: 500 }) : good(u, i))));
    open("/plan?open=RM-01|KG");
    expect(await screen.findByText("The material could not be read")).toBeTruthy();
    vi.stubGlobal("fetch", good);
    await userEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("table", { name: "RM-01 month by month" })).toBeTruthy();
  });
});

describe("the list", () => {
  it("T101: has one row for each material and month, with the same figures as the one material and Material Explorer", async () => {
    open("/plan");
    const said = await table("Material Plan");
    expect(said).toHaveLength(rows.length * 6);
    for (const [k, r] of rows.entries())
      for (let i = 0; i < 6; i++) {
        const m = detail.find((d) => d.n === r.n)!.months[i]!;
        const none = m.demand === null ? null : m.backlog;
        expect(said[k * 6 + i]!.slice(4), `${r.code} ${m.first}`).toEqual([m.demand, none, m.fromStock, m.dated, m.credit, m.gap, m.closing].map(inList));
      }
    expect(said[0]).toEqual(["RM-01", "Dec 2026", "Name of RM-01", "KG", "142.5", "110", "10", "50", "40", "42.5", "−42.5"].map((t) => t.replace("Dec 2026", "Dec\u00a02026")));
  });
  it("T101: opens one of them, and Back finds the list with what was typed", async () => {
    const router = open("/plan");
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search the materials" }), "zero");
    await waitFor(async () => expect(await table("Material Plan")).toHaveLength(6));
    await userEvent.click(screen.getAllByRole("button", { name: "ZERO" })[2]!);
    await screen.findByRole("table", { name: "ZERO month by month" });
    router.navigate(-1);
    expect(await table("Material Plan")).toHaveLength(6);
    expect(router.state.location.search).toBe("?q=zero");
  });
  it("T101: is one press from the panel of Material Explorer and has no call of its own", async () => {
    const router = open("/materials?view=all&months=9&open=RM-01|KG");
    await userEvent.click(await within(await screen.findByRole("complementary")).findByRole("link", { name: "Material Plan" }));
    await screen.findByRole("table", { name: "RM-01 month by month" });
    expect(router.state.location.search).toBe("?months=9&open=RM-01%7CKG");
    expect(asked.filter((u) => !/^\/api\/(me|data|revision|views|materials(\/\d+|\/idle)?)(\?|$)/.test(u))).toEqual([]);
    router.navigate(-1);
    await waitFor(() => expect(router.state.location.pathname).toBe("/materials"));
  });
});

describe("the Excel file", () => {
  const sent = () => JSON.parse(String(vi.mocked(fetch).mock.calls.findLast(([u]) => String(u).endsWith("/api/plan.xlsx"))![1]!.body)) as { rows: [number, number][]; shown: string };
  beforeEach(() => {
    vi.stubEnv("VITE_ON", "plan,excel");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:", revokeObjectURL: () => undefined }));
  });
  it("T058: has the rows of the list in their order, and says what was typed", async () => {
    open("/plan?q=rm-01");
    await userEvent.click(within(await screen.findByRole("table", { name: "Material Plan" })).getByRole("button", { name: "Demand" }));
    const demand = await waitFor(async () => {
      const now = (await table("Material Plan")).map((l) => l[4]);
      expect(now[0]).toBe("0");
      return now;
    });
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await screen.findByText(`${demand.length} rows written to Excel.`);
    const { rows: keys, ...rest } = sent();
    const of = rows.find((r) => r.code === "RM-01")!;
    expect(rest).toEqual({ revision: 7, months: 6, shown: "“rm-01”" });
    expect(new Set(keys.map(([n]) => n))).toEqual(new Set([of.n]));
    expect(keys.map(([, i]) => inList(of.demand[i]!))).toEqual(demand);
  });
  it("T058: has the months of the one material that is open, and no button before its switch is on", async () => {
    open("/plan?open=ZERO|KG");
    await table("ZERO month by month");
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await screen.findByText("6 rows written to Excel.");
    expect(sent()).toMatchObject({ rows: [0, 1, 2, 3, 4, 5].map((i) => [rows.find((r) => r.code === "ZERO")!.n, i]), shown: "ZERO, KG" });
    cleanup();
    vi.stubEnv("VITE_ON", "plan");
    open("/plan");
    await table("Material Plan");
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
  });
});
