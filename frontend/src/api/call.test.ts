/** What a person reads when the web server before Nexus answers in its place. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, get, nameOf, send } from "./call";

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
