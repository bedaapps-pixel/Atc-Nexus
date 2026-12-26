"""An excluded material is nowhere in Nexus (R042): every address is asked for all it can say, before and after, and
only the list, its file and the activity still name it. An address that is added has to be named here too."""

import io
import json
import uuid
import zipfile
from datetime import date

import pytest
from django.utils import timezone

from ahead.models import Line, Promise, Reply
from ai.models import Ask, Regular, Share, Talk
from ai.query import Query
from nexus.urls import urlpatterns
from planning.models import Excluded, Material, Receipt, Site, User
from planning.reports import REPORTS
from planning.views import page
from team import left_out
from team.models import Dashboard, DashboardShown, MyReports, Notice, Task, TaskLine, Turn
from team.notices import ALERT, from_nexus
from tests.make import CUTOFF, fixture, order_row, receipt_row, stock_row
from tests.test_left_out import NOV, back, exclude, get, judge
from tests.test_pairs import PROOF
from tests.test_server import person, post, publish, send, work

pytestmark = pytest.mark.django_db
CODE, IDLE, UNIT = "QUIRK-77", "QUIRK-IDLE", "PC"
NAME = "Hex bolt of Quirk"
SIGN = "quirk"  # in every name of it: codes, description, supplier, purchase order and transfer
NAMES_IT = {  # the list of what is excluded, what was done, and the search in the list by whoever may change it
    "api/excluded", "api/excluded.xlsx", "api/excluded/find", "api/activity", "api/activity.xlsx",
}  # fmt: skip
NOT_ABOUT_MATERIALS = {
    "api/me", "api/rules", "api/accounts", "api/people", "api/people/<int:pk>/photo", "api/faults", "api/health",
    "api/views", "api/me/profile", "api/views/reports", "api/ring", "api/ai/settings",
    "api/ai/answers/<uuid:key>/people",
}  # fmt: skip
# A file that was made before is what it was on its day, like one that somebody took to their own computer.
MADE_BEFORE = {f"api/ai/papers/<uuid:key>.{x}" for x in ("xlsx", "pdf", "pptx")}


@pytest.fixture
def c(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)
    return person()


def in_stock(qty):
    return [
        stock_row("RM-01", 50), stock_row("RM-02", 1), stock_row(CODE, qty, 9, UNIT) | {"Name": NAME},
        stock_row(IDLE, 4, 0, UNIT) | {"Name": NAME},
    ]  # fmt: skip


def files(**more):
    """Orders 1 and 2 lack it, order 1 alone. One line of order 4 that asks for it cannot be read. An order and its
    reservation ask for the same. Two transfers bring nothing else, one of them from a supplier of nothing else."""

    def row(ref, day, qty, code=CODE, uom=UNIT, **k):
        own = {"Components/Product/Name": NAME} if code == CODE else {}
        return order_row(ref, ref and date(2026, 12, day), qty, code, uom, **k) | own

    twice = {"so": "S-T", "product": "[FG-T] Written twice"}
    out = {
        "orders": [
            row("P/MO/00001", 7, 8), row(None, 0, 5, "RM-01", "KG"),
            row("P/MO/00002", 8, 9), row(None, 0, 30, "RM-02", "KG"),
            row("P/MO/00004", 10, 1, "RM-01", "KG") | {"Components/BoM Line/Component": f"[{CODE}] Of the plan"}, row(None, 0, 3, category=None),
            row("P/MO/00005", 11, 6, **twice), row(None, 0, 2, "RM-02", "KG", **twice),
            row("P/PCON/00006", 12, 4, **twice), row(None, 0, 1, "RM-02", "KG", **twice),
        ],
        "stock": in_stock(3),
        "hold": [stock_row(CODE, 1, 0, UNIT) | {"Name": NAME}],
        "receipts": [
            receipt_row("IN/QUIRK/1", NOV, 6, CODE, UNIT)
            | {"Operations/Product/Name": NAME, "Contact": "Quirk Supplies", "Source Document": "PO-QUIRK"},
            receipt_row("IN/2", date(2026, 12, 20), 3, CODE, UNIT) | {"Operations/Product/Name": NAME},
            receipt_row("IN/3", NOV, 2, "RM-02"),
        ],
    }  # fmt: skip
    return fixture(**(out | more))


