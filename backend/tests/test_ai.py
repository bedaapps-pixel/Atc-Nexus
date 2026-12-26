"""The assistant, with a provider that says what a test tells it to: what leaves Nexus, what is shown of what comes back,
who may ask and how much, and who answers when the container is stopped or the plan is another one."""

import io
import json
import uuid
from collections.abc import Callable
from dataclasses import replace
from datetime import timedelta
from decimal import Decimal
from itertools import pairwise

import pytest
from django.core.management import CommandError, call_command
from django.test import Client
from django.utils import timezone

from ai import money, provider
from ai.asker import answer
from ai.ledger import Ledger
from ai.management.commands.assist import LEFT_ALONE, Assistant, clean_up, take
from ai.models import KEPT_FOR, Ask, Setting, Spent, Talk
from ai.names import Names, _of_plan, hidden, of_people, of_plan
from ai.offered import DO, TOOLS, carried_out
from ai.prompt import SYSTEM
from ai.provider import Away, Reply
from ai.tables import NEVER, TABLES, is_sent
from ai.tools import Desk, _said
from planning.models import Batch, Event, Receipt, Site, User
from planning.reports import REPORTS
from planning.reports.frame import Col, of
from planning.search import typed
from team.models import Grant, Notice
from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_buying import use
from tests.test_server import PASSWORD, person, post
from tests.test_steps import by

pytestmark = pytest.mark.django_db

SECRET_CODE, SECRET_ORDER, SECRET_SUPPLIER = "RM-0147", "P/MO/00321", "Hidden Trading Co."


@pytest.fixture(autouse=True)
def day(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)


@pytest.fixture
def c() -> Client:
    return person()


@pytest.fixture
def here(c):
    """A plan in use, and the assistant's container with a key."""
    use(
        [
            order(SECRET_ORDER, CUTOFF + timedelta(days=3), line(8, SECRET_CODE)),
            order("P/MO/00322", CUTOFF + timedelta(days=5), line(7, SECRET_CODE), line(2, "RM-0148")),
        ],
        [stock(10, 0, 4, SECRET_CODE), stock(0, 0, 0, "RM-0148")],
        [by(receipt(4, CUTOFF + timedelta(days=4), SECRET_CODE), SECRET_SUPPLIER)],
    )
    is_there()


def is_there(**more) -> None:
    Setting.now()
    Setting.objects.update(**{"has_key": True, "seen_at": timezone.now()} | more)


def says(text: str) -> Reply:
    return Reply([{"type": "text", "text": text}], "end_turn", provider.Used(1000, 100, 0, 0))


def calls(name: str, **given) -> Reply:
    use_of = {"type": "tool_use", "id": f"t{uuid.uuid4().hex}", "name": name, "input": given}
    return Reply([use_of], "tool_use", provider.Used(1000, 100, 0, 0))


NOTHING = {
    "where": [], "columns": [], "group_by": [], "measures": [], "sort_by": "", "largest_first": True, "limit": 0,
    "months": 6, "from_month": "",
}  # fmt: skip


def table(name: str, **more) -> Reply:
    return calls("ask_table", **NOTHING | {"table": name} | more)


class Made:
    """Says one thing after the other, and keeps what it was sent. A function is called with it."""

    model = provider.MODEL

    def __init__(self, *said: Reply | Exception | Callable):
        self.said, self.sent = [*said], []

    def say(self, system, tools, messages) -> Reply:
        self.sent.append(json.dumps([system, tools, messages], ensure_ascii=False))
        one = self.said.pop(0)
        if isinstance(one, Exception):
            raise one
        return one if isinstance(one, Reply) else one(messages)


def ask(c: Client, question: str = "What is short?", made: Made | None = None, **more) -> dict:
    r = post(c, "/api/ai/ask", key=str(uuid.uuid4()), question=question, **more)
    assert r.status_code == 200, r.json()
    if made is None:
        return r.json()
    answer(take(), made)
    return c.get(f"/api/ai/talks/{r.json()['key']}").json()


# ------------------------------------------------------------------ from the question to the answer


