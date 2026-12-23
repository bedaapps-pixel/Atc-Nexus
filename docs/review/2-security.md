# Review 2: security

Second look at the repairs, on my copy at http://localhost:8022, commit 430313a (was 35da1c1).
Tests green first: backend 193 passed, frontend 67 passed, hadi-check clean, `scripts/try-limits.sh` 11 ok in 9 s.
Requests sent straight to the server. Subject: round 1 security 1-3, general 1, 11, 13, 15; T043, T045.

## Round 1 findings, done again

| Finding (round 1) | What I did | What came out | Repaired |
|---|---|---|---|
| Sec 1 / gen 13 (list): malformed input gives 500, not 400 | NUL and lone surrogate in name/password, `?kind=a%00b`, `?revision=%00`, `?upload=%00`, `months=Infinity/1e400/NaN/[[[1]]]`, nested JSON 1,000 deep, half a JSON object | Each is a clean 400/400-shaped (or "months is 1..12"); no 500, no stack. Removing `readable()` brings the 500/UnicodeEncodeError back and `test_t043_what_cannot_be_read_is_refused` fails | yes |
| Sec 2 / gen 11 (list): a reader is sent the unpublished upload through /api/data | ann uploads (not published); rita reads /api/data | rita: `upload: null`, only the published plan; `/api/findings?upload=` -> 403. Removing the `if may_publish` guard fails `test_t045_whose_upload...` | yes |
| Sec 3 (list): a wrong-password flood from one address locks out the right password too | 30 wrong names from 127.0.0.1, then ann with her real password; a repeat guesser again | ann gets in; the repeat guesser is slowed (`wait`). Removing the `own` guard in `let_try` 429s ann and fails `test_t043_wrong_passwords_of_others_lock_nobody_out` | yes (see L1) |
| Gen 1 (STOP): nobody can fill/stop the server with a huge body | 400 MB multipart as nobody to /api/uploads, memory and /tmp watched; `try-limits.sh` on the container | 401 after ~7 MB went out; peak app memory 134/768 MB; /tmp empty; an allowed 5x31 MB upload still goes through. The process was not killed | yes |
| Gen 15 (list): a restore/release starts the shell's version, not .env's | `. security.env` (NEXUS_VERSION=430313a) then `scripts/try-release.sh` | All 16 scenes pass (round 1 died at scene 4 "NEXUS IS DOWN"). `lock.sh` now reads NEXUS_VERSION from .env over the shell | yes |

Also checked, unchanged by the repairs: every write still asks the form token (CSRF middleware gone, `@csrf_protect` is per view in `call()`, 8 endpoints enforce it); records are batch-scoped by number; a reader still reads materials and exports Excel but is 403 on upload/publish/use/withdraw; `ANN`/`Ann`/`aNN` are one account for the door and for the wrong-try count (T045); the same files with an earlier day are accepted and put a wrong day right, different files with an earlier day are refused (T045); 500s still return `{"code":"fault"}` with NEXUS_DEBUG=1.

## New findings

1. **list.** The app's own sign-in limit no longer bounds guessing many *different* names from one address: 61 fresh names from 127.0.0.1 were all accepted (each a "wrong", each writing a SignInTry row), none slowed. A single name is still capped at 5, so this is weaker than round 1's 20-per-address cap only for name-spraying. T043's own "done when" ("guessing many names from one address is still slowed") holds only behind Traefik's 1/s limit (`compose.traefik.yaml`), which is not in this trial and is openly flagged as open in `release.md`. Low: few accounts, enumeration still uniform, each try is one small row. See it: POST /api/sign-in with 60 distinct names. Stage: the sign-in rule.
2. **list.** The pre-read size gate (`call()`'s `most`) reads `CONTENT_LENGTH`; a request that omits it (chunked) slips past the 413. The upload write path is reachable only by an authenticated publisher and is bounded by tmpfs `/tmp:size=200m`, the one-upload lock, CSRF and Django's 128 KB form cap, so no unauthenticated stop. Defence-in-depth only. See it: chunked POST, no Content-Length. Stage: the door.
3. **list (repo / for the owner).** What the repository gives away is left to the owner and is true as stated: a real material code stays in git history (T048 "left open", needs his yes to rewrite) and `compare.md` holds plant counts (gen 16). Private repo; not changed this round.

## Not repaired — are the reasons true?
README lists no security item as "not repaired"; all three round-1 security list items were taken into T043/T045 and hold. The deferred repo-leak (above) is the owner's to decide and need not wait on code.

## Not seen
- Traefik's buffering, its sign-in rate limit and `readTimeout`: no proxy here (NEXUS_PROXIES=0, HTTP). The `compose.traefik.yaml` lines are read, not seen; the build log says they were run once by hand behind a Traefik 3.6.
- A flood from many addresses at once: stopped by neither Nexus nor the Traefik lines (openly stated in `release.md`).
- Live HTTPS: secure cookies, HSTS, the CSP header under TLS. Read, not seen.
- The backup key kept off the server: no server here.

## For the others
- CODE: the "going back" retention (`clean_up` keeps active + the plan before it); I confirmed the plan in use and its predecessor survive, but the deeper round-1 code findings (3/4) are piece-2 and out of my scope.
- USE: a reader can still export the Excel file; the spec wants export "by grant", openly deferred to piece 4.

## Verdict
ok. The repairs hold; no stops this round.