def asked(c, before):
    """Every question that is asked of an address, by its route. `before`: the numbers of the plan as it stood."""
    orders, materials = before["orders"], before["materials"]
    of_order = [x["n"] for x in orders]
    report = lambda r: {"months": 6} | ({"end": "2026-12"} if r.id == "hold" else {})  # noqa: E731
    return {
        "api/revision": [("revision", {"team": 1})],
        "api/data": [("data", {})],
        "api/start": [("start", {})],
        "api/findings": [("findings", {"kind": k}) for k in before["kinds"]]
        + [("findings", {"kind": k, "upload": before["upload"]}) for k in before["kinds"]],
        "api/materials": [("materials", {}), ("materials", {"by": "week", "months": 3})],
        "api/materials/idle": [("materials/idle", {})],
        "api/materials/<int:n>": [(f"materials/{n}", {}) for n in materials],
        "api/materials/<int:n>/near": [(f"materials/{n}/near", {"by": by, "months": 1, "from": "2026-12"}) for n in materials for by in ("half", "day")],
        "api/shortages": [("shortages", {})],
        "api/shortages/plans": [("shortages/plans", {})],
        "api/shortages/plans/material": [("shortages/plans/material", {"code": CODE, "uom": UNIT})],
        "api/orders": [("orders", {}), ("orders", {"material": f"{CODE}|{UNIT}"})],
        "api/orders/<int:n>": [(f"orders/{n}", {}) for n in of_order],
        "api/orders/<int:n>/map": [(f"orders/{n}/map", {}) for n in of_order],
        "api/orders/arrivals": [("orders/arrivals", {})],
        "api/orders/<int:n>/let-go": [(f"orders/{n}/let-go", {}) for n in of_order],
        "api/orders/<int:n>/from/<int:giver>": [
            (f"orders/{a}/from/{b}", {"material": f"{code}|{uom}"})
            for a in of_order for b in of_order if a != b for code, uom in ((CODE, UNIT), ("RM-02", "KG"))
        ],
        "api/buying": [("buying", {})],
        "api/buying/call": [("buying/call", {"key": key}) for key in before["suppliers"]],
        "api/buying/supplier": [("buying/supplier", {"key": key}) for key in before["suppliers"]],
        "api/buying/material/<int:n>": [(f"buying/material/{n}", {}) for n in materials],
        "api/overview": [("overview", {})],
        "api/overview/board": [("overview/board", {})],
        "api/overview/orders": [("overview/orders", {"n": ",".join(map(str, of_order))})],
        "api/overview/weeks": [("overview/weeks", {})],
        "api/overview/week": [("overview/week", {"at": at}) for at in range(len(get(c, "overview/weeks")["weeks"]))],
        "api/find": [("find", {"q": q}) for q in (CODE, IDLE, "quirk", "bolt", "PO-", "Test Vendor", "MO")],
        "api/pairs": [("pairs", {})],
        "api/pairs/<int:order>/<int:reservation>": [("pairs/{}/{}".format(*before["pair"]), {})],
        "api/reports": [("reports", {"months": 6})],
        "api/my-reports": [("my-reports", {"months": 6})],
        "api/reports/<str:name>": [(f"reports/{r.id}", report(r)) for r in REPORTS],
        "api/tasks": [("tasks", {"view": view}) for view in ("mine", "team", "done")],
        "api/tasks/about": [
            ("tasks/about", {"kind": k, "key": x}) for k, x in (("material", f"{CODE}|{UNIT}"), ("order", "P/MO/00001"))
        ],
        "api/tasks/<int:pk>": [(f"tasks/{pk}", {}) for pk in before["tasks"]],
        "api/notices": [("notices", {})],
        "api/marks": [("marks", {"kind": kind}) for kind in ("material", "order")],
        "api/following": [("following", {})],
        "api/remarks": [("remarks", {"kind": "material", "key": f"{x}|{UNIT}"}) for x in (CODE, IDLE)],
        "api/ai": [("ai", {})],
        "api/ai/mine": [("ai/mine", {})],
        "api/ai/talks": [("ai/talks", q) for q in ({}, {"find": "short"}, {"kind": "material", "id": f"{CODE}|{UNIT}"})],
        "api/ai/talks/<uuid:key>": [(f"ai/talks/{before['talk']}", {})],
        "api/ai/answers/<uuid:key>": [(f"ai/answers/{before['shared']}", {})],
        "api/dashboard": [("dashboard", {})],
        "api/dashboard/<int:owner>": [(f"dashboard/{before['colleague']}", {})],
        "api/morning": [("morning", {})],
        "api/likely": [("likely", {})],
        "api/orders/<int:n>/rescue": [(f"orders/{n}/rescue", {}) for n in of_order],
        "api/uploads/<int:pk>/odd": [(f"uploads/{before['upload']}/odd", {})],
        "api/promises": [("promises", {"supplier": key}) for key in before["suppliers"]],
        "api/replies/<uuid:key>": [(f"replies/{before['reply']}", {})],
    }  # fmt: skip


