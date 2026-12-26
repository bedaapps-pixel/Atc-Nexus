"""The fixed rules, to be read and never changed (R049, P050). Each figure comes from `engine.rules` at the moment it
is asked for, and each example is worked out by the function that the calculation uses, so the page cannot say
another thing than what is counted. The sentences around them stand on the page.
"""

from __future__ import annotations

from datetime import date, timedelta

from django.utils import timezone

from engine import rules

from . import steps
from .web import call


@call("GET", right="read")
def fixed(request):
    today = timezone.localdate()
    late = date(today.year, 12, rules.DEFERRAL_DAY)
    early = late - timedelta(days=1)
    # Early in a month, on its first day, and at its end, where the day before the start would be too late.
    starts = (
        date(today.year + 1, 1, 5),
        date(today.year + 1, 1, 1),
        date(today.year, 12, min(31, rules.DEFERRAL_DAY + 3)),
    )
    return {
        "version": steps.RULES,
        "orderStates": sorted(rules.OPEN_STATES),
        "materialRoots": sorted(rules.MATERIAL_ROOTS),
        "deliveryStatus": rules.READY_STATUS,
        "tolerance": rules.plain(rules.TOLERANCE),
        "deferralDay": rules.DEFERRAL_DAY,
        "usable": [{"due": due, "from": rules.usable_on(due)} for due in (early, late)],
        "ask": [{"start": start, "by": rules.ask_for(start, date(today.year, 1, 1))} for start in starts],
        "months": {"usual": rules.DEFAULT_MONTHS, "most": rules.MAX_MONTHS},
        "staleAfter": rules.STALE_AFTER,
        "oldStart": rules.OLD_START,
        "stillComing": rules.STILL_COMING,
    }
