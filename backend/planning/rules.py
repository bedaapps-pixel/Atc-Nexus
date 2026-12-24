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


@call("GET")
def fixed(request):
    today = timezone.localdate()
    early = date(today.year, 12, rules.DEFERRAL_DAY - 1)
    late = early + timedelta(days=1)
    # Both for an order that starts in January: one on the first, where the end of the month before counts, one later.
    starts = (date(today.year + 1, 1, 1), date(today.year + 1, 1, 5))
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
