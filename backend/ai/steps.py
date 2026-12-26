"""What the assistant carries out on the pages of Nexus, before the eyes of the person (docs/ai.md, “On the page”).

The provider names steps out of a closed set. Each is checked here, against the plan and the rights of the person, and
becomes the address that a press on the page would lead to; the page then goes from one to the next
(frontend/src/run). Whatever would change something for others is only filled into the form of that page: no step
presses its last button, and there is none that publishes, deletes, touches an account or writes to Odoo. So nothing
here gives anybody more than their own rights, which each page asks for again.
"""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import date
from typing import Any

from django.db import transaction

from engine.rules import DEFAULT_MONTHS, MAX_MONTHS
from engine.steps import supplier_key
from planning import notes
from planning.excel import UNKNOWN
from planning.excluded import WHY_MOST
from planning.lists_excel import ACTIONS, NO_GROUP, NO_SEC, NOT_STARTED, ORIGIN, STATE
from planning.models import Excluded, Idle, Material, Order, Receipt, Site
from planning.reports import REPORTS
from planning.reports.frame import Ask as Asked
from planning.reports.frame import Filter, Report
from planning.search import typed
from planning.web import Stop, readable
from team import my_reports
from team.my_reports import is_own
from team.rights import may

from . import makes
from .ledger import SYMBOL, bare_symbol, plain
from .makes import NONE_THERE
from .models import Ask
from .papers import shown as day_in_words
from .query import Query, Refused
from .report_new import Built, built
from .tables import NAMELESS, TABLES
from .tools import Desk, a_list, a_text, a_tool, an_object, set_of

MOST = 10  # steps
SEARCH_MOST, ONES_MOST = 100, 50  # letters; materials or orders of one form
NAMED = 3  # codes in a step
YES = "yes"

# ------------------------------------------------------------------ what a page lets one choose

type Told = tuple[str, str]  # what stands in the address, and how a person says it


@dataclass(frozen=True, slots=True)
class Choice:
    """One filter. `id`: as the provider calls it, and `at` as the address does; `label`: the name of its control. `of`
    knows what there is in the whole plan: whether the months of the page have rows of it, the page says."""

    id: str
    label: str
    of: Callable[[Desk, str], Told]
    means: str
    at: str = ""
    ends: tuple[str, ...] = ()  # what else in the address no longer fits then: the control of the page takes it off too
    usual: str = ""  # the choice that the address leaves out


@dataclass(frozen=True, slots=True)
class Page:
    href: str
    label: str
    choices: tuple[Choice, ...] = ()
    sorts: Mapping[str, tuple[str, str]] = field(default_factory=dict)  # a column by its id: its head, and its kind
    months: bool = False
    later: bool = True  # they may begin after the month of the files
    files: bool = False  # it has a list that can be taken as Excel
    right: str = "read"

    @property
    def by_id(self) -> dict[str, Choice]:
        return {c.id: c for c in self.choices}


def _heads(**of: Mapping[str, str]) -> dict[str, tuple[str, str]]:
    return {column: (head, kind) for kind, heads in of.items() for column, head in heads.items()}


def _words(**of: str) -> Callable[[Desk, str], Told]:
    """One of a few, by its id or by the words of the page."""

    def told(_: Desk, said: str) -> Told:
        for value, label in of.items():
            if said.casefold() in (value.casefold(), label.casefold()):
                return str(value), label
        raise Refused(f"“{said}” is none of them. There are: {', '.join(of)}.")

    return told


def _among(there: Callable[[Desk], Iterable[str]], none: str = "") -> Callable[[Desk, str], Told]:
    """A word of the files, as the plan writes it. `none`: how those are called that have none."""

    def told(desk: Desk, said: str) -> Told:
        if none and said.casefold() in ("none", NONE_THERE, none.casefold()):
            return NONE_THERE, none
        found = {x for x in there(desk) if x}
        if fits := sorted(x for x in found if typed(x) == typed(said)):
            return fits[0], fits[0]
        near = ", ".join(desk.said(x) for x in sorted(found)[:12])
        raise Refused(f"This plan has no “{said}” there. It has: {near}{', and more' if len(found) > 12 else ''}.")

    return told


def _search(desk: Desk, said: str) -> Told:
    """As a person types it: a symbol becomes the name that it stands for."""
    names = desk.ledger.names
    text = SYMBOL.sub(lambda m: names[m[1]]["label"] if m[1] in names else m[0], said)
    text = names[bare_symbol(said)]["label"] if bare_symbol(said) in names else " ".join(text.split())
    if "[[" in text or not readable(text) or len(text) > SEARCH_MOST:
        raise Refused(f"What is searched for has {SEARCH_MOST} letters at most, and no figure in it.")
    return text, f"“{text}”"


def _start(desk: Desk, said: str) -> Told:
    if len(said) == 7 and said[4] == "-":
        return _month(desk, said)
    return _words(come="Start has come", recent="Start passed within 30 days", old="Start more than 30 days ago",
                  soon="Starts within 30 days, or has come", later="Starts after 30 days",
                  none="No Start")(desk, said)  # fmt: skip


