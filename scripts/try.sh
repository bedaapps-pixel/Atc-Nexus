#!/usr/bin/env bash
# Starts the whole of Nexus on this computer with made-up data and nothing else: for CI and for looking around.
#   scripts/try.sh        start, with the account ann / Try-Nexus-2030
#   scripts/try.sh stop   take it away again, with its data
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/try.env
if [ "${1:-}" = stop ]; then exec docker compose --profile assistant down --volumes; fi
docker compose up -d --build --wait --wait-timeout 300
echo 'Try-Nexus-2030' | docker compose exec -T app python manage.py account ann --full-name "Ann Planner" --super-admin
echo "http://localhost:$NEXUS_PORT"
