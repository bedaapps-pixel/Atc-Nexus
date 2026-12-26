"""The Nexus before this one is gone, so nothing may take this one off its address any more (scripts/server/first-day.sh)."""

import os
import shutil
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).parents[2] / "scripts/server/first-day.sh"


@pytest.mark.parametrize("word", ["back", "switch", "beside", "plan"])
def test_the_way_to_the_nexus_before_is_refused_and_nothing_is_touched(tmp_path, word):
    here = tmp_path / "nexus/scripts/server"
    here.mkdir(parents=True)
    shutil.copy(SCRIPT, here)
    settings = tmp_path / "nexus/.env"
    settings.write_text("NEXUS_DOMAIN=nexus.example.com\n")
    (tmp_path / "bin").mkdir()
    for program in ("docker", "curl"):
        (tmp_path / "bin" / program).write_text(f"#!/bin/sh\ntouch {tmp_path}/touched\n")
        (tmp_path / "bin" / program).chmod(0o755)
    path = f"{tmp_path}/bin:{os.environ['PATH']}"
    done = subprocess.run(["bash", here / SCRIPT.name, word], env={"PATH": path}, capture_output=True, text=True)
    assert done.returncode == 1
    assert done.stdout == ""
    assert f"`{word}` needs the Nexus before this one" in done.stderr
    assert "Nothing was changed" in done.stderr
    assert not (tmp_path / "touched").exists()
    assert settings.read_text() == "NEXUS_DOMAIN=nexus.example.com\n"
