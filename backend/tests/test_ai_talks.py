"""The conversations of one person: their list and names, what each is about, and an answer that a colleague sees."""

import json
import uuid
from datetime import timedelta

import pytest
from django.db import connection
from django.utils import timezone

from ai.asker import NO_TITLE, answer
from ai.management.commands.assist import clean_up, take
from ai.models import KEPT_FOR, Ask, Share, Spent, Talk
from ai.reply import taken_apart
from planning import web
from planning.models import Event, Material, User
from team.models import Fault, Grant, Notice, Task
from tests.test_ai import (  # noqa: F401  (day, c and here are fixtures)
    SECRET_CODE,
    SECRET_ORDER,
    SECRET_SUPPLIER,
    Made,
    ask,
    c,
    calls,
    day,
    here,
    says,
    table,
)
from tests.test_left_out import exclude
from tests.test_server import person, post

pytestmark = pytest.mark.django_db


def talks(c, **by) -> dict:  # noqa: F811
    r = c.get("/api/ai/talks", by)
    assert r.status_code == 200, r.json()
    return r.json()


def titles(c, **by) -> list[str]:  # noqa: F811
    return [x["title"] for x in talks(c, **by)["talks"]]


def change(c, talk: dict, **what):  # noqa: F811
    return post(c, f"/api/ai/talks/{talk['key']}/change", **what)


def around(made: Made) -> str:
    """The last question as it was sent, with what stands before it."""
    return json.loads(made.sent[0])[2][-1]["content"]


# ------------------------------------------------------------------ the two lines behind an answer


def test_the_lines_behind_an_answer_are_taken_off():
    said = "It waits.\n\nNext: Who brings it? | **What is late?** | Who brings it?\nTitle: “Why [[O1]] waits”\n"
    assert taken_apart(said) == ("It waits.", ["Who brings it?", "What is late?"], "Why [[O1]] waits")
    assert taken_apart("**Next:** One? | Two? | Three? | Four?").next == ["One?", "Two?", "Three?"]
    # The same word further up is a word of the answer.
    assert taken_apart("Next: the supplier.\nThen it starts.") == ("Next: the supplier.\nThen it starts.", [], "")
    assert taken_apart("") == ("", [], "")


def test_an_answer_names_its_conversation_and_says_what_comes_next(c, here):  # noqa: F811
    x = ask(c, "Why?", Made(table("readiness", columns=["ref"]), says(
        "[[O1]] waits.\n\n= Short | [[a1]]\n\nNext: Who brings it for [[O1]]? | Is it late?\nTitle: Why [[O1]] waits"
    )))  # fmt: skip
    made = x["asks"][0]["answer"]
    order = made["places"]["O1"]["label"]
    assert made["next"] == [f"Who brings it for {order}?", "Is it late?"]
    assert made["text"].endswith("| [[a1]]") and x["title"] == f"Why {order} waits"
    row = talks(c)["talks"][0]
    assert (row["title"], row["says"], row["pinned"], row["open"]) == (
        f"Why {order} waits",
        f"{order} waits.",
        False,
        False,
    )
    # The next answer does not name it again, and is not asked to.
    made = Made(says("Yes.\nTitle: Another"))
    assert ask(c, "And?", made, talk=x["key"])["title"] == f"Why {order} waits"
    assert NO_TITLE not in around(made)


def test_lines_behind_nothing_are_no_answer(c, here):  # noqa: F811
    made = Made(says("Next: What?\nTitle: Nothing"), says("All is well."))
    assert ask(c, "Well?", made)["asks"][0]["answer"]["text"] == "All is well."


def test_a_question_says_how_long_the_answer_is_wanted(c, here):  # noqa: F811
    ask(c, "Well?", short := Made(says("Yes.")))
    ask(c, "Well?", detailed := Made(says("Yes.")), detailed=True)
    assert "They want it short." in around(short) and "They want it in detail." in around(detailed)


# ------------------------------------------------------------------ the list


def test_the_list_holds_the_newest_first_and_the_pinned_before_them(c, here):  # noqa: F811
    one, two = ask(c, "The first?", Made(says("Yes."))), ask(c, "The second?", Made(says("Yes.")))
    assert titles(c) == ["The second?", "The first?"]
    ask(c, "And then?", Made(says("Yes.")), talk=one["key"])
    assert titles(c) == ["The first?", "The second?"]
    assert change(c, two, pinned=True).status_code == 200
    assert titles(c) == ["The second?", "The first?"] and talks(c)["talks"][0]["pinned"]


