"""Notices (T124, R063): one for each person whom it concerns, none for whoever did it, read once for every device, and
gone after 90 days with nothing else."""

import ast
from datetime import timedelta
from pathlib import Path

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from planning import jobs
from planning.models import Event, Site, User
from team import bell, changed, turns
from team.models import Notice, Task, TaskLine, Turn
from tests.make import day, order_row, receipt_row, stock_row
from tests.test_accounts import as_is, chief, made, refused
from tests.test_left_out import back, exclude
from tests.test_server import fresh, post, publish  # noqa: F401
from tests.test_tasks import do, done, give, sent, some_plan, someone

pytestmark = pytest.mark.django_db
BACKEND = Path(__file__).resolve().parent.parent


def told(c, **asked):
    return done(c.get("/api/notices", asked))


def kinds(c):
    return [(r["kind"], r["by"]["fullName"]) for r in told(c)["rows"]]


def minute(c):
    return done(c.get("/api/revision", {"team": 1}))["tasks"]


@pytest.fixture
def three():
    """Ann gives, Omar has it, Lena is told nothing until something comes to her."""
    return someone("ann"), someone("omar"), someone("lena")


# ------------------------------------------------------------ one for each whom it concerns


def test_t124_a_task_given_handed_over_and_taken(three):
    (a, _), (b, omar), (c, lena) = three
    t = give(a, omar, "Ask for the drawing", due="2026-12-28")
    assert (kinds(a), kinds(b), kinds(c)) == ([], [("given", "Ann")], [])
    row = told(b)["rows"][0]
    assert row["task"] == {"id": t["id"], "title": "Ask for the drawing"} and row["of"] == {"due": "2026-12-28"}
    assert row["read"] is False and minute(b)["unread"] == 1
    # Who hands over what they had was told nothing of it: they did it.
    done(do(b, t, "hand", who=lena))
    assert (kinds(a), kinds(b), kinds(c)) == ([], [("given", "Ann")], [("handed", "Omar")])


def test_t124_whoever_loses_a_task_to_another_hears_who_has_it():
    s = chief()
    (_, omar), (_, lena) = someone("omar"), someone("lena")
    t = give(s, omar)
    done(do(s, t, "hand", who=lena))
    row = Notice.objects.get(kind="taken")
    assert row.to_id == omar and row.detail["to"] == lena
    assert Notice.objects.filter(kind="handed").values_list("to", flat=True).get() == lena
    assert not Notice.objects.filter(to__username="chief").exists()


def test_t124_nobody_hears_of_what_they_did_themselves(three):
    (a, ann), _, _ = three
    t = give(a, ann)
    done(do(a, t, "say", words="Asked."))
    done(do(a, t, "done"))
    assert not Notice.objects.exists()


def test_t124_words_reach_who_has_the_task_and_who_gave_it(three):
    (a, _), (b, omar), (c, _) = three
    t = give(a, omar)
    done(do(b, t, "say", words="They send it\n\non Sunday."))
    assert kinds(a) == [("said", "Omar")] and told(a)["rows"][0]["of"] == {"words": "They send it on Sunday."}
    done(do(c, t, "say", words="w" * 900))
    assert kinds(a)[0] == kinds(b)[0] == ("said", "Lena") and len(told(b)["rows"][0]["of"]["words"]) == 200
    assert kinds(c) == []
    # Gave it to oneself: one notice, not two.
    mine = give(c, User.objects.get(username="lena").pk)
    done(do(a, mine, "say", words="Good."))
    assert kinds(c) == [("said", "Ann")]


def test_t124_a_completed_task_tells_who_gave_it_and_who_had_it():
    s = chief()
    (a, _), (_, omar) = someone("ann"), someone("omar")
    t = give(a, omar)
    done(do(s, t, "done"))
    assert sorted(Notice.objects.filter(kind="done").values_list("to__username", flat=True)) == ["ann", "omar"]


def test_t124_a_press_that_comes_twice_and_a_refusal_tell_nobody_again(three):
    (a, _), (b, omar), _ = three
    key = "6f0f8a52-6c0b-4d7e-9c55-3a4f1f3b7a10"
    t = give(a, omar, key=key)
    assert give(a, omar, key=key)["id"] == t["id"]
    other = "6f0f8a52-6c0b-4d7e-9c55-3a4f1f3b7a11"
    for _ in range(2):
        done(do(b, t, "say", words="Once", key=other))
    refused(do(a, t | {"version": 9}, "hand", who=omar), 409, "changed")
    assert (kinds(b), kinds(a)) == ([("given", "Ann")], [("said", "Omar")])