def _month(_: Desk, said: str) -> Told:
    try:
        return said, day_in_words(date.fromisoformat(f"{said}-01"), "month")
    except ValueError:
        raise Refused(f"“{said}” is no month. Write it as 2027-01.") from None


def _held_by(desk: Desk, said: str) -> Told:
    there = _named(desk, said)
    if there["kind"] == "material":
        code, uom = _material(desk, said)
        return f"material:{code}|{uom}", code
    key, label = _supplier(desk, said)
    return key, label


def _sec(desk: Desk, said: str) -> Told:
    if said.casefold() in ("none", NONE_THERE):
        return NONE_THERE, NO_SEC
    there = _named(desk, said)
    if there["kind"] != "sec":
        raise Refused(f"“{said}” is no SEC item.")
    return there["label"], there["label"]


def _yes(_: Desk, said: str) -> Told:
    if said.casefold() not in (YES, "1", "true"):
        raise Refused(f"This is switched on with “{YES}”, and off with nothing.")
    return "1", ""


def _codes_of(desk: Desk, said: str) -> Told:
    code, _ = _material(desk, said)
    return code, code


def _pair_of(desk: Desk, said: str) -> Told:
    code, uom = _material(desk, said)
    return f"{code}|{uom}", code


# Material Explorer calls the same five by other names in its address.
ON_MATERIALS = {"buy": "purchase", "advance": "expedite", "confirm": "late", "hold": "hold", "check": "verify"}


def _of_orders(name: str) -> Callable[[Desk], Iterable[str]]:
    return lambda desk: Order.objects.filter(batch=desk.batch).values_list(name, flat=True).distinct()


def _categories(desk: Desk) -> Iterable[str]:
    return Material.shown.filter(batch=desk.batch).values_list("category", flat=True).distinct()


def _countries(desk: Desk) -> Iterable[str]:
    return (x["country"] for x in desk.source(Query(table="suppliers", months=MAX_MONTHS)).suppliers)


SEARCH = Choice("search", "Search", _search, "words or a symbol", at="q")
CATEGORY = Choice("category", "Category", _among(_categories), "a category")
GROUP = Choice("group", "Product group", _among(_of_orders("group"), NO_GROUP), "a product group, or none")
SEC = Choice("sec", "SEC item", _sec, "a symbol, or none")


MARK = Choice(
    "mark", "Marks",
    _words(worse="Got worse", better="Got better", new="New in this plan", followed="I follow", noted="With a note"),
    "worse, better, new, followed or noted",
)  # fmt: skip


def _shape(other: str, label: str) -> Choice:
    """The rows as a list, or as a drawing over the dates."""
    return Choice(
        "show_as", "Show as", _words(list="List", **{other: label}), f"list or {other}", at="show", usual="list"
    )


def _report(r: Report) -> Page:
    """Its filters and its columns are its own."""
    return Page(
        f"/reports/{r.id}", r.name, (SEARCH, *(_of_report(r, f) for f in r.filters)),
        {c.id: (c.head, c.kind) for c in r.columns if c.sorts}, months=True, files=True,
    )  # fmt: skip


def _of_report(r: Report, f: Filter) -> Choice:
    if f.id == "sec":
        return SEC if f.asks else Choice("sec", f.label, _in_report(r, f), "a symbol, or none")
    if f.asks:
        return GROUP
    means = {"supplier": "a symbol", "month": "a month as 2027-01"}.get(f.id, "")
    return Choice(f.id, f.label, _in_report(r, f), means)


def _in_report(r: Report, f: Filter) -> Callable[[Desk, str], Told]:
    """A word of its rows, as the report writes it."""
    col = next(c for c in r.columns if c.id == f.id)
    fields = r.fields if isinstance(r, Built) else TABLES[r.id].by_id if r.id in TABLES else {}
    hides = f.id in fields and fields[f.id].hides

    def there(desk: Desk) -> set[str]:
        source = desk.source(Query(table=r.id, months=MAX_MONTHS))
        if r.long:
            return {*r.long(source, Asked()).choices[f.id]}
        return {plain(v) for row in r.rows(source) if (v := col.of(row)) not in (None, "", UNKNOWN)}

    def told(desk: Desk, said: str) -> Told:
        if col.kind == "month":
            month, words = _month(desk, said)
            if f"{month}-01" not in there(desk):
                raise Refused(f"This report has no row of {words}.")
            return f"{month}-01", words
        if not hides:
            return _among(there)(desk, said)
        if (symbol := desk.ledger.named(said)) and symbol["label"] in there(desk):
            return symbol["label"], symbol["label"]
        if said.casefold() == "none" and (nobody := there(desk) & NAMELESS):
            return (name := min(nobody)), name
        raise Refused(f"No row of this report has “{said}” there.")

    return told


