"""Which checks a push plays (scripts/which-checks.py), and that no release goes out without all of them.

The script runs as it does on GitHub, on a small repository of its own and against a GitHub that is played here."""

import json
import os
import re
import shutil
import subprocess
import threading
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest

ROOT = Path(__file__).parents[2]
CI = (ROOT / ".github/workflows/ci.yml").read_text("utf-8")
PARTS = [f"every-page-{part}" for part in range(1, 7)]
CHECKS = ["calculation-and-server", "pages", "whole", *PARTS, "release", "gap"]
JOBS = ["calculation-and-server", "pages", "whole", "every-page", "release", "gap"]
HEAVY = CHECKS[2:]
TRIAL = "Releases with real containers"
REPO, STRANGER, OWN = 7, 8, 1000
ALL = {"passed": "no", "waits": "", "server": "yes", "pages": "yes", "heavy": "yes"}
NONE = {"passed": "yes", "waits": "", "server": "no", "pages": "no", "heavy": "no", "gap": "no"}


def ago(**since):
    return (datetime.now(UTC) - timedelta(**since)).strftime("%Y-%m-%dT%H:%M:%SZ")


class GitHub:
    """A repository on disk, and what GitHub would say about it."""

    def __init__(self, at):
        self.at, self.runs, self.jobs, self.moves, self.broken = at, [], {}, [], None
        self.asked = []
        self.first = self.git("rev-parse", "HEAD")
        self.setting = {"squashMergeCommitTitle": "COMMIT_OR_PR_TITLE", "squashMergeCommitMessage": "COMMIT_MESSAGES"}
        self.cut = False
        self.moves = [{"ref": "refs/heads/live", "after": self.first, "timestamp": ago(hours=5)}]

    def git(self, *what):
        name = ("-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "commit.gpgsign=false")
        return subprocess.run(
            ["git", *name, *what], cwd=self.at, check=True, capture_output=True, text=True
        ).stdout.strip()

    def point(self, branch, commit):
        self.git("update-ref", f"refs/remotes/origin/{branch}", commit)

    def commit(self, message, files):
        for name, text in files.items():
            (self.at / name).parent.mkdir(parents=True, exist_ok=True)
            (self.at / name).write_text(text)
        self.git("add", "-A")
        self.git("commit", "--quiet", "--allow-empty", "-m", message)
        return self.git("rev-parse", "HEAD")

    def squash(self):
        """The merge into main as GitHub makes it: another commit with the same code."""
        commit = self.git("commit-tree", "HEAD^{tree}", "-p", self.first, "-m", "merged")
        self.git("checkout", "--quiet", commit)
        return commit

    def ran(self, sha, *, results=None, trial="success", began=None, **other):
        """A run of the checks on that commit. `results` names what did not simply pass."""
        n = len(self.runs) + 1
        self.runs.insert(
            0,
            {
                "id": n,
                "path": ".github/workflows/ci.yml",
                "event": "push",
                "status": "completed",
                "conclusion": "success",
                "head_sha": sha,
                "head_branch": "claude/x",
                "html_url": f"https://example.com/{n}",
                "head_commit": {"id": sha, "tree_id": self.git("rev-parse", f"{sha}^{{tree}}")},
                "repository": {"id": REPO},
                "head_repository": {"id": REPO},
            }
            | other,
        )
        results = {"which": "success", **dict.fromkeys(CHECKS, "success"), "live": "skipped"} | (results or {})
        self.jobs[n] = [
            {
                "name": name,
                "status": "completed",
                "conclusion": result,
                "started_at": (began or {}).get(name, ago(hours=1)),
                "run_id": n,
                "head_sha": sha,
                "steps": [{"name": "Set up job", "conclusion": "success"}, {"name": TRIAL, "conclusion": trial}],
            }
            for name, result in results.items()
            if result
        ]
        return self.runs[0]

    def answer(self, path, query):
        self.asked.append((path, query))
        if self.broken:
            return self.broken
        if path == "/graphql":
            assert query["variables"] == {"owner": "o", "name": "r"}
            return 200, {"data": {"repository": self.setting}}
        path = path.removeprefix("/repos/o/r/")
        if path == "activity":
            return 200, self.moves
        if path == "actions/workflows/ci.yml/runs":
            return 200, {
                "workflow_runs": [r for r in self.runs if query.get("branch", r["head_branch"]) == r["head_branch"]]
            }
        jobs = self.jobs[int(path.split("/")[2])]
        return 200, {"total_count": len(jobs) + self.cut, "jobs": jobs}

    def says(self, ref="refs/heads/main", message="", **env):
        done = self.runs_it(ref, message, **env)
        assert done.returncode == 0, done.stderr
        self.why = done.stderr
        return dict(line.split("=") for line in done.stdout.splitlines())

    def runs_it(self, ref, message, *words, **env):
        outer = self

        class Answers(BaseHTTPRequestHandler):
            def do_GET(self):
                at = urlsplit(self.path)
                self.give(at.path, {k: v[0] for k, v in parse_qs(at.query).items()})

            def do_POST(self):
                self.give(self.path, json.loads(self.rfile.read(int(self.headers["Content-Length"]))))

            def give(self, path, query):
                status, body = outer.answer(path, query)
                self.send_response(status)
                self.end_headers()
                self.wfile.write(body if isinstance(body, bytes) else json.dumps(body).encode())

            def log_message(self, *_):
                pass

        event = self.at / ".git/event.json"
        event.write_text(json.dumps({"head_commit": {"message": message}}))
        with HTTPServer(("127.0.0.1", 0), Answers) as server:
            threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
            done = subprocess.run(
                ["python3", "scripts/which-checks.py", *words],
                cwd=self.at,
                capture_output=True,
                text=True,
                env={
                    "PATH": os.environ["PATH"],
                    "GITHUB_API_URL": f"http://127.0.0.1:{server.server_port}",
                    "GITHUB_GRAPHQL_URL": f"http://127.0.0.1:{server.server_port}/graphql",
                    "GITHUB_REPOSITORY": "o/r",
                    "GITHUB_REPOSITORY_ID": str(REPO),
                    "GITHUB_RUN_ID": str(OWN),
                    "GITHUB_TOKEN": "t",
                    "GITHUB_SHA": self.git("rev-parse", "HEAD"),
                    "GITHUB_REF": ref,
                    "GITHUB_REF_NAME": ref.removeprefix("refs/heads/"),
                    "GITHUB_EVENT_PATH": str(event),
                }
                | env,
            )
            server.shutdown()
        return done


@pytest.fixture(scope="module")
def released(tmp_path_factory):
    """The repository as it is before each test: one commit, on main and live."""
    at = tmp_path_factory.mktemp("released") / "repository"
    (at / "scripts").mkdir(parents=True)
    for name in ("which-checks.py", "touches-release.sh"):
        shutil.copy(ROOT / "scripts" / name, at / "scripts")
    subprocess.run(["git", "init", "--quiet", "--initial-branch=main", at], check=True)
    hub = GitHub.__new__(GitHub)
    hub.at = at
    first = hub.commit("first", {"backend/engine/a.py": "1", "frontend/src/a.tsx": "1", "docs/a.md": "1"})
    hub.point("main", first)
    hub.point("live", first)
    return at


@pytest.fixture
def hub(released, tmp_path):
    return GitHub(shutil.copytree(released, tmp_path / "repository"))


@pytest.fixture
def merged(hub):
    """A change of a page, passed on its branch and merged as it was."""
    hub.branch = hub.commit("page", {"frontend/src/a.tsx": "2"})
    hub.ran(hub.branch)
    hub.squash()
    return hub


# ------------------------------------------------------------ main: once, and never without


def test_the_same_code_is_not_checked_twice(merged):
    assert merged.git("rev-parse", "HEAD") != merged.branch
    assert merged.says() == NONE
    assert "https://example.com/1" in merged.why


def test_the_trial_with_containers_may_be_left_out_when_nothing_touches_the_release(merged):
    merged.runs.clear()
    merged.ran(merged.branch, trial="skipped")
    assert merged.says() == NONE


@pytest.mark.parametrize("trial", ["skipped", "failure", "cancelled", None])
def test_a_trial_left_out_on_the_branch_but_needed_against_live(hub, trial):
    """The version that is live is older than main: what came between touches the release."""
    old = hub.first
    hub.first = hub.commit("server", {"compose.yaml": "1"})
    hub.point("main", hub.first)
    hub.ran(hub.commit("page", {"frontend/src/a.tsx": "2"}), trial=trial)
    hub.squash()
    assert hub.moves[0]["after"] == old
    assert hub.says() == ALL | {"gap": "yes"}
    assert "The trial with real containers was not played" in hub.why


def test_other_code_is_checked(merged):
    merged.commit("one letter", {"docs/a.md": "2"})
    assert merged.says() == ALL | {"gap": "no"}
    assert "No run passed on this very code" in merged.why


@pytest.mark.parametrize("name", CHECKS)
@pytest.mark.parametrize("result", ["skipped", "failure", "cancelled", "timed_out", "neutral", None])
def test_a_check_that_did_not_pass_never_counts(merged, name, result):
    """Also in a run that is green, as one with checks that were left out is. None: the check is not there."""
    merged.jobs.clear()
    merged.runs.clear()
    merged.ran(merged.branch, results={name: result})
    assert merged.says() == ALL | {"gap": "no"}


@pytest.mark.parametrize("shown", ["not-ready-", "format('{0}', needs.which.outputs.waits)"])
def test_a_run_in_the_middle_of_the_work_never_counts(merged, shown):
    merged.runs.clear()
    merged.ran(merged.branch, results=dict.fromkeys(HEAVY) | {f"{shown}{n}": "skipped" for n in HEAVY})
    assert merged.says()["passed"] == "no"
    assert "`whole` is missing" in merged.why


@pytest.mark.parametrize(
    "other",
    [
        {"event": "pull_request"},
        {"event": "pull_request_target"},
        {"event": "workflow_dispatch"},
        {"event": "schedule"},
        {"head_repository": {"id": STRANGER}},
        {"head_repository": None},
        {"repository": {"id": STRANGER}},
        {"path": ".github/workflows/other.yml"},
        {"status": "in_progress", "conclusion": None},
        {"conclusion": "failure"},
        {"conclusion": "cancelled"},
        {"id": OWN},
        {"head_commit": None},
        {"status": "in_progress"},
    ],
    ids=str,
)
def test_a_run_of_a_stranger_or_of_another_kind_never_counts(merged, other):
    merged.runs[0] |= other
    merged.jobs[OWN] = merged.jobs[1]
    assert merged.says() == ALL | {"gap": "no"}
    assert not any("/jobs" in path for path, _ in merged.asked)


def test_a_run_whose_code_is_not_that_of_its_commit_never_counts(merged):
    merged.runs[0]["head_sha"] = merged.first
    assert merged.says()["passed"] == "no"


def test_a_run_that_names_another_commit_never_counts(merged):
    merged.runs[0]["head_commit"]["id"] = merged.first
    assert merged.says()["passed"] == "no"


def test_a_job_of_another_run_never_counts(merged):
    merged.jobs[1][2]["run_id"] = 99
    assert merged.says()["passed"] == "no"


def test_two_of_one_name_never_count(merged):
    merged.jobs[1].append(merged.jobs[1][1])
    assert merged.says()["passed"] == "no"


def test_when_not_all_checks_of_a_run_can_be_seen_it_does_not_count(merged):
    merged.cut = True
    assert merged.says()["passed"] == "no"


def test_a_second_run_may_prove_what_the_first_does_not(merged):
    merged.ran(merged.branch, results={"whole": "skipped"})
    assert merged.says() == NONE


@pytest.mark.parametrize("began", [{"hours": 6}, {"days": 1, "minutes": 1}])
def test_a_check_from_before_the_version_that_is_live_or_of_yesterday_never_counts(merged, began):
    if "days" in began:
        merged.moves[0]["timestamp"] = ago(days=9)
    merged.runs.clear()
    merged.ran(merged.branch, began={"release": ago(**began)})
    assert merged.says() == ALL | {"gap": "no"}
    assert "`release` is older" in merged.why


@pytest.mark.parametrize(
    "moves",
    [[], [{"after": "0" * 40}], [{"ref": "refs/heads/x"}], [{}, {}], {"message": "no"}],
    ids=str,
)
def test_when_it_is_not_known_when_live_moved_everything_is_checked(merged, moves):
    merged.moves = [merged.moves[0] | m for m in moves] if isinstance(moves, list) else moves
    assert merged.says() == ALL | {"gap": "no"}


@pytest.mark.parametrize("broken", [(403, {}), (404, {}), (500, b""), (200, b"<html>"), (200, {}), (200, [])], ids=str)
def test_when_github_does_not_answer_everything_is_checked(merged, broken):
    merged.broken = broken
    assert merged.says() == ALL | {"gap": "no"}


def test_when_live_is_not_there_everything_is_checked(merged):
    merged.git("update-ref", "-d", "refs/remotes/origin/live")
    assert merged.says() == ALL | {"gap": "yes"}


def test_when_it_is_not_known_what_touches_a_release_gap_is_needed(merged):
    merged.runs.clear()
    merged.ran(merged.branch, trial="skipped")
    (merged.at / "scripts/touches-release.sh").write_text("#!/bin/sh\nexit 1\n")
    assert merged.says() == ALL | {"gap": "yes"}


def test_when_another_commit_lies_there_everything_is_checked(merged):
    assert merged.says(GITHUB_SHA="0" * 40) == ALL | {"gap": "no"}


def test_the_word_ready_changes_nothing_on_main(merged):
    merged.commit("other", {"docs/a.md": "3"})
    assert merged.says(message="[ready]") == ALL | {"gap": "no"}


# ------------------------------------------------------------ a branch: what the change touches, and all when it is ready

BRANCH = "refs/heads/claude/x"


def quick(server, pages):
    return {"passed": "no", "waits": "not-ready-", "server": server, "pages": pages, "heavy": "no", "gap": "no"}


@pytest.mark.parametrize(
    ("file", "server", "pages"),
    [
        ("docs/line/L001.json", "no", "no"),
        ("README.md", "no", "no"),
        ("backend/engine/a.py", "yes", "no"),
        ("backend/requirements.txt", "yes", "no"),
        ("frontend/src/pages/Overview.tsx", "no", "yes"),
        ("frontend/src/styles.css", "no", "yes"),
        ("frontend/e2e/pages.spec.ts", "no", "yes"),
        ("frontend/src/words/orders.ts", "yes", "yes"),  # the tests of the server read these three
        ("frontend/src/made/answers.ts", "yes", "yes"),
        ("frontend/src/search.ts", "yes", "yes"),
        ("frontend/package-lock.json", "yes", "yes"),
        ("scripts/release.sh", "yes", "yes"),
        (".github/workflows/ci.yml", "yes", "yes"),
        ("nobody-thought-of-it", "yes", "yes"),
    ],
)
def test_a_push_plays_the_quick_checks_that_read_what_changed(hub, file, server, pages):
    hub.commit("work", {file: "new"})
    assert hub.says(BRANCH) == quick(server, pages)


def test_what_a_green_push_of_this_branch_held_is_not_held_again(hub):
    hub.ran(hub.commit("server", {"backend/engine/a.py": "2"}))
    hub.commit("page", {"frontend/src/a.tsx": "2"})
    assert hub.says(BRANCH) == quick("no", "yes")


@pytest.mark.parametrize(
    "other",
    [
        {"head_branch": "claude/other"},
        {"conclusion": "failure"},
        {"conclusion": "cancelled"},
        {"event": "pull_request"},
        {"head_repository": {"id": STRANGER}},
        {"head_sha": "0" * 40},
    ],
    ids=str,
)
def test_what_did_not_pass_here_is_held_again(hub, other):
    hub.ran(hub.commit("server", {"backend/engine/a.py": "2"}), **other)
    hub.commit("page", {"frontend/src/a.tsx": "2"})
    assert hub.says(BRANCH) == quick("yes", "yes")


def test_a_green_push_that_was_written_over_is_held_again(hub):
    hub.ran(hub.commit("server", {"backend/engine/a.py": "2"}))
    hub.git("commit", "--quiet", "--amend", "-m", "again")
    hub.commit("page", {"frontend/src/a.tsx": "2"})
    assert hub.says(BRANCH) == quick("yes", "yes")


def test_when_github_does_not_answer_a_push_is_held_against_main(hub):
    hub.ran(hub.commit("server", {"backend/engine/a.py": "2"}))
    hub.commit("page", {"frontend/src/a.tsx": "2"})
    hub.broken = (500, b"")
    assert hub.says(BRANCH) == quick("yes", "yes")


def test_a_file_that_moved_counts_at_both_ends(hub):
    hub.git("mv", "backend/engine/a.py", "docs/a.py")
    hub.commit("moved", {})
    assert hub.says(BRANCH) == quick("yes", "no")


def test_when_main_is_not_there_both_quick_checks_are_played(hub):
    hub.commit("work", {"docs/a.md": "2"})
    hub.git("update-ref", "-d", "refs/remotes/origin/main")
    assert hub.says(BRANCH) == quick("yes", "yes")


@pytest.mark.parametrize(("file", "gap"), [("docs/a.md", "no"), ("compose.yaml", "yes")])
def test_ready_plays_everything_whatever_changed(hub, file, gap):
    hub.ran(hub.commit("work", {file: "2"}))
    hub.commit("last [ready]", {})
    assert hub.says(BRANCH, "The last papers [Ready]\n\nand more") == ALL | {"gap": gap}


# ------------------------------------------------------------ whether the merge would start anything on main

ALONE = {"squashMergeCommitTitle": "PR_TITLE", "squashMergeCommitMessage": "BLANK"}
QUIET = [
    "work [skip ci]",
    "work\n\nmore, and [CI skip]",
    "work [no ci]",
    "[skip actions]",
    "[actions skip]",
    "a\n\nskip-checks: true",
]


def merge(hub):
    return hub.runs_it(BRANCH, "", "merge")


@pytest.mark.parametrize("message", QUIET)
def test_a_commit_that_would_keep_the_release_from_starting_is_told_before_the_merge(hub, message):
    hub.commit(message, {"docs/a.md": "2"})
    hub.commit("last [ready]", {"docs/a.md": "3"})
    done = merge(hub)
    assert done.returncode == 1
    assert "nothing would be released" in done.stderr
    assert f"- {message.splitlines()[0]}%0A" in done.stderr


@pytest.mark.parametrize("message", QUIET)
def test_no_such_commit_matters_when_the_title_of_the_pull_request_stands_alone(hub, message):
    hub.setting = ALONE
    hub.commit(message, {"docs/a.md": "2"})
    assert merge(hub).returncode == 0


def test_a_branch_without_one_may_be_merged_and_what_main_has_already_does_not_count(hub):
    hub.point("main", hub.commit("old [skip ci]", {"docs/a.md": "2"}))
    hub.commit("work [ready]", {"docs/a.md": "3"})
    assert merge(hub).returncode == 0


def test_the_description_of_the_pull_request_is_not_the_title_alone(hub):
    hub.setting = {**ALONE, "squashMergeCommitMessage": "PR_BODY"}
    hub.commit("work [skip ci]", {"docs/a.md": "2"})
    assert merge(hub).returncode == 1


@pytest.mark.parametrize("quiet", ["", " [skip ci]"])
def test_when_github_does_not_say_the_setting_that_is_what_is_told(hub, quiet):
    hub.commit(f"work{quiet}", {"docs/a.md": "2"})
    for setting, broken in ((None, None), ({}, None), (ALONE, (500, b""))):
        hub.setting, hub.broken = setting, broken
        done = merge(hub)
        assert done.returncode == 1
        assert "GitHub did not say what a merge writes" in done.stderr
        assert "The owner sets it right" not in done.stderr


# ------------------------------------------------------------ the checks themselves


def job(name):
    return re.search(rf"^  {name}:\n(.*?)(?=^  \S|\Z)", CI, re.M | re.S)[1]


def test_the_release_names_every_check():
    jobs = re.findall(r"^  ([a-z-]+):$", CI.split("\njobs:\n")[1], re.M)
    assert sorted(jobs) == sorted(["which", "starts", *JOBS, "live"])
    live = job("live")
    assert re.search(r"needs: \[(.*)\]", live)[1].split(", ") == ["which", *JOBS]
    said = " ".join(re.search(r"if: >-\n(.*?)\n    runs-on", live, re.S)[1].split())
    assert said == (
        "!cancelled() && github.ref == 'refs/heads/main' && "
        "((needs.which.result == 'success' && needs.which.outputs.passed == 'yes') || ("
        + " && ".join(f"needs.{c}.result == 'success'" for c in JOBS)
        + "))"
    )


def test_only_a_clear_no_leaves_a_check_out():
    by = {"calculation-and-server": "server", "pages": "pages"}
    for name in JOBS:
        assert f"    if: \"!cancelled() && needs.which.outputs.{by.get(name, 'heavy')} != 'no'\"\n" in job(name), name
    said = f"      - name: {TRIAL}\n        if: needs.which.outputs.gap != 'no'\n        run: ./scripts/try-gap.sh\n"
    assert said in job("gap")


def test_the_heavy_checks_have_their_name_only_when_they_are_asked():
    """Until then a merge waits for them: GitHub takes one that was left out under its own name for passed."""
    for name in ("whole", "release", "gap"):
        assert f"    name: \"${{{{ format('{{0}}{name}', needs.which.outputs.waits) }}}}\"\n" in job(name)
    said = job("every-page")
    assert "    name: \"${{ format('{0}every-page-{1}', needs.which.outputs.waits, matrix.part) }}\"\n" in said
    assert (
        "matrix: { part: [1, 2, 3, 4, 5, 6] }" in said and "npx playwright test --shard ${{ matrix.part }}/6\n" in said
    )
    for name in ("calculation-and-server", "pages"):
        assert "\n    name:" not in f"\n{job(name)}"


def test_what_the_script_says_is_what_the_checks_go_by():
    """Word for word: a `yes` written here by hand would release every merge unchecked."""
    names = ("passed", "waits", "server", "pages", "heavy", "gap")
    assert job("which").split("\n\n")[0] == (
        "    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    outputs:\n"
        + "".join(f"      {n}: ${{{{ steps.which.outputs.{n} }}}}\n" for n in names)
        + "    steps:\n      - uses: actions/checkout@v5\n        with: { fetch-depth: 0 }\n      - id: which\n"
        '        run: python3 scripts/which-checks.py >>"$GITHUB_OUTPUT"\n'
        '        env: { GITHUB_TOKEN: "${{ github.token }}" }'
    )
    assert job("starts") == (
        "    needs: which\n"
        "    if: \"!cancelled() && needs.which.outputs.waits == '' && github.ref != 'refs/heads/main'\"\n"
        "    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n"
        "      - uses: actions/checkout@v5\n        with: { fetch-depth: 0 }\n"
        "      - run: python3 scripts/which-checks.py merge\n"
        '        env: { GITHUB_TOKEN: "${{ github.token }}" }\n\n'
    )
    assert "continue-on-error" not in CI
    assert "  cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}\n" in CI


def test_every_check_plays_what_it_is_there_for():
    """A step that is left out, or plays nothing, would leave its check green."""
    samples = 'NEXUS_SAMPLES="$RUNNER_TEMP/samples" NEXUS_MANY="$RUNNER_TEMP/many"'
    pages = "      - working-directory: frontend\n        run: "
    plays = {
        "calculation-and-server": ["      - run: python -m pytest -q -n auto # side by side"],
        "pages": ["      - run: npm run check\n"],
        "whole": [
            f"{pages}{samples} timeout 6m npx playwright test --project nexus #",
            *(f"      - run: ./scripts/try-{s}.sh\n" for s in ("worker", "backup", "limits")),
        ],
        "every-page": [f"{pages}{samples} timeout 15m npx playwright test --shard ${{{{ matrix.part }}}}/6\n"],
        "release": [
            "      - run: ./scripts/together.sh ./scripts/try-release.sh "
            "'pip install -r backend/requirements-dev.txt; ./scripts/try-back.sh'\n"
        ],
        "gap": ["  run: ./scripts/try-gap.sh\n"],  # and what it hangs on: see above
    }
    assert list(plays) == JOBS
    for name, lines in plays.items():
        assert [line for line in lines if line not in job(name)] == []


def test_a_stranger_starts_none_of_this():
    assert CI.split("\non:\n")[1].split("\npermissions:")[0] == '  push:\n    branches: [main, "claude/**"]\n'
    assert CI.count("permissions:") == 2
    assert "\npermissions:\n  contents: read\n\n" in CI
    assert "    permissions: { contents: write }\n" in job("live")
