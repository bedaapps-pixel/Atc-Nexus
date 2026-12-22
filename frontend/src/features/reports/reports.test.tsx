import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetViewedRevision } from "@/lib/revision";
import { engineer, mockFetch, renderApp } from "@/test/utils";
import type { Preview, Report, SavedReport } from "./api";

const active = {
  revision: 4, changed_at: "2026-12-16T08:00:00Z", exclusions: { applied: 2, wanted: 2 },
  batch: { id: 9, publication: 3, snapshot_date: "2026-12-16", published_at: "2026-12-16T08:00:00Z", published_by: "Eng One", rule_version: "1", files: [], summary: {} },
};
const defaults = { columns: ["code", "on_hand"], filters: {}, group: "", sort: "", period: { first: 0, last: 5, granularity: "month" as const } };
const report: Report = {
  id: "shortages", title: "Shortage Analysis", description: "Materials that need action.", section: "Planning", noun: "materials", months: true, by_period: true,
  columns: [{ id: "code", label: "Material Code", required: true, by_period: false }, { id: "on_hand", label: "On Hand", required: false, by_period: false }, { id: "period.demand", label: "Demand", required: false, by_period: true }],
  filters: ["search", "category", "action"], groups: [{ id: "category", label: "Category" }], defaults,
};
const orders: Report = { ...report, id: "mo-readiness", title: "MO Readiness", noun: "orders", by_period: false, filters: ["status"] };
const preview: Preview = {
  count: 120,
  columns: [{ id: "code", label: "Material Code", band: "", kind: "text", unknown: false }, { id: "on_hand", label: "On Hand", band: "", kind: "qty", unknown: true }],
  groups: [{ label: "Wire", rows: [["CAB", "19854.94"], ["GHOST", null]] }],
};
const file = { id: "f1", report: "shortages", title: "Shortage Analysis", revision: 4, status: "queued", filename: "Shortage Analysis 2026-12-16 R4.xlsx", record_count: null, error: "", created_at: "2026-12-16T08:00:00Z" };

function serve({ me = engineer, done = {} as object } = {}) {
  let saved: SavedReport[] = [];
  return mockFetch((url, init) => {
    const path = url.split("?")[0]!.replace("/api/v1", "");
    if (path === "/reports/saved" && init?.method === "POST") {
      saved = [{ id: 7, updated_at: "x", ...JSON.parse(init.body as string) }];
      return { status: 201, body: saved[0] };
    }
    if (path.endsWith("/export")) return { status: 202, body: file };
    if (path.endsWith("/preview")) return { status: 200, body: preview };
    const body: Record<string, unknown> = {
      "/auth/me": me,
      "/snapshots/active": active,
      "/plan/facets": { categories: ["Wire"], uoms: ["M"], groups: [], sec_items: [], states: [], suppliers: [] },
      "/plan/shortages": { count: 0, results: [], periods: [], action_counts: {} },
      "/reports/": { results: [report, orders] },
      "/reports/saved": { results: saved },
      "/reports/exports": { results: [] },
      "/reports/exports/f1": { ...file, status: "done", record_count: 120, ...done },
    };
    return path in body ? { status: 200, body: body[path] } : undefined;
  });
}

const sent = (calls: ReturnType<typeof serve>, end: string) => calls.filter((c) => c.init?.method === "POST" && c.url.split("?")[0]!.endsWith(end)).map((c) => JSON.parse(c.init!.body as string));
let clicked: string[];

beforeEach(() => {
  vi.restoreAllMocks();
  forgetViewedRevision();
  localStorage.clear();
  clicked = [];
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this.getAttribute("href")!);
  });
});

describe("Excel button", () => {
  it("exports what the screen is filtered to, then downloads the file", async () => {
    const calls = serve();
    renderApp("/shortages?category=Wire&action=late&action=purchase&last=2&sort=-purchase&page=3");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Excel" }));
    await waitFor(() => expect(clicked).toEqual(["/api/v1/reports/exports/f1/download"]), { timeout: 3000 });
    expect(sent(calls, "/reports/shortages/export")).toEqual([{ title: "", period: { first: 0, last: 2, granularity: "month" }, sort: "-purchase", filters: { category: ["Wire"], action: ["late", "purchase"] } }]);
    expect(calls.find((c) => c.url.includes("/export?"))!.url).toContain("revision=4");
    expect(await screen.findByText("Shortage Analysis is ready: 120 rows.")).toBeInTheDocument();
  });

  it("offers both workbooks of the Material Plan, with its filters", async () => {
    const calls = serve();
    renderApp("/material-plan?search=CAB&flag=short&last=2");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Excel" }));
    expect(screen.getAllByRole("menuitem").map((i) => i.firstChild?.textContent)).toEqual(["Material Plan", "Material Requirements"]);
    await user.click(screen.getByRole("menuitem", { name: /^Material Requirements/ }));
    await waitFor(() => expect(sent(calls, "/reports/material-requirements/export")).toEqual([{ title: "Material Requirements", period: { first: 0, last: 2, granularity: "month" }, sort: "", filters: { search: ["CAB"], flag: ["short"] } }]));
  });

  it("explains a failure and downloads nothing", async () => {
    serve({ done: { status: "failed", error: "The workbook could not be created. Try again." } });
    renderApp("/shortages");
    await userEvent.setup().click(await screen.findByRole("button", { name: "Excel" }));
    expect(await screen.findByText("The workbook could not be created. Try again.", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(clicked).toEqual([]);
  });

  it("is hidden without the export permission", async () => {
    serve({ me: { ...engineer, capabilities: ["view_plan"] } });
    renderApp("/shortages");
    expect(await screen.findByText("No action needed for this selection")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excel" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Reports" })).not.toBeInTheDocument();
  });
});

describe("Reports", () => {
  it("previews groups, says how much is shown, and keeps unknown apart from zero", async () => {
    serve();
    renderApp("/reports");
    expect(await screen.findByText("First 2 of 120 materials. The Excel file has all of them.")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Wire" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "19,854.94" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Unknown" })).toBeInTheDocument();
  });

  it("changes columns, order and grouping, then saves them under a name", async () => {
    const calls = serve();
    const { router } = renderApp("/reports?report=shortages");
    const user = userEvent.setup();
    await screen.findByRole("cell", { name: "CAB" });
    await user.selectOptions(screen.getByLabelText("Group rows by"), "category");
    await user.click(screen.getByRole("button", { name: "Columns (2)" }));
    expect(screen.getByRole("checkbox", { name: "Material Code" })).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Demand (each period)" }));
    await user.click(screen.getByRole("button", { name: "Move Demand earlier" }));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(sent(calls, "/preview").at(-1)).toEqual({ ...defaults, columns: ["code", "period.demand", "on_hand"], group: "category" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.type(screen.getByLabelText("Name"), "Weekly review");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save report" }));
    expect(await screen.findByRole("heading", { name: "Weekly review" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("?saved=7&report=shortages");
    expect(screen.getByLabelText("Group rows by")).toHaveValue("category");
    expect(screen.getByRole("button", { name: "Delete Weekly review" })).toBeInTheDocument();
  });

  it("opens another report with its own filters", async () => {
    serve();
    renderApp("/reports");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "MO Readiness" }));
    expect(await screen.findByRole("heading", { name: "MO Readiness" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Readiness" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Category" })).not.toBeInTheDocument();
  });
});
