"""The slides for a meeting (`ai/paper_slides.py`): every part of the file is there and readable, what stands on a slide
is what the plan says, and nothing on it is true only on other days."""

import io
import re
import zipfile
from collections import Counter
from datetime import date, datetime, time, timedelta
from types import SimpleNamespace
from xml.etree import ElementTree

import pytest
from django.utils import timezone
from openpyxl import load_workbook

from ai import paper_slides, papers, reports
from ai.models import Paper
from engine.model import Status
from planning.models import Order, Wait
from tests.make import fixture, order_row, receipt_row, stock_row
from tests.test_ai import is_there
from tests.test_ai_makes import PART, REPORT, SECOND, desk, does, refuses, rows
from tests.test_server import person, publish

pytestmark = pytest.mark.django_db
A = "{http://schemas.openxmlformats.org/drawingml/2006/main}"
C = "{http://schemas.openxmlformats.org/drawingml/2006/chart}"
P = "{http://schemas.openxmlformats.org/presentationml/2006/main}"
R = "{http://schemas.openxmlformats.org/package/2006/relationships}"


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    now = timezone.make_aware(datetime.combine(SECOND, time(9)))
    monkeypatch.setattr(timezone, "now", lambda: now)


def plant() -> dict[str, bytes]:
    """Eight suppliers, fourteen materials and thirty orders over five months, all made up."""
    lands = ("Saudi Arabia", "China", "Italy", "Turkey")
    orders, stock, receipts = [], [], []
    for i in range(14):
        code = f"RM-{i + 1:02}"
        late, covered = i % 3 == 0, i % 3 == 1
        stock.append(stock_row(code, 400 if covered else 5, 900 if late else 0))
        if late:
            receipts.append(receipt_row(f"TEST/IN/{i:02}", SECOND - timedelta(days=3 + 4 * i), 900, code=code)
                            | {"Contact": f"Vendor {i % 8 + 1} & Sons", "Source Document": f"PO-{i:02}",
                               "Contact/Country": lands[i % 4]})  # fmt: skip
    for i in range(30):
        start = SECOND + timedelta(days=4 + 5 * i)
        orders.append(order_row(f"P/MO/{i:05}", start, 20 + i, code=f"RM-{i % 14 + 1:02}", so=f"S-{i:02}"))
        if i % 5 == 0:
            orders.append(order_row(None, None, 6 + i, code=f"RM-{(i + 3) % 14 + 1:02}"))
    return fixture(orders=orders, stock=stock, receipts=receipts, hold=[])


@pytest.fixture
def c():
    c = person()
    publish(c, plant(), SECOND.isoformat())
    is_there()
    return c


class Deck:
    def __init__(self, of: bytes):
        self.zip = zipfile.ZipFile(io.BytesIO(of))
        assert self.zip.testzip() is None
        self.names = self.zip.namelist()
        self.xml = {x: ElementTree.fromstring(self.zip.read(x)) for x in self.names if x.endswith((".xml", ".rels"))}
        for name, of in self.xml.items():  # PowerPoint opens no file with a box that has no line in it
            boxes = [x for x in of.iter() if x.tag in (f"{P}txBody", f"{A}txBody")]
            assert all(x.find(f"{A}p") is not None for x in boxes), name

    def slide(self, n: int) -> list[str]:
        of = self.xml[f"ppt/slides/slide{n}.xml"]
        return [t for p in of.iter(f"{A}p") if (t := "".join(x.text or "" for x in p.iter(f"{A}t")))]

    @property
    def slides(self) -> int:
        return sum(x.startswith("ppt/slides/slide") for x in self.names)

    @property
    def text(self) -> str:
        return "\n".join(t for n in range(1, self.slides + 1) for t in self.slide(n))


def deck(symbol_of, d) -> Deck:
    return Deck(Paper.objects.get(key=d.ledger.shown[symbol_of]["paper"]).powerpoint)


