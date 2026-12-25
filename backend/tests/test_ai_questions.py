"""The list of questions for the real provider (tools/answers.py): that it fits the made-up plant, and that what it is
held against can fail. What the provider answers is seen at the server alone."""

from collections import Counter
from types import SimpleNamespace

import pytest
from django.utils import timezone

from tools import answers
from tools.answers import Got


@pytest.fixture
def cases(db, monkeypatch, settings):
    monkeypatch.setattr("django.core.management.call_command", lambda *a, **k: None)
    answers.set_up(timezone.localdate())
    return {c.name: c for c in answers.cases(answers.Plant())}


def test_every_question_has_its_truth_and_none_is_passed_by_saying_nothing(cases):
    kinds = Counter(c.trap for c in cases.values())
    assert kinds[False] >= 55 and kinds[True] >= 20
    assert all(c.checks and c.asks for c in cases.values())
    empty = Got("done", text="Yes.", shown=[{"series": []}])
    passed = {c.name for c in cases.values() if not answers.faults_of(c, empty)}
    assert passed <= {"an order that can start", "what a word means"}
    assert answers.faults_of(cases["orders ready"], Got("failed", "away")) == ["no answer: away"]


def test_a_right_answer_passes_and_a_wrong_figure_does_not(cases):
    from planning.models import Order, Site

    ready = Order.objects.filter(batch=Site.objects.get(pk=1).active, status="ready").count()
    case = cases["orders ready"]
    assert answers.faults_of(case, Got("done", text=f"{ready} orders are ready now.", values=[ready])) == []
    assert answers.faults_of(case, Got("done", text="They are ready.", values=[ready + 1]))
    assert answers.faults_of(case, Got("done", text="جاهز", values=[ready])) == ["is in Arabic"]
    step = Got("done", text="It waits.\nFirst step: call them.", names=[("order", "P/MO/1")])
    assert answers.first_step()(step) == "" and answers.first_step("Buy")(step) and answers.no_step(step)


def test_it_runs_in_no_other_database(monkeypatch):
    monkeypatch.setattr("sys.argv", ["answers"])
    monkeypatch.setenv("POSTGRES_DB", "nexus")
    monkeypatch.setattr(answers, "set_up", lambda day: pytest.fail("it was about to write"))
    with pytest.raises(SystemExit, match="nexus_answers"):
        answers.main()


def test_an_answer_is_read_as_the_person_reads_it():
    places = {
        "n1": {"value": 12, "unit": "PC"},
        "M1": {"label": "CODE-1", "kind": "material", "name": "Wire"},
        "p1": {"what": "proposal", "act": "task", "title": "Buy"},
    }
    text = "[[M1]] needs [[n1]].\n[[p1]]"
    assert answers.readable(text, places) == "CODE-1 needs 12 PC.\n<task: Buy>"
    got = SimpleNamespace(shown=[places["p1"]])
    assert answers.shows("proposal:task")(got) == "" and answers.shows("proposal:view")(got)
