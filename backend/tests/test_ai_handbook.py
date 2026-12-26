"""What Ask AI knows of Nexus itself (ai/handbook.py). That it is what the pages say is held in the frontend, by
`src/handbook.test.ts`."""

import re

import pytest

from ai import handbook
from ai.handbook import BOOK, PAGES, TASKS, TOOL, page_name
from ai.ledger import Ledger
from ai.models import Talk
from ai.offered import TOOLS, carried_out
from ai.tools import Desk
from planning.models import Site, User
from planning.reports import REPORTS
from team.models import Grant
from team.rights import RIGHTS, may
from tests.make import fixture
from tests.test_ai import Made, ask, calls, is_there, says
from tests.test_server import person, publish

LOOK = {"page": "", "task": "", "words": []}


@pytest.fixture
def here(db, settings, tmp_path):
    settings.UPLOADS = tmp_path
    c = person()
    publish(c, fixture())
    is_there()
    return c


@pytest.fixture
def desk(here):
    return Desk(User.objects.get(), Site.objects.select_related("active").get(pk=1), Ledger())


def viewer() -> User:
    user = User.objects.create_user("reader", password="x" * 20)
    Grant.objects.create(user=user, right="assistant")
    return user


def told(desk, **given) -> str:
    said, refused = carried_out(desk, "explain", LOOK | given)
    assert not refused, said
    return said


def test_every_page_task_and_word_can_be_said_again_as_it_was_told(desk):
    """Its figures as symbols, and everything else letter for letter: what is told would be shown as an answer."""
    whole = [told(desk, page=x["name"]) for x in PAGES.values()] + [told(desk, task=x) for x in TASKS]
    whole += [told(desk, words=[x["name"]]) for x in BOOK["words"]]
    figure = re.compile(r"\b(a\d+)=[\d.]+")
    for said in whole:
        again = re.sub(r"^#+ ", "", figure.sub(r"[[\1]]", said), flags=re.M)
        assert desk.ledger.faults(again) == [], said
        assert "ATC" not in said


def test_a_person_hears_only_of_what_their_account_may_do(desk):
    of = Desk(viewer(), desk.site, Ledger())
    rights = {x["right"] for x in [*PAGES.values(), *TASKS.values()] if x.get("right")}
    assert rights <= {*RIGHTS}
    for right in (x for x in rights if not may(of.user, x)):
        for name, page in ((x["name"], x) for x in PAGES.values() if x.get("right") == right):
            assert "may not do this" in told(of, page=name) and page["is"] not in told(of, page=name)
        for title in (t for t, x in TASKS.items() if x.get("right") == right):
            said = told(of, task=title)
            assert "may not do this" in said and "Super Admin can" in said and len(said.splitlines()) == 2
    assert "Say why" not in told(of, page="MO Readiness") and "Say why" in told(desk, page="MO Readiness")
    assert "account may not do this" in told(of, words=["Make the account", "New account"])


@pytest.mark.parametrize(
    ("asked", "first"),
    [
        ("Closing balance", "Closing balance (column)"),
        ("closing balances", "Closing balance (column)"),
        ("Data Issue", "Data Issue (state of an order)"),
        ("What is Monthly gap?", "Monthly gap (column)"),
        ("Overdue incoming", "Overdue incoming (a report"),
        ("Material Plan", "Material Plan (a page"),
        ("ribbon", "Who frees them (on the page"),
    ],
)
def test_a_word_is_found_by_its_name_first(desk, asked, first):
    assert told(desk, words=[asked]).splitlines()[1].startswith(f"- {first}")


def test_what_nexus_does_not_say_is_said_to_be_unknown(desk):
    for word in ("Forecast accuracy", "currency", "يعني", "the"):
        assert "Nexus says nothing of this" in told(desk, words=[word])
    assert carried_out(desk, "explain", LOOK)[1] is True


def test_a_right_that_can_be_given_is_told_apart_from_one_that_the_role_can_never_have(desk):
    of = Desk(viewer(), desk.site, Ledger())
    assert "A Super Admin can change the role" in told(of, words=["Say why"])
    assert "which a Super Admin can give" in told(of, words=["Export"])


def test_every_name_finds_itself_also_one_of_small_words_alone(desk):
    for x in handbook._things():
        assert any(y.name == x.name for y in handbook._fitting(x.name)), x.name
    assert told(desk, words=["What to do?"]).splitlines()[1].startswith("- What to do (")


def test_every_report_is_known_by_its_name_and_opens(desk):
    for r in REPORTS:
        told(desk, words=[r.name])
        assert any(x["label"] == r.name and x["href"] == f"/reports/{r.id}" for x in desk.ledger.names.values())


def test_a_place_leads_to_an_address_of_the_handbook_and_to_no_other(desk):
    for x in PAGES.values():
        told(desk, page=x["name"], words=[x["name"]])
    for x in TASKS:
        told(desk, task=x)
    known = {*PAGES, *(f"/guide#{x['id']}" for x in TASKS.values()), *(f"/reports/{r.id}" for r in REPORTS)}
    there = {x["href"] for x in desk.ledger.names.values() if x["kind"] == "page"}
    assert there <= known and {"/orders", "/data/twice", "/guide#print"} <= there


def test_the_page_a_person_is_on_is_known_also_below_another():
    assert page_name("orders") == "MO Readiness"
    assert page_name("data/twice") == PAGES["/data/twice"]["name"]
    assert page_name("reports/late") == "One report, “Overdue incoming”"
    assert [page_name(x) for x in ("", "reports/", "reports/none", "elsewhere", "orders/../x")] == [""] * 5


def test_an_answer_about_a_page_leads_there_and_its_name_is_no_secret_word_afterwards(here):
    made = Made(calls("explain", **LOOK | {"page": "MO Readiness"}), says("It shows every order. See [[G1]]."))
    talk = ask(here, "What is this page for?", made, place={"page": "orders"})
    assert "The person is on the page MO Readiness." in made.sent[0]
    assert talk["asks"][-1]["answer"]["places"]["G1"] == {"kind": "page", "label": "MO Readiness", "href": "/orders"}
    made = Made(says("Yes."))
    ask(here, "Is MO Readiness the page for that?", made, talk=str(Talk.objects.get().key))
    assert "Is MO Readiness the page for that?" in made.sent[0]


def test_the_tool_names_every_page_and_task():
    form = TOOL["input_schema"]["properties"]
    assert TOOL in TOOLS
    assert form["page"]["enum"] == ["", *(x["name"] for x in PAGES.values())]
    assert form["task"]["enum"] == ["", *TASKS] and len({x["id"] for x in TASKS.values()}) == len(TASKS)
    assert len(handbook._BY_NAME) == len(PAGES)