def test_t124_rights_that_were_changed_are_told_and_a_department_is_not():
    s = chief()
    rana, _ = made(s, "rana")
    row = done(post(s, f"/api/accounts/{rana['id']}", **as_is(rana, department="Store")))["account"]
    assert not Notice.objects.exists()
    done(post(s, f"/api/accounts/{rana['id']}", **as_is(row, given=["export"])))
    n = Notice.objects.get()
    assert (n.to_id, n.kind, n.detail["role"], n.detail["given"]) == (rana["id"], "rights", "viewer", ["export"])
    User.objects.filter(pk=rana["id"]).update(must_change=False)
    me = Client(headers={"host": "localhost"})
    me.force_login(User.objects.get(pk=rana["id"]))
    of = told(me)["rows"][0]["of"]
    assert of["role"] == "Viewer" and len(of["given"]) == 1 and "export" not in of["given"]


def test_t124_an_account_that_closes_hands_its_tasks_over_in_one_step_and_each_is_told():
    s = chief()
    omar, _ = made(s, "omar")
    lena, _ = made(s, "lena")
    for title in ("One", "Two"):
        give(s, omar["id"], title)
    now = next(x for x in done(s.get("/api/accounts"))["accounts"] if x["id"] == omar["id"])
    done(post(s, f"/api/accounts/{omar['id']}/close", version=now["version"], handTo=lena["id"]))
    rows = Notice.objects.filter(to_id=lena["id"]).values_list("kind", "task__title")
    assert sorted(rows) == [("handed", "One"), ("handed", "Two")]


# ------------------------------------------------------------ another plan


def about(kind, key):
    return {"kind": kind, "key": key}


def covered():
    """`some_plan`, and what the second order lacks lies in the store."""
    stock = [stock_row("RM-01", 9), stock_row("RM-02", 9, 0), stock_row("IDLE", 3)]
    return some_plan(stock=stock, receipts=[receipt_row("IN/2", day(20), 1, code="RM-01")])


def test_t124_three_tasks_one_of_them_about_an_order_that_is_now_ready_give_one_notice_that_names_it():
    s = chief()
    first = publish(s, some_plan())
    (b, omar), (c, lena) = someone("omar"), someone("lena")
    short = give(s, omar, "Why does it wait?", about=about("order", "P/MO/00002"))
    give(s, omar, "Build it", about=about("order", "P/MO/00001"))
    give(s, omar, "Order labels")
    give(s, lena, "Build it too", about=about("order", "P/MO/00001"))
    Notice.objects.all().delete()
    publish(s, covered())
    n = Notice.objects.get()
    assert n.to_id == omar and n.task_id == short["id"]
    row = told(b)["rows"][0]
    assert (row["kind"], row["by"]["fullName"], row["task"]["id"]) == ("plan", s_name(), short["id"])
    assert row["of"] == {
        "did": "published",
        "cutoff": "2026-12-01",
        "tasks": 1,
        "things": [{"kind": "order", "label": "P/MO/00002", "now": "ready"}],
        "more": 0,
    }
    assert told(c)["rows"] == []
    # Brought back: it waits again, and that is told as well.
    done(post(s, f"/api/plans/{first.pk}/use", revision=Site.objects.get().revision))
    of = told(b)["rows"][0]["of"]
    assert (of["did"], of["things"][0]["now"]) == ("used_again", "data") and Notice.objects.count() == 2


def s_name():
    return User.objects.get(username="chief").shown


def test_t124_materials_suppliers_and_deliveries_and_what_is_gone():
    s = chief()
    publish(s, some_plan())
    b, omar = someone("omar")
    for kind, key in (
        ("material", "RM-02|KG"), ("supplier", "supplier:Hexley Gauges"), ("supplier", "po:PO-1"), ("delivery", "IN/1|RM-02|KG"),
        ("order", "P/MO/00001"), ("material", "IDLE|KG"), ("report", "readiness"),
    ):  # fmt: skip
        give(s, omar, f"About {key}", about=about(kind, key))
    Notice.objects.all().delete()
    # The order of RM-02 is gone, and the delivery has another day.
    later = receipt_row("IN/1", day(28), 4, code="RM-02") | {"Contact": "Hexley Gauges", "Source Document": "PO-1"}
    publish(s, some_plan(receipts=[later]))
    row = told(b)["rows"][0]
    assert (row["of"]["tasks"], len(row["of"]["things"]), row["of"]["more"], row["task"]) == (4, 3, 1, None)
    now = {(t["kind"], t["label"]): t["now"] for t in row["of"]["things"]}
    assert now[("supplier", "Hexley Gauges")] == "on_time" and ("order", "P/MO/00001") not in now
    publish(s, some_plan(receipts=[later], orders=[order_row("P/MO/00002", day(22), 5, code="RM-02", so="S-2")]))
    row = told(b)["rows"][0]
    assert row["of"]["things"] == [{"kind": "order", "label": "P/MO/00001", "now": "gone"}]
    assert Notice.objects.count() == 2