PAGES: dict[str, Page] = {
    "overview": Page("/overview", "Overview", (
        Choice("view", "View", _words(answers="Who frees them", weeks="Week by week", mine="My dashboard"),
               "answers, weeks or mine", usual="answers"), GROUP,
    ), months=True, files=True),
    "materials": Page("/materials", "Material Explorer", (
        Choice("view", "View", _words(short="Runs short", wait="Waits for a delivery", check="To check", all="All",
                                      idle="Not requested"), "short, wait, check, all or idle"),
        SEARCH, CATEGORY, _shape("map", "Map"),
        Choice("action", "Action", _words(**{k: ACTIONS[v] for k, v in ON_MATERIALS.items()}),
               "; ".join(f"{k} for {ACTIONS[v]}" for k, v in ON_MATERIALS.items()), at="do"),
        MARK,
    ), _heads(
        text={"code": "Code", "name": "Description"},
        date={"short": "Short from"},
        number={"waiting": "Affected orders", "onHand": "On Hand", "held": "QC Hold", "opening": "Usable"},
    ), months=True, files=True),
    "plan": Page("/plan", "Material Plan", (SEARCH, MARK), months=True, later=False, files=True),
    "orders": Page("/orders", "MO Readiness", (
        Choice("view", "View", _words(all="All", **STATE), "all, data, short, late, covered, ready or none"),
        SEARCH, _shape("timeline", "Timeline"),
        Choice("start", "Start", _start, "come, recent, old, soon (within 30 days, or has come), later, none, or a "
               "month as 2027-01"),
        Choice("held_by", "What holds it", _held_by, "the symbol of a supplier, purchase order, transfer or material",
               at="held", ends=("kind",)),
        GROUP,
        Choice("odoo", "State in Odoo", _among(_of_orders("state")), "a state as Odoo calls it"),
        Choice("material", "Material", _codes_of, "the symbol of a material that they ask for"),
        Choice("alone", "One thing holds it", _yes, YES),
        Choice("unconfirmed", "Delivery date unconfirmed", _yes, YES),
        MARK,
    ), _heads(
        text={"ref": "SEC item, order", "product": "Product", "state": "State"},
        date={"start": "Start", "ready": "Can start"},
        number={"qty": "Quantity", "late": "Days late"},
    ), months=True, files=True),
    "shortages": Page("/shortages", "Shortage Analysis", (
        Choice("view", "View", _words(now="This plan", plans="Earlier plans"), "now or plans",
               ends=("moved", "plan"), usual="now"),
        SEARCH, CATEGORY, replace(GROUP, ends=("sec",)), SEC,
        Choice("action", "Action", _words(**ACTIONS, data="Data Issue"), f"{', '.join(ACTIONS)} or data"),
        MARK,
    ), _heads(
        text={"code": "Code", "name": "Description", "category": "Category"},
        date={"first": "First affected start"},
        number={"opening": "Usable", "demand": "Demand", "incoming": "Receipts", "shortage": "Shortage",
                "closing": "Closing", "waiting": "Affected orders"},
    ), months=True, later=False, files=True),
    "procurement": Page("/procurement", "Procurement", (
        Choice("view", "View", _words(supplier="By Supplier", material="By Material", likely="Likely late"),
               "supplier, material or likely", usual="supplier"),
        SEARCH,
        Choice("action", "Action", _words(**ACTIONS), ", ".join(ACTIONS)),
        Choice("supplier", "Supplier", lambda desk, said: _supplier(desk, said), "a symbol"),
        Choice("origin", "Purchase type", _words(**ORIGIN), "local, import or unknown"),
        Choice("country", "Country", _among(_countries), "a country"),
        Choice("material", "Material", _pair_of, "a symbol"),
    ), months=True, files=True),
    "reports": Page("/reports", "Reports"),
    "tasks": Page("/tasks", "Tasks", (
        Choice("view", "View", _words(mine="My tasks", team="Team tasks", done="Completed"), "mine, team or done",
               ends=("who",), usual="mine"),
        SEARCH,
    ), right="tasks"),
    "following": Page("/following", "Following", (
        Choice("view", "View", _words(orders="Orders", materials="Materials"), "orders or materials", usual="orders"),
        SEARCH,
    ), files=True),
    "settings": Page("/settings", "Settings, Excluded materials", (SEARCH,), _heads(
        text={"code": "Code", "name": "Description", "why": "Why"},
        date={"since": "Since"},
        number={"orders": "Orders"},
    ), files=True),
    "rules": Page("/settings/rules", "How Nexus counts"),
    "data": Page("/data", "Data"),
    "guide": Page("/guide", "Guide"),
    **{f"report-{r.id}": _report(r) for r in REPORTS},
}  # fmt: skip
# Views that are lists of their own, with the few filters that they have. Two of them know nothing of the months.
NARROW = {("materials", "idle"): ("search",), ("procurement", "likely"): ("search",),
          ("shortages", "plans"): ("search", "category")}  # fmt: skip
