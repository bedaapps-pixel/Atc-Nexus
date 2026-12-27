/** A range of one's own on Overview (T106, p17): it stands in the address, every figure and every link is of it, and the pages it leads to say which months they show. */
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { forget } from "../api/call";
import { holds } from "../api/orders";
import { forgetViews } from "../api/views";
import { Plant } from "../made/plant";
import { pretend } from "../made/server";
import { rangeOf } from "../range";
import { choicesOf, choose } from "../test-choose";

const asked: { url: string; body?: string }[] = [];
beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("VITE_ON", "all");
  const answer = pretend();
  vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
    asked.push({ url, body: init?.body as string | undefined });
    return answer(url, init);
  }));
  forget();
  forgetViews();
  localStorage.clear();
  asked.length = 0;
});
const open = (at: string) => {
  const router = createMemoryRouter([{ path: "*", element: <App /> }], { initialEntries: [at] });
  render(<RouterProvider router={router} />);
  return router;
};
const pick = (name: string) => screen.getByRole<HTMLButtonElement>("combobox", { name });
const chosen = (name: string) => pick(name).textContent;
const labels = (name: string) => choicesOf(pick(name));
const figure = (text: string) => Number(/\d[\d,]*/.exec(text)![0].replaceAll(",", ""));
const plant = new Plant();
const JANUARY = rangeOf("2027-01", 2);

describe("the choice", () => {
  it("is a fourth one: it begins with what was shown, and the first and the last month change it", async () => {
    const router = open("/overview?months=3");
    await userEvent.click(await screen.findByRole("radio", { name: "Own range" }));
    expect(router.state.location.search).toBe("?months=3&from=2026-12");
    expect([chosen("First month"), chosen("Last month")]).toEqual(["From Dec 2026", "To Feb 2027"]);
    expect(await labels("First month")).toHaveLength(12);
    await choose(pick("First month"), "From Jan 2027");
    // The last month stays the one that was chosen.
    expect([chosen("First month"), chosen("Last month")]).toEqual(["From Jan 2027", "To Feb 2027"]);
    expect((await labels("Last month"))[0]).toBe("To Jan 2027");
    expect((await labels("Last month")).at(-1)).toBe("To Nov 2027");
    await choose(pick("First month"), "From Apr 2027");
    // And it is never before the first one.
    expect([chosen("First month"), chosen("Last month")]).toEqual(["From Apr 2027", "To Apr 2027"]);
    await choose(pick("Last month"), "To Nov 2027");
    expect(router.state.location.search).toBe("?months=8&from=2027-04");
    expect(await screen.findByText(/^April 2027 to November 2027\. Orders that start before are left out/)).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "6 months" }));
    expect(router.state.location.search).toBe("");
    expect(screen.queryByRole("combobox", { name: "First month" })).toBeNull();
    expect(await screen.findByText("December 2026 to May 2027, with every open order from before")).toBeTruthy();
  });
  it("asks for the range, and for nothing new without one", async () => {
    open("/overview?from=2027-01&months=2");
    await screen.findByText(/^January 2027 to February 2027/);
    expect(asked.filter((a) => a.url.startsWith("/api/overview?")).map((a) => a.url)).toEqual(["/api/overview?revision=7&from=2027-01&months=2"]);
    cleanup();
    asked.length = 0;
    open("/overview");
    await screen.findByText(/^December 2026 to May 2027/);
    expect(asked.filter((a) => a.url.startsWith("/api/overview?")).every((a) => a.url === "/api/overview?revision=7&months=6")).toBe(true);
  });
  it.each(["/overview", "/orders", "/procurement"].flatMap((page) => ["from=2026-11&months=2", "from=2027-08&months=6", "from=2027-13&months=2"].map((at) => [page, at] as const)))("%s?%s: months that the plan does not have are refused in a sentence, with the way back", async (page, at) => {
    const router = open(`${page}?${at}`);
    expect(await screen.findByText("The plan does not have all of these months")).toBeTruthy();
    expect(screen.getByText("This plan reaches from Dec 2026 to Nov 2027. Choose months of these.")).toBeTruthy();
    expect(screen.queryByText(/could not be read/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(document.querySelector(".nx-over, .nx-list tbody td strong")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show 6 months" }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(await (page === "/overview" ? screen.findByText(/^December 2026 to May 2027/) : screen.findByRole("table"))).toBeTruthy();
    expect(screen.queryByText("The plan does not have all of these months")).toBeNull();
  });
  it.each(["/orders", "/procurement"])("%s: another fault is said as one, also with a range, and can be tried again", async (page) => {
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (/^\/api\/(orders|buying)\?/.test(url) ? new Response(JSON.stringify({ code: "bad_request", message: "This could not be done." }), { status: 400 }) : pretend()(url, init)));
    open(`${page}?from=2027-01&months=2`);
    expect(await screen.findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("The plan does not have all of these months")).toBeNull();
  });
  it("the Excel file of the chart is of the range", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:", revokeObjectURL: () => undefined }));
    open("/overview?from=2027-01&months=2");
    await screen.findByText(/^January 2027 to February 2027/);
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(JSON.parse(asked.find(({ url }) => url === "/api/orders.xlsx")?.body ?? "{}")).toEqual({ revision: 7, from: "2027-01", months: 2, view: "readiness" }));
  });
});

