"""FIFO priority keys (C16–C18): Start date, then numeric order number, then split suffix."""

from __future__ import annotations

import re

_RANK = re.compile(r"^(\d+)(?:-(\d+))?$")


def order_rank(reference: str) -> tuple[int, int] | None:
    """Numeric rank from the final '/' token: '10' -> (10, -1), '10-007' -> (10, 7).

    Returns None when the token is not numeric (the pool becomes unresolved).
    Prefixes such as PF01/MO or RM01/PCON never affect the rank (C2, A12).
    """
    token = reference.rsplit("/", 1)[-1].strip()
    m = _RANK.match(token)
    if not m:
        return None
    return int(m.group(1)), int(m.group(2)) if m.group(2) is not None else -1