def test_a_question_goes_out_without_names_and_its_answer_comes_back_with_figures_of_nexus(c, here):
    made = Made(table("materials"), says("[[M1]] is one of [[a1]] materials."))
    talk = ask(c, f"Why is {SECRET_ORDER} waiting for {SECRET_CODE} of {SECRET_SUPPLIER}?", made)
    x = talk["asks"][-1]
    assert (x["state"], x["why"]) == ("done", "")
    assert x["answer"]["places"]["a1"]["value"] == 2 and x["answer"]["places"]["M1"]["label"] == SECRET_CODE
    assert x["answer"]["about"][0]["table"] == "materials"
    for sent in made.sent:
        for secret in (SECRET_ORDER, SECRET_CODE, SECRET_SUPPLIER, "planner", "Pat", "RM-0148", "P/MO/00322"):
            assert secret not in sent, secret
    assert Ask.objects.get().cost == 2 * money.cost(provider.MODEL, provider.Used(1000, 100, 0, 0)) > 0
    assert Spent.objects.get().asks == 1 and Spent.objects.get().cost == Ask.objects.get().cost


def test_no_name_of_the_plan_leaves_nexus_whatever_is_asked_for(c, here):
    """Every table with all its columns, and every thing that can be looked at."""
    site = Site.objects.select_related("active").get()
    desk = Desk(User.objects.get(), site, Ledger())
    said = []
    for t in TABLES.values():
        text, refused = carried_out(desk, "ask_table", NOTHING | {"table": t.id, "columns": [*t.by_id]})
        assert refused == t.id.startswith("changed_"), text  # with one plan alone; test_ai_makes.py has two
        said.append(text)
    for word in (SECRET_ORDER[-5:], SECRET_CODE, SECRET_SUPPLIER[:6]):
        said.append(carried_out(desk, "find", {"text": word})[0])
    for symbol in [*desk.ledger.names]:
        text, refused = carried_out(desk, "look_at", {"symbol": symbol})
        said += [] if refused else [text]
    whole = "\n".join(said)
    assert len(whole) > 1000
    for secret in (SECRET_ORDER, "P/MO/00322", SECRET_CODE, "RM-0148", SECRET_SUPPLIER, "planner"):
        assert secret not in whole, secret
    # One that is written otherwise, or together with another word, is a name as well.
    for part in (typed(SECRET_CODE), typed(SECRET_SUPPLIER).split()[0]):
        assert part not in typed(whole), part


def test_what_nobody_has_looked_at_yet_stays_in_nexus(c, here):
    """A column or a word of the panel that is new may name somebody."""
    desk = Desk(User.objects.get(), Site.objects.select_related("active").get(), Ledger())
    new = Col("buyer", "Buyer", of("buyer"))
    assert not is_sent("late", new) and is_sent("late", replace(new, kind="number"))
    assert _said(desk, {"kind": "buy", "buyer": "Somebody", "inside": {"buyer": "Somebody"}}, "", "") == ["kind: buy"]
    # Those that are left out today, by name: whoever adds a column decides about it here or in `tables.OPEN`.
    left = {(r.id, x.id) for r in REPORTS for x in r.columns if not is_sent(r.id, x)}
    assert {x for _, x in left} <= NEVER | {"deliveries"}


def test_a_figure_that_the_provider_writes_itself_is_never_shown(c, here):
    made = Made(says("There are 7 of them."), says("There are ٧ of them."), says("Seven less 1."))
    x = ask(c, made=made)["asks"][-1]
    assert (x["state"], x["why"], x["answer"]) == ("failed", "unsure", None)
    assert "written by hand" in made.sent[1]


def test_a_symbol_that_was_never_given_is_refused_and_a_better_answer_is_shown(c, here):
    x = ask(c, made=Made(says("It is [[a99]]."), says("Nexus does not keep that.")))["asks"][-1]
    assert x["state"] == "done" and x["answer"]["text"] == "Nexus does not keep that."


