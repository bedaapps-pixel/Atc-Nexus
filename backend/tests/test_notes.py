"""Why an order did not start, and which message was copied (T057), one test for each line of its “Done when”."""

import threading
from datetime import date, timedelta

import pytest
from django.db import connection
from django.test import Client
from django.utils import timezone

from planning import notes
from planning.models import Event, Note, Order, Site, User
from tests.make import fixture, order_row, receipt_row
from tests.test_server import fresh, more, person, post, publish  # noqa: F401

pytestmark = pytest.mark.django_db
ONE, TWO = "P/PCON/00001", "P/MO/00002"  # the orders of page 41
VENDOR = "supplier:Test Vendor"


def give(c, *orders, choice="waits", **more):
    """`orders`: the number alone when there was no reason, else with the version that was read."""
    read = [{"ref": o, "version": 0} if isinstance(o, str) else {"ref": o[0], "version": o[1]} for o in orders]
    return post(c, "/api/notes/reasons", orders=read, choice=choice, **more)


def copied(c, supplier=VENDOR, version=0):
    return post(c, "/api/notes/messages", supplier=supplier, version=version)


def many(n):
    return fixture(orders=[order_row(f"P/MO/{i:05}", date(2026, 12, 3), 1) for i in range(1, n + 1)])


def said(r):
    """The refusal, for a person. Nothing of a program is in it."""
    words = r.json()["message"]
    assert not words[0].islower() and words.endswith(".") and not any(x in words for x in ("{", "_", "None"))
    return r.status_code, r.json()["code"], words


# ------------------------------------------------------------ two people


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize("version", [0, 1], ids=["the first reason", "a later one"])
def test_t057_two_people_write_to_one_order_at_once_and_the_second_sees_the_first(monkeypatch, version):
    """Two connections. The first stands still after it wrote and before it is kept, the second waits for it."""
    Site.objects.get_or_create(pk=1)  # another test like this one has emptied the tables
    ann, ben = person("ann"), person("ben")
    User.objects.filter(username="ann").update(first_name="Ann")
    publish(ann)
    if version:
        give(ben, ONE, choice="postponed")
    wrote, go, answers = threading.Event(), threading.Event(), {}
    real = notes.Event.objects.bulk_create

    def halt(rows):
        if threading.current_thread() is threads[0]:
            wrote.set()
            assert go.wait(20)
        return real(rows)

    monkeypatch.setattr(notes.Event.objects, "bulk_create", halt)

    def run(who, order, words):
        try:
            answers[words] = give(who, order, choice="other", words=words)
        finally:
            connection.close()

    threads = [
        threading.Thread(target=run, args=(ann, (ONE, version), "The crane is broken")),
        threading.Thread(target=run, args=(ben, (ONE, version), "Waits for the drawing")),
    ]
    threads[0].start()
    assert wrote.wait(20)
    threads[1].start()
    threads[1].join(0.5)
    assert threads[1].is_alive()  # it waits, and does not write over what it cannot see yet
    go.set()
    for t in threads:
        t.join(20)
    assert answers["The crane is broken"].status_code == 200
    second = answers["Waits for the drawing"]
    status, code, words = said(second)
    assert (status, code) == (409, "changed") and ONE in words
    [there] = second.json()["notes"]
    assert (there["about"], there["words"], there["by"], there["version"]) == (
        ONE, "The crane is broken", "Ann", version + 1,
    )  # fmt: skip
    # What stands there is what the first one wrote, and the second can go on from it.
    assert Note.objects.get().words == "The crane is broken"
    assert give(ben, (ONE, version + 1), choice="other", words="Waits for the drawing").status_code == 200
    kept = [
        e.detail["after"]["words"] for e in Event.objects.filter(what="wrote_reason", result="done").order_by("pk")
    ][-2:]
    assert kept == ["The crane is broken", "Waits for the drawing"]


def test_t057_twenty_orders_and_one_changed_none_is_written():
    ann, ben = person("ann"), person("ben")
    publish(ann, many(20))
    refs = [f"P/MO/{i:05}" for i in range(1, 21)]
    give(ben, refs[6], choice="postponed", words="To January")
    r = give(ann, *refs)
    status, code, words = said(r)
    assert (status, code) == (409, "changed") and refs[6] in words and refs[5] not in words
    [there] = r.json()["notes"]
    assert (there["about"], there["choice"], there["words"], there["version"]) == (
        refs[6],
        "postponed",
        "To January",
        1,
    )
    assert Note.objects.get().about == refs[6]  # the only one there is
    assert Event.objects.filter(what="wrote_reason", result="done").count() == 1
    # Read again, all twenty are written, each with its own version, in the order they were asked for.
    r = give(ann, *refs[:6], (refs[6], 1), *refs[7:])
    assert [(n["about"], n["choice"], n["version"]) for n in r.json()["notes"]] == [
        (ref, "waits", 2 if ref == refs[6] else 1) for ref in refs
    ]
    assert Note.objects.count() == 20


