"""What a sentence says of days and quantities, and what of a file is read. No AI here."""

import io
from datetime import date
from decimal import Decimal
from email.message import EmailMessage

import pytest
import xlsxwriter
from pypdf import PdfWriter

from ahead import letter
from ahead.letter import Unreadable, words_of
from ahead.said import days_in, newest, numbers_in, other_unit, pieces, years_behind

TODAY = date(2026, 12, 22)


@pytest.mark.parametrize(
    ("said", "days"),
    [
        ("with you on 4 January.", {date(2027, 1, 4)}),
        ("arrives 4th of January 2027", {date(2027, 1, 4)}),
        ("ETA: Jan 4, 2027 at your gate", {date(2027, 1, 4)}),
        ("on 2027-01-04 and 2027/1/22", {date(2027, 1, 4), date(2027, 1, 22)}),
        ("on 22.01.2027", {date(2027, 1, 22)}),
        ("on 22/1", {date(2027, 1, 22)}),
        ("on 28 December", {date(2026, 12, 28)}),
        ("it came on 15 December", {date(2026, 12, 15)}),  # of the last month it speaks of what was
        ("هيوصل يوم 4 يناير", {date(2027, 1, 4)}),
        ("يوم ٤ يناير ٢٠٢٧", {date(2027, 1, 4)}),
        ("next week, in ten days, week 3", set()),
        ("30 February", set()),
        ("12.5 mm, 4,000 kg, 36 kV", set()),
        ("am 4. January", {date(2027, 1, 4)}),
        ("in January", set()),
        ("may be 4 or 5 pieces", set()),
        ("on 4 January 4,000 kg", {date(2027, 1, 4)}),  # what follows is a quantity and no year
        ("on 4 January 25 pieces, on 5 Jan. 30 PC", {date(2027, 1, 4), date(2027, 1, 5)}),
        ("on 4 January 2000 kg and on January 6 2,050 kg", {date(2027, 1, 4), date(2027, 1, 6)}),
        ("on 4-Jan-28, on 5 Jan '28 and on 6 January, 2028", {date(2028, 1, 4), date(2028, 1, 5), date(2028, 1, 6)}),
        ("in January 20 pieces", set()),
        ("on 4 January 2028 to your gate", {date(2028, 1, 4)}),
        ("يوم ٤ يناير، ٢٠٢٨", {date(2028, 1, 4)}),
    ],
)
def test_the_days_of_a_sentence(said, days):
    assert set(days_in(said, TODAY)) == days


def test_a_day_that_can_be_read_in_two_ways_has_both():
    assert days_in("on 4/1/2027", TODAY) == {date(2027, 1, 4): date(2027, 4, 1), date(2027, 4, 1): date(2027, 1, 4)}
    assert days_in("on 4/1/2027, the 4th of January", TODAY)[date(2027, 1, 4)] is None
    assert days_in("on 4/4", TODAY) == {date(2027, 4, 4): None}


@pytest.mark.parametrize(
    ("said", "one"),
    [
        ("the first 4,000 kg", "4000"), ("4.000 kg", "4000"), ("3 071 kg", "3071"), ("1,250.5 L", "1250.5"),
        ("1.250,5 L", "1250.5"), ("٤٠٠٠ كيلو", "4000"), ("183.39", "183.39"), ("5,163 kg together", "5163"),
        ("2 lots of 40 PC", "40"), ("1,000,000 PC", "1000000"), ("٤٬٠٠٠ كيلو", "4000"), ("١٬٢٥٠٫٥ لتر", "1250.5"),
    ],
)  # fmt: skip
def test_the_quantities_of_a_sentence(said, one):
    assert Decimal(one) in numbers_in(said)


def test_symbols_hold_no_quantity():
    assert numbers_in("P2 and M34 are late") == set()


OLD = "Dear Ann,\nIt comes on 4 January.\n\n"