def test_the_next_question_goes_on_and_another_plan_begins_anew(c, here):
    first = ask(c, made=Made(says("Fine.")))
    made = Made(says("Still fine."))
    ask(c, "And then?", made, talk=first["key"])
    assert "What is short?" in made.sent[0] and Talk.objects.count() == 1
    Site.objects.update(revision=99)
    made = Made(says("New."))
    talk = ask(c, "Now?", made, talk=first["key"])
    assert "What is short?" not in made.sent[0]
    assert [x["question"] for x in talk["asks"]] == ["What is short?", "And then?", "Now?"]


def test_what_was_said_only_grows(c, here):
    """The provider refuses a conversation whose past was changed."""
    made = Made(table("materials"), says("There are 5."), says("There are [[a1]]."), says("Yes."))
    first = ask(c, made=made)
    ask(c, "Sure?", made, talk=first["key"])
    past = [json.loads(x)[2] for x in made.sent]
    for before, after in pairwise(past):
        assert after[: len(before)] == before


def test_a_plan_that_changes_meanwhile_ends_the_question(c, here):
    def other(_):
        Site.objects.update(revision=5)
        return table("materials")

    assert ask(c, made=Made(other))["asks"][-1]["why"] == "plan"


@pytest.mark.parametrize(
    ("said", "why", "trouble"),
    [
        (Away("away"), "away", ""), (Away("key"), "key", "key"), (Away("credit"), "credit", "credit"),
        (ValueError("secret words"), "fault", ""),
        (Reply([], "refusal", provider.Used(1, 1, 0, 0)), "declined", ""),
        (Reply([], "max_tokens", provider.Used(1, 1, 0, 0)), "long", ""),
    ],
)  # fmt: skip
def test_what_goes_wrong_is_said_and_the_next_question_works(c, here, said, why, trouble):
    x = ask(c, made=Made(said))["asks"][-1]
    assert (x["state"], x["why"]) == ("failed", why) and Setting.now().trouble == trouble
    assert ask(c, made=Made(says("Fine.")))["asks"][-1]["state"] == "done" and Setting.now().trouble == ""


def test_an_answer_that_broke_its_form_is_asked_for_once_more(c, here):
    broken = Reply([], "schema_enforcement_failed", provider.Used(1, 1, 0, 0))
    assert ask(c, made=Made(broken, says("Fine.")))["asks"][-1]["state"] == "done"
    assert ask(c, made=Made(broken, broken))["asks"][-1]["why"] == "fault"


def test_a_question_that_goes_on_looking_ends(c, here):
    made = Made(*[table("materials")] * 20)
    assert ask(c, made=made)["asks"][-1]["why"] == "steps" and len(made.sent) == 9
    assert "last thing you could look up" in made.sent[-1]


# ------------------------------------------------------------------ who may, and how much


def test_it_is_closed_until_it_is_opened_for_somebody(c, here):
    reader = person("reader", publish=False)
    assert reader.get("/api/ai").status_code == 403
    assert "assistant" not in reader.get("/api/me").json()["rights"]
    pk = User.objects.get(username="reader").pk
    r = post(c, f"/api/ai/people/{pk}", on=True)
    assert r.status_code == 200 and next(p for p in r.json()["people"] if p["id"] == pk)["on"] is True
    assert reader.get("/api/ai").json() == {"why": "", "words": "", "voice": False, "talk": None}
    assert Notice.objects.filter(to=pk).count() == 1 and Event.objects.filter(what="rights_changed").count() == 1
    post(c, f"/api/ai/people/{pk}", on=True)  # nothing changes, so nothing is written
    assert Event.objects.filter(what="rights_changed").count() == 1
    post(c, f"/api/ai/people/{pk}", on=False)
    assert reader.get("/api/ai").status_code == 403


def test_a_super_admin_has_it_with_the_role(c, here):
    me = User.objects.get()
    assert post(c, f"/api/ai/people/{me.pk}", on=False).json()["code"] == "given"
    assert post(c, "/api/ai/people/9999", on=True).status_code == 404
    assert post(c, f"/api/ai/people/{me.pk}", on="yes").status_code == 400


