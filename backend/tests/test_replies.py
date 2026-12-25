"""The reply of a supplier, from what they wrote to the promise beside the delivery, with a provider that says what a
test tells it to."""

import json
import uuid
from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from ahead import reading, replies
from ahead.models import Promise, Reply
from ahead.promised import open_of
from ai import money, provider
from ai.management.commands.assist import Assistant
from ai.models import Setting, Spent
from engine.hands import Promised, come_on
from planning.hands import sheet
from planning.models import Batch, Event, Excluded, Order, Receipt, User
from tests.make import CUTOFF, line, order, receipt, stock
from tests.test_buying import use
from tests.test_server import person, post
from tests.test_steps import by

pytestmark = pytest.mark.django_db
SUPPLIER = "Norrvik Steel AB"
KEY = f"supplier:{SUPPLIER}"


def on(n):
    return CUTOFF + timedelta(days=n)


def said(n) -> str:
    return f"{on(n):%-d %B %Y}"


@pytest.fixture(autouse=True)
def day(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *_: CUTOFF)


@pytest.fixture
def c():
    return person()


def a_plan(**more):
    """Two late lots of core steel, one of plate, and three orders that wait for them."""
    return use(
        [
            order("MO/1", on(20), line(3000, "CS-23")),
            order("MO/2", on(40), line(4000, "CS-23")),
            order("MO/3", on(30), line(100, "SP-10"), line(5, "NOBODY-1")),
        ],
        [stock(0, code=x) for x in ("CS-23", "SP-10", "NOBODY-1")],
        [
            by(receipt(4000, on(-33), "CS-23"), SUPPLIER, "P02988", "IN/1"),
            by(receipt(3000, on(-30), "CS-23"), SUPPLIER, "P02988", "IN/2"),
            by(receipt(100, on(-9), "SP-10"), SUPPLIER, "P02966", "IN/3"),
            by(receipt(9, on(-9), "OTHER-9"), "Somebody Else", "P1", "IN/4"),
        ],
        **more,
    )


@pytest.fixture
def here(c):
    a_plan()
    Setting.now()
    Setting.objects.update(has_key=True, seen_at=timezone.now())


WORDS = f"""Dear Ann Planner,
P02988, core steel: the first 4,000 kg left our mill today and will be with you on {said(10)}. The balance follows on \
{said(30)}.
For the plate, P02966, we wait for our own supplier and will come back to you.
Best regards, call +46 70 123 45 67 or sales@norrvik.test"""


class Reads:
    model = provider.MODEL

    def __init__(self, *entries, stop="end_turn"):
        self.entries, self.stop, self.sent = entries, stop, []

    def read(self, system, asked, schema):
        self.sent.append(asked)
        stop = self.stop.pop(0) if isinstance(self.stop, list) else self.stop
        text = json.dumps({"entries": [*self.entries]})
        return provider.Reply([{"type": "text", "text": text}], stop, provider.Used(2000, 300, 0, 0))


def entry(delivery="D1", sentences=(2,), quantity="all", day="", says="arrives"):
    day = day if isinstance(day, str) else day.isoformat()
    return {"delivery": delivery, "sentences": [*sentences], "says": says, "quantity": quantity, "day": day}


def send(c, words=WORDS, status=200, key=None, **more):
    r = c.post("/api/replies", {"key": key or uuid.uuid4(), "supplier": KEY, "text": words} | more)
    assert r.status_code == status, r.json()
    return r.json()


def read(c, of, words=WORDS):
    x = send(c, words)
    assert reading.one(of, set())
    return c.get(f"/api/replies/{x['key']}").json()


GOOD = (
    entry(quantity="4,000", day=on(10)),
    entry(sentences=(3,), quantity="rest", day=on(30)),
    entry("D2", (4,), says="later"),
)


