# The server, publishing, backup, the way back

What to do, step by step, for whoever looks after the server: [`running.md`](running.md). Here stands how it works and why.

The owner said yes to piece 1 on 24 December 2026, 07:06: “انشر نكسوس”.

## How a version comes to the server

1. A merge into `main` starts the checks (`.github/workflows/ci.yml`). Mostly the code on `main` is then to the last byte the one whose checks have all just passed on its branch. The release goes by those results and plays nothing twice (`scripts/which-checks.py`, which also says what counts and what never does). In any doubt every check is played on `main`.
2. When all have passed, there or on the branch, the branch `live` moves to that commit.
3. The server looks at `live` every minute (`scripts/follow.sh`). A new one is built, the data is backed up, the version is started, and both the application and the worker have to say that they are well (`scripts/release.sh`). The assistant is not asked: it comes to the new version by itself in the minute after (`scripts/assistant.sh`, `ai.md`).
   Nobody is left without an answer meanwhile: the new application starts beside the old one, and only when it is well the old one is taken out, half a minute later. For that time both answer, the old one on the new tables too. **So a column or a table that a version stops using is taken out one release later, and a new column that must be filled has its value in the database (`db_default`).** An account that the old version makes in that half minute, at the release that brings the rights (T116), has no right to the Excel files afterwards, although every account of before keeps it: the owner sees it in Settings, Accounts, as a Viewer with “None” under “Rights given beside the role”, opens it, ticks “Take Excel files” and saves. Each browser stays with the one that gave it its page (the cookie `nexus_at`, which holds nothing about the person). What it had begun it brings to an end, up to 55 seconds of it. The old way, in the place of the old one and with a few seconds without an answer, is taken by itself when the settings of the application or the database in the `compose` files changed with the version, when the old one is not well itself, and to put data back. The release that brought this in, on 24 December 2026, was still made by the script before it: it had its few seconds once more.
4. When it is not well, the old one goes on answering, as it did all the time. (Where the settings changed, see 3, it was already taken away, and nobody answers until it is back: about half a minute for a version that ends at once, some minutes for one that hangs.) When the tables had changed, the version before it comes back by itself with the data of a moment before, and for that Nexus stops for a moment. What somebody published while the bad one was tried, a few minutes, is then not in Nexus any more, but in the backup that `restore.sh` makes first; the journal of `nexus-follow` names it. A release that was cut off, by a restart of the server for example, begins with a backup of its own as long as one of the two answers, so what was entered since stays; the tables may then stay as the bad version made them, and the version before it works on them, as in 3. The bad one is not tried again; a newer one is.
5. The check `live` on GitHub is green only when the site answers with the new version.

**So since 24 December 2026, about 12:08 UTC:** the new Nexus (`bf087cd`) answers at the address and the server follows `live`, so every merge into `main` comes to the site by itself, papers too. The first one that did (`e6ca59e`, 14:01 UTC) was followed on the server to its end: it answered 4 min 40 s after the merge. For 4 seconds of it nobody answered, and for 7 the old Nexus did; since then the application is no longer replaced but relieved, see 3. The old Nexus was taken off the server on 25 December 2026. The variable `NEXUS_DOMAIN` is set in the repository since the same day, so the check `live` asks the site.

**A merge into `main` is the release.** The owner decided on 24 December 2026 that a finished piece is published without waiting for him, under the conditions in `hadi.md`; the owner may look at the live site when they like. Every check comes before the merge. After it only the release itself is followed: it ended, the site answers with the new version, and there is one to go back to. Since 25 December 2026 the repository is public and GitHub holds a rule for `main`: only a pull request comes in, squashed into one commit, and only when `hadi-gate`, `calculation-and-server`, `pages`, `whole`, `release` and `gap` are green. For `live` it holds only that nobody takes it away or writes it over, so whoever may write to the repository can still move it forward. Who may: the owner, and the sessions the owner gave the repository to.

A release may be cut off anywhere, by a restart or a full disk. A note stands in `.git/nexus-begun` until it is done, and the next minute goes on from there; after the third try the version before comes back.

**The version before must run on the tables of the new one,** because a revert leaves them as they are. So a release only adds: no table or column is taken away or emptied, a new column has its default in the database, and no new tie is held there that the version before does not know. `scripts/try-back.sh` proves it in the job `release`, with the image of `live` and the new one on one database.

Nothing reaches into the server: it asks, with a key that can only read this one repository. The plan spoke of a key that starts the release from outside; this does the same without a door.

## What each release tells

Whoever opens Nexus after a release finds one window, “What’s new”, with what they can do now (P065, T151). It is written with the work, in `frontend/src/words/news.ts`:

