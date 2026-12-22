"""Report center: workbooks reconcile with the screens, keep source values literal, and stay private."""

from datetime import date, datetime, timedelta
from decimal import Decimal
from io import BytesIO

import pytest
from django.utils import timezone
from openpyxl import load_workbook

from apps.accounts.capabilities import Grant, Role
from apps.audit.models import AuditEvent
from apps.planning import exclusions
from apps.reporting import services
from apps.reporting.catalog import REPORTS, payload
from apps.reporting.excel import cell_text
from apps.reporting.models import ReportExport, SavedReport
from apps.snapshots.models import ImportBatch, SnapshotPointer
from tests.engine.builders import Fixture

from .conftest import make_user, signed_in
from .test_planning import DEC1, get, random_fixture, scenario, seed

pytestmark = pytest.mark.django_db(transaction=True)
D = Decimal


@pytest.fixture(autouse=True)
def eager(settings, tmp_path):
    settings.CELERY_TASK_ALWAYS_EAGER = True
    settings.PRIVATE_STORAGE_ROOT = tmp_path


@pytest.fixture
def owner(db):
    return make_user("owner", Role.SUPER_ADMIN)


@pytest.fixture
def client_(db):
    make_user("eng1", Role.ENGINEER)
    return signed_in("eng1")


def config(report, **changes):
    return {**payload(REPORTS[report])["defaults"], **changes}


def post(client, path, body, status=200):
    r = client.post(f"/api/v1/reports/{path}?revision={SnapshotPointer.get().revision}", body, format="json")
    assert r.status_code == status, r.content
    return r.json()


def export(client, report, **changes):
    made = post(client, f"{report}/export", config(report, **changes), 202)
    assert made["status"] == "done", made
    r = client.get(f"/api/v1/reports/exports/{made['id']}/download")
    assert r.status_code == 200
    book = load_workbook(BytesIO(b"".join(r.streaming_content)))
    assert book.sheetnames == ["Data", "Report Notes"]
    return made, book


def table(book):
    rows = list(book["Data"].iter_rows(values_only=True))
    return rows[0], rows[1:]


def notes(book):
    out, label = {}, None
    for a, b in book["Report Notes"].iter_rows(min_row=3, max_col=2, values_only=True):
        label = a or label
        out.setdefault(label, []).append(b)
    return out


def same(cell, expected):
    if expected is None:
        return cell in (None, "Unknown")
    return cell is not None and abs(D(str(cell)) - D(expected)) < D("1e-9")


def test_shortage_layout_begins_as_specified(owner, client_):
    seed(owner)
    made, book = export(client_, "shortages", period={"first": 0, "last": 1, "granularity": "month"})
    head, rows = table(book)
    assert head[:10] == ("Material Code", "Material Description", "On Hand", "QC Hold Qty", "Dec 2026 Demand",
                         "Dec 2026 Incoming", "Dec 2026 Balance", "Jan 2027 Demand", "Jan 2027 Incoming",
                         "Jan 2027 Balance")
    sheet = book["Data"]
    assert sheet.freeze_panes == "C2" and sheet.auto_filter.ref.startswith("A1:")
    assert made["record_count"] == len(rows) and made["filename"] == "Shortage Analysis 2026-12-01 R1.xlsx"
    info = notes(book)
    assert info["Snapshot Date"] == [datetime(2026, 12, 1)] and info["Revision"] == [1]
    assert info["Planning period"] == ["Dec 2026 to Jan 2027, by month"] and info["Filters"] == ["None"]
    assert info["Record count"] == [len(rows)] and "KG (1)" in info["Units"][0]
    assert isinstance(info["Generated at"][0], datetime) and len(info["Calculation notes"]) > 3