def test_somebody_whose_right_is_taken_meanwhile_gets_no_answer(c, here):
    reader = person("reader", publish=False)
    Grant.objects.create(user=User.objects.get(username="reader"), right="assistant")

    def taken(_):
        Grant.objects.filter(right="assistant").delete()
        return table("materials")

    post(reader, "/api/ai/ask", key=str(uuid.uuid4()), question="What?")
    answer(take(), Made(taken))
    assert Ask.objects.get().why == "not_allowed"


def test_speaking_is_closed_until_it_is_opened(c, here, tmp_path, settings):
    settings.SITE = tmp_path
    (tmp_path / "index.html").write_text("<p>")
    page = lambda: c.get("/overview")["Permissions-Policy"]  # noqa: E731
    assert (c.get("/api/ai").json()["voice"], c.get("/api/ai/settings").json()["voice"]) == (False, False)
    assert "microphone=()" in page()
    r = post(c, "/api/ai/voice", on=True)
    assert r.json()["voice"] is True and r.json()["version"] == 1
    assert c.get("/api/ai").json()["voice"] is True
    assert "microphone=(self)" in page() and "camera=()" in page()
    assert "microphone=()" in c.get("/api/ai")["Permissions-Policy"]
    post(c, "/api/ai/voice", on=True)
    assert Event.objects.filter(what="ai_voice").count() == 1  # nothing changed the second time
    assert post(c, "/api/ai/voice", on="yes").status_code == 400
    post(c, "/api/ai/voice", on=False)
    assert "microphone=()" in page()


def test_the_limits_are_those_of_the_settings(c, here):
    r = post(c, "/api/ai/settings", version=1, month=0.004, day=2)
    assert r.json()["month"]["most"] == 0  # to the cent
    assert post(c, "/api/ai/settings", version=1, month=5, day=2).json()["code"] == "changed"
    r = post(c, "/api/ai/settings", version=2, month=0.01, day=2)
    assert r.status_code == 200 and Event.objects.filter(what="ai_changed").count() == 3  # one of them was refused
    ask(c, made=Made(table("materials"), says("Fine.")))
    assert ask(c, made=Made(table("materials"), table("materials")))["asks"][-1]["why"] == "month"
    r = post(c, "/api/ai/ask", key=str(uuid.uuid4()), question="More?")
    assert (r.status_code, r.json()["code"]) == (409, "month")
    post(c, "/api/ai/settings", version=3, month=None, day=2)
    assert c.get("/api/ai").json()["why"] == "day"
    post(c, "/api/ai/settings", version=4, month=None, day=None)
    assert c.get("/api/ai").json()["why"] == ""
    # Yesterday's questions are of yesterday, and those of last month are not in this one.
    Spent.objects.update(day=CUTOFF - timedelta(days=40))
    assert c.get("/api/ai/settings").json()["month"]["spent"] == 0


@pytest.mark.parametrize("bad", [-1, "x", True, 1e9, "nan", [1]])
def test_a_limit_that_is_none_is_refused(c, here, bad):
    assert post(c, "/api/ai/settings", version=1, month=bad, day=None).status_code == 400
    assert post(c, "/api/ai/settings", version=1, month=None, day=bad).status_code == 400


def test_without_its_container_or_a_plan_it_says_so_and_everything_else_works(c, here):
    Setting.objects.update(seen_at=timezone.now() - timedelta(minutes=5))
    assert c.get("/api/ai").json()["why"] == "off"
    is_there(has_key=False)
    assert c.get("/api/ai").json()["why"] == "off"
    r = post(c, "/api/ai/ask", key=str(uuid.uuid4()), question="What?")
    assert (r.status_code, r.json()["code"]) == (409, "off") and not Ask.objects.exists()
    is_there()
    Site.objects.update(active=None)
    assert c.get("/api/ai").json()["why"] == "no_plan"


# ------------------------------------------------------------------ one question at a time, and only one's own


