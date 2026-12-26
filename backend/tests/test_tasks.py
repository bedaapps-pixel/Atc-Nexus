"""Tasks (T121): one person at a time, two clocks in days of Riyadh, a history that stays, and no figure of any page
that is another one afterwards. Everything is asked at the address, as somebody without the page would."""

import ast
import json
import uuid
from datetime import timedelta
from pathlib import Path

import pytest
from django.core.management import CommandError, call_command
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from planning.models import Event, Site, User
from planning.web import BETWEEN
from team import accounts, tasks
from team.models import Grant, Task, TaskLine, Turn
from tests.make import day, fixture, order_row, receipt_row, stock_row
from tests.test_accounts import as_is, at_once, chief, made, new, refused
from tests.test_rights import signed_in
from tests.test_server import fresh, more, post, publish  # noqa: F401
from tests.whole import said

pytestmark = pytest.mark.django_db
BACKEND = Path(__file__).resolve().parent.parent


def someone(name, *given, **kind):
    """Signed in, with their number."""
    c = signed_in(name, *given, first_name=name.title(), **kind)
    return c, User.objects.get(username=name).pk


def sent(to, title="Ask for the drawing", **other):
    return {"title": title, "words": "", "about": None, "who": to, "due": None, "key": str(uuid.uuid4())} | other


def give(c, who, *a, **k):
    r = post(c, "/api/tasks", **sent(who, *a, **k))
    assert r.status_code == 200, r.content
    return r.json()


def do(c, task, what, **with_):
    """With the version that `task` was read with."""
    more_ = {"key": str(uuid.uuid4())} if what == "say" else {"version": task["version"]}
    return post(c, f"/api/tasks/{task['id']}/{what}", **more_ | with_)


def done(r):
    assert r.status_code == 200, r.content
    return r.json()


def read(c, task):
    return done(c.get(f"/api/tasks/{task['id']}"))


def listed(c, **asked):
    return done(c.get("/api/tasks", asked))


def titles(c, **asked):
    return [r["title"] for r in listed(c, **asked)["rows"]]


# ------------------------------------------------------------ the two clocks


def test_t121_the_clock_of_page_22_six_days_in_all_and_three_with_the_last(clock):
    a, _ = someone("ann")
    b, omar = someone("omar")
    c, lena = someone("lena")
    clock.set(10)
    t = give(a, omar)
    clock.set(11)
    assert done(do(a, t, "say", words="The drawing is the one of May."))["pending"] == 1
    clock.set(12)
    t = done(do(b, t, "change", title=t["title"], words="With its number", due="2026-12-20"))
    assert (t["days"], t["pending"]) == (2, 2)  # neither words nor a change begin a turn (R060)
    clock.set(13)
    t = done(do(b, t, "hand", who=lena))
    assert (t["days"], t["pending"], t["person"]["fullName"]) == (3, 0, "Lena")
    clock.set(16)
    t = done(do(c, t, "done"))
    assert (t["days"], t["pending"]) == (6, 3)
    clock.set(17)
    t = read(a, t)
    assert (t["days"], t["pending"], [x["days"] for x in t["turns"]]) == (6, 3, [3, 3])
    assert [(r["days"], r["pending"]) for r in listed(a, view="done")["rows"]] == [(6, 3)]


def test_t121_a_day_is_one_of_the_calendar_in_riyadh(clock):
    a, ann = someone("ann")
    clock.set(10, 23, 50)
    t = give(a, ann, due="2026-12-10")
    assert (t["days"], t["late"]) == (0, False)
    clock.set(11, 0, 10)  # still the 10th in London
    t = read(a, t)
    assert (t["days"], t["pending"], t["late"]) == (1, 1, True)


def test_t121_handing_over_to_the_person_who_has_it_is_refused_and_no_clock_moves(clock):
    a, ann = someone("ann")
    clock.set(10)
    t = give(a, ann)
    clock.set(12)
    refused(do(a, t, "hand", who=ann), 409, "same_person")
    assert read(a, t)["pending"] == 2 and Turn.objects.count() == 1
    assert Event.objects.get(what="task_handed").result == "refused"


# ------------------------------------------------------------ giving one


