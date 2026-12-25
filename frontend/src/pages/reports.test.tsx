/** Reports (T090, T110, T112, T113): the page on the real answers of the server (made/answers.ts). Its figures are held against their pages in backend/tests/test_report*.py. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forget } from "../api/call";
import { unpacked, type Packed, type Report } from "../api/reports";
import { App } from "../App";
import { answers } from "../made/answers";
import { pretend, type Scene } from "../made/server";
import { quantity } from "../quantity";
import { partsOf } from "../several";
import { choicesOf, choose } from "../test-choose";

type Id = "shortages" | "readiness" | "requirements" | "projection" | "meeting" | "hold" | "verify" | "late" | "expedite" | "buy";
const sent = answers.report as unknown as Record<Id, Packed>;
const all = Object.fromEntries(Object.entries(sent).map(([id, r]) => [id, unpacked(r)])) as Record<Id, Report>;
const { shortages, buy, late, readiness, hold, meeting, expedite, projection } = all;
const heading = answers.reports.reports;
const asked: { path: string; body?: Record<string, unknown> }[] = [];
const serve = (...scenes: Scene[]) => {
  const server = pretend(...scenes);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push({ path: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    return server(url, init);
  }));
};
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  URL.createObjectURL = () => "blob:made";
  URL.revokeObjectURL = () => undefined;
  // A long list draws the rows that its height shows, and nothing has a height here.
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(9000);
  forget();
  localStorage.clear();
  window.history.replaceState(null, ""); // the step of the test before, with its view and its sort
  asked.length = 0;
  serve();
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return Object.assign(router, { where: () => router.state.location.pathname + decodeURIComponent(router.state.location.search.replaceAll("+", " ")) });
};
const table = (name: string) => screen.findByRole("table", { name });
const heads = () => screen.getAllByRole("columnheader").map((h) => h.textContent);
const at = (r: Report, id: string) => r.columns.findIndex((c) => c.id === id);
const drawnRows = async (r: Report) => within(await table(r.name)).getAllByRole("row").filter((l) => l.closest("tbody") && !l.matches(".hd-group"));
/** The rows, without the headings of the groups. */
const lines = async (r: Report) => {
  return (await drawnRows(r)).map((l) => [...l.querySelectorAll("th, td")].map((c) => c.textContent));
};
const drawn = async (r: Report) => { await table(r.name); await screen.findByRole("columnheader", { name: new RegExp(r.columns[0]!.head) }); };
const file = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Export" }));
  await waitFor(() => expect(asked.some((a) => a.path.endsWith(".xlsx"))).toBe(true));
  return asked.find((a) => a.path.endsWith(".xlsx"))!;
};
const filter = async (name: string, ...value: string[]) => {
  await userEvent.click(screen.getByRole("button", { name: /^Filters/ }));
  await choose(await screen.findByRole("combobox", { name }), ...value);
  await userEvent.keyboard("{Escape}");
};

