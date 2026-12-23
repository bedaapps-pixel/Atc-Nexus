#!/usr/bin/env bash
# Proves, on the stack of try.sh, that a worker that cannot run is noticed: the start must fail, although a worker
# was seen a moment ago. Then the real one is put back, and the start must succeed.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/try.env
BROKEN=$(mktemp)
trap 'rm -f "$BROKEN"' EXIT
echo 'services: { worker: { command: ["python", "manage.py", "work", "--not-an-option"] } }' >"$BROKEN"
if docker compose -f compose.yaml -f "$BROKEN" up -d --wait --wait-timeout 60 app worker 2>/dev/null; then
  echo "A worker that dies at once was taken for a good one." >&2
  exit 1
fi
# For that reason and no other: the application itself is well, or gets well by itself when it was only just started.
for _ in $(seq 1 30); do
  STATE=$(docker inspect -f '{{.State.Health.Status}}' "$(docker compose ps -q app)")
  [ "$STATE" = starting ] || break
  sleep 2
done
[ "$STATE" = healthy ] || { echo "The application is not well either ($STATE), so this proves nothing." >&2; exit 1; }
# Read whole first: grep that stops at the first line breaks the pipe, and that counts as a failure here.
SAID=$(docker compose logs --no-color worker)
[[ $SAID == *not-an-option* ]] || { echo "The worker did not fail for the reason that was played." >&2; exit 1; }
echo "A dead worker fails the start."
docker compose up -d --wait --wait-timeout 120 app worker
echo "The real one passes."