BARE = {("materials", "idle"), ("procurement", "likely")}
# How the order of a column is told, by its kind.
TURNS = {"date": ("earliest first", "latest first"), "month": ("earliest first", "latest first"),
         "text": ("from A to Z", "from Z to A"), "number": ("smallest first", "largest first")}  # fmt: skip


# ------------------------------------------------------------------ what a symbol stands for


def _named(desk: Desk, symbol: str) -> dict[str, Any]:
    there = desk.ledger.named(symbol)
    if there is None:
        raise Refused(f"“{symbol}” is no symbol that was given. Use find first, and give the symbol.")
    if there.get("part"):
        raise Refused(f"Several are called “{symbol}”. Use find with it, and take the one that is meant.")
    return there


def _material(desk: Desk, symbol: str) -> tuple[str, str]:
    there = _named(desk, symbol)
    if there["kind"] != "material":
        raise Refused(f"“{symbol}” is no material.")
    code = there["label"]
    units = {
        uom
        for table in (Material, Idle)
        for uom in table.shown.filter(batch=desk.batch, code=code).values_list("uom", flat=True)
    }
    if not units:
        raise Refused(f"{symbol} is not in the plan in use.")
    if len(units) > 1:
        raise Refused(f"{symbol} is counted in two units, so it is not clear which one is meant. The person chooses "
                      "it on the page themselves.")  # fmt: skip
    return code, units.pop()


def _supplier(desk: Desk, symbol: str) -> Told:
    """The key of whoever is asked about it, as Procurement has it: a purchase order leads to its supplier."""
    there = _named(desk, symbol)
    column = {"supplier": "supplier", "po": "po", "transfer": "ref"}.get(there["kind"])
    if column is None:
        raise Refused(f"“{symbol}” is no supplier, purchase order or transfer.")
    first = Receipt.shown.filter(batch=desk.batch, **{column: there["label"]}).order_by("n").first()
    if first is None:
        raise Refused(f"{symbol} is not in the plan in use.")
    key = supplier_key(first)
    return key, first.supplier or key.partition(":")[2]


# ------------------------------------------------------------------ the walk