@pytest.mark.parametrize("seed_value", [3, 11])
@pytest.mark.parametrize("granularity", ["month", "week"])
def test_material_workbooks_equal_the_screens(owner, client_, seed_value, granularity):
    seed(owner, random_fixture(seed_value))
    rng = {"first": 1, "last": 3, "granularity": granularity}
    for report, path in (("shortages", "plan/shortages"), ("requirements-forecast", "plan/materials")):
        screen = get(client_, path, **rng, page_size=500, sort="-code", search="M")
        _, book = export(client_, report, period=rng, sort="-code", filters={"search": ["M"]})
        head, rows = table(book)
        assert [r[0] for r in rows] == [x["code"] for x in screen["results"]] and rows
        for row, x in zip(rows, screen["results"], strict=True):
            cells = dict(zip(head, row, strict=True))
            assert same(cells["On Hand"], x["on_hand"]) and same(cells["QC Hold Qty"], x["hold"])
            for h, p in zip(screen["periods"], x["periods"], strict=True):
                for label, key in (("Demand", "demand"), ("Incoming", "incoming"), ("Balance", "closing")):
                    assert same(cells[f"{h['label']} {label}"], p[key]), (x["code"], h["label"], label)
            if report == "requirements-forecast":
                assert same(cells["Most Short"], x["most_short"])
                assert len((cells["Recommended Action"] or "").split(", ")) == max(1, len(x["actions"]))
            if report == "shortages":
                assert same(cells["Purchase Qty"], x["purchase"] if x["status"] == "ok" else None)
                assert cells["Affected Orders"] == x["affected_count"]
                assert len(cells["Order List"].split(", ")) == x["affected_count"]


def test_order_and_action_workbooks_equal_the_screens(owner, client_):
    seed(owner, random_fixture(5))
    screen = get(client_, "plan/orders", last=11, page_size=500, status="uncovered_shortage", sort="-start")
    _, book = export(client_, "mo-readiness", filters={"status": ["uncovered_shortage"]}, sort="-start",
                     period={"first": 0, "last": 11})
    head, rows = table(book)
    assert [r[0] for r in rows] == [x["ref"] for x in screen["results"]] and rows
    assert rows[0][head.index("Start")] == datetime.fromisoformat(screen["results"][0]["start"])
    assert notes(book)["Filters"] == ["Readiness: Uncovered shortage"]

    counts = get(client_, "procurement/actions", last=5)["action_counts"]
    for report, action in (("late-deliveries", "late"), ("expedite", "expedite"), ("purchase-required", "purchase"),
                           ("qc-hold", "qc_review"), ("verify-supply", "verify")):
        made, _ = export(client_, report)
        assert made["record_count"] == counts.get(action, 0), report
    made, _ = export(client_, "procurement")
    assert made["record_count"] == sum(counts.values())
    one = get(client_, "procurement/actions", mode="material", group="M1|KG")
    made, _ = export(client_, "procurement", filters={"group": ["M1|KG"]})
    assert made["record_count"] == one["count"]


def test_source_text_stays_literal(owner, client_):
    f = Fixture(DEC1)
    codes = ["00123", "=1+1", "+A1", "-5", "@SUM(A1)", "1E5", "https://x.test"]
    for i, code in enumerate(codes):
        f.on_hand(code, "0.0004" if i == 0 else 2.5, incoming=0)
    f.order("P/MO/1", date(2026, 12, 10), *[(c, 1) for c in codes])
    seed(owner, f)
    _, book = export(client_, "projected-inventory")
    cells = {c.value: c for c in book["Data"]["A"][1:]}
    assert set(cells) == set(codes) and {c.data_type for c in cells.values()} == {"s"}
    stock = {row[0].value: row[4] for row in book["Data"].iter_rows(min_row=2)}
    assert stock["00123"].value == 0.0004 and "########" in stock["00123"].number_format  # never reads as zero
    assert stock["=1+1"].data_type == "n"


def test_unknown_stock_is_never_zero(owner, client_):
    f = Fixture(DEC1).order("P/MO/1", date(2026, 12, 10), ("GHOST", 5))
    seed(owner, f)
    _, book = export(client_, "requirements-forecast", group="category")
    head, rows = table(book)
    cells = dict(zip(head, rows[1], strict=True))
    assert cells["On Hand"] == "Unknown" and cells["Dec 2026 Balance"] == "Unknown" and cells["Dec 2026 Demand"] == 5
    assert rows[0][head.index("Dec 2026 Demand")] == "=SUBTOTAL(9,H3:H3)"
    assert rows[0][head.index("Dec 2026 Shortage")] is None


