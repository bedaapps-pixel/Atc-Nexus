/** The assistant in place of the server: it says what the real one said (ai.ts), to whatever is asked, after a moment. */
import { plainOf } from "../ai";
import type { AiSettings, Asked, Colleague, Mine, Opening, Place, Ran, Talked, TalkRow } from "../api/ai";
import { createFormat } from "hadi-ui";
import { aiAnswers as real } from "./ai";
import { MyReportsMade } from "./my-reports";

type Said = [number, unknown];
/** So many readings until the answer is there, and what it does at each. */
const MEANWHILE = ["", "Looking for it", "Looking at it"];

/** Asked on My dashboard, or for it: then the card stands there with the answer. */
const forBoard = (question: string, place: Place | null) => /dashboard|داشبورد/i.test(question) || !!place?.board;
const answerTo = (question: string, revision: number): Asked["answer"] => {
  const { report, alert, task, message, exclude } = real.makes as unknown as Record<keyof typeof real.makes, Asked>;
  const { list, letter, exclude: filled, task: given } = real.runs as unknown as Record<"list" | "letter" | "exclude" | "task", Asked>;
  const run = /^open the message|رسالة/i.test(question) ? letter : /^open|^افتح/i.test(question) ? list : /^show me how .*exclude/i.test(question) ? filled : /^prepare a task/i.test(question) ? given : null;
  // Of the plan that is shown: steps for another one are not carried out.
  if (/overdue incoming/i.test(question)) return { ...MyReportsMade.asked!, plan: { ...MyReportsMade.asked!.plan, revision } };
  if (run) return { ...run.answer!, plan: { ...run.answer!.plan, revision } };
  const one = /exclude|استبعد/i.test(question) ? exclude : /excel|pdf|every/i.test(question) ? report : /tell me when/i.test(question) ? alert : /task/i.test(question) ? task : /^write/i.test(question) ? message : null;
  return (one ?? (real.answers[/this page|الصفحة دي/i.test(question) ? 3 : /month|chart|شهر|شارت/i.test(question) ? 2 : /[\u0600-\u06ff]/.test(question) ? 1 : 0] as unknown as Asked)).answer;
};
type Kept = Omit<TalkRow, "says" | "open"> & { asks: (Asked & { read: number; board?: boolean })[] };
const format = createFormat("en-GB", "latn");

export class Assistant {
  private talks: Kept[] = [];
  private people: Colleague[] = structuredClone(real.people.people);
  private settings: AiSettings = structuredClone(real.settings);
  private refused = false;
  private mine: Mine = structuredClone(real.mine);
  /** `before`: there are conversations from before, and one answer that a colleague shared. */
  constructor(private readonly is: "" | "off" | "day" | "fails", private readonly another: boolean, voice = false, private readonly before = false, private readonly revision = () => 1, private readonly onBoard = () => {}) {
    if (before) this.talks = real.list.talks.map((x, i) => ({ ...x, asks: [{ ...structuredClone(real.answers[real.answers.length - 1 - i]! as unknown as Asked), read: 0 }] }));
    this.settings.voice = voice;
    if (is === "off") this.settings = { ...this.settings, there: false, trouble: "none" };
    if (is === "off") this.mine = { there: false, regulars: [], papers: [] };
  }

  /** Null: it is none of these addresses. */
  answer(path: string, ask: URLSearchParams, body: Record<string, unknown>): Said | null {
    if (path === "/api/ai") return [200, this.opening()];
    if (path === "/api/ai/ask") return this.ask(body as { key: string; question: string; talk?: string; place: Place | null });
    if (path === "/api/ai/talks") return [200, this.list(ask)];
    const [, kind, key, does] = /^\/api\/ai\/(talks|answers)\/([^/]+)(?:\/(\w+))?$/.exec(path) ?? [];
    if (kind === "talks") {
      const of = this.talks.find((x) => x.key === key);
      if (!of) return [404, { code: "gone", message: "This conversation is not there any more." }];
      if (!does) return [200, this.read(of)];
      if (body.remove) return (this.talks = this.talks.filter((x) => x !== of)), [200, { key }];
      Object.assign(of, "title" in body ? { title: body.title } : { pinned: body.pinned });
      return [200, { key }];
    }
    if (kind === "answers") {
      if (does === "people") return [200, { people: this.people }];
      if (does === "share") return (this.people = this.people.map((p) => ({ ...p, has: (body.to as number[]).includes(p.id) }))), [200, {}];
      return key === real.shared.one.ask.key ? [200, real.shared.one] : [404, { code: "gone", message: "This answer is not shared with you any more." }];
    }
    const of = this.talks.find((t) => t.asks.some((x) => x.key === body.key));
    const one = of?.asks.find((x) => x.key === body.key);
    if (path === "/api/ai/stop" && of && one) return (one.state = "stopped"), (one.doing = ""), [200, this.talk(of)];
    if (path === "/api/ai/rate" && of && one) return (one.good = body.good as boolean), [200, this.talk(of)];
    if (path === "/api/ai/do" && of && one) return (one.did = { ...one.did, [body.symbol as string]: this.did(one, !!body.yes) }), [200, this.talk(of)];
    if (path === "/api/ai/ran" && of && one) return this.ran(of, one, body.symbol as string, body.how as Ran, (body.steps as number) ?? 0, !!body.again);
    if (path === "/api/ai/mine") return [200, this.mine];
    const regular = /^\/api\/ai\/regulars\/(\d+)$/.exec(path);
    if (regular) return this.changeRegular(Number(regular[1]), body);
    if (path === "/api/ai/settings") return "version" in body ? this.change(body as { version: number; month: number | null; day: number | null }) : [200, this.settings];
    if (path === "/api/ai/voice") return (this.settings = { ...this.settings, voice: !!body.on }), [200, this.settings];
    const person = /^\/api\/ai\/people\/(\d+)$/.exec(path);
    if (person) {
      this.settings = { ...this.settings, people: this.settings.people.map((p) => (p.id === Number(person[1]) ? { ...p, on: !!body.on } : p)) };
      return [200, this.settings];
    }
    return null;
  }