def test_t124_a_plan_that_says_the_same_tells_nobody_and_neither_does_the_first():
    s = chief()
    _, omar = someone("omar")
    give(s, omar, "Before there was a plan")
    Notice.objects.all().delete()
    publish(s, some_plan())
    give(s, omar, about=about("order", "P/MO/00002"))
    mine = give(s, User.objects.get(username="chief").pk, about=about("order", "P/MO/00002"))
    done(do(s, mine, "say", words="Mine"))
    Notice.objects.all().delete()
    more = [stock_row("RM-01", 10), stock_row("RM-02", 1, 4), stock_row("IDLE", 3)]
    publish(s, some_plan(stock=more))
    assert not Notice.objects.exists()
    publish(s, covered())
    assert Notice.objects.get().to_id == omar  # who published has such a task too, and knows


def test_t124_r042_a_notice_counts_no_task_about_an_excluded_material():
    s = chief()
    publish(s, some_plan())
    b, omar = someone("omar")
    for title, about_ in (("One", "RM-02|KG"), ("Two", "RM-02|KG"), ("Three", None)):
        give(s, omar, title, about=about("material", about_) if about_ else about("order", "P/MO/00002"))
    publish(s, covered())
    of = lambda: {k: told(b)["rows"][0]["of"][k] for k in ("tasks", "more", "things")}  # noqa: E731
    order_ = {"kind": "order", "label": "P/MO/00002", "now": "ready"}
    then = of()
    assert (then["tasks"], then["more"], len(then["things"])) == (3, 0, 2) and order_ in then["things"]
    exclude(s, ("RM-02", "KG"))
    assert of() == {"tasks": 1, "more": 0, "things": [order_]}
    r = post(s, "/api/tasks", **sent(omar, about=about("material", "RM-02|KG")))
    assert r.status_code == 404 and not Task.objects.filter(title="Ask for the drawing").exists()
    back(s, ("RM-02", "KG"))
    assert of() == then
    # One that the version before wrote: the first things alone, without how many tasks speak of each.
    n = Notice.objects.get(kind="plan")
    things = [{k: x[k] for k in ("kind", "label", "now")} for x in n.detail["things"]]
    Notice.objects.filter(pk=n.pk).update(detail=n.detail | {"things": things, "tasks": 6, "more": 2})
    exclude(s, ("RM-02", "KG"))
    assert of() == {"tasks": 5, "more": 2, "things": [order_]}


def test_t124_many_tasks_about_things_ask_no_more_than_one():
    s = chief()
    publish(s, some_plan())
    _, omar = someone("omar")
    first = Site.objects.get().active

    def asked():
        with CaptureQueriesContext(connection) as q:
            compared(first)
        return len(q)

    give(s, omar, about=about("order", "P/MO/00002"))
    publish(s, covered())
    one = asked()
    for _ in range(5):
        give(s, omar, about=about("order", "P/MO/00002"))
    assert asked() == one


def compared(before):
    changed.tell(User.objects.get(username="chief"), "published", before, Site.objects.get().active, timezone.now())


# ------------------------------------------------------------ read, once for every device


def test_t124_read_on_the_desk_is_read_on_the_phone(three):
    (a, _), (desk, omar), _ = three
    phone = Client(headers={"host": "localhost"})
    phone.force_login(User.objects.get(pk=omar))
    for i in range(3):
        give(a, omar, f"Task {i}")
    was = minute(phone)
    assert was["unread"] == 3
    give(a, omar, "Came meanwhile")
    # Only what the person has seen: the one that came meanwhile stays.
    assert done(post(desk, "/api/notices/read", until=was["newest"]))["unread"] == 1
    assert minute(phone)["unread"] == 1 and [r["read"] for r in told(phone)["rows"]] == [False, True, True, True]
    seen = Notice.objects.order_by("pk").first().seen_at
    newest = told(desk)["newest"]
    assert done(post(desk, "/api/notices/read", one=newest)) == {"unread": 0, "newest": None}
    done(post(desk, "/api/notices/read", until=newest))
    assert Notice.objects.order_by("pk").first().seen_at == seen


def test_t124_nobody_reads_or_marks_those_of_another(three):
    (a, _), (b, omar), (c, _) = three
    give(a, omar)
    n = Notice.objects.get()
    for asked in ({"until": n.pk}, {"one": n.pk}):
        assert done(post(c, "/api/notices/read", **asked))["unread"] == 0
    assert told(c)["rows"] == [] and minute(b)["unread"] == 1


