"""Approved planning constants. Changing any value requires an owner decision
and a RULE_VERSION bump (see docs/BUSINESS_RULES.md)."""

from decimal import Decimal

RULE_VERSION = "2026.12.2"

# C10 — MO states that create open demand (PCON uses identical gates, C2).
ELIGIBLE_MO_STATES: frozenset[str] = frozenset({"Confirmed", "In Progress", "To Close"})

# C31 — component category roots that are planned materials.
MATERIAL_ROOTS: frozenset[str] = frozenset({"Raw Material", "Consumables"})
CATEGORY_SEPARATOR = " / "
SEMI_FG_ROOT = "Semi-FG"
FINISHED_GOOD_ROOT = "Finished Good"

# C26 — receipt eligibility.
READY_STATUS = "Ready"
VENDOR_LOCATION = "Partner Locations/Vendors"

# C19/C21/C22 — receipts scheduled on day >= 25 become usable on day 1 of next month.
DEFERRAL_DAY = 25

# Owner decision 2026-12-19 (Q5): C43 discrepancy tolerance, both directions.
SUPPLY_TOLERANCE = Decimal("0.001")

# Supplier origin (PROC-01).
LOCAL_COUNTRY = "saudi arabia"
UNKNOWN_COUNTRY_TOKENS: frozenset[str] = frozenset({"", "unknown", "n/a", "na", "-"})

# Planning horizon (owner decision Q6).
DEFAULT_HORIZON_MONTHS = 6
MAX_HORIZON_MONTHS = 12

PCON_TOKEN = "PCON"
