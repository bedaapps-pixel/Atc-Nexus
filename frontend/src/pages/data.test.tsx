import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { forget } from "../api/call";
import { START_WITHOUT } from "../words/data";

const summary = { orders: 3, materials: 2, conditions: { short: 1, risk: 0, wait: 0, check: 0, enough: 1 }, findings: {}, against: null };
const inUse = { id: 1, state: "published", cutoff: "2026-12-08", uploadedBy: "Ann", uploadedAt: "2026-12-08T08:00:00Z", publishedBy: "Ann", publishedAt: "2026-12-08T08:05:00Z", until: null, inUse: true, problems: [], summary };
const waits = { ...inUse, id: 2, state: "ready", cutoff: "2026-12-16", publishedBy: null, publishedAt: null, until: "2026-12-25T09:00:00Z", inUse: false, files: [] };

let answers: Record<string, [number, unknown]>;
const at = (change: object) => (answers["/api/data"] = [200, { revision: 1, today: "2026-12-25", staleAfter: 4, defaultMonths: 6, upload: null, published: [inUse], working: true, ...change }]);
beforeEach(() => {
  forget();
  localStorage.clear();
  answers = { "/api/me": [200, { csrf: "t", user: { fullName: "Ann", mustChange: false, mayPublish: true } }] };
  at({});
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const [status, body] = answers[url.split("?")[0]!] ?? [404, { code: "missing", message: "Not there." }];
    return new Response(JSON.stringify(body), { status });
  }));
});
const open = () => render(<MemoryRouter initialEntries={["/data"]}><App /></MemoryRouter>);
const days = async () => (await screen.findByRole("group", { name: "The day of the files" })).textContent;