def meeting(d) -> Deck:
    said = does(d, "my_reports", report="")
    symbol = re.search(r"(R\d+) \| Planning meeting", said)[1]
    does(d, "make_again", report=symbol, files=[])
    return deck("f1", d)


def test_every_part_of_the_file_is_there_and_named(c):
    of = meeting(desk())
    said = {x.get("PartName"): x.get("ContentType") for x in of.xml["[Content_Types].xml"] if x.get("PartName")}
    assert all(name[1:] in of.names for name in said)
    parts = [x for x in of.names if x.endswith(".xml") and x != "[Content_Types].xml"]
    assert {f"/{x}" for x in parts} == {*said}
    for name, tree in of.xml.items():
        if not name.endswith(".rels"):
            continue
        folder = name.split("_rels/")[0]
        for x in tree.iter(f"{R}Relationship"):
            at = folder + x.get("Target")
            while "../" in at:
                at = re.sub(r"[^/]+/\.\./", "", at, count=1)
            assert at in of.names, (name, at)
    for n in range(1, of.slides + 1):  # every thing on a slide has a number of its own
        ids = [x.get("id") for x in of.xml[f"ppt/slides/slide{n}.xml"].iter() if x.tag.endswith("}cNvPr")]
        assert len(ids) == len({*ids}), n


def test_the_meeting_of_nexus_says_what_the_plan_says(c):
    d = desk()
    of = meeting(d)
    states = [*Order.objects.filter(batch=d.batch).values_list("status", flat=True)]
    ready = states.count(Status.READY)
    assert ready
    assert f"{ready} of {len(states)} open orders can start now" in of.slide(1)[0]
    assert "[[" not in of.text and "ATC" not in of.text
    assert of.slides == 6
    assert of.slide(2)[0] == f"{len(states) - ready} of {len(states)} open orders cannot start now"
    one = Order.objects.filter(batch=d.batch).exclude(alone="")
    assert f"and {one.count()} more with one answer each" in of.slide(1)[0]
    # What one supplier frees is never more than what one answer each frees.
    call = max(Counter(one.filter(alone__startswith="supplier:").values_list("alone", flat=True)).values())
    assert f"frees {call} order" in of.slide(4)[0] and call <= one.count()
    assert any(t.startswith("The delivery is late") for t in of.slide(2)), of.slide(2)
    assert re.fullmatch(r"Test wire holds up \d+ orders?", of.slide(3)[0]), of.slide(3)[0]
    calls = of.slide(4)
    assert re.fullmatch(r"One answer from Vendor \d & Sons frees \d+ orders?", calls[0]), calls[0]
    assert [x.title() for x in calls[1:5]] == ["Supplier", "Country", "Late Deliveries", "Days Late"]
    last = of.slide(6)
    assert last[:4] == ["Decide in this meeting", "What to do", "Who", "By"] and last[4] == "1"


def test_a_chart_has_its_figures_in_a_workbook(c):
    of = meeting(desk())
    chart = of.xml["ppt/charts/chart1.xml"]
    drawn = {}
    for x in chart.iter(f"{C}ser"):
        name = x.find(f"{C}tx//{C}v").text
        drawn[name] = [float(v.text) for v in x.findall(f"{C}val//{C}v")]
    sheet = load_workbook(io.BytesIO(of.zip.read("ppt/embeddings/Figures1.xlsx"))).active
    heads, *lines = sheet.iter_rows(values_only=True)
    assert [*drawn] == [*heads[1:]] and len(drawn) > 1
    for i, name in enumerate(drawn, 1):
        assert drawn[name] == [float(x[i]) for x in lines]
    assert sum(map(sum, drawn.values())) == Order.objects.count()


