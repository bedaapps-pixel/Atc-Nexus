#!/usr/bin/env bash
# Plays releases that go wrong, with a stand-in for docker: what release.sh says has to be what then runs.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
AWAY=$(mktemp -d)
trap 'rm -rf "$AWAY"' EXIT
umask 022
export NEXUS_VERSION=of-the-shell # whoever sits there may have one: .env says which version it is
export NEXUS_PAUSE=0
export TMPDIR=$AWAY NOW=$AWAY/now GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.invalid GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.invalid
mkdir "$NOW" "$AWAY/bin"

# The stand-in: images, what runs, the number of changes to the tables, and what went over the wire, each a file under $NOW.
cat >"$AWAY/bin/docker" <<'STUB'
#!/usr/bin/env bash
echo "$*" >>"$NOW/log"
was() { grep -qx "$1" "$NOW/bad" 2>/dev/null; }
V=${NEXUS_VERSION:-$(sed -n 's/^NEXUS_VERSION=//p' .env)}
# A restart of the server, in the middle of whatever this call belongs to.
if [ -s "$NOW/cut" ]; then
  LEFT=$(($(cat "$NOW/cut") - 1)); echo "$LEFT" >"$NOW/cut"
  if [ "$LEFT" -lt 1 ]; then rm "$NOW/cut"; : >"$NOW/was-cut"; [ "$V" = "" ] || true; kill -9 0; fi