describe("the reports", () => {
  it("are the eight the server names, each with what it is for, its page, its number and its views (T114)", async () => {
    const router = open("/reports");
    const said = within(await table("Reports")).getAllByRole("row").slice(1).map((l) => [...l.querySelectorAll("th, td")].map((c) => c.textContent));
    expect(said).toHaveLength(8);
    expect(said).toEqual(heading.map((r) => [r.name, r.one, r.whom, r.page, String(r.rows), r.views.map((v) => v.name).join("") || "—", "—"]));
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull(); // there is nothing to write
    expect(screen.queryByText(/Give a task/)).toBeNull();
    await userEvent.click(screen.getByRole("link", { name: "Verify supply" }));
    await drawn(all.verify);
    expect(router.where()).toBe("/reports/verify");
    await userEvent.click(screen.getByRole("link", { name: "Reports", current: false }));
    await table("Reports");
    await userEvent.click(screen.getByRole("link", { name: "Overdue incoming" }));
    await drawn(late);
    expect(router.where()).toBe("/reports/late");
  });
  it("lead from one to the next by the choice over the page, which keeps the focus, and Back returns", async () => {
    const router = open("/reports/shortages");
    await drawn(shortages);
    const which = await screen.findByRole<HTMLButtonElement>("combobox", { name: "Report" });
    await waitFor(async () => expect(await choicesOf(which)).toEqual(heading.map((r) => r.name)));
    await choose(which, "Overdue incoming");
    await drawn(late);
    expect(router.where()).toBe("/reports/late");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Report" })));
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([`All rows${late.rows.length}`]);
    await router.navigate(-1);
    await drawn(shortages);
  });
  it.each([["/reports?report=late&origin=Local&by=-", "/reports/late?origin=Local&by=-"], ["/reports?report=hold", "/reports/hold"], ["/reports/gone", "/reports"], ["/reports?report=gone", "/reports"]])("leads an address of before, or of none, on: %s", async (at, now) => {
    const router = open(at);
    await waitFor(() => expect(router.where()).toBe(now));
    await screen.findByRole("table");
  });
  it("takes a further one of the server without a line of its own here", async () => {
    const server = globalThis.fetch;
    const one: Packed = { ...sent.buy, id: "steel", name: "Steel only", noun: { one: "steel", other: "steels" } };
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (String(url).startsWith("/api/reports?")) return new Response(JSON.stringify({ ...answers.reports, revision: 7, reports: [...answers.reports.reports, { id: "steel", name: one.name, one: one.one, whom: "Whoever buys steel", page: one.page, rows: 2, long: false, views: [] }] }));
      return String(url).startsWith("/api/reports/steel?") ? new Response(JSON.stringify({ ...one, revision: 7 })) : server(url, init);
    });
    open("/reports");
    await userEvent.click(await screen.findByRole("link", { name: "Steel only" }));
    expect(await lines(unpacked(one))).toHaveLength(2);
    expect(screen.getAllByText("2 steels").length).toBeGreaterThan(0);
  });
  it.each(Object.entries(all))("has every row and column of %s, and says what is not known", async (id, r) => {
    open(`/reports/${id}?by=-`);
    await drawn(r);
    const [said, there] = [await lines(r), r.columns.filter((c) => !c.hidden)];
    // The rows of a long one open too: the button for that stands before them.
    if (r.long) for (const l of said) l.shift();
    expect(heads().filter((h) => h !== "Details")).toEqual(there.map((c) => c.head));
    expect(said).toHaveLength(r.rows.length);
    r.rows.forEach((row, i) => there.forEach((c, j) => {
      const value = row.cells[at(r, c.id)];
      if (value === null) expect(said[i]![j]).toBe(c.kind === "number" ? "—" : "Not known");
      else if (c.kind === "month" && value) expect(said[i]![j]).toMatch(/^(Dec 2026|(Jan|Feb|Mar|Apr|May) 2027)$/);
      else if (c.kind === "text" || value === "") expect(said[i]![j]).toBe(`${String(value)}${c.under && row.under?.[c.id] !== undefined ? c.under.says.replace("{}", String(row.under[c.id])) : ""}`);
    }));
    expect(screen.getByText(new RegExp(`Every figure is the one of ${r.page}`))).toBeTruthy();
  });
  it("stands under headings with the number of their rows, those of page 12 in its order", async () => {
    open("/reports/readiness");
    await drawn(readiness);
    const turn = readiness.groups[0]!.turn;
    const many = (name: string) => readiness.rows.filter((r) => r.cells[at(readiness, "state")] === name).length;
    expect([...document.querySelectorAll(".hd-group-name")].map((g) => g.textContent)).toEqual(turn.map((name) => `${name}${many(name)} ${many(name) === 1 ? "order" : "orders"}`));
  });
  it("is found by any word, and a filter leaves rows out and changes no figure (I05)", async () => {
    const router = open("/reports/late?by=-");
    await drawn(late);
    const [name] = late.rows[0]!.cells as string[];
    await filter("Supplier", name!);
    const left = late.rows.filter((r) => r.cells[0] === name);
    await waitFor(async () => expect(await lines(late)).toHaveLength(left.length));
    expect((await lines(late)).map((l) => l[1])).toEqual(left.map((r) => r.cells[1]));
    expect(router.where()).toContain(`supplier=${name}`);
    await userEvent.type(screen.getByRole("searchbox"), "no such word");
    await userEvent.click(await screen.findByRole("button", { name: "Take the filters off" }));
    await waitFor(async () => expect(await lines(late)).toHaveLength(late.rows.length));
  });
  it("takes several of one filter: any of them, and names them in the file", async () => {
    open("/reports/late?by=-");
    await drawn(late);
    const [one, other] = [...new Set(late.rows.map((r) => String(r.cells[0])))].sort((a, b) => a.localeCompare(b));
    await filter("Supplier", one!, other!);
    const left = late.rows.filter((r) => [one, other].includes(String(r.cells[0])));
    await waitFor(async () => expect((await lines(late)).map((l) => l[0])).toEqual(left.map((r) => r.cells[0])));
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(asked.at(-1)!.body).toMatchObject({ shown: `Supplier: ${one} or ${other}` }));
  });
  it("says that the quantities are of the whole plant when it is filtered by who asks (p18)", async () => {
    open("/reports/buy?sec=TEST-01");
    await drawn(buy);
    expect(screen.getByText("Plant-wide quantities.")).toBeTruthy();
    const i = buy.asks.findIndex((a) => a.sec === "TEST-01");
    expect(await lines(buy)).toHaveLength(buy.rows.filter((r) => r.asks.includes(i)).length);
  });
});

