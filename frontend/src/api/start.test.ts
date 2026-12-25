/** The first question of a page that opens: one answer in place of three, and each part by itself when it does not come. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const user = { id: 7, fullName: "Pat", mustChange: false, mayPublish: true };
const me = { csrf: "x", rights: ["read"], user, own: null };
const data = { revision: 3, written: 2, published: [] };
const views = { orders: [{ id: 1, name: "Mine", opens: true, version: 1, at: "", state: { at: {}, table: {}, heads: {} } }], materials: [] };

const asked: string[] = [];
const answers = (of: Record<string, unknown>) =>
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return url in of ? Response.json(of[url]) : new Response("Not found", { status: 404 });
  });
/** A window that opens: nothing was read in it. */
const opened = async () => {
  vi.resetModules();
  return { ...(await import("./start")), ...(await import("./views")), ...(await import("./session")) };
};
beforeEach(() => void (asked.length = 0));
afterEach(() => vi.unstubAllGlobals());

it("brings who is there, the plans and the kept views, and the plans are asked for from the second time on", async () => {
  answers({ "/api/start": { me, data, views }, "/api/data": { ...data, revision: 4 } });
  const page = await opened();
  page.begin();
  const plans = vi.fn();
  expect(await page.whoIsThere(plans)).toMatchObject({ id: 7 });
  expect(plans).toHaveBeenCalledExactlyOnceWith(data);
  expect(page.viewsKnown("orders")).toHaveLength(1);
  expect(page.viewsKnown("materials")).toEqual([]);
  expect(await page.readPlans()).toEqual(data);
  expect(asked).toEqual(["/api/start"]);
  expect(await page.readPlans()).toMatchObject({ revision: 4 });
  expect(asked).toEqual(["/api/start", "/api/data"]);
});
it.each([
  ["nobody is signed in", { ...me, user: null, rights: [] }, null],
  ["a password has to be chosen first", { ...me, user: { ...user, mustChange: true } }, { id: 7 }],
])("%s: no plan comes along", async (_, who, there) => {
  answers({ "/api/start": { me: who, data: null, views: null } });
  const page = await opened();
  page.begin();
  const plans = vi.fn();
  const found = await page.whoIsThere(plans);
  if (there) expect(found).toMatchObject(there);
  else expect(found).toBeNull();
  expect(plans).not.toHaveBeenCalled();
});
it("the version before does not know it: each part is asked for by itself", async () => {
  answers({ "/api/me": me, "/api/data": data });
  const page = await opened();
  page.begin();
  expect(await page.whoIsThere(() => {})).toMatchObject({ id: 7 });
  expect(await page.readPlans()).toEqual(data);
  expect(asked).toEqual(["/api/start", "/api/me", "/api/start", "/api/data"]);
});
it("what one person asked for does not reach the next one in this window", async () => {
  let answer: (r: Response) => void = () => {};
  vi.stubGlobal("fetch", (url: string) => (asked.push(url), url === "/api/start" ? new Promise<Response>((done) => (answer = done)) : Promise.resolve(Response.json(data))));
  const page = await opened();
  page.keep(me as never);
  const read = page.readPlans();
  page.keep({ ...me, user: { ...user, id: 8 } } as never);
  answer(Response.json({ me, data, views }));
  await read;
  expect(page.viewsKnown("orders")).toBeUndefined();
  expect(asked).toEqual(["/api/start", "/api/data"]);
});
it("nor what was still on its way of the kept views when they signed out", async () => {
  const waits: ((r: Response) => void)[] = [];
  vi.stubGlobal("fetch", () => new Promise<Response>((done) => waits.push(done)));
  const page = await opened();
  page.keep(me as never);
  const all = [page.views("orders"), page.ofReports()];
  page.keep({ ...me, user: { ...user, id: 8 } } as never);
  waits[0]!(Response.json({ views: views.orders }));
  waits[1]!(Response.json({ views: { "report-late": views.orders }, taken: {} }));
  await Promise.all(all);
  expect(page.viewsKnown("orders")).toBeUndefined();
  expect(page.viewsKnown("report-late")).toBeUndefined();
});
it("after a sign-in in this window the kept views come along with the plans, and are not asked for again", async () => {
  answers({ "/api/start": { me, data, views }, "/api/data": data });
  const page = await opened();
  page.keep(me as never);
  expect(await page.readPlans()).toEqual(data);
  expect(page.viewsKnown("orders")).toHaveLength(1);
  await page.readPlans();
  expect(asked).toEqual(["/api/start", "/api/data"]);
});