fi
case "$*" in
  "inspect "*$'\n'*) echo "no such object" >&2; exit 1 ;; # two names in one: there is more than one application
  "build "*) T=${*: -2:1}; T=${T#nexus:}; was "build $(cat what)" && exit 1; grep -qx "$T" "$NOW/images" || echo "$T" >>"$NOW/images" ;;
  "compose up"*" db") [ ! -e "$NOW/no-db" ] ;;
  "compose run"*" prepare") # the tables only: the application that answers stays
    if was "lock once"; then sed -i "/^lock once$/d" "$NOW/bad"; echo "psycopg.errors.LockNotAvailable: canceling statement due to lock timeout"; exit 1; fi
    ! was "tables $(cat what)" || echo 9 >"$NOW/tables" ;;
  "compose up"*" worker") echo "$V" >"$NOW/worker"; ! was "worker $(cat what)" ;;
  "compose up"*"--scale app=2"*)
    grep -qx "$V" "$NOW/images" || { echo "no image $V" >&2; exit 1; }
    was "liar $(cat what)" && exit 0 # says yes, and nothing new stands there
    # One that does not run counts as the second, and is started again in place of a new one.
    if [ -s "$NOW/stopped" ]; then cat "$NOW/stopped" >>"$NOW/apps"; : >"$NOW/stopped"; exit 0; fi
    N=$(($(cat "$NOW/count" 2>/dev/null || echo 0) + 1)); echo "$N" >"$NOW/count"
    echo "app$N $V" >>"$NOW/apps"
    if was "start $(cat what)"; then echo "app$(cat "$NOW/count")" >>"$NOW/unwell"; exit 1; fi ;;
  "compose up"*)
    grep -qx "$V" "$NOW/images" || { echo "no image $V" >&2; exit 1; }
    was "tables $(cat what)" && echo 9 >"$NOW/tables"
    if was "liar $(cat what)"; then exit 0; fi # says yes, and the old containers stay
    # In the place of what runs, unless that is the same: then it is left alone, also when it was told to leave.
    if grep -q " $V$" "$NOW/apps"; then grep -m1 " $V$" "$NOW/apps" >"$NOW/one"; mv "$NOW/one" "$NOW/apps"; else
      echo "GAP" >>"$NOW/log"
      N=$(($(cat "$NOW/count" 2>/dev/null || echo 0) + 1)); echo "$N" >"$NOW/count"
      echo "app$N $V" >"$NOW/apps"
    fi
    echo "$V" >"$NOW/worker"
    if was "start $(cat what)"; then echo "app$(cat "$NOW/count")" >>"$NOW/unwell"; exit 1; fi ;;
  "compose ps -aq --status "*" app") cut -d' ' -f1 "$NOW/stopped" ;;
  "compose ps -aq app") cat "$NOW/apps" "$NOW/stopped" | cut -d' ' -f1 ;;
  "compose ps "*" app") cut -d' ' -f1 "$NOW/apps" ;;
  "compose ps "*) echo "${*: -1}" ;;
  "compose config --hash "*) echo "${*: -1} $(cat "$NOW/settings-${*: -1}")" ;;
  "compose rm "*) ;;
  "exec app"*"rm -f /tmp/leaving") sed -i "/^$2$/d" "$NOW/leaving"; echo "$2" >>"$NOW/unwell" ;;
  "exec app"*"touch /tmp/leaving") if was "exec once"; then sed -i "/^exec once$/d" "$NOW/bad"; exit 1; fi; echo "$2" >>"$NOW/leaving" ;;
  "exec app"*"test -e /tmp/leaving") grep -qx "$2" "$NOW/leaving" ;;
  "restart app"*) sed -i "/^$2$/d" "$NOW/leaving" "$NOW/unwell" ;;
  "stop "*|"rm "*) if was "$1 once"; then sed -i "/^$1 once$/d" "$NOW/bad"; exit 1; fi
    ! was "$1 never" || exit 1
    W=${*: -1}; grep "^$W " "$NOW/apps" >"$NOW/one" && { [ "$(wc -l <"$NOW/apps")" -gt 1 ] || echo "GAP" >>"$NOW/log"; }
    [ "$1" != stop ] || cat "$NOW/one" >>"$NOW/stopped"
    sed -i "/^$W /d" "$NOW/apps"; [ "$1" = stop ] || sed -i "/^$W /d" "$NOW/stopped"
    if [ "$1" = rm ] && was "full once"; then sed -i "/^full once$/d" "$NOW/bad"; mkdir .env.new; fi ;; # the disk is full from here on
  "inspect "*Health*) grep -q "^${*: -1} " "$NOW/apps" || exit 1
    if grep -qx "${*: -1}" "$NOW/leaving" "$NOW/unwell" || { [ -s "$NOW/leaving" ] && was "fades $(sed -n "s/^${*: -1} //p" "$NOW/apps")"; }; then echo "unhealthy"; else case "$*" in *PortBindings*) echo "healthy $(cat "$NOW/ports")" ;; *) echo healthy ;; esac; fi ;;
  "inspect "*config-hash*) echo as-made ;;
  "inspect "*" worker") echo "nexus:$(cat "$NOW/worker")" ;;
  "inspect "*) grep -q "^${*: -1} " "$NOW/apps" || exit 1; echo "nexus:$(sed -n "s/^${*: -1} //p" "$NOW/apps")" ;;
  "compose exec"*) cat "$NOW/tables" ;;
  "image ls"*) cat "$NOW/images" ;;
  "image rm"*) shift 2; for i in "$@"; do sed -i "/^${i#nexus:}$/d" "$NOW/images"; done ;;
esac
STUB
chmod +x "$AWAY/bin/docker"
export PATH=$AWAY/bin:$PATH

