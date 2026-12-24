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
begun() { echo "$NEW $1 ${BEFORE:-0} $BACKUP" >.git/nexus-begun.new && mv .git/nexus-begun.new .git/nexus-begun; }
tables() { often docker compose exec -T db psql -qtA -U nexus -d nexus -c "select count(*) from django_migrations" 2>/dev/null | grep -xE '[0-9]+' || echo 0; }

free() { df --output=avail -m . | tail -1; }
# The files of that version, and nothing else that git would leave in their place. On a full disk git leaves them empty,
# these scripts too, and nothing would ever come again: so the files that are there stay. With force, because a release that
# was cut off leaves files of the new version that git would not write over, and .env and its like are in no version.
files_of() { [ "$(free)" -ge 200 ] && git checkout --quiet --force --detach "$1" && [ "$(git rev-parse HEAD)" = "$(git rev-parse "$1^{commit}")" ]; }
start() {
  local was
  KEPT= # the one that answers while the new one is not yet known to be well
  tidy || true # said already, and asked for before anything was changed
  was=$(serving)
  if beside "$1" "$was"; then
    in_turn "$1" "$was"
  elif [ "$(image_of "$was" 2>/dev/null)" = "nexus:$1" ] && [ "$(health "$was")" = healthy ] && made_so "$1" "$1" "$was"; then
    # It answers already, so it is left alone, and so is one beside it that docker cannot take away.
    NEXUS_VERSION=$1 docker compose up -d --no-build --no-deps --wait --wait-timeout 180 worker
  else
    [ "$(image_of "$was" 2>/dev/null)" = "nexus:$1" ] || say "$1 takes the place of what runs: no answer for a few seconds."
    NEXUS_VERSION=$1 docker compose up -d --no-build --wait --wait-timeout 180 # the application and the worker both say they are well
  fi && runs "$1"
}
# The applications that visitors are sent to: all that run, but for one that was told to leave.
serving() {
  local each
  for each in $(docker compose ps -q app); do told "$each" || echo "$each"; done
}
# Docker says on both ways out that it cannot look into one that is just ending.
told() { docker exec "$1" test -e /tmp/leaving >/dev/null 2>&1 </dev/null; }
# Whether one that has just been made comes to say that it is well. One that ends or says the opposite is not waited for.
well() {
  local how
  for _ in $(seq 1 180); do
    how=$(often docker inspect -f '{{.State.Health.Status}} {{.RestartCount}}' "$1") || return 1
    case $how in "healthy 0") return 0 ;; "unhealthy "* | *" "[1-9]*) say "The new application is $how."; return 1 ;; esac
    sleep "${NEXUS_PAUSE:-1}"
  done
  return 1
}
health() { docker inspect -f '{{.State.Health.Status}}' "$1" 2>/dev/null; }
# One that was told to leave, by a release that was cut off, gets no visitors and says for ever that it is not well.
# It goes when another one is well, and otherwise starts afresh, which takes the word back (/tmp is not kept).
# One that does not run any more, because a release was cut off before it was taken away, would be started again as the
# second one in place of the new version. And one that a cut release had started beside the version that .env names goes
# when that one is well: it was not yet known to be, and starts again beside it.
# Says no when docker does not take one away.
tidy() {
  local each other good= left=0
  often docker compose ps -aq --status exited --status created --status dead app | away || left=1
  for each in $(docker compose ps -q app); do
    told "$each" || continue
    for other in $(docker compose ps -q app); do
      [ "$other" = "$each" ] || [ "$(health "$other")" != healthy ] || { echo "$each" | away || left=1; continue 2; }
    done
    stays "$each"
  done
  for each in $(serving); do
    [ "$(image_of "$each")" != "nexus:$(version)" ] || [ "$(health "$each")" != healthy ] || good=$each
  done
  [ -z "$good" ] || others "$good" | away || left=1
  return $left
}
others() { serving | grep -vxF "$1" || true; }
# Only whole names of containers: docker takes the first letters of one for it, also of another application.
away() {
  local id left=0
  while read -r id; do often docker rm --force "$id" >/dev/null </dev/null || left=1; done < <(grep -xE '[0-9a-f]{64}')
  [ $left = 0 ] || say "Docker does not take a container of Nexus away. Look at it with: docker ps -a"
  return $left
}
# Takes the word back. A container that has said already that it is not well is started afresh.
stays() {
  ! docker exec "$1" rm -f /tmp/leaving >/dev/null 2>&1 </dev/null || [ "$(health "$1")" != healthy ] || return 0
  docker restart "$1" >/dev/null || true
}
image_of() { docker inspect -f '{{.Config.Image}}' "$1"; }
# What the containers were really started from.
runs() {
  local of
  for of in app worker; do
    [ "$(image_of "$(if [ "$of" = app ]; then serving; else docker compose ps -q "$of"; fi)")" = "nexus:$1" ] || { say "The $of does not run $1."; return 1; }
  done
}
# Whether that version can stand beside the one that answers now. It cannot when a port of this computer goes to the
# application, for only one can have it, nor when the settings of the application or the database changed with the
# version: two applications that tell Traefik different things are both left out by it.
beside() {
  local as; as=$(docker inspect -f '{{.Config.Image}}' "$2" 2>/dev/null) || return 1
  [ "$as" != "nexus:$1" ] &&
    [ "$(docker inspect -f '{{.State.Health.Status}} {{len .HostConfig.PortBindings}}' "$2")" = "healthy 0" ] &&
    made_so "${as#nexus:}" "$1" "$2"
}
# Whether the application and the database stand there as the files have them now, but for the version of the first.
made_so() { same app "$3" "$1" && same db "$(docker compose ps -q db)" "$2"; }
# The settings of a service as they stand in the files now, but for its version, and the ones its container was made with.
same() {
  local now
  now=$(NEXUS_VERSION=$3 docker compose config --hash "$1") &&
    [ "${now##* }" = "$(docker inspect -f '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$2")" ]
}
# The new one starts beside the old one. When it is well, the old one says that it is not, and Traefik, which sends visitors
# only to a container that is well, leaves it out. It goes when it has answered what it had begun. Meanwhile it works on
# the new tables: what a version takes out of them goes one release after its last use.
in_turn() {
  local -x NEXUS_VERSION=$1
  local new before
  KEPT=$2
  before=$(docker compose ps -q app) # one that docker cannot take away may still stand there, without visitors
  tables_for "$1" &&
    docker compose up -d --no-build --no-deps --wait --wait-timeout 180 worker &&
    docker compose up -d --no-build --no-deps --no-recreate --scale app=$(($(wc -l <<<"$before") + 1)) app && # its own --wait would wait for every one, also for one that was told to leave
    new=$(docker compose ps -q app | grep -vxF "$before") && well "$new" &&
    [ "$(image_of "$new")" = "nexus:$1" ] || return 1
  often docker exec "$2" touch /tmp/leaving || { say "Docker did not let the application of before be told to leave. That says nothing about $1."; return 1; }
  for _ in $(seq 1 60); do
    [ "$(health "$2")" = healthy ] || break
    sleep "${NEXUS_PAUSE:-1}"
  done
  sleep "${NEXUS_PAUSE:-3}" # Traefik looks at what changed every two seconds
  if [ "$(health "$new")" != healthy ]; then
    say "$1 was well and is not any more."
    stays "$2"
    return 1
  fi
  KEPT= # From here on the new one is the one that answers: nothing that goes wrong with the old one speaks against it.
  docker stop --time 60 "$2" >/dev/null || true
  often docker rm --force "$2" >/dev/null || say "The application of before could not be taken away. It has no visitors."
  docker compose rm --force prepare >/dev/null 2>&1 || true # of a version before, whose image it would hold
}