def test_each_line_is_read_and_held_against_the_words(c, here):
    x = read(c, Reads(*GOOD))
    assert (x["state"], x["why"], x["pieces"][1][:6]) == ("done", "", "P02988")
    assert [(f["code"], f["po"], f["qty"], f["day"], f["says"], f["doubt"]) for f in x["found"]] == [
        ("CS-23", "P02988", 4000, str(on(10)), "arrives", ""),
        ("CS-23", "P02988", 3000, str(on(30)), "arrives", ""),
        ("SP-10", "P02966", 100, None, "later", ""),
    ]
    assert x["found"][0]["open"] == 7000 and x["found"][0]["due"] == str(on(-33))
    assert Spent.objects.get().asks == 1 and Spent.objects.get().cost == money.cost(
        provider.MODEL, provider.Used(2000, 300, 0, 0)
    )


def test_no_name_leaves_nexus(c, here):
    of = Reads()
    read(c, of)
    for secret in ("P02988", "P02966", "CS-23", "SP-10", "Norrvik", "norrvik", "+46", "123 45", "OTHER-9", "Somebody"):
        assert secret not in of.sent[0], secret
    assert "4,000 kg" in of.sent[0] and "(an e-mail address)" in of.sent[0]


@pytest.mark.parametrize(
    ("given", "doubt", "qty", "day"),
    [
        (entry(day=on(11)), "day", 7000, None),  # not a day of the sentence
        (entry(sentences=(1,), day=on(10)), "day", 7000, None),  # it stands in another one
        (entry(day="soon"), "day", 7000, None),
        (entry(quantity="4,500", day=on(10)), "quantity", None, on(10)),
        (entry("D2", quantity="4,000", day=on(10)), "delivery", None, on(10)),  # not “four”, though 100 are open
        (entry(day=date(on(10).year - 1, on(10).month, on(10).day)), "", 7000, on(10)),  # the words say the year
        (entry(quantity="4,000", day=on(10), says="leaves"), "", 4000, None),
    ],
)
def test_what_the_words_do_not_hold_stays_open(c, here, given, doubt, qty, day):
    (x,) = read(c, Reads(given))["found"]
    assert (x["doubt"], x["qty"], x["day"]) == (doubt, qty, day and str(day))


@pytest.mark.parametrize("quantity", ["4", "4 tons"])
def test_four_tons_are_not_four_kilograms(c, here, quantity):
    (x,) = read(c, Reads(entry(sentences=(1,), quantity=quantity, day=on(10))), f"P02988: 4 tons on {said(10)}.")[
        "found"
    ]
    assert (x["qty"], x["doubt"]) == (None, "quantity")


def test_a_short_year_is_the_one_that_the_ai_read_or_nobodys(c, here):
    far = date(CUTOFF.year + 2, 1, 4)
    words = f"P02988: all of it on 4 Jan {far:%y}"
    (x,) = read(c, Reads(entry(sentences=(1,), day=far)), words)["found"]
    assert (x["day"], x["doubt"]) == (str(far), "")
    (x,) = read(c, Reads(entry(sentences=(1,), day=far.replace(year=far.year - 1))), words)["found"]
    assert (x["day"], x["doubt"]) == (None, "day")


def test_a_dash_at_the_end_of_a_line_eats_no_quantity(c, here):
    of = Reads()
    read(c, of, f"P02988-\n25 kg on {said(10)}, and P02988-\n4,000 kg later")
    words = of.sent[0].partition("# The words")[2]
    assert "2. 25 kg on" in words and "3. 4,000 kg later" in words and "02988" not in words


def test_a_name_that_goes_over_the_end_of_a_line_stays_here_too(c, here):
    receipt = Receipt.objects.filter(po="P02966")
    receipt.update(po="PO/2026-0012")
    Batch.objects.update(written=7)  # the names are read anew
    of = Reads()
    read(c, of, f"Dear all,\nyour order PO/2026-\n0012 and Norrvik\nSteel AB, and P02988:\n4,000 kg on {said(10)}")
    for secret in ("0012", "2026-", "Norrvik", "Steel AB", "P02988"):
        assert secret not in of.sent[0].partition("# The words")[2], secret
    assert "\n5. 4,000 kg on" in of.sent[0]


def test_a_name_that_only_the_plan_before_had_stays_here_too(c, here):
    old = Batch.objects.get()
    Receipt.objects.filter(batch=old, po="P1").update(po="P-OLD-77")
    a_plan()
    Event.objects.create(what="published", who="t", detail={"before": old.pk})
    of = Reads()
    read(c, of, f"P-OLD-77 has left. P02988 comes on {said(10)}.")
    assert "OLD-77" not in of.sent[0]


