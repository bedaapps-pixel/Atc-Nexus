"""What stands otherwise than in the plan before (R071), what somebody follows (R072), and the notes of the team (R073):
asked at the address, as somebody without the page would."""

import io
import uuid
from datetime import timedelta

import openpyxl
import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from ai import changes as assistant
from ai.query import Source
from ai.tables import _sheet
from engine.model import Status
from planning import changes, store
from planning.models import Batch, Event, Excluded, Order, Site, User
from team import follows, remarks, things
from team.models import Follow, Notice, Remark
from tests.make import day, order_row, receipt_row, stock_row
from tests.test_accounts import at_once, chief, refused
from tests.test_left_out import back, exclude
from tests.test_notices import covered, told
from tests.test_server import fresh, post, publish  # noqa: F401
from tests.test_tasks import done, some_plan, someone

pytestmark = pytest.mark.django_db
ONE, TWO = "P/MO/00001", "P/MO/00002"
WIRE, CORE = "RM-01|KG", "RM-02|KG"


def marks(c, kind="order", **asked):
    return done(c.get("/api/marks", {"kind": kind, "revision": Site.objects.get().revision} | asked))


def acts(what):
    return Event.objects.filter(what=what, result=Event.Result.DONE)


def star(c, *keys, kind="order", on=True):
    return post(c, "/api/follow", kind=kind, keys=[*keys], on=on)


def write(c, key=TWO, words="Called the supplier, answers on Sunday", kind="order", press=None):
    return post(c, "/api/remarks", about={"kind": kind, "key": key}, words=words, key=press or str(uuid.uuid4()))


def notes(c, key=TWO, kind="order"):
    return done(c.get("/api/remarks", {"kind": kind, "key": key}))["notes"]


# ------------------------------------------------------------ what stands otherwise


def test_r071_the_first_plan_marks_nothing_and_says_why():
    s = chief()
    publish(s, some_plan())
    of = marks(s)
    assert (of["changed"], of["than"], of["why"]) == ({}, None, "none")
    assert set(of["counts"].values()) == {0}


def test_r071_a_state_that_changed_says_what_it_was_and_what_it_is():
    s = chief()
    first = publish(s, some_plan())
    publish(s, covered())
    of = marks(s)
    assert of["than"]["cutoff"] == first.cutoff.isoformat() and of["why"] is None
    assert {k: (x["what"], x["before"]["state"], x["now"]["state"]) for k, x in of["changed"].items()} == {
        TWO: ("better", "data", "ready")
    }
    assert of["counts"] == {"better": 1, "worse": 0, "new": 0, "gone": 0, "other": 0}
    of = marks(s, "material")
    assert {k: (x["what"], x["before"]["state"], x["now"]["state"]) for k, x in of["changed"].items()} == {
        CORE: ("better", "wait", "enough")
    }
    # Back to the plan before: what was better is worse now, held against the plan that was in use last.
    done(post(s, f"/api/plans/{first.pk}/use", revision=Site.objects.get().revision))
    assert marks(s)["changed"][TWO]["what"] == "worse" and marks(s, "material")["changed"][CORE]["what"] == "worse"


def test_r071_new_gone_and_another_day():
    s = chief()
    publish(s, some_plan())
    orders = [order_row(ONE, day(21), 5, code="RM-01", so="S-1"), order_row("P/MO/00003", day(23), 1, code="RM-03")]
    publish(s, some_plan(orders=orders, stock=[stock_row("RM-01", 9), stock_row("RM-03", 0)]))
    of = marks(s)
    assert {k: x["what"] for k, x in of["changed"].items()} == {ONE: "other", "P/MO/00003": "new"}
    assert [of["changed"][ONE][k]["start"] for k in ("before", "now")] == ["2026-12-20", "2026-12-21"]
    assert (of["counts"]["gone"], of["counts"]["new"], of["counts"]["other"]) == (1, 1, 1)
    of = marks(s, "material")
    assert {k: x["what"] for k, x in of["changed"].items()} == {"RM-03|KG": "new", CORE: "better"}
    assert of["changed"][CORE]["now"]["state"] == "idle" and of["counts"]["gone"] == 1  # it is on its way for nobody


