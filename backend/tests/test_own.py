"""What a person set for themselves: what the server keeps, for whom, and what it refuses. What the pages do with it is
in frontend/src/own.test.ts and tour.test.tsx."""

import pytest
from django.contrib.auth import get_user_model

from planning.models import Event
from team.models import Setting
from team.own import NAMES_MOST, SAID_MOST
from tests.test_server import person, post

pytestmark = pytest.mark.django_db
WIDTHS = {"widths": {"ref": 180}, "order": ["ref", "state"], "hidden": {"qty": True}}


@pytest.fixture
def c():
    return person()


def own(c):
    return c.get("/api/me").json()["own"]


def keep(c, said, status=200):
    r = post(c, "/api/me/own", own=said)
    assert r.status_code == status, r.json()
    return r.json()


def test_what_was_set_is_there_on_every_computer_and_comes_with_who_is_there(c):
    assert own(c) == {}
    keep(c, {"table.orders": WIDTHS, "tour": 1})
    keep(c, {"table.orders": WIDTHS | {"order": []}, "size": {"text": "large"}})
    assert own(c) == {"table.orders": WIDTHS | {"order": []}, "tour": 1, "size": {"text": "large"}}
    other = c.__class__(headers={"host": "localhost"})
    other.force_login(get_user_model().objects.get(username="planner"))
    assert own(other) == own(c)


def test_what_is_taken_back_is_as_nexus_begins(c):
    keep(c, {"tour": 1, "menu.narrow": True})
    keep(c, {"tour": None, "never.set": None})
    assert own(c) == {"menu.narrow": True}


def test_it_is_of_one_person_also_of_who_only_looks(c):
    keep(c, {"tour": 1})
    reader = person("reader", publish=False)
    assert own(reader) == {}
    keep(reader, {"tour": 2})
    assert (own(c), own(reader)) == ({"tour": 1}, {"tour": 2})
    nobody = c.__class__(headers={"host": "localhost"})
    assert own(nobody) is None and post(nobody, "/api/me/own", own={"tour": 1}).status_code == 401
    assert not Event.objects.filter(what__contains="own").exists()  # personal: it stands in no record


@pytest.mark.parametrize(
    "said",
    [None, {}, [], "tour", {"": 1}, {"Tour": 1}, {"a b": 1}, {"../me": 1}, {"tour\n": 1}, {"a" * 81: 1},
     {"tour": "x" * SAID_MOST}, {"tour": "a\0b"}, {"tour": {"\0": 1}}, {"tour": "\ud800"}, {"tour": float("nan")}],
)  # fmt: skip
def test_what_cannot_be_kept_is_refused_whole(c, said):
    keep(c, {"size": 1} | said if isinstance(said, dict) and said else said, status=400)
    assert own(c) == {}


def test_an_account_keeps_so_many_and_no_more(c):
    keep(c, {f"table.t{i}": i for i in range(NAMES_MOST)})
    assert keep(c, {"one.more": 1}, status=400)["code"] == "too_many"
    keep(c, {"table.t0": "again"})
    keep(c, {"table.t1": None, "one.more": 1})
    assert Setting.objects.count() == NAMES_MOST and own(c)["one.more"] == 1