class Walk:
    """From step to step: the page it is on by then, and what is chosen there. `stays`: it began on the page as the
    person has it, whose choices are known to the page alone."""

    def __init__(self, desk: Desk):
        self.desk = desk
        self.page = ""
        self.at: dict[str, str] = {}
        self.stays = False
        self.steps: list[dict[str, Any]] = []
        self.own: dict[str, Report] = {}  # by their page, reports that these very steps build

    def page_at(self, name: str) -> Page | None:
        """One of Nexus, or that of a report which the person had built."""
        if name in PAGES:
            return PAGES[name]
        id = name.removeprefix("report-")
        if name not in self.own and is_own(id) and (look := my_reports.look_of(self.desk.user, id)):
            self.desk.learns(look.get("names", ()))
            self.own[name] = built(id, look)
        return _report(self.own[name]) if name in self.own else None

    @property
    def there(self) -> Page:
        return self.page_at(self.page)

    # ------------------------------------------------------------- what goes to the page

    def put(self, do: str, label: str, **more: Any) -> None:
        href = self.there.href if self.page else ""
        self.steps.append({"do": do, "label": label, "page": href, "at": dict(self.at), "stays": self.stays} | more)

    def here(self) -> Page:
        if not self.page:
            raise Refused("The first step opens a page, a thing or a set. For the page as the person has it, open that "
                          "page with “to” as_it_is.")  # fmt: skip
        return self.there

    @property
    def span(self) -> tuple[int, str]:
        """The months that the page shows, and the first of them when it is not that of the files."""
        return int(self.at.get("months") or DEFAULT_MONTHS), self.at.get("from", "")

    @property
    def ends(self) -> bool:
        """Something waits for the press of the person, so nothing comes after it."""
        return bool(self.steps) and self.steps[-1]["do"] == "wait"

    def bare(self) -> bool:
        return (self.page, self.at.get("view")) in BARE

    @property
    def narrow(self) -> tuple[str, ...]:
        """The filters of a view that has only these. Empty: it has those of its page."""
        return NARROW.get((self.page, self.at.get("view", "")), ())

    def chosen(self, name: str, value: str) -> None:
        """Another choice of a list closes the panel beside it, as on the page."""
        for x in ("open", "part"):
            self.at.pop(x, None)
        if value or self.stays:
            self.at[name] = value  # empty, on a page that keeps its choices: this one goes
        else:
            self.at.pop(name, None)

    # ------------------------------------------------------------- one after the other

    def open(self, x: Mapping[str, Any]) -> None:
        name = _one(x)
        if page := self.page_at(name):
            if not may(self.desk.user, page.right):
                raise Refused(f"The page {page.label} is not open for this person.")
            self.page, self.at, self.stays = name, {}, x["to"] == "as_it_is"
            if name in ("orders", "materials") and not self.stays:
                self.at["view"] = "all"
            return self.put("open", f"Open {page.label}")
        if bare_symbol(name) in self.desk.ledger.sets:
            return self.open_set(name)
        there = self.desk.ledger.named(name)
        if there is None:
            raise Refused(f"“{name}” is no page, no set and no symbol that was given. Pages: {', '.join(PAGES)}.")
        if there["kind"] == "order":
            return self._open_on("orders", _named(self.desk, name)["label"], there["label"], view="all")
        if there["kind"] == "material":
            return self._open_material(name)
        return self._open_supplier(name)

    def _open_on(self, page: str, key: str, label: str, says: str = "Open {}", **usual: str) -> None:
        if self.page != page:
            self.page, self.at, self.stays = page, usual, False
        self.at = {k: v for k, v in self.at.items() if k != "part"} | {"open": key}
        self.put("panel", says.format(label))

    def _open_material(self, symbol: str) -> None:
        code, uom = _material(self.desk, symbol)
        if not Material.shown.filter(batch=self.desk.batch, code=code, uom=uom).exists():
            self.page = ""
            return self._open_on("materials", f"{code}|{uom}", code, view="idle", q=code)
        self._open_on("plan" if self.page == "plan" else "materials", f"{code}|{uom}", code, view="all")

    def _open_supplier(self, symbol: str) -> None:
        key, label = _supplier(self.desk, symbol)
        # What the person has on the page is not known here, so the months and the view that show the message are chosen
        # anew.
        there = self.page == "procurement" and self.stays
        unseen = there and "months" not in self.at
        if (there and "view" not in self.at) or self.bare():
            self.chosen("view", "")
        # Beyond the usual months somebody may still have to be asked, and the page then has to look as far.
        for months, start in dict.fromkeys((self.span, (MAX_MONTHS, ""))):
            source = self.desk.source(Query(table="suppliers", months=months, start=start))
            if any(x["key"] == key for x in source.suppliers):
                break
        else:
            raise Refused(f"Nothing is asked of {symbol} in this plan, so Nexus has no message for them.")
        if self.page != "procurement":
            self.page, self.at, self.stays = "procurement", {}, False
        if unseen or (months, start) != self.span:
            self._period(months, start)
        self._open_on("procurement", key, label, "Open the message to {}")

    def open_set(self, symbol: str) -> None:
        """The page with the filters of rows that were read. What it cannot filter by is said."""
        query = set_of(self.desk, symbol)
        page, at, left = makes.page_of(self.desk, query)
        if page not in PAGES:
            raise Refused("There is no page for this set.")
        at.pop("months", None)  # a kept view writes both as one
        self.page, self.at, self.stays = page, at, False
        months, start = query.months, query.start
        if start and not PAGES[page].later:  # so it has to show the months before as well
            left.append(f"the first month {_month(self.desk, start)[1]}")
            months, start = self._until(start, months), ""
        if (months, start) != self.span:
            self._period(months, start)
        sorts = query.sort in PAGES[page].sorts and page.startswith("report-")
        if query.sort and not sorts:
            left.append("the order of the rows")
        self.put("open", f"Open {PAGES[page].label}, filtered", left=left)
        if sorts:
            self._sorted(query.sort, query.down)

    def filter(self, x: Mapping[str, Any]) -> None:
        page, name, said = self.here(), _one(x), x["to"].strip()
        choice = page.by_id.get(name)
        if choice is None:
            there = f"It has: {', '.join(page.by_id)}." if page.by_id else "It has no filters."
            raise Refused(f"{page.label} cannot filter by “{name}”. {there} Tell the person so.")
        if self.narrow and name not in ("view", *self.narrow):
            raise Refused(f"This view of {page.label} has only: {', '.join(self.narrow)}. Open another "
                          "view, or tell the person so.")  # fmt: skip
        if name == "group" and self.at.get("view") == "mine":
            raise Refused("My dashboard has slicers of its own: change_dashboard puts one on it, and the person "
                          "chooses in it.")  # fmt: skip
        value, words = choice.of(self.desk, said) if said else ("", "")
        if value == choice.usual:
            value = ""
        any_sec = self.stays and "sec" in choice.ends and "sec" not in self.at
        for x in choice.ends:
            if self.stays:
                self.at.setdefault(x, "")
            elif x not in page.by_id:  # what was chosen by a step of its own stays
                self.at.pop(x, None)
        self.chosen(choice.at or choice.id, value)
        if name == "view" and self.narrow:  # what was chosen before, and this view does not have
            for gone in (x.at or x.id for x in page.choices if x.id not in ("view", *self.narrow)):
                if self.stays:
                    self.at[gone] = ""
                else:
                    self.at.pop(gone, None)
        label = f"{choice.label}: {words}" if words else choice.label
        label += ", any SEC item" if any_sec else ""
        label = label if said else f"Without the filter {choice.label}"
        self.put("filter", label, control=choice.label, chosen=words, **self._unfit(name))

    def _unfit(self, name: str) -> dict[str, Any]:
        """On a page that is taken as the person has it nobody knows here which view is open: those that do not have
        this filter, for the page to pass over the step there. Empty: it can be done in each."""
        if not self.stays or name == "view" or "view" in self.at:
            return {}
        views = [v for (page, v), has in NARROW.items() if page == self.page and name not in has]
        if (self.page, name) == ("overview", "group"):
            views.append("mine")
        return {"unfit": views} if views else {}

    def sort(self, x: Mapping[str, Any]) -> None:
        page, column = self.here(), _one(x)
        if column in page.sorts and self.at.get("show"):
            raise Refused("A drawing has no heads to sort by. Sort the list first, then show it so: its order stays.")
        if column in page.sorts and self.narrow:
            raise Refused(f"This view of {page.label} keeps its order. Open another view, or tell the person so.")
        if column not in page.sorts:
            there = f"It sorts by: {', '.join(page.sorts)}." if page.sorts else "Nexus keeps its order, on purpose."
            raise Refused(f"{page.label} cannot be sorted by “{column}”. {there}")
        if x["to"] not in ("up", "down"):
            raise Refused("“to” is up, the smallest and earliest first, or down.")
        self._sorted(column, x["to"] == "down")

    def _sorted(self, column: str, down: bool) -> None:
        head, kind = self.there.sorts[column]
        self.put("sort", f"Sort by {head}, {TURNS[kind][down]}", sort={"id": column, "desc": down}, control=head)

    def period(self, x: Mapping[str, Any]) -> None:
        page, start = self.here(), _one(x, empty=True)
        if not page.months or self.bare():
            raise Refused(f"{page.label} is not about a number of months.")
        if not x["to"].isdecimal():
            raise Refused("“to” is how many months, such as 3.")
        months = int(x["to"])
        if start and not page.later:
            since = _month(self.desk, start)[1]
            raise Refused(f"{page.label} always begins with the month of the files, never with {since}. "
                          f"{self._until(start, months)} months reach as far: tell the person so.")  # fmt: skip
        self.desk.source(Query("x", months=months, start=start))  # refused with the reason, when the plan ends before
        if self.page == "overview" and not start and months not in (1, 3, 6):
            raise Refused("Overview shows 1, 3 or 6 months, or a range of one's own with its first month in “on”.")
        self._period(months, start)
        since = f" from {_month(self.desk, start)[1]}" if start else ""
        bare = [v for page, v in BARE if page == self.page and self.stays and "view" not in self.at]
        self.put("filter", f"Show {months} {'month' if months == 1 else 'months'}{since}", control="Period",
                 **({"unfit": bare} if bare else {}))  # fmt: skip

    def _until(self, start: str, months: int) -> int:
        """How many months of the files' own on reach as far as so many from `start` on."""
        first, files = date.fromisoformat(f"{start}-01"), self.desk.batch.cutoff
        return min(MAX_MONTHS, (first.year - files.year) * 12 + first.month - files.month + months)

    def _period(self, months: int, start: str) -> None:
        self.chosen("from", start)
        self.chosen("months", str(months))

    def excel(self, x: Mapping[str, Any]) -> None:
        page = self.here()
        if not may(self.desk.user, "export"):
            raise Refused(makes.NO_FILES)
        if not page.files or self.at.get("view") in ("idle", "mine") or (self.page == "plan" and "open" in self.at):
            raise Refused(f"{page.label} has no list here that can be taken as Excel.")
        self.put("excel", "Take the list as Excel", control="Export")

    def fill_screen(self, x: Mapping[str, Any]) -> None:
        page = self.here()
        if SEARCH not in page.choices:  # every list has it
            raise Refused(f"{page.label} has no table that can fill the screen.")
        self.put("full", "Fill the screen with the table", control="Full screen")

    # ------------------------------------------------------------- what is filled in, and left to the person

    def exclude(self, x: Mapping[str, Any]) -> None:
        codes = self._codes(x)
        if twice := Excluded.objects.filter(code__in=codes.values()).values("code").distinct().count():
            raise Refused(f"{twice} of these {'is' if twice == 1 else 'are'} excluded already.")
        pairs = [_material(self.desk, one) for one in codes]
        why = self._said(x["words"], WHY_MOST)
        if not why:
            raise Refused("Everybody reads why a material is excluded, so give the reason in “words”. If the person "
                          "did not say it, ask for it in one sentence.")  # fmt: skip
        self._settings()
        self.at["open"] = "add"
        self.put("form", "Open the form", control="Exclude materials", form="exclude")
        said = _listed([code for code, _ in pairs], "materials")
        self.put("fill", f"Tick {said}", tick=[f"{code}|{uom}" for code, uom in pairs])
        self.put("fill", f"Write why: {why}", why=why)
        self.wait(f"Exclude {'it' if len(pairs) == 1 else 'them'}, for everybody", "exclude")

    def count_again(self, x: Mapping[str, Any]) -> None:
        codes = {*self._codes(x).values()}
        pairs = [*Excluded.objects.filter(code__in=codes).order_by("code", "uom").values_list("code", "uom")]
        if {code for code, _ in pairs} != codes:
            raise Refused("One of these is not on the list of excluded materials, so it counts already.")
        self._settings()
        said = _listed(sorted(codes), "materials")
        self.put("form", f"Find {said} in the list", form="count_again", keys=[f"{code}|{uom}" for code, uom in pairs])
        self.wait(f"Count {'it' if len(pairs) == 1 else 'them'} again, for everybody", "count_again")

    def _codes(self, x: Mapping[str, Any]) -> dict[str, str]:
        """By their symbols. No page has one that is excluded, so it is known by the code alone."""
        if not may(self.desk.user, "leave_out"):
            raise Refused("This person may not change which materials are excluded. A Super Admin can open that.")
        there = {one: _named(self.desk, one) for one in _some(x)}
        if other := [one for one, x in there.items() if x["kind"] != "material"]:
            raise Refused(f"“{other[0]}” is no material.")
        return {one: x["label"] for one, x in there.items()}

    def _settings(self) -> None:
        if self.page != "settings" or self.stays or self.at:
            self.page, self.at, self.stays = "settings", {}, False
            self.put("open", "Open Settings, Excluded materials")

    def task(self, x: Mapping[str, Any]) -> None:
        """The same as a proposal of a task (`makes.propose_task`), in the form of the page."""
        given = {"title": x["to"], "words": x["words"], "person": x["person"], "about": _one(x, empty=True),
                 "due": x["due"]}  # fmt: skip
        title, says, give = makes.task_of(self.desk, given)
        kind, key = give["about"]
        about = {"kind": kind, "key": key, "label": dict(says)["About"]} if kind else None
        draft = {"title": title, "words": give["words"], "due": give["due"] or None, "who": give["who"], "about": about}
        self.put("form", f"Fill in the task “{title}”", form="task", task=draft)
        self.wait(f"Give it to {dict(says)['For']}", "task")

    def reason(self, x: Mapping[str, Any]) -> None:
        if not may(self.desk.user, "reasons"):
            raise Refused("This person may not write reasons.")
        choice, words = x["to"], self._said(x["words"], notes.WORDS_MOST)
        if choice not in NOT_STARTED:
            raise Refused(f"“to” is one of: {', '.join(NOT_STARTED)}.")
        if choice == "other" and not words:
            raise Refused("Another reason needs the words of the person in “words”.")
        refs = []
        for one in _some(x):
            if (there := _named(self.desk, one))["kind"] != "order":
                raise Refused(f"“{one}” is no order.")
            refs.append(there["label"])
        starts = dict(Order.objects.filter(batch=self.desk.batch, ref__in=refs).values_list("ref", "start"))
        if gone := len(refs) - len(starts):
            raise Refused(f"{gone} of these orders {'is' if gone == 1 else 'are'} not in the plan in use.")
        if any(s is None or s > self.desk.batch.cutoff for s in starts.values()):
            raise Refused("A reason says why an order did not start, and the Start of one of these has not come.")
        said = _listed(refs, "orders")
        self.put("form", f"Fill in why {said} did not start: {NOT_STARTED[choice]}", form="reason",
                 reason={"refs": refs, "choice": choice, "words": words})  # fmt: skip
        self.wait(f"Write it for {said}", "reason")

    def _said(self, words: str, most: int) -> str:
        said = makes.line_of(self.desk, words)
        if len(said) > most:
            raise Refused(f"“words” has {most} letters at most here.")
        return said

    def wait(self, label: str, form: str) -> None:
        self.put("wait", label, form=form)


