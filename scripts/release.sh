#!/usr/bin/env bash
# Puts the newest version whose checks have all passed (the branch `live`) on this server (docs/release.md).
# When the new version does not work, the version before it is put back, with the data as it was if the tables had changed.
# It may be cut off at any line, by a restart or a full disk: what stands on the disk is true at each of them, and the
# next run goes on from there.
#   .env               NEXUS_VERSION, the last version that was seen to work
#   .git/nexus-begun   a release that has begun: version, how often, the count of table changes before it, its backup
#   .git/nexus-tried   the last version that did not work here
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lock.sh
say() { echo "$*" >&2; }

version() { sed -n 's/^NEXUS_VERSION=//p' .env; }
# Whole, or not at all: a disk that is full must not take the secrets with it. Called where `set -e` does not reach.
remember() {
  rm -f .env.new
  (umask 077 && { grep -v '^NEXUS_VERSION=' .env; echo "NEXUS_VERSION=$1"; } >.env.new) &&
    [ "$(grep -vc '^NEXUS_VERSION=' .env.new)" = "$(grep -vc '^NEXUS_VERSION=' .env)" ] &&
    [ "$(sed -n 's/^NEXUS_VERSION=//p' .env.new)" = "$1" ] &&
    mv .env.new .env
}
tables() { docker compose exec -T db psql -qtA -U nexus -d nexus -c "select count(*) from django_migrations" 2>/dev/null || echo 0; }

# The files of that version, and nothing else that git would leave in their place.
files_of() { git checkout --quiet --detach "$1" && [ "$(git rev-parse HEAD)" = "$(git rev-parse "$1^{commit}")" ]; }
start() {
  NEXUS_VERSION=$1 docker compose up -d --no-build --wait --wait-timeout 180 && # the application and the worker both say they are well
    runs "$1" &&
    remember "$1"
}
# What the containers were really started from.
runs() {
  local of
  for of in app worker; do
    [ "$(docker inspect -f '{{.Config.Image}}' "$(docker compose ps -q "$of")")" = "nexus:$1" ] || { say "The $of does not run $1."; return 1; }
  done
}

main() {
  git fetch --quiet origin +live:refs/remotes/origin/live
  NEW=$(git rev-parse --short=12 origin/live)
  OLD=$(version)
  TIMES=0 BEFORE= BACKUP=
  if [ -s .git/nexus-begun ]; then
    read -r BEGUN TIMES BEFORE BACKUP <.git/nexus-begun
    say "The release of $BEGUN was cut off. Going on from there."
    [ "$BEGUN" = "$NEW" ] || TIMES=0
  fi

  if [ "$(df --output=avail -m . | tail -1)" -lt "${NEXUS_ROOM_MB:-4000}" ]; then
    say "There is less than ${NEXUS_ROOM_MB:-4000} MB of room, so nothing was changed."
    exit 1
  fi
  if [ -n "$OLD" ] && [ -z "$BACKUP" ]; then
    # Also when Nexus is down: that is when the data is most needed. The database stays the one that is there.
    if ! { docker compose up -d --no-build --no-recreate --wait db && BEFORE=$(tables) && BACKUP=$(./scripts/backup.sh); }; then
      say "There is no backup of now, so nothing was changed."
      exit 1
    fi
  fi
  if ! files_of "$NEW" || ! docker build --quiet --tag "nexus:$NEW" . >/dev/null; then
    say "$NEW could not be built. Nothing was changed."
    echo "$NEW" >.git/nexus-tried
    [ -z "$OLD" ] || [ -s .git/nexus-begun ] || { files_of "$OLD" && exit 1; }
    [ -s .git/nexus-begun ] || exit 1
  else
    # From here on something else may run than .env says, until one of the two is seen to work.
    echo "$NEW $((TIMES + 1)) ${BEFORE:-0} $BACKUP" >.git/nexus-begun
    if [ "$TIMES" -lt 3 ] && start "$NEW"; then
      rm -f .git/nexus-begun .git/nexus-tried
      # The one before stays, for the way back.
      docker image ls nexus --format '{{.Tag}}' | grep -vxF -e "$NEW" -e "${OLD:-$NEW}" -e local | sed 's/^/nexus:/' | xargs -r docker image rm >/dev/null || true
      echo "Nexus runs $NEW."
      exit 0
    fi
    say "$NEW does not work here."
    # Kept in the folder: the containers it stands in are gone a moment later.
    docker compose logs --no-color --tail 200 prepare app worker >.git/nexus-release.log 2>&1 || true
    say "What it said is in .git/nexus-release.log."
    echo "$NEW" >.git/nexus-tried
  fi

  if [ -z "$OLD" ] || [ "$OLD" = "$NEW" ]; then
    say "There is no version before it to put back."
    rm -f .git/nexus-begun
    exit 1
  fi
  files_of "$OLD" || say "The files of $OLD could not be taken out."
  if [ "$(tables)" != "$BEFORE" ]; then
    say "The tables had changed, so the data of before is put back too."
    ./scripts/restore.sh "$BACKUP" --yes >&2 && runs "$OLD" && rm -f .git/nexus-begun && say "$OLD is back." && exit 1
  else
    start "$OLD" && rm -f .git/nexus-begun && say "$OLD is back." && exit 1
  fi
  say "NEXUS IS DOWN. $OLD did not start either. The backup is $BACKUP."
  exit 2
}
main "$@"
