/** One's own reports in place of the server: the one request that the real one was asked (looks.ts), step by step, and the ways back from it. */
import type { MyReports } from "../api/reports";
import { lookAnswers as real } from "./looks";
import type { LookAnswers, Stands } from "./shape";

type Said = [number, unknown];
const { ask, first, after, original, again, back, undone, changed } = real as unknown as LookAnswers;

/** Nothing of the request is on, a step of it has just been done, or one of the ways back was taken. */
export class MyReportsMade {
  private now: Stands = first;
  /** Each change has a number of its own, whatever the one was that it was written with. */
  private version = 0;
  /** The question whose steps they are, which has a key of its own here. */
  private key = "";

  static readonly asked = ask.answer;
  private own(): MyReports {
    const by = Object.fromEntries(Object.entries(this.now.own.by).map(([report, one]) => [report, one.replace(ask.key, this.key)]));
    return { ...this.now.own, by, version: this.version };
  }
  private stand(now: Stands | undefined): Said {
    if (!now) return [404, { code: "gone", message: "This step is not there any more." }];
    this.now = now;
    this.version++;
    return [200, { ...this.own(), rows: undefined }];
  }
  /** Null: it is none of these addresses. `reads`: whoever only reads cannot ask, but takes back. */
  answer(path: string, body: Record<string, unknown>): Said | null {
    if (path === "/api/ai/look") {
      this.key = String(body.key);
      return this.stand(after[String(body.step)]);
    }
    if (path === "/api/my-reports") return [200, { ...this.own(), rows: {} }];
    if (path === "/api/reports/late" && this.version) return [200, this.now.late];
    if (path === "/api/reports/late/over") return [200, body.rows ? this.now.few : this.now.over];
    const [, does] = /^\/api\/my-reports\/(\w+)$/.exec(path) ?? [];
    if (!does) return null;
    if (does !== "back" && body.version !== this.version) return [409, { ...changed.body, mine: this.own() }];
    if (does === "original") return this.stand(original);
    if (does === "back") return this.stand(this.now.own.changed.length ? back : undone);
    return this.stand(this.now === original ? again : undone);
  }
}
