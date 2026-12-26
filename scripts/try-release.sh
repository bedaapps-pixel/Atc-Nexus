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
# Outside, containers go by 64 digits as docker's do; in here they are app1, app2 and so on.
if [ -z "${INSIDE:-}" ]; then
  A=(); for i in "$@"; do ! [[ $i =~ ^0{40,}([0-9]+)$ && ${#i} = 64 ]] || i=app$((10#${BASH_REMATCH[1]})); A+=("$i"); done
  set -o pipefail
  INSIDE=1 "$0" "${A[@]}" | while IFS= read -r l; do ! [[ $l =~ ^app([0-9]+)$ ]] || printf -v l %064d "${BASH_REMATCH[1]}"; printf '%s\n' "$l"; done
  exit
fi
unset INSIDE
echo "$*" >>"$NOW/log"
was() { grep -qx "$1" "$NOW/bad" 2>/dev/null; }
V=${NEXUS_VERSION:-$(sed -n 's/^NEXUS_VERSION=//p' .env)}
# A restart of the server, in the middle of whatever this call belongs to.
if [ -s "$NOW/cut" ]; then
  LEFT=$(($(cat "$NOW/cut") - 1)); echo "$LEFT" >"$NOW/cut"
  if [ "$LEFT" -lt 1 ]; then rm "$NOW/cut"; : >"$NOW/was-cut"; [ "$V" = "" ] || true; kill -9 0; fi
fi
case "$*" in compose*) ! was "unreadable $(cat what)" || exit 1 ;; esac
case "$*" in
  "inspect "*$'\n'*) echo "no such object" >&2; exit 1 ;; # two names in one: there is more than one application
  "build "*) T=${*: -2:1}; T=${T#nexus:}; was "build $(cat what)" && exit 1; grep -qx "$T" "$NOW/images" || echo "$T" >>"$NOW/images" ;;
  "compose up"*" db") [ ! -e "$NOW/no-db" ] ;;
  "compose run"*" prepare") # the tables only: the application that answers stays
    if was "lock once"; then sed -i "/^lock once$/d" "$NOW/bad"; echo "psycopg.errors.LockNotAvailable: canceling statement due to lock timeout"; exit 1; fi
    if was "deadlock once"; then sed -i "/^deadlock once$/d" "$NOW/bad"; echo "psycopg.errors.DeadlockDetected: deadlock detected"; exit 1; fi
    ! was "tables $(cat what)" || echo 9 >"$NOW/tables" ;;
  "compose up -d app worker") # by restore.sh, after it stopped both
    if grep -q "^stuck" "$NOW/bad" && [ "$(wc -l <"$NOW/apps")" -gt 1 ]; then echo "cannot stop" >&2; : >"$NOW/apps"; exit 1; fi
    grep -q " $V$" "$NOW/apps" || { echo GAP >>"$NOW/log"; N=$(($(cat "$NOW/count") + 1)); echo "$N" >"$NOW/count"; echo "app$N $V" >"$NOW/apps"; }
    echo "$V" >"$NOW/worker" ;;
  "compose up"*" worker") echo "$V" >"$NOW/worker"; ! was "worker $(cat what)" ;;
  "compose up"*"--scale app="*)
    grep -qx "$V" "$NOW/images" || { echo "no image $V" >&2; exit 1; }
    was "liar $(cat what)" && exit 0 # says yes, and nothing new stands there
    [ "$(cat "$NOW/apps" "$NOW/stopped" | wc -l)" -lt "$(sed 's/.*--scale app=\([0-9]*\).*/\1/' <<<"$*")" ] || exit 0 # there are as many already
    # One that does not run counts as the second, and is started again in place of a new one.
    if [ -s "$NOW/stopped" ]; then cat "$NOW/stopped" >>"$NOW/apps"; : >"$NOW/stopped"; exit 0; fi
    N=$(($(cat "$NOW/count" 2>/dev/null || echo 0) + 1)); echo "$N" >"$NOW/count"
    echo "app$N $V" >>"$NOW/apps"
    if was "start $(cat what)"; then echo "app$(cat "$NOW/count")" >>"$NOW/unwell"; fi
    # Its --wait waits for every one of them.
    case "$*" in *--wait*) ! was "start $(cat what)" && [ ! -s "$NOW/leaving" ] || exit 1 ;; esac ;;
  "compose up"*)
    grep -qx "$V" "$NOW/images" || { echo "no image $V" >&2; exit 1; }
    was "tables $(cat what)" && echo 9 >"$NOW/tables"
    if was "liar $(cat what)"; then exit 0; fi # says yes, and the old containers stay
    ! grep -q "^stuck" "$NOW/bad" || [ "$(wc -l <"$NOW/apps")" -lt 2 ] || { echo "cannot remove" >&2; exit 1; }
    # In the place of what runs, unless that is the same: then it is left alone, also when it was told to leave.
    if grep -q " $V$" "$NOW/apps"; then grep -m1 " $V$" "$NOW/apps" >"$NOW/one"; mv "$NOW/one" "$NOW/apps"; else
      echo "GAP" >>"$NOW/log"
      N=$(($(cat "$NOW/count" 2>/dev/null || echo 0) + 1)); echo "$N" >"$NOW/count"
      echo "app$N $V" >"$NOW/apps"
    fi
    grep -xF -f <(cut -d' ' -f1 "$NOW/apps") "$NOW/leaving" >"$NOW/one"; mv "$NOW/one" "$NOW/leaving"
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
  "exec app"*"test -e /tmp/leaving")
    # Docker's own words about one that is just ending, where a program's words would come.
    if grep -qx "$2" "$NOW/unwell"; then echo "OCI runtime exec failed: exec failed: cannot exec in a stopped state: a b c"; exit 1; fi
    grep -qx "$2" "$NOW/leaving" ;;
  "restart app"*) sed -i "/^$2$/d" "$NOW/leaving" "$NOW/unwell" ;;
  "rm --force app"*" app"*) E=0; for i in "${@:3}"; do docker rm --force "$i" || E=1; done; exit $E ;;
  "stop "*|"rm "*) if was "$1 once"; then sed -i "/^$1 once$/d" "$NOW/bad"; exit 1; fi
    ! was "$1 never" || exit 1
    W=${*: -1}; ! was "stuck $W" || exit 1; grep "^$W " "$NOW/apps" >"$NOW/one" && { [ "$(wc -l <"$NOW/apps")" -gt 1 ] || echo "GAP" >>"$NOW/log"; }
    [ "$1" != stop ] || cat "$NOW/one" >>"$NOW/stopped"
    sed -i "/^$W /d" "$NOW/apps"; [ "$1" = stop ] || sed -i "/^$W /d" "$NOW/stopped"; sed -i "/^$W$/d" "$NOW/leaving"
    if [ "$1" = rm ] && was "full once"; then sed -i "/^full once$/d" "$NOW/bad"; mkdir .env.new; fi ;; # the disk is full from here on
  "inspect "*Health*" worker") echo healthy ;;
  "inspect "*Health*) grep -q "^${*: -1} " "$NOW/apps" || exit 1
    if grep -qx "${*: -1}" "$NOW/leaving" "$NOW/unwell" || { [ -s "$NOW/leaving" ] && was "fades $(sed -n "s/^${*: -1} //p" "$NOW/apps")"; }; then echo "unhealthy$(case "$*" in *RestartCount*) echo " 0" ;; esac)"; else case "$*" in *PortBindings*) echo "healthy $(cat "$NOW/ports")" ;; *RestartCount*) echo "healthy 0" ;; *) echo healthy ;; esac; fi ;;
  "inspect "*config-hash*) echo as-made ;;
  "inspect "*" worker") echo "nexus:$(cat "$NOW/worker")" ;;
  "inspect "*) grep -q "^${*: -1} " "$NOW/apps" || exit 1; echo "nexus:$(sed -n "s/^${*: -1} //p" "$NOW/apps")" ;;
  "compose exec"*) if was "count once"; then sed -i "/^count once$/d" "$NOW/bad"; echo "OCI runtime exec failed: 12 of 34"; exit 1; fi; cat "$NOW/tables" ;;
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
printf '#!/usr/bin/env bash\n[ ! -e "$NOW/no-backup" ] || exit 1\n[ ! -e "$NOW/empty-backup" ] || exit 0\necho backup >>"$NOW/log"\ncp "$NOW/tables" "$NOW/saved"\ncp "$NOW/entered" "$NOW/saved-entered"\necho /saved\n' >scripts/backup.sh
printf '#!/usr/bin/env bash\necho "restore $*" >>"$NOW/log"\ncp "$NOW/saved" "$NOW/tables"\ncp "$NOW/saved-entered" "$NOW/entered"\ndocker compose up -d app worker\n' >scripts/restore.sh
# The assistant is seen to beside the releases, and that it fails is nothing to them (its real work: try-assistant.sh).
printf '#!/usr/bin/env bash\necho seen >>"$NOW/assistant"\nexit 1\n' >scripts/assistant.sh
chmod +x scripts/*.sh
echo .env >.gitignore
push() { echo "$1" >what; git add -A; git commit --quiet -m "$1"; git push --quiet origin main main:live; git rev-parse --short=12 HEAD; }
A=$(push a)
git clone --quiet "$AWAY/origin" "$AWAY/server"
cd "$AWAY/server"
echo "NEXUS_SECRET_KEY=kept" >.env
echo monday >"$NOW/entered" # what people do in Nexus
echo 1 >"$NOW/tables"; : >"$NOW/images"; : >"$NOW/apps"; echo nothing >"$NOW/worker"
echo 0 >"$NOW/ports"; echo as-made >"$NOW/settings-app"; echo as-made >"$NOW/settings-db"; : >"$NOW/leaving"; : >"$NOW/unwell"; : >"$NOW/stopped"
# The version that answers. One that was told to leave does not.
runs_now() {
  local one; one=$(cut -d' ' -f1 "$NOW/apps")
  if [ "$(cut -d' ' -f2 "$NOW/apps")" = "$(cat "$NOW/worker")" ] && ! grep -qxF "$one" "$NOW/leaving"; then cat "$NOW/worker"; else echo "$(cat "$NOW/apps"), worker $(cat "$NOW/worker"), told to leave $(cat "$NOW/leaving")"; fi
}

serves() { cut -d' ' -f2 "$NOW/apps"; }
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
grep -q "lock_timeout=" "$NOW/log" || { echo "FAILED: a change of tables may wait without a limit"; exit 1; }
B=$(next b41); bad "deadlock once"; go; wants "a good release, and two changes wait for each other" 0 "$B" "Nexus runs $B"
B=$(next b5); bad "rm never"; go; wants "a good release, and the old one can never be taken away" 0 "$B" "Nexus runs $B"
[ -s "$NOW/stopped" ] || { echo "FAILED: nothing was left, so this proves nothing"; exit 1; }
B=$(next b6); bad; go; wants "the good release after it" 0 "$B" "Nexus runs $B"
if gap || [ -s "$NOW/stopped" ]; then echo "FAILED: what was left stood in its way"; exit 1; fi
B=$(next b7); bad "full once"; go
[ $CODE = 2 ] && grep -q "Nexus answers" "$NOW/out" && ! gap && [ "$(cut -d' ' -f2 "$NOW/apps")" != "" ] || { echo "FAILED: the disk was full after the old one was gone (exit $CODE)"; cat "$NOW/out" "$NOW/log"; exit 1; }
rmdir .env.new; go; wants "a full disk after the old one was gone, and then room again" 0 "$B" "Nexus runs $B"
[ ! -e .git/nexus-begun ] || { echo "FAILED: the release did not end"; exit 1; }
# Docker neither stops nor removes the old one. It has no visitors, so the new one is what runs, and the next one comes too.
B=$(next b8); bad "stuck $(cut -d' ' -f1 "$NOW/apps")" "tables b8"; go; wants_stuck() {
  [ "$CODE" = 0 ] && [ "$(tail -1 "$NOW/apps" | cut -d' ' -f2)" = "$1" ] && [ "$(cat "$NOW/worker")" = "$1" ] && [ "$(wc -l <"$NOW/apps")" = "$2" ] &&
    [ "$(wc -l <"$NOW/leaving")" = $(($2 - 1)) ] && ! grep -q "^restore" "$NOW/log" && ! gap ||
    { echo "FAILED: $3 (exit $CODE)"; cat "$NOW/out" "$NOW/log" "$NOW/apps" "$NOW/leaving"; exit 1; }
  echo "ok: $3"
}
wants_stuck "$B" 2 "a good release that changes the tables, and docker cannot end the old one"
# Until docker has let go of it nothing newer comes, whatever it is: good, or bad with a change of the tables.
for each in b9 b10; do
  next $each >/dev/null; { cut -d' ' -f1 "$NOW/apps" | sed 's/^/stuck /'; echo "start b10"; echo "tables b10"; } >"$NOW/bad"; go
  [ $CODE = 1 ] && grep -q "nothing is changed" "$NOW/out" && ! grep -qE "^(build|backup|restore|compose (up|run|stop))" "$NOW/log" && [ ! -e .git/nexus-tried ] && [ "$(sed -n 's/^NEXUS_VERSION=//p' .env)" = "$B" ] &&
    [ "$(tail -1 "$NOW/apps" | cut -d' ' -f2)" = "$B" ] && [ "$(wc -l <"$NOW/leaving")" = 1 ] || { echo "FAILED: something was begun beside one that docker cannot end (exit $CODE)"; cat "$NOW/out" "$NOW/log"; exit 1; }
done
echo "ok: nothing is begun beside one that docker cannot end"
B=$(next b11); bad; go; wants "the next minute, when docker can again" 0 "$B" "Nexus runs $B"
# A bad one that changed the tables, and docker does not take it away. What is entered meanwhile stays, also when it is gone.
C=$(next b12); bad "start b12" "tables b12" "stuck app$(($(cat "$NOW/count") + 1))"; go
[ $CODE = 1 ] && [ "$(cat "$NOW/worker")" = "$B" ] && [ "$(sed -n 's/^NEXUS_VERSION=//p' .env)" = "$B" ] && [ "$(git rev-parse --short=12 HEAD)" = "$B" ] && [ ! -e .git/nexus-begun ] && [ "$(cat .git/nexus-tried)" = "$C" ] && ! grep -q ^restore "$NOW/log" && ! gap ||
  { echo "FAILED: a bad one that docker does not take away (exit $CODE)"; cat "$NOW/out" "$NOW/log"; exit 1; }
echo tuesday >"$NOW/entered"; C=$(next b13); bad "start b13" "tables b13"; go; wants "a bad one, after a bad one that docker did not take away" 1 "$B" "$B is back"
[ "$(cat "$NOW/entered")" = tuesday ] || { echo "FAILED: what was entered meanwhile is gone"; exit 1; }
echo 1 >"$NOW/tables"
# Cut off when the old one was told to leave, and docker does not end that one: the new one is what people work with.
C=$(next b14); one=$(cut -d' ' -f1 "$NOW/apps"); echo "$one" >>"$NOW/leaving"; echo "app900 $C" >>"$NOW/apps"; echo "$C" >"$NOW/worker"; echo "$C" >>"$NOW/images"
echo "$C 1 1 /saved" >.git/nexus-begun; echo wednesday >"$NOW/entered"; next b15 >/dev/null; bad "start b15" "tables b15" "stuck $one"; go
[ $CODE = 1 ] && [ "$(sed -n 's/^NEXUS_VERSION=//p' .env)" = "$C" ] && [ ! -e .git/nexus-begun ] || { echo "FAILED: a good one that was cut off was not brought to its end (exit $CODE)"; cat "$NOW/out" "$NOW/log"; exit 1; }
B=$C; bad "start b15" "tables b15"; go; wants "a bad one, after a good one that was cut off" 1 "$B" "$B is back"
[ "$(cat "$NOW/entered")" = wednesday ] || { echo "FAILED: what was entered after the good one is gone"; exit 1; }
# Cut off, and what it left in the folder cannot be read by docker.
C=$(next b16); git fetch -q origin; git checkout -q "$C"; echo "$C 1 1 /saved" >.git/nexus-begun; next b17 >/dev/null; bad "unreadable b16"; B=$(git -C "$AWAY/work" rev-parse --short=12 HEAD); go; wants "files that docker cannot read, left by a cut" 0 "$B" "Nexus runs $B"
B=$(next b18); bad; go; wants "and then docker works again" 0 "$B" "Nexus runs $B"
# A bad one, and the worker of the one before does not come back either: that one answers, and is not backed up every minute.
C=$(next b19); bad "start b19" "worker b18"; : >"$NOW/all"
for _ in 1 2 3 4 5 6 7 8; do ./scripts/follow.sh >"$NOW/out" 2>&1 || true; cat "$NOW/log" >>"$NOW/all"; [ "$(serves)" = "$B" ] || { echo "FAILED: $B does not answer"; cat "$NOW/out"; exit 1; }; : >"$NOW/log"; done
[ "$(grep -cx backup "$NOW/all")" -le 4 ] && [ "$(grep -c "^build" "$NOW/all")" -le 4 ] || { echo "FAILED: $(grep -cx backup "$NOW/all") backups and $(grep -c "^build" "$NOW/all") builds for one version"; cat "$NOW/out"; exit 1; }
bad; go; wants "a bad one, and the worker of the one before comes back late" 1 "$B" "$B is back"
[ ! -e .git/nexus-begun ] && [ "$(cat .git/nexus-tried)" = "$C" ] || { echo "FAILED: that release did not end"; exit 1; }
# Cut off with the new one alone and its worker not well, and people work with it until there is room again.
C=$(next b20); go; wants "a good one after it" 0 "$C" "Nexus runs $C"
sed -i "s/^NEXUS_VERSION=.*/NEXUS_VERSION=$B/" .env; echo 0 >"$NOW/saved"; echo monday >"$NOW/saved-entered"; echo "$B" >"$NOW/worker"; echo "$C 1 0 /saved" >.git/nexus-begun
echo thursday >"$NOW/entered"; next b21 >/dev/null; bad "start b21" "tables b21"; go
[ "$(cat "$NOW/entered")" = thursday ] || { echo "FAILED: what was entered on the new one is gone"; cat "$NOW/out" "$NOW/log"; exit 1; }
echo "ok: what was entered on a new one that was cut off stays"
echo 1 >"$NOW/tables"; bad; rm -f .git/nexus-tried; B=$(next b22); go; wants "the good one after that" 0 "$B" "Nexus runs $B"
# Killed while git was changing the files.
echo new >"$AWAY/work/added"; B=$(next b23); : >.git/index.lock; echo half >what; echo ne >added; go; wants "files that git left half changed" 0 "$B" "Nexus runs $B"
echo new >"$AWAY/work/added-too"; B=$(next b231); echo ne >added-too; go; wants "a new file that git left, and no lock" 0 "$B" "Nexus runs $B"
[ "$(cat added added-too)" = "$(printf 'new\nnew')" ] || { echo "FAILED: half a file stayed"; exit 1; }
B=$(next b2311); : >.git/HEAD.lock; : >.git/refs/remotes/origin/live.lock; rm scripts/backup.sh; ./scripts/follow.sh >"$NOW/out" 2>&1 && [ "$(runs_now)" = "$B" ] || { echo "FAILED: locks that git left keep the next version out"; cat "$NOW/out"; exit 1; }
echo "ok: locks that git left, and a file that is missing"
# Cut off when nobody stood there, and the disk is full since.
next b2312 >/dev/null; : >"$NOW/apps"; echo "$B 1 1 /saved" >.git/nexus-begun; : >"$NOW/log"; NEXUS_ROOM_MB=999999999 ./scripts/follow.sh >"$NOW/out" 2>&1 || true
[ "$(runs_now)" = "$B" ] && ! grep -qE "^(build|backup|restore)" "$NOW/log" || { echo "FAILED: nobody answers for want of room"; cat "$NOW/out" "$NOW/log"; exit 1; }
[ ! -e .git/nexus-begun ] || { echo "FAILED: a backup from before is still named, and people work again"; exit 1; }
B=$(git -C "$AWAY/work" rev-parse --short=12 HEAD); go; wants "nobody stood there and the disk was full, and then there is room" 0 "$B" "Nexus runs $B"
# A bad one whose way back is not at its end, and after it one that cannot be built: neither is backed up every minute.
next b232 >/dev/null; bad "start b232" "worker b2312"; go; C=$(next b233); bad "build b233" "worker b2312"; : >"$NOW/all"
for _ in 1 2 3 4 5 6; do ./scripts/follow.sh >"$NOW/out" 2>&1 || true; cat "$NOW/log" >>"$NOW/all"; : >"$NOW/log"; done
[ "$(grep -cx backup "$NOW/all")" -le 2 ] && [ "$(serves)" = "$B" ] || { echo "FAILED: $(grep -cx backup "$NOW/all") backups for one that cannot be built"; cat "$NOW/out"; exit 1; }
bad; go; wants "one that cannot be built, and the worker of the one before comes back late" 1 "$B" "$B is back"
rm -f .git/nexus-tried
# A good one that was cut off, and docker does not take it away in the next minute: it is not held to be bad.
C=$(next b24); echo "app900 $C" >>"$NOW/apps"; echo "$C" >>"$NOW/images"; echo "$C 1 1 /saved" >.git/nexus-begun; bad "stuck app900"; go
[ $CODE = 1 ] && [ "$(serves | head -1)" = "$B" ] && [ ! -s .git/nexus-tried ] || { echo "FAILED: a good one that docker does not take away is held to be bad (exit $CODE)"; cat "$NOW/out" .git/nexus-tried; exit 1; }
B=$C; bad; ./scripts/follow.sh >"$NOW/out" 2>&1 && [ "$(runs_now)" = "$B" ] || { echo "FAILED: it did not come afterwards"; cat "$NOW/out"; exit 1; }
echo "ok: a good one that docker did not take away comes afterwards"
# Words of docker where the count of the tables would come.
C=$(next b25); echo friday >"$NOW/entered"; bad "start b25" "count once"; go; wants "words of docker in place of a count" 1 "$B" "$B is back"
if grep -q "^restore" "$NOW/log"; then echo "FAILED: the data was put back for some words of docker"; exit 1; fi
echo 1 >"$NOW/tables"
C=$(next c0); bad "fades $C"; go; wants "one that is well and then is not any more" 1 "$B" "$B is back"
[ "$(grep -nE '^exec app[0-9]+ rm -f /tmp/leaving$|^rm --force' "$NOW/log" | head -1 | grep -c leaving)" = 1 ] || { echo "FAILED: the old one had no visitors while the new one was taken away"; cat "$NOW/out" "$NOW/log"; exit 1; }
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
touch "$NOW/empty-backup"; go; wants "a backup that says nothing" 1 "$B" "nothing was changed"; rm "$NOW/empty-backup"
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
G=$(next g); bad; : >"$NOW/assistant"; follow; wants "the clock, with the version that puts it right" 0 "$G" "Nexus runs $G"
[ ! -s "$NOW/assistant" ] || { echo "FAILED: a release waited for the assistant"; exit 1; }
follow; [ $CODE = 0 ] && [ -s "$NOW/assistant" ] || { echo "FAILED: the clock did not see to the assistant, or fell with it"; exit 1; }
D=$G
bad "start d" "start c"; : >"$NOW/apps"; E=$(next e); bad "start e" "start g"; go
[ $CODE = 2 ] && [ -s .git/nexus-begun ] && grep -q "NEXUS IS DOWN" "$NOW/out" || { echo "FAILED: both versions are broken, and it did not say so"; cat "$NOW/out"; exit 1; }
echo "ok: both versions broken says that Nexus is down ($E, $D)"

