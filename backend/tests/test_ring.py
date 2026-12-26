"""The action ring of each person: what the server keeps of it, for whom, and what it refuses. What stands in the ring
and what a press does is in frontend/src/ring/ring.test.tsx."""

from threading import Barrier, Thread

import pytest
from django.contrib.auth import get_user_model
from django.db import connection

from planning.models import Event, Ring
from planning.ring import HREF_MOST, LABEL_MOST, MACROS_MOST, PLACES, STEPS_MOST
from tests.test_server import person, post

pytestmark = pytest.mark.django_db
PLACED = ["morning", "go", "show", "excel", "search", "last", "own-1"]
STEP = {"label": "Procurement, By Material", "href": "/procurement?view=material&q=Cable+%C3%84"}
MACRO = {"id": "own-1", "label": "Cables of the week", "steps": [STEP, {"label": "Overview", "href": "/overview"}]}


@pytest.fixture
def c():
    return person()


def ring(c):
    r = c.get("/api/ring")
    assert r.status_code == 200, r.json()
    return r.json()


def keep(c, places=PLACED, macros=(MACRO,), version=0, status=200):
    r = post(c, "/api/ring", places=places, macros=list(macros), version=version)
    assert r.status_code == status, r.json()
    return r.json()


def test_a_ring_comes_back_as_it_was_kept_on_every_computer(c):
    assert ring(c) == {"places": [], "macros": [], "version": 0}  # nobody touched it: the page has its own
    assert keep(c) == ring(c) == {"places": PLACED, "macros": [MACRO], "version": 1}
    other = c.__class__(headers={"host": "localhost"})
    other.force_login(get_user_model().objects.get(username="planner"))
    assert ring(other) == ring(c)
    assert keep(c, places=[], macros=[], version=1) == {"places": [], "macros": [], "version": 2}


def test_a_macro_can_take_the_list_of_a_page_as_excel(c):
    """The steps of the assistant are kept with it (frontend/src/run): the page is opened and its file is taken."""
    macro = MACRO | {"steps": [STEP, STEP | {"do": "excel"}]}
    assert keep(c, macros=[macro])["macros"] == [macro]


def test_somebody_else_has_a_ring_of_their_own_also_who_only_looks(c):
    keep(c)
    reader = person("reader", publish=False)
    assert ring(reader)["version"] == 0
    keep(reader, macros=[])
    assert ring(c)["macros"] == [MACRO] and ring(reader)["macros"] == []
    nobody = c.__class__(headers={"host": "localhost"})
    assert nobody.get("/api/ring").status_code == post(nobody, "/api/ring").status_code == 401
    assert not Event.objects.filter(what__contains="ring").exists()  # personal: it stands in no record


def test_a043_a_step_can_lead_to_a_page_with_several_choices_in_its_filters(c):
    href = "/procurement?supplier=" + "%1F".join(f"supplier%3ATest+Vendor+{i}" for i in range(100))
    assert 1000 < len(href) <= HREF_MOST
    steps = [STEP | {"href": href}] * STEPS_MOST
    macros = [MACRO | {"id": f"own-{i}", "steps": steps} for i in range(1, MACROS_MOST + 1)]
    assert keep(c, macros=macros)["macros"] == macros


def test_two_windows_change_one_ring_and_the_second_is_told(c):
    keep(c)
    keep(c, macros=[], version=1)
    late = keep(c, places=[], version=1, status=409)
    assert late["code"] == "changed" and late["ring"] == ring(c) == {"places": PLACED, "macros": [], "version": 2}
    assert keep(c, version=0, status=409)["code"] == "changed"  # a window from before there was any


@pytest.mark.parametrize(
    "href",
    ["https://example.com", "//example.com", "javascript:alert(1)", "overview", "/\\example.com", "/orders?q=a b", "/orders#x", "", 7, None,
     "/overview\n", "/orders?q=" + "x" * HREF_MOST],
)  # fmt: skip
def test_a_step_leads_to_a_page_of_nexus_and_nowhere_else(c, href):
    keep(c, macros=[MACRO | {"steps": [STEP | {"href": href}]}], status=400)
    assert ring(c)["version"] == 0


@pytest.mark.parametrize(
    "wrong",
    [
        {"places": PLACED[:-1]},
        {"places": [*PLACED, "late"]},
        {"places": ["go"] * PLACES},
        {"places": [*PLACED[:-1], "<b>"]},
        {"places": [*PLACED[:-1], 7]},
        {"places": "go"},
        {"places": None},
        {"macros": None},
        {"macros": [MACRO, MACRO]},
        {"macros": [MACRO | {"label": " "}]},
        {"macros": [MACRO | {"label": "x" * (LABEL_MOST + 1)}]},
        {"macros": [MACRO | {"label": "a\0"}]},
        {"macros": [MACRO | {"steps": []}]},
        {"macros": [MACRO | {"steps": [STEP] * (STEPS_MOST + 1)}]},
        {"macros": [MACRO | {"steps": [STEP | {"run": "x"}]}]},
        {"macros": [MACRO | {"steps": [STEP | {"do": "publish"}]}]},
        {"macros": [MACRO | {"rows": [1]}]},
        {"macros": [MACRO | {"id": "../x"}]},
        {"macros": ["x"]},
        {"macros": [MACRO | {"id": f"own-{i}"} for i in range(MACROS_MOST + 1)]},
        {"version": "0"},
        {"version": True},
        {"version": -1},
        {"version": None},
    ],
)
def test_what_is_no_ring_is_refused_and_nothing_of_it_stays(c, wrong):
    asked = {"places": PLACED, "macros": [MACRO], "version": 0} | wrong
    r = post(c, "/api/ring", **asked)
    assert r.status_code == 400 and r.json()["message"], r.json()
    assert not Ring.objects.exists()


@pytest.mark.django_db(transaction=True)
def test_of_two_at_the_same_moment_one_is_kept_and_the_other_told(c):
    user = get_user_model().objects.get(username="planner")
    ready, said = Barrier(2), []

    def one(macros):
        mine = c.__class__(headers={"host": "localhost"})
        mine.force_login(user)
        ready.wait()
        said.append(post(mine, "/api/ring", places=PLACED, macros=macros, version=0).status_code)
        connection.close()

    both = [Thread(target=one, args=(m,)) for m in ([], [MACRO])]
    for t in both:
        t.start()
    for t in both:
        t.join()
    assert sorted(said) == [200, 409] and ring(c)["version"] == 1