def test_t121_a_task_given_is_with_one_person_and_has_its_history():
    a, ann = someone("ann")
    b, omar = someone("omar")
    t = give(a, omar, "  Ask  for the drawing ", words="Two lines\nof words ", due="2026-12-31")
    assert (t["title"], t["words"], t["due"]) == ("Ask for the drawing", "Two lines\nof words", "2026-12-31")
    assert (t["person"]["id"], t["by"]["id"], t["mayDo"]) == (omar, ann, False)
    assert read(b, t)["mayDo"] is True
    assert [(x["kind"], x["by"]["fullName"]) for x in t["history"]] == [("made", "Ann")]
    [line] = Event.objects.filter(kind="tasks")
    assert (line.who, line.what, line.target, line.ref) == ("ann", "task_given", "Ask for the drawing", str(t["id"]))
    assert "Two lines" not in json.dumps(line.detail)


@pytest.mark.parametrize(
    ("other", "status", "code"),
    [
        ({"title": " … "}, 400, "title"),
        ({"title": "x" * 201}, 400, "title"),
        ({"title": 7}, 400, "bad_request"),
        ({"words": "x" * 4001}, 400, "words"),
        ({"words": "\ud800"}, 400, "bad_request"),
        ({"due": "31 December"}, 400, "due"),
        ({"due": "0001-01-01"}, 400, "due"),
        ({"due": 7}, 400, "due"),
        ({"who": None}, 400, "who"),
        ({"who": True}, 400, "who"),
        ({"who": 987654}, 409, "who"),
        ({"key": "once"}, 400, "bad_request"),
        ({"about": "P/MO/00002"}, 400, "bad_request"),
        ({"about": {"kind": "plan", "key": "7"}}, 400, "bad_request"),
        ({"about": {"kind": [], "key": "7"}}, 400, "bad_request"),
        ({"about": {"kind": "order", "key": "P/MO/00002"}}, 404, "gone"),  # there is no plan yet
    ],
)
def test_t121_what_cannot_be_read_gives_no_task(other, status, code):
    a, ann = someone("ann")
    refused(post(a, "/api/tasks", **sent(ann, **other)), status, code)
    assert not Task.objects.exists() and not Turn.objects.exists()


def test_t121_nobody_who_is_closed_gets_a_task():
    a, ann = someone("ann")
    _, omar = someone("omar")
    t = give(a, ann)
    User.objects.filter(pk=omar).update(is_active=False)
    refused(post(a, "/api/tasks", **sent(omar)), 409, "who")
    refused(do(a, t, "hand", who=omar), 409, "who")
    assert Turn.objects.count() == 1


def test_t121_one_person_cannot_fill_the_history_in_an_hour(monkeypatch):
    monkeypatch.setattr(tasks, "LINES_MOST", 2)
    a, ann = someone("ann")
    t = give(a, ann)
    done(do(a, t, "say", words="One"))
    refused(do(a, t, "say", words="Two"), 429, "too_many")
    refused(post(a, "/api/tasks", **sent(ann)), 429, "too_many")
    b, _ = someone("omar")
    done(do(b, t, "say", words="From somebody else"))


# ------------------------------------------------------------ who may (R058)


def test_t121_only_who_has_it_or_may_with_every_task_moves_it_and_the_refusal_is_a_line():
    a, _ = someone("ann")
    b, omar = someone("omar")
    c, lena = someone("lena", engineer=True)
    s = chief()
    t = give(a, omar)
    for what, with_ in (("hand", {"who": lena}), ("done", {}), ("change", {"title": "Another"})):
        for other in (a, c):  # who gave it has no right over it either
            refused(do(other, t, what, **with_), 403, "not_allowed")
    acts = Event.objects.filter(kind="tasks", result="refused")
    assert {(e.what, e.target, e.detail["why"]) for e in acts} == {
        (w, t["title"], "not_allowed") for w in ("task_handed", "task_done", "task_changed")
    }
    assert read(a, t)["version"] == 1
    done(do(c, t, "say", words="Everybody may write"))
    t = done(do(s, t, "hand", who=lena))
    refused(do(b, t, "done"), 403, "not_allowed")  # it is not his any more
    assert done(do(c, t, "done"))["done"]["by"]["fullName"] == "Lena"


