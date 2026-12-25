#!/usr/bin/env bash
# Proves, on the stack of try.sh, that a backup brings everything back: back up, spoil, restore, compare.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/try.env
AWAY=$(mktemp -d)
MADE=
trap 'rm -rf "$AWAY"; [ -z "$MADE" ] || rm -f .env' EXIT
export NEXUS_BACKUP_KEY="$AWAY/key" NEXUS_BACKUP_DIR="$AWAY/out"
head -c 32 /dev/urandom | base64 >"$NEXUS_BACKUP_KEY"
sql() { docker compose exec -T db psql -qAt -U nexus -d nexus -c "$1"; }
COUNTS="select (select count(*) from planning_user), (select count(*) from planning_batch), (select count(*) from planning_need), (select active_id from planning_site)"

BEFORE=$(sql "$COUNTS")
case $BEFORE in 0*) echo "There is nothing to back up. Sign in and publish a plan first." >&2; exit 1 ;; esac
[ -e .env ] || { MADE=1; printf '%s\n' "NEXUS_VERSION=${NEXUS_VERSION:-local}" "A_SECRET=of-the-trial" >.env; }
SAVED=$(./scripts/backup.sh | tail -1)
KEPT="${SAVED%.dump.gpg}.env.gpg"
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$NEXUS_BACKUP_KEY" -d "$KEPT" | cmp - .env || { echo "The secrets are not in the backup." >&2; exit 1; }
if grep -aqF "$(tail -1 .env)" "$KEPT"; then echo "The secrets are not encrypted." >&2; exit 1; fi
if grep -aq PGDMP "$SAVED"; then echo "The backup is not encrypted." >&2; exit 1; fi
sql "update planning_site set active_id = null; drop table planning_user, planning_need cascade;"
# The version of .env has to start, not the one a shell happens to name.
[ -z "$MADE" ] || export NEXUS_VERSION=of-the-shell
./scripts/restore.sh "$SAVED" --yes
[ "$(sql "$COUNTS")" = "$BEFORE" ] || { echo "The restore did not bring everything back." >&2; exit 1; }
# What was there just before the restore is kept too: here, the spoilt state.
[ "$(ls "$NEXUS_BACKUP_DIR"/*.dump.gpg | wc -l)" = 2 ] || { echo "The restore did not keep what was there." >&2; exit 1; }
echo "Backup and restore: everything is back ($BEFORE)."