# Cut off at every single call of docker, with a version that works and with one that does not and changes the tables.
# Afterwards the clock alone has to bring it to the end, and what stands in .env has to be what runs.
: >"$NOW/bad"; rm -f .git/nexus-*; ./scripts/release.sh >/dev/null 2>&1
GOOD=$E
# Each kind in a copy of its own of all that stands here, all four at the same time.
cut_off() {
  local kind=$1 n gaps=0
  mkdir "$AWAY/$1"; cp -a "$NOW" "$AWAY/origin" "$AWAY/work" "$AWAY/server" "$AWAY/$1/"
  NOW=$AWAY/$1/now; AWAY=$AWAY/$1
  git -C "$AWAY/work" remote set-url origin "$AWAY/origin"; git -C "$AWAY/server" remote set-url origin "$AWAY/origin"
  cd "$AWAY/server"
  n=0
  while :; do
    n=$((n + 1))
    V=$(next "$kind-$n"); : >"$NOW/bad"
    [ $kind = good ] || bad "tables bad-$n" "start bad-$n"
    echo "$n" >"$NOW/cut"; rm -f "$NOW/was-cut"; : >"$NOW/log"
    { setsid ./scripts/follow.sh >"$NOW/out" 2>&1; } 2>/dev/null || true
    [ -e "$NOW/was-cut" ] || break
    rm -f "$NOW/cut"
    echo "day $n" >"$NOW/entered" # the one before answers, and people work with it until the next minute
    # Cut off, and then it cannot be built any more: whichever of the two is there at the end has to answer.
    [ $kind != unbuilt ] || bad "build unbuilt-$n"
    # Cut off, and then a newer one is there, as good as the first: nothing that was left may speak against it.
    [ $kind != newer ] || V=$(next "newest-$n")
    for _ in 1 2 3 4 5; do ./scripts/follow.sh >>"$NOW/out" 2>&1 || true; done
    [ $kind != good ] && [ $kind != newer ] || GOOD=$V
    [ $kind != unbuilt ] || [ "$(sed -n 's/^NEXUS_VERSION=//p' .env)" != "$V" ] || GOOD=$V
    [ "$(runs_now)" = "$GOOD" ] && [ "$(sed -n 's/^NEXUS_VERSION=//p' .env)" = "$GOOD" ] && [ ! -e .git/nexus-begun ] && [ "$(cat "$NOW/entered")" = "day $n" ] &&
      { [ "$(cat "$NOW/tables")" = 1 ] || [ $kind = bad ]; } ||
      { echo "FAILED: cut off at call $n, kind of version: $kind: runs $(runs_now), wanted $GOOD"; cat "$NOW/out" .env; exit 1; }
    echo 1 >"$NOW/tables"
    if gap; then echo "FAILED: cut off at call $n, $kind: a moment when no application stood there"; cat "$NOW/out" "$NOW/log"; exit 1; fi
  done
  rm -f "$NOW/cut"
  [ $kind = bad ] || GOOD=$V
  echo "ok: cut off at each of $((n - 1)) places, kind of version: $kind"
}
for kind in good bad unbuilt newer; do (cut_off $kind) >"$AWAY/said-$kind" 2>&1 & done
wait
cat "$AWAY"/said-*
[ "$(cat "$AWAY"/said-* | grep -c "^ok: cut off")" = 4 ] || exit 1

