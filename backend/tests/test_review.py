"""What the five readers of review 1 found (docs/review), each with the case they saw it in."""

import re
import threading
from datetime import date

import pytest
from django.db import connection
from django.utils import timezone

from planning import jobs
from planning.jobs import kept_plans, plan_changes
from planning.models import Batch, Event, Site, User
from tests.make import ORDER_COLUMNS, book, fixture, order_row, receipt_row, stock_row
from tests.test_acceptance import refused
from tests.test_server import DAY, fresh, more, one, person, post, publish, send, work  # noqa: F401

pytestmark = pytest.mark.django_db
OTHERS = {"hold": [stock_row("RM-02", 0)]}


def files(orders=(), stock=(), receipts=(), hold=()):
    return fixture(
        orders=list(orders) or [order_row("P/MO/00001", date(2026, 12, 9), 7)],
        stock=[*stock, stock_row("RM-02", 0)],
        hold=list(hold) or OTHERS["hold"],
        receipts=list(receipts) or [receipt_row("IN/99", date(2026, 12, 15), 5, code="RM-02")],
    )


# ------------------------------------------------------------ T044: what stands in the files is said


def test_t044_a_delivery_in_another_unit_stands_at_its_material():
    row, d = one(
        person(), files(stock=[stock_row("RM-01", 0)], receipts=[receipt_row("IN/01", date(2026, 12, 5), 7, uom="M")])
    )
    assert row["shortFrom"] == "2026-12-01"
    assert [(r["ref"], r["counted"], r["whyNot"], r["uom"], r["qty"]) for r in d["receipts"]] == [
        ("IN/01", False, "unit", "M", 7)
    ]


def test_t044_a_hold_without_a_unit_is_not_taken_for_the_unit_of_the_stock():
    said = refused(files(stock=[stock_row("RM-01", 10)], hold=[stock_row("RM-01", 4, uom="")]))
    assert "hold.xlsx, row 2: “Unit of Measure” is empty for RM-01." in said


def test_t044_everything_that_is_wrong_is_told_at_once():
    good = fixture()
    bad = book(ORDER_COLUMNS, [order_row("P/MO/1", date(2026, 12, 3), "many")])
    said = refused({"orders": bad, "receipts": good["receipts"], "stock": b"no Excel at all"})
    assert "stock.xlsx is not an Excel file" in said and "“many”" in said
    said = refused({"orders": bad, "again": good["receipts"], "receipts": files()["receipts"], "stock": good["stock"]})
    assert "2 files" in said and "“many”" in said


def test_t044_a_cell_with_only_a_blank_is_empty_and_an_underscore_is_no_digit():
    said = refused(fixture(orders=[order_row("P/MO/1", date(2026, 12, 3), "1_000")]))
    assert "“1_000”" in said
    said = refused(fixture(orders=[order_row("P/MO/1", date(2026, 12, 3), " ")]))
    assert "“Components/Real Quantity” is empty" in said


# ------------------------------------------------------------ T045: the day, and the way back


def test_t045_a_preview_that_waits_never_compares_with_a_plan_that_is_not_in_use():
    c = person()
    a = publish(c, more(5))
    b = publish(c, more(900))
    send(c, more(7))
    assert work().compared_with == 2
    post(c, f"/api/plans/{a.pk}/use", revision=2)
    assert c.get("/api/data").json()["upload"]["state"] == "waiting"  # no figure of the plan before stays in sight
    batch = work()
    assert batch.compared_with == 3 and batch.summary["against"]["conditions"] == a.summary["conditions"]
    assert b.summary["conditions"] != a.summary["conditions"]


def test_t045_whose_upload_it_is_can_be_seen_and_only_by_who_may_publish():
    ann, rita = person("ann"), person("rita", publish=False)
    User.objects.filter(username="ann").update(first_name="Ann Planner")
    publish(ann)
    send(ann, more(9))
    assert ann.get("/api/data").json()["upload"]["uploadedBy"] == "Ann Planner"
    seen = rita.get("/api/data").json()
    assert seen["upload"] is None and len(seen["published"]) == 1