def test_groups_outline_and_never_mix_units(owner, client_):
    seed(owner)  # CAB in M, CU in KG, OIL in L share one category
    _, book = export(client_, "material-requirements", group="category")
    head, rows = table(book)
    sheet = book["Data"]
    assert rows[0][0] == "Category: Raw Material / Wire (3)"
    assert all(v is None for v in rows[0][1:])
    assert [sheet.row_dimensions[r].outlineLevel for r in range(2, 6)] == [0, 1, 1, 1]
    assert sheet.sheet_properties.outlinePr.summaryBelow is False

    _, book = export(client_, "material-requirements", group="uom")
    _, rows = table(book)
    at = head.index("Total Demand")
    first = next(i for i, r in enumerate(rows) if r[0] == "Unit: M (1)")
    assert rows[first][at] == f"=SUBTOTAL(9,H{first + 3}:H{first + 3})" and rows[first + 1][at] == 130


def test_columns_filters_and_preview(owner, client_):
    seed(owner)
    body = config("shortages", columns=["period.closing", "uom", "period.demand", "code"], filters={"action": ["late"]},
                  period={"first": 0, "last": 1})
    seen = post(client_, "shortages/preview", body)
    assert [(c["band"], c["label"]) for c in seen["columns"]] == [
        ("", "Material Code"), ("Dec 2026", "Balance"), ("Dec 2026", "Demand"), ("Jan 2027", "Balance"),
        ("Jan 2027", "Demand"), ("", "UoM")]
    assert seen["count"] == 1 and [r[0] for r in seen["groups"][0]["rows"]] == ["OIL"]
    grouped = post(client_, "procurement-meeting/preview", config("procurement-meeting"))
    assert {g["label"] for g in grouped["groups"]} == {"Test Vendor", "Unassigned"}
    assert sum(len(g["rows"]) for g in grouped["groups"]) == grouped["count"]

    for bad in ({"columns": ["nope"]}, {"filters": {"nope": ["1"]}}, {"group": "nope"},
                {"period": {"first": 3, "last": 1}}, {"columns": []}):
        post(client_, "shortages/preview", config("shortages", **bad), 400)
    post(client_, "late-deliveries/preview", config("late-deliveries", filters={"action": ["purchase"]}), 400)
    post(client_, "nope/preview", body, 404)


def test_every_report_opens_with_its_defaults_and_all_columns(owner, client_):
    seed(owner)
    listed = client_.get("/api/v1/reports/").json()["results"]
    assert len(listed) == 14 and "tasks" not in {r["id"] for r in listed}
    for report in REPORTS.values():
        entry = payload(report)
        assert set(report.columns) <= {c["id"] for c in entry["columns"]}
        every = [c["id"] for c in entry["columns"]]
        for group in ["", *(g["id"] for g in entry["groups"])]:
            seen = post(client_, f"{report.id}/preview", config(report.id, columns=every, group=group))
            made, _ = export(client_, report.id, columns=every, group=group)
            assert made["record_count"] == seen["count"]


def test_exclusions_and_task_holder_reach_the_workbook(owner, client_):
    batch, _, _ = seed(owner)
    x = next(r for r in get(client_, "procurement/actions", action="late")["results"])
    r = client_.post("/api/v1/tasks/", {"title": "Call", "assignee": owner.pk, "source_key": x["source_key"]},
                     format="json")
    assert r.status_code == 201
    _, book = export(client_, "late-deliveries")
    head, rows = table(book)
    assert rows[1][head.index("Task With")] == owner.full_name
    _, book = export(client_, "tasks", filters={"view": ["team"]})
    assert table(book)[1][0][0] == "Call" and "Snapshot Date" not in notes(book)

    exclusions.add(owner, batch, ["OIL"], "code", "OIL", "Bulk")
    made, book = export(client_, "late-deliveries")
    assert made["record_count"] == 0 and notes(book)["Globally excluded materials"] == [1]