def test_r071_the_day_of_all_material_of_an_order_that_can_start_says_nothing():
    s = chief()
    publish(s, some_plan())
    publish(s, some_plan(), cutoff=day(2))
    assert Order.objects.filter(ref=ONE, status=Status.READY).values_list("ready", flat=True).distinct().count() == 2
    assert ONE not in marks(s)["changed"]


def test_r071_every_state_of_an_order_is_worse_than_the_one_after_it():
    turn = [changes.Stand(x.value) for x in Status]
    for i, was in enumerate(turn):
        for j, now in enumerate(turn):
            # The last two: it can start today, and it waits for no raw material at all.
            alike = i == j or min(i, j) == len(turn) - 2
            want = changes.OTHER if alike else changes.BETTER if j > i else changes.WORSE
            assert changes._of_order(was, now) == want


@pytest.mark.parametrize(
    ("was", "now", "want"),
    [
        ("short", "wait", "better"),
        ("enough", "short", "worse"),
        ("check", "enough", "better"),
        ("idle", "short", "worse"),  # orders ask for it now, and it is not there
        ("short", "idle", "better"),
        ("idle", "enough", "other"),
    ],
)
def test_r071_a_material_that_nobody_asks_for_lacks_nothing_either(was, now, want):
    assert changes._of_material(changes.Stand(was), changes.Stand(now)) == want


def test_r071_a_material_that_orders_begin_or_cease_to_ask_for_says_the_same_everywhere():
    """The mark, the page Following and the notice of one star."""
    s = chief()
    idle = [stock_row("RM-01", 9), stock_row("RM-03", 2)]
    with_it = [order_row(ONE, day(20), 5, code="RM-01"), order_row(TWO, day(23), 7, code="RM-03")]
    publish(s, some_plan(orders=with_it[:1], stock=idle))
    done(star(s, "RM-03|KG", kind="material"))

    def said():
        (row,) = done(s.get("/api/following"))["materials"]
        of = marks(s, "material")
        assert row["change"] == of["changed"]["RM-03|KG"]
        (notice, *_) = done(s.get("/api/notices"))["rows"]
        (thing,) = notice["of"]["followed"]
        assert [thing["before"], thing["now"]] == [row["change"][k]["state"] for k in ("before", "now")]
        return row["change"]["what"], thing["before"], thing["now"], of["counts"]["gone"]

    publish(s, some_plan(orders=with_it, stock=idle))
    assert said() == ("worse", "idle", "short", 0)
    short = [x["n"] for x in done(s.get("/api/shortages"))["rows"]]
    plan = Site.objects.get().active
    (row,) = (x for x in assistant.materials(Source(plan, 6, 0), _sheet) if x["code"] == "RM-03")
    assert (row["what"], row["before"], row["now"]) == ("Worse", "No open order asks for it", "Runs short")
    for path in ("materials", "shortages"):
        _, rows = sheet(s, path, rows=short)
        assert {x["Material Code"]: x["State Before"] for x in rows}["RM-03"] == "No open order asks for it"
    publish(s, some_plan(orders=with_it[:1], stock=idle))
    assert said() == ("better", "short", "idle", 1)  # it has left the list of what orders ask for
    (row,) = (x for x in assistant.materials(Source(Site.objects.get().active, 6, 0), _sheet) if x["code"] == "RM-03")
    assert (row["what"], row["now"]) == ("Better", "No open order asks for it")


def test_r071_a_new_code_that_nobody_asks_for_is_not_counted_as_gone():
    s = chief()
    publish(s, some_plan())
    publish(s, some_plan(stock=[stock_row("RM-01", 9), stock_row("RM-02", 1, 4), stock_row("RM-08", 3)]))
    of = marks(s, "material")
    assert of["changed"]["RM-08|KG"]["what"] == "new"
    assert (of["counts"]["gone"], of["counts"]["new"]) == (0, 0)  # no list of what orders ask for has it


def test_r071_nothing_is_marked_while_one_of_the_two_plans_is_worked_out():
    s = chief()
    first = publish(s, some_plan())
    publish(s, covered())
    Batch.objects.filter(pk=first.pk).update(rules=0)
    of = marks(s)
    assert (of["changed"], of["why"]) == ({}, "pending")
    Batch.objects.filter(pk=first.pk).update(rules=-1)
    assert marks(s)["why"] == "never"