def _one(x: Mapping[str, Any], *, empty: bool = False) -> str:
    on = [one.strip() for one in x["on"] if one.strip()]
    if len(on) > 1 or (not on and not empty):
        raise Refused(f"The step {x['do']} takes one thing in “on”.")
    return on[0] if on else ""


def _some(x: Mapping[str, Any]) -> list[str]:
    on = [*dict.fromkeys(bare_symbol(one) for one in x["on"] if one.strip())]
    if not 1 <= len(on) <= ONES_MOST:
        raise Refused(f"The step {x['do']} takes 1 to {ONES_MOST} symbols in “on”.")
    return on


def _listed(names: Sequence[str], noun: str) -> str:
    return ", ".join(names) if len(names) <= NAMED else f"{len(names)} {noun}"


DOES: dict[str, Callable[[Walk, Mapping[str, Any]], None]] = {
    "open": Walk.open, "filter": Walk.filter, "sort": Walk.sort, "months": Walk.period, "excel": Walk.excel,
    "fill_screen": Walk.fill_screen, "exclude": Walk.exclude, "count_again": Walk.count_again, "task": Walk.task,
    "reason": Walk.reason,
}  # fmt: skip


def do_steps(desk: Desk, given: Mapping[str, Any]) -> str:
    title, steps = makes.title_of(desk, given["title"]), given["steps"]
    if not 1 <= len(steps) <= MOST:
        raise Refused(f"One to {MOST} steps are carried out at once.")
    walk = Walk(desk)
    for i, x in enumerate(steps, 1):
        if walk.ends:
            raise Refused("What waits for the press of the person is the last step, and there is one of them at most.")
        if x["do"] not in DOES:
            raise Refused(f"There is no step “{x['do']}”. There are: {', '.join(DOES)}.")
        try:
            DOES[x["do"]](walk, x)
        except Refused as e:
            raise Refused(f"Step {i}, {x['do']}: {e}") from None
    if len(walk.steps) > MOST:
        raise Refused(f"On the page these become {len(walk.steps)} steps, and {MOST} are carried out at once. Leave "
                      "out what can wait, and say so.")  # fmt: skip
    symbol = desk.ledger.show("g", {"what": "run", "title": title, "steps": walk.steps})
    said = begins(symbol)
    if walk.ends:
        said += " The last step is only filled in: say that nothing changes until they press the button on the page."
    if left := [x for s in walk.steps for x in s.get("left", ())]:
        said += f" The page cannot filter by {len(left)} of what the set asks: say that it shows more than that."
    return said