def named(name):
    c = person(name)
    User.objects.filter(username=name).update(first_name=name.capitalize())
    return c


def test_p5_a_preview_belongs_to_who_uploaded_it():
    """Another publisher neither publishes nor drops it, and hears no more than whose it is and until when it waits."""
    ann, omar = named("ann"), named("omar")
    publish(ann)
    send(ann, more(9))
    batch = work()
    for what in ("publish", "withdraw"):
        r = post(omar, f"/api/uploads/{batch.pk}/{what}", revision=1)
        assert (r.status_code, r.json()["code"]) == (403, "not_yours") and "only Ann can publish" in r.json()["message"]
    assert omar.get(f"/api/findings?upload={batch.pk}&kind=x").status_code == 403
    assert ann.get(f"/api/findings?upload={batch.pk}&kind=x").status_code == 200
    his, hers = omar.get("/api/data").json()["upload"], ann.get("/api/data").json()["upload"]
    assert (his["mine"], his["uploadedBy"], his["until"], his["summary"]) == (False, "Ann", hers["until"], {})
    assert not {"files", "tooOld"} & set(his) and hers["mine"] and hers["summary"]["orders"] and hers["files"]
    # Nothing of it was touched, and whose it is can publish it.
    assert Site.objects.get().revision == 1
    assert post(ann, f"/api/uploads/{batch.pk}/publish", revision=1).json() == {"revision": 2}


def test_p5_a_preview_of_somebody_who_is_away_blocks_nobody():
    """New files take its place, when the page showed whose it takes. After an hour it goes by itself, as before."""
    ann, omar = named("ann"), named("omar")
    publish(ann)
    send(ann, more(9))
    hers = work()
    assert send(omar, more(11), instead=hers.pk).status_code == 200
    his = work()
    assert his.uploaded_by.username == "omar" and not Batch.objects.filter(pk=hers.pk).exists()
    assert post(ann, f"/api/uploads/{hers.pk}/publish", revision=1).json()["code"] == "gone"
    assert post(omar, f"/api/uploads/{his.pk}/publish", revision=1).json() == {"revision": 2}


def test_p5_files_never_take_the_place_of_a_preview_that_the_page_did_not_show():
    ann, omar = named("ann"), named("omar")
    publish(ann)
    seen = omar.get("/api/data").json()["upload"]
    assert seen is None
    send(ann, more(9))
    hers = work()
    r = send(omar, more(11), instead="")
    assert (r.status_code, r.json()["code"]) == (409, "theirs") and "Ann uploaded files of" in r.json()["message"]
    assert Batch.objects.filter(pk=hers.pk, state="ready").exists()
    # Own files take the place of own ones, whatever the window showed.
    assert send(ann, more(12), instead="").status_code == 200


def test_p5_files_that_were_refused_are_told_to_who_sent_them_and_to_nobody_else():
    ann, omar = named("ann"), named("omar")
    publish(ann)
    send(ann, fixture(orders=[order_row("P/MO/1", date(2026, 12, 3), "many")]))
    batch = jobs.next_batch()
    assert omar.get("/api/data").json()["upload"]["state"] == "working"  # that somebody's are worked out they hear
    jobs.work_out(batch)
    assert ann.get("/api/data").json()["upload"]["problems"] and omar.get("/api/data").json()["upload"] is None
    assert post(omar, f"/api/uploads/{batch.pk}/withdraw").json()["code"] == "not_yours"
    assert send(omar, more(11), instead="").status_code == 200


