"""Handover scenarios that need the whole application: workbooks, publishing, filters, exports and tasks."""

from datetime import date
from decimal import Decimal

import pytest
from openpyxl import load_workbook

from apps.accounts.models import User
from apps.audit.models import AuditEvent
from apps.planning.models import DemandLine, PoolPeriod
from apps.snapshots import intake
from apps.snapshots.models import SnapshotPointer
from apps.tasks.models import Task

from ..ingest.synthetic import write_annex_d
from .conftest import signed_in
from .test_data_center import (  # noqa: F401
    owner_client,
    preview,
    private_storage,
    publish,
    publisher,
    upload,
)
from .test_planning import get, random_fixture, seed
from .test_reports import client_, eager, export, owner, table  # noqa: F401

pytestmark = pytest.mark.django_db(transaction=True)


def edited(folder, name, change):
    """The Annex D workbooks with one of them changed by `change(headers, sheet)`."""
    paths = write_annex_d(folder)
    path = next(p for p in paths if p.name == name)
    book = load_workbook(path)
    sheet = book.active
    change([c.value for c in sheet[1]], sheet)
    book.save(path)
    return paths


def results(batch):
    lines = DemandLine.objects.filter(batch_id=batch).order_by("line_id")
    return (list(lines.values_list("order_ref", "code", "required", "stock", "overdue", "dated", "uncovered", "start")),
            list(PoolPeriod.objects.filter(batch_id=batch).order_by("code", "month")
                 .values_list("code", "month", "closing")))


def test_a22_free_to_use_is_ignored(publisher, tmp_path):  # noqa: F811
    base = results(preview(publisher, tmp_path)["id"])

    def blank(headers, sheet):
        sheet.cell(2, headers.index("Free To Use Quantity") + 1).value = None

    def omit(headers, sheet):
        sheet.delete_cols(headers.index("Free To Use Quantity") + 1)

    for change in (blank, omit):
        files = edited(tmp_path / change.__name__, "zz_inventory.xlsx", change)
        assert results(preview(publisher, tmp_path, files=files)["id"]) == base


def test_a15_a24_only_real_quantity_and_the_calendar_date_count(publisher, tmp_path):  # noqa: F811
    base = results(preview(publisher, tmp_path)["id"])

    def change(headers, sheet):
        at = {h: i + 1 for i, h in enumerate(headers)}
        for row, hour in ((2, 23), (3, 1)):
            sheet.cell(row, at["Start"]).value = sheet.cell(row, at["Start"]).value.replace(hour=hour)
            sheet.cell(row, at["State"]).value = "To Close"
            sheet.cell(row, at["Components/Quantity To Consume"]).value = 1
            sheet.cell(row, at["Components/Quantity"]).value = 999
            sheet.cell(row, at["Quantity Produced"]).value = 1

    files = edited(tmp_path / "changed", "orders.xlsx", change)
    assert results(preview(publisher, tmp_path, files=files)["id"]) == base


def test_a8_an_invalid_date_is_refused_with_its_row(publisher, tmp_path):  # noqa: F811
    def change(headers, sheet):
        sheet.cell(3, headers.index("Start") + 1).value = "soon"

    r = upload(publisher, tmp_path, files=edited(tmp_path / "bad", "orders.xlsx", change))
    batch = publisher.get(f"/api/v1/imports/{r.json()['id']}").json()
    issues = publisher.get(f"/api/v1/imports/{batch['id']}/issues", {"severity": "critical"}).json()["results"]
    assert batch["status"] == "failed" and any(i["row"] == 3 and i["column"] == "Start" for i in issues)


