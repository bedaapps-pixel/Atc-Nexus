/** The team in place of the server: it begins with what the real one said (team.ts), and remembers what is done to it. */
import type { Account, AccountForm } from "../api/accounts";
import type { Activity } from "../api/activity";
import type { Faults } from "../api/faults";
import { teamAnswers as real } from "./team";

type Said = [number, unknown];
/** More lines than one page has, the older ones a day apart. */
const LINES = 230;
const KINDS: Record<string, RegExp> = { sign_in: /^Signed/, accounts: /account|password|photo/, rights: /rights/, plan: /plan|files$/, files: /Excel/ };

export class Team {
  private accounts: Account[] = structuredClone(real.accounts.accounts).map((a) => ({ ...a, photo: null }));
  private readonly rows: Activity["rows"];
  private faults: Faults = structuredClone(real.faults);

  constructor(private readonly is: { none: boolean; another: boolean }) {
    const some = real.activity.rows.map((r) => ({ ...r, who: { ...r.who, photo: null } }));
    this.rows = Array.from({ length: LINES }, (_, i) => {
      const r = some[i % some.length]!;
      return { ...r, id: LINES - i, at: new Date(Date.parse(r.at) - 86_400_000 * Math.floor(i / some.length)).toISOString() };
    });
    if (is.none) this.faults = { rows: [], new: 0 };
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
    if (path === "/api/me/profile") return [200, real.profile];
    if (path === "/api/accounts") return sent ? this.make(body as unknown as AccountForm & { name: string }) : [200, { ...real.accounts, accounts: this.accounts }];
    const one = /^\/api\/accounts\/(\d+)(?:\/(password|close|open))?$/.exec(path);
    return one && this.change(Number(one[1]), one[2], body);
  }

  private lines(ask: URLSearchParams): Activity {
    const is = (name: string) => ask.get(name) ?? "";
    const words = is("q").toLowerCase().split(/\s+/);
    const fits = this.rows.filter(
      (r) =>
        (!is("who") || r.who.name === is("who")) &&
        (!is("kind") || !!KINDS[is("kind")]?.test(r.did)) &&
        (!is("from") || r.at.slice(0, 10) >= is("from")) &&
        (!is("to") || r.at.slice(0, 10) <= is("to")) &&
        words.every((w) => `${r.who.fullName} ${r.did} ${r.about}`.toLowerCase().includes(w)),
    );
    const { size, people, kinds } = real.activity;
    const page = Number(ask.get("page") ?? 1);
    return { total: fits.length, size, before: LINES + 1, rows: fits.slice((page - 1) * size, page * size), people, kinds };
  }

  private look(id: number): Said {
    if (this.is.another) return [409, { code: "changed", message: "It happened again since this page was read. Look at it as it is now.", list: this.faults }];
    const rows = this.faults.rows.map((f) => (f.id === id ? { ...f, new: false, seenAt: f.last, seenBy: "Ann Planner" } : f));
    this.faults = { rows, new: rows.filter((f) => f.new).length };
    return [200, this.faults];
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
    if (this.is.another || body.version !== now.version) return [409, { ...real.refusals.changed.body, account: { ...now, version } }];
    if (now.last && (what === "close" || (!what && body.role !== now.role))) return [real.refusals.last.status, real.refusals.last.body];
    const next: Account = { ...now, ...(!what && (body as Partial<Account>)), version, state: what === "close" ? "closed" : what ? "waits" : now.state };
    this.accounts = this.accounts.map((a) => (a.id === id ? next : a));
    return [200, what === "password" ? { account: next, password: real.password.password } : { account: next }];
  }
}