@pytest.mark.django_db(transaction=True)
def test_p5_one_publishes_while_the_other_sends_files_in_the_same_moment():
    """One after the other, whichever is first: the plan is hers, or her preview is gone and she is told."""
    Site.objects.get_or_create(pk=1)
    ann, omar = named("ann"), named("omar")
    publish(ann)
    send(ann, more(9))
    hers = work()
    start, said = threading.Barrier(2), {}

    def press(name, what):
        start.wait()
        said[name] = what().json()
        connection.close()

    pressed = [
        threading.Thread(target=press, args=("ann", lambda: post(ann, f"/api/uploads/{hers.pk}/publish", revision=1))),
        threading.Thread(target=press, args=("omar", lambda: send(omar, more(11), instead=hers.pk))),
    ]
    for t in pressed:
        t.start()
    for t in pressed:
        t.join()
    assert "id" in said["omar"]
    if "revision" in said["ann"]:
        assert Site.objects.get().active_id == hers.pk
    else:
        assert said["ann"]["code"] == "gone" and Site.objects.get().revision == 1
    assert Batch.objects.get(pk=said["omar"]["id"]).uploaded_by.username == "omar"


def test_t045_a_name_is_one_name_in_large_and_small_letters():
    person("ann")
    from django.test import Client

    c = Client(headers={"host": "localhost"})
    assert post(c, "/api/sign-in", name="ANN", password="wrong").status_code == 401
    assert post(c, "/api/sign-in", name="Ann", password="A-long-enough-one").status_code == 200


@pytest.mark.django_db(transaction=True)
def test_t048_two_at_the_very_same_moment():
    """K033: not one after the other, but in two connections at once."""
    Site.objects.get_or_create(pk=1)  # a test of this kind that ran before empties the tables
    a, b = person("a"), person("b")
    first = publish(a)
    publish(a, more(9))
    send(b, more(11))
    batch = work()
    start, said = threading.Barrier(2), {}

    def press(name, c, url):
        start.wait()
        said[name] = post(c, url, revision=2).status_code
        connection.close()

    pressed = [
        threading.Thread(target=press, args=("a", a, f"/api/plans/{first.pk}/use")),
        threading.Thread(target=press, args=("b", b, f"/api/uploads/{batch.pk}/publish")),
    ]
    for t in pressed:
        t.start()
    for t in pressed:
        t.join()
    assert sorted(said.values()) == [200, 409] and Site.objects.get().revision == 3
    won = first.pk if said["a"] == 200 else batch.pk
    assert Site.objects.get().active_id == won


# ------------------------------------------------------------ T048: what is not certain says so


def test_t048_a_balance_that_needs_a_late_delivery_says_so_month_by_month():
    c = person()
    orders = [order_row("P/MO/00001", date(2026, 12, 9), 4), order_row("P/MO/00002", date(2027, 1, 9), 4),
              order_row("P/MO/00003", date(2027, 2, 9), 9)]  # fmt: skip
    row, d = one(c, files(orders, [stock_row("RM-01", 5)], [receipt_row("IN/01", date(2026, 11, 20), 6)]), 3)
    # Without the late 6: 1, −3, −12. With them: 7, 3, −6. Only January looks safe and hangs on them.
    assert row["balances"] == [7, 3, -6] and row["hangs"] == [False, True, False]
    assert [m["hangs"] for m in d["months"]] == row["hangs"]


# ------------------------------------------------------------ T049: what the second look found


@pytest.mark.parametrize("in_stock", ["M", None])
def test_t049_a_delivery_keeps_its_own_unit(in_stock):
    """The orders ask in KG. The delivery is in the unit of the stock, or its material is not in the stock file."""
    stock = [stock_row("RM-01", 3, uom=in_stock)] if in_stock else [stock_row("RM-03", 1)]
    _, d = one(person(), files(stock=stock, receipts=[receipt_row("IN/01", date(2026, 12, 5), 7, uom="M")]))
    assert d["uom"] == "KG" and [(r["qty"], r["uom"], r["counted"], r["whyNot"]) for r in d["receipts"]] == [
        (7, "M", False, "unit")
    ]


