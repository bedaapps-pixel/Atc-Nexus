/** The team in place of the server: it begins with what the real one said (team.ts), and remembers what is done to it. */
import type { Account, AccountForm, Profile, ProfileForm } from "../api/accounts";
import type { Activity } from "../api/activity";
import type { Faults } from "../api/faults";
import type { Notices } from "../api/notices";
import type { AboutKey, Named, TaskDetail, TaskForm, TaskLine, TaskRow, TaskView } from "../api/tasks";
import { among, partsOf } from "../several";
import { teamAnswers as real } from "./team";

type Said = [number, unknown];
/** The pictures are at addresses that nobody made up. */
const withoutPhotos = <T,>(of: T): T => JSON.parse(JSON.stringify(of, (k, v: unknown) => (k === "photo" ? null : v))) as T;
/** Whatever is done here is done on the day on which the real answers were read. */
const NOW = "2026-12-21T08:00:00Z";
/** More lines than one page has, the older ones a day apart. */
const LINES = 230;
const KINDS: Record<string, RegExp> = { sign_in: /^Signed/, accounts: /account|password|photo/, rights: /rights/, plan: /plan|files$/, files: /Excel/ };

export class Team {
  private accounts: Account[] = structuredClone(real.accounts.accounts).map((a) => ({ ...a, photo: null }));
  private readonly rows: Activity["rows"];
  private faults: Faults = structuredClone(real.faults);
  private tasks: TaskDetail[] = withoutPhotos(real.tasks.one);
  private notices: Notices["rows"];

  /** `me`: by the number of the account. `all`: may do with every task what whoever has it may. */
  constructor(private readonly is: { none: boolean; another: boolean; me: number; all: boolean }) {
    const some = real.activity.rows.map((r) => ({ ...r, who: { ...r.who, photo: null } }));
    this.rows = Array.from({ length: LINES }, (_, i) => {
      const r = some[i % some.length]!;
      return { ...r, id: LINES - i, at: new Date(Date.parse(r.at) - 86_400_000 * Math.floor(i / some.length)).toISOString() };
    });
    this.notices = withoutPhotos(is.none ? [] : is.all ? real.notices.mine.rows : real.notices.reads.rows);
    if (is.none) [this.faults, this.tasks] = [{ rows: [], new: 0 }, []];
  }

  /** Null: it is none of these addresses. */
  answer(path: string, ask: URLSearchParams, body: Record<string, unknown>): Said | null {
    const sent = Object.keys(body).length > 0;
    if (path === "/api/activity") return [200, this.lines(ask)];
    if (path === "/api/activity.xlsx") return [200, body];
    if (path === "/api/faults") return [200, sent ? { number: "E-4" } : this.faults];
    const seen = /^\/api\/faults\/(\d+)\/seen$/.exec(path);
    if (seen) return this.look(Number(seen[1]));
    if (path === "/api/people") return [200, { people: this.accounts.filter((a) => a.state !== "closed").map(({ id, fullName, position, photo }) => ({ id, fullName, position, photo })) }];
    if (path === "/api/me/profile") return sent ? this.saysOfMe(body as unknown as ProfileForm & { version: number }) : [200, this.mine()];
    if (path === "/api/me/photo") return [200, { photo: null }];
    if (path === "/api/accounts") return sent ? this.make(body as unknown as AccountForm & { name: string }) : [200, { ...real.accounts, accounts: this.counted() }];
    if (path === "/api/notices") return [200, { rows: this.notices, next: null, ...this.unread() }];
    if (path === "/api/notices/read") return this.mark(body);
    if (path.startsWith("/api/tasks")) return this.ofTasks(path, ask, body, sent);
    const one = /^\/api\/accounts\/(\d+)(?:\/(password|close|open))?$/.exec(path);
    return one && this.change(Number(one[1]), one[2], body);
  }

  private lines(ask: URLSearchParams): Activity {
    const is = (name: string) => ask.get(name) ?? "";
    const words = is("q").toLowerCase().split(/\s+/);
    const fits = this.rows.filter(
      (r) =>
        among(is("who"))(r.who.name) &&
        (!is("kind") || partsOf(is("kind")).some((k) => KINDS[k]?.test(r.did))) &&
        (!is("from") || r.at.slice(0, 10) >= is("from")) &&
        (!is("to") || r.at.slice(0, 10) <= is("to")) &&
        words.every((w) => `${r.who.fullName} ${r.did} ${r.about}`.toLowerCase().includes(w)),
    );
    const { size, people, kinds } = real.activity;
    const page = Number(ask.get("page") ?? 1);
    return { total: fits.length, size, before: LINES + 1, rows: fits.slice((page - 1) * size, page * size), people, kinds };
  }

