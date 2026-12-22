"""Bill of Material comparison (C44, A51).

Evidence for review only. Demand always comes from the actual component, its Real Quantity and its unit.
"""

from __future__ import annotations

from dataclasses import dataclass

from .allocation import AllocationPlan, is_material
from .model import ComponentLine
from .readiness import product_code


@dataclass(frozen=True)
class BomException:
    line: ComponentLine
    kind: str  # "bom_mismatch" | "bom_missing"
    reason: str


def bom_exceptions(plan: AllocationPlan) -> list[BomException]:
    """Material rows of eligible orders whose Bill of Material line is absent or names another code."""
    out: list[BomException] = []
    for order in plan.eligible_orders:
        for line in plan.components_by_order.get(order.ref, []):
            if not line.code or not is_material(line.category):
                continue
            if not line.bom_line and not line.bom_component:
                out.append(BomException(line, "bom_missing", "No Bill of Material line; the actual component is planned"))
                continue
            expected = product_code(line.bom_component)
            if expected is None:
                out.append(BomException(
                    line, "bom_missing",
                    "The Bill of Material line names no product code to compare; the actual component is planned"))
            elif expected != line.code:
                out.append(BomException(
                    line, "bom_mismatch",
                    f"The Bill of Material names {expected}; the actual component {line.code} is planned"))
    return out
