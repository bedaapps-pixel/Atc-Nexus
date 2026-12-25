"""The words of a file that a person got from a supplier: an e-mail, a workbook, a PDF with text in it. Started by
`words_of` in a process of its own, without any setting of Nexus and with little memory and time: the file comes from
outside, and whoever wrote it may mean harm. Nothing of it is ever run or opened again.

The file comes in, `{"words", "left_out"}` or `{"why"}` goes out."""

from __future__ import annotations

import io
import json
import re
import subprocess
import sys
from datetime import date, datetime
from email import message_from_bytes, policy
from html.parser import HTMLParser

BYTES_MOST = 5 * 1024 * 1024
LETTERS_MOST = 20_000
PAGES_MOST, ROWS_MOST = 30, 1_000
SECONDS_MOST, MEMORY_MOST = 15, 700 * 1024 * 1024
KINDS = {"eml": "mail", "xlsx": "book", "xls": "book", "xlsb": "book", "ods": "book", "pdf": "pdf", "txt": "text"}


class Unreadable(Exception):
    def __init__(self, why: str):
        super().__init__(why)
        self.why = why


def words_of(kind: str, data: bytes) -> tuple[str, list[str]]:
    """Its words, and the names of what was not read, such as the files that hang on an e-mail."""
    try:
        done = subprocess.run(  # noqa: S603  our own program; the kind is one of KINDS
            [sys.executable, "-I", __file__, KINDS[kind]],
            input=data,
            capture_output=True,
            timeout=SECONDS_MOST,
            env={"PATH": "/usr/bin:/bin"},
        )
        said = json.loads(done.stdout) if not done.returncode else {"why": "broken"}
    except (subprocess.TimeoutExpired, json.JSONDecodeError):
        said = {"why": "broken"}
    if "why" in said:
        raise Unreadable(said["why"])
    return said["words"], said["left_out"]


# ------------------------------------------------------------------ inside its own process


class _Text(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.out: list[str] = []
        self.quiet = 0

    def handle_starttag(self, tag, attrs):
        self.quiet += tag in ("style", "script", "head")
        if tag in ("br", "p", "div", "tr", "li", "h1", "h2", "h3", "blockquote", "table"):
            self.out.append("\n")
        elif tag in ("td", "th"):
            self.out.append(" | ")

    def handle_endtag(self, tag):
        self.quiet = max(0, self.quiet - (tag in ("style", "script", "head")))

    def handle_data(self, data):
        if not self.quiet:
            self.out.append(re.sub(r"\s+", " ", data))


def _html(said: str) -> str:
    text = _Text()
    text.feed(said)
    return "".join(text.out)


def _mail(data: bytes) -> tuple[str, list[str]]:
    mail = message_from_bytes(data, policy=policy.default)
    named = [x.get_filename() or x.get_content_type() for x in mail.iter_attachments()]
    for kind in ("plain", "html"):  # some programs send the first one blank
        if part := mail.get_body(preferencelist=(kind,)):
            said = _html(part.get_content()) if kind == "html" else part.get_content()
            if said.strip():
                return said, named
    raise Unreadable("empty")


def _cell(x: object) -> str:
    if isinstance(x, datetime | date):
        return x.strftime("%Y-%m-%d")
    if isinstance(x, float) and x.is_integer():
        return str(int(x))
    return str(x).strip()


def _book(data: bytes) -> tuple[str, list[str]]:
    from python_calamine import CalamineWorkbook

    book = CalamineWorkbook.from_filelike(io.BytesIO(data))
    lines, left = [], []
    for name in book.sheet_names:
        rows = [r for r in book.get_sheet_by_name(name).to_python() if any(_cell(x) for x in r)]
        if len(lines) + len(rows) > ROWS_MOST:
            left.append(name)
            continue
        lines += [" | ".join(_cell(x) for x in row).strip(" |") for row in rows]
    return "\n".join(lines), left


def _pdf(data: bytes) -> tuple[str, list[str]]:
    from pypdf import PdfReader  # with `cryptography`, for one that is encrypted

    of = PdfReader(io.BytesIO(data))
    if of.is_encrypted and not of.decrypt(""):
        raise Unreadable("locked")
    said = "\n".join(page.extract_text() or "" for page in of.pages[:PAGES_MOST])
    if not said.strip():
        raise Unreadable("picture")
    left = [f"pages after {PAGES_MOST}"] if len(of.pages) > PAGES_MOST else []
    return said, left


def _plain(data: bytes) -> tuple[str, list[str]]:
    for code in ("utf-8-sig", "cp1256"):
        try:
            return data.decode(code), []
        except UnicodeDecodeError:
            continue
    raise Unreadable("broken")


def main() -> None:
    import resource

    resource.setrlimit(resource.RLIMIT_AS, (MEMORY_MOST, MEMORY_MOST))
    resource.setrlimit(resource.RLIMIT_CPU, (SECONDS_MOST, SECONDS_MOST))
    resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))
    read = {"mail": _mail, "book": _book, "pdf": _pdf, "text": _plain}[sys.argv[1]]
    try:
        words, left_out = read(sys.stdin.buffer.read())
        if not words.strip():
            raise Unreadable("empty")
        out = {"words": words, "left_out": left_out}
    except Unreadable as e:
        out = {"why": e.why}
    except Exception:  # of a file that is broken, or made to break its reader
        out = {"why": "broken"}
    sys.stdout.write(json.dumps(out))


if __name__ == "__main__":
    main()