def said_before(user, other):
    """An answer of the assistant with its name, its description under a bar and a figure of it, in a conversation that
    is called after it; the same from a colleague; an alert about it alone, and what that one told."""
    places = {
        "M1": {"kind": "material", "label": CODE, "name": NAME, "uom": UNIT},
        "a1": {"value": 5, "kind": "number", "unit": UNIT, "of": f"Shortage, {CODE}"},
        "c1": {"title": f"{CODE} and more", "labels": [NAME, "Wire"], "series": [], "kind": "bars"},
    }
    leads = {"do": "open", "label": f"Open {CODE}", "open": {"kind": "material", "key": f"{CODE}|{UNIT}"}}
    places["g1"] = {"what": "run", "title": f"Look at {CODE}", "steps": [leads]}
    places["g2"] = {"what": "run", "title": "Look at the orders", "steps": [{"do": "open", "label": "Open the orders"}]}
    answer = {"text": "[[M1]] lacks [[a1]]. [[c1]] [[g1]] [[g2]]", "places": places, "about": [{"shown": f"Code is {CODE}"}],
              "next": [f"Who brings {CODE}?", "What is late?"]}  # fmt: skip
    named = {"title": f"{CODE} is short", "title_by": Talk.TitleBy.ANSWER, "says": f"{CODE} lacks 5 {UNIT}."}
    named |= {"about": [{"kind": "material", "id": f"{CODE}|{UNIT}"}, {"kind": "order", "id": "P/MO/00001"}]}
    asks = [
        Ask.objects.create(
            talk=Talk.objects.create(user=of, **named), key=uuid.uuid4(), question="What is short?",
            state=Ask.State.DONE, answer=answer,
        )
        for of in (user, other)
    ]  # fmt: skip
    Share.objects.create(ask=asks[1], to=user)
    query = Query("materials", where=(("code", "is", (CODE,)),)).kept()
    recipe = {"query": query, "column": "", "op": "", "value": "", "head": ""}
    Regular.objects.create(user=user, key=uuid.uuid4(), kind=Regular.Kind.ALERT, title="It is short", recipe=recipe)
    tell = {"title": "It is short", "table": "materials", "cutoff": "2026-12-01"}
    from_nexus(user, ALERT, timezone.now(), names=[CODE, "RM-02"], new=2, all=2, **tell)
    return asks[0].talk.key, asks[1].key


def drawn_before(user, other):
    """A dashboard with a card that is called after it, one that asks for it alone and one that lists it; it is shown to
    a colleague, who shows the same."""
    asks = lambda **q: Query("buy", show=("code", "name", "qty"), **q).kept()  # noqa: E731
    own = {"labels": "", "values": [], "split": ""}
    of = [
        {"title": f"To buy of {CODE}", "of": own | {"query": asks(where=(("code", "is", (CODE,)),))}},
        {"title": "To buy", "of": own | {"query": asks()}},
    ]
    rows = [{"high": 300, "cards": [{"id": f"c{i}", "kind": "list", "span": 12} | x]} for i, x in enumerate(of)]
    for a, b in ((user, other), (other, user)):
        DashboardShown.objects.create(dashboard=Dashboard.objects.create(user=a, rows=rows), to=b)


def set_up_before(user):
    """A report that this person had called after it, with a figure over it, and coloured where it stands."""
    of_it = [["code", "is", [CODE]]]
    figure = {"id": "f1", "title": f"Lines of {CODE}", "how": "count", "column": "", "where": of_it}
    rule = {"id": "r1", "tone": "red", "cells": [], "where": of_it}
    look = {"name": f"To buy with {CODE}", "line": NAME, "figures": [figure], "rules": [rule]}
    MyReports.objects.create(user=user, looks={"buy": look}, version=1)


