#!/usr/bin/env bash
# Puts the newest main branch on this server. It is the one thing the release key may run (docs/release.md).
# When the new version does not answer, the version before it is put back.
set -euo pipefail
exec 9>/tmp/nexus-release.lock
flock -n 9 || { echo "Another release is running." >&2; exit 1; }
cd "$(dirname "$0")/.."

git fetch --quiet origin main
NEW=$(git rev-parse origin/main)
OLD=$(git rev-parse HEAD)
running() { docker compose ps --status running --services 2>/dev/null | grep -qx app; }

start() {
  git checkout --quiet --detach "$1"
  export NEXUS_VERSION=${1:0:12}
  docker compose build --quiet &&
    docker compose up -d --wait --wait-timeout 180 &&
    docker compose exec -T app python -c "
import json, time, urllib.request as r
for _ in range(30):
    a = json.load(r.urlopen(r.Request('http://127.0.0.1:8000/api/health', headers={'X-Forwarded-Proto': 'https'}), timeout=5))
    if a == {'ok': True, 'worker': 'ok'}: break
    time.sleep(2)
else: raise SystemExit('the worker is silent')"
}

if running; then ./scripts/backup.sh; fi
if start "$NEW"; then
  docker image prune --force --filter "label=com.docker.compose.project=nexus" --filter "until=720h" >/dev/null
  echo "Nexus runs ${NEW:0:12}."
  exit 0
fi
echo "${NEW:0:12} does not work here." >&2
if [ "$OLD" != "$NEW" ]; then
  start "$OLD" && echo "${OLD:0:12} is back." >&2
fi
exit 1