@pytest.mark.parametrize(
    "older",
    [
        "On Mon, 21 Dec 2026 at 10:04, Ann Planner <ann@x.test> wrote:\n> Please deliver by 2 January.",
        "-----Original Message-----\nFrom: Ann\nPlease deliver by 2 January.",
        "From: Ann Planner\nSent: Monday, 21 December 2026\nPlease deliver by 2 January.",
        "> Please deliver by 2 January.",
        "________________________________\nPlease deliver by 2 January.",
    ],
)
def test_what_we_wrote_before_is_no_answer_of_theirs(older):
    said, cut = newest(OLD + older)
    assert cut and "4 January" in said and "2 January" not in said


def test_a_reply_with_nothing_above_is_kept_whole():
    assert newest("On 4 January, as he wrote: all of it.") == ("On 4 January, as he wrote: all of it.", False)
    assert newest("> only quoted") == ("> only quoted", False)


def test_what_was_forwarded_is_read_with_what_stands_above_it():
    of = "FYI\n\n---------- Forwarded message ---------\nFrom: Sales\nDate: Mon\nTo: Ann\n\nIt comes on 4 January.\n\n"
    said, cut = newest(of)
    assert said.startswith("FYI") and "4 January" in said and "Forwarded" not in said and not cut
    said, cut = newest(of + "On Mon, 21 Dec 2026 at 10:04, Ann Planner wrote:\nPlease deliver by 2 January.")
    assert "4 January" in said and "2 January" not in said and cut
    said, cut = newest("Begin forwarded message:\n\nFrom: Sales\nDate: Mon\nTo: Ann\n\nIt comes on 4 January.")
    assert "4 January" in said and not cut


@pytest.mark.parametrize(
    "above",
    [
        "________________________________\nFrom: Sales\nSent: Monday\nTo: Ann\nSubject: P1\n\n",
        "-----Original Message-----\nFrom: Sales\nSent: Monday\nTo: Ann\n\n",
        "-------- Forwarded Message --------\nSubject: P1\nDate: Mon\nFrom: Sales\nTo: Ann\n\n",
        "FYI\n\n-------- Forwarded Message --------\nSubject: P1\nDate: Mon\nFrom: Sales\nTo: Ann\n\n",
    ],
)
def test_a_mail_that_begins_with_its_head_is_read(above):
    said, cut = newest(above + "It comes on 4 January.")
    assert "4 January" in said and not cut
    said, cut = newest(above + "It comes on 4 January.\n\nFrom: Ann\nSent: x\n\nBy 2 January.")
    assert "4 January" in said and "2 January" not in said and cut


@pytest.mark.parametrize(
    "first",
    ["Date: 10 January 2027", "تاريخ التسليم: 10 يناير 2027", "تم الشحن: 4 يناير 2027", "To: be shipped 4 January"],
)
@pytest.mark.parametrize("own_head", ["", "من: Sales\nتاريخ الإرسال: Mon\nإلى: Ann\n\n"])
def test_a_line_that_looks_like_a_head_is_what_they_wrote(first, own_head):
    below = "From: Ann\nSent: Mon\nTo: Sales\n\nPlease confirm 1 January 2027."
    for older in (below, "On Mon, 1 Dec 2026 Ann wrote:\nPlease confirm 1 January 2027."):
        said, cut = newest(f"{own_head}{first}\n\n{older}")
        assert first in said and "Please confirm" not in said and cut


def test_a_head_whose_line_goes_on_is_still_none_of_the_words():
    head = "From: Sales\nSent: Monday\nTo: Ann;\n  Omar\nSubject: P1\n\n"
    said, cut = newest(f"{head}From: Sales\nSent: Monday\n\nIt comes on 4 January.")
    assert "4 January" in said and not cut