def written_before(user):
    """What a supplier wrote of it and of another material, a day of it that was kept, and one of its deliveries that
    came."""
    line = lambda code, uom, **more: {  # noqa: E731
        "delivery": f"PO-QUIRK|{code}|{uom}", "po": "PO-QUIRK", "transfer": "", "code": code, "uom": uom, "name": "",
        "open": 6, "due": "2026-11-01", "sentences": [1], "says": "arrives", "qty": 6, "day": "2026-12-28",
        "either": [], "doubt": "",
    } | more  # fmt: skip
    reply = Reply.objects.create(
        key=uuid.uuid4(), user=user, state=Reply.State.DONE, pieces=[f"All of {CODE} comes on 28 December."],
        found=[line(CODE, UNIT, name=NAME), line("RM-02", "KG", po="", delivery="|RM-02|KG")],
        supplier="supplier:Test Vendor",
    )  # fmt: skip
    Promise.objects.create(
        set=reply.key, po="PO-QUIRK", code=CODE, uom=UNIT, name=NAME, qty=6, open=6, day=date(2026, 12, 28),
        words=f"{NAME} comes on 28 December.", by=user,
        supplier="supplier:Quirk Supplies",
    )  # fmt: skip
    # Of the late delivery of another material, in words that name both.
    late = {"supplier": "supplier:Test Vendor", "po": Receipt.objects.get(ref="IN/3").po, "ref": "IN/3"}
    Promise.objects.create(
        set=reply.key, code="RM-02", uom="KG", qty=2, open=2, day=date(2026, 12, 28),
        words=f"RM-02 comes with {CODE}.", by=user, **late,
    )  # fmt: skip
    day = date(2026, 11, 20)
    Line.objects.create(ref="IN/0", supplier="Quirk Supplies", code=CODE, uom=UNIT, first_seen=day, last_seen=day,
                        first_due=day, due=day, left=day)  # fmt: skip
    return reply.key


def taken(c):
    """Every file, of the rows that its page has at the moment."""
    rows = lambda path, key="n", **q: [x[key] for x in get(c, path, **q)["rows"]]  # noqa: E731
    all_ = {"revision": Site.objects.get().revision, "months": 6}
    week = {"by": "week", "months": 3}
    calls = {
        "api/materials.xlsx": [{"rows": rows("materials")}, {"rows": rows("materials", **week)} | week],
        "api/shortages.xlsx": [{"rows": rows("shortages")}],
        "api/shortages/plans.xlsx": [{"rows": [[x["code"], x["uom"]] for x in get(c, "shortages/plans")["rows"]]}],
        "api/plan.xlsx": [{"rows": [[n, 0] for n in rows("materials")]}],
        "api/orders.xlsx": [{"rows": rows("orders")}, {"view": "readiness"}],
        "api/buying.xlsx": [
            {"rows": [x["key"] for x in get(c, "buying")["actions"]], "view": v} for v in ("supplier", "material")
        ],
        "api/pairs.xlsx": [{}],
        "api/likely.xlsx": [{"rows": rows("likely")}],
    }
    out = [(route, route, all_ | more) for route, some in calls.items() for more in some]
    for r in REPORTS:
        at = {"months": 6} | ({"end": "2026-12"} if r.id == "hold" else {})
        said = get(c, f"reports/{r.id}", **at)
        which = {"ask": {}} if r.id == "requirements" else {"rows": [x["key"] for x in said["rows"]]}
        columns = [x["id"] for x in said["columns"]]
        out.append(
            ("api/reports/<str:name>.xlsx", f"api/reports/{r.id}.xlsx", all_ | at | which | {"columns": columns})
        )
    return out


def looked(c):
    """What the cards of one's own dashboard say, as the page asks for them: with what it was given."""
    cards = [{"of": x["of"], "kind": x["kind"]} for r in get(c, "dashboard")["rows"] for x in r["cards"]]
    return post(c, f"/api/dashboard/look?revision={Site.objects.get().revision}", cards=cards, over=["supplier"]).json()


def everything(c, before):
    """What is answered, by route: all of it in one text, whatever becomes of a question that has no answer now."""
    out = {}
    for route, some in asked(c, before).items():
        answers = [c.get(f"/api/{path}", q) for path, q in some]
        assert max(r.status_code for r in answers) < 500, route
        out[route] = " ".join(r.content.decode() for r in answers).lower()
    out["api/dashboard"] += str(looked(c)).lower()
    revision = Site.objects.get().revision
    keys = [x["key"] for x in c.get(f"/api/reports/buy?revision={revision}&months=6").json()["rows"]]
    over = post(c, "/api/reports/buy/over", revision=revision, months=6, rows=keys)
    assert over.status_code == 200, over.json()
    out["api/my-reports"] += str(over.json()).lower()
    for route, path, data in taken(c):
        r = post(c, f"/{path}", shown="", **data)
        assert r.status_code == 200, (path, r.content[:300])
        with zipfile.ZipFile(io.BytesIO(r.content)) as z:
            out[route] = out.get(route, "") + " ".join(z.read(x).decode() for x in z.namelist()).lower()
    return out