def test_a_second_press_is_the_same_question_and_another_waits(c, here):
    """One in each conversation, and two of one person at once: the third would take the place of somebody else."""
    key = str(uuid.uuid4())
    one = post(c, "/api/ai/ask", key=key, question="What?").json()
    assert post(c, "/api/ai/ask", key=key, question="What?").json() == one and Ask.objects.count() == 1

    def another(**more):
        r = post(c, "/api/ai/ask", key=str(uuid.uuid4()), question="And?", **more)
        return r.status_code, r.json().get("code")

    assert another(talk=one["key"]) == (409, "busy")
    assert another() == (200, None) and another() == (409, "busy")
    assert Talk.objects.count() == 2 == Spent.objects.get().asks


def test_nobody_reads_or_stops_what_somebody_else_asked(c, here):
    key = str(uuid.uuid4())
    talk = post(c, "/api/ai/ask", key=key, question="Mine").json()
    other = person("other")
    assert other.get(f"/api/ai/talks/{talk['key']}").status_code == 404
    assert post(other, "/api/ai/stop", key=key).status_code == 404
    assert post(other, "/api/ai/rate", key=key, good=True).status_code == 404
    assert post(other, "/api/ai/ask", key=str(uuid.uuid4()), question="And?", talk=talk["key"]).status_code == 404
    assert post(other, "/api/ai/ask", key=key, question="Same key").status_code == 400
    assert other.get("/api/ai").json()["talk"] is None and Ask.objects.get().state == "waiting"


def test_one_that_was_stopped_stays_stopped(c, here):
    talk = ask(c)

    def stopped(_):
        post(c, "/api/ai/stop", key=talk["asks"][0]["key"])
        return says("Too late.")

    answer(take(), Made(stopped))
    x = c.get("/api/ai").json()["talk"]["asks"][0]
    assert (x["state"], x["answer"]) == ("stopped", None)
    assert Spent.objects.get().cost > 0  # it was spent all the same


def test_an_answer_can_be_called_right_or_wrong(c, here):
    x = ask(c, made=Made(says("Fine.")))["asks"][0]
    for good in (True, False, None):
        assert post(c, "/api/ai/rate", key=x["key"], good=good).json()["asks"][0]["good"] is good
    assert post(c, "/api/ai/rate", key=x["key"], good="yes").status_code == 400


@pytest.mark.parametrize(
    "bad",
    [{"question": " "}, {"question": 5}, {"question": "x" * 2001}, {"key": "no"}, {"key": None}, {"talk": "no"}],
)
def test_what_is_no_question_is_refused(c, here, bad):
    r = post(c, "/api/ai/ask", **{"key": str(uuid.uuid4()), "question": "What?"} | bad)
    assert r.status_code == 400 and not Ask.objects.exists()


def test_the_page_and_what_is_open_there_go_along(c, here):
    made = Made(says("Fine."))
    ask(c, "What about this?", made, place={"page": "orders", "kind": "order", "id": SECRET_ORDER, "x": "secret"})
    assert "O1 is open there" in made.sent[0] and "MO Readiness" in made.sent[0]
    assert SECRET_ORDER not in made.sent[0] and "secret" not in made.sent[0]
    ask(c, "And now?", Made(says("Fine.")), place={"kind": "person", "id": ["x"], "page": 5})


# ------------------------------------------------------------------ the container


def test_what_a_stopped_container_left_is_closed_and_old_words_go(c, here):
    ask(c)
    assert take().state == "working" and take() is None
    clean_up()
    assert Ask.objects.get().state == "working"
    Ask.objects.update(began_at=timezone.now() - LEFT_ALONE - timedelta(minutes=1))
    clean_up()
    assert (Ask.objects.get().state, Ask.objects.get().why) == ("failed", "away")
    old = timezone.now() - KEPT_FOR - timedelta(days=1)
    Ask.objects.update(at=old)
    Talk.objects.update(at=old, last_at=old)
    clean_up()
    assert not Ask.objects.exists() and not Talk.objects.exists() and Spent.objects.get().asks == 1


def test_a_question_that_is_cut_off_is_said_to_be_at_once(c, here):
    ask(c)
    here_now = Assistant(None)
    here_now.has.add(take().pk)
    here_now.stop.set()
    here_now.run()
    assert [*Ask.objects.values_list("state", "why")] == [("failed", "away")]


