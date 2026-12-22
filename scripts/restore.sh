#!/usr/bin/env bash
# Replaces the database and the uploaded workbooks with a backup made by scripts/backup.sh.
#   scripts/restore.sh /var/backups/atc-nexus/nexus-YYYYMMDD-HHMMSS --yes
set -Eeuo pipefail
cd "$(dirname "$0")/.."

FROM=${1:-}
KEY=${NEXUS_BACKUP_KEY:-/etc/atc-nexus/backup.key}
[ -d "$FROM" ] || { echo "Usage: scripts/restore.sh BACKUP_FOLDER --yes" >&2; exit 1; }
[ "${2:-}" = "--yes" ] || { echo "This replaces ALL current data with $FROM. Run it again with --yes." >&2; exit 1; }
[ -s "$KEY" ] || { echo "Backup key $KEY is missing or empty." >&2; exit 1; }
FROM=$(cd "$FROM" && pwd)

decrypt() { gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$KEY" --decrypt "$1"; }

# Everything is checked before anything is replaced.
(cd "$FROM" && sha256sum --check --quiet SHA256SUMS)
decrypt "$FROM/database.dump.gpg" >/dev/null
decrypt "$FROM/files.tgz.gpg" | tar tzf - >/dev/null
echo "Backup is complete and the key opens it (application version $(cat "$FROM/version.txt"))."

trap 'echo "The restore did not finish. The application is stopped; fix the cause and run the restore again." >&2' ERR
docker compose stop nexus-web worker backend
docker compose up -d --wait db redis
# One transaction: a restore that fails leaves the current database as it was. Starting from an empty schema also
# removes tables that a newer version added, so this works for going back to an earlier version.
decrypt "$FROM/database.dump.gpg" | docker compose exec -T db sh -c '
  set -e -o pipefail
  { echo "BEGIN; SET client_min_messages = warning; DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
    pg_restore --no-owner -f - || exit 1
    echo "COMMIT;"; } | psql -q -o /dev/null -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
decrypt "$FROM/files.tgz.gpg" | docker compose run --rm --no-deps -T --entrypoint sh backend -c \
  'find /data/private -mindepth 1 -delete && tar xzf - -C /data/private'
# Cached results and queued jobs belong to the data that was replaced.
docker compose exec -T redis redis-cli FLUSHALL >/dev/null
docker compose up -d --wait
trap - ERR
echo "Restored $FROM"