def test_t057_the_same_press_twice_writes_once():
    c = person()
    publish(c)
    assert (give(c, ONE).status_code, give(c, ONE).status_code) == (200, 409)
    assert (copied(c).status_code, copied(c).status_code) == (200, 409)
    assert Note.objects.count() == 2 and set(Note.objects.values_list("version", flat=True)) == {1}
    assert Event.objects.filter(what__in=notes.WRITTEN.values(), result="done").count() == 2


def test_t057_a_sentence_names_a_few_orders_and_the_answer_all_of_them():
    c = person()
    publish(c, many(20))
    refs = [f"P/MO/{i:05}" for i in range(1, 21)]
    give(c, *refs)
    r = give(c, *refs)
    assert "P/MO/00005 and 15 more" in said(r)[2] and "P/MO/00006" not in said(r)[2]
    assert [n["about"] for n in r.json()["notes"]] == refs


# ------------------------------------------------------------ who may


def test_t057_only_who_may_publish_writes():
    reader = person("reader", publish=False)
    publish(person())
    before = Event.objects.filter(result="done").count()
    for r in (give(reader, ONE), copied(reader)):
        assert said(r)[:2] == (403, "not_allowed")
    nobody = Client(headers={"host": "localhost"})
    for r in (give(nobody, ONE), copied(nobody)):
        assert said(r)[:2] == (401, "sign_in")
    assert reader.get("/api/notes/reasons").status_code == 405
    assert not Note.objects.exists() and Event.objects.filter(result="done").count() == before


def test_t057_a_copied_message_leaves_its_mark_at_its_supplier():
    ann, ben = person("ann"), person("ben")
    publish(ann)
    start = timezone.now()
    [mark] = copied(ann).json()["notes"]
    assert (mark["about"], mark["by"], mark["version"], mark["choice"], mark["words"]) == (VENDOR, "Pat", 1, "", "")
    assert timezone.now() >= Note.objects.get().at >= start
    # Ben has the page from before: he is told, so that nobody is called twice.
    r = copied(ben)
    assert said(r)[:2] == (409, "changed") and r.json()["notes"] == [mark]
    # A week later it is copied again: the mark has the new day.
    Note.objects.update(at=start - timedelta(days=7))
    assert copied(ben, version=1).json()["notes"][0]["version"] == 2 and Note.objects.get().at >= start


def test_t057_a_supplier_without_a_name_has_his_mark_at_the_purchase_order_or_the_transfer():
    lots = [
        receipt_row("IN/1", date(2026, 12, 6), 4) | {"Contact": None, "Source Document": "PO-07"},
        receipt_row("IN/2", date(2026, 12, 6), 2) | {"Contact": None, "Source Document": None},
    ]
    c = person()
    publish(c, fixture(receipts=lots))
    assert [copied(c, key).status_code for key in ("po:PO-07", "transfer:IN/2")] == [200, 200]
    for key in ("supplier:Nobody", "transfer:IN/1", "Test Vendor", "", "<b>x</b>"):
        assert said(copied(c, key))[:2] == (404, "gone")
    assert set(notes.standing("message", ["po:PO-07", "transfer:IN/2", "po:PO-08"])) == {"po:PO-07", "transfer:IN/2"}


# ------------------------------------------------------------ what is kept


def test_t057_a_reason_stands_after_the_next_upload_r032():
    c = person()
    publish(c)
    give(c, TWO, choice="waits", words="Winding machine 2")
    new = publish(c, more(9))
    there = notes.standing("reason", Order.objects.filter(batch=new).values("ref"))
    assert set(there) == {TWO} and there[TWO].words == "Winding machine 2"
    # And it goes on from there, on the new plan.
    assert give(c, (TWO, 1), choice="started").json()["notes"][0]["version"] == 2