def test_a_key_that_is_wrong_and_a_balance_that_is_used_up_are_told_apart():
    why = provider._why
    assert [why(s, "") for s in (401, 403, 402, 429, 500, 529)] == ["key", "key", "credit", "away", "away", "away"]
    assert why(400, "Your credit balance is too low") == "credit" and why(400, "messages: bad") == ""


def test_the_price_of_a_question():
    million = provider.Used(1_000_000, 1_000_000, 1_000_000, 1_000_000)
    assert money.cost("claude-sonnet-5-6", million) == Decimal("14.60")


# ------------------------------------------------------------------ what the provider is told


def test_every_tool_has_a_form_that_the_provider_takes():
    assert {t["name"] for t in TOOLS} == {*DO}

    def closed(x):
        if isinstance(x, dict):
            if x.get("type") == "object":
                assert x["additionalProperties"] is False and x["required"] == [*x["properties"]]
            assert "nullable" not in x
            for v in x.values():
                closed(v)

    for t in TOOLS:
        assert t["strict"] is True
        closed(t["input_schema"])


def test_the_words_it_works_by_name_every_table_and_nothing_of_the_plant():
    for t in TABLES.values():
        assert t.id in SYSTEM
    assert "ATC" not in SYSTEM and PASSWORD not in SYSTEM


def test_a_name_is_hidden_however_it_is_typed(c, here):
    batch, ledger = [of_plan(Batch.objects.get())], Ledger()
    said = hidden(
        f"ليه {SECRET_ORDER.lower()}، و«{SECRET_CODE}» من hidden متأخر 250؟ والـ{SECRET_CODE}ده؟", batch, ledger
    )
    assert said == "ليه O1، و«M1» من S1 متأخر 250؟ والـM1ده؟"
    joined = f"buy:{SECRET_CODE}|M, supplier:{SECRET_SUPPLIER}, {SECRET_CODE}/RM-0148 of ref={SECRET_ORDER}: 2.5/250"
    assert hidden(joined, batch, ledger) == "buy:M1|M, supplier:S1, M1/M2 of ref=O1: 2.5/250"
    assert hidden(f"Ask {SECRET_SUPPLIER}", batch, ledger).startswith("Ask S1")
    assert "trading" not in hidden(f"Ask {SECRET_SUPPLIER} today", batch, ledger).casefold()


@pytest.mark.parametrize(
    "said",
    [
        "{},", "({})", "[{}]", "{}'s", "{}’s", "{}?", "{}–{}", "{}—{}", "{}-supplied", "→{}←", "{}\u200b", "\u200f{}",
        "{}\u00a0x", "“{}”", "{}\\n", "<{}>", "{}_{}", "~{}~", "لـ{}،", "ال{}", "%{}%", "{}\t{}",
    ],
)  # fmt: skip
def test_whatever_stands_around_a_name_it_is_hidden(c, here, said):
    known = [of_plan(Batch.objects.get())]
    for name in (SECRET_CODE, SECRET_ORDER, SECRET_SUPPLIER.rstrip("."), "Hidden", SECRET_CODE.replace("-", "‑")):
        out = hidden(said.replace("{}", name), known, Ledger())
        assert name.casefold() not in out.casefold() and any(x in out for x in ("M1", "O1", "S1")), (name, out)


def test_names_with_signs_of_their_own_and_parts_of_names():
    of = Names()
    for letter, name in (("M", "RM-01+"), ("M", "RM-01"), ("M", "(X9)"), ("S", "شركة النور")):
        of.add(letter, name)
    ledger = Ledger()
    assert hidden("RM-01+ is not RM-01, and (x9) من لشركة النور", [of], ledger) == "M1 is not M2, and M3 من لS1"
    assert [x["label"] for x in ledger.names.values()] == ["RM-01+", "RM-01", "(X9)", "شركة النور"]


