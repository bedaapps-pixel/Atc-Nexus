#!/usr/bin/env python3
"""Refuses a release that changes Nexus and does not say so to the people who use it (the job `release` in ci.yml).

What each release tells stands in frontend/src/words/news.ts, the newest on top, and opens as “What’s new” when somebody
comes (docs/release.md, "What each release tells"). Here only this is looked at: when something changed that goes to the
server, there is an entry on top that main has not (on main itself: that the version that is live has not), and none of
the others was lost. An entry can say that nobody would notice, and why (`quiet`). Going back a version takes the newest
entry away again, and passes.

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


def moments(commit):
    """Of its entries, in their order. Nothing: there is no list, as before the first release that had one."""
    if not git("ls-tree", "--name-only", commit, "--", NEWS).strip():
        return []
    found = ENTRY.findall(git("show", f"{commit}:{NEWS}"))
    if not found:
        sys.exit(f"::error::{NEWS} has no entry that can be read. Each begins with its moment, such as 2026-12-31T16:30.")
    return found


def counting(since):
    """What changed since then and goes to the people who use Nexus."""
    changed = git("diff", "--name-only", "--no-renames", "-z", since, "HEAD").split("\0")
    return [f for f in changed if f and not any(fnmatchcase(f, p) for p in NOT_SEEN)]


def goes_back(since):
    """Whether this is a version of before, to the last letter that counts."""
    return any(not counting(c) for c in git("rev-list", "--first-parent", "--max-count=30", f"{since}^@").split())


def refuse(why):
    sys.exit(f"::error file={NEWS}::{why}")


def main(since):
    if not since:
        since = git("merge-base", "origin/main", "HEAD").strip()
        if since == git("rev-parse", "HEAD").strip():
            since = "origin/live"
    seen = counting(since)
    before, now = moments(since), moments("HEAD")
    lost = [at for at in before if at not in now]
    if lost and goes_back(since):
        print(f"This is the program of an earlier version, and its entry went with it: {', '.join(lost)}.")
        return
    new = [at for at in now if at not in before]
    if lost:
        refuse(
            f"The entry of an earlier release is gone from {NEWS}: {', '.join(lost)}. Bring it back as it was, also after"
            " a merge that both sides wrote in. When that release itself was taken back and something else goes out too,"
            " its entry stays with no notes and `quiet` that says so."
        )
    elif new and (now[: len(new)] != new or now[0] != max(now)):
        refuse(
            f"What is new in {NEWS} has to stand above every earlier entry, the latest on top: whoever has seen a later"
            f" one is never told of what stands below it. New: {', '.join(new)}."
        )
    elif new:
        print(f"This release has its entry: {now[0]}.")
    elif not seen:
        print("Nothing changed that people use, so there is nothing to tell.")
    else:
        refuse(
            f"This release changes Nexus and tells nobody. Write an entry on top of RELEASES in {NEWS}: in plain words"
            " what people can do now, or `quiet` with the reason when nobody would notice. What changed:"
            f" {', '.join(seen[:5])}{' and others' if seen[5:] else ''}."
        )


if __name__ == "__main__":
    os.chdir(Path(__file__).parent.parent)
    main(sys.argv[1] if sys.argv[1:] else "")
