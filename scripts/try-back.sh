#!/usr/bin/env bash
# Proves, with two real images and one database, that the version before this one still runs on the tables of this one:
# there, back, and there again (docs/tests.md, row 1 of piece 2). What a release adds to the tables must hold this.
#   scripts/try-back.sh            against `live`, the version that the factory uses
#   scripts/try-back.sh COMMIT     against another one
# It has a stack of its own beside that of try.sh, and takes it away at the end. Made-up data only. Python needs
# backend/requirements-dev.txt, for the files.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 022 # the image keeps the rights of the files
export COMPOSE_PROJECT_NAME=nexus-back NEXUS_PORT=${NEXUS_BACK_PORT:-8020}
. scripts/try.env
OF=${1:-}
if [ -z "$OF" ]; then
  git fetch --quiet origin +live:refs/remotes/origin/live
  OF=origin/live
fi
AWAY=$(mktemp -d)
export NEXUS_VERSION=back-now
finish() {
  CODE=$?
  [ $CODE = 0 ] || docker compose logs --no-color --tail 100 prepare app worker >&2 || true
  docker compose down --volumes >/dev/null 2>&1 || true
  docker image rm nexus:back-before nexus:back-now >/dev/null 2>&1 || true
  rm -rf "$AWAY"
  exit $CODE
}
trap finish EXIT

mkdir "$AWAY/before"
git archive "$OF" | tar -x -C "$AWAY/before"
echo "The version before: $(git log -1 --format='%h %s' "$OF")"
docker build --quiet --tag nexus:back-before "$AWAY/before" >/dev/null
docker build --quiet --tag nexus:back-now . >/dev/null

PYTHONPATH=backend python3 - "$NEXUS_PORT" "$AWAY" <<'PY'
import datetime, http.client, json, os, re, subprocess, sys, time
from pathlib import Path

import openpyxl

from tools.sample import MATERIALS, Size, write

PORT, AWAY, PASSWORD, EDGE = int(sys.argv[1]), Path(sys.argv[2]), "Try-Back-2030", "back-of-the-trial"
FOLDER = {"before": AWAY / "before", "now": Path.cwd()}  # each with its own compose.yaml
runs, cookies = "", {}


def compose(*what, said=None):
    env = os.environ | {"NEXUS_VERSION": f"back-{runs}"}
    r = subprocess.run(["docker", "compose", *what], cwd=FOLDER[runs], env=env, input=said, capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"FAILED: docker compose {' '.join(what)}\n{r.stdout}{r.stderr}")
    return r.stdout.strip()


def start(which):
    global runs
    runs = which
    compose("up", "-d", "--no-build", "--wait", "--wait-timeout", "180")
    print(f"-- {which}", flush=True)


def sql(text):
    return compose("exec", "-T", "db", "psql", "-qAt", "-U", "nexus", "-d", "nexus", "-c", text)


def ask(method, url, body=b"", kind="application/json"):
    c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=60)
    head = {"Cookie": "; ".join(f"{k}={v}" for k, v in cookies.items()), "Content-Type": kind}
    if method == "POST":
        head["X-CSRFToken"] = ask("GET", "/api/me")["csrf"]
        head["Cookie"] = "; ".join(f"{k}={v}" for k, v in cookies.items())
    c.request(method, url, body, head)
    r = c.getresponse()
    for one in r.headers.get_all("Set-Cookie") or []:
        name, value = re.match(r"([^=]+)=([^;]*)", one).groups()
        cookies[name] = value
    answer = json.loads(r.read())
    if r.status != 200:
        sys.exit(f"FAILED: {method} {url}: {r.status} {answer}")
    return answer


def say(url, **data):
    return ask("POST", url, json.dumps(data).encode())


# Whoever only reads, in a browser of their own (T116): their right to the Excel files is written down by the step.
theirs = {}


def takes_a_file():
    """What the server says when they ask for one: 200, or that they may not."""
    global cookies
    cookies, mine = theirs, cookies
    try:
        if "nexus_session" not in theirs:
            say("/api/sign-in", name="rita", password=PASSWORD + "-own")
        n = ask("GET", "/api/materials?months=6")["rows"][0]["n"]
        asks = json.dumps({"revision": revision(), "months": 6, "rows": [n], "shown": ""}).encode()
        head = {"Cookie": "; ".join(f"{k}={v}" for k, v in cookies.items()), "Content-Type": "application/json", "X-CSRFToken": ask("GET", "/api/me")["csrf"]}
        head["Cookie"] = "; ".join(f"{k}={v}" for k, v in cookies.items())
        c = http.client.HTTPConnection("127.0.0.1", PORT, timeout=60)
        c.request("POST", "/api/materials.xlsx", asks, head)
        r = c.getresponse()
        return r.status if r.read()[:2] == b"PK" else (r.status, "no file")
    finally:
        cookies = mine