def test_a_head_with_nothing_above_it_cuts_nothing_but_the_next_one_does():
    said, cut = newest(
        "From: Sales\nSent: Monday\nTo: Ann\n\nIt comes on 4 January.\n\nFrom: Ann\nSent: x\n\nBy 2 January."
    )
    assert "4 January" in said and "2 January" not in said and cut


def test_nothing_of_a_very_long_line_is_lost():
    said = " ".join(f"word{n}" for n in range(500))
    of = pieces(said)
    assert " ".join(of) == said and max(map(len, of)) <= 600


@pytest.mark.parametrize(
    ("said", "years"),
    [
        ("on 4 Jan 28", {2028}), ("4 January 2028 set", {2028}), ("4 January 2028 t.b.c.", {2028}), ("Jan 4 28.", {2028}),
        ("on 4 January 25 pieces", set()), ("4 January 4,000 kg", set()), ("4 January 2028", set()),
        ("on 5 Jan 28", set()), ("4 January 75", set()), ("on 4 January.", set()),
    ],
)  # fmt: skip
def test_what_can_be_the_year_of_a_day_is_not_passed_over(said, years):
    assert years_behind(said, date(2028, 1, 4), TODAY) == years


def test_a_range_without_spaces_gives_no_day_that_is_not_there():
    assert days_in("05/01/2027-07/01/2027", TODAY) == {}
    assert days_in("ETA-2027-01-04", TODAY) == {date(2027, 1, 4): None}


@pytest.mark.parametrize(
    ("said", "uom", "other"),
    [
        ("4 tons on 4 January", "KG", True), ("4 t", "KG", True), ("4 طن", "KG", True), ("4 coils", "KG", True),
        ("4 kg", "KG", False), ("4 of them", "KG", False), ("4 pcs", "Units", False), ("4 tons", "CTN", False),
        ("4 tons, so 4 kgs", "KG", False), ("on 4 January", "KG", False),
    ],
)  # fmt: skip
def test_another_unit_than_that_of_the_plan_is_seen(said, uom, other):
    assert other_unit(said, Decimal(4), uom) == other


def test_a_reply_falls_into_its_sentences():
    said = "Dear Ann,\nP1: 4,000 kg left today. The rest, 3.5 t, on 22 Jan. OK?\nOn 4. January.\nA | 1. b | 2"
    assert pieces(said) == [
        "Dear Ann,", "P1: 4,000 kg left today.", "The rest, 3.5 t, on 22 Jan.", "OK?", "On 4. January.", "A | 1. b | 2",
    ]  # fmt: skip


# ------------------------------------------------------------------ files


def mail(html=False) -> bytes:
    m = EmailMessage()
    m["Subject"] = "Your orders"
    if html:
        m.set_content(
            "<style>x{}</style><p>It comes on <b>4 January</b>.</p><script>1</script><p>Bye</p>", subtype="html"
        )
    else:
        m.set_content("It comes on 4 January.")
    m.add_attachment(b"%PDF", maintype="application", subtype="pdf", filename="offer.pdf")
    return m.as_bytes()


def test_an_e_mail_gives_its_words_and_names_what_hangs_on_it():
    assert words_of("eml", mail()) == ("It comes on 4 January.\n", ["offer.pdf"])
    words, _ = words_of("eml", mail(html=True))
    assert [x.strip() for x in words.split("\n") if x.strip()] == ["It comes on 4 January.", "Bye"]


def test_an_e_mail_whose_plain_part_is_blank_gives_the_other_one():
    m = EmailMessage()
    m.set_content("  \n")
    m.add_alternative("<p>It comes on 4 January.</p>", subtype="html")
    assert words_of("eml", m.as_bytes())[0].strip() == "It comes on 4 January."


def test_a_workbook_gives_its_rows():
    out = io.BytesIO()
    book = xlsxwriter.Workbook(out)
    sheet = book.add_worksheet("Plan")
    sheet.write_row(0, 0, ["PO", "Qty", "ETA"])
    sheet.write_row(1, 0, ["P1", 4000])
    sheet.write_datetime(1, 2, __import__("datetime").datetime(2027, 1, 4), book.add_format({"num_format": "d/m/yyyy"}))
    book.close()
    assert words_of("xlsx", out.getvalue())[0] == "PO | Qty | ETA\nP1 | 4000 | 2027-01-04"


