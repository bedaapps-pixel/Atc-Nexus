# T035 · A release may be cut off anywhere
After: T034. Piece: 1. Found by: `check-1-pages.md` D1, D2, D3.

## Why
A restart in the middle left Nexus down, and nothing tried again. A full disk could take the secrets. The database could be replaced before it was backed up.

## Done when
- Cut off at every call of docker, with a good and a bad version: the clock alone brings it to the end, and `.env` names what runs.
- A full disk changes nothing.
- The database is backed up as it stands.

## Test
`scripts/try-release.sh`

## Built
Before: the two readers saw all three on real Docker. After: a release is cut off at each of its calls of docker, ten with a good version and eleven with one that is broken and changes the tables; each time the clock alone ends it with the version that `.env` names.

What runs is now written down only when it was seen to work, a release that has begun leaves a note with its backup, and a release that cannot end three times is taken back. There is a look at the room on the disk before anything is touched. The secrets are kept, locked, beside each backup. A restore and a release cannot run at once.