def test_t121_a_right_that_the_role_cannot_have_moves_nothing():
    """A Viewer never has `tasks_all`, also not with a row that says so; an Engineer has it with one, and not without."""
    a, ann = someone("ann")
    b, _ = someone("omar", "tasks_all")
    assert Grant.objects.filter(right="tasks_all").exists()
    refused(do(b, give(a, ann), "done"), 403, "not_allowed")
    c, _ = someone("lena", engineer=True)
    refused(do(c, give(a, ann), "done"), 403, "not_allowed")
    d, _ = someone("sara", "tasks_all", engineer=True)
    assert done(do(d, give(a, ann), "done"))["done"]


# ------------------------------------------------------------ the history (R064)


def test_t121_every_change_is_signed_and_what_stood_there_before_stays():
    a, ann = someone("ann")
    b, omar = someone("omar")
    t = give(a, ann, words="First")
    t = done(do(a, t, "change", title="Ask for both drawings", words="Second", due="2026-12-31"))
    t = done(do(a, t, "hand", who=omar))
    t = done(do(b, t, "say", words="  They come on Monday. "))
    t = done(do(b, t, "done"))
    assert [(x["kind"], x["by"]["fullName"], x["words"], x["change"]) for x in t["history"]] == [
        ("made", "Ann", "", None),
        (
            "changed", "Ann", "",
            {
                "title": ["Ask for the drawing", "Ask for both drawings"],
                "words": ["First", "Second"],
                "due": [None, "2026-12-31"],
            },
        ),
        ("handed", "Ann", "", {"from": "Ann", "to": "Omar"}),
        ("said", "Omar", "They come on Monday.", None),
        ("done", "Omar", "", None),
    ]  # fmt: skip
    assert t["version"] == 4 and t["mayDo"] is False
    assert not Event.objects.filter(detail__icontains="Monday").exists()


def test_t121_nothing_that_is_another_one_writes_no_line():
    a, ann = someone("ann")
    t = give(a, ann, words="First")
    assert done(do(a, t, "change", title=t["title"], words="First", due=None)) | {"days": 0} == t
    assert TaskLine.objects.count() == 1 and not Event.objects.filter(what="task_changed").exists()


def test_t121_a_completed_task_stays_as_it_is_and_can_be_written_on():
    a, ann = someone("ann")
    _, omar = someone("omar")
    t = done(do(a, give(a, ann), "done"))
    for what, with_ in (("hand", {"who": omar}), ("done", {}), ("change", {"title": "Another"})):
        assert refused(do(a, t, what, **with_), 409, "done")["task"]["done"]
    assert done(do(a, t, "say", words="It came after all"))["version"] == t["version"]
    refused(do(a, t, "say", words=" "), 400, "words")


# ------------------------------------------------------------ twice, and at the same moment


def test_t121_a_press_that_comes_twice_gives_one_task_and_one_comment():
    a, ann = someone("ann")
    b, omar = someone("omar")
    press = sent(omar)
    one, two = (done(post(a, "/api/tasks", **press)) for _ in range(2))
    assert one["id"] == two["id"]
    refused(post(b, "/api/tasks", **press), 400, "bad_request")  # the press of somebody else
    key = str(uuid.uuid4())
    for _ in range(2):
        done(do(a, one, "say", words="Once", key=key))
    refused(do(b, one, "say", words="Mine", key=key), 400, "bad_request")
    refused(do(a, give(a, ann), "say", words="Elsewhere", key=key), 400, "bad_request")
    assert TaskLine.objects.filter(kind="said").count() == 1
    assert Event.objects.filter(what="task_given", result="done").count() == 2


@pytest.mark.django_db(transaction=True)
def test_t121_the_same_press_twice_in_one_moment():
    a, ann = someone("ann")
    _, omar = someone("omar")
    for same in ({}, {"who": omar}):  # the second time another person was chosen between the two
        press = sent(ann)
        said_ = at_once(lambda p=press: post(a, "/api/tasks", **p), lambda p=press | same: post(a, "/api/tasks", **p))
        assert len({done(r)["id"] for r in said_}) == 1
    t = give(a, ann)
    key = str(uuid.uuid4())
    for r in at_once(*[lambda: do(a, t, "say", words="Once", key=key)] * 3):
        done(r)
    assert TaskLine.objects.filter(kind="said").count() == 1


