/** The panel of an order (T061), against the real answers of the server (made/answers.ts): what it says is what they hold. */
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { to } from "../addresses";
import { forget } from "../api/call";
import type { OrderDetail, OrderRow } from "../api/orders";
import { App } from "../App";
import { answers } from "../made/answers";
import { pretend, type Scene } from "../made/server";
import { quantity } from "../quantity";
import { ROLE } from "../words";
import { STATE, TODO, UNCONFIRMED, WHY } from "../words/orders";

const ROWS = answers.orders.rows as OrderRow[];
const DETAILS = answers.order as OrderDetail[];
const of = (ref: string) => DETAILS.find((d) => d.order.ref === ref)!;
const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

/** The list and the panels the server really answers, on the day of its files. The rest is the made-up plant. */
const real = (...scenes: Scene[]) => {
  const other = pretend(...scenes);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const { pathname } = new URL(url, "http://here");
    if (pathname === "/api/start") return new Response("Not found", { status: 404 }); // the plans are changed below
    if (pathname === "/api/orders") return Response.json(answers.orders);
    const one = /^\/api\/orders\/(\d+)$/.exec(pathname);
    if (one) return Response.json(DETAILS.find((d) => d.order.n === Number(one[1])));
    const r = await other(url, init);
    if (pathname !== "/api/data") return r;
    const data = await r.json();
    return Response.json({ ...data, today: "2026-12-03", published: data.published.map((b: object) => ({ ...b, cutoff: "2026-12-01" })) });
  });
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "orders,materials,procurement,buying");
  forget();
  localStorage.clear();
  real();
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  return { router, ...render(<RouterProvider router={router} />) };
};
const panel = () => screen.getByRole("complementary");
/** Opens one and waits until its answer is there. */
const see = async (ref: string) => {
  const seen = open(to.order(ref));
  await within(await screen.findByRole("complementary")).findByRole("heading", { name: "More about it" });
  return seen;
};
const entries = () => [...panel().querySelectorAll<HTMLElement>("ol > li")];
const entry = (part: string, n = 0) => panel().querySelectorAll<HTMLElement>(`ol > [data-part="${part}"]`)[n]!;
const title = (name: RegExp) => within(panel()).queryByRole("heading", { name });

describe("where a material comes from, as one bar", () => {
  it("shares the need as the figures under it do, and is not there where one is not known", async () => {
    let [drawn, none] = [0, 0];
    for (const d of DETAILS.filter((x) => x.lines.length)) {
      const { unmount } = await see(d.order.ref);
      const all = within(panel()).queryByRole("button", { name: "Show all materials" });
      if (all) await userEvent.click(all);
      const bodies = [...panel().querySelectorAll(".nx-shares tbody")];
      expect(bodies).toHaveLength(d.lines.length);
      d.lines.forEach((l, i) => {
        const parts = [l.stock, l.overdue, l.dated, l.missing];
        const bar = [...bodies[i]!.querySelectorAll<HTMLElement>(".nx-made-of i")];
        if (!l.need || parts.includes(null)) return void (none++, expect(bar).toEqual([]));
        drawn++;
        expect(parts.reduce<number>((a, b) => a + b!, 0)).toBeCloseTo(l.need);
        expect(bar.map((b) => b.dataset.look)).toEqual(["good", "unsure", "ahead", "less"].filter((_, k) => parts[k]! > 0));
        bar.forEach((b, k) => expect(Number(b.style.flexGrow)).toBeCloseTo(parts.filter((q) => q! > 0)[k]! / l.need!));
      });
      unmount();
    }
    expect(drawn).toBeGreaterThan(5);
    expect(none).toBeGreaterThan(0);
  });
});

describe("every order the server answers for", () => {
  it.each(DETAILS.map((d) => [d.order.ref, d] as const))("%s: the state of page 12, what stands in its row, and all of it", async (ref, d) => {
    await see(ref);
    const row = ROWS.find((r) => r.ref === ref)!;
    expect(panel().querySelector(".nx-lines .hd-status")!.textContent).toBe(STATE[d.order.status].label);
    expect(row.status).toBe(d.order.status);

    // One entry for each thing the server names, in its order, and before a purchase the question to quality.
    const want = d.todo.flatMap((t) => [...(t.kind === "buy" && t.held ? ["hold" as const] : []), t.come ? ("come" as const) : t.kind]);
    expect(entries().map((e) => e.dataset.part)).toEqual(want);
    expect(entries().map((e) => e.querySelector(".hd-badge")!.textContent)).toEqual(want.map((k) => TODO[k].label));
    // The row and the panel name the same things and begin with the same one. The panel keeps together what one answer settles.
    const named = (all: { key: string; kind: string; qty: number | null }[]) => all.map((t) => `${t.key} ${t.kind} ${t.qty}`);
    expect(named(d.todo)[0]).toBe(named(row.held)[0]);
    expect(named(d.todo).sort()).toEqual(named(row.held).sort());
    for (const h of row.held) {
      const said = entries().filter((e) => e.dataset.part !== "hold")[d.todo.findIndex((t) => t.key === h.key && t.kind === h.kind)]!.textContent!;
      for (const word of [h.material, h.supplier, h.qty === null ? "" : `${quantity(h.qty)} ${h.uom}`]) expect(said).toContain(word);
    }
    expect(panel().textContent).not.toMatch(/\bsteps?\b|undefined|null|NaN|Invalid/i);
  });
});