def test_r042_an_excluded_material_is_on_no_page_in_no_file_and_in_no_answer(c):
    publish(c, files())
    pair = next(x for x in get(c, "pairs")["rows"] if x["same"])
    of = get(c, "pairs/{}/{}".format(*pair["pair"]))["reduces"]["reservation"]
    off = [{"keep": o["keep"], "reduce": o["reduce"], "qty": 1} for o in of]
    site = Site.objects.select_related("active").get()
    r = post(c, "/api/pairs/approve", revision=site.revision, pair=pair["pair"], version=0, proof=PROOF, off=off)
    assert r.status_code == 200, r.json()
    judge()
    # A colleague gives tasks about it, so that there are notices of them too.
    other, me = person("ann", publish=True), c.get("/api/me").json()["user"]["id"]
    about = {"material": f"{CODE}|{UNIT}", "delivery": f"IN/QUIRK/1|{CODE}|{UNIT}", "order": "P/MO/00001"}
    given = {}
    for i, (kind, key) in enumerate(about.items()):
        task = {"title": f"Look at {kind}", "words": "", "who": me, "due": None}
        task |= {"about": {"kind": kind, "key": key}, "key": f"00000000-0000-4000-8000-00000000000{i}"}
        r = post(other, "/api/tasks", **task)
        assert r.status_code == 200, r.json()
        given[kind] = r.json()["id"]
    # I follow it, what nobody asks for as well, and a colleague wrote what they know of it.
    keys = [f"{x}|{UNIT}" for x in (CODE, IDLE)]
    assert post(c, "/api/follow", kind="material", keys=keys, on=True).status_code == 200
    for i, key in enumerate(keys):
        said = {"about": {"kind": "material", "key": key}, "words": "Quirk sends it", "key": str(uuid.UUID(int=i))}
        assert post(other, "/api/remarks", **said).status_code == 200
    # A step of the rescue plan of an order is a task about the order, and it is for a material.
    task = {"title": f"Buy 5 {UNIT} of {CODE}, here by 1 Dec", "words": "", "who": me, "due": None, "names": [CODE]}
    task |= {"about": {"kind": "order", "key": "P/MO/00001"}, "key": "00000000-0000-4000-8000-000000000009"}
    r = post(other, "/api/tasks", **task)
    assert r.status_code == 200 and "names" not in r.json()["then"], r.json()
    given["step"] = r.json()["id"]
    talk, shared = said_before(User.objects.get(pk=me), User.objects.get(username="ann"))
    reply = written_before(User.objects.get(pk=me))
    drawn_before(User.objects.get(pk=me), User.objects.get(username="ann"))
    set_up_before(User.objects.get(pk=me))
    send(c, files(hold=[stock_row("RM-01", 1)], stock=in_stock(30)))  # ten times as much: that looks odd
    before = {
        "orders": get(c, "orders")["rows"],
        "materials": [x["n"] for x in get(c, "materials")["rows"]],
        "kinds": sorted(get(c, "data")["published"][0]["summary"]["findings"]),
        "suppliers": [x["key"] for x in get(c, "buying")["calls"]],
        "pair": pair["pair"],
        "tasks": given.values(),
        "talk": talk,
        "shared": shared,
        "colleague": User.objects.get(username="ann").pk,
        "reply": reply,
        "upload": work().pk,
    }
    assert "supplier:Quirk Supplies" in before["suppliers"]

    then = everything(c, before)
    assert SIGN in str(looked(c)["cards"][1]).lower()
    routes = {str(p.pattern): p.callback for p in urlpatterns if p.callback is not page}
    can_say = {x for x, view in routes.items() if "GET" in view.asks or x.endswith(".xlsx")} - {"^api/(?P<rest>.*)$"}
    assert set(then) | NAMES_IT | NOT_ABOUT_MATERIALS | MADE_BEFORE == can_say, "name the new address here"
    silent = {route for route, said in then.items() if SIGN not in said}
    # What says nothing of it before proves nothing afterwards: these hold no name of a material, only counts.
    only_counts = {
        "api/revision",
        "api/data",
        "api/start",
        "api/pairs",
        "api/reports",
        "api/notices",
        "api/overview/weeks",
        "api/materials/<int:n>/near",
    }
    assert silent <= only_counts, silent
    counts = {k: get(c, k) for k in ("data", "revision", "overview/weeks")}
    n = len(get(c, "materials")["rows"])

    exclude(c, (CODE, UNIT), (IDLE, UNIT))
    before["upload"] = work().pk  # the preview was judged with the list too
    now = everything(c, before)
    assert {route for route, said in now.items() if SIGN in said} == set()
    # It is counted nowhere either, and what else there is stays.
    assert len(get(c, "materials")["rows"]) == n - 1 == Material.shown.filter(batch=site.active).count()
    was, then_ = (x["published"][0]["summary"] for x in (counts["data"], get(c, "data")))
    assert then_["materials"] == was["materials"] - 1 == n - 1
    for kind in before["kinds"]:
        assert get(c, "findings", kind=kind)["total"] == then_["findings"].get(kind, 0)
    assert sum(then_["findings"].values()) < sum(was["findings"].values())
    # Its late delivery and the one that comes; the late one of the other material stays.
    brings = [(x["late"], sum(x["deliveries"])) for x in (counts["overview/weeks"], get(c, "overview/weeks"))]
    assert brings == [(2, 1), (1, 0)]
    # The orders say that something is left out, and never what.
    assert {x["ref"][-1]: x["leftOut"] for x in get(c, "orders")["rows"]} == {"1": 1, "2": 1, "4": 1, "5": 1, "6": 1}
    assert [x["title"] for x in get(c, "tasks")["rows"]] == ["Look at order"]
    assert get(c, "revision", team=1)["tasks"]["mine"] == 1
    told, given_to = (x["of"] for x in get(c, "notices")["rows"])
    assert (told["names"], told["new"], told["all"]) == (["RM-02"], 1, 1) and given_to == {"due": None}
    assert SIGN in str(get(c, "excluded")).lower() and SIGN in str(get(c, "activity")).lower()
    # A conversation keeps its place, about what else it speaks of, and asks nothing that would name it.
    row = get(c, "ai/talks")["talks"][0]
    assert row["title"] == "an excluded material is short" and [x["kind"] for x in row["about"]] == ["order"]
    of = get(c, f"ai/talks/{talk}")["asks"][0]["answer"]
    assert of["next"] == ["What is late?"]
    assert of["places"]["g1"]["over"] and "over" not in of["places"]["g2"]  # steps that lead to it are not carried out
    # A dashboard goes on, and saving it as the page has it changes no word that was there before.
    board = get(c, "dashboard")
    assert [x["cards"][0]["title"] for x in board["rows"]] == ["To buy of an excluded material", "To buy"]
    assert [x["total"] for x in looked(c)["cards"]] == [0, 0]
    was = Dashboard.objects.get(user=me).rows
    r = post(c, "/api/dashboard", rows=board["rows"][::-1], slicers=["month"], version=board["version"])
    assert r.status_code == 200 and Dashboard.objects.get(user=me).rows == was[::-1]
    # An old window cannot change a task that is not there, nor read its notice: both come back as they were.
    kept = [*Task.objects.order_by("pk").values()], TaskLine.objects.count()
    for kind in ("material", "delivery", "step"):
        for what, more in (("say", {"words": "x", "key": str(uuid.uuid4())}), ("done", {"version": 1})):
            assert post(c, f"/api/tasks/{given[kind]}/{what}", **more).status_code == 404
    assert post(other, "/api/tasks", **task | {"key": str(uuid.uuid4())}).status_code == 404
    assert post(other, "/api/tasks", **task | {"names": "QUIRK-77"}).status_code == 400
    assert ([*Task.objects.order_by("pk").values()], TaskLine.objects.count()) == kept
    words = [x["words"] for x in get(c, "promises", supplier="supplier:Test Vendor")["promises"]]
    assert words == ["RM-02 comes with an excluded material."]
    assert post(c, "/api/notices/read", until=2**62).json()["unread"] == 0

    back(c, (CODE, UNIT), (IDLE, UNIT))
    before["upload"] = work().pk
    again = everything(c, before)
    assert {route for route, said in again.items() if SIGN not in said} == silent
    assert len(get(c, "tasks")["rows"]) == 4
    assert get(c, "notices")["unread"] == 3