describe("Monthly shortages, Projection and the reports for purchasing", () => {
  const pick = (name: string) => screen.getByRole<HTMLButtonElement>("combobox", { name });
  it("names the month in the head of each of its columns, and says what is below zero in red", async () => {
    open("/reports/shortages");
    await drawn(shortages);
    for (const month of ["Dec 2026", "Jan 2027", "Feb 2027", "Mar 2027", "Apr 2027", "May 2027"]) expect(heads().filter((h) => h!.startsWith(month)).length).toBeGreaterThanOrEqual(3);
    const below = shortages.rows.flatMap((r) => r.cells.filter((c, i) => !shortages.columns[i]!.hidden && typeof c === "number" && c < 0));
    expect(below.length).toBeGreaterThan(5);
    expect(document.querySelectorAll("tbody [data-tone=danger]")).toHaveLength(below.length);
  });
  it("opens each under its headings or under none, and only another choice stands in the address", async () => {
    const router = open("/reports/projection");
    await drawn(projection);
    expect(document.querySelectorAll(".hd-group-name")).toHaveLength(0);
    await choose(pick("Rows under headings"), "By material");
    expect(router.where()).toBe("/reports/projection?by=code");
    await waitFor(() => expect(document.querySelectorAll(".hd-group-name").length).toBe(new Set(projection.rows.map((r) => r.cells[0])).size));
    await choose(pick("Rows under headings"), "Not grouped");
    expect(router.where()).toBe("/reports/projection");
    await router.navigate("/reports/meeting");
    await drawn(meeting);
    expect(document.querySelectorAll(".hd-group-name").length).toBeGreaterThan(2);
    await choose(pick("Rows under headings"), "Not grouped");
    expect(router.where()).toBe("/reports/meeting?by=-");
  });
  it("chooses a month by its name, on the page and in the notes of the file", async () => {
    const router = open("/reports/projection");
    await drawn(projection);
    await filter("Month", "Jan 2027");
    expect(router.where()).toBe("/reports/projection?month=2027-01-01");
    await waitFor(async () => expect(await lines(projection)).toHaveLength(projection.rows.length / 6));
    expect((await file()).body).toMatchObject({ shown: "Month: Jan 2027", group: null });
  });
  it("has the two ready-made views with their report, and each keeps views of its own", async () => {
    const router = open("/reports/meeting?supplier=Norrvik+Steel&months=3");
    await drawn(meeting);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual([`All rows${meeting.rows.length}`, `QC hold impact${hold.rows.length}`, `Verify supply${all.verify.rows.length}`]);
    await userEvent.click(screen.getByRole("tab", { name: /Verify supply/ }));
    await drawn(all.verify);
    expect(router.where()).toBe("/reports/verify?months=3");
    expect(pick("Report").textContent).toBe("Procurement meeting");
    const on = screen.getByRole("tab", { name: /Verify supply/ });
    expect(on.getAttribute("aria-selected")).toBe("true");
    await waitFor(() => expect(document.activeElement).toBe(on));
    await waitFor(() => expect(asked.some((a) => a.path === "/api/views?page=report-verify")).toBe(true));
    await userEvent.click(screen.getByRole("tab", { name: /All rows/ }));
    await drawn(meeting);
    // The first is found as it was left, and one that was not open yet took along only the period.
    expect(router.where()).toBe("/reports/meeting?supplier=Norrvik Steel&months=3");
  });
  it("asks for another month end, keeps it in a view and hands it to the file (R052)", async () => {
    const router = open("/reports/hold");
    await drawn(hold);
    expect(await choicesOf(pick("Month end"))).toEqual(["Lowest month end", "End of Dec 2026", "End of Jan 2027", "End of Feb 2027", "End of Mar 2027", "End of Apr 2027", "End of May 2027"]);
    await choose(pick("Month end"), "End of Jan 2027");
    await waitFor(() => expect(asked.some((a) => a.path === "/api/reports/hold?revision=7&months=6&end=2027-01&packed=1")).toBe(true));
    expect(router.where()).toBe("/reports/hold?end=2027-01");
    await waitFor(async () => expect((await lines(hold)).map((l) => l[heads().indexOf("Month end")])).toEqual(hold.rows.map(() => "Jan 2027")));
    await userEvent.click(screen.getByRole("button", { name: "Keep this view" }));
    await userEvent.type(await screen.findByLabelText("Name of a new view"), "January{Enter}");
    await waitFor(() => expect(asked.some((a) => a.path === "/api/views" && a.body)).toBe(true));
    expect(asked.find((a) => a.path === "/api/views" && a.body)!.body).toMatchObject({ page: "report-hold", state: { at: { end: "2027-01" } } });
    await userEvent.keyboard("{Escape}");
    expect((await file()).body).toMatchObject({ end: "2027-01", months: 6, shown: "Month end: Jan 2027" });
  });
  it("lets a month end go that is not in the period, and says it of a kept view", async () => {
    const router = open("/reports/hold?end=2027-04");
    await drawn(hold);
    await choose(pick("Period"), "3 months");
    expect(router.where()).toBe("/reports/hold?months=3");
    await fetch("/api/views", { method: "POST", body: JSON.stringify({ page: "report-hold", name: "Old", version: 0, state: { at: { end: "2026-08" }, heads: {}, table: { sort: [], order: [], filters: {}, hidden: {}, widths: {} } } }) });
    cleanup();
    open("/reports/hold");
    await drawn(hold);
    await userEvent.click(await screen.findByRole("tab", { name: "Old" }));
    expect(await screen.findByText(/Month end “Aug 2026”/)).toBeTruthy();
    expect(asked.some((a) => a.path.includes("end=2026-08"))).toBe(false);
  });
});