def test_t049_a_code_in_two_units_shows_the_delivery_at_both():
    c = person()
    orders = [order_row("P/MO/00001", date(2026, 12, 9), 7), order_row("P/MO/00002", date(2026, 12, 9), 7, uom="M")]
    publish(
        c,
        files(
            orders,
            receipts=[receipt_row("IN/01", date(2026, 12, 5), 7, uom="M")],
            stock=[stock_row("RM-01", 0, uom="M")],
        ),
    )
    rows = [r for r in c.get("/api/materials?months=6").json()["rows"] if r["code"] == "RM-01"]
    seen = {
        r["uom"]: [(x["uom"], x["counted"]) for x in c.get(f"/api/materials/{r['n']}?months=6").json()["receipts"]]
        for r in rows
    }
    assert seen == {"KG": [("M", False)], "M": [("M", True)]}


def test_t049_the_plan_changes_while_an_upload_is_worked_out(monkeypatch):
    c = person()
    a = publish(c, more(5))
    publish(c, more(900))
    send(c, more(7))
    calculate = jobs.plan

    def and_somebody_goes_back(inputs):
        monkeypatch.setattr(jobs, "plan", calculate)
        assert post(c, f"/api/plans/{a.pk}/use", revision=2).status_code == 200
        return calculate(inputs)

    monkeypatch.setattr(jobs, "plan", and_somebody_goes_back)
    assert work().state == "waiting"  # never ready with the figures of the plan before
    batch = work()
    assert (batch.state, batch.compared_with) == ("ready", 3)
    assert batch.summary["against"]["conditions"] == a.summary["conditions"]


def test_t049_the_same_file_twice_does_not_hide_the_others():
    good = fixture()
    bad = book(ORDER_COLUMNS, [order_row("P/MO/1", date(2026, 12, 3), "many")])
    said = refused({"orders": bad, "receipts": good["receipts"], "stock": good["stock"], "hold": good["stock"]})
    assert "look alike" in said and "“many”" in said and "is missing" not in said
    said = refused({"orders": bad, "receipts": good["receipts"], "hold": good["hold"]})
    assert "one of the two files is missing. Only hold.xlsx is here" in said
    said = refused({"receipts": good["receipts"], "hold": good["hold"]})
    assert "one of the two files" in said and "Manufacturing orders: the file is missing" in said


def test_t049_the_plan_before_is_in_the_list_at_once_and_the_plan_in_use_is_never_cleaned_away(monkeypatch):
    monkeypatch.setattr(jobs, "PUBLICATIONS_KEPT", 1)
    c = person()
    a, _, x = (publish(c, more(n)) for n in (5, 6, 7))
    post(c, f"/api/plans/{a.pk}/use", revision=3)

    def there():
        return {p["id"] for p in c.get("/api/data").json()["published"]}

    assert there() == {a.pk, x.pk}  # in use; the one before it, which is the newest as well
    jobs.clean_up()
    assert there() == {a.pk, x.pk}
    y = publish(c, more(8))
    assert there() == {a.pk, y.pk}


def test_t049_only_the_classification_may_be_left_out_of_the_files_of_the_plan_in_use():
    c = person()
    publish(c, more(5))
    for left_out, answer in ("reference", "same"), ("hold", None):
        four = {k: v for k, v in more(5).items() if k != left_out}
        assert send(c, four).json().get("code") == answer, left_out


def test_t049_long_filters_are_cut_with_a_mark():
    c = person()
    row, _ = one(c, files(stock=[stock_row("RM-01", 5)]))
    r = post(c, "/api/materials.xlsx", revision=1, months=6, rows=[row["n"]], shown="x" * 1300)
    assert r.status_code == 200
    assert Event.objects.filter(what="exported").get().detail["shown"] == "x" * 1199 + "…"


# ------------------------------------------------------------ T073: an older day is always refused

NEW = {"reference": fixture(reference=[{"Code": "FG-X", "SEC item": "TEST-02", "Main Product": "TX"}])["reference"]}
FIVE = more(5)
FOUR = {k: v for k, v in FIVE.items() if k != "reference"}


def figures(c):
    rows = c.get("/api/materials?months=6").json()["rows"]
    return rows, [c.get(f"/api/materials/{r['n']}?months=6").json() for r in rows]