- **One entry for each release, on top of `RELEASES`,** with the moment it was made ready by the clock of the plant. Whoever carries a joint release writes one entry, and each piece adds its notes to it. The moment is later than that of the entry below: what a person has seen is kept by it. So it is never used twice, also not after a release was taken back.
- **In the words of the people who work with it:** what they can do now and where, one or two sentences each, English, nothing of how it was built. A repair that people met says that it works again. The most useful first, and seldom more than four.
- `page` gives the sign and the way there. `right` keeps a note from whoever may not use the thing: they would look for it in vain.
- **Nobody would notice it:** `notes: []` and `quiet` with the reason. Nobody is shown that.
- **The check `release` refuses a branch that changes Nexus and has no new entry,** one whose new entry does not stand above every earlier one, and one that lost the entry of another release, such as in a merge that both sides wrote in (`scripts/says-news.py`, which also says what does not count: papers, tests, scripts).
- **Going back a version** takes the newest entry away with it and passes, when the program is then to the last letter one of before. When something else goes out with it, or an older release is taken back while a newer one stays, the entry of the one that was taken back stays, with `notes: []` and `quiet: "Taken back on …"`, and the release has an entry of its own.

## A page that is open while a release goes out

It is of the version it was opened with, and from then on the server that answers it is of the next one (A168).

- **It is loaded again by itself** when nobody has touched it for five minutes and nothing would be lost (`frontend/src/newest.ts`). `/api/revision`, which every page in sight asks each minute, names the program of the pages as they are now (`site`). Words, ticks, chosen files, a form, a dialog, steps on the page, a file on its way and a full screen each keep it as it is, so a television in full screen goes on with its program (A144). **A new page that holds something in the window alone, and in none of these, says so by `data-unsaved`.**
- **What it does not know it says so of.** An answer of Ask AI with something that this page has never heard of has “Load Nexus again” in its place, and the rest of the answer stands. A new kind of what an answer shows (`Shown`), or of a step (`RunStep`), needs nothing more for that.
- **A fault in an answer, in the panel of Ask AI or in what plays the steps stays there** (`frontend/src/Alone.tsx`), and the page beside it goes on. It has its number under Settings, Errors, as before.

## The release that brings the team: who may do what, before and after

No account is new, and each can do afterwards what it could before, but for one step towards less (R057): the first open account that could publish is the Super Admin, a second one becomes an Engineer who uploads and publishes, and no longer leaves materials out, takes off what is written twice or goes back to an earlier plan. A closed one that could publish becomes a Viewer. Whoever looks after the server takes two lists and holds one against the other. They hold names, so they stay on the server or with the owner's papers and never come into this repository.

Before the merge, in the folder Nexus stands in:

```
docker compose exec -T db psql -U nexus -d nexus -c "select id, username, is_superuser, is_active, md5(password) as password from planning_user order by id"
```

When the site answers with the new version:

```
docker compose exec -T db psql -U nexus -d nexus -c "select u.id, username, case when is_superuser then 'Super Admin' when engineer then 'Engineer' else 'Viewer' end as role, is_active, md5(password) as password, string_agg(\"right\", ', ') as given from planning_user u left join team_grant g on g.user_id = u.id group by u.id order by u.id"
```

- The same lines, with the same number, name, `is_active` and password. (A password that somebody changed in between is another one.)
- The first line with `is_superuser` and `is_active` both `t` is Super Admin now. Another such line is Engineer with `publish` under `given`. All others are Viewers.
- Every Viewer of before has `export` under `given`, a closed one too. A Viewer without it was made by the version before during the half minute of the release: see 3 above.

What is new for everybody who may sign in: Tasks, notices, one's own account and the guide. Only a Super Admin sees Accounts, Activity and Errors.

**Going back a version** keeps the tasks, the rights and the photos; the version before does not show them. An Engineer reads there, as a Viewer does, also one who may publish here (`--may-publish` gives it back there, and makes a Super Admin of the account when the new version returns: take it back on the page Accounts), and everybody takes Excel files, for it knows no right to them. An account that it makes has no `export` when the new version is back: the same way as in 3 gives it.

**Going back from the assistant** to the version before it takes two lines on the server: `ai.md`, “Going back to a version from before it”.

## The gates before a merge

From the day `.github/hadi-gate.mjs` (Hadi 0.16.0) is on `main`, every change to the code belongs to a piece of work in `docs/line/`, and the check `hadi-gate` says on its pull request what is still missing: a station that is open, a task that was not reviewed, code that changed after its review, or a yes of the owner for one of the five things that wait for it. Papers alone (`docs/`, `.md`) pass without a piece, except an agreed rule in `system.md` that changed. How each step is told: `gates.md` of Hadi's skill, and the first lines of the file itself.