describe("what to do", () => {
  it("says a known shortage under a Data Issue, with its quantity and the day it has to arrive by (A46)", async () => {
    // The day has passed: as soon as possible.
    const { unmount } = await see("P/MO/00033");
    expect(of("P/MO/00033").order.status).toBe("data");
    expect(entry("buy").textContent).toMatch(/^Buy ?2 KG.*Not ordered\. It has to arrive as soon as possible\./);
    expect(within(entry("buy")).getByRole("link", { name: "Open what is to be bought" }).getAttribute("href")).toBe(to.procurement({ view: "material", months: 6, open: "BUY|KG" }));
    unmount();
    await see("P/MO/00003");
    expect(entry("buy").textContent).toContain(`It has to arrive by ${day("2026-12-19")}.`);
  });
  it("names a late delivery by the words of C24, the day it was due and the days it is late", async () => {
    await see("P/MO/00033");
    expect(entry("confirm").textContent).toContain(`Norrvik Steel, PO-07: ${UNCONFIRMED}. Was due ${day("2026-09-14")}, 78 days ago. Is it still coming?`);
    expect(within(entry("confirm")).getByRole("link", { name: "Open the message to Norrvik Steel" }).getAttribute("href")).toBe(to.supplier("supplier:Norrvik Steel", 6));
    expect(within(panel()).getByText(/so no day can be promised\./)).toBeTruthy();
  });
  it("asks “still coming?” only after 60 days", async () => {
    await see("P/MO/00005");
    expect(entry("confirm").textContent).toContain(`Was due ${day("2026-11-20")}, 11 days ago.`);
    expect(entry("confirm").textContent).not.toContain("still coming");
    expect(entry("advance").textContent).toContain(`due ${day("2026-12-09")}, usable ${day("2026-12-10")}. It has to be delivered by ${day("2026-12-03")}.`);
  });
  it("says when nobody is named, and when a delivery was due between the files and today", async () => {
    const { unmount } = await see("P/MO/00029");
    expect(entry("confirm").textContent).toContain("Supplier not named, PO-05");
    unmount();
    await see("P/MO/00037");
    expect(entry("come").textContent).toContain("It was due by today. Has it left, and when does it arrive?");
  });
  it("shows late and dated quantities in columns of their own", async () => {
    await see("P/MO/00005");
    const table = within(panel()).getByRole("table", { name: /What holds it/ });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Needs", "In stock", "Late", "Dated", "Missing"]);
    const figures = [...table.querySelectorAll("tbody")].map((b) => [...b.querySelectorAll("td")].map((c) => c.textContent));
    expect(figures).toEqual([["3", "0", "3", "0", "0"], ["8", "0", "0", "8", "0"]]);
  });
  it("says of a fault the two quantities, the file, the row and what to do in Odoo", async () => {
    await see("P/MO/00015");
    const { check } = of("P/MO/00015").todo[0]!;
    expect(entry("check").textContent).toContain("The deliveries add up to 5 KG, and the stock report says 3 KG.");
    expect(entry("check").textContent).toContain(check!.next);
    expect(entry("check").textContent).toContain(`${ROLE.stock}, row 16`);
  });
  const faults = DETAILS.flatMap((d) => d.todo.filter((t) => t.check).map((t) => [d.order.ref, t.check!.cause, t.check!] as const));
  it.each(faults)("%s, %s: the file, the row and what to do", async (ref, cause, check) => {
    await see(ref);
    const said = panel().querySelector("ol")!.textContent!;
    expect(said).toContain(WHY[cause].says);
    expect(said).toContain(check.next);
    expect(said).toContain(ROLE[check.file] + (check.row === null ? "" : `, row ${check.row}`));
  });
  it("asks quality before buying, and says what a release would leave", async () => {
    await see("P/MO/00003");
    expect(entries().map((e) => e.dataset.part)).toEqual(["hold", "buy", "buy"]);
    expect(entry("hold").textContent).toContain("7 KG of it is on quality hold and not usable. A release would leave 2 KG to buy. Ask before buying.");
  });
});

