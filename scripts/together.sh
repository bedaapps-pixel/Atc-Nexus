#!/usr/bin/env bash
# Runs commands that do not need each other at the same time, and fails when one of them does, or takes over twelve minutes.
#   scripts/together.sh COMMAND...
# What each said comes as a whole when it has ended. The others go on when one fails, so that all is known at once.
set -euo pipefail
[ $# -gt 0 ] || { echo "Which commands?" >&2; exit 1; }
AWAY=$(mktemp -d)
trap 'rm -rf "$AWAY"' EXIT
PIDS=() CODE=0 N=0
for each in "$@"; do
  N=$((N + 1)); SAID=$AWAY/$N
  (
    trap - EXIT; E=0
    timeout "${NEXUS_LONGEST:-12m}" bash -euo pipefail -c "$each" >"$SAID" 2>&1 </dev/null || E=$?
    (flock 9; echo "== $each"; cat "$SAID"; echo "== ended with $E after $SECONDS s") 9>"$AWAY/one-at-a-time"
    exit $E
  ) &
  PIDS+=($!)
done
for each in "${PIDS[@]}"; do wait "$each" || CODE=1; done
exit $CODE