def begins(symbol: str) -> str:
    return (f"{symbol} begins on the page by itself when your answer is there. Put [[{symbol}]] on a line of its own, "
            "and say in one sentence what you are going to do. It is not done yet: never say that it is, nor what came "
            "of it.")  # fmt: skip


# ------------------------------------------------------------------ what became of it

RAN = ("begun", "done", "stopped")


def ran(ask: Ask, symbol: str, how: str, n: int, again: bool) -> None:
    """Written by the page that carries it out. Begun once: neither a reload nor another window plays it again by itself
    (`again`: the person asked for it), nor on another plan than the one it was made for."""
    with transaction.atomic():
        ask, put = makes.held(ask, symbol, "run", "These steps are not there any more.")
        if n > len(put["steps"]):
            raise Stop(404, "gone", "These steps are not there any more.")
        if how == "begun":
            if symbol in ask.did and not again:
                raise Stop(409, "ran", "These steps were carried out already.")
            now = Site.objects.values_list("revision", flat=True).get(pk=1)
            if now != ask.answer["plan"]["revision"]:
                raise Stop(409, "other_plan", "The plan is another one by now, so these steps are not carried out. Ask "
                           "again.")  # fmt: skip
        elif symbol not in ask.did:
            raise Stop(409, "gone", "These steps were never begun.")
        makes.became(ask, symbol, {"ran": how, "steps": n})