  // ------------------------------------------------------------------ tasks

  /** For the question of the minute. */
  glance = () => ({ mine: this.views().mine.length, touched: this.tasks.map((t) => t.touched).sort().at(-1) ?? null, ...this.unread() });
  private unread() {
    const fresh = this.notices.filter((n) => !n.read);
    return { unread: fresh.length, newest: fresh[0]?.id ?? null };
  }
  private mark({ until, one }: { until?: number; one?: number }): Said {
    this.notices = this.notices.map((n) => (n.id === one || n.id <= (until ?? 0) ? { ...n, read: true } : n));
    return [200, this.unread()];
  }
  private views = (): Record<TaskView, TaskDetail[]> => {
    const open = this.tasks.filter((t) => !t.done).sort((a, b) => b.pending - a.pending || a.id - b.id);
    return { mine: open.filter((t) => t.person.id === this.is.me), team: open, done: this.tasks.filter((t) => t.done).reverse() };
  };
  private named(id: number): Named {
    const { fullName, photo } = this.accounts.find((a) => a.id === id)!;
    return { id, fullName, photo };
  }
  private seen = (t: TaskDetail): TaskDetail => ({ ...t, mayDo: !t.done && (this.is.all || t.person.id === this.is.me) });
  /** What a list says of it: all but what stands in the panel alone. */
  private row = (t: TaskDetail) => Object.fromEntries(Object.entries(t).filter(([k]) => k in real.tasks.team.rows[0]!)) as unknown as TaskRow;

  private ofTasks(path: string, ask: URLSearchParams, body: Record<string, unknown>, sent: boolean): Said {
    if (path === "/api/tasks/about") {
      const of = this.tasks.filter((t) => t.about?.kind === ask.get("kind") && t.about.key === ask.get("key"));
      return [200, { rows: of.filter((t) => !t.done).map((t) => this.row(this.seen(t))), done: of.filter((t) => t.done).length }];
    }
    if (path === "/api/tasks" && !sent) {
      const views = this.views();
      const view = (ask.get("view") ?? "mine") as TaskView;
      const words = (ask.get("q") ?? "").toLowerCase().split(/\s+/);
      const rows = views[view].filter((t) => among(ask.get("who") ?? "")(String(t.person.id)) && words.every((w) => `${t.title} ${t.words} ${t.about?.label ?? ""} ${t.person.fullName}`.toLowerCase().includes(w)));
      return [200, { view, total: rows.length, counts: { mine: views.mine.length, team: views.team.length, done: views.done.length }, rows: rows.map((t) => this.row(this.seen(t))), next: null }];
    }
    if (path === "/api/tasks") return this.give(body as unknown as TaskForm & { who: number; about: AboutKey | null });
    const [, id, what] = /^\/api\/tasks\/(\d+)(?:\/(\w+))?$/.exec(path) ?? [];
    const now = this.tasks.find((t) => t.id === Number(id));
    if (!now) return [404, { code: "gone", message: "There is no such task." }];
    return what ? this.act(now, what, body) : [200, this.seen(now)];
  }

  private give({ title, words, due, who, about }: TaskForm & { who: number; about: AboutKey | null }): Said {
    const [by, person, id] = [this.named(this.is.me), this.named(who), this.tasks.length + 1];
    const like = this.tasks.find((t) => t.about?.kind === about?.kind);
    const says = about && like?.now ? { ...like.now, label: about.key.split("|")[0]! } : null;
    const task: TaskDetail = {
      id, title, words, due, about: about && { ...about, label: says?.label ?? about.key }, person, by, pending: 0, days: 0, late: false, at: NOW, touched: NOW, done: null, version: 1, mayDo: true,
      turns: [{ person, since: NOW, until: null, days: 0 }], history: [{ id: id * 100, kind: "made", by, at: NOW, words: "", change: null }], then: says, now: says,
    };
    this.tasks = [...this.tasks, task];
    return [200, this.seen(task)];
  }

