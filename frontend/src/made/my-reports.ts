/** One's own reports in place of the server: the two requests that the real one was asked, one that changes a report (looks.ts) and one that builds a report (built.ts), step by step, and the ways back from them. */
import type { MyReports } from "../api/reports";
import { builtAnswers } from "./built";
import { lookAnswers as real } from "./looks";
import type { BuiltAnswers, LookAnswers, Stands, StandsBuilt } from "./shape";

type Said = [number, unknown];
const { ask, first, after, original, again, back, undone, changed } = real as unknown as LookAnswers;
const built = builtAnswers as unknown as BuiltAnswers;
/** Whoever asks for a new report gets that one. */
const BUILDS = /new report/i;

/** Nothing of the request is on, a step of it has just been done, or one of the ways back was taken. */
export class MyReportsMade {
  private now: Stands = first;
  /** The same of the report that is built. Null: nobody has asked for it. */
  private new: StandsBuilt | null = null;
  /** Each change has a number of its own, whatever the one was that it was written with. */
  private version = 0;
  /** The question whose steps they are, which has a key of its own here. */
  private key = "";

  static answerTo = (question: string) => (BUILDS.test(question) ? built.ask.answer : /overdue incoming/i.test(question) ? ask.answer : null);
  private own(): MyReports {
    const { own } = this.new ?? this.now;
    const by = Object.fromEntries(Object.entries(own.by).map(([report, one]) => [report, one.replace(built.ask.key, this.key).replace(ask.key, this.key)]));
    return { ...own, by, version: this.version };
  }
  /** What was asked for just now is the request whose steps are carried out. */
  private builds(path: string, body: Record<string, unknown>): Said | null {
    const next = (stands: StandsBuilt | undefined): Said => {
      if (!stands) return [404, { code: "gone", message: "This step is not there any more." }];
      this.new = stands;
      this.version++;
      return [200, { ...this.own(), rows: undefined }];
    };
    if (path === "/api/ai/look") {
      this.key = String(body.key);
      return next(built.after[String(body.step)]);
    }
    if (path === `/api/reports/${built.id}`) return "status" in this.new!.report ? [this.new!.report.status, this.new!.report.body] : [200, this.new!.report];
    if (path === `/api/reports/${built.id}/over`) return [200, this.new!.few];
    const [, does = ""] = /^\/api\/my-reports\/(?:everyone\/)?([\w-]+)$/.exec(path) ?? [];
    if (!does) return null;
    if (body.version !== undefined && body.version !== this.version) return [409, { ...changed.body, mine: this.own() }];
    return next(path.includes("/everyone/") ? built.all[does] : does === "back" ? built.back : built.undone);
  }
  private stand(now: Stands | undefined): Said {
    if (!now) return [404, { code: "gone", message: "This step is not there any more." }];
    this.now = now;
    this.version++;
    return [200, { ...this.own(), rows: undefined }];
  }
  /** Null: it is none of these addresses. `reads`: whoever only reads cannot ask, but takes back. */
  answer(path: string, body: Record<string, unknown>): Said | null {
    if (path === "/api/ai/ask" && BUILDS.test(String(body.question))) this.new ??= built.first;
    if (path === "/api/my-reports") return [200, { ...this.own(), rows: {} }];
    if (this.new) return this.builds(path, body);
    if (path === "/api/ai/look") {
      this.key = String(body.key);
      return this.stand(after[String(body.step)]);
    }
    if (path === "/api/reports/late" && this.version) return [200, this.now.late];
    if (path === "/api/reports/late/over") return [200, this.now.few];
    const [, does] = /^\/api\/my-reports\/(\w+)$/.exec(path) ?? [];
    if (!does) return null;
    if (does !== "back" && body.version !== this.version) return [409, { ...changed.body, mine: this.own() }];
    if (does === "original") return this.stand(original);
    if (does === "back") return this.stand(this.now.own.changed.length ? back : undone);
    return this.stand(this.now === original ? again : undone);
  }
}