def test_a_name_of_the_person_stays(c, here):  # noqa: F811
    x = ask(c, "What?")
    assert change(c, x, title="  My  orders ").status_code == 200
    answer(take(), made := Made(says("Yes.\nTitle: Something else")))
    assert titles(c) == ["My orders"] and NO_TITLE not in around(made)
    for bad in ({}, {"title": " "}, {"title": 3}, {"title": "x" * 71}, {"title": "a\0"}, {"pinned": "yes"}):
        assert change(c, x, **bad).status_code == 400, bad
    assert titles(c) == ["My orders"]


def test_it_is_found_by_its_words_and_by_the_names_in_its_answers(c, here):  # noqa: F811
    ask(c, f"Is {SECRET_SUPPLIER} late?", Made(says("[[S1]] is not.")))
    ask(c, "Something else?", Made(says("Yes.")))
    assert titles(c, find="hidden LATE") == [f"Is {SECRET_SUPPLIER} late?"] and titles(c, find="nowhere") == []
    assert titles(c, find="%") == [] and c.get("/api/ai/talks", {"find": "x" * 101}).status_code == 400


def test_a_conversation_belongs_to_the_things_it_speaks_of(c, here):  # noqa: F811
    """By the page it was asked on, and by its name or first line. What is only mentioned further down does not."""
    ask(
        c,
        "Why does this wait?",
        Made(says("It does not.")),
        place={"page": "MO Readiness", "kind": "order", "id": SECRET_ORDER},
    )
    of = Made(table("materials"), says("[[M1]] is short.\n\n- So is [[M2]].\nTitle: [[M1]]"))
    places = ask(c, "What is short?", of)["asks"][0]["answer"]["places"]
    first, second = (f"{places[x]['label']}|{places[x]['uom']}" for x in ("M1", "M2"))
    ask(c, f"Is {SECRET_SUPPLIER} late?", Made(says("[[S1]] is not.")))
    assert titles(c, kind="order", id=SECRET_ORDER) == ["Why does this wait?"]
    assert titles(c, kind="material", id=first) == [first.split("|")[0]] and titles(c, kind="material", id=second) == []
    assert titles(c, kind="supplier", id=f"supplier:{SECRET_SUPPLIER}") == [f"Is {SECRET_SUPPLIER} late?"]
    assert titles(c, kind="order", id=SECRET_CODE) == []


def test_nobody_sees_or_changes_the_conversations_of_somebody_else(c, here):  # noqa: F811
    mine, other = ask(c, "Mine?"), person("other")
    assert talks(other) == {"talks": [], "shared": []}
    assert change(other, mine, title="Theirs").status_code == 404 == change(other, mine, pinned=True).status_code
    reader = person("reader", publish=False)
    assert reader.get("/api/ai/talks").status_code == 403 == change(reader, mine, pinned=True).status_code


def test_a_pinned_one_stays_and_has_thirty_days_once_it_is_let_go(c, here):  # noqa: F811
    kept, gone = ask(c, "Kept?", Made(says("Yes."))), ask(c, "Gone?", Made(says("Yes.")))
    change(c, kept, pinned=True)
    old = timezone.now() - KEPT_FOR - timedelta(days=1)
    Ask.objects.update(at=old)
    Talk.objects.update(at=old, last_at=old)
    clean_up()
    assert titles(c) == ["Kept?"] and not Talk.objects.filter(key=gone["key"]).exists()
    change(c, kept, pinned=False)
    clean_up()
    assert titles(c) == ["Kept?"]
    Talk.objects.update(let_go_at=old)
    clean_up()
    assert not Talk.objects.exists()


def test_one_that_is_in_use_keeps_its_old_questions(c, here):  # noqa: F811
    x = ask(c, "Old?", Made(says("Yes.")))
    old = timezone.now() - KEPT_FOR - timedelta(days=1)
    Ask.objects.update(at=old)
    Talk.objects.update(at=old, last_at=old)
    ask(c, "New?", Made(says("Yes.")), talk=x["key"])
    clean_up()
    assert [a["question"] for a in c.get(f"/api/ai/talks/{x['key']}").json()["asks"]] == ["Old?", "New?"]


def test_an_answer_that_was_stopped_leaves_nothing_in_the_list(c, here):  # noqa: F811
    x = ask(c, "What waits?")

    class Late(Made):
        def say(self, *args):
            post(c, "/api/ai/stop", key=x["asks"][0]["key"])
            return super().say(*args)

    answer(take(), Late(says("Something nobody saw.\n\nTitle: Something else")))
    row = talks(c)["talks"][0]
    assert (row["title"], row["says"]) == ("What waits?", "") and Talk.objects.get().said == []


