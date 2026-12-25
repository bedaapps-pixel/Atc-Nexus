/** The assistant in place of the server: it says what the real one said (ai.ts), to whatever is asked, after a moment. */
import type { AiSettings, Asked, Opening, Talked } from "../api/ai";
import { aiAnswers as real } from "./ai";

type Said = [number, unknown];
/** So many readings until the answer is there, and what it does at each. */
const MEANWHILE = ["", "Looking for it", "Looking at it"];

export class Assistant {
  private asks: (Asked & { read: number })[] = [];
  private settings: AiSettings = structuredClone(real.settings);
  private refused = false;
  constructor(private readonly is: "" | "off" | "day" | "fails", private readonly another: boolean) {
    if (is === "off") this.settings = { ...this.settings, there: false, trouble: "none" };
  }

  /** Null: it is none of these addresses. */
  answer(path: string, body: Record<string, unknown>): Said | null {
    if (path === "/api/ai") return [200, this.opening()];
    if (path === "/api/ai/ask") return this.ask(body as { key: string; question: string; talk?: string });
    if (path.startsWith("/api/ai/talks/")) return [200, this.read()];
    const one = this.asks.find((x) => x.key === body.key);
    if (path === "/api/ai/stop" && one) return (one.state = "stopped"), (one.doing = ""), [200, this.talk()];
    if (path === "/api/ai/rate" && one) return (one.good = body.good as boolean), [200, this.talk()];
    if (path === "/api/ai/settings") return "version" in body ? this.change(body as { version: number; month: number | null; day: number | null }) : [200, this.settings];
    const person = /^\/api\/ai\/people\/(\d+)$/.exec(path);
    if (person) {
      this.settings = { ...this.settings, people: this.settings.people.map((p) => (p.id === Number(person[1]) ? { ...p, on: !!body.on } : p)) };
      return [200, this.settings];
    }
    return null;
  }

  private opening(): Opening {
    const closed = this.is === "off" ? real.off : this.is === "day" ? real.day : real.opening;
    return { why: closed.why, words: closed.words, talk: this.asks.length ? this.talk() : null };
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
        const which = /month|chart|شهر|شارت/i.test(last.question) ? 2 : /[\u0600-\u06ff]/.test(last.question) ? 1 : 0;
        Object.assign(last, { state: "done", doing: "", answer: real.answers[which]!.answer });
      }
    }
    return this.talk();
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
