# Running Nexus

For whoever looks after the server. What to do stands here; why it is so, and what else can happen, stands in [`release.md`](release.md).

Every command is typed on the server, as root, in the folder Nexus stands in. `$FILE` is a backup, such as `/var/backups/nexus/nexus-YYYYMMDD-HHMMSS.dump.gpg`, and `NAME` is the name somebody signs in with.

| What is wrong? | Go to |
|---|---|
| Nobody gets an answer | “Is it well?” |
| The figures are wrong since the last files | Not here: a Super Admin brings the plan before back, on the page Data. The Guide in Nexus says how |
| Nexus is wrong since the last version | “Going back a release” |
| Data is lost or spoilt | “Bringing a copy back” |
| Somebody cannot come in | “An account that cannot come in” |
| The assistant does not answer, or needs a key | [`ai.md`](ai.md) |

## Is it well?

1. Open `https://<domain>/api/health`. `"ok": true` and `"worker": "ok"` are what you want. `version` is the one that answers.
2. `docker compose ps`: `db`, `app` and `worker` run and are healthy. For half a minute during a release there are two `app`. The assistant stands apart: `docker compose --profile assistant ps`.
3. `docker compose logs --tail 100 app` or `worker`: what they said last. Of the assistant: `docker compose --profile assistant logs --tail 100 assistant`.
4. Somebody has an error number, such as E-12? A Super Admin finds it in Settings, Errors. The line there says where in the program it happened and in which version.

What the messages of a release mean, and what to do when the disk is full: “Every day” in `release.md`.

## Copies

A copy is made by itself every night at 01:45, and before every release and every restore. It holds everything: accounts, plans, the uploaded files and what people wrote. It is locked with the key in `/etc/nexus/backup.key`. Fourteen days are kept.

**A copy now:** `scripts/backup.sh`. It prints where the copy is.

**Were they made?** `ls -lh /var/backups/nexus` shows the last nights, and `systemctl list-timers 'nexus-*'` when the next one comes. Look once a week: nobody is told when a night fails.

**Can it be read?** Nothing is changed by this. It ends with `OK` and `It can be read`:

```
(cd "$(dirname "$FILE")" && sha256sum --check "$(basename "$FILE").sha256")
gpg --batch --quiet --pinentry-mode loopback --passphrase-file /etc/nexus/backup.key -d "$FILE" | docker compose exec -T db pg_restore -f /dev/null && echo "It can be read"
```

**Away from the server.** The copies stand on the server they are for, so a lost server loses them all. Until the owner has chosen a place, that is open. What has to be taken away:

- the three files of one night: `….dump.gpg` (the data), `….dump.gpg.sha256` (without it no copy is brought back) and `….env.gpg` (the settings with their secrets);
- the key, once, and to another place than the copies. Without it no copy can be opened, by nobody.

## Bringing a copy back

It replaces **everything** Nexus holds. What people did since that copy is gone from Nexus: plans, reasons, tasks, accounts and passwords are those of that moment. Nexus gives no answer while it runs.

1. Tell the people who are working in it. The assistant stops too, and comes back by itself a minute after the end.
2. Choose the copy: `ls -lh /var/backups/nexus`.
3. `scripts/restore.sh "$FILE" --yes`. Without `--yes` it changes nothing and says so.
4. It looks at the copy first, and stops when the copy is damaged. Then it makes a copy of what is there now and prints its name. **Keep that name:** with it you can take this step back in the same way.
5. The last line is `Restored …`. Then “Is it well?”, sign in, and look at the day of the files on the page Data.

| It says | Then |
|---|---|
| `A release or a restore is running.` | Wait some minutes and try again |
| `… FAILED`, `… did NOT match` | The copy is damaged. Nothing was changed. Take another one |
| `….sha256: No such file or directory` | The small file beside the copy is missing. Nothing was changed. Put it there, from where the copy came |
| `decryption failed` | This is not the key the copy was locked with. Nothing was changed |
| `The restore did not finish and Nexus is stopped.` | The data is as it was before. Put right what stands above that line, mostly the disk or the key, and run the same command again |

## Releasing

Nothing is done on the server. A merge into `main` is the release: when every check has passed, the server sees the new version within a minute, makes a copy, starts the new version beside the old one, and changes over when it is well. When it is not well, the old one stays.

- **Did it come?** `version` at `https://<domain>/api/health`, and the check `live` on GitHub.
- **It did not come:** `journalctl -u nexus-follow --since today`, then `.git/nexus-release.log`.
- **The cause was the server and is put right:** `scripts/release.sh`. A version that failed is not tried again by itself.

