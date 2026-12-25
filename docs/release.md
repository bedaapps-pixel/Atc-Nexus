# The server, publishing, backup, the way back

The owner said yes to piece 1 on 24 December 2026, 07:06: “انشر نكسوس”.

## How a version comes to the server

1. A merge into `main` starts the checks (`.github/workflows/ci.yml`).
2. When all have passed, the branch `live` moves to that commit.
3. The server looks at `live` every minute (`scripts/follow.sh`). A new one is built, the data is backed up, the version is started, and both the application and the worker have to say that they are well (`scripts/release.sh`).
   Nobody is left without an answer meanwhile: the new application starts beside the old one, and only when it is well the old one is taken out, half a minute later. For that time both answer, the old one on the new tables too. **So a column or a table that a version stops using is taken out one release later, and a new column that must be filled has its value in the database (`db_default`).** Each browser stays with the one that gave it its page (the cookie `nexus_at`, which holds nothing about the person). What it had begun it brings to an end, up to 55 seconds of it. The old way, in the place of the old one and with a few seconds without an answer, is taken by itself when the settings of the application or the database in the `compose` files changed with the version, when the old one is not well itself, and to put data back. The release that brought this in, on 24 December 2026, was still made by the script before it: it had its few seconds once more.
4. When it is not well, the old one goes on answering, as it did all the time. (Where the settings changed, see 3, it was already taken away, and nobody answers until it is back: about half a minute for a version that ends at once, some minutes for one that hangs.) When the tables had changed, the version before it comes back by itself with the data of a moment before, and for that Nexus stops for a moment. What somebody published while the bad one was tried, a few minutes, is then not in Nexus any more, but in the backup that `restore.sh` makes first; the journal of `nexus-follow` names it. A release that was cut off, by a restart of the server for example, begins with a backup of its own as long as one of the two answers, so what was entered since stays; the tables may then stay as the bad version made them, and the version before it works on them, as in 3. The bad one is not tried again; a newer one is.
5. The check `live` on GitHub is green only when the site answers with the new version.

**So since 24 December 2026, about 12:08 UTC:** the new Nexus (`bf087cd`) answers at the address and the server follows `live`, so every merge into `main` comes to the site by itself, papers too. The first one that did (`e6ca59e`, 14:01 UTC) was followed on the server to its end: it answered 4 min 40 s after the merge. For 4 seconds of it nobody answered, and for 7 the old Nexus did; since then the application is no longer replaced but relieved, see 3. The old Nexus still runs beside it, without the address. The variable `NEXUS_DOMAIN` is set in the repository since the same day, so the check `live` asks the site.

**A merge into `main` is the release.** The owner decided on 24 December 2026 that a finished piece is published without waiting for him, under the conditions in `hadi.md`; the owner may look at the live site when they like. Every check comes before the merge. After it only the release itself is followed: it ended, the site answers with the new version, and there is one to go back to. This is a rule and not a lock: GitHub does not offer protected branches for a private repository on the present plan, so whoever may write to the repository could also move `live`. Who may: the owner, and the sessions he gave the repository to.

A release may be cut off anywhere, by a restart or a full disk. A note stands in `.git/nexus-begun` until it is done, and the next minute goes on from there; after the third try the version before comes back.

**The version before must run on the tables of the new one,** because a revert leaves them as they are. So a release only adds: no table or column is taken away or emptied, a new column has its default in the database, and no new tie is held there that the version before does not know. `scripts/try-back.sh` proves it in the job `release`, with the image of `live` and the new one on one database.

Nothing reaches into the server: it asks, with a key that can only read this one repository. The plan spoke of a key that starts the release from outside; this does the same without a door.

## The gates before a merge

From the day `.github/hadi-gate.mjs` (Hadi 0.16.0) is on `main`, every change to the code belongs to a piece of work in `docs/line/`, and the check `hadi-gate` says on its pull request what is still missing: a station that is open, a task that was not reviewed, code that changed after its review, or a yes of the owner for one of the five things that wait for it. Papers alone (`docs/`, `.md`) pass without a piece, except an agreed rule in `system.md` that changed. How each step is told: `gates.md` of Hadi's skill, and the first lines of the file itself.

