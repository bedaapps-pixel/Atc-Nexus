#!/usr/bin/env bash
# Proves, on the stack of try.sh, that a backup brings everything back: back up, spoil, restore, compare.
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME=nexus-try COMPOSE_FILE=compose.yaml
export NEXUS_DOMAIN=localhost NEXUS_HTTPS=0 NEXUS_PROXIES=0
export NEXUS_SECRET_KEY=only-for-trying-things-out-0123456789-0123456789-0123456789 POSTGRES_PASSWORD=only-for-trying
AWAY=$(mktemp -d)
trap 'rm -rf "$AWAY"' EXIT
export NEXUS_BACKUP_KEY="$AWAY/key" NEXUS_BACKUP_DIR="$AWAY/out"
head -c 32 /dev/urandom | base64 >"$NEXUS_BACKUP_KEY"
sql() { docker compose exec -T db psql -qAt -U nexus -d nexus -c "$1"; }
COUNTS="select (select count(*) from planning_user), (select count(*) from planning_batch), (select count(*) from planning_need), (select active_id from planning_site)"

BEFORE=$(sql "$COUNTS")
SAVED=$(./scripts/backup.sh | tail -1)
if grep -aq PGDMP "$SAVED"; then echo "The backup is not encrypted." >&2; exit 1; fi
sql "update planning_site set active_id = null; delete from planning_need; delete from planning_event; delete from planning_user;"
./scripts/restore.sh "$SAVED" --yes
[ "$(sql "$COUNTS")" = "$BEFORE" ] || { echo "The restore did not bring everything back." >&2; exit 1; }
echo "Backup and restore: everything is back ($BEFORE)."
