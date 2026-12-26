"""No release that changes Nexus goes out without telling the people who use it (scripts/says-news.py). The script runs as
it does on GitHub, on a small repository of its own."""

import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[2]
NEWS = "frontend/src/words/news.ts"
PAGE = "frontend/src/App.tsx"


def entries(*moments):
    return "export const RELEASES = [\n" + "".join(f'  {{\n    at: "{at}",\n    notes: [],\n  }},\n' for at in moments)


@pytest.fixture
def repo(tmp_path):
    def git(*what):
        name = ("-c", "user.name=a", "-c", "user.email=a@example.com", "-c", "commit.gpgsign=false")
        return subprocess.run(["git", *name, *what], cwd=tmp_path, check=True, capture_output=True, text=True).stdout

    def commit(files):
        for name, text in files.items():
            (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
            (tmp_path / name).unlink(missing_ok=True)
            if text is not None:
                (tmp_path / name).write_text(text)
        git("add", "-A")
        git("commit", "--quiet", "--allow-empty", "-m", "x")

    def says():
        ran = subprocess.run(["scripts/says-news.py"], cwd=tmp_path, capture_output=True, text=True)
        return ran.returncode, ran.stdout + ran.stderr

    git("init", "--quiet")
    (tmp_path / "scripts").mkdir()
    shutil.copy(ROOT / "scripts/says-news.py", tmp_path / "scripts")
    commit({PAGE: "1", NEWS: entries("2030-01-01T10:00")})
    for branch in ("main", "live"):
        git("update-ref", f"refs/remotes/origin/{branch}", "HEAD")
    repo.git, repo.commit, repo.says = git, commit, says
    return repo


def test_a_change_without_an_entry_is_refused_and_told_what_is_missing(repo):
    repo.commit({PAGE: "2"})
    code, said = repo.says()
    assert code == 1
    assert NEWS in said and PAGE in said and "quiet" in said


def test_a_new_entry_passes(repo):
    repo.commit({PAGE: "2", NEWS: entries("2030-01-02T10:00", "2030-01-01T10:00")})
    assert repo.says()[0] == 0


@pytest.mark.parametrize(
    "now",
    [
        ("2030-01-03T10:00", "2030-01-01T10:00"),  # a merge that kept one side
        ("2030-01-03T10:00", "2030-01-02T11:00", "2030-01-01T10:00"),
        ("2030-01-02T10:00",),
        ("2030-01-01T10:00",),  # a merge that kept neither, with the page of the other side
        ("2030-01-02T11:00", "2030-01-01T10:00"),  # only its moment is another one
    ],
)
def test_no_entry_of_another_release_is_lost(repo, now):
    repo.commit({PAGE: "2", NEWS: entries("2030-01-02T10:00", "2030-01-01T10:00")})
    repo.git("update-ref", "refs/remotes/origin/main", "HEAD")
    repo.commit({PAGE: "3", NEWS: entries(*now)})
    code, said = repo.says()
    assert code == 1 and "is gone" in said


@pytest.mark.parametrize(
    "now", [("2030-01-01T10:00", "2030-01-02T10:00"), ("2029-12-31T10:00", "2030-01-01T10:00")]
)  # the lower one is new, and the upper one is new and older
def test_a_new_entry_is_the_latest(repo, now):
    repo.commit({PAGE: "2", NEWS: entries(*now)})
    code, said = repo.says()
    assert code == 1 and "above" in said


@pytest.mark.parametrize("on_top", [(), ("2030-01-03T10:00",)])
def test_a_new_entry_stands_above_every_old_one(repo, on_top):
    """It was written before the newest one of main went out: whoever has seen that one would never be told."""
    repo.commit({PAGE: "2", NEWS: entries("2030-01-02T10:00", "2030-01-01T10:00")})
    repo.git("update-ref", "refs/remotes/origin/main", "HEAD")
    repo.commit({PAGE: "3", NEWS: entries(*on_top, "2030-01-02T10:00", "2030-01-01T12:00", "2030-01-01T10:00")})
    code, said = repo.says()
    assert code == 1 and "2030-01-01T12:00" in said


def test_other_words_in_an_old_entry_are_no_new_one(repo):
    repo.commit({PAGE: "2", NEWS: entries("2030-01-01T10:00").replace("[]", '["x"]')})
    assert repo.says()[0] == 1


@pytest.mark.parametrize(
    "file",
    [
        "docs/a.md",
        "README.md",
        "scripts/a.sh",
        ".github/workflows/ci.yml",
        "backend/tests/a.py",
        "frontend/e2e/a.ts",
        "frontend/src/a.test.tsx",
        "frontend/src/pages/a.test.ts",
        "frontend/src/made/a.ts",
    ],
)
def test_what_nobody_uses_needs_none(repo, file):
    repo.commit({file: "2"})
    assert repo.says()[0] == 0


@pytest.mark.parametrize("file", ["backend/engine/rules.py", "frontend/package-lock.json", "compose.yaml", "new"])
def test_everything_else_does(repo, file):
    repo.commit({file: "2"})
    assert repo.says()[0] == 1


def test_a_release_that_is_taken_back_passes(repo):
    repo.commit({PAGE: "2", NEWS: entries("2030-01-02T10:00", "2030-01-01T10:00")})
    repo.git("update-ref", "refs/remotes/origin/main", "HEAD")
    repo.commit({PAGE: "1", NEWS: entries("2030-01-01T10:00")})
    assert repo.says()[0] == 0


def test_the_first_release_with_a_list_passes_and_can_be_taken_back(repo):
    repo.commit({NEWS: None})
    repo.git("update-ref", "refs/remotes/origin/main", "HEAD")
    repo.commit({PAGE: "2", NEWS: entries("2030-01-01T10:00")})
    assert repo.says()[0] == 0
    repo.git("update-ref", "refs/remotes/origin/main", "HEAD")
    repo.commit({PAGE: "1", NEWS: None})
    assert repo.says()[0] == 0


def test_on_main_it_is_held_against_the_version_that_is_live(repo):
    repo.commit({PAGE: "2"})
    repo.git("update-ref", "refs/remotes/origin/main", "HEAD")
    assert repo.says()[0] == 1
    repo.git("update-ref", "refs/remotes/origin/live", "HEAD")
    assert repo.says()[0] == 0


def test_it_reads_the_real_list_and_stands_in_the_check_that_a_merge_needs():
    first = re.search(r'at: "([^"]+)"', (ROOT / NEWS).read_text("utf-8").split("RELEASES: Release[]")[1])[1]
    said = subprocess.run(
        ["python3", "-c", f"import runpy; m = runpy.run_path('scripts/says-news.py'); print(m['ENTRY'].search(open('{NEWS}').read())[1])"],
        cwd=ROOT, check=True, capture_output=True, text=True,
    ).stdout  # fmt: skip
    assert said.strip() == first
    ci = (ROOT / ".github/workflows/ci.yml").read_text("utf-8")
    job = ci.split("\n  release:\n")[1].split("\n  gap:\n")[0]
    assert "python3 scripts/says-news.py" in job and "fetch-depth: 0" in job
