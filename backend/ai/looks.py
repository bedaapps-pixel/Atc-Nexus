"""The colours of what is drawn and marked in a file of the assistant: each stands for one meaning, the same on the
pages, in Excel and in the PDF. What has no meaning of its own takes the next of `PLAIN`, in their order."""

from __future__ import annotations

from collections.abc import Sequence

BRAND, BRAND_TINT, INK, MUTED, LINE, STRIPE = "#1A8150", "#E5F3EB", "#17201B", "#56645C", "#DDE4E0", "#F6F9F7"
LOOKS = {"need": "#718278", "comes": "#5F7FB8", "unsure": "#BD7A14", "rest": "#2C3A32", "less": "#D64F47",
         "good": "#1F9460", "check": "#8D7CBC"}  # fmt: skip
# Told apart by people who see colours otherwise, too: checked with the rules of the charts of Nexus.
PLAIN = ("#1A8150", "#3F6FB5", "#D08A16", "#A0489A")
# Behind a word in a table, and the word on it.
TINTS = {"less": ("#FDECEB", "#8F1E18"), "unsure": ("#FDF0D3", "#6E4100"), "comes": ("#E6EFFC", "#1D4F93"),
         "good": ("#E2F4EA", "#0F5A37"), "check": ("#F0EBFC", "#4F3696")}  # fmt: skip

_OF_FIELD = {
    "demand": "need", "incoming": "comes", "dated": "comes", "deliveries": "comes", "open": "comes",
    "shortage": "less", "gap": "less", "uncovered": "less", "short": "less", "purchase": "less",
    "late": "unsure", "expedite": "unsure", "closing": "rest", "held": "check", "hold": "check", "stock": "good",
    "opening": "good",
}  # fmt: skip
OF_WORD = {
    "Uncovered Shortage": "less", "Late Material": "unsure", "Covered by Incoming": "comes", "Ready Now": "good",
    "Data Issue": "check", "Runs short": "less", "Waits for a delivery": "unsure", "To check": "check",
    "Enough": "good", "Purchase required": "less", "Expedite delivery": "unsure", "Late delivery": "unsure",
    "QC hold review": "comes", "Verify Supply": "check", "Worse": "less", "Better": "good", "New": "comes",
}  # fmt: skip


def of_field(name: str) -> str:
    return _OF_FIELD.get(name, "")


def colours(looks: Sequence[str]) -> list[str]:
    """Of several series side by side. Where two would have one colour, or one has no meaning, none goes by it."""
    if len(looks) == 1:
        return [LOOKS.get(looks[0], BRAND)]
    if all(looks) and len(set(looks)) == len(looks):
        return [LOOKS[x] for x in looks]
    return [PLAIN[i % len(PLAIN)] for i in range(len(looks))]