Never change a file of Nexus on the server: the next release writes over it. Settings stand in `.env`.

## Going back a release

A version that does not start never takes the place of the old one, so this is for one that runs and does the wrong thing.

1. It is a release like any other: a pull request that takes the change back. The steps stand in `release.md`, “Before a merge”, “To go back a version”. It takes twelve to seventeen minutes of checks, and about three more until the site answers.
2. The data stays, with all that was entered since. The version before works with it.
3. Bring a copy back only when the version also spoilt data, and only after the version before is there again.

## The first Super Admin

For a new, empty Nexus, or when nobody can manage the accounts any more. All other accounts are made on the pages, in Settings, Accounts.

```
read -rs WORD
echo "$WORD" | docker compose exec -T app python manage.py account NAME --full-name "First Last" --super-admin
unset WORD
```

After the first line type a temporary password and Enter: it is not shown, and does not stay in the history of the shell. It needs ten characters, and not a common word; when it is refused, the last line says why, and nothing was changed. Nexus asks the person for one of their own at the first sign-in.

`--super-admin` makes a Super Admin, `--may-publish` an Engineer who uploads and publishes. **Without either a new account only reads.** For an account that is there already, the same three lines give a new password, and the word at the end the role.

## The people, for the owner to fill in

Empty on purpose. **This repository is public: copy the table out of it, and fill it in there.** A Super Admin then makes each account in Settings, Accounts. Nobody gets an account, a role or a right without the owner's yes for that person.

| Full name | Name to sign in with | Position | Role | Rights beside the role | Manages every task? |
|---|---|---|---|---|---|
| | | | | | |
| | | | | | |
| | | | | | |

- **Role:** Super Admin, Engineer or Viewer. What each may do stands in Nexus, in Settings, Who may do what.
- **Rights beside the role:** to a Viewer “Take Excel files”. To an Engineer “Upload and publish”, “Leave materials out”, “Take off what is written twice” and “Manage every task”.
- **Manages every task:** hands over, completes and changes the tasks of others. A Super Admin does, and an Engineer to whom it was given (R066).
- Leave two people as Super Admin, so that one can let the other in again.

## An account that cannot come in

| What the person sees or says | What to do |
|---|---|
| The password is forgotten | A Super Admin gives a new one in Settings, Accounts. When there is none who can: the three lines above, without `--super-admin`. Their role stays as it was |
| The account is closed | A Super Admin opens it again, on the same page. From the server a new password opens it too, with the role it had |
| “Too many tries” | Wait a quarter of an hour. When it does not end, somebody goes on guessing at that name: `docker compose exec app python manage.py account NAME --let-in`, and the person signs in at once |
| Everybody is asked to sign in again | After eight hours that is meant so. After a copy was brought back too |
| Nobody gets the page at all | “Is it well?” |

To close an account from the server: `docker compose exec app python manage.py account NAME --close`. The last Super Admin cannot be closed, and neither can somebody with open tasks: the page Accounts asks who takes them.

What is done here stands in the activity as done “at the server”.

## When the server is lost

A new server needs Docker, the key of the copies, the last copy with its two files beside it, and a key that reads the repository. The steps are “Installing it, once” in `release.md`, 1 and 2, and then:

```
install -d -m 700 /etc/nexus    # and the key into it, as backup.key, readable by root alone
gpg --batch --pinentry-mode loopback --passphrase-file /etc/nexus/backup.key -d "${FILE%.dump.gpg}.env.gpg" >.env && chmod 600 .env
scripts/release.sh
scripts/restore.sh "$FILE" --yes
scripts/server/install.sh       # the two clocks: new versions, and the copy of the night
```

This whole way was never played on an empty server.

## Tried, and not

Tried on 25 December 2026, by the one who wrote this, on a copy of the repository and of a made-up database. Docker was not there, so a stand-in ran the same commands beside it:

- a copy, reading it, reading it with a wrong key; spoiling the data and bringing it back; taking that step back by the name it printed; a damaged copy, one without its `.sha256`, a wrong key, two at once: nothing was changed by any of the four;
- the settings out of `….env.gpg`, the same to the last letter;
- the first Super Admin, a password that is too short, a new password, `--close`, opening again, `--let-in`, and the last Super Admin, who stays;
- the two clocks written into a folder, without starting them;
- releases that go wrong or are cut off: `scripts/try-release.sh`, from its beginning to its end.

**Not tried here:** everything that needs Docker or the server itself: `docker compose ps` and `logs`, `journalctl`, `systemctl list-timers`, a real release and going back one, an empty server. What of it was played elsewhere stands in `release.md`, “Tried, and not”. Somebody who did not write this has not followed it yet.