def test_the_version_before_can_write_and_delete_on_these_tables(c, colleague):  # noqa: F811
    """It knows none of the new columns and nothing of a share (docs/release.md)."""
    key = ask(c, "Well?", Made(says("Yes.")))["asks"][0]["key"]
    share(c, key, pk("sara"))
    with connection.cursor() as sql:
        sql.execute("insert into ai_talk (key, user_id, at, revision, said, ledger) values (%s, %s, now(), 0, '[]', '{}')"
                    " returning id", [uuid.uuid4(), pk("planner")])  # fmt: skip
        of = sql.fetchone()[0]
        sql.execute("insert into ai_ask (talk_id, key, question, place, at, state, doing, why, model, cost, steps, did) "
                    "values (%s, %s, 'Q', '{}', now(), 'done', '', '', '', 0, 1, '{}')", [of, uuid.uuid4()])  # fmt: skip
        sql.execute("delete from ai_ask where key = %s", [key])
        sql.execute("set constraints all immediate")
    assert [x["title"] for x in talks(c)["talks"]] == [""] and talks(colleague)["shared"] == []


def test_a_removed_one_is_gone_with_its_shares_and_nothing_else_is(c, colleague):  # noqa: F811
    task = calls("propose_task", title="Call", words="Now.", person="me", about="", due="")
    x, other = ask(c, "Remove me?", Made(task, says("Yes.\n\n[[p1]]"))), ask(c, "Another?", Made(says("Yes.")))
    key = x["asks"][0]["key"]
    assert post(c, "/api/ai/do", key=key, symbol="p1", yes=True).status_code == 200
    share(c, key, pk("sara"))
    asked = Spent.objects.get().asks
    # Neither whoever got an answer of it nor a half-said press removes it.
    assert change(colleague, x, remove=True).status_code == 404
    assert change(c, x, remove=False).status_code == 400 == change(c, x, remove="yes").status_code
    assert Talk.objects.count() == 2
    assert change(c, x, remove=True).status_code == 200
    assert titles(c) == ["Another?"] and c.get(f"/api/ai/talks/{x['key']}").status_code == 404
    assert colleague.get(f"/api/ai/answers/{key}").status_code == 404 and talks(colleague)["shared"] == []
    assert Task.objects.count() == 1 and Spent.objects.get().asks == asked
    assert (
        change(c, x, remove=True).status_code
        == 404
        == post(c, "/api/ai/do", key=key, symbol="p1", yes=True).status_code
    )
    assert ask(c, "And?", Made(says("Yes.")), talk=other["key"])["key"] == other["key"]


def test_one_that_is_removed_while_it_is_answered_ends_quietly(c, here, caplog):  # noqa: F811
    x = ask(c, "What?")

    class Gone(Made):
        def say(self, *args):
            change(c, x, remove=True)
            return super().say(*args)

    answer(take(), Gone(says("Yes.")))
    assert not Talk.objects.exists() and not Fault.objects.exists() and "could not be answered" not in caplog.text


# ------------------------------------------------------------------ an answer for a colleague


@pytest.fixture
def colleague(c, here):  # noqa: F811
    r = person("sara", publish=False)
    Grant.objects.create(user=User.objects.get(username="sara"), right="assistant")
    return r


def pk(name: str) -> int:
    return User.objects.get(username=name).pk


def share(c, answer_key: str, *to: int):  # noqa: F811
    return post(c, f"/api/ai/answers/{answer_key}/share", to=[*to])


def test_a_colleague_sees_that_answer_alone_without_what_belongs_to_whoever_asked(c, colleague):  # noqa: F811
    task = calls("propose_task", title="Call", words="Now.", person="me", about="", due="")
    ask(c, "First?", Made(says("A secret of mine.")))
    x = ask(c, "Second?", Made(table("materials"), task, says("[[a1]] are short.\n\n[[p1]]\n\nNext: What else?")))
    key = x["asks"][0]["key"]
    assert "p1" in x["asks"][0]["answer"]["places"]
    assert share(c, key, pk("sara")).status_code == 200
    assert [p["has"] for p in c.get(f"/api/ai/answers/{key}/people").json()["people"]] == [True]

    row = talks(colleague)["shared"][0]
    assert (row["key"], row["title"], row["by"]) == (key, "Second?", "Pat") and talks(colleague)["talks"] == []
    seen = colleague.get(f"/api/ai/answers/{key}").json()
    assert set(seen["ask"]["answer"]["places"]) == {"a1"} and seen["ask"]["answer"]["next"] == []
    assert "[[p1]]" not in seen["ask"]["answer"]["text"] and "secret" not in str(seen) and "cost" not in str(seen)
    # It opens nothing besides: neither the conversation, nor what waits for the owner's press.
    assert colleague.get(f"/api/ai/talks/{x['key']}").status_code == 404
    assert post(colleague, "/api/ai/do", key=key, symbol="p1", yes=True).status_code in (400, 404)
    assert share(colleague, key, pk("planner")).status_code == 404

    told = Notice.objects.get(kind="shared")
    assert told.to.username == "sara" and (told.detail["title"], told.detail["ask"]) == ("Second?", key)
    assert Event.objects.filter(what="answer_shared", result="done").count() == 1
    assert colleague.get("/api/notices").json()["rows"][0]["of"] == {"title": "Second?", "ask": key}


