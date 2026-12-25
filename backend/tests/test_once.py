"""What the lists say is worked out once (D040): whatever happens in between, everybody reads the same as if it had just
been worked out, an answer that reads more than it names is not kept, and nothing of one person reaches another."""

import json
import logging
from datetime import date

import brotli
import pytest
from django.db.models import F
from django.http import Http404
from django.test import Client, RequestFactory
from django.utils import timezone

from nexus.urls import urlpatterns
from planning import kept, once, store
from planning.models import Batch, KeptView, Order, Site, User
from planning.steps import CANNOT
from planning.web import Stop
from tests.test_left_out import back, exclude, judge
from tests.test_notes import ONE, copied, give
from tests.test_pairs import approve, two
from tests.test_server import PASSWORD, fresh, more, person, post, publish  # noqa: F401

pytestmark = pytest.mark.django_db
# Every address whose answer is kept, as the pages ask for it. `{}`: the number of the plan.
LISTS = [
    "overview?revision={}&months=6",
    "overview/board?revision={}&months=6",
    "overview/weeks?revision={}&months=6",
    "overview/week?revision={}&months=6&at=1",
    "materials?revision={}&months=6",
    "shortages?revision={}&months=6",
    "orders?revision={}&months=6",
    "orders?revision={}&months=6&material=1",
    "orders/arrivals?revision={}",
    "buying?revision={}&months=6",
    "reports?revision={}&months=6",
]


def ask(c, path, **headers):
    return c.get("/api/" + path.format(Site.objects.get().revision), headers={"accept-encoding": "br", **headers})


def said(r):
    assert r.status_code == 200 and r["Content-Encoding"] == "br", r.content
    return json.loads(brotli.decompress(r.content))


def as_new(c):
    """What every list says now, and that it would say the same if nothing had been kept."""
    held = {path: said(ask(c, path)) for path in LISTS}
    once.forget()
    store.lines.cache_clear()
    assert held == {path: said(ask(c, path)) for path in LISTS}
    return held


def test_d040_every_list_is_worked_out_once_and_says_what_it_reads(caplog, monkeypatch):
    c, ben = person(), person("ben")
    publish(c, two())
    with caplog.at_level(logging.ERROR, "nexus.once"):
        first = {path: said(ask(c, path)) for path in LISTS}
    assert not caplog.records and len(once._kept) == len(LISTS)
    monkeypatch.setattr(once, "JsonResponse", lambda *_, **__: pytest.fail("it was worked out again"))
    assert first == {path: said(ask(ben, path)) for path in LISTS}


def test_d040_no_list_is_forgotten_here():
    keep = {str(p.pattern) for p in urlpatterns if hasattr(p.callback, "beside")}
    assert keep == {"api/" + path.partition("?")[0] for path in LISTS}


def test_d040_whatever_happens_in_between_it_says_what_is_so_now(monkeypatch):
    def day(today):
        monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: today)

    day(date(2026, 12, 2))
    c = person()
    publish(c, two())
    seen = [as_new(c)]

    def changed(*lists):
        """These lists say something else than before, and all of them what is so."""
        seen.append(as_new(c))
        for path in lists:
            assert seen[-1][path] != seen[-2][path], path

    orders, buying, materials = (next(p for p in LISTS if p.startswith(x)) for x in
                                           ("orders", "buying", "materials"))  # fmt: skip
    r = give(c, "P/MO/00001")
    assert r.status_code == 200, r.json()
    changed(orders)
    assert give(c, ("P/MO/00001", 1), choice="other", words="The mould is away").status_code == 200
    changed(orders)
    User.objects.update(first_name="Robin")
    changed(orders)
    approve(c, 4, worker=False)  # taken off, and the plan not judged again yet
    seen.append(as_new(c))
    judge()
    changed(materials)
    exclude(c, ("RM-02", "KG"), worker=False)
    seen.append(as_new(c))  # asked before it is judged: nothing of it may be left afterwards
    judge()
    changed(materials)
    back(c, ("RM-02", "KG"))
    changed(materials)
    day(date(2027, 3, 20))  # past the day of what is to be bought
    changed(buying)
    day(date(2026, 12, 2))
    seen.append(as_new(c))
    publish(c, more(9))
    changed(*(set(LISTS) - {LISTS[3]}))
    first = Batch.objects.filter(state="published").order_by("pk").first().pk
    assert post(c, f"/api/plans/{first}/use", revision=Site.objects.get().revision).status_code == 200
    as_new(c)


