"""What an Excel file says beside the figures of a row: how it stood in the plan before (R071), and the last note of the
team (R073). As on the page. A column that would be empty in every row is left out."""

from __future__ import annotations

from collections.abc import Callable, Collection, Mapping
from typing import Any

from django.utils import timezone

from planning import changes
from planning.excel import CONDITIONS, Column
from planning.models import Batch

from . import things

SAYS = {changes.BETTER: "Got better", changes.WORSE: "Got worse", changes.NEW: "New in this plan"}
MATERIAL_STATE = {str(k): words for k, words in CONDITIONS.items()} | {"idle": "No open order asks for it"}


def cells[Row](
    batch: Batch,
    kind: str,
    rows: Collection[Row],
    key: Callable[[Row], str],
    states: Mapping[str, str],
    months: int | None,
) -> list[tuple[Column, Callable[[Row], Any]]]:
    """Each column with what stands in it for a row. `months=None`: nothing is compared."""
    keys = {key(x) for x in rows}
    of: list[tuple[Column, Callable[[Row], Any]]] = []
    try:
        was = changes.before(batch) if months else None
    except changes.NoneBefore:
        was = None
    if was and months:
        every = changes.orders(was, batch) if kind == things.ORDER else changes.materials(was, batch, months)
        found = {k: x for k in keys if (x := every.get(k)) and x.what in SAYS}
        if found:
            since, before = f"Since the Plan of {was.cutoff:%d %b %Y}", lambda x: x.before and states[x.before.state]
            of += [
                (Column(since, 20), _of(found, key, lambda x: SAYS[x.what])),
                (Column("State Before", 24), _of(found, key, before)),
            ]
    if notes := things.notes(kind, keys):
        of += [
            (Column("Last Note", 48), _of(notes, key, lambda x: x["words"])),
            (Column("Note By", 18), _of(notes, key, lambda x: x["by"])),
            (Column("Note Of"), _of(notes, key, lambda x: timezone.localtime(x["at"]).date())),
        ]
    return of


def _of[Row](those: Mapping[str, Any], key: Callable[[Row], str], says: Callable[[Any], Any]) -> Callable[[Row], Any]:
    return lambda row: says(those[k]) if (k := key(row)) in those else None