def test_r071_a_change_of_the_list_of_excluded_materials_marks_nothing():
    """Both plans are judged with the list as it is now, so an order that waits for less is not better by the files."""
    s = chief()
    publish(s, some_plan())
    publish(s, some_plan(), cutoff=day(2))
    exclude(s, ("RM-02", "KG"), worker=False)
    assert marks(s)["why"] == "pending" and marks(s)["changed"] == {}
    back(s, ("RM-02", "KG"))
    exclude(s, ("RM-02", "KG"))
    assert (marks(s)["why"], marks(s)["changed"], marks(s, "material")["changed"]) == (None, {}, {})


def test_r071_other_periods_are_not_compared_and_the_marks_of_a_person_stay():
    s = chief()
    publish(s, some_plan())
    publish(s, covered())
    done(star(s, CORE, kind="material"))
    of = marks(s, "material", months=0)
    assert (of["changed"], of["why"], of["follows"]) == ({}, "period", [CORE])


def test_r071_the_materials_of_the_plan_in_use_stay_in_memory():
    s = chief()
    publish(s, some_plan())
    publish(s, covered())
    site = Site.objects.get()
    for months in (6, 12):
        store.lines(site.active_id, months)
    was = store._lines.cache_info()
    marks(s, "material", months=12)
    assert store._lines.cache_info().misses == was.misses
    with CaptureQueriesContext(connection) as q:
        marks(s, "material", months=12)
    assert not any('"planning_material"."months"' in x["sql"] for x in q)


def test_r071_what_cannot_be_read_and_another_plan_are_refused():
    s = chief()
    publish(s, some_plan())
    refused(s.get("/api/marks", {"kind": "supplier"}), 400, "bad_request")
    refused(s.get("/api/marks", {"kind": "order", "months": 99}), 400, "bad_request")
    refused(s.get("/api/marks", {"kind": "order", "revision": 99}), 409, "stale")


# ------------------------------------------------------------ what somebody follows


def test_r072_a_star_is_of_one_person_and_said_twice_is_once():
    s = chief()
    publish(s, some_plan())
    b, _ = someone("omar")
    assert done(star(s, TWO))["follows"] == [TWO]
    assert done(star(s, ONE, TWO))["follows"] == [ONE, TWO]
    assert marks(s)["follows"] == [ONE, TWO] and marks(b)["follows"] == []
    assert done(star(s, ONE, on=False))["follows"] == [TWO]
    assert done(star(s, ONE, on=False))["follows"] == [TWO]
    assert not Event.objects.filter(what__contains="follow").exists()


@pytest.mark.parametrize(
    "sent",
    [
        {"kind": "supplier", "keys": [ONE], "on": True}, {"kind": "order", "keys": ONE, "on": True},
        {"kind": "order", "keys": [], "on": True}, {"kind": "order", "keys": [7], "on": True},
        {"kind": "order", "keys": [""], "on": True}, {"kind": "order", "keys": [ONE], "on": 1},
        {"kind": "order", "keys": ["x" * 401], "on": True}, {"kind": ["order"], "keys": [ONE], "on": True},
    ],
)  # fmt: skip
def test_r072_what_cannot_be_read_follows_nothing(sent):
    s = chief()
    publish(s, some_plan())
    refused(post(s, "/api/follow", **sent), 400, "bad_request")
    assert not Follow.objects.exists()


def test_r072_only_what_the_plan_has_and_no_more_than_the_most(monkeypatch):
    s = chief()
    refused(star(s, ONE), 404, "no_plan")
    publish(s, some_plan())
    refused(star(s, ONE, "P/MO/09999"), 404, "gone")
    assert not Follow.objects.exists()
    done(star(s, "IDLE|KG", kind="material"))  # in stock, and no open order asks for it
    monkeypatch.setattr(follows, "MOST", 2)
    refused(star(s, ONE, TWO), 409, "too_many")
    done(star(s, ONE))
    assert Follow.objects.count() == 2