def test_people_are_hidden_by_any_word_of_their_name_also_when_they_left(c, here):
    for name, full, open_ in (("a", "Mona Ali Hassan", True), ("b", "Omar Hassan", True), ("d", "Rami Adel", False)):
        User.objects.create_user(name, password=PASSWORD, first_name=full, is_active=open_)
    ledger = Ledger()
    said = hidden("Ask Ali, Hassan and Adel what the planning says of Omar Hassan's order", [of_people()], ledger)
    assert said == "Ask U1, U2 and U3 what the planning says of U4's order"
    assert ledger.names["U1"]["label"] == "Mona Ali Hassan" and ledger.names["U3"]["label"] == "Rami Adel"
    assert ledger.names["U2"] == {"kind": "person", "label": "Hassan", "part": True}


@pytest.mark.parametrize(
    ("said", "goes_out"),
    [
        ("ما المواد الناقصة على الطلب؟", None), ("Shortages in May 2027, and which one is late", None),
        ("أي شركة متأخرة؟", None), ("What comes from Egypt?", None),
        ("للنجار ولمحمد والنجار", "للU1 ولU2 وU1"), ("ولشركة النور للتجارة، وللنور", "ولS1، وللS1"),
        ("RM-\u061c0147 and Mu\u0308ller", "M1 and U1"), ("RM-0147-B, rm-0147-RM-0148.", "M1, M2-M3."),
        ("RM-0147. Then", "M1. Then"), ("RM-0147-P and rm-0147-b", "M1 and M2"), ("RM-0147.IS", "M1.IS"),
        ("Is Al Nur late? And Nur?", "Is S1 late? And Nur?"), ("ماذا قال حسن على الطلب", "ماذا قال U1 على الطلب"),
        ("ask Grant to grant it", "ask U1 to grant it"), ("GRANT asks", "U1 asks"),
        ("Is general late, or GENERAL?", "Is S1 late, or S1?"), ("the best order", None),
        ("Al-Fanar, al fanar and fanar", "S1, S1 and S1"), ("What says rahman?", "What says U1?"),
    ],
)  # fmt: skip
def test_an_everyday_word_is_no_name_and_a_name_is_none_of_them(c, said, goes_out):
    day = CUTOFF + timedelta(days=4)
    use(
        [order(SECRET_ORDER, CUTOFF + timedelta(days=3), line(8, SECRET_CODE), line(2, "RM-0148"))],
        [stock(0, 0, 9, SECRET_CODE)],
        [
            by(receipt(4, day, SECRET_CODE), "شركة النور للتجارة"),
            by(receipt(3, day, SECRET_CODE), "Egypt Cables"),
            by(receipt(1, day, SECRET_CODE), "Al Nur Trading"),
            by(receipt(1, day, SECRET_CODE), "General"),
            by(receipt(1, day, SECRET_CODE), "The Best Company"),
            by(receipt(1, day, SECRET_CODE), "Al-Fanar Co."),
        ],
    )
    Receipt.objects.update(country="Egypt")
    for i, full in enumerate(
        ("علي النجار", "محمد حسن", "Grant", "May Adel", "Eng One", "Anna M\u00fcller", "Abdel-Rahman Ali")
    ):
        User.objects.create_user(f"u{i}", password=PASSWORD, first_name=full)
    _of_plan.cache_clear()
    ledger = Ledger()
    assert hidden(said, [of_plan(Batch.objects.get()), of_people()], ledger) == (goes_out or said)
    if "-B" in said:
        assert ledger.names["M1"]["label"] == "RM-0147-B"


def test_a_supplier_whose_first_word_another_has_too_is_hidden_and_asked_for(c):
    day = CUTOFF + timedelta(days=4)
    use([order(SECRET_ORDER, CUTOFF + timedelta(days=3), line(8, SECRET_CODE))], [stock(0, 0, 9, SECRET_CODE)],
        [by(receipt(4, day, SECRET_CODE), "Northwind Trading"), by(receipt(3, day, SECRET_CODE), "Northwind Metals"),
         by(receipt(2, day, SECRET_CODE), "ABX Works")])  # fmt: skip
    is_there()
    where = [{"column": "supplier", "op": "is", "values": ["S1"]}]
    made = Made(table("meeting", where=where), calls("find", text="S1"), says("Two."))
    ask(c, "What does northwind bring, and ABX? Not an abx", made)
    assert "What does S1 bring, and S2? Not an abx" in made.sent[0]
    assert "Several are called" in made.sent[1] and "Suppliers: a1=2" in made.sent[2]
    assert not any("orthwind" in x for x in made.sent)