@pytest.mark.django_db(transaction=True)
def test_t121_two_people_hand_over_one_task_and_the_second_is_told_who_was_quicker():
    s, _ = someone("sue", is_superuser=True)
    a, ann = someone("ann")
    _, omar = someone("omar")
    _, lena = someone("lena")
    for _ in range(3):
        t = give(a, ann)
        said_ = at_once(lambda: do(a, t, "hand", who=omar), lambda: do(s, t, "hand", who=lena))  # noqa: B023
        codes = sorted(r.status_code for r in said_)
        assert codes == [200, 409]
        won, lost = sorted(said_, key=lambda r: r.status_code)
        quicker = won.json()["history"][-1]["by"]["fullName"]
        body = refused(lost, 409, "changed")
        assert body["message"].startswith(f"{quicker} handed this task over")
        assert body["task"]["person"] == won.json()["person"]
        assert Turn.objects.filter(task=t["id"], until=None).count() == 1


@pytest.mark.django_db(transaction=True)
def test_t121_a_task_given_while_the_account_is_closed_lies_with_nobody_who_is_gone():
    s, sue = someone("sue", is_superuser=True)
    a, _ = someone("ann")
    for i in range(4):
        _, pk = someone(f"p{i}")
        given_, closed = at_once(
            lambda: post(a, "/api/tasks", **sent(pk)),  # noqa: B023
            lambda: post(s, f"/api/accounts/{pk}/close", version=0, handTo=sue),  # noqa: B023
        )
        assert closed.status_code == 200, closed.content
        assert given_.status_code in (200, 409)
        assert not Turn.objects.filter(until=None, person__is_active=False).exists()


# ------------------------------------------------------------ closing an account (R056)


def test_r056_an_account_closes_only_together_with_the_handing_over():
    s = chief()
    omar, _ = made(s, "omar")
    lena, _ = made(s, "lena")
    one, two = give(s, omar["id"]), give(s, omar["id"], "Another")
    finished = done(do(s, give(s, omar["id"], "Done before"), "done"))
    url = f"/api/accounts/{omar['id']}/close"
    body = refused(post(s, url, version=omar["version"]), 409, "hand_to")
    assert "2" in body["message"] and body["account"]["openTasks"] == 2
    refused(post(s, url, version=omar["version"], handTo=omar["id"]), 409, "hand_to")
    refused(post(s, url, version=omar["version"], handTo="lena"), 400, "bad_request")
    refused(post(s, url, version=omar["version"], handTo=987654), 409, "who")
    assert User.objects.get(pk=omar["id"]).is_active and Turn.objects.filter(person=omar["id"], until=None).count() == 2
    assert done(post(s, url, version=omar["version"], handTo=lena["id"]))["account"]["state"] == "closed"
    for t in (one, two):
        t = read(s, t)
        assert t["person"]["fullName"] == "Lena" and t["history"][-1]["change"] == {"from": "Omar", "to": "Lena"}
    assert read(s, finished)["person"]["fullName"] == "Omar"
    assert Event.objects.filter(what="task_handed", result="done").count() == 2


def test_r056_the_command_at_the_server_closes_nobody_who_has_open_tasks():
    s = chief()
    omar, _ = made(s, "omar")
    t = give(s, omar["id"])
    with pytest.raises(CommandError, match="has open tasks: 1"):
        call_command("account", "omar", "--close")
    assert User.objects.get(pk=omar["id"]).is_active
    assert Event.objects.get(what="account_closed").detail["why"] == "hand_to"
    done(do(s, t, "done"))
    call_command("account", "omar", "--close")
    assert not User.objects.get(pk=omar["id"]).is_active


# ------------------------------------------------------------ the lists


def test_what_somebody_signs_in_with_is_not_found_out_by_searching():
    a, ann = someone("ann")
    of = User.objects.get(pk=ann)
    of.username, of.first_name = "hidden7", "Ann Buyer"
    of.save()
    give(a, ann, "First")
    assert titles(a, q="buyer") == ["First"] and titles(a, q="hidden") == []
    User.objects.filter(pk=ann).update(first_name="")  # then it is the name that everyone sees
    assert titles(a, q="hidden") == ["First"]


