#!/usr/bin/env python3
"""Says which checks this push has to play (.github/workflows/ci.yml): `name=yes` or `name=no`, and why beside it.

    push to a branch     the quick checks, `calculation-and-server` and `pages`, each when something changed that it
                         reads. The heavy ones wait, and their names stay missing, so a merge waits for them too.
    … whose last commit  every check. `gap` alone goes by what changed (scripts/touches-release.sh).
      says [ready]
    push to main         every check, or none when this very code has passed them all already. A merge puts the code of
                         a branch on main, most often without a letter changed.

What is missing, unknown or in doubt costs time and nothing else: then the check is played.

`which-checks.py merge` says whether the merge of this branch would start the checks at all (`starts`).

A run proves this code (`proof`) only when all of this is true:
- It is of the same workflow file and began with a push to this repository. Only who may write here can do that. A pull
  request, also one from a fork, and whatever else somebody started counts for nothing.
- Its code is the same to the last byte: the same tree of git, in which this file and the checks stand too.
- Every check of it passed. One that was left out did not pass, though the run is green. In `gap` the trial with real
  containers was played too, unless what comes after `live` does not need it.
- Every check began after `live` moved last, since the version before is played against `live` (scripts/try-back.sh),
  and within the last day, since the lists of known holes in packages and the day of the made-up files go on.
"""

import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request
from datetime import UTC, datetime, timedelta
from fnmatch import fnmatchcase
from pathlib import Path

WORKFLOW = ".github/workflows/ci.yml"
MAIN, LIVE = "refs/heads/main", "refs/heads/live"
OLDEST = timedelta(days=1)
#: Every check that a release needs, by its name in ci.yml, and the one step that is not always played.
CHECKS = ("calculation-and-server", "pages", "whole", "every-page-1", "every-page-2", "every-page-3", "every-page-4", "release", "gap")
GAP, TRIAL = "gap", "Releases with real containers"
#: Stands before the names of the heavy checks as long as they wait, so that none of them is taken for passed.
WAITS = "not-ready-"
READY = "[ready]"
#: With one of these anywhere in a commit's message GitHub starts nothing for it.
STARTS_NOTHING = ("[skip ci]", "[ci skip]", "[no ci]", "[skip actions]", "[actions skip]", "skip-checks:")

PAPERS = ("docs/*", "README.md")
#: What a quick check does not read. A file that nobody thought of stands in neither, and so both are played.
#: The tests of the server read words, kept answers and the search of the pages, all of them `.ts`.
NOT_READ = {
    "server": (
        *PAPERS,
        "frontend/src/*.tsx",
        "frontend/src/*.css",
        "frontend/public/*",
        "frontend/e2e/*",
        "frontend/playwright.config.ts",
        "frontend/eslint.config.js",
    ),
    "pages": (*PAPERS, "backend/*"),
}


class No(Exception):
    """Why something is not known, or does not count."""


def read_by(files):
    """Of each quick check, whether it reads one of these files."""
    return {check: any(not matches(f, left) for f in files) for check, left in NOT_READ.items()}


def matches(file, patterns):
    return any(fnmatchcase(file, p) for p in patterns)


def ours(run, repo):
    """Whether a run of the checks began with a push to this repository."""
    return (
        run["path"] == WORKFLOW
        and run["event"] == "push"
        and run["repository"]["id"] == repo
        and (run["head_repository"] or {}).get("id") == repo
        and run["status"] == "completed"
        and run["conclusion"] == "success"
    )


def proof(runs, jobs_of, *, repo, own, tree, live, moves, now, needs_gap):
    """The run that proves this code, or No. `jobs_of` is asked only for a run that may be the one."""
    if len(moves) != 1 or moves[0]["ref"] != LIVE or moves[0]["after"] != live:
        raise No("It is not known when `live` moved last.")
    since = max(when(moves[0]["timestamp"]), now - OLDEST)
    said = []
    for run in runs:
        head = run["head_commit"] or {}
        if run["id"] == own or not ours(run, repo) or (head.get("id"), head.get("tree_id")) != (run["head_sha"], tree):
            continue
        try:
            passed(run, jobs_of(run), since, needs_gap)
        except No as why:
            said.append(f"{run['id']}: {why}")
        else:
            return run
    raise No("\n".join(said) or "No run passed on this very code.")


def passed(run, jobs, since, needs_gap):
    by_name = {}
    for job in jobs:
        if job["name"] in by_name:
            raise No(f"`{job['name']}` stands there twice.")
        by_name[job["name"]] = job
    for name in CHECKS:
        job = by_name.get(name)
        if not job:
            raise No(f"`{name}` is missing.")
        if job["run_id"] != run["id"] or job["head_sha"] != run["head_sha"]:
            raise No(f"`{name}` is not of that run.")
        if job["status"] != "completed" or job["conclusion"] != "success":
            raise No(f"`{name}` did not pass: {job['conclusion']}.")
        if when(job["started_at"]) <= since:
            raise No(f"`{name}` is older than a day, or than the version that is live.")
    if needs_gap and [s["conclusion"] for s in by_name[GAP]["steps"] if s["name"] == TRIAL] != ["success"]:
        raise No("The trial with real containers was not played, and this release needs it.")


def when(said):
    return datetime.fromisoformat(said).astimezone(UTC)


def ask(path, **query):
    """GitHub, with the key of this run. It may only read."""
    at = f"{os.environ['GITHUB_API_URL']}/repos/{os.environ['GITHUB_REPOSITORY']}"
    return fetch(f"{at}/{path}?{urllib.parse.urlencode(query)}")


def fetch(url, body=None):
    headers = {"Accept": "application/vnd.github+json", "Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}"}
    with urllib.request.urlopen(urllib.request.Request(url, body, headers), timeout=15) as answer:
        return json.load(answer)