  private act(now: TaskDetail, what: string, body: Record<string, unknown>): Said {
    const by = this.named(this.is.me);
    const line = { id: now.id * 100 + now.history.length, by, at: NOW, words: "" };
    const keep = (more: Partial<TaskDetail>, last: TaskLine): Said => {
      const next: TaskDetail = { ...now, touched: NOW, ...more, history: [...now.history, last] };
      this.tasks = this.tasks.map((t) => (t.id === now.id ? next : t));
      return [200, this.seen(next)];
    };
    if (what === "say") return keep({}, { ...line, kind: "said", words: String(body.words), change: null });
    const { changed, done, same_person } = real.tasks.refusals;
    const version = now.version + 1;
    if (this.is.another || body.version !== now.version) return [409, { ...changed.body, task: this.seen({ ...now, version }) }];
    if (!this.seen(now).mayDo && !now.done) return [403, { code: "not_allowed", message: "Only the person who has this task can do that, or a Super Admin." }];
    if (now.done) return [409, { ...done.body, task: this.seen(now) }];
    if (what === "done") return keep({ version, done: { at: NOW, by }, now: null, turns: now.turns.map((t) => ({ ...t, until: t.until ?? NOW })) }, { ...line, kind: "done", change: null });
    if (what === "hand") {
      const person = this.named(Number(body.who));
      if (person.id === now.person.id) return [409, { ...same_person.body, message: `${person.fullName} has this task already, so nothing was changed.` }];
      return keep({ version, person, pending: 0, turns: [...now.turns.map((t) => ({ ...t, until: t.until ?? NOW })), { person, since: NOW, until: null, days: 0 }] }, { ...line, kind: "handed", change: { from: now.person.fullName, to: person.fullName } });
    }
    const { title, words, due } = body as unknown as TaskForm;
    return keep({ version, title, words, due }, { ...line, kind: "changed", change: { ...(title !== now.title && { title: [now.title, title] }), ...(words !== now.words && { words: [now.words, words] }), ...(due !== now.due && { due: [now.due, due] }) } });
  }

  // ------------------------------------------------------------------ errors and accounts

  private look(id: number): Said {
    if (this.is.another) return [409, { code: "changed", message: "It happened again since this page was read. Look at it as it is now.", list: this.faults }];
    const rows = this.faults.rows.map((f) => (f.id === id ? { ...f, new: false, seenAt: f.last, seenBy: "Ann Planner" } : f));
    this.faults = { rows, new: rows.filter((f) => f.new).length };
    return [200, this.faults];
  }

  private counted = () => this.accounts.map((a) => ({ ...a, openTasks: this.tasks.filter((t) => !t.done && t.person.id === a.id).length }));
  /** What a person is told of themselves. */
  private mine(): Profile {
    const me = this.accounts.find((a) => a.id === this.is.me)!;
    return Object.fromEntries(Object.keys(real.profile).map((k) => [k, me[k as keyof Account]])) as unknown as Profile;
  }
  private saysOfMe({ version, ...said }: ProfileForm & { version: number }): Said {
    const now = this.mine();
    if (this.is.another || version !== now.version) return [409, { ...real.refusals.changed.body, account: undefined, profile: { ...now, position: "Planning engineer", version: now.version + 1 } }];
    if (said.email && !said.email.includes("@")) return [real.refusals.email.status, real.refusals.email.body];
    this.accounts = this.accounts.map((a) => (a.id === now.id ? { ...a, ...said, version: version + 1 } : a));
    return [200, this.mine()];
  }
  private make({ name, fullName, role, given, position, department, email }: AccountForm & { name: string }): Said {
    if (this.accounts.some((a) => a.name === name)) return [real.refusals.taken.status, real.refusals.taken.body];
    const account: Account = { ...real.made.account, id: this.accounts.length + 1, name, fullName, role, given, position, department, email };
    this.accounts = [...this.accounts, account].sort((a, b) => a.fullName.localeCompare(b.fullName));
    return [200, { account, password: real.made.password }];
  }

  private change(id: number, what: string | undefined, body: Record<string, unknown>): Said {
    const now = this.accounts.find((a) => a.id === id);
    if (!now) return [404, { code: "gone", message: "There is no such account." }];
    const version = now.version + 1;
    if (this.is.another || body.version !== now.version) return [409, { ...real.refusals.changed.body, account: { ...this.counted().find((a) => a.id === id)!, ...(this.is.another && { version, department: "Stores" }) } }];
    const open = this.tasks.filter((t) => !t.done && t.person.id === id);
    if (what === "close" && open.length) {
      if (body.handTo === undefined || body.handTo === id) return [409, { ...real.tasks.refusals.handTo.body, message: `${now.fullName} has open tasks: ${open.length}. Choose who takes them, then close the account.`, account: { ...now, openTasks: open.length } }];
      for (const t of open) this.act(t, "hand", { version: t.version, who: body.handTo });
    }
    if (now.last && (what === "close" || (!what && body.role !== now.role))) return [real.refusals.last.status, real.refusals.last.body];
    const next: Account = { ...now, ...(!what && (body as Partial<Account>)), version, last: now.last, state: what === "close" ? "closed" : what === "password" || (what === "open" && !now.lastSignIn) ? "waits" : what === "open" ? "open" : now.state };
    this.accounts = this.accounts.map((a) => (a.id === id ? next : a));
    return [200, what === "password" ? { account: next, password: real.password.password } : { account: next }];
  }
}
