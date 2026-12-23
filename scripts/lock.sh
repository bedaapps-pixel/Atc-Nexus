# One at a time: a release, a restore. Whoever is started by the one that holds it goes through.
if [ -z "${NEXUS_LOCKED:-}" ]; then
  exec 9>.git/nexus-release.lock
  flock -n 9 || { echo "A release or a restore is running." >&2; exit 1; }
  export NEXUS_LOCKED=1
fi
