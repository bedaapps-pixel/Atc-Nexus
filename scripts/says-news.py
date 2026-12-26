#!/usr/bin/env python3
"""Refuses a release that changes Nexus and does not say so to the people who use it (the job `release` in ci.yml).

What each release tells stands in frontend/src/words/news.ts, the newest on top, and opens as “What’s new” when somebody
comes (docs/release.md, "What each release tells"). Here only this is looked at: when something changed that goes to the
server, the newest entry is another one than that of main (on main itself: than that of the version that is live). An
entry can say that nobody would notice, and why (`quiet`). A release that is taken back takes its entry with it, and passes.

    scripts/says-news.py            against the place where this branch left main
    scripts/says-news.py COMMIT     against another one
"""

import os
import re
import subprocess
import sys
from fnmatch import fnmatchcase
from pathlib import Path

NEWS = "frontend/src/words/news.ts"
#: What is no part of the program that people use. A file that nobody thought of is one.
NOT_SEEN = (
    "docs/*",
    "*.md",
    ".github/*",
    ".gitignore",
    "scripts/*",
    "backend/tests/*",
    "backend/tools/*",
    "backend/requirements-dev.txt",
    "backend/pyproject.toml",
    "frontend/e2e/*",
    "frontend/src/made/*",
    "frontend/src/test-*",
    "frontend/src/*.test.ts",
    "frontend/src/*.test.tsx",
    "frontend/playwright.config.ts",
    "frontend/eslint.config.js",
)
ENTRY = re.compile(r'^\s*(?:\{\s*)?at: "(\d{4}-\d\d-\d\dT\d\d:\d\d)"', re.M)


def git(*what):
    return subprocess.run(["git", *what], check=True, capture_output=True, text=True).stdout


def newest(commit):
    """The first entry of the list. "": there is no list, as before the first release that had one."""
    if not git("ls-tree", "--name-only", commit, "--", NEWS).strip():
        return ""
    entry = ENTRY.search(git("show", f"{commit}:{NEWS}"))
    if not entry:
        sys.exit(f"::error::{NEWS} has no entry that can be read. Each begins with its moment, such as 2026-12-31T16:30.")
    return entry[1]


def main(since):
    if not since:
        since = git("merge-base", "origin/main", "HEAD").strip()
        if since == git("rev-parse", "HEAD").strip():
            since = "origin/live"
    changed = [f for f in git("diff", "--name-only", "--no-renames", "-z", since, "HEAD").split("\0") if f]
    seen = [f for f in changed if not any(fnmatchcase(f, p) for p in NOT_SEEN)]
    if not seen:
        print("Nothing changed that people use, so there is nothing to tell.")
    elif newest(since) != newest("HEAD"):
        print(f"The newest entry is that of {newest('HEAD') or 'no release: the list went with it'}.")
    else:
        sys.exit(
            f"::error file={NEWS}::This release changes Nexus and tells nobody. Write an entry on top of RELEASES in"
            f" {NEWS}: in plain words what people can do now, or `quiet` with the reason when nobody would notice."
            f" What changed: {', '.join(seen[:5])}{' and others' if seen[5:] else ''}."
        )


if __name__ == "__main__":
    os.chdir(Path(__file__).parent.parent)
    main(sys.argv[1] if sys.argv[1:] else "")