- **Merge with `node .github/hadi-gate.mjs merge <number>` and in no other way.** It judges once more, looks at every other check on that very version, and only then merges. It cannot know whether the change was opened and tried in a temporary copy, nor whether the release ended well: whoever merges sees to both. It looks only at the checks that ran, so look at the list too: see “Which checks run”.
- **What holds it:** GitHub's rule for `main`, as said above. A direct push to `main` is refused, and so is the merge button while one of the six is not green. The six parts of `every-page` and `starts` do not stand in that rule: the merge tool looks at them, the button does not. `live` asks for `every-page` too, so with it red nothing is released.
- The owner's yes counts from the GitHub name in `.github/hadi-gate.json`, `muhamedbeda10-sudo`, written by hand on the pull request. For a cost or a changed calculation his yes in the conversation is enough, noted with `agree` in his own words.
- **To go back a version** a plain revert is refused, because it also takes away the log of the piece it undoes. On a new branch named `claude/…`: `git revert --no-commit COMMIT`, then `git checkout origin/main -- docs/line`, and the same for `docs/checks` and `docs/asks.md` where they exist. Then `node .github/hadi-gate.mjs new "…" --way short --fault L…` with the number of the piece that is undone, `start 6`, commit, and stations 6 to 8 as for any short change. **When the site is down** the same way holds, since the rule for `main` lets nothing else in: ten minutes of checks, or five when the change cannot touch the server, and the gates. Shorter only through the owner, who alone can switch the rule off (Settings, Rules, Rulesets, `main`): then the revert is pushed to `main`, every check is played there, and the rule is switched on again at once. Neither has been played.
- **What it does not see:** data deleted or permissions changed in a Django migration, since it reads only `.sql` files for that. Whoever writes such a migration says it with `decide delete` or `decide permission`.
- To take the gates out again: a short piece that removes `.github/hadi-gate.mjs`, `.github/hadi-gate.json` and `.github/workflows/hadi-gate.yml`, with `decide permission "hadi-gate taken out"` and the owner's yes by hand.
- The merge that brings the gates in is an ordinary one, squashed into one commit: `merge` works from the next pull request on.

## Which checks run

`scripts/which-checks.py` says it at the start of every push, in the job `which`, with its reasons.

| Push | What runs |
|---|---|
| To `claude/…`, while the work goes on | `calculation-and-server` and `pages`, each only when something changed that it reads since the last push of the branch whose checks were green. Papers alone: neither |
| To `claude/…`, and the message of its last commit says `[ready]` | Every check: those two, `whole`, `every-page` in six parts, `release`, and `gap`, whose trial is played when the change can touch the server or a release (`scripts/touches-release.sh`). `starts` beside them, see below |
| To `main` | Nothing again, when this very code passed every check within the last day and since `live` moved; otherwise every check |

- **Before a merge the last commit of the branch says `[ready]`.** Until then `whole`, `every-page`, `release` and `gap` are left out, and GitHub shows them by a line like `${{ … }}whole` in the place of their names. That is meant so: GitHub takes a check that was left out under its own name for passed, and the rule for `main` asks for `whole`, `release` and `gap`, so nothing can be merged before they were played. Another commit after it, a paper too, has to say `[ready]` again.
- `gap` that ends after some seconds was not needed: its step “Releases with real containers” was left out. On `main` the change is held against `live`, not against the commit before it, so a trial that never ran is asked for again.
- On `main` the checks may have been left out, because the branch proves them. So a rule that asks for them on `live` or `main` after the merge would stop every release.
- **`[skip ci]` in a commit of the branch can stop the release without a word.** GitHub squashes the branch into one commit and, as the repository is set on 25 December 2026, puts the messages of all its commits into it. With `[skip ci]` among them nothing starts on `main`: no check, no release, nothing red. The job `starts` is red then. The owner sets it right once, in Settings, General, Pull Requests, “Allow squash merging”: “Pull request title”. The title itself must not say it either; nothing looks at that. Nobody needs `[skip ci]` any more: a push in the middle of the work plays little.
- When the job `which` itself fails, every check is played.
- A run counts for the release only when it began with a push to this repository. The repository is public, and what a stranger starts, from a copy or with a pull request, never counts.
- Bring the branch up to `main` before `[ready]`. When `main` has moved on, the code after the merge is another one, and every check is played on `main` before the release.

## Installing it, once

This was done on 24 December 2026, beside the Nexus before this one, on the server, as root, in a folder of its own (`$NEXUS`; `$OLD` was the one before, `$KEY` is the file of the key). **Steps 3 to 6 cannot be done again:** that Nexus was taken off the server on 25 December 2026, and those commands now only say so. What they made that a new server needs too: `.env` from `.env.example`, with the domain and two secrets of its own, and the key of the backups, `openssl rand -base64 32` in `/etc/nexus/backup.key`, readable by root alone; then `scripts/release.sh`. For a lost server the key is the old one, or no backup opens. An installation on an empty server, with a backup brought back into it, has not been played.