def stays(table):
    """The database refuses to change or to delete a line of it, asked straight there."""
    words = "do $$ begin {} raise exception 'it was done'; exception when restrict_violation then null; end $$"
    for what in (f"update {table} set at = now();", f"delete from {table};", f"truncate {table};"):
        sql(words.format(what))
    return True


def wants(what, good, seen=""):
    print("ok:" if good else "FAILED:", what, seen, flush=True)
    if not good:
        sys.exit(1)


def until(what, look, seconds):
    t = time.time()
    while not (good := look()) and time.time() - t < seconds:
        time.sleep(0.5)
    wants(what, good, f"{time.time() - t:.0f} s")


def looked_at():
    """Waits until the preview that is there can be looked at."""
    for _ in range(120):
        now = ask("GET", "/api/data")["upload"]
        if now["state"] == "ready":
            return now["id"]
        if now["state"] in ("refused", "failed"):
            break
        time.sleep(0.5)
    sys.exit(f"FAILED: the upload is {now['state']}: {now['problems']}")


def written_twice(file):
    """The first order stands in the file a second time, as a reservation (R045)."""
    book = openpyxl.load_workbook(file)
    sheet = book.active
    first, *rows = ([c.value for c in row] for row in sheet.iter_rows(min_row=2))
    ref = [c.value for c in sheet[1]].index("Reference")
    more = [first]
    for row in rows:
        if row[ref]:
            break
        more.append(row)
    more[0][ref] = "P/PCON/00062"
    for row in more:
        sheet.append(row)
    book.save(file)


def upload(n, twice=False):
    """Files of their own for each `n`, of a day after those before it. Gives the number of the upload."""
    day = datetime.date.today() - datetime.timedelta(days=30 - n)
    write(AWAY / str(n), day, Size(MATERIALS, orders=60))
    if twice:
        written_twice(AWAY / str(n) / "orders.xlsx")
    body = f'--{EDGE}\r\nContent-Disposition: form-data; name="cutoff"\r\n\r\n{day}\r\n'.encode()
    for f in sorted((AWAY / str(n)).iterdir()):
        body += f'--{EDGE}\r\nContent-Disposition: form-data; name="files"; filename="{f.name}"\r\n\r\n'.encode()
        body += f.read_bytes() + b"\r\n"
    ask("POST", "/api/uploads", body + f"--{EDGE}--\r\n".encode(), f"multipart/form-data; boundary={EDGE}")
    return looked_at()


def revision():
    return ask("GET", "/api/revision")["revision"]


def publish(made):
    say(f"/api/uploads/{made}/publish", revision=revision())
    return made


def use(plan):
    say(f"/api/plans/{plan}/use", revision=revision())


FIGURES = ("onHand", "opening", "demand", "incoming", "balances", "gaps")


def rows():
    return {(x["code"], x["uom"]): x for x in ask("GET", "/api/materials?months=12")["rows"]}


class Page(dict):
    """The quantities by material. What a version says of them, and in which order, is its own, and an older one gives
    fewer of them: held side by side are those that both give."""

    def __eq__(self, other):
        both = [f for f in FIGURES if all(f in x for of in (self, other) for x in of.values())]
        return "balances" in both and self.keys() == other.keys() and all(self[k][f] == other[k][f] for k in self for f in both)

    def __ne__(self, other):
        return not self == other


def page():
    return Page(rows())


def plans():
    return {b["id"] for b in ask("GET", "/api/data")["published"]}


TABLES = ("part", "wait", "idle")
LEFT = " + ".join(f"(select count(*) from planning_{t} where batch_id not in (select id from planning_batch))" for t in TABLES)
LACKING = (
    "select count(*) from planning_batch b where state = 'published' and (rules = 0 or exists "
    "(select from planning_order o where o.batch_id = b.id and o.step = ''))"
)
UNLIKE = (  # orders whose waits are not as many as they say: those of an older writing are among them
    "select count(*) from planning_order o where held <> "
    "(select count(distinct key) from planning_wait w where w.batch_id = o.batch_id and w.order_n = o.n)"
)
CANNOT = "select count(*) from planning_batch where rules = -1"
steps_there = lambda: ask("GET", "/api/revision")["steps"] == "ready"
all_there = lambda: sql(LACKING) == "0"
OLD_LIST = "select count(*) from planning_batch where state = 'published' and judged <> (select exclusions from planning_site)"
judged = lambda: ask("GET", "/api/revision")["judging"] == "ready" and sql(OLD_LIST) == "0" and all_there()
listed = lambda: [(x["code"], x["uom"]) for x in ask("GET", "/api/excluded")["rows"]]