def test_an_excluded_code_that_no_file_has_stays_here_too(c, here):
    """In the words, and in the description of another material."""
    Excluded.objects.create(code="QUIRK-77", uom="KG", why="", by=User.objects.first(), version=1)
    Receipt.objects.filter(code="CS-23").update(name="Plate for QUIRK-77")
    Batch.objects.update(written=7)  # the names are read anew
    of = Reads()
    read(c, of, f"quirk-77 is gone. P02988 comes on {said(10)}.")
    assert "quirk-77" not in of.sent[0].lower() and "Plate for M" in of.sent[0]


def test_the_name_of_a_file_names_no_excluded_material(c, here):
    x = send(c)
    Reply.objects.update(source="QUIRK-77.pdf", left_out=["Re QUIRK-77.jpg", "QUIRK-77-B.jpg"])
    Excluded.objects.create(code="QUIRK-77", uom="KG", why="", by=User.objects.first(), version=1)
    told = c.get(f"/api/replies/{x['key']}").json()
    assert told["source"] == "an excluded material.pdf"
    assert told["leftOut"] == ["Re an excluded material.jpg", "QUIRK-77-B.jpg"]


def test_the_ai_reads_whole_quantities_and_the_day_of_today(c, here):
    Receipt.objects.filter(ref="IN/1").update(qty=Decimal("1234567.5"))
    of = Reads()
    read(c, of)
    assert "1237567.5 KG" in of.sent[0] and f"# Today\n{CUTOFF}" in of.sent[0]


def test_what_names_no_delivery_or_no_sentence_is_left_out(c, here):
    x = read(c, Reads(entry("D9", day=on(10)), entry(sentences=(77,), day=on(10)), entry("P1", day=on(10))))
    assert (x["state"], x["found"]) == ("done", [])


def test_a_day_that_can_be_two_is_left_to_the_person(c, here, monkeypatch):
    first = date(CUTOFF.year + 1, 2, 3)
    (x,) = read(c, Reads(entry(sentences=(1,), day=first)), f"P02988 comes on 3/2/{first.year}")["found"]
    assert (x["day"], x["either"], x["doubt"]) == (None, [str(first), str(date(first.year, 3, 2))], "two")


@pytest.mark.parametrize(("stop", "why"), [("refusal", "declined"), ("max_tokens", "long"), ("odd", "fault")])
def test_when_nothing_comes_it_says_why(c, here, stop, why):
    assert (lambda x: (x["state"], x["why"]))(read(c, Reads(stop=stop))) == ("failed", why)


def test_a_form_that_was_not_kept_is_asked_for_once_more(c, here):
    of = Reads(*GOOD, stop=["schema_enforcement_failed", "end_turn"])
    assert read(c, of)["state"] == "done" and len(of.sent) == 2


def test_the_limit_of_the_month_holds_here_too(c, here):
    x = send(c)
    Setting.objects.update(month_most=0)
    reading.one(Reads(*GOOD), set())
    assert c.get(f"/api/replies/{x['key']}").json()["why"] == "month"
    assert send(c, status=409)["code"] == "month"


def test_the_same_press_is_one_reply_and_one_at_a_time(c, here):
    key = uuid.uuid4()
    assert send(c, key=key)["key"] == send(c, key=key)["key"] and Reply.objects.count() == 1
    assert send(c, status=409)["code"] == "busy"


@pytest.mark.parametrize(
    ("given", "code"),
    [
        ({"text": " "}, "words"),
        ({"text": "a " * 11_000}, "words"),
        ({"text": "a\n" * 401}, "words"),
        ({"supplier": "supplier:Nobody"}, "gone"),
        ({"supplier": ""}, "bad_request"),
        ({"key": "x"}, "bad_request"),
    ],
)
def test_what_cannot_be_read_is_refused_with_its_reason(c, here, given, code):
    r = c.post("/api/replies", {"key": uuid.uuid4(), "supplier": KEY, "text": WORDS} | given)
    assert r.status_code in (400, 404) and r.json()["code"] == code


