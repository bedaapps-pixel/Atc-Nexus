#!/usr/bin/env bash
# Puts a backup made by backup.sh in the place of everything Nexus holds now.
#   scripts/restore.sh /var/backups/nexus/nexus-YYYYMMDD-HHMMSS.dump.gpg --yes
set -Eeuo pipefail
FROM=$(realpath "${1:?Usage: scripts/restore.sh BACKUP --yes}")
[ "${2:-}" = "--yes" ] || { echo "This replaces ALL the data of Nexus. Run it again with --yes." >&2; exit 1; }
cd "$(dirname "$0")/.."
. scripts/lock.sh
KEY=${NEXUS_BACKUP_KEY:-/etc/nexus/backup.key}
open() { gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$KEY" --decrypt "$FROM"; }

docker compose up -d --no-build --wait db
# Everything is looked at before anything is replaced.
(cd "$(dirname "$FROM")" && sha256sum --check --quiet "$FROM.sha256")
open >/dev/null

trap 'echo "The restore did not finish and Nexus is stopped. Put the cause right, then run it again." >&2' ERR
docker compose stop app worker
COMPOSE_PROFILES=assistant docker compose stop assistant # scripts/follow.sh starts it again
# What is there now is kept as well: it may be the only place of what was published since. None is deleted for its age here.
NOW=$(NEXUS_BACKUP_DAYS=36500 ./scripts/backup.sh)
echo "What Nexus held until now is in $NOW"
# One transaction: when it fails, the data is what it was.
open | docker compose exec -T db sh -eo pipefail -c '
  { echo "BEGIN; SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
    pg_restore --no-owner -f - || exit 1
    echo "COMMIT;"; } | psql -q -o /dev/null -v ON_ERROR_STOP=1 -U nexus -d nexus'
docker compose up -d --no-build --wait app worker
echo "Restored $FROM"
