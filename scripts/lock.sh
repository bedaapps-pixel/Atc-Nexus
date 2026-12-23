# For a release and a restore. The version is the one in .env, whatever the shell of the person says: compose would
# believe the shell.
NAMED=$(sed -n 's/^NEXUS_VERSION=//p' .env 2>/dev/null || true)
[ -z "$NAMED" ] || export NEXUS_VERSION=$NAMED
# One at a time. Whoever is started by the one that holds it goes through.
if [ -z "${NEXUS_LOCKED:-}" ]; then
  exec 9>.git/nexus-release.lock
  flock -n 9 || { echo "A release or a restore is running." >&2; exit 1; }
  export NEXUS_LOCKED=1
fi
