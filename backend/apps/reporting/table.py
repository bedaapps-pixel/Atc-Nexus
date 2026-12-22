"""Turns a report and its settings into plain columns and rows. The preview and the workbook both use this."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from apps.planning import exclusions
from apps.planning.queries import Range
from apps.planning.views import RangeSerializer
from apps.snapshots.models import ImportBatch

from .catalog import Report, payload
from .datasets import Column, Group, query_params

PERIOD = "period."
MAX_FILTER_VALUES = 2000


class ConfigSerializer(serializers.Serializer):
    columns = serializers.ListField(child=serializers.CharField(max_length=60), min_length=1, max_length=100)
    filters = serializers.DictField(child=serializers.ListField(
        child=serializers.CharField(max_length=300, trim_whitespace=False), max_length=MAX_FILTER_VALUES), default=dict)
    group = serializers.CharField(max_length=40, allow_blank=True, default="")
    sort = serializers.CharField(max_length=200, allow_blank=True, default="")
    period = RangeSerializer(default=dict)


@dataclass(frozen=True)
class Config:
    columns: list[str]
    filters: dict[str, list[str]]
    group: str
    sort: str
    period: Range

    def as_json(self) -> dict:
        p = self.period
        return {"columns": self.columns, "filters": self.filters, "group": self.group, "sort": self.sort,
                "period": {"first": p.first, "last": p.last, "granularity": p.granularity}}


def read_config(report: Report, raw: dict) -> Config:
    """Validated settings; what is not sent keeps the report's default. The record's own column always comes first."""
    raw = {**payload(report)["defaults"], **raw}
    data = ConfigSerializer(data=raw)
    data.is_valid(raise_exception=True)
    v = data.validated_data
    ds = report.dataset
    known = {c.id for c in ds.columns}
    if unknown := [c for c in v["columns"] if c not in known]:
        raise ValidationError({"columns": f"This report has no column named {unknown[0]}."})
    if unknown := set(v["filters"]) - {f.key for f in report.filters}:
        raise ValidationError({"filters": f"This report has no filter named {sorted(unknown)[0]}."})
    if v["group"] and v["group"] not in {g.id for g in ds.groups}:
        raise ValidationError({"group": f"This report cannot be grouped by {v['group']}."})
    first = ds.columns[0].id
    period = RangeSerializer(data=raw.get("period") or {})
    period.is_valid(raise_exception=True)
    return Config([first, *(c for c in dict.fromkeys(v["columns"]) if c != first)],
                  {k: x for k, values in v["filters"].items() if (x := [s for s in values if s])},
                  v["group"], v["sort"], Range(**period.validated_data))


@dataclass(frozen=True)
class Head:
    """One column as it is shown: a report column, or one measure of one period."""

    id: str
    label: str
    kind: str
    unknown: bool
    total: tuple[str, ...]
    band: str
    get: Callable[[dict], object]


@dataclass
class Table:
    heads: list[Head]
    rows: list[dict]
    count: int
    group: Group | None

    def cells(self, row: dict) -> list:
        return [value(h.get(row)) for h in self.heads]

    def sections(self) -> list[tuple[str, list[dict]]]:
        """Rows by group, in the order the groups first appear."""
        if self.group is None:
            return [("", self.rows)]
        out: dict[str, list[dict]] = {}
        for row in self.rows:
            out.setdefault(self.group.get(row), []).append(row)
        return list(out.items())


def value(v):
    if isinstance(v, datetime):
        return timezone.localtime(v).date()
    if isinstance(v, (list, tuple)):
        return ", ".join(v) or None
    return None if v == "" else v


def _measure(index: int, column: Column) -> Callable[[dict], object]:
    return lambda row: column.get(row["periods"][index])


def _heads(config: Config, columns: dict[str, Column], periods: list[dict]) -> list[Head]:
    """All period measures stay together, repeated for each period, where the first of them was placed."""
    measures = [columns[c] for c in config.columns if c.startswith(PERIOD)]
    out: list[Head] = []
    for name in config.columns:
        c = columns[name]
        if not name.startswith(PERIOD):
            out.append(Head(c.id, c.label, c.kind, c.unknown, c.total, "", c.get))
        elif c is measures[0]:
            out += [Head(f"{p['start']}.{m.id}", m.label, m.kind, m.unknown, m.total, p["label"], _measure(i, m))
                    for i, p in enumerate(periods) for m in measures]
    return out


def build(report: Report, config: Config, batch: ImportBatch, user, limit: int | None = None) -> Table:
    ds = report.dataset
    group = next((g for g in ds.groups if g.id == config.group), None)
    params = query_params(ds, {**config.filters, **report.locked}, config.sort, group)
    found = ds.fetch(batch, params, config.period, exclusions.active_codes(), user, limit)
    return Table(_heads(config, {c.id: c for c in ds.columns}, found.periods), found.rows, found.count, group)


def total(head: Head, rows: list[dict]) -> Decimal | None:
    """Sum of a group, or nothing when its units differ or a quantity is unknown."""
    if not head.total or any(len({row[k] for row in rows}) != 1 for k in head.total):
        return None
    values = [head.get(row) for row in rows]
    if any(v is None for v in values):
        return None
    return sum(values, Decimal(0))


def describe_filters(report: Report, config: Config) -> list[tuple[str, str]]:
    known = {f.key: f for f in report.dataset.filters}
    out = []
    for key, values in {**report.locked, **config.filters}.items():
        f = known[key]
        out.append((f.label, ", ".join(f.labels.get(v, v) for v in values)))
    return out


def period_text(batch: ImportBatch, rng: Range) -> str:
    first, last = (f"{d:%b %Y}" for d in rng.months(batch.snapshot_date))
    view = {"month": "by month", "half": "by half month", "week": "by week"}[rng.granularity]
    return f"{first if first == last else f'{first} to {last}'}, {view}"


def is_date(v) -> bool:
    return isinstance(v, date)