describe("T073: the day before publishing", () => {
  it("stands large with its weekday and its age, beside the day of the plan in use, and on the button", async () => {
    at({ upload: waits });
    open();
    expect(await days()).toBe("Wed 16 Dec 2026Day of the new files9 days before todayTue 8 Dec 2026Day of the plan in use17 days before today");
    expect(screen.getByText("Wed 16 Dec 2026").closest(".hd-figure-lg")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Publish the plan of Wed 16 Dec 2026" })).toBeTruthy();
  });
  it.each([["2026-12-25", "Fri 25 Dec 2026", "Today"], ["2026-12-24", "Thu 24 Dec 2026", "1 day before today"]])("of %s, with no plan in use", async (cutoff, day, ago) => {
    at({ upload: { ...waits, cutoff }, published: [] });
    open();
    expect(await days()).toBe(`${day}Day of the new files${ago}`);
  });
  it("says that new files count in full what was taken off in the plan in use (T086)", async () => {
    at({ upload: waits, takenOff: 2 });
    open();
    expect(await screen.findByText(START_WITHOUT(2))).toBeTruthy();
    cleanup();
    at({ upload: waits });
    open();
    await days();
    expect(screen.queryByText(/deduction/)).toBeNull();
  });
  it("shows why an earlier day is refused, and leaves the preview and the plan in use where they are", async () => {
    at({ upload: { ...waits, cutoff: "2026-12-05" } });
    const message = "The plan in use is of 08 Dec 2026. You chose 05 Dec 2026, and files of an earlier day are not published.";
    answers["/api/uploads/2/publish"] = [409, { code: "cutoff", message }];
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Publish the plan of Sat 5 Dec 2026" }));
    const said = await screen.findByText(message);
    await waitFor(() => expect(document.activeElement?.contains(said)).toBe(true));
    expect(screen.getByRole("button", { name: /^Publish the plan of/ })).toBeTruthy();
    expect(screen.getByText("The plan in use")).toBeTruthy();
  });
  it("says before the press why a preview with an earlier day cannot be published, and offers no button for it", async () => {
    at({ upload: { ...waits, cutoff: "2026-12-05", tooOld: "First use the plan of 28 Nov 2026 again." } });
    open();
    expect(await screen.findByText("First use the plan of 28 Nov 2026 again.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Publish the plan of/ })).toBeNull();
    expect(screen.queryByText(/then publish/)).toBeNull();
    expect(screen.getByRole("button", { name: "Drop the upload" })).toBeTruthy();
  });
  it("keeps asking for the classification after going back to an earlier plan, until the files come with one", async () => {
    const had = /The plan of 24 Dec 2026 came with a classification that the plan in use does not have/;
    at({ otherClassification: "2026-12-24" });
    const { unmount } = open();
    expect((await screen.findByText(had)).textContent).toContain("add it as the fifth file");
    unmount();
    const file = (kept: boolean) => [{ role: "reference", name: "c.xlsx", rows: 3, kept }];
    at({ otherClassification: "2026-12-24", upload: { ...waits, files: file(true) } });
    const second = open();
    expect((await screen.findByText(had)).textContent).toContain("upload them again with it");
    expect(screen.getByText("Kept from the plan in use")).toBeTruthy();
    second.unmount();
    at({ otherClassification: "2026-12-24", upload: waits }); // the plan in use has none to keep
    const third = open();
    expect(await screen.findByText(had)).toBeTruthy();
    third.unmount();
    for (const upload of [{ ...waits, files: file(false) }, { ...waits, files: file(true), tooOld: "Too old." }]) {
      at({ otherClassification: "2026-12-24", upload });
      const next = open();
      await days();
      expect(screen.queryByText(had)).toBeNull();
      next.unmount();
    }
  });
  it("shows why files of an earlier day are not taken, and keeps the files and the day", async () => {
    const message = "If the day in use is wrong, first use the plan of 28 Nov 2026 again.";
    answers["/api/uploads"] = [400, { code: "cutoff", message }];
    open();
    await userEvent.upload(await screen.findByLabelText(/Odoo files/), ["a", "b", "c", "d"].map((n) => new File(["x"], `${n}.xlsx`)));
    await userEvent.click(screen.getByText("Choose a date"));
    await userEvent.click(within(await screen.findByRole("grid")).getAllByRole("button").find((b) => b.getAttribute("aria-label")!.startsWith("1 "))!);
    await userEvent.click(screen.getByRole("button", { name: "Check the files" }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByText("d.xlsx")).toBeTruthy();
    expect(screen.getByText("1 Dec 2026")).toBeTruthy();
  });
});

describe("the place of somebody who works from the keyboard", () => {
  const here = () => (document.activeElement as HTMLElement).textContent;
  it("goes on from the new files after the upload is dropped", async () => {
    at({ upload: waits });
    answers["/api/uploads/2/withdraw"] = [200, {}];
    open();
    (await screen.findByRole("button", { name: "Drop the upload" })).focus();
    await userEvent.keyboard("{Enter}");
    const sure = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Drop the upload" });
    at({});
    sure.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Check the files" });
    await waitFor(() => expect(here()).toMatch(/^New files/));
  });
  it("goes on from the new files after the plan is published", async () => {
    at({ upload: waits });
    answers["/api/uploads/2/publish"] = [200, { revision: 2 }];
    open();
    (await screen.findByRole("button", { name: /^Publish the plan of/ })).focus();
    at({ revision: 2, published: [{ ...waits, state: "published", inUse: true, publishedBy: "Ann", publishedAt: "2026-12-25T08:00:00Z" }] });
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Check the files" });
    await waitFor(() => expect(here()).toMatch(/^New files/));
  });
  it("goes on from there also when the plan was read while the question stood open", async () => {
    at({ upload: waits });
    answers["/api/uploads/2/withdraw"] = [200, {}];
    open();
    (await screen.findByRole("button", { name: "Drop the upload" })).focus();
    await userEvent.keyboard("{Enter}");
    const sure = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Drop the upload" });
    const read = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).startsWith("/api/data")).length;
    const before = read();
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(read()).toBeGreaterThan(before));
    at({});
    sure.focus();
    await userEvent.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Check the files" });
    await waitFor(() => expect(here()).toMatch(/^New files/));
  });
  const old = { ...inUse, id: 7, cutoff: "2026-12-01", inUse: false };
  it("goes on from the other plans after one of them is used again", async () => {
    at({ published: [inUse, old] });
    answers["/api/plans/7/use"] = [200, { revision: 2 }];
    open();
    (await screen.findByRole("button", { name: /^Use this plan/ })).focus();
    await userEvent.keyboard("{Enter}");
    const sure = (await within(await screen.findByRole("alertdialog")).findAllByRole("button")).at(-1)!;
    at({ revision: 2, published: [{ ...old, inUse: true }, { ...inUse, inUse: false }] });
    sure.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(here()).toMatch(/^Other plans/));
  });
  const somebodyDropsIt = async () => {
    at({});
    window.dispatchEvent(new Event("focus")); // the page reads the plan again
    await screen.findByRole("button", { name: "Check the files" });
  };
  it("goes on from the new files after somebody else dropped the upload", async () => {
    at({ upload: waits });
    open();
    (await screen.findByRole("button", { name: /^Publish the plan of/ })).focus();
    await somebodyDropsIt();
    await waitFor(() => expect(here()).toMatch(/^New files/));
  });
  it("goes on from there also when the question was open meanwhile, and is answered with no", async () => {
    at({ upload: waits });
    open();
    (await screen.findByRole("button", { name: "Drop the upload" })).focus();
    await userEvent.keyboard("{Enter}");
    const keep = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Keep it" });
    at({});
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => expect(document.querySelector("form")).toBeTruthy());
    keep.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(here()).toMatch(/^New files/));
  });
  it("is not taken from somebody who stands elsewhere, or who left the button by themselves", async () => {
    at({ upload: waits });
    open();
    const publish = await screen.findByRole("button", { name: /^Publish the plan of/ });
    publish.focus();
    publish.blur();
    await somebodyDropsIt();
    expect(document.activeElement).toBe(document.body);
    cleanup();
    at({ upload: waits });
    open();
    await screen.findByRole("button", { name: /^Publish the plan of/ });
    const link = screen.getByRole("navigation").querySelector("a")!;
    link.focus();
    await somebodyDropsIt();
    expect(document.activeElement).toBe(link);
  });
  it("is not taken later, when the page reads the plan again after a refusal", async () => {
    at({ upload: waits });
    answers["/api/uploads/2/publish"] = [409, { code: "cutoff", message: "Not this one." }];
    open();
    await userEvent.click(await screen.findByRole("button", { name: /^Publish the plan of/ }));
    const said = await screen.findByText("Not this one.");
    await waitFor(() => expect(document.activeElement?.contains(said)).toBe(true));
    (document.activeElement as HTMLElement).blur();
    at({});
    window.dispatchEvent(new Event("focus"));
    await screen.findByRole("button", { name: "Check the files" });
    expect(document.activeElement).toBe(document.body);
  });
});