1. `ssh-keygen -t ed25519 -N '' -f $KEY -C 'nexus: reads its repository'`. The **public** part goes to the repository, Settings, Deploy keys, without write access. The private part never leaves the server.
2. `GIT_SSH_COMMAND='ssh -i $KEY -o IdentitiesOnly=yes' git clone -b live git@github.com:bedaapps-pixel/Atc-Nexus.git $NEXUS`, then `git -C $NEXUS config core.sshCommand 'ssh -i $KEY -o IdentitiesOnly=yes'`. The branch `live` is there after the first merge into `main` has passed its checks.
3. A backup of the old one, with its own `scripts/backup.sh`.
4. In `$NEXUS`: `scripts/server/first-day.sh beside`. Makes the settings and the backup key, starts the first version where only the server reaches it (`127.0.0.1:8010`), and takes over the owner's account with the password it has. Nobody sees it.
5. `scripts/server/first-day.sh plan`. The files of the plan that the old one uses, uploaded and published by an account of its own, `setup`, which is closed again. Prints the figures.
6. `scripts/server/first-day.sh switch`. The new one takes the address, gives it back once, and takes it again. At each step the site itself is asked who answers. When something does not, the old one stays.
7. `scripts/server/first-day.sh look`. Signs in at the address, opens the materials and their Excel, and prints the figures again.
8. `scripts/server/install.sh`: the two clocks, for new versions and for the backup of the night. `--take-away` removes them.
9. In the repository, the variable `NEXUS_DOMAIN`, so that the check `live` asks the site. Without it that check is green when the version was sent.

Steps 4 to 7 were played once on another machine, on 24 December: the old Nexus as it stands on `main` before the merge, with the plant's files, behind a Traefik 3.6. The old one came back, and the new one after it. Figures and marks of each table stand with the owner's papers, outside this repository.

The same marks on the server mean the same figures, to the last one. Its Excel of the short materials had no other cell than the one the owner was given on 23 December.

Look at before: that Traefik's network is called `coolify` and its resolver `letsencrypt`; that Traefik does not trust `X-Forwarded-For` from anywhere, because the count of wrong passwords goes by that address; that there is room on the disk for two images; how long Traefik lets a request take to arrive (`respondingTimeouts.readTimeout` of its entry point, 60 seconds when nothing is said): five files of 31 MB need 21 Mbit/s for that.

## The Nexus before this one

It is gone from the server since 25 December 2026, with the owner's yes. `scripts/server/first-day.sh back` would have taken this one off the address and waited for one that is no longer there, so it refuses and changes nothing. What went wrong with a version is put right by going back a version: “Every day”.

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
| Go back a version | A pull request that reverts the commit on `main`. It comes like any other version. How it passes the gates, and what to do when the site is down: “The gates before a merge”. The new tables stay, and the version before runs on them |
| An account | `account NAME --full-name "…" [--may-publish or --super-admin]`, a temporary password on the input; `--close`. Without either a new account reads and takes no Excel files. The last Super Admin can be neither closed nor lowered, and whoever has open tasks is closed on the page alone, which asks who takes them. What is done here stands in the activity as done “at the server” |
| “Too many tries for this name”, in a new browser, and it does not end | Somebody goes on guessing at that name. A browser that the person has signed in with before comes in all the same. For a new one: `docker compose exec app python manage.py account NAME --let-in`, and sign in at once: ten more tries by the others close it again, and then the same once more |

## Tried, and not

Tried: the image started, used, backed up, spoilt and restored in the checks; the releases that go wrong, and one that is cut off at each of its steps, played with a stand-in for docker (`scripts/try-release.sh`); a good release, a bad one and one that spoils the tables with real containers behind a Traefik 3.6, asked all the time and never without an answer in the first two (`scripts/try-gap.sh`); the version before on the tables of this one, and this one again (`scripts/try-back.sh`); requests that are too large, cut off or stop half way (`scripts/try-limits.sh`). On the plant's server, on 24 December: the installation, the backup and its way back, the switch to the new Nexus and back to the old one. A release that comes by itself, more than once. **Not tried there yet:** a release without a gap, going back from one new version to the one before, a restart, and how fast it opens.

Open: a flood from many addresses at once is not stopped. It is kept away from what the rest needs: the application has two processors at most, and the passwords of browsers that are not known are looked at one after the other (`system.md`, “What protects it”). The database has no limit of its own. While one address floods the sign-in, Traefik lets one try a second through for everybody there, and the page says so.
