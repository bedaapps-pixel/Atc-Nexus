/** The assistant in place of the server: it says what the real one said (ai.ts), to whatever is asked, after a moment. */
import type { AiSettings, Asked, Mine, Opening, Talked } from "../api/ai";
import { aiAnswers as real } from "./ai";

type Said = [number, unknown];
/** So many readings until the answer is there, and what it does at each. */
const MEANWHILE = ["", "Looking for it", "Looking at it"];

const answerTo = (question: string): Asked["answer"] => {
  const { report, alert, task, message, exclude } = real.makes as unknown as Record<keyof typeof real.makes, Asked>;
  const one = /exclude|استبعد/i.test(question) ? exclude : /excel|pdf|every/i.test(question) ? report : /tell me when/i.test(question) ? alert : /task/i.test(question) ? task : /^write/i.test(question) ? message : null;
  return (one ?? (real.answers[/month|chart|شهر|شارت/i.test(question) ? 2 : /[\u0600-\u06ff]/.test(question) ? 1 : 0] as unknown as Asked)).answer;
};
export class Assistant {
  private asks: (Asked & { read: number })[] = [];
  private settings: AiSettings = structuredClone(real.settings);
  private refused = false;
  private mine: Mine = structuredClone(real.mine);
  constructor(private readonly is: "" | "off" | "day" | "fails", private readonly another: boolean, voice = false) {
    this.settings.voice = voice;
    if (is === "off") this.settings = { ...this.settings, there: false, trouble: "none" };
    if (is === "off") this.mine = { there: false, regulars: [], papers: [] };
  }

  /** Null: it is none of these addresses. */
  answer(path: string, body: Record<string, unknown>): Said | null {
    if (path === "/api/ai") return [200, this.opening()];
    if (path === "/api/ai/ask") return this.ask(body as { key: string; question: string; talk?: string });
    if (path.startsWith("/api/ai/talks/")) return [200, this.read()];
    const one = this.asks.find((x) => x.key === body.key);
    if (path === "/api/ai/stop" && one) return (one.state = "stopped"), (one.doing = ""), [200, this.talk()];
    if (path === "/api/ai/rate" && one) return (one.good = body.good as boolean), [200, this.talk()];
    if (path === "/api/ai/do" && one) return (one.did = { ...one.did, [body.symbol as string]: this.did(one, !!body.yes) }), [200, this.talk()];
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
    return { why: closed.why, words: closed.words, voice: this.settings.voice, talk: this.asks.length ? this.talk() : null };
  }
  private talk = (): Talked => ({ key: real.waiting.key, asks: structuredClone(this.asks) });
  private ask({ key, question, talk }: { key: string; question: string; talk?: string }): Said {
    if (this.is === "off" || this.is === "day") return [409, { code: this.is, message: real[this.is].words }];
    if (!talk) this.asks = [];
    if (!this.asks.some((x) => x.key === key)) this.asks.push({ ...real.waiting.asks[0]!, key, question, read: 0 });
    return [200, this.talk()];
  }
  private read(): Talked {
    const last = this.asks.at(-1);
    if (last && (last.state === "waiting" || last.state === "working")) {
      if (last.read < MEANWHILE.length) Object.assign(last, { state: "working", doing: MEANWHILE[last.read++] });
      else if (this.is === "fails") Object.assign(last, { state: "failed", why: real.failed.asks[0]!.why, doing: "" });
      else {
        Object.assign(last, { state: "done", doing: "", answer: answerTo(last.question) });
      }
    }
    return this.talk();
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