- **Merge with `node .github/hadi-gate.mjs merge <number>` and in no other way.** It judges once more, looks at every other check on that very version, and only then merges. It cannot know whether the change was opened and tried in a temporary copy, nor whether the release ended well: whoever merges sees to both. It looks only at the checks that ran: `ci.yml` runs on `main` and on branches named `claude/…`, so work stands on such a branch, and `calculation-and-server`, `pages`, `whole` and `release` have to be there and green. `gap`, the releases with real containers, is there and green when the change can touch the server or a release, and skipped otherwise: `scripts/touches-release.sh origin/main` says which, and names the files. It begins only when `pages` has ended, so look for it. On `main` the change is held against `live`, not against the commit before it, so a trial that failed there or never ran is asked for again by the next change; and `live` moves only when `gap` is green or was rightly skipped.
- **It is no lock.** GitHub offers none here, as said above. The merge button and a direct push to `main` still work, and `live` still moves when the checks of `ci.yml` pass, since it does not ask `hadi-gate`. The run on `main` then turns red and says what went past, after the fact.
- The owner's yes counts from the GitHub name in `.github/hadi-gate.json`, `muhamedbeda10-sudo`, written by hand on the pull request. For a cost or a changed calculation his yes in the conversation is enough, noted with `agree` in his own words.
- **To go back a version** a plain revert is refused, because it also takes away the log of the piece it undoes. On a new branch named `claude/…`: `git revert --no-commit COMMIT`, then `git checkout origin/main -- docs/line`, and the same for `docs/checks` and `docs/asks.md` where they exist. Then `node .github/hadi-gate.mjs new "…" --way short --fault L…` with the number of the piece that is undone, `start 6`, commit, and stations 6 to 8 as for any short change. When the site is down and there is no time for it, the revert goes to `main` as before: `live` takes it, only the run of `hadi-gate` is red.
- **What it does not see:** data deleted or permissions changed in a Django migration, since it reads only `.sql` files for that. Whoever writes such a migration says it with `decide delete` or `decide permission`.
- To take the gates out again: a short piece that removes `.github/hadi-gate.mjs`, `.github/hadi-gate.json` and `.github/workflows/hadi-gate.yml`, with `decide permission "hadi-gate taken out"` and the owner's yes by hand.
- The merge that brings the gates in is an ordinary one, squashed into one commit: `merge` works from the next pull request on.

## Installing it, once

On the server, as root, in a folder of its own. The Nexus before this one in `/opt/atc-nexus` is only read: nothing in it is pulled, stopped, changed or removed.

1. `ssh-keygen -t ed25519 -N '' -f /root/.ssh/nexus_read -C 'nexus: reads its repository'`. The **public** part goes to the repository, Settings, Deploy keys, without write access. The private part never leaves the server.
2. `GIT_SSH_COMMAND='ssh -i /root/.ssh/nexus_read -o IdentitiesOnly=yes' git clone -b live git@github.com:bedaapps-pixel/Atc-Nexus.git /opt/nexus`, then `git -C /opt/nexus config core.sshCommand 'ssh -i /root/.ssh/nexus_read -o IdentitiesOnly=yes'`. The branch `live` is there after the first merge into `main` has passed its checks.
3. A backup of the old one, with its own `scripts/backup.sh`.
4. In `/opt/nexus`: `scripts/server/first-day.sh beside`. Makes the settings and the backup key, starts the first version where only the server reaches it (`127.0.0.1:8010`), and takes over the owner's account with the password it has. Nobody sees it.
5. `scripts/server/first-day.sh plan`. The files of the plan that the old one uses, uploaded and published by an account of its own, `setup`, which is closed again. Prints the figures.
6. `scripts/server/first-day.sh switch`. The new one takes the address, gives it back once, and takes it again. At each step the site itself is asked who answers. When something does not, the old one stays.
7. `scripts/server/first-day.sh look`. Signs in at the address, opens the materials and their Excel, and prints the figures again.
8. `scripts/server/install.sh`: the two clocks, for new versions and for the backup of the night. `--take-away` removes them.
9. In the repository, the variable `NEXUS_DOMAIN`, so that the check `live` asks the site. Without it that check is green when the version was sent.

Steps 4 to 7 were played once on another machine, on 24 December: the old Nexus as it stands on `main` before the merge, with the plant's files of 16 December, behind a Traefik 3.6. The old one came back, and the new one after it. The figures:

| | Rows | Mark |
|---|---|---|
| Materials on the page, six months | 1669, of them short 396 | `ba317585c163c9ee64639f47d5c01b7a` |
| material | 1669 | `b8228fda99edb63c85dca637a6a9dd34` |
| order | 9231 | `ebbee50168d2f6d0d64d445f25d34243` |
| need | 112841 | `182f2528feb1d76ce7324f19333a3b32` |
| receipt | 1486 | `3ad1c595c2093f816fb7bb4cb456a39f` |
| take | 25055 | `a51661681a63a4a05ab7aa90c4247253` |
| finding | 1647 | `14668ef11f928a028ed9916959acab14` |

The same marks on the server mean the same figures, to the last one. Its Excel of the short materials had no other cell than the one the owner was given on 23 December. With other files in the old one the marks are others, and that is no fault.

Look at before: that Traefik's network is called `coolify` and its resolver `letsencrypt`; that Traefik does not trust `X-Forwarded-For` from anywhere, because the count of wrong passwords goes by that address; that there is room on the disk for two images; how long Traefik lets a request take to arrive (`respondingTimeouts.readTimeout` of its entry point, 60 seconds when nothing is said): five files of 31 MB need 21 Mbit/s for that.