def test_a_file_is_read_and_another_kind_is_refused(c, here):
    x = send(c, words="", file=SimpleUploadedFile("answer.txt", WORDS.encode()))
    assert (x["source"], x["pieces"][0]) == ("answer.txt", "Dear Ann Planner,")
    Reply.objects.all().delete()
    assert send(c, "", 400, file=SimpleUploadedFile("answer.msg", b"x"))["code"] == "kind"
    assert send(c, "", 400, file=SimpleUploadedFile("answer.pdf", b"x"))["code"] == "file"


# ------------------------------------------------------------------ what comes of it


def rows(x, *more):
    return [{"n": n, "qty": f["qty"], "day": f["day"]} for n, f in enumerate(x["found"]) if f["day"]] + [*more]


def test_who_would_get_a_day_to_start(c, here):
    x = read(c, Reads(*GOOD))
    r = post(c, f"/api/replies/{x['key']}/effect", revision=1, rows=rows(x)).json()
    assert [(o["ref"], o["ready"], o["onTime"], o["waited"]) for o in r["gets"]] == [
        ("MO/1", str(on(11)), True, ["CS-23"]),
        ("MO/2", str(on(31)), True, ["CS-23"]),
    ]
    assert r["still"] == 0 and Promise.objects.count() == 0
    one = post(c, f"/api/replies/{x['key']}/effect", revision=1, rows=rows(x)[:1]).json()
    # As the next plan would do it: the lot that is still late goes to who starts first, and the one with a day after it.
    assert [o["ref"] for o in one["gets"]] == ["MO/2"]
    assert post(c, f"/api/replies/{x['key']}/effect", revision=1, rows=[]).json()["gets"] == []


def test_the_engine_gives_the_parts_of_a_delivery_out_in_turn(c, here):
    batch = Batch.objects.get()
    n = {o.ref: o.n for o in Order.objects.filter(batch=batch)}
    lots = tuple(Receipt.objects.filter(batch=batch, po="P02988").order_by("n").values_list("n", flat=True))
    of = sheet(batch)
    steel = ("CS-23", "KG")
    both = {c.order.row: c.after.ready for c in come_on(of, [Promised(steel, lots, Decimal(7000), on(35))])}
    assert both == {n["MO/1"]: on(36), n["MO/2"]: on(36)}
    # Half of the first lot: the rest of it, and the second, are as late as they were.
    some = {c.order.row: c.after.ready for c in come_on(of, [Promised(steel, lots, Decimal(2000), on(35))])}
    assert some.get(n["MO/1"]) is None
    assert come_on(of, []) == []


def test_what_is_kept_stands_beside_the_delivery_until_the_files_have_it(c, here):
    x = read(c, Reads(*GOOD))
    kept = post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    assert kept.status_code == 200 and kept.json()["kept"]["by"] and Promise.objects.count() == 2
    assert [f.get("kept") for f in c.get(f"/api/replies/{x['key']}").json()["found"]] == [
        {"qty": 4000, "day": str(on(10))}, {"qty": 3000, "day": str(on(30))}, None,
    ]  # fmt: skip
    there = c.get("/api/promises", {"supplier": KEY}).json()
    assert [(p["delivery"].split("|")[0], p["qty"], p["day"]) for p in there["promises"]] == [
        ("P02988", 4000, str(on(10))),
        ("P02988", 3000, str(on(30))),
    ]
    assert "the first 4,000 kg left our mill" in there["promises"][0]["words"] and there["replies"][0]["kept"]
    assert Order.objects.get(ref="MO/1").status == "data"  # the plan counts with the files
    assert Event.objects.filter(what="promise_kept").count() == 1
    # Nobody keeps it twice.
    assert post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x)).json()["code"] == "changed"
    # The files say the first day themselves.
    Receipt.objects.filter(ref="IN/1").update(scheduled=on(10))
    assert [p["day"] for p in c.get("/api/promises", {"supplier": KEY}).json()["promises"]] == [str(on(30))]