@pytest.mark.parametrize("kind", ["bars", "lying", "line", "area", "ring", "stacked", "lying_stacked"])
def test_every_kind_of_chart_is_one_of_powerpoint(c, kind):
    d = desk()
    split = kind != "ring"
    rows(d, "readiness", group_by=["month", "state"] if split else ["state"],
         measures=[{"how": "count", "column": ""}])  # fmt: skip
    part = PART | {"title": "Orders", "front": True, "chart": kind, "values": ["count"],
                   "labels": "month" if split else "state", "split": "state" if split else ""}  # fmt: skip
    does(d, "make_report", **REPORT | {"files": ["powerpoint"], "parts": [part]})
    chart = deck("f1", d).xml["ppt/charts/chart1.xml"]
    tag = {"line": "lineChart", "area": "areaChart", "ring": "doughnutChart"}.get(kind, "barChart")
    assert chart.find(f".//{C}{tag}") is not None
    axes = {x.get("val") for x in chart.findall(f".//{C}{tag}/{C}axId")}
    assert axes == {x.find(f"{C}axId").get("val") for x in chart.iter() if x.tag in (f"{C}catAx", f"{C}valAx")}
    if "stacked" in kind:  # any other place breaks the file
        assert {x.get("val") for x in chart.iter(f"{C}dLblPos")} == {"ctr"}


def test_a_day_without_an_answer_says_nothing_untrue(c):
    """What was written for a full day has no figure on an empty one: the title stands there, and the slide says so."""
    publish(c, fixture(orders=[order_row("P/MO/1", date(2026, 12, 20), 1)], stock=[stock_row("RM-01", 90)],
                       receipts=[receipt_row("TEST/IN/1", date(2026, 12, 9), 4)], hold=[]), SECOND.isoformat())  # fmt: skip
    is_there()
    of = meeting(desk())
    titles = ["Which materials hold the most orders", "Whom to call first", "What to order first"]
    for n, title in enumerate(titles, 3):
        assert of.slide(n)[0] == title and of.slide(n)[1].startswith("There are none in these files")
    assert "Not enough is ordered" not in of.text and "frees" not in of.text
    assert "Decide in this meeting" not in of.text


def test_a_name_stands_as_it_was_given_and_breaks_nothing(c):
    d = desk()
    d.ledger.typed.append("اجتماع <الخميس> & more")
    rows(d, "suppliers", sort_by="late")
    does(d, "make_report", **REPORT | {"title": "اجتماع <الخميس> & more", "files": ["powerpoint"]})
    of = deck("f1", d)
    assert of.slide(1)[0] == "اجتماع <الخميس> & more"
    first = next(of.xml["ppt/slides/slide1.xml"].iter(f"{A}pPr"))
    assert (first.get("rtl"), first.get("algn")) == ("1", "r")


def test_what_does_not_fit_on_a_slide_is_counted(c):
    d = desk()
    rows(d, "readiness")
    for cards in (False, True):
        does(d, "make_report", **REPORT | {"files": ["powerpoint"], "parts": [PART | {"cards": cards}]})
    many = Order.objects.count() - paper_slides.TABLE_ROWS
    said = deck("f1", d).slide(2)
    assert any(re.search(rf"\b{many} orders and \d+ columns? more, in Nexus", x) for x in said), said


def test_a_chart_alone_has_no_empty_box_beside_it(c):
    d = desk()
    rows(d, "readiness", group_by=["state"], measures=[{"how": "count", "column": ""}])
    alone = PART | {"front": True, "chart": "lying", "values": ["count"], "labels": "state"}
    does(d, "make_report", **REPORT | {"files": ["powerpoint"], "parts": [alone]})
    boxes = [x.get("name") for x in deck("f1", d).xml["ppt/slides/slide2.xml"].iter(f"{P}cNvPr") if x.get("name")]
    assert boxes == ["Title", "Chart", "Slide number"]


def a_chart(values, kind="lying", labels=None, **more):
    labels = labels or [f"Name {n}" for n in range(len(values[0]))]
    series = [{"name": f"S{i}", "look": "", "values": x} for i, x in enumerate(values)]
    return {"kind": kind, "title": "T", "labels": labels, "labelKind": "text", "unit": "KG", "series": series} | more


