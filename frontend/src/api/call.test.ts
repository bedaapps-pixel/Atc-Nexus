/** What a person reads when the web server before Nexus answers in its place. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, forget, get, nameOf, once, readBefore, send } from "./call";

const answer = (status: number, body: string, type = "text/html") => vi.stubGlobal("fetch", async () => new Response(body, { status, headers: { "Content-Type": type } }));
const said = (asked: Promise<unknown>) => asked.then(() => "", (e: ApiError) => e.message);
afterEach(() => vi.unstubAllGlobals());

describe("too much, or too long an address", () => {
  it.each([413, 414, 431])("%i is said in a plain sentence, for an Excel file and for a page", async (status) => {
    answer(status, "<html><h1>Request-URI Too Long</h1></html>");
    const plain = "This is more than Nexus takes at once. Make the search shorter or take off a filter, then try again.";
    expect(await said(send("/api/orders.xlsx", { rows: [1] }))).toBe(plain);
    expect(await said(get("/api/orders?material=x"))).toBe(plain);
    expect(await said(send("/api/uploads", new FormData()))).toBe("These files are larger than Nexus takes: five files of 32 MB at most.");
  });
  it("what Nexus says itself stays", async () => {
    answer(413, JSON.stringify({ code: "too_large", message: "Its own words." }), "application/json");
    expect(await said(send("/api/orders.xlsx", {}))).toBe("Its own words.");
    answer(502, "Bad gateway");
    expect(await said(get("/api/data"))).toBe("Nexus does not answer. Check the connection, then try again.");
  });
});

describe("the name of a file", () => {
  it.each([
    ['attachment; filename="What is missing.xlsx"', "What is missing.xlsx"],
    ["attachment; filename*=utf-8''%D9%85%D8%AA%D8%A7%D8%A8%D8%B9%D8%A9%207.pdf", "متابعة 7.pdf"],
    ["attachment", undefined],
  ])("is read from %s", (said, name) => expect(nameOf(said)).toBe(name));
});

describe("an answer about the plan", () => {
  const asked: (string | null)[] = [];
  /** The server: `says` is what the list holds now, and `mark` is what it calls that. */
  const server = (now: { says: string; mark: string | null }) =>
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      const had = new Headers(init.headers).get("If-None-Match");
      asked.push(had);
      if (had && had === now.mark) return new Response(null, { status: 304, headers: { ETag: had } });
      return Response.json(now.says, { headers: now.mark ? { ETag: now.mark } : {} });
    });
  afterEach(() => {
    forget();
    asked.length = 0;
  });

  it("is fetched once, and asked for again it is not sent when it still holds", async () => {
    const now = { says: "first", mark: '"1"' };
    server(now);
    expect(await once("/api/orders?revision=1", 1)).toBe("first");
    expect(await once("/api/orders?revision=1", 1)).toBe("first");
    expect(asked).toEqual([null]);
    expect(await once("/api/orders?revision=1", 1, 0)).toBe("first");
    expect(await once("/api/orders?revision=1", 1, 0)).toBe("first"); // the mark goes on after an answer without a body
    expect(asked).toEqual([null, '"1"', '"1"']);
    Object.assign(now, { says: "second", mark: '"2"' });
    expect(await once("/api/orders?revision=1", 1, 0)).toBe("second");
    expect(await readBefore("/api/orders?revision=1")).toBe("second");
  });
  it("stays at hand while it is asked for again", async () => {
    server({ says: "first", mark: null });
    await once("/api/x", 1);
    let done: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((d) => (done = d)));
    const next = once("/api/x", 1, 0);
    expect(await readBefore("/api/x")).toBe("first");
    done(Response.json("second"));
    await next;
    expect(await readBefore("/api/x")).toBe("second");
  });
  it("without a mark comes whole each time", async () => {
    server({ says: "whole", mark: null });
    await once("/api/x", 1);
    expect(await once("/api/x", 1, 0)).toBe("whole");
    expect(asked).toEqual([null, null]);
  });
  it("that could not be read is asked for again whole", async () => {
    server({ says: "first", mark: '"1"' });
    await once("/api/x", 1);
    vi.stubGlobal("fetch", async () => new Response("Bad gateway", { status: 502 }));
    await expect(once("/api/x", 1, 0)).rejects.toThrow();
    server({ says: "first", mark: '"1"' });
    expect(await once("/api/x", 1)).toBe("first");
    expect(asked).toEqual([null, null]);
  });
});