def runs_of(**query):
    return ask("actions/workflows/ci.yml/runs", event="push", status="success", per_page=100, **query)["workflow_runs"]


def jobs_of(run):
    said = ask(f"actions/runs/{run['id']}/jobs", filter="latest", per_page=100)
    if said["total_count"] != len(said["jobs"]):
        raise No("Not all of its checks can be seen.")
    return said["jobs"]


def git(*what):
    return subprocess.run(["git", *what], check=True, capture_output=True, text=True).stdout.strip()


def say(text):
    print(text, file=sys.stderr)


def touches(since):
    """Whether what changed since then can touch the server or a release. In doubt it does."""
    said = subprocess.run(["scripts/touches-release.sh", since], capture_output=True, text=True).stdout
    say(f"What can touch the server or a release since {since}:\n{said}")
    return said.split()[-1:] != ["no"]


def proven(needs_gap):
    now = datetime.now(UTC)
    if git("rev-parse", "HEAD") != os.environ["GITHUB_SHA"]:
        raise No("What lies here is not the commit of this run.")
    run = proof(
        runs_of(created=f">={now - 2 * OLDEST:%Y-%m-%dT%H:%M:%SZ}"),
        jobs_of,
        repo=int(os.environ["GITHUB_REPOSITORY_ID"]),
        own=int(os.environ["GITHUB_RUN_ID"]),
        tree=git("rev-parse", "HEAD^{tree}"),
        live=git("rev-parse", "origin/live"),
        moves=ask("activity", ref=LIVE, per_page=1),
        now=now,
        needs_gap=needs_gap,
    )
    say(f"This very code passed every check in {run['html_url']}.")
    return True


def changed():
    """The files that changed since the last push of this branch whose checks were green, or since it left main."""
    since = git("merge-base", "origin/main", "HEAD")
    try:
        repo = int(os.environ["GITHUB_REPOSITORY_ID"])
        own = set(git("rev-list", f"{since}..HEAD^").split())
        for run in runs_of(branch=os.environ["GITHUB_REF_NAME"]):
            if ours(run, repo) and run["head_sha"] in own:
                since = run["head_sha"]
                break
    except Exception as why:
        say(f"Held against main: {why_not(why)}")
    say(f"What changed since {since}:")
    files = [f for f in git("diff", "--name-only", "--no-renames", "-z", since, "HEAD").split("\0") if f]
    say("\n".join(files))
    return files


def why_not(why):
    return str(why) if isinstance(why, No) else f"{type(why).__name__}: {why}"


def in_doubt(question, *given, otherwise):
    try:
        return question(*given)
    except Exception as why:
        say(why_not(why))
        return otherwise


def main():
    os.chdir(Path(__file__).parent.parent)
    if os.environ["GITHUB_REF"] == MAIN:
        gap = touches("origin/live")
        done = in_doubt(proven, gap, otherwise=False)
        play = dict.fromkeys(("server", "pages", "heavy"), not done)
        return {"passed": done, "waits": "", **play, "gap": gap and not done}
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text("utf-8"))
    if READY in event["head_commit"]["message"].lower():
        gap = touches(in_doubt(git, "merge-base", "origin/main", "HEAD", otherwise=""))
        return {"passed": False, "waits": "", "server": True, "pages": True, "heavy": True, "gap": gap}
    quick = in_doubt(lambda: read_by(changed()), otherwise=dict.fromkeys(NOT_READ, True))
    return {"passed": False, "waits": WAITS, **quick, "heavy": False, "gap": False}


def squash():
    """What GitHub writes into the commit on main. Asked here, since the other way shows it only to who may write."""
    owner, name = os.environ["GITHUB_REPOSITORY"].split("/")
    query = """query($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) { squashMergeCommitTitle squashMergeCommitMessage } }"""
    body = {"query": query, "variables": {"owner": owner, "name": name}}
    said = fetch(os.environ["GITHUB_GRAPHQL_URL"], json.dumps(body).encode())["data"]["repository"]
    return said["squashMergeCommitTitle"], said["squashMergeCommitMessage"]


def starts(messages, setting):
    """A merge writes one commit on main. When GitHub puts the messages of the branch into it, one of them that says
    [skip ci] keeps every check from starting there: no release, and nothing red that would tell. So the repository has
    to write the title of the pull request alone, or no commit of the branch may say it."""
    quiet = [m.splitlines()[0] for m in messages if any(word in m.lower() for word in STARTS_NOTHING)]
    say(f"Commits that tell GitHub to start nothing: {len(quiet)}. A merge writes: {' and '.join(setting)}.")
    if quiet and setting != ("PR_TITLE", "BLANK"):
        raise No(
            "After the merge no check would start, and nothing would be released: GitHub would write these messages"
            " into the commit on main, and they tell it to start nothing.\n- "
            + "\n- ".join(quiet)
            + "\nThe owner sets it right once: Settings, General, Pull Requests, Allow squash merging, Default commit"
            " message: Pull request title. Then start this check again."
        )


def merge():
    os.chdir(Path(__file__).parent.parent)
    messages = git("log", "-z", "--format=%B", "origin/main..HEAD").split("\0")
    try:
        setting = squash()
    except Exception as why:
        raise No(f"GitHub did not say what a merge writes into the commit on main ({why_not(why)}).") from why
    starts([m for m in messages if m.strip()], setting)


if __name__ == "__main__":
    if sys.argv[1:] == ["merge"]:
        try:
            merge()
        except No as why:
            sys.exit(f"::error::{str(why).replace(chr(10), '%0A')}")
        sys.exit()
    for name, said in main().items():
        print(f"{name}={said if isinstance(said, str) else 'yes' if said else 'no'}")