def test_d040_an_older_plan_that_is_judged_again_is_so_on_the_line_of_the_plans():
    c = person()
    publish(c, two())
    older = Batch.objects.get()
    publish(c, more(9))
    path = next(p for p in LISTS if p.startswith("overview/board"))
    before = said(ask(c, path))
    Order.objects.filter(batch=older).update(status="data")
    Batch.objects.filter(pk=older.pk).update(written=F("written") + 1)
    after = said(ask(c, path))
    once.forget()
    assert after == said(ask(c, path)) != before
    # One that cannot be judged with a new list is not written again: nobody waits for it any longer.
    Site.objects.update(exclusions=1)
    Batch.objects.exclude(pk=older.pk).update(judged=1)
    Order.objects.update(left_out=0)
    waits = said(ask(c, path))
    Batch.objects.filter(pk=older.pk).update(judged=CANNOT)
    never = said(ask(c, path))
    assert [(len(x["plans"]), x["pending"]) for x in (waits, never)] == [(1, True), (1, False)]


@pytest.mark.parametrize("now", [{"judged": 0}, {"judged": CANNOT}])
def test_d040_a_plan_before_it_that_was_judged_again_stands_there_at_once(now):
    c = person()
    publish(c, two())
    older = Batch.objects.get()
    publish(c, more(9))
    Batch.objects.filter(pk=older.pk).update(judged=7)
    Site.objects.update(exclusions=7)
    Batch.objects.exclude(pk=older.pk).update(judged=7)
    path = next(p for p in LISTS if p.startswith("overview/board"))
    before = said(ask(c, path))
    Batch.objects.filter(pk=older.pk).update(**now)
    after = said(ask(c, path))
    once.forget()
    assert after == said(ask(c, path)) != before


def test_d040_a_copied_message_is_there_for_everybody_at_once():
    ann, ben = person("ann"), person("ben")
    publish(ann)
    path = next(p for p in LISTS if p.startswith("buying"))
    before = said(ask(ben, path))
    supplier = next(x["key"] for x in before["calls"])
    assert copied(ann, supplier).status_code == 200
    assert said(ask(ben, path)) != before
    as_new(ben)


def test_d040_a_view_that_reads_more_than_it_names_is_never_kept(caplog):
    @once.once()
    def view(request):
        return {"names": list(User.objects.order_by("username").values_list("username", flat=True))}

    ask_, who = RequestFactory().get("/", headers={"accept-encoding": "br"}), person("ann")
    assert who and said(view(ask_)) == {"names": ["ann"]}
    assert "view reads planning_user" in caplog.text and not once._kept
    person("ben")
    assert said(view(ask_)) == {"names": ["ann", "ben"]}


def test_d040_a_view_does_not_hear_who_asks():
    @once.once()
    def view(request):
        return {"user": request.user.username}

    with pytest.raises(AttributeError):
        view(RequestFactory().get("/"))


def test_d040_what_is_refused_is_not_kept():
    @once.once()
    def view(request):
        raise Stop(409, "stale", "Look again.") if request.GET else Http404

    for query in ({"a": "1"}, {}):
        with pytest.raises((Stop, Http404)):
            view(RequestFactory().get("/", query))
    assert not once._kept