# Docker may be busy for a moment. That says nothing about a version.
often() { "$@" || { sleep "${NEXUS_PAUSE:-5}"; "$@"; } || { sleep "${NEXUS_PAUSE:-5}"; "$@"; }; }
# Everybody works on while the tables change. Whoever asks for a table waits behind a change that waits for it, so that one
# waits five seconds only, and is tried again a little later: what it had done is undone by itself.
tables_for() {
  for _ in 1 2 3 4 5; do
    ! NEXUS_VERSION=$1 docker compose run --rm --no-deps -T -e PGOPTIONS='-c lock_timeout=5s' prepare >>.git/nexus-release.log 2>&1 </dev/null || return 0
    tail -n 40 .git/nexus-release.log | grep -q 'LockNotAvailable\|lock timeout\|DeadlockDetected' || return 1
    sleep "${NEXUS_PAUSE:-10}"
  done
  say "A table was in use all the time, so it could not be changed. That says nothing about $1."
  return 1
}

# Whether visitors are sent to that version alone, and it is well, and its worker too.
answers() {
  local one; one=$(serving)
  [ "$(image_of "$one" 2>/dev/null)" = "nexus:$1" ] && [ "$(health "$one")" = healthy ] && [ "$(health "$(docker compose ps -q worker)")" = healthy ] && runs "$1" 2>/dev/null
}
# The end of a release whose new application docker does not take away, while the one before goes on answering. What people
# enter from now on is newer than the backup, so that is not put back any more: the one before works on the new tables too.
leave_it() {
  files_of "$OLD" && NEXUS_VERSION=$OLD docker compose up -d --no-build --no-deps --wait --wait-timeout 180 worker >/dev/null || {
    # The note stays, so the next minute comes back to it: the worker of the other version must not go on.
    say "$OLD goes on answering, but its worker did not start. The next minute tries again.${BACKUP:+ The backup is $BACKUP.}"
    exit 1
  }
  [ -z "$1" ] || echo "$1" >.git/nexus-tried
  rm -f .git/nexus-begun
  say "$OLD goes on answering. Nothing newer comes until docker has let go of that container.${BACKUP:+ The backup is $BACKUP.}"
  exit 1
}