@pytest.mark.django_db(transaction=True)
def test_r072_two_windows_at_once_keep_one_star_and_the_most(monkeypatch):
    Site.objects.get_or_create(pk=1)
    s = chief()
    publish(s, some_plan())
    monkeypatch.setattr(follows, "MOST", 1)
    me = User.objects.get(username="chief")

    def one(key):
        def do():
            try:
                follows.follow(me, "order", [key], True)
            except Exception as e:
                return type(e).__name__

        return do

    assert at_once(one(ONE), one(ONE), one(ONE)) == [None, None, None]
    assert Follow.objects.count() == 1
    Follow.objects.all().delete()
    assert sorted(map(str, at_once(one(ONE), one(TWO)))) == ["None", "Stop"]


def test_r072_another_plan_tells_whoever_follows_also_who_published_it():
    s = chief()
    publish(s, some_plan())
    (a, _), (b, _), (c, _) = someone("ann"), someone("omar"), someone("lena")
    done(star(s, TWO))
    done(star(a, TWO))
    done(star(a, CORE, kind="material"))
    done(star(b, ONE))
    publish(s, covered())
    assert sorted(Notice.objects.values_list("to__username", "kind")) == [("ann", "followed"), ("chief", "followed")]
    of = told(a)["rows"][0]["of"]
    assert (of["did"], of["cutoff"], of["others"]) == ("published", "2026-12-01", 0)
    assert (of["things"], of["tasks"], of["more"]) == ([], 0, 0)  # for a page from before this version
    assert of["followed"][0] == {"kind": "material", "label": "RM-02", "before": "wait", "now": "enough"}
    assert of["followed"][1] == {
        "kind": "order", "label": TWO, "before": "data", "now": "ready",
    }  # fmt: skip
    assert told(s)["unread"] == 1 and told(b)["rows"] == [] == told(c)["rows"]


def test_r072_another_start_and_what_is_gone_are_told_the_worst_first():
    s = chief()
    publish(s, some_plan())
    done(star(s, ONE, TWO))
    publish(s, some_plan(orders=[order_row(ONE, day(21), 5, code="RM-01", so="S-1")]))
    of = told(s)["rows"][0]["of"]
    assert [(x["label"], x["now"]) for x in of["followed"]] == [(TWO, ""), (ONE, "ready")]
    assert of["followed"][1]["start"] == ["2026-12-20", "2026-12-21"] and "ready" not in of["followed"][1]


def test_r072_the_same_plan_again_and_a_star_that_was_taken_off_tell_nobody():
    s = chief()
    publish(s, some_plan())
    done(star(s, ONE, TWO))
    publish(s, some_plan(), cutoff=day(2))
    assert not Notice.objects.exists()
    done(star(s, TWO, on=False))
    publish(s, covered(), cutoff=day(2))
    assert not Notice.objects.exists()


def test_r072_nobody_hears_of_a_change_that_the_files_did_not_make():
    """The list of excluded materials changed, and the plan in use is not judged with it yet."""
    s = chief()
    publish(s, some_plan())
    done(star(s, ONE, TWO))
    exclude(s, ("RM-02", "KG"), worker=False)
    publish(s, some_plan(), cutoff=day(2))
    assert not Notice.objects.exists()


def test_r072_many_that_follow_ask_no_more_than_one():
    from team import changed

    s = chief()
    first = publish(s, some_plan())
    done(star(s, TWO))
    publish(s, covered())
    me, now = User.objects.get(username="chief"), Site.objects.select_related("active").get().active

    def asked():
        with CaptureQueriesContext(connection) as q:
            changed.tell(me, "published", first, now, timezone.now())
        return sum(not x["sql"].startswith(("INSERT", "SAVEPOINT", "RELEASE")) for x in q)

    one = asked()
    for name in ("ann", "omar", "lena"):
        done(star(someone(name)[0], ONE, TWO))
    assert asked() == one