describe("the materials", () => {
  it("shows what holds it, and all of them when asked", async () => {
    await see("P/MO/00006");
    expect(title(/^No material holds it \(0 of 1\)$/)).toBeTruthy();
    expect(within(panel()).queryByRole("table")).toBeNull();
    await userEvent.click(within(panel()).getByRole("button", { name: "Show all materials" }));
    expect(within(panel()).getByRole("link", { name: "WAY" }).getAttribute("href")).toBe(to.material({ code: "WAY", uom: "KG" }, 6));
    await userEvent.click(within(panel()).getByRole("button", { name: "Show only what holds it" }));
    expect(within(panel()).queryByRole("table")).toBeNull();
  });
  it("says through which part it is needed, and leaves what is not known open", async () => {
    const { unmount } = await see("P/MO/00023");
    expect(within(panel()).getByRole("table").textContent).toContain("For P/MO/00024");
    unmount();
    await see("P/MO/00016");
    expect([...panel().querySelectorAll("tbody td")].map((c) => c.textContent)).toEqual(["5", "—", "—", "—", "—"]);
  });
  it("C4: leads every material back to its row in the file, that of a part too, and the order to its own", async () => {
    await see("P/MO/00023");
    const [line] = of("P/MO/00023").lines;
    expect(line!.via).toBe("P/MO/00024");
    expect(within(panel()).getByRole("table").textContent).toContain(`Row ${line!.row} of the manufacturing orders`);
    const own = within(panel()).getByText("In the files").nextElementSibling!;
    expect(own.textContent).toBe(`Row ${of("P/MO/00023").order.n} of the manufacturing orders`);
  });
  it("says which part has no start, so that its materials are not known", async () => {
    await see("P/MO/00035");
    expect(within(panel()).getByText("P/MO/00036 has no Start, so what it asks for is not known here.")).toBeTruthy();
  });
});

it("a parts order shows its state, opens in the same place, and Back returns", async () => {
  const { router } = await see("P/MO/00025");
  const list = title(/^Made for it$/)!.closest("section")!;
  expect(within(list).getByRole("listitem").textContent).toBe(`TEST-01 P/MO/00026${STATE.covered.label}`);
  await userEvent.click(within(list).getByRole("button", { name: "TEST-01 P/MO/00026" }));
  await waitFor(() => expect(title(/^It is a part of$/)).toBeTruthy());
  expect(panel().getAttribute("aria-label") ?? panel().textContent).toContain("P/MO/00026");
  expect(screen.getAllByRole("complementary")).toHaveLength(1);
  await router.navigate(-1);
  await waitFor(() => expect(title(/^Made for it$/)).toBeTruthy());
  expect(new URLSearchParams(router.state.location.search).get("open")).toBe("P/MO/00025");
});

it("closes with Escape and with its button, and the list keeps its view", async () => {
  const { router } = open("/orders?view=data");
  const row = async () => (await screen.findAllByRole("row")).find((r) => r.textContent!.includes("P/MO/00015"))!;
  await userEvent.click((await row()).querySelector("th button")!);
  await screen.findByRole("complementary");
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(router.state.location.search).toBe("?view=data");
  await userEvent.click((await row()).querySelector("th button")!);
  await userEvent.click(within(await screen.findByRole("complementary")).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
});

it("shows the reason that stands, and lets it be changed; whoever only reads sees no button", async () => {
  const { unmount } = await see("P/MO/00002");
  expect(panel().textContent).toContain(`Waits for a part or a machine: The tankPat, ${day("2026-12-03")}`);
  await userEvent.click(within(panel()).getByRole("button", { name: "Change the reason" }));
  expect(await screen.findByRole("dialog", { name: "Why did P/MO/00002 not start?" })).toBeTruthy();
  unmount();
  // Taken back: none is shown, and it is asked again.
  const { unmount: gone } = await see("P/MO/00001");
  expect(within(panel()).getByRole("button", { name: "Say why" })).toBeTruthy();
  gone();
  real("reads");
  await see("P/MO/00002");
  expect(within(panel()).queryByRole("button", { name: /reason|Say why/ })).toBeNull();
});

it("says so when it cannot be read, and tries again", async () => {
  let down = true;
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (down && /orders\/\d/.test(url) ? Promise.resolve(Response.json({ detail: "The server is busy." }, { status: 503 })) : answer(url, init)));
  open(to.order("P/MO/00015"));
  expect(await screen.findByText("The order could not be read")).toBeTruthy();
  down = false;
  await userEvent.click(within(panel()).getByRole("button", { name: /again|retry/i }));
  await waitFor(() => expect(title(/^What to do$/)).toBeTruthy());
});
