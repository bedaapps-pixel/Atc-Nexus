import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { admin, engineer, mockFetch, renderApp } from "@/test/utils";
import type { ActiveSnapshot, BatchDetail, HistoryBatch } from "./api";

const publisher = { ...engineer, grants: ["publish_data" as const], capabilities: [...engineer.capabilities, "publish_data" as const] };

const noData: ActiveSnapshot = { revision: 0, changed_at: null, batch: null };
const activeRev = (revision: number): ActiveSnapshot => ({
  revision,
  changed_at: "2026-12-01T08:00:00Z",
  batch: {
    id: 7,
    publication: revision,
    snapshot_date: "2026-12-01",
    published_at: "2026-12-01T08:00:00Z",
    published_by: "Eng One",
    rule_version: "2026.12.1",
    files: [],
    summary: { line_issues: 3, receipt_issues: 1 },
  },
});

const base: BatchDetail = {
  id: 11,
  snapshot_date: "2026-12-02",
  status: "preview",
  status_label: "Preview",
  stage: "done",
  stage_label: "Done",
  created_at: "2026-12-02T08:00:00Z",
  uploaded_by: { id: 2, username: "eng1", full_name: "Eng One" },
  rule_version: "2026.12.1",
  base_revision: 1,
  preview_expires_at: "2026-12-02T09:00:00Z",
  revision: null,
  published_at: null,
  published_by: null,
  summary: { orders_active: 9322, pools: 1669, uncovered_materials: 12, line_issues: 4, readiness: { ready_now: 1790, data_issue: 4666 }, actions_6m: { purchase: 330 } },
  changes: {
    first_publication: false,
    active_snapshot_date: "2026-12-01",
    metrics: { orders_active: { active: 9300, proposed: 9322 } },
    readiness: { ready_now: { active: 1800, proposed: 1790 } },
    orders_status_changed: 41,
    orders_added: 22,
    orders_removed: 0,
  },
  durations: {},
  error: "",
  data_purged: false,
  files: [
    { id: 1, role: "mo", filename: "orders.xlsx", sha256: "a", size: 10, row_count: 121617 },
    { id: 2, role: "stock", filename: "stock.xlsx", sha256: "b", size: 10, row_count: 10423 },
  ],
  issue_counts: {},
  classification_source: null,
  issue_summary: [{ stage: "engine", severity: "warning", code: "line_issue", count: 4 }],
  can_publish: true,
  active_revision: 1,
};

const emptyPage = { count: 0, next: null, previous: null, results: [] };