def test_r072_the_page_has_each_with_its_row_and_what_changed():
    s = chief()
    publish(s, some_plan())
    done(star(s, ONE, TWO))
    done(star(s, CORE, "IDLE|KG", kind="material"))
    done(write(s, CORE, "Ask for a certificate", kind="material"))
    publish(s, covered())
    of = done(s.get("/api/following", {"revision": Site.objects.get().revision}))
    rows = {x["key"]: x for x in of["orders"]}
    listed = {x["ref"]: x for x in done(s.get("/api/orders", {"months": 12}))["rows"]}
    assert {k: x["row"] for k, x in rows.items()} == listed
    assert rows[TWO]["change"]["what"] == "better" and rows[ONE]["change"] is None
    rows = {x["key"]: x for x in of["materials"]}
    assert rows[CORE]["row"]["conditions"] == ["enough"] and rows["IDLE|KG"]["row"]["conditions"] == []
    assert rows[CORE]["change"]["before"]["state"] == "wait"
    assert marks(s, "material")["notes"][CORE]["words"] == "Ask for a certificate"
    # One that no plan has any more stays on the page until its star is taken off.
    publish(s, some_plan(orders=[order_row(TWO, day(22), 5, code="RM-02")]))
    of = done(s.get("/api/following"))
    assert {x["key"]: x["row"] is None for x in of["orders"]} == {ONE: True, TWO: False}
    assert next(x for x in of["orders"] if x["key"] == ONE)["change"]["what"] == "gone"
    assert done(star(s, ONE, on=False))["follows"] == [TWO]


# ------------------------------------------------------------ the notes of the team


def test_r073_everybody_reads_a_note_and_a_viewer_writes_none():
    s = chief()
    publish(s, some_plan())
    (eng, _), (view, _) = someone("ann", engineer=True), someone("rana")
    done(write(eng))
    (row,) = notes(view)
    assert (row["words"], row["by"]["fullName"], row["mayTakeBack"]) == (
        "Called the supplier, answers on Sunday",
        "Ann",
        False,
    )
    assert marks(view)["notes"][TWO] | {"at": None} == {
        "count": 1, "words": row["words"], "by": "Ann", "at": None,
    }  # fmt: skip
    refused(write(view), 403, "not_allowed")
    refused(post(view, f"/api/remarks/{row['id']}/back"), 403, "not_allowed")
    line = acts("note_written").get()
    assert (line.who, line.target, line.ref) == ("ann", TWO, str(row["id"]))
    assert "supplier" not in str(line.detail) and Remark.objects.count() == 1


def test_r073_a_press_that_comes_twice_writes_one():
    s = chief()
    publish(s, some_plan())
    key = str(uuid.uuid4())
    assert len(done(write(s, press=key))["notes"]) == len(done(write(s, press=key))["notes"]) == 1
    refused(write(s, ONE, press=key), 400, "bad_request")
    assert Remark.objects.count() == 1 and acts("note_written").count() == 1


@pytest.mark.django_db(transaction=True)
def test_r073_two_presses_at_the_same_moment_write_one():
    Site.objects.get_or_create(pk=1)
    s = chief()
    publish(s, some_plan())
    me, key = User.objects.get(username="chief"), uuid.uuid4()
    at_once(*[lambda: remarks.write(me, "order", TWO, "Once", key)] * 4)
    assert Remark.objects.count() == 1 and acts("note_written").count() == 1


def test_r073_its_author_takes_it_back_or_a_super_admin_and_it_is_kept():
    s = chief()
    publish(s, some_plan())
    (a, _), (b, _) = someone("ann", engineer=True), someone("omar", engineer=True)
    first = done(write(a, words="First"))["notes"][0]["id"]
    second = done(write(a, words="Second"))["notes"][1]["id"]
    assert [x["words"] for x in notes(b)] == ["First", "Second"] and marks(b)["notes"][TWO]["words"] == "Second"
    refused(post(b, f"/api/remarks/{second}/back"), 403, "not_allowed")
    for _ in range(2):
        assert [x["words"] for x in done(post(a, f"/api/remarks/{second}/back"))["notes"]] == ["First"]
    assert acts("note_taken_back").count() == 1
    assert marks(b)["notes"][TWO]["count"] == 1
    assert done(post(s, f"/api/remarks/{first}/back"))["notes"] == [] and marks(b)["notes"] == {}
    assert Remark.objects.filter(taken_by__isnull=False).count() == 2
    refused(post(s, "/api/remarks/99999/back"), 404, "gone")


def test_r073_a_note_stays_from_plan_to_plan_and_no_plan_no_note():
    s = chief()
    refused(write(s), 404, "no_plan")
    publish(s, some_plan())
    done(write(s))
    publish(s, covered())
    assert len(notes(s)) == 1
    refused(write(s, "P/MO/09999"), 404, "gone")


