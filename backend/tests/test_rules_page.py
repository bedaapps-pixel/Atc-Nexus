"""T091: the page that says how Nexus counts has its figures from the calculation (R049)."""

import json
from datetime import date
from decimal import Decimal

import pytest

from engine import rules
from planning import steps
from tests.test_server import person, post

pytestmark = pytest.mark.django_db


def test_t091_the_figures_are_those_of_the_calculation(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda: date(2026, 12, 24))
    assert person().get("/api/rules").json() == {
        "version": steps.RULES,
        "orderStates": ["Confirmed", "In Progress", "To Close"],
        "materialRoots": ["Consumables", "Raw Material"],
        "deliveryStatus": "Ready",
        "tolerance": "0.001",
        "deferralDay": 25,
        "usable": [{"due": "2026-12-24", "from": "2026-12-25"}, {"due": "2026-12-25", "from": "2027-01-01"}],
        "ask": [
            {"start": "2027-01-05", "by": "2027-01-04"},
            {"start": "2027-01-01", "by": "2026-12-31"},
            {"start": "2026-12-28", "by": "2026-12-24"},
        ],
        "months": {"usual": 6, "most": 12},
        "staleAfter": 4,
        "oldStart": 30,
        "stillComing": 60,
    }


CHANGED = {
    "OPEN_STATES": (frozenset({"Confirmed"}), "orderStates", ["Confirmed"]),
    "MATERIAL_ROOTS": (frozenset({"Paint"}), "materialRoots", ["Paint"]),
    "READY_STATUS": ("Waiting", "deliveryStatus", "Waiting"),
    "TOLERANCE": (Decimal("0.500"), "tolerance", "0.5"),
    "DEFERRAL_DAY": (20, "deferralDay", 20),
    "DEFAULT_MONTHS": (3, "months", {"usual": 3, "most": 12}),
    "MAX_MONTHS": (9, "months", {"usual": 6, "most": 9}),
    "STALE_AFTER": (7, "staleAfter", 7),
    "OLD_START": (45, "oldStart", 45),
    "STILL_COMING": (90, "stillComing", 90),
}


@pytest.mark.parametrize("name", CHANGED)
def test_t091_a_changed_figure_in_the_rules_changes_the_answer(monkeypatch, name):
    figure, where, said = CHANGED[name]
    monkeypatch.setattr(rules, name, figure)
    assert json.loads(person().get("/api/rules").content)[where] == said


def test_t091_the_examples_follow_the_day_of_the_rule(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda: date(2026, 12, 24))
    monkeypatch.setattr(rules, "DEFERRAL_DAY", 20)
    r = person().get("/api/rules").json()
    assert r["usable"] == [{"due": "2026-12-19", "from": "2026-12-20"}, {"due": "2026-12-20", "from": "2027-01-01"}]
    assert r["ask"][2] == {"start": "2026-12-23", "by": "2026-12-19"}


@pytest.mark.parametrize("day", [1, 2, 28, 31])
def test_t091_any_day_of_a_month_can_be_the_rule(monkeypatch, day):
    monkeypatch.setattr(rules, "DEFERRAL_DAY", day)
    r = person().get("/api/rules").json()
    assert all(rules.usable_on(date.fromisoformat(x["by"])) <= date.fromisoformat(x["start"]) for x in r["ask"])


def test_t091_who_only_reads_sees_it_and_nobody_changes_it():
    assert person("reader", publish=False).get("/api/rules").status_code == 200
    assert post(person(), "/api/rules", deferralDay=1).status_code == 405