def test_t121_the_three_lists_their_order_and_what_is_searched_for(clock):
    a, ann = someone("ann")
    b, omar = someone("omar")
    for d, title in ((3, "Third"), (1, "First"), (2, "Second")):
        clock.set(d)
        give(a, omar if title == "Second" else ann, title, words="of the pump" if title == "First" else "")
    clock.set(5)
    assert titles(a) == ["First", "Third"] and titles(b) == ["Second"]
    assert titles(a, view="team") == ["First", "Second", "Third"]
    done(do(a, listed(a)["rows"][1], "done"))
    clock.set(6)
    done(do(b, listed(b)["rows"][0], "done"))
    assert titles(a, view="done") == ["Second", "Third"]
    assert listed(a)["counts"] == {"mine": 1, "team": 1, "done": 2}
    assert titles(a, view="team", q="PUMP ann") == ["First"] and titles(a, view="team", q="pump omar") == []
    assert titles(a, view="done", who=omar) == ["Second"]
    assert titles(a, view="done", who=BETWEEN.join([str(ann), str(omar)])) == ["Second", "Third"]
    for wrong in (
        {"view": "all"},
        {"who": "ann"},
        {"who": f"{ann}{BETWEEN}x"},
        {"who": "1" * 4001},
        {"before": "x"},
        {"before": "2026-12-01~4"},
        {"q": "x" * 201},
    ):
        refused(a.get("/api/tasks", wrong), 400, "bad_request")