def test_r042_a_step_that_a_person_wrote_anew_is_theirs_and_stays(c):
    publish(c, files())
    me = User.objects.get().pk
    task = {"title": f"Buy 5 {UNIT} of {CODE}", "words": "", "who": me, "due": None, "names": [CODE]}
    task |= {"about": {"kind": "order", "key": "P/MO/00001"}}
    theirs, moved = (post(c, "/api/tasks", **task | {"key": str(uuid.uuid4())}).json()["id"] for _ in range(2))
    new = {"version": 1, "title": "Count the shelf", "words": "", "due": None}
    assert post(c, f"/api/tasks/{theirs}/change", **new).status_code == 200
    assert (
        post(c, f"/api/tasks/{moved}/change", **new | {"title": task["title"], "due": "2026-12-28"}).status_code == 200
    )
    exclude(c, (CODE, UNIT))
    assert [x["id"] for x in get(c, "tasks")["rows"]] == [theirs]


def test_r042_a_delivery_in_a_unit_that_nobody_asks_for_goes_with_its_code(c):
    """Nobody could exclude it for itself: the plan knows no material in boxes."""
    lots = [receipt_row("IN/BOX", NOV, 2, CODE, "BOX") | {"Contact": "Quirk Supplies"}]
    publish(c, files(receipts=lots))
    me = c.get("/api/me").json()["user"]["id"]
    task = {"title": "Ask for it", "words": "", "who": me, "due": None}
    task["about"] = {"kind": "delivery", "key": f"IN/BOX|{CODE}|BOX"}
    keys = (f"00000000-0000-4000-8000-00000000000{i}" for i in range(9))
    given = lambda: post(c, "/api/tasks", **task, key=next(keys)).status_code  # noqa: E731
    seen = lambda: SIGN in str([get(c, x) for x in ("buying", "find?q=quirk", "tasks")]).lower()  # noqa: E731
    assert given() == 200
    exclude(c, (IDLE, UNIT))
    assert seen()
    exclude(c, (CODE, UNIT))
    assert not seen() and given() == 404
    publish(c, files())  # it has arrived, so the plan does not know it any more
    assert not seen() and get(c, "revision", team=1)["tasks"]["mine"] == 0
    publish(c, files(receipts=lots))
    back(c, (CODE, UNIT))
    assert seen() and given() == 200