describe("every link is of the range", () => {
  it("each figure is the number of rows that its address opens there", async () => {
    open("/overview?from=2027-01&months=2");
    await screen.findByText(/^January 2027 to February 2027/);
    const page = document.querySelector(".nx-over")!;
    await screen.findByRole("region", { name: /for one answer/ });
    // The summary of the morning speaks of the usual months, whatever stands below it.
    const links = [...page.querySelectorAll<HTMLAnchorElement>("a[href]")].filter((a) => !a.closest(".nx-morning"));
    expect(links.length).toBeGreaterThan(15);
    expect(links.filter((a) => !a.href.includes("from=2027-01&months=2"))).toEqual([]);
    let seen = 0;
    for (const a of links.filter((x) => x.matches(".nx-band-n"))) {
      const at = new URL(a.href, "http://nexus").searchParams;
      const rows = a.pathname === "/orders"
        ? plant.list(JANUARY, 7).rows.filter((r) => r.status === at.get("view")).length
        : new Set(plant.buying(JANUARY).actions.filter((r) => r.action === at.get("action")).map((r) => `${r.code}|${r.uom}`)).size;
      expect({ link: a.textContent, n: figure(a.querySelector("strong, b")!.textContent) }).toEqual({ link: a.textContent, n: rows });
      seen++;
    }
    for (const row of within(screen.getByRole("table", { name: "Overdue suppliers" })).getAllByRole("row").slice(1)) {
      const wait = row.querySelector<HTMLAnchorElement>("td a");
      if (!wait) continue;
      const at = new URL(wait.href, "http://nexus").searchParams;
      expect(figure(wait.textContent.split(": ").at(-1)!)).toBe(plant.list(JANUARY, 7).rows.filter((r) => holds(r, at.get("held")!, at.get("kind")!)).length);
      seen++;
    }
    expect(seen).toBeGreaterThan(8);
  });
  it.each([["/orders", "MO Readiness: All", "/api/orders?"], ["/procurement", "Procurement: By Supplier", "/api/buying?"]])("%s shows the range, names it, and another period takes it off", async (page, name, api) => {
    const router = open(`${page}?from=2027-01&months=2`);
    await screen.findByRole("table", { name });
    expect(chosen("Period")).toBe("Jan to Feb 2027");
    expect(asked.some(({ url }) => url.startsWith(`${api}revision=7&from=2027-01&months=2`))).toBe(true);
    await choose(pick("Period"), "3 months");
    await waitFor(() => expect(router.state.location.search).toBe("?months=3"));
    expect(await labels("Period")).toEqual(["3 months", "6 months", "9 months", "12 months"]);
  });
  it("a range that goes into the next year says both, and one month is said once", async () => {
    open("/orders?from=2026-12&months=2");
    await screen.findByRole("table", { name: "MO Readiness: All" });
    expect(chosen("Period")).toBe("Dec 2026 to Jan 2027");
    cleanup();
    open("/orders?from=2027-03&months=1");
    await screen.findByRole("table", { name: "MO Readiness: All" });
    expect(chosen("Period")).toBe("Mar 2027");
  });
  it("Material Plan cannot begin later: it shows the months from the first one to the last of the range, and says so", async () => {
    const [m] = plant.overview(JANUARY, 7).critical.rows;
    const router = open(`/plan?${new URLSearchParams({ from: "2027-01", months: "2", open: `${m!.code}|${m!.uom}` })}`);
    expect(await screen.findByText("You came from Jan to Feb 2027. Material Plan always begins with the month of the files, so it shows Dec 2026 to Feb 2027: its figures and its orders are of all these months.")).toBeTruthy();
    expect(asked.some(({ url }) => url.startsWith("/api/materials?months=3&"))).toBe(true);
    await screen.findByRole("table", { name: `${m!.code} month by month` });
    await choose(pick("Period"), "9 months");
    await waitFor(() => expect(router.state.location.search).not.toContain("from="));
    expect(screen.queryByText(/^You came from/)).toBeNull();
  });
  it("Material Explorer shows as many months as were asked for, also four of them", async () => {
    open("/materials?view=all&from=2027-02&months=4");
    await screen.findByRole("table", { name: "Material Explorer: All" });
    expect([chosen("First month"), chosen("Period")]).toEqual(["From Feb 2027", "4 months"]);
    expect(asked.some(({ url }) => url === "/api/materials?months=4&from=2027-02&revision=7")).toBe(true);
  });
});

it("a kept view of MO Readiness holds the range, and one without a range takes it off", async () => {
  const router = open("/orders?from=2027-01&months=2");
  await screen.findByRole("table", { name: "MO Readiness: All" });
  const views = () => userEvent.click(screen.getByRole("button", { name: /^Kept views/ }));
  await views();
  await userEvent.type(screen.getByLabelText("Name of a new view"), "January");
  await userEvent.click(screen.getByRole("button", { name: "Keep this view" }));
  await waitFor(() => expect(JSON.parse(asked.find((a) => a.url === "/api/views" && a.body)?.body ?? "{}")).toMatchObject({ name: "January", state: { at: { months: "2027-01.2" } } }));
  await userEvent.keyboard("{Escape}");
  await choose(pick("Period"), "9 months");
  await waitFor(() => expect(router.state.location.search).toBe("?months=9"));
  await views();
  await userEvent.click(await screen.findByRole("button", { name: /^January/ }));
  await waitFor(() => expect(new URLSearchParams(router.state.location.search).get("from")).toBe("2027-01"));
  expect(chosen("Period")).toBe("Jan to Feb 2027");
});