@pytest.mark.parametrize("files", [FIVE, FOUR, more(6)], ids=["the same", "without the classification", "other files"])
def test_t073_an_earlier_day_is_refused_whatever_the_files(files):
    c = person()
    batch = publish(c, FIVE, cutoff="2026-12-10")
    r = send(c, files, cutoff="2026-12-01")
    assert (r.status_code, r.json()["code"]) == (400, "cutoff")
    said = r.json()["message"]
    assert "The plan in use is of 10 Dec 2026. You chose 1 Dec 2026" in said
    assert "only a day from 10 Dec 2026 on" in said and "again" not in said
    assert Site.objects.get().active_id == batch.pk and Batch.objects.count() == 1


def test_t073_the_same_day_with_other_files_and_the_same_files_with_a_later_day_are_taken():
    c = person()
    publish(c, FIVE, cutoff="2026-12-10")
    assert send(c, FIVE, cutoff="2026-12-10").json()["code"] == "same"
    publish(c, more(6), cutoff="2026-12-10")
    batch = publish(c, more(6), cutoff="2026-12-11")
    assert Site.objects.get().active_id == batch.pk


@pytest.mark.parametrize("files", [FIVE, more(6)], ids=["the same", "other files"])
def test_t073_a_preview_that_became_older_is_not_published(files):
    c = person()
    before = publish(c, more(1), cutoff="2026-12-01")
    later = publish(c, FIVE | NEW, cutoff="2026-12-10")
    post(c, f"/api/plans/{before.pk}/use", revision=2)
    send(c, files | NEW, cutoff="2026-12-05")
    work()
    post(c, f"/api/plans/{later.pk}/use", revision=3)
    r = post(c, f"/api/uploads/{work().pk}/publish", revision=4)
    assert (r.status_code, r.json()["code"]) == (409, "cutoff")
    said = r.json()["message"]
    assert "is of 10 Dec 2026. You chose 5 Dec 2026" in said and "first use the plan of 1 Dec 2026" in said
    # The files are here already: nothing is uploaded again, and they came with a classification of their own.
    assert "compared once more and can be published." in said and "upload" not in said
    assert Site.objects.get().active_id == later.pk
    assert c.get("/api/data").json()["upload"]["tooOld"] == said  # the page says so before anybody presses
    post(c, f"/api/plans/{before.pk}/use", revision=4)
    batch = work()
    assert c.get("/api/data").json()["upload"]["tooOld"] is None
    assert post(c, f"/api/uploads/{batch.pk}/publish", revision=5).status_code == 200


def test_t073_a_preview_without_a_classification_is_told_which_one_it_takes():
    c = person()
    before = publish(c, more(1), cutoff="2026-12-01")
    send(c, FOUR, cutoff="2026-12-05")
    waiting = work()
    publish_over(c, FIVE | NEW, "2026-12-10", waiting)
    said = c.get("/api/data").json()["upload"]["tooOld"]
    assert "with the classification of that plan" in said and "upload the files again with it" in said
    before.files.filter(role="reference").delete()
    said = c.get("/api/data").json()["upload"]["tooOld"]
    assert "can be published, without a classification. If the one of now is right" in said
    assert before.pk != Site.objects.get().active_id


def publish_over(c, files, cutoff, waiting):
    """Another plan comes into use while a preview waits, as when somebody else published it."""
    Batch.objects.filter(pk=waiting.pk).update(state=Batch.State.PUBLISHED, published_at=timezone.now())
    publish(c, files, cutoff=cutoff)
    Batch.objects.filter(pk=waiting.pk).update(state=Batch.State.READY, published_at=None)