def test_d040_the_right_is_asked_for_each_time_and_an_older_page_is_told():
    c = person("ann", publish=False)
    publish(person("ben"))
    path = "orders?revision={}&months=6"
    assert ask(c, path).status_code == 200
    assert ask(Client(headers={"host": "localhost"}), path).status_code == 401
    assert ask(c, path, **{"nexus-written": "999"}).status_code == 409
    assert ask(c, "orders?revision=7&months=6").status_code == 409
    User.objects.filter(username="ann").update(is_active=False)
    assert ask(c, path).status_code == 401


def test_d040_whoever_has_the_answer_already_hears_that_it_holds():
    c = person()
    publish(c)
    path = "orders?revision={}&months=6"
    r = ask(c, path)
    mark = r["ETag"]
    again = ask(c, path, **{"if-none-match": mark})
    assert again.status_code == 304 and not again.content and again["ETag"] == mark
    assert ask(c, path, **{"if-none-match": f'"another", W/{mark}'}).status_code == 304
    assert ask(c, path, **{"if-none-match": '"another"'}).status_code == 200
    assert give(c, ONE).status_code == 200
    now = ask(c, path, **{"if-none-match": mark})
    assert now.status_code == 200 and now["ETag"] != mark


@pytest.mark.parametrize("reads", ["", "gzip", "gzip, br;q=0", "br;q=0.0, gzip"])
def test_d040_a_browser_without_brotli_gets_the_same(reads):
    c = person()
    publish(c)
    path = "orders?revision={}&months=6"
    whole = said(ask(c, path))
    r = c.get("/api/" + path.format(1), headers={"accept-encoding": reads})
    assert r.get("Content-Encoding") in (None, "gzip") and "Accept-Encoding" in r["Vary"]
    if "Content-Encoding" not in r:
        assert r.json() == whole


def test_d040_there_is_an_end_to_what_is_kept(monkeypatch):
    @once.once()
    def view(request):
        return {"at": request.GET["at"]}

    def names():
        return [json.loads(brotli.decompress(a.small))["at"] for a in once._kept.values()]

    person()
    monkeypatch.setattr(once, "MOST", 3)
    for at in "abcad":
        view(RequestFactory().get("/", {"at": at}))
    assert names() == ["c", "a", "d"]  # `b` was not asked for the longest
    monkeypatch.setattr(once, "ROOM", 1)
    view(RequestFactory().get("/", {"at": "e"}))
    assert names() == ["e"]


# ------------------------------------------------------------ the first question of a page


def start(c):
    r = c.get("/api/start")
    assert r.status_code == 200
    return r.json()


def test_start_says_what_the_three_questions_say():
    c = person()
    publish(c)
    state = {"at": {"months": "3"}, "table": {}, "heads": {}}
    KeptView.objects.create(user=User.objects.get(), page="orders", name="b", state=state)
    KeptView.objects.create(user=User.objects.get(), page="orders", name="A", state=state)
    person("ben")
    KeptView.objects.create(user=User.objects.get(username="ben"), page="orders", name="Of Ben", state=state)
    out = start(c)
    assert out["me"] | {"csrf": ""} == c.get("/api/me").json() | {"csrf": ""}
    assert out["data"] == c.get("/api/data").json()
    assert set(out["views"]) == set(kept.PAGES)
    for page, views in out["views"].items():
        assert views == c.get(f"/api/views?page={page}").json()["views"], page
    assert [v["name"] for v in out["views"]["orders"]] == ["A", "b"]


def test_start_tells_nobody_more_than_they_may_know():
    nobody = start(Client(headers={"host": "localhost"}))
    assert nobody["data"] is None and nobody["views"] is None and nobody["me"]["user"] is None
    planner = person()
    publish(planner)
    new = Client(headers={"host": "localhost"})
    User.objects.create_user("new", password=PASSWORD, must_change=True)
    assert post(new, "/api/sign-in", name="new", password=PASSWORD).status_code == 200
    out = start(new)
    assert out["me"]["user"]["mustChange"] and out["data"] is None and out["views"] is None
    reader = start(person("reader", publish=False))
    assert reader["data"]["revision"] == 1 and reader["data"]["upload"] is None
    assert date.fromisoformat(reader["data"]["today"]) == timezone.localdate()