def test_only_who_may_ask_the_assistant_can_get_an_answer(c, colleague):  # noqa: F811
    key = ask(c, "Well?", Made(says("Yes.")))["asks"][0]["key"]
    person("reader", publish=False)
    people = c.get(f"/api/ai/answers/{key}/people").json()["people"]
    assert [(p["id"], p["has"]) for p in people] == [(pk("sara"), False)]
    for nobody in (pk("reader"), pk("planner"), 10**6):
        assert share(c, key, pk("sara"), nobody).status_code == 409
    assert not Share.objects.exists() and not Notice.objects.filter(kind="shared").exists()
    for bad in ("all", [True], ["1"], [1.5], None):
        assert post(c, f"/api/ai/answers/{key}/share", to=bad).status_code == 400, bad
    share(c, key, pk("sara"))
    Grant.objects.filter(right="assistant").delete()
    assert colleague.get(f"/api/ai/answers/{key}").status_code == 403


def test_a_share_is_taken_back_and_goes_with_its_answer(c, colleague):  # noqa: F811
    key = ask(c, "Well?", Made(says("Yes.")))["asks"][0]["key"]
    share(c, key, pk("sara"))
    share(c, key, pk("sara"))
    assert Notice.objects.filter(kind="shared").count() == 1 == Event.objects.filter(what="answer_shared").count()
    assert share(c, key).status_code == 200
    assert colleague.get(f"/api/ai/answers/{key}").status_code == 404 and talks(colleague)["shared"] == []
    # The words of the question go with it, also where it was told; that it was shown stays written down.
    assert not Notice.objects.filter(kind="shared").exists() and "Well?" not in str([*Event.objects.values()])
    share(c, key, pk("sara"))
    Talk.objects.update(last_at=timezone.now() - KEPT_FOR - timedelta(days=1))
    clean_up()
    assert not Share.objects.exists() and not Notice.objects.filter(kind="shared").exists()


def test_whoever_got_one_answer_learns_nothing_of_the_rest_of_the_chat(c, colleague):  # noqa: F811
    x = ask(c, "Is it late?", Made(says("Yes.")))
    share(c, x["asks"][0]["key"], pk("sara"))
    change(c, x, title="A private matter")
    ask(c, "And this?", Made(says("Yes.")), talk=x["key"], place={"kind": "order", "id": SECRET_ORDER})
    found = lambda **by: [s["title"] for s in talks(colleague, **by)["shared"]]  # noqa: E731
    assert found(find="LATE") == ["Is it late?"] and found(find="private") == [] == found(kind="order", id=SECRET_ORDER)
    share(c, c.get(f"/api/ai/talks/{x['key']}").json()["asks"][1]["key"], pk("sara"))
    assert found(kind="order", id=SECRET_ORDER) == ["And this?"]
    User.objects.filter(username="planner").update(is_active=False)
    assert talks(colleague)["shared"] == []


def test_a_material_that_is_excluded_is_not_named_to_whoever_got_the_answer(c, colleague):  # noqa: F811
    code = Material.objects.order_by("n").first().code
    key = ask(c, f"Why is {code} short?", Made(says("It is.")))["asks"][0]["key"]
    share(c, key, pk("sara"))
    assert talks(colleague, find=code)["shared"]
    exclude(c, (code, "KG"), worker=False)
    Material.objects.filter(code=code).update(excluded=True)  # as the worker does; this plan has no files to read again
    seen = talks(colleague)["shared"][0]["title"]
    assert seen == "Why is an excluded material short?" and talks(colleague, find=code)["shared"] == []
    assert code not in str(colleague.get(f"/api/ai/answers/{key}").json())


def test_sharing_on_and_off_does_not_fill_the_activity(c, colleague, monkeypatch):  # noqa: F811
    monkeypatch.setattr(web, "DONE_MOST", 2)
    key = ask(c, "Well?", Made(says("Yes.")))["asks"][0]["key"]
    for status in (200, 200, 429):
        assert share(c, key, pk("sara")).status_code == status
        assert share(c, key).status_code == 200  # taking it back is always possible


def test_what_is_not_answered_cannot_be_shared(c, colleague):  # noqa: F811
    key = str(uuid.uuid4())
    post(c, "/api/ai/ask", key=key, question="Well?")
    assert share(c, key, pk("sara")).status_code == 404