def test_t073_when_the_plan_to_go_back_to_holds_these_files_nothing_is_uploaded_again():
    """The same files published twice, the second time with a wrong day; then with a new classification as well."""
    c = person()
    first = publish(c, FIVE, cutoff="2026-12-01")
    publish(c, FIVE, cutoff="2026-12-10")
    for files in FIVE, FOUR:
        said = send(c, files, cutoff="2026-12-01").json()["message"]
        assert "use the plan of 1 Dec 2026" in said and said.endswith("so nothing else has to be done.")
    assert "Then upload these files with the right day." in send(c, FIVE, cutoff="2026-12-05").json()["message"]
    post(c, f"/api/plans/{first.pk}/use", revision=2)
    publish(c, FIVE | NEW, cutoff="2026-12-10")
    said = send(c, FOUR, cutoff="2026-12-01").json()["message"]
    assert "first use the plan of 1 Dec 2026" in said and "the classification with them" in said
    post(c, f"/api/plans/{first.pk}/use", revision=4)
    assert send(c, FOUR | NEW, cutoff="2026-12-01").status_code == 200


def test_t073_after_going_back_the_page_names_the_plan_with_the_other_classification():
    c = person()

    def other():
        return c.get("/api/data").json()["otherClassification"]

    back = publish(c, more(1), cutoff="2026-11-28")
    assert other() is None
    publish(c, FIVE | NEW, cutoff="2026-12-10")
    assert other() is None  # the plan in use is the newest
    post(c, f"/api/plans/{back.pk}/use", revision=2)
    assert other() == "2026-12-10"
    send(c, FOUR, cutoff="2026-12-01")
    assert other() == "2026-12-10" and work().state == "ready" and other() == "2026-12-10"
    publish(c, FOUR | NEW, cutoff="2026-12-01")
    assert other() is None


def test_t126_a_refused_going_back_or_publication_is_no_change_of_the_plan():
    """Two presses, or two people: the second is refused, and its line of the activity (R062) says of no plan before."""
    c = person()
    first = publish(c, more(1), cutoff="2026-11-28")
    second = publish(c, FIVE | NEW, cutoff="2026-12-10")
    kept = set(kept_plans(second.pk))
    assert post(c, "/api/uploads/999999/publish", revision=1).status_code >= 400
    assert set(kept_plans(second.pk)) == kept
    assert post(c, f"/api/plans/{first.pk}/use", revision=2).status_code == 200
    assert post(c, f"/api/plans/{first.pk}/use", revision=2).status_code == 409
    assert Event.objects.filter(what__in=("published", "used_again"), result="refused").count() == 2
    data = c.get("/api/data")
    assert data.status_code == 200 and data.json()["otherClassification"] == "2026-12-10"
    # The step back can be taken: the plan that was left is named by the line that changed something, not by the last one.
    assert plan_changes().first().detail["before"] == second.pk


def test_t073_every_plan_that_was_left_since_the_last_publication_counts():
    """Not only the one published last: a plan that was used again and left once more can be older than that. An older
    classification than the one in use is no news."""
    c, reader = person(), person("reader", publish=False)

    def use(plan):
        post(c, f"/api/plans/{plan.pk}/use", revision=Site.objects.get().revision)
        return c.get("/api/data").json()["otherClassification"]

    a = publish(c, FIVE, cutoff="2026-11-20")
    b = publish(c, more(1) | NEW, cutoff="2026-12-10")
    assert use(a) == "2026-12-10"
    z = publish(c, FOUR, cutoff="2026-12-01")
    assert c.get("/api/data").json()["otherClassification"] is None  # asked and answered
    assert use(a) is None  # both have the same
    assert use(b) is None
    assert use(z) == use(a) == "2026-12-10"
    assert reader.get("/api/data").json()["otherClassification"] is None


def test_t073_a_preview_that_waits_has_sent_nothing_yet():
    """It carries the classification in use. That does not make this one newer than the one of the plan that was left."""
    c = person()
    first = publish(c, FIVE, cutoff="2026-12-01")
    publish(c, FOUR | NEW, cutoff="2026-12-03")
    post(c, f"/api/plans/{first.pk}/use", revision=2)
    send(c, more(7) | {"reference": FIVE["reference"]}, cutoff="2026-12-04")
    assert work().state == "ready"
    assert c.get("/api/data").json()["otherClassification"] == "2026-12-03"