# A disk that is full: nothing can be written, and the secrets stay.
cp .env "$AWAY/env"
if (trap '' XFSZ; ulimit -f 0; eval "$(sed -n '/^remember()/,/^}/p' scripts/release.sh)"; remember 0123456789ab) 2>/dev/null; then echo "FAILED: a full disk was not noticed"; exit 1; fi
cmp -s .env "$AWAY/env" || { echo "FAILED: a full disk took the secrets"; exit 1; }
# The same in the middle of a release that was cut off: git would leave these scripts empty.
if [ "$(eval "$(sed -n '/^files_of()/p' scripts/release.sh)"; free() { echo 199; }; files_of HEAD~1 && echo taken)" = taken ]; then echo "FAILED: files were taken out onto a full disk"; exit 1; fi
F=$(next room); NEXUS_ROOM_MB=999999999 ./scripts/follow.sh >"$NOW/out" 2>&1 && { echo "FAILED: released without room"; exit 1; }
grep -q "nothing was changed" "$NOW/out"; ./scripts/follow.sh >/dev/null 2>&1; [ "$(runs_now)" = "$F" ] || { echo "FAILED: not taken when there was room again"; exit 1; }
echo "ok: a full disk changes nothing, and the version comes when there is room"

# Which changes need the trial with real containers (try-gap.sh): all but those that surely cannot touch a release.
git clone --quiet "$AWAY/origin" "$AWAY/touches" 2>/dev/null
cd "$AWAY/touches"
cp "$HERE/touches-release.sh" scripts/; mkdir -p docs frontend/src backend/engine; echo 1 | tee docs/a.md frontend/src/a.tsx frontend/index.html backend/engine/a.py >b.txt; git add -A; git commit --quiet -m before
touches() { # yes or no, what is played, files
  local before said; before=$(git rev-parse HEAD); mkdir -p "$(dirname "$3")"
  for f in "${@:3}"; do echo more >>"$f"; done
  git add -A; git commit --quiet -m "$2"
  said=$(scripts/touches-release.sh "$before" | tail -1)
  [ "$said" = "$1" ] || { echo "FAILED: $2: said $said"; exit 1; }
}
touches no "papers, pages and the calculation" docs/a.md frontend/src/a.tsx frontend/index.html backend/engine/a.py
for f in compose.yaml compose.traefik.yaml Dockerfile .dockerignore .env.example .github/workflows/ci.yml scripts/release.sh scripts/try-gap.sh scripts/server/install.sh \
  backend/requirements.txt frontend/package-lock.json frontend/vite.config.ts backend/planning/models.py backend/planning/jobs.py backend/planning/migrations/0003_x.py backend/nexus/settings.py backend/planning/views.py "a new one ü.txt"; do touches yes "$f" "$f" docs/a.md; done
B=$(git rev-parse HEAD); git mv scripts/release.sh docs/release.sh; git commit --quiet -m moved
[ "$(scripts/touches-release.sh "$B" | tail -1)" = yes ] || { echo "FAILED: a script that was moved among the papers"; exit 1; }
for none in "" 0123456789012345678901234567890123456789; do
  [ "$(scripts/touches-release.sh "$none" 2>/dev/null | tail -1)" = yes ] || { echo "FAILED: nobody knows what changed, and it said no"; exit 1; }
done
echo "ok: what needs the trial with real containers"
