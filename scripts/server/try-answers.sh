#!/usr/bin/env bash
# Asks the assistant a list of questions with known answers, and says how many came right, how long they took and what
# they cost. On the server, as root, once it has its key (scripts/server/ai-key.sh):
#   scripts/server/try-answers.sh                      every question three times, for 8 dollars at most
#   scripts/server/try-answers.sh --times 1 --most 3   what stands here goes to backend/tools/answers.py
#   NEXUS_AI_MODEL=claude-haiku-5-5 scripts/server/try-answers.sh      with another model
# It makes up a plant in a database of its own, and takes that away afterwards. The data of Nexus is neither read nor
# changed, and nothing of it reaches the provider. What it writes may be shown to anybody.
set -euo pipefail
cd "$(dirname "$0")/../.."
say() { echo "$*" >&2; }
[ -n "$(sed -n 's/^NEXUS_AI_KEY=//p' .env 2>/dev/null)" ] || { say "The assistant has no key yet: scripts/server/ai-key.sh"; exit 1; }

# The name stands here and in answers.py, which refuses every other one.
OWN=nexus_answers
sql() { docker compose exec -T db psql -qU nexus -d postgres -v ON_ERROR_STOP=1 -c "$1"; }
trap 'sql "DROP DATABASE IF EXISTS $OWN WITH (FORCE)" >/dev/null || say "The database $OWN is still there."' EXIT
sql "DROP DATABASE IF EXISTS $OWN WITH (FORCE)" >/dev/null 2>&1
sql "CREATE DATABASE $OWN"

export COMPOSE_PROFILES=assistant
docker compose run --rm --no-deps -T -e POSTGRES_DB="$OWN" -e PYTHONPATH=/app \
  -v ./backend/tools:/app/tools:ro -v ./backend/tests:/app/tests:ro \
  assistant python -m tools.answers "$@" </dev/null