def test_t073_of_several_plans_that_were_left_the_newest_classification_is_named():
    """The day of 20 December is wrong. The person goes back too far first, then to the plan that was named."""
    c = person()
    third = {
        "reference": fixture(reference=[{"Code": "FG-X", "SEC item": "TEST-03", "Main Product": "TX"}])["reference"]
    }
    first, second = publish(c, FIVE, cutoff="2026-12-01"), publish(c, FOUR | NEW, cutoff="2026-12-03")
    last = publish(c, FOUR | third, cutoff="2026-12-20")
    for plan, says in (first, "2026-12-20"), (second, "2026-12-20"), (last, None), (first, "2026-12-20"):
        post(c, f"/api/plans/{plan.pk}/use", revision=Site.objects.get().revision)
        assert c.get("/api/data").json()["otherClassification"] == says


def test_t073_a_plan_that_never_had_a_classification_asks_for_none():
    c = person()
    publish(c, more(1), cutoff="2026-11-28")
    later = publish(c, FIVE, cutoff="2026-12-10")
    later.files.filter(role="reference").delete()
    assert "classification" not in send(c, FOUR, cutoff="2026-12-01").json()["message"]


def test_t073_the_newest_kept_plan_that_is_old_enough_is_named(monkeypatch):
    c = person()
    for n, day in (1, "2026-12-01"), (2, "2026-12-03"), (3, "2026-12-03"), (4, "2026-12-10"):
        publish(c, more(n), cutoff=day)
    third = Batch.objects.filter(cutoff="2026-12-03").latest("published_at")

    def named(day):
        found = re.search(r"use the plan of (.+?), published (.+?), again", send(c, cutoff=day).json()["message"])
        return found and found.groups()

    # Two of one day are told apart by when they were published, as in the list on the page.
    at = timezone.localtime(third.published_at)
    assert named("2026-12-05") == ("3 Dec 2026", f"{at.day} {at:%b %Y, %H:%M}")
    assert named("2026-12-03")[0] == "3 Dec 2026" and named("2026-12-02")[0] == "1 Dec 2026"
    assert named("2026-11-30") is None
    monkeypatch.setattr(jobs, "PUBLICATIONS_KEPT", 1)  # the page lists only the last two now
    assert named("2026-12-05")[0] == "3 Dec 2026" and named("2026-12-02") is None


def test_t073_the_newest_plan_is_the_one_published_last_and_not_the_one_of_the_latest_day():
    """After going back an earlier day can be published later than a later one."""
    c = person()
    first = publish(c, more(1), cutoff="2026-11-20")
    publish(c, more(2), cutoff="2026-11-28")
    post(c, f"/api/plans/{first.pk}/use", revision=2)
    publish(c, more(3), cutoff="2026-11-22")
    publish(c, more(4), cutoff="2026-12-10")
    assert "first use the plan of 22 Nov 2026" in send(c, cutoff="2026-12-05").json()["message"]


@pytest.mark.parametrize(
    ("wrong", "asked"),
    [([FIVE | NEW], True), ([more(4), FOUR], False), ([more(4) | NEW, FOUR], True)],
    ids=["a new classification", "the plan before has the same wrong day", "both"],
)
def test_t073_a_day_that_is_too_late_is_put_right_by_the_two_steps_of_the_message(wrong, asked):
    c = person()
    right = FIVE | NEW if asked else FIVE
    publish(c, right, cutoff="2026-12-01")
    wanted = figures(c)
    Site.objects.update(active=None, revision=0)
    Batch.objects.all().delete()

    back = publish(c, more(1), cutoff="2026-11-28")
    for files in wrong:
        publish(c, files, cutoff="2026-12-10")
    assert figures(c) != wanted
    said = send(c, FOUR, cutoff="2026-12-01").json()["message"]
    assert "first use the plan of 28 Nov 2026" in said and ("classification" in said) == asked
    assert post(c, f"/api/plans/{back.pk}/use", revision=Site.objects.get().revision).status_code == 200
    batch = publish(c, FOUR | NEW if asked else FOUR, cutoff="2026-12-01")
    assert Site.objects.get().active_id == batch.pk and figures(c) == wanted
