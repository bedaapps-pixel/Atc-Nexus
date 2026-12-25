#!/usr/bin/env bash
# Says whether what changed since COMMIT can touch the server or the way a version comes to it: `yes` or `no` on the
# last line, and the files before it. Then scripts/try-gap.sh has to be played (.github/workflows/ci.yml).
#   scripts/touches-release.sh COMMIT
# Named here is only what does not change how a version is built, started, watched or replaced; that it starts at all is
# seen by try.sh and try-back.sh before every release. Everything else counts, also a file that nobody thought of, and also
# when git cannot say what changed.
set -euo pipefail
cd "$(dirname "$0")/.."
FILES=$(mktemp)
trap 'rm -f "$FILES"' EXIT
if ! git diff --name-only --no-renames -z "${1:-}^{commit}" HEAD -- >"$FILES"; then echo "It is not known what changed."; echo yes; exit; fi
SAYS=no
while IFS= read -r -d '' f; do
  case "$f" in
    docs/* | README.md) ;;                                              # papers
    .github/hadi-gate.json | .github/hadi-gate.mjs) ;;                  # the gates of the method
    frontend/src/* | frontend/public/* | frontend/index.html) ;;        # the pages, not how they are built
    frontend/e2e/* | frontend/playwright.config.ts | frontend/eslint.config.js) ;;
    backend/tests/* | backend/tools/* | backend/engine/*) ;;            # tests, made-up files, the calculation
    backend/planning/excel.py) ;;
    *) printf '%s\n' "$f"; SAYS=yes ;;
  esac
done <"$FILES"
echo $SAYS
