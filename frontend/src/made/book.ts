/** For the tests of the pages of materials: the frame from the made-up server, and of materials what the real one said (materials.ts). */
import { materialAnswers } from "./materials";
import { cutOf, pretend } from "./server";

const { list, detail, idle, near } = materialAnswers;

/** A `fetch`. `asked` gets the address of every question. */
export function book(asked: string[] = []): typeof fetch {
  const frame = pretend();
  return async (url, init) => {
    asked.push(String(url));
    const at = new URL(String(url), "http://made");
    const n = Number(/^\/api\/materials\/(\d+)$/.exec(at.pathname)?.[1]);
    const other = cutOf(at.searchParams);
    if (at.pathname === `/api/materials/${detail.find((d) => d.code === "RM-01")!.n}/near`) {
      const step = (near as Record<string, object>)[`${at.searchParams.get("from")}.${at.searchParams.get("months")}.${at.searchParams.get("by")}`];
      return new Response(JSON.stringify(step ? { ...step, revision: 7 } : { code: "gone", message: "Not among the answers." }), { status: step ? 200 : 404 });
    }
    const said =
      at.pathname === "/api/materials" ? (other?.list ?? list)
      : at.pathname === "/api/materials/idle" ? { ...idle, rows: idle.rows.filter((r) => r.code.toLowerCase().includes(at.searchParams.get("q") ?? "")) }
      : (other?.detail ?? detail).find((d) => d.n === n);
    // The frame is at its own revision.
    return said ? new Response(JSON.stringify({ ...said, revision: 7 }), { status: 200 }) : frame(url, init);
  };
}
