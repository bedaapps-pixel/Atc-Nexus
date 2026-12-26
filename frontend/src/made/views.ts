/** The kept views of whoever is signed in to the made-up plant (T088). It speaks as planning/kept.py does. */
import { fold } from "hadi-ui";
import type { KeptState, KeptView } from "../api/views";
import { PAGES } from "../kept";
import { TODAY } from "./plant";

type Said = [status: number, body: unknown];
const MOST = 30;

export class Shelf {
  private readonly of = new Map<string, KeptView[]>();
  private last = 0;
  /** When whoever is signed in took the file of a report last. */
  readonly taken: Record<string, string> = {};

  private list = (page: string) => (this.of.get(page) ?? []).toSorted((a, b) => (fold(a.name) < fold(b.name) ? -1 : 1));
  /** Of every page, also of those that have none. */
  all = () => Object.fromEntries([...Object.keys(PAGES), ...this.of.keys()].map((page) => [page, this.list(page)]));
  private now = (page: string): Said => [200, { views: this.list(page) }];
  private refuse = (page: string, status: number, code: string, message: string): Said => [status, { code, message, views: this.list(page) }];
  /** Every change makes it another version. */
  private put(page: string, view: KeptView) {
    this.of.set(page, [...(this.of.get(page) ?? []).filter((v) => v.id !== view.id), view]);
  }

  answer(path: string, asked: string | null, body: Record<string, unknown>): Said {
    const page = String(body.page ?? asked ?? [...this.of].find(([, all]) => all.some((v) => v.id === body.id))?.[0]);
    if (path === "/api/views" && !("name" in body)) return this.now(page);
    if (path === "/api/views/reports") return [200, { views: Object.fromEntries([...this.of.keys()].filter((of) => of.startsWith("report-")).map((of) => [of, this.list(of)])), taken: this.taken }];
    const all = this.of.get(page) ?? [];
    const version = Number(body.version);
    if (path === "/api/views") {
      const name = String(body.name).trim().replace(/\s+/g, " ");
      const there = all.find((v) => fold(v.name) === fold(name));
      if (there && !version) return this.refuse(page, 409, "changed", `There is a view “${there.name}” already. Choose another name.`);
      if (there && version !== there.version) return this.changed(page, there);
      if (!there && all.length >= MOST) return this.refuse(page, 400, "too_many", `A page keeps ${MOST} views at most. Delete one first.`);
      this.put(page, { id: there?.id ?? ++this.last, name: there?.name ?? name, state: body.state as KeptState, opens: there?.opens ?? false, version: version + 1, at: `${TODAY}T10:00:00Z` });
      return this.now(page);
    }
    const view = all.find((v) => v.id === body.id);
    if (body.id && !view) return this.refuse(page, 404, "gone", "This view is not there any more: it was deleted in another window.");
    if (view && version !== view.version) return this.changed(page, view);
    if (path === "/api/views/rename") {
      const name = String(body.name).trim().replace(/\s+/g, " ");
      const there = all.find((v) => v !== view && fold(v.name) === fold(name));
      if (there) return this.refuse(page, 409, "changed", `There is a view “${there.name}” already. Choose another name.`);
      this.put(page, { ...view!, name, version: version + 1 });
    } else if (path === "/api/views/delete") this.of.set(page, all.filter((v) => v !== view));
    else for (const v of all) if (v.opens || v === view) this.put(page, { ...v, opens: v === view, version: v.version + 1 });
    return this.now(page);
  }
  private changed = (page: string, view: KeptView) => this.refuse(page, 409, "changed", `“${view.name}” was changed in another window, so nothing was done. You see it as it is now.`);
}