def test_permission_ownership_and_stale_data(owner, client_):
    seed(owner)
    make_user("view1", Role.VIEWER)
    viewer = signed_in("view1")
    assert viewer.get("/api/v1/reports/").status_code == 403
    post(viewer, "shortages/export", config("shortages"), 403)
    make_user("view2", Role.VIEWER, grants=[Grant.EXPORT_REPORTS])
    granted = signed_in("view2")
    made, _ = export(granted, "shortages")
    assert AuditEvent.objects.filter(action="report.export", actor__username="view2").count() == 1
    assert [e["id"] for e in granted.get("/api/v1/reports/exports").json()["results"]] == [made["id"]]
    assert client_.get("/api/v1/reports/exports").json()["results"] == []
    for tail in ("", "/download"):
        assert client_.get(f"/api/v1/reports/exports/{made['id']}{tail}").status_code == 404
    seed(owner)
    r = client_.post("/api/v1/reports/shortages/export?revision=1", config("shortages"), format="json")
    assert r.status_code == 409 and r.json()["code"] == "stale_revision"


def test_failed_lost_and_old_exports(owner, client_, monkeypatch):
    batch, _, _ = seed(owner)
    monkeypatch.setattr("apps.reporting.excel.write", lambda *a: 1 / 0)
    failed = post(client_, "shortages/export", config("shortages"), 202)
    assert failed["status"] == "failed" and "could not be created" in failed["error"]
    monkeypatch.undo()

    ImportBatch.objects.filter(pk=batch.pk).update(data_purged=True)
    gone = post(client_, "shortages/export", config("shortages"), 202)
    assert gone["status"] == "failed" and "no longer available" in gone["error"]
    ImportBatch.objects.filter(pk=batch.pk).update(data_purged=False)

    lost = ReportExport.objects.get(pk=gone["id"])
    ReportExport.objects.filter(pk=lost.pk).update(status="running", created_at=timezone.now() - timedelta(hours=1))
    assert client_.get(f"/api/v1/reports/exports/{lost.pk}").json()["status"] == "failed"


def test_files_are_removed_after_a_day(owner, client_):
    seed(owner)
    old, _ = export(client_, "shortages")
    row = ReportExport.objects.get(pk=old["id"])
    path = services.file_path(row)
    assert path.exists()
    ReportExport.objects.filter(pk=row.pk).update(created_at=timezone.now() - timedelta(hours=25))
    export(client_, "shortages")
    assert not path.exists() and not ReportExport.objects.filter(pk=row.pk).exists()


def test_saved_reports_are_personal(owner, client_):
    seed(owner)
    url = "/api/v1/reports/saved"
    body = {"report": "shortages", "name": "Weekly", "config": config("shortages", group="uom")}
    made = client_.post(url, body, format="json")
    assert made.status_code == 201 and made.json()["config"]["group"] == "uom"
    assert client_.post(url, body, format="json").json()["code"] == "name_taken"
    assert client_.post(url, {**body, "name": "Bad", "config": {"columns": ["x"]}}, format="json").status_code == 400
    one = f"{url}/{made.json()['id']}"
    r = client_.patch(one, {"name": "Daily", "config": config("shortages", sort="code")}, format="json")
    assert (r.json()["name"], r.json()["config"]["sort"]) == ("Daily", "code")
    other = signed_in("owner")
    assert other.get(url).json()["results"] == []
    assert other.patch(one, {"name": "x"}, format="json").status_code == 404
    assert other.delete(one).status_code == 404
    assert client_.delete(one).status_code == 204 and not SavedReport.objects.exists()


def test_long_lists_fit_in_a_cell():
    s = cell_text(", ".join(f"PF01/MO/{n:05d}" for n in range(5000)))
    assert len(s) < 32767 and s.endswith("more")
    shown = s.split(" … ")[0].split(", ")
    assert int(s.split("and ")[1].split()[0]) == 5000 - len(shown)


def test_scenario_has_no_period_column_without_periods(owner, client_):
    seed(owner, scenario())
    seen = post(client_, "stock-only/preview", config("stock-only"))
    assert seen["count"] == 1 and seen["groups"][0]["rows"][0][0] == "SPARE/1"
