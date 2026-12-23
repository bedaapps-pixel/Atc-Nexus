#!/usr/bin/env bash
# An encrypted backup of the whole of Nexus: accounts, plans and the uploaded files are all in the database.
# Run it every night, and before each release. Prints where the backup is.
#   NEXUS_BACKUP_KEY   file with the passphrase   (default /etc/nexus/backup.key). Keep a copy away from the server.
#   NEXUS_BACKUP_DIR   where backups are kept     (default /var/backups/nexus)
#   NEXUS_BACKUP_DAYS  how long they are kept     (default 14)
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
KEY=${NEXUS_BACKUP_KEY:-/etc/nexus/backup.key}
DIR=${NEXUS_BACKUP_DIR:-/var/backups/nexus}
[ -s "$KEY" ] || { echo "The backup key $KEY is missing or empty." >&2; exit 1; }

mkdir -p "$DIR"
TO="$DIR/nexus-$(date +%Y%m%d-%H%M%S).dump.gpg"
trap 'rm -f "$TO.partial"' EXIT
# Nothing is written unencrypted, and pipefail makes a failed dump a failed backup.
docker compose exec -T db pg_dump -U nexus -d nexus -Fc |
  gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$KEY" --symmetric --cipher-algo AES256 --output "$TO.partial"
mv "$TO.partial" "$TO"
# The secrets beside it, as well locked: without them the data comes back and nobody can start it.
[ ! -s .env ] || gpg --batch --quiet --yes --pinentry-mode loopback --passphrase-file "$KEY" --symmetric --cipher-algo AES256 --output "${TO%.dump.gpg}.env.gpg" .env
(cd "$DIR" && sha256sum "$(basename "$TO")" >"$TO.sha256")
find "$DIR" -maxdepth 1 -type f -name 'nexus-*' -mtime "+${NEXUS_BACKUP_DAYS:-14}" -delete
echo "$TO"