# Since there are roles the first account is a Super Admin by that word, and whoever only reads takes a file only when
# somebody gave them the right (R053). The version before them made both so by itself.
ROLES = (FOLDER["before"] / "backend/team/rights.py").exists()

start("before")
compose("exec", "-T", "app", "python", "manage.py", "account", "ann", "--super-admin" if ROLES else "--may-publish", said=PASSWORD + "\n")
say("/api/sign-in", name="ann", password=PASSWORD)
say("/api/password", old=PASSWORD, new=PASSWORD + "-own")
compose("exec", "-T", "app", "python", "manage.py", "account", "rita", said=PASSWORD + "\n")
# A second one who publishes. Before there were roles that was all there was; afterwards the first alone does everything (R057).
compose("exec", "-T", "app", "python", "manage.py", "account", "beth", "--may-publish", said=PASSWORD + "\n")
mine, cookies = cookies, theirs
say("/api/sign-in", name="rita", password=PASSWORD)
say("/api/password", old=PASSWORD, new=PASSWORD + "-own")
cookies = mine
first, second = publish(upload(1)), publish(upload(2))
waiting, seen, number = upload(3), page(), revision()
wants("two plans are published, and a preview waits", plans() == {first, second} and len(seen) > 10)
if ROLES:
    sql("insert into team_grant (user_id, \"right\", at) select id, 'export', now() from planning_user where username = 'rita'")
wants("whoever only reads takes an Excel file", takes_a_file() == 200)
ACCOUNTS = "select md5(string_agg(concat_ws(' ', id, username, password, is_superuser and username <> 'beth', is_active, must_change), ',' order by id)) from planning_user"
LINES = "select id::text || ' ' || at || who || what || target || detail::text from planning_event order by id"
accounts, lines = sql(ACCOUNTS), sql(LINES)

start("now")
wants("no account is made or changed by it, but for the second who publishes: an engineer now", sql(ACCOUNTS) == accounts and sql("select username || is_superuser from planning_user where engineer") == "bethfalse")
wants("whoever only reads takes an Excel file as before, and that is written down", takes_a_file() == 200 and sql('select username, "right", by_id is null from team_grant join planning_user u on u.id = user_id order by 1') == "beth|publish|t\nrita|export|t")
wants("every line of the activity is there, and the database refuses to change one", sql(LINES).startswith(lines) and stays("planning_event"))
print("   the pages say of the steps:", ask("GET", "/api/revision")["steps"], flush=True)
until("the plan in use gets its steps by itself, within a minute", steps_there, 60)
until("every plan does", all_there, 60)
wants("none is given up", sql(CANNOT) == "0")
wants("nobody is told that the plan changed, and Materials shows the same", revision() == number and page() == seen)
publish(waiting)
wants("the preview that waited is published", plans() == {first, second, waiting})
until("and has its steps", steps_there, 60)
wants("something waits in them", all(int(sql(f"select count(*) from planning_wait where batch_id = {p}")) for p in plans()))
sql("insert into planning_note (kind, about, choice, words, at, version, by_id) select 'reason', 'P/MO/00001', '', '', now(), 1, id from planning_user where username = 'ann'")
seen, waiting_with_steps = page(), upload(4)

start("before")
wants("the version before shows the same plan", page() == seen)
wants("whoever only reads takes an Excel file from it too", takes_a_file() == 200)
use(first)
wants("it goes back to an older plan, one with steps", page() != seen)
wants("it compares the waiting preview again, and writes it over", looked_at() == waiting_with_steps)
publish(waiting_with_steps)
say(f"/api/uploads/{upload(5)}/withdraw")
wants("it publishes that, and drops an upload", len(plans()) == 4 and ask("GET", "/api/data")["upload"] is None)
use(second)
for n in range(6, 15):
    publish(upload(n))
