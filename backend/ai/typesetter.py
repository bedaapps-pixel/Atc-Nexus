"""Sets one PDF in a process of its own, started by `paper_pdf.py`: the page comes in as JSON, the file goes out.

typst keeps all it has worked out, some hundred MB after a long list, and gives nothing of it back before its process
ends. The container of the assistant lives for weeks, and has 1 GB (compose.yaml).
"""

import re
import sys
from pathlib import Path

import typst

HERE = Path(__file__).parent


def pages(pdf: bytes) -> int:
    return max(map(int, re.findall(rb"/Count (\d+)", pdf)), default=0)


def main() -> None:
    page = {"main.typ": (HERE / "paper.typ").read_bytes(), "mark.svg": (HERE / "mark.svg").read_bytes()}
    page["paper.json"] = sys.stdin.buffer.read()
    fonts = typst.Fonts(include_system_fonts=False, include_embedded_fonts=True, font_paths=[str(HERE / "fonts")])
    out, close = (typst.compile(page, format="pdf", font_paths=fonts, sys_inputs={"close": x}) for x in "ny")
    # Rows that stand a little closer often save a last page with hardly anything on it.
    sys.stdout.buffer.write(close if pages(close) < pages(out) else out)


if __name__ == "__main__":
    main()
