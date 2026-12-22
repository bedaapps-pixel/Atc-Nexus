#!/usr/bin/env bash
# Encrypted backup of the database and the uploaded workbooks. Run it nightly from cron (docs/DEPLOYMENT.md).
#   NEXUS_BACKUP_KEY   file with the encryption passphrase  (default /etc/atc-nexus/backup.key)
#   NEXUS_BACKUP_DIR   where backups are kept               (default /var/backups/atc-nexus)
#   NEXUS_BACKUP_DAYS  how long they are kept               (default 14)
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

KEY=${NEXUS_BACKUP_KEY:-/etc/atc-nexus/backup.key}
DIR=${NEXUS_BACKUP_DIR:-/var/backups/atc-nexus}
DAYS=${NEXUS_BACKUP_DAYS:-14}
[ -s "$KEY" ] || { echo "Backup key $KEY is missing or empty." >&2; exit 1; }
command -v gpg >/dev/null || { echo "gpg is not installed." >&2; exit 1; }

mkdir -p "$DIR"
NAME="nexus-$(date +%Y%m%d-%H%M%S)"
WORK="$DIR/.$NAME.partial"
mkdir "$WORK"
trap 'rm -rf "$WORK"' EXIT

encrypt() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$KEY" --symmetric --cipher-algo AES256 --output "$1"; }

# Nothing is ever written unencrypted. pipefail makes a failed dump fail the backup.
# The database goes first: workbooks are never changed after upload, so every file it names is in the second archive.
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' | encrypt "$WORK/database.dump.gpg"
# Exit code 1 only says that a file came or went while tar was reading, for example an expired preview.
docker compose exec -T backend sh -c 'tar czf - -C /data/private --exclude=./exports . || [ $? -eq 1 ]' | encrypt "$WORK/files.tgz.gpg"
git rev-parse HEAD >"$WORK/version.txt" 2>/dev/null || echo unknown >"$WORK/version.txt"
(cd "$WORK" && sha256sum database.dump.gpg files.tgz.gpg version.txt >SHA256SUMS)

# Appears under its final name only when it is complete.
mv "$WORK" "$DIR/$NAME"
find "$DIR" -mindepth 1 -maxdepth 1 -type d -name 'nexus-*' -mtime "+$DAYS" -exec rm -rf {} +
# Shown in Settings. The backup itself is good even when this note cannot be written.
BYTES=$(cat "$DIR/$NAME"/*.gpg | wc -c)
docker compose exec -T backend python manage.py record_backup "$NAME" --bytes "$BYTES" ||
  echo "The backup is complete, but Nexus could not record it." >&2
echo "$DIR/$NAME"