describe("the months", () => {
  const pick = (name: string) => screen.getByRole<HTMLButtonElement>("combobox", { name });
  it("can begin later: the same in the address, in what is asked, in a kept view, in the file and in what a row opens", async () => {
    const router = open("/reports/late?by=-");
    await drawn(late);
    await choose(pick("First month"), "From Aug 2027");
    // The plan has four months from there on.
    expect(router.where()).toBe("/reports/late?by=-&from=2027-08&months=4");
    await waitFor(() => expect(asked.some((a) => a.path === "/api/reports/late?revision=7&from=2027-08&months=4&packed=1")).toBe(true));
    expect(asked.some((a) => a.path === "/api/reports?revision=7&from=2027-08&months=4")).toBe(true);
    expect(pick("Period").textContent).toBe("Aug to Nov 2027");
    await drawn(late);
    await userEvent.click(screen.getByRole("button", { name: "Keep this view" }));
    await userEvent.type(await screen.findByLabelText("Name of a new view"), "Autumn{Enter}");
    await waitFor(() => expect(asked.find((a) => a.path === "/api/views" && a.body)?.body).toMatchObject({ state: { at: { months: "2027-08.4" } } }));
    await userEvent.keyboard("{Escape}");
    expect((await file()).body).toMatchObject({ from: "2027-08", months: 4 });
    await userEvent.click(within(within(await table(late.name)).getAllByRole("row")[1]!).getAllByRole("button")[0]!);
    await waitFor(() => expect(router.where()).toBe(`/procurement?from=2027-08&months=4&open=${late.rows[0]!.opens}`));
  });
  it("go with whoever changes the report, and back to those from the month of the files", async () => {
    const router = open("/reports/late?from=2027-02&months=3");
    await drawn(late);
    await choose(pick("Report"), "Purchase review");
    await drawn(buy);
    expect(router.where()).toBe("/reports/buy?from=2027-02&months=3");
    await choose(pick("First month"), "From Dec 2026");
    expect(router.where()).toBe("/reports/buy?months=3");
  });
  it("says that the plan does not have them, with the way back", async () => {
    const router = open("/reports/hold?from=2031-01&months=2");
    expect(await screen.findByText("The plan does not have all of these months")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Show 6 months" }));
    await drawn(hold);
    expect(router.where()).not.toContain("2031");
  });
});

describe("the file", () => {
  it("is what stands on the page: the same rows, columns and order", async () => {
    open("/reports/late");
    await drawn(late);
    const said = await lines(late);
    const { path, body } = await file();
    expect(path).toBe("/api/reports/late.xlsx");
    expect(body).toMatchObject({ revision: 7, months: 6, columns: late.columns.filter((c) => !c.hidden).map((c) => c.id), group: "supplier", shown: "" });
    const rows = body!.rows as string[];
    expect(rows).toHaveLength(late.rows.length);
    const of = new Map(late.rows.map((r) => [r.key, r]));
    expect(rows.map((k) => of.get(k)!.cells[at(late, "row")])).toEqual(said.map((l) => Number(l[heads().indexOf("Row")])));
  });
  it("of last week is three presses from the menu: Reports, the view in the list, Export (T114)", async () => {
    const [name] = late.rows[0]!.cells as string[];
    const body = { page: "report-late", name: "For the Sunday call", version: 0, state: { at: { supplier: name, by: "-" }, heads: {}, table: { sort: [], order: [], filters: {}, hidden: { name: true }, widths: {} } } };
    await fetch("/api/views", { method: "POST", body: JSON.stringify(body) });
    const router = open("/orders");
    await userEvent.click(await screen.findByRole("link", { name: "Reports" }));
    await userEvent.click(await screen.findByRole("link", { name: "For the Sunday call" }));
    await drawn(late);
    const sent = (await file()).body!;
    expect(router.where()).toBe(`/reports/late?supplier=${name}&by=-`);
    expect(screen.getByRole("tab", { name: "For the Sunday call" }).getAttribute("aria-selected")).toBe("true");
    expect(sent).toMatchObject({ rows: late.rows.filter((r) => r.cells[0] === name).map((r) => r.key), group: null, shown: `Supplier: ${name}` });
    expect(sent.columns).not.toContain("name");
    // And the list says that it was taken.
    await userEvent.click(screen.getByRole("link", { name: "Reports", current: false }));
    const row = within(await table("Reports")).getAllByRole("row").find((l) => l.textContent.startsWith("Overdue incoming"))!;
    await waitFor(() => expect(row.lastElementChild!.textContent).toMatch(/^\d+ Dec 2026$/));
  });
  it("is not written when nothing is on the page", async () => {
    open("/reports/late?q=nosuchword");
    await screen.findByText("No row fits");
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await screen.findByText("No delivery line is on the page, so there is nothing to write.")).toBeTruthy();
  });
});