function xlsx(name: string) {
  return new File(["PK"], name, { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

afterEach(() => void vi.useRealTimers());

describe("Data Center", () => {
  it("uploads four workbooks, shows the preview and publishes it", async () => {
    let uploaded: FormData | null = null;
    let published: unknown = null;
    let active = activeRev(1);
    let detail: BatchDetail = { ...base, status: "processing", stage: "calculating", stage_label: "Calculating plan", files: [], issue_summary: [] };
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: publisher };
      if (url.endsWith("/snapshots/active")) return { status: 200, body: active };
      if (url.endsWith("/imports/") && init?.method === "POST") {
        uploaded = init.body as FormData;
        return { status: 202, body: detail };
      }
      if (url.endsWith("/imports/")) return { status: 200, body: { results: uploaded ? [detail] : [] } };
      if (url.endsWith("/imports/11/publish")) {
        published = JSON.parse(String(init?.body));
        active = activeRev(2);
        return { status: 200, body: { ...detail, status: "published" } };
      }
      if (url.endsWith("/imports/11")) {
        const now = detail;
        detail = base;
        return { status: 200, body: now };
      }
      if (url.includes("/imports/11/issues")) return { status: 200, body: emptyPage };
      return undefined;
    });
    const user = userEvent.setup();
    renderApp("/data-center");

    const input = await screen.findByLabelText("Workbooks");
    await user.upload(input, [xlsx("a.xlsx"), xlsx("b.xlsx"), xlsx("c.xlsx")]);
    expect(screen.getByText(/Select four workbooks/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upload and calculate/ })).toBeDisabled();
    await user.upload(input, [xlsx("d.xlsx")]);
    await user.click(screen.getByRole("button", { name: /Upload and calculate/ }));

    await waitFor(() => expect(uploaded).not.toBeNull());
    expect((uploaded as unknown as FormData).getAll("files")).toHaveLength(4);
    expect(await screen.findByText("Calculating plan…")).toBeInTheDocument();
    expect(await screen.findByText("121,617 rows", {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByText(/orders change readiness/).textContent).toContain("41 orders change readiness");
    expect(screen.getByText(/Expires/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Publish$/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus(); // a stray Enter publishes nothing
    await user.click(within(dialog).getByRole("button", { name: "Publish to everyone" }));
    await waitFor(() => expect(published).toEqual({ expected_revision: 1 }));
  });

  it.each([
    [3, publisher, false],
    [4, publisher, true],
    [4, engineer, false],
  ])("shows data of %i days so that it stands out only when old", async (days, me, link) => {
    const now = new Date("2026-12-22T09:00:00Z");
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const active = activeRev(1);
    const snapshot_date = new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: me };
      if (url.endsWith("/snapshots/active")) return { status: 200, body: { ...active, batch: { ...active.batch, snapshot_date } } };
      return undefined;
    });
    renderApp("/settings");
    const age = (await screen.findAllByText(`${days} days old`))[0]!;
    expect(age.classList.contains("text-warning")).toBe(days > 3);
    expect(screen.queryAllByRole("link", { name: "Import newer data" }).length > 0).toBe(link);
  });

  it("rejects non-workbook files before upload", async () => {
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: publisher };
      if (url.endsWith("/snapshots/active")) return { status: 200, body: noData };
      if (url.endsWith("/imports/")) return { status: 200, body: { results: [] } };
      return undefined;
    });
    const user = userEvent.setup({ applyAccept: false });
    renderApp("/data-center");
    await user.upload(await screen.findByLabelText("Workbooks"), [xlsx("a.xlsx"), xlsx("b.xlsx"), xlsx("c.xlsx"), new File(["x"], "notes.csv")]);
    expect(screen.getByText("notes.csv is not an .xlsx workbook.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Upload and calculate/ })).toBeDisabled();
    expect(screen.getByText("No published data")).toBeInTheDocument();
  });

  it("sends users without the publish permission to Data Quality, bound to the revision", async () => {
    const calls = mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: engineer };
      if (url.endsWith("/snapshots/active")) return { status: 200, body: activeRev(3) };
      if (url.includes("/quality/summary")) return { status: 200, body: { revision: 3, batch: 7, summary: [{ stage: "engine", severity: "warning", code: "line_issue", count: 1 }] } };
      if (url.includes("/quality/")) {
        return {
          status: 200,
          body: { count: 1, next: null, previous: null, results: [{ id: 1, stage: "engine", severity: "warning", role: "mo", row: 54, column: "", code: "line_issue", message: "Material line has no code", material_code: "", material_uom: "", order_ref: "P/MO/00002" }] },
        };
      }
      return undefined;
    });
    const { router } = renderApp("/data-center");
    expect(await screen.findByText("Material line has no code")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/data-center/quality");
    expect(screen.queryByRole("link", { name: "Import" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("/quality/?") && c.url.includes("revision=3"))).toBe(true);
    expect(screen.getByText("P/MO/00002")).toBeInTheDocument();
  });

  it("shows the refresh banner when newer data is published and adopts it on refresh", async () => {
    let active = activeRev(1);
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: engineer };
      if (url.endsWith("/snapshots/active")) return { status: 200, body: active };
      if (url.includes("/quality/summary")) return { status: 200, body: { revision: active.revision, batch: 7, summary: [] } };
      if (url.includes("/quality/")) return { status: 200, body: emptyPage };
      return undefined;
    });
    const user = userEvent.setup();
    const { client } = renderApp("/data-center/quality");
    expect(await screen.findByText("No matching issues")).toBeInTheDocument();
    active = activeRev(2);
    await client.refetchQueries({ queryKey: ["snapshot", "active"] });
    const banner = await screen.findByText("Newer planning data is available");
    await user.click(within(banner.closest("[role=status]") as HTMLElement).getByRole("button", { name: /Refresh data/ }));
    await waitFor(() => expect(screen.queryByText("Newer planning data is available")).not.toBeInTheDocument());
  });

  it("lets a Super Admin restore a retained publication", async () => {
    let restored: unknown = null;
    const row = (id: number, revision: number, extra: Partial<HistoryBatch>): HistoryBatch => ({
      ...base,
      id,
      status: "published",
      status_label: "Published",
      revision,
      published_at: "2026-12-01T08:00:00Z",
      published_by: { id: 1, username: "owner", full_name: "Plant Owner" },
      is_active: false,
      restorable: true,
      ...extra,
    });
    mockFetch((url, init) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: admin };
      if (url.endsWith("/snapshots/active")) return { status: 200, body: activeRev(2) };
      if (url.endsWith("/snapshots/")) {
        return {
          status: 200,
          body: {
            revision: 2,
            results: [row(12, 2, { is_active: true, restorable: false }), row(11, 1, {})],
            activations: [{ revision: 2, kind: "publish", at: "2026-12-02T08:00:00Z", actor: null, batch: 12, publication: 2, snapshot_date: "2026-12-02" }],
          },
        };
      }
      if (url.endsWith("/snapshots/11/restore")) {
        restored = JSON.parse(String(init?.body));
        return { status: 200, body: row(11, 1, {}) };
      }
      return undefined;
    });
    const user = userEvent.setup();
    renderApp("/data-center/history");
    const restore = await screen.findAllByRole("button", { name: /Restore/ });
    expect(restore).toHaveLength(1);
    expect(screen.getByText("Active")).toBeInTheDocument();
    await user.click(restore[0]!);
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /Restore/ }));
    await waitFor(() => expect(restored).toEqual({ expected_revision: 2 }));
  });

  it("hides Restore from engineers", async () => {
    mockFetch((url) => {
      if (url.endsWith("/auth/me")) return { status: 200, body: engineer };
      if (url.endsWith("/snapshots/active")) return { status: 200, body: activeRev(1) };
      if (url.endsWith("/snapshots/")) {
        return { status: 200, body: { revision: 1, results: [{ ...base, status: "published", revision: 1, is_active: false, restorable: true }], activations: [] } };
      }
      return undefined;
    });
    renderApp("/data-center/history");
    expect(await screen.findByText("Retained")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Restore/ })).not.toBeInTheDocument();
  });
});
