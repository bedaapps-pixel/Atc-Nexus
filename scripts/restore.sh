#!/usr/bin/env bash
# Puts a backup made by backup.sh in the place of everything Nexus holds now.
#   scripts/restore.sh /var/backups/nexus/nexus-YYYYMMDD-HHMMSS.dump.gpg --yes
set -Eeuo pipefail
FROM=$(realpath "${1:?Usage: scripts/restore.sh BACKUP --yes}")
[ "${2:-}" = "--yes" ] || { echo "This replaces ALL the data of Nexus. Run it again with --yes." >&2; exit 1; }
cd "$(dirname "$0")/.."
KEY=${NEXUS_BACKUP_KEY:-/etc/nexus/backup.key}
open() { gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$KEY" --decrypt "$FROM"; }

# Everything is looked at before anything is replaced.
(cd "$(dirname "$FROM")" && sha256sum --check --quiet "$FROM.sha256")
open >/dev/null

trap 'echo "The restore did not finish and Nexus is stopped. Put the cause right, then run it again." >&2' ERR
docker compose stop app worker
docker compose up -d --wait db
# One transaction: when it fails, the data is what it was.
open | docker compose exec -T db sh -eo pipefail -c '
  { echo "BEGIN; SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
    pg_restore --no-owner -f - || exit 1
    echo "COMMIT;"; } | psql -q -o /dev/null -v ON_ERROR_STOP=1 -U nexus -d nexus'
docker compose up -d --wait app worker
echo "Restored $FROM"