## Beside the old Nexus, and in its place

While the old one runs, the new one answers first (its rule has the higher priority). `scripts/server/first-day.sh back` gives the address to the old one, and `switch` brings the new one again; the data of both stays. To take the new one away altogether: `scripts/server/install.sh --take-away`, then `docker compose down`.

The old one is switched off when the owner says so, not by a release:

1. Its last backup, and the key that opens it, are copied off the server and opened there once.
2. `docker compose stop` in its folder. A few days like this; `docker compose start` brings it back.
3. Removing it, with its data, needs his own yes, typed in the conversation of the Nexus project.

## The backups stand on the same server

Every night, and before every release and restore: the data, and beside it the settings with their secrets (`….env.gpg`), both locked with the key. Fourteen days are kept. **A lost server loses them all.** Two things have to be done outside it, and neither is done yet: a copy of the key, and a copy of the backups now and then on another machine. Where to, is the owner's choice; it may cost money, so it is asked and not assumed.

To open one: `gpg --batch --pinentry-mode loopback --passphrase-file backup.key -d FILE`.

## Every day

| | |
|---|---|
| Is it well? | `https://<domain>/api/health`: the version, and whether the worker was seen |
| “Nexus answers, but the release did not come to its end”, “its worker did not start”, “is not whole yet” | Something outside the version stood in its way: a full disk most likely, or the worker of the version before does not start. The next minute goes on by itself. Until the worker runs, uploads wait: `docker compose logs worker` |
| “Docker does not take a container of Nexus away” | What answers goes on answering, and no newer version comes until it is gone: the next minute after that brings it by itself. When it was a version that did not work and had changed the tables, the one before goes on with the changed ones, and nothing that people entered is taken back. `docker ps -a` shows it, `docker rm -f` takes it; when that hangs as well, Docker itself has to be started again, which stops every application of the plant for a moment, so whoever looks after the server chooses when |
| “That says nothing about …” | A table was in use all the time, or Docker did not answer. The version is as good as before: `scripts/release.sh` by hand |
| What went wrong with a release? | It did not start: `.git/nexus-release.log`. It was not built: `journalctl -u nexus-follow` |
| “… could not be built” for every version | A release was killed in the very moment git wrote its own notes: remove `.git/index.lock` and `.git/HEAD.lock` when no git runs, look with `git status`, then `scripts/release.sh` by hand |
| A file of Nexus was changed by hand on the server | The next release writes over it. Settings belong in `.env`, which no release touches but for the version |
| The cause was outside the version (no room, no key) and is put right | `scripts/release.sh` by hand: the clock does not try the same version again |
| No room | A release needs 4 GB and changes nothing without them. Images of old versions go by themselves; what Docker keeps of every build is shared with the plant's other applications, so it is cleared by whoever looks after the server: `docker builder prune --filter until=168h` |
| A backup now | `scripts/backup.sh`, prints where it is |
| Bring one back | `scripts/restore.sh FILE --yes`. What is there now is backed up first |
| Plans without steps after a release | Nothing to do: the worker fills them in, the plan in use first; ten plans of the plant's size took about a minute on the machine where it was built. One that it cannot do stands in `docker compose logs worker` with the reason, and its pages say so until the next upload |
| Go back a version | Revert the commit on `main`. It comes like any other version. How it passes the gates: “The gates before a merge”. The new tables stay, and the version before runs on them |
| The old one is wanted back at once | `scripts/server/install.sh --take-away; scripts/server/first-day.sh back` |
| An account | `account NAME --full-name "…" [--may-publish]`, a temporary password on the input; `--close` |
| “Too many tries for this name”, in a new browser, and it does not end | Somebody goes on guessing at that name. A browser that the person has signed in with before comes in all the same. For a new one: `docker compose exec app python manage.py account NAME --let-in`, and sign in at once: ten more tries by the others close it again, and then the same once more |

## Tried, and not

Tried: the image started, used, backed up, spoilt and restored in the checks; the releases that go wrong, and one that is cut off at each of its steps, played with a stand-in for docker (`scripts/try-release.sh`); a good release, a bad one and one that spoils the tables with real containers behind a Traefik 3.6, asked all the time and never without an answer in the first two (`scripts/try-gap.sh`); the version before on the tables of this one, and this one again (`scripts/try-back.sh`); requests that are too large, cut off or stop half way (`scripts/try-limits.sh`). On the plant's server, on 24 December: the installation, the backup and its way back, the switch to the new Nexus and back to the old one. A release that comes by itself, more than once. **Not tried there yet:** a release without a gap, going back from one new version to the one before, a restart, and how fast it opens.

Open: a flood from many addresses at once is not stopped. It is kept away from what the rest needs: the application has two processors at most, and the passwords of browsers that are not known are looked at one after the other (`system.md`, “What protects it”). The database has no limit of its own. While one address floods the sign-in, Traefik lets one try a second through for everybody there, and the page says so.