describe("Requirements, whose rows the server gives out in parts (T111)", () => {
  const whole = all.requirements;
  const said = () => new URLSearchParams(asked.filter((a) => a.path.startsWith("/api/reports/requirements?")).at(-1)!.path.split("?")[1]);
  const foot = () => screen.findByText(/^\d+ to \d+ of \d+ requirements?$/);
  it("shows one part, and the next with its button; Back finds the same part again", async () => {
    serve("parts");
    const router = open("/reports/requirements");
    await drawn(whole);
    const total = whole.long!.total;
    expect((await foot()).textContent).toBe(`1 to 10 of ${total} requirements`);
    expect(asked.filter((a) => a.path.startsWith("/api/reports/requirements"))).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(async () => expect((await foot()).textContent).toBe(`11 to 20 of ${total} requirements`));
    expect(said().get("page")).toBe("2");
    expect((await lines(whole)).map((l) => l[1])).toEqual(whole.rows.slice(10, 20).map((r) => `${r.cells[0]}row ${quantity(r.under!.ref as number)}`));
    // On paper stands a part, and the sheet says which.
    expect(document.querySelector<HTMLElement>(".nx-paper")!.dataset.says).toContain(`Requirements · 6 months · files of 20 Dec 2026 · plan 7 · rows 11 to 20 of ${total}`);
    await userEvent.click((await drawnRows(whole))[0]!.querySelector(".hd-open")!);
    await waitFor(() => expect(router.state.location.pathname).toBe("/orders"));
    await router.navigate(-1);
    await waitFor(async () => expect((await foot()).textContent).toBe(`11 to 20 of ${total} requirements`));
  });
  it("lets the server search, filter, sort and group, each from the first part on, and hands the same to the file", async () => {
    serve("parts");
    const router = open("/reports/requirements");
    await drawn(whole);
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(said().get("page")).toBe("2"));
    await filter("State", "Ready Now");
    const ready = whole.rows.filter((r) => r.cells[at(whole, "state")] === "Ready Now");
    await waitFor(async () => expect((await foot()).textContent).toBe(`1 to ${Math.min(10, ready.length)} of ${ready.length} requirements`));
    expect([said().get("page"), said().get("state")]).toEqual([null, "Ready Now"]);
    await userEvent.click(within(screen.getByRole("columnheader", { name: /Needs/ })).getByRole("button", { name: "Needs" }));
    await waitFor(() => expect(said().get("sort")).toBe("qty"));
    const least = Math.min(...ready.map((r) => r.cells[at(whole, "qty")] as number));
    await waitFor(async () => expect((await lines(whole))[0]![heads().indexOf("Needs")]).toBe(quantity(least)));
    await choose(screen.getByRole("combobox", { name: "Rows under headings" }), "By material");
    await waitFor(() => expect(said().get("by")).toBe("code"));
    await waitFor(() => expect(document.querySelectorAll(".hd-group-name").length).toBeGreaterThan(0));
    // A heading says how many rows it has in all, not how many of them are on this part.
    const [name] = [...document.querySelectorAll(".hd-group-name strong")].map((s) => s.textContent);
    const many = ready.filter((r) => r.cells[at(whole, "code")] === name).length;
    expect(document.querySelector(".hd-group-name small")!.textContent).toBe(`${many} ${many === 1 ? "requirement" : "requirements"}`);
    expect(router.where()).toBe("/reports/requirements?state=Ready Now&by=code");
    const { path, body } = await file();
    expect(path).toBe("/api/reports/requirements.xlsx");
    expect(body).toMatchObject({ ask: { state: "Ready Now", by: "code", sort: "qty", q: "" }, shown: "State: Ready Now", columns: whole.columns.filter((c) => !c.hidden).map((c) => c.id) });
    expect(body).not.toHaveProperty("rows");
    expect(await screen.findByText(`${ready.length} requirements written to Excel.`)).toBeTruthy();
  });
  it("asks the server for several of one filter at once", async () => {
    serve("parts");
    open("/reports/requirements");
    await drawn(whole);
    await filter("State", "Ready Now", "Data Issue");
    const left = whole.rows.filter((r) => ["Ready Now", "Data Issue"].includes(String(r.cells[at(whole, "state")])));
    await waitFor(async () => expect((await foot()).textContent).toBe(`1 to ${Math.min(10, left.length)} of ${left.length} requirements`));
    expect(partsOf(said().get("state")!).sort()).toEqual(["Data Issue", "Ready Now"]);
    expect((await file()).body).toMatchObject({ ask: { state: said().get("state") } });
  });
  it("asks once with what is chosen in an address, and is kept as a view like any other", async () => {
    open("/reports/requirements?state=Data+Issue&q=rm");
    await drawn(whole);
    const all = asked.filter((a) => a.path.startsWith("/api/reports/requirements?"));
    expect(all).toHaveLength(1);
    expect([said().get("state"), said().get("q")]).toEqual(["Data Issue", "rm"]);
    await userEvent.click(within(screen.getByRole("columnheader", { name: /Needs/ })).getByRole("button", { name: "Needs" }));
    await userEvent.click(screen.getByRole("button", { name: "Keep this view" }));
    await userEvent.type(await screen.findByLabelText("Name of a new view"), "To check{Enter}");
    await waitFor(() => expect(asked.find((a) => a.path === "/api/views" && a.body)?.body).toMatchObject({ page: "report-requirements", state: { at: { state: "Data Issue", q: "rm" }, table: { sort: [{ id: "qty", desc: false }] } } }));
    cleanup();
    open("/reports");
    await userEvent.click(await screen.findByRole("link", { name: "To check" }));
    await drawn(whole);
    await waitFor(() => expect([said().get("state"), said().get("q"), said().get("sort")]).toEqual(["Data Issue", "rm", "qty"]));
  });
  it("opens a row on where its quantity comes from, each delivery with its transfer and its row (C4)", async () => {
    open("/reports/requirements");
    await drawn(whole);
    const i = whole.rows.findIndex((r) => r.detail!.some((s) => s.from === "late"));
    const late = whole.rows[i]!.detail!.find((s) => s.from === "late")!;
    await userEvent.click(within((await drawnRows(whole))[i]!).getAllByRole("button").find((b) => b.hasAttribute("aria-expanded"))!);
    const story = document.querySelector(".nx-from")!;
    expect(story.querySelectorAll("li")).toHaveLength(whole.rows[i]!.detail!.length);
    expect(story.textContent).toContain(`Late, no date${quantity(late.qty)}`);
    expect(story.textContent).toContain(`of ${late.po}, ${late.supplier}. Was due`);
    expect(story.textContent).toContain(`Transfer ${late.transfer}, row ${late.row}.`);
  });
  it("says why nothing is known of a line, and never 0", async () => {
    const r = whole.rows.find((x) => x.cells[at(whole, "stock")] === null)!;
    open("/reports/requirements");
    await drawn(whole);
    const row = (await drawnRows(whole))[whole.rows.indexOf(r)]!;
    expect(row.textContent).toContain(String(r.under!.state));
    await userEvent.click(within(row).getAllByRole("button").find((b) => b.hasAttribute("aria-expanded"))!);
    expect(screen.getByText("What gives it is not known: the line has to be checked.")).toBeTruthy();
  });
});