def test_a_day_that_another_part_had_already_does_not_hide_a_promise(c, here):
    Receipt.objects.filter(ref="IN/2").update(scheduled=on(10))  # 3,000 stand on that day before
    x = read(c, Reads(entry(quantity="4,000", day=on(10))))
    post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    there = lambda: [p["day"] for p in c.get("/api/promises", {"supplier": KEY}).json()["promises"]]  # noqa: E731
    assert there() == [str(on(10))]
    Receipt.objects.filter(ref="IN/1").update(scheduled=on(10))
    assert there() == []


def test_a_promise_of_what_the_files_say_already_adds_nothing(c, here):
    for ref, n in (("IN/1", 10), ("IN/2", 30)):
        Receipt.objects.filter(ref=ref).update(scheduled=on(n))
    one, two = entry("D2", (2,), "4,000", on(10)), entry("D2", (3,), "rest", on(30))
    x = read(c, Reads(one, two))
    assert [f["qty"] for f in x["found"]] == [4000, 3000]
    post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    assert Promise.objects.count() == 2 and c.get("/api/promises", {"supplier": KEY}).json()["promises"] == []
    # They move one of them away: the promise stands again.
    Receipt.objects.filter(ref="IN/2").update(scheduled=on(50))
    (p,) = c.get("/api/promises", {"supplier": KEY}).json()["promises"]
    assert (p["qty"], p["day"]) == (3000, str(on(30)))


def test_a_part_that_has_come_is_promised_no_more(c, here):
    x = read(c, Reads(*GOOD))
    post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    use([order("MO/2", on(40), line(4000, "CS-23"))], [stock(4000, code="CS-23")],
        [by(receipt(3000, on(-30), "CS-23"), SUPPLIER, "P02988", "IN/2")])  # fmt: skip
    assert [p["qty"] for p in c.get("/api/promises", {"supplier": KEY}).json()["promises"]] == [3000]


def lot(qty, n, ref):
    return by(receipt(qty, on(n), "CS-23"), SUPPLIER, "P02988", ref)


FIRST, SECOND = (4000, 10), (3000, 30)


@pytest.mark.parametrize(
    ("kept", "lots", "stands"),
    [
        # Only the second part is promised, and the first, of which nobody said anything, has come.
        ([SECOND], [(3000, -30, "IN/2")], [SECOND]),
        # A part of the first promise has come: what is left of it stands, and the second whole.
        ([FIRST, SECOND], [(500, -33, "IN/1"), (3000, -30, "IN/2")], [(500, 10), SECOND]),
        ([(7000, 10)], [(4000, -33, "IN/1")], [(4000, 10)]),
        # The second came first: no line of it stands in the files any more.
        ([FIRST, SECOND], [(4000, -33, "IN/1")], [FIRST]),
        # The same quantity came, but its line still stands there: it was a part of the other one.
        ([FIRST, SECOND], [(1000, -33, "IN/1"), (3000, -30, "IN/2")], [(1000, 10), SECOND]),
        # More is open than before: nothing has come.
        ([FIRST], [(4000, -33, "IN/1"), (5000, -30, "IN/2")], [FIRST]),
    ],
)
def test_what_has_come_is_taken_from_what_it_was(c, here, kept, lots, stands):
    days = [entry(sentences=(1,), quantity=f"{q:,}", day=on(n)) for q, n in kept]
    x = read(c, Reads(*days), "P02988: " + ", ".join(f"{q:,} kg on {said(n)}" for q, n in kept) + ".")
    assert post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x)).status_code == 200
    use([order("MO/2", on(40), line(4000, "CS-23"))], [stock(0, code="CS-23")], [lot(*x) for x in lots])
    there = c.get("/api/promises", {"supplier": KEY}).json()["promises"]
    assert [(p["qty"], p["day"]) for p in there] == [(q, str(on(n))) for q, n in stands]
    assert post(c, f"/api/replies/{x['key']}/effect", revision=2, rows=[]).json()["rows"] == len(stands)


def test_a_day_that_the_files_have_already_is_not_moved_to_the_other(c, here):
    x = read(c, Reads(*GOOD))
    post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    orders = [order("MO/1", on(20), line(3000, "CS-23")), order("MO/2", on(32), line(4000, "CS-23"))]
    use(orders, [stock(0, code="CS-23")], [lot(4000, 10, "IN/1"), lot(3000, 35, "IN/2")])
    r = post(c, f"/api/replies/{x['key']}/effect", revision=2, rows=[]).json()
    assert (r["later"], r["earlier"], r["gets"]) == (0, 1, [])