@pytest.mark.parametrize(
    ("words", "code"),
    [("", "words"), (" . ", "words"), ("w" * 1001, "words"), (7, "bad_request"), ("a\0", "bad_request")],
)
def test_r073_what_is_no_note_is_not_written(words, code):
    s = chief()
    publish(s, some_plan())
    refused(write(s, words=words), 400, code)
    assert not Remark.objects.exists()


def test_r073_nobody_fills_what_everybody_reads(monkeypatch):
    s = chief()
    publish(s, some_plan())
    monkeypatch.setattr(remarks, "HOUR_MOST", 1)
    press = str(uuid.uuid4())
    done(write(s, press=press))
    refused(write(s), 429, "too_many")
    done(write(s, press=press))  # the same press again: its note stands
    Remark.objects.update(at=timezone.now() - timedelta(hours=2))
    done(write(s))


def test_r073_no_more_stand_at_one_thing_than_are_read_at_once(monkeypatch):
    s = chief()
    publish(s, some_plan())
    monkeypatch.setattr(remarks, "THING_MOST", 1)
    press = str(uuid.uuid4())
    (one,) = done(write(s, press=press))["notes"]
    assert len(done(write(s, press=press))["notes"]) == 1  # the same press again
    refused(write(s), 409, "too_many")
    done(write(s, ONE))
    done(post(s, f"/api/remarks/{one['id']}/back"))
    done(write(s))


@pytest.mark.django_db(transaction=True)
def test_r073_many_at_the_same_moment_do_not_get_round_the_most(monkeypatch):
    Site.objects.get_or_create(pk=1)
    s = chief()
    publish(s, some_plan())
    monkeypatch.setattr(remarks, "HOUR_MOST", 2)
    said = at_once(*[lambda: write(s).status_code] * 6)
    assert sorted(said) == [200, 200, 429, 429, 429, 429] and Remark.objects.count() == 2


def test_r072_r073_what_is_only_on_its_way_has_a_star_and_notes():
    """A late delivery of something that no order asks for and that the stock file does not name."""
    s = chief()
    publish(s, some_plan(receipts=[receipt_row("IN/7", day(3), 4, code="RM-09")]))
    done(star(s, "RM-09|KG", kind="material"))
    done(write(s, "RM-09|KG", kind="material"))
    (of,) = done(s.get("/api/following"))["materials"]
    assert (of["row"]["code"], of["row"]["onHand"], of["row"]["conditions"]) == ("RM-09", None, [])


# ------------------------------------------------------------ an excluded material


def test_r042_a_unit_with_a_line_in_it_hides_no_less():
    key = ("RM-05", "B|KG")
    s = chief()
    publish(s, some_plan(stock=[stock_row("RM-01", 9), stock_row("RM-05", 2, uom=key[1])]))
    done(star(s, "|".join(key), kind="material"))
    exclude(s, key, worker=False)
    assert marks(s, "material")["follows"] == []


def test_r071_r072_a_unit_with_a_line_in_it_is_followed_like_any_other():
    s = chief()
    with_it = [stock_row("RM-01", 9), stock_row("RM-02", 3), stock_row("RM-05", 2, uom="B|KG")]
    publish(s, some_plan(stock=with_it))
    done(star(s, "RM-05|B|KG", kind="material"))
    publish(s, some_plan(stock=with_it[:2]))
    (of,) = done(s.get("/api/following"))["materials"]
    assert of["change"]["what"] == "gone" and of["change"]["before"]["state"] == "idle"
    assert len(told(s)["rows"][0]["of"]["followed"]) == 1


def test_r042_a_delivery_in_another_unit_goes_with_its_code():
    """As in the calculation, once the plan is judged without it."""
    s = chief()
    publish(s, some_plan(receipts=[receipt_row("IN/7", day(3), 4, code="RM-02", uom="PCS")]))
    done(star(s, "RM-02|PCS", kind="material"))
    exclude(s, ("RM-02", "KG"))
    assert marks(s, "material")["follows"] == [] and done(s.get("/api/following"))["materials"] == []
    refused(star(s, "RM-02|PCS", kind="material"), 404, "gone")


def test_r073_says_whether_one_more_can_be_written():
    s = chief()
    publish(s, some_plan())
    has = lambda key: done(s.get("/api/remarks", {"kind": "order", "key": key}))["there"]  # noqa: E731
    assert has(TWO) is True and has("P/MO/00990") is False