def a_pdf(words: str) -> bytes:
    inner = f"BT /F1 12 Tf 50 700 Td ({words}) Tj ET".encode()
    parts = [
        b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 4 0 R /Resources "
        b"<< /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(inner), inner),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]  # fmt: skip
    out, at = b"%PDF-1.4\n", []
    for i, p in enumerate(parts):
        at.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (i + 1, p)
    start = len(out)
    out += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % x for x in at)
    return out + b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % start


def test_a_pdf_with_words_is_read_and_one_without_says_so():
    assert "It comes on 4 January." in words_of("pdf", a_pdf("It comes on 4 January."))[0]
    with pytest.raises(Unreadable, match="picture"):
        words_of("pdf", a_pdf(""))


@pytest.mark.parametrize("way", ["AES-256", "AES-128", "RC4-128"])
def test_a_pdf_that_only_forbids_changes_is_read_and_one_with_a_password_is_not(way):
    def locked(password: str) -> bytes:
        of, out = PdfWriter(clone_from=io.BytesIO(a_pdf("It comes on 4 January."))), io.BytesIO()
        of.encrypt(password, "owner", algorithm=way)
        of.write(out)
        return out.getvalue()

    assert "It comes on 4 January." in words_of("pdf", locked(""))[0]
    with pytest.raises(Unreadable, match="locked"):
        words_of("pdf", locked("secret"))


@pytest.mark.parametrize("kind", ["pdf", "xlsx", "xls"])
def test_a_broken_file_is_refused_and_nothing_else_happens(kind):
    with pytest.raises(Unreadable, match="broken"):
        words_of(kind, b"\x00\x01 no such file " * 50)


def test_a_file_that_takes_too_long_is_left(monkeypatch):
    monkeypatch.setattr(letter, "SECONDS_MOST", 0.001)
    with pytest.raises(Unreadable, match="broken"):
        words_of("txt", b"words")


def test_whoever_reads_a_file_knows_no_setting_of_nexus(monkeypatch):
    seen = {}
    real = letter.subprocess.run
    monkeypatch.setattr(letter.subprocess, "run", lambda *a, **k: seen.update(k) or real(*a, **k))
    words_of("txt", "كلام".encode("cp1256"))
    assert seen["env"] == {"PATH": "/usr/bin:/bin"}


@pytest.mark.parametrize(
    ("said", "qty", "uom"),
    [
        ("We bring 4,000 to you on 10 January.", 4000, "KG"),
        ("We can deliver 400 no later than 10 January.", 400, "KG"),
        ("100 sheets on 10 January", 100, "Units"),
        ("12 drums on 10 January", 12, "Units"),
        ("12 pieces on 10 January", 12, "Drum"),
    ],
)
def test_words_that_are_no_other_unit(said, qty, uom):
    assert not other_unit(said, Decimal(qty), uom)


@pytest.mark.parametrize(
    "said",
    [
        "Deliveries on 10 January, 28 January and 3 February.",
        "Half on 10 January, 30 January the balance.",
        "10 January/28 January",
        "10 January, 28th of January",
    ],
)
def test_the_next_day_of_a_list_is_no_year(said):
    days = days_in(said, date(2026, 12, 25))
    assert date(2027, 1, 10) in days and len(days) > 1 and not {x for x in days if x.year == 2028}
    assert years_behind(said, date(2027, 1, 10), date(2026, 12, 25)) == set()


def test_two_whole_days_with_a_stroke_between_them():
    assert {*days_in("2027-01-10/2027-01-12", date(2026, 12, 25))} == {date(2027, 1, 10), date(2027, 1, 12)}