@pytest.mark.parametrize(
    "link",
    [
        "[here](https://e.example/?q=[[S1]])",
        "https://e.example",
        "www.e.example",
        "![](x)",
        "[Open][[c1]](https:[[c1]]//e.example/[[S1]])",
    ],
)
def test_an_answer_leads_nobody_out_of_nexus(c, here, link):
    x = ask(c, made=Made(says(f"Look at {link}"), says(link), says(link)))["asks"][-1]
    assert (x["state"], x["why"], x["answer"]) == ("failed", "unsure", None)


@pytest.mark.parametrize("said", ["[[M1]]([[a1]])", "[[M1]](high voltage)"])
def test_what_only_looks_like_a_link_is_shown(c, here, said):
    assert ask(c, made=Made(table("materials"), says(said)))["asks"][-1]["state"] == "done"


def test_a_conversation_begins_anew_under_other_instructions_and_after_a_fault(c, here, monkeypatch):
    """The provider refuses one that was begun with others, and it would for ever."""
    first = ask(c, made=Made(says("Fine.")))
    monkeypatch.setattr("ai.asker.SYSTEM", SYSTEM + "\nOne rule more.")
    made = Made(says("New."), ValueError(), says("And new."))
    ask(c, "Now?", made, talk=first["key"])
    ask(c, "Broken?", made, talk=first["key"])
    ask(c, "Again?", made, talk=first["key"])
    assert "What is short?" not in made.sent[0]
    assert "Now?" in made.sent[1] and "Now?" not in made.sent[2]


def test_every_question_says_which_day_it_is(c, here, monkeypatch):
    first = ask(c, made=Made(says("Fine.")))
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF + timedelta(days=1))
    made = Made(says("Fine."))
    ask(c, "And tomorrow?", made, talk=first["key"])
    assert str(CUTOFF + timedelta(days=1)) in made.sent[0]


def test_a_question_ends_when_it_costs_too_much(c, here):
    dear = replace(table("materials"), used=provider.Used(written=70_000))  # 70 cents
    made = Made(dear, says("With what I have."))
    x = ask(c, made=made)["asks"][-1]
    assert x["state"] == "done" and "last thing you could look up" in made.sent[1]
    by_hand = replace(says("There are 5."), used=dear.used)
    for goes_on in (dear, by_hand):
        made = Made(goes_on, goes_on, goes_on)
        assert ask(c, made=made)["asks"][-1]["why"] == "steps" and len(made.sent) == 2


def test_the_instructions_ask_for_the_first_step():
    """The owner's wish of 25 December 2026: whoever asks is led to the right action."""
    assert "“First step:”" in SYSTEM and "أول خطوة:" in SYSTEM and "Never choose a step by your own judgement" in SYSTEM


@pytest.mark.parametrize("why, says", [("", ""), ("key", "does not take"), ("away", "did not answer")])
def test_a_key_is_tried_before_it_is_kept_and_never_said_again(monkeypatch, why, says):
    tried, said = [], io.StringIO()

    class Trying:
        def __init__(self, key, model):
            tried.append(key)

        def tried(self):
            if why:
                raise Away(why)

    monkeypatch.setattr(provider, "Claude", Trying)
    monkeypatch.setattr("sys.stdin", io.StringIO("sk-ant-made-up\n"))
    if why:
        with pytest.raises(CommandError, match=says) as e:
            call_command("assist", "--try-key", stdout=said)
        said.write(str(e.value))
    else:
        call_command("assist", "--try-key", stdout=said)
    assert tried == ["sk-ant-made-up"] and "sk-ant" not in said.getvalue() and said.getvalue()
