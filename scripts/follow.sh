#!/usr/bin/env bash
# Brings a new version here when there is one. A timer of the server starts it every minute (scripts/server/install.sh).
# The branch `live` moves only when every check of main has passed (.github/workflows/ci.yml), so nothing outside has to
# reach into the server, and no key that opens it exists.
set -euo pipefail
cd "$(dirname "$0")/.."
# Nothing newer comes. The assistant goes its own way after a release; what is wrong with it is nothing against Nexus.
nothing() { ./scripts/assistant.sh || true; exit 0; }
rm -f .git/refs/remotes/origin/live.lock # left when git was killed; only releases fetch here, one at a time
git fetch --quiet origin +live:refs/remotes/origin/live
NEW=$(git rev-parse --short=12 origin/live)
if [ ! -s .git/nexus-begun ]; then # one that was cut off is always finished first
  [ "$NEW" != "$(sed -n 's/^NEXUS_VERSION=//p' .env)" ] || nothing
  # One that did not work here is not tried again and again. A newer one is, and so is `scripts/release.sh` by hand.
  [ "$NEW" != "$(cat .git/nexus-tried 2>/dev/null)" ] || nothing
fi
exec ./scripts/release.sh