describe("a report and its page", () => {
  it.each([
    ["buy", buy, (key: string) => `/materials?view=all&open=${key}`], ["late", late, (key: string) => `/procurement?open=${key}`], ["readiness", readiness, (key: string) => `/orders?view=all&open=${key}`],
    ["shortages", shortages, (key: string) => `/materials?view=all&open=${key}`], ["projection", projection, (key: string) => `/materials?view=all&open=${key}`], ["expedite", expedite, (key: string) => `/procurement?open=${key}`],
    ["requirements", all.requirements, (key: string) => `/orders?view=all&open=${key}`],
    ...(["meeting", "hold", "verify"] as const).map((id) => [id, all[id], (key: string) => `/procurement?view=material&open=${key}`] as const),
  ] as const)("opens the row of %s where it stands, and Back returns to the report as it was", async (id, r, to) => {
    const router = open(`/reports/${id}?by=-&months=3`);
    await drawn(r);
    const [row] = await drawnRows(r);
    await userEvent.click(row!.querySelector(".hd-open")!);
    await waitFor(() => expect(router.where()).toBe(to(r.rows[0]!.opens).replace("open=", "months=3&open=")));
    await router.navigate(-1);
    await drawn(r);
    expect(router.where()).toBe(`/reports/${id}?by=-&months=3`);
  });
  it("opens each with the view that was chosen for it, and never over a link", async () => {
    const all = await (await fetch("/api/views", { method: "POST", body: JSON.stringify({ page: "report-late", name: "Ours", version: 0, state: { at: { origin: "Local" }, heads: {}, table: { sort: [], order: [], filters: {}, hidden: { name: true }, widths: {} } } }) })).json();
    await fetch("/api/views/open", { method: "POST", body: JSON.stringify({ page: "report-late", id: all.views[0].id, version: 1 }) });
    const router = open("/reports/buy");
    await drawn(buy);
    const lead = async (name: string) => choose(await screen.findByRole("combobox", { name: "Report" }), name);
    await lead("Overdue incoming");
    await waitFor(() => expect(router.where()).toBe("/reports/late?origin=Local"));
    await drawn(late);
    expect(heads()).not.toContain("Description");
    expect(screen.getByRole("tab", { name: "Ours" }).getAttribute("aria-selected")).toBe("true");
    await lead("Purchase review");
    await waitFor(() => expect(router.where()).toBe("/reports/buy"));
    await drawn(buy);
    expect(heads()).toContain("Description");
    await router.navigate("/reports/late?supplier=Hexley+Gauges");
    await drawn(late);
    expect(router.where()).toBe("/reports/late?supplier=Hexley Gauges");
  });
  it("takes nothing of the one before with it, also when that was not read yet", async () => {
    const server = globalThis.fetch;
    let go = () => {};
    const wait = new Promise<void>((r) => (go = r));
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (String(url).startsWith("/api/reports/late?")) await wait;
      return server(url, init);
    });
    const router = open("/reports/late?origin=Local&months=3&q=wire&by=category");
    await waitFor(async () => expect(await choicesOf(screen.getByRole("combobox", { name: "Report" }))).toContain("MO readiness"));
    await choose(screen.getByRole("combobox", { name: "Report" }), "MO readiness");
    await waitFor(() => expect(router.where()).toBe("/reports/readiness?months=3"));
    go();
    await drawn(readiness);
    expect(router.where()).toBe("/reports/readiness?months=3");
  });
  it("says in small letters why an order has no material lines, and what of a need was taken off", async () => {
    const none = readiness.rows.filter((r) => r.cells[at(readiness, "state")] === "No material lines");
    expect(none.map((r) => r.under!.state)).toContain("No raw material and no consumable");
    open("/reports/readiness?by=-&q=No+raw+material");
    await drawn(readiness);
    expect((await lines(readiness)).map((l) => l[at(readiness, "state")])).toEqual(["No material linesNo raw material and no consumable"]);
    cleanup();
    const server = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (!String(url).startsWith("/api/reports/buy?")) return server(url, init);
      return new Response(JSON.stringify({ ...sent.buy, revision: 7, rows: sent.buy.rows.map((r, i) => (i ? r : { ...r, under: { qty: 1234.5 } })) }));
    });
    forget();
    open("/reports/buy?by=-");
    await drawn(buy);
    expect((await lines(buy))[0]![2]).toMatch(/1,234\.5 taken off$/);
    expect(screen.getAllByText(/taken off$/)).toHaveLength(1);
  });
  it("says when it could not be read", async () => {
    serve("failed");
    open("/reports");
    expect(await screen.findByText("The reports could not be read")).toBeTruthy();
    cleanup();
    open("/reports/late");
    expect(await screen.findByText("The report could not be read")).toBeTruthy();
  });
  it("is not there while it is switched off", async () => {
    vi.stubEnv("VITE_ON", "orders");
    const router = open("/reports");
    await waitFor(() => expect(router.state.location.pathname).toBe("/materials"));
    expect(screen.queryByRole("link", { name: "Reports" })).toBeNull();
  });
});
