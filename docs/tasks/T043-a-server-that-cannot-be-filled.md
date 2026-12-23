# T043 · A server that nobody can fill or stop from outside
After: T041. Piece: 1. Effect: heavy. Found by: review 1, general 1, 13 and 15; security 1 and 3; code, for the others.

## Rules
P1, P10, page 21 of the specification.

## Done when
- A request larger than its address may take is refused before it is read: small everywhere, five files of 32 MB only for uploads, and for uploads only after it is known who sends them and that they may.
- After any number of refused or cut requests `/tmp` is empty again, and an allowed upload of five files of 31 MB goes through.
- Forty requests that send nothing do not keep others waiting for more than a few seconds, or it is written what the proxy does about it and what stays open.
- A zero character, half a letter, `Infinity`, lists a thousand deep, more than twenty files: a refusal in the shape of the others, never a 500 or an HTML page.
- Wrong passwords from one address do not lock out somebody else there who types the right one, and guessing many names from one address is still slowed.
- A restore and a release start the version named in `.env`, whatever stands in the shell.

## Test
Server tests for each refusal; a scene in `scripts/` on the real container for the large request; `try-release.sh` with `NEXUS_VERSION` set in the shell.

## Built
23 December 2026, on real containers, straight at the application and once by hand behind a Traefik 3.6. `backend/tests/test_limits.py`: 17 tests, of which 11 fail on the version before.

| | Before | After |
|---|---|---|
| 1,000 MB from nobody, with a form cookie | Taken in; a process of the application killed; a file of 653 MB stayed in `/tmp` | 401 after 3 to 8 MB had gone out (what was on its way), elsewhere 413. `/tmp` empty |
| Five files of 31 MB | Taken, with 720 of 768 MB in use at the highest | Taken in 3 s, 360 MB at the highest, 402 MB after four of them and 320 other requests |
| No room in `/tmp` in the middle of a file | Half of it stayed there | Empty, and “Try again” (500). Empty too after uploads that were cut off |
| An upload cut after four whole files of five | Became an upload of four, and nobody was told | Refused |
| Forty that send nothing | Others waited up to 40 s | 0.0 s, six runs of six; also forty that stop in the head or in the body |
| 200 that stop in the body, through Traefik | 59 s | 0.0 s: Traefik takes the small requests in whole first |
| Zero character, half a letter, `Infinity`, lists 1,000 and 120,000 deep, 21 files, no form at all | 500, or a page of HTML | 400 in the usual shape |
| Thirty wrong names from one address, then the right password of somebody else there | 429 | In. After twenty each name has one try there, no longer five. Through Traefik 150 guesses in a row: 25 reached Nexus, then one a second |
| `NEXUS_VERSION` set in the shell | “NEXUS IS DOWN” at the fourth scene of `try-release.sh` | All 16 pass, now always with one set; `try-backup.sh` restores with a wrong one set |

`scripts/try-limits.sh` plays the first five on the real container in 11 s and is in the checks. What it took: the form token is asked for in `web.call`, after who and how much, because Django's middleware read the whole request first; files go to the database one at a time and as bytes; a connection to the database is not kept, because it keeps the room of the largest file it sent; 2 × 45 threads.

Open: more than 90 requests that stop half way, sent past Traefik (from the server itself, nobody else reaches the port), still hold Nexus up. A flood from many addresses is stopped by nobody. While one address floods the sign-in, others there share its one try a second. On the plant's own Traefik: not tried.