@pytest.mark.parametrize(
    ("values", "code"),
    [([3, 4000], "#,##0"), ([0.4, 2.5], "#,##0.0"), ([0.25, None, 1.0], "#,##0.00"), ([1 / 3], "#,##0.00")],
)
@pytest.mark.parametrize("kind", ["lying", "lying_stacked", "ring", "line"])
def test_a_figure_on_a_chart_keeps_its_decimals(values, code, kind):
    xml, _ = paper_slides._chart(a_chart([values], kind))
    said = {*re.findall(r'formatCode="([^"]+)"', xml), *re.findall("<c:formatCode>([^<]+)", xml)} - {"General"}
    assert {re.sub(r"^\[.*?\]|;;$", "", x.replace("&gt;", ">")) for x in said} == {code}


def test_bars_that_are_not_drawn_are_counted():
    chart = a_chart([[*range(1, 21)]])
    for files, where in ((["powerpoint"], "in Nexus"), (["powerpoint", "excel"], "in the Excel file")):
        x = papers.Section("T", "", "all", "", ("order", "orders"), [], [[1]], 1, chart, True, False, None, 0)
        slide = paper_slides._part(x, SimpleNamespace(files=files))
        assert f"The first 14 of 20 are drawn. All of them are {where}." in "".join(slide.shapes)


def test_columns_that_do_not_fit_are_counted_and_a_quantity_keeps_its_unit(c):
    d = desk()
    names = ["code", "name", "demand", "opening", "incoming", "purchase", "orders", "first", "uom"]
    rows(d, "materials", columns=names)
    columns = [{"column": x, "head": x.title()} for x in names]
    does(d, "make_report", **REPORT | {"files": ["powerpoint"], "parts": [PART | {"columns": columns}]})
    said = deck("f1", d).slide(2)
    heads = said[1:8]
    assert heads[-1] == "Uom" and "First" not in heads and any("2 columns more, in Nexus" in x for x in said), said


def test_who_waits_for_a_purchase_is_counted_whatever_else_holds_them(c):
    d = desk()
    waits = {*Wait.objects.filter(batch=d.batch, kind="buy").values_list("order_n", flat=True)}
    held = {*Order.objects.filter(batch=d.batch, status=Status.SHORT).values_list("n", flat=True)}
    assert waits > held  # some wait for a new day as well
    assert any(t.startswith(f"{len(waits)} of them wait for something to be bought") for t in meeting(d).slide(2))


def test_what_a_slide_says_is_checked_like_every_sentence(c):
    d = desk()
    rows(d, "suppliers")
    report = REPORT | {"files": ["powerpoint"]}
    point = {"head": "One", "words": ""}
    for part, why in (
        ({"says": "12 suppliers are late"}, "by hand"),
        ({"says": "[[k1]] are late"}, "no figure"),
        ({"points": [point]}, "beside a chart"),
        ({"points": [point] * 4}, "at most"),
    ):
        assert why in refuses(d, "make_report", **report | {"parts": [PART | part]}), part


def test_a_set_up_comes_back_with_its_slides(c):
    d = desk()
    meeting(d)
    said = does(d, "my_reports", report="f1")
    assert "says: “[[k5]] of [[k2]] open orders cannot start now”" in said and "cards: true" in said
    assert "Not enough is ordered" in said


def test_a_report_that_was_kept_before_there_were_slides_is_still_made(c):
    d = desk()
    old = reports.BRIEF | {"files": [*papers.FILES]}
    assert not any("says" in x for x in old["parts"])
    of = papers.make(d.site, d.user, old, d)
    assert of.excel and of.pdf and Deck(of.powerpoint).slides == 6


def test_who_took_it_and_nobody_else(c):
    d = desk()
    meeting(d)
    key = d.ledger.shown["f1"]["paper"]
    r = c.get(f"/api/ai/papers/{key}.pptx")
    assert r.status_code == 200 and r.content.startswith(b"PK")
    assert r["Content-Disposition"] == 'attachment; filename="Planning meeting 02 Dec 2026.pptx"'
    assert c.get(f"/api/ai/papers/{key}.xlsx").status_code == 404
    assert person("other").get(f"/api/ai/papers/{key}.pptx").status_code == 404