# ------------------------------------------------------------------ how it is offered


def _page_in_words(name: str, page: Page) -> str:
    said = f"- {name} = {page.label}"
    if page.choices:
        said += f". Filters: {'; '.join(f'{c.id} ({c.means})' if c.means else c.id for c in page.choices)}"
    if page.sorts and not name.startswith("report-"):
        said += f". Sorts by: {', '.join(page.sorts)}"
    return said


CATALOGUE = "\n".join(_page_in_words(name, page) for name, page in PAGES.items()) + (
    "\nA report sorts by the columns of its table, which has its name without “report-”. A filter with nothing beside "
    "it takes a word of its column."
)

TOOL = a_tool(
    "do_steps", f"Works on the pages of Nexus before the eyes of the person: one to {MOST} steps, one after the other. "
    "The pages with their filters stand in “The pages of do_steps”. Only for what they ask you to do or to be shown on "
    "a page. A question is answered with figures.",
    title=a_text("What it does as a whole, in a few words of English"),
    steps=a_list("In their order", an_object(
        do=a_text("open: a page, a thing or a set. filter, sort, months: on the page that is open by then. excel: "
                  "takes its list as a file. fill_screen: its table over the whole window. exclude, count_again, task, "
                  "reason: fills in the form for that and leaves the last press to the person, so it is the last step",
                  enum=[*DOES]),
        on=a_list("open: one name of a page, one symbol, or one set such as d1. filter: the name of the filter. sort: "
                  "the column. months: the first month as 2027-01, or nothing. exclude, count_again: symbols of "
                  "materials. task: what it is about, or nothing. reason: symbols of orders. Else nothing"),
        to=a_text("open: as_it_is keeps what the person has chosen on that page, else empty. filter: its value, or "
                  "empty to take it off. sort: up or down. months: how many. task: its title. reason: "
                  f"{', '.join(NOT_STARTED)}. Else empty"),
        words=a_text("exclude: why, as everybody will read it. task: what else has to be known. reason: the person's "
                     "own words, or empty. Else empty"),
        person=a_text("task: who is to do it, a symbol such as U1, or me. Else empty"),
        due=a_text("task: wanted by, as 2026-12-31, or empty. Else empty"))),
)  # fmt: skip
