# T032 · The release tells the truth, and the way back is real
After: T031. Piece: 1. Found by: the review (T019).

## Why
A release could say that the new version runs while the old one did, had no backup when Nexus was down, and filled the disk. After a restore an old program could start.

## Done when
- Each of these is played with a stand-in for docker and ends as it should.

## Test
`scripts/try-release.sh`

## Built
Before: with the old script the first release ended in “no image”, and none of the others could be played. After: eleven releases that go well or badly are played with a stand-in for docker, and each ends with the version that the script names: does not start, changed the tables, old containers go on, cannot be built, no backup, no database, both versions broken.

The way back after a change of the tables restores the backup made a moment before; what Nexus held is backed up first. Not played: files that git cannot take out, which needs an account other than root (it is in the script and runs in CI).