# Whether visitors are sent to one that is well, whatever its version; or to one that may be in a moment.
somebody() {
  local each how
  for each in $(serving); do how=$(health "$each") && [[ $how = healthy || $how = "${1:-healthy}" ]] && return 0; done
  return 1
}
room() { [ "$(free)" -ge "${NEXUS_ROOM_MB:-4000}" ]; }

main() {
  # Killed while git was changing the files: some are of the one version and some of the other, one may be missing, and a
  # lock that nobody holds any more keeps git from going on.
  if [ "$(free)" -ge 200 ]; then
    rm -f .git/index.lock .git/HEAD.lock
    git diff --quiet HEAD || git reset --quiet --hard || true # what it could not put right is said below
  fi
  git fetch --quiet origin +live:refs/remotes/origin/live
  NEW=$(git rev-parse --short=12 origin/live)
  OLD=$(version)
  TIMES=0 BEFORE= BACKUP=
  if [ -s .git/nexus-begun ]; then
    read -r BEGUN TIMES BEFORE BACKUP <.git/nexus-begun
    say "The release of $BEGUN was cut off. Going on from there."
    [ "$BEGUN" = "$NEW" ] || TIMES=0
    if [ "$BEGUN" != "$OLD" ] && answers "$BEGUN" && remember "$BEGUN"; then
      # It had come to its end but for the note. From here on it is the one to go back to, with a backup of now.
      rm -f .git/nexus-begun
      OLD=$BEGUN TIMES=0 BEFORE= BACKUP=
    elif [ -n "$OLD" ]; then
      # Those of the one that was cut off may be of no use.
      files_of "$OLD" || true
      # As long as one of the two answers, people work with it, and its data is newer than that backup.
      # A new one is made below, and the note must not name the old one until then.
      for each in $(serving); do
        [ "$(health "$each")" != healthy ] || {
          [ -z "$BACKUP" ] || say "$(image_of "$each") answers, so the backup from before it is not put back any more: $BACKUP."
          BEFORE= BACKUP=; NEW=$BEGUN begun "$TIMES" || true
        }
      done
    fi
  fi

  # What stops or changes all applications together, such as putting data back, would take the good one and fail on the one
  # that docker cannot end. So nothing is begun beside such a one, and what answers goes on answering.
  if ! tidy; then
    [ ! -s .git/nexus-begun ] || [ -z "$OLD" ] || [ "$(health "$(serving | while read -r each; do [ "$(image_of "$each")" != "nexus:$OLD" ] || echo "$each"; done)")" != healthy ] || leave_it "" # it may be a good one, so it is tried once more
    say "As long as docker does not do it, nothing is changed. The next minute looks again."
    exit 1
  fi
  if [ -s .git/nexus-begun ] && [ -z "$BACKUP" ] && [ -n "$OLD" ] && { [ "$TIMES" -ge 3 ] || [ "$NEW" = "$(cat .git/nexus-tried 2>/dev/null)" ]; }; then
    # Tried often enough, or known to be bad. Only the way back did not come to its end: no backup and no image for that.
    echo "$NEW" >.git/nexus-tried || true
    files_of "$OLD" && start "$OLD" && remember "$OLD" && rm -f .git/nexus-begun && say "$OLD is back." && exit 1
    if somebody; then say "Nexus answers, but $OLD is not whole yet. The next minute tries again."; exit 1; fi
    say "NEXUS IS DOWN. $OLD did not start. The next minute tries again. The newest backup is the last one in the folder of the backups."
    exit 2
  fi
  if ! room; then
    say "There is less than ${NEXUS_ROOM_MB:-4000} MB of room, so nothing was changed."
    # Cut off when nobody was there to answer. The version before has its image still, so it needs no room.
    if [ -n "$OLD" ] && ! somebody starting; then
      files_of "$OLD" || true
      if start "$OLD"; then
        # That release is over. What people enter from here on is newer than its backup; the next one makes its own.
        rm -f .git/nexus-begun
        say "$OLD answers again."
      elif somebody; then
        say "Nexus answers, but $OLD is not whole yet. The next minute tries again."
      else
        say "NEXUS IS DOWN, and there is no room to put it right."
        exit 2
      fi
    fi
    exit 1
  fi
  if [ -n "$OLD" ] && [ -z "$BACKUP" ]; then
    # Also when Nexus is down: that is when the data is most needed. The database stays the one that is there.
    # It says where it is. A script that a killed git left empty says nothing, and says so without a fault.
    if ! { docker compose up -d --no-build --no-recreate --wait db && BEFORE=$(tables) && BACKUP=$(./scripts/backup.sh) && [ -n "$BACKUP" ]; }; then
      say "There is no backup of now, so nothing was changed."
      exit 1
    fi
  fi
  if ! files_of "$NEW" || ! docker build --quiet --tag "nexus:$NEW" . >/dev/null; then
    say "$NEW could not be built. Nothing was changed."
    echo "$NEW" >.git/nexus-tried || true
    [ -z "$OLD" ] || [ -s .git/nexus-begun ] || { files_of "$OLD" && exit 1; }
    [ -s .git/nexus-begun ] || exit 1
  else
    # From here on something else may run than .env says, until one of the two is seen to work.
    begun $((TIMES + 1))
    : >.git/nexus-release.log
    if [ "$TIMES" -lt 3 ] && start "$NEW"; then
      if ! remember "$NEW"; then # the version is well, so it stays, and so does what was entered since
        begun "$TIMES" || true
        say "Nexus answers (nexus:$NEW), but .env could not be written. The next minute tries again when there is room. The backup is $BACKUP."
        exit 2
      fi
      rm -f .git/nexus-begun .git/nexus-tried
      # The one before stays, for the way back.
      docker image ls nexus --format '{{.Tag}}' | grep -vxF -e "$NEW" -e "${OLD:-$NEW}" -e local | sed 's/^/nexus:/' | xargs -r docker image rm >/dev/null || true
      echo "Nexus runs $NEW."
      exit 0
    fi
    say "$NEW does not work here."
    # Kept in the folder: the containers it stands in are gone a moment later.
    docker compose logs --no-color --tail 200 prepare app worker >>.git/nexus-release.log 2>&1 || true
    # The one that answered before still does. What was started beside it goes.
    if [ -n "${KEPT:-}" ] && ! { docker compose ps -aq app | { grep -vxF "$KEPT" || true; } | away; }; then
      leave_it "$NEW"
    fi
    say "What it said is in .git/nexus-release.log."
    echo "$NEW" >.git/nexus-tried || true # on a full disk too, the one before gets its worker back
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
    start "$OLD" && remember "$OLD" && rm -f .git/nexus-begun && say "$OLD is back." && exit 1
  fi
  for each in $(docker compose ps -q app); do
    [ "$(health "$each")" = healthy ] || continue
    say "Nexus answers ($(image_of "$each")), but the release did not come to its end. The next minute tries again. The backup is $BACKUP."
    exit 2
  done
  say "NEXUS IS DOWN. $OLD did not start either. The backup is $BACKUP."
  exit 2
}
main "$@"