def test_a_day_that_was_not_kept_gives_its_part_to_no_later_one(c, here, monkeypatch):
    x = read(c, Reads(*GOOD))
    post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    lots = [lot(4000, 10, "IN/1"), lot(3000, 35, "IN/2")]
    use([order("MO/1", on(40), line(7000, "CS-23"))], [stock(0, code="CS-23")], lots)
    Batch.objects.update(cutoff=on(15))
    batch, (key,) = Batch.objects.order_by("-pk")[0], {p.delivery for p in Promise.objects.all()}
    ((_, of, qty, day),) = replies._still(batch, Reply.objects.get(), open_of(batch, KEY), batch.cutoff)
    assert (of.key, qty, day, len(of.receipts)) == (key, 3000, on(30), 1)
    assert Receipt.objects.get(batch=batch, n=of.receipts[0]).ref == "IN/2"


@pytest.mark.parametrize(
    ("words", "doubt"),
    [
        ("P02966 comes on {day}.", "delivery"),  # another purchase order than the one that was read
        ("P02988 and P02966 come on {day}.", ""),
        ("SP-10 comes on {day}.", "delivery"),  # another material, and no purchase order
        ("P02988: SP-10 first, the rest on {day}.", ""),
        ("All of it comes on {day}.", ""),
    ],
)
def test_a_sentence_that_names_another_delivery_is_not_ticked(c, here, words, doubt):
    (f,) = read(c, Reads(entry(sentences=(1,), day=on(10))), words.format(day=said(10)))["found"]
    assert (f["code"], f["doubt"], f["qty"], f["day"]) == ("CS-23", doubt, 7000, str(on(10)))


def test_the_rest_is_not_known_when_a_part_before_it_was_not_read(c, here):
    words = f"P02988: 4 tons on {said(10)} and the rest on {said(30)}."
    x = read(
        c,
        Reads(entry(sentences=(1,), quantity="4", day=on(10)), entry(sentences=(1,), quantity="rest", day=on(30))),
        words,
    )
    assert [(f["qty"], f["doubt"]) for f in x["found"]] == [(None, "quantity"), (None, "quantity")]


def test_a_reply_that_holds_no_more_helps_nobody(c, here):
    key = []
    for n in (10, 12):
        x = read(c, Reads(entry(sentences=(1,), day=on(n))), f"P02988 comes on {said(n)}.")
        assert post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x)).status_code == 200
        key.append(x["key"])
    helps = lambda k: post(c, f"/api/replies/{k}/effect", revision=1, rows=[]).json()["rows"]  # noqa: E731
    assert [helps(k) for k in key] == [0, 1]  # the last reply holds
    (p,) = c.get("/api/promises", {"supplier": KEY}).json()["promises"]
    post(c, "/api/promises/back", id=p["id"])
    assert [helps(k) for k in key] == [1, 0]


def test_a_kept_reply_says_only_what_its_promises_still_do(c, here):
    x = read(c, Reads(*GOOD))
    post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    seen = lambda n=1: post(c, f"/api/replies/{x['key']}/effect", revision=n, rows=[]).json()  # noqa: E731
    assert (seen()["rows"], len(seen()["gets"])) == (2, 2)
    steel = [order("MO/2", on(40), line(4000, "CS-23"))], [stock(4000, code="CS-23")]
    use(*steel, [by(receipt(3000, on(-30), "CS-23"), SUPPLIER, "P02988", "IN/2")])  # the first has come
    assert seen(2)["rows"] == 1
    use(*steel)
    assert (seen(3)["rows"], seen(3)["gets"]) == (0, [])


def test_one_that_waits_while_the_assistant_is_away_says_so(c, here):
    x = send(c)
    Setting.objects.update(has_key=False)
    of = c.get(f"/api/replies/{x['key']}").json()
    assert (of["state"], of["why"]) == ("failed", "off")
    assert c.get("/api/promises", {"supplier": KEY}).json()["replies"][0]["state"] == "failed"
    Setting.objects.update(has_key=True)  # it is back, and reads it
    assert c.get(f"/api/replies/{x['key']}").json()["state"] == "waiting"