compose("restart", "worker")  # it cleans up as soon as it starts
until("it cleans up: the plans that had steps are deleted", lambda: sql(f"select count(*) from planning_batch where id in ({first}, {second}, {waiting})") == "0", 60)
if not (FOLDER["before"] / "backend/planning/migrations/0002_steps.py").exists():
    wants("rows of theirs are left, as was to be expected", sql(f"select {LEFT}") != "0")
seen, kept = page(), plans()

start("now")
until("every plan gets its steps", all_there, 120)
until("no row is left without its plan", lambda: sql(f"select {LEFT}") == "0", 30)
wants("none is given up", sql(CANNOT) == "0" and steps_there())
wants("the one that was written by both has the waits of its orders and no others", waiting_with_steps in plans() and sql(UNLIKE) == "0")
wants("the same plans, and the same figures", plans() == kept and page() == seen)
wants("what somebody wrote is still there", sql("select count(*) from planning_note") == "1")
wants("and every line of the activity, those of the version before as done", sql(LINES).startswith(lines) and sql("select distinct result from planning_event") == "done" and stays("planning_event"))
wants("whoever only reads takes an Excel file here again", takes_a_file() == 200 and sql(ACCOUNTS) == accounts)
publish(upload(15))
wants("a new plan has its steps at once", steps_there())

# The list of excluded materials (R042): here no page has such a material, and the version before can still show it. So
# what both must say the same is every other one.
key, held = max(rows().items(), key=lambda x: x[1]["waiting"] or 0)
chosen, others = [{"code": key[0], "uom": key[1]}], lambda: Page({k: x for k, x in rows().items() if k != key})
there = others()
wants("a material holds orders", held["waiting"] > 0)
wants("before the press it says how many orders wait for it", say("/api/excluded/look", codes=chosen)["held"] > 0)
shown = ask("GET", "/api/revision")
say("/api/excluded", codes=chosen, why="Bought by the workshop itself", version=ask("GET", "/api/excluded")["version"], revision=shown["revision"], written=shown["written"])
until("it is excluded, and every plan is judged again", judged, 60)
wants("no page has it, and every quantity of the others is the same", key not in rows() and others() == there)
kept = plans()

start("before")
wants("the version before shows the same of the others", others() == there)
use(min(kept))
publish(upload(16))
seen = others()

start("now")
until("the plan of the version before is judged with the list", judged, 120)
wants("the list is still there", listed() == [key] and key not in rows())
wants("the waits of the orders are as many as they say", sql(UNLIKE) == "0" and sql(CANNOT) == "0")
say("/api/excluded/back", codes=chosen, version=ask("GET", "/api/excluded")["version"])
until("it counts again, and every plan is judged again", judged, 60)
wants("it is there again, and the others are as the version before had them", not listed() and others() == seen and rows()[key]["conditions"] != ["excluded"])

# A need that stands in an order and in a reservation (R046): the version before does not know what was taken off, and
# its figures are the ones without it.
def pair():
    (row,) = ask("GET", f"/api/pairs?revision={revision()}")["rows"]
    return ask("GET", "/api/pairs/{}/{}?revision={}".format(*row["pair"], revision()))


def decide(what, **data):
    p = pair()
    say(f"/api/pairs/{what}", revision=revision(), pair=p["pair"], version=p["version"], **data)


worked = lambda: ask("GET", "/api/revision")["judging"] == "ready"
taken = lambda: ask("GET", "/api/data").get("takenOff", 0)
with_pair = publish(upload(17, twice=True))
in_full, p = page(), pair()
off = [{"keep": c["keep"], "reduce": c["reduce"], "qty": c["most"]} for c in p["reduces"]["reservation"]]
wants("an order is found in a reservation, and both count in full", p["look"] and len(off) > 1 and not taken())
decide("approve", off=off, proof="Both are written on the sales order")
until("what is written twice is taken off, and the plan worked out again", worked, 60)
once = page()
wants("the figures are smaller by it", once != in_full and taken() == len(off))

start("before")
wants("the version before shows the plan without what was taken off", page() == once)
publish(upload(18, twice=True))
wants("and publishes files that say it again", page() != once)

start("now")
until("every plan is judged", judged, 120)
wants("in the plan of the version before nothing is decided", not taken() and pair()["look"])
use(with_pair)
wants("the plan before it has its deductions, and their proof", page() == once and taken() == len(off) and pair()["off"][0]["proof"] == "Both are written on the sales order")
decide("undo")
until("they are undone, and the plan is worked out again", worked, 60)
wants("both count in full, as before", page() == in_full and not taken() and sql(CANNOT) == "0")
PY
echo "There, back, and there again: nothing is lost."