@pytest.mark.parametrize(
    "sent", [{}, {"until": "3"}, {"until": True}, {"until": 0}, {"until": 3, "one": 3}, {"one": None}]
)
def test_t124_what_cannot_be_read_marks_nothing(three, sent):
    (a, _), (b, omar), _ = three
    give(a, omar)
    refused(post(b, "/api/notices/read", **sent), 400, "bad_request")
    refused(b.get("/api/notices", {"before": "x"}), 400, "bad_request")
    assert minute(b)["unread"] == 1


def test_t124_page_after_page_has_each_notice_once(three, monkeypatch):
    (a, _), (b, omar), _ = three
    monkeypatch.setattr(bell, "PAGE", 2)
    for i in range(5):
        give(a, omar, f"Task {i}")
    seen, before = [], None
    while True:
        page = told(b, **({"before": before} if before else {}))
        seen += [r["task"]["title"] for r in page["rows"]]
        if not (before := page["next"]):
            break
    assert seen == [f"Task {i}" for i in (4, 3, 2, 1, 0)]


# ------------------------------------------------------------ what it costs, and when it goes


def many(omar, ann, n=10_000):
    now = timezone.now()
    Notice.objects.bulk_create(
        Notice(to_id=omar, kind="said", at=now, seen_at=None if i % 100 == 0 else now, detail={"by": ann, "words": "x"})
        for i in range(n)
    )


def test_what_only_a_later_version_knows_is_left_out_when_that_one_was_taken_back(three):
    (_, ann), (b, omar), _ = three
    for kind, detail in (("said_by_a_later_one", {}), ("rights", {"role": "viewer", "given": ["export", "later"]})):
        Notice.objects.create(to_id=omar, kind=kind, at=timezone.now(), detail={"by": ann} | detail)
    [row] = told(b)["rows"]
    assert row["kind"] == "rights" and row["of"]["given"] == ["Take Excel files"]
    assert minute(b)["unread"] == 1


def test_t124_ten_thousand_notices_do_not_slow_the_question_of_the_minute(three):
    (a, ann), (b, omar), _ = three
    give(a, omar)
    with CaptureQueriesContext(connection) as few:
        minute(b)
    many(omar, ann)
    with connection.cursor() as c:
        c.execute("ANALYZE team_notice")
    with CaptureQueriesContext(connection) as lots:
        assert minute(b)["unread"] == 101
    assert len(lots) == len(few)
    asked = next(q["sql"] for q in lots if "team_notice" in q["sql"])
    with connection.cursor() as c:
        c.execute(f"EXPLAIN (ANALYZE, FORMAT JSON) {asked}")
        found = c.fetchone()[0]
    assert "notice_unread" in str(found) and found[0]["Execution Time"] < 20, found
    with CaptureQueriesContext(connection) as listing:
        assert len(told(b)["rows"]) == bell.PAGE
    assert len(listing) <= 10  # who asks and their rights are four of them, and two are what is excluded


def test_t124_after_90_days_a_notice_is_gone_and_nothing_else_with_it(three):
    (a, _), (b, omar), _ = three
    t = give(a, omar, "Old")
    done(do(b, t, "say", words="Words"))
    give(a, omar, "New")
    old = Notice.objects.filter(task=t["id"])
    old.update(at=timezone.now() - timedelta(days=90, minutes=1))
    kept = [m.objects.count() for m in (Task, Turn, TaskLine, Event, User)]
    jobs.clean_up()
    assert [r["task"]["title"] for r in told(b)["rows"]] == ["New"] and kinds(a) == []
    assert [m.objects.count() for m in (Task, Turn, TaskLine, Event, User)] == kept
    # Unread or read: the time alone decides. A day before, it is still there.
    Notice.objects.update(at=timezone.now() - timedelta(days=89))
    jobs.clean_up()
    assert Notice.objects.count() == 1


def test_t124_a_notice_stands_or_falls_with_what_it_speaks_of(three, monkeypatch):
    (a, _), (_, omar), (_, lena) = three
    s = chief()
    t = give(a, omar)

    def broken(*_, **__):
        raise RuntimeError

    monkeypatch.setattr(turns, "note", broken)
    assert do(s, t, "hand", who=lena).status_code == 500
    assert Notice.objects.filter(kind__in=("handed", "taken")).count() == 0
    assert Turn.objects.get(until=None).person_id == omar


def test_t124_the_notices_know_nothing_of_the_calculation():
    for file in ("notices.py", "bell.py", "changed.py"):
        tree = ast.parse((BACKEND / "team" / file).read_text(encoding="utf-8"))
        names = [n.module or "" for n in ast.walk(tree) if isinstance(n, ast.ImportFrom)]
        assert not [n for n in names if n.split(".")[0] == "engine"], file