git init --quiet --bare -b main "$AWAY/origin"
git clone --quiet "$AWAY/origin" "$AWAY/work" 2>/dev/null
cd "$AWAY/work"
git checkout --quiet -B main
mkdir scripts
cp "$HERE/release.sh" "$HERE/follow.sh" "$HERE/lock.sh" scripts/
# Their real work is proved by try-backup.sh. Here it matters when they are called, and with what.
printf '#!/usr/bin/env bash\n[ ! -e "$NOW/no-backup" ] || exit 1\necho backup >>"$NOW/log"\ncp "$NOW/tables" "$NOW/saved"\necho /saved\n' >scripts/backup.sh
printf '#!/usr/bin/env bash\necho "restore $*" >>"$NOW/log"\ncp "$NOW/saved" "$NOW/tables"\ndocker compose up -d app worker\n' >scripts/restore.sh
chmod +x scripts/*.sh
echo .env >.gitignore
push() { echo "$1" >what; git add -A; git commit --quiet -m "$1"; git push --quiet origin main main:live; git rev-parse --short=12 HEAD; }
A=$(push a)
git clone --quiet "$AWAY/origin" "$AWAY/server"
cd "$AWAY/server"
echo "NEXUS_SECRET_KEY=kept" >.env
echo 1 >"$NOW/tables"; : >"$NOW/images"; : >"$NOW/apps"; echo nothing >"$NOW/worker"
echo 0 >"$NOW/ports"; echo as-made >"$NOW/settings-app"; echo as-made >"$NOW/settings-db"; : >"$NOW/leaving"; : >"$NOW/unwell"; : >"$NOW/stopped"
# The version that answers. One that was told to leave does not.
runs_now() {
  local one; one=$(cut -d' ' -f1 "$NOW/apps")
  if [ "$(cut -d' ' -f2 "$NOW/apps")" = "$(cat "$NOW/worker")" ] && ! grep -qxF "$one" "$NOW/leaving"; then cat "$NOW/worker"; else echo "$(cat "$NOW/apps"), worker $(cat "$NOW/worker"), told to leave $(cat "$NOW/leaving")"; fi
}

next() { (cd "$AWAY/work" && push "$1"); }
bad() { printf '%s\n' "$@" >"$NOW/bad"; }
go() { : >"$NOW/log"; CODE=0; ./scripts/release.sh >"$NOW/out" 2>&1 || CODE=$?; }
wants() { # what is played, exit code, version that runs, sentence
  local ok=1
  [ "$CODE" = "$2" ] && [ "$(runs_now)" = "$3" ] && [ "$(sed -n 's/^NEXUS_VERSION=//p' .env)" = "$3" ] || ok=0
  [ "$(git rev-parse --short=12 HEAD)" = "$3" ] && grep -q "$4" "$NOW/out" && grep -qx "NEXUS_SECRET_KEY=kept" .env || ok=0
  [ $ok = 1 ] || { echo "FAILED: $1 (exit $CODE, runs $(runs_now), wanted $3)"; cat "$NOW/out" "$NOW/log"; exit 1; }
  # The image keeps the rights of these files, and does not run as the one who took them out.
  [ "$(stat -c %a what)" = 644 ] && [ "$(stat -c %a .env)" = 600 ] || { echo "FAILED: $1: rights of the files"; exit 1; }
  echo "ok: $1"
}

bad; go; wants "the first release, with nothing before it" 0 "$A" "Nexus runs $A"
gap() { grep -qx GAP "$NOW/log"; } # there was a moment when no application stood there
B=$(next b); go; wants "a good release" 0 "$B" "Nexus runs $B"
if gap; then echo "FAILED: a good release left nobody to answer"; exit 1; fi
[ "$(grep -nE '^exec app[0-9]+ touch /tmp/leaving$|^stop ' "$NOW/log" | sed 's/.*\(touch\|stop\).*/\1/' | tr '\n' ' ')" = "touch stop " ] || { echo "FAILED: the old one was not told to leave before it was stopped"; exit 1; }
B=$(next b1); bad "stop once"; go; wants "a good release, and the old one cannot be stopped at first" 0 "$B" "Nexus runs $B"
B=$(next b2); bad "rm once"; go; wants "a good release, and the old one cannot be taken away at first" 0 "$B" "Nexus runs $B"
B=$(next b3); bad "exec once"; go; wants "a good release, and docker is busy when the old one is told to leave" 0 "$B" "Nexus runs $B"
B=$(next b4); bad "lock once"; go; wants "a good release, and a table is in use when it changes" 0 "$B" "Nexus runs $B"
B=$(next b5); bad "rm never"; go; wants "a good release, and the old one can never be taken away" 0 "$B" "Nexus runs $B"
[ -s "$NOW/stopped" ] || { echo "FAILED: nothing was left, so this proves nothing"; exit 1; }
B=$(next b6); bad; go; wants "the good release after it" 0 "$B" "Nexus runs $B"
if gap || [ -s "$NOW/stopped" ]; then echo "FAILED: what was left stood in its way"; exit 1; fi
B=$(next b7); bad "full once"; go
[ $CODE = 2 ] && grep -q "Nexus answers" "$NOW/out" && ! gap && [ "$(cut -d' ' -f2 "$NOW/apps")" != "" ] || { echo "FAILED: the disk was full after the old one was gone (exit $CODE)"; cat "$NOW/out" "$NOW/log"; exit 1; }
rmdir .env.new; go; wants "a full disk after the old one was gone, and then room again" 0 "$B" "Nexus runs $B"
C=$(next c0); bad "fades $C"; go; wants "one that is well and then is not any more" 1 "$B" "$B is back"
grep -qx backup "$NOW/log" || { echo "FAILED: no backup before a release"; exit 1; }
grep -q -- "--no-recreate.* db$" "$NOW/log" || { echo "FAILED: the database was replaced before it was backed up"; exit 1; }
C=$(next c); bad "start c"; go; wants "a version that does not start" 1 "$B" "$B is back"
if gap; then echo "FAILED: a bad version took the good one away before it was well"; exit 1; fi
bad "worker c"; go; wants "one whose worker does not start" 1 "$B" "$B is back"
if gap; then echo "FAILED: a bad worker took the application away"; exit 1; fi
if grep -q "^restore" "$NOW/log"; then echo "FAILED: the data was put back without need"; exit 1; fi
bad "start c" "tables c"; go; wants "one that changed the tables and does not start" 1 "$B" "$B is back"
[ "$(cat "$NOW/tables")" = 1 ] && grep -q "^restore /saved --yes" "$NOW/log" || { echo "FAILED: the tables of $C stayed"; exit 1; }
bad "liar c"; go; wants "one where the old containers go on running" 1 "$B" "$B is back"
bad "build c"; go; wants "one that cannot be built" 1 "$B" "Nothing was changed"
bad; touch "$NOW/no-backup"; go; wants "a backup that fails" 1 "$B" "nothing was changed"; rm "$NOW/no-backup"
touch "$NOW/no-db"; go; wants "a database that does not start" 1 "$B" "nothing was changed"; rm "$NOW/no-db"
touch left && chmod a-w . && echo b2 >what; go; chmod u+w .; git checkout --quiet what
if [ "$(id -u)" != 0 ]; then wants "files that cannot be taken out" 1 "$B" "Nothing was changed"; fi
bad; go; wants "the same version, put right" 0 "$C" "Nexus runs $C"
echo changed >"$NOW/settings-app"; D=$(next d0); go; wants "other settings of the application, in the place of the old one" 0 "$D" "Nexus runs $D"
gap || { echo "FAILED: two applications with different settings stood side by side"; exit 1; }; echo as-made >"$NOW/settings-app"
echo changed >"$NOW/settings-db"; D=$(next d00); go; wants "other settings of the database" 0 "$D" "Nexus runs $D"
gap || { echo "FAILED: the database was not brought to its new settings"; exit 1; }; echo as-made >"$NOW/settings-db"
echo 1 >"$NOW/ports"; C=$(next d1); go; wants "a port of this computer, that only one can have" 0 "$C" "Nexus runs $C"
gap || { echo "FAILED: two applications wanted one port"; exit 1; }; echo 0 >"$NOW/ports"
D=$(next d); go; wants "one more" 0 "$D" "Nexus runs $D"
# What a release that was cut off can leave: the only application was told to leave, and nothing newer can be built.
cut -d' ' -f1 "$NOW/apps" >>"$NOW/leaving"; echo "$D 1 1 /saved" >.git/nexus-begun; E=$(next e0); bad "build e0"; go
wants "the only one was told to leave, and nothing newer can be built" 1 "$D" "$D is back"; bad
[ "$(sort "$NOW/images")" = "$(printf '%s\n' "$C" "$D" | sort)" ] || { echo "FAILED: old images stay: $(cat "$NOW/images")"; exit 1; }
# The clock: it brings a new version, leaves the one that runs alone, and does not try a bad one twice.
follow() { : >"$NOW/log"; : >"$NOW/out"; CODE=0; ./scripts/follow.sh >"$NOW/out" 2>&1 || CODE=$?; }
bad; follow; [ $CODE = 0 ] && [ ! -s "$NOW/log" ] || { echo "FAILED: the clock released what runs already"; exit 1; }
(cd "$AWAY/work" && echo unchecked >what && git commit --quiet -am unchecked && git push --quiet origin main)
follow; [ $CODE = 0 ] && [ ! -s "$NOW/log" ] || { echo "FAILED: the clock took a version whose checks have not passed"; exit 1; }
F=$(next f); bad "start f"; follow; wants "the clock, with a bad version" 1 "$D" "$D is back"
follow; [ $CODE = 0 ] && [ ! -s "$NOW/log" ] || { echo "FAILED: the clock tried the bad version again"; exit 1; }
G=$(next g); bad; follow; wants "the clock, with the version that puts it right" 0 "$G" "Nexus runs $G"
D=$G
bad "start d" "start c"; : >"$NOW/apps"; E=$(next e); bad "start e" "start g"; go
[ $CODE = 2 ] && [ -s .git/nexus-begun ] && grep -q "NEXUS IS DOWN" "$NOW/out" || { echo "FAILED: both versions are broken, and it did not say so"; cat "$NOW/out"; exit 1; }
echo "ok: both versions broken says that Nexus is down ($E, $D)"

