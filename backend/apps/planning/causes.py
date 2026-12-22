"""Why an order is "Data issue" and what clears it.

The engine gives one status to several situations, and each needs a different person: an overdue delivery without a
confirmed date is a call to the supplier, not a correction in Odoo. The cause is read from the reasons stored with the
order, so the status and every published number stay as they are. Each order has exactly one cause: they add up.
"""

from __future__ import annotations

from django.db.models import BooleanField, Case, CharField, F, Func, Q, Value, When

from nexus_engine.model import Readiness

# Key, name, next step, and the follow-up action (nexus_engine.procurement) that lists the lines to work on.
# Listed in this order everywhere.
CAUSES = (
    ("delivery", "Delivery date not confirmed", "Get a confirmed date from the supplier", "late"),
    ("delivery_more", "Delivery date and another cause", "Get the date, then clear the other reason", "late"),
    ("verify", "Incoming quantity does not match", "Compare it with the open receipts in Odoo", "verify"),
    ("components", "No component lines", "Add the components to the order in Odoo", None),
    ("record", "Incomplete or conflicting record", "Correct in Odoo each record that the order names", None),
)
LABEL = {key: label for key, label, *_ in CAUSES}
STEP = {key: step for key, _, step, _ in CAUSES}

# How the engine words these reasons (nexus_engine.readiness). A test fails if the wording there changes.
DELIVERY = "Overdue Incoming — Delivery Date Unconfirmed (C24/C45)"
VERIFY = "Verify supply: "
COMPONENTS = "has no component lines: "
SHORT = "uncovered after all eligible supply"
LATE = "Last receipt usable "


def _any(field: str, test: str) -> Func:
    """Whether one item of a stored list passes a jsonpath test."""
    return Func(F(field), Value(f"$[*] ? ({test})"), function="jsonb_path_exists",
                template="%(function)s(%(expressions)s::jsonpath)", output_field=BooleanField())


def with_cause(orders):
    """Adds `cause`: null unless the order is "Data issue"."""
    return orders.annotate(cause=Case(
        When(~Q(status=Readiness.DATA_ISSUE.value), then=None),
        When(_any("reasons", f'@ == "{DELIVERY}"') & _any("reasons", f'@ != "{DELIVERY}"'), then=Value("delivery_more")),
        When(_any("reasons", f'@ == "{DELIVERY}"'), then=Value("delivery")),
        When(~_any("reasons", f'!(@ starts with "{VERIFY}")'), then=Value("verify")),
        When(~_any("reasons", f'!(@ like_regex "{COMPONENTS}")'), then=Value("components")),
        default=Value("record"), output_field=CharField()))


# The order also has lines that are short or late, so clearing the cause alone does not make it ready. The warnings keep
# what is known of the lines that are less severe than the status; `blockers` has one status per material only.
ALSO_BLOCKED = _any("warnings", f'@ like_regex "{SHORT}" || @ starts with "{LATE}"')