def test_the_last_reply_holds_and_a_promise_can_be_taken_back(c, here):
    for n in (10, 12):
        x = read(c, Reads(entry(sentences=(1,), day=on(n))), f"P02988 comes on {said(n)}.")
        assert post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x)).status_code == 200
    (p,) = c.get("/api/promises", {"supplier": KEY}).json()["promises"]
    assert (p["day"], p["again"]) == (str(on(12)), [str(on(10))])
    assert post(c, "/api/promises/back", id=p["id"]).status_code == 200
    assert post(c, "/api/promises/back", id=p["id"]).status_code == 404
    (p,) = c.get("/api/promises", {"supplier": KEY}).json()["promises"]
    assert p["day"] == str(on(10)) and Promise.objects.count() == 2


@pytest.mark.parametrize(
    "bad",
    [
        {"day": None}, {"day": "soon"}, {"qty": 0}, {"qty": "x"}, {"qty": 7001}, {"qty": None}, {"day": str(on(-1))},
        {"day": "2999-01-01"}, {"n": 9}, {"n": True}, {"qty": "NaN"},
    ],
)  # fmt: skip
def test_a_line_that_makes_no_sense_is_refused(c, here, bad):
    x = read(c, Reads(*GOOD))
    r = post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=[{"n": 0, "qty": 4000, "day": str(on(10))} | bad])
    assert r.status_code == 400 and Promise.objects.count() == 0


def test_more_than_is_open_is_refused_over_all_its_lines(c, here):
    x = read(c, Reads(*GOOD))
    two = [{"n": n, "qty": 4000, "day": str(on(10))} for n in (0, 1)]
    r = post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=two)
    assert r.status_code == 400 and "7,000 KG" in r.json()["message"]


def test_who_only_reads_sees_the_promises_and_no_reply(c, here):
    x = read(c, Reads(*GOOD))
    post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    reader = person("reader", publish=False)
    there = reader.get("/api/promises", {"supplier": KEY}).json()
    assert len(there["promises"]) == 2 and there["replies"] == []
    assert reader.get(f"/api/replies/{x['key']}").status_code == 403
    assert post(reader, "/api/promises/back", id=there["promises"][0]["id"]).status_code == 403
    assert c.get(f"/api/replies/{uuid.uuid4()}").status_code == 404


def test_the_words_go_after_thirty_days_and_the_promise_stays(c, here):
    x = read(c, Reads(*GOOD))
    post(c, f"/api/replies/{x['key']}/keep", revision=1, rows=rows(x))
    Reply.objects.update(at=timezone.now() - timedelta(days=31))
    reading.clean_up()
    assert Reply.objects.count() == 0 and Promise.objects.count() == 2


def test_one_that_was_being_read_when_the_container_went_is_closed(c, here):
    x = send(c)
    reading.take()
    Reply.objects.update(began_at=timezone.now() - timedelta(minutes=13))
    reading.clean_up()
    assert c.get(f"/api/replies/{x['key']}").json()["why"] == "away"


def test_the_assistant_reads_replies_between_the_questions(c, here, monkeypatch):
    monkeypatch.setattr("ai.management.commands.assist.connection.close", lambda: None)  # it is this test's too
    x, of = send(c), Reads(*GOOD)
    a = Assistant(lambda: of)
    a.stop.wait = lambda _: a.stop.set()
    a.answers()
    assert c.get(f"/api/replies/{x['key']}").json()["state"] == "done"


def test_a_reply_that_is_cut_off_says_so_at_once(c, here):
    x, has = send(c), set()

    class CutOff(Reads):
        def read(self, *_):
            assert len(has) == 1
            reading.cut_off(has)  # the container leaves while it reads
            return super().read(*_)

    assert reading.one(CutOff(*GOOD), has) and not has
    said = c.get(f"/api/replies/{x['key']}").json()
    assert (said["state"], said["why"]) == ("failed", "away")