def test_r042_an_excluded_material_has_no_mark_no_star_and_no_note():
    s = chief()
    publish(s, some_plan())
    done(star(s, CORE, WIRE, kind="material"))
    note = done(write(s, CORE, "Secret of the bolt", kind="material"))["notes"][0]["id"]
    publish(s, covered())
    assert CORE in marks(s, "material")["changed"] and len(told(s)["rows"][0]["of"]["followed"]) == 1
    exclude(s, ("RM-02", "KG"), worker=False)  # at once, before the plan is judged with it
    of = marks(s, "material")
    assert CORE not in str(of) and "Secret" not in str(of) and of["follows"] == [WIRE]
    assert notes(s, CORE, "material") == []
    refused(write(s, CORE, kind="material"), 404, "gone")
    refused(star(s, CORE, kind="material"), 404, "gone")
    refused(post(s, f"/api/remarks/{note}/back"), 404, "gone")
    assert told(s)["rows"][0]["of"]["followed"] == []
    back(s, ("RM-02", "KG"))
    assert marks(s, "material")["follows"] == [WIRE, CORE] and len(notes(s, CORE, "material")) == 1
    exclude(s, ("RM-02", "KG"))
    Notice.objects.all().delete()
    publish(s, some_plan(stock=[stock_row("RM-01", 9), stock_row("RM-02", 0, 4)]))
    assert CORE not in str([*Notice.objects.values_list("detail", flat=True)])
    assert [x["key"] for x in done(s.get("/api/following"))["materials"]] == [WIRE]
    assert Excluded.objects.count() == 1 and things.shown("order", [ONE]) == [ONE]


# ------------------------------------------------------------ the files


def sheet(c, path, **sent):
    r = post(c, f"/api/{path}.xlsx", revision=Site.objects.get().revision, months=6, shown="", **sent)
    assert r.status_code == 200, r.content
    rows = [*openpyxl.load_workbook(io.BytesIO(r.content))["Data"].values]
    return rows[0], [dict(zip(rows[0], x, strict=True)) for x in rows[1:]]


def test_r071_r073_the_files_say_it_too_and_only_where_there_is_something():
    s = chief()
    publish(s, some_plan())
    orders = lambda: [x["n"] for x in done(s.get("/api/orders"))["rows"]]  # noqa: E731
    materials = lambda: [x["n"] for x in done(s.get("/api/materials"))["rows"]]  # noqa: E731
    head, _ = sheet(s, "orders", rows=orders())
    assert not {"State Before", "Last Note"} & {*head}
    done(write(s))
    done(write(s, CORE, "Ask for a certificate", kind="material"))
    publish(s, covered())
    head, rows = sheet(s, "orders", rows=orders())
    (two,) = [x for x in rows if x["Order"] == TWO]
    since = "Since the Plan of 01 Dec 2026"
    assert (two[since], two["State"], two["State Before"], two["Note By"]) == (
        "Got better",
        "Ready Now",
        "Data Issue",
        "Chief",
    )
    assert two["Last Note"].startswith("Called") and head[-1] == "Note Of"
    assert {x["State Before"] for x in rows if x["Order"] != TWO} == {None}
    for path in ("materials", "shortages"):
        _, rows = sheet(s, path, rows=materials())
        (core,) = [x for x in rows if x["Material Code"] == "RM-02"]
        assert (core[since], core["State Before"]) == ("Got better", "Waits for a delivery")
        assert core["Last Note"] == "Ask for a certificate"
    head, _ = sheet(s, "materials", rows=materials(), by="week")
    assert since not in head and "Last Note" in head


def test_r071_a_delivery_that_comes_later_makes_an_order_worse():
    s = chief()
    lots = lambda d: [receipt_row("IN/1", day(d), 4, code="RM-02")]  # noqa: E731
    stock = [stock_row("RM-01", 9), stock_row("RM-02", 1, 4), stock_row("IDLE", 3)]
    publish(s, some_plan(stock=stock, receipts=lots(10)))
    publish(s, some_plan(stock=stock, receipts=lots(23)))
    of = marks(s)["changed"][TWO]
    assert of["what"] == "worse" and of["before"]["ready"] < of["now"]["ready"]