def test_r042_a_fault_in_a_line_goes_with_the_material_of_that_line_alone(c):
    """The code counts by the metre as well. The two lines without a category say the same and differ in the unit."""
    day = date(2026, 12, 7)
    orders = [
        order_row("P/MO/00001", day, 8, CODE, UNIT), order_row(None, None, 5, CODE, UNIT, category=None),
        order_row("P/MO/00002", day, 2, CODE, "M"), order_row(None, None, 5, CODE, "M", category=None),
    ]  # fmt: skip
    publish(c, files(orders=orders))
    of = lambda: {x["ref"] for x in get(c, "findings", kind="no_category")["rows"]}  # noqa: E731
    assert of() == {"P/MO/00001", "P/MO/00002"}
    exclude(c, (CODE, UNIT))
    assert of() == {"P/MO/00002"}
    back(c, (CODE, UNIT))
    assert of() == {"P/MO/00001", "P/MO/00002"}


def test_r042_the_lists_of_the_team_stay_cheap_with_many_materials_and_many_excluded(c):
    """By the price that PostgreSQL itself puts on them, which is the same on a slow machine. From 100,000 on it compiles
    a question before it asks it, and a page then waits for seconds."""
    publish(c, files())
    plan, who = Site.objects.get().active, User.objects.get()
    like = {"name": "", "category": "", "unread": 0, "months": []}
    one = Material.objects.filter(batch=plan).values().first()
    Material.objects.bulk_create(Material(**one | like | {"n": 1000 + i, "code": f"MANY-{i}"}) for i in range(5000))
    Excluded.objects.bulk_create(Excluded(code=f"MANY-{i}", uom=UNIT, why="", by=who, version=1) for i in range(400))
    for rows in (Turn.objects.filter(until=None), Notice.objects.filter(to=who)):
        [asked_] = json.loads(left_out.shown(rows).explain(format="json"))
        assert asked_["Plan"]["Total Cost"] < 10_000, rows.model
