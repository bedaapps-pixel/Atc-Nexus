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
