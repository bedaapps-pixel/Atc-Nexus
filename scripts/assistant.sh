#!/usr/bin/env bash
# Brings the container of the assistant to the version that runs. follow.sh starts it every minute when nothing newer has to
# come, so that a release neither waits for the assistant nor fails with it: Nexus is whole without it (docs/ai.md).
# One that stands there in this version is left alone, also when it is not well: docker starts it again by itself.
#   scripts/assistant.sh        see to it
#   scripts/assistant.sh now    and with the settings that .env has now (scripts/server/ai-key.sh)
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROFILES=assistant
as_it_should() {
  local id; id=$(docker compose ps -aq assistant)
  [[ $(docker inspect -f '{{.Config.Image}} {{.State.Status}}' "$id" 2>/dev/null) =~ ^"nexus:$NAMED "(running|restarting)$ ]]
}
NAMED=$(sed -n 's/^NEXUS_VERSION=//p' .env)
[ -n "$NAMED" ] || exit 0 # nothing was released here yet
[ "${1:-}" != now ] && as_it_should && exit 0
. scripts/lock.sh
docker compose up -d --no-build --no-deps --wait --wait-timeout 90 assistant