@pytest.mark.parametrize("view", ["team", "done"])
def test_t121_page_after_page_has_each_task_once(monkeypatch, clock, view):
    monkeypatch.setattr(tasks, "PAGE", 2)
    a, ann = someone("ann")
    for i in range(5):
        clock.set(1 + i // 3)  # three of one moment
        t = give(a, ann, f"T{i}")
        if view == "done":
            do(a, t, "done")
    seen, before = [], None
    while True:
        r = listed(a, view=view, **({"before": before} if before else {}))
        assert r["total"] == 5
        seen += [x["title"] for x in r["rows"]]
        if not (before := r["next"]):
            break
    assert seen == [f"T{i}" for i in range(5)][:: -1 if view == "done" else 1]


def test_t121_a_long_list_asks_no_more_than_a_short_one():
    a, ann = someone("ann")
    give(a, ann)
    with CaptureQueriesContext(
        connection,
    ) as few:
        listed(a, view="team")
    for i in range(20):
        give(a, ann, f"T{i}")
    with CaptureQueriesContext(connection) as many:
        assert len(listed(a, view="team")["rows"]) == 21
    assert len(many) == len(few)


def test_t121_the_question_of_the_minute_says_how_many_are_mine_and_when_any_changed():
    a, ann = someone("ann")
    b, _ = someone("omar")
    of = lambda c: done(c.get("/api/revision?team=1"))["tasks"]  # noqa: E731
    assert of(a) == {"mine": 0, "touched": None, "unread": 0, "newest": None}
    t = give(b, ann)
    assert of(a)["mine"] == 1 and of(b)["mine"] == 0
    before = of(b)["touched"]
    done(do(a, t, "say", words="Seen"))
    assert of(b)["touched"] > before


def test_t122_who_has_no_page_of_the_team_asks_for_nothing_of_it():
    a, _ = someone("ann")
    with CaptureQueriesContext(connection) as asked:
        assert "tasks" not in done(a.get("/api/revision"))
    assert not [q for q in asked if '"team_t' in q["sql"] or '"team_n' in q["sql"]]


# ------------------------------------------------------------ what it is about (D028)


def some_plan(**other):
    """An order that is ready, one that lacks something, and a delivery that is late."""
    return fixture(
        **{
            "orders": [
                order_row("P/MO/00001", day(20), 5, code="RM-01", so="S-1"),
                order_row("P/MO/00002", day(22), 5, code="RM-02", so="S-2"),
            ],
            "stock": [stock_row("RM-01", 9), stock_row("RM-02", 1, 4), stock_row("IDLE", 3)],
            "receipts": [
                receipt_row("IN/1", day(20, 11), 4, code="RM-02") | {"Contact": "Hexley Gauges", "Source Document": "PO-1"}
            ],
        }
        | other
    )  # fmt: skip


@pytest.mark.parametrize(
    ("kind", "key", "label", "facts"),
    [
        ("order", "P/MO/00001", "P/MO/00001", {"status": "ready", "start": "2026-12-20"}),
        ("material", "RM-02|KG", "RM-02", {"conditions": ["risk"], "waiting": 1, "onHand": 1}),
        ("material", "IDLE|KG", "IDLE", {"conditions": [], "waiting": 0, "onHand": 3}),
        ("supplier", "supplier:Hexley Gauges", "Hexley Gauges", {"dates": 1, "oldest": 11}),
        ("delivery", "IN/1|RM-02|KG", "IN/1, RM-02", {"due": "2026-11-20", "overdue": True, "qty": 4, "po": "PO-1"}),
        ("report", "readiness", "MO readiness", {}),
    ],
)
def test_t121_the_five_kinds_say_what_the_plan_says_of_them(kind, key, label, facts):
    s = chief()
    publish(s, some_plan())
    t = give(s, User.objects.get().pk, about={"kind": kind, "key": key})
    assert t["about"] == {"kind": kind, "key": key, "label": label}
    assert t["then"] == t["now"] and t["now"]["there"] and t["now"]["cutoff"] == "2026-12-01"
    assert {k: t["now"]["facts"][k] for k in facts} == facts
    found = done(s.get("/api/tasks/about", {"kind": kind, "key": key}))
    assert [r["id"] for r in found["rows"]] == [t["id"]] and found["done"] == 0
    assert titles(s, q=label.split()[0]) == [t["title"]]


@pytest.mark.parametrize(
    ("kind", "key"),
    [
        ("order", "P/MO/99999"), ("order", ""), ("material", "RM-01"), ("material", "RM-01|PC"), ("supplier", "Hexley Gauges"),
        ("supplier", "supplier:"), ("delivery", "IN/1"), ("delivery", "IN/1|RM-01|KG"), ("report", "nothing"),
    ],
)  # fmt: skip
def test_t121_a_thing_that_the_plan_does_not_have_gets_no_task(kind, key):
    s = chief()
    publish(s, some_plan())
    refused(post(s, "/api/tasks", **sent(User.objects.get().pk, about={"kind": kind, "key": key})), 404, "gone")
    refused(s.get("/api/tasks/about", {"kind": "plan", "key": key}), 400, "bad_request")
    assert not Task.objects.exists()


def test_t121_an_order_that_is_gone_or_ready_by_now_leaves_its_task_open_and_says_so():
    s = chief()
    publish(s, some_plan())
    me = User.objects.get().pk
    short = give(s, me, about={"kind": "order", "key": "P/MO/00002"})
    gone = give(s, me, about={"kind": "order", "key": "P/MO/00001"})
    assert short["then"]["facts"]["status"] == "data"  # it hangs on a late delivery
    orders = [order_row("P/MO/00002", day(22), 5, code="RM-02", so="S-2")]
    stock = [stock_row("RM-01", 9), stock_row("RM-02", 9, 0)]
    publish(s, some_plan(orders=orders, stock=stock, receipts=[receipt_row("IN/2", day(20), 1, code="RM-01")]))
    short, gone = read(s, short), read(s, gone)
    assert (short["then"]["facts"]["status"], short["now"]["facts"]["status"]) == ("data", "ready")
    assert gone["now"] == {"revision": 2, "cutoff": "2026-12-01", "there": False, "label": "", "facts": None}
    assert gone["about"]["label"] == "P/MO/00001" and short["done"] is gone["done"] is None


def test_t121_while_the_steps_are_worked_out_the_thing_is_there_and_nothing_is_said_of_it(monkeypatch):
    s = chief()
    publish(s, some_plan())
    monkeypatch.setattr("team.says.steps.standing", lambda batch: "pending")
    t = give(s, User.objects.get().pk, about={"kind": "order", "key": "P/MO/00001"})
    assert (t["now"]["there"], t["now"]["facts"]) == (True, None)


# ------------------------------------------------------------ nothing of the plan, and nothing by the plan


def test_i07_an_earlier_plan_brought_back_leaves_tasks_history_rights_and_accounts_as_they_were(clock):
    s = chief()
    first = publish(s, some_plan())
    omar, _ = made(s, "omar", given=["export"])
    lena, _ = made(s, "lena")
    publish(s, more(9))
    clock.set(10)
    t = give(s, omar["id"], about={"kind": "order", "key": "P/MO/00002"})
    clock.set(12)
    t = done(do(s, t, "hand", who=lena["id"]))
    done(do(s, t, "say", words="Asked on the telephone"))
    clock.set(14)
    before, people = read(s, t), done(s.get("/api/accounts"))
    assert (before["days"], before["pending"]) == (4, 2)
    done(post(s, f"/api/plans/{first.pk}/use", revision=Site.objects.get().revision))
    after = read(s, t)
    assert after["now"]["revision"] == 3 and before.pop("now") != after.pop("now")
    assert after == before and done(s.get("/api/accounts")) == people


def test_t121_a_task_changes_no_figure_of_any_page():
    s = chief()
    publish(s, some_plan())
    omar, _ = made(s, "omar")
    before = said(s)
    for about in (("order", "P/MO/00002"), ("material", "RM-02|KG"), ("supplier", "supplier:Hexley Gauges")):
        t = give(s, omar["id"], about=dict(zip(("kind", "key"), about, strict=True)), due="2026-12-02")
        t = done(do(s, t, "hand", who=User.objects.get(username="chief").pk))
        done(do(s, t, "say", words="It comes tomorrow"))
        done(do(s, t, "done"))
    assert said(s) == before


def test_t121_the_tasks_know_nothing_of_the_calculation_and_write_nothing_of_a_plan():
    s = chief()
    publish(s, some_plan())
    for file in ("tasks.py", "turns.py", "says.py"):
        tree = ast.parse((BACKEND / "team" / file).read_text(encoding="utf-8"))
        names = [getattr(n, "module", None) or "" for n in ast.walk(tree) if isinstance(n, ast.ImportFrom)]
        names += [a.name for n in ast.walk(tree) if isinstance(n, ast.Import) for a in n.names]
        assert not [n for n in names if n.split(".")[0] == "engine"], file
    with CaptureQueriesContext(connection) as asked:
        t = give(s, User.objects.get().pk, about={"kind": "order", "key": "P/MO/00002"})
        t = done(do(s, t, "change", title="Another"))
        done(do(s, t, "say", words="Words"))
        done(do(s, t, "done"))
    writes = {q["sql"].split('"')[1] for q in asked if q["sql"].startswith(("INSERT", "UPDATE", "DELETE"))}
    assert {w for w in writes if not w.startswith("team_")} <= {"planning_event", "django_session"}


def test_t121_a_task_keeps_its_place_in_the_accounts():
    s = chief()
    omar, _ = made(s, "omar")
    give(s, omar["id"])
    row = next(a for a in done(s.get("/api/accounts"))["accounts"] if a["name"] == "omar")
    assert row["openTasks"] == 1
    done(post(s, f"/api/accounts/{omar['id']}", **as_is(row, position="Planner")))
    refused(post(s, "/api/accounts", **new("omar")), 409, "name")
    assert accounts.accounts(pk=omar["id"])[0]["openTasks"] == 1


def test_t121_ten_thousand_tasks_and_the_lists_answer_within_a_second():
    a, ann = someone("ann")
    now = timezone.now()
    many = Task.objects.bulk_create(
        Task(title=f"Task {i}", by_id=ann, at=now - timedelta(minutes=i), **(dict(done_at=now, done_by_id=ann) if i % 2 else {}))
        for i in range(10_000)
    )  # fmt: skip
    Turn.objects.bulk_create(Turn(task=t, person_id=ann, given_by_id=ann, since=t.at, until=t.done_at) for t in many)
    with connection.cursor() as c:
        c.execute(
            "ANALYZE team_task, team_turn"
        )  # the server does this by itself, but not for rows of an open transaction
    for view in tasks.VIEWS:
        began = timezone.now()
        assert len(listed(a, view=view, q="task")["rows"]) == 100
        assert timezone.now() - began < timedelta(seconds=1), view
