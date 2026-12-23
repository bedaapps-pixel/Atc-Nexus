#!/usr/bin/env bash
# Starts the whole of Nexus on this computer with made-up data and nothing else: for CI and for looking around.
#   scripts/try.sh        start, with the account ann / Try-Nexus-2030
#   scripts/try.sh stop   take it away again, with its data
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME=nexus-try COMPOSE_FILE=compose.yaml
export NEXUS_DOMAIN=localhost NEXUS_HTTPS=0 NEXUS_PROXIES=0 NEXUS_PORT=${NEXUS_PORT:-8010}
export NEXUS_SECRET_KEY=only-for-trying-things-out-0123456789-0123456789-0123456789 POSTGRES_PASSWORD=only-for-trying
if [ "${1:-}" = stop ]; then exec docker compose down --volumes; fi
docker compose up -d --build --wait --wait-timeout 300
echo 'Try-Nexus-2030' | docker compose exec -T app python manage.py account ann --full-name "Ann Planner"
echo "http://localhost:$NEXUS_PORT"