# Cut off at every single call of docker, with a version that works and with one that does not and changes the tables.
# Afterwards the clock alone has to bring it to the end, and what stands in .env has to be what runs.
: >"$NOW/bad"; rm -f .git/nexus-*; ./scripts/release.sh >/dev/null 2>&1
GOOD=$E
for kind in good bad unbuilt newer; do
  n=0
  while :; do
    n=$((n + 1))
    V=$(next "$kind-$n"); : >"$NOW/bad"
    [ $kind = good ] || bad "tables bad-$n" "start bad-$n"
    echo "$n" >"$NOW/cut"; rm -f "$NOW/was-cut"; : >"$NOW/log"
    { setsid ./scripts/follow.sh >"$NOW/out" 2>&1; } 2>/dev/null || true
    [ -e "$NOW/was-cut" ] || break
    rm -f "$NOW/cut"
    # Cut off, and then it cannot be built any more: whichever of the two is there at the end has to answer.
    [ $kind != unbuilt ] || bad "build unbuilt-$n"
    # Cut off, and then a newer one is there, as good as the first: nothing that was left may speak against it.
    [ $kind != newer ] || V=$(next "newest-$n")
    for _ in 1 2 3 4 5; do ./scripts/follow.sh >>"$NOW/out" 2>&1 || true; done
    [ $kind != good ] && [ $kind != newer ] || GOOD=$V
    [ $kind != unbuilt ] || [ "$(sed -n 's/^NEXUS_VERSION=//p' .env)" != "$V" ] || GOOD=$V
    [ "$(runs_now)" = "$GOOD" ] && [ "$(sed -n 's/^NEXUS_VERSION=//p' .env)" = "$GOOD" ] && [ ! -e .git/nexus-begun ] && [ "$(cat "$NOW/tables")" = 1 ] ||
      { echo "FAILED: cut off at call $n of kind of version: $kind: runs $(runs_now), wanted $GOOD"; cat "$NOW/out" .env; exit 1; }
  done
  rm -f "$NOW/cut"
  [ $kind = bad ] || GOOD=$V
  echo "ok: cut off at each of $((n - 1)) places, kind of version: $kind"
done

# A disk that is full: nothing can be written, and the secrets stay.
cp .env "$AWAY/env"
if (trap '' XFSZ; ulimit -f 0; eval "$(sed -n '/^remember()/,/^}/p' scripts/release.sh)"; remember 0123456789ab) 2>/dev/null; then echo "FAILED: a full disk was not noticed"; exit 1; fi
cmp -s .env "$AWAY/env" || { echo "FAILED: a full disk took the secrets"; exit 1; }
F=$(next room); NEXUS_ROOM_MB=999999999 ./scripts/follow.sh >"$NOW/out" 2>&1 && { echo "FAILED: released without room"; exit 1; }
grep -q "nothing was changed" "$NOW/out"; ./scripts/follow.sh >/dev/null 2>&1; [ "$(runs_now)" = "$F" ] || { echo "FAILED: not taken when there was room again"; exit 1; }
echo "ok: a full disk changes nothing, and the version comes when there is room"