def test_a45_the_snapshot_date_decides_and_no_old_hold_file_is_reused(publisher, tmp_path, monkeypatch):  # noqa: F811
    monkeypatch.setattr(intake, "plant_today", lambda: date(2027, 1, 2))  # uploaded two days after the snapshot
    first = preview(publisher, tmp_path, snapshot_date="2026-12-31")
    assert publish(publisher, first["id"]).status_code == 200
    assert PoolPeriod.objects.filter(batch_id=first["id"]).earliest("month").month == date(2026, 12, 1)
    assert DemandLine.objects.get(batch_id=first["id"], order_ref="P/MO/00002").overdue == 5  # aged from 31 December
    r = upload(publisher, tmp_path, snapshot_date="2027-01-02", include_hold=False)
    assert r.status_code == 202, r.content
    refused = publisher.get(f"/api/v1/imports/{r.json()['id']}").json()
    issues = publisher.get(f"/api/v1/imports/{refused['id']}/issues").json()["results"]
    assert refused["status"] == "failed" and [i["code"] for i in issues if i["severity"] == "critical"] == ["stock_pair"]
    pointer = SnapshotPointer.get()
    assert pointer.active_id == first["id"] and pointer.active.snapshot_date == date(2026, 12, 31)


def test_a51_bill_of_material_differences_reach_data_quality(publisher, tmp_path):  # noqa: F811
    def change(headers, sheet):
        at = {h: i + 1 for i, h in enumerate(headers)}
        sheet.cell(2, at["Components/BoM Line/Component"]).value = "[RM-09] Former wire"

    batch = preview(publisher, tmp_path, files=edited(tmp_path / "bom", "orders.xlsx", change))
    publish(publisher, batch["id"])
    found = publisher.get("/api/v1/quality/", {"revision": 1, "stage": "engine"}).json()["results"]
    rows = {(i["code"], i["order_ref"], i["row"], i["severity"]) for i in found if i["code"].startswith("bom_")}
    assert rows == {("bom_mismatch", "P/PCON/00001", 2, "warning"), ("bom_missing", "P/MO/00002", 3, "warning")}
    assert DemandLine.objects.get(batch_id=batch["id"], order_ref="P/PCON/00001").required == 8


def test_a9_i05_a_filter_never_moves_stock_and_every_page_reaches_the_workbook(owner, client_):  # noqa: F811
    seed(owner, random_fixture(5))
    whole = {x["ref"]: x for x in get(client_, "plan/orders", last=11, page_size=500)["results"]}
    some = next(iter(whole))
    assert get(client_, "plan/orders", last=11, search=some)["results"] == [whole[some]]

    every = get(client_, "procurement/actions", last=5, page_size=500)
    for key, values in (("origin", ("Local", "Import")), ("supplier", ("Test Vendor",))):
        for value in values:
            listed, page = [], 1
            while True:
                part = get(client_, "procurement/actions", last=5, page=page, page_size=2, **{key: value})
                listed += part["results"]
                if len(listed) >= part["count"]:
                    break
                page += 1
            assert all(x in every["results"] for x in listed)
            _, book = export(client_, "procurement", filters={key: [value]}, period={"first": 0, "last": 5})
            head, rows = table(book)
            cells = [(r[head.index("Material Code")], r[head.index("UoM")]) for r in rows]
            assert sorted(cells) == sorted((x["code"], x["uom"]) for x in listed)


def test_i07_restoring_a_plan_keeps_tasks_people_and_history(publisher, owner_client, tmp_path):  # noqa: F811
    first = preview(publisher, tmp_path, variant=1)
    publish(publisher, first["id"])
    second = preview(publisher, tmp_path, variant=2)
    publish(publisher, second["id"])
    pub = User.objects.get(username="pub1")
    made = publisher.post("/api/v1/tasks/", {"title": "Call the supplier", "assignee": pub.pk}, format="json")
    assert made.status_code == 201, made.content
    task = publisher.get(f"/api/v1/tasks/{made.json()['id']}").json()
    grants, events = pub.grant_names, AuditEvent.objects.count()
    r = owner_client.post(f"/api/v1/snapshots/{first['id']}/restore", {"expected_revision": 2}, format="json")
    assert r.status_code == 200
    assert signed_in("pub1").get(f"/api/v1/tasks/{task['id']}").json() == task and Task.objects.count() == 1
    assert User.objects.get(pk=pub.pk).grant_names == grants == {"publish_data"}
    assert AuditEvent.objects.count() > events and Decimal(task["pending_days"]) == 0