def test_t057_event_holds_the_reason_before_and_after():
    c = person("ann")
    publish(c)
    give(c, ONE, TWO, choice="waits")
    give(c, (ONE, 1), choice="other", words="  =1+1 <b>x</b>  ")
    give(c, (ONE, 2), choice="back")
    [one, two, three] = Event.objects.filter(what="wrote_reason", target=ONE).order_by("pk")
    assert (one.who, one.detail["before"]) == ("ann", {"choice": "", "words": "", "by": "", "at": None, "version": 0})
    assert two.detail["before"] == one.detail["after"] and three.detail["before"] == two.detail["after"]
    assert (two.detail["after"]["choice"], two.detail["after"]["words"]) == ("other", "=1+1 <b>x</b>")
    assert Event.objects.filter(what="wrote_reason", target=TWO).count() == 1
    # Taking it back is a choice: who did it and when stays, and nothing is deleted.
    note = Note.objects.get(about=ONE)
    assert (note.choice, note.words, note.version) == ("back", "", 3)


# ------------------------------------------------------------ what is refused


def test_t057_the_limits_just_under_on_and_over():
    c = person()
    publish(c, many(501))
    refs = [f"P/MO/{i:05}" for i in range(1, 502)]
    r = give(c, *refs)
    assert said(r) == (400, "orders", "501 orders are too many: 500 at once at most.") and not Note.objects.exists()
    assert len(give(c, *refs[:500]).json()["notes"]) == 500
    assert give(c, refs[500], choice="other", words="ب" * 300).status_code == 200
    assert said(give(c, (refs[500], 1), choice="other", words="ب" * 301))[:2] == (400, "words")


def test_t057_a_write_to_500_orders_asks_the_database_as_often_as_one_to_two(django_assert_max_num_queries):
    c = person()
    publish(c, many(500))
    with django_assert_max_num_queries(16):
        assert give(c, *(f"P/MO/{i:05}" for i in range(1, 501))).status_code == 200


@pytest.mark.parametrize(
    ("change", "code"),
    [
        ({"choice": "lazy"}, "choice"),
        ({"choice": None}, "choice"),
        ({"choice": ["waits"]}, "choice"),
        ({"choice": "other"}, "words"),
        ({"choice": "other", "words": "   "}, "words"),
        ({"words": 5}, "words"),
        ({"orders": []}, "orders"),
        ({"orders": [{"ref": ONE, "version": 0}] * 2}, "orders"),
        ({"orders": None}, "bad_request"),
        ({"orders": [ONE]}, "bad_request"),
        ({"orders": [{"ref": ONE}]}, "bad_request"),
        ({"orders": [{"ref": ONE, "version": -1}]}, "bad_request"),
        ({"orders": [{"ref": ONE, "version": True}]}, "bad_request"),
        ({"orders": [{"ref": ONE, "version": "0"}]}, "bad_request"),
        ({"orders": [{"ref": "\0", "version": 0}]}, "bad_request"),
        ({"orders": [{"ref": 7, "version": 0}]}, "bad_request"),
    ],
)
def test_t057_nonsense_is_refused_with_a_sentence(change, code):
    c = person()
    publish(c)
    r = post(c, "/api/notes/reasons", **({"orders": [{"ref": ONE, "version": 0}], "choice": "waits"} | change))
    assert said(r)[:2] == (400, code) and not Note.objects.exists()


@pytest.mark.parametrize("change", [{"version": None}, {"version": "0"}, {"supplier": None}, {"supplier": 5}])
def test_t057_a_mark_without_a_supplier_or_a_version_is_refused(change):
    c = person()
    publish(c)
    r = post(c, "/api/notes/messages", **({"supplier": VENDOR, "version": 0} | change))
    assert said(r)[:2] == (400, "bad_request") and not Note.objects.exists()


def test_t057_only_an_order_of_the_plan_gets_a_reason():
    c = person()
    assert said(give(c, ONE))[:2] == (404, "no_plan")
    publish(c)
    r = give(c, ONE, "P/MO/77777")
    assert said(r) == (404, "gone", "P/MO/77777 is not in the plan in use, so nothing was written.")
    assert not Note.objects.exists()


def test_t057_a_version_that_never_was_is_told_what_stands_there():
    """The database was brought back from a backup, and the page is from before."""
    c = person()
    publish(c)
    r = give(c, (ONE, 4))
    assert said(r)[:2] == (409, "changed")
    assert r.json()["notes"] == [{"about": ONE, "choice": "", "words": "", "by": "", "at": None, "version": 0}]