  private opening(): Opening {
    const closed = this.is === "off" ? real.off : this.is === "day" ? real.day : real.opening;
    const last = this.talks.find((t) => t.asks.length && !this.before);
    return { why: closed.why, words: closed.words, voice: this.settings.voice, talk: last ? this.talk(last) : null };
  }
  private talk = ({ key, title, asks }: Kept): Talked => ({ key, title, asks: structuredClone(asks) });
  private list(ask: URLSearchParams) {
    const [find, kind, id] = [(ask.get("find") ?? "").toLowerCase(), ask.get("kind"), ask.get("id")];
    const fits = (x: Kept) => (!id || x.about.some((a) => a.kind === kind && a.id === id)) && `${x.title} ${x.asks.map((a) => a.question).join(" ")}`.toLowerCase().includes(find);
    const row = ({ asks, ...x }: Kept): TalkRow => {
      const { answer, state } = asks.at(-1)!;
      return { ...x, says: answer ? plainOf(answer, format).split("\n")[0]! : "", open: state === "waiting" || state === "working" };
    };
    const shared = this.before && !id ? real.shared.rows.filter((x) => x.title.toLowerCase().includes(find)) : [];
    return { talks: this.talks.filter(fits).map(row).sort((a, b) => Number(b.pinned) - Number(a.pinned)), shared };
  }
  private ask({ key, question, talk, place }: { key: string; question: string; talk?: string; place: Place | null }): Said {
    if (this.is === "off" || this.is === "day") return [409, { code: this.is, message: real[this.is].words }];
    let of = this.talks.find((t) => t.key === talk || t.asks.some((x) => x.key === key));
    if (!of) {
      const about = place?.kind && place.id ? [{ kind: place.kind, id: place.id }] : [];
      of = { key: this.talks.some((t) => t.key === real.waiting.key) ? crypto.randomUUID() : real.waiting.key, title: question.slice(0, 70), at: new Date().toISOString(), pinned: false, about, asks: [] };
    }
    if (!of.asks.some((x) => x.key === key)) of.asks.push({ ...real.waiting.asks[0]!, key, question, read: 0, board: forBoard(question, place) });
    this.talks = [of, ...this.talks.filter((t) => t !== of)];
    return [200, this.talk(of)];
  }
  private read(of: Kept): Talked {
    const last = of.asks.at(-1);
    if (last && (last.state === "waiting" || last.state === "working")) {
      if (last.read < MEANWHILE.length) Object.assign(last, { state: "working", doing: MEANWHILE[last.read++] });
      else if (this.is === "fails") Object.assign(last, { state: "failed", why: real.failed.asks[0]!.why, doing: "" });
      else {
        if (last.board) this.onBoard();
        Object.assign(last, { state: "done", doing: "", answer: last.board ? real.makes.board.answer : answerTo(last.question, this.revision()) });
      }
    }
    return this.talk(of);
  }
  private ran(of: Kept, one: Asked & { read: number }, symbol: string, ran: Ran, steps: number, again: boolean): Said {
    if (ran === "begun" && one.did[symbol] && !again) return [409, { code: "ran", message: "These steps were carried out already." }];
    one.did = { ...one.did, [symbol]: { at: "2026-12-21T06:09:00Z", ran, steps } };
    return [200, this.talk(of)];
  }
  private did(one: Asked, yes: boolean) {
    const at = "2026-12-21T06:09:00Z";
    if (!yes) return { at, no: true as const };
    const [report, alert] = real.did;
    if (one.answer?.text === real.makes.exclude.answer.text) return { at, list: 1 };
    return one.answer?.text === real.makes.task.answer.text ? { at, task: 1 } : one.answer?.text === real.makes.alert.answer.text ? alert!.p1! : report!.p1!;
  }
  private changeRegular(id: number, { version, remove, now, ...to }: Record<string, unknown>): Said {
    const of = this.mine.regulars.find((r) => r.id === id);
    if (!of) return [404, { code: "gone", message: "This is not there any more: it was removed in another window." }];
    if (this.another && !this.refused) {
      this.refused = true;
      of.version += 1;
    }
    if (of.version !== version) return [409, { code: "changed", message: "This was changed in another window. Look at it as it is now." }];
    // Asked for now: the next reading finds it made.
    if (now) {
      const next = this.mine;
      this.mine = { ...next, regulars: next.regulars.map((r) => (r.id === id ? { ...r, last: "sent" as const, lastAt: "2026-12-21T06:12:00Z" } : r)) };
      return [200, { ...next, regulars: next.regulars.map((r) => (r.id === id ? { ...r, making: true } : r)) }];
    }
    this.mine = { ...this.mine, regulars: this.mine.regulars.flatMap((r) => (r.id !== id ? [r] : remove ? [] : [{ ...r, ...to, version: r.version + 1 }])) };
    return [200, this.mine];
  }
  private change({ version, month, day }: { version: number; month: number | null; day: number | null }): Said {
    if (this.another && !this.refused) {
      this.refused = true;
      this.settings = { ...this.settings, version: this.settings.version + 1, day: 30 };
    }
    if (version !== this.settings.version) return [real.changed.status, real.changed.body];
    this.settings = { ...this.settings, version: version + 1, day, month: { ...this.settings.month, most: month } };
    return [200, this.settings];
  }
}
